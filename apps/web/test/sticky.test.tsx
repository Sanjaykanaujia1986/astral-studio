/**
 * What the reader last entered on a Financial astrology tab is kept (0.63):
 * it survives the tab being closed and reopened, a stored value that no longer
 * passes its check is ignored, and sign-out forgets it.
 */
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import type { JSX } from 'react';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { useSticky, useStickyForm, clearSticky, isDate, oneOf } from '../src/state/sticky.js';

function Field(): JSX.Element {
  const [v, setV] = useSticky('test.varga', 'D1', oneOf(['D1', 'D9']));
  return <button type="button" onClick={() => setV((x) => (x === 'D1' ? 'D9' : 'D1'))}>{v}</button>;
}

interface Form { readonly scope: string; readonly from: string | null; readonly count: number; readonly rule: { readonly id: string } }
const DEFAULTS: Form = { scope: 'date', from: null, count: 5, rule: { id: 'v1' } };
function FormView(): JSX.Element {
  const [f, setF] = useStickyForm<Form>('test.form', DEFAULTS, (x) => x.from === null || isDate(x.from));
  return <button type="button" onClick={() => setF({ ...f, scope: 'range', from: '2026-01-05' })}>{`${f.scope} ${f.from} ${f.count} ${f.rule.id}`}</button>;
}

beforeEach(() => { localStorage.clear(); });
afterEach(cleanup);

describe('remembered fields (0.63)', () => {
  it('keeps a changed value after the field is closed and opened again', () => {
    const first = render(<Field />);
    expect(screen.getByRole('button').textContent).toBe('D1');
    fireEvent.click(screen.getByRole('button'));
    first.unmount();
    render(<Field />);
    expect(screen.getByRole('button').textContent).toBe('D9');
  });

  it('stores nothing until the reader changes something', () => {
    render(<Field />);
    expect(localStorage.length).toBe(0);
  });

  it('ignores a stored value that no longer passes its check', () => {
    localStorage.setItem('astro.sticky.test.varga', JSON.stringify('D99'));
    render(<Field />);
    expect(screen.getByRole('button').textContent).toBe('D1');
  });

  it('takes a form field only when it has its default’s kind, never an object field, and drops a form that fails its check', () => {
    localStorage.setItem('astro.sticky.test.form', JSON.stringify({ scope: 'range', from: '2026-02-02', count: 'many', rule: { id: 'forged' } }));
    const a = render(<FormView />);
    expect(screen.getByRole('button').textContent).toBe('range 2026-02-02 5 v1');
    a.unmount();
    localStorage.setItem('astro.sticky.test.form', JSON.stringify({ scope: 'range', from: 'not a date' }));
    const b = render(<FormView />);
    expect(screen.getByRole('button').textContent).toBe('date null 5 v1');
    fireEvent.click(screen.getByRole('button'));
    b.unmount();
    render(<FormView />);
    expect(screen.getByRole('button').textContent).toBe('range 2026-01-05 5 v1');
  });

  it('forgets everything on sign-out, and nothing else in storage', () => {
    localStorage.setItem('astro.sticky.test.varga', JSON.stringify('D9'));
    localStorage.setItem('astro.fa.diaryPick', 'nifty50');
    clearSticky();
    expect(localStorage.getItem('astro.sticky.test.varga')).toBeNull();
    expect(localStorage.getItem('astro.fa.diaryPick')).toBe('nifty50');
  });
});
