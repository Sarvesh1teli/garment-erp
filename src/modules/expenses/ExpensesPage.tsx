import { createPortal } from 'react-dom';
import { expenseDisplayNumbers } from '../../shared/expenseNumbers';
import { PurchaseHistory } from '../../shared/PurchaseViews';
import { useCommerceState } from '../../shared/CommerceContext';
import { useEffect, useState } from 'react';
import { ListPlus, Plus, Save, Trash2, Users, WalletCards } from 'lucide-react';
import { Table } from '../../shared/ui';
import { money, useStoredState } from '../../shared/utils';

type ExpenseTab='vendors'|'expenses'|'categories'|'purchases';
export type VendorRow=[string,string,string,string,string,string];
export type ExpenseRow=[string,string,string,string,string,string,string,string,string];
export type CategoryRow=[string,string,string];

export const defaultVendors:VendorRow[]=[];
export const defaultExpenses:ExpenseRow[]=[];
export const defaultCategories:CategoryRow[]=[['CAT-001','Material Purchase','Fabric and garment materials'],['CAT-002','Accessories Purchase','Buttons, zip, thread and accessories'],['CAT-003','Staff Refreshments','Tea, snacks and staff refreshments'],['CAT-004','Transport / Diesel','Delivery fuel and transport charges'],['CAT-005','Electricity','Electricity and utility charges'],['CAT-006','Shop Rent','Shop, office or factory rent'],['CAT-007','Repairs & Maintenance','Machine and premises maintenance'],['CAT-008','Office Expenses','Printing, stationery and administration'],['CAT-009','Other Expense','Other business expenses']];

