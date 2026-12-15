/**
 * Saved templates and annotations for Gann Lab.
 *
 * Both kept in this browser, for the reason the alerts are: a template is a
 * set of working preferences and an annotation is a private note about
 * someone's own trading, and neither is something to ship to a database
 * unasked.
 *
 * Both are validated on load rather than trusted. A stored entry written by
 * an older version, or edited by hand, would otherwise reach the figures and
 * fail where the cause is much harder to see than here.
 */
import { create } from 'zustand';
import type { FanDirection, SpiralDirection } from '@astro/gann';

/** Everything the workspace needs to reproduce a drawing. */
export interface GannTemplateSettings {
  readonly layout: 'square' | 'circle' | 'polygon';
  readonly originValue: number;
  readonly increment: number;
  readonly rings: number;
  readonly direction: SpiralDirection;
  readonly divisions: number;
  readonly sides: number;
  readonly priceUnits: number;
  readonly timeUnits: number;
  readonly fanDirection: FanDirection;
  readonly anchorIndex: number | null;
  readonly showGrid: boolean;
  readonly pricePerCell: number;
  readonly barsPerCell: number;
  readonly gridSize: number;
  /** The planetary projection (0.82). Absent from templates saved before then. */
  readonly projection?: GannProjectionSettings;
}

export interface GannProjectionSettings {
  readonly method: 'linear' | 'square';
  readonly unitsPerDegree: number;
  readonly turns: number;
  readonly rootStep: number;
  readonly rootSign: 'plus' | 'minus';
  /** Null: the base price follows the square's centre. */
  readonly basePrice: number | null;
  readonly baseLongitude: number;
  /** The square method's start price (0.84); null follows the close. Absent before 0.84: null. */
  readonly startPrice: number | null;
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** A stored projection only if every field is usable; a damaged one is dropped, not half applied. */
export function readProjection(raw: unknown): GannProjectionSettings | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const p = raw as Record<string, unknown>;
  if ((p.method !== 'linear' && p.method !== 'square') || (p.rootSign !== 'plus' && p.rootSign !== 'minus')) return undefined;
  if (!finite(p.unitsPerDegree) || !finite(p.turns) || !Number.isInteger(p.turns) || !finite(p.rootStep) || p.rootStep < 0 || !finite(p.baseLongitude)) return undefined;
  if (p.basePrice !== null && !finite(p.basePrice)) return undefined;
  const startPrice = p.startPrice === undefined || p.startPrice === null ? null : p.startPrice;
  if (startPrice !== null && (!finite(startPrice) || startPrice < 0)) return undefined;
  return {
    method: p.method, unitsPerDegree: p.unitsPerDegree, turns: p.turns, rootStep: p.rootStep,
    rootSign: p.rootSign, basePrice: p.basePrice as number | null, baseLongitude: p.baseLongitude, startPrice,
  };
}

export interface GannTemplate {
  readonly id: string;
  readonly name: string;
  readonly savedIso: string;
  readonly settings: GannTemplateSettings;
}

/**
 * A note pinned to a place on a drawing.
 *
 * `chart` notes are pinned to a bar and a price, which is where the reader
 * put them; `square` notes to a value, which is what the spiral is made of.
 * Pinning both to pixels would move every note the first time the figure was
 * resized.
 */
export type GannAnnotation =
  | {
      readonly id: string;
      readonly kind: 'chart';
      readonly text: string;
      readonly barIndex: number;
      readonly price: number;
      readonly createdIso: string;
    }
  | {
      readonly id: string;
      readonly kind: 'square';
      readonly text: string;
      readonly value: number;
      readonly createdIso: string;
    };

const TEMPLATE_KEY = 'astro.gann.templates';
const ANNOTATION_KEY = 'astro.gann.annotations';

function newId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function read<T>(key: string, valid: (entry: unknown) => entry is T): readonly T[] {
  try {
    const raw = globalThis.localStorage?.getItem(key);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(valid) : [];
  } catch {
    return [];
  }
}

function write(key: string, value: unknown): void {
  try {
    globalThis.localStorage?.setItem(key, JSON.stringify(value));
  } catch {
    /* the entry simply will not survive a reload */
  }
}

