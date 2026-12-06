import { expenseDisplayNumbers } from './expenseNumbers';
import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useCommerce, useCommerceState } from './CommerceContext';
import { purchasePaid, purchasePending, type MaterialPurchase, type PurchasePayment } from './materialPurchases';
import { money, useStoredState } from './utils';
import { displayDate } from './dateDisplay';
import { Stats, Table } from './ui';
import { AttachmentPreviewModal, readAndCompressAttachment, type AttachmentData } from './attachmentUtils';

export type PurchaseFieldsValue={enabled:boolean;rate:number;vendorId:string;bill:string;paid:number;mode:string;expenseId:string;billFile?:string;billFileName?:string;proofFile?:string;proofFileName?:string};
export const emptyPurchaseFields=():PurchaseFieldsValue=>({enabled:false,rate:0,vendorId:'',bill:'',paid:0,mode:'Cash',expenseId:''});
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
  return <section className="job-stage-setup"><label className="explicit-discount-toggle"><input type="checkbox" checked={value.enabled} onChange={event=>onChange({...emptyPurchaseFields(),enabled:event.target.checked})}/> Record purchase and vendor payment</label>{value.enabled&&<><div className="form-grid"><label>Purchase vendor<select value={value.vendorId} onChange={event=>onChange({...value,vendorId:event.target.value,expenseId:''})}><option value="">Select vendor</option>{vendors.map(row=><option key={row[0]} value={row[0]}>{row[1]}</option>)}</select></label><label>Purchase rate per {billingUnit}<input type="number" min="0.01" step="0.01" value={value.rate||''} onChange={event=>onChange({...value,rate:Number(event.target.value)})}/></label><label>Purchase total<div className="readonly-field">{money(purchaseTotal)}{isPack&&quantity>0&&value.rate>0?` (${money(Math.round((purchaseTotal/quantity)*100)/100)} / ${unit||'Piece'})`:''}</div></label><label>Vendor bill number<input value={value.bill} onChange={event=>onChange({...value,bill:event.target.value})}/></label><label>Bill upload (optional)<input type="file" accept="image/*,.pdf" onChange={event=>{handleFile('bill',event.target.files?.[0]);event.target.value='';}}/>{value.billFileName&&<small style={{display:'flex',alignItems:'center',gap:8,marginTop:4,color:'#15803d'}}>{value.billFileName} <button type="button" className="outline mini-action" onClick={()=>onChange({...value,billFile:undefined,billFileName:undefined})}>Remove</button></small>}</label><label>Expense entry<select value={value.expenseId} onChange={event=>{const expense=eligible.find(row=>row[0]===event.target.value);onChange({...value,expenseId:event.target.value,...(expense?{paid:Number((expense[6].match(/-?\d[\d,]*(?:\.\d+)?/)?.[0]||'0').replace(/,/g,'')),mode:expense[7]}:{})})}}><option value="">Create linked payment expense</option>{eligible.map(row=><option key={row[0]} value={row[0]}>{row[0]} · {row[6]} · {row[8]}</option>)}</select></label><label>Paid now<input disabled={!!value.expenseId} type="number" min="0" step="0.01" value={value.paid} onChange={event=>onChange({...value,paid:Number(event.target.value)})}/></label><label>Payment mode<select disabled={!!value.expenseId} value={value.mode} onChange={event=>onChange({...value,mode:event.target.value})}><option>Cash</option><option>UPI</option><option>Bank</option></select></label><label>Pending<div className="readonly-field">{money(Math.max(0,purchaseTotal-value.paid))}</div></label>{value.paid>0&&!value.expenseId&&<label>Payment proof (optional)<input type="file" accept="image/*,.pdf" onChange={event=>{handleFile('proof',event.target.files?.[0]);event.target.value='';}}/>{value.proofFileName&&<small style={{display:'flex',alignItems:'center',gap:8,marginTop:4,color:'#15803d'}}>{value.proofFileName} <button type="button" className="outline mini-action" onClick={()=>onChange({...value,proofFile:undefined,proofFileName:undefined})}>Remove</button></small>}</label>}</div>{fileError&&<p role="alert" className="stock-form-error">{fileError}</p>}</>}</section>;
}