export function ExpensesPage(){
  const [categoryNotice,setCategoryNotice]=useState('');
  const [categoryToDelete,setCategoryToDelete]=useState<CategoryRow|null>(null);
  const [tab,setTab]=useState<ExpenseTab>('vendors');
  const [vendorFilter,setVendorFilter]=useState('');
  const [vendorTypeFilter,setVendorTypeFilter]=useState('');
  const [showVendorForm,setShowVendorForm]=useState(false);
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
  const [expenseForm,setExpenseForm]=useState({vendor:'',paidTo:'',year:(()=>{const now=new Date();const y=now.getFullYear();return `${y}-${String((y+1)%100).padStart(2,'0')}`})(),type:categories[0]?.[1]||'',description:'',date:new Date().toISOString().slice(0,10),amount:0,mode:'Cash',bill:''});

  useEffect(()=>{if(!categories.some(category=>category[1]===expenseForm.type))setExpenseForm(current=>({...current,type:categories[0]?.[1]||''}))},[categories,expenseForm.type]);

  const addVendor=()=>{if(!vendorForm.name.trim())return;setVendors(current=>[[`VEN-${String(current.length+101)}`,vendorForm.name.trim(),vendorForm.type,vendorForm.contact||'-',vendorForm.phone||'-',vendorForm.gst||'-'],...current]);setVendorForm({name:'',type:'Dress Supply',contact:'',phone:'',gst:''});setShowVendorForm(false);};
  const addCategory=()=>{const name=categoryForm.name.trim();if(!name)return;const code=categoryForm.code.trim()||`CAT-${String(categories.length+1).padStart(3,'0')}`;const exists=categories.some(category=>category[0].toLowerCase()===code.toLowerCase()||category[1].toLowerCase()===name.toLowerCase());if(exists){setCategoryNotice('This category code or category name already exists.');return}setCategories(current=>[...current,[code,name,categoryForm.description.trim()||'-']]);setExpenseForm(current=>({...current,type:name}));setCategoryForm({code:'',name:'',description:''});setShowCategoryForm(false);};
  const deleteCategory=(category:CategoryRow)=>{
    setCategoryNotice('');
    if(expenses.some(expense=>expense[3]===category[1])){
      setCategoryNotice(`${category[1]} is already used in expense entries. Keep it for history.`);
      return;
    }
    setCategoryToDelete(category);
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
  const addExpense=()=>{if(expenseForm.amount<=0||!expenseForm.type)return;setExpenses(current=>[[`EXP-${String(Math.max(current.reduce((max,row)=>Math.max(max,Number(/^EXP-(\d+)$/.exec(row[0])?.[1]||0)),0),...Array.from(expenseNumbers.values()).map(Number))+1).padStart(6,'0')}`,expenseForm.vendor||expenseForm.paidTo||'-',expenseForm.year,expenseForm.type,expenseForm.description||'-',expenseForm.date,money(expenseForm.amount),expenseForm.mode,expenseForm.bill||'-'],...current]);setExpenseForm({...expenseForm,amount:0,description:'',bill:'',paidTo:''});setShowExpenseForm(false)};
  const expenseNumbers=expenseDisplayNumbers(expenses);
  const filteredVendors=vendors.filter(row=>(!vendorFilter||row[1].toLowerCase().includes(vendorFilter.trim().toLowerCase()))&&(!vendorTypeFilter||row[2]===vendorTypeFilter));
  const filteredExpenses=expenses.filter(row=>(!expenseVendor||row[1]===expenseVendor)&&(!expenseCategory||row[3]===expenseCategory)&&(!expenseSearch||[expenseNumbers.get(row[0]),...row.slice(1,9)].join(' ').toLowerCase().includes(expenseSearch.toLowerCase())));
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
    {tab==='purchases'&&<PurchaseHistory/>}
    {tab==='vendors'&&<>
      <div className="filterbar salary-filter">
        <label>Vendor name<input list="expense-vendor-filter-list" value={vendorFilter} onChange={e=>setVendorFilter(e.target.value)} placeholder="Type or select vendor"/><datalist id="expense-vendor-filter-list">{Array.from(new Set(vendors.map(v=>v[1]).filter(Boolean))).sort().map(name=><option key={name} value={name}/>)}</datalist></label>
        <label>Type<select value={vendorTypeFilter} onChange={e=>setVendorTypeFilter(e.target.value)}><option value="">All types</option>{Array.from(new Set(vendors.map(v=>v[2]).filter(Boolean))).sort().map(t=><option key={t}>{t}</option>)}</select></label>
        <button type="button" className="outline" onClick={()=>{setVendorFilter('');setVendorTypeFilter('');}}>Clear Filters</button>
        <button type="button" className="primary" onClick={()=>{setVendorForm({name:'',type:'Dress Supply',contact:'',phone:'',gst:''});setShowVendorForm(true);}}><Plus size={16}/> Add vendor</button>
      </div>
      <Table paged sortable title="Vendor list" copy="Expense and purchase vendor master" headers={['CODE','VENDOR NAME','TYPE','CONTACT','PHONE','GST NO']} rows={filteredVendors}/>
      {showVendorForm&&createPortal(<div className="stock-modal-overlay expenses-modal-overlay" onClick={()=>setShowVendorForm(false)}><article className="card measurement-form entry-modal" role="dialog" aria-modal="true" aria-label="Add vendor" onClick={e=>e.stopPropagation()}><div className="form-title"><div><h2>Add vendor</h2><p>Vendor master for expenses and material purchases.</p></div><button type="button" className="outline" onClick={()=>setShowVendorForm(false)}>Close</button></div><div className="form-grid"><label>Vendor name<input autoFocus value={vendorForm.name} onChange={e=>setVendorForm({...vendorForm,name:e.target.value})} placeholder="Enter vendor name"/></label><label>Type<input value={vendorForm.type} onChange={e=>setVendorForm({...vendorForm,type:e.target.value})}/></label><label>Contact<input value={vendorForm.contact} onChange={e=>setVendorForm({...vendorForm,contact:e.target.value})}/></label><label>Phone<input value={vendorForm.phone} onChange={e=>setVendorForm({...vendorForm,phone:e.target.value})}/></label><label>GST No<input value={vendorForm.gst} onChange={e=>setVendorForm({...vendorForm,gst:e.target.value})}/></label></div><div className="form-actions"><button type="button" className="outline" onClick={()=>setShowVendorForm(false)}>Cancel</button><button type="button" className="primary" onClick={addVendor}><Plus size={16}/> Save vendor</button></div></article></div>,document.body)}
    </>}
    {tab==='expenses'&&<>
      <div className="filterbar salary-filter">
        <label>Search<input value={expenseSearch} onChange={event=>setExpenseSearch(event.target.value)} placeholder="Expense, vendor, bill no"/></label>
        <label>Vendor<select value={expenseVendor} onChange={event=>setExpenseVendor(event.target.value)}><option value="">All vendors</option>{Array.from(new Set(expenses.map(row=>row[1]))).sort().map(name=><option key={name}>{name}</option>)}</select></label>
        <label>Expense category<select value={expenseCategory} onChange={event=>setExpenseCategory(event.target.value)}><option value="">All</option>{categoryOptions}</select></label>
        <button type="button" className="outline" onClick={()=>{setExpenseSearch('');setExpenseVendor('');setExpenseCategory('');}}>Clear Filters</button>
        <button type="button" className="primary" onClick={()=>setShowExpenseForm(true)}><Plus size={16}/> Add expense</button>
      </div>
      <Table paged sortable title="Expense list" copy="Vendor-wise and daily expenses" headers={['EXP CODE','VENDOR / PAID TO','YEAR','TYPE','DESCRIPTION','DATE','AMOUNT','MODE','BILL NO']} rows={filteredExpenses.map(row=>[expenseNumbers.get(row[0])!,...row.slice(1,9)])}/>
      {showExpenseForm&&createPortal(<div className="stock-modal-overlay expenses-modal-overlay" onClick={()=>setShowExpenseForm(false)}><article className="card measurement-form entry-modal" role="dialog" aria-modal="true" aria-label="Add expense" onClick={e=>e.stopPropagation()}><div className="form-title"><div><h2>Add expense</h2><p>Select category from Category Head and add the expense amount.</p></div><button type="button" className="outline" onClick={()=>setShowExpenseForm(false)}>Close</button></div><div className="form-grid"><label>Date<input type="date" value={expenseForm.date} onChange={e=>setExpenseForm({...expenseForm,date:e.target.value})}/></label><label>Expense category<select value={expenseForm.type} onChange={e=>setExpenseForm({...expenseForm,type:e.target.value})}>{categoryOptions}</select></label><label>Vendor optional<select value={expenseForm.vendor} onChange={e=>setExpenseForm({...expenseForm,vendor:e.target.value})}><option value="">No vendor</option>{vendors.map(v=><option key={v[0]}>{v[1]}</option>)}</select></label><label>Paid to / Person<input value={expenseForm.paidTo} onChange={e=>setExpenseForm({...expenseForm,paidTo:e.target.value})} placeholder="Optional"/></label><label>Amount<input type="number" min="0" value={expenseForm.amount} onChange={e=>setExpenseForm({...expenseForm,amount:Number(e.target.value)})}/></label><label>Payment mode<select value={expenseForm.mode} onChange={e=>setExpenseForm({...expenseForm,mode:e.target.value})}><option>Cash</option><option>UPI</option><option>Bank</option></select></label><label>Year<input value={expenseForm.year} onChange={e=>setExpenseForm({...expenseForm,year:e.target.value})}/></label><label>Bill No<input value={expenseForm.bill} onChange={e=>setExpenseForm({...expenseForm,bill:e.target.value})} placeholder="Optional"/></label><label className="wide">Remarks / Description<input value={expenseForm.description} onChange={e=>setExpenseForm({...expenseForm,description:e.target.value})} placeholder="Example: tea for staff, diesel for delivery"/></label></div><div className="form-actions"><button type="button" className="outline" onClick={()=>setShowExpenseForm(false)}>Cancel</button><button type="button" className="primary" onClick={addExpense}><Plus size={16}/> Save expense</button></div></article></div>,document.body)}
    </>}
    {tab==='categories'&&<>
      <div className="filterbar salary-filter">
        <label>Search<input value={categorySearch} onChange={e=>setCategorySearch(e.target.value)} placeholder="Code, category, description"/></label>
        <button type="button" className="outline" onClick={()=>setCategorySearch('')}>Clear Filters</button>
        <button type="button" className="primary" onClick={()=>{setCategoryNotice('');setCategoryForm({code:'',name:'',description:''});setShowCategoryForm(true);}}><Plus size={16}/> Add category</button>
      </div>
      <Table paged sortable title="Category head list" copy="These categories are used in expense entry." headers={['CODE','CATEGORY','DESCRIPTION']} rows={filteredCategories} actions={row=>{const category=categories.find(c=>c[0]===row[0]);return category?<button type="button" className="danger-btn" onClick={()=>deleteCategory(category)}><Trash2 size={14}/> Delete</button>:null;}}/>
      {showCategoryForm&&createPortal(<div className="stock-modal-overlay expenses-modal-overlay" onClick={()=>setShowCategoryForm(false)}><article className="card measurement-form entry-modal" role="dialog" aria-modal="true" aria-label="Add category" onClick={e=>e.stopPropagation()}><div className="form-title"><div><h2>Add category head</h2><p>Add expense categories once. They will appear in Add Expense and filter dropdowns.</p></div><button type="button" className="outline" onClick={()=>setShowCategoryForm(false)}>Close</button></div><div className="form-grid"><label>Category code<input value={categoryForm.code} onChange={e=>setCategoryForm({...categoryForm,code:e.target.value})} placeholder="Example: CAT-010"/></label><label>Category name<input autoFocus value={categoryForm.name} onChange={e=>setCategoryForm({...categoryForm,name:e.target.value})} placeholder="Example: Needle purchase"/></label><label className="wide">Description<input value={categoryForm.description} onChange={e=>setCategoryForm({...categoryForm,description:e.target.value})} placeholder="Optional"/></label></div><div className="form-actions"><button type="button" className="outline" onClick={()=>setShowCategoryForm(false)}>Cancel</button><button type="button" className="primary" onClick={addCategory}><Save size={16}/> Save category</button></div></article></div>,document.body)}
    </>}
  </section>;
}
