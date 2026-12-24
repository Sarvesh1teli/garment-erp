import { availableSchoolAdvances, cashPaymentAmount } from './schoolAdvances';
import { findGarmentPrice } from './garmentPricing';
import { schoolOrderKey, type SchoolDeliveryItem } from './schoolDelivery';
import { paymentBalanceHistory, paymentReceiptNumber } from './paymentReceipts';
import { currentFinancialYear, inFinancialYear } from './financialYear';
import { GarmentInvoiceSmsButton } from './GarmentInvoiceSmsButton';
import { createPortal } from 'react-dom';
import { displayDate } from './dateDisplay';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Printer, Save, Trash2 } from 'lucide-react';
import { useCommerce, useCommerceState } from './CommerceContext';
import { matchesActiveUnit, resolvedActiveUnit, useGarmentUnit } from './GarmentUnitContext';
import { readyBalances, stockKey, type ReadyBalance, type StockOwner, type RetailSale, type QuickSaleDraft } from './commerce';
import { useGarmentTypes } from './GarmentTypes';
import { garmentNamesForGender } from './garmentCatalog';
import { allocateCommonStock } from './commonStock';
import type { CompanySettings } from '../modules/settings/SettingsPage';
import type { InvoicePayment, ProductDetails, ReadyProduct, CustomerStock, GarmentPrice, School, SchoolStock, StockSale } from './types';
import { CompanyReceiptHeader, PrintPreview, SalaryPrintFooter, Stats, Table } from './ui';
import { money, useStoredState } from './utils';

const today=()=>new Date().toISOString().slice(0,10);
const ownerLabel=(owner:StockOwner)=>owner==='general'?'General Stock':owner==='school'?'School':'Customer';
export type DeliveryItem=SchoolDeliveryItem;
type Parties={schools:School[];customers:string[][]};
const blankStock=()=>({id:crypto.randomUUID(),gender:'Common',garment:'',size:'',colour:'',quantity:1});

