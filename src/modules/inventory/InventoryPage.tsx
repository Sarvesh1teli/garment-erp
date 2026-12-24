import { PurchaseFields, emptyPurchaseFields } from '../../shared/PurchaseViews';
import { isJobReadyStock, jobReadyBalance } from '../../shared/jobReadyStock';
import { useJobWork } from '../../shared/JobWorkContext';
import { createPortal } from 'react-dom';
import { GarmentInvoiceSmsButton } from '../../shared/GarmentInvoiceSmsButton';
import { ReadyGarmentInventory, StockMovementHistory } from '../../shared/CommerceViews';
import { readyBalances, isRetailRecord } from '../../shared/commerce';
import { garmentNamesForGender } from '../../shared/garmentCatalog';
import { useGarmentTypes } from '../../shared/GarmentTypes';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowLeft, Boxes, Camera, FileText, GraduationCap, ListPlus, MessageSquare, Pencil, Plus, Printer, Save, ShoppingBag, Trash2, Truck, Users, X } from 'lucide-react';
import type { CompanySettings } from '../settings/SettingsPage';
import type { CustomerStock, GarmentUnitSettings, Invoice, School, SchoolBarcode, SchoolStock, StockSale, Student } from '../../shared/types';
import { defaultGarmentUnitSettings } from '../../shared/defaults';
import { COMMON_STOCK, allocateCommonStock, createReadyStockBatch, isCommonStock } from '../../shared/commonStock';
import { InvoiceDocument } from '../billing/BillingPaymentsPage';
import { CompanyPrintHeader, PrintPreview, BarcodeImage, BarcodeScannerModal, SalaryPrintFooter, Stats, Table } from '../../shared/ui';
import { API_BASE_URL, consolidateStockSales, getStoredTenantId, money } from '../../shared/utils';
import { displayDate } from '../../shared/dateDisplay';
import { AttachmentPreviewModal, readAndCompressAttachment, type AttachmentData } from '../../shared/attachmentUtils';
import { addMaterialSalePayment, materialSalePaid, materialSalePending, nextMaterialSaleNumber, type MaterialSale, type MaterialSalePayment } from '../../shared/materialSales';
import { useCommerceState, useCommerce } from '../../shared/CommerceContext';
import { matchesActiveUnit, resolvedActiveUnit, useGarmentUnit } from '../../shared/GarmentUnitContext';
import { SmsComposerModal, type SmsDraft } from '../../shared/SmsComposerModal';
import { formatMaterialSaleSms, formatStockOutSms, sendSmsViaGateway, type SmsLanguage } from '../../shared/sms';
import { addMaterialVariants, editMaterialVariant, formatMaterialAvailableQty, materialQuantitySummary, materialKey, materialPackInfo, moveMaterialStock, nextMaterialEntryNumber, nextMaterialItemCode, type MaterialRow } from '../../shared/materialStock';

type InventoryItem=MaterialRow|[string,string,string,string];
type StockInRow=[string,string,string,string,string,string,string,string]|[string,string,string,string,string,string,string]|[string,string,string,string,string,string];
type StockOutRow=[string,string,string,string,string,string,string,string]|[string,string,string,string,string,string,string]|[string,string,string,string,string,string];
type InventoryTab='stock'|'in'|'out'|'items';
type StockInTab='add'|'school'|'barcode'|'customer';
type StockOutTab='general'|'school'|'customer';
type StockView='material'|'school'|'customer';
type PartyKind='School'|'Customer';
type PartyForm={type:PartyKind;date:string;party:string;gender:string;className:string;garment:string;size:string;count:number;remarks:string;customGarment:string;customSize:string};
type BatchStockRow={gender:string;garment:string;size:string;count:number;customGarment:string;customSize:string};
const emptyBatchRow=():BatchStockRow=>({gender:'Boys',garment:'Shirt',size:'',count:0,customGarment:'',customSize:''});
type SaleForm={type:PartyKind;date:string;party:string;gender:string;garment:string;size:string;count:number;rate:number|string;remarks:string;customGarment:string;customSize:string;invoiceNo:string};

const defaultItems:InventoryItem[]=[];
const defaultStockIn:StockInRow[]=[];
const defaultStockOut:StockOutRow[]=[];
const defaultGarments=['Shirt','Half Pant','Full Pant','Blouse','Skirt','Track Suit','Jacket','Suit Pant'];

const defaultSizes=['24','26','28','30','32','34','36','38','40','42','S','M','L','XL','XXL','Free Size'];
const today=()=>new Date().toISOString().slice(0,10);
const sortSizes=(a:string,b:string)=>{const na=Number(a),nb=Number(b);if(!Number.isNaN(na)&&!Number.isNaN(nb))return na-nb;if(!Number.isNaN(na))return -1;if(!Number.isNaN(nb))return 1;return a.localeCompare(b)};
const emptyPartyForm=():PartyForm=>({type:'School',date:today(),party:'',gender:'Boys',className:'',garment:defaultGarments[0],size:'',count:0,remarks:'',customGarment:'',customSize:''});
const emptySaleForm=():SaleForm=>({type:'School',date:today(),party:'',gender:'Boys',garment:'',size:'',count:0,rate:0,remarks:'',customGarment:'',customSize:'',invoiceNo:''});