export function PurchaseHistory(){
  const commerce=useCommerce();
  const [vendor,setVendor]=useState('');
  const [status,setStatus]=useState('');
  const [selected,setSelected]=useState<MaterialPurchase|null>(null);
  const [payment,setPayment]=useState<PurchasePayment|null>(null);
  const [editRate,setEditRate]=useState(false);
  const [rate,setRate]=useState(0);
  const [reason,setReason]=useState('');
  const [error,setError]=useState('');
  const [previewAttachment,setPreviewAttachment]=useState<AttachmentData|null>(null);
  const lock=useRef(false);
  const [expenseRows]=useCommerceState<string[][]>('garment-expenses',[]);
  const expenseNumbers=expenseDisplayNumbers(expenseRows);
  const purchases=commerce?.purchases||[];
  const rows=purchases.filter(row=>(!vendor||row.vendorId===vendor)&&(!status||(purchasePending(row)>0?'Pending':'Paid')===status));
  const current=purchases.find(row=>row.id===selected?.id);
  return <section className="bom-master purchase-history"><div className="filterbar salary-filter"><label>Vendor<select value={vendor} onChange={event=>setVendor(event.target.value)}><option value="">All vendors</option>{Array.from(new Map(purchases.map(row=>[row.vendorId,row.vendor])).entries()).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label><label>Status<select value={status} onChange={event=>setStatus(event.target.value)}><option value="">All statuses</option><option>Pending</option><option>Paid</option></select></label><button className="outline" onClick={()=>{setVendor('');setStatus('')}}>Clear Filters</button></div><Stats values={[[ 'Purchases',String(rows.length),'matching filters'],['Purchased',money(rows.reduce((sum,row)=>sum+row.total,0)),'purchase value'],['Paid',money(rows.reduce((sum,row)=>sum+purchasePaid(row),0)),'recorded payments'],['Pending',money(rows.reduce((sum,row)=>sum+purchasePending(row),0)),'vendor balance']]}/><Table title="Material purchases" copy="Purchases recorded through Material Stock IN. Payment expenses are linked to each purchase." headers={['PURCHASE','DATE','VENDOR','BILL','MATERIAL','QTY','UNIT','RATE / UNIT','TOTAL','PAID','PENDING']} rows={rows.map(row=>[row.number,displayDate(row.date),row.vendor,row.bill||'—',`${row.item} / ${row.subcategory}`,row.packUnit&&row.packQuantity?`${row.quantity} (${row.packQuantity} ${row.packUnit})`:String(row.quantity),row.unit,row.packUnit&&row.packRate?`${money(row.packRate)} / ${row.packUnit}`:`${money(row.rate)} / ${row.unit}`,money(row.total),money(purchasePaid(row)),money(purchasePending(row))])} paged sortable actions={row=><button className="purchase-view-button" onClick={()=>{setSelected(purchases.find(purchase=>purchase.number===row[0])!);setPayment(null);setEditRate(false);setError('')}}>View / Pay</button>}/>
  {current&&createPortal(<div className="stock-modal-overlay bom-modal-overlay" onClick={()=>setSelected(null)}><article className="card measurement-form bom-template-modal" style={{maxWidth:820,width:'95vw',padding:0,overflow:'hidden'}} role="dialog" aria-modal="true" aria-label="Vendor purchase" onClick={e=>e.stopPropagation()}>
    <div className="form-title" style={{margin:0,padding:'16px 22px',borderBottom:'1px solid #e2e8f0'}}>
      <div>
        <h2 style={{margin:0}}>{current.number} · {current.vendor}</h2>
        <p style={{margin:'4px 0 0',color:'#64748b',fontSize:13}}>{current.item} / {current.subcategory} · Bill {current.bill||'—'}</p>
      </div>
      <button type="button" className="outline" onClick={()=>setSelected(null)}>Close</button>
    </div>
    <div style={{padding:'16px 22px',maxHeight:'78vh',overflowY:'auto',display:'grid',gap:14}}>
      <div style={{display:'flex',flexWrap:'wrap',gap:12,alignItems:'center',justifyContent:'space-between',padding:'10px 14px',background:'#f8fafc',border:'1px solid #e2e8f0',borderRadius:8}}>
        <div style={{display:'flex',flexWrap:'wrap',gap:16,fontSize:13}}>
          <span>Total: <strong>{money(current.total)}</strong></span>
          <span>Paid: <strong style={{color:'#15803d'}}>{money(purchasePaid(current))}</strong></span>
          <span>Pending: <strong style={{color:purchasePending(current)>0?'#b45309':'#15803d'}}>{money(purchasePending(current))}</strong></span>
          <span>Rate per {current.unit}: <strong>{money(current.rate)}</strong></span>
        </div>
        <div style={{display:'flex',gap:8,alignItems:'center'}}>
          {current.billFile&&<button type="button" className="outline mini-action" onClick={()=>setPreviewAttachment({name:current.billFileName||`${current.number}-bill`,dataUrl:current.billFile!})}>View Bill</button>}
          <button type="button" className="outline mini-action" onClick={()=>{setEditRate(true);setRate(current.rate);setReason('');setError('')}}>Edit Rate</button>
        </div>
      </div>
      {editRate&&<section className="job-stage-setup" style={{margin:0}}>
        <div className="form-grid">
          <label>Rate per {current.unit}<input type="number" min="0.01" step="0.01" value={rate} onChange={event=>setRate(Number(event.target.value))}/></label>
          <label>Correction reason<input value={reason} onChange={event=>setReason(event.target.value)}/></label>
          <label>Corrected total<div className="readonly-field">{money(rate*current.quantity)}</div></label>
        </div>
        <div className="form-actions">
          <button type="button" className="outline" onClick={()=>setEditRate(false)}>Cancel Rate Edit</button>
          <button type="button" className="primary" onClick={()=>{try{commerce!.correctPurchaseRate(current.id,rate,reason);setEditRate(false);setError('')}catch(cause){setError((cause as Error).message)}}}>Save Rate</button>
        </div>
      </section>}
      {error&&!payment&&<p role="alert" className="stock-form-error" style={{margin:0}}>{error}</p>}
      <div className="purchase-modal-tables" style={{display:'grid',gap:14}}>
        {!!current.rateChanges?.length&&<Table title="Rate corrections" copy="Previous and corrected purchase rates." headers={['DATE','PREVIOUS RATE','NEW RATE','REASON']} rows={current.rateChanges.map(row=>[displayDate(row.at.slice(0,10)),money(row.before),money(row.after),row.reason])} paged/>}
        <Table title="Purchase payments" copy="Each payment is recorded once in Expenses." headers={['DATE','AMOUNT','MODE','EXPENSE']} rows={current.payments.map(row=>[displayDate(row.date),money(row.amount),row.mode,expenseNumbers.get(row.expenseId||`PEXP-${row.id}`)||'—'])} actions={cells=>{const payRow=current.payments.find(p=>displayDate(p.date)===cells[0]&&money(p.amount)===cells[1]&&(expenseNumbers.get(p.expenseId||`PEXP-${p.id}`)||'—')===cells[3]);return payRow?.proofFile?<button type="button" className="outline mini-action" onClick={()=>setPreviewAttachment({name:payRow.proofFileName||`payment-${payRow.date}`,dataUrl:payRow.proofFile!})}>View Proof</button>:null;}} paged sortable/>
      </div>
      {!payment&&purchasePending(current)>0&&<div style={{display:'flex',justifyContent:'flex-end'}}><button type="button" className="primary" onClick={()=>setPayment({id:crypto.randomUUID(),date:new Date().toISOString().slice(0,10),amount:0,mode:'Cash'})}>Pay Vendor</button></div>}
      {payment&&<div style={{borderTop:'1px solid #e2e8f0',paddingTop:14}}>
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
  </section>;
}
