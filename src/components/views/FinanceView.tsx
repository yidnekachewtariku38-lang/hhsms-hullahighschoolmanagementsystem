import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Download, CheckCircle2, XCircle, Landmark } from 'lucide-react';
import { useApp } from '../AppContext.tsx';
import { authFetch } from '../../lib/firebase.ts';
import { downloadExcel, formatEtb } from '../../lib/exportUtils.ts';
import { formatDualDate } from '../../shared/ethiopianCalendar.ts';
import { Button, Field, Input, MetricTile, Modal, PageHeader, Panel, Select, SkeletonRows, StatusDot } from '../UI.tsx';

interface BudgetLine {
  id: number;
  fiscalYear: string;
  code: string;
  category: string;
  source: string;
  allocatedAmount: number;
  spentAmount: number;
  remainingAmount: number;
}

interface Vendor {
  id: number;
  vendorCode: string;
  name: string;
  tinNumber: string;
  category: string;
  phone: string;
}

interface Voucher {
  id: number;
  voucherNo: string;
  budgetLineId: number;
  vendorId: number | null;
  description: string;
  amount: number;
  voucherDate: string;
  status: string;
  referenceNo: string;
  requestedBy: string;
  approvedBy: string;
}

export function FinanceView() {
  const { lang, calendarMode, tr, notify, dataVersion } = useApp();
  const [summary, setSummary] = useState({ totalAllocated: 0, totalSpent: 0, totalRemaining: 0, pendingCount: 0 });
  const [budgets, setBudgets] = useState<BudgetLine[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [vouchers, setVouchers] = useState<Voucher[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'vouchers' | 'budgets' | 'vendors'>('vouchers');

  const [voucherModal, setVoucherModal] = useState(false);
  const [budgetModal, setBudgetModal] = useState(false);
  const [vendorModal, setVendorModal] = useState(false);
  const [vForm, setVForm] = useState({ budgetLineId: '', vendorId: '', description: '', amount: '', referenceNo: '' });
  const [bForm, setBForm] = useState({ code: '', category: '', source: 'Woreda Education Bureau', allocatedAmount: '', fiscalYear: '2018 EC' });
  const [vnForm, setVnForm] = useState({ name: '', tinNumber: '', category: 'General Supply', phone: '', address: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/finance/overview');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      setSummary(json.summary);
      setBudgets(json.budgets || []);
      setVendors(json.vendors || []);
      setVouchers(json.vouchers || []);
      if (!vForm.budgetLineId && json.budgets?.length) {
        setVForm((f) => ({ ...f, budgetLineId: String(json.budgets[0].id) }));
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load finance data', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify, vForm.budgetLineId]);

  useEffect(() => {
    void load();
  }, [load, dataVersion]);

  const submitVoucher = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/finance/vouchers', {
      method: 'POST',
      body: JSON.stringify({
        budgetLineId: Number(vForm.budgetLineId),
        vendorId: vForm.vendorId ? Number(vForm.vendorId) : null,
        description: vForm.description,
        amount: Number(vForm.amount),
        referenceNo: vForm.referenceNo,
        status: 'SUBMITTED',
      }),
    });
    const j = await res.json();
    if (!res.ok) {
      notify(j.error || 'Failed', 'error');
      return;
    }
    notify('Expenditure voucher submitted.', 'success');
    setVoucherModal(false);
    setVForm({ budgetLineId: String(budgets[0]?.id || ''), vendorId: '', description: '', amount: '', referenceNo: '' });
    await load();
  };

  const updateVoucherStatus = async (id: number, status: 'APPROVED' | 'PAID' | 'REJECTED') => {
    const res = await authFetch(`/api/finance/vouchers/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    const j = await res.json();
    if (!res.ok) {
      notify(j.error || 'Status update failed', 'error');
      return;
    }
    notify(`Voucher marked ${status}.`, 'success');
    await load();
  };

  const submitBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/finance/budgets', { method: 'POST', body: JSON.stringify({ ...bForm, allocatedAmount: Number(bForm.allocatedAmount) }) });
    if (res.ok) {
      notify('Government budget line created.', 'success');
      setBudgetModal(false);
      await load();
    } else {
      const j = await res.json();
      notify(j.error || 'Failed', 'error');
    }
  };

  const submitVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/finance/vendors', { method: 'POST', body: JSON.stringify(vnForm) });
    if (res.ok) {
      notify('Vendor registered.', 'success');
      setVendorModal(false);
      await load();
    } else {
      const j = await res.json();
      notify(j.error || 'Failed', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={tr('finance')}
        subtitle={tr('govFinanceNote')}
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => downloadExcel('hhsms-gov-expenditures.xlsx', 'Vouchers', ['voucherNo', 'voucherDate', 'description', 'amount', 'status', 'referenceNo'], vouchers as unknown as Array<Record<string, unknown>>)}
            >
              <Download className="w-3.5 h-3.5" /> Excel
            </Button>
            <Button size="sm" onClick={() => setVoucherModal(true)}>
              <Plus className="w-4 h-4" /> New Voucher
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricTile label="Total Gov. Allocation" value={formatEtb(summary.totalAllocated)} icon={<Landmark className="w-4 h-4" />} />
        <MetricTile label="Approved / Paid Spend" value={formatEtb(summary.totalSpent)} />
        <MetricTile label="Remaining Balance" value={formatEtb(summary.totalRemaining)} />
        <MetricTile label="Pending Approval" value={summary.pendingCount} meta="Submitted vouchers" />
      </div>

      <Panel
        actions={
          <div className="flex gap-1 border border-slate-200 dark:border-slate-700 rounded-lg p-0.5">
            {(['vouchers', 'budgets', 'vendors'] as const).map((tKey) => (
              <button
                key={tKey}
                onClick={() => setTab(tKey)}
                className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                  tab === tKey ? 'bg-[#166534] text-white' : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {tKey === 'vouchers' ? 'Expenditure Vouchers' : tKey === 'budgets' ? 'Budget Lines' : 'Vendors'}
              </button>
            ))}
          </div>
        }
        title={tab === 'vouchers' ? 'Expenditure Vouchers (ETB)' : tab === 'budgets' ? 'Public Budget Allocations' : 'Registered Suppliers / Vendors'}
      >
        {loading ? (
          <SkeletonRows rows={5} cols={5} />
        ) : tab === 'vouchers' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs font-semibold text-slate-500">
                  <th className="py-2 pr-3">Voucher</th>
                  <th className="py-2 px-3">Date</th>
                  <th className="py-2 px-3">Description</th>
                  <th className="py-2 px-3 text-right">Amount</th>
                  <th className="py-2 px-3">Status</th>
                  <th className="py-2 pl-3 text-right">Workflow</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {vouchers.map((v) => (
                  <tr key={v.id}>
                    <td className="py-2.5 pr-3 font-mono text-xs">{v.voucherNo}</td>
                    <td className="py-2.5 px-3 text-xs tabular-nums">{formatDualDate(v.voucherDate, lang, calendarMode)}</td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-xs sm:text-sm">{v.description}</div>
                      <div className="text-[11px] text-slate-500">{v.referenceNo || 'No ref'} · Req: {v.requestedBy}</div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-semibold tabular-nums">{formatEtb(v.amount)}</td>
                    <td className="py-2.5 px-3">
                      <StatusDot
                        label={v.status}
                        tone={v.status === 'PAID' || v.status === 'APPROVED' ? 'success' : v.status === 'REJECTED' ? 'danger' : 'warning'}
                      />
                    </td>
                    <td className="py-2.5 pl-3 text-right whitespace-nowrap">
                      {v.status === 'SUBMITTED' && (
                        <>
                          <button onClick={() => updateVoucherStatus(v.id, 'APPROVED')} className="p-1 text-emerald-700 hover:bg-emerald-50 rounded cursor-pointer" title="Approve">
                            <CheckCircle2 className="w-4 h-4" />
                          </button>
                          <button onClick={() => updateVoucherStatus(v.id, 'REJECTED')} className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer" title="Reject">
                            <XCircle className="w-4 h-4" />
                          </button>
                        </>
                      )}
                      {v.status === 'APPROVED' && (
                        <Button size="sm" variant="secondary" onClick={() => updateVoucherStatus(v.id, 'PAID')}>
                          Mark Paid
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : tab === 'budgets' ? (
          <div className="space-y-4">
            <div className="flex justify-end">
              <Button size="sm" variant="secondary" onClick={() => setBudgetModal(true)}><Plus className="w-3.5 h-3.5" /> Add Budget Line</Button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs font-semibold text-slate-500">
                    <th className="py-2 pr-3">Code</th>
                    <th className="py-2 px-3">Category & Source</th>
                    <th className="py-2 px-3 text-right">Allocated</th>
                    <th className="py-2 px-3 text-right">Utilized</th>
                    <th className="py-2 pl-3 text-right">Remaining</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {budgets.map((b) => (
                    <tr key={b.id}>
                      <td className="py-2.5 pr-3 font-mono text-xs">{b.code}</td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium">{b.category}</div>
                        <div className="text-xs text-slate-500">{b.source} · {b.fiscalYear}</div>
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums">{formatEtb(b.allocatedAmount)}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums">{formatEtb(b.spentAmount)}</td>
                      <td className="py-2.5 pl-3 text-right font-semibold tabular-nums">{formatEtb(b.remainingAmount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex justify-end">
              <Button size="sm" variant="secondary" onClick={() => setVendorModal(true)}><Plus className="w-3.5 h-3.5" /> Add Vendor</Button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs font-semibold text-slate-500">
                    <th className="py-2 pr-3">Code</th>
                    <th className="py-2 px-3">Vendor Name</th>
                    <th className="py-2 px-3">TIN</th>
                    <th className="py-2 px-3">Category</th>
                    <th className="py-2 pl-3">Phone</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {vendors.map((v) => (
                    <tr key={v.id}>
                      <td className="py-2 pr-3 font-mono text-xs">{v.vendorCode}</td>
                      <td className="py-2 px-3 font-medium">{v.name}</td>
                      <td className="py-2 px-3 font-mono text-xs">{v.tinNumber || '—'}</td>
                      <td className="py-2 px-3 text-xs">{v.category}</td>
                      <td className="py-2 pl-3 text-xs font-mono">{v.phone || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Panel>

      <Modal open={voucherModal} title="New Government Expenditure Voucher" onClose={() => setVoucherModal(false)}>
        <form onSubmit={submitVoucher} className="space-y-4">
          <Field label="Budget Line" required>
            <Select required value={vForm.budgetLineId} onChange={(e) => setVForm({ ...vForm, budgetLineId: e.target.value })}>
              {budgets.map((b) => <option key={b.id} value={b.id}>{b.code} — {b.category} (Rem: {formatEtb(b.remainingAmount)})</option>)}
            </Select>
          </Field>
          <Field label="Vendor (Optional)">
            <Select value={vForm.vendorId} onChange={(e) => setVForm({ ...vForm, vendorId: e.target.value })}>
              <option value="">None / Direct Payment</option>
              {vendors.map((vn) => <option key={vn.id} value={vn.id}>{vn.name}</option>)}
            </Select>
          </Field>
          <Field label="Description" required>
            <Input required value={vForm.description} onChange={(e) => setVForm({ ...vForm, description: e.target.value })} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Amount (ETB)" required>
              <Input type="number" step="0.01" min="1" required value={vForm.amount} onChange={(e) => setVForm({ ...vForm, amount: e.target.value })} />
            </Field>
            <Field label="Invoice / Check Ref">
              <Input value={vForm.referenceNo} onChange={(e) => setVForm({ ...vForm, referenceNo: e.target.value })} />
            </Field>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setVoucherModal(false)}>{tr('cancel')}</Button>
            <Button type="submit">Submit Voucher</Button>
          </div>
        </form>
      </Modal>

      <Modal open={budgetModal} title="Add Government Budget Line" onClose={() => setBudgetModal(false)}>
        <form onSubmit={submitBudget} className="space-y-3">
          <Field label="Budget Code" required><Input required value={bForm.code} onChange={(e) => setBForm({ ...bForm, code: e.target.value })} placeholder="BG-2018-05" /></Field>
          <Field label="Category" required><Input required value={bForm.category} onChange={(e) => setBForm({ ...bForm, category: e.target.value })} /></Field>
          <Field label="Funding Source" required><Input required value={bForm.source} onChange={(e) => setBForm({ ...bForm, source: e.target.value })} /></Field>
          <Field label="Allocated Amount (ETB)" required><Input type="number" required min="1" value={bForm.allocatedAmount} onChange={(e) => setBForm({ ...bForm, allocatedAmount: e.target.value })} /></Field>
          <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={() => setBudgetModal(false)}>{tr('cancel')}</Button><Button type="submit">{tr('save')}</Button></div>
        </form>
      </Modal>

      <Modal open={vendorModal} title="Register Vendor" onClose={() => setVendorModal(false)}>
        <form onSubmit={submitVendor} className="space-y-3">
          <Field label="Vendor Name" required><Input required value={vnForm.name} onChange={(e) => setVnForm({ ...vnForm, name: e.target.value })} /></Field>
          <Field label="TIN Number"><Input value={vnForm.tinNumber} onChange={(e) => setVnForm({ ...vnForm, tinNumber: e.target.value })} /></Field>
          <Field label="Category"><Input value={vnForm.category} onChange={(e) => setVnForm({ ...vnForm, category: e.target.value })} /></Field>
          <Field label="Phone"><Input value={vnForm.phone} onChange={(e) => setVnForm({ ...vnForm, phone: e.target.value })} /></Field>
          <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={() => setVendorModal(false)}>{tr('cancel')}</Button><Button type="submit">{tr('save')}</Button></div>
        </form>
      </Modal>
    </div>
  );
}