export function ReadyGarmentInventory({schools,customers,onNavigate,onOpenRecords}:Parties&{onNavigate?:(page:string,params?:Record<string,unknown>)=>void;onOpenRecords?:()=>void}){
  const commerce=useCommerce()!;const catalog=useGarmentTypes();
  const { multiUnit, units, activeUnit } = useGarmentUnit();
  const [addGarmentUnit,setAddGarmentUnit]=useState(()=>resolvedActiveUnit(activeUnit,multiUnit)||units[0]||'');
  useEffect(()=>{setAddGarmentUnit(resolvedActiveUnit(activeUnit,multiUnit)||units[0]||'');},[activeUnit,multiUnit,units]);
  const [,setSchoolStock]=useCommerceState<SchoolStock[]>('garment-school-stock',[]);
  const [owner,setOwner]=useState<StockOwner|''>(''),[party,setParty]=useState(''),[garment,setGarment]=useState(''),[size,setSize]=useState(''),[colour,setColour]=useState('');
  const [showAdd,setShowAdd]=useState(false),[addOwner,setAddOwner]=useState<StockOwner>('general'),[addParty,setAddParty]=useState(''),[date,setDate]=useState(today()),[remarks,setRemarks]=useState('');
  const [lines,setLines]=useState(()=>[blankStock()]),[error,setError]=useState('');
  const [products,setProducts]=useStoredState<ReadyProduct[]>('garment-ready-products',[]);
  const [productId,setProductId]=useState('');
  const product=products.find(item=>item.id===productId);
  const [newProduct,setNewProduct]=useState<ReadyProduct|null>(null),[productError,setProductError]=useState('');
  const selectProduct=(item?:ReadyProduct)=>{setProductId(item?.id||'');if(item)setLines(current=>current.map(row=>({...row,gender:item.gender,garment:item.garment})));};
  const saveProduct=()=>{if(!newProduct)return;const item={...newProduct,name:newProduct.name.trim(),brand:newProduct.brand.trim()};if(!item.name||!garmentNamesForGender(catalog.records,item.gender).includes(item.garment)){setProductError('Enter a product name and select a garment type.');return;}if(products.some(row=>row.name.toLowerCase()===item.name.toLowerCase()&&(row.school||'')===(item.school||''))){setProductError('This product already exists. Select it from the product list.');return;}setProducts(current=>[...current,item]);selectProduct(item);setNewProduct(null);setProductError('');};
  const savedStockRows=useRef<typeof lines|null>(null);
  const [prices]=useStoredState<GarmentPrice[]>('garment-prices',[]);
  const [selectedKeys,setSelectedKeys]=useState<Set<string>>(new Set());
  const [savedReady,setSavedReady]=useState<ReadyBalance[]|null>(null);
  const [allocate,setAllocate]=useState<ReadyBalance|null>(null),[allocateSchool,setAllocateSchool]=useState(''),[allocateQty,setAllocateQty]=useState(1);
  const scopedSchool=useMemo(()=>commerce.schoolStock.filter(r=>matchesActiveUnit(r.garmentUnit,activeUnit,multiUnit)),[commerce.schoolStock,activeUnit,multiUnit]);
  const scopedCustomer=useMemo(()=>commerce.customerStock.filter(r=>matchesActiveUnit(r.garmentUnit,activeUnit,multiUnit)),[commerce.customerStock,activeUnit,multiUnit]);
  const scopedSales=useMemo(()=>commerce.sales.filter(s=>{const inv=commerce.invoices.find(i=>i.invoiceNo===s.invoiceNo);return matchesActiveUnit(inv?.garmentUnit,activeUnit,multiUnit);}),[commerce.sales,commerce.invoices,activeUnit,multiUnit]);
  const balance=useMemo(()=>readyBalances(scopedSchool,scopedCustomer,scopedSales),[scopedSchool,scopedCustomer,scopedSales]);
  const ownerScoped=balance.filter(row=>!owner||row.owner===owner);
  const partyScoped=ownerScoped.filter(row=>!party||row.party===party);
  const garmentScoped=partyScoped.filter(row=>!garment||row.garment===garment);
  const sizeScoped=garmentScoped.filter(row=>!size||row.size===size);
  const filtered=sizeScoped.filter(row=>!colour||(colour==='__uncoloured__'?!row.colour:(row.colour||'').trim().toLowerCase()===colour));
  const partyOptions=Array.from(new Set(ownerScoped.map(row=>row.party).filter(Boolean))).sort();
  const garmentOptions=Array.from(new Set(partyScoped.map(row=>row.garment).filter(Boolean))).sort();
  const sizeOptions=Array.from(new Set(garmentScoped.map(row=>row.size).filter(Boolean))).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true,sensitivity:'base'}));
  const colourOptions=Array.from(new Map(sizeScoped.filter(row=>row.colour).map(row=>[(row.colour||'').trim().toLowerCase(),(row.colour||'').trim()])).entries()).sort((a,b)=>a[1].localeCompare(b[1]));
  useEffect(()=>{if(party&&!partyOptions.includes(party))setParty('');},[party,partyOptions]);
  useEffect(()=>{if(garment&&!garmentOptions.includes(garment))setGarment('');},[garment,garmentOptions]);
  useEffect(()=>{if(size&&!sizeOptions.includes(size))setSize('');},[size,sizeOptions]);
  useEffect(()=>{if(colour&&colour!=='__uncoloured__'&&!colourOptions.some(([value])=>value===colour))setColour('');},[colour,colourOptions]);
  const update=(id:string,patch:Partial<ReturnType<typeof blankStock>>)=>setLines(current=>current.map(row=>row.id===id?{...row,...patch}:row));
  const sellStock=(rows:ReadyBalance[],all=false)=>{
    if(!rows.length)return;
    if(rows.some(row=>row.owner!==rows[0].owner||row.party!==rows[0].party)){setError('Select garments from the same school, customer or General Stock for one bill.');return;}
    onNavigate?.('Billing & Payments',{tab:'quick',saleOwner:rows[0].owner,saleParty:rows[0].party,saleItems:rows.map(row=>({productId:row.productId,productName:row.productName,brand:row.brand,garment:row.garment,size:row.size,gender:row.gender,colour:row.colour,quantity:all?row.available:1,rate:findGarmentPrice(prices,row.garment,row.size,row.gender)?.price||0})),fromInventory:true});
  };
  const saveStock=()=>{
    if(savedStockRows.current===lines)return;
    try{
      if(!date||!lines.length)throw Error('Select a date and add stock rows.');
      if(addOwner==='school'&&!schools.some(row=>row.name===addParty&&row.status==='Active'))throw Error('Select an active school.');
      if(addOwner==='customer'&&!customers.some(row=>row[1]===addParty&&(row[5]||'Active')==='Active'))throw Error('Select a customer.');
      lines.forEach((row,index)=>{if(!garmentNamesForGender(catalog.records,row.gender).includes(row.garment)||!row.size.trim()||!Number.isSafeInteger(row.quantity)||row.quantity<=0)throw Error(`Row ${index+1}: select a garment and enter size and whole quantity.`);});
      const unitTag=resolvedActiveUnit(activeUnit,multiUnit)||(multiUnit?addGarmentUnit:'');
      const school:SchoolStock[]=addOwner==='customer'?[]:lines.map(row=>({id:`RST-${crypto.randomUUID()}`,date,school:addOwner==='general'?'':addParty,className:'General',gender:row.gender,garment:row.garment,size:row.size.trim(),colour:(row.colour||'').trim(),productId:product?.id,productName:product?.name,brand:product?.brand,count:row.quantity,remarks:remarks.trim()||'-',...(unitTag?{garmentUnit:unitTag}:{})}));
      const customer:CustomerStock[]=addOwner==='customer'?lines.map(row=>({id:`CST-${crypto.randomUUID()}`,date,customer:addParty,gender:row.gender,garment:row.garment,size:row.size.trim(),colour:(row.colour||'').trim(),productId:product?.id,productName:product?.name,brand:product?.brand,count:row.quantity,remarks:remarks.trim()||'-',...(unitTag?{garmentUnit:unitTag}:{})})) :[];
      commerce.addStock(school,customer);setSavedReady(readyBalances(school,customer,[]));savedStockRows.current=lines;setShowAdd(false);setLines([blankStock()]);setProductId('');setRemarks('');setError('');
    }catch(cause){setError(cause instanceof Error?cause.message:'Unable to add stock.');}
  };
  const allocateStock=()=>{
    try{
      if(!allocate||!schools.some(row=>row.name===allocateSchool&&row.status==='Active')||!Number.isSafeInteger(allocateQty)||allocateQty<=0)throw Error('Select a school and whole quantity.');
      const currentBalance=readyBalances(commerce.schoolStock,commerce.customerStock,commerce.sales).find(row=>row.key===allocate.key);
      if(!currentBalance||allocateQty>currentBalance.available)throw Error('Insufficient available stock. Reserved and sold pieces cannot be allocated.');
      let remaining=allocateQty;const requests:{sourceId:string;count:number}[]=[];
      // Leave enough physical receipts in General Stock to cover all existing sales/reservations.
      const receipts=commerce.schoolStock.filter(row=>!row.school&&(row.productId||'')===(allocate.productId||'')&&row.gender===allocate.gender&&row.garment===allocate.garment&&row.size===allocate.size&&(row.colour||'').trim().toLowerCase()===(allocate.colour||'').trim().toLowerCase());
      for(const row of receipts){const count=Math.min(remaining,row.count);if(count>0){requests.push({sourceId:row.id,count});remaining-=count;}if(!remaining)break;}
      setSchoolStock(current=>allocateCommonStock(current,requests,{school:allocateSchool,date:today(),className:'General',remarks:'Allocated from General Stock'},crypto.randomUUID()));setAllocate(null);setError('');
    }catch(cause){setError(cause instanceof Error?cause.message:'Unable to allocate stock.');}
  };
  return <>
    {savedReady&&<div className="stock-modal-overlay commerce-modal"><article className="card measurement-form entry-modal invoice-result-dialog" role="dialog" aria-modal="true" aria-label="Ready stock saved"><h2>Stock added</h2><p>{savedReady.reduce((sum,row)=>sum+row.available,0)} pieces added to {savedReady[0]?.owner==='general'?'General Stock':savedReady[0]?.party}.</p><div className="invoice-result-actions"><button className="outline" onClick={()=>setSavedReady(null)}>View Stock</button>{onNavigate&&<button className="primary" onClick={()=>sellStock(savedReady,true)}>Sell / Bill Now</button>}</div></article></div>}
    {error&&!showAdd&&!allocate&&<p className="stock-form-error" role="alert">{error}</p>}
    {selectedKeys.size>0&&<div className="stock-sale-selection"><span>{selectedKeys.size} garment variants selected</span><button className="primary" onClick={()=>sellStock(balance.filter(row=>selectedKeys.has(row.key)&&row.available>0))}>Sell / Bill Selected</button><button className="outline" onClick={()=>setSelectedKeys(new Set())}>Clear Selection</button></div>}
    <div className="filterbar commerce-filters"><label>Stock for<select value={owner} onChange={event=>{setOwner(event.target.value as typeof owner);setParty('');setGarment('');setSize('');setColour('');}}><option value="">All</option><option value="general">General Stock</option><option value="school">School</option><option value="customer">Customer</option></select></label><label>School / Customer<select value={party} onChange={event=>{setParty(event.target.value);setGarment('');setSize('');setColour('');}}><option value="">All</option>{partyOptions.map(name=><option key={name}>{name}</option>)}</select></label><label>Garment<select value={garment} onChange={event=>{setGarment(event.target.value);setSize('');setColour('');}}><option value="">All garments</option>{garmentOptions.map(name=><option key={name}>{name}</option>)}</select></label><label>Size<select value={size} onChange={event=>{setSize(event.target.value);setColour('');}}><option value="">All sizes</option>{sizeOptions.map(value=><option key={value}>{value}</option>)}</select></label><label>Colour<select value={colour} onChange={event=>setColour(event.target.value)}><option value="">All colours</option>{colourOptions.map(([value,label])=><option key={value} value={value}>{label}</option>)}<option value="__uncoloured__">Not specified</option></select></label><button className="outline" onClick={()=>{setOwner('');setParty('');setGarment('');setSize('');setColour('');}}>Clear Filters</button></div>
    <Stats values={[["On Hand",String(filtered.reduce((sum,row)=>sum+row.physical,0)),"physically in stock"],["Reserved",String(filtered.reduce((sum,row)=>sum+row.reserved,0)),"awaiting delivery"],["Available",String(filtered.reduce((sum,row)=>sum+row.available,0)),"available to sell or allocate"]]}/>
    <Table paged sortable defaultPageSize={10} title="Ready Garments" copy="Select available garments to sell now, or allocate General Stock to a school without billing." headers={['#','STOCK FOR','NAME','GENDER','GARMENT','PRODUCT / BRAND','SIZE','COLOUR','ON HAND','RESERVED','AVAILABLE']} rows={filtered.map((row,index)=>[String(index+1),ownerLabel(row.owner),row.party||'—',row.gender,row.garment,[row.productName,row.brand].filter(Boolean).join(' / ')||'—',row.size,row.colour||'—',String(row.physical),String(row.reserved),String(row.available)])} action={<div className="table-actions">{onOpenRecords&&<button className="outline" onClick={onOpenRecords}>Stock Records</button>}<button className="primary" onClick={()=>{setError('');setShowAdd(true);}}><Plus size={15}/> Add Stock</button>{onNavigate&&<button type="button" className="stock-sell-action" onClick={()=>{const picked=selectedKeys.size>0?balance.filter(row=>selectedKeys.has(row.key)&&row.available>0):filtered.filter(row=>row.available>0).slice(0,1);if(picked.length)sellStock(picked);else onNavigate('Billing & Payments',{tab:'quick'});}}>Sell / Bill (Out)</button>}</div>} actions={row=>{const stock=filtered[Number(row[0])-1];return stock&&stock.available>0?<div className="stock-row-actions">{onNavigate&&<><input type="checkbox" aria-label={`Select ${stock.garment} ${stock.size} ${stock.colour||''} for billing`} checked={selectedKeys.has(stock.key)} onChange={event=>{const first=balance.find(row=>selectedKeys.has(row.key));if(event.target.checked&&first&&(first.owner!==stock.owner||first.party!==stock.party)){setError('Use one stock owner per bill. Clear the selection to switch.');return;}setError('');setSelectedKeys(current=>{const next=new Set(current);if(event.target.checked)next.add(stock.key);else next.delete(stock.key);return next;});}}/><button className="stock-sell-action" onClick={()=>sellStock([stock])}>Sell / Bill</button></>}{stock.owner==='general'&&<button className="stock-allocate-action" title="Allocate available stock to a school" onClick={()=>{setAllocate(stock);setAllocateQty(1);setAllocateSchool('');setError('');}}>↗ Allocate</button>}</div>:null;}}/>
    {showAdd&&<div className="stock-modal-overlay commerce-modal"><article className="card measurement-form entry-modal" role="dialog" aria-modal="true" aria-label="Add ready garments"><div className="form-title"><div><h2>Add Ready Garments</h2><p>One entry form for General Stock, schools and customers.</p></div></div><div className="form-grid"><label>Date<input type="date" value={date} onChange={event=>setDate(event.target.value)}/></label>{multiUnit&&!activeUnit&&<label>Garment Unit<select value={addGarmentUnit} onChange={e=>setAddGarmentUnit(e.target.value)}><option value="">Common / Shared</option>{units.map(u=><option key={u} value={u}>{u}</option>)}</select></label>}<label>Stock for<select value={addOwner} onChange={event=>{setAddOwner(event.target.value as StockOwner);setAddParty('');}}><option value="general">General Stock</option><option value="school">School</option><option value="customer">Customer</option></select></label>{addOwner!=='general'&&<label>{addOwner==='school'?'School':'Customer'}<select value={addParty} onChange={event=>setAddParty(event.target.value)}><option value="">Select</option>{addOwner==='school'?schools.filter(row=>row.status==='Active').map(row=><option key={row.id}>{row.name}</option>):customers.filter(row=>(row[5]||'Active')==='Active').map(row=><option key={row[0]}>{row[1]}</option>)}</select></label>}<label>Remarks<input value={remarks} onChange={event=>setRemarks(event.target.value)}/></label></div>
      <div className="stock-product-selector"><label>Product (optional)<select value={productId} onChange={event=>selectProduct(products.find(item=>item.id===event.target.value))}><option value="">No product — use garment details below</option>{products.filter(item=>!item.school||addOwner!=='school'||!addParty||item.school===addParty||item.id===productId).map(item=><option key={item.id} value={item.id}>{item.name}{item.brand?` / ${item.brand}`:''}{item.school?` · ${item.school}`:''}</option>)}</select></label><button type="button" className="outline" onClick={()=>{setProductError('');setNewProduct({id:crypto.randomUUID(),name:'',garment:'',gender:'Common',brand:'',school:addOwner==='school'?addParty:''});}}>+ New Product</button>{product&&<small>{product.garment} · {product.gender}{product.brand?` · ${product.brand}`:''}</small>}</div>
      <fieldset className="bulk-order-lines"><legend>Garments and quantities</legend>{lines.map(row=><div className="bulk-order-line ready-stock-entry-line" key={row.id}><label>Gender<select disabled={Boolean(product)} value={row.gender} onChange={event=>{const gender=event.target.value;update(row.id,{gender,garment:garmentNamesForGender(catalog.records,gender).includes(row.garment)?row.garment:''});}}><option>Common</option><option>Boys</option><option>Girls</option></select></label><label>Garment<select disabled={Boolean(product)} value={row.garment} onChange={event=>update(row.id,{garment:event.target.value})}><option value="">Select garment</option>{garmentNamesForGender(catalog.records,row.gender).map(name=><option key={name}>{name}</option>)}</select></label><label>Size<input list={`ready-size-${row.id}`} value={row.size} onChange={event=>update(row.id,{size:event.target.value})}/><datalist id={`ready-size-${row.id}`}>{(catalog.records.find(item=>item.name===row.garment)?.sizes||[]).map(size=><option key={size} value={size}/>)}</datalist></label><label>Colour (optional)<input value={row.colour} placeholder="e.g. Navy Blue" onChange={event=>update(row.id,{colour:event.target.value})}/></label><label>Quantity<input type="number" min="1" step="1" value={row.quantity||''} onChange={event=>update(row.id,{quantity:Number(event.target.value)})}/></label><button type="button" className="work-type-remove-row" disabled={lines.length===1} onClick={()=>setLines(current=>current.filter(item=>item.id!==row.id))}><Trash2 size={14}/></button></div>)}<button type="button" className="outline work-type-add-row" onClick={()=>{const previous=lines.at(-1)!;setLines(current=>[...current,{...blankStock(),gender:previous.gender,garment:previous.garment,colour:previous.colour}]);}}>+ Add Row</button></fieldset>{error&&<p className="stock-form-error" role="alert">{error}</p>}<div className="form-actions"><button className="outline" onClick={()=>setShowAdd(false)}>Cancel</button><button className="primary" onClick={saveStock}><Save size={15}/> Save Stock</button></div></article></div>}
    {newProduct&&<div className="stock-modal-overlay commerce-modal product-create-overlay"><article className="card measurement-form entry-modal" role="dialog" aria-modal="true" aria-label="New product"><h2>New Product</h2><div className="form-grid"><label>Product name<input value={newProduct.name} onChange={event=>setNewProduct({...newProduct,name:event.target.value})}/></label><label>Gender<select value={newProduct.gender} onChange={event=>setNewProduct({...newProduct,gender:event.target.value,garment:''})}><option>Common</option><option>Boys</option><option>Girls</option></select></label><label>Garment type<select value={newProduct.garment} onChange={event=>setNewProduct({...newProduct,garment:event.target.value})}><option value="">Select garment</option>{garmentNamesForGender(catalog.records,newProduct.gender).map(name=><option key={name}>{name}</option>)}</select></label><label>Brand (optional)<input value={newProduct.brand} onChange={event=>setNewProduct({...newProduct,brand:event.target.value})}/></label><label>School association (optional)<select value={newProduct.school||''} onChange={event=>setNewProduct({...newProduct,school:event.target.value})}><option value="">Common / Any school</option>{schools.filter(item=>item.status==='Active').map(item=><option key={item.id}>{item.name}</option>)}</select></label></div>{productError&&<p role="alert" className="stock-form-error">{productError}</p>}<div className="form-actions"><button className="outline" onClick={()=>setNewProduct(null)}>Cancel</button><button className="primary" onClick={saveProduct}>Save Product</button></div></article></div>}
    {allocate&&<div className="stock-modal-overlay commerce-modal"><article className="card measurement-form entry-modal" role="dialog" aria-modal="true" aria-label="Allocate General Stock"><h2>Allocate {allocate.productName||allocate.garment} / {allocate.size}{allocate.colour?` / ${allocate.colour}`:''}</h2><p>{allocate.brand?`Brand: ${allocate.brand}. `:''}{allocate.available} available in General Stock. No bill or sale is created.</p><div className="form-grid"><label>School<select value={allocateSchool} onChange={event=>setAllocateSchool(event.target.value)}><option value="">Select school</option>{schools.filter(row=>row.status==='Active').map(row=><option key={row.id}>{row.name}</option>)}</select></label><label>Quantity<input type="number" min="1" step="1" max={allocate.available} value={allocateQty} onChange={event=>setAllocateQty(Number(event.target.value))}/></label></div>{error&&<p role="alert" className="stock-form-error">{error}</p>}<div className="form-actions"><button className="outline" onClick={()=>setAllocate(null)}>Cancel</button><button className="primary" onClick={allocateStock}>Allocate</button></div></article></div>}
  </>;
}

