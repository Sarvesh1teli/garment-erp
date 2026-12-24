import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle } from 'lucide-react';
import type { Employee, WorkEntry, WorkType } from '../../shared/types';
import { compareStaffOrder } from '../../shared/utils';
import { VoiceWorkEntryButton } from '../../shared/VoiceWorkEntryButton';

type SlotDraft = {
  key: string;
  workTypeId: string;
  quantity: number;
};

type Props = {
  employees: Employee[];
  workTypes: WorkType[];
  workEntries: WorkEntry[];
  paidSlipForEntry: (employeeId: string, date: string) => { from: string; to: string } | undefined;
  workTypeCode: (wt: WorkType) => string;
  money: (n: number) => string;
  onSaveBatch: (date: string, rows: Array<{ employeeId: string; workTypeId: string; quantity: number }>) => boolean | void;
  modeToggle: React.ReactNode;
  unitFilterNode?: React.ReactNode;
  errorMessage?: string;
};

function normalizeSalaryType(raw?: string): 'Piece Rate' | 'Daily Wage' | 'Fixed Monthly' {
  const s = (raw || '').toLowerCase();
  if (s.includes('month') || s.includes('fixed')) return 'Fixed Monthly';
  if (s.includes('daily') || s.includes('wage')) return 'Daily Wage';
  return 'Piece Rate';
}

