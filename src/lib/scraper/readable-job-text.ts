import { MIN_USABLE_JOB_TEXT_WORDS } from '@/lib/ats/extraction-quality';
import { scrapeJobDescription } from '@/lib/job-scraper';

const WALL_MAX_WORDS = 100;
// "Sign in" is not here: the scraper strips it as page noise before we see it.
const WALL_TEXT = /\b(enable javascript|captcha|access denied|verify (that )?you are( a)? human)\b/i;

function isLinkedIn(url: string) {
  try {
    return new URL(url).hostname.toLowerCase().includes('linkedin.com');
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
    if (words < WALL_MAX_WORDS && WALL_TEXT.test(text)) return null;
    return text;
  } catch {
    return null;
  }
}
