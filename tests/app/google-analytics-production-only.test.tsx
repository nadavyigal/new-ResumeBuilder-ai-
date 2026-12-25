import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, jest } from '@jest/globals';

jest.mock('next/script', () => ({
  __esModule: true,
  default: ({ id, src, children }: { id?: string; src?: string; children?: string }) => (
    <div id={id} data-src={src}>{children}</div>
  ),
}));

const originalEnv = process.env;

function renderWith(vercelEnv: string | undefined) {
  process.env = { ...originalEnv, VERCEL_ENV: vercelEnv };
  // Required here, not imported above, so the next/script mock is in place first.
  const { GoogleAnalytics } = require('@/components/google-analytics');
  return renderToStaticMarkup(<GoogleAnalytics />);
}

describe('GoogleAnalytics', () => {
  afterEach(() => {
    process.env = originalEnv;
  });

  it.each([undefined, '', 'development', 'preview'])(
    'renders nothing when VERCEL_ENV is %p',
    (vercelEnv) => {
      expect(renderWith(vercelEnv)).toBe('');
    }
  );

  it('loads and configures the tag on the live site', () => {
    const html = renderWith('production');

    expect(html).toContain('https://www.googletagmanager.com/gtag/js?id=G-QEC1MEVSCW');
    expect(html).toMatch(/gtag\(.*config.*G-QEC1MEVSCW/);
  });
});
