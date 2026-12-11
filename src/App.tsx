import { JobWorkProvider, useJobWork } from './shared/JobWorkContext';
import { JobCards } from './modules/production/JobCards';
import { accessRequest, ownerRole } from './shared/userAccess';
import { DesktopUpdates } from './modules/settings/DesktopUpdates';
import { appVersion } from './shared/appVersion';
import { GeneralProduction } from './shared/GeneralProduction';
import { CommerceProvider } from './shared/CommerceContext';
import type { BusinessMode } from './shared/commerce';
import { useEffect, useMemo, useState } from 'react';
import { LayoutDashboard, Users, Scissors, ClipboardList, Boxes, ReceiptText, WalletCards, Truck, BarChart3, Settings, UserCog, ListChecks, Calculator, LogOut, MessageSquare, Network, Menu, X } from 'lucide-react';
import { StaffManagement } from './modules/staff/StaffManagement';
import { SettingsPage, type CompanySettings, type ModuleSettings } from './modules/settings/SettingsPage';
import { DashboardPage } from './modules/dashboard/DashboardPage';
import { AssignmentsPage } from './modules/assignments/AssignmentsPage';
import { InventoryPage } from './modules/inventory/InventoryPage';
import { ExpensesPage } from './modules/expenses/ExpensesPage';
import { DeliveryPage } from './modules/delivery/DeliveryPage';
import { ReportsPage } from './modules/reports/ReportsPage';
import { CustomersSchools } from './modules/customers/CustomersSchools';
import { Measurements } from './modules/measurements/MeasurementsPage';
import { BillingPaymentsPage } from './modules/billing/BillingPaymentsPage';
import { WagePage } from './modules/wages/WagePage';
import { AttendancePage } from './modules/attendance/AttendancePage';
import { SchoolOrdersPage } from './modules/network/SchoolOrdersPage';
import { GatewaySettingsPage } from './modules/settings/GatewaySettingsPage';
import { defaultAdvances, defaultAssignments, defaultAttendance, defaultCompanySettings, defaultCustomers, defaultGarmentPrices, defaultGarmentUnitSettings, defaultModuleSettings, defaultSalaryHistory, defaultSchools, defaultStudents, defaultWorkEntries, defaultWorkTypes, employees } from './shared/defaults';
import type { AdvanceEntry, Assignment, AttendanceEntry, Employee, GarmentPrice, SalaryPayment, School, Student, WorkEntry, WorkType } from './shared/types';
import { Placeholder } from './shared/ui';
import { useStoredState } from './shared/utils';
import { GarmentTypesProvider } from './shared/GarmentTypes';
import { GarmentUnitContext } from './shared/GarmentUnitContext';

const nav = [
  ['Dashboard',LayoutDashboard],
  ['Customers & Schools',Users],
  ['School Orders',Network],
  ['Measurements',ClipboardList],
  ['Production',Scissors],
  ['Inventory',Boxes],
  ['Billing & Payments',ReceiptText],
  ['Delivery',Truck],
  ['Expenses',WalletCards],
  ['Work Calculation / Salary',Calculator],
  ['Reports',BarChart3],
  ['Staff Management',UserCog],
  ['Master',Settings],
  ['Work Assignment',ListChecks],
  ['SMS Gateway',MessageSquare],
  ['Settings',Settings],
] as const;
const moduleLabels=nav.map(([label])=>label);

type AppProps = {
  currentUser?: { name?: string; email?: string; role?: string; modules?:string[] } | null;
  onLogout?: () => void;
};

export function App(props:AppProps){
  return <GarmentTypesProvider><CommerceProvider><JobWorkProvider><AppWorkspace {...props}/></JobWorkProvider></CommerceProvider></GarmentTypesProvider>;
}

