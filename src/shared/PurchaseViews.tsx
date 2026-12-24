import { expenseDisplayNumbers } from './expenseNumbers';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Eye, Pencil, Printer, Trash2, Wallet } from 'lucide-react';
import { useCommerce, useCommerceState } from './CommerceContext';
import { useGarmentUnit } from './GarmentUnitContext';
import { purchasePaid, purchasePending, type MaterialPurchase, type PurchasePayment } from './materialPurchases';
import { money, useStoredState } from './utils';
import { displayDate } from './dateDisplay';
import { CompanyPrintHeader, PrintPreview, SalaryPrintFooter, Stats, Table } from './ui';
import { AttachmentPreviewModal, readAndCompressAttachment, type AttachmentData } from './attachmentUtils';
import { defaultCompanySettings, defaultGarmentUnitSettings } from './defaults';
import type { GarmentUnitSettings } from './types';
import type { CompanySettings } from '../modules/settings/SettingsPage';

export type PurchaseFieldsValue={enabled:boolean;rate:number;vendorId:string;manualVendorName?:string;manualVendorPhone?:string;bill:string;paid:number;mode:string;expenseId:string;billFile?:string;billFileName?:string;proofFile?:string;proofFileName?:string};
export const emptyPurchaseFields=():PurchaseFieldsValue=>({enabled:false,rate:0,vendorId:'',manualVendorName:'',manualVendorPhone:'',bill:'',paid:0,mode:'Cash',expenseId:''});
export function PurchaseFields({value,onChange,quantity,date,unit,packQuantity,packUnit}:{unit?:string;packQuantity?:number;packUnit?:string;value:PurchaseFieldsValue;onChange:(value:PurchaseFieldsValue)=>void;quantity:number;date:string}){
  const [vendors]=useStoredState<string[][]>('garment-expense-vendors',[]);
  const [expenses]=useCommerceState<string[][]>('garment-expenses',[]);
  const [fileError,setFileError]=useState('');
  const commerce=useCommerce();
  const vendor=vendors.find(row=>row[0]===value.vendorId);
  const linked=new Set((commerce?.purchases||[]).flatMap(row=>row.payments.map(payment=>payment.expenseId)));
  const eligible=expenses.filter(row=>!row[0].startsWith('PEXP-')&&!linked.has(row[0])&&row[1]===vendor?.[1]&&row[5]===date&&['Material Purchase','Accessories Purchase'].includes(row[3]));
  const isPack=!!(packUnit&&packQuantity!==undefined);
  const billingQty=isPack?packQuantity!:quantity;
  const billingUnit=isPack?packUnit!:(unit||'unit');
  const purchaseTotal=Math.round(billingQty*value.rate*100)/100;
  const handleFile=async(kind:'bill'|'proof',file?:File)=>{
    if(!file)return;
    setFileError('');
    try{
      const att=await readAndCompressAttachment(file);
      if(kind==='bill')onChange({...value,billFile:att.dataUrl,billFileName:att.name});
      else onChange({...value,proofFile:att.dataUrl,proofFileName:att.name});
    }catch(err){setFileError(err instanceof Error?err.message:'Unable to attach file.');}
  };
  return <section className="job-stage-setup"><label className="explicit-discount-toggle"><input type="checkbox" checked={value.enabled} onChange={event=>onChange({...emptyPurchaseFields(),enabled:event.target.checked})}/> Record purchase and vendor payment</label>{value.enabled&&<><div className="form-grid"><label>Purchase vendor<select value={value.vendorId} onChange={event=>onChange({...value,vendorId:event.target.value,expenseId:''})}><option value="">Select vendor</option><option value="__new__">+ Enter New Vendor...</option>{vendors.map(row=><option key={row[0]} value={row[0]}>{row[1]}</option>)}</select></label>{value.vendorId==='__new__'&&<><label>New vendor name<input value={value.manualVendorName||''} onChange={event=>onChange({...value,manualVendorName:event.target.value})} placeholder="Enter vendor name"/></label><label>Vendor phone (optional)<input value={value.manualVendorPhone||''} onChange={event=>onChange({...value,manualVendorPhone:event.target.value})} placeholder="Optional phone"/></label></>}<label>Purchase rate per {billingUnit}<input type="number" min="0.01" step="0.01" value={value.rate||''} onChange={event=>onChange({...value,rate:Number(event.target.value)})}/></label><label>Purchase total<div className="readonly-field">{money(purchaseTotal)}{isPack&&quantity>0&&value.rate>0?` (${money(Math.round((purchaseTotal/quantity)*100)/100)} / ${unit||'Piece'})`:''}</div></label><label>Vendor bill number<input value={value.bill} onChange={event=>onChange({...value,bill:event.target.value})}/></label><label>Bill upload (optional)<input type="file" accept="image/*,.pdf" onChange={event=>{handleFile('bill',event.target.files?.[0]);event.target.value='';}}/>{value.billFileName&&<small style={{display:'flex',alignItems:'center',gap:8,marginTop:4,color:'#15803d'}}>{value.billFileName} <button type="button" className="outline mini-action" onClick={()=>onChange({...value,billFile:undefined,billFileName:undefined})}>Remove</button></small>}</label><label>Expense entry<select value={value.expenseId} onChange={event=>{const expense=eligible.find(row=>row[0]===event.target.value);onChange({...value,expenseId:event.target.value,...(expense?{paid:Number((expense[6].match(/-?\d[\d,]*(?:\.\d+)?/)?.[0]||'0').replace(/,/g,'')),mode:expense[7]}:{})})}}><option value="">Create linked payment expense</option>{eligible.map(row=><option key={row[0]} value={row[0]}>{row[0]} · {row[6]} · {row[8]}</option>)}</select></label><label>Paid now<input disabled={!!value.expenseId} type="number" min="0" step="0.01" value={value.paid} onChange={event=>onChange({...value,paid:Number(event.target.value)})}/></label><label>Payment mode<select disabled={!!value.expenseId} value={value.mode} onChange={event=>onChange({...value,mode:event.target.value})}><option>Cash</option><option>UPI</option><option>Bank</option></select></label><label>Pending<div className="readonly-field">{money(Math.max(0,purchaseTotal-value.paid))}</div></label>{value.paid>0&&!value.expenseId&&<label>Payment proof (optional)<input type="file" accept="image/*,.pdf" onChange={event=>{handleFile('proof',event.target.files?.[0]);event.target.value='';}}/>{value.proofFileName&&<small style={{display:'flex',alignItems:'center',gap:8,marginTop:4,color:'#15803d'}}>{value.proofFileName} <button type="button" className="outline mini-action" onClick={()=>onChange({...value,proofFile:undefined,proofFileName:undefined})}>Remove</button></small>}</label>}</div>{fileError&&<p role="alert" className="stock-form-error">{fileError}</p>}</>}</section>;
}

