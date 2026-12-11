import { useMemo, useState } from 'react';
import { CheckCircle2, Grid, Printer, Save, Upload } from 'lucide-react';
import type { Employee, WorkType } from '../../shared/types';
import type { CompanySettings } from '../settings/SettingsPage';
import { CompanyPrintHeader, PrintPreview } from '../../shared/ui';
import { displayDate } from '../../shared/dateDisplay';
import { money, useStoredState, workTypeCode } from '../../shared/utils';
import { getStoredGeminiApiKey, setStoredGeminiApiKey } from '../../shared/voiceWorkEntry';
import {
  extractWorkSheetEntriesFromImage,
  readImageOrPdfToDataUrl,
} from '../../shared/workRateImageImport';

type DailyWorkSheetPanelProps = {
  employees: Employee[];
  workTypes: WorkType[];
  company: CompanySettings;
  unitLabel?: string;
  onSaveWorkEntries: (
    entries: Array<{
      date: string;
      employeeId: string;
      workTypeId: string;
      quantity: number;
      remarks: string;
    }>,
  ) => void;
};

type SheetMode = 'print' | 'grid' | 'ai';

type AiReviewRow = {
  key: string;
  selected: boolean;
  employeeId: string;
  workTypeId: string;
  quantity: number;
  remarks: string;
};

