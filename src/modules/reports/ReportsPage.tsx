import { useEffect, useState } from 'react';
import { BarChart3, Package, ReceiptText, Save, Users, WalletCards } from 'lucide-react';
import { useGarmentUnit } from '../../shared/GarmentUnitContext';
import { buildIncomeEntries } from '../../shared/income';
import { defaultCompanySettings, defaultGarmentUnitSettings, defaultWorkTypes } from '../../shared/defaults';
import { defaultCategories } from '../expenses/ExpensesPage';
import { purchasePaid, purchasePending } from '../../shared/materialPurchases';
import { materialSalePaid, materialSalePending, type MaterialSale } from '../../shared/materialSales';
import { materialKey } from '../../shared/materialStock';
import { displayDate } from '../../shared/dateDisplay';
import type { AdvanceEntry, Assignment, Employee, GarmentUnitSettings, Invoice, InvoicePayment, SalaryPayment, School, WorkEntry, WorkType } from '../../shared/types';
import type { CompanySettings } from '../settings/SettingsPage';
import { CompanyPrintHeader, PrintPreview, SalaryPrintFooter, Table } from '../../shared/ui';
import { money, useStoredState, workTypeCode } from '../../shared/utils';
import { useCommerce, useCommerceState } from '../../shared/CommerceContext';

const nameOf=(employees:Employee[],id:string)=>employees.find(e=>e.id===id)?.name||'-';
const customerName=(customers:string[][],id:string)=>customers.find(c=>c[0]===id)?.[1]||'-';
const currentFyLabel=()=>{const now=new Date();const start=now.getMonth()>=3?now.getFullYear():now.getFullYear()-1;return `${start}-${String((start+1)%100).padStart(2,'0')}`;};

type ReportsProps = {employees:Employee[];workTypes:WorkType[];advances:AdvanceEntry[];workEntries:WorkEntry[];assignments:Assignment[];customers:string[][];schools:School[];company?:CompanySettings;unitSettings?:GarmentUnitSettings};

export function ReportsPage(props: ReportsProps) {
  return <ReportsContent {...props} />;
}

