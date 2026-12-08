/**
 * The box a Gann figure is shown in, with its zoom (0.80).
 *
 * The figures are drawn so their numbers are readable (about 12px) however
 * many rings they have, so a big square or spiral is bigger than the page.
 * Rather than shrink the text until it cannot be read, the figure stays at
 * reading size inside a box that scrolls both ways and can be dragged with
 * the mouse; − and + zoom out and in, 100% returns to reading size, and Fit
 * shows the whole figure across the box at whatever size that takes. The
 * choice is remembered in this browser.
 */
import { useLayoutEffect, useRef, useState, type JSX, type ReactNode, type RefObject, type PointerEvent } from 'react';
import { useTranslator } from '@astro/i18n';
import type { FigureZoom } from '@astro/ui';
import { useSticky } from '../../state/sticky.js';

export const ZOOM_STEPS: readonly number[] = [0.5, 0.67, 0.8, 1, 1.25, 1.5, 2];

/** The next step in or out from a zoom; `current` is the scale on screen (a Fit works out to one). */
export function stepZoom(current: number, direction: 1 | -1): number {
  if (direction > 0) return ZOOM_STEPS.find((s) => s > current + 1e-6) ?? ZOOM_STEPS[ZOOM_STEPS.length - 1]!;
  return [...ZOOM_STEPS].reverse().find((s) => s < current - 1e-6) ?? ZOOM_STEPS[0]!;
}

const acceptZoom = (v: unknown): boolean => v === 'fit' || (typeof v === 'number' && ZOOM_STEPS.includes(v));

/** The scale the figure in `box` is shown at: its width on screen over its drawn width. */
function scaleOnScreen(box: HTMLElement | null): number | null {
  const svg = box?.querySelector('svg');
  const drawn = svg?.viewBox.baseVal.width;
  if (!svg || !drawn) return null;
  return svg.getBoundingClientRect().width / drawn;
}

const BUTTON = 'min-w-9 px-3 py-1.5 text-sm first:rounded-l-md last:rounded-r-md disabled:opacity-40';

export function FigureViewport({ boxRef, children }: {
  boxRef: RefObject<HTMLDivElement | null>;
  children: (zoom: FigureZoom) => ReactNode;
}): JSX.Element {
  const { t } = useTranslator();
  const [zoom, setZoom] = useSticky<FigureZoom>('gann.zoom', 1, acceptZoom);
  const drag = useRef<{ x: number; y: number; left: number; top: number; id: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  // What a Fit works out to, read after layout and again when the box is resized or the figure changes.
  const [fitScale, setFitScale] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (zoom !== 'fit') return;
    const update = () => {
      const s = scaleOnScreen(boxRef.current);
      setFitScale((prev) => (prev !== null && s !== null && Math.abs(prev - s) < 1e-3 ? prev : s));
    };
    update();
    if (typeof ResizeObserver === 'undefined' || !boxRef.current) return;
    const observer = new ResizeObserver(update);
    observer.observe(boxRef.current);
    return () => observer.disconnect();
  });
  const current = (): number => (zoom === 'fit' ? scaleOnScreen(boxRef.current) ?? 1 : zoom);
  const fitPercent = zoom === 'fit' ? fitScale : null;
  const shown = zoom === 'fit'
    ? (fitPercent ? t('gann.zoom.fitAt', { percent: Math.round(fitPercent * 100) }) : t('gann.zoom.fit'))
    : `${Math.round(zoom * 100)}%`;

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    const box = boxRef.current;
    if (!box || e.pointerType !== 'mouse' || e.button !== 0) return;
    if (box.scrollWidth <= box.clientWidth && box.scrollHeight <= box.clientHeight) return;
    drag.current = { x: e.clientX, y: e.clientY, left: box.scrollLeft, top: box.scrollTop, id: e.pointerId };
    box.setPointerCapture(e.pointerId);
    setDragging(true);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const box = boxRef.current; const d = drag.current;
    if (!box || !d || d.id !== e.pointerId) return;
    box.scrollLeft = d.left - (e.clientX - d.x);
    box.scrollTop = d.top - (e.clientY - d.y);
  };
  const endDrag = (e: PointerEvent<HTMLDivElement>) => {
    if (drag.current?.id !== e.pointerId) return;
    drag.current = null;
    setDragging(false);
  };

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <div role="group" aria-label={t('gann.zoom.label')} className="flex rounded-md border as-border-strong">
          <button type="button" className={`${BUTTON} as-hover-inset`} aria-label={t('gann.zoom.out')} title={t('gann.zoom.out')}
            disabled={zoom !== 'fit' && zoom <= ZOOM_STEPS[0]!} onClick={() => setZoom(stepZoom(current(), -1))}>−</button>
          <button type="button" className={`${BUTTON} as-hover-inset tabular-nums`} aria-label={t('gann.zoom.reset')} title={t('gann.zoom.reset')}
            onClick={() => setZoom(1)}>{shown}</button>
          <button type="button" className={`${BUTTON} as-hover-inset`} aria-label={t('gann.zoom.in')} title={t('gann.zoom.in')}
            disabled={zoom !== 'fit' && zoom >= ZOOM_STEPS[ZOOM_STEPS.length - 1]!} onClick={() => setZoom(stepZoom(current(), 1))}>+</button>
          <button type="button" aria-pressed={zoom === 'fit'} title={t('gann.zoom.fitHint')}
            className={`${BUTTON} ${zoom === 'fit' ? 'bg-slate-900 text-white' : 'as-hover-inset'}`}
            onClick={() => setZoom(zoom === 'fit' ? 1 : 'fit')}>{t('gann.zoom.fit')}</button>
        </div>
        <span className="as-fineprint">{t(zoom === 'fit' ? 'gann.zoom.hintFit' : 'gann.zoom.hint')}</span>
      </div>
      <div
        ref={boxRef}
        data-part="figure-viewport"
        role="region"
        aria-label={t('gann.zoom.region')}
        tabIndex={0}
        className="overflow-auto rounded-md border as-border-strong"
        style={{ maxHeight: '78vh', overscrollBehavior: 'contain', cursor: dragging ? 'grabbing' : zoom === 'fit' ? 'auto' : 'grab' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        {children(zoom)}
      </div>
    </div>
  );
}
