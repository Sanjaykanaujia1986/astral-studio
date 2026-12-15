/**
 * Minimal, typed message formatting.
 *
 * Deliberately not a general i18n framework. The needs here are narrow —
 * interpolation, plural selection, and locale-aware number/date formatting —
 * and all three are covered by platform `Intl`, which already ships correct
 * plural rules for every locale including Gujarati and Hindi. Pulling in a
 * runtime to re-implement that would add weight without adding correctness.
 *
 * Supported syntax:
 *   {name}                                    simple interpolation
 *   {count, plural, one {# thing} other {# things}}   ICU-style plural
 *
 * Inside a plural branch, `#` is replaced by the locale-formatted count.
 */
import { en, type Catalog, type MessageKey } from './locales/en.js';

export type LocaleCode = 'en' | 'gu' | 'hi';

export interface LocaleDefinition {
  readonly code: LocaleCode;
  /** Name of the language IN that language, which is how a picker should read. */
  readonly nativeName: string;
  readonly englishName: string;
  /** BCP-47 tag for Intl. */
  readonly intlTag: string;
  readonly catalog: Catalog;
  /**
   * False when the copy has not yet been checked by a fluent speaker.
   * Surfaced in the language picker rather than hidden, so nobody mistakes a
   * draft translation for a reviewed one.
   */
  readonly reviewed: boolean;
}

export type MessageParams = Readonly<Record<string, string | number>>;

const PLURAL_START = /\{(\w+)\s*,\s*plural\s*,\s*/;

/**
 * The first plural block in a message, found by counting braces, so text may
 * follow it: `{n, plural, one {# day} other {# days}} left out.` (0.93).
 * Before, a plural was read only when it ended the message, and such a
 * message was shown raw.
 */
function pluralBlock(text: string): { start: number; end: number; variable: string; body: string } | null {
  const m = PLURAL_START.exec(text);
  if (!m) return null;
  let depth = 0;
  for (let i = m.index; i < text.length; i += 1) {
    if (text[i] === '{') depth += 1;
    else if (text[i] === '}') {
      depth -= 1;
      if (depth === 0) return { start: m.index, end: i + 1, variable: m[1]!, body: text.slice(m.index + m[0].length, i) };
    }
  }
  return null;
}

/**
 * Parse the branches of a plural message: `one {…} other {…}`.
 * Brace-counting rather than a regex, so a branch may itself contain braces.
 */
function parseBranches(source: string): Map<string, string> {
  const branches = new Map<string, string>();
  let index = 0;

  while (index < source.length) {
    while (index < source.length && /\s/.test(source[index]!)) index++;

    let nameEnd = index;
    while (nameEnd < source.length && /[\w=]/.test(source[nameEnd]!)) nameEnd++;
    const name = source.slice(index, nameEnd);
    if (!name) break;

    while (nameEnd < source.length && /\s/.test(source[nameEnd]!)) nameEnd++;
    if (source[nameEnd] !== '{') break;

    let depth = 0;
    let end = nameEnd;
    for (; end < source.length; end++) {
      if (source[end] === '{') depth++;
      else if (source[end] === '}') {
        depth--;
        if (depth === 0) break;
      }
    }
    branches.set(name, source.slice(nameEnd + 1, end));
    index = end + 1;
  }

  return branches;
}

/**
 * Render one message template.
 *
 * A missing parameter leaves its placeholder visibly intact rather than
 * printing "undefined" — a visible `{name}` in the UI is an obvious bug report,
 * whereas "undefined" reads like content.
 */
export function formatMessage(
  template: string,
  params: MessageParams | undefined,
  intlTag: string,
): string {
  let text = template;

  const block = pluralBlock(text);
  if (block) {
    const { variable, body } = block;
    const rawCount = params?.[variable];
    const count = typeof rawCount === 'number' ? rawCount : Number(rawCount ?? 0);

    const branches = parseBranches(body);
    // An exact match like `=0` wins over the plural category, per ICU.
    const category = new Intl.PluralRules(intlTag).select(count);
    const chosen = branches.get(`=${count}`) ?? branches.get(category) ?? branches.get('other') ?? '';

    text = text.slice(0, block.start) + chosen.replace(/#/g, new Intl.NumberFormat(intlTag).format(count)) + text.slice(block.end);
  }

  return text.replace(/\{(\w+)\}/g, (whole, name: string) => {
    const value = params?.[name];
    if (value === undefined) return whole;
    return typeof value === 'number' ? new Intl.NumberFormat(intlTag).format(value) : value;
  });
}

export interface Translator {
  readonly locale: LocaleDefinition;
  /** Translate a key, interpolating parameters. */
  t: (key: MessageKey, params?: MessageParams) => string;
  /** Locale-aware number formatting. */
  n: (value: number, options?: Intl.NumberFormatOptions) => string;
  /** Locale-aware date formatting from an ISO string. */
  d: (iso: string, options?: Intl.DateTimeFormatOptions) => string;
}

export function createTranslator(locale: LocaleDefinition): Translator {
  return {
    locale,
    t(key, params) {
      // English is the fallback for a key somehow absent at runtime. The types
      // make that impossible at build time, but a hand-edited catalogue loaded
      // dynamically should degrade to English rather than to a raw key.
      const template = locale.catalog[key] ?? en[key];
      if (template === undefined) return key;
      return formatMessage(template, params, locale.intlTag);
    },
    n(value, options) {
      return new Intl.NumberFormat(locale.intlTag, options).format(value);
    },
    d(iso, options) {
      const date = new Date(iso);
      if (Number.isNaN(date.getTime())) return iso;
      // Hindi and Gujarati read the 24-hour clock: CLDR's day periods for them
      // are the Latin "am"/"pm", which would put English back into the page.
      const opts = locale.code === 'en' ? options : { hourCycle: 'h23' as const, ...options };
      return new Intl.DateTimeFormat(locale.intlTag, opts).format(date);
    },
  };
}
