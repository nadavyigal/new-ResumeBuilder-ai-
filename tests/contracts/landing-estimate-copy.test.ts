import fs from 'fs';
import path from 'path';
import { describe, expect, it } from '@jest/globals';

// Copy rule: wherever the landing page names the Match Score, it is an estimate.
// Both files are checked because the funnel overrides are merged last.

const FILES = [
  ['src/messages/en.json', /estimat/i, /accurate score/i],
  ['src/messages-overrides/funnel/en.json', /estimat/i, /accurate score/i],
  ['src/messages/he.json', /הערכ/, /ציון מדויק/],
  ['src/messages-overrides/funnel/he.json', /הערכ/, /ציון מדויק/],
] as const;

describe.each(FILES)('landing estimate copy in %s', (file, estimate, banned) => {
  const landing = JSON.parse(fs.readFileSync(path.join(process.cwd(), file), 'utf8')).landing;

  it('calls the score an estimate in the hero', () => {
    expect(landing.atsChecker.badge).toMatch(estimate);
    expect(landing.atsChecker.description).toMatch(estimate);
  });

  it('calls a shared score an estimate', () => {
    expect(landing.share.messageLinkedIn).toMatch(estimate);
    expect(landing.share.messageTwitter).toMatch(estimate);
    expect(landing.share.messageLinkedIn).toContain('{score}');
    expect(landing.share.messageLinkedIn).toContain('{url}');
  });

  it('never promises an accurate score', () => {
    expect(JSON.stringify(landing)).not.toMatch(banned);
  });
});
