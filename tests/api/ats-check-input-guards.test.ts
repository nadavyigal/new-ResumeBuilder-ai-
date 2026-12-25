import { beforeEach, describe, expect, it, jest } from '@jest/globals';

/**
 * Two promises of the free check:
 * 1. A request we can reject for free does not use up a weekly check.
 * 2. A job link we could not read is never scored.
 */

const jobText = Array(30).fill('Own analytics, TypeScript services and customer onboarding.').join(' ');

function pdf(name = 'resume.pdf') {
  const bytes = Buffer.from('%PDF-1.4 fake');
  const file = new File([bytes], name, { type: 'application/pdf' });
  // jsdom's File has no arrayBuffer().
  Object.defineProperty(file, 'arrayBuffer', { value: async () => bytes });
  return file;
}

function request(fields: Record<string, string>, file?: File) {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) formData.append(key, value);
  if (file) formData.append('resume', file);
  return { headers: { get: () => null }, formData: async () => formData } as any;
}

class ThinJobExtractionError extends Error {
  code = 'THIN_JOB_EXTRACTION';
}

function loadRoute({
  isPdf = true,
  extractJob = async () => { throw new Error('network'); },
  scrape = async () => { throw new Error('network'); },
  html,
  newestRow = null,
}: { newestRow?: unknown; html?: string; isPdf?: boolean; extractJob?: () => Promise<unknown>; scrape?: () => Promise<string> } = {}) {
  jest.resetModules();
  const checkRateLimit = jest.fn(async () => ({ allowed: true, remaining: 4, resetAt: new Date() }));
  const scoreResume = jest.fn(async () => ({
    ats_score_optimized: 61, subscores: {}, suggestions: [], quick_wins: [],
  }));
  const scrapeJobDescription = jest.fn(scrape);

  const query: any = {};
  for (const method of ['select', 'eq', 'gt', 'order', 'limit', 'insert']) query[method] = () => query;
  query.maybeSingle = async () => ({ data: newestRow, error: null });
  query.single = async () => ({
    data: { ats_score: 61, created_at: '2026-12-24T00:00:00Z', ats_suggestions: [], ats_quick_wins: [] },
    error: null,
  });

  jest.doMock('next/server', () => ({
    __esModule: true,
    NextResponse: { json: (body: unknown, init?: { status?: number }) => ({ status: init?.status ?? 200, json: async () => body }) },
  }));
  jest.doMock('@/lib/supabase-server', () => ({
    __esModule: true,
    createRouteHandlerClient: jest.fn(),
    createServiceRoleClient: () => ({ from: () => query }),
  }));
  jest.doMock('@/lib/pdf-parser', () => ({ __esModule: true, parsePdf: async () => ({ text: 'Resume text' }) }));
  jest.doMock('@/lib/utils/pdf-validation', () => ({ __esModule: true, isPdfUpload: () => isPdf }));
  jest.doMock('@/lib/ats', () => ({ __esModule: true, scoreResume }));
  jest.doMock('@/lib/ats/quick-wins/generator', () => ({ __esModule: true, generateQuickWins: jest.fn() }));
  jest.doMock('@/lib/rate-limiting/check-rate-limit', () => ({ __esModule: true, checkRateLimit }));
  jest.doMock('@/lib/rate-limiting/get-client-ip', () => ({ __esModule: true, getClientIP: () => '203.0.113.1' }));
  jest.doMock('@/lib/job-scraper', () => ({ __esModule: true, scrapeJobDescription }));
  jest.doMock('@/lib/scraper/jobExtractor', () => ({ __esModule: true, extractJob: jest.fn(extractJob), ThinJobExtractionError }));

  if (html !== undefined) {
    // The real readers against a real page: mocks hid a regression here once.
    jest.dontMock('@/lib/job-scraper');
    jest.dontMock('@/lib/scraper/jobExtractor');
    global.fetch = jest.fn(async () => ({
      ok: true, status: 200, statusText: 'OK', headers: { get: () => 'text/html' }, text: async () => html,
    })) as unknown as typeof fetch;
  }

  const { POST } = require('@/app/api/public/ats-check/route');
  return { POST, checkRateLimit, scoreResume, scrapeJobDescription };
}