export function PurchaseHistory({unitSettings=defaultGarmentUnitSettings}:{unitSettings?:GarmentUnitSettings}={}){
  const multiUnit=Boolean(unitSettings.enabled&&unitSettings.units.length>0);
  const unitOptions=unitSettings.units||[];
  const commerce=useCommerce();
  const currentCalYear=String(new Date().getFullYear());
  const [year,setYear]=useState(currentCalYear);
  const [vendor,setVendor]=useState('');
  const [status,setStatus]=useState('');
  const { activeUnit } = useGarmentUnit();
  const [garmentUnit,setGarmentUnit]=useState(activeUnit);
  useEffect(()=>{setGarmentUnit(activeUnit);},[activeUnit]);
  const [selected,setSelected]=useState<MaterialPurchase|null>(null);
  const [payment,setPayment]=useState<PurchasePayment|null>(null);
  const [editRate,setEditRate]=useState(false);
  const [editQty,setEditQty]=useState(0);
  const [rate,setRate]=useState(0);
  const [reason,setReason]=useState('');
  const [confirmDelete,setConfirmDelete]=useState<MaterialPurchase|null>(null);
  const [deleteError,setDeleteError]=useState('');
  const [error,setError]=useState('');
  const [previewAttachment,setPreviewAttachment]=useState<AttachmentData|null>(null);
  const [purchaseMenu,setPurchaseMenu]=useState<{row:MaterialPurchase;top:number;left:number}|null>(null);
  const [showReportPrint,setShowReportPrint]=useState(false);
  const [printPurchase,setPrintPurchase]=useState<MaterialPurchase|null>(null);
  const [company]=useStoredState<CompanySettings>('garment-company',defaultCompanySettings);
  const lock=useRef(false);
  useEffect(()=>{
    if(!purchaseMenu)return;
    const close=()=>setPurchaseMenu(null);
    window.addEventListener('click',close);
    return()=>window.removeEventListener('click',close);
  },[purchaseMenu]);
  const [expenseRows]=useCommerceState<string[][]>('garment-expenses',[]);
  const expenseNumbers=expenseDisplayNumbers(expenseRows);
  const purchases=commerce?.purchases||[];
  const yearOptions=Array.from(new Set([currentCalYear,...purchases.map(row=>(row.date||'').slice(0,4)).filter(Boolean)])).sort().reverse();
  const rows=purchases.filter(row=>(!year||(row.date||'').startsWith(year))&&(!vendor||row.vendorId===vendor)&&(!status||(purchasePending(row)>0?'Pending':'Paid')===status)&&(!multiUnit||!garmentUnit||(garmentUnit==='__common__'?!row.garmentUnit:row.garmentUnit===garmentUnit)));
  const current=purchases.find(row=>row.id===selected?.id);
  const totalPurchased=rows.reduce((sum,row)=>sum+row.total,0);
  const totalPaid=rows.reduce((sum,row)=>sum+purchasePaid(row),0);
  const totalPending=rows.reduce((sum,row)=>sum+purchasePending(row),0);
  return <section className="bom-master purchase-history"><div className="filterbar salary-filter"><label>Year<select value={year} onChange={event=>setYear(event.target.value)}><option value="">All Years</option>{yearOptions.map(y=><option key={y} value={y}>{y}</option>)}</select></label><label>Vendor<select value={vendor} onChange={event=>setVendor(event.target.value)}><option value="">All vendors</option>{Array.from(new Map(purchases.map(row=>[row.vendorId,row.vendor])).entries()).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label><label>Status<select value={status} onChange={event=>setStatus(event.target.value)}><option value="">All statuses</option><option>Pending</option><option>Paid</option></select></label>{multiUnit&&!activeUnit&&<label>Garment Unit<select value={garmentUnit} onChange={event=>setGarmentUnit(event.target.value)}><option value="">All Units</option>{unitOptions.map(u=><option key={u} value={u}>{u}</option>)}<option value="__common__">Common / Shared</option></select></label>}<button className="outline" onClick={()=>{setYear(currentCalYear);setVendor('');setStatus('');setGarmentUnit(activeUnit)}}>Clear Filters</button></div><Stats values={[[ 'Purchases',String(rows.length),'matching filters'],['Purchased',money(totalPurchased),'purchase value'],['Paid',money(totalPaid),'recorded payments'],['Pending',money(totalPending),'vendor balance']]}/><Table title="Material purchases" copy="Purchases recorded through Material Stock IN. Payment expenses are linked to each purchase." headers={multiUnit?['PURCHASE','DATE','VENDOR','GARMENT UNIT','BILL','MATERIAL','QTY','UNIT','RATE / UNIT','TOTAL','PAID','PENDING']:['PURCHASE','DATE','VENDOR','BILL','MATERIAL','QTY','UNIT','RATE / UNIT','TOTAL','PAID','PENDING']} rows={rows.map(row=>multiUnit?[row.number,displayDate(row.date),row.vendor,row.garmentUnit||'Common',row.bill||'—',`${row.item} / ${row.subcategory}`,row.packUnit&&row.packQuantity?`${row.quantity} (${row.packQuantity} ${row.packUnit})`:String(row.quantity),row.unit,row.packUnit&&row.packRate?`${money(row.packRate)} / ${row.packUnit}`:`${money(row.rate)} / ${row.unit}`,money(row.total),money(purchasePaid(row)),money(purchasePending(row))]:[row.number,displayDate(row.date),row.vendor,row.bill||'—',`${row.item} / ${row.subcategory}`,row.packUnit&&row.packQuantity?`${row.quantity} (${row.packQuantity} ${row.packUnit})`:String(row.quantity),row.unit,row.packUnit&&row.packRate?`${money(row.packRate)} / ${row.packUnit}`:`${money(row.rate)} / ${row.unit}`,money(row.total),money(purchasePaid(row)),money(purchasePending(row))])} paged sortable action={<button type="button" className="outline" onClick={()=>setShowReportPrint(true)}><Printer size={15}/> Print</button>} actions={row=>{const purchase=rows.find(p=>p.number===row[0]);if(!purchase)return null;return <div className="dropdown-action-cell"><button type="button" className="outline mini-action dropdown-trigger" onClick={e=>{e.stopPropagation();const rect=(e.currentTarget as HTMLElement).getBoundingClientRect();setPurchaseMenu(cur=>cur?.row.id===purchase.id?null:{row:purchase,top:rect.bottom+4,left:Math.max(8,rect.right-150)});}}>Actions <span className="dropdown-arrow"/></button></div>;}}/>
  {current&&createPortal(<div className="stock-modal-overlay bom-modal-overlay" onClick={()=>setSelected(null)}><article className="card measurement-form bom-template-modal" style={{maxWidth:820,width:'95vw',padding:0,overflow:'hidden'}} role="dialog" aria-modal="true" aria-label="Vendor purchase" onClick={e=>e.stopPropagation()}>
    <div className="form-title" style={{margin:0,padding:'16px 22px',borderBottom:'1px solid #e2e8f0'}}>
      <div>
        <h2 style={{margin:0}}>{current.number} · {current.vendor}</h2>
        <p style={{margin:'4px 0 0',color:'#64748b',fontSize:13}}>{current.item} / {current.subcategory} · Bill {current.bill||'—'}{multiUnit?` · Unit: ${current.garmentUnit||'Common'}`:''}</p>
      </div>
      <button type="button" className="outline" onClick={()=>setSelected(null)}>Close</button>
    </div>
    <div style={{padding:'14px 20px',maxHeight:'84vh',overflowY:'auto',display:'grid',gap:12}}>
      <div style={{display:'flex',flexWrap:'wrap',gap:12,alignItems:'center',justifyContent:'space-between',padding:'10px 14px',background:'#f8fafc',border:'1px solid #e2e8f0',borderRadius:8}}>
        <div style={{display:'flex',flexWrap:'wrap',gap:16,fontSize:13}}>
          <span>Total: <strong>{money(current.total)}</strong></span>
          <span>Paid: <strong style={{color:'#15803d'}}>{money(purchasePaid(current))}</strong></span>
          <span>Pending: <strong style={{color:purchasePending(current)>0?'#b45309':'#15803d'}}>{money(purchasePending(current))}</strong></span>
          <span>Rate per {current.unit}: <strong>{money(current.rate)}</strong></span>
        </div>
        <div style={{display:'flex',gap:8,alignItems:'center'}}>
          <button type="button" className="outline mini-action" onClick={()=>setPrintPurchase(current)}><Printer size={13}/> Print Receipt</button>
          {current.billFile&&<button type="button" className="outline mini-action" onClick={()=>setPreviewAttachment({name:current.billFileName||`${current.number}-bill`,dataUrl:current.billFile!})}>View Bill</button>}
          <button type="button" className="outline mini-action" onClick={()=>{setEditRate(true);setEditQty(current.quantity);setRate(current.rate);setReason('');setError('')}}><Pencil size={13}/> Edit Qty / Rate</button>
          <button type="button" className="outline mini-action danger" onClick={()=>{setDeleteError('');setConfirmDelete(current);}}><Trash2 size={13}/> Reverse / Delete</button>
        </div>
      </div>
      {editRate&&<section className="job-stage-setup" style={{margin:0}}>
        <div className="form-grid">
          <label>Quantity ({current.unit})<input type="number" min={current.unit==='Piece'?'1':'0.001'} step={current.unit==='Piece'?'1':'any'} value={editQty} onChange={event=>setEditQty(Number(event.target.value))}/></label>
          <label>Rate per {current.unit}<input type="number" min="0.01" step="0.01" value={rate} onChange={event=>setRate(Number(event.target.value))}/></label>
          <label>Correction reason<input value={reason} onChange={event=>setReason(event.target.value)} placeholder="e.g. Wrong qty entered"/></label>
          <label>Corrected total<div className="readonly-field">{money(Math.round(editQty*rate*100)/100)}</div></label>
        </div>
        <div className="form-actions">
          <button type="button" className="outline" onClick={()=>setEditRate(false)}>Cancel</button>
          <button type="button" className="primary" onClick={()=>{try{commerce!.correctPurchase(current.id,editQty,rate,reason);setEditRate(false);setError('')}catch(cause){setError((cause as Error).message)}}}>Save Changes</button>
        </div>
      </section>}
      {error&&!payment&&<p role="alert" className="stock-form-error" style={{margin:0}}>{error}</p>}
      <div className="purchase-modal-tables" style={{display:'grid',gap:14}}>
        {!!current.rateChanges?.length&&<Table title="Rate corrections" copy="Previous and corrected purchase rates." headers={['DATE','PREVIOUS RATE','NEW RATE','REASON']} rows={current.rateChanges.map(row=>[displayDate(row.at.slice(0,10)),money(row.before),money(row.after),row.reason])} paged/>}
        <Table title="Purchase payments" copy="Each payment is recorded once in Expenses." headers={['DATE','AMOUNT','MODE','EXPENSE']} rows={current.payments.map(row=>[displayDate(row.date),money(row.amount),row.mode,expenseNumbers.get(row.expenseId||`PEXP-${row.id}`)||'—'])} actions={cells=>{const payRow=current.payments.find(p=>displayDate(p.date)===cells[0]&&money(p.amount)===cells[1]&&(expenseNumbers.get(p.expenseId||`PEXP-${p.id}`)||'—')===cells[3]);return payRow?.proofFile?<button type="button" className="outline mini-action" onClick={()=>setPreviewAttachment({name:payRow.proofFileName||`payment-${payRow.date}`,dataUrl:payRow.proofFile!})}>View Proof</button>:null;}} paged sortable/>
      </div>
      {!payment&&purchasePending(current)>0&&<div style={{display:'flex',justifyContent:'flex-end'}}><button type="button" className="primary" onClick={()=>{setPayment({id:crypto.randomUUID(),date:new Date().toISOString().slice(0,10),amount:0,mode:'Cash'});window.setTimeout(()=>document.getElementById('purchase-pay-vendor-form')?.scrollIntoView({behavior:'smooth',block:'nearest'}),30);}}>Pay Vendor</button></div>}
      {payment&&<div id="purchase-pay-vendor-form" style={{borderTop:'1px solid #e2e8f0',paddingTop:12}}>
        <div className="form-grid" style={{padding:0}}>
          <label>Payment date<input type="date" min={current.date} value={payment.date} onChange={event=>setPayment({...payment,date:event.target.value})}/></label>
          <label>Pay now<input type="number" min="0.01" max={purchasePending(current)} step="0.01" value={payment.amount||''} placeholder="Enter amount" onChange={event=>setPayment({...payment,amount:Number(event.target.value)})}/></label>
          <label>Mode<select value={payment.mode} onChange={event=>setPayment({...payment,mode:event.target.value})}><option>Cash</option><option>UPI</option><option>Bank</option></select></label>
          <label>Payment proof (optional)<input type="file" accept="image/*,.pdf" onChange={async event=>{const f=event.target.files?.[0];event.target.value='';if(!f)return;try{const att=await readAndCompressAttachment(f);setPayment(p=>p?{...p,proofFile:att.dataUrl,proofFileName:att.name}:p);setError('');}catch(cause){setError(cause instanceof Error?cause.message:'Unable to attach file.');}}}/>{payment.proofFileName&&<small style={{display:'flex',alignItems:'center',gap:8,marginTop:4,color:'#15803d'}}>{payment.proofFileName} <button type="button" className="outline mini-action" onClick={()=>setPayment({...payment,proofFile:undefined,proofFileName:undefined})}>Remove</button></small>}</label>
        </div>
        {error&&<p role="alert" className="stock-form-error">{error}</p>}
        <div className="form-actions" style={{padding:'12px 0 0'}}>
          <button type="button" className="outline" onClick={()=>setPayment(null)}>Cancel</button>
          <button type="button" className="primary" onClick={()=>{if(lock.current)return;lock.current=true;try{commerce!.payPurchase(current.id,payment);setPayment(null);setEditRate(false);setError('')}catch(cause){setError((cause as Error).message)}finally{lock.current=false}}}>Record Vendor Payment</button>
        </div>
      </div>}
    </div>
  </article></div>,document.body)}
  <AttachmentPreviewModal file={previewAttachment} onClose={()=>setPreviewAttachment(null)}/>
  {purchaseMenu&&createPortal(<div className="dropdown-menu material-item-action-menu" role="menu" style={{position:'fixed',top:purchaseMenu.top,left:purchaseMenu.left,zIndex:18000}} onClick={e=>e.stopPropagation()}>
    <button type="button" role="menuitem" className="dropdown-item" onClick={()=>{const p=purchaseMenu.row;setPurchaseMenu(null);setSelected(p);setPayment(null);setEditRate(false);setError('');}}><Eye size={14}/> View</button>
    <button type="button" role="menuitem" className="dropdown-item" onClick={()=>{const p=purchaseMenu.row;setPurchaseMenu(null);setSelected(p);setPayment(null);setEditRate(true);setEditQty(p.quantity);setRate(p.rate);setReason('');setError('');}}><Pencil size={14}/> Edit Qty / Rate</button>
    {purchasePending(purchaseMenu.row)>0&&<button type="button" role="menuitem" className="dropdown-item" onClick={()=>{const p=purchaseMenu.row;setPurchaseMenu(null);setSelected(p);setPayment({id:crypto.randomUUID(),date:new Date().toISOString().slice(0,10),amount:0,mode:'Cash'});setEditRate(false);setError('');}}><Wallet size={14}/> Pay</button>}
    <button type="button" role="menuitem" className="dropdown-item" onClick={()=>{const p=purchaseMenu.row;setPurchaseMenu(null);setPrintPurchase(p);}}><Printer size={14}/> Print</button>
    <button type="button" role="menuitem" className="dropdown-item danger" onClick={()=>{const p=purchaseMenu.row;setPurchaseMenu(null);setDeleteError('');setConfirmDelete(p);}}><Trash2 size={14}/> Reverse / Delete</button>
  </div>,document.body)}
  {confirmDelete&&createPortal(<div className="stock-modal-overlay bom-modal-overlay" style={{zIndex:19000}} onClick={()=>setConfirmDelete(null)}><article className="card measurement-form entry-modal" style={{maxWidth:480,width:'94vw'}} role="dialog" aria-modal="true" aria-label="Reverse purchase" onClick={e=>e.stopPropagation()}>
    <div className="form-title"><div><h2>Reverse / Delete Purchase?</h2><p>{confirmDelete.number} · {confirmDelete.vendor}</p></div><button type="button" className="outline" onClick={()=>setConfirmDelete(null)}>Close</button></div>
    <p style={{margin:'8px 0 10px',fontSize:13.5,color:'#1e293b',lineHeight:1.5}}>
      Reversing <strong>{confirmDelete.number}</strong> ({confirmDelete.item} / {confirmDelete.subcategory} · {confirmDelete.quantity} {confirmDelete.unit}) will remove the Stock In receipt (<strong>PIN-{confirmDelete.number}</strong>), deduct <strong>{confirmDelete.quantity} {confirmDelete.unit}</strong> from Current Stock, and remove linked purchase expenses.
    </p>
    {deleteError&&<p role="alert" className="stock-form-error">{deleteError}</p>}
    <div className="form-actions">
      <button type="button" className="outline" onClick={()=>setConfirmDelete(null)}>Cancel</button>
      <button type="button" className="danger-btn" onClick={()=>{try{commerce!.deletePurchase(confirmDelete.id);if(selected?.id===confirmDelete.id)setSelected(null);setConfirmDelete(null);setDeleteError('');}catch(cause){setDeleteError((cause as Error).message);}}}><Trash2 size={14}/> Yes, Reverse / Delete</button>
    </div>
  </article></div>,document.body)}
  {showReportPrint&&(()=>{
    const repCompany=multiUnit&&garmentUnit&&garmentUnit!=='__common__'?{...company,name:garmentUnit}:company;
    const vendorLabel=vendor?(purchases.find(p=>p.vendorId===vendor)?.vendor||vendor):'All Vendors';
    return <PrintPreview onClose={()=>setShowReportPrint(false)} doc={
      <div className="tax-doc wage-report-doc material-purchases-report-slip compact-print-slip" style={{border:'1.5px solid #1e3a8a',borderRadius:8,overflow:'hidden',background:'#fff',padding:0}}>
        <div style={{padding:'10px 16px',borderBottom:'1.5px solid #1e3a8a'}}>
          <CompanyPrintHeader company={repCompany}/>
        </div>
        <div style={{background:'#dbeafe',color:'#1e3a8a',textAlign:'center',fontSize:12,fontWeight:800,letterSpacing:'0.7px',padding:'6px 12px',borderBottom:'1px solid #93c5fd',textTransform:'uppercase'}}>
          MATERIAL PURCHASES REPORT
        </div>
        <div style={{display:'flex',flexWrap:'wrap',gap:14,padding:'7px 14px',background:'#f8fafc',borderBottom:'1px solid #cbd5e1',fontSize:11.5,color:'#334155'}}>
          <span><b>Year:</b> {year||'All'}</span>
          <span><b>Vendor:</b> {vendorLabel}</span>
          <span><b>Status:</b> {status||'All'}</span>
          {multiUnit&&<span><b>Unit:</b> {garmentUnit==='__common__'?'Common':(garmentUnit||'All Units')}</span>}
          <span><b>Entries:</b> {rows.length}</span>
          <span><b>Purchased:</b> {money(totalPurchased)} · <b>Paid:</b> <span style={{color:'#15803d',fontWeight:700}}>{money(totalPaid)}</span> · <b>Pending:</b> <span style={{color:'#b45309',fontWeight:700}}>{money(totalPending)}</span></span>
        </div>
        <table style={{width:'100%',borderCollapse:'collapse',tableLayout:'fixed',fontSize:10}}>
          <colgroup>
            <col style={{width:'13.5%'}}/>
            <col style={{width:'11%'}}/>
            <col style={{width:'13.5%'}}/>
            <col style={{width:'17%'}}/>
            <col style={{width:'9%'}}/>
            <col style={{width:'9%'}}/>
            <col style={{width:'9%'}}/>
            <col style={{width:'9%'}}/>
            <col style={{width:'9%'}}/>
          </colgroup>
          <thead>
            <tr>
              <th style={{background:'#1e3a8a',color:'#fff',fontSize:9.5,fontWeight:700,textTransform:'uppercase',padding:'6px 6px',textAlign:'left'}}>PURCHASE</th>
              <th style={{background:'#1e3a8a',color:'#fff',fontSize:9.5,fontWeight:700,textTransform:'uppercase',padding:'6px 6px',textAlign:'left'}}>DATE</th>
              <th style={{background:'#1e3a8a',color:'#fff',fontSize:9.5,fontWeight:700,textTransform:'uppercase',padding:'6px 6px',textAlign:'left'}}>VENDOR</th>
              <th style={{background:'#1e3a8a',color:'#fff',fontSize:9.5,fontWeight:700,textTransform:'uppercase',padding:'6px 6px',textAlign:'left'}}>MATERIAL</th>
              <th style={{background:'#1e3a8a',color:'#fff',fontSize:9.5,fontWeight:700,textTransform:'uppercase',padding:'6px 6px',textAlign:'left'}}>QTY</th>
              <th style={{background:'#1e3a8a',color:'#fff',fontSize:9.5,fontWeight:700,textTransform:'uppercase',padding:'6px 6px',textAlign:'right'}}>RATE</th>
              <th style={{background:'#1e3a8a',color:'#fff',fontSize:9.5,fontWeight:700,textTransform:'uppercase',padding:'6px 6px',textAlign:'right'}}>TOTAL</th>
              <th style={{background:'#1e3a8a',color:'#fff',fontSize:9.5,fontWeight:700,textTransform:'uppercase',padding:'6px 6px',textAlign:'right'}}>PAID</th>
              <th style={{background:'#1e3a8a',color:'#fff',fontSize:9.5,fontWeight:700,textTransform:'uppercase',padding:'6px 6px',textAlign:'right'}}>PENDING</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p,idx)=><tr key={p.id} style={{background:idx%2===1?'#f8fafc':'#fff'}}>
              <td style={{padding:'6px 6px',borderBottom:'1px solid #cbd5e1',borderRight:'1px solid #e2e8f0',wordBreak:'break-word'}}><strong>{p.number}</strong></td>
              <td style={{padding:'6px 6px',borderBottom:'1px solid #cbd5e1',borderRight:'1px solid #e2e8f0',wordBreak:'break-word'}}>{displayDate(p.date)}</td>
              <td style={{padding:'6px 6px',borderBottom:'1px solid #cbd5e1',borderRight:'1px solid #e2e8f0',wordBreak:'break-word'}}>{p.vendor}{p.bill?` · ${p.bill}`:''}</td>
              <td style={{padding:'6px 6px',borderBottom:'1px solid #cbd5e1',borderRight:'1px solid #e2e8f0',wordBreak:'break-word'}}>{p.item} / {p.subcategory}</td>
              <td style={{padding:'6px 6px',borderBottom:'1px solid #cbd5e1',borderRight:'1px solid #e2e8f0',wordBreak:'break-word'}}>{p.quantity} {p.unit}</td>
              <td style={{padding:'6px 6px',borderBottom:'1px solid #cbd5e1',borderRight:'1px solid #e2e8f0',textAlign:'right',fontVariantNumeric:'tabular-nums'}}>{money(p.rate)}</td>
              <td style={{padding:'6px 6px',borderBottom:'1px solid #cbd5e1',borderRight:'1px solid #e2e8f0',textAlign:'right',fontVariantNumeric:'tabular-nums'}}><strong>{money(p.total)}</strong></td>
              <td style={{padding:'6px 6px',borderBottom:'1px solid #cbd5e1',borderRight:'1px solid #e2e8f0',textAlign:'right',fontVariantNumeric:'tabular-nums',color:'#15803d',fontWeight:700}}>{money(purchasePaid(p))}</td>
              <td style={{padding:'6px 6px',borderBottom:'1px solid #cbd5e1',textAlign:'right',fontVariantNumeric:'tabular-nums',color:'#b45309',fontWeight:700}}>{money(purchasePending(p))}</td>
            </tr>)}
            {!rows.length&&<tr><td colSpan={9} style={{padding:12,textAlign:'center',color:'#64748b'}}>No material purchases found</td></tr>}
          </tbody>
        </table>
        <div style={{padding:'6px 14px',background:'#f8fafc'}}>
          <SalaryPrintFooter/>
        </div>
      </div>
    }/>;
  })()}
  {printPurchase&&(()=>{
    const slipCompany=multiUnit&&printPurchase.garmentUnit?{...company,name:printPurchase.garmentUnit}:company;
    const paidAmt=purchasePaid(printPurchase);
    const pendingAmt=purchasePending(printPurchase);
    return <PrintPreview onClose={()=>setPrintPurchase(null)} doc={
      <div className="tax-doc wage-report-doc material-purchase-receipt-slip compact-print-slip" style={{border:'1.5px solid #1e3a8a',borderRadius:8,overflow:'hidden',background:'#fff',padding:0}}>
        <div style={{padding:'10px 16px',borderBottom:'1.5px solid #1e3a8a'}}>
          <CompanyPrintHeader company={slipCompany}/>
        </div>
        <div style={{background:'#dbeafe',color:'#1e3a8a',textAlign:'center',fontSize:12,fontWeight:800,letterSpacing:'0.7px',padding:'6px 12px',borderBottom:'1px solid #93c5fd',textTransform:'uppercase'}}>
          MATERIAL PURCHASE RECEIPT
        </div>
        <div style={{display:'grid',gridTemplateColumns:'1.2fr 1fr',borderBottom:'1px solid #cbd5e1',fontSize:12}}>
          <div style={{padding:'10px 14px',borderRight:'1px solid #cbd5e1',display:'grid',gap:3,alignContent:'start'}}>
            <span style={{fontSize:10,fontWeight:700,textTransform:'uppercase',color:'#64748b',letterSpacing:'0.4px'}}>Vendor Details</span>
            <strong style={{fontSize:13,color:'#0f172a'}}>{printPurchase.vendor}</strong>
            <span>Bill No: {printPurchase.bill||'—'}</span>
            {printPurchase.remarks&&<span>Remarks: {printPurchase.remarks}</span>}
          </div>
          <div style={{padding:'10px 14px',display:'grid',gap:3,alignContent:'start'}}>
            <span style={{fontSize:10,fontWeight:700,textTransform:'uppercase',color:'#64748b',letterSpacing:'0.4px'}}>Purchase Details</span>
            <div style={{display:'flex',justifyContent:'space-between',gap:10}}><span style={{color:'#64748b'}}>Purchase No</span><strong>{printPurchase.number}</strong></div>
            <div style={{display:'flex',justifyContent:'space-between',gap:10}}><span style={{color:'#64748b'}}>Date</span><strong>{displayDate(printPurchase.date)}</strong></div>
            {multiUnit&&<div style={{display:'flex',justifyContent:'space-between',gap:10}}><span style={{color:'#64748b'}}>Garment Unit</span><strong>{printPurchase.garmentUnit||'Common'}</strong></div>}
          </div>
        </div>
        <table style={{width:'100%',borderCollapse:'collapse',fontSize:11.5}}>
          <thead>
            <tr>
              <th style={{background:'#1e3a8a',color:'#fff',fontSize:10,fontWeight:700,textTransform:'uppercase',padding:'6px 10px',textAlign:'left',width:36}}>SL</th>
              <th style={{background:'#1e3a8a',color:'#fff',fontSize:10,fontWeight:700,textTransform:'uppercase',padding:'6px 10px',textAlign:'left'}}>MATERIAL &amp; SUBCATEGORY</th>
              <th style={{background:'#1e3a8a',color:'#fff',fontSize:10,fontWeight:700,textTransform:'uppercase',padding:'6px 10px',textAlign:'left'}}>QTY</th>
              <th style={{background:'#1e3a8a',color:'#fff',fontSize:10,fontWeight:700,textTransform:'uppercase',padding:'6px 10px',textAlign:'right'}}>RATE</th>
              <th style={{background:'#1e3a8a',color:'#fff',fontSize:10,fontWeight:700,textTransform:'uppercase',padding:'6px 10px',textAlign:'right'}}>TOTAL</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td style={{padding:'8px 10px',borderBottom:'1px solid #cbd5e1'}}>1</td>
              <td style={{padding:'8px 10px',borderBottom:'1px solid #cbd5e1'}}><strong>{printPurchase.item} / {printPurchase.subcategory}</strong></td>
              <td style={{padding:'8px 10px',borderBottom:'1px solid #cbd5e1'}}>{printPurchase.packUnit&&printPurchase.packQuantity?`${printPurchase.quantity} ${printPurchase.unit} (${printPurchase.packQuantity} ${printPurchase.packUnit})`:`${printPurchase.quantity} ${printPurchase.unit}`}</td>
              <td style={{padding:'8px 10px',borderBottom:'1px solid #cbd5e1',textAlign:'right',fontVariantNumeric:'tabular-nums'}}>{printPurchase.packUnit&&printPurchase.packRate?`${money(printPurchase.packRate)} / ${printPurchase.packUnit}`:`${money(printPurchase.rate)} / ${printPurchase.unit}`}</td>
              <td style={{padding:'8px 10px',borderBottom:'1px solid #cbd5e1',textAlign:'right',fontVariantNumeric:'tabular-nums'}}><strong>{money(printPurchase.total)}</strong></td>
            </tr>
          </tbody>
        </table>
        <div style={{display:'grid',gridTemplateColumns:'1.2fr 1fr',borderBottom:'1px solid #cbd5e1',fontSize:11.5}}>
          <div style={{padding:'8px 14px',borderRight:'1px solid #cbd5e1',color:'#475569'}}>
            <strong style={{display:'block',fontSize:10,textTransform:'uppercase',color:'#64748b',marginBottom:4}}>Summary</strong>
            <span>Recorded through Material Stock IN. Payment expenses are linked to this purchase.</span>
          </div>
          <div style={{padding:'8px 14px',display:'grid',gap:4}}>
            <div style={{display:'flex',justifyContent:'space-between'}}><span>Total Purchase</span><strong>{money(printPurchase.total)}</strong></div>
            <div style={{display:'flex',justifyContent:'space-between'}}><span>Amount Paid</span><strong style={{color:'#15803d'}}>{money(paidAmt)}</strong></div>
            <div style={{display:'flex',justifyContent:'space-between',borderTop:'1px solid #e2e8f0',paddingTop:4}}><span>Pending Balance</span><strong style={{color:pendingAmt>0?'#b45309':'#15803d'}}>{money(pendingAmt)}</strong></div>
          </div>
        </div>
        <div style={{background:'#eff6ff',color:'#1e3a8a',fontSize:10.5,fontWeight:800,textTransform:'uppercase',padding:'5px 12px',borderBottom:'1px solid #cbd5e1',letterSpacing:'0.5px'}}>
          PAYMENT HISTORY
        </div>
        <table style={{width:'100%',borderCollapse:'collapse',fontSize:11}}>
          <thead>
            <tr>
              <th style={{background:'#1e3a8a',color:'#fff',fontSize:9.5,fontWeight:700,textTransform:'uppercase',padding:'5px 10px',textAlign:'left'}}>DATE</th>
              <th style={{background:'#1e3a8a',color:'#fff',fontSize:9.5,fontWeight:700,textTransform:'uppercase',padding:'5px 10px',textAlign:'left'}}>MODE</th>
              <th style={{background:'#1e3a8a',color:'#fff',fontSize:9.5,fontWeight:700,textTransform:'uppercase',padding:'5px 10px',textAlign:'left'}}>EXPENSE REF</th>
              <th style={{background:'#1e3a8a',color:'#fff',fontSize:9.5,fontWeight:700,textTransform:'uppercase',padding:'5px 10px',textAlign:'right'}}>AMOUNT</th>
            </tr>
          </thead>
          <tbody>
            {printPurchase.payments.map((pay,idx)=><tr key={pay.id} style={{background:idx%2===1?'#f8fafc':'#fff'}}>
              <td style={{padding:'6px 10px',borderBottom:'1px solid #cbd5e1'}}>{displayDate(pay.date)}</td>
              <td style={{padding:'6px 10px',borderBottom:'1px solid #cbd5e1'}}>{pay.mode}</td>
              <td style={{padding:'6px 10px',borderBottom:'1px solid #cbd5e1'}}>{expenseNumbers.get(pay.expenseId||`PEXP-${pay.id}`)||'—'}</td>
              <td style={{padding:'6px 10px',borderBottom:'1px solid #cbd5e1',textAlign:'right',fontVariantNumeric:'tabular-nums'}}><strong>{money(pay.amount)}</strong></td>
            </tr>)}
            {!printPurchase.payments.length&&<tr><td colSpan={4} style={{padding:10,textAlign:'center',color:'#64748b'}}>No payments recorded yet</td></tr>}
          </tbody>
        </table>
        <div style={{padding:'6px 14px',background:'#f8fafc'}}>
          <SalaryPrintFooter/>
        </div>
      </div>
    }/>;
  })()}
  </section>;
}
