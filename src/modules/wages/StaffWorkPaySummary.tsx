import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calculator, ChevronDown, Eye, MessageSquare, Printer, WalletCards, X } from 'lucide-react';
import type { AttendanceEntry, Employee, OvertimeEntry, SalaryPayment, WorkEntry, WorkType } from '../../shared/types';
import { defaultWorkTypes } from '../../shared/defaults';
import type { CompanySettings } from '../settings/SettingsPage';

type AdvanceEntry = { id: string; date: string; employeeId: string; amount: number; mode: 'Cash' | 'UPI' | 'Bank'; remarks: string };

type StaffWorkPaySummaryProps = {
  mode: 'work' | 'salary';
  employees: Employee[];
  workEntries: WorkEntry[];
  workTypes: WorkType[];
  advances: AdvanceEntry[];
  salaryHistory: SalaryPayment[];
  attendance?: AttendanceEntry[];
  overtimeEntries?: OvertimeEntry[];
  company: CompanySettings;
  unitLabel?: string;
  employeeId: string;
  from: string;
  to: string;
  onShowSalary?: (employeeId: string) => void;
  onPaySalary?: (employeeId: string) => void;
  onViewSlip?: (payment: SalaryPayment) => void;
  onPrintBreakdown?: (employeeId: string, withRate: boolean) => void;
  onSendSms?: (employeeId: string, paidSlip?: SalaryPayment, summary?: { gross: number; advance: number; alreadyPaid: number; payable: number }) => void;
};

const money = (value: number) => `Rs. ${(Math.round(value * 100) / 100).toLocaleString('en-IN')}`;
const inRange = (date: string, from: string, to: string) => (!from || date >= from) && (!to || date <= to);