export function AllStaffWorkEntryGrid({
  employees,
  workTypes,
  workEntries,
  paidSlipForEntry,
  workTypeCode,
  money,
  onSaveBatch,
  modeToggle,
  unitFilterNode,
  errorMessage,
}: Props) {
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [salaryFilter, setSalaryFilter] = useState<'Piece' | 'All'>('Piece');
  const [search, setSearch] = useState('');
  const [pageSize, setPageSize] = useState<number>(10);
  const [page, setPage] = useState<number>(1);
  const [activeEmpId, setActiveEmpId] = useState<string | null>(null);
  const [removedIds, setRemovedIds] = useState<Set<string>>(() => new Set());
  const [forceIncludedIds, setForceIncludedIds] = useState<Set<string>>(() => new Set());
  const [localError, setLocalError] = useState<string>('');
  const [focusSlotKey, setFocusSlotKey] = useState<string | null>(null);
  const [confirmRemoveEmp, setConfirmRemoveEmp] = useState<{ emp: Employee; slotCount: number; totalQty: number } | null>(null);
  const [staffSortMode, setStaffSortMode] = useState<'default' | 'id_desc' | 'name_asc' | 'name_desc'>('default');

  const defaultWorkTypeId = workTypes[0]?.id || '';

  const lastWorkTypeByEmployee = useMemo(() => {
    const map = new Map<string, string>();
    for (const entry of workEntries) {
      if (!map.has(entry.employeeId) && workTypes.some(w => w.id === entry.workTypeId)) {
        map.set(entry.employeeId, entry.workTypeId);
      }
    }
    return map;
  }, [workEntries, workTypes]);

  const [slotsByEmp, setSlotsByEmp] = useState<Record<string, SlotDraft[]>>({});

  useEffect(() => {
    setSlotsByEmp(prev => {
      let changed = false;
      const next = { ...prev };
      for (const emp of employees) {
        if (!next[emp.id] || next[emp.id].length === 0) {
          next[emp.id] = [
            {
              key: `${emp.id}-0`,
              workTypeId: lastWorkTypeByEmployee.get(emp.id) || defaultWorkTypeId,
              quantity: 0,
            },
          ];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [employees, lastWorkTypeByEmployee, defaultWorkTypeId]);

  useEffect(() => {
    if (!focusSlotKey) return;
    const el = document.querySelector(`[data-grid-qty="${focusSlotKey}"]`) as HTMLInputElement | null;
    if (el) {
      el.focus();
      el.select();
    }
    setFocusSlotKey(null);
  }, [focusSlotKey, slotsByEmp]);

  const getRate = (workTypeId: string) => workTypes.find(w => w.id === workTypeId)?.rate || 0;

  const visibleStaff = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = employees.filter(e => {
      if (removedIds.has(e.id)) return false;
      if (salaryFilter === 'Piece' && normalizeSalaryType(e.salaryType) !== 'Piece Rate' && !forceIncludedIds.has(e.id)) {
        return false;
      }
      if (q && !e.name.toLowerCase().includes(q) && !e.id.toLowerCase().includes(q)) return false;
      return true;
    });
    if (staffSortMode === 'id_desc') {
      return [...filtered].sort((a, b) => b.id.localeCompare(a.id, undefined, { numeric: true, sensitivity: 'base' }));
    }
    if (staffSortMode === 'name_asc') {
      return [...filtered].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
    }
    if (staffSortMode === 'name_desc') {
      return [...filtered].sort((a, b) => b.name.localeCompare(a.name, undefined, { numeric: true, sensitivity: 'base' }));
    }
    return [...filtered].sort(compareStaffOrder);
  }, [employees, removedIds, salaryFilter, forceIncludedIds, search, staffSortMode]);

  const hiddenStaff = useMemo(() => {
    return employees.filter(
      e =>
        removedIds.has(e.id) ||
        (salaryFilter === 'Piece' && normalizeSalaryType(e.salaryType) !== 'Piece Rate' && !forceIncludedIds.has(e.id)),
    );
  }, [employees, removedIds, salaryFilter, forceIncludedIds]);

  const effectivePageSize = pageSize === 0 ? Math.max(1, visibleStaff.length) : pageSize;
  const pageCount = Math.max(1, Math.ceil(visibleStaff.length / effectivePageSize));
  const safePage = Math.min(page, pageCount);
  const pagedStaff = useMemo(() => {
    const start = (safePage - 1) * effectivePageSize;
    return visibleStaff.slice(start, start + effectivePageSize);
  }, [visibleStaff, safePage, effectivePageSize]);

  useEffect(() => {
    setPage(1);
  }, [salaryFilter, search, pageSize]);

  const summary = useMemo(() => {
    let staffCount = 0;
    let entryCount = 0;
    let totalQty = 0;
    let totalAmt = 0;
    for (const emp of employees) {
      if (removedIds.has(emp.id)) continue;
      if (salaryFilter === 'Piece' && normalizeSalaryType(emp.salaryType) !== 'Piece Rate' && !forceIncludedIds.has(emp.id)) {
        continue;
      }
      const slots = slotsByEmp[emp.id] || [];
      let empHas = false;
      for (const s of slots) {
        const q = Number(s.quantity) || 0;
        if (q > 0 && s.workTypeId) {
          empHas = true;
          entryCount++;
          totalQty += q;
          totalAmt += q * getRate(s.workTypeId);
        }
      }
      if (empHas) staffCount++;
    }
    return { staffCount, entryCount, totalQty, totalAmt };
  }, [employees, removedIds, salaryFilter, forceIncludedIds, slotsByEmp, workTypes]);

  const updateSlot = (empId: string, key: string, patch: Partial<SlotDraft>) => {
    setLocalError('');
    setSlotsByEmp(prev => ({
      ...prev,
      [empId]: (prev[empId] || []).map(s => (s.key === key ? { ...s, ...patch } : s)),
    }));
  };

  const addSlot = (empId: string) => {
    setActiveEmpId(empId);
    const newKey = `${empId}-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    setSlotsByEmp(prev => {
      const current = prev[empId] || [];
      const fallbackWt = workTypes[1]?.id || defaultWorkTypeId;
      return {
        ...prev,
        [empId]: [...current, { key: newKey, workTypeId: fallbackWt, quantity: 0 }],
      };
    });
    setFocusSlotKey(newKey);
  };

  const removeSlot = (empId: string, key: string) => {
    setActiveEmpId(empId);
    setSlotsByEmp(prev => {
      const current = prev[empId] || [];
      if (current.length <= 1) return prev;
      return { ...prev, [empId]: current.filter(s => s.key !== key) };
    });
  };

  const confirmAndRemoveEmployee = (empId: string) => {
    if (activeEmpId === empId) setActiveEmpId(null);
    setRemovedIds(prev => new Set(prev).add(empId));
    setConfirmRemoveEmp(null);
  };

  const removeEmployeeRow = (emp: Employee) => {
    const slots = slotsByEmp[emp.id] || [];
    const totalQty = slots.reduce((sum, s) => sum + (Number(s.quantity) || 0), 0);
    if (slots.length > 1 || totalQty > 0) {
      setConfirmRemoveEmp({ emp, slotCount: slots.length, totalQty });
      return;
    }
    confirmAndRemoveEmployee(emp.id);
  };

  const addStaffBack = (empId: string) => {
    if (!empId) return;
    setRemovedIds(prev => {
      const next = new Set(prev);
      next.delete(empId);
      return next;
    });
    setForceIncludedIds(prev => new Set(prev).add(empId));
    setActiveEmpId(empId);
  };

  const restoreAllRemoved = () => {
    setRemovedIds(new Set());
  };

  const prefillYesterday = () => {
    setSlotsByEmp(prev => {
      const next = { ...prev };
      for (const emp of employees) {
        const lastWt = lastWorkTypeByEmployee.get(emp.id);
        if (!lastWt) continue;
        const current = next[emp.id] || [];
        if (current.length > 0) {
          next[emp.id] = current.map((s, idx) => (idx === 0 && (Number(s.quantity) || 0) === 0 ? { ...s, workTypeId: lastWt } : s));
        }
      }
      return next;
    });
  };

  const clearQuantities = () => {
    setLocalError('');
    setSlotsByEmp(prev => {
      const next: Record<string, SlotDraft[]> = {};
      for (const [empId, slots] of Object.entries(prev)) {
        next[empId] = slots.map(s => ({ ...s, quantity: 0 }));
      }
      return next;
    });
  };

  const handleSave = () => {
    setLocalError('');
    const rowsToSave: Array<{ employeeId: string; workTypeId: string; quantity: number }> = [];
    for (const emp of employees) {
      if (removedIds.has(emp.id)) continue;
      if (salaryFilter === 'Piece' && normalizeSalaryType(emp.salaryType) !== 'Piece Rate' && !forceIncludedIds.has(emp.id)) {
        continue;
      }
      const slots = slotsByEmp[emp.id] || [];
      for (const s of slots) {
        const q = Number(s.quantity) || 0;
        if (q > 0) {
          if (!s.workTypeId) {
            setLocalError(`Select a work type for ${emp.name} (${emp.id}).`);
            return;
          }
          const paidSlip = paidSlipForEntry(emp.id, date);
          if (paidSlip) {
            setLocalError(`${emp.name}: Salary already recorded for ${paidSlip.from} to ${paidSlip.to}.`);
            return;
          }
          rowsToSave.push({ employeeId: emp.id, workTypeId: s.workTypeId, quantity: q });
        }
      }
    }
    if (rowsToSave.length === 0) {
      setLocalError('Enter Quantity > 0 for at least one staff row before saving.');
      return;
    }
    const ok = onSaveBatch(date, rowsToSave);
    if (ok !== false) {
      clearQuantities();
    }
  };

  const stepDate = (delta: number) => {
    const base = date || new Date().toISOString().slice(0, 10);
    const [y, m, d] = base.split('-').map(Number);
    if (!y || !m || !d) return;
    setDate(new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10));
  };

  return (
    <article className="card salary-panel daily-work-entry-panel all-staff-grid-panel">
      <div className="all-staff-toolbar">
        <div className="all-staff-filters">
          {unitFilterNode}
          <label className="all-staff-field">
            <span>Date</span>
            <div className="all-staff-date-stepper">
              <button type="button" className="all-staff-step-btn" title="Previous Day" aria-label="Previous Day" onClick={() => stepDate(-1)}>
                ◀
              </button>
              <input type="date" value={date} onChange={e => setDate(e.target.value)} />
              <button type="button" className="all-staff-step-btn" title="Next Day" aria-label="Next Day" onClick={() => stepDate(1)}>
                ▶
              </button>
            </div>
          </label>
          <label className="all-staff-field">
            <span>Salary Type</span>
            <select value={salaryFilter} onChange={e => setSalaryFilter(e.target.value as 'Piece' | 'All')}>
              <option value="Piece">Piece Rate (Default)</option>
              <option value="All">All Active Staff</option>
            </select>
          </label>
          <label className="all-staff-field">
            <span>Search Staff</span>
            <input
              type="text"
              placeholder="Name or EMP ID..."
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </label>
        </div>

        <div className="all-staff-actions">
          {hiddenStaff.length > 0 && (
            <select
              className="all-staff-addback-select"
              value=""
              onChange={e => addStaffBack(e.target.value)}
              aria-label="Add removed or hidden staff"
            >
              <option value="">+ Add Staff ({hiddenStaff.length})...</option>
              {hiddenStaff.map(s => (
                <option key={s.id} value={s.id}>
                  {s.id} · {s.name} ({normalizeSalaryType(s.salaryType)})
                </option>
              ))}
            </select>
          )}
          {removedIds.size > 0 && (
            <button type="button" className="outline" onClick={restoreAllRemoved}>
              ↺ Restore Removed ({removedIds.size})
            </button>
          )}
          <button type="button" className="outline" title="Pre-fill Yesterday's Work Types" onClick={prefillYesterday}>
            ↺ Yesterday
          </button>
          <VoiceWorkEntryButton
            employees={employees}
            workTypes={workTypes}
            onApply={res => {
              if (res.date) setDate(res.date);
              if (res.employeeId) {
                addStaffBack(res.employeeId);
                if (res.rows.length > 0) {
                  setSlotsByEmp(prev => ({
                    ...prev,
                    [res.employeeId!]: res.rows.map((r, i) => ({
                      key: `${res.employeeId}-v-${i}-${Date.now()}`,
                      workTypeId: r.workTypeId,
                      quantity: r.quantity,
                    })),
                  }));
                }
              }
            }}
          />
          {modeToggle}
        </div>
      </div>

      <div className="all-staff-hint">
        <span>
          <strong>Fast Grid Entry:</strong> Click <strong>+ Add</strong> to add another work type{' '}
          <strong>row below</strong> for the same staff. Rows with <strong>0</strong> are skipped.
        </span>
        <span>
          Showing {visibleStaff.length ? (safePage - 1) * effectivePageSize + 1 : 0}–
          {Math.min(safePage * effectivePageSize, visibleStaff.length)} of {visibleStaff.length} staff
        </span>
      </div>

      {(localError || errorMessage) && (
        <p className="stock-form-error" role="alert">
          {localError || errorMessage}
        </p>
      )}

      <div className="all-staff-table-wrap">
        <table className="all-staff-table">
          <thead>
            <tr>
              <th style={{ width: '20%' }}>
                <button
                  type="button"
                  className="table-sort-button"
                  style={{ color: '#fff', fontWeight: 700, textTransform: 'uppercase' }}
                  title="Click to cycle sort: Default Order -> ID ↓ -> Name A-Z -> Name Z-A"
                  onClick={() =>
                    setStaffSortMode(cur =>
                      cur === 'default' ? 'id_desc' : cur === 'id_desc' ? 'name_asc' : cur === 'name_asc' ? 'name_desc' : 'default',
                    )
                  }
                >
                  Staff{' '}
                  <span aria-hidden="true">
                    {staffSortMode === 'default'
                      ? '↕'
                      : staffSortMode === 'id_desc'
                        ? '↓ (ID)'
                        : staffSortMode === 'name_asc'
                          ? '↑ (Name)'
                          : '↓ (Name)'}
                  </span>
                </button>
              </th>
              <th style={{ width: '38%' }}>Work Type (Rate)</th>
              <th style={{ width: '14%', textAlign: 'right' }}>Quantity</th>
              <th style={{ width: '14%', textAlign: 'right' }}>Amount</th>
              <th style={{ width: '14%', textAlign: 'center' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {pagedStaff.map(emp => {
              const slots = slotsByEmp[emp.id] || [
                { key: `${emp.id}-0`, workTypeId: defaultWorkTypeId, quantity: 0 },
              ];
              let empQty = 0;
              let empAmt = 0;
              for (const s of slots) {
                const q = Number(s.quantity) || 0;
                empQty += q;
                empAmt += q * getRate(s.workTypeId);
              }
              const sType = normalizeSalaryType(emp.salaryType);
              const shortType = sType === 'Piece Rate' ? 'Piece' : sType === 'Daily Wage' ? 'Daily' : 'Fixed';
              const isRowActive = activeEmpId === emp.id;

              return slots.map((slot, idx) => {
                const qty = Number(slot.quantity) || 0;
                const amt = qty * getRate(slot.workTypeId);
                const isFirst = idx === 0;
                const isLast = idx === slots.length - 1;

                return (
                  <tr
                    key={slot.key}
                    className={`${empQty > 0 ? 'row-filled' : ''} ${isRowActive ? 'row-active' : ''} ${!isFirst ? 'sub-row' : ''} ${isFirst ? 'emp-first-row' : ''} ${isLast ? 'emp-last-row' : ''}`}
                    onClick={() => setActiveEmpId(emp.id)}
                  >
                    <td>
                      {isFirst ? (
                        <>
                          <div className="all-staff-emp-id">
                            <span>{emp.id}</span>
                            <span className="all-staff-emp-tag">{shortType}</span>
                          </div>
                          <div className="all-staff-emp-name">{emp.name}</div>
                          {empQty > 0 && (
                            <div className="all-staff-emp-total">
                              {empQty} pcs · {money(empAmt)}
                            </div>
                          )}
                        </>
                      ) : (
                        <div className="all-staff-sub-label">
                          ↳ Additional work ({emp.name})
                        </div>
                      )}
                    </td>
                    <td>
                      <select
                        className="all-staff-row-select"
                        value={slot.workTypeId}
                        onFocus={() => setActiveEmpId(emp.id)}
                        onChange={e => updateSlot(emp.id, slot.key, { workTypeId: e.target.value })}
                      >
                        <option value="">Select work type</option>
                        {workTypes.map(wt => (
                          <option key={wt.id} value={wt.id}>
                            {workTypeCode(wt)} · {wt.name} (₹{wt.rate})
                          </option>
                        ))}
                      </select>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <input
                        className="all-staff-slot-qty all-staff-row-qty"
                        data-grid-qty={slot.key}
                        type="number"
                        min={0}
                        value={qty}
                        onFocus={() => setActiveEmpId(emp.id)}
                        onChange={e =>
                          updateSlot(emp.id, slot.key, {
                            quantity: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                      />
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <span className={`all-staff-slot-amt ${qty > 0 ? 'active' : ''}`}>
                        {money(amt)}
                      </span>
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      {isFirst ? (
                        <div className="all-staff-row-actions">
                          <button
                            type="button"
                            className="all-staff-add-btn"
                            title={`Add another work type for ${emp.name}`}
                            onClick={e => {
                              e.stopPropagation();
                              addSlot(emp.id);
                            }}
                          >
                            + Add
                          </button>
                          <button
                            type="button"
                            className="all-staff-emp-del-btn"
                            title={`Remove ${emp.name}`}
                            onClick={e => {
                              e.stopPropagation();
                              removeEmployeeRow(emp);
                            }}
                          >
                            ✕
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="all-staff-slot-del"
                          title="Remove extra work type"
                          onClick={e => {
                            e.stopPropagation();
                            removeSlot(emp.id, slot.key);
                          }}
                        >
                          ✕
                        </button>
                      )}
                    </td>
                  </tr>
                );
              });
            })}
            {pagedStaff.length === 0 && (
              <tr>
                <td colSpan={5} style={{ textAlign: 'center', padding: 24, color: '#64748b' }}>
                  No staff match the current filter. Use <strong>+ Add Staff</strong> or{' '}
                  <strong>Clear Filters</strong>.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="table-footer paginated-footer">
        <span>
          Showing {visibleStaff.length ? (safePage - 1) * effectivePageSize + 1 : 0}–
          {Math.min(safePage * effectivePageSize, visibleStaff.length)} of {visibleStaff.length} staff
        </span>
        <div className="pager">
          <label>
            Rows
            <select value={pageSize} onChange={e => setPageSize(Number(e.target.value))}>
              <option value={5}>5</option>
              <option value={10}>10</option>
              <option value={20}>20</option>
              <option value={50}>50</option>
              <option value={0}>All</option>
            </select>
          </label>
          <button type="button" className="outline" disabled={safePage === 1} onClick={() => setPage(p => Math.max(1, p - 1))}>
            Prev
          </button>
          <span>
            Page {safePage} / {pageCount}
          </span>
          <button
            type="button"
            className="outline"
            disabled={safePage === pageCount}
            onClick={() => setPage(p => Math.min(pageCount, p + 1))}
          >
            Next
          </button>
        </div>
      </div>

      <div className="all-staff-sticky-bar">
        <div className="all-staff-summary-pill">
          Entered: {summary.staffCount} Staff · {summary.entryCount} Entries · Total Qty:{' '}
          {summary.totalQty.toLocaleString('en-IN')} pcs · Grand Total: {money(summary.totalAmt)}
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button type="button" className="outline" onClick={clearQuantities}>
            Clear Quantities
          </button>
          <button type="button" className="primary" onClick={handleSave}>
            + Save Work Entries (Qty &gt; 0)
          </button>
        </div>
      </div>

      {confirmRemoveEmp &&
        createPortal(
          <div className="stock-modal-overlay bom-modal-overlay" onClick={() => setConfirmRemoveEmp(null)}>
            <div
              className="stock-modal entry-modal"
              role="dialog"
              aria-modal="true"
              style={{
                maxWidth: 440,
                padding: '20px 22px',
                borderRadius: 14,
                background: '#ffffff',
                boxShadow: '0 20px 50px rgba(15, 23, 42, 0.25)',
                border: '1px solid #e2e8f0',
              }}
              onClick={e => e.stopPropagation()}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, marginBottom: 14 }}>
                <div
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 10,
                    background: '#fef2f2',
                    color: '#dc2626',
                    display: 'grid',
                    placeItems: 'center',
                    flexShrink: 0,
                  }}
                >
                  <AlertTriangle size={20} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: '#0f172a' }}>
                    Remove Employee Row?
                  </h3>
                  <p style={{ margin: '4px 0 0', fontSize: 13, color: '#475569', lineHeight: 1.45 }}>
                    <strong>{confirmRemoveEmp.emp.name}</strong> ({confirmRemoveEmp.emp.id}) currently has{' '}
                    <strong>{confirmRemoveEmp.slotCount} work type(s)</strong> and{' '}
                    <strong>{confirmRemoveEmp.totalQty.toLocaleString('en-IN')} pcs</strong> entered.
                  </p>
                </div>
              </div>
              <div
                style={{
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: 8,
                  padding: '8px 12px',
                  fontSize: 12,
                  color: '#64748b',
                  marginBottom: 16,
                }}
              >
                You can restore this employee anytime using <strong>+ Add Staff</strong> or{' '}
                <strong>↺ Restore Removed</strong>.
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button type="button" className="outline" onClick={() => setConfirmRemoveEmp(null)}>
                  Cancel
                </button>
                <button
                  type="button"
                  style={{
                    background: '#dc2626',
                    color: '#fff',
                    border: '1px solid #dc2626',
                    borderRadius: 8,
                    padding: '8px 16px',
                    fontWeight: 700,
                    fontSize: 13,
                    cursor: 'pointer',
                  }}
                  onClick={() => confirmAndRemoveEmployee(confirmRemoveEmp.emp.id)}
                >
                  Remove Employee
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </article>
  );
}
