import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { downloadResumePdf } from '@/lib/download-resume-pdf';

describe('downloadResumePdf', () => {
  const clicked: Array<{ href: string; download: string }> = [];

  beforeEach(() => {
    clicked.length = 0;
    jest.useFakeTimers();
    (URL as any).createObjectURL = jest.fn(() => 'blob:pdf');
    (URL as any).revokeObjectURL = jest.fn();
    jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push({ href: this.href, download: this.download });
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  function respond(init: { ok: boolean; status: number; type: string; disposition?: string }) {
    const headers: Record<string, string | undefined> = {
      'content-type': init.type,
      'content-disposition': init.disposition,
    };
    global.fetch = jest.fn(async () => ({
      ok: init.ok,
      status: init.status,
      headers: { get: (name: string) => headers[name.toLowerCase()] ?? null },
      blob: async () => new Blob(['%PDF']),
    })) as unknown as typeof fetch;
  }

  it('saves the PDF under the name the server gave it', async () => {
    respond({ ok: true, status: 200, type: 'application/pdf', disposition: 'attachment; filename="Ada_Resume.pdf"' });
    await downloadResumePdf('opt-1');
    expect(global.fetch).toHaveBeenCalledWith('/api/download/opt-1?fmt=pdf');
    expect(clicked).toEqual([{ href: 'blob:pdf', download: 'Ada_Resume.pdf' }]);
  });

  it('saves a Hebrew name', async () => {
    const { attachmentDisposition } = require('@/lib/content-disposition');
    respond({ ok: true, status: 200, type: 'application/pdf', disposition: attachmentDisposition('דנה_לוי_Resume.pdf') });
    await downloadResumePdf('opt-1');
    expect(clicked[0].download).toBe('דנה_לוי_Resume.pdf');
  });

  it('says when the reason is an ended session', async () => {
    respond({ ok: false, status: 401, type: 'application/json' });
    await expect(downloadResumePdf('opt-1')).rejects.toMatchObject({ status: 401 });
  });

  it.each([
    ['a server error', { ok: false, status: 500, type: 'application/json' }],
    ['a page instead of a PDF', { ok: true, status: 200, type: 'text/html' }],
  ])('rejects on %s and saves nothing', async (_name, init) => {
    respond(init);
    await expect(downloadResumePdf('opt-1')).rejects.toThrow();
    expect(clicked).toEqual([]);
  });
});
