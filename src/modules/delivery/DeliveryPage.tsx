import { QuickSales } from '../../shared/CommerceViews';
import { useCommerce } from '../../shared/CommerceContext';
import type { School } from '../../shared/types';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Eye, MessageSquare, Pencil, Plus, Printer, Save, Trash2, Truck } from 'lucide-react';
import type { CompanySettings } from '../settings/SettingsPage';
import type { DeliveryChallan } from '../../shared/types';
import { CompanyPrintHeader, PrintPreview, Stats, Table } from '../../shared/ui';
import { displayDate } from '../../shared/dateDisplay';
import { useStoredState } from '../../shared/utils';
import { sendSmsViaGateway, formatStockOutSms, type SmsLanguage } from '../../shared/sms';
import { SmsComposerModal, type SmsDraft } from '../../shared/SmsComposerModal';
import { matchesActiveUnit, resolvedActiveUnit, useGarmentUnit } from '../../shared/GarmentUnitContext';

const today=()=>new Date().toISOString().slice(0,10);
const nextChallanNo=(challans:DeliveryChallan[])=>{
  const highest=challans.reduce((max,c)=>{const m=/^DC-(\d+)$/i.exec(c.challanNo||'');return m?Math.max(max,Number(m[1])):max;},0);
  return `DC-${String(highest+1).padStart(6,'0')}`;
};
const emptyChallan=(customers:string[][],challans:DeliveryChallan[]=[]):DeliveryChallan=>{const first=customers.find(c=>(c[5]||'Active')==='Active')||customers[0];return {challanNo:nextChallanNo(challans),date:today(),customer:first?.[1]||'',phone:first?.[3]||'',address:first?.[4]||'',gst:'',vehicle:'',driver:'',deliveryMode:'By vehicle',product:'',qty:0,unit:'PCS',remarks:'',status:'Ready'}};

function ChallanDocument({challan,company}:{challan:DeliveryChallan;company:CompanySettings}){
  return <div className="tax-doc"><CompanyPrintHeader company={company}/><h1>DELIVERY CHALLAN</h1><div className="doc-meta"><div><b>Challan Number</b><span>{challan.challanNo||'-'}</span></div><div><b>Date</b><span>{displayDate(challan.date)}</span></div><div><b>Status</b><span>{challan.status}</span></div><div><b>Delivery Mode</b><span>{challan.deliveryMode}</span></div></div><div className="doc-parties single"><div><h3>Delivery details</h3><p><b>Customer:</b> {challan.customer}</p><p><b>Phone:</b> {challan.phone}</p><p><b>Address:</b> {challan.address}</p><p><b>GSTIN:</b> {challan.gst}</p><p><b>Vehicle:</b> {challan.vehicle||'-'}</p><p><b>Driver:</b> {challan.driver||'-'}</p></div></div><table className="doc-table"><thead><tr><th>Product</th><th>Quantity</th><th>Unit</th><th>Remarks</th></tr></thead><tbody><tr><td>{challan.product||'-'}</td><td>{challan.qty}</td><td>{challan.unit}</td><td>{challan.remarks||'-'}</td></tr></tbody></table><div className="doc-footer"><div><b>Receiver acknowledgement</b><p>Name, signature and date</p></div><div><h3>For, {company.name}</h3><span>Authorized Signatory</span></div></div></div>;
}

