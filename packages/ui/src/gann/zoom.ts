/**
 * How big a Gann figure is shown on the page (0.80).
 *
 * Each figure is drawn at a size where its numbers are readable (about 12px),
 * however many rings it has; the page then shows it at a zoom: a number (1 is
 * that reading size; the box round it scrolls) or 'fit' (the whole figure in
 * the box's width, the text as small as that makes it). Without a zoom the
 * figure keeps its earlier behaviour, for any other caller.
 */
import type { CSSProperties } from 'react';

export type FigureZoom = number | 'fit';

/** Largest side, in SVG units, a figure is drawn at; past it the text shrinks instead. */
export const FIGURE_MAX_SIZE = 3200;

/** The point size the figures' numbers are drawn at when there is room. */
export const READABLE_FONT = 12;

export function figureStyle(width: number, zoom: FigureZoom | undefined, keepReadable: boolean): CSSProperties {
  if (zoom === 'fit') return { width: '100%', maxWidth: `${width}px`, height: 'auto', display: 'block' };
  if (typeof zoom === 'number') return { width: `${Math.round(width * zoom)}px`, maxWidth: 'none', height: 'auto', display: 'block' };
  return { maxWidth: `${width}px`, ...(keepReadable ? { minWidth: `${Math.round(width * 0.85)}px` } : {}), height: 'auto', display: 'block' };
}
