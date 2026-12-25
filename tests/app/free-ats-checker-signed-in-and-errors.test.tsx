import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

const push = jest.fn();
let mockUser: { id: string } | null = null;
let submit: (file: File, input: any) => Promise<void>;
let tailor: () => void;
let shownError: string | null = null;

jest.mock('next-intl', () => ({
  __esModule: true,
  useLocale: () => 'he',
  useTranslations: () => (key: string) => key,
}));
jest.mock('@/navigation', () => ({
  __esModule: true,
  Link: ({ href, children }: any) => <a href={String(href)}>{children}</a>,
  useRouter: () => ({ push }),
}));
jest.mock('@/lib/posthog', () => ({ __esModule: true, initPostHog: jest.fn(), posthog: { capture: jest.fn() } }));
jest.mock('@/components/providers/auth-provider', () => ({
  __esModule: true,
  useAuth: () => ({ user: mockUser, loading: false }),
}));
jest.mock('@/components/landing/AppStoreCta', () => ({ AppStoreCta: () => null }));
jest.mock('@/components/landing/UploadForm', () => ({
  UploadForm: ({ onSubmit, errorMessage }: any) => { submit = onSubmit; shownError = errorMessage; return null; },
}));
jest.mock('@/components/landing/ATSScoreDisplay', () => ({
  ATSScoreDisplay: ({ onSignup }: any) => { tailor = () => onSignup('tailor'); return null; },
}));

const score = { sessionId: 'session-1', checksRemaining: 4, score: { overall: 61 }, preview: { totalIssues: 3 } };

describe('FreeATSChecker after the check', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    push.mockClear();
    mockUser = null;
    window.localStorage.setItem('ats_session_id', 'session-1');
    window.sessionStorage.clear();
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    jest.restoreAllMocks();
  });

  async function check(status: number, body: unknown, convertStatus = 200) {
    global.fetch = jest.fn(async (url: any) => (String(url).includes('convert-session')
      ? { ok: convertStatus === 200, status: convertStatus, text: async () => '' }
      : { ok: status === 200, status, json: async () => body })) as unknown as typeof fetch;
    const { FreeATSChecker } = require('@/components/landing/FreeATSChecker');
    await act(async () => root.render(<FreeATSChecker />));
    await act(async () => submit(new File(['x'], 'cv.pdf'), {
      inputMode: 'url', jobDescription: '', jobDescriptionUrl: 'https://jobs.example.com/1',
    }));
  }

  it('explains an unreadable link in the page language', async () => {
    await check(422, { code: 'JOB_URL_UNREADABLE', error: 'English text from the server' });
    expect(shownError).toBe('errors.jobUrlUnreadable');
  });

  it('carries the check for someone already signed in, without the sign-up page', async () => {
    mockUser = { id: 'user-1' };
    await check(200, score);
    await act(async () => tailor());
    expect(container.querySelector('[aria-busy="true"]')).toBeTruthy();
    expect(global.fetch).toHaveBeenLastCalledWith('/api/public/convert-session', expect.objectContaining({
      body: JSON.stringify({ sessionId: 'session-1' }),
    }));
    expect(push.mock.calls).toEqual([['/dashboard']]);
  });

  it('leaves the check ready for a retry when that fails', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    mockUser = { id: 'user-1' };
    await check(200, score, 500);
    await act(async () => tailor());
    const { readPendingAtsSession } = require('@/lib/convert-ats-session');
    expect(readPendingAtsSession('user-1')).toBe('session-1');
    expect(push.mock.calls).toEqual([['/dashboard']]);
  });

  async function signUpFromLimit() {
    await check(429, { resetAt: new Date(Date.now() + 3_600_000).toISOString() });
    const cta = [...container.querySelectorAll('button')].find((button) => button.textContent === 'cta');
    await act(async () => cta?.click());
    return push.mock.calls.at(-1)?.[0];
  }

  it('keeps the check when the weekly limit is reached after a score', async () => {
    await check(200, score);
    expect(await signUpFromLimit()).toBe('/auth/signup?next=%2Fdashboard&session_id=session-1');
  });

  it('names no check at the limit when this visit had no score', async () => {
    expect(await signUpFromLimit()).toBe('/auth/signup?next=%2Fdashboard');
  });

  it('keeps the check on the log-in links once there is a score', async () => {
    await check(200, score);
    const links = [...container.querySelectorAll('a[href^="/auth/signin"]')].map((a) => a.getAttribute('href'));
    expect(links).toEqual(Array(2).fill('/auth/signin?next=%2Fdashboard&session_id=session-1'));
  });
});
