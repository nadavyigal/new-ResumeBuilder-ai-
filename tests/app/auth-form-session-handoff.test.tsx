import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

const push = jest.fn();
const signUp = jest.fn();
const signInWithPassword = jest.fn();
let searchParams = new URLSearchParams();

const translations: Record<string, string> = {
  'auth.form.title.signup': 'Create your account',
  'auth.form.subtitle.signup': 'Save your ATS checks and continue with full optimization',
  'auth.form.labels.fullName': 'Full name',
  'auth.form.labels.email': 'Email',
  'auth.form.labels.password': 'Password',
  'auth.form.placeholders.fullName': 'Nadav Yigal',
  'auth.form.placeholders.email': 'you@example.com',
  'auth.form.buttons.createAccount': 'Create account',
  'auth.form.processing': 'Creating account',
  'auth.form.switchPrompt.hasAccount': 'Already have an account?',
  'auth.form.switchButtons.signIn': 'Sign in',
  'auth.form.errorGeneric': 'Something went wrong',
};

function t(namespace?: string) {
  return (key: string) => translations[namespace ? `${namespace}.${key}` : key] ?? key;
}

function changeValue(element: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  setter?.call(element, value);
  element.dispatchEvent(new Event('input', { bubbles: true }));
  element.dispatchEvent(new Event('change', { bubbles: true }));
}

async function flushReact() {
  await act(async () => {
    await Promise.resolve();
  });
}

jest.mock('next/navigation', () => ({
  __esModule: true,
  useSearchParams: () => searchParams,
}));

jest.mock('next-intl', () => ({
  __esModule: true,
  useLocale: () => 'en',
  useTranslations: (namespace?: string) => t(namespace),
}));

