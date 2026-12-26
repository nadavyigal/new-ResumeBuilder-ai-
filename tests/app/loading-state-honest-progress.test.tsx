import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

jest.mock('next-intl', () => ({
  __esModule: true,
  useTranslations: () => (key: string, values?: Record<string, unknown>) =>
    values ? `${key} ${Object.values(values).join(' ')}%` : key,
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { LoadingState } = require('@/components/landing/LoadingState') as typeof import('@/components/landing/LoadingState');

/**
 * The check is one request with no progress events. The screen used to run on a
 * 1.2s timer and say "100% complete" after 3.6s of a 20-30s wait.
 */
describe('LoadingState', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    jest.useFakeTimers();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => root.render(<LoadingState />));
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    jest.useRealTimers();
  });

  it('never claims a percentage while the check is running', () => {
    for (let second = 0; second < 40; second += 1) {
      act(() => { jest.advanceTimersByTime(1000); });
      expect(container.textContent).not.toMatch(/%/);
    }
  });

  it('never marks a step as finished on a timer', () => {
    const marks = () => container.querySelectorAll('svg').length;
    const before = marks();
    const steps = container.querySelector('ul')?.innerHTML;
    act(() => { jest.advanceTimersByTime(40_000); });
    expect(container.textContent).toContain('steps.improvements');
    expect(marks()).toBe(before);
    expect(container.querySelector('ul')?.innerHTML).toBe(steps);
  });

  it('shows the real elapsed time', () => {
    const elapsed = () => container.querySelector('[data-testid="loading-elapsed"]')?.textContent;
    expect(elapsed()).toBe('0:00');
    act(() => { jest.advanceTimersByTime(12_000); });
    expect(elapsed()).toBe('0:12');
    act(() => { jest.advanceTimersByTime(53_000); });
    expect(elapsed()).toBe('1:05');
  });

  it('announces the check once, after the empty status region is on the page', () => {
    // Screen readers announce changes to a live region, not text it mounts with.
    const status = container.querySelector('[role="status"]');
    expect(status?.textContent).toBe('');
    act(() => { jest.advanceTimersByTime(1000); });
    expect(container.querySelector('[role="status"]')).toBe(status);
    expect(status?.textContent).toBe('title. subtitle');
    act(() => { jest.advanceTimersByTime(40_000); });
    expect(status?.textContent).toBe('title. subtitle');
  });
});