function ReportsContent({employees,workTypes,advances,workEntries,assignments,customers,schools,company=defaultCompanySettings,unitSettings=defaultGarmentUnitSettings}:ReportsProps){
  const multiUnit=Boolean(unitSettings.enabled&&unitSettings.units.length>0);
  const unitOptions=unitSettings.units||[];
  const [tab,setTab]=useState<'overview'|'income'|'expense'|'material'|'staff'>('overview');
  const [year,setYear]=useState(currentFyLabel);
  const [from,setFrom]=useState(()=>{const now=new Date();return `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-01`});
  const [to,setTo]=useState(()=>new Date().toISOString().slice(0,10));
  const [incomeType,setIncomeType]=useState('All');
  const [incomeSchool,setIncomeSchool]=useState('');
  const [expenseType,setExpenseType]=useState('All');
  const [expenseParty,setExpenseParty]=useState('All');
  const { activeUnit } = useGarmentUnit();
  const [unitFilter,setUnitFilter]=useState(activeUnit);
  useEffect(()=>{setUnitFilter(activeUnit);},[activeUnit]);
  const [mode,setMode]=useState('All');
  const [staffEmployee,setStaffEmployee]=useState('All');
  const [showReportPrint,setShowReportPrint]=useState(false);

  const commerce=useCommerce();
  const purchases=commerce?.purchases||[];
  const [invoices]=useCommerceState<Invoice[]>('garment-invoices',[]);
  const [payments]=useCommerceState<InvoicePayment[]>('garment-invoice-payments',[]);
  const [schoolCollections]=useCommerceState<string[][]>('garment-school-collections',[]);
  const [customerAdvances]=useCommerceState<string[][]>('garment-customer-advances',[]);
  const [materialSales]=useCommerceState<MaterialSale[]>('garment-material-sales',[]);
  const [materialItems]=useCommerceState<string[][]>('garment-inventory-items',[]);
  const [expenses]=useCommerceState<string[][]>('garment-expenses',[]);
  const [salaryHistory]=useCommerceState<SalaryPayment[]>('garment-salary-history',[]);
  const [expenseCategories]=useStoredState<string[][]>('garment-expense-categories',defaultCategories);

  const parseMoney=(value:string)=>Number((value.match(/\d[\d,]*(?:\.\d+)?/)?.[0]||'0').replace(/,/g,''));
  const matchesUnit=(unit?:string)=>!multiUnit||!unitFilter||(unitFilter==='__common__'?!unit:unit===unitFilter);
  const dateFilter=(row:{date:string})=>row.date>=from&&row.date<=to;

  const yearOptions=(()=>{
    const now=new Date();
    const curStart=now.getMonth()>=3?now.getFullYear():now.getFullYear()-1;
    return [0,1,2].map(offset=>{const s=curStart-offset;return `${s}-${String((s+1)%100).padStart(2,'0')}`;});
  })();
  const handleYearChange=(nextFy:string)=>{
    setYear(nextFy);
    const startYear=Number(nextFy.slice(0,4));
    if(Number.isFinite(startYear)&&startYear>2000){
      setFrom(`${startYear}-04-01`);
      setTo(`${startYear+1}-03-31`);
    }
  };

  const incomeEntries=buildIncomeEntries(invoices,payments,schoolCollections,customerAdvances,materialSales);
  const incomeSchoolOptions=[...new Set([...schools.filter(s=>matchesUnit(s.garmentUnit)).map(s=>s.name),...incomeEntries.filter(e=>matchesUnit(e.garmentUnit)).map(e=>e.party),...materialSales.filter(s=>matchesUnit(s.garmentUnit)).map(s=>s.customer)].filter(Boolean))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
  const expenseEntries:{date:string;type:string;ref:string;party:string;description:string;mode:string;amount:number;garmentUnit:string}[]=[
    ...expenses.map(row=>({date:row[5],type:row[3],ref:row[0],party:row[1],description:row[4]==='-'?'Expense':row[4],mode:row[7],amount:parseMoney(row[6]),garmentUnit:row[10]||''})),
    ...salaryHistory.map(sp=>{const emp=employees.find(e=>e.id===sp.employeeId) as (Employee&{unit?:string;garmentUnit?:string})|undefined;return {date:sp.paidDate,type:'Staff Salary',ref:sp.id,party:nameOf(employees,sp.employeeId),description:`Salary ${sp.from} to ${sp.to}`,mode:sp.mode,amount:sp.netPayable,garmentUnit:emp?.unit||emp?.garmentUnit||''}}),
  ];

  const expenseTypeOptions=[...new Set([...expenseCategories.map(c=>c[1]),...expenseEntries.map(e=>e.type)].filter(t=>t&&t!=='Staff Salary'))].sort((a,b)=>a.localeCompare(b));
  const expensePartyOptions=[...new Set(expenseEntries.filter(e=>matchesUnit(e.garmentUnit)).map(e=>e.party).filter(p=>p&&p!=='-'))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));

  const visibleIncome=incomeEntries.filter(row=>dateFilter(row)&&matchesUnit(row.garmentUnit)&&(incomeType==='All'||row.type===incomeType)&&(mode==='All'||row.mode===mode)&&(tab!=='income'||!incomeSchool||row.party===incomeSchool));
  const visibleExpenses=expenseEntries.filter(row=>dateFilter(row)&&matchesUnit(row.garmentUnit)&&(expenseType==='All'||(expenseType==='__vendor__'&&row.type!=='Staff Salary')||row.type===expenseType)&&(expenseParty==='All'||row.party===expenseParty)&&(mode==='All'||row.mode===mode));

  const incomeTotal=visibleIncome.reduce((sum,row)=>sum+row.amount,0);
  const expenseTotal=visibleExpenses.reduce((sum,row)=>sum+row.amount,0);
  const net=incomeTotal-expenseTotal;
  const schoolIncome=visibleIncome.filter(i=>i.type==='School Collection').reduce((a,b)=>a+b.amount,0);
  const invoiceIncome=visibleIncome.filter(i=>i.type==='Invoice Payment').reduce((a,b)=>a+b.amount,0);
  const materialSaleIncome=visibleIncome.filter(i=>i.type==='Material Sale').reduce((a,b)=>a+b.amount,0);
  const staffExpense=visibleExpenses.filter(e=>e.type==='Staff Salary').reduce((a,b)=>a+b.amount,0);
  const vendorExpense=visibleExpenses.filter(e=>e.type!=='Staff Salary').reduce((a,b)=>a+b.amount,0);
  const incomeAggregates=Object.values(visibleIncome.reduce((acc,row)=>{acc[row.type]=acc[row.type]||{type:row.type,amount:0};acc[row.type].amount+=row.amount;return acc},{} as Record<string,{type:string;amount:number}>));
  const expenseAggregates=Object.values(visibleExpenses.reduce((acc,row)=>{acc[row.type]=acc[row.type]||{type:row.type,amount:0};acc[row.type].amount+=row.amount;return acc},{} as Record<string,{type:string;amount:number}>));

  // Material Profit & Closing Stock calculations
  const periodPurchases=purchases.filter(p=>dateFilter(p)&&matchesUnit(p.garmentUnit));
  const periodMaterialSales=materialSales.filter(s=>dateFilter(s)&&matchesUnit(s.garmentUnit));
  const matPurchaseTotal=periodPurchases.reduce((s,p)=>s+p.total,0);
  const matPurchasePaid=periodPurchases.reduce((s,p)=>s+purchasePaid(p),0);
  const matPurchasePending=periodPurchases.reduce((s,p)=>s+purchasePending(p),0);
  const matSaleTotal=periodMaterialSales.reduce((s,m)=>s+m.total,0);
  const matSaleReceived=periodMaterialSales.reduce((s,m)=>s+materialSalePaid(m),0);
  const matSalePending=periodMaterialSales.reduce((s,m)=>s+materialSalePending(m),0);
  const netMaterialProfit=matSaleTotal-matPurchaseTotal;

  const latestRateByMaterial=new Map<string,number>();
  purchases.slice().sort((a,b)=>b.date.localeCompare(a.date)).forEach(p=>{
    const key=materialKey(p.item,p.subcategory);
    if(!latestRateByMaterial.has(key)&&p.rate>0)latestRateByMaterial.set(key,p.rate);
  });
  const closingStockValue=Math.round(materialItems.reduce((sum,row)=>{
    const qty=Math.max(0,Number(row[4]||0));
    const rate=latestRateByMaterial.get(materialKey(row[1],row[2]))||0;
    return sum+qty*rate;
  },0)*100)/100;

  const unitBreakdownRows=multiUnit&&!unitFilter?[
    ...unitOptions.map(u=>{
      const uPurchases=periodPurchases.filter(p=>p.garmentUnit===u);
      const uSales=periodMaterialSales.filter(s=>s.garmentUnit===u);
      const pTot=uPurchases.reduce((s,p)=>s+p.total,0);
      const pPaid=uPurchases.reduce((s,p)=>s+purchasePaid(p),0);
      const sTot=uSales.reduce((s,m)=>s+m.total,0);
      const sRec=uSales.reduce((s,m)=>s+materialSalePaid(m),0);
      return {unit:u,pTot,pPaid,sTot,sRec,net:sTot-pTot};
    }),
    ...((periodPurchases.some(p=>!p.garmentUnit)||periodMaterialSales.some(s=>!s.garmentUnit))?[{
      unit:'Common / Shared',
      pTot:periodPurchases.filter(p=>!p.garmentUnit).reduce((s,p)=>s+p.total,0),
      pPaid:periodPurchases.filter(p=>!p.garmentUnit).reduce((s,p)=>s+purchasePaid(p),0),
      sTot:periodMaterialSales.filter(s=>!s.garmentUnit).reduce((s,m)=>s+m.total,0),
      sRec:periodMaterialSales.filter(s=>!s.garmentUnit).reduce((s,m)=>s+materialSalePaid(m),0),
      net:periodMaterialSales.filter(s=>!s.garmentUnit).reduce((s,m)=>s+m.total,0)-periodPurchases.filter(p=>!p.garmentUnit).reduce((s,p)=>s+p.total,0),
    }]:[])
  ]:[];

  const clearFilters=()=>{
    const now=new Date();
    setYear(currentFyLabel());
    setIncomeType('All');
    setIncomeSchool('');
    setExpenseType('All');
    setExpenseParty('All');
    setUnitFilter(activeUnit);
    setMode('All');
    setFrom(`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-01`);
    setTo(now.toISOString().slice(0,10));
  };

  const workTypeName=(id:string)=>{const wt=workTypes.find(x=>x.id===id)||defaultWorkTypes.find(x=>x.id===id);return wt?`${workTypeCode(wt)} - ${wt.name}`:'-'};
  const workTypeRate=(id:string)=>{const wt=workTypes.find(x=>x.id===id)||defaultWorkTypes.find(x=>x.id===id);return wt?.rate||0};
  const unitEmployees=employees.filter(e=>matchesUnit((e as Employee&{unit?:string;garmentUnit?:string}).unit||(e as Employee&{garmentUnit?:string}).garmentUnit));
  const unitEmployeeIds=new Set(unitEmployees.map(e=>e.id));
  const periodAssignments=assignments.filter(a=>dateFilter(a)&&unitEmployeeIds.has(a.employeeId));
  const periodWorkEntries=workEntries.filter(w=>dateFilter(w)&&unitEmployeeIds.has(w.employeeId));
  const periodAdvances=advances.filter(a=>dateFilter(a)&&unitEmployeeIds.has(a.employeeId));
  const assignedPcs=periodAssignments.reduce((s,a)=>s+a.works.reduce((x,w)=>x+w.qty,0),0);
  const completedPcs=periodAssignments.reduce((s,a)=>s+a.works.reduce((x,w)=>x+Math.min(w.done,w.qty),0),0);
  const staffRows=unitEmployees.map(e=>{const cuts=periodAssignments.filter(a=>a.employeeId===e.id);const assigned=cuts.reduce((s,a)=>s+a.works.reduce((x,w)=>x+w.qty,0),0);const done=cuts.reduce((s,a)=>s+a.works.reduce((x,w)=>x+Math.min(w.done,w.qty),0),0);const entries=periodWorkEntries.filter(w=>w.employeeId===e.id);const entryPcs=entries.reduce((s,w)=>s+w.quantity,0);const entryAmount=entries.reduce((s,w)=>{const wt=workTypes.find(x=>x.id===w.workTypeId)||defaultWorkTypes.find(x=>x.id===w.workTypeId);return s+w.quantity*(w.rateSnapshot??wt?.rate??0)},0);const adv=periodAdvances.filter(a=>a.employeeId===e.id).reduce((s,a)=>s+a.amount,0);return {id:e.id,name:e.name,cuts:cuts.length,assigned,done,entryPcs,entryAmount,adv}});
  const filteredEntries=periodWorkEntries.filter(w=>staffEmployee==='All'||w.employeeId===staffEmployee);
  const entryAggregates=workTypes.map(wt=>{const rows=filteredEntries.filter(w=>w.workTypeId===wt.id);const qty=rows.reduce((s,w)=>s+w.quantity,0);return {name:workTypeName(wt.id),qty,rate:rows[0]?.rateSnapshot??workTypeRate(wt.id),mixed:new Set(rows.map(w=>w.rateSnapshot??workTypeRate(wt.id))).size>1,amount:rows.reduce((total,w)=>total+w.quantity*(w.rateSnapshot??workTypeRate(wt.id)),0)}}).filter(x=>x.qty>0);
  const staffCuttingRows=periodAssignments.filter(a=>staffEmployee==='All'||a.employeeId===staffEmployee);
  const filteredStaffRows=staffRows.filter(r=>staffEmployee==='All'||r.id===staffEmployee);
  const staffTotalRow=filteredStaffRows.reduce((acc,r)=>({cuts:acc.cuts+r.cuts,assigned:acc.assigned+r.assigned,done:acc.done+r.done,entryPcs:acc.entryPcs+r.entryPcs,entryAmount:acc.entryAmount+r.entryAmount,adv:acc.adv+r.adv}),{cuts:0,assigned:0,done:0,entryPcs:0,entryAmount:0,adv:0});

  const filterBar=<div className="filterbar report-filter no-print">
    <label>Year<select value={year} onChange={e=>handleYearChange(e.target.value)}>{yearOptions.map(y=><option key={y} value={y}>{y}</option>)}</select></label>
    <label>From<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label>
    <label>To<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label>
    {multiUnit&&!activeUnit&&tab!=='staff'&&<label>Garment Unit<select value={unitFilter} onChange={e=>setUnitFilter(e.target.value)}><option value="">All Units</option>{unitOptions.map(u=><option key={u} value={u}>{u}</option>)}<option value="__common__">Common / Shared</option></select></label>}
    {tab==='income'&&<label>Category<select value={incomeType} onChange={e=>setIncomeType(e.target.value)}><option>All</option><option>School Collection</option><option>Customer Advance</option><option>Invoice Payment</option><option>Material Sale</option><option>Customer Stitching Income</option></select></label>}
    {tab==='income'&&<label>Customer / School<select value={incomeSchool} onChange={e=>setIncomeSchool(e.target.value)}><option value="">All parties</option>{incomeSchoolOptions.map(name=><option value={name} key={name}>{name}</option>)}</select></label>}
    {tab==='expense'&&<label>Expense Type<select value={expenseType} onChange={e=>setExpenseType(e.target.value)}><option value="All">All</option><option value="__vendor__">Vendor Expenses (Non-Salary)</option><option value="Staff Salary">Staff Salary</option>{expenseTypeOptions.map(cat=><option key={cat} value={cat}>{cat}</option>)}</select></label>}
    {tab==='expense'&&<label>Vendor / Staff<select value={expenseParty} onChange={e=>setExpenseParty(e.target.value)}><option value="All">All parties</option>{expensePartyOptions.map(p=><option key={p} value={p}>{p}</option>)}</select></label>}
    {tab==='staff'&&<label>Employee<select value={staffEmployee} onChange={e=>setStaffEmployee(e.target.value)}><option value="All">All staff</option>{unitEmployees.map(e=><option value={e.id} key={e.id}>{e.name}</option>)}</select></label>}
    {(tab==='income'||tab==='expense')&&<label>Mode<select value={mode} onChange={e=>setMode(e.target.value)}><option>All</option><option>Cash</option><option>UPI</option><option>Bank</option></select></label>}
    <button className="outline" onClick={clearFilters}>Clear Filters</button>
    <button className="primary" onClick={()=>setShowReportPrint(true)}><Save size={16}/> Export</button>
  </div>;

  const printHeaderCompany=multiUnit&&unitFilter&&unitFilter!=='__common__'?{...company,name:unitFilter}:company;
  const reportDoc=tab==='material'?(
    <div className="tax-doc wage-report-doc material-profit-report-slip compact-print-slip" style={{border:'1.5px solid #1e3a8a',borderRadius:8,overflow:'hidden',background:'#fff',padding:0}}>
      <div style={{padding:'10px 16px',borderBottom:'1.5px solid #1e3a8a'}}><CompanyPrintHeader company={printHeaderCompany}/></div>
      <div style={{background:'#dbeafe',color:'#1e3a8a',textAlign:'center',fontSize:12,fontWeight:800,letterSpacing:'0.7px',padding:'6px 12px',borderBottom:'1px solid #93c5fd',textTransform:'uppercase'}}>MATERIAL PROFIT &amp; LOSS REPORT</div>
      <div style={{display:'flex',flexWrap:'wrap',gap:14,padding:'7px 14px',background:'#f8fafc',borderBottom:'1px solid #cbd5e1',fontSize:11.5,color:'#334155'}}>
        <span><b>Period:</b> {displayDate(from)} to {displayDate(to)}</span>
        {multiUnit&&<span><b>Unit:</b> {unitFilter==='__common__'?'Common':(unitFilter||'All Units')}</span>}
        <span><b>Purchases:</b> {money(matPurchaseTotal)} (Paid: {money(matPurchasePaid)})</span>
        <span><b>Sales:</b> {money(matSaleTotal)} (Received: {money(matSaleReceived)})</span>
        <span><b>{netMaterialProfit>=0?'Net Profit':'Net Deficit'}:</b> <strong style={{color:netMaterialProfit>=0?'#15803d':'#b91c1c'}}>{money(Math.abs(netMaterialProfit))}</strong></span>
        <span><b>Est. Closing Stock:</b> {money(closingStockValue)}</span>
      </div>
      {unitBreakdownRows.length>0&&<>
        <div style={{background:'#eff6ff',color:'#1e3a8a',fontSize:10.5,fontWeight:800,textTransform:'uppercase',padding:'5px 12px',borderBottom:'1px solid #cbd5e1'}}>UNIT-WISE MATERIAL BREAKDOWN</div>
        <table style={{width:'100%',borderCollapse:'collapse',fontSize:11}}>
          <thead><tr>
            <th style={{background:'#1e3a8a',color:'#fff',fontSize:9.5,padding:'6px 8px',textAlign:'left'}}>GARMENT UNIT</th>
            <th style={{background:'#1e3a8a',color:'#fff',fontSize:9.5,padding:'6px 8px',textAlign:'right'}}>PURCHASES</th>
            <th style={{background:'#1e3a8a',color:'#fff',fontSize:9.5,padding:'6px 8px',textAlign:'right'}}>PAID</th>
            <th style={{background:'#1e3a8a',color:'#fff',fontSize:9.5,padding:'6px 8px',textAlign:'right'}}>SALES</th>
            <th style={{background:'#1e3a8a',color:'#fff',fontSize:9.5,padding:'6px 8px',textAlign:'right'}}>RECEIVED</th>
            <th style={{background:'#1e3a8a',color:'#fff',fontSize:9.5,padding:'6px 8px',textAlign:'right'}}>NET</th>
          </tr></thead>
          <tbody>{unitBreakdownRows.map((u,i)=><tr key={u.unit} style={{background:i%2===1?'#f8fafc':'#fff'}}>
            <td style={{padding:'6px 8px',borderBottom:'1px solid #cbd5e1'}}><strong>{u.unit}</strong></td>
            <td style={{padding:'6px 8px',borderBottom:'1px solid #cbd5e1',textAlign:'right'}}>{money(u.pTot)}</td>
            <td style={{padding:'6px 8px',borderBottom:'1px solid #cbd5e1',textAlign:'right'}}>{money(u.pPaid)}</td>
            <td style={{padding:'6px 8px',borderBottom:'1px solid #cbd5e1',textAlign:'right'}}>{money(u.sTot)}</td>
            <td style={{padding:'6px 8px',borderBottom:'1px solid #cbd5e1',textAlign:'right'}}>{money(u.sRec)}</td>
            <td style={{padding:'6px 8px',borderBottom:'1px solid #cbd5e1',textAlign:'right',fontWeight:700,color:u.net>=0?'#15803d':'#b91c1c'}}>{u.net>=0?'+':'-'}{money(Math.abs(u.net))}</td>
          </tr>)}</tbody>
        </table>
      </>}
      <div style={{background:'#eff6ff',color:'#1e3a8a',fontSize:10.5,fontWeight:800,textTransform:'uppercase',padding:'5px 12px',borderBottom:'1px solid #cbd5e1'}}>MATERIAL SALES ({periodMaterialSales.length}) &amp; PURCHASES ({periodPurchases.length})</div>
      <table style={{width:'100%',borderCollapse:'collapse',fontSize:10.5}}>
        <thead><tr>
          <th style={{background:'#1e3a8a',color:'#fff',fontSize:9.5,padding:'5px 8px',textAlign:'left'}}>TYPE / REF</th>
          <th style={{background:'#1e3a8a',color:'#fff',fontSize:9.5,padding:'5px 8px',textAlign:'left'}}>DATE</th>
          <th style={{background:'#1e3a8a',color:'#fff',fontSize:9.5,padding:'5px 8px',textAlign:'left'}}>PARTY</th>
          <th style={{background:'#1e3a8a',color:'#fff',fontSize:9.5,padding:'5px 8px',textAlign:'left'}}>MATERIAL</th>
          <th style={{background:'#1e3a8a',color:'#fff',fontSize:9.5,padding:'5px 8px',textAlign:'right'}}>TOTAL</th>
          <th style={{background:'#1e3a8a',color:'#fff',fontSize:9.5,padding:'5px 8px',textAlign:'right'}}>PAID / REC</th>
          <th style={{background:'#1e3a8a',color:'#fff',fontSize:9.5,padding:'5px 8px',textAlign:'right'}}>PENDING</th>
        </tr></thead>
        <tbody>
          {periodMaterialSales.map((s,i)=><tr key={s.id} style={{background:i%2===1?'#f8fafc':'#fff'}}>
            <td style={{padding:'5px 8px',borderBottom:'1px solid #cbd5e1'}}><strong style={{color:'#15803d'}}>Sale · {s.number}</strong></td>
            <td style={{padding:'5px 8px',borderBottom:'1px solid #cbd5e1'}}>{displayDate(s.date)}</td>
            <td style={{padding:'5px 8px',borderBottom:'1px solid #cbd5e1'}}>{s.customer}</td>
            <td style={{padding:'5px 8px',borderBottom:'1px solid #cbd5e1'}}>{s.item} / {s.subcategory} ({s.quantity} {s.unit})</td>
            <td style={{padding:'5px 8px',borderBottom:'1px solid #cbd5e1',textAlign:'right'}}><strong>{money(s.total)}</strong></td>
            <td style={{padding:'5px 8px',borderBottom:'1px solid #cbd5e1',textAlign:'right',color:'#15803d'}}>{money(materialSalePaid(s))}</td>
            <td style={{padding:'5px 8px',borderBottom:'1px solid #cbd5e1',textAlign:'right',color:'#b45309'}}>{money(materialSalePending(s))}</td>
          </tr>)}
          {periodPurchases.map((p,i)=><tr key={p.id} style={{background:(periodMaterialSales.length+i)%2===1?'#f8fafc':'#fff'}}>
            <td style={{padding:'5px 8px',borderBottom:'1px solid #cbd5e1'}}><strong style={{color:'#1e3a8a'}}>Pur · {p.number}</strong></td>
            <td style={{padding:'5px 8px',borderBottom:'1px solid #cbd5e1'}}>{displayDate(p.date)}</td>
            <td style={{padding:'5px 8px',borderBottom:'1px solid #cbd5e1'}}>{p.vendor}</td>
            <td style={{padding:'5px 8px',borderBottom:'1px solid #cbd5e1'}}>{p.item} / {p.subcategory} ({p.quantity} {p.unit})</td>
            <td style={{padding:'5px 8px',borderBottom:'1px solid #cbd5e1',textAlign:'right'}}><strong>{money(p.total)}</strong></td>
            <td style={{padding:'5px 8px',borderBottom:'1px solid #cbd5e1',textAlign:'right',color:'#15803d'}}>{money(purchasePaid(p))}</td>
            <td style={{padding:'5px 8px',borderBottom:'1px solid #cbd5e1',textAlign:'right',color:'#b45309'}}>{money(purchasePending(p))}</td>
          </tr>)}
          {!periodMaterialSales.length&&!periodPurchases.length&&<tr><td colSpan={7} style={{padding:12,textAlign:'center',color:'#64748b'}}>No material transactions in this period</td></tr>}
        </tbody>
      </table>
      <div style={{padding:'6px 14px',background:'#f8fafc'}}><SalaryPrintFooter/></div>
    </div>
  ):(
    <div className="tax-doc"><h1>{tab==='income'?'INCOME DETAILS':tab==='expense'?'EXPENSE DETAILS':tab==='staff'?'STAFF PRODUCTION & SALARY':'INCOME VS EXPENDITURE'}</h1><div className="preview-meta"><span>Period: {from} to {to}</span><span>Year: {year}</span>{tab==='income'&&<span>Party: {incomeSchool||'All parties'}</span>}<span>{tab==='income'?'Income':tab==='expense'?'Expense':'Net'}: {money(tab==='income'?incomeTotal:tab==='expense'?expenseTotal:net)}</span></div>{tab==='overview'&&<div className="report-summary-cards"><div className="report-card blue"><span>Income</span><strong>{money(incomeTotal)}</strong></div><div className="report-card coral"><span>Expenditure</span><strong>{money(expenseTotal)}</strong></div><div className={net>=0?'report-card green':'report-card red'}><span>{net>=0?'Net Profit':'Net Deficit'}</span><strong>{money(Math.abs(net))}</strong></div></div>}<table className="doc-table">{tab==='income'?<><thead><tr><th>DATE</th><th>REFERENCE</th><th>SCHOOL / CUSTOMER</th><th>CATEGORY</th><th>DESCRIPTION</th><th>MODE</th><th>AMOUNT</th></tr></thead><tbody>{visibleIncome.map((row,i)=><tr key={i}><td>{row.date}</td><td>{row.ref}</td><td>{row.party}</td><td>{row.type}</td><td>{row.description}</td><td>{row.mode}</td><td>{money(row.amount)}</td></tr>)}</tbody></>:tab==='expense'?<><thead><tr><th>DATE</th><th>EXPENSE TYPE</th><th>REFERENCE</th><th>STAFF / VENDOR</th><th>DESCRIPTION</th><th>MODE</th><th>AMOUNT</th></tr></thead><tbody>{visibleExpenses.map((row,i)=><tr key={i}><td>{row.date}</td><td>{row.type}</td><td>{row.ref}</td><td>{row.party}</td><td>{row.description}</td><td>{row.mode}</td><td>{money(row.amount)}</td></tr>)}</tbody></>:tab==='staff'?<><thead><tr><th>STAFF</th><th>CUTTINGS</th><th>ASSIGNED PCS</th><th>DONE PCS</th><th>ENTRY PCS</th><th>ENTRY AMOUNT</th><th>ADVANCE</th></tr></thead><tbody>{filteredStaffRows.map(r=><tr key={r.id}><td>{r.name}</td><td>{String(r.cuts)}</td><td>{String(r.assigned)}</td><td>{String(r.done)}</td><td>{String(r.entryPcs)}</td><td>{money(r.entryAmount)}</td><td>{money(r.adv)}</td></tr>)}</tbody></>:<><thead><tr><th>CATEGORY</th><th>AMOUNT</th></tr></thead><tbody>{incomeAggregates.map(row=><tr key={row.type}><td>{row.type}</td><td>{money(row.amount)}</td></tr>)}</tbody></>}</table><div className="doc-footer"><div><b>Total</b><p>{money(tab==='income'?incomeTotal:tab==='expense'?expenseTotal:net)}</p></div><div><h3>Authorized Signatory</h3><span>Garment Production ERP</span></div></div></div>
  );

  return <section className="content reports-page finance-reports">
    <div className="measurement-tabs wage-tabs report-tabs">
      <button className={tab==='overview'?'active':''} onClick={()=>setTab('overview')}><BarChart3 size={16}/><span>Income vs Expenditure<small>profit and deficit</small></span></button>
      <button className={tab==='income'?'active':''} onClick={()=>setTab('income')}><ReceiptText size={16}/><span>Income Details<small>collections</small></span></button>
      <button className={tab==='expense'?'active':''} onClick={()=>setTab('expense')}><WalletCards size={16}/><span>Expense Details<small>spend ledger</small></span></button>
      <button className={tab==='material'?'active':''} onClick={()=>setTab('material')}><Package size={16}/><span>Material Profit<small>purchases vs sales</small></span></button>
      <button className={tab==='staff'?'active':''} onClick={()=>setTab('staff')}><Users size={16}/><span>Prod &amp; Salary<small>assignments + wages</small></span></button>
    </div>

    {tab==='overview'&&<div className="report-summary-cards"><div className="report-card blue"><span>Income</span><strong>{money(incomeTotal)}</strong><small>{visibleIncome.length} entries</small></div><div className="report-card coral"><span>Expenditure</span><strong>{money(expenseTotal)}</strong><small>{visibleExpenses.length} entries</small></div><div className={net>=0?'report-card green':'report-card red'}><span>{net>=0?'Net Profit':'Net Deficit'}</span><strong>{money(Math.abs(net))}</strong><small>{incomeTotal?Math.round((Math.abs(net)/incomeTotal)*100):0}% of income</small></div><div className="report-card purple"><span>Staff Work Amount</span><strong>{money(periodWorkEntries.reduce((sum,w)=>{const wt=workTypes.find(x=>x.id===w.workTypeId)||defaultWorkTypes.find(x=>x.id===w.workTypeId);return sum+w.quantity*(w.rateSnapshot??wt?.rate??0)},0))}</strong><small>{unitEmployees.length} staff</small></div></div>}

    {filterBar}

    {tab==='overview'&&<><div className="report-grid"><Table title="Income Categories" copy="School collection, invoice, and material sale receipts" headers={['CATEGORY','SHARE','AMOUNT']} paged={true} rows={incomeAggregates.map(row=>[row.type,`${incomeTotal?Math.round((row.amount/incomeTotal)*100):0}%`,money(row.amount)])}/><Table title="Expenditure Categories" copy="Expense categories with amounts" headers={['CATEGORY','SHARE','AMOUNT']} paged={true} rows={expenseAggregates.map(row=>[row.type,`${expenseTotal?Math.round((row.amount/expenseTotal)*100):0}%`,money(row.amount)])}/></div><div className="net-row highlighted-net-row"><div className="net-item"><span>Total Income Collected</span><b className="inc">{money(incomeTotal)}</b></div><div className="net-item"><span>Total Expenditure</span><b className="exp">{money(expenseTotal)}</b></div><div className="net-item"><span>{net>=0?'Net Surplus':'Net Deficit'}</span><b className={net>=0?'sur':'def'}>{money(Math.abs(net))}</b></div></div></>}

    {tab==='income'&&<><div className="detail-summary-strip"><div className="report-card green"><span>Total Income</span><strong>{money(incomeTotal)}</strong></div><div className="report-card blue"><span>School Collection</span><strong>{money(schoolIncome)}</strong></div><div className="report-card purple"><span>Invoice Payment</span><strong>{money(invoiceIncome)}</strong></div><div className="report-card orange"><span>Material Sale</span><strong>{money(materialSaleIncome)}</strong></div></div><Table title="Income details" copy="Cash received from school collections, invoice payments, and material sales" headers={['DATE','REFERENCE','SCHOOL / CUSTOMER','CATEGORY','DESCRIPTION','MODE','AMOUNT']} paged={true} rows={visibleIncome.map(row=>[row.date,row.ref,row.party,row.type,row.description,row.mode,money(row.amount)])}/></>}

    {tab==='expense'&&<><div className="detail-summary-strip"><div className="report-card coral"><span>Total Expense</span><strong>{money(expenseTotal)}</strong></div><div className="report-card blue"><span>Entries</span><strong>{String(visibleExpenses.length)}</strong></div><div className="report-card purple"><span>Staff Salary</span><strong>{money(staffExpense)}</strong></div><div className="report-card orange"><span>Vendor Expense</span><strong>{money(vendorExpense)}</strong></div></div><Table title="Expense details" copy="Vendor, staff salary and daily expense ledger" headers={['DATE','EXPENSE TYPE','REFERENCE','STAFF / VENDOR','DESCRIPTION','MODE','AMOUNT']} paged={true} rows={visibleExpenses.map(row=>[row.date,row.type,row.ref,row.party,row.description,row.mode,money(row.amount)])}/></>}

    {tab==='material'&&<>
      <div className="report-summary-cards">
        <div className="report-card coral"><span>Material Purchases</span><strong>{money(matPurchaseTotal)}</strong><small>Paid: {money(matPurchasePaid)} · Payable: {money(matPurchasePending)}</small></div>
        <div className="report-card blue"><span>Material Sales</span><strong>{money(matSaleTotal)}</strong><small>Received: {money(matSaleReceived)} · Receivable: {money(matSalePending)}</small></div>
        <div className={netMaterialProfit>=0?'report-card green':'report-card red'}><span>{netMaterialProfit>=0?'Net Material Profit':'Net Material Deficit'}</span><strong>{money(Math.abs(netMaterialProfit))}</strong><small>{periodMaterialSales.length} sales vs {periodPurchases.length} purchases</small></div>
        <div className="report-card purple"><span>Est. Closing Stock Value</span><strong>{money(closingStockValue)}</strong><small>{materialItems.length} material items in stock</small></div>
      </div>
      {unitBreakdownRows.length>0&&<Table title="Unit-wise Material Profit Breakdown" copy="Purchases, sales, cash paid/received and net material profit per garment unit" headers={['GARMENT UNIT','PURCHASES','PAID','SALES','RECEIVED','NET']} paged={true} rows={unitBreakdownRows.map(u=>[u.unit,money(u.pTot),money(u.pPaid),money(u.sTot),money(u.sRec),`${u.net>=0?'+':'-'}${money(Math.abs(u.net))}`])}/>}
      <div className="report-grid report-grid-stack">
        <Table title="Material Sales (Income)" copy="Material sale bills and customer collections in selected period" headers={multiUnit?['BILL NO','DATE','CUSTOMER','UNIT','MATERIAL','QTY','TOTAL','RECEIVED','PENDING']:['BILL NO','DATE','CUSTOMER','MATERIAL','QTY','TOTAL','RECEIVED','PENDING']} paged={true} rows={periodMaterialSales.map(s=>multiUnit?[s.number,displayDate(s.date),s.customer,s.garmentUnit||'Common',`${s.item} / ${s.subcategory}`,`${s.quantity} ${s.unit}`,money(s.total),money(materialSalePaid(s)),money(materialSalePending(s))]:[s.number,displayDate(s.date),s.customer,`${s.item} / ${s.subcategory}`,`${s.quantity} ${s.unit}`,money(s.total),money(materialSalePaid(s)),money(materialSalePending(s))])}/>
        <Table title="Material Purchases (Expense)" copy="Vendor material purchases and payment status in selected period" headers={multiUnit?['PURCHASE','DATE','VENDOR','UNIT','MATERIAL','QTY','TOTAL','PAID','PENDING']:['PURCHASE','DATE','VENDOR','MATERIAL','QTY','TOTAL','PAID','PENDING']} paged={true} rows={periodPurchases.map(p=>multiUnit?[p.number,displayDate(p.date),p.vendor,p.garmentUnit||'Common',`${p.item} / ${p.subcategory}`,`${p.quantity} ${p.unit}`,money(p.total),money(purchasePaid(p)),money(purchasePending(p))]:[p.number,displayDate(p.date),p.vendor,`${p.item} / ${p.subcategory}`,`${p.quantity} ${p.unit}`,money(p.total),money(purchasePaid(p)),money(purchasePending(p))])}/>
      </div>
    </>}

    {tab==='staff'&&<>
      <div className="report-summary-cards"><div className="report-card blue"><span>Assignments</span><strong>{periodAssignments.length}</strong><small>{staffEmployee==='All'?'all staff':employees.find(e=>e.id===staffEmployee)?.name}</small></div><div className="report-card purple"><span>Pieces Assigned</span><strong>{assignedPcs}</strong><small>across cuttings</small></div><div className="report-card green"><span>Pieces Completed</span><strong>{completedPcs}</strong><small>{assignedPcs?Math.round(completedPcs/assignedPcs*100):0}% done</small></div><div className="report-card orange"><span>Work Amount</span><strong>{money(periodWorkEntries.reduce((s,w)=>{const wt=workTypes.find(x=>x.id===w.workTypeId)||defaultWorkTypes.find(x=>x.id===w.workTypeId);return s+w.quantity*(w.rateSnapshot??wt?.rate??0)},0))}</strong><small>from wage entries</small></div></div>
      <div className="report-grid report-grid-stack">
        <Table title="Staff production & salary" copy="Cuttings assigned, pieces done and wage entry amounts per staff member" headers={['STAFF','CUTTINGS','ASSIGNED PCS','DONE PCS','ENTRY PCS','ENTRY AMOUNT','ADVANCE']} paged={true} rows={[...filteredStaffRows.map(r=>[r.name,String(r.cuts),String(r.assigned),String(r.done),String(r.entryPcs),money(r.entryAmount),money(r.adv)] as string[]),['Total',String(staffTotalRow.cuts),String(staffTotalRow.assigned),String(staffTotalRow.done),String(staffTotalRow.entryPcs),money(staffTotalRow.entryAmount),money(staffTotalRow.adv)] as string[]]}/>
        <Table title="Work type production" copy="Work-type-wise quantity and amount from wage entries" headers={['WORK TYPE','QTY','RATE','AMOUNT']} paged={true} rows={entryAggregates.map(x=>[x.name,String(x.qty),x.mixed?'Mixed rates':money(x.rate),money(x.amount)])}/>
      </div>
      <Table title="Cutting-wise detail" copy="Each cutting with its works and done / assigned progress" headers={['CUTTING','DATE','CUSTOMER','STAFF','WORK','WORK TYPE','DONE / ASSIGNED','AMOUNT']} paged={true} rows={staffCuttingRows.flatMap(a=>a.works.map((w,i)=>[a.cuttingNo,a.date,customerName(customers,a.customerId),nameOf(employees,a.employeeId),`Work ${i+1}`,workTypeName(w.workTypeId),`${Math.min(w.done,w.qty)} / ${w.qty}`,money(Math.min(w.done,w.qty)*workTypeRate(w.workTypeId))]))}/>
    </>}

    {showReportPrint&&<PrintPreview doc={reportDoc} onClose={()=>setShowReportPrint(false)}/>}
  </section>;
}