export function StaffWorkPaySummary({
  mode,
  employees,
  workEntries,
  workTypes,
  advances,
  salaryHistory,
  attendance = [],
  overtimeEntries = [],
  company,
  unitLabel,
  employeeId,
  from,
  to,
  onShowSalary,
  onPaySalary,
  onViewSlip,
  onPrintBreakdown,
  onSendSms,
}: StaffWorkPaySummaryProps) {
  const [detailEmployeeId, setDetailEmployeeId] = useState<string | null>(null);
  const [showPrint, setShowPrint] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [showAllBars, setShowAllBars] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'paid'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [actionMenu, setActionMenu] = useState<{ empId: string; top: number; left: number } | null>(null);
  const [modalWithRate, setModalWithRate] = useState(true);
  useEffect(() => { setPage(1); }, [employeeId, from, to, mode, pageSize, statusFilter, searchQuery]);
  useEffect(() => {
    if (!actionMenu) return;
    const close = () => setActionMenu(null);
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('click', close);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('keydown', key);
    };
  }, [actionMenu]);

  const workTypeFor = (id: string) =>
    workTypes.find(w => w.id === id) || defaultWorkTypes.find(w => w.id === id);

  const staffRows = employees
    .filter(emp => !employeeId || emp.id === employeeId)
    .map(emp => {
      const empEntries = workEntries.filter(w => w.employeeId === emp.id && inRange(w.date, from, to));
      const pieces = empEntries.reduce((sum, w) => sum + w.quantity, 0);
      const pieceEarned = empEntries.reduce((sum, w) => {
        const wt = workTypeFor(w.workTypeId);
        return sum + w.quantity * (w.rateSnapshot ?? wt?.rate ?? 0);
      }, 0);
      const salaryType = emp.salaryType || 'Piece Rate';
      const empAtt = attendance.filter(a => a.employeeId === emp.id && inRange(a.date, from, to));
      const attPresent = empAtt.filter(a => a.status === 'Present').length;
      const attHalf = empAtt.filter(a => a.status === 'Half Day').length;
      const attAbsent = empAtt.filter(a => a.status === 'Absent').length;
      const attLeave = empAtt.filter(a => a.status === 'Leave').length;
      const attHoliday = empAtt.filter(a => a.status === 'Holiday').length;
      const attExceptions = empAtt.filter(a => a.status !== 'Present').sort((a, b) => a.date.localeCompare(b.date));
      const workedDays =
        salaryType === 'Daily Wage' || salaryType === 'Fixed Monthly'
          ? attPresent + attHalf * 0.5
          : new Set([
              ...empEntries.map(w => w.date),
              ...empAtt.filter(a => a.status === 'Present').map(a => a.date),
            ]).size;

      const empOvertime = overtimeEntries.filter(ot => ot.employeeId === emp.id && inRange(ot.date, from, to));
      const otHours = Math.round(empOvertime.reduce((sum, ot) => sum + ot.hours, 0) * 100) / 100;
      const otAmount = Math.round(empOvertime.reduce((sum, ot) => sum + ot.amount, 0) * 100) / 100;

      let earned = pieceEarned + otAmount;
      if (mode === 'salary') {
        if (salaryType === 'Fixed Monthly') earned = (emp.monthlySalary || 0) + otAmount;
        else if (salaryType === 'Daily Wage') earned = workedDays * (emp.dailyRate || 0) + otAmount;
      }

      const totalAdv = advances.filter(a => a.employeeId === emp.id && (!to || a.date <= to)).reduce((s, a) => s + a.amount, 0);
      const totalRecovered = salaryHistory.filter(s => s.employeeId === emp.id && (!to || s.to <= to || s.paidDate <= to)).reduce((s, p) => s + (p.recover || 0), 0);
      const pendingAdvance = Math.max(0, totalAdv - totalRecovered);
      const periodSlips = salaryHistory.filter(s => s.employeeId === emp.id && (!to || s.from <= to) && (!from || s.to >= from));
      const alreadyPaid = periodSlips.reduce((s, p) => s + (p.netPayable || 0), 0);
      const periodSettled = periodSlips.reduce((s, p) => s + (p.netPayable || 0) + (p.recover || 0) + (p.roundOffAdjustment || 0) + (p.leaveDeductionAmount || 0), 0);
      const payable = mode === 'salary' ? (periodSlips.length > 0 ? Math.max(0, earned - periodSettled) : Math.max(0, earned - pendingAdvance)) : earned;

      return {
        emp,
        salaryType,
        entries: empEntries,
        overtime: empOvertime,
        attSummary: {
          present: attPresent,
          halfDay: attHalf,
          absent: attAbsent,
          leave: attLeave,
          holiday: attHoliday,
          workedDays,
          exceptions: attExceptions,
        },
        pieces,
        workedDays,
        otHours,
        otAmount,
        earned,
        pendingAdvance,
        alreadyPaid,
        periodSettled,
        payable,
      };
    })
    .filter(row => (mode === 'work' ? row.entries.length > 0 || row.emp.id === employeeId : row.earned > 0 || row.entries.length > 0 || row.pendingAdvance > 0 || row.alreadyPaid > 0 || row.salaryType === 'Daily Wage' || row.emp.id === employeeId))
    .sort((a, b) => b.payable - a.payable || b.pieces - a.pieces);

  const visibleStaffRows = staffRows.filter(r => {
    if (mode === 'salary') {
      const isPaid = r.payable <= 0 && (r.alreadyPaid > 0 || r.periodSettled > 0);
      if (statusFilter === 'paid' && !isPaid) return false;
      if (statusFilter === 'pending' && isPaid) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        if (!r.emp.name.toLowerCase().includes(q) && !r.emp.id.toLowerCase().includes(q)) return false;
      }
    }
    return true;
  });
  const breakdownRows = [...staffRows].sort((a, b) => b.pieces - a.pieces || b.payable - a.payable);
  const visibleBars = showAllBars ? breakdownRows : breakdownRows.slice(0, 5);
  const pageCount = Math.max(1, Math.ceil(visibleStaffRows.length / pageSize));
  const safePage = Math.min(page, pageCount);
  const pagedStaffRows = visibleStaffRows.slice((safePage - 1) * pageSize, safePage * pageSize);
  const maxPieces = Math.max(1, ...staffRows.map(r => r.pieces));
  const totalPieces = staffRows.reduce((s, r) => s + r.pieces, 0);
  const totalEarned = staffRows.reduce((s, r) => s + r.earned, 0);
  const totalPayable = staffRows.reduce((s, r) => s + r.payable, 0);
  const totalPaid = staffRows.reduce((s, r) => s + r.alreadyPaid, 0);
  const totalAdvance = staffRows.reduce((s, r) => s + r.pendingAdvance, 0);
  const pendingStaffCount = staffRows.filter(r => r.payable > 0).length;
  const topStaff = staffRows[0];

  const selectedRow = detailEmployeeId ? staffRows.find(r => r.emp.id === detailEmployeeId) || null : null;
  const singleRow = employeeId ? staffRows.find(r => r.emp.id === employeeId) || null : null;
  const latestPaidSlipFor = (empId: string) =>
    salaryHistory.find(s => s.employeeId === empId && (!to || s.from <= to) && (!from || s.to >= from));

  const singleTypeBreakdown = singleRow
    ? Object.values(
        singleRow.entries.reduce<Record<string, { name: string; count: number; pieces: number; rate: number; mixed: boolean; amount: number }>>((acc, w) => {
          const wt = workTypeFor(w.workTypeId);
          const name = wt?.name || w.workTypeId;
          const rate = w.rateSnapshot ?? wt?.rate ?? 0;
          if (!acc[name]) acc[name] = { name, count: 0, pieces: 0, rate, mixed: false, amount: 0 };
          else if (acc[name].rate !== rate) acc[name].mixed = true;
          acc[name].count += 1;
          acc[name].pieces += w.quantity;
          acc[name].amount += w.quantity * rate;
          return acc;
        }, {})
      )
    : [];

  const todayStr = new Date().toLocaleDateString('en-GB').replace(/\//g, '-');

  return (
    <div className="staff-work-pay-summary">
      {mode === 'salary' ? (
        <div className="swps-kpis">
          <div className="swps-kpi is-blue">
            <small>Total Salary ({staffRows.length} staff)</small>
            <strong>{money(totalEarned)}</strong>
            <span>{totalPieces} pcs · all salary types</span>
          </div>
          <div className="swps-kpi is-teal">
            <small>Paid</small>
            <strong>{money(totalPaid)}</strong>
            <span>recorded in period</span>
          </div>
          <div className="swps-kpi is-amber">
            <small>Balance to Pay</small>
            <strong>{money(totalPayable)}</strong>
            <span>After {money(totalAdvance)} advance</span>
          </div>
          <div className="swps-kpi is-navy">
            <small>Staff Pending</small>
            <strong>{pendingStaffCount}</strong>
            <span>of {staffRows.length} staff</span>
          </div>
        </div>
      ) : (
        <div className="swps-kpis">
          <div className="swps-kpi is-blue">
            <small>{singleRow ? `${singleRow.emp.name} · Pieces` : 'Total Pieces (All Staff)'}</small>
            <strong>{totalPieces} pcs</strong>
            <span>{staffRows.length} staff</span>
          </div>
          <div className="swps-kpi is-teal">
            <small>Total Work Earned</small>
            <strong>{money(totalEarned)}</strong>
            <span>Gross piece-rate earned</span>
          </div>
          <div className="swps-kpi is-amber">
            <small>Total Amount to Pay</small>
            <strong>{money(totalPayable)}</strong>
            <span>Live payable total</span>
          </div>
          <div className="swps-kpi is-navy">
            <small>Top Staff</small>
            <strong>{topStaff ? topStaff.emp.name : '-'}</strong>
            <span>{topStaff ? `${topStaff.pieces} pcs · ${money(topStaff.payable)}` : 'No entries'}</span>
          </div>
        </div>
      )}

      <div className={mode === 'salary' ? '' : 'swps-grid'}>
        {mode !== 'salary' && <article className="card swps-card">
          <div className="cardhead">
            <div>
              <h2>Staff Output Breakdown</h2>
              <p>Ranked by pieces completed · click any row for details</p>
            </div>
            {breakdownRows.length > 5 && (
              <button type="button" className="outline mini-action" onClick={() => setShowAllBars(v => !v)}>
                {showAllBars ? 'Top 5' : `Show all (${breakdownRows.length})`}
              </button>
            )}
          </div>
          <div className="swps-bars">
            {visibleBars.map(r => (
              <button type="button" key={r.emp.id} className="swps-bar-row" onClick={() => setDetailEmployeeId(r.emp.id)}>
                <span className="swps-bar-name" title={r.emp.name}>{r.emp.name}</span>
                <span className="swps-bar-track">
                  <span className="swps-bar-fill" style={{ width: `${Math.round((r.pieces / maxPieces) * 100)}%` }} />
                </span>
                <span className="swps-bar-qty">{r.pieces} pcs</span>
              </button>
            ))}
            {!staffRows.length && <p className="job-quality-note">No work entries found in this date range.</p>}
          </div>
          <div className="swps-total-box is-blue-box">
            <span>Total Output</span>
            <strong>{totalPieces} pcs</strong>
          </div>
          <div className="swps-total-box is-green-box">
            <span>Total Amount to Pay</span>
            <strong>{money(totalPayable)}</strong>
          </div>
        </article>}

        <article className="card jobs module-table swps-table-card">
          <div className="cardhead">
            <div>
              <h2>{singleRow ? `${singleRow.emp.name} — Work & Payable Summary` : mode === 'salary' ? 'Salary Register' : 'All Staff Piece & Amount Summary'}</h2>
              <p>{singleRow ? 'Operation-wise breakdown for selected staff' : mode === 'salary' ? 'Click Pay Salary or use the dropdown to view salary and print work breakdown' : 'Click any staff row to view complete work & pay details'}</p>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              {mode === 'salary' && !singleRow && (
                <>
                  <input aria-label="Search staff" placeholder="Staff name / code" value={searchQuery} onChange={e => setSearchQuery(e.target.value)} style={{ height: 34, padding: '0 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 12.5, width: 170 }} />
                  <select aria-label="Filter status" value={statusFilter} onChange={e => setStatusFilter(e.target.value as 'all' | 'pending' | 'paid')} style={{ height: 34, padding: '0 8px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 12.5 }}>
                    <option value="all">All statuses</option>
                    <option value="pending">Pending</option>
                    <option value="paid">Paid</option>
                  </select>
                </>
              )}
              {singleRow && (() => {
                const singlePaid = singleRow.payable <= 0 && singleRow.alreadyPaid > 0;
                const singleSlip = latestPaidSlipFor(singleRow.emp.id);
                return (
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    {mode === 'salary' && (
                      <>
                        {singlePaid && singleSlip ? (
                          <button type="button" className="outline" style={{ borderColor: '#047857', color: '#047857', fontWeight: 600 }} onClick={() => onViewSlip ? onViewSlip(singleSlip) : setDetailEmployeeId(singleRow.emp.id)}>
                            View Slip ({singleSlip.id})
                          </button>
                        ) : (
                          <button type="button" className="primary" onClick={() => onPaySalary ? onPaySalary(singleRow.emp.id) : setDetailEmployeeId(singleRow.emp.id)}>
                            Pay Salary
                          </button>
                        )}
                        {onSendSms && (
                          <button type="button" className="outline" onClick={() => onSendSms(singleRow.emp.id, singleSlip, { gross: singleRow.earned, advance: singleRow.pendingAdvance, alreadyPaid: singleRow.alreadyPaid, payable: singleRow.payable })}>
                            <MessageSquare size={14} /> Send SMS
                          </button>
                        )}
                        <button
                          type="button"
                          className="outline"
                          aria-label={`More actions for ${singleRow.emp.name}`}
                          onClick={e => {
                            e.stopPropagation();
                            const rect = e.currentTarget.getBoundingClientRect();
                            setActionMenu(actionMenu?.empId === singleRow.emp.id ? null : {
                              empId: singleRow.emp.id,
                              top: Math.max(8, Math.min(rect.bottom + 4, window.innerHeight - 210)),
                              left: Math.max(8, Math.min(rect.right - 210, window.innerWidth - 218)),
                            });
                          }}
                        ><ChevronDown size={14} /></button>
                      </>
                    )}
                    <button type="button" className="outline" onClick={() => setDetailEmployeeId(singleRow.emp.id)}>
                      View Complete Details
                    </button>
                  </div>
                );
              })()}
              <button type="button" className="primary" onClick={() => setShowPrint(true)}>
                <Printer size={15} /> Print Total &amp; Individual Payout
              </button>
            </div>
          </div>
          {!singleRow ? (
            <>
              <table>
                <thead>
                  <tr>
                    <th>STAFF</th>
                    {mode === 'salary' ? (
                      <>
                        <th>SALARY</th>
                        <th>PIECES / DAYS</th>
                        <th>ADVANCE</th>
                        <th>PAID</th>
                        <th>BALANCE</th>
                        <th>STATUS</th>
                        <th>ACTIONS</th>
                      </>
                    ) : (
                      <>
                        <th>ENTRIES</th>
                        <th>TOTAL PIECES</th>
                        <th>EARNED</th>
                        <th>AMOUNT TO PAY</th>
                        <th>ACTION</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {pagedStaffRows.map(r => {
                    const isPaid = r.payable <= 0 && (r.alreadyPaid > 0 || r.periodSettled > 0);
                    const paidSlip = latestPaidSlipFor(r.emp.id);
                    return mode === 'salary' ? (
                      <tr key={r.emp.id}>
                        <td>
                          <strong style={{ color: '#0f172a' }}>{r.emp.name}</strong>
                          <div style={{ fontSize: 11.5, color: '#64748b' }}>{r.emp.id} · {r.salaryType}</div>
                        </td>
                        <td>{money(r.earned)}</td>
                        <td>{r.salaryType === 'Piece Rate' ? `${r.pieces} pcs` : `${r.workedDays} days`}</td>
                        <td>{money(r.pendingAdvance)}</td>
                        <td style={{ color: '#047857', fontWeight: 600 }}>{money(r.alreadyPaid)}</td>
                        <td style={{ color: r.payable > 0 ? '#b91c1c' : '#0f172a', fontWeight: 700 }}>{money(r.payable)}</td>
                        <td><span className={`pill ${isPaid ? 'done' : 'pending'}`}>{isPaid ? 'Paid' : 'Pending'}</span></td>
                        <td onClick={e => e.stopPropagation()}>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            {isPaid && paidSlip ? (
                              <button type="button" className="outline mini-action" style={{ borderColor: '#047857', color: '#047857', fontWeight: 600 }} onClick={() => onViewSlip ? onViewSlip(paidSlip) : setDetailEmployeeId(r.emp.id)}>View Slip</button>
                            ) : (
                              <button type="button" className="primary mini-action" onClick={() => onPaySalary ? onPaySalary(r.emp.id) : setDetailEmployeeId(r.emp.id)}>Pay Salary</button>
                            )}
                            <button
                              type="button"
                              className="outline mini-action"
                              aria-label={`More actions for ${r.emp.name}`}
                              aria-expanded={actionMenu?.empId === r.emp.id}
                              onClick={e => {
                                e.stopPropagation();
                                const rect = e.currentTarget.getBoundingClientRect();
                                setActionMenu(actionMenu?.empId === r.emp.id ? null : {
                                  empId: r.emp.id,
                                  top: Math.max(8, Math.min(rect.bottom + 4, window.innerHeight - 210)),
                                  left: Math.max(8, Math.min(rect.right - 210, window.innerWidth - 218)),
                                });
                              }}
                            ><ChevronDown size={14} /></button>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      <tr key={r.emp.id} style={{ cursor: 'pointer' }} onClick={() => setDetailEmployeeId(r.emp.id)}>
                        <td><span style={{ color: '#007c68', fontWeight: 700, textDecoration: 'underline' }}>{r.emp.name}</span></td>
                        <td>{r.entries.length}</td>
                        <td><span style={{ color: '#007c68', fontWeight: 700, textDecoration: 'underline' }}>{r.pieces} pcs</span></td>
                        <td>{money(r.earned)}</td>
                        <td><strong>{money(r.payable)}</strong></td>
                        <td onClick={e => e.stopPropagation()}>
                          <button type="button" className="outline mini-action" onClick={() => setDetailEmployeeId(r.emp.id)}>View Details</button>
                        </td>
                      </tr>
                    );
                  })}
                  {!visibleStaffRows.length && (
                    <tr><td colSpan={mode === 'salary' ? 8 : 6} style={{ textAlign: 'center', padding: 20 }}>No staff records found for this date range.</td></tr>
                  )}
                </tbody>
              </table>
              <div className="table-footer paginated-footer">
                <span>Showing {visibleStaffRows.length ? (safePage - 1) * pageSize + 1 : 0}-{Math.min(safePage * pageSize, visibleStaffRows.length)} of {visibleStaffRows.length} staff</span>
                <div className="pager">
                  <label>Rows
                    <select aria-label="Staff summary rows per page" value={pageSize} onChange={e => { setPageSize(Number(e.target.value)); setPage(1); }}>
                      {[5, 10, 20].map(size => <option key={size} value={size}>{size}</option>)}
                    </select>
                  </label>
                  <button type="button" className="outline" disabled={safePage === 1} onClick={() => setPage(p => Math.max(1, p - 1))}>Prev</button>
                  <span>Page {safePage} / {pageCount}</span>
                  <button type="button" className="outline" disabled={safePage === pageCount} onClick={() => setPage(p => Math.min(pageCount, p + 1))}>Next</button>
                </div>
              </div>
            </>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>WORK TYPE</th>
                  <th>ENTRIES</th>
                  <th>TOTAL PIECES</th>
                  <th>RATE</th>
                  <th>AMOUNT</th>
                </tr>
              </thead>
              <tbody>
                {singleTypeBreakdown.map(row => (
                  <tr key={row.name} style={{ cursor: 'pointer' }} onClick={() => setDetailEmployeeId(singleRow.emp.id)}>
                    <td><strong>{row.name}</strong></td>
                    <td>{row.count}</td>
                    <td><span style={{ color: '#007c68', fontWeight: 700, textDecoration: 'underline' }}>{row.pieces} pcs</span></td>
                    <td>{row.mixed ? 'Mixed rates' : money(row.rate)}</td>
                    <td><strong>{money(row.amount)}</strong></td>
                  </tr>
                ))}
                {singleRow.otHours > 0 && (
                  <tr style={{ cursor: 'pointer' }} onClick={() => setDetailEmployeeId(singleRow.emp.id)}>
                    <td><strong>Overtime (OT)</strong></td>
                    <td>{singleRow.overtime.length}</td>
                    <td><span style={{ color: '#007c68', fontWeight: 700, textDecoration: 'underline' }}>{singleRow.otHours} hrs</span></td>
                    <td>Hourly</td>
                    <td><strong>{money(singleRow.otAmount)}</strong></td>
                  </tr>
                )}
                {(singleRow.emp.salaryType === 'Fixed Monthly' || singleRow.emp.salaryType === 'Daily Wage') && (
                  <tr style={{ cursor: 'pointer' }} onClick={() => setDetailEmployeeId(singleRow.emp.id)}>
                    <td><strong>{singleRow.emp.salaryType === 'Fixed Monthly' ? 'Fixed Monthly Salary' : 'Daily Wage Attendance'}</strong></td>
                    <td>{singleRow.emp.salaryType === 'Fixed Monthly' ? `${from} to ${to}` : `${singleRow.workedDays} days`}</td>
                    <td><span style={{ color: '#007c68', fontWeight: 700 }}>{singleRow.workedDays} days</span></td>
                    <td>{singleRow.emp.salaryType === 'Fixed Monthly' ? `${money(singleRow.emp.monthlySalary || 0)} / month` : `${money(singleRow.emp.dailyRate || 0)} / day`}</td>
                    <td><strong>{money(Math.max(0, singleRow.earned - singleRow.otAmount))}</strong></td>
                  </tr>
                )}
                {!singleTypeBreakdown.length && !singleRow.otHours && singleRow.emp.salaryType !== 'Fixed Monthly' && singleRow.emp.salaryType !== 'Daily Wage' && (
                  <tr><td colSpan={5} style={{ textAlign: 'center', padding: 20 }}>No work entries found for {singleRow.emp.name} in this date range.</td></tr>
                )}
              </tbody>
            </table>
          )}
        </article>
      </div>

      {actionMenu && createPortal((() => {
        const menuRow = staffRows.find(r => r.emp.id === actionMenu.empId);
        const menuPaid = !!menuRow && menuRow.payable <= 0 && menuRow.alreadyPaid > 0;
        const menuSlip = latestPaidSlipFor(actionMenu.empId);
        return (
          <div className="advance-menu-backdrop" onClick={() => setActionMenu(null)}>
            <div className="advance-action-menu" style={{ position: 'fixed', top: actionMenu.top, left: actionMenu.left, right: 'auto', minWidth: 210 }} onClick={e => e.stopPropagation()}>
              {menuSlip && <button type="button" onClick={() => { setActionMenu(null); onViewSlip?.(menuSlip); }}><Printer size={13} /> View / Print Slip ({menuSlip.id})</button>}
              {onSendSms && <button type="button" onClick={() => { const id = actionMenu.empId; setActionMenu(null); onSendSms(id, menuSlip, menuRow ? { gross: menuRow.earned, advance: menuRow.pendingAdvance, alreadyPaid: menuRow.alreadyPaid, payable: menuRow.payable } : undefined); }}><MessageSquare size={13} /> Send SMS</button>}
              {onShowSalary && <button type="button" onClick={() => { const id = actionMenu.empId; setActionMenu(null); onShowSalary(id); }}><Calculator size={13} /> Show Salary</button>}
              {!menuPaid && <button type="button" onClick={() => { const id = actionMenu.empId; setActionMenu(null); onPaySalary ? onPaySalary(id) : setDetailEmployeeId(id); }}><WalletCards size={13} /> Pay Salary</button>}
              <button type="button" onClick={() => { const id = actionMenu.empId; setActionMenu(null); if (onPrintBreakdown) onPrintBreakdown(id, true); else { setModalWithRate(true); setDetailEmployeeId(id); } }}><Printer size={13} /> Print Breakdown (With Rate)</button>
              <button type="button" onClick={() => { const id = actionMenu.empId; setActionMenu(null); if (onPrintBreakdown) onPrintBreakdown(id, false); else { setModalWithRate(false); setDetailEmployeeId(id); } }}><Printer size={13} /> Print Breakdown (No Rate)</button>
              <button type="button" onClick={() => { const id = actionMenu.empId; setActionMenu(null); setDetailEmployeeId(id); }}><Eye size={13} /> View Work Details</button>
            </div>
          </div>
        );
      })(),
        document.body
      )}

      {selectedRow && createPortal(
        <div className="stock-modal-overlay bom-modal-overlay" onClick={() => setDetailEmployeeId(null)}>
          <section className="card measurement-form bom-template-modal" style={{ maxWidth: 880, width: '95vw' }} role="dialog" aria-modal="true" onClick={e => e.stopPropagation()}>
            <div className="form-title">
              <div>
                <h3>{selectedRow.emp.name} — Complete Work &amp; Pay Details</h3>
                <p>{selectedRow.pieces} pcs{selectedRow.otHours > 0 ? ` · ${selectedRow.otHours} OT hrs` : ''} · Earned {money(selectedRow.earned)}{mode === 'salary' ? ` · Advance ${money(selectedRow.pendingAdvance)} · Paid ${money(selectedRow.alreadyPaid)}` : ''} · To Pay {money(selectedRow.payable)}</p>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <label className="print-option" style={{ fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}><input type="checkbox" checked={modalWithRate} onChange={e => setModalWithRate(e.target.checked)} /> Rate</label>
                {onPrintBreakdown && <button type="button" className="print-btn" onClick={() => { const id = selectedRow.emp.id; setDetailEmployeeId(null); onPrintBreakdown(id, modalWithRate); }}><Printer size={14} /> Print breakdown</button>}
                <button type="button" className="bom-modal-close" aria-label="Close details" onClick={() => setDetailEmployeeId(null)}><X size={20} /></button>
              </div>
            </div>
            <div style={{ padding: '16px 20px', maxHeight: '70vh', overflowY: 'auto' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
                {Object.entries(
                  selectedRow.entries.reduce<Record<string, number>>((acc, w) => {
                    const name = workTypeFor(w.workTypeId)?.name || w.workTypeId;
                    acc[name] = (acc[name] || 0) + w.quantity;
                    return acc;
                  }, {})
                ).map(([name, qty]) => (
                  <span key={name} className="job-step-pill is-done">{name}: {qty} pcs</span>
                ))}
                {selectedRow.otHours > 0 && (
                  <span className="job-step-pill is-done">Overtime (OT): {selectedRow.otHours} hrs ({money(selectedRow.otAmount)})</span>
                )}
              </div>
              <table>
                <thead>
                  <tr>
                    <th>DATE</th>
                    <th>WORK TYPE</th>
                    <th>PIECES</th>
                    <th>RATE</th>
                    <th>AMOUNT</th>
                    <th>REMARKS</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedRow.entries.map(w => {
                    const wt = workTypeFor(w.workTypeId);
                    const rate = w.rateSnapshot ?? wt?.rate ?? 0;
                    return (
                      <tr key={w.id}>
                        <td>{w.date}</td>
                        <td><strong>{wt?.name || w.workTypeId}</strong></td>
                        <td><strong>{w.quantity}</strong></td>
                        <td>{money(rate)}</td>
                        <td><strong>{money(w.quantity * rate)}</strong></td>
                        <td>{w.remarks || '-'}</td>
                      </tr>
                    );
                  })}
                  {selectedRow.overtime.map(ot => (
                    <tr key={ot.id}>
                      <td>{ot.date}</td>
                      <td><strong>Overtime (OT)</strong></td>
                      <td><strong>{ot.hours} hrs</strong></td>
                      <td>{money(ot.hourlyRate)}/hr</td>
                      <td><strong>{money(ot.amount)}</strong></td>
                      <td>{ot.remarks || '-'}</td>
                    </tr>
                  ))}
                  {(selectedRow.salaryType === 'Daily Wage' || selectedRow.salaryType === 'Fixed Monthly') && (
                    <>
                      <tr>
                        <td>{from || '-'} to {to || '-'}</td>
                        <td><strong>{selectedRow.salaryType === 'Daily Wage' ? 'Present Days' : 'Monthly Base Salary'}</strong></td>
                        <td><strong>{selectedRow.salaryType === 'Daily Wage' ? `${selectedRow.attSummary.present} days` : '1 month'}</strong></td>
                        <td>{selectedRow.salaryType === 'Daily Wage' ? money(selectedRow.emp.dailyRate || 0) : money(selectedRow.emp.monthlySalary || 0)}</td>
                        <td><strong>{selectedRow.salaryType === 'Daily Wage' ? money(selectedRow.attSummary.present * (selectedRow.emp.dailyRate || 0)) : money(selectedRow.emp.monthlySalary || 0)}</strong></td>
                        <td>P: {selectedRow.attSummary.present} · 1/2: {selectedRow.attSummary.halfDay} · A: {selectedRow.attSummary.absent} · L: {selectedRow.attSummary.leave}{selectedRow.attSummary.holiday ? ` · H: ${selectedRow.attSummary.holiday}` : ''}</td>
                      </tr>
                      {selectedRow.salaryType === 'Daily Wage' && selectedRow.attSummary.halfDay > 0 && (
                        <tr>
                          <td>{from || '-'} to {to || '-'}</td>
                          <td><strong>Half Days</strong></td>
                          <td><strong>{selectedRow.attSummary.halfDay} days</strong></td>
                          <td>{money((selectedRow.emp.dailyRate || 0) / 2)}</td>
                          <td><strong>{money(selectedRow.attSummary.halfDay * ((selectedRow.emp.dailyRate || 0) / 2))}</strong></td>
                          <td>Half-day rate</td>
                        </tr>
                      )}
                    </>
                  )}
                  {!selectedRow.entries.length && !selectedRow.overtime.length && selectedRow.salaryType === 'Piece Rate' && (
                    <tr><td colSpan={6} style={{ textAlign: 'center', padding: 16 }}>No piece-rate or overtime entries in this period.</td></tr>
                  )}
                </tbody>
              </table>
              {(selectedRow.salaryType === 'Daily Wage' || selectedRow.salaryType === 'Fixed Monthly') && selectedRow.attSummary.exceptions.length > 0 && (
                <div style={{ marginTop: 14 }}>
                  <strong style={{ display: 'block', fontSize: 12, marginBottom: 8 }}>
                    Absent / Half Day / Leave / Holiday Dates ({selectedRow.attSummary.exceptions.length}):
                  </strong>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {selectedRow.attSummary.exceptions.map(ex => (
                      <span key={ex.date} className="job-step-pill" style={{ background: ex.status === 'Absent' ? '#fee2e2' : ex.status === 'Half Day' ? '#fef3c7' : '#ede9fe', color: ex.status === 'Absent' ? '#b91c1c' : ex.status === 'Half Day' ? '#92400e' : '#5b21b6' }}>
                        {ex.date} · {ex.status}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>,
        document.body
      )}

      {showPrint && createPortal(
        <div className="stock-modal-overlay bom-modal-overlay swps-print-overlay" onClick={() => setShowPrint(false)}>
          <section className="card measurement-form bom-template-modal swps-print-modal" style={{ maxWidth: 880, width: '95vw' }} role="dialog" aria-modal="true" onClick={e => e.stopPropagation()}>
            <div className="form-title no-print">
              <div>
                <h3>Print Payout Sheet</h3>
                <p>Total amount to pay &amp; individual staff paying amounts</p>
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <button type="button" className="swps-print-now-btn" onClick={() => window.print()}>Print Now</button>
                <button type="button" className="bom-modal-close" style={{ width: 'auto', padding: '0 12px', fontSize: 12.5, fontWeight: 600 }} onClick={() => setShowPrint(false)}>Close</button>
              </div>
            </div>
            <div className="swps-print-body">
              <div className="swps-print-sheet">
                <div className="swps-print-head">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    {company.logo && <img src={company.logo} alt="Garment logo" style={{ width: 42, height: 42, objectFit: 'contain', borderRadius: 6 }} />}
                    <div>
                      <h3 style={{ margin: 0, fontSize: 17, color: '#0f172a' }}>{unitLabel || company.name || 'Shree Guru Garments'} — Staff Payout Summary</h3>
                      <p style={{ margin: '3px 0 0', fontSize: 12, color: '#475569' }}>
                        Period: {from || 'Start'} to {to || 'Today'} · Filter: {singleRow ? singleRow.emp.name : 'All Staff'}
                      </p>
                    </div>
                  </div>
                  <div style={{ textAlign: 'right', fontSize: 11.5, color: '#475569' }}>
                    <div>Printed: {todayStr}</div>
                    <div>Mode: {mode === 'salary' ? 'Net Salary Payable (After Advance)' : 'Work Entry Earned'}</div>
                  </div>
                </div>
                <table>
                  <thead>
                    <tr>
                      <th>STAFF</th>
                      <th>TOTAL PIECES</th>
                      <th>EARNED AMOUNT</th>
                      {mode === 'salary' && <th>ADVANCE</th>}
                      {mode === 'salary' && <th>PAID</th>}
                      <th>PAYING AMOUNT</th>
                    </tr>
                  </thead>
                  <tbody>
                    {staffRows.map(r => (
                      <tr key={r.emp.id}>
                        <td><strong>{r.emp.name}</strong></td>
                        <td>{r.pieces} pcs</td>
                        <td>{money(r.earned)}</td>
                        {mode === 'salary' && <td>{money(r.pendingAdvance)}</td>}
                        {mode === 'salary' && <td>{money(r.alreadyPaid)}</td>}
                        <td><strong>{money(r.payable)}</strong></td>
                      </tr>
                    ))}
                    {!staffRows.length && (
                      <tr><td colSpan={mode === 'salary' ? 6 : 4} style={{ textAlign: 'center', padding: 14 }}>No staff records in selected period.</td></tr>
                    )}
                  </tbody>
                </table>
                <div className="swps-print-total-bar" style={{ flexWrap: 'wrap', gap: 12 }}>
                  <span>Total Pieces: {totalPieces} pcs ({staffRows.length} staff)</span>
                  <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', alignItems: 'center' }}>
                    {mode === 'salary' && <span>TOTAL PAID AMOUNT: {money(totalPaid)}</span>}
                    <span>TOTAL AMOUNT TO PAY: {money(totalPayable)}</span>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>,
        document.body
      )}
    </div>
  );
}
