import { filenameFromDisposition } from '@/lib/content-disposition';

export class PdfDownloadError extends Error {
  constructor(public readonly status: number) {
    super(`PDF download failed (${status})`);
    this.name = 'PdfDownloadError';
  }
}

/**
 * Save a tailored resume as a PDF without leaving the page.
 *
 * Navigating to the download route replaced the whole app with a raw JSON or
 * 500 page whenever the export failed. Throws when the server does not return
 * a PDF, so the caller can say so and offer another try.
 */
export async function downloadResumePdf(optimizationId: string): Promise<void> {
  const response = await fetch(`/api/download/${optimizationId}?fmt=pdf`);
  const type = response.headers.get('content-type') ?? '';
  if (!response.ok || !type.includes('application/pdf')) {
    throw new PdfDownloadError(response.status);
  }

  const fileName = filenameFromDisposition(response.headers.get('content-disposition')) ?? 'resume.pdf';

  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Safari reads the blob after the click returns, so do not revoke it at once.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
