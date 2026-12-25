import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockUser = { id: 'user-1', user_metadata: {} };
jest.mock('next-intl', () => ({ __esModule: true, useTranslations: () => (key: string) => key }));
jest.mock('next/navigation', () => ({ __esModule: true, useSearchParams: () => new URLSearchParams() }));
jest.mock('@/navigation', () => ({
  __esModule: true,
  Link: ({ href, children }: any) => <a href={String(href)}>{children}</a>,
  useRouter: () => ({ push: jest.fn() }),
}));
jest.mock('@/components/providers/auth-provider', () => ({
  __esModule: true,
  useAuth: () => ({ user: mockUser, loading: false }),
}));
jest.mock('@/lib/posthog', () => ({ __esModule: true, posthog: { capture: jest.fn() } }));

describe('dashboard: a check that did not come with the sign-in', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    jest.spyOn(console, 'error').mockImplementation(() => {});
    window.sessionStorage.clear();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    jest.restoreAllMocks();
  });

  it('says so, and a retry brings it in', async () => {
    let up = false;
    global.fetch = jest.fn(async (_url: unknown, init?: any) => (init?.method === 'POST'
      ? { ok: up, status: up ? 200 : 500, text: async () => '' }
      : { ok: true, status: 200, json: async () => ({ scoreData: up ? { ats_score: 61, ats_suggestions: [] } : null }) }
    )) as unknown as typeof fetch;
    const { savePendingAtsSession, readPendingAtsSession } = require('@/lib/convert-ats-session');
    savePendingAtsSession('user-1', 'session-1');

    const DashboardPage = require('@/app/[locale]/dashboard/page').default;
    await act(async () => root.render(<DashboardPage />));
    const retry = container.querySelector('[data-testid="carryover-retry"]') as HTMLButtonElement;
    expect(retry).toBeTruthy();

    up = true;
    await act(async () => retry.click());
    expect(container.querySelector('[data-testid="carryover-retry"]')).toBeNull();
    expect(container.textContent).toContain('conversion.title');
    expect(readPendingAtsSession('user-1')).toBeNull();
  });
});