export function DailyWorkSheetPanel({
  employees,
  workTypes,
  company,
  unitLabel,
  onSaveWorkEntries,
}: DailyWorkSheetPanelProps) {
  const activeEmployees = useMemo(
    () => employees.filter(e => e.status === 'Active'),
    [employees],
  );
  const activeWorkTypes = useMemo(
    () => workTypes.filter(w => w.status === 'Active'),
    [workTypes],
  );

  const [workDate, setWorkDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [mode, setMode] = useState<SheetMode>('print');
  const [staffPrefs, setStaffPrefs] = useStoredState<Record<string, string[]>>(
    'garment-daily-work-sheet-prefs',
    {},
  );
  const [selectedStaffIds, setSelectedStaffIds] = useStoredState<string[]>(
    'garment-daily-work-sheet-selected',
    [],
  );
  const [focusedStaffId, setFocusedStaffId] = useState<string>('');
  const [workSearch, setWorkSearch] = useState('');
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [gridQtys, setGridQtys] = useState<Record<string, number>>({});
  const [gridRemarks, setGridRemarks] = useState<Record<string, string>>({});
  const [savedNotice, setSavedNotice] = useState('');

  // AI photo upload state
  const [sheetImage, setSheetImage] = useState('');
  const [apiKeyInput, setApiKeyInput] = useState(() => getStoredGeminiApiKey());
  const [extracting, setExtracting] = useState(false);
  const [aiError, setAiError] = useState('');
  const [aiRows, setAiRows] = useState<AiReviewRow[]>([]);

  const effectiveSelectedSet = useMemo(() => {
    const validIds = new Set(activeEmployees.map(e => e.id));
    const filtered = selectedStaffIds.filter(id => validIds.has(id));
    if (filtered.length > 0) return new Set(filtered);
    return new Set(activeEmployees.slice(0, 30).map(e => e.id));
  }, [activeEmployees, selectedStaffIds]);

  const selectedStaff = useMemo(
    () => activeEmployees.filter(e => effectiveSelectedSet.has(e.id)),
    [activeEmployees, effectiveSelectedSet],
  );

  const currentStaffId =
    activeEmployees.find(e => e.id === focusedStaffId)?.id ||
    selectedStaff[0]?.id ||
    activeEmployees[0]?.id ||
    '';

  const currentCheckedIds = useMemo(
    () => new Set(staffPrefs[currentStaffId] || []),
    [staffPrefs, currentStaffId],
  );

  const filteredWorkTypes = useMemo(() => {
    const q = workSearch.trim().toLowerCase();
    return activeWorkTypes.filter(
      w =>
        !q ||
        w.name.toLowerCase().includes(q) ||
        workTypeCode(w).toLowerCase().includes(q),
    );
  }, [activeWorkTypes, workSearch]);

  const toggleStaffSelected = (id: string, checked: boolean) => {
    const base = new Set(effectiveSelectedSet);
    if (checked) base.add(id);
    else base.delete(id);
    setSelectedStaffIds(Array.from(base));
  };

  const toggleWorkForStaff = (empId: string, workTypeId: string, checked: boolean) => {
    setStaffPrefs(prev => {
      const cur = new Set(prev[empId] || []);
      if (checked) cur.add(workTypeId);
      else cur.delete(workTypeId);
      return { ...prev, [empId]: Array.from(cur) };
    });
  };

  const worksForStaff = (empId: string) => {
    const ids = new Set(staffPrefs[empId] || []);
    return activeWorkTypes.filter(w => ids.has(w.id));
  };

  const maxSlots = useMemo(() => {
    const counts = selectedStaff.map(s => worksForStaff(s.id).length);
    return Math.max(3, ...counts);
  }, [selectedStaff, staffPrefs, activeWorkTypes]);

  const handleSaveGrid = () => {
    const toSave: Array<{
      date: string;
      employeeId: string;
      workTypeId: string;
      quantity: number;
      remarks: string;
    }> = [];
    for (const s of selectedStaff) {
      for (const wt of worksForStaff(s.id)) {
        const key = `${s.id}__${wt.id}`;
        const qty = Number(gridQtys[key] || 0);
        if (qty > 0) {
          toSave.push({
            date: workDate,
            employeeId: s.id,
            workTypeId: wt.id,
            quantity: qty,
            remarks: (gridRemarks[key] || '').trim(),
          });
        }
      }
    }
    if (!toSave.length) {
      setSavedNotice('Enter at least one quantity greater than 0 before saving.');
      return;
    }
    onSaveWorkEntries(toSave);
    setGridQtys({});
    setGridRemarks({});
    setSavedNotice(`Saved ${toSave.length} daily work entr${toSave.length === 1 ? 'y' : 'ies'} for ${displayDate(workDate)}.`);
  };

  const handleExtractPhoto = async () => {
    setExtracting(true);
    setAiError('');
    try {
      const extracted = await extractWorkSheetEntriesFromImage(
        sheetImage,
        activeEmployees,
        activeWorkTypes.map(w => ({ id: w.id, code: workTypeCode(w), name: w.name })),
        apiKeyInput,
      );
      setAiRows(
        extracted.map((r, idx) => ({
          key: `${idx}-${Date.now()}`,
          selected: Boolean(r.employeeId && r.workTypeId && r.quantity > 0),
          employeeId: r.employeeId,
          workTypeId: r.workTypeId,
          quantity: r.quantity,
          remarks: r.remarks,
        })),
      );
      if (!extracted.length) {
        setAiError('No handwritten quantities > 0 were found in this photo.');
      }
    } catch (err) {
      setAiError((err as Error).message);
    } finally {
      setExtracting(false);
    }
  };

  const handleSaveAiRows = () => {
    const valid = aiRows.filter(
      r => r.selected && r.employeeId && r.workTypeId && Number(r.quantity) > 0,
    );
    if (!valid.length) {
      setAiError('Select at least one valid row with Staff, Work Type, and Qty > 0.');
      return;
    }
    onSaveWorkEntries(
      valid.map(r => ({
        date: workDate,
        employeeId: r.employeeId,
        workTypeId: r.workTypeId,
        quantity: Number(r.quantity),
        remarks: r.remarks.trim(),
      })),
    );
    setAiRows([]);
    setSheetImage('');
    setSavedNotice(`Saved ${valid.length} AI-extracted work entr${valid.length === 1 ? 'y' : 'ies'} for ${displayDate(workDate)}.`);
  };

  const printHeaderCompany = unitLabel ? { ...company, name: unitLabel } : company;

  const a4SheetDoc = (
    <div
      className="tax-doc"
      style={{
        padding: '10px 12px',
        border: '1.5px solid #1e3a8a',
        borderRadius: 6,
        background: '#fff',
      }}
    >
      <div style={{ borderBottom: '1.5px solid #1e3a8a', paddingBottom: 6, marginBottom: 6 }}>
        <CompanyPrintHeader company={printHeaderCompany} />
      </div>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontSize: 11,
          padding: '4px 8px',
          background: '#eff6ff',
          border: '1px solid #bfdbfe',
          borderRadius: 4,
          marginBottom: 6,
          color: '#1e3a8a',
        }}
      >
        <strong>DAILY WORK ENTRY SHEET (1 ROW PER STAFF)</strong>
        <span>
          Date: <strong>{displayDate(workDate)}</strong> · Staff: <strong>{selectedStaff.length}</strong>
        </span>
      </div>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 10 }}>
        <thead>
          <tr>
            <th style={{ background: '#1e3a8a', color: '#fff', padding: '4px 5px', border: '1px solid #1e3a8a', width: 24 }}>#</th>
            <th style={{ background: '#1e3a8a', color: '#fff', padding: '4px 6px', border: '1px solid #1e3a8a', width: 145, textAlign: 'left' }}>STAFF ID &amp; NAME</th>
            {Array.from({ length: maxSlots }).map((_, idx) => (
              <th key={idx} style={{ background: '#1e3a8a', color: '#fff', padding: '4px 6px', border: '1px solid #1e3a8a', textAlign: 'left' }}>
                WORK {idx + 1} / QTY
              </th>
            ))}
            <th style={{ background: '#1e3a8a', color: '#fff', padding: '4px 6px', border: '1px solid #1e3a8a', width: 115, textAlign: 'left' }}>EXTRA / QTY</th>
          </tr>
        </thead>
        <tbody>
          {selectedStaff.map((s, idx) => {
            const items = worksForStaff(s.id);
            return (
              <tr key={s.id} style={{ background: idx % 2 === 1 ? '#f8fafc' : '#fff' }}>
                <td style={{ border: '1px solid #cbd5e1', padding: '2px 5px', textAlign: 'center', height: 22 }}>{idx + 1}</td>
                <td style={{ border: '1px solid #cbd5e1', padding: '2px 6px', whiteSpace: 'nowrap' }}>
                  <strong>{s.name}</strong> <span style={{ color: '#64748b', fontSize: 9 }}>({s.id})</span>
                </td>
                {Array.from({ length: maxSlots }).map((_, slotIdx) => {
                  const wt = items[slotIdx];
                  return (
                    <td key={slotIdx} style={{ border: '1px solid #cbd5e1', padding: '2px 5px' }}>
                      {wt ? (
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}>
                          <span style={{ fontSize: 9.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 120 }}>
                            <strong>{workTypeCode(wt)}</strong> {wt.name}
                          </span>
                          <span style={{ display: 'inline-block', width: 34, height: 15, border: '1px solid #64748b', borderRadius: 2, background: '#fff', flexShrink: 0 }} />
                        </div>
                      ) : (
                        <span style={{ color: '#cbd5e1' }}>—</span>
                      )}
                    </td>
                  );
                })}
                <td style={{ border: '1px solid #cbd5e1', padding: '2px 5px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}>
                    <span style={{ color: '#94a3b8', fontSize: 9 }}>_______</span>
                    <span style={{ display: 'inline-block', width: 34, height: 15, border: '1px solid #64748b', borderRadius: 2, background: '#fff', flexShrink: 0 }} />
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      {savedNotice && (
        <div className="salary-success" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <CheckCircle2 size={16} /> {savedNotice}
          </span>
          <button type="button" className="outline mini-action" onClick={() => setSavedNotice('')}>Dismiss</button>
        </div>
      )}

      <article className="card salary-panel">
        <div className="cardhead" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h2>Step 1: Select Staff &amp; Their Work Types (Dynamic)</h2>
            <p>Each employee&apos;s checked work types are remembered automatically for the next day. Pick who worked today and tweak any checkboxes.</p>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, margin: 0, fontSize: 12.5, fontWeight: 600 }}>
              Work Date
              <input type="date" value={workDate} onChange={e => setWorkDate(e.target.value)} />
            </label>
            <button type="button" className="outline" onClick={() => setSelectedStaffIds(activeEmployees.slice(0, 30).map(e => e.id))}>Select First 30</button>
            <button type="button" className="outline" onClick={() => setSelectedStaffIds([])}>Reset</button>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(220px, 280px) 1fr', gap: 14 }}>
          <div style={{ border: '1px solid #e2e8f0', borderRadius: 10, padding: 10, background: '#f8fafc' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 700, color: '#334155', marginBottom: 8 }}>
              <span>1. STAFF ({selectedStaff.length}/{activeEmployees.length})</span>
            </div>
            <div style={{ display: 'grid', gap: 6, maxHeight: 230, overflowY: 'auto' }}>
              {activeEmployees.map(emp => {
                const isSelected = effectiveSelectedSet.has(emp.id);
                const isFocused = emp.id === currentStaffId;
                const count = (staffPrefs[emp.id] || []).length;
                return (
                  <div
                    key={emp.id}
                    onClick={() => setFocusedStaffId(emp.id)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      padding: '6px 8px',
                      borderRadius: 8,
                      cursor: 'pointer',
                      background: isFocused ? '#eff6ff' : '#fff',
                      border: `1px solid ${isFocused ? '#2563eb' : '#cbd5e1'}`,
                      fontSize: 12.5,
                    }}
                  >
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, margin: 0, cursor: 'pointer' }} onClick={e => e.stopPropagation()}>
                      <input type="checkbox" checked={isSelected} onChange={e => toggleStaffSelected(emp.id, e.target.checked)} />
                      <span><strong>{emp.name}</strong> <small style={{ color: '#64748b' }}>({emp.id})</small></span>
                    </label>
                    <small style={{ color: '#475569', whiteSpace: 'nowrap' }}>{count} works</small>
                  </div>
                );
              })}
              {!activeEmployees.length && <p style={{ fontSize: 12, color: '#64748b' }}>No active staff in this unit.</p>}
            </div>
          </div>

          <div style={{ border: '1px solid #e2e8f0', borderRadius: 10, padding: 10, background: '#f8fafc' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: '#1e3a8a' }}>
                2. WORK TYPES FOR {activeEmployees.find(e => e.id === currentStaffId)?.name || 'STAFF'} ({currentCheckedIds.size} checked)
              </span>
              <input
                type="text"
                placeholder="Search work types..."
                value={workSearch}
                onChange={e => setWorkSearch(e.target.value)}
                style={{ maxWidth: 230, padding: '5px 9px', fontSize: 12 }}
              />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(195px, 1fr))', gap: 6, maxHeight: 195, overflowY: 'auto' }}>
              {filteredWorkTypes.map(wt => {
                const checked = currentCheckedIds.has(wt.id);
                return (
                  <label
                    key={wt.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '5px 8px',
                      borderRadius: 7,
                      margin: 0,
                      cursor: 'pointer',
                      fontSize: 12,
                      background: checked ? '#f0fdfa' : '#fff',
                      border: `1px solid ${checked ? '#0d9488' : '#e2e8f0'}`,
                      fontWeight: checked ? 600 : 400,
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={!currentStaffId}
                      onChange={e => toggleWorkForStaff(currentStaffId, wt.id, e.target.checked)}
                    />
                    <span style={{ fontSize: 10.5, background: '#e2e8f0', padding: '1px 5px', borderRadius: 4, fontWeight: 700 }}>
                      {workTypeCode(wt)}
                    </span>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {wt.name} ({money(wt.rate)})
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
          <button type="button" className={mode === 'print' ? 'primary' : 'outline'} onClick={() => setMode('print')}>
            <Printer size={15} /> 1. 1-Page Print Sheet
          </button>
          <button type="button" className={mode === 'grid' ? 'primary' : 'outline'} onClick={() => setMode('grid')}>
            <Grid size={15} /> 2. Quick Qty Grid
          </button>
          <button type="button" className={mode === 'ai' ? 'primary' : 'outline'} onClick={() => setMode('ai')}>
            <Upload size={15} /> 3. Upload Filled Sheet (AI)
          </button>
        </div>
      </article>

      {mode === 'print' && (
        <article className="card salary-panel">
          <div className="cardhead" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div>
              <h2>1-Page A4 Daily Work Sheet ({selectedStaff.length} Staff)</h2>
              <p>Compact 1-row-per-employee table fits up to 30 staff on a single A4 page.</p>
            </div>
            <button type="button" className="primary" disabled={!selectedStaff.length} onClick={() => setShowPrintModal(true)}>
              <Printer size={15} /> Print 1-Page Sheet
            </button>
          </div>
          {a4SheetDoc}
        </article>
      )}

      {mode === 'grid' && (
        <article className="card jobs module-table">
          <div className="cardhead" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div>
              <h2>Quick Qty Entry Grid — {displayDate(workDate)}</h2>
              <p>Type quantities for each worker&apos;s checked operations and click Save All.</p>
            </div>
            <button type="button" className="primary" onClick={handleSaveGrid}>
              <Save size={15} /> Save All Non-Zero Entries
            </button>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table>
              <thead>
                <tr>
                  <th>STAFF</th>
                  <th>WORK TYPE</th>
                  <th style={{ width: 95 }}>RATE</th>
                  <th style={{ width: 110 }}>QTY</th>
                  <th style={{ width: 110 }}>AMOUNT</th>
                  <th>REMARKS</th>
                </tr>
              </thead>
              <tbody>
                {selectedStaff.flatMap(s =>
                  worksForStaff(s.id).map(wt => {
                    const key = `${s.id}__${wt.id}`;
                    const q = Number(gridQtys[key] || 0);
                    return (
                      <tr key={key}>
                        <td><strong>{s.name}</strong> <small style={{ color: '#64748b' }}>({s.id})</small></td>
                        <td><strong>{workTypeCode(wt)}</strong> · {wt.name}</td>
                        <td>{money(wt.rate)}</td>
                        <td>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            placeholder="0"
                            value={gridQtys[key] || ''}
                            onChange={e => setGridQtys(prev => ({ ...prev, [key]: Number(e.target.value) || 0 }))}
                          />
                        </td>
                        <td><strong>{money(q * wt.rate)}</strong></td>
                        <td>
                          <input
                            placeholder="Optional"
                            value={gridRemarks[key] || ''}
                            onChange={e => setGridRemarks(prev => ({ ...prev, [key]: e.target.value }))}
                          />
                        </td>
                      </tr>
                    );
                  }),
                )}
                {selectedStaff.every(s => worksForStaff(s.id).length === 0) && (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', color: '#64748b', padding: 16 }}>
                      Check at least one work type for a selected staff member above to load the Quick Qty Grid.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </article>
      )}

      {mode === 'ai' && (
        <article className="card salary-panel">
          <div className="cardhead" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div>
              <h2>Upload Filled Sheet Photo (Gemini 3.5 Flash Lite)</h2>
              <p>Take a photo of the filled 1-page sheet, extract handwritten quantities with AI, review and save.</p>
            </div>
            {aiRows.length > 0 && (
              <button type="button" className="primary" onClick={handleSaveAiRows}>
                <Save size={15} /> Save Verified Entries ({aiRows.filter(r => r.selected).length})
              </button>
            )}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end', marginBottom: 12 }}>
            <label style={{ flex: '1 1 240px', margin: 0 }}>
              Filled sheet (Image or PDF)
              <input
                type="file"
                accept="image/*,application/pdf,.pdf"
                onChange={async e => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  try {
                    const dataUrl = await readImageOrPdfToDataUrl(file);
                    setSheetImage(dataUrl);
                    setAiError('');
                  } catch (err) {
                    setAiError((err as Error).message);
                  }
                }}
              />
            </label>
            <label style={{ flex: '1 1 220px', margin: 0 }}>
              Gemini API Key (saved locally)
              <input
                type="password"
                placeholder="AIza..."
                value={apiKeyInput}
                onChange={e => {
                  setApiKeyInput(e.target.value);
                  setStoredGeminiApiKey(e.target.value);
                }}
              />
            </label>
            <button
              type="button"
              className="primary"
              disabled={!sheetImage || extracting}
              onClick={handleExtractPhoto}
            >
              {extracting ? 'Extracting...' : 'Extract Quantities with AI'}
            </button>
          </div>
          {aiError && <p role="alert" className="stock-form-error">{aiError}</p>}
          {aiRows.length > 0 && (
            <div style={{ overflowX: 'auto' }}>
              <table>
                <thead>
                  <tr>
                    <th style={{ width: 36 }}>
                      <input
                        type="checkbox"
                        checked={aiRows.every(r => r.selected)}
                        onChange={e => setAiRows(rows => rows.map(r => ({ ...r, selected: e.target.checked })))}
                      />
                    </th>
                    <th>STAFF</th>
                    <th>WORK TYPE</th>
                    <th style={{ width: 100 }}>QTY</th>
                    <th>REMARKS</th>
                  </tr>
                </thead>
                <tbody>
                  {aiRows.map(row => (
                    <tr key={row.key}>
                      <td style={{ textAlign: 'center' }}>
                        <input
                          type="checkbox"
                          checked={row.selected}
                          onChange={e => setAiRows(rows => rows.map(r => r.key === row.key ? { ...r, selected: e.target.checked } : r))}
                        />
                      </td>
                      <td>
                        <select
                          value={row.employeeId}
                          onChange={e => setAiRows(rows => rows.map(r => r.key === row.key ? { ...r, employeeId: e.target.value } : r))}
                        >
                          <option value="">Select staff</option>
                          {activeEmployees.map(emp => <option key={emp.id} value={emp.id}>{emp.name} ({emp.id})</option>)}
                        </select>
                      </td>
                      <td>
                        <select
                          value={row.workTypeId}
                          onChange={e => setAiRows(rows => rows.map(r => r.key === row.key ? { ...r, workTypeId: e.target.value } : r))}
                        >
                          <option value="">Select work</option>
                          {activeWorkTypes.map(wt => <option key={wt.id} value={wt.id}>{workTypeCode(wt)} · {wt.name}</option>)}
                        </select>
                      </td>
                      <td>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={row.quantity}
                          onChange={e => setAiRows(rows => rows.map(r => r.key === row.key ? { ...r, quantity: Number(e.target.value) || 0 } : r))}
                        />
                      </td>
                      <td>
                        <input
                          value={row.remarks}
                          onChange={e => setAiRows(rows => rows.map(r => r.key === row.key ? { ...r, remarks: e.target.value } : r))}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </article>
      )}

      {showPrintModal && (
        <PrintPreview
          doc={a4SheetDoc}
          onClose={() => setShowPrintModal(false)}
        />
      )}
    </div>
  );
}
