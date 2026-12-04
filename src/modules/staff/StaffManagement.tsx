import { useEffect, useMemo, useState, type Dispatch, type SetStateAction } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, IndianRupee, Plus, Save, Users, Edit, Trash2, X, Search, RotateCcw } from 'lucide-react';
import type { Employee as StaffEmployee, SalaryType } from '../../shared/types';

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
};

const money=(value:number)=>`Rs. ${value.toLocaleString('en-IN')}`;

export function StaffManagement({employees,setEmployees,workTypes,advances,activeTab,onTabChange}:StaffManagementProps){
  const [nameFilter, setNameFilter] = useState('');
  const [keywordFilter, setKeywordFilter] = useState('');
  const [appliedName, setAppliedName] = useState('');
  const [appliedKeyword, setAppliedKeyword] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All'|'Active'|'Inactive'|'Left'>('All');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [savedToast, setSavedToast] = useState('');
  
  const [editingEmp, setEditingEmp] = useState<StaffEmployee | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [staffSort, setStaffSort] = useState<{ key: 'id' | 'name' | 'mobile' | 'salaryType' | 'joiningDate' | 'status'; dir: 1 | -1 } | null>(null);
  const [openStaffAction, setOpenStaffAction] = useState<string | null>(null);
  const [dropdownPos, setDropdownPos] = useState<{ top: number; left: number } | null>(null);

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
    mobile: string;
    address: string;
    joiningDate: string;
    status: StaffEmployee['status'];
    salaryType: SalaryType;
    monthlySalary: number;
    dailyRate: number;
  };
  const emptyStaffRow = (): StaffRowDraft => ({
    key: crypto.randomUUID(),
    name: '',
    mobile: '',
    address: '',
    joiningDate: new Date().toISOString().slice(0, 10),
    status: 'Active',
    salaryType: 'Piece Rate',
    monthlySalary: 0,
    dailyRate: 0,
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
      if (nQuery && !e.name.toLowerCase().includes(nQuery)) return false;
      if (kQuery) {
        const combined = `${e.id} ${e.name} ${e.mobile || ''} ${e.address || ''}`.toLowerCase();
        if (!combined.includes(kQuery)) return false;
      }
      return true;
    });
  }, [employees, statusFilter, appliedName, nameFilter, appliedKeyword, keywordFilter]);

  const sortedEmployees = useMemo(() => {
    if (!staffSort) return visibleEmployees;
    return [...visibleEmployees].sort((a, b) => {
      const av = staffSort.key === 'salaryType' ? (a.salaryType || 'Piece Rate') : String(a[staffSort.key] || '');
      const bv = staffSort.key === 'salaryType' ? (b.salaryType || 'Piece Rate') : String(b[staffSort.key] || '');
      return staffSort.dir * av.localeCompare(bv, undefined, { numeric: true, sensitivity: 'base' });
    });
  }, [visibleEmployees, staffSort]);

  const totalPages=Math.max(1,Math.ceil(sortedEmployees.length/pageSize));
  const pageEmployees=useMemo(()=>sortedEmployees.slice((page-1)*pageSize,page*pageSize),[sortedEmployees,page,pageSize]);
  const active=employees.filter(e=>e.status==='Active').length;
  useEffect(()=>setPage(1),[appliedName,appliedKeyword,nameFilter,keywordFilter,statusFilter,pageSize]);
  useEffect(()=>{if(page>totalPages)setPage(totalPages)},[page,totalPages]);
  
  const updateEmployee=(id:string,changes:Partial<StaffEmployee>)=>setEmployees(current=>current.map(e=>e.id===id?{...e,...changes}:e));
  
  const saveEmployeeRow=(emp:StaffEmployee)=>{
    setEmployees(current=>current.map(e=>e.id===emp.id?{...emp}:e));
    setSavedToast(`✓ Saved staff record for ${emp.id} ${emp.name}`);
    window.setTimeout(()=>setSavedToast(''),3500);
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
    setSavedToast(`Deleted staff record for ${deleteTarget.name}`);
    window.setTimeout(() => setSavedToast(''), 3500);
    setDeleteTarget(null);
  };

  const saveStaffRows = (e: React.FormEvent) => {
    e.preventDefault();
    if (staffRows.some(row => !row.name.trim())) {
      setAddError('Enter a staff name for every row.');
      return;
    }
    const maxId = employees.reduce((max, emp) => {
      const m = emp.id.match(/EMP-(\d+)$/);
      return m ? Math.max(max, Number(m[1])) : max;
    }, 0);
    const created: StaffEmployee[] = staffRows.map((row, idx) => ({
      id: `EMP-${String(maxId + idx + 1).padStart(3, '0')}`,
      type: 'Staff',
      name: row.name.trim(),
      mobile: row.mobile.trim(),
      address: row.address.trim(),
      joiningDate: row.joiningDate,
      status: row.status,
      salaryType: row.salaryType,
      monthlySalary: row.salaryType === 'Fixed Monthly' ? Number(row.monthlySalary || 0) : 0,
      dailyRate: row.salaryType === 'Daily Wage' ? Number(row.dailyRate || 0) : 0,
    }));
    setEmployees(current => [...created.reverse(), ...current]);
    setSavedToast(
      created.length === 1
        ? `✓ Created staff record for ${created[0].id} ${created[0].name}`
        : `✓ Created ${created.length} staff records`
    );
    window.setTimeout(() => setSavedToast(''), 3500);
    closeAddModal();
  };

  return <section className="content">
    {savedToast&&<div className="salary-success" style={{marginBottom:'16px'}}><CheckCircle2 size={16}/> {savedToast}</div>}

    <div className="filterbar labour-filter" style={{ flexWrap: 'wrap', gap: '10px', alignItems: 'flex-end' }}>
        <label>
          Staff Name
          <input
            value={nameFilter}
            onChange={e => setNameFilter(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') handleSearch(); }}
            placeholder="Filter by name"
          />
        </label>
        <label>
          Search ID / Mobile
          <input
            value={keywordFilter}
            onChange={e => setKeywordFilter(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') handleSearch(); }}
            placeholder="ID or mobile"
          />
        </label>
        <label>
          Status
          <select value={statusFilter} onChange={e => { setStatusFilter(e.target.value as 'All'|'Active'|'Inactive'|'Left'); setPage(1); }}>
            <option value="All">All Status</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
            <option value="Left">Left</option>
          </select>
        </label>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', flex: 1 }}>
          <button type="button" className="primary" onClick={handleSearch} style={{ margin: 0, whiteSpace: 'nowrap' }} title="Search staff records">
            <Search size={15} /> Search
          </button>
          <button type="button" className="outline" onClick={handleClear} style={{ margin: 0, whiteSpace: 'nowrap' }} title="Clear all filters">
            <RotateCcw size={14} /> Clear
          </button>
          <button type="button" className="primary" onClick={openAddModal} style={{ margin: 0, whiteSpace: 'nowrap', marginLeft: 'auto' }} title="Add new staff">
            <Plus size={16} /> Add Staff
          </button>
        </div>
      </div>
      
      <div className="metrics"><Metric title="Total Staff" value={String(employees.length)} note={`${active} active`} icon={<Users/>} tone="blue"/><Metric title="Active Staff" value={String(active)} note="available for entries" icon={<Users/>} tone="purple"/><Metric title="Inactive / Left" value={String(employees.filter(e=>e.status!=='Active').length)} note="not shown as active" icon={<AlertTriangle/>} tone="orange"/><Metric title="Pending Advances" value={money(advances.reduce((a,b)=>a+b.amount,0))} note="before recoveries" icon={<IndianRupee/>} tone="green"/></div>
      
      <article className="card jobs module-table staff-master-table">
        <div className="cardhead"><div><h2>Staff master</h2><p>Configure salary type (Piece Rate, Fixed Monthly, Daily Wage) and click Edit or Save to update staff records.</p></div></div>
        <table>
          <thead>
            <tr>
              {([['EMPLOYEE ID', 'id'], ['STAFF', 'name'], ['MOBILE', 'mobile'], ['SALARY TYPE', 'salaryType']] as const).map(([label, key]) => (
                <th key={label}><button type="button" className="table-sort-button" onClick={() => { setStaffSort(cur => ({ key, dir: cur?.key === key && cur.dir === 1 ? -1 : 1 })); setPage(1); }}>{label}<span aria-hidden="true">{staffSort?.key === key ? (staffSort.dir === 1 ? ' ↑' : ' ↓') : ' ↕'}</span></button></th>
              ))}
              <th>RATE / SALARY</th>
              {([['JOINING DATE', 'joiningDate'], ['STATUS', 'status']] as const).map(([label, key]) => (
                <th key={label}><button type="button" className="table-sort-button" onClick={() => { setStaffSort(cur => ({ key, dir: cur?.key === key && cur.dir === 1 ? -1 : 1 })); setPage(1); }}>{label}<span aria-hidden="true">{staffSort?.key === key ? (staffSort.dir === 1 ? ' ↑' : ' ↓') : ' ↕'}</span></button></th>
              ))}
              <th>ACTIONS</th>
            </tr>
          </thead>
          <tbody>
            {pageEmployees.map(e=>{
              const st=e.salaryType||'Piece Rate';
              return <tr key={e.id}>
                <td><strong>{e.id}</strong></td>
                <td><strong>{e.name}</strong></td>
                <td>{e.mobile||'-'}</td>
                <td><select className="status-select" value={st} onChange={event=>updateEmployee(e.id,{salaryType:event.target.value as SalaryType})}><option value="Piece Rate">Piece Rate</option><option value="Fixed Monthly">Fixed Monthly</option><option value="Daily Wage">Daily Wage</option></select></td>
                <td>{st==='Fixed Monthly'?<input type="number" style={{width:'110px',padding:'4px 6px',border:'1px solid #dfe5e2',borderRadius:'6px'}} value={e.monthlySalary||0} onChange={event=>updateEmployee(e.id,{monthlySalary:Number(event.target.value)})} placeholder="Monthly Rs."/>:st==='Daily Wage'?<input type="number" style={{width:'110px',padding:'4px 6px',border:'1px solid #dfe5e2',borderRadius:'6px'}} value={e.dailyRate||0} onChange={event=>updateEmployee(e.id,{dailyRate:Number(event.target.value)})} placeholder="Daily Rs."/>:'Work Entries'}</td>
                <td>{e.joiningDate}</td>
                <td><select className={'status-select '+e.status.toLowerCase()} value={e.status} onChange={event=>updateEmployee(e.id,{status:event.target.value as StaffEmployee['status']})}><option>Active</option><option>Inactive</option><option>Left</option></select></td>
                <td>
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
                    {openStaffAction === e.id && dropdownPos && (
                      <div className="dropdown-menu" style={{ top: dropdownPos.top, left: dropdownPos.left }}>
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
                      </div>
                    )}
                  </div>
                </td>
              </tr>
            })}
          </tbody>
        </table>
        
        <div className="table-footer paginated-footer">
          <span>Showing {visibleEmployees.length?`${(page-1)*pageSize+1}-${Math.min(page*pageSize,visibleEmployees.length)}`:'0'} of {visibleEmployees.length} staff</span>
          <div className="pager"><label>Rows<select value={pageSize} onChange={e=>setPageSize(Number(e.target.value))}><option value={5}>5</option><option value={10}>10</option><option value={20}>20</option></select></label><button className="outline" disabled={page===1} onClick={()=>setPage(p=>Math.max(1,p-1))}>Prev</button><strong>{page} / {totalPages}</strong><button className="outline" disabled={page===totalPages} onClick={()=>setPage(p=>Math.min(totalPages,p+1))}>Next</button></div>
        </div>
      </article>

      <article className="card jobs module-table staff-master-table"><div className="cardhead"><div><h2>Work type master</h2><p>Set rates in Work Calculation / Salary. Saved rates stay active until changed.</p></div></div><table><thead><tr><th>WORK TYPE</th><th>RATE</th><th>UNIT</th><th>STATUS</th></tr></thead><tbody>{workTypes.map(w=><tr key={w.id}><td><strong>{w.name}</strong></td><td>{money(w.rate)}</td><td>{w.unit}</td><td><span className={'status '+w.status.toLowerCase()}>{w.status}</span></td></tr>)}</tbody></table></article>

    {showAddModal && createPortal(
      <div className="stock-modal-overlay bom-modal-overlay" onClick={closeAddModal}>
        <section className="card measurement-form bom-template-modal work-type-batch-modal" style={{ maxWidth: 980, width: '95vw' }} role="dialog" aria-modal="true" aria-labelledby="add-staff-modal-title" onClick={event => event.stopPropagation()}>
          <div className="form-title">
            <div>
              <h3 id="add-staff-modal-title">Add Staff</h3>
              <p>Add one or more staff members with salary type, rate, joining date, and status.</p>
            </div>
            <button type="button" className="bom-modal-close" aria-label="Close add staff form" onClick={closeAddModal}><X size={20} /></button>
          </div>
          <form className="garment-type-popup-form" onSubmit={saveStaffRows}>
            <div className="work-type-batch-body">
              {staffRows.map((row, index) => (
                <div className="work-type-batch-row" key={row.key} style={{ display: 'grid', gridTemplateColumns: '1.3fr 1fr 1.1fr 0.9fr 1fr 0.8fr 1.2fr auto', gap: 8, alignItems: 'end' }}>
                  <label>Staff Name *
                    <input autoFocus={index === 0} required placeholder="Enter staff name" value={row.name} onChange={e => updateStaffRow(row.key, { name: e.target.value })} />
                  </label>
                  <label>Mobile
                    <input placeholder="Optional" value={row.mobile} onChange={e => updateStaffRow(row.key, { mobile: e.target.value })} />
                  </label>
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
                  <label>Status
                    <select value={row.status} onChange={e => updateStaffRow(row.key, { status: e.target.value as StaffEmployee['status'] })}>
                      <option value="Active">Active</option>
                      <option value="Inactive">Inactive</option>
                      <option value="Left">Left</option>
                    </select>
                  </label>
                  <label>Address
                    <input placeholder="Optional" value={row.address} onChange={e => updateStaffRow(row.key, { address: e.target.value })} />
                  </label>
                  <button type="button" className="work-type-remove-row" aria-label={`Remove row ${index + 1}`} disabled={staffRows.length === 1} onClick={() => setStaffRows(rows => rows.filter(item => item.key !== row.key))}>
                    <Trash2 size={16} />
                  </button>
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
      <div className="salary-modal-overlay" onClick={() => setDeleteTarget(null)}>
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
    {editingEmp && (
      <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.6)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1000 }}>
        <div style={{ background: '#fff', borderRadius: 12, width: 500, padding: 24, boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <div>
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: '#0f172a' }}>Edit Staff Record ({editingEmp.id})</h3>
              <p style={{ margin: '2px 0 0', fontSize: 12, color: '#64748b' }}>Update name, phone number, salary structure, and status.</p>
            </div>
            <button onClick={() => setEditingEmp(null)} style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#64748b' }}><X size={20} /></button>
          </div>

          <form onSubmit={handleUpdateModalSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <label style={{ fontSize: 12, fontWeight: 700, color: '#334155', display: 'block', marginBottom: 4 }}>Staff Name *</label>
              <input required value={editingEmp.name} onChange={e => setEditingEmp({ ...editingEmp, name: e.target.value })} style={{ width: '100%', padding: '8px 12px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13 }} />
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

            <div>
              <label style={{ fontSize: 12, fontWeight: 700, color: '#334155', display: 'block', marginBottom: 4 }}>Status</label>
              <select value={editingEmp.status} onChange={e => setEditingEmp({ ...editingEmp, status: e.target.value as StaffEmployee['status'] })} style={{ width: '100%', padding: '8px 12px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13 }}>
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
                <option value="Left">Left</option>
              </select>
            </div>

            <div>
              <label style={{ fontSize: 12, fontWeight: 700, color: '#334155', display: 'block', marginBottom: 4 }}>Address</label>
              <input value={editingEmp.address || ''} onChange={e => setEditingEmp({ ...editingEmp, address: e.target.value })} placeholder="Optional" style={{ width: '100%', padding: '8px 12px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13 }} />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 12 }}>
              <button type="button" onClick={() => setEditingEmp(null)} style={{ background: '#f1f5f9', border: '1px solid #cbd5e1', color: '#475569', padding: '8px 16px', borderRadius: 6, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>Cancel</button>
              <button type="submit" style={{ background: '#007c68', color: '#fff', border: 'none', padding: '8px 20px', borderRadius: 6, fontWeight: 700, fontSize: 13, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Save size={14} /> Update Staff Record
              </button>
            </div>
          </form>
        </div>
      </div>
    )}

  </section>;
}

function Metric({title,value,note,icon,tone}:{title:string;value:string;note:string;icon:React.ReactNode;tone:string}){return <article className="metric"><div className={'metricicon '+tone}>{icon}</div><div><span>{title}</span><strong>{value}</strong><small>{note}</small></div></article>}
