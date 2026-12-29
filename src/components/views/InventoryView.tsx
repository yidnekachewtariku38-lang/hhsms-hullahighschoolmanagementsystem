import React, { useCallback, useEffect, useState } from 'react';
import { Plus, ArrowUpDown, Download } from 'lucide-react';
import { useApp } from '../AppContext.tsx';
import { authFetch } from '../../lib/firebase.ts';
import { downloadExcel, formatEtb } from '../../lib/exportUtils.ts';
import { Button, Field, Input, Modal, PageHeader, Panel, Select, SkeletonRows, StatusDot } from '../UI.tsx';

interface InvItem {
  id: number;
  itemCode: string;
  name: string;
  category: string;
  location: string;
  custodian: string;
  quantity: number;
  unit: string;
  reorderLevel: number;
  condition: string;
  unitCostEtb: number;
  isLowStock: boolean;
}

interface Movement {
  id: number;
  itemCode: string;
  itemName: string;
  movementType: string;
  quantityChange: number;
  movementDate: string;
  actorName: string;
  reference: string;
}

export function InventoryView() {
  const { tr, notify, dataVersion } = useApp();
  const [items, setItems] = useState<InvItem[]>([]);
  const [movements, setMovements] = useState<Movement[]>([]);
  const [loading, setLoading] = useState(true);
  const [itemModal, setItemModal] = useState(false);
  const [moveModal, setMoveModal] = useState<InvItem | null>(null);
  const [iForm, setIForm] = useState({ name: '', category: 'Furniture', location: 'Main Store', quantity: '10', unit: 'pcs', reorderLevel: '5', unitCostEtb: '0' });
  const [mForm, setMForm] = useState({ movementType: 'STOCK_IN', quantityChange: '1', reference: '', notes: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/inventory');
      const json = await res.json();
      setItems(json.items || []);
      setMovements(json.movements || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, dataVersion]);

  const addItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/inventory/items', {
      method: 'POST',
      body: JSON.stringify({ ...iForm, quantity: Number(iForm.quantity), reorderLevel: Number(iForm.reorderLevel), unitCostEtb: Number(iForm.unitCostEtb) }),
    });
    if (res.ok) {
      notify('Asset added to inventory.', 'success');
      setItemModal(false);
      await load();
    } else {
      const j = await res.json();
      notify(j.error || 'Failed', 'error');
    }
  };

  const recordMove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!moveModal) return;
    const res = await authFetch('/api/inventory/movements', {
      method: 'POST',
      body: JSON.stringify({ itemId: moveModal.id, ...mForm, quantityChange: Number(mForm.quantityChange) }),
    });
    const j = await res.json();
    if (res.ok) {
      notify(`Stock updated. New quantity: ${j.newQuantity}`, 'success');
      setMoveModal(null);
      await load();
    } else {
      notify(j.error || 'Failed', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={tr('inventory')}
        subtitle={`${items.length} tracked assets · ${items.filter((i) => i.isLowStock).length} low-stock alerts`}
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={() => downloadExcel('hhsms-inventory.xlsx', 'Inventory', ['itemCode', 'name', 'category', 'location', 'quantity', 'unit', 'condition', 'unitCostEtb'], items as unknown as Array<Record<string, unknown>>)}>
              <Download className="w-3.5 h-3.5" /> Excel
            </Button>
            <Button size="sm" onClick={() => setItemModal(true)}>
              <Plus className="w-4 h-4" /> Add Asset
            </Button>
          </>
        }
      />

      <Panel title="Property & Stock Register">
        {loading ? (
          <SkeletonRows rows={5} cols={6} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs font-semibold text-slate-500">
                  <th className="py-2 pr-3">Code</th>
                  <th className="py-2 px-3">Item</th>
                  <th className="py-2 px-3">Location</th>
                  <th className="py-2 px-3 text-right">Stock</th>
                  <th className="py-2 px-3 text-right">Unit Cost</th>
                  <th className="py-2 px-3">Condition</th>
                  <th className="py-2 pl-3 text-right">Move</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {items.map((item) => (
                  <tr key={item.id}>
                    <td className="py-2.5 pr-3 font-mono text-xs">{item.itemCode}</td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium">{item.name}</div>
                      <div className="text-xs text-slate-500">{item.category} · {item.custodian}</div>
                    </td>
                    <td className="py-2.5 px-3 text-xs">{item.location}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums">
                      <span className={`font-semibold ${item.isLowStock ? 'text-amber-600' : ''}`}>{item.quantity} {item.unit}</span>
                      {item.isLowStock && <div className="text-[10px] text-amber-600">Low (min {item.reorderLevel})</div>}
                    </td>
                    <td className="py-2.5 px-3 text-right text-xs tabular-nums">{formatEtb(item.unitCostEtb)}</td>
                    <td className="py-2.5 px-3">
                      <StatusDot label={item.condition} tone={item.condition === 'DAMAGED' ? 'danger' : 'success'} />
                    </td>
                    <td className="py-2.5 pl-3 text-right">
                      <Button size="sm" variant="secondary" onClick={() => setMoveModal(item)}>
                        <ArrowUpDown className="w-3 h-3" /> In / Out
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel title="Recent Stock Movements Ledger">
        <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
          {movements.slice(0, 12).map((m) => (
            <div key={m.id} className="py-2 flex items-center justify-between gap-2">
              <div>
                <span className="font-semibold">{m.movementType}</span> · {m.itemName} ({m.itemCode})
                <span className="text-slate-500 ml-2">{m.reference} · {m.actorName}</span>
              </div>
              <span className={`font-mono font-semibold ${m.quantityChange >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                {m.quantityChange >= 0 ? `+${m.quantityChange}` : m.quantityChange}
              </span>
            </div>
          ))}
        </div>
      </Panel>

      <Modal open={itemModal} title="Register School Asset" onClose={() => setItemModal(false)}>
        <form onSubmit={addItem} className="space-y-3">
          <Field label="Item Name" required><Input required value={iForm.name} onChange={(e) => setIForm({ ...iForm, name: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Category"><Input value={iForm.category} onChange={(e) => setIForm({ ...iForm, category: e.target.value })} /></Field>
            <Field label="Location"><Input value={iForm.location} onChange={(e) => setIForm({ ...iForm, location: e.target.value })} /></Field>
            <Field label="Initial Quantity"><Input type="number" min="0" value={iForm.quantity} onChange={(e) => setIForm({ ...iForm, quantity: e.target.value })} /></Field>
            <Field label="Unit"><Input value={iForm.unit} onChange={(e) => setIForm({ ...iForm, unit: e.target.value })} /></Field>
            <Field label="Reorder Alert Level"><Input type="number" min="0" value={iForm.reorderLevel} onChange={(e) => setIForm({ ...iForm, reorderLevel: e.target.value })} /></Field>
            <Field label="Unit Cost (ETB)"><Input type="number" min="0" value={iForm.unitCostEtb} onChange={(e) => setIForm({ ...iForm, unitCostEtb: e.target.value })} /></Field>
          </div>
          <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={() => setItemModal(false)}>{tr('cancel')}</Button><Button type="submit">{tr('save')}</Button></div>
        </form>
      </Modal>

      <Modal open={Boolean(moveModal)} title={`Stock Movement: ${moveModal?.name || ''}`} onClose={() => setMoveModal(null)}>
        <form onSubmit={recordMove} className="space-y-3">
          <Field label="Movement Type">
            <Select value={mForm.movementType} onChange={(e) => setMForm({ ...mForm, movementType: e.target.value })}>
              <option value="STOCK_IN">STOCK_IN (+)</option>
              <option value="STOCK_OUT">STOCK_OUT (-)</option>
              <option value="AUDIT_ADJUST">AUDIT_ADJUST</option>
            </Select>
          </Field>
          <Field label="Quantity" required><Input type="number" required value={mForm.quantityChange} onChange={(e) => setMForm({ ...mForm, quantityChange: e.target.value })} /></Field>
          <Field label="Reference (GRN / Voucher)"><Input value={mForm.reference} onChange={(e) => setMForm({ ...mForm, reference: e.target.value })} /></Field>
          <Field label="Notes"><Input value={mForm.notes} onChange={(e) => setMForm({ ...mForm, notes: e.target.value })} /></Field>
          <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={() => setMoveModal(null)}>{tr('cancel')}</Button><Button type="submit">{tr('save')}</Button></div>
        </form>
      </Modal>
    </div>
  );
}
