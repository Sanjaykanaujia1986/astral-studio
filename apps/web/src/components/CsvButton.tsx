/**
 * "Download CSV" for a result list (0.99), the file SE_Cycles writes with its
 * "write to file" option. UTF-8 with a byte-order mark so Excel opens Hindi
 * and Gujarati names; times stay in UTC ISO form, as the tables label them.
 */
import type { JSX } from 'react';
import { useTranslator } from '@astro/i18n';
import { BOM, downloadText } from '../lib/exporter.js';

export interface CsvColumn {
  readonly key: string;
  readonly label: string;
}

export type CsvRow = Readonly<Record<string, string | number | boolean | null | undefined>>;

function cell(v: CsvRow[string]): string {
  if (v === null || v === undefined) return '';
  const s = typeof v === 'number' ? (Number.isFinite(v) ? String(v) : '') : String(v);
  return /[",\r\n]/.test(s) || /^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toPlainCsv(columns: readonly CsvColumn[], rows: readonly CsvRow[]): string {
  const lines = [columns.map((c) => cell(c.label)).join(',')];
  for (const row of rows) lines.push(columns.map((c) => cell(row[c.key])).join(','));
  return BOM + lines.join('\r\n') + '\r\n';
}

export function CsvButton({ fileName, columns, rows }: {
  readonly fileName: string;
  readonly columns: readonly CsvColumn[];
  readonly rows: readonly CsvRow[];
}): JSX.Element {
  const { t } = useTranslator();
  return (
    <button
      type="button"
      data-part="csv-export"
      disabled={rows.length === 0}
      onClick={() => downloadText(fileName, toPlainCsv(columns, rows), 'text/csv;charset=utf-8')}
      className="rounded-md border as-border-strong px-3 py-1.5 text-sm as-hover-inset disabled:opacity-50"
    >
      {t('export.csv')}
    </button>
  );
}