function AppWorkspace({ currentUser, onLogout }: AppProps) {
  const isOwner=ownerRole(currentUser?.role);
  const [userModules,setUserModules]=useState<string[]>(currentUser?.modules||[]);
  const allowed=(module:string)=>isOwner||userModules.includes(module)||(module==='Staff Management'&&userModules.includes('Attendance'));
  useEffect(()=>{
    if(isOwner)return;
    let active=true;
    const refresh=()=>accessRequest('me').then(user=>{if(active)setUserModules(user.modules||[]);}).catch(error=>{if(active&&error.status===401){setUserModules([]);onLogout?.();}});
    void refresh();
    const timer=window.setInterval(refresh,30000);
    return()=>{active=false;window.clearInterval(timer);};
  },[isOwner,onLogout]);
  const [page, setPage] = useState('Dashboard');
  const [staffTab, setStaffTab] = useState<'list' | 'add'>('list');
  const [staffSubPage, setStaffSubPage] = useState<'staff' | 'attendance'>('staff');
  const [navParams, setNavParams] = useState<Record<string, unknown> | null>(null);
  const [customerResetKey, setCustomerResetKey] = useState(0);
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleNavigate = (targetPage: string, params?: Record<string, unknown>) => {
    const resolvedPage = targetPage === 'Attendance' ? 'Staff Management' : targetPage;
    if(!allowed(resolvedPage))return;
    if (params) setNavParams(params); else setNavParams(null);
    if (targetPage === 'Attendance') setStaffSubPage('attendance');
    if (targetPage === 'Staff Management') setStaffSubPage(params?.tab === 'attendance' ? 'attendance' : 'staff');
    if (resolvedPage === 'Production' && params?.tab==='schools') setProductionView('school');
    if (resolvedPage === 'Production' && params?.tab==='general') setProductionView('general');
    if (resolvedPage === 'Production' && params?.tab==='jobs') setProductionView('jobs');
    if (resolvedPage === 'Customers & Schools') setCustomerResetKey(k => k + 1);
    setPage(resolvedPage);
    setMobileOpen(false);
  };

  const [employeeRecords, setEmployeeRecords] = useStoredState<Employee[]>('garment-employees', employees);
  const [workTypes, setWorkTypes] = useStoredState<WorkType[]>('garment-work-types', defaultWorkTypes);
  const [advances, setAdvances] = useStoredState<AdvanceEntry[]>('garment-advances', defaultAdvances);
  const [manualWorkEntries, setWorkEntries] = useStoredState<WorkEntry[]>('garment-work-entries', defaultWorkEntries);
  const workEntries=useJobWork()?.entries||manualWorkEntries;
  const [workTypeHistory, setWorkTypeHistory] = useStoredState<string[][]>('garment-work-type-history', []);
  const [salaryHistory, setSalaryHistory] = useStoredState<SalaryPayment[]>('garment-salary-history', defaultSalaryHistory);
  const [attendance, setAttendance] = useStoredState<AttendanceEntry[]>('garment-attendance', defaultAttendance);
  const [assignments, setAssignments] = useStoredState<Assignment[]>('garment-assignments', defaultAssignments);
  const [customers, setCustomers] = useStoredState<string[][]>('garment-customers', defaultCustomers);
  const [schools, setSchools] = useStoredState<School[]>('garment-schools', defaultSchools);
  const [students, setStudents] = useStoredState<Student[]>('garment-students', defaultStudents);
  const [companySettings, setCompanySettings] = useStoredState<CompanySettings>('garment-company-settings', defaultCompanySettings);
  const [moduleSettings, setModuleSettings] = useStoredState<ModuleSettings>('garment-module-settings', defaultModuleSettings);
  const [unitSettings, setUnitSettings] = useStoredState('garment-unit-settings', defaultGarmentUnitSettings);
  const [activeUnit, setActiveUnit] = useStoredState('garment-active-unit', '');
  const multiUnit = Boolean(unitSettings.enabled && unitSettings.units.length > 0);
  useEffect(() => {
    if (!multiUnit && activeUnit) setActiveUnit('');
    else if (multiUnit && activeUnit && activeUnit !== '__common__' && !unitSettings.units.includes(activeUnit)) setActiveUnit('');
  }, [multiUnit, activeUnit, unitSettings.units, setActiveUnit]);
  const [garmentPrices, setGarmentPrices] = useStoredState<GarmentPrice[]>('garment-prices', defaultGarmentPrices);

  const [businessMode]=useStoredState<BusinessMode>('garment-business-mode','both');
  const [productionView,setProductionView]=useState<'general'|'school'|'jobs'>('school');
  useEffect(()=>{if(navParams?.tab==='general'&&businessMode!=='school')setProductionView('general');else if(navParams?.tab==='jobs')setProductionView('jobs');else if(businessMode==='shop')setProductionView('general');else if(businessMode==='school'||navParams?.openSchool)setProductionView('school');},[businessMode,navParams]);
  const visibleNav = useMemo(() => nav.filter(([label]) => allowed(label)&&(label === 'Dashboard' || label === 'Settings' || (moduleSettings[label] !== false && (businessMode!=='shop'||label!=='School Orders')))), [moduleSettings,businessMode,isOwner,userModules]);

  useEffect(() => {
    if (!visibleNav.some(([label]) => label === page)) setPage(visibleNav[0]?.[0]||'Access denied');
  }, [page, visibleNav]);

  const rawName=currentUser?.name?.trim()||currentUser?.email?.split('@')[0]||'Admin';
  const displayName=/^admin\s*admin$/i.test(rawName)?'Admin':rawName;
  const profileDetail=currentUser?.email?.includes('@')?currentUser.email:currentUser?.role||currentUser?.email||'Admin';
  const initials=displayName.split(/\s+/).map(name=>name[0]).join('').slice(0,2).toUpperCase()||'A';

  return (
    <div className="app">
      {/* 📱 Mobile Top Header Bar */}
      <div className="mobile-header-bar no-print">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button onClick={() => setMobileOpen(!mobileOpen)} style={{ background: 'none', border: 'none', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', padding: 4 }}>
            {mobileOpen ? <X size={24} /> : <Menu size={24} />}
          </button>
          <img src="/threadflow-logo.png" alt="Logo" style={{ height: 26, background: '#fff', padding: '2px 6px', borderRadius: 4, objectFit: 'contain' }} />
          <span style={{ fontWeight: 800, fontSize: 15, color: '#fff', letterSpacing: '-0.3px' }}>{page}</span>
        </div>
        {onLogout && (
          <button onClick={onLogout} title="Log Out" style={{ background: 'none', border: 'none', color: '#fda4af', cursor: 'pointer', padding: 4, display: 'flex', alignItems: 'center' }}>
            <LogOut size={20} />
          </button>
        )}
      </div>

      {/* 📱 Mobile Drawer Backdrop */}
      {mobileOpen && (
        <div className="mobile-drawer-overlay" onClick={() => setMobileOpen(false)} />
      )}

      <aside className={`sidebar ${mobileOpen ? 'mobile-open' : ''}`} style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden' }}>
        <div className="brand app-logo-brand">
          <div className="brandmark" aria-hidden="true">TF</div>
          <div><strong>ThreadFlow</strong><span>Garment ERP</span></div>
        </div>

        <nav style={{ flex: 1, overflowY: 'auto', paddingRight: 4 }}>
          {visibleNav.map(([label, Icon]) => (
            <div key={label} className="nav-group">
              <button
                className={page === label ? 'active' : ''}
                onClick={() => {
                  setNavParams(null);
                  setPage(label);
                  setMobileOpen(false);
                  if (label === 'Staff Management') { setStaffTab('list'); setStaffSubPage('staff'); }
                  if (label === 'Customers & Schools') setCustomerResetKey(k => k + 1);
                }}
              >
                <Icon size={18} />
                <span>{label==='Billing & Payments'?'Sales & Billing':label==='Staff Management'?'Staff & Attendance':label==='Work Calculation / Salary'?'Work Calc/Salary':label==='Customers & Schools'&&businessMode==='shop'?'Customers':label==='Customers & Schools'&&businessMode==='school'?'Schools':label==='Measurements'&&businessMode==='shop'?'Orders & Measurements':label}</span>
              </button>
            </div>
          ))}
        </nav>

        <div className="profile compact-sidebar-profile">
          <div className="avatar">{initials}</div>
          <div className="sidebar-profile-details">
            <small className="sidebar-profile-version">Version {appVersion}</small>
            <strong title={displayName}>{displayName}</strong>
            <span title={profileDetail}>{profileDetail}</span>
          </div>
          {onLogout&&<button type="button" onClick={onLogout} title="Log Out" aria-label="Log Out"><LogOut size={17}/></button>}
        </div>
      </aside>

      <main>
        <DesktopUpdates />
        {multiUnit && (
          <div className="no-print" style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', gap: 12, padding: '10px 20px', background: activeUnit ? 'linear-gradient(90deg, #eff6ff 0%, #dbeafe 50%, #eff6ff 100%)' : 'linear-gradient(90deg, #f8fafc 0%, #eef2ff 50%, #f8fafc 100%)', borderBottom: activeUnit ? '2px solid #93c5fd' : '1.5px solid #cbd5e1' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.6px', color: '#1e40af' }}>
              <span style={{ width: 9, height: 9, borderRadius: '50%', background: activeUnit ? '#16a34a' : '#2563eb', boxShadow: activeUnit ? '0 0 0 3px rgba(22,163,74,0.2)' : '0 0 0 3px rgba(37,99,235,0.18)', flexShrink: 0 }} />
              <span>Active Garment Unit</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, textAlign: 'center' }}>
              <span style={{ fontSize: 19, fontWeight: 800, letterSpacing: '0.4px', color: '#1e3a8a', textTransform: 'uppercase' }}>
                {activeUnit === '__common__' ? 'Common / Shared' : (activeUnit || 'All Garment Units')}
              </span>
              <span style={{ padding: '3px 10px', borderRadius: 999, fontSize: 11, fontWeight: 700, background: activeUnit ? '#1e3a8a' : '#475569', color: '#fff', whiteSpace: 'nowrap' }}>
                {activeUnit === '__common__' ? 'Shared Stock' : activeUnit ? 'Unit Scoped' : 'Consolidated'}
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 11.5, fontWeight: 700, color: '#475569' }}>Switch:</span>
              <select
                aria-label="Active Garment Unit"
                value={activeUnit}
                onChange={e => setActiveUnit(e.target.value)}
                style={{ padding: '6px 12px', borderRadius: 8, border: '1.5px solid #60a5fa', background: '#fff', fontWeight: 700, color: '#0f172a', fontSize: 13, cursor: 'pointer' }}
              >
                <option value="">All Units</option>
                {unitSettings.units.map(u => <option key={u} value={u}>{u}</option>)}
                <option value="__common__">Common / Shared</option>
              </select>
            </div>
          </div>
        )}
        <GarmentUnitContext.Provider value={{ multiUnit, units: unitSettings.units || [], activeUnit: multiUnit ? activeUnit : '', setActiveUnit }}>
        {!allowed(page)?<section className="content"><h2>Access unavailable</h2><p>Ask the Owner to enable a module for your account.</p></section>:page === 'Dashboard' ? <DashboardPage allowFinancial={allowed('Billing & Payments')} assignments={assignments} schools={schools} students={students} customers={customers} onNavigate={handleNavigate} /> :
          page === 'School Orders' ? <SchoolOrdersPage schools={schools} businessName={companySettings.name} /> :
          page === 'SMS Gateway' ? <GatewaySettingsPage company={companySettings} /> :
          page === 'Customers & Schools' ? <CustomersSchools allowFinancial={allowed('Billing & Payments')} businessMode={businessMode} key={`customers-${customerResetKey}`} company={companySettings} customers={customers} setCustomers={setCustomers} schools={schools} setSchools={setSchools} students={students} garmentPrices={garmentPrices} onNavigate={handleNavigate} navParams={navParams} /> :
          page === 'Measurements' && businessMode==='shop' ? <GeneralProduction initialCustomer={typeof navParams?.productionCustomer==='string'?navParams.productionCustomer:undefined} customers={customers} onCreateJobs={allowed('Production')?orderId=>handleNavigate('Production',{tab:'jobs',sourceOrderId:orderId}):undefined} onInventory={()=>handleNavigate('Inventory')} onQuickSale={allowed('Sales & Billing')?customer=>handleNavigate('Billing & Payments',{tab:'quick',...(customer&&customer!=='General Stock'?{customer}:{}) }):undefined} /> :
          page === 'Measurements' ? <Measurements company={companySettings} schools={schools} students={students} setStudents={setStudents} /> :
          page === 'Production' ? <div className="production-workspace"><div className="content production-workspace-menu" style={{paddingBottom:0}}><div className="measurement-tabs wage-tabs">{businessMode!=='school'&&<button className={productionView==='general'?'active':''} onClick={()=>setProductionView('general')}>General / Customer Production</button>}{businessMode!=='shop'&&<button className={productionView==='school'?'active':''} onClick={()=>setProductionView('school')}>School Production</button>}<button className={productionView==='jobs'?'active':''} onClick={()=>setProductionView('jobs')}>Job Cards</button></div></div>{productionView==='jobs'?<JobCards sourceOrderId={typeof navParams?.sourceOrderId==='string'?navParams.sourceOrderId:undefined} initialSchoolLine={navParams?.jobLine as {school:string;reference:string;gender:string;garment:string;size:string;pending:number}|undefined} onClearOrder={()=>setNavParams({tab:'jobs'})} allowSalaryLink={allowed('Work Calculation / Salary')} company={companySettings} schools={schools} customers={customers} employees={employeeRecords} workTypes={workTypes}/>:productionView==='general'&&businessMode!=='school'?<GeneralProduction initialCustomer={typeof navParams?.productionCustomer==='string'?navParams.productionCustomer:undefined} customers={customers} onCreateJobs={allowed('Production')?orderId=>handleNavigate('Production',{tab:'jobs',sourceOrderId:orderId}):undefined} onInventory={()=>handleNavigate('Inventory')} onQuickSale={allowed('Sales & Billing')?customer=>handleNavigate('Billing & Payments',{tab:'quick',...(customer&&customer!=='General Stock'?{customer}:{}) }):undefined} />:<CustomersSchools productionMode company={companySettings} customers={customers} setCustomers={setCustomers} schools={schools} setSchools={setSchools} students={students} garmentPrices={garmentPrices} onNavigate={handleNavigate} navParams={navParams} />}</div> :
          page === 'Staff Management' ? <div className="staff-attendance-workspace">
            <div className="content production-workspace-menu" style={{paddingBottom:0}}>
              <div className="measurement-tabs wage-tabs" role="tablist" aria-label="Staff and attendance views">
                <button type="button" role="tab" aria-selected={staffSubPage==='staff'} className={staffSubPage==='staff'?'active':''} onClick={()=>setStaffSubPage('staff')}>Staff</button>
                <button type="button" role="tab" aria-selected={staffSubPage==='attendance'} className={staffSubPage==='attendance'?'active':''} onClick={()=>setStaffSubPage('attendance')}>Attendance</button>
              </div>
            </div>
            {staffSubPage==='staff'?<StaffManagement employees={employeeRecords} setEmployees={setEmployeeRecords} workTypes={workTypes} advances={advances} activeTab={staffTab} onTabChange={setStaffTab} company={companySettings} unitSettings={unitSettings} />:<AttendancePage employees={employeeRecords} attendance={attendance} setAttendance={setAttendance} company={companySettings} unitSettings={unitSettings} />}
          </div> :
          page === 'Work Assignment' ? <AssignmentsPage employees={employeeRecords} workTypes={workTypes} customers={customers} assignments={assignments} setAssignments={setAssignments} /> :
          (page === 'Work Calculation / Salary'||page === 'Master') ? <WagePage allowReports={allowed('Reports')} key={page} mastersOnly={page==='Master'} employees={employeeRecords} workTypes={workTypes} setWorkTypes={setWorkTypes} advances={advances} setAdvances={setAdvances} workEntries={workEntries} setWorkEntries={setWorkEntries} workTypeHistory={workTypeHistory} setWorkTypeHistory={setWorkTypeHistory} salaryHistory={salaryHistory} setSalaryHistory={setSalaryHistory} attendance={attendance} company={companySettings} unitSettings={unitSettings} garmentPrices={garmentPrices} setGarmentPrices={setGarmentPrices} /> :
          page === 'Inventory' ? <InventoryPage company={companySettings} customers={customers} schools={schools} navParams={navParams} onNavigate={handleNavigate} unitSettings={unitSettings} /> :
          page === 'Billing & Payments' ? <BillingPaymentsPage businessMode={businessMode} company={companySettings} customers={customers} schools={schools} students={students} navParams={navParams} onNavigate={handleNavigate} /> :
          page === 'Expenses' ? <ExpensesPage unitSettings={unitSettings} /> :
          page === 'Delivery' ? <DeliveryPage company={companySettings} customers={customers} schools={schools} onNavigate={handleNavigate} /> :
          page === 'Reports' ? <ReportsPage schools={schools} employees={employeeRecords} workTypes={workTypes} advances={advances} workEntries={workEntries} assignments={assignments} customers={customers} company={companySettings} unitSettings={unitSettings} /> :
          page === 'Settings' ? <SettingsPage isOwner={isOwner} company={companySettings} setCompany={setCompanySettings} modules={moduleSettings} setModules={setModuleSettings} moduleLabels={moduleLabels} unitSettings={unitSettings} setUnitSettings={setUnitSettings} /> :
          <Placeholder title={page} />}
        </GarmentUnitContext.Provider>
      </main>
    </div>
  );
}