describe('free check: rejected input does not use a weekly check', () => {
  beforeEach(() => {
    jest.spyOn(console, 'log').mockImplementation(() => {});
  });

  it.each([
    ['no job', {}, pdf(), true],
    ['short job text', { jobDescription: 'Senior engineer' }, pdf(), true],
    ['no resume', { jobDescription: jobText }, undefined, true],
    ['a file that is not a PDF', { jobDescription: jobText }, pdf('resume.docx'), false],
  ] as Array<[string, Record<string, string>, File | undefined, boolean]>)('%s', async (_name, fields, file, isPdf) => {
    const { POST, checkRateLimit } = loadRoute({ isPdf });
    const response = await POST(request(fields, file));
    expect(response.status).toBe(400);
    expect(checkRateLimit).not.toHaveBeenCalled();
  });

  it('a valid check is still counted, once', async () => {
    const { POST, checkRateLimit } = loadRoute();
    const response = await POST(request({ jobDescription: jobText }, pdf()));
    expect(response.status).toBe(200);
    expect(checkRateLimit).toHaveBeenCalledTimes(1);
  });
});

describe('free check: repeating a check', () => {
  const { hashContent } = require('@/lib/utils/hash-content');
  const row = {
    ats_score: 61, ats_suggestions: [], ats_quick_wins: [],
    created_at: new Date().toISOString(), resume_hash: hashContent('Resume text'),
  };

  // Sign-up carries over the newest row, so an older one must not be shown again.
  it.each([
    ['reuses the newest check when it is the same one', hashContent(jobText), 0],
    ['scores again when another job was checked in between', 'another-job', 1],
  ])('%s', async (_name, job_description_hash, runs) => {
    const route = loadRoute({ newestRow: { ...row, job_description_hash } });
    const response = await route.POST(request({ jobDescription: jobText }, pdf()));
    expect(response.status).toBe(200);
    expect(route.scoreResume).toHaveBeenCalledTimes(runs as number);
  });
});

describe('free check: an unreadable job link is never scored', () => {
  const link = { jobDescriptionUrl: 'https://jobs.example.com/1' };

  async function expectUnreadable(route: ReturnType<typeof loadRoute>) {
    const response = await route.POST(request(link, pdf()));
    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({ code: 'JOB_URL_UNREADABLE', field: 'jobDescription' });
    expect(route.scoreResume).not.toHaveBeenCalled();
  }

  it('when both readers fail', async () => {
    await expectUnreadable(loadRoute());
  });

  it.each(['https://www.linkedin.com/jobs/view/1', 'https://lnkd.in/abc'])('when LinkedIn serves a login wall for %s', async (jobDescriptionUrl) => {
    const route = loadRoute({
      extractJob: async () => { throw new ThinJobExtractionError('thin'); },
      scrape: async () => Array(80).fill('Sign in to continue').join(' '),
    });
    const response = await route.POST(request({ jobDescriptionUrl }, pdf()));
    expect(response.status).toBe(422);
    expect(route.scoreResume).not.toHaveBeenCalled();
  });

  it.each([
    'This position has been filled.',
    'This job is no longer available.',
    'Page not found.',
    'Accept all cookies to continue.',
  ])('when the page says: %s', async (notice) => {
    await expectUnreadable(loadRoute({ html: `<main>${notice} ${Array(12).fill('We are a growing team.').join(' ')}</main>` }));
  });

  it('when another site shows a robot check', async () => {
    const wall = `Please verify you are human. ${Array(8).fill('This page checks your browser first.').join(' ')}`;
    await expectUnreadable(loadRoute({ html: `<main>${wall}</main>` }));
  });

  it('when the page only holds a stray list', async () => {
    await expectUnreadable(loadRoute({ html: '<h1>Careers</h1><h2>Skills</h2><ul><li>Python</li></ul>' }));
  });

  it.each([
    ['h3 headings', `<main><h1>Analyst</h1><h3>Requirements</h3><p>${jobText}</p></main>`],
    ['Hebrew headings', `<article><h2>דרישות</h2><p>${Array(20).fill('ניסיון בניתוח נתונים ועבודה מול לקוחות').join(' ')}</p></article>`],
  ])('but a readable page with %s is scored', async (_name, html) => {
    const route = loadRoute({ html });
    const response = await route.POST(request(link, pdf()));
    expect(response.status).toBe(200);
    expect(route.scoreResume).toHaveBeenCalledTimes(1);
  });

  it('when the fallback reader finds only a few words', async () => {
    await expectUnreadable(loadRoute({ scrape: async () => 'Please enable JavaScript to view this page' }));
  });

  it('a readable link is scored', async () => {
    const route = loadRoute({ scrape: async () => jobText });
    const response = await route.POST(request(link, pdf()));
    expect(response.status).toBe(200);
    expect(route.scoreResume).toHaveBeenCalledTimes(1);
  });
});