export function StockMovementHistory({onNavigate}:{onNavigate?:(page:string,params?:Record<string,unknown>)=>void}={}){
 const commerce=useCommerce()!;
 const { multiUnit, activeUnit } = useGarmentUnit();
 const [kind,setKind]=useState(''),[from,setFrom]=useState(''),[to,setTo]=useState(''),[owner,setOwner]=useState(''),[party,setParty]=useState(''),[garment,setGarment]=useState('');
 const [selected,setSelected]=useState<StockSale|null>(null);
 const ownerOf=(row:StockSale)=>row.type==='Customer'?'customer':row.party?'school':'general';
 const unitSales=commerce.sales.filter(row=>{const inv=commerce.invoices.find(i=>i.invoiceNo===row.invoiceNo);return matchesActiveUnit(row.garmentUnit||inv?.garmentUnit,activeUnit,multiUnit);});
 const matches=unitSales.filter(row=>(!kind||(kind==='reserved'?row.fulfilment==='reserved':kind==='return'?row.count<0:row.fulfilment!=='reserved'&&row.count>=0))&&(!from||row.date>=from)&&(!to||row.date<=to)&&(!owner||ownerOf(row)===owner)&&(!party||row.party===party)&&(!garment||(row.items?.length?row.items.some(item=>item.garment===garment):row.garment===garment)));
 const rows=matches.map((row,index)=>[String(index+1),row.invoiceNo||'—',row.date,row.fulfilment==='reserved'?'Reservation':row.count<0?'Return':'Stock Out',ownerLabel(ownerOf(row)),row.party||'Walk-in / General Stock',row.garment,row.size,String(row.count),money(row.total)]);
 const invoice=selected?commerce.invoices.find(row=>row.invoiceNo===selected.invoiceNo):undefined;
 const paid=invoice?commerce.payments.filter(row=>row.invoiceNo===invoice.invoiceNo).reduce((sum,row)=>sum+row.amount+(row.discount||0),0):0;
 const details=selected?.items?.length?selected.items:selected?[{garment:selected.garment,size:selected.size,gender:selected.gender,colour:selected.colour,qty:selected.count,rate:selected.rate,amount:selected.total}]:[];
 const choose=(row:string[])=>setSelected(matches[Number(row[0])-1]);
 return <><div className="filterbar movement-history-filters"><label>Movement<select value={kind} onChange={event=>setKind(event.target.value)}><option value="">All movements</option><option value="reserved">Reservations</option><option value="out">Stock Out</option><option value="return">Returns</option></select></label><label>From date<input type="date" max={to||undefined} value={from} onChange={event=>setFrom(event.target.value)}/></label><label>To date<input type="date" min={from||undefined} value={to} onChange={event=>setTo(event.target.value)}/></label><label>Stock type<select value={owner} onChange={event=>{setOwner(event.target.value);setParty('');}}><option value="">All stock types</option><option value="general">General Stock</option><option value="school">School</option><option value="customer">Customer</option></select></label><label>School / Customer<select value={party} onChange={event=>setParty(event.target.value)}><option value="">All</option>{Array.from(new Set(unitSales.filter(row=>!owner||ownerOf(row)===owner).map(row=>row.party).filter(Boolean))).sort().map(name=><option key={name}>{name}</option>)}</select></label><label>Garment<select value={garment} onChange={event=>setGarment(event.target.value)}><option value="">All garments</option>{Array.from(new Set(unitSales.flatMap(row=>row.items?.length?row.items.map(item=>item.garment):[row.garment]))).sort().map(name=><option key={name}>{name}</option>)}</select></label><button className="outline" onClick={()=>{setKind('');setFrom('');setTo('');setOwner('');setParty('');setGarment('');}}>Clear Filters</button></div>
 <Table paged sortable defaultPageSize={10} title="Ready garment movements" copy="Select a row to view its garments, bill and payment details. Reservations have not left physical stock." headers={['#','BILL','DATE','MOVEMENT','STOCK TYPE','SCHOOL / CUSTOMER','GARMENTS','SIZE','QTY','VALUE']} rows={rows} onRowClick={choose} actions={row=><button className="outline mini-action" onClick={()=>choose(row)}>Details</button>}/>
 {selected&&<div className="stock-modal-overlay commerce-modal"><article className="card measurement-form entry-modal" role="dialog" aria-modal="true" aria-label="Stock movement details"><h2>Stock movement details</h2><div className="movement-detail-meta"><span><b>Bill:</b> {selected.invoiceNo||'Not linked'}</span><span><b>Date:</b> {displayDate(selected.date)}</span><span><b>Stock for:</b> {ownerLabel(ownerOf(selected))} · {selected.party||'General Stock'}</span><span><b>Movement:</b> {selected.fulfilment==='reserved'?'Reservation':selected.count<0?'Return':'Stock Out'}</span></div><Table title="Garment details" copy={selected.remarks||'—'} headers={['GARMENT','GENDER','SIZE','COLOUR','QTY','RATE','AMOUNT']} rows={details.map(item=>[item.garment,item.gender||'—',item.size,item.colour||'—',String(item.qty),money(item.rate),money(item.amount)])}/>{invoice&&<Stats values={[["Bill total",money(invoice.totalAmount),invoice.status],["Paid / settled",money(paid),"recorded receipts and settlements"],["Pending",money(Math.max(0,invoice.totalAmount-paid)),"current invoice balance"]]}/>}<div className="form-actions">{invoice&&onNavigate&&<button className="primary" onClick={()=>onNavigate('Billing & Payments',{tab:'invoices',invoiceNo:invoice.invoiceNo})}>Open Invoice</button>}<button className="outline" onClick={()=>setSelected(null)}>Close</button></div></article></div>}
 </>;
}

