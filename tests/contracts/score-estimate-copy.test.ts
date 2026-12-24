import fs from 'fs';
import path from 'path';
import { describe, expect, it } from '@jest/globals';

// The funnel overrides are merged last, so a line changed only in messages/*.json
// never shows. Both files must call the score an estimate, in the same words.
function score(file: string) {
  const raw = fs.readFileSync(path.join(process.cwd(), 'src', file), 'utf8');
  return (JSON.parse(raw) as { landing: { score: Record<string, string> } }).landing.score;
}

describe.each([['en', 'estimate'], ['he', 'הערכה']])('score note under the number (%s)', (locale, word) => {
  it('says estimate, in both copy files', () => {
    const base = score(`messages/${locale}.json`);
    const shown = score(`messages-overrides/funnel/${locale}.json`);
    expect(shown.explainer).toContain(word);
    expect(shown.explainer).toBe(base.explainer);
  });
});
