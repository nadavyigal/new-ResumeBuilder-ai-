import { describe, expect, it, jest } from '@jest/globals';

/** The signed-in upload must not optimize against the text "Job Posting URL: ...". */
function loadRoute(scrape: () => Promise<string>, extractError: Error = new Error('network')) {
  jest.resetModules();
  const inserted: Array<{ table: string; values: any }> = [];
  const from = (table: string) => {
    const query: any = {};
    for (const method of ['select', 'eq', 'order', 'limit', 'update', 'upsert']) query[method] = () => query;
    query.insert = (values: any) => { inserted.push({ table, values }); return query; };
    query.single = async () => ({ data: { id: `${table}-1` }, error: null });
    query.maybeSingle = query.single;
    return query;
  };
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: 'user-1' } }, error: null }) },
    from,
    storage: { from: () => ({ upload: async () => ({ data: { path: 'x' }, error: null }) }) },
  };
  jest.doMock('next/server', () => ({
    __esModule: true,
    NextResponse: { json: (body: unknown, init?: { status?: number }) => ({ status: init?.status ?? 200, json: async () => body }) },
  }));
  jest.doMock('@/lib/supabase-server', () => ({
    __esModule: true,
    createRouteHandlerClient: async () => client,
    createServiceRoleClient: () => client,
  }));
  jest.doMock('@/lib/markitdown-client', () => ({ __esModule: true, convertResumeBuffer: async () => ({ markdown: 'Resume text' }) }));
  jest.doMock('@/lib/utils/pdf-validation', () => ({ __esModule: true, isPdfUpload: () => true }));
  jest.doMock('@/lib/job-scraper', () => ({ __esModule: true, scrapeJobDescription: scrape }));
  jest.doMock('@/lib/scraper/jobExtractor', () => ({
    __esModule: true,
    extractJob: async () => { throw extractError; },
    ThinJobExtractionError: class extends Error {},
  }));
  const { POST } = require('@/app/api/upload-resume/route');
  return { POST, inserted };
}

function request(fields: Record<string, string>) {
  const bytes = Buffer.from('%PDF-1.4 fake');
  const file = new File([bytes], 'resume.pdf', { type: 'application/pdf' });
  Object.defineProperty(file, 'arrayBuffer', { value: async () => bytes });
  const formData = new FormData();
  formData.append('resume', file);
  formData.append('deferOptimization', 'true');
  for (const [key, value] of Object.entries(fields)) formData.append(key, value);
  return { headers: { get: () => null }, formData: async () => formData } as any;
}

const url = 'https://jobs.example.com/1';

describe('signed-in upload with a job link nobody could read', () => {
  it('asks for the text and stores no job', async () => {
    const { POST, inserted } = loadRoute(async () => { throw new Error('network'); });
    const response = await POST(request({ jobDescriptionUrl: url }));
    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({ code: 'JOB_URL_UNREADABLE' });
    expect(inserted).toEqual([]);
  });

  it('reads a page whose headings the extractor does not know', async () => {
    const thin = Object.assign(new Error('thin'), { code: 'THIN_JOB_EXTRACTION' });
    const text = Array(20).fill('Own analytics and customer onboarding.').join(' ');
    const { POST, inserted } = loadRoute(async () => text, thin);
    const response = await POST(request({ jobDescriptionUrl: url }));
    expect(response.status).not.toBe(422);
    expect(JSON.stringify(inserted.find((entry) => entry.table === 'job_descriptions')?.values)).toContain('Own analytics');
  });

  it('prefers the pasted text over the page behind a link inside it', async () => {
    const thin = Object.assign(new Error('thin'), { code: 'THIN_JOB_EXTRACTION' });
    const homepage = Array(20).fill('Welcome to our company homepage.').join(' ');
    const { POST, inserted } = loadRoute(async () => homepage, thin);
    await POST(request({ jobDescriptionUrl: url, jobDescription: 'Senior analyst. Requirements: SQL and dashboards.' }));
    const job = JSON.stringify(inserted.find((entry) => entry.table === 'job_descriptions')?.values);
    expect(job).toContain('Senior analyst');
    expect(job).not.toContain('homepage');
  });

  it('uses the pasted text when there is some', async () => {
    const pasted = 'Senior analyst. Requirements: SQL, dashboards, stakeholder work.';
    const { POST, inserted } = loadRoute(async () => { throw new Error('network'); });
    const response = await POST(request({ jobDescriptionUrl: url, jobDescription: pasted }));
    expect(response.status).not.toBe(422);
    const job = inserted.find((entry) => entry.table === 'job_descriptions');
    expect(JSON.stringify(job?.values)).toContain('Senior analyst');
    expect(JSON.stringify(job?.values)).not.toContain('Job Posting URL');
  });
});