export function InventoryPage({company,customers,schools,navParams,onNavigate,unitSettings=defaultGarmentUnitSettings}:{company:CompanySettings;customers:string[][];schools:School[];navParams?:Record<string,unknown>|null;onNavigate?:(page:string,params?:Record<string,unknown>)=>void;unitSettings?:GarmentUnitSettings}){
  const multiUnit=Boolean(unitSettings.enabled&&unitSettings.units.length>0);
  const unitOptions=unitSettings.units||[];
  const catalog=useGarmentTypes();
  const [tab,setTab]=useState<InventoryTab>('stock');
  const [stockView,setStockView]=useState<StockView>('material');
  const [inTab,setInTab]=useState<StockInTab>('add');
  const [outTab,setOutTab]=useState<StockOutTab>('general');
  const commerce=useCommerce();
  const [workspace,setWorkspace]=useState<'ready'|'materials'|'movements'|'legacy'>(commerce?'ready':'materials');
  const [smsLanguage,setSmsLanguage]=useState<SmsLanguage>('english');
  const [stockSmsContext,setStockSmsContext]=useState<Parameters<typeof formatStockOutSms>[0]|null>(null);
  const [smsDraft,setSmsDraft]=useState<SmsDraft|null>(null);
  const [sendingSms,setSendingSms]=useState(false);

  const [items,setItems]=useCommerceState<InventoryItem[]>('garment-inventory-items',defaultItems);
  const [stockIn,setStockIn]=useCommerceState<StockInRow[]>('garment-stock-in',defaultStockIn);
  const [stockOut,setStockOut]=useCommerceState<StockOutRow[]>('garment-stock-out',defaultStockOut);
  const [customGarments,setCustomGarments]=useCommerceState<string[]>('garment-inventory-custom-garments',[]);
  const [customSizes,setCustomSizes]=useCommerceState<string[]>('garment-inventory-custom-sizes',[]);
  const [schoolStock,setSchoolStock]=useCommerceState<SchoolStock[]>('garment-school-stock',[]);
  const [customerStock,setCustomerStock]=useCommerceState<CustomerStock[]>('garment-customer-stock',[]);
  const [sales,setSales]=useCommerceState<StockSale[]>('garment-stock-sales',[]);
  useEffect(() => {
    if (sales.length > 1) {
      const seen = new Set<string>();
      const hasDuplicates = sales.some(s => {
        const inv = s.invoiceNo?.trim();
        if (inv && inv !== '-') {
          if (seen.has(inv)) return true;
          seen.add(inv);
        }
        return false;
      });
      if (hasDuplicates) {
        setSales(current => consolidateStockSales(current));
      }
    }
  }, [sales, setSales]);
  const [invoices,setInvoices]=useCommerceState<Invoice[]>('garment-invoices',[]);
  const [students]=useCommerceState<Student[]>('garment-students',[]);
const [schoolBarcodes,setSchoolBarcodes]=useCommerceState<SchoolBarcode[]>('garment-school-barcodes',[]);
const currentYear=()=>{const y=new Date().getFullYear();return `${y}-${String(y+1).slice(2)}`;
};
const [barcodeForm,setBarcodeForm]=useState({school:'',year:currentYear(),shortTime:'',size:'28',garmentType:'Shirt',gender:'Boys'});
const [showGenerateBarcode,setShowGenerateBarcode]=useState(false);
const [viewBarcode,setViewBarcode]=useState<SchoolBarcode|null>(null);
const [editBarcode,setEditBarcode]=useState<SchoolBarcode|null>(null);
const [confirmDeleteBarcode,setConfirmDeleteBarcode]=useState<SchoolBarcode|null>(null);
const [barcodeFilterSchool,setBarcodeFilterSchool]=useState('');
const [barcodeFilterYear,setBarcodeFilterYear]=useState('');
const [showBarcodeScanner,setShowBarcodeScanner]=useState(false);
const [scanForSale,setScanForSale]=useState(false);
const [openBarcodeAction,setOpenBarcodeAction]=useState<string|null>(null);
const [selectedBarcodes,setSelectedBarcodes]=useState<Set<string>>(new Set());
const [dropdownPos,setDropdownPos]=useState<{top:number;left:number}|null>(null);
const [printBarcodes,setPrintBarcodes]=useState<SchoolBarcode[]|null>(null);
const [scanCounts,setScanCounts]=useState<Record<string,number>>({});
const [scanHistory,setScanHistory]=useState<{barcode:string;time:string}[]>([]);
  const [form,setForm]=useState({date:today(),item:items[0]?.[1]||'',subcategory:'',qty:0,vendor:'',remarks:''});
  const [stockInUnitMode,setStockInUnitMode]=useState<'base'|'pack'>('base');
  const [itemForm,setItemForm]=useState({code:'',name:'',subcategory:'',unit:'Piece',openingQty:0,packUnit:'',packSize:0});
  const [itemVariants,setItemVariants]=useState([{name:'',openingQty:0}]);
  const [itemError,setItemError]=useState('');
  const [showAddItem,setShowAddItem]=useState(false);
  const [itemMenu,setItemMenu]=useState<{row:MaterialRow;top:number;left:number}|null>(null);
  const [editItem,setEditItem]=useState<{original:MaterialRow;code:string;name:string;subcategory:string;unit:string;packUnit:string;packSize:number;quantity:number}|null>(null);
  const [editItemError,setEditItemError]=useState('');
  const [editUnitConfirm,setEditUnitConfirm]=useState(false);
  const [itemDelete,setItemDelete]=useState<{item:InventoryItem;blocked:boolean}|null>(null);
  const [stockInMenu,setStockInMenu]=useState<{row:[string,string,string,string,string,string,string];top:number;left:number}|null>(null);
  const [viewStockInEntry,setViewStockInEntry]=useState<[string,string,string,string,string,string,string]|null>(null);
  const [editStockInEntry,setEditStockInEntry]=useState<{original:[string,string,string,string,string,string,string];date:string;qty:number;vendor:string;remarks:string;garmentUnit:string}|null>(null);
  const [editStockInError,setEditStockInError]=useState('');
  const [editPurchaseStockIn,setEditPurchaseStockIn]=useState<{purchaseId:string;number:string;item:string;subcategory:string;unit:string;quantity:number;rate:number;reason:string}|null>(null);
  const [editPurchaseError,setEditPurchaseError]=useState('');
  const [stockInConfirm,setStockInConfirm]=useState<{row:[string,string,string,string,string,string,string];blockedTitle?:string;blockedReason?:string}|null>(null);
  const [materialSales,setMaterialSales]=useCommerceState<MaterialSale[]>('garment-material-sales',[]);
  const [materialOutPurpose,setMaterialOutPurpose]=useState('');
  const [materialOutCustomer,setMaterialOutCustomer]=useState('');
  const [stockOutSaleMode,setStockOutSaleMode]=useState<'production'|'sale'>('production');
  const [stockOutSaleForm,setStockOutSaleForm]=useState({customer:'',customerPhone:'',customerAddress:'',rate:0,gstPercent:0,paid:0,mode:'Cash',proofFile:'',proofFileName:''});
  const [stockOutMenu,setStockOutMenu]=useState<{row:StockOutRow;top:number;left:number}|null>(null);
  const [viewStockOutEntry,setViewStockOutEntry]=useState<StockOutRow|null>(null);
  const [selectedMaterialSaleId,setSelectedMaterialSaleId]=useState<string|null>(null);
  const [salePaymentDraft,setSalePaymentDraft]=useState<MaterialSalePayment|null>(null);
  const [salePaymentError,setSalePaymentError]=useState('');
  const [editStockOutEntry,setEditStockOutEntry]=useState<{original:StockOutRow;date:string;qty:number;remarks:string;garmentUnit:string;customer:string;customerPhone:string;rate:number;gstPercent:number}|null>(null);
  const [editStockOutError,setEditStockOutError]=useState('');
  const [stockOutConfirm,setStockOutConfirm]=useState<{row:StockOutRow;blockedTitle?:string;blockedReason?:string}|null>(null);
  const [showStockOutPrint,setShowStockOutPrint]=useState(false);
  const [printMaterialSale,setPrintMaterialSale]=useState<MaterialSale|null>(null);
  const [previewMaterialAttachment,setPreviewMaterialAttachment]=useState<AttachmentData | null>(null);
  const [materialSaleSmsTarget,setMaterialSaleSmsTarget]=useState<MaterialSale|null>(null);
  const [materialSaleSmsDraft,setMaterialSaleSmsDraft]=useState<SmsDraft|null>(null);
  const [materialSaleSmsNotice,setMaterialSaleSmsNotice]=useState('');
  const [materialSaleSmsSending,setMaterialSaleSmsSending]=useState(false);
  const openMaterialSaleSms=(sale:MaterialSale)=>{
    const paid=materialSalePaid(sale);
    const pending=materialSalePending(sale);
    const custPhone=sale.customerPhone||customers.find(c=>c[1]===sale.customer)?.[2]||'';
    setMaterialSaleSmsNotice('');
    setMaterialSaleSmsTarget(sale);
    setMaterialSaleSmsDraft({
      recipientName:sale.customer,
      recipientPhone:custPhone&&custPhone!=='-'?custPhone:'',
      title:sale.number,
      message:formatMaterialSaleSms({customerName:sale.customer,billNo:sale.number,date:displayDate(sale.date),item:sale.item,subcategory:sale.subcategory,quantity:sale.quantity,unit:sale.unit,total:sale.total,paid,pending,companyName:company.name,language:smsLanguage}),
    });
  };
  useEffect(()=>{
    if(!stockOutMenu)return;
    const close=()=>setStockOutMenu(null);
    const key=(event:KeyboardEvent)=>{if(event.key==='Escape')close()};
    window.addEventListener('click',close);
    window.addEventListener('scroll',close,true);
    window.addEventListener('resize',close);
    window.addEventListener('keydown',key);
    return()=>{window.removeEventListener('click',close);window.removeEventListener('scroll',close,true);window.removeEventListener('resize',close);window.removeEventListener('keydown',key);};
  },[stockOutMenu]);
  useEffect(()=>{if(!stockInConfirm)return;const close=(event:KeyboardEvent)=>{if(event.key==='Escape')setStockInConfirm(null)};window.addEventListener('keydown',close);return()=>window.removeEventListener('keydown',close);},[stockInConfirm]);
  useEffect(()=>{
    if(!stockInMenu)return;
    const close=()=>setStockInMenu(null);
    const key=(event:KeyboardEvent)=>{if(event.key==='Escape')close()};
    window.addEventListener('click',close);
    window.addEventListener('scroll',close,true);
    window.addEventListener('resize',close);
    window.addEventListener('keydown',key);
    return()=>{window.removeEventListener('click',close);window.removeEventListener('scroll',close,true);window.removeEventListener('resize',close);window.removeEventListener('keydown',key);};
  },[stockInMenu]);
  useEffect(()=>{if(!itemDelete)return;const close=(event:KeyboardEvent)=>{if(event.key==='Escape')setItemDelete(null)};window.addEventListener('keydown',close);return()=>window.removeEventListener('keydown',close);},[itemDelete]);
  useEffect(()=>{
    if(!itemMenu)return;
    const close=()=>setItemMenu(null);
    const key=(event:KeyboardEvent)=>{if(event.key==='Escape')close()};
    window.addEventListener('click',close);
    window.addEventListener('scroll',close,true);
    window.addEventListener('resize',close);
    window.addEventListener('keydown',key);
    return()=>{window.removeEventListener('click',close);window.removeEventListener('scroll',close,true);window.removeEventListener('resize',close);window.removeEventListener('keydown',key)};
  },[itemMenu]);

  const [itemFilter,setItemFilter]=useState('');
  const [itemSubcategoryFilter,setItemSubcategoryFilter]=useState('');
  const [itemUnitFilter,setItemUnitFilter]=useState('');
  useEffect(()=>{
    if(!showAddItem)return;
    const close=(event:KeyboardEvent)=>{if(event.key==='Escape')setShowAddItem(false);};
    window.addEventListener('keydown',close);
    return()=>window.removeEventListener('keydown',close);
  },[showAddItem]);
  const [partyForm,setPartyForm]=useState<PartyForm>(emptyPartyForm());
  const [extraStockRows,setExtraStockRows]=useState<BatchStockRow[]>([]);
  const [stockFormError,setStockFormError]=useState('');
  const [selectedCommonIds,setSelectedCommonIds]=useState<Set<string>>(new Set());
  const [allocationForm,setAllocationForm]=useState<{school:string;date:string;className:string;remarks:string;rows:{sourceId:string;count:number}[]}|null>(null);
  const [allocationError,setAllocationError]=useState('');
  const allocationLock=useRef(false);
  const [saleForm,setSaleForm]=useState<SaleForm>(emptySaleForm());

  const handledNavRef=useRef<string|null>(null);
  useEffect(()=>{
    const navKey=JSON.stringify(navParams);
    if(!navParams||handledNavRef.current===navKey)return;
    setWorkspace('legacy');
    handledNavRef.current=navKey;

    if(navParams?.stockView==='out'||navParams?.outTab==='school'){
      setTab('out');
      setOutTab('school');
      if(navParams?.party){
        const partyName=String(navParams.party);
        setOutParty(partyName);
        const gName=navParams?.garment ? String(navParams.garment) : '';
        const girlsStock=schoolStock.some(s=>s.school===partyName&&(!gName||s.garment===gName)&&s.gender==='Girls');
        const isGirlsGarment=['Skirt','Frock','Salwar','Pinafore','Top','Churidar','Blouse'].includes(gName);
        const autoGender=navParams?.gender ? String(navParams.gender) : (girlsStock||isGirlsGarment?'Girls':'Boys');
        setSaleForm(f=>({
          ...f,
          type:'School',
          party:partyName,
          gender:autoGender,
          garment:gName||f.garment,
          size:navParams?.size ? String(navParams.size) : f.size,
          count:navParams?.count ? Number(navParams.count) : f.count
        }));
        setShowIssueStockModal(true);
      }
    }else if(navParams?.stockView==='ready'||navParams?.stockView==='in'){
      setTab('in');
      setInTab('school');
      if(navParams?.party){
        const partyName=String(navParams.party);
        const gName=navParams?.garment ? String(navParams.garment) : '';
        const sizeName=navParams?.size ? String(navParams.size) : '';
        const countVal=navParams?.count ? Number(navParams.count) : 1;
        const genderVal=navParams?.gender ? String(navParams.gender) : 'Boys';
        const isKnownGarment=garments.some(g=>g.toLowerCase()===gName.toLowerCase());
        const isKnownSize=allSizes.includes(sizeName);

        setPartyForm(f=>({
          ...f,
          type:'School',
          party:partyName,
          gender:genderVal,
          garment:isKnownGarment||!gName?gName||f.garment:'Other',
          customGarment:isKnownGarment?'':gName,
          size:isKnownSize||!sizeName?sizeName||f.size:'Custom',
          customSize:isKnownSize?'':sizeName,
          count:countVal
        }));
        setShowPartyStock(true);
      }
    }
  },[navParams]);
  const [previewInvoice,setPreviewInvoice]=useState<Invoice|null>(null);
  const [message,setMessage]=useState('');
  const [summaryParty,setSummaryParty]=useState('');
  const [summaryType,setSummaryType]=useState<PartyKind>('School');
  const [entriesGender,setEntriesGender]=useState('');
  const [entriesGarment,setEntriesGarment]=useState('');
  const [entriesSize,setEntriesSize]=useState('');
  const [entriesYear,setEntriesYear]=useState(String(new Date().getFullYear()));
  const [entriesSchool,setEntriesSchool]=useState('');
  const [showScanStockInModal,setShowScanStockInModal]=useState(false);
  const [openStockAction,setOpenStockAction]=useState<string|null>(null);
  const [stockDropdownPos,setStockDropdownPos]=useState<{top:number;left:number}|null>(null);
  const [viewStockEntry,setViewStockEntry]=useState<SchoolStock|null>(null);
  const [outYear,setOutYear]=useState('');
  const [outParty,setOutParty]=useState('');
  const [outGender,setOutGender]=useState('');
  const [outGarment,setOutGarment]=useState('');
  const [outSize,setOutSize]=useState('');
  const [materialSubcategory,setMaterialSubcategory]=useState('');
  const [materialItem,setMaterialItem]=useState('');
  const [materialUnit,setMaterialUnit]=useState('');
  const [materialInYear,setMaterialInYear]=useState(String(new Date().getFullYear()));
  const [materialInVendor,setMaterialInVendor]=useState('');
  const [purchaseFields,setPurchaseFields]=useState(emptyPurchaseFields);
  const purchaseRequest=useRef('');
  const purchaseLock=useRef(false);
  const [showMaterialStockIn,setShowMaterialStockIn]=useState(false);
  const [showMaterialStockOut,setShowMaterialStockOut]=useState(false);
  const [materialError,setMaterialError]=useState('');
  useEffect(()=>{
    if(!showMaterialStockIn)return;
    const close=(event:KeyboardEvent)=>{if(event.key==='Escape')setShowMaterialStockIn(false);};
    window.addEventListener('keydown',close);
    return()=>window.removeEventListener('keydown',close);
  },[showMaterialStockIn]);
  const [materialSearch,setMaterialSearch]=useState('');
  const [materialInItem,setMaterialInItem]=useState('');
  const [materialInSubcat,setMaterialInSubcat]=useState('');
  const [materialOutItem,setMaterialOutItem]=useState('');
  const [materialOutSubcategory,setMaterialOutSubcategory]=useState('');
  const [materialOutFrom,setMaterialOutFrom]=useState('');
  const [materialOutTo,setMaterialOutTo]=useState('');
  const { activeUnit } = useGarmentUnit();
  const [materialOutUnit,setMaterialOutUnit]=useState(activeUnit);
  const [stockOutGarmentUnit,setStockOutGarmentUnit]=useState('');
  const [materialGarmentUnit,setMaterialGarmentUnit]=useState(()=>activeUnit||'');
  useEffect(()=>{setMaterialGarmentUnit(activeUnit||'');},[activeUnit]);
  const [materialInUnit,setMaterialInUnit]=useState(activeUnit);
  useEffect(()=>{setMaterialInUnit(activeUnit);setMaterialOutUnit(activeUnit);},[activeUnit]);
  const [stockInGarmentUnit,setStockInGarmentUnit]=useState('');
  const [editEntry,setEditEntry]=useState<SchoolStock|CustomerStock|null>(null);
  const [confirmStock,setConfirmStock]=useState<SchoolStock|null>(null);
  const jobWork=useJobWork();
  const [confirmManualJobStock,setConfirmManualJobStock]=useState(false);
  const [showPartyStock,setShowPartyStock]=useState(false);
  useEffect(()=>{if(showPartyStock)setConfirmManualJobStock(false);},[showPartyStock]);
  const [showIssueStockModal,setShowIssueStockModal]=useState(false);
  const garments=catalog.names;
  const allSizes=Array.from(new Set([...defaultSizes,...customSizes,...schoolStock.map(row=>row.size),...customerStock.map(row=>row.size),...sales.flatMap(sale=>sale.items?.map(item=>item.size)||[sale.size]),...[partyForm,...extraStockRows].filter(row=>row.size==='Custom').map(row=>row.customSize)].map(size=>String(size||'').trim()).filter(Boolean))).sort(sortSizes);
  const rememberSizes=(sizes:string[])=>setCustomSizes(current=>Array.from(new Set([...current,...sizes.map(size=>size.trim()).filter(size=>size&&!defaultSizes.includes(size))])).sort(sortSizes));

  const normalizedItems=useMemo(()=>items.map(item=>item.length===4?[item[0],item[1],'-',item[2],item[3]] as MaterialRow:item as MaterialRow),[items]);
  const materialHeads=useMemo(()=>Array.from(new Map(normalizedItems.map(row=>[row[1],row])).values()),[normalizedItems]);
  const selectedSubcategories=normalizedItems.filter(row=>row[1]===form.item);
  const hasOldItemRows=useMemo(()=>items.some(item=>item.length===4),[items]);
  useEffect(()=>{if(hasOldItemRows)setItems(normalizedItems)},[hasOldItemRows,normalizedItems,setItems]);
  useEffect(()=>{
    if(normalizedItems.some(item=>item[1]===form.item&&item[2]===form.subcategory))return;
    const next=normalizedItems.find(item=>item[1]===form.item)||normalizedItems[0];
    const item=next?.[1]||'',subcategory=next?.[2]||'';
    setForm(current=>current.item===item&&current.subcategory===subcategory?current:{...current,item,subcategory});
  },[normalizedItems,form.item,form.subcategory]);

  const selectedItem=normalizedItems.find(item=>item[1]===form.item&&item[2]===form.subcategory);
  const selectedPack=materialPackInfo(selectedItem);
  const effectiveStockInQty=selectedPack&&stockInUnitMode==='pack'?Number((form.qty*selectedPack.packSize).toPrecision(15)):form.qty;
  const selectedSubcategory=form.subcategory;
  const changeStockItem=(itemName:string)=>{const nextItem=normalizedItems.find(item=>item[1]===itemName);setForm(current=>({...current,item:itemName,subcategory:nextItem?.[2]||''}));setStockInUnitMode('base');setMaterialError('');};
  const legacyCategory=(name:string)=>{const rows=normalizedItems.filter(r=>r[1]===name);return rows.length===1?rows[0][2]:'-';};
  const normalizedStockIn=useMemo(()=>stockIn.map(row=>row.length===6?[row[0],row[1],row[2],legacyCategory(row[2]),row[3],row[4],row[5]]:row),[stockIn,normalizedItems]);
  const normalizedStockOut=useMemo(()=>stockOut.map(row=>row.length===6?[row[0],row[1],row[2],legacyCategory(row[2]),row[3],row[4],row[5]]:row),[stockOut,normalizedItems]);
  const addStockIn=()=>{
    try{
      if(!selectedItem||!form.date||!Number.isFinite(form.qty)||form.qty<=0||!Number.isFinite(effectiveStockInQty)||effectiveStockInQty<=0)throw Error('Select an item, subcategory, date and quantity greater than zero.');
      const packNote=selectedPack&&stockInUnitMode==='pack'?`${form.qty} ${selectedPack.packUnit} × ${selectedPack.packSize}`:'';
      const remarksWithPack=packNote?(form.remarks.trim()?`${form.remarks.trim()} (${packNote})`:packNote):(form.remarks||'-');
      if(purchaseFields.enabled){
        if(purchaseLock.current)return;
        purchaseLock.current=true;
        try{
          if(!commerce)throw Error('Purchase recording is unavailable.');
          if(!Number.isFinite(purchaseFields.paid)||purchaseFields.paid<0)throw Error('Enter a valid paid amount.');
          commerce.savePurchase({id:purchaseRequest.current,date:form.date,item:form.item,subcategory:selectedSubcategory,quantity:effectiveStockInQty,...(selectedPack&&stockInUnitMode==='pack'?{packUnit:selectedPack.packUnit,packQuantity:form.qty,packRate:purchaseFields.rate,rate:Math.round(((form.qty*purchaseFields.rate)/effectiveStockInQty)*10000)/10000}:{rate:purchaseFields.rate}),vendorId:purchaseFields.vendorId,manualVendorName:purchaseFields.vendorId==='__new__'?purchaseFields.manualVendorName:undefined,manualVendorPhone:purchaseFields.vendorId==='__new__'?purchaseFields.manualVendorPhone:undefined,bill:purchaseFields.bill,...(purchaseFields.billFile?{billFile:purchaseFields.billFile,billFileName:purchaseFields.billFileName}:{}),...(multiUnit&&stockInGarmentUnit?{garmentUnit:stockInGarmentUnit}:{}),remarks:remarksWithPack==='-'?'':remarksWithPack,payments:purchaseFields.paid>0?[{id:purchaseRequest.current+'-payment',date:form.date,amount:purchaseFields.paid,mode:purchaseFields.mode,expenseId:purchaseFields.expenseId||undefined,...(purchaseFields.proofFile?{proofFile:purchaseFields.proofFile,proofFileName:purchaseFields.proofFileName}:{})}]:[]});
          setShowMaterialStockIn(false);setPurchaseFields(emptyPurchaseFields());setForm({...form,qty:0,remarks:''});setStockInUnitMode('base');setMaterialError('');setMessage('Material purchase and payment saved.');return;
        }finally{purchaseLock.current=false;}
      }
      const next=moveMaterialStock(normalizedItems,form.item,selectedSubcategory,effectiveStockInQty);
      const inUnitVal=multiUnit?stockInGarmentUnit:'';
      setStockIn(current=>[inUnitVal?[nextMaterialEntryNumber(current,'SIN'),form.date,form.item,selectedSubcategory,String(effectiveStockInQty),form.vendor.trim(),remarksWithPack,inUnitVal]:[nextMaterialEntryNumber(current,'SIN'),form.date,form.item,selectedSubcategory,String(effectiveStockInQty),form.vendor.trim(),remarksWithPack],...current]);
      setItems(next);setForm({...form,qty:0,remarks:''});setStockInUnitMode('base');setMaterialError('');setShowMaterialStockIn(false);setMessage('Material stock added.');
    }catch(e){setMaterialError(e instanceof Error?e.message:'Unable to add stock.');}
  };
  const openEditStockIn=(row:[string,string,string,string,string,string,string])=>{
    if(row[0].startsWith('PIN-PUR-')){
      const purchase=commerce?.purchases.find(p=>`PIN-${p.number}`===row[0]);
      if(!purchase){
        setStockInConfirm({row,blockedTitle:'Cannot edit stock-in entry',blockedReason:`Purchase record for ${row[0]} was not found.`});
        return;
      }
      setEditPurchaseError('');
      setEditPurchaseStockIn({purchaseId:purchase.id,number:purchase.number,item:purchase.item,subcategory:purchase.subcategory,unit:purchase.unit,quantity:purchase.quantity,rate:purchase.rate,reason:''});
      return;
    }
    setEditStockInError('');
    setEditStockInEntry({original:row,date:row[1],qty:Number(row[4]||0),vendor:row[5]||'',remarks:row[6]==='-'?'':row[6]||'',garmentUnit:(row as string[])[7]||''});
  };
  const saveEditStockIn=()=>{
    if(!editStockInEntry)return;
    const {original,date,qty,vendor,remarks,garmentUnit}=editStockInEntry;
    if(!date||!Number.isFinite(qty)||qty<=0){setEditStockInError('Enter a valid date and quantity greater than zero.');return;}
    const oldQty=Number(original[4]||0);
    const delta=qty-oldQty;
    try{
      const next=delta!==0?moveMaterialStock(normalizedItems,original[2],original[3],delta):normalizedItems;
      setStockIn(normalizedStockIn.map(r=>r[0]===original[0]?(multiUnit?(garmentUnit?[r[0],date,r[2],r[3],String(qty),vendor.trim(),remarks.trim()||'-',garmentUnit]:[r[0],date,r[2],r[3],String(qty),vendor.trim(),remarks.trim()||'-']):(r[7]?[r[0],date,r[2],r[3],String(qty),vendor.trim(),remarks.trim()||'-',r[7]]:[r[0],date,r[2],r[3],String(qty),vendor.trim(),remarks.trim()||'-'])):r) as StockInRow[]);
      setItems(next);
      setEditStockInEntry(null);
      setEditStockInError('');
      setMessage('Material stock-in entry updated.');
    }catch(e){setEditStockInError(e instanceof Error?e.message:'Unable to update stock-in entry.');}
  };
  const requestDeleteStockIn=(row:[string,string,string,string,string,string,string])=>{
    const entryQty=Number(row[4]||0);
    const currentItem=normalizedItems.find(it=>materialKey(it[1],it[2])===materialKey(row[2],row[3]));
    const available=Number(currentItem?.[4]||0);
    if(available<entryQty){
      setStockInConfirm({row,blockedReason:`${row[2]} (${row[3]==='-'?'General':row[3]}) currently has only ${available} in stock, which is less than this entry's ${entryQty}. Because part of this stock has already been issued or used, it cannot be deleted.`});
      return;
    }
    setStockInConfirm({row});
  };
  const confirmDeleteStockIn=()=>{
    if(!stockInConfirm||stockInConfirm.blockedReason)return;
    const {row}=stockInConfirm;
    if(row[0].startsWith('PIN-PUR-')){
      const purchase=commerce?.purchases.find(p=>`PIN-${p.number}`===row[0]);
      if(!purchase){setStockInConfirm({row,blockedReason:`Purchase record for ${row[0]} was not found.`});return;}
      try{
        commerce!.deletePurchase(purchase.id);
        setStockInConfirm(null);
        setMessage(`Purchase ${purchase.number} (${row[0]}) reversed and stock deducted.`);
      }catch(e){setStockInConfirm({row,blockedReason:e instanceof Error?e.message:'Unable to reverse purchase.'});}
      return;
    }
    const entryQty=Number(row[4]||0);
    try{
      const next=moveMaterialStock(normalizedItems,row[2],row[3],-entryQty);
      setStockIn(normalizedStockIn.filter(r=>r[0]!==row[0]) as StockInRow[]);
      setItems(next);
      setStockInConfirm(null);
      setMessage('Material stock-in entry deleted.');
    }catch(e){setStockInConfirm({row,blockedReason:e instanceof Error?e.message:'Unable to delete stock-in entry.'});}
  };
  const addStockOut=()=>{
    try{
      if(!selectedItem||!form.date||!Number.isFinite(form.qty)||form.qty<=0)throw Error('Select an item, subcategory, date and quantity greater than zero.');
      const unitVal=multiUnit?(activeUnit?(activeUnit==='__common__'?'':activeUnit):stockOutGarmentUnit):'';
      const unitScope=multiUnit?(unitVal||'__common__'):'';
      const availForUnit=availableQtyForUnitScope(form.item,selectedSubcategory,Number(selectedItem[4]||0),unitScope);
      if(form.qty>availForUnit+0.0001)throw Error(`Only ${availForUnit} ${selectedItem[3]} available for ${unitVal||'Common / Unassigned'}.`);
      const entryId=nextMaterialEntryNumber(stockOut,'SOUT');
      if(stockOutSaleMode==='sale'){
        const cust=stockOutSaleForm.customer.trim();
        if(!cust)throw Error('Enter or select a customer name for material sale.');
        if(!Number.isFinite(stockOutSaleForm.rate)||stockOutSaleForm.rate<=0)throw Error('Enter a selling rate greater than zero.');
        const gstPct=Math.max(0,Number(stockOutSaleForm.gstPercent)||0);
        const subtotal=Math.round(form.qty*stockOutSaleForm.rate*100)/100;
        const gstAmt=Math.round(subtotal*gstPct)/100;
        const total=Math.round((subtotal+gstAmt)*100)/100;
        const paid=Math.max(0,Number(stockOutSaleForm.paid)||0);
        if(paid>total+0.001)throw Error('Paid amount cannot exceed total bill amount.');
        const next=moveMaterialStock(normalizedItems,form.item,selectedSubcategory,-form.qty);
        const saleNo=nextMaterialSaleNumber(materialSales);
        const sale:MaterialSale={
          id:crypto.randomUUID(),
          number:saleNo,
          stockOutId:entryId,
          date:form.date,
          customer:cust,
          customerPhone:stockOutSaleForm.customerPhone.trim()||undefined,
          customerAddress:stockOutSaleForm.customerAddress.trim()||undefined,
          item:form.item,
          subcategory:selectedSubcategory,
          unit:selectedItem[3],
          quantity:form.qty,
          rate:stockOutSaleForm.rate,
          gstPercent:gstPct,
          subtotal,
          gstAmount:gstAmt,
          total,
          ...(unitVal?{garmentUnit:unitVal}:{}),
          remarks:form.remarks.trim()||'-',
          payments:paid>0?[{id:crypto.randomUUID(),date:form.date,amount:Math.round(paid*100)/100,mode:stockOutSaleForm.mode||'Cash',...(stockOutSaleForm.proofFile?{proofFile:stockOutSaleForm.proofFile,proofFileName:stockOutSaleForm.proofFileName}:{})}]:[],
        };
        const remarkLabel=`${saleNo} · ${cust}${form.remarks.trim()?` (${form.remarks.trim()})`:''}`;
        setMaterialSales(current=>[sale,...current]);
        setStockOut(current=>[unitVal?[entryId,form.date,form.item,selectedSubcategory,String(form.qty),remarkLabel,'Sale',unitVal]:[entryId,form.date,form.item,selectedSubcategory,String(form.qty),remarkLabel,'Sale'],...current]);
        setItems(next);
        setForm({...form,qty:0,remarks:''});
        setStockOutSaleForm({customer:'',customerPhone:'',customerAddress:'',rate:0,gstPercent:0,paid:0,mode:'Cash',proofFile:'',proofFileName:''});
        setStockOutSaleMode('production');
        setMaterialError('');setShowMaterialStockOut(false);setPrintMaterialSale(sale);setMessage(`Material sale ${saleNo} recorded.`);
        return;
      }
      const next=moveMaterialStock(normalizedItems,form.item,selectedSubcategory,-form.qty);
      setStockOut(current=>[unitVal?[entryId,form.date,form.item,selectedSubcategory,String(form.qty),form.remarks||'-','Production',unitVal]:[entryId,form.date,form.item,selectedSubcategory,String(form.qty),form.remarks||'-','Production'],...current]);
      setItems(next);setForm({...form,qty:0,remarks:''});setMaterialError('');setShowMaterialStockOut(false);setMessage('Material stock issued.');
    }catch(e){setMaterialError(e instanceof Error?e.message:'Unable to issue stock.');}
  };
  const openEditStockOut=(row:StockOutRow)=>{
    const linkedSale=materialSales.find(s=>s.stockOutId===row[0]);
    setEditStockOutError('');
    setEditStockOutEntry({
      original:row,
      date:row[1],
      qty:Number(row[4]||0),
      remarks:row[5]==='-'?'':(linkedSale?linkedSale.remarks==='-'?'':linkedSale.remarks:(row[5]||'')),
      garmentUnit:row[7]||'',
      customer:linkedSale?.customer||'',
      customerPhone:linkedSale?.customerPhone||'',
      rate:linkedSale?.rate||0,
      gstPercent:linkedSale?.gstPercent||0,
    });
  };
  const saveEditStockOut=()=>{
    if(!editStockOutEntry)return;
    const {original,date,qty,remarks,garmentUnit,customer,customerPhone,rate,gstPercent}=editStockOutEntry;
    if(!date||!Number.isFinite(qty)||qty<=0){setEditStockOutError('Enter a valid date and quantity greater than zero.');return;}
    const linkedSale=materialSales.find(s=>s.stockOutId===original[0]);
    const oldQty=Number(original[4]||0);
    const delta=qty-oldQty;
    try{
      if(linkedSale){
        if(!customer.trim()){setEditStockOutError('Enter customer name.');return;}
        if(!Number.isFinite(rate)||rate<=0){setEditStockOutError('Enter a selling rate greater than zero.');return;}
        const gstPct=Math.max(0,Number(gstPercent)||0);
        const subtotal=Math.round(qty*rate*100)/100;
        const gstAmt=Math.round(subtotal*gstPct)/100;
        const total=Math.round((subtotal+gstAmt)*100)/100;
        const paid=materialSalePaid(linkedSale);
        if(total+0.001<paid){setEditStockOutError(`Total (${money(total)}) cannot be less than already paid (${money(paid)}).`);return;}
        const next=delta!==0?moveMaterialStock(normalizedItems,original[2],original[3],-delta):normalizedItems;
        const remarkLabel=`${linkedSale.number} · ${customer.trim()}${remarks.trim()?` (${remarks.trim()})`:''}`;
        setMaterialSales(cur=>cur.map(s=>s.id===linkedSale.id?{...s,date,quantity:qty,customer:customer.trim(),customerPhone:customerPhone.trim()||undefined,rate,gstPercent:gstPct,subtotal,gstAmount:gstAmt,total,garmentUnit:multiUnit?(garmentUnit||undefined):s.garmentUnit,remarks:remarks.trim()||'-'}:s));
        setStockOut(normalizedStockOut.map(r=>r[0]===original[0]?(multiUnit&&garmentUnit?[r[0],date,r[2],r[3],String(qty),remarkLabel,r[6]||'Sale',garmentUnit]:[r[0],date,r[2],r[3],String(qty),remarkLabel,r[6]||'Sale']):r) as StockOutRow[]);
        setItems(next);
      }else{
        const next=delta!==0?moveMaterialStock(normalizedItems,original[2],original[3],-delta):normalizedItems;
        setStockOut(normalizedStockOut.map(r=>r[0]===original[0]?(multiUnit&&garmentUnit?[r[0],date,r[2],r[3],String(qty),remarks.trim()||'-',r[6]||'Production',garmentUnit]:[r[0],date,r[2],r[3],String(qty),remarks.trim()||'-',r[6]||'Production']):r) as StockOutRow[]);
        setItems(next);
      }
      setEditStockOutEntry(null);
      setEditStockOutError('');
      setMessage('Stock out entry updated.');
    }catch(e){setEditStockOutError(e instanceof Error?e.message:'Unable to update stock out entry.');}
  };
  const requestDeleteStockOut=(row:StockOutRow)=>{
    const linkedSale=materialSales.find(s=>s.stockOutId===row[0]);
    if(linkedSale||row[6]==='Sale'){
      setStockOutConfirm({
        row,
        blockedTitle:'Cannot Delete Linked Stock Out',
        blockedReason:`Entry ${row[0]} is linked to Material Sale ${linkedSale?.number||''}${linkedSale?.customer?` (${linkedSale.customer})`:''} and cannot be deleted.`,
      });
      return;
    }
    setStockOutConfirm({row});
  };
  const confirmDeleteStockOut=()=>{
    if(!stockOutConfirm||stockOutConfirm.blockedReason)return;
    const {row}=stockOutConfirm;
    const entryQty=Number(row[4]||0);
    try{
      const next=moveMaterialStock(normalizedItems,row[2],row[3],entryQty);
      setStockOut(normalizedStockOut.filter(r=>r[0]!==row[0]) as StockOutRow[]);
      setItems(next);
      setStockOutConfirm(null);
      setMessage('Material stock-out entry deleted and stock restored.');
    }catch(e){setStockOutConfirm({row,blockedReason:e instanceof Error?e.message:'Unable to delete stock-out entry.'});}
  };
  const addItem=()=>{
    try{
      const next=addMaterialVariants(normalizedItems,{code:itemForm.code,name:itemForm.name,unit:itemForm.unit,packUnit:itemForm.packUnit,packSize:itemForm.packSize,variants:itemVariants});
      // Freeze old six-column history before adding a second category to its item.
      if(stockIn.some(r=>r.length===6))setStockIn(normalizedStockIn as StockInRow[]);
      if(stockOut.some(r=>r.length===6))setStockOut(normalizedStockOut as StockOutRow[]);
      setItems(next);const added=next[normalizedItems.length];setForm(current=>({...current,item:added[1],subcategory:added[2]}));
      setItemForm({code:'',name:'',subcategory:'',unit:'Piece',openingQty:0,packUnit:'',packSize:0});setItemVariants([{name:'',openingQty:0}]);setItemError('');setShowAddItem(false);setMessage('Item subcategories saved.');
    }catch(e){setItemError(e instanceof Error?e.message:'Unable to save item.');}
  };
  const editFamilyUsed=!!editItem&&[...normalizedStockIn,...normalizedStockOut].some(row=>row[2]===editItem.original[1]);
  const editFamilyStockOutUsed=!!editItem&&normalizedStockOut.some(row=>row[2]===editItem.original[1]);
  const editVariantStockOutUsed=!!editItem&&normalizedStockOut.some(row=>row[2]===editItem.original[1]&&(row[3]===editItem.original[2]||row[3]==='-'));
  const saveItemEdit=(confirmed=false)=>{
    if(!editItem)return;
    try{
      const nextName=editItem.name.trim();
      const nextSub=editItem.subcategory.trim()||'-';
      const nextUnit=editItem.unit.trim();
      const oldQty=Number(editItem.original[4]||0);
      const newQty=Number(editItem.quantity);
      if(!Number.isFinite(newQty)||newQty<0)throw Error('Available quantity must be zero or greater.');
      if(nextUnit==='Piece'&&!Number.isInteger(newQty))throw Error('Piece quantity must be a whole number.');
      if(editFamilyStockOutUsed&&nextName!==editItem.original[1])throw Error('Item name cannot be changed after Stock Out history exists.');
      if(editVariantStockOutUsed&&nextSub!==editItem.original[2])throw Error('Subcategory cannot be changed after Stock Out history exists.');
      const next=editMaterialVariant(normalizedItems,editItem.original,{...editItem,allowUnitChange:true,allowRename:!editFamilyStockOutUsed},[...normalizedStockIn,...normalizedStockOut]);
      const nameChanged=nextName!==editItem.original[1];
      const subChanged=nextSub!==editItem.original[2];
      const unitChanged=editFamilyUsed&&nextUnit!==editItem.original[3];
      const qtyDelta=Math.round((newQty-oldQty)*10000)/10000;
      const qtyChanged=qtyDelta!==0;
      const needsConfirm=(editFamilyUsed&&(nameChanged||subChanged||unitChanged))||qtyChanged;
      if(needsConfirm&&!confirmed){setEditItemError('');setEditUnitConfirm(true);return;}
      const finalItems=qtyChanged?next.map(row=>materialKey(row[1],row[2])===materialKey(nextName,nextSub)?([row[0],row[1],row[2],row[3],String(newQty),...(row.length>5?row.slice(5):[])] as MaterialRow):row):next;
      if(nameChanged||subChanged){
        setStockIn(cur=>cur.map(r=>{
          const norm=r.length===6?[r[0],r[1],r[2],legacyCategory(r[2]),r[3],r[4],r[5]]:r;
          if(norm[2]!==editItem.original[1])return r;
          const updatedSub=norm[3]===editItem.original[2]?nextSub:norm[3];
          return (norm[7]?[norm[0],norm[1],nextName,updatedSub,norm[4],norm[5],norm[6],norm[7]]:[norm[0],norm[1],nextName,updatedSub,norm[4],norm[5],norm[6]]) as StockInRow;
        }));
      }
      if(qtyDelta>0){
        const inId=nextMaterialEntryNumber(normalizedStockIn,'SIN');
        const adjRow:StockInRow=[inId,today(),nextName,nextSub,String(qtyDelta),'-','Stock adjustment from Item Head'];
        setStockIn(cur=>[adjRow,...cur]);
      }else if(qtyDelta<0){
        const outId=nextMaterialEntryNumber(normalizedStockOut,'SOUT');
        const adjOutRow:StockOutRow=[outId,today(),nextName,nextSub,String(Math.abs(qtyDelta)),'Stock adjustment from Item Head','Adjustment'];
        setStockOut(cur=>[adjOutRow,...cur]);
      }
      setItems(finalItems);setEditItem(null);setEditUnitConfirm(false);setEditItemError('');
      setMessage(unitChanged?`Material item updated (${editItem.original[3]} → ${nextUnit}).`:'Material item updated.');
    }catch(error){setEditItemError(error instanceof Error?error.message:'Unable to update material item.');}
  };
  const materialItemUsed=(item:InventoryItem)=>[...normalizedStockIn,...normalizedStockOut].some(row=>row[2]===item[1]&&(row[3]===item[2]||row[3]==='-'));
  const deleteItem=(item:InventoryItem)=>setItemDelete({item,blocked:materialItemUsed(item)});
  const confirmItemDelete=()=>{
    if(!itemDelete)return;
    if(materialItemUsed(itemDelete.item)){setItemDelete({...itemDelete,blocked:true});return;}
    setItems(current=>current.filter(row=>materialKey(row[1],row[2])!==materialKey(itemDelete.item[1],itemDelete.item[2])));
    setItemDelete(null);setMessage('Material item deleted.');
  };
  const itemOptions=materialHeads.map(item=><option key={item[1]} value={item[1]}>{item[0]} - {item[1]}</option>);

  const stockRows=summaryType==='School'?schoolStock:customerStock;
  const partyField=summaryType==='School'?'school':'customer';
  const summarySchools=Array.from(new Set(stockRows.map(s=>(s as SchoolStock)[partyField as 'school']||(s as CustomerStock).customer).filter(Boolean)));
  const hasCommonStock=schoolStock.some(isCommonStock);
  const schoolStockNames=Array.from(new Set(schoolStock.map(row=>row.school).filter(Boolean))).sort();
  const summaryOptions=summarySchools.map(s=><option key={s} value={s}>{s}</option>);
  const schoolGarmentOptions=Array.from(new Set(schoolStock.map(s=>s.garment))).sort();
  const schoolSizeOptions=Array.from(new Set(schoolStock.map(s=>s.size))).sort(sortSizes);
  const customerGarmentOptions=Array.from(new Set(customerStock.map(s=>s.garment))).sort();
  const customerSizeOptions=Array.from(new Set(customerStock.map(s=>s.size))).sort(sortSizes);

  const stockForParty=(type:PartyKind,party:string)=>type==='School'?schoolStock.filter(s=>s.school===party):customerStock.filter(s=>s.customer===party);
  const availableQty=(type:PartyKind,party:string,garment:string,size:string,gender='')=>{
    const inQty=stockForParty(type,party).filter(s=>s.garment===garment&&s.size===size&&(!gender||type!=='School'||(s as SchoolStock).gender===gender)).reduce((a,s)=>a+s.count,0);
    const outQty=sales.filter(s=>s.type===type&&s.party===party).reduce((sum,s)=>{
      if(s.items && s.items.length>0){
        const matches=s.items.filter(it=>it.garment===garment&&it.size===size&&(!gender||type!=='School'||!it.gender||it.gender===gender));
        return sum+matches.reduce((a,it)=>a+it.qty,0);
      }
      if(s.garment===garment&&s.size===size&&(!gender||type!=='School'||!s.gender||s.gender===gender)){
        return sum+s.count;
      }
      return sum;
    },0);
    const specificAvail=Math.max(0,inQty-outQty);
    if(specificAvail>0||!gender||type!=='School')return specificAvail;
    const inQtyAny=stockForParty(type,party).filter(s=>s.garment===garment&&s.size===size).reduce((a,s)=>a+s.count,0);
    const outQtyAny=sales.filter(s=>s.type===type&&s.party===party).reduce((sum,s)=>{
      if(s.items && s.items.length>0){
        const matches=s.items.filter(it=>it.garment===garment&&it.size===size);
        return sum+matches.reduce((a,it)=>a+it.qty,0);
      }
      if(s.garment===garment&&s.size===size){
        return sum+s.count;
      }
      return sum;
    },0);
    return Math.max(0,inQtyAny-outQtyAny);
  };
  const summaryRows=useMemo(()=>{
    const map:Record<string,{party:string;garment:string;size:string;added:number;issued:number}>={};
    stockRows.forEach(row=>{const party=summaryType==='School'?(row as SchoolStock).school:(row as CustomerStock).customer;if(summaryParty&&(summaryParty===COMMON_STOCK?party!=='':party!==summaryParty))return;if(entriesYear&&(row.date||'').slice(0,4)!==entriesYear)return;if(summaryType==='School'&&entriesGender&&(row as SchoolStock).gender!==entriesGender)return;if(entriesGarment&&row.garment!==entriesGarment)return;if(entriesSize&&row.size!==entriesSize)return;const k=`${party}||${row.garment}||${row.size}`;map[k]=map[k]||{party,garment:row.garment,size:row.size,added:0,issued:0};map[k].added+=row.count});
    sales.filter(s=>s.type===summaryType).forEach(s=>{
      if (s.items && s.items.length > 0) {
        s.items.forEach(it => {
          if(summaryParty&&s.party!==summaryParty)return;
          if(entriesYear&&(s.date||'').slice(0,4)!==entriesYear)return;
          if(summaryType==='School'&&entriesGender&&(it.gender||s.gender)!==entriesGender)return;
          if(entriesGarment&&it.garment!==entriesGarment)return;
          if(entriesSize&&it.size!==entriesSize)return;
          const k=`${s.party}||${it.garment}||${it.size}`;
          map[k]=map[k]||{party:s.party,garment:it.garment,size:it.size,added:0,issued:0};
          map[k].issued+=it.qty;
        });
      } else {
        if(summaryParty&&s.party!==summaryParty)return;
        if(entriesYear&&(s.date||'').slice(0,4)!==entriesYear)return;
        if(summaryType==='School'&&entriesGender&&s.gender!==entriesGender)return;
        if(entriesGarment&&s.garment!==entriesGarment)return;
        if(entriesSize&&s.size!==entriesSize)return;
        const k=`${s.party}||${s.garment}||${s.size}`;
        map[k]=map[k]||{party:s.party,garment:s.garment,size:s.size,added:0,issued:0};
        map[k].issued+=s.count;
      }
    });
    return Object.values(map).map(r=>({...r,available:r.added-r.issued})).sort((a,b)=>a.party.localeCompare(b.party)||a.garment.localeCompare(b.garment)||a.size.localeCompare(b.size));
  },[stockRows,summaryType,summaryParty,entriesYear,entriesGender,entriesGarment,entriesSize,sales]);
  const filteredItemHeads=useMemo(()=>normalizedItems.filter(row=>(!itemFilter||row[1]===itemFilter)&&(!itemSubcategoryFilter||row[2]===itemSubcategoryFilter)&&(!itemUnitFilter||row[3]===itemUnitFilter)),[normalizedItems,itemFilter,itemSubcategoryFilter,itemUnitFilter]);
  const itemHeadSubcategories=Array.from(new Set(normalizedItems.filter(row=>!itemFilter||row[1]===itemFilter).map(row=>row[2]))).sort();
  useEffect(()=>{if(!openBarcodeAction&&!openStockAction)return;const handler=()=>{setOpenBarcodeAction(null);setOpenStockAction(null);setDropdownPos(null);setStockDropdownPos(null)};document.addEventListener('click',handler);return()=>document.removeEventListener('click',handler)},[openBarcodeAction,openStockAction]);

  const consolidatedSchoolStock=useMemo(()=>{
    const map=new Map<string,SchoolStock>();
    schoolStock.forEach(s=>{
      const key=isCommonStock(s)||s.allocationId||isJobReadyStock(s.id)?s.id:`${s.school}||${s.gender}||${s.garment}||${s.size}||${(s.colour||'').trim().toLowerCase()}||${s.productId||''}`;
      if(map.has(key)){
        const existing=map.get(key)!;
        map.set(key,{...existing,count:existing.count+s.count});
      }else{
        map.set(key,{...s});
      }
    });
    return [...map.values()];
  },[schoolStock]);

  const filteredSchoolStock=useMemo(()=>consolidatedSchoolStock.filter(s=>{
    if(!matchesActiveUnit(s.garmentUnit,activeUnit,multiUnit))return false;
    if(entriesYear&&(s.date||'').slice(0,4)!==entriesYear)return false;
    if(entriesSchool&&(entriesSchool===COMMON_STOCK?!isCommonStock(s):s.school!==entriesSchool))return false;
    if(entriesGender&&s.gender!==entriesGender)return false;
    if(entriesGarment&&s.garment!==entriesGarment)return false;
    if(entriesSize&&s.size!==entriesSize)return false;
    return true;
  }),[consolidatedSchoolStock,entriesYear,entriesSchool,entriesGender,entriesGarment,entriesSize,activeUnit,multiUnit]);

  const schoolRows=filteredSchoolStock.map(s=>[s.id,s.date||'-',s.school||'General Stock',s.gender,s.garment,s.size,s.colour||'-',String(s.count),s.remarks||'-']);
  const customerRows=customerStock.filter(s=>matchesActiveUnit(s.garmentUnit,activeUnit,multiUnit)).map(s=>[s.id,s.date,s.customer,s.garment,s.size,s.colour||'-',String(s.count),s.remarks||'-']);
  const summaryLevelRows=summaryRows.map(r=>[r.party||'General Stock',r.garment,r.size,String(r.added),String(r.issued),String(r.available)]);
  const totalAvailable=summaryRows.reduce((a,r)=>a+r.available,0);
  const saleCount=(rows:StockSale[])=>rows.reduce((a,s)=>a+s.count,0);
  const saleValue=(rows:StockSale[])=>rows.reduce((a,s)=>a+s.total,0);
  const schoolSales=sales.filter(s=>s.type==='School');
  const customerSales=sales.filter(s=>s.type==='Customer');
  const schoolYears=Array.from(new Set([...schoolStock.map(s=>(s.date||'').slice(0,4)),...schoolSales.map(s=>(s.date||'').slice(0,4))].filter(Boolean))).sort().reverse();
  const customerYears=Array.from(new Set([...customerStock.map(s=>(s.date||'').slice(0,4)),...customerSales.map(s=>(s.date||'').slice(0,4))].filter(Boolean))).sort().reverse();
  const outSchoolYears=schoolYears;
  const outSchoolOptions=useMemo(()=>Array.from(new Set([...schoolSales.map(s=>s.party),...schoolStock.map(s=>s.school),...schools.map(s=>s.name)].filter(Boolean))).sort(),[schoolSales,schoolStock,schools]);
  const outCustomerOptions=useMemo(()=>Array.from(new Set([...customerSales.map(s=>s.party),...customerStock.map(s=>s.customer),...customers.map(c=>c[1])].filter(Boolean))).sort(),[customerSales,customerStock,customers]);
  const outGenderOptions=Array.from(new Set([...schoolSales.flatMap(s=>s.items?.map(it=>it.gender)||[s.gender]),...schoolStock.map(s=>s.gender)].filter(Boolean))).sort();
  const outGarmentOptions=Array.from(new Set([...schoolSales.flatMap(s=>s.items?.map(it=>it.garment)||[s.garment]),...schoolStock.map(s=>s.garment),...defaultGarments,...customGarments].filter(Boolean))).sort();
  const outSizeOptions=Array.from(new Set([...schoolSales.flatMap(s=>s.items?.map(it=>it.size)||[s.size]),...schoolStock.map(s=>s.size),...defaultSizes].filter(Boolean))).sort(sortSizes);
  const materialSubcategoryOptions=useMemo(()=>Array.from(new Set(normalizedItems.filter(item=>!materialItem||item[1]===materialItem).map(item=>item[2]).filter(Boolean))).sort(),[normalizedItems,materialItem]);
  const materialUnitOptions=Array.from(new Set(normalizedItems.map(item=>item[3]).filter(Boolean))).sort();
  const filteredMaterialItems=useMemo(()=>normalizedItems.filter(item=>{
    if(materialItem&&item[1]!==materialItem)return false;
    if(materialUnit&&item[3]!==materialUnit)return false;
    if(materialSubcategory&&item[2]!==materialSubcategory)return false;
    if(materialSearch){
      const q=materialSearch.toLowerCase();
      return (item[0]||'').toLowerCase().includes(q)||(item[1]||'').toLowerCase().includes(q)||(item[2]||'').toLowerCase().includes(q);
    }
    return true;
  }),[normalizedItems,materialSubcategory,materialSearch,materialItem,materialUnit]);

  const filteredMaterialNames=new Set(filteredMaterialItems.map(item=>materialKey(item[1],item[2])));
  const availableQtyForUnitScope=(itemName:string,subcategory:string,totalQty:number,unitScope:string)=>{
    if(!multiUnit||!unitScope)return totalQty;
    const key=materialKey(itemName,subcategory);
    const allIn=normalizedStockIn.filter(r=>materialKey(r[2],r[3])===key);
    const allOut=normalizedStockOut.filter(r=>materialKey(r[2],r[3])===key);
    if(unitScope==='__common__'){
      const unitNet=allIn.filter(r=>Boolean(r[7])).reduce((s,r)=>s+Number(r[4]||0),0)-allOut.filter(r=>Boolean(r[7])).reduce((s,r)=>s+Number(r[4]||0),0);
      return Math.max(0,totalQty-unitNet);
    }
    const unitIn=allIn.filter(r=>r[7]===unitScope).reduce((s,r)=>s+Number(r[4]||0),0);
    const unitOut=allOut.filter(r=>r[7]===unitScope).reduce((s,r)=>s+Number(r[4]||0),0);
    return Math.max(0,unitIn-unitOut);
  };
  const availableQtyForMaterialUnit=(itemName:string,subcategory:string,totalQty:number)=>availableQtyForUnitScope(itemName,subcategory,totalQty,materialGarmentUnit);
  const filteredMaterialQty=materialQuantitySummary(filteredMaterialItems.map(item=>({unit:item[3],quantity:availableQtyForMaterialUnit(item[1],item[2],Number(item[4]||0))})));
  const materialStats:[string,string,string][]=[
    ['Stock Items',String(new Set(filteredMaterialItems.map(r=>r[1])).size),'materials'],
    ['Total Qty',String(filteredMaterialQty),multiUnit&&materialGarmentUnit?(materialGarmentUnit==='__common__'?'Common / Unassigned':materialGarmentUnit):'available material'],
    ['Stock In',String(stockIn.filter(row=>filteredMaterialNames.has(materialKey(row[2],row.length===6?legacyCategory(row[2]):row[3]))&&(!multiUnit||!materialGarmentUnit||(materialGarmentUnit==='__common__'?!row[7]:row[7]===materialGarmentUnit))).length),'matching entries'],
    ['Stock Out',String(stockOut.filter(row=>filteredMaterialNames.has(materialKey(row[2],row.length===6?legacyCategory(row[2]):row[3]))&&(!multiUnit||!materialGarmentUnit||(materialGarmentUnit==='__common__'?!row[7]:row[7]===materialGarmentUnit))).length),'matching entries']
  ];

  const materialInItemOptions=useMemo(()=>Array.from(new Set([...normalizedItems.map(r=>r[1]),...normalizedStockIn.map(r=>r[2])])).sort(),[normalizedItems,normalizedStockIn]);
  const materialInSubcatOptions=useMemo(()=>Array.from(new Set([...normalizedItems.filter(row=>!materialInItem||row[1]===materialInItem).map(row=>row[2]),...normalizedStockIn.filter(row=>!materialInItem||row[2]===materialInItem).map(row=>row[3])].filter(Boolean))).sort(),[normalizedItems,normalizedStockIn,materialInItem]);
  const materialInYears=Array.from(new Set([String(new Date().getFullYear()),...normalizedStockIn.map(row=>row[1].slice(0,4)).filter(Boolean)])).sort().reverse();
  const materialInVendors=Array.from(new Set(normalizedStockIn.map(row=>row[5]?.trim()).filter(v=>v&&v!=='-'))).sort();
  const filteredStockInHistory=useMemo(()=>normalizedStockIn.filter(r=>{
    if(materialInYear&&!r[1].startsWith(materialInYear))return false;
    if(materialInVendor&&r[5]?.trim()!==materialInVendor)return false;
    if(materialInItem&&r[2]!==materialInItem)return false;
    if(materialInSubcat&&r[3]!==materialInSubcat)return false;
    if(multiUnit&&materialInUnit){
      if(materialInUnit==='__common__'){if(r[7])return false;}
      else if(r[7]!==materialInUnit)return false;
    }
    return true;
  }),[normalizedStockIn,materialInItem,materialInSubcat,materialInYear,materialInVendor,multiUnit,materialInUnit]);
  const materialInTotalQty=materialQuantitySummary(filteredStockInHistory.map(row=>({unit:normalizedItems.find(item=>item[1]===row[2]&&item[2]===row[3])?.[3]||'Unknown unit',quantity:Number(row[4]||0)})));
  const materialInStats:[string,string,string][]=[
    ['Material Receipts',String(filteredStockInHistory.length),'entries'],
    ['Total Qty Received',String(materialInTotalQty),'units received'],
    ['Suppliers / Vendors',String(new Set(filteredStockInHistory.map(r=>r[5]?.trim()).filter(v=>v&&v!=='-')).size),'suppliers']
  ];

  const materialOutItemOptions=useMemo(()=>Array.from(new Set([...normalizedItems.map(r=>r[1]),...normalizedStockOut.map(r=>r[2])])).sort(),[normalizedItems,normalizedStockOut]);
  const materialOutSubcategoryOptions=useMemo(()=>Array.from(new Set([...normalizedItems.filter(row=>!materialOutItem||row[1]===materialOutItem).map(row=>row[2]),...normalizedStockOut.filter(row=>!materialOutItem||row[2]===materialOutItem).map(row=>row[3])].filter(Boolean))).sort(),[normalizedItems,normalizedStockOut,materialOutItem]);
  const materialOutCustomerOptions=useMemo(()=>Array.from(new Set(materialSales.map(s=>s.customer).filter(Boolean))).sort(),[materialSales]);
  const filteredStockOutHistory=useMemo(()=>normalizedStockOut.filter(r=>{
    if(materialOutItem&&r[2]!==materialOutItem)return false;
    if(materialOutSubcategory&&r[3]!==materialOutSubcategory)return false;
    if(materialOutFrom&&r[1]<materialOutFrom)return false;
    if(materialOutTo&&r[1]>materialOutTo)return false;
    if(materialOutPurpose&&(r[6]||'Production')!==materialOutPurpose)return false;
    if(materialOutCustomer){
      const sale=materialSales.find(s=>s.stockOutId===r[0]);
      if(!sale||sale.customer!==materialOutCustomer)return false;
    }
    if(multiUnit&&materialOutUnit){
      if(materialOutUnit==='__common__'){if(r[7])return false;}
      else if(r[7]!==materialOutUnit)return false;
    }
    return true;
  }),[normalizedStockOut,materialOutItem,materialOutSubcategory,materialOutFrom,materialOutTo,multiUnit,materialOutUnit,materialOutPurpose,materialOutCustomer,materialSales]);
  const filteredMaterialSales=useMemo(()=>filteredStockOutHistory.map(r=>materialSales.find(s=>s.stockOutId===r[0])).filter(Boolean) as MaterialSale[],[filteredStockOutHistory,materialSales]);
  const materialOutSoldTotal=filteredMaterialSales.reduce((s,row)=>s+row.total,0);
  const materialOutPaidTotal=filteredMaterialSales.reduce((s,row)=>s+materialSalePaid(row),0);
  const materialOutPendingTotal=filteredMaterialSales.reduce((s,row)=>s+materialSalePending(row),0);
  const materialOutTotalQty=materialQuantitySummary(filteredStockOutHistory.map(row=>({unit:normalizedItems.find(item=>item[1]===row[2]&&item[2]===row[3])?.[3]||'Unknown unit',quantity:Number(row[4]||0)})));
  const materialOutStats:[string,string,string][]=[
    ['Material Issues',String(filteredStockOutHistory.length),'entries'],
    ['Total Qty Issued',String(materialOutTotalQty),'units issued'],
    ...(materialSales.length>0||materialOutPurpose==='Sale'?[
      ['Total Sold',money(materialOutSoldTotal),`${filteredMaterialSales.length} material sales`],
      ['Paid / Pending',`${money(materialOutPaidTotal)} / ${money(materialOutPendingTotal)}`,'received / balance'],
    ] as [string,string,string][]:[])
  ];

  const schoolInAdded=filteredSchoolStock.reduce((a,s)=>a+s.count,0);
  const schoolInIssued=saleCount(schoolSales.filter(s=>{
    if(entriesYear&&(s.date||'').slice(0,4)!==entriesYear)return false;
    if(entriesSchool&&s.party!==entriesSchool)return false;
    if(entriesGender&&s.gender!==entriesGender)return false;
    if(entriesGarment&&s.garment!==entriesGarment)return false;
    if(entriesSize&&s.size!==entriesSize)return false;
    return true;
  }));
  const schoolInSchoolsCount=new Set(filteredSchoolStock.map(s=>s.school).filter(Boolean)).size;
  const commonInAvailable=filteredSchoolStock.filter(isCommonStock).reduce((sum,row)=>sum+row.count,0);
  const schoolInAvailable=Math.max(0,schoolInAdded-schoolInIssued);

  const schoolInStats:[string,string,string][]=[
    ['Schools',String(schoolInSchoolsCount),'with ready stock'],
    ['Pieces Added',String(schoolInAdded),'school and common pieces'],
    ['Issued',String(schoolInIssued),'pieces sold'],
    ['Available',String(schoolInAvailable),'ready pieces'],
    ['Common Available',String(commonInAvailable),'not assigned to a school']
  ];

  const customerInStockList=useMemo(()=>customerStock.filter(s=>{
    if(entriesYear&&(s.date||'').slice(0,4)!==entriesYear)return false;
    if(summaryParty&&s.customer!==summaryParty)return false;
    if(entriesGarment&&s.garment!==entriesGarment)return false;
    if(entriesSize&&s.size!==entriesSize)return false;
    return true;
  }),[customerStock,entriesYear,summaryParty,entriesGarment,entriesSize]);

  const customerInSalesList=useMemo(()=>customerSales.filter(s=>{
    if(entriesYear&&(s.date||'').slice(0,4)!==entriesYear)return false;
    if(summaryParty&&s.party!==summaryParty)return false;
    if(entriesGarment&&s.garment!==entriesGarment)return false;
    if(entriesSize&&s.size!==entriesSize)return false;
    return true;
  }),[customerSales,entriesYear,summaryParty,entriesGarment,entriesSize]);

  const customerInAdded=customerInStockList.reduce((a,s)=>a+s.count,0);
  const customerInIssued=saleCount(customerInSalesList);
  const customerInPartyCount=new Set(customerInStockList.map(s=>s.customer)).size;
  const customerInAvailable=Math.max(0,customerInAdded-customerInIssued);

  const customerInStats:[string,string,string][]=[
    ['Customers',String(customerInPartyCount),'with ready stock'],
    ['Pieces Added',String(customerInAdded),'customer pieces'],
    ['Issued',String(customerInIssued),'pieces sold'],
    ['Available',String(customerInAvailable),'ready pieces']
  ];

  const schoolOutSalesList=useMemo(()=>schoolSales.filter(s=>{
    if(outYear&&(s.date||'').slice(0,4)!==outYear)return false;
    if(outParty&&s.party!==outParty)return false;
    if(outGender&&s.gender!==outGender)return false;
    if(outGarment&&s.garment!==outGarment)return false;
    if(outSize&&s.size!==outSize)return false;
    return true;
  }),[schoolSales,outYear,outParty,outGender,outGarment,outSize]);

  const schoolOutStockList=useMemo(()=>schoolStock.filter(s=>{
    if(outYear&&(s.date||'').slice(0,4)!==outYear)return false;
    if(outParty&&s.school!==outParty)return false;
    if(outGender&&s.gender!==outGender)return false;
    if(outGarment&&s.garment!==outGarment)return false;
    if(outSize&&s.size!==outSize)return false;
    return true;
  }),[schoolStock,outYear,outParty,outGender,outGarment,outSize]);

  const schoolOutIssuedCount=saleCount(schoolOutSalesList);
  const schoolOutIssuedValue=saleValue(schoolOutSalesList);
  const schoolOutAdded=schoolOutStockList.reduce((a,s)=>a+s.count,0);
  const schoolOutAvailable=Math.max(0,schoolOutAdded-schoolOutIssuedCount);

  const schoolOutStats:[string,string,string][]=[
    ['School Sales',String(schoolOutSalesList.length),'invoices'],
    ['Pieces Issued',String(schoolOutIssuedCount),'school pieces'],
    ['Total Value',money(schoolOutIssuedValue),'school invoices'],
    ['Available',String(schoolOutAvailable),'ready pieces']
  ];

  const customerOutSalesList=useMemo(()=>customerSales.filter(s=>{
    if(outYear&&(s.date||'').slice(0,4)!==outYear)return false;
    if(outParty&&s.party!==outParty)return false;
    if(outGarment&&s.garment!==outGarment)return false;
    if(outSize&&s.size!==outSize)return false;
    return true;
  }),[customerSales,outYear,outParty,outGarment,outSize]);

  const customerOutStockList=useMemo(()=>customerStock.filter(s=>{
    if(outYear&&(s.date||'').slice(0,4)!==outYear)return false;
    if(outParty&&s.customer!==outParty)return false;
    if(outGarment&&s.garment!==outGarment)return false;
    if(outSize&&s.size!==outSize)return false;
    return true;
  }),[customerStock,outYear,outParty,outGarment,outSize]);

  const customerOutIssuedCount=saleCount(customerOutSalesList);
  const customerOutIssuedValue=saleValue(customerOutSalesList);
  const customerOutAdded=customerOutStockList.reduce((a,s)=>a+s.count,0);
  const customerOutAvailable=Math.max(0,customerOutAdded-customerOutIssuedCount);

  const customerOutStats:[string,string,string][]=[
    ['Customer Sales',String(customerOutSalesList.length),'invoices'],
    ['Pieces Issued',String(customerOutIssuedCount),'customer pieces'],
    ['Total Value',money(customerOutIssuedValue),'customer invoices'],
    ['Available',String(customerOutAvailable),'ready pieces']
  ];

  const schoolSaleRows=schoolOutSalesList.map(s=>{
    const isMulti=Boolean(s.items && s.items.length > 1);
    const garmentLabel = isMulti ? `${s.garment} (${s.items!.length} items)` : s.garment;
    const rateLabel = isMulti ? 'Multiple' : money(s.rate);
    return [
      s.id,
      s.date,
      s.gender||'-',
      s.party,
      garmentLabel,
      s.size,
      String(s.count),
      rateLabel,
      money(s.total),
      s.invoiceNo
    ];
  });
  const customerSaleRows=customerOutSalesList.map(s=>[s.id,s.date,s.party,s.garment,s.size,String(s.count),money(s.rate),money(s.total),s.invoiceNo]);

  const summaryAdded=summaryRows.reduce((a,r)=>a+r.added,0);
  const summaryIssued=summaryRows.reduce((a,r)=>a+r.issued,0);
  const summaryPartyCount=new Set(summaryRows.map(r=>r.party).filter(Boolean)).size;
  const stockSummary=stockView==='material'
    ? materialStats
    : stockView==='school'
      ? [['Schools',String(summaryPartyCount),'with ready stock'],['Pieces Added',String(summaryAdded),'school pieces'],['Issued',String(summaryIssued),'pieces sold'],['Available',String(Math.max(0,summaryAdded-summaryIssued)),'ready pieces'],['Common Available',String(summaryRows.filter(row=>!row.party).reduce((sum,row)=>sum+row.available,0)),'not assigned to a school']]
      : [['Customers',String(summaryPartyCount),'with ready stock'],['Pieces Added',String(summaryAdded),'customer pieces'],['Issued',String(summaryIssued),'pieces sold'],['Available',String(Math.max(0,summaryAdded-summaryIssued)),'ready pieces']];

  const activeSchools=schools.filter(s=>s.status==='Active');
  const activeCustomers=customers.filter(c=>(c[5]||'Active')==='Active');
  const schoolOptionList=(selected:string)=>{const list=[...activeSchools];if(selected&&!list.some(s=>s.name===selected)){const s=schools.find(x=>x.name===selected);if(s)list.push(s)}return list.map(s=><option key={s.id} value={s.name}>{s.name}</option>)};
  const customerOptionList=(selected:string)=>{const list=[...activeCustomers];if(selected&&!list.some(c=>c[1]===selected)){const c=customers.find(x=>x[1]===selected);if(c)list.push(c)}return list.map(c=><option key={c[0]} value={c[1]}>{c[1]}</option>)};
  const partyOptions=partyForm.type==='School'?schoolOptionList(partyForm.party):customerOptionList(partyForm.party);
  const salePartyOptions=saleForm.type==='School'?schoolOptionList(saleForm.party):customerOptionList(saleForm.party);
  const garmentOptions=(gender:string)=>garmentNamesForGender(catalog.records,gender).map(g=><option key={g} value={g}>{g}</option>);
  const sizeOptions=allSizes.map(s=><option key={s} value={s}>{s}</option>);

  const availableCombos=useMemo(()=>{
    if(!saleForm.party)return [];
    const seen=new Set<string>();const result:{garment:string;size:string;available:number}[]=[];
    stockForParty(saleForm.type,saleForm.party).filter(s=>saleForm.type!=='School'||!saleForm.gender||(s as SchoolStock).gender===saleForm.gender).forEach(s=>{const key=`${s.garment}||${s.size}`;if(seen.has(key))return;seen.add(key);const available=availableQty(saleForm.type,saleForm.party,s.garment,s.size,saleForm.type==='School'?saleForm.gender:'');if(available>0)result.push({garment:s.garment,size:s.size,available})});
    return result.sort((a,b)=>a.garment.localeCompare(b.garment)||a.size.localeCompare(b.size));
  },[saleForm.type,saleForm.party,saleForm.gender,schoolStock,customerStock,sales]);
  const saleGarments=Array.from(new Set([...availableCombos.map(c=>c.garment),...(saleForm.garment?[saleForm.garment]:[]),...garments]));
  const saleSizes=Array.from(new Set([...availableCombos.filter(c=>!saleForm.garment||c.garment===saleForm.garment).map(c=>c.size),...(saleForm.size?[saleForm.size]:[]),...allSizes])).sort(sortSizes);
  const selectedCombo=availableCombos.find(c=>c.garment===saleForm.garment&&c.size===saleForm.size);
  const selectedGarmentName=saleForm.garment==='Other'?saleForm.customGarment.trim():saleForm.garment;
  const selectedSizeName=saleForm.size==='Custom'?saleForm.customSize.trim():saleForm.size;

  const switchInTab=(next:StockInTab)=>{setShowMaterialStockIn(false);setMaterialError('');setInTab(next);setEditEntry(null);setShowPartyStock(false);setShowGenerateBarcode(false);setViewBarcode(null);setEditBarcode(null);setConfirmDeleteBarcode(null);setBarcodeFilterSchool('');setBarcodeFilterYear('');if(next!=='add'&&next!=='barcode'){setExtraStockRows([]);setStockFormError('');const type:PartyKind=next==='school'?'School':'Customer';setPartyForm(current=>({...current,type,party:type==='School'?activeSchools[0]?.name||schools[0]?.name||'':activeCustomers[0]?.[1]||customers[0]?.[1]||'',garment:defaultGarments[0],size:'',className:''}))}};

const generateSchoolBarcode=()=>{if(!barcodeForm.school){setMessage('Please select a school.');return}const nextNum=schoolBarcodes.length+1;const barcode=`TC-SCH-${String(nextNum).padStart(6,'0')}`;const newBarcode:SchoolBarcode={id:`BC-${Date.now()}`,barcode,school:barcodeForm.school,year:barcodeForm.year,shortTime:barcodeForm.shortTime,size:barcodeForm.size,garmentType:barcodeForm.garmentType,gender:barcodeForm.gender,generatedDate:today()};setSchoolBarcodes(current=>[newBarcode,...current]);setBarcodeForm({school:'',year:currentYear(),shortTime:'',size:'28',garmentType:'Shirt',gender:'Boys'});setShowGenerateBarcode(false);setMessage(`Barcode ${barcode} generated successfully.`)};

const startEditBarcode=(bc:SchoolBarcode)=>{setBarcodeForm({school:bc.school,year:bc.year||currentYear(),shortTime:bc.shortTime,size:bc.size,garmentType:bc.garmentType,gender:bc.gender});setEditBarcode(bc);setShowGenerateBarcode(true)};

const saveEditBarcode=()=>{if(!editBarcode||!barcodeForm.school){setMessage('Please select a school.');return}const updated:SchoolBarcode={...editBarcode,school:barcodeForm.school,year:barcodeForm.year,shortTime:barcodeForm.shortTime,size:barcodeForm.size,garmentType:barcodeForm.garmentType,gender:barcodeForm.gender};setSchoolBarcodes(current=>current.map(b=>b.id===updated.id?updated:b));setEditBarcode(null);setBarcodeForm({school:'',year:currentYear(),shortTime:'',size:'28',garmentType:'Shirt',gender:'Boys'});setShowGenerateBarcode(false);setMessage(`Barcode ${updated.barcode} updated successfully.`)};

const confirmDeleteBarcodeFn=()=>{if(!confirmDeleteBarcode)return;setSchoolBarcodes(current=>current.filter(b=>b.id!==confirmDeleteBarcode.id));setMessage(`Barcode ${confirmDeleteBarcode.barcode} deleted.`);setConfirmDeleteBarcode(null)};

const handleBarcodeScanResult=(code:string)=>{const found=schoolBarcodes.find(b=>b.barcode===code);if(!found){setMessage(`Barcode ${code} not found in system.`);return}setScanCounts(current=>({...current,[code]:(current[code]||0)+1}));setScanHistory(current=>[{barcode:code,time:new Date().toLocaleTimeString()},...current])};
const removeScanCount=(code:string)=>{setScanCounts(current=>{const next={...current};delete next[code];return next})};
const clearAllScans=()=>{setScanCounts({});setScanHistory([])};
const totalScanCount=Object.values(scanCounts).reduce((a,b)=>a+b,0);

const scanSummary=useMemo(()=>{
const map:Record<string,{barcode:string;school:string;gender:string;garment:string;size:string;count:number}>={};
Object.entries(scanCounts).forEach(([code,count])=>{const bc=schoolBarcodes.find(b=>b.barcode===code);if(!bc)return;const key=`${bc.school}||${bc.gender}||${bc.garmentType}||${bc.size}`;if(!map[key])map[key]={barcode:bc.barcode,school:bc.school,gender:bc.gender,garment:bc.garmentType,size:bc.size,count:0};map[key].count+=count});
return Object.values(map);
},[scanCounts,schoolBarcodes]);

const filteredBarcodes=useMemo(()=>schoolBarcodes.filter(b=>(!barcodeFilterSchool||b.school===barcodeFilterSchool)&&(!barcodeFilterYear||b.year===barcodeFilterYear)),[schoolBarcodes,barcodeFilterSchool,barcodeFilterYear]);

const toggleBarcodeSelect=(id:string)=>setSelectedBarcodes(prev=>{const next=new Set(prev);if(next.has(id))next.delete(id);else next.add(id);return next});
const toggleAllBarcodes=()=>{if(selectedBarcodes.size===filteredBarcodes.length){setSelectedBarcodes(new Set())}else{setSelectedBarcodes(new Set(filteredBarcodes.map(b=>b.id)))}};
const handlePrintBarcodes=(barcodes:SchoolBarcode[])=>{if(!barcodes.length){setMessage('Select at least one barcode to print.');return}setPrintBarcodes(barcodes)};

const saveScanStockIn=async()=>{
  if(!scanSummary.length){setMessage('No scans to save.');return}
  let saved=0;
  for(const row of scanSummary){
    const existing=schoolStock.find(s=>s.school===row.school&&s.gender===row.gender&&s.garment===row.garment&&s.size===row.size);
    if(existing){
      const newCount=existing.count+row.count;
      const payload={...existing,count:newCount,date:today(),remarks:`Barcode scan: ${row.barcode}`};
      setSchoolStock(current=>current.map(s=>s.id===existing.id?payload:s));
      saved++;
    }else{
      const payload={school:row.school,className:'General',date:today(),gender:row.gender,garment:row.garment,size:row.size,count:row.count,remarks:`Barcode scan: ${row.barcode}`};
      const entry:SchoolStock={id:`RST-${Date.now()}-${Math.random().toString(36).slice(2,7)}`,...payload};
      setSchoolStock(current=>[entry,...current]);
      saved++;
    }
  }
  setMessage(`Stock in updated: ${totalScanCount} pieces saved to consolidated stock.`);
  clearAllScans();
};
  const switchStockView=(next:StockView)=>{setStockView(next);setEditEntry(null);setEntriesGender('');setEntriesGarment('');setEntriesSize('');setEntriesYear('');if(next!=='material'){const type:PartyKind=next==='school'?'School':'Customer';setSummaryParty('');setSummaryType(type)}};
  const switchOutTab=(next:StockOutTab)=>{setOutTab(next);setShowIssueStockModal(false);if(next!=='general'){const type:PartyKind=next==='school'?'School':'Customer';setSaleForm(current=>({...current,type,party:type==='School'?activeSchools[0]?.name||schools[0]?.name||'':activeCustomers[0]?.[1]||customers[0]?.[1]||'',garment:'',size:'',count:0,rate:0}))}};
  const openIssueStockModal=(type:PartyKind='School')=>{
    setSaleForm(current=>({
      ...current,
      type,
      party:current.party||(type==='School'?(activeSchools[0]?.name||schools[0]?.name||''):(activeCustomers[0]?.[1]||customers[0]?.[1]||''))
    }));
    setShowIssueStockModal(true);
  };
  const closeIssueStockModal=()=>setShowIssueStockModal(false);

  const addPartyStock=async()=>{
    setStockFormError('');
    if(partyForm.type==='School'&&!editEntry){
      try{
        if(partyForm.party!==COMMON_STOCK&&!schools.some(school=>school.name===partyForm.party))throw new Error('Select a school or General Stock.');
        const drafts=[partyForm,...extraStockRows].map(row=>({gender:row.gender,garment:row.garment==='Other'?row.customGarment.trim():row.garment,size:row.size==='Custom'?row.customSize.trim():row.size,count:Number(row.count)}));
        const unitTag=resolvedActiveUnit(activeUnit,multiUnit);
        const entries=createReadyStockBatch(drafts,partyForm.date,partyForm.party,partyForm.className,partyForm.remarks,`RST-${Date.now()}-${Math.random().toString(36).slice(2,7)}`);
        entries.forEach(entry=>{entry.garment=catalog.add(entry.garment,entry.gender);if(unitTag)entry.garmentUnit=unitTag;});
        setSchoolStock(current=>[...entries,...current]);
        setCustomGarments(current=>Array.from(new Set([...current,...entries.map(entry=>entry.garment).filter(garment=>!defaultGarments.includes(garment))])));
        rememberSizes(entries.map(entry=>entry.size));
        closePartyStockForm();
        setMessage(`Added ${entries.reduce((sum,entry)=>sum+entry.count,0)} pieces across ${entries.length} garment rows to ${partyForm.party===COMMON_STOCK?'General Stock':partyForm.party}.`);
      }catch(error){setStockFormError(error instanceof Error?error.message:'Unable to add stock.');}
      return;
    }
    const garment=partyForm.garment==='Other'?partyForm.customGarment.trim():partyForm.garment;
    const size=partyForm.size==='Custom'?partyForm.customSize.trim():partyForm.size;
    if(!partyForm.party||!garment||!size||!Number.isSafeInteger(partyForm.count)||(editEntry?partyForm.count<0:partyForm.count<=0)){setStockFormError('Select party, garment and size, then enter a positive whole quantity.');return}
    try{if(!editEntry||editEntry.garment!==garment)catalog.add(garment,partyForm.gender);}catch(error){setStockFormError(error instanceof Error?error.message:'Unable to add garment');return;}
    if(!garments.some(g=>g.toLowerCase()===garment.toLowerCase()))setCustomGarments(current=>[...current,garment]);
    const unitTag=resolvedActiveUnit(activeUnit,multiUnit);
    if(partyForm.type==='School'){
      const payload={school:partyForm.party===COMMON_STOCK?'':partyForm.party,className:partyForm.className.trim()||'General',date:partyForm.date,gender:partyForm.gender,garment,size,count:Number(partyForm.count),remarks:partyForm.remarks.trim()||'-',...(unitTag?{garmentUnit:unitTag}:{})};
      const entry:SchoolStock={...(editEntry as SchoolStock),id:editEntry?.id||`RST-${Date.now()}-${Math.random().toString(36).slice(2,7)}`,...payload};
      setSchoolStock(current=>editEntry?current.map(s=>s.id===entry.id?entry:s):[entry,...current]);
    }else{
      const entry:CustomerStock=editEntry?{...editEntry as CustomerStock,date:partyForm.date,customer:partyForm.party,garment,size,count:Number(partyForm.count),remarks:partyForm.remarks.trim()||'-'}:{id:`CUSSTK-${Date.now()}`,date:partyForm.date,customer:partyForm.party,garment,size,count:Number(partyForm.count),remarks:partyForm.remarks.trim()||'-',...(unitTag?{garmentUnit:unitTag}:{})};
      setCustomerStock(current=>editEntry?current.map(s=>s.id===entry.id?entry:s):[entry,...current]);
    }
    rememberSizes([size]);
    setPartyForm(current=>({...current,count:0,remarks:'',customGarment:'',customSize:''}));
    setEditEntry(null);
    setShowPartyStock(false);
    setMessage(`${garment} (${size}) × ${partyForm.count} ${editEntry?'updated':'added'} as ${partyForm.type==='School'?'school':'customer'} ready stock.`);
  };
  const deleteSchoolStock=(entry:SchoolStock)=>{if(isJobReadyStock(entry.id)){setMessage('This stock comes from a recorded Job Card transfer.');return;}if(commerce&&commerce.ledger.some(sale=>(sale.status==='reserved'||sale.status==='dispatched')&&sale.lines.some(line=>line.party===entry.school&&line.garment===entry.garment&&line.size===entry.size))){setMessage('This stock has active sales or reservations and cannot be deleted.');return;}if(entry.commonAllocations?.length||entry.allocationId){setMessage('Allocated stock has transfer history and cannot be deleted.');return}setConfirmStock(entry)};
  const confirmDeleteSchoolStock=()=>{if(!confirmStock)return;setSchoolStock(current=>current.filter(s=>s.id!==confirmStock.id));setMessage(`Deleted ${confirmStock.school} — ${confirmStock.garment} (${confirmStock.size}) × ${confirmStock.count} from school ready stock.`);setConfirmStock(null)};
  const deleteCustomerStock=(id:string)=>{if(isJobReadyStock(id)){setMessage('This stock comes from a recorded Job Card transfer.');return;}const entry=customerStock.find(row=>row.id===id);if(entry&&commerce&&commerce.ledger.some(sale=>(sale.status==='reserved'||sale.status==='dispatched')&&sale.lines.some(line=>line.owner==='customer'&&line.party===entry.customer&&line.garment===entry.garment&&line.size===entry.size))){setMessage('This stock has active sales or reservations and cannot be deleted.');return;}if(window.confirm('Delete this customer ready stock entry?'))setCustomerStock(current=>current.filter(s=>s.id!==id))};
  const startEdit=(entry:SchoolStock|CustomerStock)=>{if(isJobReadyStock(entry.id)){setMessage('This stock comes from a recorded Job Card transfer.');return;}if(commerce&&commerce.ledger.some(sale=>(sale.status==='reserved'||sale.status==='dispatched')&&sale.lines.some(line=>line.party===('school' in entry?entry.school:entry.customer)&&line.garment===entry.garment&&line.size===entry.size))){setMessage('This stock has active sales or reservations. Use Quick Sale / Returns before editing it.');return;}setExtraStockRows([]);setStockFormError('');const isSchool='school' in entry;const known=garments.some(g=>g===entry.garment);setPartyForm({type:isSchool?'School':'Customer',date:entry.date||today(),party:isSchool?(entry.school||COMMON_STOCK):entry.customer,gender:isSchool?entry.gender:'Boys',className:isSchool?entry.className||'':'',garment:known?entry.garment:'Other',size:allSizes.includes(entry.size)?entry.size:'Custom',count:entry.count,remarks:entry.remarks&&entry.remarks!=='-'?entry.remarks:'',customGarment:known?'':entry.garment,customSize:allSizes.includes(entry.size)?'':entry.size});setEditEntry(entry);setShowPartyStock(true)};
  const addSale=async()=>{
    const garment=selectedGarmentName,size=selectedSizeName;
    if(commerce&&onNavigate){onNavigate('Billing & Payments',{tab:'quick',school:saleForm.type==='School'?saleForm.party:undefined,customer:saleForm.type==='Customer'?saleForm.party:undefined});return;}
    if(saleForm.type==='School'&&(!schools.some(school=>school.name===saleForm.party)||saleForm.party===COMMON_STOCK)){setMessage('Allocate general stock to a school before issuing it.');return}
    if(!saleForm.party||!garment||!size||saleForm.count<=0){setMessage('Select party, garment, size and enter a valid count.');return}
    const available=availableQty(saleForm.type,saleForm.party,garment,size);
    if(saleForm.count>available){setMessage(`Only ${available} piece${available===1?'':'s'} available for ${garment} (${size}).`);return}

    if(saleForm.type==='School'){
      const schoolStudents=students.filter(st=>st.school===saleForm.party);
      let totalMeasured=0;
      schoolStudents.forEach(st=>{
        if(st.sizes && st.sizes[garment]===size)totalMeasured++;
      });
      const alreadyIssued=sales.filter(s=>s.type==='School'&&s.party===saleForm.party&&s.garment===garment&&s.size===size).reduce((a,s)=>a+s.count,0);
      if(totalMeasured>0&&alreadyIssued>=totalMeasured){
        if(!window.confirm(`⚠️ All ${totalMeasured} measured pieces of ${garment} (${size}) for ${saleForm.party} have ALREADY been delivered! Are you sure you want to issue extra stock?`)){
          return;
        }
      }
    }

    const numericRate=Number(saleForm.rate)||0;
    const total=saleForm.count*numericRate;
    const number=saleForm.invoiceNo.trim()||`INV-${String(invoices.length+1).padStart(3,'0')}`;
    if(invoices.some(inv=>inv.invoiceNo===number)){setMessage('Invoice number already exists. Use a different number.');return}
    const sale:StockSale={id:`SS-${Date.now()}`,date:saleForm.date,type:saleForm.type,party:saleForm.party,gender:saleForm.type==='School'?saleForm.gender:'',garment,size,count:saleForm.count,rate:numericRate,total,invoiceNo:number,remarks:saleForm.remarks.trim()||'-'};
    const invoice:Invoice={invoiceNo:number,invoiceDate:saleForm.date,dueDate:'',state:'',reverseCharge:'NO',customer:saleForm.party,customerPhone:'',customerGst:'',customerAddress:'',shipTo:saleForm.party,shipAddress:'',shipGst:'',product:`${garment} (${size})`,hsn:'',qty:saleForm.count,unit:'PCS',rate:numericRate,cgst:0,sgst:0,taxableAmount:total,totalAmount:total,status:'Pending',terms:'This is an electronically generated document. All disputes are subject to local jurisdiction.',items:[{garment,size,qty:saleForm.count,rate:numericRate,amount:total,gender:saleForm.gender}],gstPercent:0};
    setSales(current=>[sale,...current]);
    setInvoices(current=>[invoice,...current]);
    setMessage(`Stock issued to ${saleForm.party}. Invoice ${number} created for ${money(total)}.`);
    const recipientPhone=saleForm.type==='School'?(schools.find(s=>s.name===saleForm.party)?.phone||''):(customers.find(c=>c[1]===saleForm.party)?.[3]||'');
    let garmentName=company.name?.trim()||'';
    if(!garmentName){
      try{
        const response=await fetch(`${API_BASE_URL}/api/company-settings`,{headers:{'X-Tenant-ID':getStoredTenantId()}});
        const body=await response.json() as {data?:{name?:string}};
        garmentName=body.data?.name?.trim()||'';
      }catch{}
    }
    const smsContext={partyName:saleForm.party,date:saleForm.date,garment,size,count:saleForm.count,challanNo:number,companyName:garmentName||'[Set Garment name in Settings]'};
    setStockSmsContext(smsContext);
    setSmsDraft({recipientName:saleForm.party,recipientPhone:recipientPhone==='-'?'':recipientPhone,title:`Stock issued - ${number}`,message:formatStockOutSms({...smsContext,language:smsLanguage})});
    setSaleForm(current=>({...current,count:0,rate:0,remarks:'',invoiceNo:'',garment:'',size:''}));
    setShowIssueStockModal(false);
  };
  const sendStockIssueSms=async()=>{if(!smsDraft)return;setSendingSms(true);const result=await sendSmsViaGateway({recipientName:smsDraft.recipientName,recipientPhone:smsDraft.recipientPhone,message:smsDraft.message,referenceType:'stock_issue',referenceId:smsDraft.title});setSendingSms(false);setMessage(result.message);if(result.ok)setSmsDraft(null)};
  const deleteSale=(sale:StockSale)=>{
    if(isRetailRecord(sale.id)){setMessage('Manage this bill through Sales & Billing → Quick Sale / Returns.');return;}
    if(!window.confirm(`Delete stock issue ${sale.invoiceNo}? This also removes its invoice.`))return;
    const invNo = sale.invoiceNo?.trim();
    setSales(current=>current.filter(s=>s.id!==sale.id && (!invNo || invNo === '-' || s.invoiceNo?.trim() !== invNo)));
    if(invNo && invNo !== '-'){
      setInvoices(current=>current.filter(inv=>inv.invoiceNo!==invNo));
    }
  };

  const openAllocation=(ids:string[])=>{
    const rows=schoolStock.filter(row=>ids.includes(row.id)&&isCommonStock(row)&&row.count>0).map(row=>({sourceId:row.id,count:row.count}));
    if(!rows.length){setMessage('Select general stock with available pieces.');return}
    allocationLock.current=false;setAllocationError('');setAllocationForm({school:'',date:today(),className:'General',remarks:'',rows});setOpenStockAction(null);setStockDropdownPos(null);
  };
  const saveAllocation=()=>{
    if(!allocationForm||allocationLock.current)return;
    if(commerce&&commerce.ledger.some(sale=>(sale.status==='reserved'||sale.status==='dispatched')&&sale.lines.some(line=>line.owner==='general'))){setAllocationError('Use Ready Garments → Allocate to school to transfer only available General Stock.');return;}
    allocationLock.current=true;
    try{
      if(!schools.some(school=>school.name===allocationForm.school&&school.status==='Active'))throw new Error('Select an active school.');
      const batchId=`ALLOC-${Date.now()}-${Math.random().toString(36).slice(2,7)}`;
      allocateCommonStock(schoolStock,allocationForm.rows,allocationForm,batchId);
      setSchoolStock(current=>allocateCommonStock(current,allocationForm.rows,allocationForm,batchId));
      setMessage(`Allocated ${allocationForm.rows.reduce((sum,row)=>sum+row.count,0)} pieces to ${allocationForm.school}.`);
      setAllocationForm(null);setSelectedCommonIds(new Set());
    }catch(error){allocationLock.current=false;setAllocationError(error instanceof Error?error.message:'Unable to allocate stock.');}
  };
  const allocationHistoryRows=schoolStock.flatMap(source=>(source.commonAllocations||[]).map(allocation=>({...allocation,sourceId:source.id}))).filter(row=>(!entriesYear||row.date.startsWith(entriesYear))&&(!entriesSchool||entriesSchool===COMMON_STOCK||row.school===entriesSchool)&&(!entriesGender||row.gender===entriesGender)&&(!entriesGarment||row.garment===entriesGarment)&&(!entriesSize||row.size===entriesSize)).map(row=>[row.id,row.date,row.school,row.className,row.gender,row.garment,row.size,String(row.count),row.sourceId,row.remarks]);
  const batchRows=[partyForm,...extraStockRows];
  const updateBatchRow=(index:number,changes:Partial<BatchStockRow>)=>{if(index===0)setPartyForm(current=>({...current,...changes}));else setExtraStockRows(current=>current.map((row,i)=>i===index-1?{...row,...changes}:row));};
  const removeBatchRow=(index:number)=>{if(index===0&&extraStockRows.length){setPartyForm(current=>({...current,...extraStockRows[0]}));setExtraStockRows(current=>current.slice(1));}else if(index>0)setExtraStockRows(current=>current.filter((_,i)=>i!==index-1));};
  const openAddPartyStock=()=>{setEditEntry(null);setExtraStockRows([]);setStockFormError('');setPartyForm({...emptyPartyForm(),type:inTab==='customer'?'Customer':'School',party:navParams?.fromSchool?String(navParams.fromSchool):''});setShowPartyStock(true)};
  const closePartyStockForm=()=>{setShowPartyStock(false);setEditEntry(null);setPartyForm(emptyPartyForm());setExtraStockRows([]);setStockFormError('')};

  const matchingActiveJobs=!editEntry&&showPartyStock&&partyForm.type==='School'&&partyForm.party&&partyForm.party!==COMMON_STOCK?(jobWork?.jobs||[]).filter(job=>job.owner==='school'&&job.party===partyForm.party&&jobReadyBalance(job).transferred<job.quantity&&batchRows.some(r=>(r.garment==='Other'?r.customGarment.trim():r.garment)===job.garment&&r.gender===job.gender&&(r.size==='Custom'?r.customSize.trim():r.size)===job.size)):[];
  const partyStockModal=showPartyStock ? (<div className="stock-modal-overlay"><article className="card measurement-form entry-modal ready-stock-batch-modal" onClick={e=>e.stopPropagation()}>
    <div className="form-title"><div><h2>{editEntry?'Edit ready stock':'Add ready stock'}</h2><p>{partyForm.type==='School'?'Choose General Stock or a school, then add garments by gender and size.':'Record customer ready pieces by garment and size.'}</p></div></div>
    <div className="form-grid">
      <label>Date<input type="date" value={partyForm.date} onChange={e=>setPartyForm({...partyForm,date:e.target.value})}/></label>
      <label>{partyForm.type==='School'?'School / General Stock':'Customer'}<select disabled={Boolean(editEntry&&('school' in editEntry))} value={partyForm.party} onChange={e=>setPartyForm({...partyForm,party:e.target.value})}><option value="">Select {partyForm.type==='School'?'school or General Stock':'customer'}</option>{partyForm.type==='School'&&<option value={COMMON_STOCK}>General Stock (Not assigned to a school)</option>}{partyOptions}</select></label>
      {partyForm.type==='School'&&<label>Class<select disabled={partyForm.party===COMMON_STOCK} value={partyForm.party===COMMON_STOCK?'':partyForm.className} onChange={e=>setPartyForm({...partyForm,className:e.target.value})}><option value="">General</option>{['Nursery','LKG','UKG','1','2','3','4','5','6','7','8','9','10','11','12'].map(x=><option key={x}>{x}</option>)}</select></label>}
      <label>Remarks<input value={partyForm.remarks} onChange={e=>setPartyForm({...partyForm,remarks:e.target.value})} placeholder="Colour, style or optional notes"/></label>
    </div>
    <div className="ready-stock-batch-rows">
      {(partyForm.type==='School'&&!editEntry?batchRows:[partyForm]).map((row,index)=><div className="ready-stock-batch-row" key={index}>
        <span className="ready-stock-row-number">{index+1}</span>
        {partyForm.type==='School'&&<label>Gender<select value={row.gender} onChange={e=>updateBatchRow(index,{gender:e.target.value})}><option>Boys</option><option>Girls</option></select></label>}
        <label>Garment<select value={row.garment} onChange={e=>updateBatchRow(index,{garment:e.target.value,customGarment:''})}><option value="">Select garment</option>{garmentOptions(row.gender)}<option value="Other">Other...</option></select>{row.garment==='Other'&&<input aria-label={`Row ${index+1} custom garment`} value={row.customGarment} onChange={e=>updateBatchRow(index,{customGarment:e.target.value})} placeholder="Garment name"/>}</label>
        <label>Size<select value={row.size} onChange={e=>updateBatchRow(index,{size:e.target.value,customSize:''})}><option value="">Select size</option>{sizeOptions}<option value="Custom">Custom...</option></select>{row.size==='Custom'&&<input aria-label={`Row ${index+1} custom size`} value={row.customSize} onChange={e=>updateBatchRow(index,{customSize:e.target.value})} placeholder="Size"/>}</label>
        <label>Quantity<input type="number" min="1" step="1" value={row.count||''} onChange={e=>updateBatchRow(index,{count:Number(e.target.value)})}/></label>
        {partyForm.type==='School'&&!editEntry&&<button className="outline mini-action danger" disabled={batchRows.length===1} aria-label={`Remove garment row ${index+1}`} onClick={()=>removeBatchRow(index)}><Trash2 size={16}/></button>}
      </div>)}
    </div>
    {partyForm.type==='School'&&!editEntry&&<div className="ready-stock-batch-footer"><button className="outline" onClick={()=>setExtraStockRows(current=>[...current,emptyBatchRow()])}><Plus size={16}/> Add Row</button><span>{batchRows.length} rows / {batchRows.reduce((sum,row)=>sum+(Number(row.count)||0),0)} pieces</span></div>}
    {matchingActiveJobs.length>0&&<div style={{marginTop:10,padding:'10px 12px',borderRadius:8,border:'1px solid #f59e0b',background:'#fffbeb',color:'#92400e',fontSize:12.5}}>
      <strong>Active Job Card Warning:</strong> {matchingActiveJobs.map(j=>j.reference).join(', ')} already {matchingActiveJobs.length===1?'has':'have'} pending production for this school, garment and size. For in-house production, transfer finished pieces from <strong>Job Card → Quality Check → Move to Ready Stock</strong> to avoid double-counting.
      <label style={{display:'flex',alignItems:'center',gap:8,marginTop:8,fontWeight:600,cursor:'pointer'}}><input type="checkbox" checked={confirmManualJobStock} onChange={e=>setConfirmManualJobStock(e.target.checked)}/> I understand — this is separate opening or outsourced stock</label>
    </div>}
    {stockFormError&&<p role="alert" className="stock-form-error">{stockFormError}</p>}
    <div className="form-actions"><button className="outline" onClick={closePartyStockForm}>Cancel</button><button className="primary" disabled={matchingActiveJobs.length>0&&!confirmManualJobStock} onClick={addPartyStock}><Save size={16}/> {editEntry?'Save changes':partyForm.type==='School'?'Save All':'Add stock'}</button></div>
  </article></div>) : null;

  const allocationModal=allocationForm&&<div className="stock-modal-overlay"><article className="card measurement-form entry-modal ready-stock-batch-modal" onClick={e=>e.stopPropagation()}>
    <div className="form-title"><div><h2>Allocate General Stock to School</h2><p>Transfer all or part of the selected stock. Remaining pieces stay in General Stock.</p></div></div>
    <div className="form-grid"><label>School<select value={allocationForm.school} onChange={e=>setAllocationForm({...allocationForm,school:e.target.value})}><option value="">Select school</option>{activeSchools.map(school=><option key={school.id} value={school.name}>{school.name}</option>)}</select></label><label>Allocation date<input type="date" value={allocationForm.date} onChange={e=>setAllocationForm({...allocationForm,date:e.target.value})}/></label><label>Class<select value={allocationForm.className} onChange={e=>setAllocationForm({...allocationForm,className:e.target.value})}>{['General','Nursery','LKG','UKG','1','2','3','4','5','6','7','8','9','10','11','12'].map(value=><option key={value}>{value}</option>)}</select></label><label>Remarks<input value={allocationForm.remarks} onChange={e=>setAllocationForm({...allocationForm,remarks:e.target.value})}/></label></div>
    <div className="ready-stock-allocation-rows">{allocationForm.rows.map((request,index)=>{const source=schoolStock.find(row=>row.id===request.sourceId);return <div className="ready-stock-allocation-row" key={request.sourceId}><div><strong>{source?.garment} / {source?.gender} / Size {source?.size}</strong><span>{source?.count||0} available; {Math.max(0,(source?.count||0)-request.count)} remain common</span></div><label>Allocate quantity<input type="number" min="1" step="1" max={source?.count||0} value={request.count||''} onChange={e=>setAllocationForm({...allocationForm,rows:allocationForm.rows.map((row,i)=>i===index?{...row,count:Number(e.target.value)}:row)})}/></label></div>})}</div>
    {allocationError&&<p role="alert" className="stock-form-error">{allocationError}</p>}
    <div className="form-actions"><button className="outline" onClick={()=>setAllocationForm(null)}>Cancel</button><button className="primary" onClick={saveAllocation}><GraduationCap size={16}/> Allocate to School</button></div>
  </article></div>;

  const handleSaleBarcodeScan=(code:string)=>{
    const bc=schoolBarcodes.find(b=>b.barcode===code);
    if(!bc){setMessage(`Barcode ${code} not found.`);return}
    setSaleForm(prev=>{
      const isSameItem=prev.party===bc.school&&prev.gender===bc.gender&&prev.garment===bc.garmentType&&prev.size===bc.size;
      const nextCount=isSameItem?(prev.count||0)+1:1;
      return {...prev,party:bc.school,gender:bc.gender,garment:bc.garmentType,size:bc.size,count:nextCount};
    });
    setMessage(`✓ Scanned barcode: ${bc.school} · ${bc.gender} ${bc.garmentType} (Size ${bc.size}) — count set to stock issue.`);
  };

  const issueStockModal=showIssueStockModal ? (<div className="stock-modal-overlay"><article className="card measurement-form entry-modal" style={{maxWidth:'820px'}} onClick={e=>e.stopPropagation()}>
    <div className="form-title"><div><h2>{saleForm.type==='School'?'Issue stock to school':'Issue stock to customer'}</h2><p>Issue ready stock and automatically create a tax invoice.</p></div><span className="batch-no">AVAILABLE {selectedCombo?selectedCombo.available:0} PCS</span></div>
    <div className="sale-scan-row"><input className="barcode-scan-input" placeholder="Scan or type barcode to auto-fill fields" onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();const v=(e.target as HTMLInputElement).value.trim();if(v){handleSaleBarcodeScan(v);(e.target as HTMLInputElement).value=''}}}}/><button className="primary scan-inline-btn" onClick={()=>{setScanForSale(true);setShowBarcodeScanner(true)}}><Camera size={14}/> Scan</button></div>
    <div className="form-grid">
      <label>Date<input type="date" value={saleForm.date} onChange={e=>setSaleForm({...saleForm,date:e.target.value})}/></label>
      <label>{saleForm.type==='School'?'School name':'Customer'}<select value={saleForm.party} onChange={e=>setSaleForm({...saleForm,party:e.target.value,garment:'',size:''})}><option value="">Select {saleForm.type==='School'?'school':'customer'}</option>{salePartyOptions}</select></label>
      {saleForm.type==='School'&&<label>Gender<select value={saleForm.gender} onChange={e=>setSaleForm({...saleForm,gender:e.target.value,garment:'',size:''})}><option>Boys</option><option>Girls</option></select></label>}
      <label>Garment<select value={saleForm.garment} onChange={e=>setSaleForm({...saleForm,garment:e.target.value,size:''})}><option value="">Select garment</option>{saleGarments.map(g=>{const avail=availableCombos.filter(c=>c.garment===g).reduce((a,c)=>a+c.available,0);return <option key={g} value={g}>{g}{avail>0?` (${avail} pcs ready)`:''}</option>})}</select></label>
      <label>Size<select value={saleForm.size} onChange={e=>setSaleForm({...saleForm,size:e.target.value})}><option value="">Select size</option>{saleSizes.map(s=>{const combo=availableCombos.find(c=>(!saleForm.garment||c.garment===saleForm.garment)&&c.size===s);const avail=combo?combo.available:0;return <option key={s} value={s}>{s}{avail>0?` (${avail} pcs ready)`:''}</option>})}</select></label>
      <label>Count<input type="number" min="0" max={selectedCombo?.available||0} value={saleForm.count} onChange={e=>setSaleForm({...saleForm,count:Number(e.target.value)})}/></label>
      <label>Price (per piece)<input type="number" min="0" inputMode="decimal" value={saleForm.rate} onFocus={e=>e.currentTarget.select()} onChange={e=>setSaleForm({...saleForm,rate:e.target.value})} onBlur={()=>setSaleForm(current=>({...current,rate:Number(current.rate)||0}))}/></label>
      <label>Total amount<input value={money(saleForm.count*(Number(saleForm.rate)||0))} disabled/></label>
      <label>Invoice No<input value={saleForm.invoiceNo} onChange={e=>setSaleForm({...saleForm,invoiceNo:e.target.value})} placeholder="Auto: next INV number"/></label>
      <label>Remarks<input value={saleForm.remarks} onChange={e=>setSaleForm({...saleForm,remarks:e.target.value})} placeholder="Optional"/></label>
    </div>
    <div className="form-actions"><button className="outline" onClick={closeIssueStockModal}>Cancel</button><button className="primary" onClick={addSale} disabled={!selectedCombo || saleForm.count <= 0}><FileText size={16}/> Issue stock & create invoice</button></div>
  </article></div>) : null;

  return <section className="content inventory-page"><div className="measurement-tabs wage-tabs commerce-workspaces">{commerce&&<button className={workspace==='ready'||workspace==='legacy'?'active':''} onClick={()=>setWorkspace('ready')}>Ready Garments</button>}<button className={workspace==='materials'?'active':''} onClick={()=>{setWorkspace('materials');setTab('stock');setStockView('material');setInTab('add');setOutTab('general');}}>Materials</button>{commerce&&<button className={workspace==='movements'?'active':''} onClick={()=>setWorkspace('movements')}>Stock Movements</button>}{!commerce&&<button className={workspace==='legacy'?'active':''} onClick={()=>setWorkspace('legacy')}>Stock Records</button>}</div>{workspace==='ready'&&commerce&&<ReadyGarmentInventory schools={schools} customers={customers} onNavigate={onNavigate}/>} {workspace==='movements'&&commerce&&<StockMovementHistory onNavigate={onNavigate}/>}{(workspace==='materials'||workspace==='legacy')&&<>{workspace==='legacy'&&commerce&&<div className="stock-records-heading"><h2>Stock Records &amp; Barcode</h2><button className="outline" onClick={()=>setWorkspace('ready')}>Back to Ready Garments</button></div>}{message&&<div className="toast"><span className="toast-dot"/>{message}</div>}
    {Boolean(navParams?.fromSchool) && onNavigate && (
      <div className="return-to-school-bar" style={{display:'flex',alignItems:'center',justifyContent:'space-between',padding:'12px 18px',background:'#e5f1ed',border:'2px solid #007c68',borderRadius:'10px',marginBottom:'16px'}}>
        <span style={{font:'600 14px Manrope',color:'#123d35',display:'flex',alignItems:'center',gap:8}}>
          📍 Working on stock for <strong>{String(navParams?.fromSchool)}</strong>
        </span>
        <button className="primary" style={{display:'flex',alignItems:'center',gap:6,fontSize:13,padding:'8px 16px',borderRadius:8}} onClick={()=>onNavigate(String(navParams?.fromPage || 'Production'),{openSchool:String(navParams?.fromSchool)})}>
          <ArrowLeft size={16}/> Back to {String(navParams?.fromSchool)} Dashboard
        </button>
      </div>
    )}
    <div className="underline-tabs-nav inventory-workspace-subtabs" role="tablist" aria-label="Inventory sections">
      <button type="button" role="tab" aria-selected={tab==='stock'} className={`underline-tab-btn ${tab==='stock'?'active':''}`} onClick={()=>setTab('stock')}><Boxes size={15}/><span>Current Stock</span></button>
      <button type="button" role="tab" aria-selected={tab==='in'} className={`underline-tab-btn ${tab==='in'?'active':''}`} onClick={()=>setTab('in')}><Plus size={15}/><span>Stock In</span></button>
      <button type="button" role="tab" aria-selected={tab==='out'} className={`underline-tab-btn ${tab==='out'?'active':''}`} onClick={()=>setTab('out')}><Truck size={15}/><span>Stock Out</span></button>
      <button type="button" role="tab" aria-selected={tab==='items'} className={`underline-tab-btn ${tab==='items'?'active':''}`} onClick={()=>setTab('items')}><ListPlus size={15}/><span>Item Head</span></button>
    </div>
    {tab==='stock'&&<div className="inventory-view-panel"><div className="inventory-line-tabs" style={workspace==='materials'?{display:'none'}:undefined} role="tablist" aria-label="Current stock views"><button className={stockView==='material'?'active':''} onClick={()=>switchStockView('material')}>Material Stock</button><button className={stockView==='school'?'active':''} onClick={()=>switchStockView('school')}>School Stock</button><button className={stockView==='customer'?'active':''} onClick={()=>switchStockView('customer')}>Customer Stock</button></div><div className="inventory-tab-content">
      {stockView==='material'&&<>
        <div className="filterbar ready-stock-filter">
          <label>Item<select value={materialItem} onChange={e=>{setMaterialItem(e.target.value);setMaterialSubcategory('');}}><option value="">All items</option>{materialHeads.map(item=><option key={item[1]} value={item[1]}>{item[0]} - {item[1]}</option>)}</select></label>
          <label>Subcategory<select value={materialSubcategory} onChange={e=>setMaterialSubcategory(e.target.value)}><option value="">All subcategories</option>{materialSubcategoryOptions.map(sc=><option key={sc}>{sc}</option>)}</select></label>
          <label>Unit<select value={materialUnit} onChange={e=>setMaterialUnit(e.target.value)}><option value="">All units</option>{materialUnitOptions.map(unit=><option key={unit}>{unit}</option>)}</select></label>
          {multiUnit&&<label>Garment Unit<select value={materialGarmentUnit} onChange={e=>setMaterialGarmentUnit(e.target.value)}><option value="">All Units</option>{unitOptions.map(u=><option key={u} value={u}>{u}</option>)}<option value="__common__">Common / Unassigned</option></select></label>}
          <button className="outline" onClick={()=>{setMaterialItem('');setMaterialUnit('');setMaterialSubcategory('');setMaterialGarmentUnit('');setMaterialSearch('');}}>Clear Filters</button>
        </div>
        <Stats className="material-summary-metrics" values={materialStats}/>
        <Table title="Material stock" copy="Available material balances" headers={['ITEM CODE','ITEM','SUBCATEGORY','UNIT','AVAILABLE QTY']} rows={filteredMaterialItems.map(r=>[r[0],r[1],r[2],r[3],formatMaterialAvailableQty(availableQtyForMaterialUnit(r[1],r[2],Number(r[4]||0)),r[3],materialPackInfo(r))])} paged/>
      </>}
      {stockView==='school'&&<><div className="filterbar ready-stock-filter"><label>Year<select value={entriesYear} onChange={e=>setEntriesYear(e.target.value)}><option value="">All years</option>{schoolYears.map(y=><option key={y}>{y}</option>)}</select></label><label>School name<select value={summaryParty} onChange={e=>setSummaryParty(e.target.value)}><option value="">All schools / general stock</option>{hasCommonStock&&<option value={COMMON_STOCK}>General Stock</option>}{summaryOptions}</select></label><label>Gender<select value={entriesGender} onChange={e=>setEntriesGender(e.target.value)}><option value="">All</option><option>Boys</option><option>Girls</option></select></label><label>Garment<select value={entriesGarment} onChange={e=>setEntriesGarment(e.target.value)}><option value="">All garments</option>{schoolGarmentOptions.map(g=><option key={g}>{g}</option>)}</select></label><label>Size<select value={entriesSize} onChange={e=>setEntriesSize(e.target.value)}><option value="">All sizes</option>{schoolSizeOptions.map(s=><option key={s}>{s}</option>)}</select></label></div><Stats className={stockView==='school'?'discount-summary-metrics':undefined} values={stockSummary}/><Table title="School stock" copy="Added, issued and available pieces combined by school, garment and size" headers={['SCHOOL','GARMENT','SIZE','ADDED','ISSUED','AVAILABLE']} rows={summaryLevelRows} paged total={`Total available: ${totalAvailable} pcs`}/></>}
      {stockView==='customer'&&<><div className="filterbar ready-stock-filter"><label>Year<select value={entriesYear} onChange={e=>setEntriesYear(e.target.value)}><option value="">All years</option>{customerYears.map(y=><option key={y}>{y}</option>)}</select></label><label>Customer<select value={summaryParty} onChange={e=>setSummaryParty(e.target.value)}><option value="">All customers</option>{summaryOptions}</select></label><label>Garment<select value={entriesGarment} onChange={e=>setEntriesGarment(e.target.value)}><option value="">All garments</option>{customerGarmentOptions.map(g=><option key={g}>{g}</option>)}</select></label><label>Size<select value={entriesSize} onChange={e=>setEntriesSize(e.target.value)}><option value="">All sizes</option>{customerSizeOptions.map(s=><option key={s}>{s}</option>)}</select></label></div><Stats values={stockSummary}/><Table title="Customer stock" copy="Added, issued and available pieces combined by customer, garment and size" headers={['CUSTOMER','GARMENT','SIZE','ADDED','ISSUED','AVAILABLE']} rows={summaryLevelRows} paged total={`Total available: ${totalAvailable} pcs`}/></>}
    </div></div>}
    {tab==='in'&&<div className="inventory-view-panel">
      <div className="inventory-line-tabs" style={workspace==='materials'?{display:'none'}:undefined} role="tablist" aria-label="Stock in views">
        <button className={inTab==='add'?'active':''} onClick={()=>switchInTab('add')}>Material Stock In</button>
        <button className={inTab==='school'?'active':''} onClick={()=>switchInTab('school')}>School Stock In</button>
        <button className={inTab==='barcode'?'active':''} onClick={()=>switchInTab('barcode')}>School Barcode</button>
        <button className={inTab==='customer'?'active':''} onClick={()=>switchInTab('customer')}>Customer Stock In</button>
      </div>
      <div className="inventory-tab-content">
      {inTab==='add'&&<>
        <div className="filterbar ready-stock-filter">
          <label>Year<select value={materialInYear} onChange={e=>setMaterialInYear(e.target.value)}><option value="">All years</option>{materialInYears.map(y=><option key={y}>{y}</option>)}</select></label>
          <label>Item<select value={materialInItem} onChange={e=>{setMaterialInItem(e.target.value);setMaterialInSubcat('');}}><option value="">All items</option>{materialInItemOptions.map(it=><option key={it}>{it}</option>)}</select></label>
          <label>Subcategory<select value={materialInSubcat} onChange={e=>setMaterialInSubcat(e.target.value)}><option value="">All subcategories</option>{materialInSubcatOptions.map(sc=><option key={sc}>{sc}</option>)}</select></label>
          <label>Vendor<select value={materialInVendor} onChange={e=>setMaterialInVendor(e.target.value)}><option value="">All vendors</option>{materialInVendors.map(v=><option key={v}>{v}</option>)}</select></label>
          {multiUnit&&!activeUnit&&<label>Garment Unit<select value={materialInUnit} onChange={e=>setMaterialInUnit(e.target.value)}><option value="">All Units</option>{unitOptions.map(u=><option key={u} value={u}>{u}</option>)}<option value="__common__">Common / Unassigned</option></select></label>}
          <button className="outline" onClick={()=>{setMaterialInYear(String(new Date().getFullYear()));setMaterialInItem('');setMaterialInSubcat('');setMaterialInVendor('');setMaterialInUnit(activeUnit);}}>Clear Filters</button>
        </div>
        <Stats className="material-summary-metrics" values={materialInStats}/>
        <Table title="Material stock in entries" copy="Material received from vendors" headers={multiUnit?['ENTRY','DATE','ITEM','SUBCATEGORY','QTY','GARMENT UNIT','VENDOR','BILL / REMARKS']:['ENTRY','DATE','ITEM','SUBCATEGORY','QTY','VENDOR','BILL / REMARKS']} rows={multiUnit?filteredStockInHistory.map(r=>[r[0],r[1],r[2],r[3],r[4],r[7]||'Common',r[5],r[6]]):filteredStockInHistory} paged action={<button className="primary" onClick={()=>{setMaterialError('');setStockInUnitMode('base');setPurchaseFields(emptyPurchaseFields());purchaseRequest.current=crypto.randomUUID();setStockInGarmentUnit(multiUnit?(materialInUnit&&materialInUnit!=='__common__'?materialInUnit:(unitOptions[0]||'')):'');setShowMaterialStockIn(true);}}><Plus size={15}/> Add Material Stock</button>} actions={row=>{const origRow=filteredStockInHistory.find(r=>r[0]===row[0])||row;const typedRow=origRow as [string,string,string,string,string,string,string];return <div className="dropdown-action-cell"><button type="button" className="outline mini-action dropdown-trigger" onClick={e=>{e.stopPropagation();const rect=(e.currentTarget as HTMLElement).getBoundingClientRect();setStockInMenu(current=>current?.row[0]===typedRow[0]?null:{row:typedRow,top:rect.bottom+4,left:Math.max(8,rect.right-160)});}}>Actions <span className="dropdown-arrow"/></button></div>}}/>
        {stockInMenu&&createPortal(<div className="dropdown-menu material-item-action-menu" role="menu" style={{position:'fixed',top:stockInMenu.top,left:stockInMenu.left,zIndex:18000}} onClick={e=>e.stopPropagation()}>
          <button type="button" role="menuitem" className="dropdown-item" onClick={()=>{const row=stockInMenu.row;setStockInMenu(null);setViewStockInEntry(row);}}><FileText size={14}/> View</button>
          <button type="button" role="menuitem" className="dropdown-item" onClick={()=>{const row=stockInMenu.row;setStockInMenu(null);openEditStockIn(row);}}><Pencil size={14}/> Edit</button>
          <button type="button" role="menuitem" className="dropdown-item danger" onClick={()=>{const row=stockInMenu.row;setStockInMenu(null);requestDeleteStockIn(row);}}><Trash2 size={14}/> Delete</button>
        </div>,document.body)}
        {viewStockInEntry&&createPortal(<div className="stock-modal-overlay material-entry-overlay" onClick={()=>setViewStockInEntry(null)}><article className="card measurement-form detail-modal" role="dialog" aria-modal="true" aria-label="Material stock in details" onClick={e=>e.stopPropagation()}><div className="form-title"><div><h2>Material Stock In Details</h2><p>Recorded receipt information for this material.</p></div><span className="batch-no">{viewStockInEntry[0]}</span></div><div className="detail-grid"><div><span>Entry</span><strong>{viewStockInEntry[0]}</strong></div><div><span>Date</span><strong>{viewStockInEntry[1]}</strong></div><div><span>Item</span><strong>{viewStockInEntry[2]}</strong></div><div><span>Subcategory</span><strong>{viewStockInEntry[3]==='-'?'General':viewStockInEntry[3]}</strong></div><div><span>Quantity</span><strong>{viewStockInEntry[4]}</strong></div>{multiUnit&&<div><span>Garment Unit</span><strong>{(viewStockInEntry as string[])[7]||'Common / Unassigned'}</strong></div>}<div><span>Vendor</span><strong>{viewStockInEntry[5]||'-'}</strong></div><div className="wide"><span>Bill / Remarks</span><strong>{viewStockInEntry[6]||'-'}</strong></div></div><div className="form-actions"><button className="outline" onClick={()=>setViewStockInEntry(null)}>Close</button></div></article></div>,document.body)}
        {editStockInEntry&&createPortal(<div className="stock-modal-overlay material-entry-overlay"><article className="card measurement-form entry-modal" role="dialog" aria-modal="true" aria-label="Edit material stock in" onClick={e=>e.stopPropagation()}><div className="form-title"><div><h2>Edit Material Stock In</h2><p>Update receipt date, quantity, vendor or remarks for {editStockInEntry.original[0]}.</p></div><button className="outline" onClick={()=>setEditStockInEntry(null)}>Close</button></div><div className="form-grid"><label>Date<input type="date" value={editStockInEntry.date} onChange={e=>setEditStockInEntry({...editStockInEntry,date:e.target.value})}/></label>{multiUnit&&<label>Garment Unit<select value={editStockInEntry.garmentUnit} onChange={e=>setEditStockInEntry({...editStockInEntry,garmentUnit:e.target.value})}><option value="">Common / Unassigned</option>{unitOptions.map(u=><option key={u} value={u}>{u}</option>)}</select></label>}<label>Item<input value={editStockInEntry.original[2]} disabled/></label><label>Subcategory<input value={editStockInEntry.original[3]==='-'?'General':editStockInEntry.original[3]} disabled/></label><label>Quantity<input type="number" min="1" value={editStockInEntry.qty} onChange={e=>setEditStockInEntry({...editStockInEntry,qty:Number(e.target.value)})}/></label><label>Vendor<input value={editStockInEntry.vendor} onChange={e=>setEditStockInEntry({...editStockInEntry,vendor:e.target.value})}/></label><label className="wide">Bill / Remarks<input value={editStockInEntry.remarks} onChange={e=>setEditStockInEntry({...editStockInEntry,remarks:e.target.value})}/></label></div>{editStockInError&&<p className="stock-form-error" role="alert">{editStockInError}</p>}<div className="form-actions"><button className="outline" onClick={()=>setEditStockInEntry(null)}>Cancel</button><button className="primary" onClick={saveEditStockIn}><Save size={15}/> Save Changes</button></div></article></div>,document.body)}
        {editPurchaseStockIn&&createPortal(<div className="stock-modal-overlay material-entry-overlay"><article className="card measurement-form entry-modal" role="dialog" aria-modal="true" aria-label="Edit purchase stock in" onClick={e=>e.stopPropagation()}><div className="form-title"><div><h2>Edit Purchase Stock In · {editPurchaseStockIn.number}</h2><p>{editPurchaseStockIn.item} / {editPurchaseStockIn.subcategory==='-'?'General':editPurchaseStockIn.subcategory} · Updates Stock In, Current Stock, and Purchase total.</p></div><button className="outline" onClick={()=>setEditPurchaseStockIn(null)}>Close</button></div><div className="form-grid"><label>Quantity ({editPurchaseStockIn.unit})<input type="number" min={editPurchaseStockIn.unit==='Piece'?'1':'0.001'} step={editPurchaseStockIn.unit==='Piece'?'1':'any'} value={editPurchaseStockIn.quantity} onChange={e=>setEditPurchaseStockIn({...editPurchaseStockIn,quantity:Number(e.target.value)})}/></label><label>Rate per {editPurchaseStockIn.unit}<input type="number" min="0.01" step="0.01" value={editPurchaseStockIn.rate} onChange={e=>setEditPurchaseStockIn({...editPurchaseStockIn,rate:Number(e.target.value)})}/></label><label>Updated Total<div className="readonly-field">{money(Math.round(editPurchaseStockIn.quantity*editPurchaseStockIn.rate*100)/100)}</div></label><label className="wide">Correction Reason<input value={editPurchaseStockIn.reason} onChange={e=>setEditPurchaseStockIn({...editPurchaseStockIn,reason:e.target.value})} placeholder="e.g. Wrong quantity or rate entered"/></label></div>{editPurchaseError&&<p className="stock-form-error" role="alert">{editPurchaseError}</p>}<div className="form-actions"><button className="outline" onClick={()=>setEditPurchaseStockIn(null)}>Cancel</button><button className="primary" onClick={()=>{try{commerce!.correctPurchase(editPurchaseStockIn.purchaseId,editPurchaseStockIn.quantity,editPurchaseStockIn.rate,editPurchaseStockIn.reason);setEditPurchaseStockIn(null);setEditPurchaseError('');setMessage(`Purchase ${editPurchaseStockIn.number} updated.`);}catch(err){setEditPurchaseError(err instanceof Error?err.message:'Unable to update purchase.');}}}><Save size={15}/> Save Changes</button></div></article></div>,document.body)}
        {stockInConfirm&&createPortal(<div className="salary-modal-overlay" style={{zIndex:19000}}><div className="salary-modal confirm-dialog" role="dialog" aria-modal="true" aria-label={stockInConfirm.blockedReason?(stockInConfirm.blockedTitle||'Cannot delete stock in entry'):'Delete stock in entry'} onClick={e=>e.stopPropagation()}><div className="confirm-icon"><AlertTriangle size={22}/></div><h3>{stockInConfirm.blockedReason?(stockInConfirm.blockedTitle||'Cannot delete stock-in entry'):(stockInConfirm.row[0].startsWith('PIN-PUR-')?'Reverse / Delete Purchase Entry?':'Delete stock-in entry?')}</h3><p>{stockInConfirm.blockedReason||(stockInConfirm.row[0].startsWith('PIN-PUR-')?<>Reversing <strong>{stockInConfirm.row[0]}</strong> ({stockInConfirm.row[2]} × {stockInConfirm.row[4]}) will remove this Stock In entry, deduct {stockInConfirm.row[4]} from available material stock, and remove the linked Purchase &amp; Expense records.</>:<>This will permanently delete <strong>{stockInConfirm.row[0]}</strong> ({stockInConfirm.row[2]} × {stockInConfirm.row[4]}) and deduct {stockInConfirm.row[4]} from available material stock.</>)}</p><div className="salary-modal-actions">{stockInConfirm.blockedReason?<button className="primary" onClick={()=>setStockInConfirm(null)}>OK</button>:<><button className="outline" onClick={()=>setStockInConfirm(null)}>Cancel</button><button className="danger-btn" onClick={confirmDeleteStockIn}><Trash2 size={14}/> {stockInConfirm.row[0].startsWith('PIN-PUR-')?'Yes, Reverse / Delete':'Yes, delete entry'}</button></>}</div></div></div>,document.body)}
        {showMaterialStockIn&&createPortal(<div className="stock-modal-overlay material-entry-overlay"><article className="card measurement-form entry-modal" role="dialog" aria-modal="true" aria-label="Add material stock in" onClick={e=>e.stopPropagation()}><div className="form-title"><div><h2>Add material stock in</h2><p>Record material received from vendor.</p></div></div><div className="form-grid"><label>Date<input type="date" value={form.date} onChange={e=>setForm({...form,date:e.target.value})}/></label>{multiUnit&&!activeUnit&&<label>Garment Unit<select value={stockInGarmentUnit} onChange={e=>setStockInGarmentUnit(e.target.value)}><option value="">Common / Unassigned</option>{unitOptions.map(u=><option key={u} value={u}>{u}</option>)}</select></label>}<label>Item<select disabled={!normalizedItems.length} value={form.item} onChange={e=>changeStockItem(e.target.value)}>{!normalizedItems.length&&<option value="">No materials — add in Item Head</option>}{itemOptions}</select></label><label>Subcategory<select disabled={!selectedSubcategories.length} value={form.subcategory} onChange={e=>{setForm({...form,subcategory:e.target.value});setMaterialError('');}}>{!selectedSubcategories.length&&<option value="">Select an item first</option>}{selectedSubcategories.map(row=><option key={row[2]} value={row[2]}>{row[2]==='-'?'General':row[2]}</option>)}</select></label>{selectedPack&&<label>Receive in<select value={stockInUnitMode} onChange={e=>setStockInUnitMode(e.target.value as 'base'|'pack')}><option value="base">{selectedItem?.[3]} (Base unit)</option><option value="pack">{selectedPack.packUnit} (1 {selectedPack.packUnit} = {selectedPack.packSize} {selectedItem?.[3]})</option></select></label>}<label>Quantity ({selectedPack&&stockInUnitMode==='pack'?selectedPack.packUnit:selectedItem?.[3]||'Unit'})<input type="number" min="0" value={form.qty} onChange={e=>setForm({...form,qty:Number(e.target.value)})}/>{selectedPack&&stockInUnitMode==='pack'&&form.qty>0&&<small style={{display:'block',marginTop:4,color:'#2563eb',fontWeight:600}}>= {effectiveStockInQty} {selectedItem?.[3]} will be added to stock</small>}</label>{!purchaseFields.enabled&&<label>Vendor<input value={form.vendor} onChange={e=>setForm({...form,vendor:e.target.value})}/></label>}<label className="wide">Bill / Remarks<input value={form.remarks} onChange={e=>setForm({...form,remarks:e.target.value})}/></label></div><PurchaseFields value={purchaseFields} onChange={setPurchaseFields} quantity={effectiveStockInQty} date={form.date} unit={selectedItem?.[3]} packQuantity={selectedPack&&stockInUnitMode==='pack'?form.qty:undefined} packUnit={selectedPack&&stockInUnitMode==='pack'?selectedPack.packUnit:undefined}/>{!normalizedItems.length&&<p className="stock-form-error">Add a material in Item Head before recording stock in.</p>}{materialError&&<p className="stock-form-error" role="alert">{materialError}</p>}<div className="form-actions"><button className="outline" onClick={()=>setShowMaterialStockIn(false)}>Cancel</button><button className="primary" disabled={!normalizedItems.length} onClick={addStockIn}><Plus size={16}/> Add stock in</button></div></article></div>,document.body)}
      </>}
      {inTab==='school'&&<>
      <div className="filterbar ready-stock-filter">
        <label>Year<select value={entriesYear} onChange={e=>setEntriesYear(e.target.value)}><option value="">All years</option>{schoolYears.map(y=><option key={y}>{y}</option>)}</select></label>
        <label>School<select value={entriesSchool} onChange={e=>setEntriesSchool(e.target.value)}><option value="">All schools / general stock</option>{hasCommonStock&&<option value={COMMON_STOCK}>General Stock</option>}{schoolStockNames.map(s=><option key={s}>{s}</option>)}</select></label>
        <label>Gender<select value={entriesGender} onChange={e=>setEntriesGender(e.target.value)}><option value="">All</option><option>Boys</option><option>Girls</option></select></label>
        <label>Garment<select value={entriesGarment} onChange={e=>setEntriesGarment(e.target.value)}><option value="">All garments</option>{schoolGarmentOptions.map(g=><option key={g}>{g}</option>)}</select></label>
        <label>Size<select value={entriesSize} onChange={e=>setEntriesSize(e.target.value)}><option value="">All sizes</option>{schoolSizeOptions.map(s=><option key={s}>{s}</option>)}</select></label>
      </div>
      <Stats className="discount-summary-metrics" values={schoolInStats}/>
      <Table title="School & common ready stock entries" copy="Add general stock first, then allocate pieces to a school when needed" headers={['ID','DATE','SCHOOL','GENDER','GARMENT','SIZE','COLOUR','COUNT','REMARKS']} rows={schoolRows} paged action={<div className="ready-stock-actions">{selectedCommonIds.size>0&&<button className="primary" onClick={()=>openAllocation([...selectedCommonIds])}>Allocate Selected ({selectedCommonIds.size})</button>}<button className="outline" onClick={()=>setShowScanStockInModal(true)}><Camera size={15}/> Scan Barcode {totalScanCount>0?`(${totalScanCount})`:''}</button><button className="primary" onClick={openAddPartyStock}><Plus size={15}/> Add Ready stock</button></div>} actions={row=>{const entry=consolidatedSchoolStock.find(s=>s.id===row[0]);if(!entry)return null;return <div className="dropdown-action-cell ready-stock-row-actions">{isCommonStock(entry)&&entry.count>0&&<input type="checkbox" aria-label={`Select ${entry.garment} size ${entry.size} for allocation`} checked={selectedCommonIds.has(entry.id)} onChange={e=>setSelectedCommonIds(current=>{const next=new Set(current);if(e.target.checked)next.add(entry.id);else next.delete(entry.id);return next})}/>}<button className="outline mini-action dropdown-trigger" onClick={e=>{e.stopPropagation();const rect=(e.currentTarget as HTMLElement).getBoundingClientRect();const pos={top:rect.bottom+4,left:Math.max(8,rect.right-160)};setStockDropdownPos(openStockAction===entry.id?null:pos);setOpenStockAction(openStockAction===entry.id?null:entry.id)}}>Actions <span className="dropdown-arrow"/></button>{openStockAction===entry.id&&stockDropdownPos&&<div className="dropdown-menu" style={{top:stockDropdownPos.top,left:stockDropdownPos.left}}><button className="dropdown-item" onClick={()=>{setOpenStockAction(null);setStockDropdownPos(null);setViewStockEntry(entry)}}><FileText size={14}/> Details</button>{isCommonStock(entry)&&entry.count>0&&<button className="dropdown-item" onClick={()=>openAllocation([entry.id])}><GraduationCap size={14}/> Allocate to School</button>}{!entry.allocationId&&<button className="dropdown-item" onClick={()=>{setOpenStockAction(null);setStockDropdownPos(null);startEdit(entry)}}><Pencil size={14}/> Edit</button>}{!entry.allocationId&&!entry.commonAllocations?.length&&<button className="dropdown-item danger" onClick={()=>{setOpenStockAction(null);setStockDropdownPos(null);deleteSchoolStock(entry)}}><Trash2 size={14}/> Delete</button>}</div>}</div>}}/>
      {allocationHistoryRows.length>0&&<Table title="Common stock allocation history" copy="Transfers to schools; allocation does not create a sale or invoice" headers={['TRANSFER','DATE','SCHOOL','CLASS','GENDER','GARMENT','SIZE','QUANTITY','SOURCE','REMARKS']} rows={allocationHistoryRows} paged/>}
      {showScanStockInModal&&<div className="stock-modal-overlay" onClick={()=>setShowScanStockInModal(false)}><article className="card measurement-form entry-modal barcode-scanner-modal" style={{maxWidth:'860px'}} onClick={e=>e.stopPropagation()}><div className="form-title"><div><h2><Camera size={18}/> Scan Barcode — Stock In</h2><p>Each scan adds +1 piece. Point USB scanner or mobile camera to scan tags.</p></div><button className="outline mini-action" onClick={()=>setShowScanStockInModal(false)}><X size={16}/></button></div><div className="scanner-body" style={{marginTop:'12px'}}><div className="barcode-scan-actions-row"><button className="primary" onClick={()=>{setScanForSale(false);setShowBarcodeScanner(true)}}><Camera size={16}/> Open Camera Scanner</button>{totalScanCount>0&&<span className="scan-total-badge">{totalScanCount} scans queued</span>}</div>{totalScanCount>0&&<div className="scan-summary"><div className="scan-summary-header"><h3>Scan Summary</h3><div className="scan-summary-actions"><button className="outline mini-action" onClick={clearAllScans}><Trash2 size={14}/> Clear All</button><button className="primary" onClick={async()=>{await saveScanStockIn();setShowScanStockInModal(false)}}><Save size={14}/> Save Stock In ({totalScanCount} pcs)</button></div></div><table><thead><tr><th>SCHOOL</th><th>GENDER</th><th>GARMENT</th><th>SIZE</th><th>BARCODE</th><th>STOCK IN</th><th></th></tr></thead><tbody>{scanSummary.map(r=><tr key={r.barcode}><td><strong>{r.school}</strong></td><td>{r.gender}</td><td>{r.garment}</td><td>{r.size}</td><td><div className="barcode-cell"><BarcodeImage value={r.barcode} width={1} height={22} fontSize={9} displayValue={true}/></div></td><td><strong className="scan-count-cell">{r.count}</strong></td><td><button className="outline mini-action danger" onClick={()=>removeScanCount(r.barcode)}><Trash2 size={13}/></button></td></tr>)}<tr className="scan-total-row"><td colSpan={5}><strong>TOTAL</strong></td><td colSpan={2}><strong>{totalScanCount} pieces</strong></td></tr></tbody></table></div>}{scanHistory.length>0&&<div className="scan-history"><h4>Recent Scans</h4><div className="scan-history-list">{scanHistory.slice(0,20).map((s,i)=><div key={i} className="scan-history-item"><span className="scan-history-barcode">{s.barcode}</span><span className="scan-history-time">{s.time}</span></div>)}</div></div>}<div className="form-actions" style={{marginTop:'16px'}}><button className="outline" onClick={()=>setShowScanStockInModal(false)}>Close</button>{totalScanCount>0&&<button className="primary" onClick={async()=>{await saveScanStockIn();setShowScanStockInModal(false)}}><Save size={16}/> Save Stock In ({totalScanCount} pcs)</button>}</div></div></article></div>}</>}
      {inTab==='customer'&&<><div className="filterbar ready-stock-filter"><label>Year<select value={entriesYear} onChange={e=>setEntriesYear(e.target.value)}><option value="">All years</option>{customerYears.map(y=><option key={y}>{y}</option>)}</select></label><label>Customer<select value={summaryParty} onChange={e=>setSummaryParty(e.target.value)}><option value="">All customers</option>{summaryOptions}</select></label><label>Garment<select value={entriesGarment} onChange={e=>setEntriesGarment(e.target.value)}><option value="">All garments</option>{customerGarmentOptions.map(g=><option key={g}>{g}</option>)}</select></label><label>Size<select value={entriesSize} onChange={e=>setEntriesSize(e.target.value)}><option value="">All sizes</option>{customerSizeOptions.map(s=><option key={s}>{s}</option>)}</select></label></div><Stats values={customerInStats}/><Table title="Customer ready stock entries" copy="Date, customer, garment, size and count records" headers={['ID','DATE','CUSTOMER','GARMENT','SIZE','COLOUR','COUNT','REMARKS']} rows={customerRows} paged action={<button className="primary" onClick={openAddPartyStock}><Plus size={15}/> Add Ready stock</button>} actions={row=>{const entry=customerStock.find(s=>s.id===row[0]);return entry?<div className="table-actions"><button className="outline mini-action" onClick={()=>startEdit(entry)}><Pencil size={14}/></button><button className="outline mini-action danger" onClick={()=>deleteCustomerStock(entry.id)}><Trash2 size={14}/></button></div>:null}}/></>}
      {inTab==='barcode'&&<><div className="filterbar ready-stock-filter"><label>Year<select value={barcodeFilterYear} onChange={e=>{setBarcodeFilterYear(e.target.value);setOpenBarcodeAction(null)}}><option value="">All years</option>{Array.from(new Set(schoolBarcodes.map(b=>b.year).filter(Boolean))).sort().reverse().map(y=><option key={y} value={y}>{y}</option>)}</select></label><label>School<select value={barcodeFilterSchool} onChange={e=>{setBarcodeFilterSchool(e.target.value);setOpenBarcodeAction(null)}}><option value="">All schools</option>{Array.from(new Set(schoolBarcodes.map(b=>b.school))).sort().map(s=><option key={s} value={s}>{s}</option>)}</select></label></div><article className="card jobs module-table"><div className="cardhead"><div><h2>School Barcode List</h2><p>Generated barcodes for school ready stock</p></div><div className="cardhead-actions">{selectedBarcodes.size>0&&<button className="outline" onClick={()=>handlePrintBarcodes(filteredBarcodes.filter(b=>selectedBarcodes.has(b.id)))}><Printer size={15}/> Print Selected ({selectedBarcodes.size})</button>}{filteredBarcodes.length>0&&<button className="outline" onClick={()=>handlePrintBarcodes(filteredBarcodes)}><Printer size={15}/> Print All ({filteredBarcodes.length})</button>}<button className="primary" onClick={()=>{setEditBarcode(null);setBarcodeForm({school:'',year:currentYear(),shortTime:'',size:'28',garmentType:'Shirt',gender:'Boys'});setShowGenerateBarcode(true)}}><Plus size={15}/> Generate Barcode</button></div></div><table><thead><tr><th style={{width:40}}><input type="checkbox" checked={selectedBarcodes.size===filteredBarcodes.length&&filteredBarcodes.length>0} onChange={toggleAllBarcodes}/></th><th>YEAR</th><th>SCHOOL</th><th>SHORT TIME</th><th>DATE</th><th>GENDER</th><th>GARMENT</th><th>SIZE</th><th>BARCODE</th><th>ACTIONS</th></tr></thead><tbody>{filteredBarcodes.map(b=><tr key={b.id}><td><input type="checkbox" checked={selectedBarcodes.has(b.id)} onChange={()=>toggleBarcodeSelect(b.id)}/></td><td>{b.year||'-'}</td><td><strong>{b.school}</strong></td><td>{b.shortTime||'-'}</td><td>{b.generatedDate}</td><td>{b.gender}</td><td>{b.garmentType}</td><td>{b.size}</td><td><div className="barcode-cell"><BarcodeImage value={b.barcode} width={1.2} height={28} fontSize={10}/></div></td><td><div className="dropdown-action-cell"><button className="outline mini-action dropdown-trigger" onClick={e=>{e.stopPropagation();const rect=(e.currentTarget as HTMLElement).getBoundingClientRect();const pos={top:rect.bottom+4,left:Math.max(8,rect.right-160)};setDropdownPos(openBarcodeAction===b.id?null:pos);setOpenBarcodeAction(openBarcodeAction===b.id?null:b.id)}}>Actions <span className="dropdown-arrow"/></button>{openBarcodeAction===b.id&&dropdownPos&&<div className="dropdown-menu" style={{top:stockDropdownPos?.top||dropdownPos.top,left:stockDropdownPos?.left||dropdownPos.left}}><button className="dropdown-item" onClick={()=>{setOpenBarcodeAction(null);setDropdownPos(null);setViewBarcode(b)}}><FileText size={14}/> Details</button><button className="dropdown-item" onClick={()=>{setOpenBarcodeAction(null);setDropdownPos(null);startEditBarcode(b)}}><Pencil size={14}/> Edit</button><button className="dropdown-item danger" onClick={()=>{setOpenBarcodeAction(null);setDropdownPos(null);setConfirmDeleteBarcode(b)}}><Trash2 size={14}/> Delete</button></div>}</div></td></tr>)}</tbody></table>{!filteredBarcodes.length&&<div className="empty-row">No barcodes found</div>}</article></>}
      {showGenerateBarcode&&<div className="stock-modal-overlay"><article className="card measurement-form entry-modal" onClick={e=>e.stopPropagation()}><div className="form-title"><div><h2>{editBarcode?'Edit School Barcode':'Generate School Barcode'}</h2><p>{editBarcode?`Update barcode ${editBarcode.barcode}`:'Create a new barcode for school ready stock tracking.'}</p></div></div><div className="form-grid"><label>Year<select value={barcodeForm.year} onChange={e=>setBarcodeForm({...barcodeForm,year:e.target.value})}>{['2025-26','2026-27','2027-28','2028-29','2029-30'].map(y=><option key={y} value={y}>{y}</option>)}</select></label><label>School<select value={barcodeForm.school} onChange={e=>setBarcodeForm({...barcodeForm,school:e.target.value})}><option value="">Select school</option>{activeSchools.map(s=><option key={s.id} value={s.name}>{s.name}</option>)}</select></label><label>Short Time<input value={barcodeForm.shortTime} onChange={e=>setBarcodeForm({...barcodeForm,shortTime:e.target.value})} placeholder="Example: 10AM"/></label><label>Size<select value={barcodeForm.size} onChange={e=>setBarcodeForm({...barcodeForm,size:e.target.value})}>{allSizes.map(size=><option key={size} value={size}>{size}</option>)}</select></label><label>Garment Type<select value={barcodeForm.garmentType} onChange={e=>setBarcodeForm({...barcodeForm,garmentType:e.target.value})}>{garments.map(g=><option key={g} value={g}>{g}</option>)}</select></label><label>Gender<select value={barcodeForm.gender} onChange={e=>setBarcodeForm({...barcodeForm,gender:e.target.value})}><option>Boys</option><option>Girls</option></select></label></div><div className="form-actions"><button className="outline" onClick={()=>{setShowGenerateBarcode(false);setEditBarcode(null)}}>Cancel</button><button className="primary" onClick={editBarcode?saveEditBarcode:generateSchoolBarcode}>{editBarcode?<>Save Changes</>:<>Generate Barcode</>}</button></div></article></div>}
      {viewBarcode&&<div className="stock-modal-overlay" onClick={()=>setViewBarcode(null)}><article className="card measurement-form detail-modal" onClick={e=>e.stopPropagation()}><div className="form-title"><div><h2>Barcode Details</h2><p>Information stored for this barcode.</p></div><span className="batch-no">{viewBarcode.barcode}</span></div><div className="barcode-print-preview"><BarcodeImage value={viewBarcode.barcode} width={2.5} height={50} fontSize={14}/></div><div className="detail-grid"><div><span>School</span><strong>{viewBarcode.school}</strong></div><div><span>Barcode</span><strong>{viewBarcode.barcode}</strong></div><div><span>Year</span><strong>{viewBarcode.year||'-'}</strong></div><div><span>Short Time</span><strong>{viewBarcode.shortTime||'-'}</strong></div><div><span>Size</span><strong>{viewBarcode.size}</strong></div><div><span>Garment Type</span><strong>{viewBarcode.garmentType}</strong></div><div><span>Gender</span><strong>{viewBarcode.gender}</strong></div><div><span>Generated Date</span><strong>{viewBarcode.generatedDate}</strong></div></div><div className="form-actions"><button className="outline" onClick={()=>setViewBarcode(null)}>Close</button></div></article></div>}
      {viewStockEntry&&<div className="stock-modal-overlay" onClick={()=>setViewStockEntry(null)}><article className="card measurement-form detail-modal" onClick={e=>e.stopPropagation()}><div className="form-title"><div><h2>Ready Stock Details</h2><p>Information stored for this ready stock entry.</p></div><span className="batch-no">{viewStockEntry.id}</span></div><div className="barcode-print-preview"><BarcodeImage value={schoolBarcodes.find(b=>b.school===viewStockEntry.school&&b.gender===viewStockEntry.gender&&b.garmentType===viewStockEntry.garment&&b.size===viewStockEntry.size)?.barcode||`STOCK-${viewStockEntry.id}`} width={2.5} height={50} fontSize={14}/></div><div className="detail-grid"><div><span>School</span><strong>{viewStockEntry.school||'General Stock'}</strong></div><div><span>Entry ID</span><strong>{viewStockEntry.id}</strong></div><div><span>Date</span><strong>{viewStockEntry.date}</strong></div><div><span>Gender</span><strong>{viewStockEntry.gender}</strong></div><div><span>Garment</span><strong>{viewStockEntry.garment}</strong></div><div><span>Size</span><strong>{viewStockEntry.size}</strong></div><div><span>Total Ready Count</span><strong>{viewStockEntry.count} Pcs</strong></div><div><span>Remarks</span><strong>{viewStockEntry.remarks||'-'}</strong></div></div><div className="form-actions"><button className="outline" onClick={()=>setViewStockEntry(null)}>Close</button></div></article></div>}
      {confirmDeleteBarcode&&<div className="salary-modal-overlay"><div className="salary-modal confirm-dialog" onClick={e=>e.stopPropagation()}><div className="confirm-icon"><AlertTriangle size={22}/></div><h3>Delete barcode?</h3><p>This will permanently remove barcode <strong>{confirmDeleteBarcode.barcode}</strong> assigned to <strong>{confirmDeleteBarcode.school}</strong>. This action cannot be undone.</p><div className="salary-modal-actions"><button className="outline" onClick={()=>setConfirmDeleteBarcode(null)}>Cancel</button><button className="danger-btn" onClick={confirmDeleteBarcodeFn}><Trash2 size={14}/> Yes, delete barcode</button></div></div></div>}
      </div>
    </div>}
    {tab==='out'&&<div className="inventory-view-panel">
      <div className="inventory-line-tabs" style={workspace==='materials'?{display:'none'}:undefined} role="tablist" aria-label="Stock out views">
        <button className={outTab==='general'?'active':''} onClick={()=>switchOutTab('general')}>Stock Out</button>
        <button className={outTab==='school'?'active':''} onClick={()=>switchOutTab('school')}>School</button>
        <button className={outTab==='customer'?'active':''} onClick={()=>switchOutTab('customer')}>Customer</button>
      </div>
      <div className="inventory-tab-content">
      {outTab==='general'&&(()=>{
        const selectedMaterialSale=selectedMaterialSaleId?materialSales.find(s=>s.id===selectedMaterialSaleId)||null:null;
        const customerSuggestions=Array.from(new Set([...customers.map(c=>c[1]).filter(Boolean),...schools.map(s=>s.name).filter(Boolean),...materialSales.map(s=>s.customer).filter(Boolean)])).sort();
        const saleSubtotal=Math.round((Number(form.qty)||0)*(Number(stockOutSaleForm.rate)||0)*100)/100;
        const saleGstPct=Math.max(0,Number(stockOutSaleForm.gstPercent)||0);
        const saleGstAmt=Math.round(saleSubtotal*saleGstPct)/100;
        const saleTotal=Math.round((saleSubtotal+saleGstAmt)*100)/100;
        const salePending=Math.max(0,Math.round((saleTotal-(Number(stockOutSaleForm.paid)||0))*100)/100);
        const stockOutHeaders=multiUnit?['ENTRY','DATE','ITEM','SUBCATEGORY','QTY','GARMENT UNIT','CUSTOMER / REMARKS','PURPOSE','TOTAL','PAID','PENDING']:['ENTRY','DATE','ITEM','SUBCATEGORY','QTY','CUSTOMER / REMARKS','PURPOSE','TOTAL','PAID','PENDING'];
        const stockOutRows=filteredStockOutHistory.map(r=>{
          const sale=materialSales.find(s=>s.stockOutId===r[0]);
          const paid=sale?materialSalePaid(sale):0;
          const pending=sale?materialSalePending(sale):0;
          const totalCol=sale?money(sale.total):'-';
          const paidCol=sale?money(paid):'-';
          const pendingCol=sale?money(pending):'-';
          return multiUnit?[r[0],r[1],r[2],r[3],r[4],r[7]||'Common',r[5],r[6]||'Production',totalCol,paidCol,pendingCol]:[r[0],r[1],r[2],r[3],r[4],r[5],r[6]||'Production',totalCol,paidCol,pendingCol];
        });
        return <><div className="filterbar material-issue-filters" style={{flexWrap:'wrap',gap:10,alignItems:'flex-end'}}>
        <label style={{minWidth:125}}>Item<select value={materialOutItem} onChange={e=>{setMaterialOutItem(e.target.value);setMaterialOutSubcategory('');}}><option value="">All items</option>{materialOutItemOptions.map(it=><option key={it} value={it}>{it}</option>)}</select></label>
        <label style={{minWidth:135}}>Subcategory<select value={materialOutSubcategory} onChange={e=>setMaterialOutSubcategory(e.target.value)}><option value="">All subcategories</option>{materialOutSubcategoryOptions.map(category=><option key={category} value={category}>{category==='-'?'General':category}</option>)}</select></label>
        {multiUnit&&!activeUnit&&<label style={{minWidth:140}}>Garment Unit<select value={materialOutUnit} onChange={e=>setMaterialOutUnit(e.target.value)}><option value="">All Units</option>{unitOptions.map(u=><option key={u} value={u}>{u}</option>)}<option value="__common__">Common / Unassigned</option></select></label>}
        <label style={{minWidth:115}}>Purpose<select value={materialOutPurpose} onChange={e=>setMaterialOutPurpose(e.target.value)}><option value="">All</option><option value="Production">Production</option><option value="Sale">Sale</option></select></label>
        {materialOutCustomerOptions.length>0&&<label style={{minWidth:140}}>Customer<select value={materialOutCustomer} onChange={e=>setMaterialOutCustomer(e.target.value)}><option value="">All customers</option>{materialOutCustomerOptions.map(c=><option key={c} value={c}>{c}</option>)}</select></label>}
        <label style={{minWidth:138}}>From Date<input type="date" value={materialOutFrom} max={materialOutTo||undefined} onChange={e=>setMaterialOutFrom(e.target.value)}/></label>
        <label style={{minWidth:138}}>To Date<input type="date" value={materialOutTo} min={materialOutFrom||undefined} onChange={e=>setMaterialOutTo(e.target.value)}/></label>
        <button type="button" className="outline" onClick={()=>{setMaterialOutItem('');setMaterialOutSubcategory('');setMaterialOutUnit(activeUnit);setMaterialOutPurpose('');setMaterialOutCustomer('');setMaterialOutFrom('');setMaterialOutTo('');}}>Clear Filters</button>
        <button type="button" className="outline" onClick={()=>setShowStockOutPrint(true)}><Printer size={15}/> Print</button>
        <button type="button" className="primary" onClick={()=>{setMaterialError('');setStockOutSaleMode('production');setStockOutSaleForm({customer:'',customerPhone:'',customerAddress:'',rate:0,gstPercent:0,paid:0,mode:'Cash',proofFile:'',proofFileName:''});setForm(current=>({...current,qty:0,remarks:''}));setStockOutGarmentUnit(multiUnit?(materialOutUnit&&materialOutUnit!=='__common__'?materialOutUnit:(unitOptions[0]||'')):'');setShowMaterialStockOut(true);}}><Plus size={16}/> Add Stock Out</button>
      </div><Stats values={materialOutStats}/>
      {showMaterialStockOut&&createPortal(<div className="stock-modal-overlay material-entry-overlay"><article className="card measurement-form entry-modal" style={{maxWidth:760,width:'95vw'}} role="dialog" aria-modal="true" aria-label="Add material stock out" onClick={event=>event.stopPropagation()}><div className="form-title"><div><h2>Add stock out</h2><p>Issue material for internal production or sell to a customer.</p></div></div>
        <div style={{display:'flex',gap:8,padding:'0 20px 10px'}}>
          <button type="button" className={stockOutSaleMode==='production'?'primary':'outline'} onClick={()=>{setStockOutSaleMode('production');setMaterialError('');}}>Internal Production</button>
          <button type="button" className={stockOutSaleMode==='sale'?'primary':'outline'} onClick={()=>{setStockOutSaleMode('sale');setMaterialError('');}}>Sell to Customer / Party</button>
        </div>
        <div className="form-grid"><label>Date<input type="date" value={form.date} onChange={e=>setForm({...form,date:e.target.value})}/></label>{multiUnit&&!activeUnit&&<label>Garment Unit<select value={stockOutGarmentUnit} onChange={e=>setStockOutGarmentUnit(e.target.value)}><option value="">Common / Unassigned</option>{unitOptions.map(u=><option key={u} value={u}>{u}</option>)}</select></label>}<label>Item<select disabled={!normalizedItems.length} value={form.item} onChange={e=>changeStockItem(e.target.value)}>{!normalizedItems.length&&<option value="">No materials — add in Item Head</option>}{itemOptions}</select></label><label>Subcategory<select disabled={!selectedSubcategories.length} value={form.subcategory} onChange={e=>{setForm({...form,subcategory:e.target.value});setMaterialError('');}}>{!selectedSubcategories.length&&<option value="">Select an item first</option>}{selectedSubcategories.map(row=><option key={row[2]} value={row[2]}>{row[2]==='-'?'General':row[2]}</option>)}</select></label><label>Quantity ({selectedItem?.[3]||'Unit'})<input type="number" min="0" max={selectedItem?availableQtyForUnitScope(form.item,selectedSubcategory,Number(selectedItem[4]||0),multiUnit?(activeUnit||(stockOutGarmentUnit||'__common__')):'') : undefined} value={form.qty||''} placeholder="0" onChange={e=>setForm({...form,qty:Number(e.target.value)})}/>{selectedItem&&(()=>{const scope=multiUnit?(activeUnit||(stockOutGarmentUnit||'__common__')):'';const avail=availableQtyForUnitScope(form.item,selectedSubcategory,Number(selectedItem[4]||0),scope);return <small style={{display:'block',marginTop:4,color:avail>0?'#0f766e':'#dc2626',fontWeight:600}}>Available: {avail} {selectedItem[3]}</small>;})()}</label>
        {stockOutSaleMode==='sale'&&<>
          <label>Customer Name *<input list="material-sale-customers" value={stockOutSaleForm.customer} onChange={e=>setStockOutSaleForm(f=>({...f,customer:e.target.value}))} placeholder="Select or type customer"/><datalist id="material-sale-customers">{customerSuggestions.map(name=><option key={name} value={name}/>)}</datalist></label>
          <label>Customer Phone<input value={stockOutSaleForm.customerPhone} onChange={e=>setStockOutSaleForm(f=>({...f,customerPhone:e.target.value}))} placeholder="Optional"/></label>
          <label>Customer Address<input value={stockOutSaleForm.customerAddress} onChange={e=>setStockOutSaleForm(f=>({...f,customerAddress:e.target.value}))} placeholder="Optional"/></label>
          <label>Rate per {selectedItem?.[3]||'Unit'} (Rs.) *<input type="number" min="0" step="0.01" value={stockOutSaleForm.rate||''} placeholder="0" onChange={e=>setStockOutSaleForm(f=>({...f,rate:Number(e.target.value)}))}/></label>
          <label>GST % (optional)<input type="number" min="0" step="0.01" value={stockOutSaleForm.gstPercent||''} placeholder="0" onChange={e=>setStockOutSaleForm(f=>({...f,gstPercent:Number(e.target.value)}))}/></label>
          <label>Subtotal<div className="readonly-field">{money(saleSubtotal)}{saleGstPct>0?` + GST ${money(saleGstAmt)}`:''}</div></label>
          <label>Total Bill<div className="readonly-field"><strong>{money(saleTotal)}</strong></div></label>
          <label>Paid Now (Rs.)<input type="number" min="0" max={saleTotal||undefined} step="0.01" value={stockOutSaleForm.paid||''} placeholder="0" onChange={e=>setStockOutSaleForm(f=>({...f,paid:Number(e.target.value)}))}/></label>
          <label>Payment Mode<select value={stockOutSaleForm.mode} onChange={e=>setStockOutSaleForm(f=>({...f,mode:e.target.value}))}><option>Cash</option><option>UPI</option><option>Bank</option></select></label>
          <label>Pending Balance<div className="readonly-field"><strong>{money(salePending)}</strong></div></label>
          {stockOutSaleForm.paid>0&&<label>Payment Proof (optional)<input type="file" accept="image/*,.pdf" onChange={async e=>{const f=e.target.files?.[0];e.target.value='';if(!f)return;try{const att=await readAndCompressAttachment(f);setStockOutSaleForm(cur=>({...cur,proofFile:att.dataUrl,proofFileName:att.name}));setMaterialError('');}catch(err){setMaterialError(err instanceof Error?err.message:'Unable to attach file.');}}}/>{stockOutSaleForm.proofFileName&&<small style={{display:'flex',alignItems:'center',gap:8,marginTop:4,color:'#15803d'}}>{stockOutSaleForm.proofFileName} <button type="button" className="outline mini-action" onClick={()=>setStockOutSaleForm(cur=>({...cur,proofFile:'',proofFileName:''}))}>Remove</button></small>}</label>}
        </>}
        <label className="wide">{stockOutSaleMode==='sale'?'Remarks / Notes':'Order / Remarks'}<input value={form.remarks} onChange={e=>setForm({...form,remarks:e.target.value})} placeholder={stockOutSaleMode==='sale'?'Optional bill notes':'Optional'}/></label></div>{materialError&&<p className="stock-form-error" role="alert">{materialError}</p>}<div className="form-actions"><button type="button" className="outline" onClick={()=>setShowMaterialStockOut(false)}>Cancel</button><button className="primary" disabled={!normalizedItems.length} onClick={addStockOut}><Plus size={16}/> {stockOutSaleMode==='sale'?'Save Material Sale':'Add stock out'}</button></div></article></div>,document.body)}
      <Table title="Stock out history" copy="Material issue and customer sale entries" headers={stockOutHeaders} rows={stockOutRows} paged actions={row=>{
        const origRow=(filteredStockOutHistory.find(r=>r[0]===row[0])||row) as StockOutRow;
        return <div className="dropdown-action-cell"><button type="button" className="outline mini-action dropdown-trigger" onClick={e=>{e.stopPropagation();const rect=(e.currentTarget as HTMLElement).getBoundingClientRect();setStockOutMenu(current=>current?.row[0]===origRow[0]?null:{row:origRow,top:rect.bottom+4,left:Math.max(8,rect.right-160)});}}>Actions <span className="dropdown-arrow"/></button></div>;
      }}/>
      {stockOutMenu&&createPortal(<div className="dropdown-menu material-item-action-menu" role="menu" style={{position:'fixed',top:stockOutMenu.top,left:stockOutMenu.left,zIndex:18000}} onClick={e=>e.stopPropagation()}>
        {(()=>{const sale=materialSales.find(s=>s.stockOutId===stockOutMenu.row[0]);return <>
          <button type="button" role="menuitem" className="dropdown-item" onClick={()=>{const row=stockOutMenu.row;setStockOutMenu(null);if(sale){setPrintMaterialSale(sale);}else{setViewStockOutEntry(row);}}}><Printer size={14}/> {sale?'View / Print Receipt':'View'}</button>
          {sale&&<button type="button" role="menuitem" className="dropdown-item" onClick={()=>{setStockOutMenu(null);setSelectedMaterialSaleId(sale.id);setSalePaymentError('');const pend=materialSalePending(sale);setSalePaymentDraft(pend>0?{id:crypto.randomUUID(),date:today(),amount:pend,mode:'Cash',remarks:''}:null);}}><FileText size={14}/> Pay Balance</button>}
          {sale&&<button type="button" role="menuitem" className="dropdown-item" onClick={()=>{setStockOutMenu(null);openMaterialSaleSms(sale);}}><MessageSquare size={14}/> Send SMS</button>}
        </>;})()}
        <button type="button" role="menuitem" className="dropdown-item" onClick={()=>{const row=stockOutMenu.row;setStockOutMenu(null);openEditStockOut(row);}}><Pencil size={14}/> Edit</button>
        <button type="button" role="menuitem" className="dropdown-item danger" onClick={()=>{const row=stockOutMenu.row;setStockOutMenu(null);requestDeleteStockOut(row);}}><Trash2 size={14}/> Delete</button>
      </div>,document.body)}
      {viewStockOutEntry&&createPortal(<div className="stock-modal-overlay material-entry-overlay" onClick={()=>setViewStockOutEntry(null)}><article className="card measurement-form detail-modal" role="dialog" aria-modal="true" aria-label="Stock out details" onClick={e=>e.stopPropagation()}><div className="form-title"><div><h2>Stock Out Details</h2><p>Recorded material issue entry.</p></div><span className="batch-no">{viewStockOutEntry[0]}</span></div><div className="detail-grid"><div><span>Entry</span><strong>{viewStockOutEntry[0]}</strong></div><div><span>Date</span><strong>{displayDate(viewStockOutEntry[1])}</strong></div><div><span>Item</span><strong>{viewStockOutEntry[2]}</strong></div><div><span>Subcategory</span><strong>{viewStockOutEntry[3]==='-'?'General':viewStockOutEntry[3]}</strong></div><div><span>Quantity</span><strong>{viewStockOutEntry[4]}</strong></div><div><span>Purpose</span><strong>{viewStockOutEntry[6]||'Production'}</strong></div>{multiUnit&&<div><span>Garment Unit</span><strong>{viewStockOutEntry[7]||'Common / Unassigned'}</strong></div>}<div className="wide"><span>Order / Remarks</span><strong>{viewStockOutEntry[5]||'-'}</strong></div></div><div className="form-actions"><button className="outline" onClick={()=>setViewStockOutEntry(null)}>Close</button></div></article></div>,document.body)}
      {selectedMaterialSale&&createPortal(<div className="stock-modal-overlay bom-modal-overlay" onClick={()=>setSelectedMaterialSaleId(null)}><article className="card measurement-form bom-template-modal" style={{maxWidth:820,width:'95vw',padding:0,overflow:'hidden'}} role="dialog" aria-modal="true" aria-label="Material Sale" onClick={e=>e.stopPropagation()}>
        <div className="form-title" style={{margin:0,padding:'16px 22px',borderBottom:'1px solid #e2e8f0'}}>
          <div>
            <h2 style={{margin:0}}>{selectedMaterialSale.number} · {selectedMaterialSale.customer}</h2>
            <p style={{margin:'4px 0 0',color:'#64748b',fontSize:13}}>{selectedMaterialSale.item} / {selectedMaterialSale.subcategory} · {selectedMaterialSale.quantity} {selectedMaterialSale.unit} @ {money(selectedMaterialSale.rate)}/{selectedMaterialSale.unit}{selectedMaterialSale.gstPercent>0?` + ${selectedMaterialSale.gstPercent}% GST`:''}</p>
          </div>
          <div style={{display:'flex',gap:8}}>
            <button type="button" className="outline" onClick={()=>openMaterialSaleSms(selectedMaterialSale)}><MessageSquare size={15}/> Send SMS</button>
            <button type="button" className="primary" onClick={()=>setPrintMaterialSale(selectedMaterialSale)}><Printer size={15}/> Print Bill</button>
            <button type="button" className="outline" onClick={()=>setSelectedMaterialSaleId(null)}>Close</button>
          </div>
        </div>
        <div style={{padding:'16px 22px',maxHeight:'78vh',overflowY:'auto',display:'grid',gap:14}}>
          <div style={{display:'flex',flexWrap:'wrap',gap:16,padding:'10px 14px',background:'#f8fafc',border:'1px solid #e2e8f0',borderRadius:8,fontSize:13}}>
            <span>Stock Out: <strong>{selectedMaterialSale.stockOutId}</strong></span>
            <span>Date: <strong>{displayDate(selectedMaterialSale.date)}</strong></span>
            {selectedMaterialSale.customerPhone&&<span>Phone: <strong>{selectedMaterialSale.customerPhone}</strong></span>}
            <span>Total Bill: <strong>{money(selectedMaterialSale.total)}</strong></span>
            <span>Paid: <strong style={{color:'#15803d'}}>{money(materialSalePaid(selectedMaterialSale))}</strong></span>
            <span>Pending: <strong style={{color:materialSalePending(selectedMaterialSale)>0?'#b45309':'#15803d'}}>{money(materialSalePending(selectedMaterialSale))}</strong></span>
          </div>
          <div className="purchase-modal-tables">
            <Table title="Payment history" copy="Recorded payments for this material sale" headers={['DATE','AMOUNT','MODE','NOTES']} rows={selectedMaterialSale.payments.map(p=>[displayDate(p.date),money(p.amount),p.mode,p.remarks||'—'])} actions={cells=>{const payRow=selectedMaterialSale.payments.find(p=>displayDate(p.date)===cells[0]&&money(p.amount)===cells[1]);return payRow?.proofFile?<button type="button" className="outline mini-action" onClick={()=>setPreviewMaterialAttachment({name:payRow.proofFileName||`payment-${payRow.date}`,dataUrl:payRow.proofFile!})}>View Proof</button>:null;}} paged sortable/>
          </div>
          {!salePaymentDraft&&materialSalePending(selectedMaterialSale)>0&&<div style={{display:'flex',justifyContent:'flex-end'}}><button type="button" className="primary" onClick={()=>{setSalePaymentError('');setSalePaymentDraft({id:crypto.randomUUID(),date:today(),amount:materialSalePending(selectedMaterialSale),mode:'Cash',remarks:''});}}>Collect Payment</button></div>}
          {salePaymentDraft&&<div style={{borderTop:'1px solid #e2e8f0',paddingTop:14}}>
            <div className="form-grid" style={{padding:0}}>
              <label>Payment Date<input type="date" min={selectedMaterialSale.date} value={salePaymentDraft.date} onChange={e=>setSalePaymentDraft({...salePaymentDraft,date:e.target.value})}/></label>
              <label>Amount Received (Rs.)<input type="number" min="0.01" max={materialSalePending(selectedMaterialSale)} step="0.01" value={salePaymentDraft.amount||''} onChange={e=>setSalePaymentDraft({...salePaymentDraft,amount:Number(e.target.value)})}/></label>
              <label>Mode<select value={salePaymentDraft.mode} onChange={e=>setSalePaymentDraft({...salePaymentDraft,mode:e.target.value})}><option>Cash</option><option>UPI</option><option>Bank</option></select></label>
              <label>Remarks<input value={salePaymentDraft.remarks||''} onChange={e=>setSalePaymentDraft({...salePaymentDraft,remarks:e.target.value})} placeholder="Optional"/></label>
              <label>Payment Proof (optional)<input type="file" accept="image/*,.pdf" onChange={async e=>{const f=e.target.files?.[0];e.target.value='';if(!f)return;try{const att=await readAndCompressAttachment(f);setSalePaymentDraft(d=>d?{...d,proofFile:att.dataUrl,proofFileName:att.name}:d);setSalePaymentError('');}catch(err){setSalePaymentError(err instanceof Error?err.message:'Unable to attach file.');}}}/>{salePaymentDraft.proofFileName&&<small style={{display:'flex',alignItems:'center',gap:8,marginTop:4,color:'#15803d'}}>{salePaymentDraft.proofFileName} <button type="button" className="outline mini-action" onClick={()=>setSalePaymentDraft(d=>d?{...d,proofFile:undefined,proofFileName:undefined}:d)}>Remove</button></small>}</label>
            </div>
            <div style={{marginTop:10,padding:'8px 12px',background:'#f0fdf4',border:'1px solid #bbf7d0',borderRadius:8,fontSize:13,display:'flex',justifyContent:'space-between',alignItems:'center'}}>
              <span>Pending: <strong>{money(materialSalePending(selectedMaterialSale))}</strong> · Paying now: <strong>{money(Math.max(0,Number(salePaymentDraft.amount||0)))}</strong></span>
              <span style={{color:Math.max(0,materialSalePending(selectedMaterialSale)-Math.max(0,Number(salePaymentDraft.amount||0)))>0?'#b45309':'#15803d',fontWeight:800}}>
                Remaining Balance: {money(Math.max(0,Math.round((materialSalePending(selectedMaterialSale)-Math.max(0,Number(salePaymentDraft.amount||0)))*100)/100))}
              </span>
            </div>
            {salePaymentError&&<p role="alert" className="stock-form-error">{salePaymentError}</p>}
            <div className="form-actions" style={{padding:'12px 0 0'}}>
              <button type="button" className="outline" onClick={()=>setSalePaymentDraft(null)}>Cancel</button>
              <button type="button" className="primary" onClick={()=>{try{const updated=addMaterialSalePayment(selectedMaterialSale,salePaymentDraft);setMaterialSales(cur=>cur.map(s=>s.id===updated.id?updated:s));setSalePaymentDraft(null);setSalePaymentError('');}catch(err){setSalePaymentError(err instanceof Error?err.message:'Unable to record payment.');}}}>Record Payment</button>
            </div>
          </div>}
        </div>
      </article></div>,document.body)}
      {editStockOutEntry&&createPortal(<div className="stock-modal-overlay material-entry-overlay"><article className="card measurement-form entry-modal" role="dialog" aria-modal="true" aria-label="Edit stock out" onClick={e=>e.stopPropagation()}><div className="form-title"><div><h2>Edit Stock Out</h2><p>Update details for {editStockOutEntry.original[0]}.</p></div><button className="outline" onClick={()=>setEditStockOutEntry(null)}>Close</button></div><div className="form-grid"><label>Date<input type="date" value={editStockOutEntry.date} onChange={e=>setEditStockOutEntry({...editStockOutEntry,date:e.target.value})}/></label><label>Item<input value={editStockOutEntry.original[2]} disabled/></label><label>Subcategory<input value={editStockOutEntry.original[3]==='-'?'General':editStockOutEntry.original[3]} disabled/></label><label>Quantity<input type="number" min="1" value={editStockOutEntry.qty} onChange={e=>setEditStockOutEntry({...editStockOutEntry,qty:Number(e.target.value)})}/></label>{multiUnit&&<label>Garment Unit<select value={editStockOutEntry.garmentUnit} onChange={e=>setEditStockOutEntry({...editStockOutEntry,garmentUnit:e.target.value})}><option value="">Common / Unassigned</option>{unitOptions.map(u=><option key={u} value={u}>{u}</option>)}</select></label>}{materialSales.some(s=>s.stockOutId===editStockOutEntry.original[0])&&<><label>Customer<input value={editStockOutEntry.customer} onChange={e=>setEditStockOutEntry({...editStockOutEntry,customer:e.target.value})}/></label><label>Phone<input value={editStockOutEntry.customerPhone} onChange={e=>setEditStockOutEntry({...editStockOutEntry,customerPhone:e.target.value})}/></label><label>Rate (Rs.)<input type="number" min="0.01" step="0.01" value={editStockOutEntry.rate} onChange={e=>setEditStockOutEntry({...editStockOutEntry,rate:Number(e.target.value)})}/></label><label>GST %<input type="number" min="0" step="0.01" value={editStockOutEntry.gstPercent} onChange={e=>setEditStockOutEntry({...editStockOutEntry,gstPercent:Number(e.target.value)})}/></label></>}<label className="wide">Remarks<input value={editStockOutEntry.remarks} onChange={e=>setEditStockOutEntry({...editStockOutEntry,remarks:e.target.value})}/></label></div>{editStockOutError&&<p className="stock-form-error" role="alert">{editStockOutError}</p>}<div className="form-actions"><button className="outline" onClick={()=>setEditStockOutEntry(null)}>Cancel</button><button className="primary" onClick={saveEditStockOut}><Save size={15}/> Save Changes</button></div></article></div>,document.body)}
      {stockOutConfirm&&createPortal(<div className="salary-modal-overlay" style={{zIndex:19000}}><div className="salary-modal confirm-dialog" role="dialog" aria-modal="true" aria-label={stockOutConfirm.blockedTitle||'Delete stock out entry'} onClick={e=>e.stopPropagation()}><div className="confirm-icon"><AlertTriangle size={22}/></div><h3>{stockOutConfirm.blockedReason?(stockOutConfirm.blockedTitle||'Cannot delete stock-out entry'):'Delete stock-out entry?'}</h3><p>{stockOutConfirm.blockedReason||<>This will permanently delete <strong>{stockOutConfirm.row[0]}</strong> ({stockOutConfirm.row[2]} × {stockOutConfirm.row[4]}) and restore {stockOutConfirm.row[4]} to available material stock.</>}</p><div className="salary-modal-actions">{stockOutConfirm.blockedReason?<button className="primary" onClick={()=>setStockOutConfirm(null)}>OK</button>:<><button className="outline" onClick={()=>setStockOutConfirm(null)}>Cancel</button><button className="danger-btn" onClick={confirmDeleteStockOut}><Trash2 size={14}/> Yes, delete entry</button></>}</div></div></div>,document.body)}
      {showStockOutPrint&&(()=>{
        const outReportCompany=multiUnit&&materialOutUnit&&materialOutUnit!=='__common__'?{...company,name:materialOutUnit}:company;
        return <PrintPreview onClose={()=>setShowStockOutPrint(false)} doc={
          <div className="tax-doc wage-report-doc stock-out-report-slip compact-print-slip" style={{border:'1.5px solid #1e3a8a',borderRadius:8,overflow:'hidden',background:'#fff',padding:0}}>
            <div style={{padding:'10px 16px',borderBottom:'1.5px solid #1e3a8a'}}>
              <CompanyPrintHeader company={outReportCompany}/>
            </div>
            <div style={{background:'#dbeafe',color:'#1e3a8a',textAlign:'center',fontSize:12,fontWeight:800,letterSpacing:'0.7px',padding:'6px 12px',borderBottom:'1px solid #93c5fd',textTransform:'uppercase'}}>
              MATERIAL STOCK OUT &amp; SALES REPORT
            </div>
            <div style={{display:'flex',flexWrap:'wrap',gap:14,padding:'7px 14px',background:'#f8fafc',borderBottom:'1px solid #cbd5e1',fontSize:11.5,color:'#334155'}}>
              <span><b>Purpose:</b> {materialOutPurpose||'All'}</span>
              {multiUnit&&<span><b>Unit:</b> {materialOutUnit==='__common__'?'Common':(materialOutUnit||'All Units')}</span>}
              {materialOutCustomer&&<span><b>Customer:</b> {materialOutCustomer}</span>}
              <span><b>Entries:</b> {filteredStockOutHistory.length}</span>
              {materialSales.length>0&&<span><b>Total Sold:</b> {money(materialOutSoldTotal)} · <b>Paid:</b> <span style={{color:'#15803d',fontWeight:700}}>{money(materialOutPaidTotal)}</span> · <b>Pending:</b> <span style={{color:'#b45309',fontWeight:700}}>{money(materialOutPendingTotal)}</span></span>}
            </div>
            <table style={{width:'100%',borderCollapse:'collapse',tableLayout:'fixed',fontSize:10.5}}>
              <colgroup>
                <col style={{width:'14%'}}/>
                <col style={{width:'11.5%'}}/>
                <col style={{width:'15.5%'}}/>
                <col style={{width:'6%'}}/>
                <col style={{width:'9.5%'}}/>
                <col style={{width:'16.5%'}}/>
                <col style={{width:'9%'}}/>
                <col style={{width:'9%'}}/>
                <col style={{width:'9%'}}/>
              </colgroup>
              <thead>
                <tr>
                  <th style={{background:'#1e3a8a',color:'#fff',fontSize:10,fontWeight:700,textTransform:'uppercase',padding:'6px 7px',textAlign:'left'}}>ENTRY</th>
                  <th style={{background:'#1e3a8a',color:'#fff',fontSize:10,fontWeight:700,textTransform:'uppercase',padding:'6px 7px',textAlign:'left'}}>DATE</th>
                  <th style={{background:'#1e3a8a',color:'#fff',fontSize:10,fontWeight:700,textTransform:'uppercase',padding:'6px 7px',textAlign:'left'}}>MATERIAL</th>
                  <th style={{background:'#1e3a8a',color:'#fff',fontSize:10,fontWeight:700,textTransform:'uppercase',padding:'6px 7px',textAlign:'left'}}>QTY</th>
                  <th style={{background:'#1e3a8a',color:'#fff',fontSize:10,fontWeight:700,textTransform:'uppercase',padding:'6px 7px',textAlign:'left'}}>PURPOSE</th>
                  <th style={{background:'#1e3a8a',color:'#fff',fontSize:10,fontWeight:700,textTransform:'uppercase',padding:'6px 7px',textAlign:'left'}}>CUSTOMER / NOTES</th>
                  <th style={{background:'#1e3a8a',color:'#fff',fontSize:10,fontWeight:700,textTransform:'uppercase',padding:'6px 7px',textAlign:'right'}}>TOTAL</th>
                  <th style={{background:'#1e3a8a',color:'#fff',fontSize:10,fontWeight:700,textTransform:'uppercase',padding:'6px 7px',textAlign:'right'}}>PAID</th>
                  <th style={{background:'#1e3a8a',color:'#fff',fontSize:10,fontWeight:700,textTransform:'uppercase',padding:'6px 7px',textAlign:'right'}}>PENDING</th>
                </tr>
              </thead>
              <tbody>
                {filteredStockOutHistory.map((r,idx)=>{
                  const sale=materialSales.find(s=>s.stockOutId===r[0]);
                  return <tr key={r[0]} style={{background:idx%2===1?'#f8fafc':'#fff'}}>
                    <td style={{padding:'7px 7px',borderBottom:'1px solid #cbd5e1',borderRight:'1px solid #e2e8f0',wordBreak:'break-word'}}><strong>{r[0]}</strong></td>
                    <td style={{padding:'7px 7px',borderBottom:'1px solid #cbd5e1',borderRight:'1px solid #e2e8f0',wordBreak:'break-word'}}>{displayDate(r[1])}</td>
                    <td style={{padding:'7px 7px',borderBottom:'1px solid #cbd5e1',borderRight:'1px solid #e2e8f0',wordBreak:'break-word'}}>{r[2]} / {r[3]}</td>
                    <td style={{padding:'7px 7px',borderBottom:'1px solid #cbd5e1',borderRight:'1px solid #e2e8f0',wordBreak:'break-word'}}>{r[4]}</td>
                    <td style={{padding:'7px 7px',borderBottom:'1px solid #cbd5e1',borderRight:'1px solid #e2e8f0',wordBreak:'break-word'}}>{r[6]||'Production'}</td>
                    <td style={{padding:'7px 7px',borderBottom:'1px solid #cbd5e1',borderRight:'1px solid #e2e8f0',wordBreak:'break-word'}}>{sale?`${sale.number} · ${sale.customer}`:r[5]}</td>
                    <td style={{padding:'7px 7px',borderBottom:'1px solid #cbd5e1',borderRight:'1px solid #e2e8f0',textAlign:'right',fontVariantNumeric:'tabular-nums'}}><strong>{sale?money(sale.total):'—'}</strong></td>
                    <td style={{padding:'7px 7px',borderBottom:'1px solid #cbd5e1',borderRight:'1px solid #e2e8f0',textAlign:'right',fontVariantNumeric:'tabular-nums',color:'#15803d',fontWeight:700}}>{sale?money(materialSalePaid(sale)):'—'}</td>
                    <td style={{padding:'7px 7px',borderBottom:'1px solid #cbd5e1',textAlign:'right',fontVariantNumeric:'tabular-nums',color:'#b45309',fontWeight:700}}>{sale?money(materialSalePending(sale)):'—'}</td>
                  </tr>;
                })}
                {!filteredStockOutHistory.length&&<tr><td colSpan={9} style={{padding:12,textAlign:'center',color:'#64748b'}}>No stock out entries found</td></tr>}
              </tbody>
            </table>
            <div style={{padding:'6px 14px',background:'#f8fafc'}}>
              <SalaryPrintFooter/>
            </div>
          </div>
        }/>;
      })()}
      {printMaterialSale&&(()=>{
        const saleHeaderCompany=multiUnit&&printMaterialSale.garmentUnit?{...company,name:printMaterialSale.garmentUnit}:company;
        const halfGstRate=Math.round((printMaterialSale.gstPercent/2)*100)/100;
        const halfGstAmt=Math.round((printMaterialSale.gstAmount/2)*100)/100;
        const paidAmt=materialSalePaid(printMaterialSale);
        const pendingAmt=materialSalePending(printMaterialSale);
        return <PrintPreview onClose={()=>setPrintMaterialSale(null)} extra={<button type="button" className="outline" onClick={()=>openMaterialSaleSms(printMaterialSale)}><MessageSquare size={15}/> Send SMS</button>} doc={
          <div className="tax-doc salary-doc material-sale-slip compact-print-slip" style={{border:'1.5px solid #1e3a8a',borderRadius:8,overflow:'hidden',background:'#fff',padding:0}}>
            <div style={{padding:'10px 16px',borderBottom:'1.5px solid #1e3a8a'}}>
              <CompanyPrintHeader company={saleHeaderCompany}/>
            </div>
            <div style={{background:'#dbeafe',color:'#1e3a8a',textAlign:'center',fontSize:12.5,fontWeight:800,letterSpacing:'0.7px',padding:'6px 12px',borderBottom:'1px solid #93c5fd',textTransform:'uppercase'}}>
              MATERIAL SALE BILL / RECEIPT
            </div>
            <div style={{display:'grid',gridTemplateColumns:'1.2fr 1fr',borderBottom:'1px solid #cbd5e1',fontSize:12}}>
              <div style={{padding:'10px 14px',borderRight:'1px solid #cbd5e1',display:'grid',gap:3,alignContent:'start'}}>
                <span style={{fontSize:10,fontWeight:700,textTransform:'uppercase',color:'#64748b',letterSpacing:'0.4px'}}>Bill To (Customer)</span>
                <strong style={{fontSize:13,color:'#0f172a'}}>{printMaterialSale.customer}</strong>
                {printMaterialSale.customerPhone&&<span>Mobile: {printMaterialSale.customerPhone}</span>}
                {printMaterialSale.customerAddress&&<span>Address: {printMaterialSale.customerAddress}</span>}
              </div>
              <div style={{padding:'10px 14px',display:'grid',gap:3,alignContent:'start'}}>
                <span style={{fontSize:10,fontWeight:700,textTransform:'uppercase',color:'#64748b',letterSpacing:'0.4px'}}>Bill Details</span>
                <div style={{display:'flex',justifyContent:'space-between',gap:10}}><span style={{color:'#64748b'}}>Bill No</span><strong>{printMaterialSale.number}</strong></div>
                <div style={{display:'flex',justifyContent:'space-between',gap:10}}><span style={{color:'#64748b'}}>Date</span><strong>{displayDate(printMaterialSale.date)}</strong></div>
                <div style={{display:'flex',justifyContent:'space-between',gap:10}}><span style={{color:'#64748b'}}>Stock Out Ref</span><strong>{printMaterialSale.stockOutId}</strong></div>
                {multiUnit&&printMaterialSale.garmentUnit&&<div style={{display:'flex',justifyContent:'space-between',gap:10}}><span style={{color:'#64748b'}}>Garment Unit</span><strong>{printMaterialSale.garmentUnit}</strong></div>}
              </div>
            </div>
            <table style={{width:'100%',borderCollapse:'collapse',fontSize:12}}>
              <thead>
                <tr>
                  <th style={{background:'#1e3a8a',color:'#fff',fontSize:10.5,fontWeight:700,textTransform:'uppercase',padding:'7px 10px',textAlign:'left',width:40}}>SL</th>
                  <th style={{background:'#1e3a8a',color:'#fff',fontSize:10.5,fontWeight:700,textTransform:'uppercase',padding:'7px 10px',textAlign:'left'}}>MATERIAL &amp; SUBCATEGORY</th>
                  <th style={{background:'#1e3a8a',color:'#fff',fontSize:10.5,fontWeight:700,textTransform:'uppercase',padding:'7px 10px',textAlign:'left',width:90}}>QTY</th>
                  <th style={{background:'#1e3a8a',color:'#fff',fontSize:10.5,fontWeight:700,textTransform:'uppercase',padding:'7px 10px',textAlign:'left',width:110}}>RATE</th>
                  <th style={{background:'#1e3a8a',color:'#fff',fontSize:10.5,fontWeight:700,textTransform:'uppercase',padding:'7px 10px',textAlign:'right',width:95}}>SUBTOTAL</th>
                  {printMaterialSale.gstPercent>0&&<th style={{background:'#1e3a8a',color:'#fff',fontSize:10.5,fontWeight:700,textTransform:'uppercase',padding:'7px 10px',textAlign:'right',width:85}}>GST ({printMaterialSale.gstPercent}%)</th>}
                  <th style={{background:'#1e3a8a',color:'#fff',fontSize:10.5,fontWeight:700,textTransform:'uppercase',padding:'7px 10px',textAlign:'right',width:95}}>TOTAL</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td style={{padding:'8px 10px',borderBottom:'1px solid #cbd5e1',borderRight:'1px solid #e2e8f0'}}>1</td>
                  <td style={{padding:'8px 10px',borderBottom:'1px solid #cbd5e1',borderRight:'1px solid #e2e8f0'}}><strong>{printMaterialSale.item} / {printMaterialSale.subcategory}</strong></td>
                  <td style={{padding:'8px 10px',borderBottom:'1px solid #cbd5e1',borderRight:'1px solid #e2e8f0'}}>{printMaterialSale.quantity} {printMaterialSale.unit}</td>
                  <td style={{padding:'8px 10px',borderBottom:'1px solid #cbd5e1',borderRight:'1px solid #e2e8f0'}}>{money(printMaterialSale.rate)} / {printMaterialSale.unit}</td>
                  <td style={{padding:'8px 10px',borderBottom:'1px solid #cbd5e1',borderRight:'1px solid #e2e8f0',textAlign:'right',fontVariantNumeric:'tabular-nums'}}>{money(printMaterialSale.subtotal)}</td>
                  {printMaterialSale.gstPercent>0&&<td style={{padding:'8px 10px',borderBottom:'1px solid #cbd5e1',borderRight:'1px solid #e2e8f0',textAlign:'right',fontVariantNumeric:'tabular-nums'}}>{money(printMaterialSale.gstAmount)}</td>}
                  <td style={{padding:'8px 10px',borderBottom:'1px solid #cbd5e1',textAlign:'right',fontVariantNumeric:'tabular-nums'}}><strong>{money(printMaterialSale.total)}</strong></td>
                </tr>
              </tbody>
            </table>
            <div style={{display:'grid',gridTemplateColumns:'1.15fr 1fr',borderBottom:'1px solid #cbd5e1',fontSize:12}}>
              <div style={{padding:'10px 14px',borderRight:'1px solid #cbd5e1',textAlign:'left'}}>
                <span style={{display:'block',fontSize:10,fontWeight:700,textTransform:'uppercase',color:'#64748b',letterSpacing:'0.4px',marginBottom:4}}>Remarks / Notes</span>
                <span>{printMaterialSale.remarks&&printMaterialSale.remarks!=='-'?printMaterialSale.remarks:'—'}</span>
              </div>
              <div style={{padding:'8px 14px',display:'grid',gap:4,background:'#f8fafc'}}>
                <div style={{display:'flex',justifyContent:'space-between'}}><span>Subtotal</span><span>{money(printMaterialSale.subtotal)}</span></div>
                {printMaterialSale.gstPercent>0&&<>
                  <div style={{display:'flex',justifyContent:'space-between'}}><span>CGST ({halfGstRate}%)</span><span>{money(halfGstAmt)}</span></div>
                  <div style={{display:'flex',justifyContent:'space-between'}}><span>SGST ({halfGstRate}%)</span><span>{money(Math.round((printMaterialSale.gstAmount-halfGstAmt)*100)/100)}</span></div>
                </>}
                <div style={{display:'flex',justifyContent:'space-between',borderTop:'1px solid #cbd5e1',paddingTop:4,marginTop:2,fontSize:13}}><strong>Total Bill</strong><strong>{money(printMaterialSale.total)}</strong></div>
                <div style={{display:'flex',justifyContent:'space-between'}}><span>Amount Paid</span><strong style={{color:'#15803d'}}>{money(paidAmt)}</strong></div>
                <div style={{display:'flex',justifyContent:'space-between'}}><span>Pending Balance</span><strong style={{color:pendingAmt>0?'#b45309':'#15803d'}}>{money(pendingAmt)}</strong></div>
              </div>
            </div>
            {printMaterialSale.payments.length>0&&<>
              <div style={{background:'#eff6ff',color:'#1e3a8a',fontSize:10.5,fontWeight:800,textTransform:'uppercase',padding:'5px 12px',borderBottom:'1px solid #bfdbfe',letterSpacing:'0.4px'}}>Payment History</div>
              <table style={{width:'100%',borderCollapse:'collapse',fontSize:12}}>
                <thead>
                  <tr>
                    <th style={{background:'#1e3a8a',color:'#fff',fontSize:10.5,fontWeight:700,textTransform:'uppercase',padding:'6px 10px',textAlign:'left',width:110}}>DATE</th>
                    <th style={{background:'#1e3a8a',color:'#fff',fontSize:10.5,fontWeight:700,textTransform:'uppercase',padding:'6px 10px',textAlign:'left',width:90}}>MODE</th>
                    <th style={{background:'#1e3a8a',color:'#fff',fontSize:10.5,fontWeight:700,textTransform:'uppercase',padding:'6px 10px',textAlign:'left'}}>REMARKS</th>
                    <th style={{background:'#1e3a8a',color:'#fff',fontSize:10.5,fontWeight:700,textTransform:'uppercase',padding:'6px 10px',textAlign:'right',width:110}}>AMOUNT</th>
                  </tr>
                </thead>
                <tbody>
                  {printMaterialSale.payments.map(p=><tr key={p.id}>
                    <td style={{padding:'7px 10px',borderBottom:'1px solid #cbd5e1',borderRight:'1px solid #e2e8f0'}}>{displayDate(p.date)}</td>
                    <td style={{padding:'7px 10px',borderBottom:'1px solid #cbd5e1',borderRight:'1px solid #e2e8f0'}}>{p.mode}</td>
                    <td style={{padding:'7px 10px',borderBottom:'1px solid #cbd5e1',borderRight:'1px solid #e2e8f0'}}>{p.remarks||'—'}</td>
                    <td style={{padding:'7px 10px',borderBottom:'1px solid #cbd5e1',textAlign:'right',fontVariantNumeric:'tabular-nums'}}><strong>{money(p.amount)}</strong></td>
                  </tr>)}
                </tbody>
              </table>
            </>}
            <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',borderBottom:'1px solid #cbd5e1',fontSize:11.5,fontWeight:600,color:'#334155'}}>
              <div style={{padding:'10px 14px 26px',borderRight:'1px solid #cbd5e1'}}>Customer Signature</div>
              <div style={{padding:'10px 14px 26px',textAlign:'right'}}>Authorized Signatory</div>
            </div>
            <div style={{padding:'6px 14px',background:'#f8fafc'}}>
              <SalaryPrintFooter/>
            </div>
          </div>
        }/>;
      })()}
      {materialSaleSmsDraft&&materialSaleSmsTarget&&<SmsComposerModal draft={materialSaleSmsDraft} setDraft={setMaterialSaleSmsDraft} onClose={()=>{setMaterialSaleSmsDraft(null);setMaterialSaleSmsTarget(null);setMaterialSaleSmsNotice('');}} sending={materialSaleSmsSending} notice={materialSaleSmsNotice} language={smsLanguage} onLanguageChange={lang=>{setSmsLanguage(lang);setMaterialSaleSmsDraft({...materialSaleSmsDraft,message:formatMaterialSaleSms({customerName:materialSaleSmsTarget.customer,billNo:materialSaleSmsTarget.number,date:displayDate(materialSaleSmsTarget.date),item:materialSaleSmsTarget.item,subcategory:materialSaleSmsTarget.subcategory,quantity:materialSaleSmsTarget.quantity,unit:materialSaleSmsTarget.unit,total:materialSaleSmsTarget.total,paid:materialSalePaid(materialSaleSmsTarget),pending:materialSalePending(materialSaleSmsTarget),companyName:company.name,language:lang})});}} onSend={async()=>{setMaterialSaleSmsSending(true);setMaterialSaleSmsNotice('');const res=await sendSmsViaGateway({...materialSaleSmsDraft,referenceType:'material_sale',referenceId:materialSaleSmsTarget.number});setMaterialSaleSmsSending(false);if(res.ok){setMaterialSaleSmsDraft(null);setMaterialSaleSmsTarget(null);setMessage('Material sale SMS queued.');}else{setMaterialSaleSmsNotice(res.message);}}}/>}
      <AttachmentPreviewModal file={previewMaterialAttachment} onClose={()=>setPreviewMaterialAttachment(null)}/>
      </>;})()}
      {outTab==='school'&&<><div className="filterbar ready-stock-filter"><label>Year<select value={outYear} onChange={e=>setOutYear(e.target.value)}><option value="">All years</option>{outSchoolYears.map(y=><option key={y}>{y}</option>)}</select></label><label>School<select value={outParty} onChange={e=>setOutParty(e.target.value)}><option value="">All schools</option>{outSchoolOptions.map(s=><option key={s}>{s}</option>)}</select></label><label>Gender<select value={outGender} onChange={e=>setOutGender(e.target.value)}><option value="">All</option>{outGenderOptions.map(g=><option key={g}>{g}</option>)}</select></label><label>Garment<select value={outGarment} onChange={e=>setOutGarment(e.target.value)}><option value="">All garments</option>{outGarmentOptions.map(g=><option key={g}>{g}</option>)}</select></label><label>Size<select value={outSize} onChange={e=>setOutSize(e.target.value)}><option value="">All sizes</option>{outSizeOptions.map(s=><option key={s}>{s}</option>)}</select></label></div><Stats values={schoolOutStats}/><Table title="School stock issues" copy="Issued ready stock with generated tax invoices" headers={['ID','DATE','GENDER','SCHOOL','GARMENT','SIZE','COUNT','PRICE','TOTAL','INVOICE']} rows={schoolSaleRows} paged action={<button className="primary" onClick={()=>openIssueStockModal('School')}><Plus size={15}/> Issue stock to school</button>} actions={row=>{const sale=sales.find(s=>s.id===row[0]);const invoice=sale?invoices.find(inv=>inv.invoiceNo===sale.invoiceNo):undefined;return <div className="table-actions">{invoice&&<button className="outline mini-action" onClick={()=>setPreviewInvoice(invoice)}><Printer size={14}/></button>}{sale&&<button className="outline mini-action danger" onClick={()=>deleteSale(sale)}><Trash2 size={14}/></button>}</div>}}/></>}
      {outTab==='customer'&&<><div className="filterbar ready-stock-filter"><label>Year<select value={outYear} onChange={e=>setOutYear(e.target.value)}><option value="">All years</option>{customerYears.map(y=><option key={y}>{y}</option>)}</select></label><label>Customer<select value={outParty} onChange={e=>setOutParty(e.target.value)}><option value="">All customers</option>{outCustomerOptions.map(c=><option key={c} value={c}>{c}</option>)}</select></label><label>Garment<select value={outGarment} onChange={e=>setOutGarment(e.target.value)}><option value="">All garments</option>{customerGarmentOptions.map(g=><option key={g}>{g}</option>)}</select></label><label>Size<select value={outSize} onChange={e=>setOutSize(e.target.value)}><option value="">All sizes</option>{customerSizeOptions.map(s=><option key={s}>{s}</option>)}</select></label></div><Stats values={customerOutStats}/><Table title="Customer stock issues" copy="Issued ready stock with generated tax invoices" headers={['ID','DATE','TYPE','CUSTOMER','GARMENT','SIZE','COUNT','PRICE','TOTAL','INVOICE']} rows={customerSaleRows} paged action={<button className="primary" onClick={()=>openIssueStockModal('Customer')}><Plus size={15}/> Issue stock to customer</button>} actions={row=>{const sale=sales.find(s=>s.id===row[0]);const invoice=sale?invoices.find(inv=>inv.invoiceNo===sale.invoiceNo):undefined;return <div className="table-actions">{invoice&&<button className="outline mini-action" onClick={()=>setPreviewInvoice(invoice)}><Printer size={14}/></button>}{sale&&<button className="outline mini-action danger" onClick={()=>deleteSale(sale)}><Trash2 size={14}/></button>}</div>}}/></>}
      </div>
    </div>}
    {tab==='items'&&<div className="inventory-view-panel"><div className="inventory-tab-content">
      <div className="filterbar ready-stock-filter">
        <label>Item<select value={itemFilter} onChange={e=>{setItemFilter(e.target.value);setItemSubcategoryFilter('');}}><option value="">All items</option>{materialHeads.map(row=><option key={row[1]} value={row[1]}>{row[0]} - {row[1]}</option>)}</select></label>
        <label>Subcategory<select value={itemSubcategoryFilter} onChange={e=>setItemSubcategoryFilter(e.target.value)}><option value="">All subcategories</option>{itemHeadSubcategories.map(category=><option key={category} value={category}>{category==='-'?'General':category}</option>)}</select></label>
        <label>Unit<select value={itemUnitFilter} onChange={e=>setItemUnitFilter(e.target.value)}><option value="">All units</option>{materialUnitOptions.map(unit=><option key={unit}>{unit}</option>)}</select></label>
        <button className="outline" onClick={()=>{setItemFilter('');setItemSubcategoryFilter('');setItemUnitFilter('');}}>Clear Filters</button>
      </div>
      <Table title="Item head list" copy="Items and subcategories used in stock in and stock out" headers={['ITEM CODE','ITEM','SUBCATEGORY','UNIT','AVAILABLE QTY']} rows={filteredItemHeads.map(r=>{const pack=materialPackInfo(r);return [r[0],r[1],r[2],pack?`${r[3]} (1 ${pack.packUnit} = ${pack.packSize})`:r[3],formatMaterialAvailableQty(Number(r[4]||0),r[3],pack)];})} paged action={<button className="primary" onClick={()=>{setItemError('');setItemForm({code:nextMaterialItemCode(normalizedItems),name:'',subcategory:'',unit:'Piece',openingQty:0,packUnit:'',packSize:0});setShowAddItem(true);}}><Plus size={15}/> Add Item</button>} actions={row=>{const actualRow=normalizedItems.find(item=>materialKey(item[1],item[2])===materialKey(row[1],row[2]))||(row as MaterialRow);return <button type="button" className="outline mini-action dropdown-trigger" aria-haspopup="menu" aria-expanded={!!itemMenu&&materialKey(itemMenu.row[1],itemMenu.row[2])===materialKey(actualRow[1],actualRow[2])} onClick={event=>{
        event.stopPropagation();
        const rect=event.currentTarget.getBoundingClientRect();
        setItemMenu(current=>current&&materialKey(current.row[1],current.row[2])===materialKey(actualRow[1],actualRow[2])?null:{row:actualRow,top:Math.max(8,Math.min(rect.bottom+4,window.innerHeight-110)),left:Math.max(8,Math.min(rect.right-150,window.innerWidth-158))});
      }}>Actions <span className="dropdown-arrow"/></button>;}}/>
      {itemDelete&&createPortal(<div className="stock-modal-overlay material-entry-overlay material-delete-overlay"><article className="card measurement-form entry-modal material-delete-dialog" role="dialog" aria-modal="true" aria-labelledby="material-delete-title" aria-describedby="material-delete-description" onClick={event=>event.stopPropagation()}>
        <button type="button" className="material-delete-close" aria-label="Close delete dialog" onClick={()=>setItemDelete(null)}><X size={18}/></button>
        <div className="material-delete-icon"><AlertTriangle size={26}/></div>
        <h3 id="material-delete-title">{itemDelete.blocked?'Cannot delete item':'Delete item?'}</h3>
        <p id="material-delete-description">{itemDelete.blocked?'This item is linked to stock history. Keep it to preserve your inventory records.':'Are you sure you want to delete this material item? This action cannot be undone.'}</p>
        <div className="material-delete-details"><span>{itemDelete.item[0]}</span><strong>{itemDelete.item[1]}</strong><small>{!itemDelete.item[2]||itemDelete.item[2]==='-'?'General':itemDelete.item[2]} · {itemDelete.item[3]}</small></div>
        <div className="form-actions"><button autoFocus type="button" className="outline" onClick={()=>setItemDelete(null)}>{itemDelete.blocked?'Close':'Cancel'}</button>{!itemDelete.blocked&&<button type="button" className="danger-btn" onClick={confirmItemDelete}><Trash2 size={16}/> Delete Item</button>}</div>
      </article></div>,document.body)}
      {itemMenu&&createPortal(<div className="dropdown-menu material-item-action-menu" role="menu" style={{position:'fixed',top:itemMenu.top,left:itemMenu.left,zIndex:18000}} onClick={event=>event.stopPropagation()}>
        <button type="button" role="menuitem" className="dropdown-item" onClick={()=>{const row=itemMenu.row;const pack=materialPackInfo(row);setEditItem({original:row,code:row[0],name:row[1],subcategory:row[2],unit:row[3],packUnit:pack?.packUnit||'',packSize:pack?.packSize||0,quantity:Number(row[4]||0)});setEditUnitConfirm(false);setEditItemError('');setItemMenu(null)}}><Pencil size={14}/> Edit</button>
        <button type="button" role="menuitem" className="dropdown-item danger" onClick={()=>{const row=itemMenu.row;setItemMenu(null);deleteItem(row)}}><Trash2 size={14}/> Delete</button>
      </div>,document.body)}
      {editItem&&createPortal(<div className="stock-modal-overlay material-entry-overlay"><article className="card measurement-form entry-modal item-head-modal" role="dialog" aria-modal="true" aria-label="Edit material item" onClick={event=>event.stopPropagation()}>
        <div className="form-title"><div><h2>Edit material item</h2><p>Item code, name, unit and pack conversion apply to all subcategories of this material.</p></div><button className="outline" onClick={()=>setEditItem(null)}>Close</button></div>
        <div className="form-grid">
          <label>Item code<input value={editItem.code} onChange={event=>setEditItem({...editItem,code:event.target.value})}/></label>
          <label>Item name<input disabled={editFamilyStockOutUsed} value={editItem.name} onChange={event=>setEditItem({...editItem,name:event.target.value})}/></label>
          <label>Subcategory<input disabled={editVariantStockOutUsed} value={editItem.subcategory} onChange={event=>setEditItem({...editItem,subcategory:event.target.value})}/></label>
          <label>Unit<select value={editItem.unit} onChange={event=>setEditItem({...editItem,unit:event.target.value})}>{Array.from(new Set(['Piece','Meter','Kg','Box','Roll',editItem.unit])).map(unit=><option key={unit}>{unit}</option>)}</select></label>
          <label>Purchase / Pack unit (optional)<select value={editItem.packUnit} onChange={event=>setEditItem({...editItem,packUnit:event.target.value,packSize:event.target.value?editItem.packSize:0})}><option value="">None (direct {editItem.unit})</option>{['Box','Roll','Pack','Carton','Bundle'].filter(u=>u!==editItem.unit).map(u=><option key={u} value={u}>{u}</option>)}</select></label>
          {editItem.packUnit&&<label>{editItem.unit} per {editItem.packUnit}<input type="number" min="1" step="any" value={editItem.packSize||''} onChange={event=>setEditItem({...editItem,packSize:Number(event.target.value)})} placeholder={`e.g. 500`}/></label>}
          <label>Available quantity ({editItem.unit})<input type="number" min="0" step={editItem.unit==='Piece'?'1':'any'} value={editItem.quantity} onChange={event=>setEditItem({...editItem,quantity:Number(event.target.value)})}/></label>
        </div>
        {editFamilyStockOutUsed
          ?<p className="job-quality-note">Stock Out history exists — Item name and used Subcategory names are locked. You can still update Item code, Unit (with confirmation), Pack conversion, and Available quantity (records a Stock Adjustment).</p>
          :editFamilyUsed&&<p className="job-quality-note">Only Stock In exists (no Stock Out yet) — all fields are editable. Renaming Item or Subcategory updates matching Stock In history, and changing Available quantity records a Stock Adjustment.</p>}
        {editItemError&&<p className="stock-form-error" role="alert">{editItemError}</p>}
        <div className="form-actions"><button className="outline" onClick={()=>{setEditItem(null);setEditUnitConfirm(false);}}>Cancel</button><button className="primary" onClick={()=>saveItemEdit(false)}><Save size={15}/> Save Changes</button></div>
      </article></div>,document.body)}
      {editItem&&editUnitConfirm&&createPortal(<div className="stock-modal-overlay material-entry-overlay" style={{zIndex:19000}} onClick={()=>setEditUnitConfirm(false)}><article className="card measurement-form entry-modal" style={{maxWidth:500,width:'94vw'}} role="dialog" aria-modal="true" aria-label="Confirm material changes" onClick={e=>e.stopPropagation()}>
        <div className="form-title"><div><h2>Confirm Material Changes</h2><p>Please review the updates below before saving.</p></div><button type="button" className="outline" onClick={()=>setEditUnitConfirm(false)}>Close</button></div>
        <ul style={{margin:'8px 0 12px',paddingLeft:18,fontSize:13,color:'#1e293b',lineHeight:1.6}}>
          {editItem.name.trim()!==editItem.original[1]&&<li><strong>Item name:</strong> {editItem.original[1]} → <strong>{editItem.name.trim()}</strong> (updates Stock In history)</li>}
          {(editItem.subcategory.trim()||'-')!==editItem.original[2]&&<li><strong>Subcategory:</strong> {editItem.original[2]} → <strong>{editItem.subcategory.trim()||'-'}</strong> (updates Stock In history)</li>}
          {editFamilyUsed&&editItem.unit.trim()!==editItem.original[3]&&<li><strong>Unit:</strong> {editItem.original[3]} → <strong>{editItem.unit.trim()}</strong> (all subcategories; future Stock In/Out &amp; Sales use {editItem.unit.trim()}{materialSales.some(s=>s.item===editItem.original[1])?'; past printed bills keep '+editItem.original[3]:''})</li>}
          {Number(editItem.quantity)!==Number(editItem.original[4]||0)&&<li><strong>Available quantity:</strong> {editItem.original[4]||0} → <strong>{editItem.quantity}</strong> ({Number(editItem.quantity)>Number(editItem.original[4]||0)?`+${Math.round((Number(editItem.quantity)-Number(editItem.original[4]||0))*10000)/10000} Stock In adjustment`:`-${Math.round((Number(editItem.original[4]||0)-Number(editItem.quantity))*10000)/10000} Stock Out adjustment`})</li>}
        </ul>
        <div className="form-actions">
          <button type="button" className="outline" onClick={()=>setEditUnitConfirm(false)}>Cancel</button>
          <button type="button" className="primary" onClick={()=>saveItemEdit(true)}><Save size={15}/> Yes, Save Changes</button>
        </div>
      </article></div>,document.body)}
      {showAddItem&&createPortal(<div className="stock-modal-overlay material-entry-overlay"><article className="card measurement-form entry-modal item-head-modal" role="dialog" aria-modal="true" aria-label="Add item" onClick={e=>e.stopPropagation()}><div className="form-title"><div><h2>Add item</h2><p>Add an item with multiple subcategories. Choose an existing item name to add more subcategories.</p></div></div>
      <div className="form-grid">
        <label>Item code<input value={itemForm.code} onChange={e=>setItemForm({...itemForm,code:e.target.value})} readOnly aria-label="Item code"/></label>
        <label>Item name<input list="material-item-names" value={itemForm.name} onChange={e=>{const name=e.target.value;const existing=materialHeads.find(r=>r[1].toLowerCase()===name.trim().toLowerCase());const existingPack=materialPackInfo(existing);setItemForm({...itemForm,name,code:existing?.[0]||nextMaterialItemCode(normalizedItems),unit:existing?.[3]||itemForm.unit,packUnit:existingPack?.packUnit||itemForm.packUnit,packSize:existingPack?.packSize||itemForm.packSize});}} placeholder="Enter or select an item"/><datalist id="material-item-names">{materialHeads.map(r=><option key={r[1]} value={r[1]}/>)}</datalist></label>
        <label>Base / BOM unit <span style={{fontWeight:400,color:'#64748b',fontSize:11}}>(Piece or Meter for BOM)</span><select value={itemForm.unit} onChange={e=>setItemForm({...itemForm,unit:e.target.value})}>{Array.from(new Set(['Piece','Meter','Kg','Box','Roll',itemForm.unit])).map(unit=><option key={unit}>{unit}</option>)}</select></label>
        <label>Purchase / Pack unit (optional)<select value={itemForm.packUnit} onChange={e=>setItemForm({...itemForm,packUnit:e.target.value,packSize:e.target.value?itemForm.packSize:0})}><option value="">None (direct {itemForm.unit})</option>{['Box','Roll','Pack','Carton','Bundle'].filter(u=>u!==itemForm.unit).map(u=><option key={u} value={u}>{u}</option>)}</select></label>
        {itemForm.packUnit&&<label>{itemForm.unit} per {itemForm.packUnit}<input type="number" min="1" step="any" value={itemForm.packSize||''} onChange={e=>setItemForm({...itemForm,packSize:Number(e.target.value)})} placeholder="e.g. 500"/></label>}
      </div>
      <div className="material-subcategory-editor">
        <h3>Subcategories & opening quantities</h3>
        {itemVariants.map((row,index)=><div className="material-subcategory-row" key={index}>
          <label>Subcategory<input value={row.name} onChange={e=>setItemVariants(rows=>rows.map((r,i)=>i===index?{...r,name:e.target.value}:r))} placeholder="Example: Cat-1 (blank for General)"/></label>
          <label>Opening quantity<input type="number" min="0" value={row.openingQty} onChange={e=>setItemVariants(rows=>rows.map((r,i)=>i===index?{...r,openingQty:Number(e.target.value)}:r))}/></label>
          <button className="outline" disabled={itemVariants.length===1} onClick={()=>setItemVariants(rows=>rows.filter((_,i)=>i!==index))} aria-label={`Remove subcategory ${index+1}`}><Trash2 size={15}/></button>
        </div>)}
        <button className="outline" onClick={()=>setItemVariants(rows=>[...rows,{name:'',openingQty:0}])}><Plus size={15}/> Add Subcategory</button>
      </div>
      {itemError&&<p className="stock-form-error" role="alert">{itemError}</p>}
      <div className="form-actions"><button className="outline" onClick={()=>setShowAddItem(false)}>Cancel</button><button className="primary" onClick={addItem}><Save size={16}/> Save item</button></div>
    </article></div>,document.body)}
    </div></div>}
    {partyStockModal}
    {allocationModal}
    {issueStockModal}
    {smsDraft&&<SmsComposerModal draft={smsDraft} setDraft={setSmsDraft} onClose={()=>setSmsDraft(null)} onSend={sendStockIssueSms} sending={sendingSms} cancelLabel="Skip SMS" language={smsLanguage} onLanguageChange={language=>{setSmsLanguage(language);if(stockSmsContext)setSmsDraft({...smsDraft,message:formatStockOutSms({...stockSmsContext,language})});}}/>}
    {confirmStock&&<div className="salary-modal-overlay"><div className="salary-modal confirm-dialog" onClick={e=>e.stopPropagation()}><div className="confirm-icon"><AlertTriangle size={22}/></div><h3>Delete ready stock entry?</h3><p>This permanently removes <strong>{confirmStock.school}</strong> · <strong>{confirmStock.garment} (size {confirmStock.size})</strong> × <strong>{confirmStock.count} pcs</strong> from school ready stock. This action cannot be undone.</p><div className="salary-modal-actions"><button className="outline" onClick={()=>setConfirmStock(null)}>Cancel</button><button className="danger-btn" onClick={confirmDeleteSchoolStock}><Trash2 size={14}/> Yes, delete entry</button></div></div></div>}
    {previewInvoice&&<PrintPreview doc={<InvoiceDocument invoice={previewInvoice} company={company} garment/>} onClose={()=>setPreviewInvoice(null)} extra={<GarmentInvoiceSmsButton invoice={previewInvoice} companyName={company.name}/>}/>}
    {showBarcodeScanner&&<BarcodeScannerModal onScan={scanForSale?handleSaleBarcodeScan:handleBarcodeScanResult} onClose={()=>{setShowBarcodeScanner(false);setScanForSale(false)}}/>}
    {printBarcodes&&<PrintPreview doc={<BarcodePrintDocument barcodes={printBarcodes} company={company}/>} onClose={()=>setPrintBarcodes(null)}/>}
  </>} </section>;
}

function BarcodePrintDocument({barcodes,company}:{barcodes:SchoolBarcode[];company:CompanySettings}){
  const isSingle=barcodes.length===1;
  return <div className="barcode-print-page">
    <div className="barcode-print-header">
      <h2>{company.name||'Teli Apparels'}</h2>
      <p>School Dress Barcode Tag Labels — {barcodes.length} {isSingle?'label':'labels'} (Cut / Tear along dashed lines)</p>
    </div>
    <div className={'barcode-print-grid'+(isSingle?' single':'')}>
      {barcodes.map(b=><div key={b.id} className="barcode-print-card">
        <div className="barcode-print-info">
          <strong>{b.school}</strong>
          <div className="garment-tag-meta">
            <span className="badge">{b.gender}</span>
            <span>{b.garmentType}</span>
            <span>· Size {b.size}</span>
          </div>
          <span className="garment-tag-year">Year: {b.year||'2026-27'}{b.shortTime?' · '+b.shortTime:''}</span>
        </div>
        <div className="barcode-print-svg"><BarcodeImage value={b.barcode} width={3} height={45} fontSize={10}/></div>
        <div className="barcode-print-code">{b.barcode}</div>
      </div>)}
    </div>
  </div>;
}