function isTemplate(entry: unknown): entry is GannTemplate {
  if (typeof entry !== 'object' || entry === null) return false;
  const t = entry as Partial<GannTemplate>;
  return typeof t.id === 'string'
    && typeof t.name === 'string'
    && typeof t.settings === 'object' && t.settings !== null
    // The one field a drawing cannot be rebuilt without.
    && typeof (t.settings as Partial<GannTemplateSettings>).originValue === 'number';
}

function isAnnotation(entry: unknown): entry is GannAnnotation {
  if (typeof entry !== 'object' || entry === null) return false;
  const a = entry as Partial<GannAnnotation>;
  if (typeof a.id !== 'string' || typeof a.text !== 'string') return false;
  if (a.kind === 'chart') {
    return typeof a.barIndex === 'number' && Number.isFinite(a.barIndex)
      && typeof a.price === 'number' && Number.isFinite(a.price);
  }
  if (a.kind === 'square') {
    return typeof a.value === 'number' && Number.isFinite(a.value);
  }
  return false;
}

/**
 * Omit that distributes over a union.
 *
 * A plain `Omit<GannAnnotation, 'id' | 'createdIso'>` collapses the union to
 * the keys the two members share, so `value` and `barIndex` both disappear
 * and the caller can pass neither. Distributing keeps each member whole.
 */
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

export type NewAnnotation = DistributiveOmit<GannAnnotation, 'id' | 'createdIso'>;

interface WorkspaceState {
  readonly templates: readonly GannTemplate[];
  readonly annotations: readonly GannAnnotation[];
  saveTemplate: (name: string, settings: GannTemplateSettings) => void;
  deleteTemplate: (id: string) => void;
  addAnnotation: (annotation: NewAnnotation) => void;
  deleteAnnotation: (id: string) => void;
  /** Undo a removal: back at its old place, unless it is already there (0.48). */
  restoreTemplate: (template: GannTemplate, index: number) => void;
  restoreAnnotation: (annotation: GannAnnotation, index: number) => void;
}

export const useGannWorkspace = create<WorkspaceState>((set, get) => ({
  templates: read(TEMPLATE_KEY, isTemplate),
  annotations: read(ANNOTATION_KEY, isAnnotation),

  saveTemplate(name, settings) {
    const trimmed = name.trim();
    if (!trimmed) return;
    // Saving under an existing name replaces it: two templates called
    // "working" would be indistinguishable in the list.
    const without = get().templates.filter((t) => t.name !== trimmed);
    const next = [
      ...without,
      { id: newId(), name: trimmed, savedIso: new Date().toISOString(), settings },
    ];
    set({ templates: next });
    write(TEMPLATE_KEY, next);
  },

  deleteTemplate(id) {
    const next = get().templates.filter((t) => t.id !== id);
    set({ templates: next });
    write(TEMPLATE_KEY, next);
  },

  addAnnotation(annotation) {
    if (!annotation.text.trim()) return;
    const next = [
      ...get().annotations,
      { ...annotation, id: newId(), createdIso: new Date().toISOString() } as GannAnnotation,
    ];
    set({ annotations: next });
    write(ANNOTATION_KEY, next);
  },

  deleteAnnotation(id) {
    const next = get().annotations.filter((a) => a.id !== id);
    set({ annotations: next });
    write(ANNOTATION_KEY, next);
  },

  restoreTemplate(template, index) {
    const current = get().templates;
    // A template saved since under the same name is newer work; undo does not overwrite it.
    if (current.some((t) => t.id === template.id || t.name === template.name)) return;
    const next = [...current];
    next.splice(Math.min(index, next.length), 0, template);
    set({ templates: next });
    write(TEMPLATE_KEY, next);
  },

  restoreAnnotation(annotation, index) {
    const current = get().annotations;
    if (current.some((a) => a.id === annotation.id)) return;
    const next = [...current];
    next.splice(Math.min(index, next.length), 0, annotation);
    set({ annotations: next });
    write(ANNOTATION_KEY, next);
  },
}));