export function QuickReceipt({sale,company}:{sale:RetailSale;company:CompanySettings}){
  const commerce=useCommerce();
  return <CommerceReceiptDocument sale={sale} company={company} payments={commerce?.payments||[]}/>;
}
export function CommerceReceiptDocument({sale,company,payments:allPayments,payment}:{sale:RetailSale;company:CompanySettings;payments:InvoicePayment[];payment?:InvoicePayment}){
  const invoice=sale.invoice;
  const fullHistory=paymentBalanceHistory(invoice,allPayments.length?allPayments:(payment?[payment]:[]));
  const historical=payment?fullHistory.find(row=>row.payment.id===payment.id):undefined;
  const historyRows=historical?fullHistory.slice(0,fullHistory.indexOf(historical)+1):fullHistory;
  const payments=historyRows.map(entry=>entry.payment);
  const paid=payments.reduce((sum,row)=>sum+row.amount,0);
  const waiver=payments.reduce((sum,row)=>sum+(row.discount||0),0);
  const pending=Math.max(0,Math.round((invoice.totalAmount-paid-waiver)*100)/100);
  const gross=invoice.grossAmount??sale.lines.reduce((sum,row)=>sum+row.quantity*row.rate,0);
  const tax=invoice.totalAmount-invoice.taxableAmount;
  const hasTax=tax>0||invoice.cgst>0||invoice.sgst>0;
  const status=sale.status==='dispatched'?'Delivered':sale.status==='reserved'?'Reserved for delivery':sale.status==='returned'?'Returned':'Cancelled';
  return <article className="quick-sale-receipt sale-invoice-sheet compact-receipt-sheet" style={{border:'1.5px solid #1e3a8a',borderRadius:8,overflow:'hidden',background:'#fff',padding:0}}>
    <div style={{padding:'10px 16px',borderBottom:'1.5px solid #1e3a8a'}}><CompanyReceiptHeader company={company}/></div>
    <h2 style={{margin:0,background:'#dbeafe',color:'#1e3a8a',textAlign:'center',fontSize:12.5,fontWeight:800,letterSpacing:'0.7px',padding:'6px 12px',borderBottom:'1px solid #93c5fd',textTransform:'uppercase'}}>{payment?'INVOICE PAYMENT RECEIPT':tax>0?'TAX INVOICE / SALE RECEIPT':'SALE RECEIPT'}</h2>
    <div className="receipt-detail-panels"><section><h3>Invoice details</h3><dl><dt>Receipt No.</dt><dd>{payment?paymentReceiptNumber(payment):invoice.invoiceNo}</dd><dt>Date</dt><dd>{displayDate(payment?.date||invoice.invoiceDate)}</dd>{payment&&<><dt>Invoice</dt><dd>{invoice.invoiceNo}</dd><dt>Mode</dt><dd>{payment.mode}</dd></>}<dt>{payment?'Invoice date':'Delivery'}</dt><dd>{payment?displayDate(invoice.invoiceDate):`${status}${sale.dispatchDate?` · ${displayDate(sale.dispatchDate)}`:''}`}</dd></dl></section><section><h3>Customer details</h3><dl><dt>Customer</dt><dd>{invoice.customer||'Walk-in Customer'}</dd><dt>Phone</dt><dd>{invoice.customerPhone||'—'}</dd>{invoice.customerAddress&&<><dt>Address</dt><dd>{invoice.customerAddress}</dd></>}{invoice.customerGst&&<><dt>GSTIN</dt><dd>{invoice.customerGst}</dd></>}</dl></section></div>
    <table className="receipt-items"><colgroup><col style={{width:'7%'}}/><col style={{width:'37%'}}/><col style={{width:'8%'}}/><col style={{width:'10%'}}/><col style={{width:'18%'}}/><col style={{width:'20%'}}/></colgroup><thead><tr><th>No.</th><th>Garment / Size</th><th>Qty</th><th>Unit</th><th>Rate</th><th>Amount</th></tr></thead><tbody>{sale.lines.map((row,index)=><tr key={index}><td>{index+1}</td><td>{row.productName||row.garment} / {row.size}<small>{row.brand?`${row.brand} · `:''}{row.gender}{row.colour?` · ${row.colour}`:''}</small></td><td>{row.quantity}</td><td>{invoice.unit||'PCS'}</td><td>{money(row.rate)}</td><td>{money(row.quantity*row.rate)}</td></tr>)}</tbody><tfoot><tr><th colSpan={2}>Total quantity</th><th>{sale.lines.reduce((sum,row)=>sum+row.quantity,0)}</th><td colSpan={2}></td><th>{money(gross)}</th></tr></tfoot></table>
    <div className="receipt-settlement"><section className="receipt-notes"><h3>Notes &amp; reference</h3>{payment&&<>{Boolean(payment.advanceAmount)&&<><p><b>Advance applied:</b> {money(payment.advanceAmount||0)} · <b>Received now:</b> {money(cashPaymentAmount(payment))}</p>{payment.advanceSources?.length?<p><b>Advance receipts:</b> {payment.advanceSources.map(source=>source.receipt).join(', ')}</p>:null}</>}{Boolean(payment.discount)&&<p><b>Discount this time:</b> {money(payment.discount||0)}</p>}{payment.reference&&<p><b>Reference:</b> {payment.reference}</p>}{payment.remarks&&payment.remarks!=='-'&&<p>{payment.remarks}</p>}</>}<p>{pending>0?'Partially paid / payment pending':'Fully settled'}</p><p>Thank you for your purchase.</p>{invoice.terms&&<p>{invoice.terms}</p>}{sale.returnDate&&<p>Credit note: CR-{invoice.invoiceNo} · {displayDate(sale.returnDate)}</p>}</section><dl className="receipt-amounts"><dt>Subtotal</dt><dd>{money(gross)}</dd>{Boolean(invoice.discount)&&<><dt>Bill discount</dt><dd>− {money(invoice.discount||0)}</dd></>}{hasTax&&<><dt>Taxable amount</dt><dd>{money(invoice.taxableAmount)}</dd>{invoice.cgst>0||invoice.sgst>0?<><dt>CGST ({invoice.cgst}%)</dt><dd>{money(invoice.taxableAmount*invoice.cgst/100)}</dd><dt>SGST ({invoice.sgst}%)</dt><dd>{money(invoice.taxableAmount*invoice.sgst/100)}</dd></>:<><dt>Tax</dt><dd>{money(tax)}</dd></>}</>}<dt className="receipt-final">Final bill</dt><dd className="receipt-final">{money(invoice.totalAmount)}</dd>{payment?<><dt>Previously paid:</dt><dd>{money(historical?.paidBefore||0)}</dd><dt className="receipt-paid-highlight">Paid this time:</dt><dd className="receipt-paid-highlight">{money(payment.amount)}</dd>{waiver!==0&&<><dt>Settlement discount</dt><dd>{money(waiver)}</dd></>}<dt className="receipt-balance">Balance after this payment:</dt><dd className="receipt-balance">{money(historical?.balanceAfter??pending)}</dd></>:<><dt className="receipt-paid-highlight">Paid</dt><dd className="receipt-paid-highlight">{money(paid)}</dd>{waiver!==0&&<><dt>Settlement discount</dt><dd>{money(waiver)}</dd></>}<dt className="receipt-balance">Pending balance</dt><dd className="receipt-balance">{money(pending)}</dd></>}</dl></div>
    {historyRows.length>0&&<div className="receipt-history-block"><h3>Payment history</h3><table className="receipt-history-table"><thead><tr><th>Date</th><th>Receipt No</th><th>Mode</th><th className="num">Paid</th><th className="num">Balance after payment</th></tr></thead><tbody>{historyRows.map(entry=>{const isCurrent=payment&&entry.payment.id===payment.id;return <tr key={entry.payment.id} className={isCurrent?'is-current':undefined}><td>{displayDate(entry.payment.date)}</td><td>{paymentReceiptNumber(entry.payment)}{isCurrent?' · Current':''}</td><td>{entry.payment.mode}</td><td className="num">{money(entry.payment.amount)}</td><td className="num">{money(entry.balanceAfter)}</td></tr>;})}</tbody></table><div className="receipt-totals-strip"><span>TOTAL PAID: {money(paid)}</span><span>BALANCE: {money(pending)}</span></div></div>}
    <div className="receipt-authorisation"><span>This is an electronically generated document.</span><span>For {company.name||'Garment'}<br/><strong>Authorized Signatory</strong></span></div><SalaryPrintFooter/>
  </article>;
}

