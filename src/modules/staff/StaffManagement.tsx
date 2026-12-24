import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, Download, Eye, IndianRupee, Plus, Printer, Save, Upload, Users, Edit, Trash2, X, Search, RotateCcw } from 'lucide-react';
import type { CompanySettings } from '../settings/SettingsPage';
import type { Employee as StaffEmployee, GarmentUnitSettings, SalaryType } from '../../shared/types';
import { defaultCompanySettings, defaultGarmentUnitSettings } from '../../shared/defaults';
import { CompanyPrintHeader, PrintPreview } from '../../shared/ui';
import { VoiceStaffEntryButton } from '../../shared/VoiceStaffEntryButton';
import { useGarmentUnit } from '../../shared/GarmentUnitContext';
import { compareStaffOrder, getEffectiveStaffOrder, getStaffOrderMap, saveStaffOrderMap } from '../../shared/utils';
import { getStoredGeminiApiKey, setStoredGeminiApiKey } from '../../shared/voiceWorkEntry';
import {
  exportStaffToExcel,
  extractStaffFromImage,
  isSpreadsheetFile,
  parseStaffFromSpreadsheet,
  readImageOrPdfToDataUrl,
} from '../../shared/workRateImageImport';

export type { StaffEmployee };
type WorkType={id:string;name:string;rate:number;status:'Active'|'Inactive';unit:string};
type AdvanceEntry={id:string;date:string;employeeId:string;amount:number;mode:'Cash'|'UPI'|'Bank';remarks:string};
type StaffTab='list'|'add';

type StaffManagementProps={
  employees:StaffEmployee[];
  setEmployees:Dispatch<SetStateAction<StaffEmployee[]>>;
  workTypes:WorkType[];
  advances:AdvanceEntry[];
  activeTab:StaffTab;
  onTabChange:(tab:StaffTab)=>void;
  company?:CompanySettings;
  unitSettings?:GarmentUnitSettings;
};

const money=(value:number)=>`Rs. ${value.toLocaleString('en-IN')}`;
const STAFF_ROLES=['Tailor','Helper','Cutting Master','Finishing / Packing','Supervisor','Accountant','Other'] as const;

