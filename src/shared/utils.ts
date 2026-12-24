import { useCallback, useEffect, useRef, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import type { InvoiceItem, StockSale, WorkType } from './types';

export const money=(value:number)=>{
  const rounded=Math.round((Number(value)||0)*10)/10;
  return `Rs. ${rounded.toLocaleString('en-IN',{maximumFractionDigits:1})}`;
};
export function getApiBaseUrl(): string {
  if (typeof window !== 'undefined') {
    const override = localStorage.getItem('garment_api_url_override');
    if (override && override.trim()) {
      let normalized=override.trim().replace(/\/$/, '').replace(/\/api$/i, '');
      try{const url=new URL(normalized);if(url.hostname==='garment.telicampus.in'){url.hostname='garment.telisoftware.com';normalized=url.href.replace(/\/$/,'');}}catch{}
      if(normalized!==override.trim().replace(/\/$/, ''))localStorage.setItem('garment_api_url_override',normalized);
      return normalized;
    }
  }
  if (import.meta.env.VITE_API_BASE_URL) {
    return import.meta.env.VITE_API_BASE_URL.replace(/\/$/, '');
  }
  if (typeof window !== 'undefined' && window.location.protocol !== 'file:') {
    const isHttps = window.location.protocol === 'https:';
    if (isHttps || window.location.hostname === 'garment.telisoftware.com') {
      return `${window.location.protocol}//${window.location.hostname}`;
    }
    return `http://${window.location.hostname}:47831`;
  }
  return 'http://127.0.0.1:47831';
}

export const API_BASE_URL = getApiBaseUrl();
const DOMAIN_ENDPOINTS:Record<string,string>={
  'garment-customers':'customers',
  'garment-schools':'schools',
  'garment-students':'students',
  'garment-employees':'employees',
  'garment-work-types':'work-types',
  'garment-assignments':'assignments',
  'garment-work-entries':'work-entries',
  'garment-advances':'advances',
  'garment-salary-history':'salary-payments',
  'garment-inventory-items':'inventory-items',
  'garment-stock-in':'stock-receipts',
  'garment-stock-out':'stock-issues',
  'garment-expense-vendors':'expense-vendors',
  'garment-expense-categories':'expense-categories',
  'garment-expenses':'expenses',
  'garment-company-settings':'company-settings',
  'garment-module-settings':'module-settings',
  'garment-school-collections':'school-collections',
  'garment-invoices':'invoices',
  'garment-invoice-payments':'invoice-payments',
  'garment-delivery-challans':'delivery-challans',
  'garment-attendance':'attendance',
};
const stateEndpoint=(key:string)=>DOMAIN_ENDPOINTS[key]
  ?`${API_BASE_URL}/api/${DOMAIN_ENDPOINTS[key]}`
  :`${API_BASE_URL}/api/state/${encodeURIComponent(key)}`;
const stateCache=new Map<string,unknown>();
const stateListeners=new Map<string,Set<(value:unknown)=>void>>();

export function getStoredTenantId(): string {
  if (typeof window === 'undefined') return 'default';
  try {
    const s = sessionStorage.getItem('garment_session') || localStorage.getItem('garment_session');
    if (s) {
      const p = JSON.parse(s);
      const tid = p.tenantId || p.currentUser?.email?.toLowerCase();
      if (tid === 'admin' || tid === 'default') return 'default';
      return tid || 'default';
    }
  } catch {}
  return 'default';
}

function paymentMetaKey(): string {
  return `garment_payment_meta_${getStoredTenantId()}`;
}
function savePaymentMeta(items: unknown): void {
  if (typeof window === 'undefined' || !Array.isArray(items)) return;
  try {
    const map: Record<string, { advanceAmount?: number; advanceSources?: unknown[]; receiptNo?: string }> = {};
    for (const row of items as Array<{ id?: string; advanceAmount?: number; advanceSources?: unknown[]; receiptNo?: string }>) {
      if (!row?.id) continue;
      if ((row.advanceAmount || 0) > 0 || (row.advanceSources?.length || 0) > 0 || row.receiptNo) {
        map[row.id] = {
          ...(row.advanceAmount ? { advanceAmount: row.advanceAmount } : {}),
          ...(row.advanceSources?.length ? { advanceSources: row.advanceSources } : {}),
          ...(row.receiptNo ? { receiptNo: row.receiptNo } : {}),
        };
      }
    }
    localStorage.setItem(paymentMetaKey(), JSON.stringify(map));
  } catch {}
}
function mergePaymentMeta<T>(items: T): T {
  if (typeof window === 'undefined' || !Array.isArray(items)) return items;
  try {
    const raw = localStorage.getItem(paymentMetaKey());
    if (!raw) return items;
    const map = JSON.parse(raw) as Record<string, { advanceAmount?: number; advanceSources?: unknown[]; receiptNo?: string }>;
    return items.map((row: Record<string, unknown>) => {
      const meta = row?.id ? map[String(row.id)] : undefined;
      if (!meta) return row;
      return {
        ...row,
        ...(meta.advanceAmount && !row.advanceAmount ? { advanceAmount: meta.advanceAmount } : {}),
        ...(meta.advanceSources && !row.advanceSources ? { advanceSources: meta.advanceSources } : {}),
        ...(meta.receiptNo && !row.receiptNo ? { receiptNo: meta.receiptNo } : {}),
      };
    }) as unknown as T;
  } catch {
    return items;
  }
}

function publishState<T>(key:string,value:T){
  const merged = key === 'garment-invoice-payments' ? mergePaymentMeta(value) : value;
  const tenantId = getStoredTenantId();
  stateCache.set(`${tenantId}:${key}`,merged);
  try {
    if (typeof window !== 'undefined') localStorage.setItem(`garment_data_${tenantId}_${key}`, JSON.stringify(merged));
  } catch {}
  stateListeners.get(key)?.forEach(listener=>listener(merged));
}

const retailSaveQueues=new Map<string,Promise<void>>();
const jobSaveQueues=new Map<string,Promise<void>>();
const inFlightSaves=new Map<string,number>();
const dirtyLocalKeys=new Set<string>();
async function saveState<T>(key:string,value:T){
  const tenantId = getStoredTenantId();
  const write=async()=>{
  try {
    const response=await fetch(stateEndpoint(key),{
      method:'PUT',
      headers:{'Content-Type':'application/json', 'X-Tenant-ID': tenantId},
      body:JSON.stringify(value)
    });
    if(!response.ok)throw new Error(`Unable to save backend state for ${key}`);
  } catch (err) {
    console.warn(`Backend state save error for ${key}:`, err);
    throw err;
  }
  };
  if(key==='garment-production-job-cards'){
    const queued=(jobSaveQueues.get(tenantId)||Promise.resolve()).catch(()=>{}).then(write);
    jobSaveQueues.set(tenantId,queued);
    return queued;
  }
  if(key!=='garment-retail-ledger')return write();
  const queued=(retailSaveQueues.get(tenantId)||Promise.resolve()).catch(()=>{}).then(write);
  retailSaveQueues.set(tenantId,queued);return queued;
}

export function useStoredState<T>(key:string,initialValue:T){
  const pendingRetailKey=()=>`garment_retail_pending_${getStoredTenantId()}`;
  const readPendingRetail=()=>{
    if(key!=='garment-retail-ledger'||typeof window==='undefined')return null;
    try{return localStorage.getItem(pendingRetailKey());}catch{return null;}
  };
  const [value,setValue]=useState<T>(()=>{
    const pending=readPendingRetail();if(pending){try{return JSON.parse(pending) as T;}catch{}}
    const tenantId = getStoredTenantId();
    const cacheKey = `${tenantId}:${key}`;
    if (stateCache.has(cacheKey)) return stateCache.get(cacheKey) as T;
    try {
      const local = typeof window !== 'undefined'
        ? (localStorage.getItem(`garment_data_${tenantId}_${key}`) || (tenantId === 'default' ? localStorage.getItem(`garment_data_${key}`) : null))
        : null;
      if (local) {
        const parsed = JSON.parse(local);
        if (parsed !== null && parsed !== undefined && (Array.isArray(parsed) ? parsed.length > 0 : true)) {
          stateCache.set(cacheKey, parsed);
          return parsed;
        }
      }
    } catch {}
    return initialValue;
  });
  const latest=useRef(value);
  const changedLocally=useRef(Boolean(readPendingRetail()));
  latest.current=value;

  useEffect(()=>{
    const listener=(next:unknown)=>{
      latest.current=next as T;
      setValue(next as T);
    };
    const listeners=stateListeners.get(key)??new Set();
    listeners.add(listener);
    stateListeners.set(key,listeners);
    return()=>{
      listeners.delete(listener);
      if(!listeners.size)stateListeners.delete(key);
    };
  },[key]);

  useEffect(()=>{
    let active=true;
    const tenantId = getStoredTenantId();
    const flushPendingRetail=async()=>{
      const pending=readPendingRetail();if(!pending)return;
      await saveState(key,JSON.parse(pending) as T);
      if(readPendingRetail()===pending){localStorage.removeItem(pendingRetailKey());changedLocally.current=false;}
    };
    const loadCloudState=()=>{const readValue=latest.current;return flushPendingRetail().then(()=>fetch(stateEndpoint(key), {headers: { 'X-Tenant-ID': tenantId }}))
      .then(async response=>{
        if(response.status===404)return null;
        if(!response.ok)throw new Error(`Unable to load ${key}`);
        const body=await response.json() as {data:T};
        return body.data;
      })
      .then(data=>{
        if(!active || !data)return;
        const cacheKey=`${tenantId}:${key}`;
        if((inFlightSaves.get(cacheKey)||0)>0||dirtyLocalKeys.has(cacheKey))return;
        if(!changedLocally.current&&(key!=='garment-retail-ledger'||latest.current===readValue))publishState(key,data);
      })
      .catch(console.error);};
    loadCloudState();
    const onFocus=()=>loadCloudState();
    const onVisibility=()=>{if(document.visibilityState==='visible')loadCloudState()};
    window.addEventListener('focus',onFocus);
    document.addEventListener('visibilitychange',onVisibility);
    const timer=window.setInterval(()=>{if(document.visibilityState==='visible')loadCloudState()},15000);
    return()=>{active=false;window.removeEventListener('focus',onFocus);document.removeEventListener('visibilitychange',onVisibility);window.clearInterval(timer)};
  },[key]);

  const updateValue=useCallback<Dispatch<SetStateAction<T>>>(update=>{
    const tenantId=getStoredTenantId();
    const cacheKey=`${tenantId}:${key}`;
    changedLocally.current=true;
    inFlightSaves.set(cacheKey,(inFlightSaves.get(cacheKey)||0)+1);
    const next=typeof update==='function'?(update as (current:T)=>T)(latest.current):update;
    if(key==='garment-retail-ledger'&&typeof window!=='undefined')localStorage.setItem(pendingRetailKey(),JSON.stringify(next));
    if(key==='garment-invoice-payments')savePaymentMeta(next);
    latest.current=next;
    publishState(key,next);
    const onError=(error:unknown)=>{
      inFlightSaves.set(cacheKey,Math.max(0,(inFlightSaves.get(cacheKey)||1)-1));
      dirtyLocalKeys.add(cacheKey);
      console.error(`Unable to save ${key}:`,error);
    };
    saveState(key,next).then(()=>{
      inFlightSaves.set(cacheKey,Math.max(0,(inFlightSaves.get(cacheKey)||1)-1));
      dirtyLocalKeys.delete(cacheKey);
      if(key==='garment-retail-ledger'&&typeof window!=='undefined'){
        if(readPendingRetail()!==JSON.stringify(next))return;
        localStorage.removeItem(pendingRetailKey());
      }
      changedLocally.current=false;
    }).catch(onError);
  },[key]);

  return [value,updateValue] as const;
}
export const workTypeCode=(workType:WorkType)=>workType.code||String(Number(workType.id.replace(/\D/g,''))||'');
export const inRange=(date:string,from:string,to:string)=>date>=from&&date<=to;

export const cleanupPrintClasses=()=>{
  if(typeof document!=='undefined'){
    document.body.classList.remove('printing-preview');
  }
};

export const printPage=()=>{
  if(typeof document==='undefined')return;
  document.body.classList.add('printing-preview');
  const onAfterPrint=()=>{
    cleanupPrintClasses();
    window.removeEventListener('afterprint',onAfterPrint);
  };
  window.addEventListener('afterprint',onAfterPrint,{once:true});
  try{
    window.print();
  }finally{
    setTimeout(cleanupPrintClasses,500);
  }
};

export const savePdf=async()=>{
  if(typeof document==='undefined')return false;
  document.body.classList.add('printing-preview');
  const onAfterPrint=()=>{
    cleanupPrintClasses();
    window.removeEventListener('afterprint',onAfterPrint);
  };
  window.addEventListener('afterprint',onAfterPrint,{once:true});
  try{
    if(window.threadflow?.savePdf){
      const result=await window.threadflow.savePdf();
      cleanupPrintClasses();
      if(result?.saved){
        console.log(`PDF saved to ${result.filePath}`);
      }
      return result?.saved??false;
    }
    window.print();
    return false;
  }catch(err){
    console.error('Error in savePdf:',err);
    return false;
  }finally{
    setTimeout(cleanupPrintClasses,500);
  }
};

export const sharePdfWhatsApp=async(payload?:{filename?:string;phone?:string;message?:string})=>{
  if(typeof document==='undefined')return{shared:false};
  document.body.classList.add('printing-preview');
  try{
    if(window.threadflow?.sharePdfWhatsApp){
      const result=await window.threadflow.sharePdfWhatsApp(payload);
      cleanupPrintClasses();
      return result||{shared:false};
    }
    window.print();
    return{shared:false};
  }catch(err){
    console.error('Error in sharePdfWhatsApp:',err);
    return{shared:false};
  }finally{
    setTimeout(cleanupPrintClasses,500);
  }
};

export function consolidateStockSales(sales: StockSale[]): StockSale[] {
  const result: StockSale[] = [];
  const invoiceGroups = new Map<string, StockSale[]>();

  sales.forEach(sale => {
    const inv = sale.invoiceNo?.trim();
    if (inv && inv !== '-') {
      const group = invoiceGroups.get(inv) || [];
      group.push(sale);
      invoiceGroups.set(inv, group);
    } else {
      result.push(sale);
    }
  });

  invoiceGroups.forEach((group, invNo) => {
    if (group.length === 1) {
      result.push(group[0]);
    } else {
      const first = group[0];
      const allItems: InvoiceItem[] = [];
      let totalCount = 0;
      let totalAmount = 0;

      group.forEach(s => {
        if (s.items && s.items.length > 0) {
          s.items.forEach(it => {
            allItems.push(it);
            totalCount += it.qty;
            totalAmount += it.amount;
          });
        } else {
          allItems.push({
            gender: s.gender,
            garment: s.garment,
            size: s.size,
            qty: s.count,
            rate: s.rate,
            amount: s.total
          });
          totalCount += s.count;
          totalAmount += s.total;
        }
      });

      const uniqueGarments = Array.from(new Set(allItems.map(it => it.garment)));
      const uniqueSizes = Array.from(new Set(allItems.map(it => it.size)));
      const uniqueGenders = Array.from(new Set(allItems.map(it => it.gender).filter(Boolean)));

      const consolidated: StockSale = {
        id: first.id,
        date: first.date,
        type: first.type,
        party: first.party,
        gender: uniqueGenders.length === 1 ? uniqueGenders[0] : (uniqueGenders.length > 1 ? 'Mixed' : first.gender),
        garment: uniqueGarments.join(', '),
        size: uniqueSizes.join(', '),
        count: totalCount,
        rate: totalCount > 0 ? Math.round(totalAmount / totalCount) : 0,
        total: totalAmount,
        invoiceNo: invNo,
        remarks: first.remarks,
        items: allItems
      };
      result.push(consolidated);
    }
  });

  return result.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
}


const STAFF_ORDER_KEY_PREFIX = 'garment_staff_order_';

export function getStaffOrderMap(): Record<string, number> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(`${STAFF_ORDER_KEY_PREFIX}${getStoredTenantId()}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveStaffOrderMap(map: Record<string, number>): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(`${STAFF_ORDER_KEY_PREFIX}${getStoredTenantId()}`, JSON.stringify(map));
  } catch {}
}

export function getEffectiveStaffOrder(
  emp: { id: string; displayOrder?: number },
  orderMap: Record<string, number> = getStaffOrderMap(),
): number | undefined {
  if (Number.isFinite(emp.displayOrder)) return Number(emp.displayOrder);
  const stored = orderMap[emp.id];
  return Number.isFinite(stored) ? Number(stored) : undefined;
}

export function compareStaffOrder(
  a: { id: string; displayOrder?: number },
  b: { id: string; displayOrder?: number },
): number {
  const orderMap = getStaffOrderMap();
  const ea = getEffectiveStaffOrder(a, orderMap);
  const eb = getEffectiveStaffOrder(b, orderMap);
  const oa = ea !== undefined ? ea : Number.MAX_SAFE_INTEGER;
  const ob = eb !== undefined ? eb : Number.MAX_SAFE_INTEGER;
  if (oa !== ob) return oa - ob;
  return String(a.id || '').localeCompare(String(b.id || ''), undefined, { numeric: true, sensitivity: 'base' });
}

export function sortStaffList<T extends { id: string; displayOrder?: number }>(list: T[]): T[] {
  return [...list].sort(compareStaffOrder);
}
