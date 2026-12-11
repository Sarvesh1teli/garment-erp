import { createPortal } from 'react-dom';
import { expenseDisplayNumbers } from '../../shared/expenseNumbers';
import { PurchaseHistory } from '../../shared/PurchaseViews';
import { useCommerce, useCommerceState } from '../../shared/CommerceContext';
import { useGarmentUnit } from '../../shared/GarmentUnitContext';
import { useEffect, useState } from 'react';
import { Eye, ListPlus, Pencil, Plus, Save, Trash2, Users, WalletCards } from 'lucide-react';
import { Stats, Table } from '../../shared/ui';
import { money, useStoredState } from '../../shared/utils';
import type { GarmentUnitSettings } from '../../shared/types';
import { defaultGarmentUnitSettings } from '../../shared/defaults';
import { AttachmentPreviewModal, readAndCompressAttachment, type AttachmentData } from '../../shared/attachmentUtils';

type ExpenseTab='vendors'|'expenses'|'categories'|'purchases';
export type VendorRow=[string,string,string,string,string,string];
export type ExpenseRow=[string,string,string,string,string,string,string,string,string]|[string,string,string,string,string,string,string,string,string,string]|[string,string,string,string,string,string,string,string,string,string,string]|[string,string,string,string,string,string,string,string,string,string,string,string,string];
export type CategoryRow=[string,string,string];

export const defaultVendors:VendorRow[]=[];
export const defaultExpenses:ExpenseRow[]=[];
export const defaultCategories:CategoryRow[]=[['CAT-001','Material Purchase','Fabric and garment materials'],['CAT-002','Accessories Purchase','Buttons, zip, thread and accessories'],['CAT-003','Staff Refreshments','Tea, snacks and staff refreshments'],['CAT-004','Transport / Diesel','Delivery fuel and transport charges'],['CAT-005','Electricity','Electricity and utility charges'],['CAT-006','Shop Rent','Shop, office or factory rent'],['CAT-007','Repairs & Maintenance','Machine and premises maintenance'],['CAT-008','Office Expenses','Printing, stationery and administration'],['CAT-009','Other Expense','Other business expenses']];

