import { NextRequest, NextResponse } from 'next/server';
import { parsePdf } from '@/lib/pdf-parser';
import { scoreResume } from '@/lib/ats';
import { generateFormatReport } from '@/lib/ats/integration';
import { generateQuickWins } from '@/lib/ats/quick-wins/generator';
import type { ATSScoreInput, JobExtraction } from '@/lib/ats/types';
import { createRouteHandlerClient, createServiceRoleClient } from '@/lib/supabase-server';
import { checkRateLimit } from '@/lib/rate-limiting/check-rate-limit';
import { getClientIP } from '@/lib/rate-limiting/get-client-ip';
import { hashContent } from '@/lib/utils/hash-content';
import { isPdfUpload } from '@/lib/utils/pdf-validation';
import { scrapeJobDescription } from '@/lib/job-scraper';
import { extractJob } from '@/lib/scraper/jobExtractor';
import type { ExtractedJobData } from '@/lib/scraper/jobExtractor';
import { extractJobData } from '@/lib/ats/extractors/jd-extractor';
import {
  buildPublicAtsCheckResponse,
  type FitSource,
} from '@/lib/ats/public-ats-check-response';
import { MIN_USABLE_JOB_TEXT_WORDS } from '@/lib/ats/extraction-quality';
import { PUBLIC_ATS_MIN_JOB_DESCRIPTION_WORDS } from '@/lib/ats/public-ats-check-constants';
import { isUndefinedColumnError } from '@/lib/anonymous-carryover';
import { buildJobDataFromExtractedJson } from '@/lib/ats/job-data-resolver';

export const runtime = 'nodejs';

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const MAX_FREE_CHECKS = 5;
const WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const CACHE_TTL_MS = 60 * 60 * 1000;

const DEFAULT_JOB_DATA: JobExtraction = {
  title: '',
  must_have: [],
  nice_to_have: [],
  responsibilities: [],
};

// The free checker used to score format from a hardcoded 70 while the optimize
// path derived it from the resume via generateFormatReport (85 baseline, plus
// real table/tab/glyph detection). Same resume, same job, two different
// numbers — that is the 45-here-42-there the moderated session hit. Both
// surfaces now build the scorer's input the same way (WP-45 S3/D5).