export function DeliveryPage({company,customers,schools=[],onNavigate}:{company:CompanySettings;customers:string[][];schools?:School[];onNavigate?:(page:string,params?:Record<string,unknown>)=>void}){
  const commerce=useCommerce();
  const { multiUnit, activeUnit } = useGarmentUnit();
  const unitTag=resolvedActiveUnit(activeUnit,multiUnit);
  const [tab,setTab]=useState<'dispatch'|'challans'|'create'>(commerce?'dispatch':'challans');
  const [challans,setChallans]=useStoredState<DeliveryChallan[]>('garment-delivery-challans',[]);
  const unitChallans=challans.filter(c=>matchesActiveUnit(c.garmentUnit,activeUnit,multiUnit));
  const unitCustomers=customers.filter(c=>matchesActiveUnit(c[6],activeUnit,multiUnit));
  const unitSchools=schools.filter(s=>matchesActiveUnit(s.garmentUnit,activeUnit,multiUnit));
  const [form,setForm]=useState<DeliveryChallan>(()=>emptyChallan(unitCustomers,challans));
  const [originalNo,setOriginalNo]=useState<string|null>(null);
  const [preview,setPreview]=useState<DeliveryChallan|null>(null);
  const [confirmDeleteChallan,setConfirmDeleteChallan]=useState<DeliveryChallan|null>(null);
  const [message,setMessage]=useState('');
  const [smsLang,setSmsLang]=useState<SmsLanguage>('english');
  const [smsDraft,setSmsDraft]=useState<(SmsDraft&{referenceId:string})|null>(null);
  const [smsSending,setSmsSending]=useState(false);

  const pickCustomer=(id:string)=>{const customer=customers.find(item=>item[0]===id);if(customer)setForm(current=>({...current,customer:customer[1],phone:customer[3],address:customer[4]}))};
  const activeCustomers=unitCustomers.filter(c=>(c[5]||'Active')==='Active');
  const challanCustomerOptions=(()=>{const list=[...activeCustomers];if(form.customer&&!list.some(c=>c[1]===form.customer)){const c=customers.find(x=>x[1]===form.customer);if(c)list.push(c)}return list.map(customer=><option key={customer[0]} value={customer[0]}>{customer[1]}</option>)})();

  const reviewChallanSms=(c:DeliveryChallan,lang:SmsLanguage=smsLang)=>{
    if(!c.phone||c.phone==='-'){
      const phoneInput=window.prompt(`Enter mobile number for ${c.customer}:`,'9876543210');
      if(!phoneInput)return;
      c.phone=phoneInput;
    }
    const text=formatStockOutSms({
      partyName:c.customer,
      date:c.date,
      garment:c.product,
      size:c.unit,
      count:c.qty,
      challanNo:c.challanNo,
      companyName:company.name||'Your Business',
      language:lang
    });
    setSmsDraft({title:'Delivery Alert',recipientName:c.customer,recipientPhone:c.phone,message:text,referenceId:c.challanNo});
  };
  const confirmChallanSms=async()=>{
    if(!smsDraft)return;setSmsSending(true);
    const res=await sendSmsViaGateway({...smsDraft,referenceType:'delivery_challan'});setSmsSending(false);
    if(res.ok){setMessage(`Delivery SMS queued for ${smsDraft.recipientName} via TeliGateway.`);setSmsDraft(null)}else setMessage(`Failed to send SMS: ${res.message}`);
  };

  const saveChallan=async()=>{
    const number=form.challanNo.trim();
    if(!number||!form.customer.trim()||!form.product.trim()||form.qty<=0){setMessage('Challan number, customer, product and quantity are required.');return}
    if(challans.some(challan=>challan.challanNo===number&&challan.challanNo!==originalNo)){setMessage('Challan number already exists.');return}
    const saved={...form,challanNo:number,...(unitTag&&!form.garmentUnit?{garmentUnit:unitTag}:{})};
    const nextList=[saved,...challans.filter(challan=>challan.challanNo!==originalNo&&challan.challanNo!==number)];
    setChallans(nextList);
    setForm(emptyChallan(unitCustomers,nextList));
    setOriginalNo(null);
    setMessage(`Delivery challan ${number} saved.`);
    if(saved.phone){
      reviewChallanSms(saved,smsLang);
    }
    setTab('challans');
  };

  const editChallan=(challan:DeliveryChallan)=>{setForm(challan);setOriginalNo(challan.challanNo);setTab('create')};
  const deleteChallan=(challan:DeliveryChallan)=>setConfirmDeleteChallan(challan);
  const confirmDeleteChallanFn=()=>{if(!confirmDeleteChallan)return;setChallans(current=>current.filter(item=>item.challanNo!==confirmDeleteChallan.challanNo));setMessage(`Delivery challan ${confirmDeleteChallan.challanNo} deleted.`);setConfirmDeleteChallan(null);};
  const rows=unitChallans.map(challan=>[challan.challanNo,challan.date,challan.customer,challan.product,`${challan.qty} ${challan.unit}`,challan.vehicle||'-',challan.status]);

  return <section className="content delivery-page">
    {message&&<div className="toast"><span className="toast-dot"/>{message}</div>}
    <div className="measurement-tabs wage-tabs">{commerce&&<button className={tab==='dispatch'?'active':''} onClick={()=>setTab('dispatch')}>Dispatch Bills</button>}
      <button className={tab==='challans'?'active':''} onClick={()=>setTab('challans')}><Truck size={16}/><span>Manual Challans<small>{unitChallans.length} records</small></span></button>
      <button className={tab==='create'?'active':''} onClick={()=>{setForm(emptyChallan(unitCustomers,challans));setOriginalNo(null);setTab('create')}}><Plus size={16}/><span>Create Challan<small>complete dispatch details</small></span></button>
    </div>
    {commerce&&tab!=='dispatch'&&<p className="commerce-note">Manual challans are delivery paperwork only. Use Dispatch Bills for stock-linked delivery; a manual challan does not create an invoice or deduct stock.</p>}
    {tab==='dispatch'&&commerce&&<QuickSales company={company} schools={unitSchools} customers={unitCustomers} deliveryOnly onExistingInvoice={()=>onNavigate?.('Billing & Payments',{tab:'quick'})}/>}{tab==='challans'&&<>
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:12,flexWrap:'wrap',gap:8}}>
        <Stats values={[[ 'Challans',String(unitChallans.length),'dispatch records'],['Ready',String(unitChallans.filter(item=>item.status==='Ready').length),'to deliver'],['Delivered',String(unitChallans.filter(item=>item.status==='Delivered').length),'completed'],['Cancelled',String(unitChallans.filter(item=>item.status==='Cancelled').length),'cancelled' ]]}/>
        <div style={{display:'flex',alignItems:'center',gap:6,background:'#fff',padding:'6px 12px',borderRadius:8,border:'1px solid #cbd5e1'}}>
          <span style={{fontSize:12,fontWeight:700,color:'#475569'}}>SMS Language:</span>
          <select value={smsLang} onChange={e=>setSmsLang(e.target.value as SmsLanguage)} style={{padding:'4px 8px',fontSize:12,borderRadius:6,border:'1px solid #cbd5e1'}}>
            <option value="english">English</option>
            <option value="kannada">ಕನ್ನಡ (Kannada)</option>
            <option value="both">Kannada + English</option><option value="hindi">हिन्दी (Hindi)</option><option value="hindi_english">Hindi + English</option>
          </select>
        </div>
      </div>
      <Table title="Delivery challan list" copy="Complete dispatch and transport information" headers={['CHALLAN','DATE','CUSTOMER','PRODUCT','QTY','VEHICLE','STATUS']} rows={rows} actions={row=>{const challan=challans.find(item=>item.challanNo===row[0])!;return <div className="table-actions"><button className="outline mini-action" onClick={()=>setPreview(challan)} title="View / Print"><Eye size={14}/></button><button className="outline mini-action" style={{color:'#0b3f37'}} onClick={()=>reviewChallanSms(challan,smsLang)} title="Send SMS Delivery Alert"><MessageSquare size={14}/></button><button className="outline mini-action" onClick={()=>editChallan(challan)}><Pencil size={14}/></button><button className="outline mini-action danger" onClick={()=>deleteChallan(challan)}><Trash2 size={14}/></button></div>}}/>
    </>}
    {tab==='create'&&<article className="card measurement-form">
      <div className="form-title">
        <div>
          <h2>{originalNo?'Edit delivery challan':'Create delivery challan'}</h2>
          <p>Customer, transport and dispatch details are stored in SQLite.</p>
        </div>
        <div style={{display:'flex',gap:8,alignItems:'center'}}>
          <label style={{fontSize:12,fontWeight:700,color:'#475569'}}>SMS:</label>
          <select value={smsLang} onChange={e=>setSmsLang(e.target.value as SmsLanguage)} style={{padding:'4px 8px',fontSize:12,borderRadius:6,border:'1px solid #cbd5e1'}}>
            <option value="english">English</option>
            <option value="kannada">ಕನ್ನಡ (Kannada)</option>
            <option value="both">Kannada + English</option><option value="hindi">हिन्दी (Hindi)</option><option value="hindi_english">Hindi + English</option>
          </select>
          <button className="primary" onClick={()=>setPreview(form)}><Printer size={16}/> Preview</button>
        </div>
      </div>
      <div className="form-grid">
        <label>Challan No<input value={form.challanNo} onChange={e=>setForm({...form,challanNo:e.target.value})}/></label>
        <label>Date<input type="date" value={form.date} onChange={e=>setForm({...form,date:e.target.value})}/></label>
        <label>Status<select value={form.status} onChange={e=>setForm({...form,status:e.target.value as DeliveryChallan['status']})}><option>Ready</option><option>Delivered</option><option>Cancelled</option></select></label>
        <label>Customer<select value={customers.find(c=>c[1]===form.customer)?.[0]||''} onChange={e=>pickCustomer(e.target.value)}><option value="">Select customer</option>{challanCustomerOptions}</select></label>
        <label>Phone<input value={form.phone} onChange={e=>setForm({...form,phone:e.target.value})}/></label>
        <label>GSTIN<input value={form.gst} onChange={e=>setForm({...form,gst:e.target.value})}/></label>
        <label className="wide">Delivery Address<input value={form.address} onChange={e=>setForm({...form,address:e.target.value})}/></label>
        <label>Delivery Mode<input value={form.deliveryMode} onChange={e=>setForm({...form,deliveryMode:e.target.value})}/></label>
        <label>Vehicle No<input value={form.vehicle} onChange={e=>setForm({...form,vehicle:e.target.value})}/></label>
        <label>Driver<input value={form.driver} onChange={e=>setForm({...form,driver:e.target.value})}/></label>
        <label>Product<input value={form.product} onChange={e=>setForm({...form,product:e.target.value})}/></label>
        <label>Quantity<input type="number" min="0" value={form.qty} onChange={e=>setForm({...form,qty:Number(e.target.value)})}/></label>
        <label>Unit<input value={form.unit} onChange={e=>setForm({...form,unit:e.target.value})}/></label>
        <label className="wide">Remarks<input value={form.remarks} onChange={e=>setForm({...form,remarks:e.target.value})}/></label>
      </div>
      <div className="form-actions">
        <button className="primary" onClick={saveChallan}><Save size={16}/> Save challan & Send SMS</button>
      </div>
    </article>}
    {preview&&<PrintPreview doc={<ChallanDocument challan={preview} company={company}/>} onClose={()=>setPreview(null)} extra={<><button className="primary" style={{background:'#0b3f37',color:'#fff',display:'inline-flex',alignItems:'center',gap:6}} onClick={()=>reviewChallanSms(preview,smsLang)}><MessageSquare size={14}/> Send SMS Alert</button>{challans.some(item=>item.challanNo===preview.challanNo)?<button className="outline" onClick={()=>editChallan(preview)}><Pencil size={14}/> Edit</button>:undefined}</>}/>} 
    {smsDraft&&<SmsComposerModal draft={smsDraft} setDraft={draft=>setSmsDraft({...smsDraft,...draft})} onClose={()=>setSmsDraft(null)} onSend={confirmChallanSms} sending={smsSending} language={smsLang} onLanguageChange={lang=>{setSmsLang(lang);const c=challans.find(c=>c.challanNo===smsDraft.referenceId)||preview;if(c)reviewChallanSms(c,lang);}}/>}
    {confirmDeleteChallan&&createPortal(<div className="salary-modal-overlay" style={{zIndex:19000}}><div className="salary-modal confirm-dialog" role="dialog" aria-modal="true" aria-label="Delete delivery challan" onClick={e=>e.stopPropagation()}><div className="confirm-icon"><AlertTriangle size={22}/></div><h3>Delete delivery challan?</h3><p>This will permanently remove challan <strong>{confirmDeleteChallan.challanNo}</strong> for <strong>{confirmDeleteChallan.customer}</strong>.</p><div className="salary-modal-actions"><button type="button" className="outline" onClick={()=>setConfirmDeleteChallan(null)}>Cancel</button><button type="button" className="danger-btn" onClick={confirmDeleteChallanFn}><Trash2 size={14}/> Yes, delete challan</button></div></div></div>,document.body)}
  </section>;
}
