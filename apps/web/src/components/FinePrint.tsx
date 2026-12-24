/**
 * A note in one plain line, with the rest a tap away (0.102).
 *
 * Pages carried up to a dozen explanatory paragraphs in fine print, so the
 * one line a reader needed sat among several they did not. The first sentence
 * stays in view; anything after it opens under "More". A note of one sentence
 * shows as it always did. Sentences end at ".", "!", "?" or the Devanagari and
 * Gujarati full stop "।", so Hindi and Gujarati split the same way.
 */
import type { JSX } from 'react';
import { useTranslator } from '@astro/i18n';

/** The first sentence and the rest, split at the first full stop followed by a space. */
export function splitFirstSentence(text: string): readonly [string, string] {
  const match = /^(.+?[.!?।])\s+(\S[\s\S]*)$/u.exec(text.trim());
  if (!match) return [text.trim(), ''];
  return [match[1]!, match[2]!];
}

export function FinePrint({ text, className = '' }: { readonly text: string; readonly className?: string }): JSX.Element {
  const { t } = useTranslator();
  const [first, rest] = splitFirstSentence(text);
  if (!rest) return <p className={`as-fineprint ${className}`}>{first}</p>;
  return (
    <details className={`as-fineprint as-more ${className}`} data-part="fineprint">
      <summary>
        <span>{first}</span>{' '}
        <span className="as-more-toggle">{t('fineprint.more')}</span>
      </summary>
      <p className="mt-1">{rest}</p>
    </details>
  );
}

/*
 * Printing opens every note first: the Kundli booklet prints these sections,
 * and a closed note would leave its explanation off the paper.
 */
if (typeof window !== 'undefined') {
  window.addEventListener('beforeprint', () => {
    for (const el of document.querySelectorAll<HTMLDetailsElement>('details.as-more')) el.open = true;
  });
}