export async function POST(request: NextRequest) {
  const ip = getClientIP(request);
  const sessionHeader = request.headers.get('x-session-id');
  const sessionId = sessionHeader && sessionHeader.trim().length > 0
    ? sessionHeader
    : crypto.randomUUID();

  const formData = await request.formData();
  const resumeFile = formData.get('resume');
  const resumeIdRaw = formData.get('resumeId') ?? formData.get('resume_id');
  const jobDescriptionRaw = formData.get('jobDescription');
  const jobDescriptionUrlRaw = formData.get('jobDescriptionUrl');
  const resumeId = typeof resumeIdRaw === 'string' ? resumeIdRaw.trim() : '';

  let jobDescription = typeof jobDescriptionRaw === 'string' ? jobDescriptionRaw.trim() : '';
  const jobDescriptionUrl = typeof jobDescriptionUrlRaw === 'string' ? jobDescriptionUrlRaw.trim() : '';
  const hasUrlInput = Boolean(jobDescriptionUrl);

  // Everything we can reject from the request alone is rejected before the rate
  // limit, so a wrong file or a short paste does not use up a weekly check.
  if (!jobDescription && !hasUrlInput) {
    return NextResponse.json({ error: 'Job description is required.' }, { status: 400 });
  }

  if (!hasUrlInput && countWords(jobDescription) < PUBLIC_ATS_MIN_JOB_DESCRIPTION_WORDS) {
    return NextResponse.json(
      { error: `Please paste the full job description (at least ${PUBLIC_ATS_MIN_JOB_DESCRIPTION_WORDS} words).` },
      { status: 400 }
    );
  }

  let resumeBuffer: Buffer | null = null;
  if (!resumeId) {
    if (!(resumeFile instanceof File)) {
      return NextResponse.json({ error: 'Resume file is required.' }, { status: 400 });
    }

    if (resumeFile.size > MAX_FILE_SIZE) {
      return NextResponse.json({ error: 'Resume file must be under 10MB.' }, { status: 400 });
    }

    resumeBuffer = Buffer.from(await resumeFile.arrayBuffer());
    if (!isPdfUpload(resumeFile, resumeBuffer)) {
      return NextResponse.json({ error: 'Only PDF resumes are supported.' }, { status: 400 });
    }
  }

  let rateLimitResult;
  try {
    rateLimitResult = await checkRateLimit(ip, 'ats-check', {
      maxRequests: MAX_FREE_CHECKS,
      windowMs: WINDOW_MS,
    });
  } catch (error: any) {
    console.error('Rate limit error:', error);
    return NextResponse.json({ error: 'Rate limit check failed' }, { status: 500 });
  }

  if (!rateLimitResult.allowed) {
    return NextResponse.json(
      {
        error: 'Rate limit exceeded',
        resetAt: rateLimitResult.resetAt.toISOString(),
        sessionId,
      },
      { status: 429 }
    );
  }

  if (!jobDescription) {
    const fromUrl = await resolveJobDescriptionFromUrl(jobDescriptionUrl);
    if (!fromUrl) {
      return NextResponse.json(
        {
          error: "We couldn't read that job link. Paste the job description text instead.",
          code: 'JOB_URL_UNREADABLE',
          field: 'jobDescription',
          sessionId,
        },
        { status: 422 }
      );
    }
    jobDescription = fromUrl;
  }

  let resumeText = '';
  if (!resumeBuffer) {
    const authSupabase = await createRouteHandlerClient(request);
    const {
      data: { user },
      error: authError,
    } = await authSupabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { data: resumeData, error: resumeError } = await authSupabase
      .from('resumes')
      .select('raw_text')
      .eq('id', resumeId)
      .eq('user_id', user.id)
      .maybeSingle();

    if (resumeError) {
      console.error('Resume lookup error:', resumeError);
      return NextResponse.json({ error: 'Failed to load resume.' }, { status: 500 });
    }

    if (!resumeData) {
      return NextResponse.json({ error: 'Resume not found.' }, { status: 404 });
    }

    resumeText = (resumeData as { raw_text?: string | null }).raw_text?.trim() || '';
  } else {
    let pdfData;
    try {
      pdfData = await parsePdf(resumeBuffer);
    } catch (error) {
      console.error('PDF parse error:', error);
      return NextResponse.json(
        { error: 'We could not read your resume. Try exporting it as a text-based PDF.' },
        { status: 400 }
      );
    }
    resumeText = pdfData?.text?.trim() || '';
  }

  if (!resumeText) {
    return NextResponse.json(
      { error: 'We could not read your resume. Try exporting it as a text-based PDF.' },
      { status: 400 }
    );
  }

  const resumeHash = hashContent(resumeText);
  const jobHash = hashContent(jobDescription);
  const supabase = createServiceRoleClient();

  // Build job data from the job description TEXT, then derive it exactly the way
  // the signed-in optimize path does. Both halves are load-bearing; this merge
  // reconciles two fixes that each corrected one of them (#141 and WP-59 S2).
  //
  // 1. Do NOT call `extractJob`. It is the URL scraper and its very first
  //    statement is `new URL(url)`. By this point `jobDescription` is always text
  //    (the URL path resolves the posting further up and hands the text down), so
  //    that call threw `TypeError: Invalid URL` on every ordinary paste, the catch
  //    below swallowed it, and `jobData` stayed `DEFAULT_JOB_DATA`. Consequences:
  //    `job_title` was written null, so a converted user's carried job read
  //    "Job Position at Company Name", and every free score was computed against
  //    an empty job. (A description beginning "Position: ..." parses as a URL with
  //    the scheme `position:` and failed a page fetch instead: same outcome,
  //    different exception, part of why this read as environmental.)
  //
  // 2. Still run the result through `buildJobDataFromExtractedJson`, which
  //    ATOMIZES sentence-shaped requirements into short skill phrases via
  //    `extractSkillPhrases`. Without it the checker scored "Experience building
  //    and operating distributed systems at scale" as a single must-have, and
  //    `scoreSkillCoverage` averaged the fraction of that sentence's tokens
  //    present in the resume. Full credit was close to unreachable on the
  //    component carrying 25% of the score, while the same resume and job scored
  //    against clean atomized terms one screen later. That is the 55-here-59-there
  //    split, the same two-different-functions defect WP-45 S3/D5 fixed for the
  //    format report.
  //
  // Taking either side alone regresses the other: #141's version never atomizes,
  // and WP-59's version still calls the URL scraper, so its atomization never runs
  // at all. `buildJobDataFromExtractedJson` also falls back to `extractJobData`
  // over the raw text when must_have comes back empty, so a hard-to-parse posting
  // degrades rather than disappears.
  let jobData: JobExtraction = DEFAULT_JOB_DATA;
  try {
    const extracted = extractJobData(jobDescription);
    if (extracted.must_have.length > 0 || extracted.title) {
      jobData = buildJobDataFromExtractedJson(extracted, jobDescription);
      console.log('✅ Extracted job data:', {
        title: jobData.title,
        must_have_count: jobData.must_have.length,
        must_have_sample: jobData.must_have.slice(0, 10),
        nice_to_have_count: jobData.nice_to_have.length,
      });
    }
  } catch (error) {
    console.error('Job extraction failed, using defaults:', error);
    // Continue with DEFAULT_JOB_DATA
  }

  const { data: cachedScore, error: cacheError } = await supabase
    .from('anonymous_ats_scores')
    .select('*')
    .eq('session_id', sessionId)
    .eq('resume_hash', resumeHash)
    .eq('job_description_hash', jobHash)
    .gt('created_at', new Date(Date.now() - CACHE_TTL_MS).toISOString())
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (cacheError) {
    console.error('Cache lookup error:', cacheError);
  }

  if (cachedScore) {
    return NextResponse.json(formatResponse(cachedScore, sessionId, rateLimitResult.remaining, {
      resumeText,
      jobData,
      jobDescription,
    }));
  }

  const atsInput: ATSScoreInput = {
    resume_original_text: resumeText,
    resume_optimized_text: resumeText,
    job_clean_text: jobDescription,
    job_extracted_json: jobData,
    format_report: generateFormatReport(resumeText),
  };

  const scoreResult = await scoreResume(atsInput, {
    // Injected, not imported by the scorer: the quick-wins module reaches
    // posthog-node and core.ts is transitively imported by a client page, so
    // importing it there breaks the production build (WP-58).
    quickWinsGenerator: generateQuickWins,
  });

  const baseScoreRow = {
    session_id: sessionId,
    ip_address: ip,
    ats_score: scoreResult.ats_score_optimized,
    ats_subscores: scoreResult.subscores,
    ats_suggestions: scoreResult.suggestions,
    ats_quick_wins: scoreResult.quick_wins || [], // Save quick wins
    resume_hash: resumeHash,
    job_description_hash: jobHash,
  };

  // WP-49: retained only so signup can carry the check into the new account;
  // cleared on conversion, expired otherwise.
  const carryoverColumns = {
    resume_text: resumeText,
    job_description_text: jobDescription,
    job_title: jobData.title || null,
    job_source_url: jobDescriptionUrl || null,
  };

  let { data: insertedScore, error: insertError } = await supabase
    .from('anonymous_ats_scores')
    .insert({ ...baseScoreRow, ...carryoverColumns })
    .select('*')
    .single();

  // If migration 20260720000000 has not been applied yet, fall back to the
  // score-only row rather than failing the whole free check. The user loses the
  // artifact carryover, not the product. Ref: WP-39, where code shipped ahead
  // of an unapplied migration and silently broke the write path.
  if (insertError && isUndefinedColumnError(insertError)) {
    console.error(
      'Anonymous carryover columns missing — apply migration 20260720000000. Falling back to score-only insert.',
      insertError,
    );
    ({ data: insertedScore, error: insertError } = await supabase
      .from('anonymous_ats_scores')
      .insert(baseScoreRow)
      .select('*')
      .single());
  }

  if (insertError || !insertedScore) {
    console.error('Anonymous score insert error:', insertError);
    return NextResponse.json({ error: 'Failed to save ATS score.' }, { status: 500 });
  }

  return NextResponse.json(formatResponse(insertedScore, sessionId, rateLimitResult.remaining, {
    resumeText,
    jobData,
    jobDescription,
  }));
}

