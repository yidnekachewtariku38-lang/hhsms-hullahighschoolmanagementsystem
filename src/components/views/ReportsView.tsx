import { useState } from 'react';
import { Download, Printer, FileSpreadsheet } from 'lucide-react';
import { useApp } from '../AppContext.tsx';
import { authFetch } from '../../lib/firebase.ts';
import { downloadCsv, downloadExcel } from '../../lib/exportUtils.ts';
import { Button, PageHeader, Panel, SkeletonRows } from '../UI.tsx';

const REPORT_TYPES = [
  { key: 'students', label: 'Student Enrollment Roster', desc: 'All registered students with grade, section, stream & guardian contacts' },
  { key: 'staff', label: 'Teachers & Staff Directory', desc: 'Roles, departments, assigned subjects, classes & qualifications' },
  { key: 'attendance', label: 'Attendance Register', desc: 'Recent AM/PM attendance entries with status codes and timestamps' },
  { key: 'finance', label: 'Government Expenditure Report', desc: 'Approved/paid public vouchers & budget codes (No tuition fees)' },
  { key: 'inventory', label: 'Inventory & Property Register', desc: 'Tracked assets, stock levels, condition & unit cost (ETB)' },
  { key: 'library', label: 'Library Catalog Summary', desc: 'Cataloged books, shelf locations, total & available copies' },
];

export function ReportsView() {
  const { tr, notify } = useApp();
  const [selected, setSelected] = useState<string>('students');
  const [report, setReport] = useState<{ title: string; columns: string[]; rows: Array<Record<string, unknown>> } | null>(null);
  const [loading, setLoading] = useState(false);

  const runReport = async (key: string) => {
    setSelected(key);
    setLoading(true);
    try {
      const res = await authFetch(`/api/reports/${key}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      setReport(json);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Report failed', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={tr('reports')}
        subtitle="Generate live PostgreSQL reports and export safely to CSV, Excel (.xlsx), or printable PDF"
        actions={
          report && (
            <>
              <Button variant="secondary" size="sm" onClick={() => downloadCsv(`hhsms-${selected}.csv`, report.columns, report.rows)}>
                <Download className="w-3.5 h-3.5" /> CSV
              </Button>
              <Button variant="secondary" size="sm" onClick={() => downloadExcel(`hhsms-${selected}.xlsx`, selected, report.columns, report.rows)}>
                <FileSpreadsheet className="w-3.5 h-3.5" /> Excel
              </Button>
              <Button size="sm" onClick={() => window.print()}>
                <Printer className="w-3.5 h-3.5" /> Print / PDF
              </Button>
            </>
          )
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 no-print">
        {REPORT_TYPES.map((rt) => (
          <button
            key={rt.key}
            onClick={() => runReport(rt.key)}
            className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
              selected === rt.key && report
                ? 'border-[#166534] bg-emerald-50/60 dark:bg-emerald-950/30'
                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-emerald-600/50'
            }`}
          >
            <div className="font-semibold text-sm text-slate-900 dark:text-slate-100">{rt.label}</div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{rt.desc}</p>
          </button>
        ))}
      </div>

      {loading && (
        <Panel><SkeletonRows rows={6} cols={5} /></Panel>
      )}

      {!loading && report && (
        <Panel title={report.title} subtitle={`${report.rows.length} rows`} className="print-card">
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-300 dark:border-slate-700 text-left">
                  {report.columns.map((c) => (
                    <th key={c} className="py-2 px-2 font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap">{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {report.rows.map((r, i) => (
                  <tr key={i}>
                    {report.columns.map((c) => (
                      <td key={c} className="py-1.5 px-2 whitespace-nowrap text-slate-700 dark:text-slate-200">
                        {r[c] == null ? '—' : String(r[c])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </div>
  );
}