export function ExpensesPage({unitSettings=defaultGarmentUnitSettings}:{unitSettings?:GarmentUnitSettings}={}){
  const commerce=useCommerce();
  const multiUnit=Boolean(unitSettings.enabled&&unitSettings.units.length>0);
  const unitOptions=unitSettings.units||[];
  const { activeUnit } = useGarmentUnit();
  const [expenseUnit,setExpenseUnit]=useState(activeUnit);
  useEffect(()=>{setExpenseUnit(activeUnit);},[activeUnit]);
  const [categoryNotice,setCategoryNotice]=useState('');
  const [categoryToDelete,setCategoryToDelete]=useState<CategoryRow|null>(null);
  const [expenseAction,setExpenseAction]=useState<string|null>(null);
  const [expenseMenuPos,setExpenseMenuPos]=useState({top:0,left:0});
  const [viewExpense,setViewExpense]=useState<ExpenseRow|null>(null);
  const [editExpenseId,setEditExpenseId]=useState<string|null>(null);
  const [expenseConfirm,setExpenseConfirm]=useState<{title:string;message:string;danger?:boolean;onConfirm?:()=>void}|null>(null);
  const [vendorAction,setVendorAction]=useState<string|null>(null);
  const [vendorMenuPos,setVendorMenuPos]=useState({top:0,left:0});
  const [viewVendor,setViewVendor]=useState<VendorRow|null>(null);
  const [editVendorId,setEditVendorId]=useState<string|null>(null);
  const [categoryAction,setCategoryAction]=useState<string|null>(null);
  const [categoryMenuPos,setCategoryMenuPos]=useState({top:0,left:0});
  const [viewCategory,setViewCategory]=useState<CategoryRow|null>(null);
  const [editCategoryCode,setEditCategoryCode]=useState<string|null>(null);
  const [materialStockIn]=useCommerceState<string[][]>('garment-stock-in',[]);
  const [tab,setTab]=useState<ExpenseTab>('vendors');
  const [vendorFilter,setVendorFilter]=useState('');
  const [vendorTypeFilter,setVendorTypeFilter]=useState('');
  const [showVendorForm,setShowVendorForm]=useState(false);
  const currentCalYear=String(new Date().getFullYear());
  const [expenseYear,setExpenseYear]=useState(currentCalYear);
  const [expenseSearch,setExpenseSearch]=useState('');
  const [expenseVendor,setExpenseVendor]=useState('');
  const [expenseCategory,setExpenseCategory]=useState('');
  const [showExpenseForm,setShowExpenseForm]=useState(false);
  const [categorySearch,setCategorySearch]=useState('');
  const [showCategoryForm,setShowCategoryForm]=useState(false);
  const [vendors,setVendors]=useStoredState<VendorRow[]>('garment-expense-vendors',defaultVendors);
  const [expenses,setExpenses]=useCommerceState<ExpenseRow[]>('garment-expenses',defaultExpenses);
  const [categories,setCategories]=useStoredState<CategoryRow[]>('garment-expense-categories',defaultCategories);
  const [vendorForm,setVendorForm]=useState({name:'',type:'Dress Supply',contact:'',phone:'',gst:''});
  const [categoryForm,setCategoryForm]=useState({code:'',name:'',description:''});
  const [expenseForm,setExpenseForm]=useState({vendor:'',paidTo:'',year:(()=>{const now=new Date();const y=now.getFullYear();return `${y}-${String((y+1)%100).padStart(2,'0')}`})(),type:categories[0]?.[1]||'',description:'',date:new Date().toISOString().slice(0,10),amount:0,mode:'Cash',bill:'',unit:'',billFile:'',billFileName:''});
  const [expenseFileError,setExpenseFileError]=useState('');
  const [previewExpenseFile,setPreviewExpenseFile]=useState<AttachmentData|null>(null);

  useEffect(()=>{if(!categories.some(category=>category[1]===expenseForm.type))setExpenseForm(current=>({...current,type:categories[0]?.[1]||''}))},[categories,expenseForm.type]);

  const addVendor=()=>{
    if(!vendorForm.name.trim())return;
    const name=vendorForm.name.trim();
    if(editVendorId){
      setVendors(current=>current.map(v=>v[0]===editVendorId?[v[0],name,vendorForm.type,vendorForm.contact||'-',vendorForm.phone||'-',vendorForm.gst||'-']:v));
      setEditVendorId(null);
    }else{
      setVendors(current=>[[`VEN-${String(current.length+101)}`,name,vendorForm.type,vendorForm.contact||'-',vendorForm.phone||'-',vendorForm.gst||'-'],...current]);
    }
    setVendorForm({name:'',type:'Dress Supply',contact:'',phone:'',gst:''});
    setShowVendorForm(false);
  };
  const startEditVendor=(row:VendorRow)=>{
    setEditVendorId(row[0]);
    setVendorForm({name:row[1],type:row[2],contact:row[3]==='-'?'':row[3],phone:row[4]==='-'?'':row[4],gst:row[5]==='-'?'':row[5]});
    setShowVendorForm(true);
  };
  const requestDeleteVendor=(row:VendorRow)=>{
    const usedInMaterial=materialStockIn.some(m=>m[5]?.trim()===row[1]);
    const usedInPurchase=(commerce?.purchases||[]).some(p=>p.vendorId===row[0]||p.vendor===row[1]);
    const usedInExpense=expenses.some(e=>e[1]===row[1]);
    if(usedInMaterial||usedInPurchase||usedInExpense){
      const refs=[usedInMaterial&&'Material Stock In',usedInPurchase&&'Purchases',usedInExpense&&'Expenses'].filter(Boolean).join(', ');
      setExpenseConfirm({title:'Cannot Delete Linked Vendor',message:`Vendor "${row[1]}" (${row[0]}) is linked to ${refs} and cannot be deleted.`});
      return;
    }
    setExpenseConfirm({
      title:'Delete Vendor?',
      message:`Are you sure you want to delete vendor "${row[1]}" (${row[0]})?`,
      danger:true,
      onConfirm:()=>setVendors(current=>current.filter(v=>v[0]!==row[0])),
    });
  };
  const addCategory=()=>{
    const name=categoryForm.name.trim();if(!name)return;
    const code=categoryForm.code.trim()||(editCategoryCode||`CAT-${String(categories.length+1).padStart(3,'0')}`);
    const desc=categoryForm.description.trim()||'-';
    if(editCategoryCode){
      const existing=categories.find(c=>c[0]===editCategoryCode);
      if(!existing)return;
      const isUsed=expenses.some(expense=>expense[3]===existing[1]);
      if(isUsed&&name!==existing[1]){setCategoryNotice(`${existing[1]} is already used in expense entries, so its name cannot be changed.`);return;}
      const duplicate=categories.some(c=>c[0]!==editCategoryCode&&(c[0].toLowerCase()===code.toLowerCase()||c[1].toLowerCase()===name.toLowerCase()));
      if(duplicate){setCategoryNotice('This category code or category name already exists.');return;}
      setCategories(current=>current.map(c=>c[0]===editCategoryCode?[code,name,desc]:c));
      setEditCategoryCode(null);
      setCategoryForm({code:'',name:'',description:''});
      setShowCategoryForm(false);
      return;
    }
    const exists=categories.some(category=>category[0].toLowerCase()===code.toLowerCase()||category[1].toLowerCase()===name.toLowerCase());
    if(exists){setCategoryNotice('This category code or category name already exists.');return}
    setCategories(current=>[...current,[code,name,desc]]);
    setExpenseForm(current=>({...current,type:name}));
    setCategoryForm({code:'',name:'',description:''});
    setShowCategoryForm(false);
  };
  const startEditCategory=(category:CategoryRow)=>{
    setCategoryNotice('');
    setEditCategoryCode(category[0]);
    setCategoryForm({code:category[0],name:category[1],description:category[2]==='-'?'':category[2]});
    setShowCategoryForm(true);
  };
  const deleteCategory=(category:CategoryRow)=>{
    setCategoryNotice('');
    if(expenses.some(expense=>expense[3]===category[1])){
      setExpenseConfirm({
        title:'Cannot Delete Category',
        message:`"${category[1]}" (${category[0]}) is already used in expense entries and cannot be deleted. Keep it for history.`,
      });
      return;
    }
    setExpenseConfirm({
      title:'Delete Category?',
      message:`Are you sure you want to delete category "${category[1]}" (${category[0]})?`,
      danger:true,
      onConfirm:()=>setCategories(current=>current.filter(row=>row[0]!==category[0])),
    });
  };
  const confirmCategoryDelete=()=>{
    if(!categoryToDelete)return;
    if(expenses.some(expense=>expense[3]===categoryToDelete[1])){
      setCategoryNotice(`${categoryToDelete[1]} is already used in expense entries. Keep it for history.`);
    }else{
      setCategories(current=>current.filter(row=>row[0]!==categoryToDelete[0]));
    }
    setCategoryToDelete(null);
  };
  useEffect(()=>{
    if(!categoryToDelete)return;
    const close=(event:KeyboardEvent)=>{if(event.key==='Escape')setCategoryToDelete(null)};
    window.addEventListener('keydown',close);
    return()=>window.removeEventListener('keydown',close);
  },[categoryToDelete]);
  const linkedExpenseIds=new Set((commerce?.purchases||[]).flatMap(p=>p.payments.map(pay=>pay.expenseId).filter(Boolean) as string[]));
  const isLinkedExpense=(row:ExpenseRow)=>row[0].startsWith('PEXP-')||linkedExpenseIds.has(row[0]);
  const addExpense=()=>{
    if(expenseForm.amount<=0||!expenseForm.type)return;
    const paidLabel=expenseForm.vendor||expenseForm.paidTo||'-';
    const unitVal=multiUnit?(expenseForm.unit||''):'';
    const hasFile=Boolean(expenseForm.billFile);
    if(editExpenseId){
      setExpenses(current=>current.map(row=>{
        if(row[0]!==editExpenseId)return row;
        const resolvedUnit=multiUnit?unitVal:(row[10]||'');
        if(hasFile)return [row[0],paidLabel,expenseForm.year,expenseForm.type,expenseForm.description||'-',expenseForm.date,money(expenseForm.amount),expenseForm.mode,expenseForm.bill||'-',row[9]||'',resolvedUnit,expenseForm.billFile,expenseForm.billFileName||'attachment'];
        return resolvedUnit?[row[0],paidLabel,expenseForm.year,expenseForm.type,expenseForm.description||'-',expenseForm.date,money(expenseForm.amount),expenseForm.mode,expenseForm.bill||'-',row[9]||'',resolvedUnit]:[row[0],paidLabel,expenseForm.year,expenseForm.type,expenseForm.description||'-',expenseForm.date,money(expenseForm.amount),expenseForm.mode,expenseForm.bill||'-'];
      }));
      setEditExpenseId(null);
    }else{
      const nextId=`EXP-${String(Math.max(expenses.reduce((max,row)=>Math.max(max,Number(/^EXP-(\d+)$/.exec(row[0])?.[1]||0)),0),...Array.from(expenseNumbers.values()).map(Number))+1).padStart(6,'0')}`;
      const newRow:ExpenseRow=hasFile?[nextId,paidLabel,expenseForm.year,expenseForm.type,expenseForm.description||'-',expenseForm.date,money(expenseForm.amount),expenseForm.mode,expenseForm.bill||'-','',unitVal,expenseForm.billFile,expenseForm.billFileName||'attachment']:unitVal?[nextId,paidLabel,expenseForm.year,expenseForm.type,expenseForm.description||'-',expenseForm.date,money(expenseForm.amount),expenseForm.mode,expenseForm.bill||'-','',unitVal]:[nextId,paidLabel,expenseForm.year,expenseForm.type,expenseForm.description||'-',expenseForm.date,money(expenseForm.amount),expenseForm.mode,expenseForm.bill||'-'];
      setExpenses(current=>[newRow,...current]);
    }
    setExpenseForm({...expenseForm,amount:0,description:'',bill:'',paidTo:'',billFile:'',billFileName:''});
    setExpenseFileError('');
    setShowExpenseForm(false);
  };
  const startEditExpense=(row:ExpenseRow)=>{
    if(isLinkedExpense(row)){
      setExpenseConfirm({title:'Cannot Edit Linked Expense',message:`Expense ${expenseNumbers.get(row[0])||row[0]} is linked to a material purchase payment and cannot be edited here.`});
      return;
    }
    const amt=Number((row[6].match(/-?\d[\d,]*(?:\.\d+)?/)?.[0]||'0').replace(/,/g,''));
    const isVendor=vendors.some(v=>v[1]===row[1]);
    setEditExpenseId(row[0]);
    setExpenseFileError('');
    setExpenseForm({vendor:isVendor?row[1]:'',paidTo:isVendor?'':(row[1]==='-'?'':row[1]),year:row[2],type:row[3],description:row[4]==='-'?'':row[4],date:row[5],amount:amt,mode:row[7],bill:row[8]==='-'?'':row[8],unit:row[10]||'',billFile:row[11]||'',billFileName:row[12]||''});
    setShowExpenseForm(true);
  };
  const requestDeleteExpense=(row:ExpenseRow)=>{
    const code=expenseNumbers.get(row[0])||row[0];
    if(isLinkedExpense(row)){
      setExpenseConfirm({title:'Cannot Delete Linked Expense',message:`Expense ${code} (${row[1]} · ${row[6]}) is linked to a purchase payment and cannot be deleted.`});
      return;
    }
    setExpenseConfirm({
      title:'Delete Expense?',
      message:`Delete expense ${code} (${row[1]} · ${row[3]} · ${row[6]})?`,
      danger:true,
      onConfirm:()=>setExpenses(current=>current.filter(item=>item[0]!==row[0])),
    });
  };
  const expenseNumbers=expenseDisplayNumbers(expenses);
  const filteredVendors=vendors.filter(row=>(!vendorFilter||row[1].toLowerCase().includes(vendorFilter.trim().toLowerCase()))&&(!vendorTypeFilter||row[2]===vendorTypeFilter));
  const expenseYearOptions=Array.from(new Set([currentCalYear,...expenses.map(row=>(row[5]||'').slice(0,4)).filter(Boolean)])).sort().reverse();
  const filteredExpenses=expenses.filter(row=>{
    if(expenseYear&&!(row[5]||'').startsWith(expenseYear))return false;
    if(expenseVendor&&row[1]!==expenseVendor)return false;
    if(expenseCategory&&row[3]!==expenseCategory)return false;
    if(multiUnit&&expenseUnit){
      if(expenseUnit==='__common__'){if(row[10])return false;}
      else if(row[10]!==expenseUnit)return false;
    }
    if(expenseSearch&&![expenseNumbers.get(row[0]),...row.slice(1,9),row[10]||''].join(' ').toLowerCase().includes(expenseSearch.toLowerCase()))return false;
    return true;
  });
  const filteredExpenseTotal=filteredExpenses.reduce((sum,row)=>sum+Number((String(row[6]||'').match(/-?\d[\d,]*(?:\.\d+)?/)?.[0]||'0').replace(/,/g,'')),0);
  const filteredCategories=categories.filter(row=>!categorySearch||row.join(' ').toLowerCase().includes(categorySearch.trim().toLowerCase()));
  const categoryOptions=categories.map(category=><option key={category[0]} value={category[1]}>{category[1]}</option>);

  return <section className="content expenses-page">
    {categoryNotice&&<p role="status" className="startup-error">{categoryNotice}</p>}
    {categoryToDelete&&createPortal(<div style={{position:'fixed',inset:0,zIndex:20000,display:'grid',placeItems:'center',background:'rgba(0,0,0,.35)',padding:20}} onClick={()=>setCategoryToDelete(null)}><div role="dialog" aria-modal="true" aria-labelledby="delete-category-title" className="card" style={{width:'min(400px,100%)',padding:24}} onClick={event=>event.stopPropagation()}><h3 id="delete-category-title">Delete category?</h3><p>Delete {categoryToDelete[1]}?</p><div className="form-actions"><button autoFocus className="outline" onClick={()=>setCategoryToDelete(null)}>Cancel</button><button className="danger-btn" onClick={confirmCategoryDelete}>Delete category</button></div></div></div>,document.body)}
    <div className="measurement-tabs wage-tabs">
      <button className={tab==='vendors'?'active':''} onClick={()=>setTab('vendors')}><Users size={16}/><span>Vendor List<small>{vendors.length} vendors</small></span></button>
      <button className={tab==='expenses'?'active':''} onClick={()=>setTab('expenses')}><WalletCards size={16}/><span>Expenses<small>{expenses.length} entries</small></span></button>
      <button className={tab==='categories'?'active':''} onClick={()=>setTab('categories')}><ListPlus size={16}/><span>Category Head<small>{categories.length} categories</small></span></button>
      <button className={tab==='purchases'?'active':''} onClick={()=>setTab('purchases')}>Purchases</button>
    </div>
    {tab==='purchases'&&<PurchaseHistory unitSettings={unitSettings}/>}
    {tab==='vendors'&&<>
      <div className="filterbar salary-filter">
        <label>Vendor name<input list="expense-vendor-filter-list" value={vendorFilter} onChange={e=>setVendorFilter(e.target.value)} placeholder="Type or select vendor"/><datalist id="expense-vendor-filter-list">{Array.from(new Set(vendors.map(v=>v[1]).filter(Boolean))).sort().map(name=><option key={name} value={name}/>)}</datalist></label>
        <label>Type<select value={vendorTypeFilter} onChange={e=>setVendorTypeFilter(e.target.value)}><option value="">All types</option>{Array.from(new Set(vendors.map(v=>v[2]).filter(Boolean))).sort().map(t=><option key={t}>{t}</option>)}</select></label>
        <button type="button" className="outline" onClick={()=>{setVendorFilter('');setVendorTypeFilter('');}}>Clear Filters</button>
        <button type="button" className="primary" onClick={()=>{setEditVendorId(null);setVendorForm({name:'',type:'Dress Supply',contact:'',phone:'',gst:''});setShowVendorForm(true);}}><Plus size={16}/> Add vendor</button>
      </div>
      <Table paged sortable title="Vendor list" copy="Expense and purchase vendor master" headers={['CODE','VENDOR NAME','TYPE','CONTACT','PHONE','GST NO']} rows={filteredVendors} actions={cells=>{
        const row=filteredVendors.find(v=>v[0]===cells[0]);
        if(!row)return null;
        return <div className="advance-actions">
          <button type="button" className="outline mini-action" aria-expanded={vendorAction===row[0]} onClick={event=>{event.stopPropagation();const rect=event.currentTarget.getBoundingClientRect();setVendorMenuPos({top:Math.max(8,Math.min(rect.bottom+4,window.innerHeight-135)),left:Math.max(8,Math.min(rect.right-140,window.innerWidth-148))});setVendorAction(vendorAction===row[0]?null:row[0]);}}>Actions ▾</button>
          {vendorAction===row[0]&&createPortal(<div className="advance-menu-backdrop" onClick={()=>setVendorAction(null)}><div className="advance-action-menu" style={{position:'fixed',top:vendorMenuPos.top,left:vendorMenuPos.left,right:'auto'}} onClick={event=>event.stopPropagation()}><button type="button" onClick={()=>{setVendorAction(null);setViewVendor(row)}}><Eye size={13}/> View</button><button type="button" onClick={()=>{setVendorAction(null);startEditVendor(row)}}><Pencil size={13}/> Edit</button><button type="button" onClick={()=>{setVendorAction(null);requestDeleteVendor(row)}}><Trash2 size={13}/> Delete</button></div></div>,document.body)}
        </div>;
      }}/>
      {showVendorForm&&createPortal(<div className="stock-modal-overlay expenses-modal-overlay"><article className="card measurement-form entry-modal" role="dialog" aria-modal="true" aria-label={editVendorId?'Edit vendor':'Add vendor'} onClick={e=>e.stopPropagation()}><div className="form-title"><div><h2>{editVendorId?'Edit vendor':'Add vendor'}</h2><p>Vendor master for expenses and material purchases.</p></div><button type="button" className="outline" onClick={()=>{setShowVendorForm(false);setEditVendorId(null)}}>Close</button></div><div className="form-grid"><label>Vendor name<input autoFocus value={vendorForm.name} onChange={e=>setVendorForm({...vendorForm,name:e.target.value})} placeholder="Enter vendor name"/></label><label>Type<input value={vendorForm.type} onChange={e=>setVendorForm({...vendorForm,type:e.target.value})}/></label><label>Contact<input value={vendorForm.contact} onChange={e=>setVendorForm({...vendorForm,contact:e.target.value})}/></label><label>Phone<input value={vendorForm.phone} onChange={e=>setVendorForm({...vendorForm,phone:e.target.value})}/></label><label>GST No<input value={vendorForm.gst} onChange={e=>setVendorForm({...vendorForm,gst:e.target.value})}/></label></div><div className="form-actions"><button type="button" className="outline" onClick={()=>{setShowVendorForm(false);setEditVendorId(null)}}>Cancel</button><button type="button" className="primary" onClick={addVendor}><Save size={16}/> {editVendorId?'Update vendor':'Save vendor'}</button></div></article></div>,document.body)}
      {viewVendor&&createPortal(<div className="stock-modal-overlay expenses-modal-overlay" onClick={()=>setViewVendor(null)}><div className="card detail-modal" onClick={e=>e.stopPropagation()}><div className="cardhead"><div><h2>{viewVendor[1]}</h2><p>{viewVendor[0]} · Vendor details</p></div><button type="button" className="outline" onClick={()=>setViewVendor(null)}>Close</button></div><div className="detail-grid"><div><span>Vendor Code</span><strong>{viewVendor[0]}</strong></div><div><span>Type</span><strong>{viewVendor[2]}</strong></div><div><span>Contact</span><strong>{viewVendor[3]}</strong></div><div><span>Phone</span><strong>{viewVendor[4]}</strong></div><div><span>GST No</span><strong>{viewVendor[5]}</strong></div></div></div></div>,document.body)}
    </>}
    {tab==='expenses'&&<>
      <div className="filterbar salary-filter">
        <label>Search<input value={expenseSearch} onChange={event=>setExpenseSearch(event.target.value)} placeholder="Expense, vendor, bill no"/></label>
        <label>Year<select value={expenseYear} onChange={event=>setExpenseYear(event.target.value)}><option value="">All Years</option>{expenseYearOptions.map(y=><option key={y} value={y}>{y}</option>)}</select></label>
        {multiUnit&&!activeUnit&&<label>Garment Unit<select value={expenseUnit} onChange={event=>setExpenseUnit(event.target.value)}><option value="">All Units</option>{unitOptions.map(u=><option key={u} value={u}>{u}</option>)}<option value="__common__">Common / Shared</option></select></label>}
        <label>Vendor<select value={expenseVendor} onChange={event=>setExpenseVendor(event.target.value)}><option value="">All vendors</option>{Array.from(new Set(expenses.map(row=>row[1]))).sort().map(name=><option key={name}>{name}</option>)}</select></label>
        <label>Expense category<select value={expenseCategory} onChange={event=>setExpenseCategory(event.target.value)}><option value="">All</option>{categoryOptions}</select></label>
        <button type="button" className="outline" onClick={()=>{setExpenseYear(currentCalYear);setExpenseSearch('');setExpenseVendor('');setExpenseCategory('');setExpenseUnit(activeUnit);}}>Clear Filters</button>
        <button type="button" className="primary" onClick={()=>{setEditExpenseId(null);setExpenseFileError('');setExpenseForm({vendor:'',paidTo:'',year:expenseForm.year,type:categories[0]?.[1]||'',description:'',date:new Date().toISOString().slice(0,10),amount:0,mode:'Cash',bill:'',unit:multiUnit?(expenseUnit&&expenseUnit!=='__common__'?expenseUnit:(unitOptions[0]||'')):'',billFile:'',billFileName:''});setShowExpenseForm(true);}}><Plus size={16}/> Add expense</button>
      </div>
      <Stats values={[
        ['Expense Entries',String(filteredExpenses.length),expenseUnit==='__common__'?'Common / Shared':expenseUnit||'all units'],
        ['Total Expenses',money(filteredExpenseTotal),expenseUnit==='__common__'?'Common / Shared':expenseUnit||'filtered total'],
      ]}/>
      <Table paged sortable title="Expense list" copy="Vendor-wise and daily expenses" headers={multiUnit?['EXP CODE','VENDOR / PAID TO','UNIT','YEAR','TYPE','DESCRIPTION','DATE','AMOUNT','MODE','BILL NO']:['EXP CODE','VENDOR / PAID TO','YEAR','TYPE','DESCRIPTION','DATE','AMOUNT','MODE','BILL NO']} rows={filteredExpenses.map(row=>multiUnit?[expenseNumbers.get(row[0])!,row[1],row[10]||'Common',...row.slice(2,9)]:[expenseNumbers.get(row[0])!,...row.slice(1,9)])} actions={cells=>{
        const row=filteredExpenses.find(item=>(expenseNumbers.get(item[0])||item[0])===cells[0]);
        if(!row)return null;
        return <div className="advance-actions">
          <button type="button" className="outline mini-action" aria-expanded={expenseAction===row[0]} onClick={event=>{event.stopPropagation();const rect=event.currentTarget.getBoundingClientRect();setExpenseMenuPos({top:Math.max(8,Math.min(rect.bottom+4,window.innerHeight-135)),left:Math.max(8,Math.min(rect.right-140,window.innerWidth-148))});setExpenseAction(expenseAction===row[0]?null:row[0]);}}>Actions ▾</button>
          {expenseAction===row[0]&&createPortal(<div className="advance-menu-backdrop" onClick={()=>setExpenseAction(null)}><div className="advance-action-menu" style={{position:'fixed',top:expenseMenuPos.top,left:expenseMenuPos.left,right:'auto'}} onClick={event=>event.stopPropagation()}><button type="button" onClick={()=>{setExpenseAction(null);setViewExpense(row)}}><Eye size={13}/> View</button><button type="button" onClick={()=>{setExpenseAction(null);startEditExpense(row)}}><Pencil size={13}/> Edit</button><button type="button" onClick={()=>{setExpenseAction(null);requestDeleteExpense(row)}}><Trash2 size={13}/> Delete</button></div></div>,document.body)}
        </div>;
      }}/>
      {showExpenseForm&&createPortal(<div className="stock-modal-overlay expenses-modal-overlay"><article className="card measurement-form entry-modal" role="dialog" aria-modal="true" aria-label={editExpenseId?'Edit expense':'Add expense'} onClick={e=>e.stopPropagation()}><div className="form-title"><div><h2>{editExpenseId?'Edit expense':'Add expense'}</h2><p>Select category from Category Head and add the expense amount.</p></div><button type="button" className="outline" onClick={()=>{setShowExpenseForm(false);setEditExpenseId(null)}}>Close</button></div><div className="form-grid"><label>Date<input type="date" value={expenseForm.date} onChange={e=>setExpenseForm({...expenseForm,date:e.target.value})}/></label>{multiUnit&&!activeUnit&&<label>Garment Unit<select value={expenseForm.unit} onChange={e=>setExpenseForm({...expenseForm,unit:e.target.value})}><option value="">Common / Shared</option>{unitOptions.map(u=><option key={u} value={u}>{u}</option>)}</select></label>}<label>Expense category<select value={expenseForm.type} onChange={e=>setExpenseForm({...expenseForm,type:e.target.value})}>{categoryOptions}</select></label><label>Vendor optional<select value={expenseForm.vendor} onChange={e=>setExpenseForm({...expenseForm,vendor:e.target.value})}><option value="">No vendor</option>{vendors.map(v=><option key={v[0]}>{v[1]}</option>)}</select></label><label>Paid to / Person<input value={expenseForm.paidTo} onChange={e=>setExpenseForm({...expenseForm,paidTo:e.target.value})} placeholder="Optional"/></label><label>Amount<input type="number" min="0" value={expenseForm.amount||''} placeholder="0" onChange={e=>setExpenseForm({...expenseForm,amount:Number(e.target.value)||0})}/></label><label>Payment mode<select value={expenseForm.mode} onChange={e=>setExpenseForm({...expenseForm,mode:e.target.value})}><option>Cash</option><option>UPI</option><option>Bank</option></select></label><label>Year<input value={expenseForm.year} onChange={e=>setExpenseForm({...expenseForm,year:e.target.value})}/></label><label>Bill No<input value={expenseForm.bill} onChange={e=>setExpenseForm({...expenseForm,bill:e.target.value})} placeholder="Optional"/></label><label>Bill / Payment Proof (optional)<input type="file" accept="image/*,.pdf" onChange={async event=>{const f=event.target.files?.[0];event.target.value='';if(!f)return;try{const att=await readAndCompressAttachment(f);setExpenseForm(cur=>({...cur,billFile:att.dataUrl,billFileName:att.name}));setExpenseFileError('');}catch(err){setExpenseFileError(err instanceof Error?err.message:'Unable to attach file.');}}}/>{expenseForm.billFileName&&<small style={{display:'flex',alignItems:'center',gap:8,marginTop:4,color:'#15803d'}}>{expenseForm.billFileName} <button type="button" className="outline mini-action" onClick={()=>setExpenseForm(cur=>({...cur,billFile:'',billFileName:''}))}>Remove</button></small>}</label><label className="wide">Remarks / Description<input value={expenseForm.description} onChange={e=>setExpenseForm({...expenseForm,description:e.target.value})} placeholder="Example: tea for staff, diesel for delivery"/></label></div>{!editExpenseId&&['Material Purchase','Accessories Purchase'].includes(expenseForm.type)&&<p style={{margin:'8px 0 0',padding:'8px 12px',borderRadius:8,background:'#eff6ff',border:'1px solid #bfdbfe',color:'#1e40af',fontSize:12,lineHeight:1.45}}><b>Tip:</b> For raw material purchases, record via <b>Inventory → Material Stock In</b> (or settle pending bills in <b>Purchases → Actions → Pay</b>) so stock quantity, vendor balances, and expenses stay in sync.</p>}{expenseFileError&&<p role="alert" className="stock-form-error">{expenseFileError}</p>}<div className="form-actions"><button type="button" className="outline" onClick={()=>{setShowExpenseForm(false);setEditExpenseId(null)}}>Cancel</button><button type="button" className="primary" onClick={addExpense}><Save size={16}/> {editExpenseId?'Update expense':'Save expense'}</button></div></article></div>,document.body)}
      {viewExpense&&createPortal(<div className="stock-modal-overlay expenses-modal-overlay" onClick={()=>setViewExpense(null)}><div className="card detail-modal" onClick={e=>e.stopPropagation()}><div className="cardhead"><div><h2>Expense {expenseNumbers.get(viewExpense[0])||viewExpense[0]}</h2><p>{viewExpense[3]} · {viewExpense[5]}</p></div><button type="button" className="outline" onClick={()=>setViewExpense(null)}>Close</button></div><div className="detail-grid"><div><span>Vendor / Paid to</span><strong>{viewExpense[1]}</strong></div>{multiUnit&&<div><span>Garment Unit</span><strong>{viewExpense[10]||'Common / Shared'}</strong></div>}<div><span>Year</span><strong>{viewExpense[2]}</strong></div><div><span>Category</span><strong>{viewExpense[3]}</strong></div><div><span>Date</span><strong>{viewExpense[5]}</strong></div><div><span>Amount</span><strong>{viewExpense[6]}</strong></div><div><span>Mode</span><strong>{viewExpense[7]}</strong></div><div><span>Bill No</span><strong>{viewExpense[8]}</strong></div><div><span>Description</span><strong>{viewExpense[4]}</strong></div>{viewExpense[11]&&<div><span>Attachment</span><button type="button" className="outline mini-action" style={{marginTop:4}} onClick={()=>setPreviewExpenseFile({name:viewExpense[12]||`${expenseNumbers.get(viewExpense[0])||viewExpense[0]}-bill`,dataUrl:viewExpense[11]!})}>View Bill / Proof</button></div>}</div></div></div>,document.body)}
      <AttachmentPreviewModal file={previewExpenseFile} onClose={()=>setPreviewExpenseFile(null)}/>
    </>}
    {tab==='categories'&&<>
      <div className="filterbar salary-filter">
        <label>Search<input value={categorySearch} onChange={e=>setCategorySearch(e.target.value)} placeholder="Code, category, description"/></label>
        <button type="button" className="outline" onClick={()=>setCategorySearch('')}>Clear Filters</button>
        <button type="button" className="primary" onClick={()=>{setCategoryNotice('');setEditCategoryCode(null);setCategoryForm({code:'',name:'',description:''});setShowCategoryForm(true);}}><Plus size={16}/> Add category</button>
      </div>
      <Table paged sortable title="Category head list" copy="These categories are used in expense entry." headers={['CODE','CATEGORY','DESCRIPTION']} rows={filteredCategories} actions={row=>{
        const category=categories.find(c=>c[0]===row[0]);
        if(!category)return null;
        return <div className="advance-actions">
          <button type="button" className="outline mini-action" aria-expanded={categoryAction===category[0]} onClick={event=>{event.stopPropagation();const rect=event.currentTarget.getBoundingClientRect();setCategoryMenuPos({top:Math.max(8,Math.min(rect.bottom+4,window.innerHeight-135)),left:Math.max(8,Math.min(rect.right-140,window.innerWidth-148))});setCategoryAction(categoryAction===category[0]?null:category[0]);}}>Actions ▾</button>
          {categoryAction===category[0]&&createPortal(<div className="advance-menu-backdrop" onClick={()=>setCategoryAction(null)}><div className="advance-action-menu" style={{position:'fixed',top:categoryMenuPos.top,left:categoryMenuPos.left,right:'auto'}} onClick={event=>event.stopPropagation()}><button type="button" onClick={()=>{setCategoryAction(null);setViewCategory(category)}}><Eye size={13}/> View</button><button type="button" onClick={()=>{setCategoryAction(null);startEditCategory(category)}}><Pencil size={13}/> Edit</button><button type="button" onClick={()=>{setCategoryAction(null);deleteCategory(category)}}><Trash2 size={13}/> Delete</button></div></div>,document.body)}
        </div>;
      }}/>
      {viewCategory&&createPortal(<div className="stock-modal-overlay expenses-modal-overlay" onClick={()=>setViewCategory(null)}><div className="card detail-modal" onClick={e=>e.stopPropagation()}><div className="cardhead"><div><h2>{viewCategory[1]}</h2><p>{viewCategory[0]} · Expense category details</p></div><button type="button" className="outline" onClick={()=>setViewCategory(null)}>Close</button></div><div className="detail-grid"><div><span>Category Code</span><strong>{viewCategory[0]}</strong></div><div><span>Category Name</span><strong>{viewCategory[1]}</strong></div><div className="wide"><span>Description</span><strong>{viewCategory[2]||'-'}</strong></div><div><span>Linked Expenses</span><strong>{expenses.filter(exp=>exp[3]===viewCategory[1]).length}</strong></div></div></div></div>,document.body)}
      {showCategoryForm&&(()=>{const editingCat=editCategoryCode?categories.find(c=>c[0]===editCategoryCode):undefined;const catUsed=!!editingCat&&expenses.some(expense=>expense[3]===editingCat[1]);return createPortal(<div className="stock-modal-overlay expenses-modal-overlay"><article className="card measurement-form entry-modal" role="dialog" aria-modal="true" aria-label={editCategoryCode?'Edit category':'Add category'} onClick={e=>e.stopPropagation()}><div className="form-title"><div><h2>{editCategoryCode?'Edit category head':'Add category head'}</h2><p>Add expense categories once. They will appear in Add Expense and filter dropdowns.</p></div><button type="button" className="outline" onClick={()=>{setShowCategoryForm(false);setEditCategoryCode(null);}}>Close</button></div><div className="form-grid"><label>Category code<input value={categoryForm.code} onChange={e=>setCategoryForm({...categoryForm,code:e.target.value})} placeholder="Example: CAT-010"/></label><label>Category name<input autoFocus disabled={catUsed} value={categoryForm.name} onChange={e=>setCategoryForm({...categoryForm,name:e.target.value})} placeholder="Example: Needle purchase"/></label><label className="wide">Description<input value={categoryForm.description} onChange={e=>setCategoryForm({...categoryForm,description:e.target.value})} placeholder="Optional"/></label></div>{catUsed&&<p className="job-quality-note">This category is already used in expense entries, so its name is locked. You can update the code or description.</p>}<div className="form-actions"><button type="button" className="outline" onClick={()=>{setShowCategoryForm(false);setEditCategoryCode(null);}}>Cancel</button><button type="button" className="primary" onClick={addCategory}><Save size={16}/> {editCategoryCode?'Update category':'Save category'}</button></div></article></div>,document.body);})()}
    </>}
    {expenseConfirm&&createPortal(<div className="salary-modal-overlay"><div className="salary-modal confirm-dialog" onClick={e=>e.stopPropagation()}><div className="confirm-icon"><Trash2 size={24}/></div><h3>{expenseConfirm.title}</h3><p>{expenseConfirm.message}</p><div className="salary-modal-actions"><button type="button" className="outline" onClick={()=>setExpenseConfirm(null)}>{expenseConfirm.onConfirm?'Cancel':'OK'}</button>{expenseConfirm.onConfirm&&<button type="button" className="danger-btn" onClick={()=>{const fn=expenseConfirm.onConfirm;setExpenseConfirm(null);fn?.();}}><Trash2 size={14}/> Delete</button>}</div></div></div>,document.body)}
  </section>;
}
