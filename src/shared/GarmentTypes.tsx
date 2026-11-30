import {createPortal} from 'react-dom';
import {Plus,Save,Trash2,X} from 'lucide-react';
import {createContext,useContext,useEffect,useMemo,useState,type ReactNode} from 'react';
import {useStoredState} from './utils';
import {parseGarmentSizes,collectGarmentNames,defaultGarmentNames,garmentIdentity,mergeGarmentTypes,type GarmentType} from './garmentCatalog';
const defaults=mergeGarmentTypes([],defaultGarmentNames);
type Catalog={records:GarmentType[];names:string[];add:(name:string,gender?:string,sizes?:string[])=>string;update:(name:string,patch:Partial<Pick<GarmentType,'active'|'gender'|'sizes'>>)=>void};
const missingProvider=()=>{throw Error('Garment catalog is unavailable. Restart the updated app and try again.');};
const Context=createContext<Catalog>({records:defaults,names:defaultGarmentNames,add:missingProvider,update:missingProvider});
export const useGarmentTypes=()=>useContext(Context);
export function GarmentTypesProvider({children}:{children:ReactNode}){
  const [records,setRecords]=useStoredState<GarmentType[]>('garment-type-master',defaults);
  const [inventory]=useStoredState<string[]>('garment-inventory-custom-garments',[]);
  const [measurement]=useStoredState<string[]>('garment-measurement-custom-garments',[]);
  const [schoolStock]=useStoredState<unknown[]>('garment-school-stock',[]);
  const [customerStock]=useStoredState<unknown[]>('garment-customer-stock',[]);
  const [students]=useStoredState<unknown[]>('garment-students',[]);
  const [bulk]=useStoredState<unknown[]>('garment-bulk-orders',[]);
  const [sales]=useStoredState<unknown[]>('garment-stock-sales',[]);
  const [prices]=useStoredState<unknown[]>('garment-prices',[]);
  const discovered=useMemo(()=>[...defaultGarmentNames,...inventory,...measurement,...collectGarmentNames([schoolStock,customerStock,students,bulk,sales,prices])],[inventory,measurement,schoolStock,customerStock,students,bulk,sales,prices]);
  useEffect(()=>{const next=mergeGarmentTypes(records,discovered);if(next!==records)setRecords(current=>mergeGarmentTypes(current,discovered));},[records,discovered,setRecords]);
  const names=records.filter(r=>r.active).map(r=>r.name);
  useEffect(()=>{const timer=window.setTimeout(()=>{void window.threadflow?.publishGarmentTypes?.(records).catch(()=>{});},800);return()=>window.clearTimeout(timer);},[records]);
  const add=(raw:string,gender?:string,sizes?:string[])=>{const name=raw.trim().replace(/\s+/g,' ');if(!name)throw Error('Enter a garment name.');const existing=records.find(r=>garmentIdentity(r.name)===garmentIdentity(name));if(existing&&!existing.active)throw Error('This garment type is inactive. Activate it in Master → Garment Types.');if(existing&&gender&&existing.gender!=='All'&&existing.gender!==gender)throw Error(`${name} is configured for ${existing.gender}. Check Master → Garment Types.`);setRecords(current=>{const next=mergeGarmentTypes(current,[name]);return existing?next:next.map(row=>garmentIdentity(row.name)===garmentIdentity(name)?{...row,gender:(gender||'All') as GarmentType['gender'],sizes:sizes||[]}:row);});return existing?.name||name;};
  const update:Catalog['update']=(name,patch)=>setRecords(current=>{const row=current.find(row=>row.name===name);if(!row||Object.entries(patch).every(([key,value])=>JSON.stringify(row[key as keyof GarmentType])===JSON.stringify(value)))return current;return current.map(row=>row.name===name?{...row,...patch}:row);});
  return <Context.Provider value={{records,names,add,update}}>{children}</Context.Provider>;
}
type GarmentRowDraft={key:string;name:string;gender:GarmentType['gender'];sizes:string};
const emptyGarmentRow=():GarmentRowDraft=>({key:crypto.randomUUID(),name:'',gender:'All',sizes:''});
export function GarmentTypesMaster(){
  const catalog=useGarmentTypes();
  const [showAdd,setShowAdd]=useState(false),[addError,setAddError]=useState('');
  const [newRows,setNewRows]=useState<GarmentRowDraft[]>(()=>[emptyGarmentRow()]);
  const updateNewRow=(key:string,patch:Partial<GarmentRowDraft>)=>{setNewRows(rows=>rows.map(row=>row.key===key?{...row,...patch}:row));setAddError('');};
  useEffect(()=>{if(!showAdd)return;const close=(event:KeyboardEvent)=>{if(event.key==='Escape')setShowAdd(false)};window.addEventListener('keydown',close);return()=>window.removeEventListener('keydown',close)},[showAdd]);
  const [garment,setGarment]=useState(''),[gender,setGender]=useState(''),[size,setSize]=useState('');
  const [page,setPage]=useState(1),[pageSize,setPageSize]=useState(5),[message,setMessage]=useState('');
  const sizes=Array.from(new Set(catalog.records.filter(row=>!garment||row.name===garment).flatMap(row=>row.sizes||[]))).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
  const filtered=catalog.records.filter(row=>(!garment||row.name===garment)&&(!gender||row.gender===gender)&&(!size||row.sizes?.includes(size)));
  const pages=Math.max(1,Math.ceil(filtered.length/pageSize)),safePage=Math.min(page,pages);
  const visible=filtered.slice((safePage-1)*pageSize,safePage*pageSize);
  useEffect(()=>{setPage(current=>Math.min(current,pages));},[pages]);
  return <section className="card measurement-form garment-types-master">
    {message&&<p role="status">{message}</p>}
    <div className="filterbar garment-type-list-filter">
      <label>Garment<select value={garment} onChange={e=>{setGarment(e.target.value);setSize('');setPage(1);}}><option value="">All Garments</option>{catalog.records.map(row=><option key={row.name}>{row.name}</option>)}</select></label>
      <label>Gender<select value={gender} onChange={e=>{setGender(e.target.value);setPage(1);}}><option value="">All</option><option value="All">Applicable to all genders</option><option>Boys</option><option>Girls</option><option>Common</option></select></label>
      <label>Size<select value={size} onChange={e=>{setSize(e.target.value);setPage(1);}}><option value="">All Sizes</option>{sizes.map(value=><option key={value}>{value}</option>)}</select></label>
      <button className="outline" onClick={()=>{setGarment('');setGender('');setSize('');setPage(1);setMessage('');}}>Clear Filters</button><button className="primary garment-type-add-button" type="button" onClick={()=>{setNewRows([emptyGarmentRow()]);setAddError('');setShowAdd(true)}}><Plus size={17}/> Add Garment Type</button>
    </div>
    <div className="connection-history-table"><table><thead><tr><th>Garment</th><th>Applicable gender</th><th>Available sizes (optional)</th><th>Status</th><th>Action</th></tr></thead><tbody>{visible.map(row=><tr key={garmentIdentity(row.name)}><td>{row.name}</td><td><select aria-label={`Gender for ${row.name}`} value={row.gender} onChange={e=>catalog.update(row.name,{gender:e.target.value as GarmentType['gender']})}><option value="All">All genders</option><option>Boys</option><option>Girls</option><option>Common</option></select></td><td><input key={`${row.name}:${(row.sizes||[]).join(',')}`} aria-label={`Sizes for ${row.name}`} defaultValue={(row.sizes||[]).join(', ')} placeholder="Any size / enter sizes" maxLength={500} onBlur={e=>{const sizes=parseGarmentSizes(e.target.value);if(JSON.stringify(sizes)!==JSON.stringify(row.sizes||[]))catalog.update(row.name,{sizes});}}/></td><td>{row.active?'Active':'Inactive'}</td><td><button className={row.active?"garment-deactivate-button":"garment-activate-button"} onClick={()=>catalog.update(row.name,{active:!row.active})}>{row.active?'Deactivate':'Activate'}</button></td></tr>)}{!visible.length&&<tr><td colSpan={5}>No garment types match your filters.</td></tr>}</tbody></table></div>
    <p className="school-order-note">Separate sizes with commas. Size changes save when you leave the field. Blank means any size.</p>
    <div className="table-footer paginated-footer"><span>Showing {filtered.length?(safePage-1)*pageSize+1:0}–{Math.min(safePage*pageSize,filtered.length)} of {filtered.length} garments</span><div className="pager"><label>Rows<select aria-label="Garment types rows per page" value={pageSize} onChange={e=>{setPageSize(Number(e.target.value));setPage(1);}}>{[5,10,20,50].map(size=><option key={size} value={size}>{size}</option>)}</select></label><button className="outline" disabled={safePage===1} onClick={()=>setPage(safePage-1)}>Prev</button><span>Page {safePage} / {pages}</span><button className="outline" disabled={safePage===pages} onClick={()=>setPage(safePage+1)}>Next</button></div></div>
    {showAdd&&createPortal(<div className="stock-modal-overlay bom-modal-overlay" onClick={()=>setShowAdd(false)}><section className="card measurement-form bom-template-modal work-type-batch-modal" role="dialog" aria-modal="true" aria-labelledby="garment-type-modal-title" onClick={event=>event.stopPropagation()}><div className="form-title"><h3 id="garment-type-modal-title">Add Garment Type</h3><button type="button" className="bom-modal-close" aria-label="Close garment type form" onClick={()=>setShowAdd(false)}><X size={20}/></button></div>
    <form className="garment-type-popup-form" onSubmit={e=>{
      e.preventDefault();
      if(newRows.some(row=>!row.name.trim())){setAddError('Enter a garment name for every row.');return;}
      const seen=new Set<string>();
      for(const row of newRows){
        const normalized=row.name.trim().replace(/\s+/g,' '),key=garmentIdentity(normalized);
        if(seen.has(key)){setAddError(`Duplicate garment name "${normalized}" in rows.`);return;}
        seen.add(key);
        const existing=catalog.records.find(r=>garmentIdentity(r.name)===key);
        if(existing&&!existing.active){setAddError(`${existing.name} is inactive. Activate it in Master → Garment Types.`);return;}
        if(existing&&row.gender&&existing.gender!=='All'&&existing.gender!==row.gender){setAddError(`${existing.name} is configured for ${existing.gender}. Check Master → Garment Types.`);return;}
      }
      try{
        const addedNames:string[]=[];
        let existedCount=0;
        for(const row of newRows){
          if(catalog.records.some(r=>garmentIdentity(r.name)===garmentIdentity(row.name)))existedCount++;
          addedNames.push(catalog.add(row.name,row.gender,parseGarmentSizes(row.sizes)));
        }
        setGarment(addedNames.length===1?addedNames[0]:'');
        setGender('');setSize('');setPage(1);
        setMessage(addedNames.length===1?(existedCount?`${addedNames[0]} already exists — edit its sizes below.`:`${addedNames[0]} added.`):`${addedNames.length} garment types saved.`);
        setNewRows([emptyGarmentRow()]);setShowAdd(false);setAddError('');
      }catch(error){setAddError(error instanceof Error?error.message:'Unable to add garment');}
    }}>
      <div className="work-type-batch-body">
        {newRows.map((row,index)=><div className="work-type-batch-row garment-type-batch-row" key={row.key}>
          <label>Garment name<input autoFocus={index===0} required maxLength={100} placeholder="Example: Suit Pant" value={row.name} onChange={event=>updateNewRow(row.key,{name:event.target.value})}/></label>
          <label>Applicable gender<select value={row.gender} onChange={event=>updateNewRow(row.key,{gender:event.target.value as GarmentType['gender']})}><option value="All">All genders</option><option>Boys</option><option>Girls</option><option>Common</option></select></label>
          <label>Sizes (optional)<input placeholder="26, 28, 30, 32" maxLength={500} value={row.sizes} onChange={event=>updateNewRow(row.key,{sizes:event.target.value})}/></label>
          <button type="button" className="work-type-remove-row" aria-label={`Remove row ${index+1}`} disabled={newRows.length===1} onClick={()=>setNewRows(rows=>rows.filter(item=>item.key!==row.key))}><Trash2 size={16}/></button>
        </div>)}
        <button type="button" className="outline work-type-add-row" onClick={()=>setNewRows(rows=>[...rows,emptyGarmentRow()])}><Plus size={16}/> Add Row</button>
        {addError&&<p className="stock-form-error" role="alert">{addError}</p>}
      </div>
      <div className="form-actions"><button className="outline" type="button" onClick={()=>setShowAdd(false)}>Cancel</button><button className="primary" type="submit"><Save size={16}/> {newRows.length===1?'Save Garment Type':`Save ${newRows.length} Garment Types`}</button></div>
    </form>
    </section></div>,document.body)}
  </section>;
}
