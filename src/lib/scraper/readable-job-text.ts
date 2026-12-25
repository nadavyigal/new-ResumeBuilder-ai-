import { MIN_USABLE_JOB_TEXT_WORDS } from '@/lib/ats/extraction-quality';
import { scrapeJobDescription } from '@/lib/job-scraper';

const NOT_A_JOB_MAX_WORDS = 150;
// Only trusted on a short page, since a real posting can sit under a cookie banner.
// "Sign in" is not here: the scraper strips it as page noise before we see it.
const NOT_A_JOB_TEXT =
  /\b(enable javascript|captcha|access denied|verify (that )?you are( a)? human|no longer (available|accepting)|has been filled|page not found|accept (all )?cookies)\b/i;

function isLinkedIn(url: string) {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host.includes('linkedin.com') || host === 'lnkd.in';
  } catch {
    return false;
  }
}

export function countWords(text: string) {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

/**
 * Second try at a job link after `extractJob` found nothing usable. Returns the
 * page's text, or null when it does not look like a job posting.
 *
 * A "thin" extraction means a login wall only on LinkedIn. Elsewhere it usually
 * means the headings were not the English `<h2>`s the extractor knows, and the
 * posting is right there on the page.
 */
export async function readJobTextFallback(url: string, extractError?: unknown): Promise<string | null> {
  const isThin = (extractError as { code?: string } | undefined)?.code === 'THIN_JOB_EXTRACTION';
  if (isThin && isLinkedIn(url)) return null;

  try {
    const text = (await scrapeJobDescription(url))?.trim() ?? '';
    const words = countWords(text);
    if (words < MIN_USABLE_JOB_TEXT_WORDS) return null;
    if (words < NOT_A_JOB_MAX_WORDS && NOT_A_JOB_TEXT.test(text)) return null;
    return text;
  } catch {
    return null;
  }
}
