import { expect, it, jest } from '@jest/globals';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { selectModel, TARGET_MODELS } from '@/lib/model-tiers';

it('keeps retired OpenAI model IDs out of source string literals', () => {
  const retiredPrefixes = ['gpt-4o', 'gpt-4.1', 'gpt-3.5'];
  const violations: string[] = [];

  for (const entry of readdirSync('src', { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !/\.tsx?$/.test(entry.name)) continue;

    const file = join(entry.parentPath, entry.name);
    const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest);

    function visit(node: ts.Node): void {
      if (ts.isStringLiteralLike(node) && retiredPrefixes.some(prefix => node.text.startsWith(prefix))) {
        const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
        violations.push(`${file}:${line + 1} ${JSON.stringify(node.text)}`);
      }
      ts.forEachChild(node, visit);
    }

    visit(source);
  }

  if (violations.length) {
    throw new Error(`Retired OpenAI model IDs found:\n${violations.join('\n')}`);
  }
});

it('selects the GPT-6 defaults when all tier overrides are unset', () => {
  const env = { ...process.env };
  delete env.OPENAI_MODEL_PLAN;
  delete env.OPENAI_MODEL_WRITER;
  delete env.OPENAI_MODEL_FAST;
  const replacement = jest.replaceProperty(process, 'env', env);

  try {
    expect(selectModel('PLAN', TARGET_MODELS.PLAN).model).toBe('gpt-6.2-sol');
    expect(selectModel('WRITER', TARGET_MODELS.WRITER).model).toBe('gpt-6.1-terra');
    expect(selectModel('FAST', TARGET_MODELS.FAST).model).toBe('gpt-6-luna');
  } finally {
    replacement.restore();
  }
});
