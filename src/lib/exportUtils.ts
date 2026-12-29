import * as XLSX from 'xlsx';
import { sanitizeCsvCell } from '../shared/v11Migration.ts';

export function downloadCsv(filename: string, columns: string[], rows: Array<Record<string, unknown>>) {
  const headerLine = columns.map((c) => sanitizeCsvCell(c)).join(',');
  const dataLines = rows.map((r) => columns.map((c) => sanitizeCsvCell(r[c])).join(','));
  const csvContent = `\uFEFF${[headerLine, ...dataLines].join('\r\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadExcel(filename: string, sheetName: string, columns: string[], rows: Array<Record<string, unknown>>) {
  const sanitizedRows = rows.map((r) => {
    const out: Record<string, string | number | boolean> = {};
    for (const col of columns) {
      const val = r[col];
      if (typeof val === 'number' || typeof val === 'boolean') {
        out[col] = val;
      } else {
        const str = val == null ? '' : String(val);
        out[col] = ['=', '+', '-', '@', '\t', '\r'].some((p) => str.startsWith(p)) ? `'${str}` : str;
      }
    }
    return out;
  });
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(sanitizedRows);
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  XLSX.writeFile(wb, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

export function downloadJson(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.json') ? filename : `${filename}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function formatEtb(value: number | string | null | undefined): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return 'ETB 0';
  return `ETB ${num.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}