export function formatResponse(score: any, sessionId: string, remaining: number, fitSource?: FitSource) {
  return buildPublicAtsCheckResponse(score, sessionId, remaining, fitSource);
}

function countWords(text: string) {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function normalizeJobUrl(rawUrl: string) {
  const trimmed = rawUrl
    .trim()
    // Strip directional marks or other invisible characters that can appear in mobile copy/paste.
    .replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, "");

  if (!trimmed) {
    throw new Error('Job description URL is required.');
  }

  const withProtocol = trimmed.match(/^https?:\/\//i) ? trimmed : `https://${trimmed}`;

  try {
    return new URL(withProtocol).toString();
  } catch {
    // Fall back to the raw value so downstream extraction can attempt to use it.
    return withProtocol;
  }
}

function buildJobDescriptionFromExtracted(extracted: ExtractedJobData) {
  const parts: string[] = [];
  if (extracted.job_title) parts.push(`Job Title: ${extracted.job_title}`);
  if (extracted.company_name) parts.push(`Company: ${extracted.company_name}`);
  if (extracted.location) parts.push(`Location: ${extracted.location}`);
  if (extracted.about_this_job) parts.push(`About: ${extracted.about_this_job}`);
  if (extracted.requirements?.length) parts.push(`Requirements: ${extracted.requirements.join('; ')}`);
  if (extracted.responsibilities?.length) {
    parts.push(`Responsibilities: ${extracted.responsibilities.join('; ')}`);
  }
  if (extracted.qualifications?.length) {
    parts.push(`Qualifications: ${extracted.qualifications.join('; ')}`);
  }
  return parts.join('\n').trim();
}

/**
 * The job text behind a link, or null when we could not read it. Never returns a
 * placeholder: a score against a login wall or a bare URL is a wrong score.
 */
async function resolveJobDescriptionFromUrl(rawUrl: string): Promise<string | null> {
  let normalizedUrl: string;
  try {
    normalizedUrl = normalizeJobUrl(rawUrl);
  } catch {
    return null;
  }

  let extractedText = '';
  try {
    const extracted = await extractJob(normalizedUrl);
    extractedText = buildJobDescriptionFromExtracted(extracted);
  } catch (error) {
    // Fetched, but effectively empty (a login wall). The plain scraper would
    // only return the wall's own words. Same rule as /api/upload-resume.
    if ((error as { code?: string })?.code === 'THIN_JOB_EXTRACTION') return null;
  }

  if (countWords(extractedText) >= PUBLIC_ATS_MIN_JOB_DESCRIPTION_WORDS) {
    return extractedText;
  }

  try {
    const scraped = (await scrapeJobDescription(normalizedUrl))?.trim() ?? '';
    if (countWords(scraped) >= MIN_USABLE_JOB_TEXT_WORDS) return scraped;
  } catch {
    // Fall through to whatever the extractor found.
  }

  return extractedText || null;
}