export function StaffManagement({employees,setEmployees,workTypes,advances,activeTab,onTabChange,company=defaultCompanySettings,unitSettings=defaultGarmentUnitSettings}:StaffManagementProps){
  const multiUnit = Boolean(unitSettings.enabled && unitSettings.units.length > 0);
  const unitOptions = unitSettings.units || [];
  const { activeUnit } = useGarmentUnit();
  const [unitFilter, setUnitFilter] = useState(() => activeUnit === '__common__' ? '__unassigned__' : (activeUnit || 'All'));
  useEffect(() => { setUnitFilter(activeUnit === '__common__' ? '__unassigned__' : (activeUnit || 'All')); }, [activeUnit]);
  const [roleFilter, setRoleFilter] = useState('All');
  const [nameFilter, setNameFilter] = useState('');
  const [keywordFilter, setKeywordFilter] = useState('');
  const [appliedName, setAppliedName] = useState('');
  const [appliedKeyword, setAppliedKeyword] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All'|'Active'|'Inactive'|'Left'>('All');
  const [salaryTypeFilter, setSalaryTypeFilter] = useState<'All'|SalaryType>('All');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [savedPopup, setSavedPopup] = useState<{ title: string; message: string } | null>(null);
  const [viewingEmp, setViewingEmp] = useState<StaffEmployee | null>(null);
  
  const [editingEmp, setEditingEmp] = useState<StaffEmployee | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [staffSort, setStaffSort] = useState<{ key: 'id' | 'name' | 'type' | 'mobile' | 'salaryType' | 'joiningDate' | 'status'; dir: 1 | -1 } | null>(null);
  const [openStaffAction, setOpenStaffAction] = useState<string | null>(null);
  const [dropdownPos, setDropdownPos] = useState<{ top: number; left: number } | null>(null);
  const [moreStaffMenu, setMoreStaffMenu] = useState<{ top: number; left: number } | null>(null);
  const [compactStaffActions, setCompactStaffActions] = useState(false);
  const filterBarRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = filterBarRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const check = () => setCompactStaffActions(el.clientWidth > 0 && el.clientWidth < 1040);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    if (!moreStaffMenu) return;
    const close = () => setMoreStaffMenu(null);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMoreStaffMenu(null); };
    window.addEventListener('click', close);
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('click', close); window.removeEventListener('keydown', onKey); };
  }, [moreStaffMenu]);
  const [showPrintStaff, setShowPrintStaff] = useState(false);
  const [importStaffModal, setImportStaffModal] = useState<{
    fileDataUrl: string;
    fileName: string;
    apiKeyInput: string;
    duplicateAction: 'skip' | 'update';
    extracting: boolean;
    error: string;
    items: {
      key: string;
      selected: boolean;
      name: string;
      mobile: string;
      role: string;
      salaryType: SalaryType;
      rate: number;
      joiningDate: string;
      bankName: string;
      ifscCode: string;
      accountNumber: string;
      existing: StaffEmployee | null;
    }[];
  } | null>(null);

  const openImportStaffModal = () =>
    setImportStaffModal({
      fileDataUrl: '',
      fileName: '',
      apiKeyInput: getStoredGeminiApiKey(),
      duplicateAction: 'skip',
      extracting: false,
      error: '',
      items: [],
    });

  const handleImportStaffSave = () => {
    if (!importStaffModal) return;
    const chosen = importStaffModal.items.filter(r => r.selected && r.name.trim());
    if (!chosen.length) {
      setImportStaffModal(m => (m ? { ...m, error: 'Select at least one valid staff row.' } : m));
      return;
    }
    let addedCount = 0;
    let updatedCount = 0;
    setEmployees(current => {
      const next = [...current];
      let maxNum = next.reduce((mx, e) => {
        const match = /(\d+)$/.exec(e.id);
        return Math.max(mx, match ? Number(match[1]) : 0);
      }, 0);
      const todayIso = new Date().toISOString().slice(0, 10);
      for (const row of chosen) {
        const cleanName = row.name.trim();
        const existingIdx = next.findIndex(
          e => e.name.trim().toLowerCase() === cleanName.toLowerCase(),
        );
        if (existingIdx >= 0) {
          if (importStaffModal.duplicateAction === 'update') {
            next[existingIdx] = {
              ...next[existingIdx],
              type: row.role || next[existingIdx].type,
              mobile: row.mobile || next[existingIdx].mobile,
              salaryType: row.salaryType,
              dailyRate: row.salaryType === 'Daily Wage' ? row.rate : next[existingIdx].dailyRate,
              monthlySalary: row.salaryType === 'Fixed Monthly' ? row.rate : next[existingIdx].monthlySalary,
              joiningDate: row.joiningDate || next[existingIdx].joiningDate,
            };
            updatedCount++;
          }
          continue;
        }
        maxNum += 1;
        const id = `EMP-${String(maxNum).padStart(3, '0')}`;
        next.unshift({
          id,
          name: cleanName,
          type: row.role || 'Tailor',
          mobile: row.mobile || '',
          salaryType: row.salaryType,
          dailyRate: row.salaryType === 'Daily Wage' ? row.rate : 0,
          monthlySalary: row.salaryType === 'Fixed Monthly' ? row.rate : 0,
          joiningDate: row.joiningDate || todayIso,
          status: 'Active',
          address: '',
          unit: activeUnit && activeUnit !== '__common__' ? activeUnit : undefined,
        });
        addedCount++;
      }
      return next;
    });
    setImportStaffModal(null);
    setSavedPopup({
      title: 'Staff Import Complete',
      message: `${addedCount} staff added${updatedCount ? `, ${updatedCount} updated` : ''}.`,
    });
  };

  const roleFilterOptions = useMemo(() => {
    const extras = employees.map(e => (e.type || 'Staff').trim()).filter(Boolean);
    return Array.from(new Set<string>([...STAFF_ROLES, ...extras]));
  }, [employees]);

  const handleSearch = () => {
    setAppliedName(nameFilter.trim());
    setAppliedKeyword(keywordFilter.trim());
    setPage(1);
  };

  const handleClear = () => {
    setNameFilter('');
    setKeywordFilter('');
    setAppliedName('');
    setAppliedKeyword('');
    setStatusFilter('All');
    setSalaryTypeFilter('All');
    setRoleFilter('All');
    setUnitFilter('All');
    setPage(1);
  };

  useEffect(() => {
    if (!openStaffAction) return;
    const handler = () => {
      setOpenStaffAction(null);
      setDropdownPos(null);
    };
    document.addEventListener('click', handler);
    return () => document.removeEventListener('click', handler);
  }, [openStaffAction]);

  type StaffRowDraft = {
    key: string;
    name: string;
    type: string;
    mobile: string;
    address: string;
    joiningDate: string;
    status: StaffEmployee['status'];
    salaryType: SalaryType;
    monthlySalary: number;
    dailyRate: number;
    unit: string;
  };
  const emptyStaffRow = (): StaffRowDraft => ({
    key: crypto.randomUUID(),
    name: '',
    type: 'Tailor',
    mobile: '',
    address: '',
    joiningDate: new Date().toISOString().slice(0, 10),
    status: 'Active',
    salaryType: 'Piece Rate',
    monthlySalary: 0,
    dailyRate: 0,
    unit: unitFilter !== 'All' && unitFilter !== '__unassigned__' ? unitFilter : (unitOptions[0] || ''),
  });
  const [showAddModal, setShowAddModal] = useState(activeTab === 'add');
  const [staffRows, setStaffRows] = useState<StaffRowDraft[]>(() => [emptyStaffRow()]);
  const [addError, setAddError] = useState('');
  const openAddModal = () => {
    setStaffRows([emptyStaffRow()]);
    setAddError('');
    setShowAddModal(true);
  };
  const closeAddModal = () => {
    setShowAddModal(false);
    setAddError('');
    onTabChange('list');
  };
  const updateStaffRow = (key: string, patch: Partial<StaffRowDraft>) => {
    setStaffRows(rows => rows.map(row => row.key === key ? { ...row, ...patch } : row));
    setAddError('');
  };

  const visibleEmployees = useMemo(() => {
    const nQuery = (appliedName || nameFilter).trim().toLowerCase();
    const kQuery = (appliedKeyword || keywordFilter).trim().toLowerCase();
    return employees.filter(e => {
      if (statusFilter !== 'All' && e.status !== statusFilter) return false;
      if (salaryTypeFilter !== 'All' && (e.salaryType || 'Piece Rate') !== salaryTypeFilter) return false;
      if (roleFilter !== 'All' && (e.type || 'Staff') !== roleFilter) return false;
      if (multiUnit && unitFilter !== 'All') {
        if (unitFilter === '__unassigned__') { if (e.unit) return false; }
        else if (e.unit !== unitFilter) return false;
      }
      if (nQuery && !e.name.toLowerCase().includes(nQuery)) return false;
      if (kQuery) {
        const combined = `${e.id} ${e.name} ${e.type || ''} ${e.mobile || ''} ${e.address || ''}`.toLowerCase();
        if (!combined.includes(kQuery)) return false;
      }
      return true;
    });
  }, [employees, statusFilter, salaryTypeFilter, roleFilter, appliedName, nameFilter, appliedKeyword, keywordFilter, multiUnit, unitFilter]);

  useEffect(() => {
    if (!multiUnit && unitFilter !== 'All') setUnitFilter('All');
  }, [multiUnit, unitFilter]);

  const sortedEmployees = useMemo(() => {
    if (!staffSort) return [...visibleEmployees].sort(compareStaffOrder);
    return [...visibleEmployees].sort((a, b) => {
      const av = staffSort.key === 'salaryType' ? (a.salaryType || 'Piece Rate') : String(a[staffSort.key] || '');
      const bv = staffSort.key === 'salaryType' ? (b.salaryType || 'Piece Rate') : String(b[staffSort.key] || '');
      return staffSort.dir * av.localeCompare(bv, undefined, { numeric: true, sensitivity: 'base' });
    });
  }, [visibleEmployees, staffSort]);

  const totalPages=Math.max(1,Math.ceil(sortedEmployees.length/pageSize));
  const pageEmployees=useMemo(()=>sortedEmployees.slice((page-1)*pageSize,page*pageSize),[sortedEmployees,page,pageSize]);
  const unitEmployees=useMemo(()=>employees.filter(e=>{
    if (!multiUnit || unitFilter === 'All') return true;
    if (unitFilter === '__unassigned__') return !e.unit;
    return e.unit === unitFilter;
  }),[employees,multiUnit,unitFilter]);
  const unitEmployeeIds=useMemo(()=>new Set(unitEmployees.map(e=>e.id)),[unitEmployees]);
  const active=unitEmployees.filter(e=>e.status==='Active').length;
  useEffect(()=>setPage(1),[appliedName,appliedKeyword,nameFilter,keywordFilter,statusFilter,salaryTypeFilter,roleFilter,pageSize]);
  useEffect(()=>{if(page>totalPages)setPage(totalPages)},[page,totalPages]);
  
  const updateEmployee=(id:string,changes:Partial<StaffEmployee>)=>{
    if (changes.displayOrder !== undefined) {
      const nextMap = { ...getStaffOrderMap(), [id]: Number(changes.displayOrder) };
      saveStaffOrderMap(nextMap);
    }
    setEmployees(current=>current.map(e=>e.id===id?{...e,...changes}:e));
  };

  const moveEmployeeOrder = (empId: string, dir: -1 | 1) => {
    setStaffSort(null);
    setEmployees(current => {
      const orderMap = getStaffOrderMap();
      const ordered = [...current].sort(compareStaffOrder).map((e, i) => ({
        ...e,
        displayOrder: getEffectiveStaffOrder(e, orderMap) ?? i + 1,
      }));
      const idx = ordered.findIndex(e => e.id === empId);
      const target = idx + dir;
      if (idx < 0 || target < 0 || target >= ordered.length) return current;
      const tmp = ordered[idx].displayOrder;
      ordered[idx].displayOrder = ordered[target].displayOrder;
      ordered[target].displayOrder = tmp;
      if (ordered[idx].displayOrder === ordered[target].displayOrder) {
        ordered[idx].displayOrder = target + 1;
        ordered[target].displayOrder = idx + 1;
      }
      const nextMap: Record<string, number> = { ...orderMap };
      for (const item of ordered) nextMap[item.id] = item.displayOrder;
      saveStaffOrderMap(nextMap);
      return current.map(e => ({ ...e, displayOrder: nextMap[e.id] }));
    });
  };

  const resetStaffOrder = () => {
    setStaffSort(null);
    setEmployees(current => {
      const byId = [...current].sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true, sensitivity: 'base' }));
      const nextMap: Record<string, number> = {};
      byId.forEach((e, i) => { nextMap[e.id] = i + 1; });
      saveStaffOrderMap(nextMap);
      return current.map(e => ({ ...e, displayOrder: nextMap[e.id] }));
    });
  };
  
  const saveEmployeeRow=(emp:StaffEmployee)=>{
    setEmployees(current=>current.map(e=>e.id===emp.id?{...emp}:e));
    setSavedPopup({ title: 'Staff Record Saved', message: `Saved staff record for ${emp.id} · ${emp.name}.` });
  };

  const handleUpdateModalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEmp) return;
    saveEmployeeRow(editingEmp);
    setEditingEmp(null);
  };

  const deleteStaff = (id: string, name: string) => {
    setDeleteTarget({ id, name });
  };
  const confirmDeleteStaff = () => {
    if (!deleteTarget) return;
    setEmployees(prev => prev.filter(e => e.id !== deleteTarget.id));
    setSavedPopup({ title: 'Staff Record Deleted', message: `Deleted staff record for ${deleteTarget.name}.` });
    setDeleteTarget(null);
  };

  const saveStaffRows = (e: React.FormEvent) => {
    e.preventDefault();
    if (staffRows.some(row => !row.name.trim())) {
      setAddError('Enter a staff name for every row.');
      return;
    }
    const maxId = [...employees.map(e => e.id), ...advances.map(a => a.employeeId)].reduce((max, empId) => {
      const m = empId.match(/EMP-(\d+)$/);
      return m ? Math.max(max, Number(m[1])) : max;
    }, 0);
    const created: StaffEmployee[] = staffRows.map((row, idx) => ({
      id: `EMP-${String(maxId + idx + 1).padStart(3, '0')}`,
      type: row.type || 'Tailor',
      name: row.name.trim(),
      mobile: row.mobile.trim(),
      address: row.address.trim(),
      joiningDate: row.joiningDate,
      status: row.status,
      salaryType: row.salaryType,
      monthlySalary: row.salaryType === 'Fixed Monthly' ? Number(row.monthlySalary || 0) : 0,
      dailyRate: row.salaryType === 'Daily Wage' ? Number(row.dailyRate || 0) : 0,
      ...(multiUnit && row.unit ? { unit: row.unit } : {}),
    }));
    setEmployees(current => [...created.reverse(), ...current]);
    setSavedPopup({
      title: created.length === 1 ? 'Staff Record Created' : `${created.length} Staff Records Created`,
      message: created.length === 1
        ? `Created staff record for ${created[0].id} · ${created[0].name}.`
        : `Successfully created ${created.length} staff records.`,
    });
    closeAddModal();
  };

  return <section className="content">

    <div ref={filterBarRef} className="filterbar labour-filter" style={{ display: 'flex', flexDirection: 'row', flexWrap: 'nowrap', alignItems: 'flex-end', gap: '8px', width: '100%' }}>
      <label style={{ flex: '0 1 180px', minWidth: 135 }}>
        Search Staff
        <input
          value={keywordFilter}
          onChange={e => setKeywordFilter(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') handleSearch(); }}
          placeholder="Name, ID or mobile"
          style={{ width: '100%', minWidth: 0, height: 37 }}
        />
      </label>
      {multiUnit && !activeUnit && (
        <label style={{ flex: '0 1 140px', minWidth: 115 }}>
          Garment Unit
          <select value={unitFilter} onChange={e => setUnitFilter(e.target.value)} style={{ width: '100%', minWidth: 0, height: 37 }}>
            <option value="All">All Units</option>
            {unitOptions.map(u => <option key={u} value={u}>{u}</option>)}
            <option value="__unassigned__">Unassigned</option>
          </select>
        </label>
      )}
      <label style={{ flex: '0 1 130px', minWidth: 112 }}>
        Role / Type
        <select value={roleFilter} onChange={e => { setRoleFilter(e.target.value); setPage(1); }} style={{ width: '100%', minWidth: 0, height: 37, whiteSpace: 'nowrap', padding: '0 22px 0 10px' }}>
          <option value="All">All Roles</option>
          {roleFilterOptions.map(role => <option key={role} value={role}>{role}</option>)}
        </select>
      </label>
      <label style={{ flex: '0 1 120px', minWidth: 105 }}>
        Status
        <select value={statusFilter} onChange={e => { setStatusFilter(e.target.value as 'All'|'Active'|'Inactive'|'Left'); setPage(1); }} style={{ width: '100%', minWidth: 0, height: 37, whiteSpace: 'nowrap', padding: '0 22px 0 10px' }}>
          <option value="All">All Status</option>
          <option value="Active">Active</option>
          <option value="Inactive">Inactive</option>
          <option value="Left">Left</option>
        </select>
      </label>
      <label style={{ flex: '0 1 140px', minWidth: 122 }}>
        Salary Type
        <select value={salaryTypeFilter} onChange={e => { setSalaryTypeFilter(e.target.value as 'All'|SalaryType); setPage(1); }} style={{ width: '100%', minWidth: 0, height: 37, whiteSpace: 'nowrap', padding: '0 22px 0 10px' }}>
          <option value="All">All Types</option>
          <option value="Piece Rate">Piece Rate</option>
          <option value="Fixed Monthly">Fixed Monthly</option>
          <option value="Daily Wage">Daily Wage</option>
        </select>
      </label>
      <button type="button" className="primary" onClick={handleSearch} style={{ margin: 0, whiteSpace: 'nowrap', flexShrink: 0 }} title="Search staff records">
        <Search size={15} /> Search
      </button>
      <button type="button" className="outline" onClick={handleClear} style={{ margin: 0, whiteSpace: 'nowrap', flexShrink: 0 }} title="Clear all filters">
        <RotateCcw size={14} /> Clear
      </button>
      <div style={{ marginLeft: 'auto', display: 'flex', gap: '6px', alignItems: 'center', flexShrink: 0 }}>
        {!compactStaffActions ? (
          <>
            <button type="button" className="outline" onClick={() => exportStaffToExcel(sortedEmployees)} style={{ margin: 0, whiteSpace: 'nowrap' }} title="Download staff list as Excel">
              <Download size={15} /> Download
            </button>
            <button type="button" className="outline" onClick={openImportStaffModal} style={{ margin: 0, whiteSpace: 'nowrap' }} title="Import staff from Image, PDF, Excel, or CSV">
              <Upload size={15} /> Import Staff
            </button>
            <button type="button" className="outline" onClick={() => setShowPrintStaff(true)} style={{ margin: 0, whiteSpace: 'nowrap' }} title="Print staff directory">
              <Printer size={15} /> Print
            </button>
          </>
        ) : (
          <button
            type="button"
            className="outline dropdown-trigger"
            onClick={e => {
              e.stopPropagation();
              const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
              setMoreStaffMenu(cur => cur ? null : { top: rect.bottom + 4, left: Math.max(8, rect.right - 165) });
            }}
            style={{ margin: 0, whiteSpace: 'nowrap' }}
            title="Download, Import, Print"
          >
            More <span className="dropdown-arrow" />
          </button>
        )}
        <button type="button" className="primary" onClick={openAddModal} style={{ margin: 0, whiteSpace: 'nowrap' }} title="Add new staff">
          <Plus size={16} /> Add Staff
        </button>
      </div>
    </div>
    {moreStaffMenu && createPortal(
      <div className="dropdown-menu material-item-action-menu" role="menu" style={{ position: 'fixed', top: moreStaffMenu.top, left: moreStaffMenu.left, zIndex: 18000 }} onClick={e => e.stopPropagation()}>
        <button type="button" role="menuitem" className="dropdown-item" onClick={() => { setMoreStaffMenu(null); exportStaffToExcel(sortedEmployees); }}>
          <Download size={14} /> Download
        </button>
        <button type="button" role="menuitem" className="dropdown-item" onClick={() => { setMoreStaffMenu(null); openImportStaffModal(); }}>
          <Upload size={14} /> Import Staff
        </button>
        <button type="button" role="menuitem" className="dropdown-item" onClick={() => { setMoreStaffMenu(null); setShowPrintStaff(true); }}>
          <Printer size={14} /> Print
        </button>
      </div>,
      document.body
    )}
      
      <div className="metrics"><Metric title="Total Staff" value={String(unitEmployees.length)} note={`${active} active`} icon={<Users/>} tone="blue"/><Metric title="Active Staff" value={String(active)} note="available for entries" icon={<Users/>} tone="purple"/><Metric title="Inactive / Left" value={String(unitEmployees.filter(e=>e.status!=='Active').length)} note="not shown as active" icon={<AlertTriangle/>} tone="orange"/><Metric title="Pending Advances" value={money(advances.filter(a=>unitEmployeeIds.has(a.employeeId)).reduce((a,b)=>a+b.amount,0))} note="before recoveries" icon={<IndianRupee/>} tone="green"/></div>
      
      <article className="card jobs module-table staff-master-table">
        <div className="cardhead">
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '12px', flexWrap: 'wrap' }}>
            <h2 style={{ margin: 0, whiteSpace: 'nowrap' }}>Staff master</h2>
            <p style={{ margin: 0 }}>Set display order (# / ▲▼) and salary type; applies across Attendance and Work Entry.</p>
          </div>
          <button type="button" className="outline" style={{ margin: 0, whiteSpace: 'nowrap', fontSize: 12, padding: '5px 10px' }} onClick={resetStaffOrder} title="Reset order to EMP-001, EMP-002...">
            ↺ Reset Order
          </button>
        </div>
        <div style={{ overflowX: 'auto', width: '100%' }}>
        <table style={{ width: '100%', minWidth: 0, fontSize: 12 }}>
          <thead>
            <tr>
              <th style={{ whiteSpace: 'nowrap', padding: '9px 10px' }}>ORDER</th>
              {([['ID', 'id'], ['STAFF', 'name'], ['ROLE', 'type'], ['MOBILE', 'mobile'], ['SALARY TYPE', 'salaryType']] as const).map(([label, key]) => (
                <th key={label} style={{ whiteSpace: 'nowrap', padding: '9px 10px' }}><button type="button" className="table-sort-button" onClick={() => { setStaffSort(cur => ({ key, dir: cur?.key === key && cur.dir === 1 ? -1 : 1 })); setPage(1); }}>{label}<span aria-hidden="true">{staffSort?.key === key ? (staffSort.dir === 1 ? ' ↑' : ' ↓') : ' ↕'}</span></button></th>
              ))}
              <th style={{ whiteSpace: 'nowrap', padding: '9px 10px' }}>RATE</th>
              {multiUnit && <th style={{ whiteSpace: 'nowrap', padding: '9px 10px' }}>UNIT</th>}
              <th style={{ whiteSpace: 'nowrap', padding: '9px 10px', textAlign: 'right', position: 'sticky', right: 0, zIndex: 3, background: '#225da5', color: '#fff', boxShadow: '-5px 0 8px -7px #456078' }}>ACTIONS</th>
            </tr>
          </thead>
          <tbody>
            {pageEmployees.map((e, rowIdx)=>{
              const st=e.salaryType||'Piece Rate';
              const globalIdx = (page - 1) * pageSize + rowIdx;
              const orderVal = getEffectiveStaffOrder(e) ?? globalIdx + 1;
              return <tr key={e.id}>
                <td style={{ whiteSpace: 'nowrap', padding: '8px 8px' }}>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <input
                      type="number"
                      min={1}
                      aria-label={`Display order for ${e.name}`}
                      style={{ width: 46, padding: '3px 5px', border: '1px solid #cbd5e1', borderRadius: 6, textAlign: 'center', fontWeight: 700, fontSize: 12 }}
                      value={orderVal}
                      onChange={event => updateEmployee(e.id, { displayOrder: Math.max(1, Number(event.target.value) || 1) })}
                    />
                    <button type="button" className="outline" style={{ padding: '2px 5px', minHeight: 24, fontSize: 10 }} disabled={globalIdx === 0} onClick={() => moveEmployeeOrder(e.id, -1)} title="Move up">▲</button>
                    <button type="button" className="outline" style={{ padding: '2px 5px', minHeight: 24, fontSize: 10 }} disabled={globalIdx === sortedEmployees.length - 1} onClick={() => moveEmployeeOrder(e.id, 1)} title="Move down">▼</button>
                  </div>
                </td>
                <td style={{ whiteSpace: 'nowrap', padding: '8px 10px' }}><strong>{e.id}</strong></td>
                <td style={{ padding: '8px 10px', whiteSpace: 'nowrap' }}><strong>{e.name}</strong></td>
                <td style={{ padding: '8px 10px' }}><select className="status-select" style={{ minWidth: 118, padding: '4px 8px' }} value={e.type || 'Staff'} onChange={event => updateEmployee(e.id, { type: event.target.value })}>{Array.from(new Set<string>([...STAFF_ROLES, e.type || 'Staff'])).map(role => <option key={role} value={role}>{role}</option>)}</select></td>
                <td style={{ whiteSpace: 'nowrap', padding: '8px 10px' }}>{e.mobile||'-'}</td>
                <td style={{ padding: '8px 10px' }}><select className="status-select" style={{ minWidth: 124, padding: '4px 8px' }} value={st} onChange={event=>updateEmployee(e.id,{salaryType:event.target.value as SalaryType})}><option value="Piece Rate">Piece Rate</option><option value="Fixed Monthly">Fixed Monthly</option><option value="Daily Wage">Daily Wage</option></select></td>
                <td style={{ padding: '8px 10px' }}>{st==='Fixed Monthly'?<input type="number" style={{width:'86px',padding:'4px 8px',border:'1px solid #dfe5e2',borderRadius:'6px'}} value={e.monthlySalary||0} onChange={event=>updateEmployee(e.id,{monthlySalary:Number(event.target.value)})} placeholder="Monthly"/>:st==='Daily Wage'?<input type="number" style={{width:'86px',padding:'4px 8px',border:'1px solid #dfe5e2',borderRadius:'6px'}} value={e.dailyRate||0} onChange={event=>updateEmployee(e.id,{dailyRate:Number(event.target.value)})} placeholder="Daily"/>:<span style={{whiteSpace:'nowrap',color:'#475569'}}>Work Entries</span>}</td>
                {multiUnit && <td style={{ padding: '8px 10px' }}><select className="status-select" style={{ minWidth: 128, padding: '4px 8px' }} value={e.unit || ''} onChange={event => updateEmployee(e.id, { unit: event.target.value || undefined })}><option value="">Unassigned</option>{unitOptions.map(u => <option key={u} value={u}>{u}</option>)}</select></td>}
                <td style={{ whiteSpace: 'nowrap', padding: '8px 10px', textAlign: 'right', position: 'sticky', right: 0, zIndex: 2, background: '#fff', boxShadow: '-5px 0 8px -7px #456078' }}>
                  <div className="dropdown-action-cell">
                    <button
                      className="outline mini-action dropdown-trigger"
                      onClick={evt => {
                        evt.stopPropagation();
                        const rect = (evt.currentTarget as HTMLElement).getBoundingClientRect();
                        const pos = { top: rect.bottom + 4, left: Math.max(8, rect.right - 140) };
                        setDropdownPos(openStaffAction === e.id ? null : pos);
                        setOpenStaffAction(openStaffAction === e.id ? null : e.id);
                      }}
                    >
                      Actions <span className="dropdown-arrow" />
                    </button>
                    {openStaffAction === e.id && dropdownPos && createPortal(
                      <div className="dropdown-menu" style={{ top: dropdownPos.top, left: dropdownPos.left, zIndex: 12000 }} onClick={evt => evt.stopPropagation()}>
                        <button
                          className="dropdown-item"
                          onClick={() => {
                            setOpenStaffAction(null);
                            setDropdownPos(null);
                            setViewingEmp({ ...e });
                          }}
                        >
                          <Eye size={14} /> View
                        </button>
                        <button
                          className="dropdown-item"
                          onClick={() => {
                            setOpenStaffAction(null);
                            setDropdownPos(null);
                            setEditingEmp({ ...e });
                          }}
                        >
                          <Edit size={14} /> Edit
                        </button>
                        <button
                          className="dropdown-item"
                          onClick={() => {
                            setOpenStaffAction(null);
                            setDropdownPos(null);
                            saveEmployeeRow(e);
                          }}
                        >
                          <Save size={14} /> Save
                        </button>
                        <button
                          className="dropdown-item danger"
                          onClick={() => {
                            setOpenStaffAction(null);
                            setDropdownPos(null);
                            deleteStaff(e.id, e.name);
                          }}
                        >
                          <Trash2 size={14} /> Delete
                        </button>
                      </div>,
                      document.body
                    )}
                  </div>
                </td>
              </tr>
            })}
          </tbody>
        </table>
        </div>
        
        <div className="table-footer paginated-footer">
          <span>Showing {visibleEmployees.length?`${(page-1)*pageSize+1}-${Math.min(page*pageSize,visibleEmployees.length)}`:'0'} of {visibleEmployees.length} staff</span>
          <div className="pager"><label>Rows<select value={pageSize} onChange={e=>setPageSize(Number(e.target.value))}><option value={5}>5</option><option value={10}>10</option><option value={20}>20</option></select></label><button className="outline" disabled={page===1} onClick={()=>setPage(p=>Math.max(1,p-1))}>Prev</button><strong>{page} / {totalPages}</strong><button className="outline" disabled={page===totalPages} onClick={()=>setPage(p=>Math.min(totalPages,p+1))}>Next</button></div>
        </div>
      </article>

      <article className="card jobs module-table staff-master-table"><div className="cardhead"><div><h2>Work type master</h2><p>Set rates in Work Calculation / Salary. Saved rates stay active until changed.</p></div></div><table><thead><tr><th>WORK TYPE</th><th>RATE</th><th>UNIT</th><th>STATUS</th></tr></thead><tbody>{workTypes.map(w=><tr key={w.id}><td><strong>{w.name}</strong></td><td>{money(w.rate)}</td><td>{w.unit}</td><td><span className={'status '+w.status.toLowerCase()}>{w.status}</span></td></tr>)}</tbody></table></article>

    {showAddModal && createPortal(
      <div className="stock-modal-overlay bom-modal-overlay">
        <section className="card measurement-form bom-template-modal work-type-batch-modal" style={{ maxWidth: 960, width: '95vw', padding: 0, overflow: 'hidden' }} role="dialog" aria-modal="true" aria-labelledby="add-staff-modal-title" onClick={event => event.stopPropagation()}>
          <div className="form-title" style={{ background: '#dbeafe', borderBottom: '1px solid #93c5fd', margin: 0, padding: '16px 24px' }}>
            <div>
              <h3 id="add-staff-modal-title" style={{ color: '#1e3a8a', margin: 0 }}>Add Staff</h3>
              <p style={{ color: '#1e40af', margin: '3px 0 0' }}>Add one or more staff members with role, salary type, rate, joining date, and status.</p>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <VoiceStaffEntryButton
                units={unitOptions}
                onApply={parsed => {
                  const mapped: StaffRowDraft[] = parsed.items.map(item => ({
                    ...emptyStaffRow(),
                    name: item.name,
                    type: item.type,
                    mobile: item.mobile,
                    salaryType: item.salaryType,
                    monthlySalary: item.monthlySalary,
                    dailyRate: item.dailyRate,
                    joiningDate: item.joiningDate || emptyStaffRow().joiningDate,
                    address: item.address,
                  }));
                  if (!mapped.length) return;
                  setStaffRows(prev =>
                    prev.length === 1 && !prev[0].name.trim() && !prev[0].mobile.trim()
                      ? mapped
                      : [...prev, ...mapped]
                  );
                  setAddError('');
                }}
              />
              <button type="button" className="bom-modal-close" aria-label="Close add staff form" onClick={closeAddModal}><X size={20} /></button>
            </div>
          </div>
          <form className="garment-type-popup-form" onSubmit={saveStaffRows}>
            <div className="work-type-batch-body">
              {staffRows.map((row, index) => (
                <div className="work-type-batch-row" key={row.key} style={{ display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: 10 }}>
                  <div style={{ display: 'grid', width: '100%', gridTemplateColumns: multiUnit ? 'repeat(5, minmax(0, 1fr)) 36px' : 'repeat(4, minmax(0, 1fr)) 36px', gap: 10, alignItems: 'end' }}>
                    <label>Staff Name *
                      <input autoFocus={index === 0} required placeholder="Enter staff name" value={row.name} onChange={e => updateStaffRow(row.key, { name: e.target.value })} />
                    </label>
                    <label>Role / Type
                      <select value={row.type} onChange={e => updateStaffRow(row.key, { type: e.target.value })}>
                        {STAFF_ROLES.map(role => <option key={role} value={role}>{role}</option>)}
                      </select>
                    </label>
                    <label>Mobile
                      <input placeholder="Optional" value={row.mobile} onChange={e => updateStaffRow(row.key, { mobile: e.target.value })} />
                    </label>
                    {multiUnit && !activeUnit && (
                      <label>Garment Unit
                        <select value={row.unit} onChange={e => updateStaffRow(row.key, { unit: e.target.value })}>
                          <option value="">Unassigned</option>
                          {unitOptions.map(u => <option key={u} value={u}>{u}</option>)}
                        </select>
                      </label>
                    )}
                    <label>Status
                      <select value={row.status} onChange={e => updateStaffRow(row.key, { status: e.target.value as StaffEmployee['status'] })}>
                        <option value="Active">Active</option>
                        <option value="Inactive">Inactive</option>
                        <option value="Left">Left</option>
                      </select>
                    </label>
                    <div aria-hidden="true" />
                  </div>
                  <div style={{ display: 'grid', width: '100%', gridTemplateColumns: multiUnit ? 'repeat(5, minmax(0, 1fr)) 36px' : 'repeat(4, minmax(0, 1fr)) 36px', gap: 10, alignItems: 'end' }}>
                    <label>Salary Type
                      <select value={row.salaryType} onChange={e => updateStaffRow(row.key, { salaryType: e.target.value as SalaryType })}>
                        <option value="Piece Rate">Piece Rate</option>
                        <option value="Fixed Monthly">Fixed Monthly</option>
                        <option value="Daily Wage">Daily Wage</option>
                      </select>
                    </label>
                    <label>{row.salaryType === 'Fixed Monthly' ? 'Monthly (Rs.)' : row.salaryType === 'Daily Wage' ? 'Daily (Rs.)' : 'Rate'}
                      {row.salaryType === 'Fixed Monthly' ? (
                        <input type="number" min="0" value={row.monthlySalary || ''} placeholder="15000" onChange={e => updateStaffRow(row.key, { monthlySalary: Number(e.target.value) })} />
                      ) : row.salaryType === 'Daily Wage' ? (
                        <input type="number" min="0" value={row.dailyRate || ''} placeholder="600" onChange={e => updateStaffRow(row.key, { dailyRate: Number(e.target.value) })} />
                      ) : (
                        <input disabled value="Work Entry" />
                      )}
                    </label>
                    <label>Joining Date
                      <input type="date" value={row.joiningDate} onChange={e => updateStaffRow(row.key, { joiningDate: e.target.value })} />
                    </label>
                    <label style={multiUnit ? { gridColumn: 'span 2' } : undefined}>Address
                      <input placeholder="Optional" value={row.address} onChange={e => updateStaffRow(row.key, { address: e.target.value })} />
                    </label>
                    <button type="button" className="work-type-remove-row" aria-label={`Remove row ${index + 1}`} disabled={staffRows.length === 1} onClick={() => setStaffRows(rows => rows.filter(item => item.key !== row.key))}>
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              ))}
              <button type="button" className="outline work-type-add-row" onClick={() => setStaffRows(rows => [...rows, emptyStaffRow()])}>
                <Plus size={16} /> Add Row
              </button>
              {addError && <p className="stock-form-error" role="alert">{addError}</p>}
            </div>
            <div className="form-actions">
              <button type="button" className="outline" onClick={closeAddModal}>Cancel</button>
              <button type="submit" className="primary"><Save size={16} /> {staffRows.length === 1 ? 'Save Staff' : `Save ${staffRows.length} Staff`}</button>
            </div>
          </form>
        </section>
      </div>,
      document.body
    )}

    {deleteTarget && createPortal(
      <div className="salary-modal-overlay">
        <div className="salary-modal confirm-dialog" onClick={e => e.stopPropagation()}>
          <div className="confirm-icon"><Trash2 size={24} /></div>
          <h3>Delete staff record?</h3>
          <p>Are you sure you want to delete <strong>{deleteTarget.name}</strong> ({deleteTarget.id})?</p>
          <div className="salary-modal-actions">
            <button type="button" className="outline" onClick={() => setDeleteTarget(null)}>Cancel</button>
            <button type="button" className="danger-btn" onClick={confirmDeleteStaff}><Trash2 size={14} /> Delete</button>
          </div>
        </div>
      </div>,
      document.body
    )}

    {/* ── Edit Staff Modal Dialog ────────────────────────────────────── */}
    {editingEmp && createPortal(
      <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.6)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1000 }}>
        <div style={{ background: '#fff', borderRadius: 12, width: 600, maxWidth: '95vw', overflow: 'hidden', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 24px', background: '#dbeafe', borderBottom: '1px solid #93c5fd' }}>
            <div>
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: '#1e3a8a' }}>Edit Staff Record ({editingEmp.id})</h3>
              <p style={{ margin: '2px 0 0', fontSize: 12, color: '#1e40af' }}>Update name, role, phone number, salary structure, and status.</p>
            </div>
            <button onClick={() => setEditingEmp(null)} style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#1e3a8a' }}><X size={20} /></button>
          </div>

          <form onSubmit={handleUpdateModalSubmit} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, padding: 24 }}>
            <div>
              <label style={{ fontSize: 12, fontWeight: 700, color: '#334155', display: 'block', marginBottom: 4 }}>Staff Name *</label>
              <input required value={editingEmp.name} onChange={e => setEditingEmp({ ...editingEmp, name: e.target.value })} style={{ width: '100%', padding: '8px 12px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13 }} />
            </div>

            <div>
              <label style={{ fontSize: 12, fontWeight: 700, color: '#334155', display: 'block', marginBottom: 4 }}>Role / Type</label>
              <select value={editingEmp.type || 'Staff'} onChange={e => setEditingEmp({ ...editingEmp, type: e.target.value })} style={{ width: '100%', padding: '8px 12px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13 }}>
                {Array.from(new Set<string>([...STAFF_ROLES, editingEmp.type || 'Staff'])).map(role => <option key={role} value={role}>{role}</option>)}
              </select>
            </div>

            <div>
              <label style={{ fontSize: 12, fontWeight: 700, color: '#334155', display: 'block', marginBottom: 4 }}>Mobile Number</label>
              <input value={editingEmp.mobile || ''} onChange={e => setEditingEmp({ ...editingEmp, mobile: e.target.value })} placeholder="Optional" style={{ width: '100%', padding: '8px 12px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13 }} />
            </div>

            <div>
              <label style={{ fontSize: 12, fontWeight: 700, color: '#334155', display: 'block', marginBottom: 4 }}>Salary Type</label>
              <select value={editingEmp.salaryType || 'Piece Rate'} onChange={e => setEditingEmp({ ...editingEmp, salaryType: e.target.value as SalaryType })} style={{ width: '100%', padding: '8px 12px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13 }}>
                <option value="Piece Rate">Piece Rate (Work Entry)</option>
                <option value="Fixed Monthly">Fixed Monthly Salary</option>
                <option value="Daily Wage">Daily Wage (Per Day)</option>
              </select>
            </div>

            {editingEmp.salaryType === 'Fixed Monthly' && (
              <div>
                <label style={{ fontSize: 12, fontWeight: 700, color: '#334155', display: 'block', marginBottom: 4 }}>Monthly Salary (Rs.)</label>
                <input type="number" min="0" value={editingEmp.monthlySalary || 0} onChange={e => setEditingEmp({ ...editingEmp, monthlySalary: Number(e.target.value) })} style={{ width: '100%', padding: '8px 12px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13 }} />
              </div>
            )}

            {editingEmp.salaryType === 'Daily Wage' && (
              <div>
                <label style={{ fontSize: 12, fontWeight: 700, color: '#334155', display: 'block', marginBottom: 4 }}>Daily Rate (Rs.)</label>
                <input type="number" min="0" value={editingEmp.dailyRate || 0} onChange={e => setEditingEmp({ ...editingEmp, dailyRate: Number(e.target.value) })} style={{ width: '100%', padding: '8px 12px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13 }} />
              </div>
            )}

            <div>
              <label style={{ fontSize: 12, fontWeight: 700, color: '#334155', display: 'block', marginBottom: 4 }}>Joining Date</label>
              <input type="date" value={editingEmp.joiningDate || ''} onChange={e => setEditingEmp({ ...editingEmp, joiningDate: e.target.value })} style={{ width: '100%', padding: '8px 12px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13 }} />
            </div>

            {multiUnit && (
              <div>
                <label style={{ fontSize: 12, fontWeight: 700, color: '#334155', display: 'block', marginBottom: 4 }}>Garment Unit</label>
                <select value={editingEmp.unit || ''} onChange={e => setEditingEmp({ ...editingEmp, unit: e.target.value || undefined })} style={{ width: '100%', padding: '8px 12px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13 }}>
                  <option value="">Unassigned</option>
                  {unitOptions.map(u => <option key={u} value={u}>{u}</option>)}
                </select>
              </div>
            )}

            <div>
              <label style={{ fontSize: 12, fontWeight: 700, color: '#334155', display: 'block', marginBottom: 4 }}>Status</label>
              <select value={editingEmp.status} onChange={e => setEditingEmp({ ...editingEmp, status: e.target.value as StaffEmployee['status'] })} style={{ width: '100%', padding: '8px 12px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13 }}>
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
                <option value="Left">Left</option>
              </select>
            </div>

            <div style={{ gridColumn: '1 / -1' }}>
              <label style={{ fontSize: 12, fontWeight: 700, color: '#334155', display: 'block', marginBottom: 4 }}>Address</label>
              <input value={editingEmp.address || ''} onChange={e => setEditingEmp({ ...editingEmp, address: e.target.value })} placeholder="Optional" style={{ width: '100%', padding: '8px 12px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13 }} />
            </div>

            <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 8 }}>
              <button type="button" onClick={() => setEditingEmp(null)} style={{ background: '#f1f5f9', border: '1px solid #cbd5e1', color: '#475569', padding: '8px 16px', borderRadius: 6, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>Cancel</button>
              <button type="submit" style={{ background: '#007c68', color: '#fff', border: 'none', padding: '8px 20px', borderRadius: 6, fontWeight: 700, fontSize: 13, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Save size={14} /> Update Staff Record
              </button>
            </div>
          </form>
        </div>
      </div>,
      document.body
    )}

    {viewingEmp && createPortal(
      <div className="stock-modal-overlay bom-modal-overlay">
        <article className="card measurement-form detail-modal" style={{ maxWidth: 640, width: '95vw', padding: 0, overflow: 'hidden' }} role="dialog" aria-modal="true" aria-label="Staff Details" onClick={e => e.stopPropagation()}>
          <div className="form-title" style={{ margin: 0, padding: '16px 22px', background: '#dbeafe', borderBottom: '1px solid #93c5fd' }}>
            <div>
              <h3 style={{ margin: 0, color: '#1e3a8a' }}>{viewingEmp.name} ({viewingEmp.id})</h3>
              <p style={{ margin: '3px 0 0', color: '#1e40af', fontSize: 12.5 }}>Complete staff record and salary configuration.</p>
            </div>
            <button type="button" className="bom-modal-close" aria-label="Close staff details" onClick={() => setViewingEmp(null)}><X size={18} /></button>
          </div>
          <div className="detail-grid" style={{ padding: '18px 22px' }}>
            <div><span>Staff ID</span><strong>{viewingEmp.id}</strong></div>
            <div><span>Name</span><strong>{viewingEmp.name}</strong></div>
            <div><span>Role / Type</span><strong>{viewingEmp.type || 'Staff'}</strong></div>
            <div><span>Mobile</span><strong>{viewingEmp.mobile || '-'}</strong></div>
            <div><span>Salary Type</span><strong>{viewingEmp.salaryType || 'Piece Rate'}</strong></div>
            <div><span>Rate / Salary</span><strong>{viewingEmp.salaryType === 'Fixed Monthly' ? `${money(viewingEmp.monthlySalary || 0)} / month` : viewingEmp.salaryType === 'Daily Wage' ? `${money(viewingEmp.dailyRate || 0)} / day` : 'Work Entries'}</strong></div>
            {multiUnit && <div><span>Garment Unit</span><strong>{viewingEmp.unit || 'Unassigned'}</strong></div>}
            <div><span>Joining Date</span><strong>{viewingEmp.joiningDate || '-'}</strong></div>
            <div><span>Status</span><strong>{viewingEmp.status}</strong></div>
            <div className="wide"><span>Address</span><strong>{viewingEmp.address || '-'}</strong></div>
          </div>
          <div className="form-actions" style={{ padding: '0 22px 18px', margin: 0 }}>
            <button type="button" className="outline" onClick={() => { const emp = viewingEmp; setViewingEmp(null); setEditingEmp({ ...emp }); }}><Edit size={14} /> Edit</button>
            <button type="button" className="primary" onClick={() => setViewingEmp(null)}>Close</button>
          </div>
        </article>
      </div>,
      document.body
    )}

    {savedPopup && createPortal(
      <div className="stock-modal-overlay bom-modal-overlay">
        <article className="card measurement-form" style={{ maxWidth: 420, width: '92vw', padding: 0, overflow: 'hidden' }} role="dialog" aria-modal="true" aria-label={savedPopup.title} onClick={e => e.stopPropagation()}>
          <div className="form-title" style={{ margin: 0, padding: '14px 20px', background: '#dbeafe', borderBottom: '1px solid #93c5fd' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <CheckCircle2 size={20} color="#15803d" />
              <h3 style={{ margin: 0, color: '#1e3a8a', fontSize: 16 }}>{savedPopup.title}</h3>
            </div>
            <button type="button" className="bom-modal-close" aria-label="Close popup" onClick={() => setSavedPopup(null)}><X size={18} /></button>
          </div>
          <div style={{ padding: '18px 20px', display: 'grid', gap: 14 }}>
            <p style={{ margin: 0, fontSize: 14, color: '#0f172a', lineHeight: 1.5 }}>{savedPopup.message}</p>
            <div className="form-actions" style={{ margin: 0 }}>
              <button type="button" className="primary" autoFocus onClick={() => setSavedPopup(null)}>OK</button>
            </div>
          </div>
        </article>
      </div>,
      document.body
    )}

    {showPrintStaff && (
      <PrintPreview
        onClose={() => setShowPrintStaff(false)}
        doc={
          <div className="tax-doc wage-report-doc staff-directory-slip" style={{ border: '1.5px solid #1e3a8a', borderRadius: 8, padding: '16px 18px', background: '#fff' }}>
            <style>{`.staff-directory-slip .company-print-header h1, .staff-directory-slip .company-print-header h2 { font-size: 16px !important; }`}</style>
            <CompanyPrintHeader company={{ ...company, name: multiUnit && unitFilter !== 'All' && unitFilter !== '__unassigned__' ? unitFilter : (company.name || 'Garment Unit') }} />
            <h1 style={{ background: '#dbeafe', color: '#1e3a8a', textAlign: 'center', fontSize: 13, fontWeight: 800, letterSpacing: '0.8px', padding: '7px 12px', margin: '10px 0', border: '1px solid #bfdbfe', borderRadius: 4, textTransform: 'uppercase' }}>STAFF DIRECTORY</h1>
            <div className="wage-report-meta" style={{ display: 'flex', flexWrap: 'wrap', gap: 18, padding: '6px 10px', marginBottom: 10, background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 4, fontSize: 12, color: '#334155' }}>
              <span><b>Role:</b> {roleFilter === 'All' ? 'All Roles' : roleFilter}</span>
              {multiUnit && <span><b>Unit:</b> {unitFilter === 'All' ? 'All Units' : unitFilter === '__unassigned__' ? 'Unassigned' : unitFilter}</span>}
              <span><b>Total Staff:</b> {sortedEmployees.length}</span>
            </div>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11.5 }}>
              <thead>
                <tr>
                  <th style={{ background: '#1e3a8a', color: '#fff', fontWeight: 700, fontSize: 10.5, padding: '8px 6px', border: '1px solid #1e3a8a', textAlign: 'center', whiteSpace: 'nowrap' }}>SL</th>
                  <th style={{ background: '#1e3a8a', color: '#fff', fontWeight: 700, fontSize: 10.5, padding: '8px 8px', border: '1px solid #1e3a8a', textAlign: 'left', whiteSpace: 'nowrap' }}>ID</th>
                  <th style={{ background: '#1e3a8a', color: '#fff', fontWeight: 700, fontSize: 10.5, padding: '8px 8px', border: '1px solid #1e3a8a', textAlign: 'left', whiteSpace: 'nowrap' }}>NAME</th>
                  <th style={{ background: '#1e3a8a', color: '#fff', fontWeight: 700, fontSize: 10.5, padding: '8px 8px', border: '1px solid #1e3a8a', textAlign: 'left', whiteSpace: 'nowrap' }}>ROLE</th>
                  <th style={{ background: '#1e3a8a', color: '#fff', fontWeight: 700, fontSize: 10.5, padding: '8px 8px', border: '1px solid #1e3a8a', textAlign: 'left', whiteSpace: 'nowrap' }}>MOBILE</th>
                  <th style={{ background: '#1e3a8a', color: '#fff', fontWeight: 700, fontSize: 10.5, padding: '8px 8px', border: '1px solid #1e3a8a', textAlign: 'left', whiteSpace: 'nowrap' }}>SALARY TYPE</th>
                  <th style={{ background: '#1e3a8a', color: '#fff', fontWeight: 700, fontSize: 10.5, padding: '8px 8px', border: '1px solid #1e3a8a', textAlign: 'right', whiteSpace: 'nowrap' }}>RATE / SALARY</th>
                  {multiUnit && <th style={{ background: '#1e3a8a', color: '#fff', fontWeight: 700, fontSize: 10.5, padding: '8px 8px', border: '1px solid #1e3a8a', textAlign: 'left', whiteSpace: 'nowrap' }}>UNIT</th>}
                </tr>
              </thead>
              <tbody>
                {sortedEmployees.map((emp, idx) => {
                  const st = emp.salaryType || 'Piece Rate';
                  const rateLabel = st === 'Fixed Monthly' ? `${money(emp.monthlySalary || 0)} / mo` : st === 'Daily Wage' ? `${money(emp.dailyRate || 0)} / day` : 'Work Entries';
                  return (
                    <tr key={emp.id} style={{ background: idx % 2 === 1 ? '#f8fafc' : '#fff' }}>
                      <td style={{ padding: '7px 6px', border: '1px solid #cbd5e1', textAlign: 'center', whiteSpace: 'nowrap' }}>{idx + 1}</td>
                      <td style={{ padding: '7px 8px', border: '1px solid #cbd5e1', fontWeight: 700, whiteSpace: 'nowrap' }}>{emp.id}</td>
                      <td style={{ padding: '7px 8px', border: '1px solid #cbd5e1', fontWeight: 600, whiteSpace: 'nowrap' }}>{emp.name}</td>
                      <td style={{ padding: '7px 8px', border: '1px solid #cbd5e1', whiteSpace: 'nowrap' }}>
                        <span style={{ display: 'inline-block', padding: '2px 8px', borderRadius: 999, background: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe', fontSize: 10.5, fontWeight: 600 }}>{emp.type || 'Staff'}</span>
                      </td>
                      <td style={{ padding: '7px 8px', border: '1px solid #cbd5e1', whiteSpace: 'nowrap' }}>{emp.mobile || '-'}</td>
                      <td style={{ padding: '7px 8px', border: '1px solid #cbd5e1', whiteSpace: 'nowrap' }}>{st}</td>
                      <td style={{ padding: '7px 8px', border: '1px solid #cbd5e1', textAlign: 'right', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{rateLabel}</td>
                      {multiUnit && <td style={{ padding: '7px 8px', border: '1px solid #cbd5e1', whiteSpace: 'nowrap' }}>{emp.unit || 'Unassigned'}</td>}
                    </tr>
                  );
                })}
                {!sortedEmployees.length && (
                  <tr>
                    <td colSpan={multiUnit ? 8 : 7} style={{ padding: '12px', border: '1px solid #cbd5e1', textAlign: 'center', color: '#64748b' }}>No staff records found</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        }
      />
    )}

    {importStaffModal && createPortal(
      <div className="stock-modal-overlay bom-modal-overlay">
        <section className="card measurement-form bom-template-modal" style={{ maxWidth: 960, width: '96vw', padding: 0, overflow: 'hidden' }} role="dialog" aria-modal="true" aria-label="Import Staff" onClick={e => e.stopPropagation()}>
          <div className="form-title" style={{ margin: 0, padding: '16px 20px', background: '#dbeafe', borderBottom: '1px solid #93c5fd' }}>
            <div>
              <h3 style={{ margin: 0, color: '#1e3a8a' }}>Import Staff (AI / Excel / CSV)</h3>
              <p style={{ margin: '3px 0 0', color: '#1e40af' }}>Upload Image, PDF, Excel (.xlsx/.xls), or CSV — review &amp; edit before saving.</p>
            </div>
            <button type="button" className="bom-modal-close" aria-label="Close import modal" onClick={() => !importStaffModal.extracting && setImportStaffModal(null)}><X size={20} /></button>
          </div>
          <div style={{ display: 'grid', gap: 14, padding: '16px 20px', maxHeight: '68vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
              <label style={{ flex: '1 1 260px', display: 'flex', flexDirection: 'column', gap: 6, margin: 0, fontSize: 12.5, fontWeight: 600, color: '#334155' }}>
                Staff file (Image, PDF, Excel, CSV)
                <input
                  type="file"
                  accept="image/*,application/pdf,.pdf,.xlsx,.xls,.csv"
                  style={{ width: '100%', padding: '6px 8px', border: '1px solid #cbd5e1', borderRadius: 8, background: '#fff', boxSizing: 'border-box' }}
                  onChange={async e => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const byName = new Map(employees.map(emp => [emp.name.trim().toLowerCase(), emp]));
                    if (isSpreadsheetFile(file)) {
                      setImportStaffModal(m => (m ? { ...m, extracting: true, fileDataUrl: '', fileName: file.name, error: '' } : m));
                      try {
                        const extracted = await parseStaffFromSpreadsheet(file);
                        const items = extracted.map((item, idx) => {
                          const match = byName.get(item.name.trim().toLowerCase()) || null;
                          return { key: `${idx}-${Date.now()}`, selected: !match || importStaffModal.duplicateAction === 'update', ...item, existing: match };
                        });
                        setImportStaffModal(m => (m ? { ...m, extracting: false, items, error: items.length ? '' : 'No staff rows found in this spreadsheet.' } : m));
                      } catch (err) {
                        setImportStaffModal(m => (m ? { ...m, extracting: false, error: (err as Error).message } : m));
                      }
                      return;
                    }
                    try {
                      const dataUrl = await readImageOrPdfToDataUrl(file);
                      setImportStaffModal(m => (m ? { ...m, fileDataUrl: dataUrl, fileName: file.name, error: '' } : m));
                    } catch (err) {
                      setImportStaffModal(m => (m ? { ...m, error: (err as Error).message } : m));
                    }
                  }}
                />
              </label>
              <label style={{ flex: '1 1 220px', display: 'flex', flexDirection: 'column', gap: 6, margin: 0, fontSize: 12.5, fontWeight: 600, color: '#334155' }}>
                Gemini API Key (for Image / PDF)
                <input
                  type="password"
                  placeholder="AIza..."
                  style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 8, background: '#fff', boxSizing: 'border-box' }}
                  value={importStaffModal.apiKeyInput}
                  onChange={e => {
                    const val = e.target.value;
                    setStoredGeminiApiKey(val);
                    setImportStaffModal(m => (m ? { ...m, apiKeyInput: val } : m));
                  }}
                />
              </label>
              {importStaffModal.fileDataUrl && (
                <button
                  type="button"
                  className="primary"
                  style={{ height: 38, whiteSpace: 'nowrap', margin: 0 }}
                  disabled={importStaffModal.extracting}
                  onClick={async () => {
                    setImportStaffModal(m => (m ? { ...m, extracting: true, error: '' } : m));
                    try {
                      const extracted = await extractStaffFromImage(importStaffModal.fileDataUrl, importStaffModal.apiKeyInput);
                      const byName = new Map(employees.map(emp => [emp.name.trim().toLowerCase(), emp]));
                      const items = extracted.map((item, idx) => {
                        const match = byName.get(item.name.trim().toLowerCase()) || null;
                        return { key: `${idx}-${Date.now()}`, selected: !match || importStaffModal.duplicateAction === 'update', ...item, existing: match };
                      });
                      setImportStaffModal(m => (m ? { ...m, extracting: false, items, error: items.length ? '' : 'No staff records found in this file.' } : m));
                    } catch (err) {
                      setImportStaffModal(m => (m ? { ...m, extracting: false, error: (err as Error).message } : m));
                    }
                  }}
                >
                  {importStaffModal.extracting ? 'Extracting...' : 'Extract Staff with AI'}
                </button>
              )}
              <label style={{ display: 'flex', flexDirection: 'column', gap: 6, margin: 0, fontSize: 12.5, fontWeight: 600, color: '#334155', minWidth: 150 }}>
                If name exists
                <select style={{ padding: '7px 10px', border: '1px solid #cbd5e1', borderRadius: 8, background: '#fff' }} value={importStaffModal.duplicateAction} onChange={e => setImportStaffModal(m => (m ? { ...m, duplicateAction: e.target.value as 'skip' | 'update' } : m))}>
                  <option value="skip">Skip existing</option>
                  <option value="update">Update existing</option>
                </select>
              </label>
            </div>
            {importStaffModal.error && <p role="alert" className="stock-form-error" style={{ margin: 0 }}>{importStaffModal.error}</p>}
            {importStaffModal.items.length > 0 && (
              <div style={{ maxHeight: '42vh', overflowY: 'auto', border: '1px solid #e2e8f0', borderRadius: 8 }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
                  <thead>
                    <tr style={{ background: '#f8fafc' }}>
                      <th style={{ padding: 6, width: 32 }}><input type="checkbox" checked={importStaffModal.items.every(r => r.selected)} onChange={e => { const checked = e.target.checked; setImportStaffModal(m => (m ? { ...m, items: m.items.map(r => ({ ...r, selected: checked })) } : m)); }} /></th>
                      <th style={{ padding: 6, textAlign: 'left' }}>Staff Name</th>
                      <th style={{ padding: 6, width: 115, textAlign: 'left' }}>Mobile</th>
                      <th style={{ padding: 6, width: 130, textAlign: 'left' }}>Role</th>
                      <th style={{ padding: 6, width: 135, textAlign: 'left' }}>Salary Type</th>
                      <th style={{ padding: 6, width: 95, textAlign: 'left' }}>Rate / Sal</th>
                      <th style={{ padding: 6, width: 125, textAlign: 'left' }}>Joined</th>
                      <th style={{ padding: 6, width: 90, textAlign: 'left' }}>Status</th>
                      <th style={{ padding: 6, width: 44 }}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {importStaffModal.items.map(row => (
                      <tr key={row.key} style={{ borderTop: '1px solid #f1f5f9' }}>
                        <td style={{ padding: 6, textAlign: 'center' }}><input type="checkbox" checked={row.selected} onChange={e => setImportStaffModal(m => (m ? { ...m, items: m.items.map(r => (r.key === row.key ? { ...r, selected: e.target.checked } : r)) } : m))} /></td>
                        <td style={{ padding: 4 }}><input style={{ width: '100%', boxSizing: 'border-box' }} value={row.name} onChange={e => setImportStaffModal(m => (m ? { ...m, items: m.items.map(r => (r.key === row.key ? { ...r, name: e.target.value } : r)) } : m))} /></td>
                        <td style={{ padding: 4 }}><input style={{ width: '100%', boxSizing: 'border-box' }} value={row.mobile} onChange={e => setImportStaffModal(m => (m ? { ...m, items: m.items.map(r => (r.key === row.key ? { ...r, mobile: e.target.value } : r)) } : m))} /></td>
                        <td style={{ padding: 4 }}>
                          <select style={{ width: '100%', boxSizing: 'border-box' }} value={row.role} onChange={e => setImportStaffModal(m => (m ? { ...m, items: m.items.map(r => (r.key === row.key ? { ...r, role: e.target.value } : r)) } : m))}>
                            {STAFF_ROLES.map(rl => <option key={rl} value={rl}>{rl}</option>)}
                          </select>
                        </td>
                        <td style={{ padding: 4 }}>
                          <select style={{ width: '100%', boxSizing: 'border-box' }} value={row.salaryType} onChange={e => setImportStaffModal(m => (m ? { ...m, items: m.items.map(r => (r.key === row.key ? { ...r, salaryType: e.target.value as SalaryType } : r)) } : m))}>
                            <option value="Piece Rate">Piece Rate</option>
                            <option value="Daily Wage">Daily Wage</option>
                            <option value="Fixed Monthly">Fixed Monthly</option>
                          </select>
                        </td>
                        <td style={{ padding: 4 }}><input style={{ width: '100%', boxSizing: 'border-box' }} type="number" min="0" step="0.01" value={row.rate} onChange={e => setImportStaffModal(m => (m ? { ...m, items: m.items.map(r => (r.key === row.key ? { ...r, rate: Number(e.target.value) || 0 } : r)) } : m))} /></td>
                        <td style={{ padding: 4 }}><input style={{ width: '100%', boxSizing: 'border-box' }} type="date" value={row.joiningDate} onChange={e => setImportStaffModal(m => (m ? { ...m, items: m.items.map(r => (r.key === row.key ? { ...r, joiningDate: e.target.value } : r)) } : m))} /></td>
                        <td style={{ padding: 6, fontSize: 11.5 }}>{row.existing ? <span style={{ color: '#b45309', fontWeight: 600 }}>Exists</span> : <span style={{ color: '#15803d', fontWeight: 600 }}>New</span>}</td>
                        <td style={{ padding: 4 }}><button type="button" className="outline mini-action danger" onClick={() => setImportStaffModal(m => (m ? { ...m, items: m.items.filter(r => r.key !== row.key) } : m))}><Trash2 size={14} /></button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          <div className="form-actions" style={{ padding: '12px 20px', margin: 0, borderTop: '1px solid #e2e8f0', justifyContent: 'space-between' }}>
            <button type="button" className="outline" onClick={() => setImportStaffModal(m => (m ? { ...m, items: [...m.items, { key: `manual-${Date.now()}`, selected: true, name: '', mobile: '', role: 'Tailor', salaryType: 'Piece Rate', rate: 0, joiningDate: new Date().toISOString().slice(0, 10), bankName: '', ifscCode: '', accountNumber: '', existing: null }] } : m))}><Plus size={14} /> Add Row</button>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="outline" onClick={() => setImportStaffModal(null)}>Cancel</button>
              <button type="button" className="primary" disabled={!importStaffModal.items.some(r => r.selected && r.name.trim())} onClick={handleImportStaffSave}><Save size={15} /> Save {importStaffModal.items.filter(r => r.selected && r.name.trim()).length} Staff</button>
            </div>
          </div>
        </section>
      </div>,
      document.body,
    )}

  </section>;
}

function Metric({title,value,note,icon,tone}:{title:string;value:string;note:string;icon:React.ReactNode;tone:string}){return <article className="metric"><div className={'metricicon '+tone}>{icon}</div><div><span>{title}</span><strong>{value}</strong><small>{note}</small></div></article>}