jest.mock('@/navigation', () => ({
  __esModule: true,
  Link: ({ href, children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a href={String(href)} {...props}>{children}</a>
  ),
  useRouter: () => ({ push }),
}));

jest.mock('@/lib/posthog', () => ({
  __esModule: true,
  posthog: {
    alias: jest.fn(),
    capture: jest.fn(),
    identify: jest.fn(),
  },
}));

jest.mock('@/lib/supabase', () => ({
  __esModule: true,
  createClientComponentClient: () => ({
    auth: { signUp, signInWithPassword },
  }),
}));

describe('AuthForm anonymous ATS session handoff', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    push.mockClear();
    signUp.mockReset();
    searchParams = new URLSearchParams('session_id=session-1&next=/dashboard');
    window.localStorage.clear();
    window.sessionStorage.clear();
    // The checker stores the id of the check it ran in this browser.
    window.localStorage.setItem('ats_session_id', 'session-1');
    global.fetch = jest.fn(async () => ({
      ok: true,
      text: async () => '',
    } as Response)) as unknown as typeof fetch;
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    jest.restoreAllMocks();
  });

  it('passes the anonymous session through email callback and converts it for immediate signups', async () => {
    (signUp as any).mockResolvedValue({
      data: {
        user: {
          id: 'user-1',
          email: 'nadav@example.com',
          created_at: '2026-07-03T09:00:00.000Z',
          email_confirmed_at: '2026-07-03T09:00:00.000Z',
        },
        session: {
          access_token: 'access-token-1',
        },
      },
      error: null,
    });

    const { AuthForm } = require('@/components/auth/auth-form');
    await act(async () => {
      root.render(<AuthForm mode="signup" />);
    });

    await act(async () => {
      changeValue(container.querySelector('#fullName') as HTMLInputElement, 'Nadav Yigal');
      changeValue(container.querySelector('#email') as HTMLInputElement, 'nadav@example.com');
      changeValue(container.querySelector('#password') as HTMLInputElement, 'password123');
    });

    await act(async () => {
      container.querySelector('form')?.dispatchEvent(new Event('submit', {
        bubbles: true,
        cancelable: true,
      }));
    });
    await flushReact();

    const signUpArgs = (signUp as any).mock.calls[0][0];
    expect(signUpArgs.options.emailRedirectTo).toContain('/auth/callback?');
    expect(signUpArgs.options.emailRedirectTo).toContain('session_id=session-1');
    expect(signUpArgs.options.emailRedirectTo).toContain('next=%2Fdashboard');
    expect(window.localStorage.getItem('ats_session_id')).toBeNull();
    expect(global.fetch).toHaveBeenCalledWith('/api/public/convert-session', expect.objectContaining({
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer access-token-1',
      },
      body: JSON.stringify({ sessionId: 'session-1' }),
    }));
    expect(push).toHaveBeenCalledWith('/dashboard');
  });

  async function signIn() {
    (signInWithPassword as any).mockResolvedValue({
      data: { user: { id: 'user-1', email: 'user@example.com' }, session: { access_token: 'token-1' } },
      error: null,
    });
    const { AuthForm } = require('@/components/auth/auth-form');
    await act(async () => root.render(<AuthForm mode="signin" />));
    await act(async () => {
      container.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    await flushReact();
  }

  it('carries the check into an existing account on sign-in', async () => {
    searchParams = new URLSearchParams('session_id=session-1&next=/dashboard/resume');
    await signIn();
    expect(global.fetch).toHaveBeenCalledWith('/api/public/convert-session', expect.objectContaining({
      body: JSON.stringify({ sessionId: 'session-1' }),
    }));
    expect(push).toHaveBeenCalledWith('/dashboard/resume');
  });

  it.each(['signin', 'signup'])('ignores a check id from a crafted %s link', async (mode) => {
    searchParams = new URLSearchParams('session_id=attacker-session');
    window.localStorage.removeItem('ats_session_id');
    if (mode === 'signin') {
      await signIn();
    } else {
      (signUp as any).mockResolvedValue({
        data: { user: { id: 'user-1', email_confirmed_at: '2026-07-03T09:00:00.000Z' }, session: null }, error: null,
      });
      const { AuthForm } = require('@/components/auth/auth-form');
      await act(async () => root.render(<AuthForm mode="signup" />));
      await act(async () => {
        container.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      });
      await flushReact();
      expect(JSON.stringify((signUp as any).mock.calls)).not.toContain('attacker-session');
    }
    expect(global.fetch).not.toHaveBeenCalled();
    expect(push).toHaveBeenCalledWith('/dashboard');
  });

  it("does not import an earlier visitor's check on a plain sign-up", async () => {
    searchParams = new URLSearchParams();
    window.localStorage.setItem('ats_session_id', 'earlier-visitor');
    (signUp as any).mockResolvedValue({
      data: { user: { id: 'user-1', email_confirmed_at: '2026-07-03T09:00:00.000Z' }, session: null }, error: null,
    });
    const { AuthForm } = require('@/components/auth/auth-form');
    await act(async () => root.render(<AuthForm mode="signup" />));
    await act(async () => {
      container.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    await flushReact();
    // Neither now nor through the confirmation email.
    expect(JSON.stringify((signUp as any).mock.calls)).not.toContain('earlier-visitor');
    expect(global.fetch).not.toHaveBeenCalled();
    expect(push).toHaveBeenCalledWith('/dashboard');
  });

  it('keeps the check for a retry when it could not be carried over', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    global.fetch = jest.fn(async () => ({ ok: false, status: 500, text: async () => '' })) as unknown as typeof fetch;
    await signIn();
    const { readPendingAtsSession } = require('@/lib/convert-ats-session');
    expect(readPendingAtsSession('user-1')).toBe('session-1');
    expect(readPendingAtsSession('user-2')).toBeNull();
    expect(push).toHaveBeenCalledWith('/dashboard');
  });

  it('does not hold up sign-in when carrying the check hangs', async () => {
    jest.useFakeTimers();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      global.fetch = jest.fn((_url: unknown, init: any) => new Promise((_resolve, reject) => {
        init.signal.addEventListener('abort', () => reject(new Error('aborted')));
      })) as unknown as typeof fetch;
      await signIn();
      expect(push).not.toHaveBeenCalled();
      await act(async () => { await jest.advanceTimersByTimeAsync(8000); });
      expect(push).toHaveBeenCalledWith('/dashboard');
    } finally {
      jest.useRealTimers();
    }
  });

  it('keeps the button disabled while the next page opens', async () => {
    await signIn();
    expect((container.querySelector('button[type="submit"]') as HTMLButtonElement).disabled).toBe(true);
  });

  it('does not convert a leftover stored check on an ordinary sign-in', async () => {
    searchParams = new URLSearchParams();
    window.localStorage.setItem('ats_session_id', 'old-session');
    await signIn();
    expect(global.fetch).not.toHaveBeenCalled();
    expect(push).toHaveBeenCalledWith('/dashboard');
  });

  it.each([
    'https://evil.example', '//evil.example', '/\\evil.example', '/\t/evil.example', '/\n/evil.example', '/.//evil.example',
  ])('never leaves the site for next=%s', async (next) => {
    searchParams = new URLSearchParams({ next });
    await signIn();
    expect(push).toHaveBeenCalledWith('/dashboard');
  });

  it.each(['signup', 'signin'])('keeps the check when switching away from %s', async (mode) => {
    const { AuthForm } = require('@/components/auth/auth-form');
    await act(async () => root.render(<AuthForm mode={mode} />));
    const target = mode === 'signup' ? '/auth/signin' : '/auth/signup';
    const href = container.querySelector(`a[href^="${target}"]`)?.getAttribute('href');
    expect(href).toBe(`${target}?session_id=session-1&next=%2Fdashboard`);
  });
});