type QuickLine={id:string;garment:string;stockKey:string;quantity:number;rate:number};
const blankSaleLine=():QuickLine=>({id:crypto.randomUUID(),garment:'',stockKey:'',quantity:1,rate:0});
function SaleActions({sale,onReceipt,onDeliver,onReturn,onSms}:{sale:RetailSale;onReceipt:()=>void;onDeliver:()=>void;onReturn:()=>void;onSms:()=>void}) {
  const [position,setPosition]=useState<{top:number;left:number}|null>(null);
  const trigger=useRef<HTMLButtonElement>(null),menu=useRef<HTMLDivElement>(null);
  useEffect(()=>{if(!position)return;const close=(event:Event)=>{if(event.target instanceof Node&&(trigger.current?.contains(event.target)||menu.current?.contains(event.target)))return;setPosition(null);};const key=(event:KeyboardEvent)=>{if(event.key==='Escape'){setPosition(null);trigger.current?.focus();}};document.addEventListener('pointerdown',close);window.addEventListener('scroll',close,true);window.addEventListener('resize',close);document.addEventListener('keydown',key);return()=>{document.removeEventListener('pointerdown',close);window.removeEventListener('scroll',close,true);window.removeEventListener('resize',close);document.removeEventListener('keydown',key);};},[position]);
  const run=(action:()=>void)=>{setPosition(null);action();};
  return <><button ref={trigger} className="outline mini-action" aria-haspopup="menu" aria-expanded={Boolean(position)} onClick={()=>{if(position){setPosition(null);return;}const rect=trigger.current!.getBoundingClientRect();setPosition({top:Math.max(8,Math.min(rect.bottom+4,window.innerHeight-150)),left:Math.max(8,rect.right-166)});}}>Actions ▾</button>{position&&createPortal(<div ref={menu} role="menu" className="dropdown-menu quick-sale-actions" style={position}><button role="menuitem" className="dropdown-item" onClick={()=>run(onSms)}>Send SMS</button><button role="menuitem" className="dropdown-item" onClick={()=>run(onReceipt)}><Printer size={14}/> Receipt</button>{sale.status==='reserved'&&<button role="menuitem" className="dropdown-item" onClick={()=>run(onDeliver)}>Deliver</button>}{(sale.status==='reserved'||sale.status==='dispatched')&&<button role="menuitem" className="dropdown-item danger" onClick={()=>run(onReturn)}>{sale.status==='reserved'?'Cancel bill':'Full Return'}</button>}</div>,document.body)}</>;
}

