/**
 * A sentence for an engine failure (0.103). A coded error says what the reader
 * can change (a date outside 3000 BCE – 3000 CE, an asteroid past its files);
 * anything else is logged for a developer and shown as "Something went wrong".
 */
import type { EngineErrorCode } from '@astro/engine';
import type { MessageKey } from '@astro/i18n';

const CODES = [
  'timeDoesNotExist', 'unknownTimeZone', 'implausibleOffset', 'dateOutOfRange',
  'houseSystemUndefined', 'invalidCoordinates', 'frameUnsupported', 'bodyOutsideFiles',
] as const satisfies readonly EngineErrorCode[];
// Every engine code is listed: a new one fails the build here until it has a message.
const EVERY: Exclude<EngineErrorCode, (typeof CODES)[number]> extends never ? true : never = true;
void EVERY;

const KNOWN: ReadonlySet<string> = new Set(CODES);

/** The engine's code on an error, when it is one of its own. */
export function engineErrorCode(cause: unknown): EngineErrorCode | null {
  const code = (cause as { code?: unknown } | null)?.code;
  return typeof code === 'string' && KNOWN.has(code) ? (code as EngineErrorCode) : null;
}

/** The message key for a failure; uncoded ones are logged under `context`. */
export function engineErrorKey(cause: unknown, context: string): MessageKey {
  const code = engineErrorCode(cause);
  if (code) return `error.${code}` as MessageKey;
  console.error(context, cause);
  return 'error.unknown';
}
