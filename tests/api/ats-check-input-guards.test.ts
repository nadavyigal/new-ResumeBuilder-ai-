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
}: { isPdf?: boolean; extractJob?: () => Promise<unknown>; scrape?: () => Promise<string> } = {}) {
  jest.resetModules();
  const checkRateLimit = jest.fn(async () => ({ allowed: true, remaining: 4, resetAt: new Date() }));
  const scoreResume = jest.fn(async () => ({
    ats_score_optimized: 61, subscores: {}, suggestions: [], quick_wins: [],
  }));
  const scrapeJobDescription = jest.fn(scrape);

  const query: any = {};
  for (const method of ['select', 'eq', 'gt', 'order', 'limit', 'insert']) query[method] = () => query;
  query.maybeSingle = async () => ({ data: null, error: null });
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

  it('when the page is a login wall, without scoring the wall text', async () => {
    await expectUnreadable(loadRoute({
      extractJob: async () => { throw new ThinJobExtractionError('thin'); },
      scrape: async () => Array(80).fill('Sign in to continue').join(' '),
    }));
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
