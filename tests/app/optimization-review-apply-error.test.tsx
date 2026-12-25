import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

const push = jest.fn();
const translate = (key: string) => key;

jest.mock('next/navigation', () => ({ useParams: () => ({ id: 'review-1' }) }));
jest.mock('next-intl', () => ({ useTranslations: () => translate }));
jest.mock('@/navigation', () => ({
  Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
  useRouter: () => ({ push }),
}));
jest.mock('@/components/design/DesignRenderer', () => ({ DesignRenderer: () => null }));
jest.mock('@/components/ats/CompactATSScoreCard', () => ({ CompactATSScoreCard: () => null }));
jest.mock('@/components/optimization/ReadinessOverview', () => ({ ReadinessOverview: () => null }));
jest.mock('@/lib/optimization-review', () => ({ buildResumeFromApprovedGroups: () => null }));
jest.mock('@/components/optimization-review/ReviewChangeCard', () => ({
  ReviewChangeCard: ({ group, selected, onToggle }: any) => (
    <button data-testid={`change-${group.id}`} aria-pressed={selected} onClick={() => onToggle(group.id)} />
  ),
}));

const review = {
  id: 'review-1',
  original_resume_json: {},
  ats_preview_json: null,
  grouped_changes_json: [
    { id: 'summary', title: 'Summary', summary: 'Summary' },
    { id: 'skills', title: 'Skills', summary: 'Skills' },
  ],
};

describe('review page when saving fails', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(async () => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    push.mockClear();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    global.fetch = jest.fn(async (url: string) =>
      String(url).endsWith('/apply')
        ? { ok: false, json: async () => ({ error: 'Could not save' }) }
        : { ok: true, json: async () => ({ review, resume: null, jobDescription: null }) }
    ) as unknown as typeof fetch;
    const Page = require('@/app/[locale]/dashboard/optimization-reviews/[id]/page').default;
    await act(async () => root.render(<Page />));
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  const pressed = (id: string) =>
    container.querySelector(`[data-testid="change-${id}"]`)?.getAttribute('aria-pressed');

  it('keeps the page and the choices, and shows the error', async () => {
    await act(async () => (container.querySelector('[data-testid="change-skills"]') as HTMLElement).click());
    await act(async () => (container.querySelector('[data-testid="apply-review-bottom"]') as HTMLElement).click());

    expect(container.querySelector('[role="alert"]')?.textContent).toContain('Could not save');
    expect(pressed('summary')).toBe('true');
    expect(pressed('skills')).toBe('false');
    expect(push).not.toHaveBeenCalled();
  });
});