export function QuickSales({company,schools,customers,prefill,deliveryOnly=false,onExistingInvoice,renderInvoice,onBack,onCollectPayment,startNew=false,year=currentFinancialYear(),yearFilter}:Parties&{company:CompanySettings;prefill?:{owner?:StockOwner;party?:string;items?:DeliveryItem[]};renderInvoice?:(sale:RetailSale)=>React.ReactNode;onBack?:()=>void;onCollectPayment?:(invoiceNo:string)=>void;startNew?:boolean;year?:string;yearFilter?:React.ReactNode;deliveryOnly?:boolean;onExistingInvoice?:()=>void}){
  const [useAdvance,setUseAdvance]=useState(false),[advanceAmount,setAdvanceAmount]=useState(0);
  const [advanceCollections]=useStoredState<string[][]>('garment-school-collections',[]);
  const [allowExtra,setAllowExtra]=useState(false);
  const [lastSavedSale,setLastSavedSale]=useState<RetailSale|null>(null);
  const commerce=useCommerce()!;
  const { multiUnit, activeUnit } = useGarmentUnit();
  const [prices]=useStoredState<GarmentPrice[]>('garment-prices',[]);
  const [show,setShow]=useState(Boolean(prefill)||startNew),[owner,setOwner]=useState<StockOwner>(prefill?.owner||'general'),[party,setParty]=useState(prefill?.party||'');
  const [reuse,setReuse]=useState(''),[date,setDate]=useState(today()),[customer,setCustomer]=useState(''),[phone,setPhone]=useState(''),[mode,setMode]=useState<QuickSaleDraft['mode']>('Cash'),[dispatch,setDispatch]=useState<'now'|'later'>('now'),[tax,setTax]=useState(0);
  const [amountReceived,setAmountReceived]=useState<number|null>(prefill?.owner==='school'?0:null);
  const [discount,setDiscount]=useState(0),[discountType,setDiscountType]=useState<'flat'|'percentage'>('flat');
  const [lines,setLines]=useState<QuickLine[]>(()=>{return prefill?.items?.length?prefill.items.map(item=>({...blankSaleLine(),garment:item.garment,quantity:item.quantity,rate:item.rate,stockKey:stockKey(prefill.owner||'school',prefill.party||'',item.gender,item.garment,item.size,item.colour,item.productId)})):[blankSaleLine()];}),[error,setError]=useState(''),[receipt,setReceipt]=useState<RetailSale|null>(null);
  const [confirm,setConfirm]=useState<{id:string;action:'dispatch'|'return'}|null>(null),[received,setReceived]=useState(false),[reason,setReason]=useState('');
  const [showReservedPicker,setShowReservedPicker]=useState(false);
  const [showMoreOptions,setShowMoreOptions]=useState(false);
  const [filterFrom,setFilterFrom]=useState(''),[filterTo,setFilterTo]=useState(''),[filterOwner,setFilterOwner]=useState('all'),[filterStatus,setFilterStatus]=useState('all');
  const filteredSales=commerce.ledger.filter(sale=>matchesActiveUnit(sale.invoice.garmentUnit,activeUnit,multiUnit)&&inFinancialYear(sale.invoice.invoiceDate,year)&&(!filterFrom||sale.invoice.invoiceDate>=filterFrom)&&(!filterTo||sale.invoice.invoiceDate<=filterTo)&&(filterOwner==='all'||sale.lines[0]?.owner===filterOwner)&&(filterStatus==='all'||sale.status===filterStatus));
  const lock=useRef(false);
  const savedSaleRows=useRef<QuickLine[]|null>(null);
  const balance=readyBalances(commerce.schoolStock.filter(r=>matchesActiveUnit(r.garmentUnit,activeUnit,multiUnit)),commerce.customerStock.filter(r=>matchesActiveUnit(r.garmentUnit,activeUnit,multiUnit)),commerce.sales.filter(s=>{const inv=commerce.invoices.find(i=>i.invoiceNo===s.invoiceNo);return matchesActiveUnit(inv?.garmentUnit,activeUnit,multiUnit);}));
  const stock=balance.filter(row=>row.owner===owner&&row.party===(owner==='general'?'':party)&&row.available>0);
  const schoolOrderDelivery=owner==='school'&&owner===prefill?.owner&&party===prefill?.party&&!reuse&&Boolean(prefill?.items?.some(item=>item.orderPending!==undefined));
  const orderFor=(row:QuickLine)=>{const item=balance.find(item=>item.key===row.stockKey);return item?prefill?.items?.find(order=>schoolOrderKey(order)===schoolOrderKey(item)):undefined;};
  const orderQuantity=(row:QuickLine)=>{const item=balance.find(item=>item.key===row.stockKey);return item?lines.reduce((sum,line)=>{const other=balance.find(stock=>stock.key===line.stockKey);return sum+(other&&schoolOrderKey(other)===schoolOrderKey(item)?line.quantity:0);},0):row.quantity;};
  useEffect(()=>{setUseAdvance(false);setAdvanceAmount(0);},[owner,party,reuse]);
  const eligible=commerce.invoices.filter(row=>!commerce.managedInvoice(row.invoiceNo)&&!commerce.sales.some(sale=>sale.invoiceNo===row.invoiceNo)&&row.qty>0&&row.totalAmount>0);
  const update=(id:string,patch:Partial<QuickLine>)=>{setLines(current=>current.map(row=>row.id===id?{...row,...patch}:row));setError('');};
  const chooseInvoice=(number:string)=>{
    setReuse(number);setDiscount(0);setError('');const invoice=eligible.find(row=>row.invoiceNo===number);if(!invoice){setLines([blankSaleLine()]);return;}
    const stockOwner:StockOwner=schools.some(row=>row.name===invoice.customer)?'school':customers.some(row=>row[1]===invoice.customer)?'customer':'general';
    const name=stockOwner==='general'?'':invoice.customer;setOwner(stockOwner);setParty(name);setCustomer(invoice.customer);setPhone(invoice.customerPhone);setMode('Credit');setTax(invoice.cgst+invoice.sgst);
    setLines((invoice.items?.length?invoice.items:[{garment:invoice.product,size:'',qty:invoice.qty,rate:invoice.rate,colour:undefined,productId:undefined}]).map(item=>({id:crypto.randomUUID(),garment:item.garment,stockKey:balance.find(row=>row.owner===stockOwner&&row.party===name&&row.garment===item.garment&&row.size===item.size&&(row.productId||'')===(item.productId||'')&&(item.colour===undefined||(row.colour||'').toLowerCase()===item.colour.toLowerCase()))?.key||'',quantity:item.qty,rate:item.rate})));
  };
  const save=(print:boolean)=>{
    if(lock.current||savedSaleRows.current===lines)return;lock.current=true;setError('');
    try{if(appliedAdvance>advanceAvailable)throw new Error('Advance exceeds the available balance.');if(schoolOrderDelivery&&!allowExtra&&lines.some(row=>row.quantity>0&&orderQuantity(row)>(orderFor(row)?.orderPending||0)))throw new Error('Delivery exceeds the pending order. Reduce the quantity or allow extra delivery explicitly.');const saved=commerce.save({reuseInvoiceNo:reuse||undefined,date,customer,phone,mode,dispatch,tax,discount,discountType,garmentUnit:resolvedActiveUnit(activeUnit,multiUnit)||undefined,advanceAmount:owner!=='general'&&useAdvance&&!reuse?advanceAmount:0,amountReceived:mode==='Credit'?0:receivedNow,lines:lines.filter(row=>!schoolOrderDelivery||row.quantity!==0).map(row=>({stockKey:row.stockKey,quantity:row.quantity,rate:row.rate}))});savedSaleRows.current=lines;setLastSavedSale(saved);setShow(false);setLines([blankSaleLine()]);setDiscount(0);setAmountReceived(owner==='school'?0:null);setUseAdvance(false);setAdvanceAmount(0);setReuse('');if(print)setReceipt(saved);}catch(cause){setError(cause instanceof Error?cause.message:'Unable to save sale.');}finally{lock.current=false;}
  };
  const transition=()=>{try{if(!confirm)return;commerce.transition(confirm.id,confirm.action,reason);setConfirm(null);setError('');}catch(cause){setError(cause instanceof Error?cause.message:'Unable to update delivery.');}};
  const currentConfirm=commerce.ledger.find(row=>row.id===confirm?.id);
  const subtotal=lines.reduce((sum,row)=>sum+row.quantity*row.rate,0);
  const billDiscount=discountType==='percentage'?subtotal*discount/100:discount;
  const billTotal=Math.round(Math.max(0,subtotal-billDiscount)*(1+tax/100)*100)/100;
  const advanceAvailable=owner!=='general'?availableSchoolAdvances(party,owner==='customer'?commerce.customerAdvances:advanceCollections,commerce.payments||[],date).reduce((sum,row)=>sum+row.available,0):0;
  const appliedAdvance=owner!=='general'&&useAdvance&&!reuse?advanceAmount:0;
  const receivedNow=mode==='Credit'?0:amountReceived??Math.max(0,billTotal-appliedAdvance);

  const savedInvoice=lastSavedSale?commerce.invoices.find(row=>row.invoiceNo===lastSavedSale.invoice.invoiceNo)||lastSavedSale.invoice:null;
  const savedPayments=savedInvoice?commerce.payments.filter(row=>row.invoiceNo===savedInvoice.invoiceNo):[];
  const savedPaid=savedPayments.reduce((sum,row)=>sum+cashPaymentAmount(row),0),savedSettled=savedPayments.reduce((sum,row)=>sum+row.amount+(row.discount||0),0);
  const savedPending=savedInvoice?Math.max(0,savedInvoice.totalAmount-savedSettled):0;
  return <>
    {lastSavedSale&&<div className="stock-modal-overlay invoice-result-overlay"><article className="card measurement-form entry-modal invoice-result-dialog" role="dialog" aria-modal="true" aria-label="Sale saved"><h2>Invoice saved</h2><p>{lastSavedSale.invoice.invoiceNo} — {lastSavedSale.invoice.customer}</p><div className="sale-saved-summary"><span>Final bill <b>{money(savedInvoice?.totalAmount||0)}</b></span><span>Received now <b>{money(savedPayments.reduce((sum,row)=>sum+cashPaymentAmount(row),0))}</b></span><span>Advance applied <b>{money(savedPayments.reduce((sum,row)=>sum+(row.advanceAmount||0),0))}</b></span><span>Pending <b>{money(savedPending)}</b></span><span>{lastSavedSale.status==='reserved'?'Reserved':'Delivered'} <b>{lastSavedSale.invoice.qty} pcs</b></span></div><div className="saved-stock-balances">{lastSavedSale.lines.map((line,index)=><p key={index}>{line.garment} / {line.size}{line.colour?` / ${line.colour}`:''}: <strong>{balance.find(row=>row.key===line.stockKey)?.available??0} available now</strong></p>)}</div><div className="invoice-result-actions">{savedPending>0&&onCollectPayment&&<button className="primary" onClick={()=>{setLastSavedSale(null);onCollectPayment(lastSavedSale.invoice.invoiceNo);}}>Collect Balance</button>}<GarmentInvoiceSmsButton invoice={lastSavedSale.invoice} companyName={company.name}/><button type="button" className="outline" onClick={()=>setReceipt(lastSavedSale)}>View / Print Receipt</button><button type="button" className="primary" onClick={()=>setLastSavedSale(null)}>Close</button></div></article></div>}
    <div className="filterbar quick-sales-filters">{yearFilter}<label>From date<input type="date" value={filterFrom} max={filterTo||undefined} onChange={event=>setFilterFrom(event.target.value)}/></label><label>To date<input type="date" value={filterTo} min={filterFrom||undefined} onChange={event=>setFilterTo(event.target.value)}/></label><label>Stock type<select value={filterOwner} onChange={event=>setFilterOwner(event.target.value)}><option value="all">All stock types</option><option value="general">General / Walk-in</option><option value="school">School</option><option value="customer">Customer</option></select></label><label>Delivery status<select value={filterStatus} onChange={event=>setFilterStatus(event.target.value)}><option value="all">All statuses</option><option value="reserved">Reserved</option><option value="dispatched">Delivered</option><option value="returned">Returned</option><option value="cancelled">Cancelled</option></select></label><button className="outline" onClick={()=>{setFilterFrom('');setFilterTo('');setFilterOwner('all');setFilterStatus('all');}}>Clear Filters</button></div>
    <Stats className="sales-history-summary" values={[["Sales",String(filteredSales.filter(sale=>sale.status==='dispatched'||sale.status==='reserved').length),"active bills"],["Sales value",money(filteredSales.filter(sale=>sale.status==='dispatched'||sale.status==='reserved').reduce((sum,sale)=>sum+sale.invoice.totalAmount,0)),"matching filters"],["Awaiting delivery",String(filteredSales.filter(sale=>sale.status==='reserved').reduce((sum,sale)=>sum+sale.invoice.qty,0)),"reserved pieces"],["Returns / cancellations",String(filteredSales.filter(sale=>sale.status==='returned'||sale.status==='cancelled').length),"matching filters"]]}/>
    <Table paged sortable title={deliveryOnly?'Dispatch against bills':'Sales History & Returns'} copy={deliveryOnly?'Deliver reserved bills once. Dispatch reuses the existing bill.':'View sales, delivery status and returns here. Track payments and pending balances in Bills & Payments.'} headers={['BILL','DATE','CUSTOMER','QTY','TOTAL','DELIVERY']} rows={filteredSales.map(row=>[row.invoice.invoiceNo,row.invoice.invoiceDate,row.invoice.customer,String(row.invoice.qty),money(row.invoice.totalAmount),row.status])} action={deliveryOnly?<button className="primary" onClick={()=>setShowReservedPicker(true)}>Dispatch existing invoice</button>:<button className="primary" onClick={()=>{setError('');setShow(true);}}><Plus size={15}/> Quick Sale</button>} actions={row=>{const sale=commerce.ledger.find(item=>item.invoice.invoiceNo===row[0]);if(!sale)return null;return <SaleActions sale={sale} onSms={()=>setLastSavedSale(sale)} onReceipt={()=>setReceipt(sale)} onDeliver={()=>{setConfirm({id:sale.id,action:'dispatch'});setError('');}} onReturn={()=>{setConfirm({id:sale.id,action:'return'});setReceived(false);setReason('');setError('');}}/>;}}/>
    {deliveryOnly&&showReservedPicker&&createPortal(<div className="stock-modal-overlay commerce-modal"><article className="card measurement-form entry-modal" role="dialog" aria-modal="true" aria-label="Dispatch existing invoice" style={{maxWidth:760}}><div className="form-title"><div><h2>Dispatch existing invoice</h2><p>Select a reserved bill awaiting delivery. Already dispatched bills cannot be dispatched again.</p></div><button type="button" className="outline" onClick={()=>setShowReservedPicker(false)}>Close</button></div>{(()=>{const reservedBills=commerce.ledger.filter(item=>item.status==='reserved');return reservedBills.length?<Table title="Reserved bills awaiting delivery" copy={`${reservedBills.length} bill(s) ready to dispatch`} headers={['BILL','DATE','CUSTOMER','QTY','TOTAL']} rows={reservedBills.map(item=>[item.invoice.invoiceNo,displayDate(item.invoice.invoiceDate),item.invoice.customer,String(item.invoice.qty),money(item.invoice.totalAmount)])} paged actions={row=>{const sale=reservedBills.find(item=>item.invoice.invoiceNo===row[0]);return sale?<button type="button" className="primary mini-action" onClick={()=>{setShowReservedPicker(false);setConfirm({id:sale.id,action:'dispatch'});setError('');}}>Deliver</button>:null;}}/>:<p className="job-quality-note">No reserved bills are currently awaiting delivery. Create a bill with &ldquo;Deliver later — reserve stock&rdquo; in Quick Sales to reserve stock for dispatch.</p>;})()}<div className="form-actions">{onExistingInvoice&&<button type="button" className="outline" onClick={()=>{setShowReservedPicker(false);onExistingInvoice();}}>Go to Quick Sales</button>}<button type="button" className="primary" onClick={()=>setShowReservedPicker(false)}>Close</button></div></article></div>,document.body)}
    {show&&!deliveryOnly&&<div className="stock-modal-overlay commerce-modal"><article className="card measurement-form entry-modal simplified-sale-modal" role="dialog" aria-modal="true" aria-label={owner==='school'?'School Delivery & Invoice':'Quick Sale'}>
      <div className="form-title">
        <div>
          <h2>{reuse?'Dispatch existing invoice':owner==='school'?'School Delivery & Invoice':owner==='customer'?'Customer Billing':'Walk-In Quick Sale'}</h2>
          <p>{owner==='general'?'Simple counter billing: pick ready garments, set discount & paid amount, and generate bill.':'Select school/customer, pick ready garments, apply discount or advance, and create invoice.'}</p>
        </div>
        <div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'}}>
          {!reuse&&!schoolOrderDelivery&&(
            <div className="all-staff-mode-switch" role="group" aria-label="Billing mode">
              <button type="button" className={owner==='general'?'active':''} onClick={()=>{setOwner('general');setAmountReceived(null);setParty('');setLines([blankSaleLine()]);}}>Walk-In</button>
              <button type="button" className={owner==='school'?'active':''} onClick={()=>{setOwner('school');setAmountReceived(0);setParty('');setLines([blankSaleLine()]);}}>School</button>
              <button type="button" className={owner==='customer'?'active':''} onClick={()=>{setOwner('customer');setAmountReceived(0);setParty('');setLines([blankSaleLine()]);}}>Customer</button>
            </div>
          )}
          {onBack&&<button type="button" className="outline" onClick={onBack}>← Back to School</button>}
        </div>
      </div>

      <div className="simplified-sale-top">
        {owner==='general'?(
          <label>Buyer name (optional)<input disabled={Boolean(reuse)} value={customer} placeholder="Walk-in Customer" onChange={event=>setCustomer(event.target.value)}/></label>
        ):(
          <label>{owner==='school'?'School':'Customer'}<select disabled={Boolean(reuse)} value={party} onChange={event=>{setParty(event.target.value);setLines([blankSaleLine()]);}}><option value="">Select {owner==='school'?'school':'customer'}</option>{owner==='school'?schools.map(row=><option key={row.id}>{row.name}</option>):customers.map(row=><option key={row[0]}>{row[1]}</option>)}</select></label>
        )}
        <label>Date<input type="date" value={date} onChange={event=>setDate(event.target.value)}/></label>
        <label>Phone (optional)<input value={phone} disabled={Boolean(reuse)} placeholder="10-digit mobile" onChange={event=>setPhone(event.target.value)}/></label>
        <label>Payment<select disabled={Boolean(reuse)} value={mode} onChange={event=>setMode(event.target.value as typeof mode)}><option>Cash</option><option>UPI</option><option>Bank</option><option value="Credit">Pay later / Credit</option></select></label>
      </div>

      <div className="simplified-more-row">
        <button type="button" className="simplified-more-toggle" onClick={()=>setShowMoreOptions(v=>!v)}>
          {showMoreOptions?'▼':'▶'} More Options (Bill / Reuse · Delivery · Tax %)
        </button>
        {reuse&&<span className="commerce-note" style={{margin:0}}>Reusing {reuse}</span>}
      </div>
      {showMoreOptions&&(
        <div className="simplified-more-panel">
          <label>Bill<select value={reuse} onChange={event=>chooseInvoice(event.target.value)}><option value="">{owner==='school'?'New School Invoice':'New Quick Sale'}</option>{eligible.map(row=><option key={row.invoiceNo} value={row.invoiceNo}>{row.invoiceNo} — {row.customer}</option>)}</select></label>
          <label>Delivery<select value={dispatch} onChange={event=>setDispatch(event.target.value as typeof dispatch)}><option value="now">Deliver now</option><option value="later">Deliver later — reserve stock</option></select></label>
          <label>Tax %<input disabled={Boolean(reuse)} type="number" min="0" max="100" value={tax} onChange={event=>setTax(Number(event.target.value))}/></label>
        </div>
      )}

      <fieldset className="bulk-order-lines simplified-sale-items">
        <div className="simplified-items-head">
          <legend style={{margin:0}}>{schoolOrderDelivery?'School delivery items':'Ready garments'}</legend>
          <button type="button" className="all-staff-add-btn" onClick={()=>setLines(current=>[...current,blankSaleLine()])}>+ Add Item</button>
        </div>
        {schoolOrderDelivery&&<label className="school-extra-delivery"><input type="checkbox" checked={allowExtra} onChange={event=>setAllowExtra(event.target.checked)}/> Allow extra delivery above the pending order</label>}
        {lines.map(row=>{
          const availableItems=balance.filter(item=>(item.owner===owner&&item.party===(owner==='general'?'':party)&&item.available>0)||item.key===row.stockKey);
          return (
            <section className="school-delivery-item" key={row.id}>
              {schoolOrderDelivery&&<div className="school-delivery-metrics"><span>Ordered <b>{orderFor(row)?.ordered||0}</b></span><span>Already delivered <b>{orderFor(row)?.delivered||0}</b></span><span>Order pending <b>{orderFor(row)?.orderPending||0}</b></span><span>Available stock <b>{balance.find(item=>item.key===row.stockKey)?.available||0}</b></span></div>}
              <div className="simplified-sale-line">
                <label>Ready Garment
                  <select
                    value={row.stockKey}
                    onChange={event=>{
                      const item=balance.find(x=>x.key===event.target.value);
                      update(row.id,{
                        stockKey:event.target.value,
                        garment:item?.garment||'',
                        rate:reuse?row.rate:(findGarmentPrice(prices,item?.garment||'',item?.size||'',item?.gender)?.price||row.rate),
                      });
                    }}
                  >
                    <option value="">Select ready garment</option>
                    {availableItems.map(item=>(
                      <option key={item.key} value={item.key}>
                        {item.garment}{item.productName?` · ${item.productName}`:''} · {item.size} / {item.gender}{item.colour?` / ${item.colour}`:''} — {item.available} avail
                      </option>
                    ))}
                  </select>
                </label>
                <label>{schoolOrderDelivery?'Deliver now':'Qty'}<input type="number" min={schoolOrderDelivery?0:1} step="1" value={row.quantity||''} onChange={event=>update(row.id,{quantity:Number(event.target.value)})}/></label>
                <label>{schoolOrderDelivery?'Rate':'Price (₹)'}<input type="number" min="0" step=".01" value={row.rate||''} onChange={event=>update(row.id,{rate:Number(event.target.value)})}/></label>
                <div className="simplified-line-amt"><span>Amount</span><strong>{money(row.quantity*row.rate)}</strong></div>
                <button type="button" className="outline" disabled={lines.length===1} onClick={()=>setLines(current=>current.filter(item=>item.id!==row.id))} title="Remove item"><Trash2 size={14}/></button>
              </div>
              {schoolOrderDelivery&&<div className="school-delivery-after"><span>Stock after delivery: <b>{Math.max(0,(balance.find(item=>item.key===row.stockKey)?.available||0)-lines.filter(line=>line.stockKey===row.stockKey).reduce((sum,line)=>sum+line.quantity,0))}</b></span><span>Order remaining: <b>{Math.max(0,(orderFor(row)?.orderPending||0)-orderQuantity(row))}</b></span></div>}
            </section>
          );
        })}
      </fieldset>

      {!stock.length&&<p style={{margin:'4px 0',fontSize:12.5,color:'#b45309'}}>No available garments for this stock owner. Add Ready Garments in Inventory first.</p>}
      {error&&<p className="stock-form-error" role="alert">{error}</p>}

      {!reuse&&(
        <section className={`simplified-settle-strip ${owner!=='general'?'with-adv':''}`}>
          <div className="simplified-settle-cell">
            <small>Items total</small>
            <strong>{money(subtotal)}</strong>
          </div>
          <div className="simplified-settle-cell">
            <small>Discount</small>
            <div className="simplified-disc-wrap">
              <select value={discountType} onChange={event=>setDiscountType(event.target.value as typeof discountType)}>
                <option value="flat">₹</option>
                <option value="percentage">%</option>
              </select>
              <input type="number" min="0" value={discount} onChange={event=>setDiscount(Number(event.target.value))}/>
            </div>
          </div>
          {owner!=='general'&&(
            <div className="simplified-settle-cell">
              <label className="simplified-adv-toggle">
                <input type="checkbox" checked={useAdvance} onChange={event=>{const checked=event.target.checked;setUseAdvance(checked);const maxAdv=Math.max(0,Math.min(advanceAvailable,billTotal));setAdvanceAmount(checked?maxAdv:0);if(checked)setAmountReceived(Math.max(0,billTotal-maxAdv));}}/>
                <span>Advance (Avail: {money(advanceAvailable)})</span>
              </label>
              <div className="simplified-paid-wrap">
                <input type="number" min="0" step="0.01" disabled={!useAdvance} max={Math.min(advanceAvailable,billTotal)} value={useAdvance?advanceAmount:0} onChange={event=>setAdvanceAmount(Number(event.target.value))}/>
                {useAdvance&&<button type="button" className="outline" onClick={()=>setAdvanceAmount(Math.max(0,Math.min(advanceAvailable,billTotal-receivedNow)))}>Max</button>}
              </div>
            </div>
          )}
          <div className="simplified-settle-cell">
            <small>Net payable{tax>0?` (+${tax}% tax)`:''}</small>
            <strong style={{color:'#1e3a8a'}}>{money(Math.max(0,billTotal-appliedAdvance))}</strong>
          </div>
          <div className="simplified-settle-cell">
            <small>Paid now</small>
            <div className="simplified-paid-wrap">
              <input type="number" min="0" max={billTotal} step="0.01" disabled={mode==='Credit'} value={receivedNow} onChange={event=>setAmountReceived(Number(event.target.value))}/>
              {mode!=='Credit'&&<button type="button" className="outline" onClick={()=>setAmountReceived(Math.max(0,billTotal-appliedAdvance))}>Full</button>}
            </div>
          </div>
          <div className="simplified-settle-cell" style={{textAlign:'right'}}>
            <small>Pending</small>
            <strong style={{color:Math.max(0,billTotal-receivedNow-appliedAdvance)>0?'#dc2626':'#059669'}}>{money(Math.max(0,billTotal-receivedNow-appliedAdvance))}</strong>
          </div>
        </section>
      )}

      <div className="form-actions">
        <span style={{marginRight:'auto',fontSize:12.5,color:'#64748b',fontWeight:600}}>{lines.length} item(s) · {lines.reduce((sum,row)=>sum+row.quantity,0)} pcs · Total {money(billTotal)}</span>
        <button type="button" className="outline" onClick={()=>setShow(false)}>Cancel</button>
        <button type="button" className="outline" onClick={()=>save(false)}>{reuse?'Deliver':owner==='school'?'Create Invoice':'Save'}</button>
        <button type="button" className="primary" onClick={()=>save(true)}><Printer size={15}/> {owner==='school'?'Create Invoice & Print':'Save & Print'}</button>
      </div>
    </article></div>}
    {confirm&&currentConfirm&&<div className="stock-modal-overlay commerce-modal"><article className="card measurement-form entry-modal" role="dialog" aria-modal="true" aria-label="Confirm sale action"><h2>{confirm.action==='dispatch'?'Deliver reserved bill':currentConfirm.status==='reserved'?'Cancel reserved bill':'Return entire bill'}</h2><p>{currentConfirm.invoice.invoiceNo} — {currentConfirm.invoice.customer}</p><p>{confirm.action==='dispatch'?'Confirm that these goods are leaving the shop. The existing invoice is reused and stock is not deducted twice.':currentConfirm.status==='reserved'?'The reservation will be released, a credit note created and any received payment recorded as refunded.':'All garments will return to stock. A credit note and refund of the collected amount will be recorded.'}</p>{confirm.action==='return'&&<><label className="commerce-reason">Reason<input value={reason} onChange={event=>setReason(event.target.value)} placeholder="Reason for return / cancellation"/></label>{currentConfirm.status==='dispatched'&&<label className="commerce-checkbox"><input type="checkbox" checked={received} onChange={event=>setReceived(event.target.checked)}/> All garments have been physically received back.</label>}</>}{error&&<p className="stock-form-error" role="alert">{error}</p>}<div className="form-actions"><button className="outline" onClick={()=>setConfirm(null)}>Close</button><button className="primary" disabled={confirm.action==='return'&&currentConfirm.status==='dispatched'&&!received} onClick={transition}>Confirm</button></div></article></div>}
    {receipt&&<PrintPreview doc={<QuickReceipt sale={receipt} company={receipt.invoice.garmentUnit||resolvedActiveUnit(activeUnit,multiUnit)?{...company,name:receipt.invoice.garmentUnit||resolvedActiveUnit(activeUnit,multiUnit)}:company}/>} onClose={()=>setReceipt(null)} extra={<GarmentInvoiceSmsButton invoice={(commerce.ledger.find(row=>row.id===receipt.id)||receipt).invoice} companyName={receipt.invoice.garmentUnit||resolvedActiveUnit(activeUnit,multiUnit)||company.name}/>}/>}
  </>;
}
