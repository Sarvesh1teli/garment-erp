import { CustomerAdvances } from '../customers/CustomerAdvances';
import { availableSchoolAdvances, cashPaymentAmount } from '../../shared/schoolAdvances';
import { currentFinancialYear, inFinancialYear } from '../../shared/financialYear';
import { PaymentSmsAction } from '../../shared/GarmentReceiptSmsActions';
import { GarmentInvoiceSmsButton } from '../../shared/GarmentInvoiceSmsButton';
import { displayDate } from '../../shared/dateDisplay';
import { paymentReceiptNumber, schoolCashReceipts, nextPaymentNumber, numberLegacyPayments, receiptInvoiceTotals, paymentBalanceHistory, validatePaymentEntry } from '../../shared/paymentReceipts';
import { CommerceReceiptDocument, QuickSales, type DeliveryItem } from '../../shared/CommerceViews';
import { useCommerce } from '../../shared/CommerceContext';
import { isRetailRecord, type StockOwner, type BusinessMode } from '../../shared/commerce';
import { createPortal } from 'react-dom';
import { useEffect, useMemo, useRef, useState } from 'react';
const dropdownPosFor=(rect:DOMRect,menuHeight=180):{top?:number;bottom?:number;left:number}=>({...(rect.bottom+4+menuHeight>window.innerHeight?{bottom:Math.max(8,window.innerHeight-rect.top+4)}:{top:rect.bottom+4}),left:Math.max(8,Math.min(rect.right-170,window.innerWidth-178))});
import { AlertTriangle, ArrowLeft, Eye, MessageCircle, Pencil, Plus, Printer, ReceiptText, RotateCcw, Save, Send, Trash2, Users } from 'lucide-react';
import type { CompanySettings } from '../settings/SettingsPage';
import type { Invoice, InvoiceItem, InvoicePayment, School, StockSale, Student } from '../../shared/types';
import { CompanyPrintHeader, GarmentPrintHeader, PrintPreview, SalaryPrintFooter, Stats, Table } from '../../shared/ui';
import { money } from '../../shared/utils';
import { useCommerceState } from '../../shared/CommerceContext';
import { matchesActiveUnit, resolvedActiveUnit, useGarmentUnit } from '../../shared/GarmentUnitContext';
import { openWhatsApp, formatInvoiceWhatsAppMessage, formatPaymentReceiptWhatsAppMessage } from '../../shared/whatsapp';

type Props={businessMode?:BusinessMode;company:CompanySettings;customers:string[][];schools:School[];students:Student[]};
type Tab='invoices'|'create'|'payments'|'school'|'customer-advances'|'quick';

const today=()=>new Date().toISOString().slice(0,10);
const getAcademicYearFromDate=(dateStr?:string)=>{
  if(!dateStr)return '';
  const d=new Date(dateStr);
  if(Number.isNaN(d.getTime()))return '';
  const y=d.getFullYear();
  return d.getMonth()>=3?`${y}-${String(y+1).slice(2)}`:`${y-1}-${String(y).slice(2)}`;
};
const emptyInvoice=(customers:string[][]):Invoice=>{const first=customers.find(c=>(c[5]||'Active')==='Active')||customers[0];return {invoiceNo:'',invoiceDate:today(),dueDate:'',state:'',reverseCharge:'NO',customer:first?.[1]||'',customerPhone:first?.[3]||'',customerGst:'',customerAddress:first?.[4]||'',shipTo:first?.[1]||'',shipAddress:first?.[4]||'',shipGst:'',product:'',hsn:'',qty:0,unit:'PCS',rate:0,cgst:0,sgst:0,taxableAmount:0,totalAmount:0,status:'Pending',terms:'This is an electronically generated document. All disputes are subject to local jurisdiction.'}};

function numberToWords(num: number): string {
  if (!num || num <= 0) return 'Zero Rupees Only';
  const a = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const inWords = (n: number): string => {
    let str = '';
    if (n >= 10000000) {
      str += inWords(Math.floor(n / 10000000)) + ' Crore ';
      n %= 10000000;
    }
    if (n >= 100000) {
      str += inWords(Math.floor(n / 100000)) + ' Lakh ';
      n %= 100000;
    }
    if (n >= 1000) {
      str += inWords(Math.floor(n / 1000)) + ' Thousand ';
      n %= 1000;
    }
    if (n >= 100) {
      str += inWords(Math.floor(n / 100)) + ' Hundred ';
      n %= 100;
    }
    if (n > 0) {
      if (str !== '') str += 'and ';
      if (n < 20) {
        str += a[n];
      } else {
        str += b[Math.floor(n / 10)];
        if (n % 10 > 0) str += ' ' + a[n % 10];
      }
    }
    return str.trim();
  };

  const rounded = Math.round(num);
  return `${inWords(rounded)} Rupees Only`;
}

function sortSizes(sizes: string[]): string[] {
  return [...sizes].sort((a, b) => {
    const numA = parseFloat(a.replace(/[^\d.]/g, ''));
    const numB = parseFloat(b.replace(/[^\d.]/g, ''));
    const hasNumA = !isNaN(numA) && /\d/.test(a);
    const hasNumB = !isNaN(numB) && /\d/.test(b);
    if (hasNumA && hasNumB) {
      if (numA !== numB) return numA - numB;
    }
    const order = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '2XL', '3XL', '4XL', '5XL'];
    const idxA = order.indexOf(a.toUpperCase());
    const idxB = order.indexOf(b.toUpperCase());
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return a.localeCompare(b);
  });
}

export function extractInvoiceItems(invoice: Invoice, allSales?: StockSale[]): InvoiceItem[] {
  if (invoice.items && Array.isArray(invoice.items) && invoice.items.length > 0) {
    return invoice.items;
  }

  let sales = allSales;
  if (!sales || sales.length === 0) {
    try {
      const raw = localStorage.getItem('garment-stock-sales');
      if (raw) sales = JSON.parse(raw) as StockSale[];
    } catch {
      sales = [];
    }
  }

  if (sales && sales.length > 0) {
    const matched = sales.filter(s => s.invoiceNo && s.invoiceNo.trim() === invoice.invoiceNo.trim());
    if (matched.length > 0) {
      const itemsList: InvoiceItem[] = [];
      matched.forEach(s => {
        if (s.items && s.items.length > 0) {
          itemsList.push(...s.items);
        } else {
          itemsList.push({
            garment: s.garment,
            size: s.size,
            qty: s.count,
            rate: s.rate,
            amount: s.total || s.count * s.rate,
            gender: s.gender
          });
        }
      });
      if (itemsList.length > 0) return itemsList;
    }
  }

  if (invoice.product && typeof invoice.product === 'string') {
    const regex = /([^,()]+)\s*\(([^)]+)\)\s*[×x*]\s*(\d+)/g;
    const parsed: InvoiceItem[] = [];
    let match: RegExpExecArray | null;
    while ((match = regex.exec(invoice.product)) !== null) {
      const garment = match[1].trim();
      const size = match[2].trim();
      const qty = parseInt(match[3], 10) || 0;
      if (qty > 0) {
        const approxRate = invoice.qty > 0 && invoice.taxableAmount > 0
          ? Math.round(invoice.taxableAmount / invoice.qty)
          : (invoice.rate || 0);
        parsed.push({
          garment,
          size,
          qty,
          rate: approxRate,
          amount: qty * approxRate
        });
      }
    }
    if (parsed.length > 0) {
      return parsed;
    }
  }

  return [];
}

export function InvoiceDocument({invoice,company,garment,sales}:{invoice:Invoice;company:CompanySettings;garment?:boolean;sales?:StockSale[]}){
  const invoiceCommerce=useCommerce();
  const invoicePayments=invoiceCommerce?.payments.filter(payment=>payment.invoiceNo===invoice.invoiceNo)||[];
  const invoiceAdvance=invoicePayments.reduce((sum,payment)=>sum+(payment.advanceAmount||0),0);
  const invoiceCashPaid=Math.round(invoicePayments.reduce((sum,payment)=>sum+Number(payment.amount||0),0)*100)/100;
  const invoiceSettlementDiscount=Math.round(invoicePayments.filter(payment=>payment.mode!=='Return credit').reduce((sum,payment)=>sum+Number(payment.discount||0),0)*100)/100;
  const invoiceBalancePending=Math.max(0,Math.round((invoice.totalAmount-invoiceCashPaid-invoiceSettlementDiscount)*100)/100);
  const cgst=invoice.taxableAmount*invoice.cgst/100,sgst=invoice.taxableAmount*invoice.sgst/100;
  const garmentName=(invoice.product||'').replace(/\s*\([^)]*\)\s*$/,'');
  const items = extractInvoiceItems(invoice, sales);
  const gstPercent = invoice.gstPercent !== undefined ? invoice.gstPercent : ((invoice.cgst || 0) + (invoice.sgst || 0));

  const garmentGroups = items.reduce<Record<string, InvoiceItem[]>>((acc, item) => {
    if (!item.qty || (item.qty <= 0 && invoice.totalAmount >= 0)) return acc;
    const g = (item.productName||item.garment).trim()+(item.brand?` / ${item.brand}`:'')+(item.colour?` — ${item.colour}`:'');
    if (!acc[g]) acc[g] = [];
    acc[g].push(item);
    return acc;
  }, {});

  const garmentNames = Object.keys(garmentGroups);

  return (
    <div className="tax-doc compact-sales-invoice">
      {garment?<GarmentPrintHeader company={company} garment={garmentName}/>:<CompanyPrintHeader company={company}/>}
      <h1>{invoice.totalAmount<0?'CREDIT NOTE':'TAX INVOICE'}</h1>
      <div className="doc-meta">
        <div><b>Invoice Number</b><span>{invoice.invoiceNo}</span></div>
        <div><b>Invoice Date</b><span>{displayDate(invoice.invoiceDate)}</span></div>
        <div><b>Due Date</b><span>{invoice.dueDate||'-'}</span></div>
        <div><b>State</b><span>{invoice.state||'-'}</span></div>
        <div><b>Status</b><span>{invoice.status}</span></div>
      </div>
      <div className="doc-parties">
        <div>
          <h3>Details of Receiver | Billed to</h3>
          <p><b>Name:</b> {invoice.customer}</p>
          <p><b>Address:</b> {invoice.customerAddress}</p>
          <p><b>Mobile:</b> {invoice.customerPhone}</p>
          <p><b>GSTIN:</b> {invoice.customerGst}</p>
        </div>
        <div>
          <h3>Details of Consignee | Shipped to</h3>
          <p><b>Name:</b> {invoice.shipTo}</p>
          <p><b>Address:</b> {invoice.shipAddress}</p>
          <p><b>GSTIN:</b> {invoice.shipGst}</p>
          <p><b>Reverse charge:</b> {invoice.reverseCharge}</p>
        </div>
      </div>

      {garmentNames.length > 0 ? (
        <div className="doc-garment-breakdowns" style={{ padding: '8px 12px' }}>
          {garmentNames.map((gName, gIdx) => {
            const rawItems = garmentGroups[gName];
            const sizeMap: Record<string, { qty: number; rate: number; amount: number }> = {};
            rawItems.forEach(it => {
              const sz = it.size.trim();
              if (!sizeMap[sz]) {
                sizeMap[sz] = { qty: 0, rate: it.rate, amount: 0 };
              }
              sizeMap[sz].qty += it.qty;
              sizeMap[sz].amount += (it.amount || (it.qty * it.rate));
              if (it.rate > 0) sizeMap[sz].rate = it.rate;
            });

            // Display ONLY sizes where Qty > 0
            const activeSizes = sortSizes(Object.keys(sizeMap).filter(sz => sizeMap[sz].qty > 0));
            const totalGarmentQty = activeSizes.reduce((sum, sz) => sum + sizeMap[sz].qty, 0);
            const totalGarmentAmount = activeSizes.reduce((sum, sz) => sum + sizeMap[sz].amount, 0);
            const totalGarmentWithGst = Math.round((totalGarmentAmount + (totalGarmentAmount * gstPercent / 100)) * 100) / 100;

            return (
              <div key={gName} style={{ marginBottom: gIdx < garmentNames.length - 1 ? 16 : 10, pageBreakInside: 'avoid' }}>
                <div style={{ background: '#eff6ff', padding: '6px 10px', border: '1.5px solid #1e3a8a', borderBottom: 'none', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontWeight: 800, fontSize: 13, textTransform: 'uppercase', color: '#1e3a8a', letterSpacing: '0.5px' }}>
                    👔 {gName}
                  </span>
                  <span style={{ fontWeight: 700, fontSize: 11, color: '#1e40af' }}>
                    Total: <strong style={{ color: '#1d4ed8' }}>{totalGarmentQty} Pcs</strong> • Subtotal: <strong>{money(totalGarmentAmount)}</strong>
                  </span>
                </div>
                <table className="doc-table matrix-table" style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'center' }}>
                  <thead>
                    <tr>
                      <th style={{ width: 130, textAlign: 'left', fontWeight: 800, background: '#dbeafe', color: '#1e3a8a' }}>Size</th>
                      {activeSizes.map(sz => (
                        <th key={sz} style={{ textAlign: 'center', fontWeight: 800, background: '#eff6ff', color: '#1e3a8a' }}>{sz}</th>
                      ))}
                      <th style={{ width: 95, textAlign: 'right', fontWeight: 800, background: '#dbeafe', color: '#1e3a8a' }}>Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td style={{ fontWeight: 700, textAlign: 'left', background: '#f8fafc' }}>Qty</td>
                      {activeSizes.map(sz => (
                        <td key={sz} style={{ textAlign: 'center', fontWeight: 800, color: '#0284c7' }}>{sizeMap[sz].qty}</td>
                      ))}
                      <td style={{ textAlign: 'right', fontWeight: 800, color: '#0284c7', background: '#f1f5f9' }}>{totalGarmentQty}</td>
                    </tr>
                    <tr>
                      <td style={{ fontWeight: 700, textAlign: 'left', background: '#f8fafc' }}>Rate</td>
                      {activeSizes.map(sz => (
                        <td key={sz} style={{ textAlign: 'center' }}>₹{sizeMap[sz].rate.toLocaleString('en-IN')}</td>
                      ))}
                      <td style={{ textAlign: 'right', background: '#f1f5f9', color: '#64748b' }}>-</td>
                    </tr>
                    <tr>
                      <td style={{ fontWeight: 700, textAlign: 'left', background: '#f8fafc' }}>Amount</td>
                      {activeSizes.map(sz => (
                        <td key={sz} style={{ textAlign: 'center', fontWeight: 700 }}>₹{sizeMap[sz].amount.toLocaleString('en-IN')}</td>
                      ))}
                      <td style={{ textAlign: 'right', fontWeight: 800, background: '#f1f5f9' }}>₹{totalGarmentAmount.toLocaleString('en-IN')}</td>
                    </tr>
                    {gstPercent > 0 && (
                      <tr style={{ background: '#f0fdf4' }}>
                        <td style={{ fontWeight: 700, textAlign: 'left', color: '#166534' }}>with GST %{gstPercent}</td>
                        {activeSizes.map(sz => {
                          const baseAmt = sizeMap[sz].amount;
                          const withGstAmt = Math.round((baseAmt + (baseAmt * gstPercent / 100)) * 100) / 100;
                          return (
                            <td key={sz} style={{ textAlign: 'center', fontWeight: 700, color: '#166534' }}>
                              ₹{withGstAmt.toLocaleString('en-IN')}
                            </td>
                          );
                        })}
                        <td style={{ textAlign: 'right', fontWeight: 800, color: '#166534', background: '#dcfce7' }}>
                          ₹{totalGarmentWithGst.toLocaleString('en-IN')}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            );
          })}

          <div className="doc-summary-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 320px', border: '1.5px solid #0f172a', marginTop: 10 }}>
            <div style={{ padding: '10px 14px', borderRight: '1.5px solid #0f172a', background: '#fafafa', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
              <div>
                <b style={{ fontSize: 10, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Amount in Words:</b>
                <p style={{ margin: '4px 0 0', fontWeight: 800, fontSize: 12, color: '#0f172a' }}>
                  {numberToWords(Math.abs(invoice.totalAmount))}
                </p>
              </div>
              <div style={{ marginTop: 10, fontSize: 11, color: '#64748b' }}>
                Total Garment Types: <strong>{garmentNames.length}</strong> • Total Items Delivered: <strong>{invoice.qty} Pcs</strong>
              </div>
            </div>
            <div style={{ padding: '8px 12px', background: '#fff' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0', fontSize: 12, borderBottom: '1px solid #e2e8f0' }}>
                <span style={{ color: '#475569' }}>Total Quantity:</span>
                <strong style={{ color: '#0f172a' }}>{invoice.qty} Pcs</strong>
              </div>
              {Boolean(invoice.discount && invoice.discount > 0) && (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0', fontSize: 12, borderBottom: '1px solid #e2e8f0' }}>
                    <span style={{ color: '#475569' }}>Gross Subtotal:</span>
                    <strong style={{ color: '#0f172a' }}>₹{Number(invoice.grossAmount || ((invoice.taxableAmount || 0) + (invoice.discount || 0))).toLocaleString('en-IN')}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0', fontSize: 12, borderBottom: '1px solid #e2e8f0', color: '#dc2626' }}>
                    <span>Bill Discount:</span>
                    <strong>- ₹{Number(invoice.discount).toLocaleString('en-IN')}</strong>
                  </div>
                </>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0', fontSize: 12, borderBottom: '1px solid #e2e8f0' }}>
                <span style={{ color: '#475569' }}>Taxable Amount:</span>
                <strong style={{ color: '#0f172a' }}>₹{Number(invoice.taxableAmount || 0).toLocaleString('en-IN')}</strong>
              </div>
              {gstPercent > 0 && (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0', fontSize: 12, borderBottom: '1px solid #e2e8f0' }}>
                    <span style={{ color: '#475569' }}>CGST ({gstPercent / 2}%):</span>
                    <strong style={{ color: '#475569' }}>₹{Number(cgst).toLocaleString('en-IN')}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0', fontSize: 12, borderBottom: '1px solid #e2e8f0' }}>
                    <span style={{ color: '#475569' }}>SGST ({gstPercent / 2}%):</span>
                    <strong style={{ color: '#475569' }}>₹{Number(sgst).toLocaleString('en-IN')}</strong>
                  </div>
                </>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0 4px', fontSize: 14, fontWeight: 800, color: '#1d4ed8', borderBottom: '1px solid #dbeafe' }}>
                <span>Final Grand Total:</span>
                <span>₹{Number(invoice.totalAmount || 0).toLocaleString('en-IN')}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0', fontSize: 12, borderBottom: '1px solid #e2e8f0', color: '#15803d' }}>
                <span>Paid Amount:</span>
                <strong>₹{invoiceCashPaid.toLocaleString('en-IN')}</strong>
              </div>
              {invoiceSettlementDiscount > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0', fontSize: 12, borderBottom: '1px solid #e2e8f0', color: '#b45309' }}>
                  <span>Discount / Waiver:</span>
                  <strong>₹{invoiceSettlementDiscount.toLocaleString('en-IN')}</strong>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0 2px', fontSize: 12.5, fontWeight: 700, color: invoiceBalancePending > 0 ? '#b45309' : '#15803d' }}>
                <span>Balance Pending:</span>
                <strong>₹{invoiceBalancePending.toLocaleString('en-IN')}</strong>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <table className="doc-table">
          <thead>
            <tr>
              <th>Product</th>
              <th>HSN</th>
              <th>QTY</th>
              <th>Unit</th>
              <th>Rate</th>
              <th>Taxable</th>
              <th>CGST</th>
              <th>SGST</th>
              <th>Total</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>{invoice.product}</td>
              <td>{invoice.hsn}</td>
              <td>{invoice.qty}</td>
              <td>{invoice.unit}</td>
              <td>{money(invoice.rate)}</td>
              <td>{money(invoice.taxableAmount)}</td>
              <td>{money(cgst)}</td>
              <td>{money(sgst)}</td>
              <td>{money(invoice.totalAmount)}</td>
            </tr>
          </tbody>
        </table>
      )}

      {invoiceAdvance>0&&<div className="school-advance-print-summary"><p>Advance applied <strong>{money(invoiceAdvance)}</strong></p><p>Cash / bank received <strong>{money(invoicePayments.reduce((sum,payment)=>sum+cashPaymentAmount(payment),0))}</strong></p><p>Pending balance <strong>{money(Math.max(0,invoice.totalAmount-invoicePayments.reduce((sum,payment)=>sum+payment.amount+(payment.discount||0),0)))}</strong></p></div>}
      <div className="doc-footer">
        <div>
          <b>Terms and conditions</b>
          <p>{invoice.terms}</p>
        </div>
        <div>
          <h3>For, {company.name||'Teli Apparels'}</h3>
          <span>Authorized Signatory</span>
        </div>
      </div>
      <div className="doc-invoice-bottom-footer">
        <div className="footer-left">
          <img className="footer-threadflow-logo" src="./threadflow-logo.png" alt="ThreadFlow logo"/>
          <div>
            <span className="powered-text">Powered by <strong>Teli Threadflow garment</strong></span>
            <span className="contact-text">Contact / Support: 9880306309</span>
          </div>
        </div>
        <div className="footer-right">Electronically Generated Invoice</div>
      </div>
    </div>
  );
}

export function PaymentDocument({payment,invoice,company,payments=[]}:{payment:InvoicePayment;invoice?:Invoice;company:CompanySettings;payments?:InvoicePayment[]}){
  const entry=invoice?paymentBalanceHistory(invoice,payments.length?payments:[payment]).find(row=>row.payment.id===payment.id):undefined;
  if(invoice){const items:InvoiceItem[]=invoice.items?.length?invoice.items:[{amount:invoice.grossAmount??invoice.taxableAmount??invoice.totalAmount,garment:invoice.product,size:'',qty:Number(invoice.qty)||1,rate:invoice.rate||((invoice.grossAmount??invoice.taxableAmount??invoice.totalAmount)/Math.max(1,Number(invoice.qty)||1)),gender:'Common'}];return <CommerceReceiptDocument company={company} payment={payment} payments={payments.length?payments:[payment]} sale={{id:payment.id,invoice,status:'dispatched',lines:items.map(item=>({stockKey:'',owner:'general',party:invoice.customer,gender:item.gender||'Common',garment:item.garment,size:item.size,colour:item.colour,productId:item.productId,productName:item.productName,brand:item.brand,quantity:item.qty,rate:item.rate}))}}/>;}
  const isAdvanceDeposit = !invoice && (payment.invoiceNo === payment.reference || (payment.remarks || '').toLowerCase().includes('advance'));
  if (isAdvanceDeposit) {
    return (
      <div className="tax-doc receipt-doc compact-sales-invoice" style={{border:'1.5px solid #1e3a8a',borderRadius:8,overflow:'hidden',background:'#fff',padding:0}}>
        <div style={{padding:'10px 16px',borderBottom:'1.5px solid #1e3a8a'}}><CompanyPrintHeader company={company}/></div>
        <h1 style={{margin:0,background:'#dbeafe',color:'#1e3a8a',textAlign:'center',fontSize:13,fontWeight:800,letterSpacing:'0.7px',padding:'7px 12px',borderBottom:'1px solid #93c5fd',textTransform:'uppercase'}}>SCHOOL ADVANCE PAYMENT RECEIPT</h1>
        <div className="doc-meta" style={{background:'#f8fbff'}}>
          <div><b>Receipt No</b><span>{paymentReceiptNumber(payment)}</span></div>
          <div><b>Date</b><span>{displayDate(payment.date)}</span></div>
          <div><b>Payment Type</b><span>Advance Deposit</span></div>
          <div><b>Mode</b><span>{payment.mode}</span></div>
          <div><b>Amount Received</b><span style={{color:'#1e3a8a',fontWeight:800}}>{money(payment.amount)}</span></div>
        </div>
        <div className="doc-parties single">
          <div>
            <h3 style={{background:'#eff6ff',color:'#1e3a8a',borderBottom:'1px solid #bfdbfe'}}>Advance Receipt Details</h3>
            <p><b>School / Customer:</b> {payment.customer}</p>
            <p><b>Reference:</b> {payment.reference||'-'}</p>
            <p><b>Remarks:</b> {payment.remarks||'Advance deposit'}</p>
            <div style={{marginTop:10,padding:'10px 12px',background:'#eff6ff',border:'1px solid #93c5fd',borderRadius:6,display:'flex',justifyContent:'space-between',alignItems:'center'}}>
              <span style={{fontWeight:700,color:'#1e3a8a'}}>Advance Credit Added</span>
              <strong style={{fontSize:16,color:'#1e3a8a'}}>{money(payment.amount)}</strong>
            </div>
          </div>
        </div>
        <div className="doc-footer" style={{borderTop:'1px solid #bfdbfe'}}>
          <div><b>Received with thanks</b><p style={{color:'#1e3a8a',fontWeight:800}}>{money(payment.amount)}</p></div>
          <div><h3>For, {company.name}</h3><span>Authorized Signatory</span></div>
        </div>
        <div style={{padding:'6px 14px',background:'#f8fafc'}}><SalaryPrintFooter/></div>
      </div>
    );
  }
  return <div className="tax-doc receipt-doc" style={{border:'1.5px solid #1e3a8a',borderRadius:8,overflow:'hidden',background:'#fff',padding:0}}><div style={{padding:'10px 16px',borderBottom:'1.5px solid #1e3a8a'}}><CompanyPrintHeader company={company}/></div><h1 style={{margin:0,background:'#dbeafe',color:'#1e3a8a',textAlign:'center',fontSize:12.5,fontWeight:800,letterSpacing:'0.7px',padding:'6px 12px',borderBottom:'1px solid #93c5fd',textTransform:'uppercase'}}>INVOICE PAYMENT RECEIPT</h1><div className="doc-meta"><div><b>Receipt</b><span>{paymentReceiptNumber(payment)}</span></div><div><b>Date</b><span>{displayDate(payment.date)}</span></div><div><b>Invoice</b><span>{payment.invoiceNo}</span></div><div><b>Mode</b><span>{payment.mode}</span></div><div><b>Paid this time</b><span>{money(payment.amount)}</span></div></div><div className="doc-parties single"><div><h3>Customer details</h3><p><b>Customer:</b> {payment.customer}</p><p><b>Reference:</b> {payment.reference||'-'}</p><p><b>Remarks:</b> {payment.remarks||'-'}</p><p><b>Billed amount:</b> —</p><p><b>Previously paid:</b> {entry?money(entry.paidBefore):'-'}</p><p><b>Discount this time:</b> {money(payment.discount||0)}</p><p><b>Balance after this payment:</b> {entry?money(entry.balanceAfter):'-'}</p></div></div><div className="doc-footer"><div><b>Received with thanks</b><p>{money(payment.amount)}</p></div><div><h3>For, {company.name}</h3><span>Authorized Signatory</span></div></div><div style={{padding:'6px 14px',background:'#f8fafc'}}><SalaryPrintFooter/></div></div>;
}

export function BillingPaymentsPage({company,customers,schools,students,navParams,onNavigate,businessMode='both'}:Props & {navParams?:Record<string,unknown>|null;onNavigate?:(page:string,params?:Record<string,unknown>)=>void}){
  const [tab,setTab]=useState<Tab>('quick');
  const [newSaleRequest,setNewSaleRequest]=useState(0);
  const commerce=useCommerce();
  const [invoices,setInvoices]=useCommerceState<Invoice[]>('garment-invoices',[]);
  const [invoiceFilterYear,setInvoiceFilterYear]=useState(currentFinancialYear);
  const [showDiscounts,setShowDiscounts]=useState(false);
  const [invoiceFilterSchool,setInvoiceFilterSchool]=useState('All');
  const [invoiceFilterStatus,setInvoiceFilterStatus]=useState('All');
  const [dashboardDates,setDashboardDates]=useState<{from:string;to:string}|null>(null);

  useEffect(()=>{
    if(navParams?.tab==='invoices'){setTab('invoices');if(navParams.year)setInvoiceFilterYear(String(navParams.year));if(navParams.status)setInvoiceFilterStatus(String(navParams.status));setDashboardDates(navParams.from&&navParams.to?{from:String(navParams.from),to:String(navParams.to)}:null);}
    if(navParams?.tab==='quick'){setTab('quick');setNewSaleRequest(0);}
    if(navParams?.tab==='school'){
      setTab('school');
      if(navParams?.school){setSchoolPayment(f=>({...f,school:String(navParams.school)}));setCollectionSchool(String(navParams.school));}
    }
    if(navParams?.fromSchool){
      setInvoiceFilterSchool(String(navParams.fromSchool));
    } else if(navParams?.school && navParams?.tab==='invoices'){
      setInvoiceFilterSchool(String(navParams.school));
    }
  },[navParams]);
  const [payments,setPayments]=useCommerceState<InvoicePayment[]>('garment-invoice-payments',[]);
  useEffect(()=>{if(payments.some(payment=>payment.id.startsWith('IP-')&&!payment.receiptNo))setPayments(current=>numberLegacyPayments(current));},[payments,setPayments]);
  const [showSchoolPayment,setShowSchoolPayment]=useState(false);
  const [usePaymentAdvance,setUsePaymentAdvance]=useState(false),[paymentAdvance,setPaymentAdvance]=useState(0);
  const [collectionSchool,setCollectionSchool]=useState(''),[collectionFrom,setCollectionFrom]=useState(''),[collectionTo,setCollectionTo]=useState(''),[collectionMode,setCollectionMode]=useState('');
  const [paymentDiscountEnabled,setPaymentDiscountEnabled]=useState(false),[collectionDiscountEnabled,setCollectionDiscountEnabled]=useState(false);
  const [collectOpen,setCollectOpen]=useState(false);
  const [historyInvoice,setHistoryInvoice]=useState<Invoice|null>(null);
  const [correction,setCorrection]=useState<InvoicePayment|null>(null),[correctionDiscount,setCorrectionDiscount]=useState(0),[correctionReason,setCorrectionReason]=useState(''),[correctionAmount,setCorrectionAmount]=useState(0);
  const [smsPayment,setSmsPayment]=useState<InvoicePayment|null>(null);
  const [smsInvoice,setSmsInvoice]=useState<Invoice|null>(null);
  const [schoolCollectionMenu,setSchoolCollectionMenu]=useState<{number:string;date:string;school:string;top:number;left:number}|null>(null);
  useEffect(()=>{
    if(!schoolCollectionMenu)return;
    const close=()=>setSchoolCollectionMenu(null);
    const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape')setSchoolCollectionMenu(null);};
    window.addEventListener('click',close);
    window.addEventListener('keydown',onKey);
    return()=>{window.removeEventListener('click',close);window.removeEventListener('keydown',onKey);};
  },[schoolCollectionMenu]);
  const [schoolSales]=useCommerceState<StockSale[]>('garment-stock-sales',[]);
  const [schoolCollections,setSchoolCollections]=useCommerceState<string[][]>('garment-school-collections',[]);
  const [form,setForm]=useState<Invoice>(()=>emptyInvoice(customers));
  const [originalInvoiceNo,setOriginalInvoiceNo]=useState<string|null>(null);
  const [message,setMessage]=useState('');
  const [lastSavedInvoice,setLastSavedInvoice]=useState<Invoice|null>(null);
  const [previewInvoice,setPreviewInvoice]=useState<Invoice|null>(null);
  const [viewInvoice,setViewInvoice]=useState<Invoice|null>(null);
  const [paymentPreview,setPaymentPreview]=useState<InvoicePayment|null>(null);

  const [paymentSubTab,setPaymentSubTab]=useState<'record'|'history'>('record');
  const [paymentHistorySchool,setPaymentHistorySchool]=useState('All');
  const [paymentHistoryFrom,setPaymentHistoryFrom]=useState('');
  const [paymentHistoryTo,setPaymentHistoryTo]=useState('');
  const [paymentSchool,setPaymentSchool]=useState('');
  const [paymentForm,setPaymentForm]=useState({invoiceNo:'',date:today(),amount:0,discount:0,mode:'Cash',reference:'',remarks:''});
  const [advanceCustomer, setAdvanceCustomer] = useState('');
  const [schoolPayment,setSchoolPayment]=useState({school:'',date:today(),amount:0,settlementDiscount:0,paymentMode:'Cash',receiptNo:'',remarks:''});
  const [collectionAlert,setCollectionAlert]=useState<string[]|null>(null);
  const [openInvoiceAction, setOpenInvoiceAction] = useState<string | null>(null);
  const [invoiceDropdownPos, setInvoiceDropdownPos] = useState<{ top?: number; bottom?: number; left: number } | null>(null);
  const [openPaymentAction,setOpenPaymentAction]=useState<string|null>(null);
  const [paymentDropdownPos,setPaymentDropdownPos]=useState<{top?:number;bottom?:number;left:number}|null>(null);

  const handledInvoiceNavigation = useRef<Record<string,unknown>|null>(null);

  useEffect(()=>{
    // Refreshing invoice data must not repeat a completed delivery navigation.
    if(!navParams || handledInvoiceNavigation.current===navParams)return;
    if(navParams.tab!=='invoices')return;
    setTab('invoices');
    if(!navParams.invoiceNo){handledInvoiceNavigation.current=navParams;return;}
    const invoice=invoices.find(item=>item.invoiceNo===String(navParams.invoiceNo));
    if(invoice){
      handledInvoiceNavigation.current=navParams;
      setViewInvoice(invoice);
    }
  },[navParams,invoices]);

  useEffect(() => {
    const handleClose = () => {
      setOpenInvoiceAction(null);
      setInvoiceDropdownPos(null);
      setOpenPaymentAction(null);
      setPaymentDropdownPos(null);
    };
    window.addEventListener('click', handleClose);
    window.addEventListener('scroll', handleClose, true);
    return () => {
      window.removeEventListener('click', handleClose);
      window.removeEventListener('scroll', handleClose, true);
    };
  }, []);

  const paidFor=(invoiceNo:string)=>payments.filter(p=>p.invoiceNo===invoiceNo).reduce((sum,p)=>sum+p.amount+(p.discount||0),0);
  const pendingTotal=invoices.reduce((sum,invoice)=>sum+Math.max(0,invoice.totalAmount-paidFor(invoice.invoiceNo)),0);
  const paidTotal=payments.reduce((sum,payment)=>sum+payment.amount,0);
  const selectedPaymentInvoice=invoices.find(invoice=>invoice.invoiceNo===paymentForm.invoiceNo);

  const availableInvoiceYears = useMemo(() => {
    const years = new Set<string>();
    invoices.forEach(inv => {
      const yr = getAcademicYearFromDate(inv.invoiceDate);
      if (yr) years.add(yr);
      if (inv.invoiceDate && inv.invoiceDate.length >= 4) {
        years.add(inv.invoiceDate.slice(0, 4));
      }
    });
    const d = new Date();
    const y = d.getFullYear();
    const curAcad = d.getMonth() >= 3 ? `${y}-${String(y + 1).slice(2)}` : `${y - 1}-${String(y).slice(2)}`;
    years.add(curAcad);
    return Array.from(years).sort().reverse();
  }, [invoices]);

  const invoiceSchoolOptions = useMemo(() => {
    const set = new Set<string>();
    invoices.forEach(inv => { if (inv.customer) set.add(inv.customer.trim()); });
    schools.forEach(s => { if (s.name) set.add(s.name.trim()); });
    customers.forEach(c => { if (c[1]) set.add(c[1].trim()); });
    return Array.from(set).filter(Boolean).sort();
  }, [invoices, schools, customers]);

  const { multiUnit, activeUnit } = useGarmentUnit();
  const filteredInvoices = useMemo(() => {
    return invoices.filter(inv => {
      if(!matchesActiveUnit(inv.garmentUnit, activeUnit, multiUnit)) return false;
      if(dashboardDates&&(!inv.invoiceDate||inv.invoiceDate<dashboardDates.from||inv.invoiceDate>dashboardDates.to))return false;
      if (invoiceFilterYear !== 'All') {
        const acad = getAcademicYearFromDate(inv.invoiceDate);
        const cal = inv.invoiceDate ? inv.invoiceDate.slice(0, 4) : '';
        if (acad !== invoiceFilterYear && cal !== invoiceFilterYear && !inv.invoiceDate?.startsWith(invoiceFilterYear)) {
          return false;
        }
      }
      if(invoiceFilterSchool==='__others__'){
        if(schools.some(school=>school.name.trim().toLowerCase()===(inv.customer||'').trim().toLowerCase()))return false;
      } else if (invoiceFilterSchool !== 'All') {
        if ((inv.customer || '').trim().toLowerCase() !== invoiceFilterSchool.trim().toLowerCase()) {
          return false;
        }
      }
      if (invoiceFilterStatus !== 'All') {
        const balance = Math.max(0, inv.totalAmount - paidFor(inv.invoiceNo));
        const effectiveStatus = balance > 0 && inv.dueDate && inv.dueDate < today() ? 'Overdue' : inv.status;
        if (invoiceFilterStatus==='Outstanding'?balance<=0:invoiceFilterStatus==='Discounted'?!(Number(inv.discount||0)>0||payments.some(payment=>payment.invoiceNo===inv.invoiceNo&&payment.mode!=='Return credit'&&(payment.discount||0)>0)):effectiveStatus !== invoiceFilterStatus) {
          return false;
        }
      }
      return true;
    });
  }, [invoices, invoiceFilterYear, invoiceFilterSchool, invoiceFilterStatus, payments, schools, dashboardDates, activeUnit, multiUnit]);

  const filteredPendingTotal = filteredInvoices.reduce((sum, invoice) => sum + Math.max(0, invoice.totalAmount - paidFor(invoice.invoiceNo)), 0);
  const filteredPaidTotal = filteredInvoices.reduce((sum, invoice) => sum + payments.filter(payment=>payment.invoiceNo===invoice.invoiceNo).reduce((total,payment)=>total+payment.amount,0), 0);
  const filteredTotalAmount = filteredInvoices.reduce((sum, item) => sum + item.totalAmount, 0);

  const updateForm=(patch:Partial<Invoice>)=>setForm(current=>{const next={...current,...patch};const taxable=next.qty*next.rate;return{...next,taxableAmount:taxable,totalAmount:taxable+(taxable*next.cgst/100)+(taxable*next.sgst/100)}});
  const pickCustomer=(id:string)=>{const customer=customers.find(item=>item[0]===id);if(customer)updateForm({customer:customer[1],customerPhone:customer[3],customerAddress:customer[4],shipTo:customer[1],shipAddress:customer[4]})};
  const saveInvoice=()=>{
    const number=form.invoiceNo.trim();
    if(!number||!form.customer.trim()||!form.product.trim()||form.qty<=0){setMessage('Invoice number, customer, product and quantity are required.');return}
    if(invoices.some(invoice=>invoice.invoiceNo===number&&invoice.invoiceNo!==originalInvoiceNo)){setMessage('Invoice number already exists.');return}
    const paid=originalInvoiceNo?paidFor(originalInvoiceNo):0;
    const status:Invoice['status']=paid<=0?'Pending':paid>=form.totalAmount?'Paid':'Partially Paid';
    const unitTag=resolvedActiveUnit(activeUnit,multiUnit);
    const saved={...form,invoiceNo:number,status,...(unitTag?{garmentUnit:unitTag}:{})};
    setInvoices(current=>[saved,...current.filter(invoice=>invoice.invoiceNo!==originalInvoiceNo&&invoice.invoiceNo!==number)]);
    if(originalInvoiceNo&&originalInvoiceNo!==number)setPayments(current=>current.map(payment=>payment.invoiceNo===originalInvoiceNo?{...payment,invoiceNo:number,customer:saved.customer}:payment));
    setForm(emptyInvoice(customers));setOriginalInvoiceNo(null);setMessage('Invoice saved successfully.');setLastSavedInvoice(saved);setTab('invoices');
  };
  const editInvoice=(invoice:Invoice)=>{if(commerce?.managedInvoice(invoice.invoiceNo)){setTab('quick');setMessage('Use Quick Sale / Returns to manage this stock-linked bill.');return;}setForm(invoice);setOriginalInvoiceNo(invoice.invoiceNo);setTab('create')};
  const deleteInvoice=(invoice:Invoice)=>{if(payments.some(payment=>payment.invoiceNo===invoice.invoiceNo&&payment.advanceAmount)){setMessage('This invoice has an applied advance. Retain its payment history or use the sale return flow.');return;}if(commerce?.managedInvoice(invoice.invoiceNo)){setTab('quick');setMessage('Use Cancel bill or Full Return. Linked stock history must be retained.');return;}if(payments.some(payment=>payment.invoiceNo===invoice.invoiceNo)){setMessage('Delete invoice payments before deleting this invoice.');return}if(window.confirm(`Delete invoice ${invoice.invoiceNo}?`))setInvoices(current=>current.filter(item=>item.invoiceNo!==invoice.invoiceNo))};
  const [collectionType, setCollectionType] = useState<'invoice' | 'advance'>('invoice');
  const [selectedInvoiceNo, setSelectedInvoiceNo] = useState<string>('all');

  useEffect(()=>{setUsePaymentAdvance(false);setPaymentAdvance(0);},[paymentForm.invoiceNo]);
  const paymentAdvanceOwner=selectedPaymentInvoice&&(commerce?.ledger.find(sale=>sale.invoice.invoiceNo===selectedPaymentInvoice.invoiceNo)?.lines[0]?.owner==='customer'||customers.some(customer=>customer[1]===selectedPaymentInvoice.customer)&&!schools.some(school=>school.name===selectedPaymentInvoice.customer))?'customer':'school';
  const paymentAdvanceAvailable=selectedPaymentInvoice?availableSchoolAdvances(selectedPaymentInvoice.customer,paymentAdvanceOwner==='customer'?(commerce?.customerAdvances||[]):schoolCollections,payments,paymentForm.date).reduce((sum,row)=>sum+row.available,0):0;
  const paymentAdvanceApplied=usePaymentAdvance?paymentAdvance:0;
  const addPayment=()=>{
    const invoice=selectedPaymentInvoice;
    const cashNow = Number(paymentForm.amount) || 0;
    if(!Number.isFinite(cashNow)||cashNow<0||!Number.isFinite(paymentAdvanceApplied)||paymentAdvanceApplied<0){setMessage('Enter valid cash and advance amounts.');return;}
    const amountVal = cashNow + paymentAdvanceApplied;
    const discountVal = paymentDiscountEnabled?Number(paymentForm.discount):0;
    if(!invoice || (amountVal <= 0 && discountVal <= 0)){
      setMessage('Select an invoice and enter a payment amount or discount.');
      return;
    }
    const balance = Math.max(0, invoice.totalAmount - paidFor(invoice.invoiceNo));
    if ((amountVal + discountVal) > balance) {
      setMessage(`Payment + Discount cannot exceed balance ${money(balance)}.`);
      return;
    }
    try{validatePaymentEntry(amountVal,discountVal,balance);}catch(error){setMessage((error as Error).message);return;}
    const receiptRef = paymentForm.reference && paymentForm.reference !== '-' ? paymentForm.reference : `COL-${String(schoolCollections.length+1).padStart(3,'0')}`;
    const payment:InvoicePayment = {
      createdAt:new Date().toISOString(),id: nextPaymentNumber(payments),
      date: paymentForm.date,
      invoiceNo: invoice.invoiceNo,
      customer: invoice.customer,
      mode: paymentForm.mode,
      amount: amountVal,
      advanceAmount:paymentAdvanceApplied||undefined,
      discount: discountVal,
      reference: receiptRef,
      remarks: paymentForm.remarks || '-'
    };
    const newPaid = paidFor(invoice.invoiceNo) + amountVal + discountVal;
    try {
      if(paymentAdvanceApplied){
        if(!commerce)throw Error('Advance settlement is unavailable.');
        const saved=commerce.recordAdvancePayment(payment,paymentAdvanceOwner);
        payment.advanceSources=saved.advanceSources;
      }else setPayments(current => [payment, ...current]);
    }catch(error){setMessage(error instanceof Error?error.message:'Unable to apply advance.');return;}

    setInvoices(current => current.map(item => item.invoiceNo === invoice.invoiceNo ? { ...item, status: newPaid >= item.totalAmount ? 'Paid' : 'Partially Paid' } : item));
    
    // Automatically sync with school collections if invoice belongs to a school
    const isSchool = schools.some(s => s.name.trim().toLowerCase() === invoice.customer.trim().toLowerCase());
    if (isSchool && !paymentAdvanceApplied && (amountVal > 0 || discountVal > 0)) {
      const discountNote = discountVal > 0 ? ` [Discount: ${money(discountVal)}]` : '';
      const remark = paymentForm.remarks && paymentForm.remarks !== '-' ? `${paymentForm.remarks}${discountNote}` : `Payment for ${invoice.invoiceNo}${discountNote}`;
      setSchoolCollections(current => [[receiptRef, paymentForm.date, invoice.customer, paymentForm.mode, money(amountVal), remark], ...current]);
    }
    
    setUsePaymentAdvance(false);setPaymentAdvance(0);setPaymentDiscountEnabled(false);setPaymentForm({ ...paymentForm, amount: 0, discount: 0, reference: '', remarks: '' });
    setPaymentPreview(payment);
    setMessage('Invoice payment recorded and synced.');
  };
  const deletePayment=(payment:InvoicePayment)=>{if(payment.advanceAmount){setMessage('This receipt includes an advance application. Retain it for the advance audit trail.');return;}if(commerce?.ledger.some(sale=>sale.invoice.invoiceNo===payment.invoiceNo&&sale.returnDate)){setMessage('This payment is part of a returned or cancelled sale. Its receipt and refund history must be retained.');return;}if(isRetailRecord(payment.id)){setTab('quick');setMessage('Manage this receipt through Quick Sale / Returns.');return;}
    if(!window.confirm(`Delete payment ${payment.id}?`))return;
    const remaining=paidFor(payment.invoiceNo)-(payment.amount + (payment.discount || 0));
    setPayments(current=>current.filter(item=>item.id!==payment.id));
    setInvoices(current=>current.map(invoice=>invoice.invoiceNo===payment.invoiceNo?{...invoice,status:remaining<=0?'Pending':remaining>=invoice.totalAmount?'Paid':'Partially Paid'}:invoice));
    if(payment.reference && payment.reference !== '-') {
      setSchoolCollections(current => current.filter(r => r[0] !== payment.reference));
    }
  };
  const deleteSchoolCollection = (receiptNo: string) => {
    if(payments.some(payment=>payment.advanceSources?.some(source=>source.receipt===receiptNo))){setMessage('This advance has been applied to an invoice. Retain its original receipt.');return;}
    if(payments.some(payment=>payment.reference===receiptNo&&commerce?.ledger.some(sale=>sale.invoice.invoiceNo===payment.invoiceNo&&sale.returnDate))){setMessage('This receipt is linked to a returned or cancelled sale and must be retained with its refund history.');return;}
    if (!window.confirm(`Delete school collection receipt ${receiptNo}?`)) return;
    const linkedPayments = payments.filter(p => p.reference === receiptNo);
    if (linkedPayments.length > 0) {
      const linkedInvNos = Array.from(new Set(linkedPayments.map(p => p.invoiceNo)));
      setPayments(current => current.filter(p => p.reference !== receiptNo));
      setInvoices(current => current.map(inv => {
        if (!linkedInvNos.includes(inv.invoiceNo)) return inv;
        const remainingPaid = payments
          .filter(p => p.invoiceNo === inv.invoiceNo && p.reference !== receiptNo)
          .reduce((sum, p) => sum + p.amount + (p.discount || 0), 0);
        return {
          ...inv,
          status: remainingPaid <= 0 ? 'Pending' : remainingPaid >= inv.totalAmount ? 'Paid' : 'Partially Paid'
        };
      }));
    }
    setSchoolCollections(current => current.filter(r => r[0] !== receiptNo));
    setMessage(`Collection receipt ${receiptNo} deleted and invoices updated.`);
    setTimeout(() => setMessage(''), 3000);
  };
  const addSchoolCollection = () => {
    const missing: string[] = [];
    if (!schoolPayment.school.trim()) missing.push('School');
    const receipt = schoolPayment.receiptNo.trim() || `COL-${String(schoolCollections.length + 1).padStart(3, '0')}`;
    const amountToCollect = Number(schoolPayment.amount) || 0;
    const settlementDiscount = collectionType==='invoice'&&collectionDiscountEnabled?Number(schoolPayment.settlementDiscount):0;

    if (amountToCollect <= 0 && settlementDiscount <= 0) {
      missing.push('Amount or Settlement Discount');
    }
    if (missing.length) { setCollectionAlert(missing); return; }

    if(!Number.isFinite(amountToCollect)||!Number.isFinite(settlementDiscount)||amountToCollect<0||settlementDiscount<0){setMessage('Enter valid non-negative payment and discount amounts.');return;}
    if(collectionType==='invoice'&&settlementDiscount>invoices.filter(invoice=>invoice.customer===schoolPayment.school).reduce((sum,invoice)=>sum+Math.max(0,invoice.totalAmount-paidFor(invoice.invoiceNo)),0)){setMessage('Discount cannot exceed the pending invoice balance.');return;}
    const totalDue=invoices.filter(invoice=>invoice.customer===schoolPayment.school).reduce((sum,invoice)=>sum+Math.max(0,invoice.totalAmount-paidFor(invoice.invoiceNo)),0);
    if(collectionType==='invoice'&&settlementDiscount>0&&amountToCollect+settlementDiscount>totalDue){setMessage('Payment plus discount cannot exceed the pending balance.');return;}
    const paymentDate = schoolPayment.date || today();
    const schoolName = schoolPayment.school.trim();
    const mode = schoolPayment.paymentMode;
    let finalRemarks = schoolPayment.remarks?.trim() || '';

    let previewPaymentRecord: InvoicePayment | null = null;

    // If Invoice Settlement
    if (collectionType === 'invoice') {
      const pendingSchoolInvoices = invoices
        .filter(inv => inv.customer === schoolName && (inv.totalAmount - paidFor(inv.invoiceNo)) > 0)
        .sort((a, b) => a.invoiceDate.localeCompare(b.invoiceDate));

      if (selectedInvoiceNo && selectedInvoiceNo !== 'all') {
        const targetInv = invoices.find(inv => inv.invoiceNo === selectedInvoiceNo);
        if (targetInv) {
          const invDue = Math.max(0, targetInv.totalAmount - paidFor(targetInv.invoiceNo));
          const totalSettle = amountToCollect + settlementDiscount;
          if (totalSettle > invDue) {
            setMessage(`Total settlement (${money(totalSettle)}) cannot exceed pending balance (${money(invDue)}).`);
            setTimeout(() => setMessage(''), 4000);
            return;
          }
          const payAmt = amountToCollect;
          const discAmt = settlementDiscount;
          const newPayment: InvoicePayment = {
            createdAt:new Date().toISOString(),id: nextPaymentNumber(payments),
            date: paymentDate,
            invoiceNo: targetInv.invoiceNo,
            customer: schoolName,
            mode: mode,
            amount: payAmt,
            discount: discAmt,
            reference: receipt,
            remarks: finalRemarks || (discAmt > 0 ? `Settled via ${receipt} (incl. ${money(discAmt)} discount)` : `Settlement via receipt ${receipt}`)
          };
          const updatedPaid = paidFor(targetInv.invoiceNo) + payAmt + discAmt;
          previewPaymentRecord = newPayment;
          setPayments(current => [newPayment, ...current]);
          setInvoices(current => current.map(item =>
            item.invoiceNo === targetInv.invoiceNo
              ? { ...item, status: updatedPaid >= item.totalAmount ? 'Paid' : 'Partially Paid' }
              : item
          ));
          if (!finalRemarks) {
            finalRemarks = discAmt > 0
              ? `Payment for ${targetInv.invoiceNo} [Discount: ${money(discAmt)}]`
              : `Payment for ${targetInv.invoiceNo}`;
          }
        }
      } else if (pendingSchoolInvoices.length > 0) {
        let remainingCash = amountToCollect;
        let remainingDisc = settlementDiscount;
        const newPayList: InvoicePayment[] = [];
        const settledInvNos: string[] = [];
        const invoiceStatusUpdates: Record<string, 'Paid' | 'Partially Paid'> = {};

        for (const inv of pendingSchoolInvoices) {
          if (remainingCash <= 0 && remainingDisc <= 0) break;
          const invDue = Math.max(0, inv.totalAmount - paidFor(inv.invoiceNo));
          if (invDue <= 0) continue;

          const allocTotal = Math.min(invDue, remainingCash + remainingDisc);
          const payCash = Math.min(remainingCash, allocTotal);
          const payDisc = allocTotal - payCash;

          if (payCash > 0 || payDisc > 0) {
            newPayList.push({
              createdAt:new Date().toISOString(),id: nextPaymentNumber([...payments,...newPayList]),
              date: paymentDate,
              invoiceNo: inv.invoiceNo,
              customer: schoolName,
              mode: mode,
              amount: payCash,
              discount: payDisc,
              reference: receipt,
              remarks: finalRemarks || (payDisc > 0 ? `Auto-allocated via ${receipt} (incl. ${money(payDisc)} discount)` : `Auto-allocated via receipt ${receipt}`)
            });
            const newTotalPaid = paidFor(inv.invoiceNo) + payCash + payDisc;
            invoiceStatusUpdates[inv.invoiceNo] = newTotalPaid >= inv.totalAmount ? 'Paid' : 'Partially Paid';
            settledInvNos.push(inv.invoiceNo);
            remainingCash -= payCash;
            remainingDisc -= payDisc;
          }
        }

        if (newPayList.length > 0) {
          previewPaymentRecord = {
            createdAt: new Date().toISOString(),
            id: receipt,
            date: paymentDate,
            invoiceNo: settledInvNos.join(', '),
            customer: schoolName,
            mode,
            amount: amountToCollect,
            discount: settlementDiscount,
            reference: receipt,
            remarks: finalRemarks || `Payment for ${settledInvNos.join(', ')}`,
          };
          setPayments(current => [...newPayList, ...current]);
          setInvoices(current => current.map(item =>
            invoiceStatusUpdates[item.invoiceNo]
              ? { ...item, status: invoiceStatusUpdates[item.invoiceNo] }
              : item
          ));
          if (!finalRemarks) {
            const discNote = settlementDiscount > 0 ? ` [Total Discount: ${money(settlementDiscount)}]` : '';
            finalRemarks = `Payment for ${settledInvNos.join(', ')}${discNote}`;
          }
        }
      }
    } else {
      if (!finalRemarks) {
        finalRemarks = 'Advance payment / General deposit';
      }
    }

    setSchoolCollections(current => [
      [receipt, paymentDate, schoolName, mode, money(amountToCollect), finalRemarks, collectionType],
      ...current
    ]);

    setCollectionDiscountEnabled(false);setSchoolPayment({
      school: schoolPayment.school,
      date: today(),
      amount: 0,
      settlementDiscount: 0,
      paymentMode: 'Cash',
      receiptNo: `COL-${String(schoolCollections.length + 2).padStart(3, '0')}`,
      remarks: ''
    });
    setSelectedInvoiceNo('all');
    setShowSchoolPayment(false);
    setPaymentPreview(previewPaymentRecord || {
      createdAt: new Date().toISOString(),
      id: receipt,
      date: paymentDate,
      invoiceNo: receipt,
      customer: schoolName,
      mode,
      amount: amountToCollect,
      discount: settlementDiscount,
      reference: receipt,
      remarks: finalRemarks,
    });
    const msgDiscount = settlementDiscount > 0 ? ` (Settlement Discount: ${money(settlementDiscount)})` : '';
    setMessage(`Recorded collection receipt ${receipt} (${money(amountToCollect)})${msgDiscount} for ${schoolName}.`);
    setTimeout(() => setMessage(''), 4000);
  };

  const invoiceRows=filteredInvoices.map(invoice=>{const balance=Math.max(0,invoice.totalAmount-paidFor(invoice.invoiceNo));const status=balance>0&&invoice.dueDate&&invoice.dueDate<today()?'Overdue':invoice.status;return[invoice.invoiceNo,invoice.invoiceDate,invoice.customer,invoice.product,String(invoice.qty),money(invoice.totalAmount),money(payments.filter(payment=>payment.invoiceNo===invoice.invoiceNo).reduce((sum,payment)=>sum+payment.amount,0)),money(payments.filter(payment=>payment.invoiceNo===invoice.invoiceNo&&payment.mode!=='Return credit').reduce((sum,payment)=>sum+(payment.discount||0),0)),money(balance),status]});
  const receiptBalances=useMemo(()=>{const groups=new Map<string,InvoicePayment[]>();for(const payment of payments){const list=groups.get(payment.invoiceNo)||[];list.push(payment);groups.set(payment.invoiceNo,list);}const result=new Map<string,number>();for(const invoice of invoices){for(const entry of paymentBalanceHistory(invoice,groups.get(invoice.invoiceNo)||[]))result.set(entry.payment.id,entry.balanceAfter);}return result;},[invoices,payments]);
  const historicalBalance=(payment:InvoicePayment)=>receiptBalances.get(payment.id)||0;
  const paymentMatchesUnit=(payment:InvoicePayment)=>{const inv=invoices.find(i=>i.invoiceNo===payment.invoiceNo);return matchesActiveUnit(inv?.garmentUnit,activeUnit,multiUnit);};
  const unitPayments=payments.filter(paymentMatchesUnit);
  const paymentHistorySchools=Array.from(new Set(unitPayments.map(payment=>payment.customer).filter(Boolean))).sort();
  const filteredPaymentRows=unitPayments.filter(payment=>{
    if(!inFinancialYear(payment.date,invoiceFilterYear))return false;
    if(paymentHistorySchool!=='All'&&payment.customer!==paymentHistorySchool)return false;
    if(paymentHistoryFrom&&payment.date<paymentHistoryFrom)return false;
    if(paymentHistoryTo&&payment.date>paymentHistoryTo)return false;
    return true;
  }).map(payment=>[paymentReceiptNumber(payment),payment.date,payment.invoiceNo,payment.customer,money(invoices.find(invoice=>invoice.invoiceNo===payment.invoiceNo)?.totalAmount||0),money(payment.amount),money(historicalBalance(payment)),payment.discount?money(payment.discount):'-',payment.reference,money(payment.advanceAmount||0),money(cashPaymentAmount(payment))]);
  const schoolNamesSet=new Set([...schools.map(school=>school.name),...schoolCollections.map(row=>row[2])]);
  const schoolReceipts=schoolCashReceipts(unitPayments,schoolCollections,schools.map(school=>school.name)).filter(receipt=>{
    if(!inFinancialYear(receipt.date,invoiceFilterYear))return false;
    if(receipt.payment)return paymentMatchesUnit(receipt.payment);
    const school=schools.find(s=>s.name===receipt.school);
    return matchesActiveUnit(school?.garmentUnit,activeUnit,multiUnit);
  });
  const advanceOnlySchoolReceipts=unitPayments.filter(payment=>{
    if(!inFinancialYear(payment.date,invoiceFilterYear))return false;
    if(!schoolNamesSet.has(payment.customer))return false;
    if((payment.advanceAmount||0)<=0||cashPaymentAmount(payment)>0)return false;
    return !schoolReceipts.some(r=>r.payment?.id===payment.id);
  }).map(payment=>({
    number:paymentReceiptNumber(payment),
    date:payment.date,
    school:payment.customer,
    mode:payment.mode||'Advance',
    amount:0,
    advanceApplied:Number(payment.advanceAmount||0),
    remarks:payment.remarks||`Advance applied to ${payment.invoiceNo}`,
    payment,
    collection:undefined as string[]|undefined,
  }));
  const allSchoolHistoryReceipts=[
    ...schoolReceipts.map(r=>({...r,advanceApplied:Number(r.payment?.advanceAmount||0)})),
    ...advanceOnlySchoolReceipts,
  ].sort((a,b)=>b.date.localeCompare(a.date)||b.number.localeCompare(a.number,undefined,{numeric:true}));
  const schoolRows=allSchoolHistoryReceipts.map(receipt=>{
    const linked=receipt.payment?[receipt.payment.invoiceNo]:unitPayments.filter(payment=>payment.reference===receipt.number&&payment.customer===receipt.school&&payment.date===receipt.date).map(payment=>payment.invoiceNo);
    const totals=receiptInvoiceTotals(linked,invoices,unitPayments);
    const paidLabel=receipt.advanceApplied>0
      ?(receipt.amount>0?`${money(receipt.amount)} (+${money(receipt.advanceApplied)} Adv)`:`${money(0)} (Adv: ${money(receipt.advanceApplied)})`)
      :money(receipt.amount);
    return [receipt.number,receipt.date,receipt.school,totals?money(totals.total):'—',paidLabel,totals?money(receipt.payment?historicalBalance(receipt.payment):unitPayments.filter(payment=>payment.reference===receipt.number&&payment.customer===receipt.school&&payment.date===receipt.date).reduce((sum,payment)=>sum+historicalBalance(payment),0)):'—',receipt.remarks];
  });
  const schoolTotal=schoolReceipts.reduce((sum,receipt)=>sum+receipt.amount,0);
  const activeSchools=schools.filter(s=>s.status==='Active'&&matchesActiveUnit(s.garmentUnit,activeUnit,multiUnit));
  const activeCustomers=customers.filter(c=>(c[5]||'Active')==='Active'&&matchesActiveUnit(c[6],activeUnit,multiUnit));
  const schoolOptions=(()=>{const list=[...activeSchools];if(schoolPayment.school&&!list.some(s=>s.name===schoolPayment.school)){const s=schools.find(x=>x.name===schoolPayment.school);if(s)list.push(s)}return list.map(school=><option key={school.id} value={school.name}>{school.name}</option>)})();
  const invoiceCustomerOptions=(()=>{const list=[...activeCustomers];if(form.customer&&!list.some(c=>c[1]===form.customer)){const c=customers.find(x=>x[1]===form.customer);if(c)list.push(c)}return list.map(c=><option key={c[0]} value={c[0]}>{c[1]}</option>)})();
  const studentCount=useMemo(()=>students.filter(student=>student.school===schoolPayment.school).length,[students,schoolPayment.school]);

  const yearFilter=<label>Year<select value={invoiceFilterYear} onChange={event=>setInvoiceFilterYear(event.target.value)}>{availableInvoiceYears.map(year=><option key={year}>{year}</option>)}<option value="All">All Years</option></select></label>;
  const collectInvoice=(number:string)=>{const invoice=invoices.find(row=>row.invoiceNo===number);if(!invoice)return;setPaymentSchool(invoice.customer);setPaymentForm({invoiceNo:number,date:today(),amount:0,discount:0,mode:'Cash',reference:'',remarks:''});setPaymentDiscountEnabled(false);setCollectOpen(true);setPaymentSubTab('record');setTab('payments');};
  const stockPrefill=newSaleRequest===0&&navParams?.tab==='quick'?(navParams.saleOwner?{owner:navParams.saleOwner as StockOwner,party:String(navParams.saleParty||''),items:navParams.saleItems as DeliveryItem[]|undefined}:navParams.school?{owner:'school' as const,party:String(navParams.school),items:navParams.deliveryItems as DeliveryItem[]|undefined}:navParams.customer?{owner:'customer' as const,party:String(navParams.customer)}:undefined):undefined;
  return <section className="content billing-page">
    {lastSavedInvoice&&<div className="stock-modal-overlay invoice-result-overlay"><article className="card measurement-form entry-modal invoice-result-dialog" role="dialog" aria-modal="true" aria-label="Invoice saved"><h2>Invoice saved</h2><p>{lastSavedInvoice.invoiceNo} — {lastSavedInvoice.customer}</p><div className="sale-saved-summary"><span>Final bill <b>{money(lastSavedInvoice.totalAmount)}</b></span><span>Total paid <b>{money(payments.filter(payment=>payment.invoiceNo===lastSavedInvoice.invoiceNo).reduce((sum,payment)=>sum+payment.amount,0))}</b></span><span>Pending <b>{money(Math.max(0,lastSavedInvoice.totalAmount-paidFor(lastSavedInvoice.invoiceNo)))}</b></span></div><div className="invoice-result-actions">{lastSavedInvoice.totalAmount>paidFor(lastSavedInvoice.invoiceNo)&&<button className="primary" onClick={()=>{const number=lastSavedInvoice.invoiceNo;setLastSavedInvoice(null);collectInvoice(number);}}>Collect Balance</button>}<GarmentInvoiceSmsButton invoice={lastSavedInvoice} companyName={company.name}/><button className="outline" onClick={()=>setPreviewInvoice(lastSavedInvoice)}>View / Print</button><button className="primary" onClick={()=>setLastSavedInvoice(null)}>Close</button></div></article></div>}
{message&&<div className="toast"><span className="toast-dot"/>{message}</div>}
    {Boolean(navParams?.fromSchool) && onNavigate && (
      <div className="return-to-school-bar" style={{display:'flex',alignItems:'center',justifyContent:'space-between',padding:'12px 18px',background:'#e5f1ed',border:'2px solid #007c68',borderRadius:'10px',marginBottom:'16px'}}>
        <span style={{font:'600 14px Manrope',color:'#123d35',display:'flex',alignItems:'center',gap:8}}>
          📍 Working on billing for <strong>{String(navParams?.fromSchool)}</strong>
        </span>
        <button className="primary" style={{display:'flex',alignItems:'center',gap:6,fontSize:13,padding:'8px 16px',borderRadius:8}} onClick={()=>onNavigate(String(navParams?.fromPage || 'Customers & Schools'),{openSchool:String(navParams?.fromSchool)})}>
          <ArrowLeft size={16}/> Back to {String(navParams?.fromSchool)} Dashboard
        </button>
      </div>
    )}<div className="measurement-tabs wage-tabs">{commerce&&<button className={tab==='quick'?'active':''} onClick={()=>{setTab('quick');setNewSaleRequest(value=>value+1);}}>Sales &amp; Returns</button>}<button className={tab==='invoices'||tab==='create'?'active':''} onClick={()=>setTab('invoices')}><ReceiptText size={16}/> Bills &amp; Payments</button><button className={tab==='payments'?'active':''} onClick={()=>{setCollectOpen(false);setPaymentSubTab('history');setTab('payments');}}><Save size={16}/> Payment History</button>{businessMode!=='shop'&&<button className={tab==='school'?'active':''} onClick={()=>setTab('school')}><Users size={16}/> School Payments &amp; Advances</button>}{businessMode!=='school'&&<button className={tab==='customer-advances'?'active':''} onClick={()=>setTab('customer-advances')}><Users size={16}/> Customer Advances</button>}</div>
    {tab==='customer-advances'&&(()=>{const customerNames=Array.from(new Set(customers.map(c=>c[1]).filter(Boolean))).sort();const selectedCustomer=advanceCustomer&&customerNames.includes(advanceCustomer)?advanceCustomer:(customerNames[0]||'');return <><div className="filterbar salary-filter"><label>Customer<select value={selectedCustomer} onChange={e=>setAdvanceCustomer(e.target.value)}>{!customerNames.length&&<option value="">No customers added</option>}{customerNames.map(name=><option key={name} value={name}>{name}</option>)}</select></label></div>{selectedCustomer?<CustomerAdvances customer={selectedCustomer}/>:<article className="card"><p style={{margin:0,color:'#64748b'}}>Add a customer in Customers &amp; Schools first to record customer advances.</p></article>}</>;})()}
    {Boolean(navParams?.fromInventory)&&onNavigate&&<div className="stock-sale-selection"><span>Billing selected ready garments</span><button className="outline" onClick={()=>onNavigate('Inventory')}>← Back to Ready Garments</button></div>}
    {tab==='create'&&<div className="stock-sale-selection"><span>Advanced tax invoice</span><button className="outline" onClick={()=>setTab('invoices')}>Back to Bills &amp; Payments</button></div>}
    {tab==='invoices'&&<>{dashboardDates&&<p className="muted">Dashboard bill dates: {displayDate(dashboardDates.from)} – {displayDate(dashboardDates.to)}</p>}
      <div className="filterbar salary-filter" style={{flexWrap:'wrap',gap:'12px',alignItems:'flex-end',marginBottom:'14px'}}>
        <label style={{minWidth:140}}>
          Year
          <select value={invoiceFilterYear} onChange={e=>setInvoiceFilterYear(e.target.value)}>
            <option value="All">All Years</option>
            {availableInvoiceYears.map(yr=>(
              <option key={yr} value={yr}>{yr}</option>
            ))}
          </select>
        </label>
        <label style={{width:240,maxWidth:'100%',flex:'0 1 240px'}}>
          School / Others
          <select value={invoiceFilterSchool} onChange={e=>setInvoiceFilterSchool(e.target.value)}>
            <option value="All">All Schools / Others</option>
            <option value="__others__">Others — Customers / Walk-ins</option>
            {Array.from(new Set(schools.map(school=>school.name))).sort().map(name=>(
              <option key={name} value={name}>{name}</option>
            ))}
          </select>
        </label>
        <label style={{minWidth:140}}>
          Status
          <select value={invoiceFilterStatus} onChange={e=>setInvoiceFilterStatus(e.target.value)}>
            <option value="All">All Statuses</option>
            <option value="Outstanding">All pending balances</option><option value="Discounted">Discounted</option><option value="Pending">Pending</option>
            <option value="Partially Paid">Partially Paid</option>
            <option value="Paid">Paid</option>
            <option value="Overdue">Overdue</option>
          </select>
        </label>
        {(dashboardDates||invoiceFilterYear!=='All'||invoiceFilterSchool!=='All'||invoiceFilterStatus!=='All')&&(
          <button
            type="button"
            className="outline"
            style={{padding:'7px 14px',height:'38px',alignSelf:'flex-end',fontSize:'12px',whiteSpace:'nowrap',display:'flex',alignItems:'center',gap:6}}
            onClick={()=>{
              setInvoiceFilterYear(currentFinancialYear());
              setInvoiceFilterSchool('All');
              setInvoiceFilterStatus('All');setDashboardDates(null);
            }}
          >
            <RotateCcw size={13}/> Clear Filters
          </button>
        )}
      </div>
      <Stats onSelect={title=>setInvoiceFilterStatus(title==='Pending'?'Outstanding':title==='Paid'?'Paid':'All')} values={[
        ['Invoices',String(filteredInvoices.length),(invoiceFilterYear!=='All'||invoiceFilterSchool!=='All'||invoiceFilterStatus!=='All')?'matching filters':'saved invoices'],
        ['Invoice Total',money(filteredTotalAmount),(invoiceFilterYear!=='All'||invoiceFilterSchool!=='All'||invoiceFilterStatus!=='All')?'filtered total':'all invoices'],
        ['Paid',money(filteredPaidTotal),'recorded payments'],
        ['Pending',money(filteredPendingTotal),'outstanding balance']
      ]}/>
      <Table paged={true} title="Bills & Payments" action={<button className="outline" onClick={()=>{setForm(emptyInvoice(customers));setOriginalInvoiceNo(null);setTab('create');}}>Advanced Invoice</button>} copy={(invoiceFilterYear!=='All'||invoiceFilterSchool!=='All'||invoiceFilterStatus!=='All')?`Showing ${filteredInvoices.length} of ${invoices.length} invoices`:"Complete invoices with paid and outstanding balances"} headers={['INVOICE','DATE','CUSTOMER','PRODUCT','QTY','FINAL BILL','TOTAL PAID','WAIVER','PENDING','STATUS']} rows={invoiceRows} actions={row=>{const invoice=invoices.find(item=>item.invoiceNo===row[0]);if(!invoice)return null;const isOpen=openInvoiceAction===invoice.invoiceNo;return <div className="dropdown-action-cell"><button type="button" className="outline mini-action dropdown-trigger" onClick={e=>{e.stopPropagation();const rect=(e.currentTarget as HTMLElement).getBoundingClientRect();const pos=dropdownPosFor(rect,280);setInvoiceDropdownPos(isOpen?null:pos);setOpenInvoiceAction(isOpen?null:invoice.invoiceNo)}}>Actions <span className="dropdown-arrow"/></button>{isOpen&&invoiceDropdownPos&&createPortal(<div className="dropdown-menu" style={{position:'fixed',top:invoiceDropdownPos.top,bottom:invoiceDropdownPos.bottom,left:invoiceDropdownPos.left,zIndex:16000,maxHeight:'calc(100dvh - 16px)',overflowY:'auto'}} onClick={e=>e.stopPropagation()}><button className="dropdown-item" onClick={()=>{setHistoryInvoice(invoice);setOpenInvoiceAction(null);setInvoiceDropdownPos(null);}}>Payment History</button><button type="button" className="dropdown-item" onClick={()=>{setSmsInvoice(invoice);setOpenInvoiceAction(null);setInvoiceDropdownPos(null);}}><MessageCircle size={14}/> Send SMS</button>{invoice.totalAmount-paidFor(invoice.invoiceNo)>0&&<button type="button" className="dropdown-item" onClick={()=>{setOpenInvoiceAction(null);setInvoiceDropdownPos(null);setPaymentSchool(invoice.customer);setPaymentForm({invoiceNo:invoice.invoiceNo,date:today(),amount:0,discount:0,mode:'Cash',reference:'',remarks:''});setPaymentDiscountEnabled(false);setCollectOpen(true);setPaymentSubTab('record');setTab('payments');}}><Save size={14}/> Collect Payment</button>}<button type="button" className="dropdown-item" onClick={()=>{setOpenInvoiceAction(null);setInvoiceDropdownPos(null);setPreviewInvoice(invoice);}}><Printer size={14}/> Print</button><button type="button" className="dropdown-item" onClick={()=>{setOpenInvoiceAction(null);setInvoiceDropdownPos(null);setViewInvoice(invoice)}}><Eye size={14}/> View</button><button type="button" className="dropdown-item" onClick={()=>{setOpenInvoiceAction(null);setInvoiceDropdownPos(null);editInvoice(invoice)}}><Pencil size={14}/> Edit</button><button type="button" className="dropdown-item danger" onClick={()=>{setOpenInvoiceAction(null);setInvoiceDropdownPos(null);deleteInvoice(invoice)}}><Trash2 size={14}/> Delete</button><button type="button" className="dropdown-item" style={{color:'#16a34a'}} onClick={()=>{setOpenInvoiceAction(null);setInvoiceDropdownPos(null);openWhatsApp({phone:invoice.customerPhone,message:formatInvoiceWhatsAppMessage(invoice,company)})}}><Send size={14}/> Send</button></div>,document.body)}</div>}}/>
    </>}

    {tab==='quick'&&commerce&&<QuickSales key={JSON.stringify(navParams?.tab==='quick'?navParams:null)+':'+newSaleRequest} onCollectPayment={collectInvoice} company={company} schools={schools} customers={customers} onBack={navParams?.fromInventory&&onNavigate?()=>onNavigate('Inventory'):navParams?.fromSchool&&onNavigate?()=>onNavigate(String(navParams.fromPage||'Production'),{openSchool:String(navParams.fromSchool)}):undefined} renderInvoice={sale=><InvoiceDocument invoice={sale.invoice} company={company}/>} year={invoiceFilterYear} yearFilter={yearFilter} prefill={stockPrefill}/>}{tab==='create'&&<article className="card measurement-form"><div className="form-title"><div><h2>{originalInvoiceNo?'Edit invoice':'Create tax invoice'}</h2><p>All invoice, GST, customer and shipping details are stored.</p></div><button className="primary" onClick={()=>setPreviewInvoice(form)}><Printer size={16}/> Preview</button></div><div className="form-grid"><label>Invoice No<input value={form.invoiceNo} onChange={e=>updateForm({invoiceNo:e.target.value})}/></label><label>Invoice Date<input type="date" value={form.invoiceDate} onChange={e=>updateForm({invoiceDate:e.target.value})}/></label><label>Due Date<input type="date" value={form.dueDate} onChange={e=>updateForm({dueDate:e.target.value})}/></label><label>State<input value={form.state} onChange={e=>updateForm({state:e.target.value})}/></label><label>Reverse Charge<select value={form.reverseCharge} onChange={e=>updateForm({reverseCharge:e.target.value})}><option>NO</option><option>YES</option></select></label><label>Customer<select value={customers.find(c=>c[1]===form.customer)?.[0]||''} onChange={e=>pickCustomer(e.target.value)}><option value="">Select customer</option>{invoiceCustomerOptions}</select></label><label>Phone<input value={form.customerPhone} onChange={e=>updateForm({customerPhone:e.target.value})}/></label><label>Customer GST<input value={form.customerGst} onChange={e=>updateForm({customerGst:e.target.value})}/></label><label className="wide">Billing Address<input value={form.customerAddress} onChange={e=>updateForm({customerAddress:e.target.value})}/></label><label>Ship To<input value={form.shipTo} onChange={e=>updateForm({shipTo:e.target.value})}/></label><label>Shipping GST<input value={form.shipGst} onChange={e=>updateForm({shipGst:e.target.value})}/></label><label className="wide">Shipping Address<input value={form.shipAddress} onChange={e=>updateForm({shipAddress:e.target.value})}/></label><label>Product<input value={form.product} onChange={e=>updateForm({product:e.target.value})}/></label><label>HSN / SAC<input value={form.hsn} onChange={e=>updateForm({hsn:e.target.value})}/></label><label>Quantity<input type="number" min="0" value={form.qty} onChange={e=>updateForm({qty:Number(e.target.value)})}/></label><label>Unit<input value={form.unit} onChange={e=>updateForm({unit:e.target.value})}/></label><label>Rate<input type="number" min="0" value={form.rate} onChange={e=>updateForm({rate:Number(e.target.value)})}/></label><label>CGST %<input type="number" min="0" value={form.cgst} onChange={e=>updateForm({cgst:Number(e.target.value)})}/></label><label>SGST %<input type="number" min="0" value={form.sgst} onChange={e=>updateForm({sgst:Number(e.target.value)})}/></label><label className="wide">Terms<input value={form.terms} onChange={e=>updateForm({terms:e.target.value})}/></label></div><Stats values={[[ 'Taxable',money(form.taxableAmount),'quantity × rate'],['CGST',money(form.taxableAmount*form.cgst/100),`${form.cgst}%`],['SGST',money(form.taxableAmount*form.sgst/100),`${form.sgst}%`],['Total',money(form.totalAmount),'invoice total' ]]}/><div className="form-actions"><button className="primary" onClick={saveInvoice}><Save size={16}/> Save invoice</button></div></article>}
    {tab==='payments'&&(()=>{
      const unpaidInvoices = invoices.filter(inv => inv.status !== 'Paid' && matchesActiveUnit(inv.garmentUnit, activeUnit, multiUnit));
      const filteredUnpaidInvoices = paymentSchool
        ? unpaidInvoices.filter(inv => inv.customer === paymentSchool)
        : unpaidInvoices;

      return (
        <article className="card payment-workspace">
          <div className="underline-tabs-nav payment-subtabs">
            <button type="button" className={`underline-tab-btn ${paymentSubTab==='record'?'active':''}`} onClick={()=>setPaymentSubTab('record')}><Plus size={15}/><span>Collect Payment</span></button>
            <button type="button" className={`underline-tab-btn ${paymentSubTab==='history'?'active':''}`} onClick={()=>setPaymentSubTab('history')}><ReceiptText size={15}/><span>Receipt History</span></button>
          </div>
          {paymentSubTab==='record'&&<div className={collectOpen?'stock-modal-overlay commerce-modal':''}><div className={collectOpen?'card measurement-form entry-modal':'measurement-form payment-workspace-pane'} role={collectOpen?'dialog':undefined} aria-modal={collectOpen?true:undefined} aria-label={collectOpen?'Collect invoice payment':undefined}>
            <div className="form-title">
              <div>
                <h2>Record invoice payment</h2>
                <p>Select school/customer to view and settle their pending invoices.</p>
              </div>
            </div>
            <div className="form-grid">
              <label>
                School / Customer
                <select
                  value={paymentSchool}
                  onChange={e => {
                    const sch = e.target.value;
                    setPaymentSchool(sch);
                    setPaymentForm(f => ({ ...f, invoiceNo: '', amount: 0, discount: 0 }));
                  }}
                >
                  <option value="">All Schools / Customers ({unpaidInvoices.length} pending)</option>
                  {invoiceSchoolOptions.map(name => {
                    const count = unpaidInvoices.filter(i => i.customer === name).length;
                    return (
                      <option key={name} value={name}>
                        {name} {count > 0 ? `(${count} pending)` : '(0 pending)'}
                      </option>
                    );
                  })}
                </select>
              </label>

              <label>
                Invoice
                <select
                  value={paymentForm.invoiceNo}
                  onChange={e => {
                    const invNo = e.target.value;
                    const inv = invoices.find(i => i.invoiceNo === invNo);
                    setPaymentForm(f => ({
                      ...f,
                      invoiceNo: invNo,
                      amount: 0,
                      discount: 0
                    }));
                    if (inv && !paymentSchool) {
                      setPaymentSchool(inv.customer);
                    }
                  }}
                >
                  <option value="">
                    {filteredUnpaidInvoices.length > 0
                      ? `Select invoice (${filteredUnpaidInvoices.length} available)`
                      : 'No pending invoices'}
                  </option>
                  {filteredUnpaidInvoices.map(invoice => (
                    <option key={invoice.invoiceNo} value={invoice.invoiceNo}>
                      {invoice.invoiceNo} · {invoice.customer} · {invoice.product} · balance {money(invoice.totalAmount - paidFor(invoice.invoiceNo))}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Date
                <input
                  type="date"
                  value={paymentForm.date}
                  onChange={e => setPaymentForm({ ...paymentForm, date: e.target.value })}
                />
              </label>

              <label>
                Billed amount (₹)
                <input aria-label="Billed amount" readOnly value={selectedPaymentInvoice?money(selectedPaymentInvoice.totalAmount):'—'}/>
              </label>
              <div className="payment-pay-now-field">
                <label>Pay now (₹)<input aria-label="Pay now" type="number" min="0" step="0.01" value={paymentForm.amount} onChange={e=>setPaymentForm({...paymentForm,amount:Number(e.target.value)})}/></label>
                <button type="button" className="outline" disabled={!selectedPaymentInvoice} onClick={()=>{if(selectedPaymentInvoice)setPaymentForm(f=>({...f,amount:Math.max(0,Math.round((selectedPaymentInvoice.totalAmount-paidFor(selectedPaymentInvoice.invoiceNo)-paymentAdvanceApplied-(paymentDiscountEnabled?f.discount:0))*100)/100)}));}}>Full payment</button>
              </div>

              <label>
                <span className="explicit-discount-toggle"><input type="checkbox" checked={paymentDiscountEnabled} onChange={e=>{setPaymentDiscountEnabled(e.target.checked);setPaymentForm(f=>({...f,discount:0}));}}/> Apply agreed discount (optional)</span>
                <input
                  type="number"
                  min="0"
                  disabled={!paymentDiscountEnabled} value={paymentDiscountEnabled?paymentForm.discount||'':''}
                  placeholder="0"
                  onChange={e => {
                    const balance = selectedPaymentInvoice
                      ? Math.max(0, selectedPaymentInvoice.totalAmount - paidFor(selectedPaymentInvoice.invoiceNo))
                      : 0;
                    const discount = Math.min(balance, Math.max(0, Number(e.target.value)));
                    setPaymentForm(f => ({ ...f, discount }));
                  }}
                />
              </label>

              <label>
                Mode
                <select
                  value={paymentForm.mode}
                  onChange={e => setPaymentForm({ ...paymentForm, mode: e.target.value })}
                >
                  <option>Cash</option>
                  <option>UPI</option>
                  <option>Bank</option>
                  <option>Cheque</option>
                </select>
              </label>

              <label>
                Reference
                <input
                  value={paymentForm.reference}
                  placeholder="e.g. COL-001 or UTR no"
                  onChange={e => setPaymentForm({ ...paymentForm, reference: e.target.value })}
                />
              </label>

              <label className="wide">
                Remarks
                <input
                  value={paymentForm.remarks}
                  placeholder="Payment notes"
                  onChange={e => setPaymentForm({ ...paymentForm, remarks: e.target.value })}
                />
              </label>
            </div>

            {selectedPaymentInvoice&&(paymentAdvanceOwner==='customer'||schools.some(school=>school.name===selectedPaymentInvoice.customer))&&<section className="school-advance-panel"><strong>Available {paymentAdvanceOwner} advance {money(paymentAdvanceAvailable)}</strong><label className="explicit-discount-toggle"><input type="checkbox" checked={usePaymentAdvance} onChange={event=>{setUsePaymentAdvance(event.target.checked);setPaymentAdvance(0);}}/> Use advance</label>{usePaymentAdvance&&<div><label>Advance to apply<input type="number" min="0" step="0.01" value={paymentAdvance} onChange={event=>setPaymentAdvance(Number(event.target.value))}/></label><button className="outline" onClick={()=>setPaymentAdvance(Math.max(0,Math.min(paymentAdvanceAvailable,selectedPaymentInvoice.totalAmount-paidFor(selectedPaymentInvoice.invoiceNo)-paymentForm.amount-(paymentDiscountEnabled?paymentForm.discount:0))))}>Apply maximum</button><span>Advance remaining <b>{money(Math.max(0,paymentAdvanceAvailable-paymentAdvanceApplied))}</b></span></div>}</section>}
            <div className="form-actions">
              {selectedPaymentInvoice&&<div className="payment-entry-breakdown"><span>Billed <b>{money(selectedPaymentInvoice.totalAmount)}</b></span><span>Already paid <b>{money(payments.filter(p=>p.invoiceNo===selectedPaymentInvoice.invoiceNo).reduce((sum,p)=>sum+p.amount,0))}</b></span><span>Current pending <b>{money(Math.max(0,selectedPaymentInvoice.totalAmount-paidFor(selectedPaymentInvoice.invoiceNo)))}</b></span><span>Advance applied <b>{money(paymentAdvanceApplied)}</b></span><span>Paying now <b>{money(paymentForm.amount)}</b></span><span>Remaining after payment <b>{money(Math.max(0,selectedPaymentInvoice.totalAmount-paidFor(selectedPaymentInvoice.invoiceNo)-paymentForm.amount-paymentAdvanceApplied-(paymentDiscountEnabled?paymentForm.discount:0)))}</b></span></div>}
              <button className="primary" onClick={addPayment}>
                <Plus size={16}/> Record payment
              </button>
            </div>
          {message&&<p role="status">{message}</p>}{collectOpen&&<div className="form-actions"><button className="outline" onClick={()=>{setCollectOpen(false);setTab('invoices');}}>Close</button></div>}</div></div>}

          {paymentSubTab==='history'&&<><div className="filterbar salary-filter payment-history-filters">{yearFilter}
            <label>School / Customer<select value={paymentHistorySchool} onChange={e=>setPaymentHistorySchool(e.target.value)}><option value="All">All Schools / Customers</option>{paymentHistorySchools.map(name=><option key={name} value={name}>{name}</option>)}</select></label>
            <label>From Date<input type="date" value={paymentHistoryFrom} onChange={e=>setPaymentHistoryFrom(e.target.value)}/></label>
            <label>To Date<input type="date" value={paymentHistoryTo} min={paymentHistoryFrom||undefined} onChange={e=>setPaymentHistoryTo(e.target.value)}/></label>
            {(paymentHistorySchool!=='All'||paymentHistoryFrom||paymentHistoryTo)&&<button type="button" className="outline" onClick={()=>{setPaymentHistorySchool('All');setPaymentHistoryFrom('');setPaymentHistoryTo('')}}>Clear Filters</button>}
          </div><Stats className="billing-summary" values={[["Receipts",String(filteredPaymentRows.length),"matching filters"],["Received",money(unitPayments.filter(payment=>filteredPaymentRows.some(row=>row[0]===paymentReceiptNumber(payment)&&row[2]===payment.invoiceNo)).reduce((sum,payment)=>sum+cashPaymentAmount(payment),0)),"cash / bank received"],["Discounted",money(unitPayments.filter(payment=>payment.mode!=='Return credit'&&filteredPaymentRows.some(row=>row[0]===paymentReceiptNumber(payment)&&row[2]===payment.invoiceNo)).reduce((sum,payment)=>sum+(payment.discount||0),0)),"settlement waivers"]]}/><Table
            paged sortable title="Invoice payment history"
            copy={`Showing ${filteredPaymentRows.length} of ${unitPayments.length} payment receipts`}
            headers={['PAYMENT', 'DATE', 'INVOICE', 'CUSTOMER', 'BILLED', 'PAID THIS TIME', 'BALANCE AFTER PAYMENT', 'DISCOUNT THIS TIME', 'REFERENCE', 'ADVANCE APPLIED', 'RECEIVED NOW']}
            rows={filteredPaymentRows}
            actions={row => {
              const payment = payments.find(item => paymentReceiptNumber(item) === row[0] && item.invoiceNo===row[2])!;
              const inv = invoices.find(item => item.invoiceNo === payment.invoiceNo);
              const isOpen=openPaymentAction===payment.id;
              return <div className="dropdown-action-cell"><button type="button" className="outline mini-action dropdown-trigger" onClick={e=>{e.stopPropagation();const rect=(e.currentTarget as HTMLElement).getBoundingClientRect();setPaymentDropdownPos(isOpen?null:dropdownPosFor(rect,200));setOpenPaymentAction(isOpen?null:payment.id)}}>Actions <span className="dropdown-arrow"/></button>{isOpen&&paymentDropdownPos&&createPortal(<div className="dropdown-menu" style={{position:'fixed',top:paymentDropdownPos.top,bottom:paymentDropdownPos.bottom,left:paymentDropdownPos.left,zIndex:16000,maxHeight:'calc(100dvh - 16px)',overflowY:'auto'}} onClick={e=>e.stopPropagation()}>{payment.discount&&!payment.advanceAmount&&payment.mode!=='Return credit'&&!isRetailRecord(payment.id)?<button className="dropdown-item" onClick={()=>{setCorrection(payment);setCorrectionDiscount(payment.discount||0);setCorrectionAmount(payment.amount);setCorrectionReason('');setOpenPaymentAction(null);setPaymentDropdownPos(null);}}>Correct Payment / Discount</button>:null}<button type="button" className="dropdown-item" onClick={()=>{setOpenPaymentAction(null);setPaymentDropdownPos(null);setSmsPayment(payment);}}><MessageCircle size={14}/> Send SMS</button><button type="button" className="dropdown-item" onClick={()=>{setOpenPaymentAction(null);setPaymentDropdownPos(null);setPaymentPreview(payment)}}><Printer size={14}/> Print</button><button type="button" className="dropdown-item" style={{color:'#16a34a'}} onClick={()=>{setOpenPaymentAction(null);setPaymentDropdownPos(null);openWhatsApp({phone:inv?.customerPhone,message:formatPaymentReceiptWhatsAppMessage(payment,inv,company)})}}><Send size={14}/> Send</button><button type="button" className="dropdown-item danger" onClick={()=>{setOpenPaymentAction(null);setPaymentDropdownPos(null);deletePayment(payment)}}><Trash2 size={14}/> Delete</button></div>,document.body)}</div>;
            }}
          /></>}
        </article>
      );
    })()}
    {tab==='school'&&(()=>{
      const selSchool = schoolPayment.school.trim();
      const schoolInvoices = invoices.filter(inv => inv.customer === selSchool&&inFinancialYear(inv.invoiceDate,invoiceFilterYear));
      const schoolPendingInvs = schoolInvoices.filter(inv => (inv.totalAmount - paidFor(inv.invoiceNo)) > 0);
      const schoolBilled = schoolInvoices.reduce((sum, inv) => sum + inv.totalAmount, 0);
      const schoolColls = schoolReceipts.filter(receipt=>receipt.school===selSchool);
      const schoolCollTotal = schoolColls.reduce((sum,receipt)=>sum+receipt.amount,0);
      const schoolPending = schoolInvoices.reduce(
        (sum, inv) => sum + Math.max(0, inv.totalAmount - paidFor(inv.invoiceNo)),
        0
      );
      const schoolDiscounted = payments.filter(payment => inFinancialYear(payment.date,invoiceFilterYear)&&payment.mode!=='Return credit' && schoolInvoices.some(invoice => invoice.invoiceNo === payment.invoiceNo)).reduce((sum, payment) => sum + Number(payment.discount || 0), 0);
      const allSchoolDiscounted = payments.filter(payment => inFinancialYear(payment.date,invoiceFilterYear)&&payment.mode!=='Return credit' && invoices.some(invoice => invoice.invoiceNo === payment.invoiceNo && schools.some(school => school.name === invoice.customer))).reduce((sum, payment) => sum + Number(payment.discount || 0), 0);
      const schoolBillDiscount=schoolInvoices.filter(invoice=>invoice.totalAmount>0).reduce((sum,invoice)=>sum+(invoice.discount||0),0);
      const allSchoolBillDiscount=invoices.filter(invoice=>invoice.totalAmount>0&&inFinancialYear(invoice.invoiceDate,invoiceFilterYear)&&schools.some(school=>school.name===invoice.customer)).reduce((sum,invoice)=>sum+(invoice.discount||0),0);
      const schoolAdvance = availableSchoolAdvances(selSchool,schoolCollections,payments,today()).reduce((sum,row)=>sum+row.available,0);
      const allSchoolAdvance = Array.from(schoolNamesSet).reduce((sum,name)=>sum+availableSchoolAdvances(name,schoolCollections,payments,today()).reduce((s,row)=>s+row.available,0),0);

      return (
        <>
          <Stats onSelect={title=>{if(title==='Discounted')setShowDiscounts(true);else if(title==='Pending Due'||title==='Balance Due'){setInvoiceFilterSchool(selSchool||'All');setInvoiceFilterStatus('Outstanding');setTab('invoices');}}} className="discount-summary-metrics" values={selSchool ? [
            ['Total Collected', money(schoolCollTotal), `${schoolColls.filter(receipt=>receipt.amount>0).length} receipt${schoolColls.filter(receipt=>receipt.amount>0).length===1?'':'s'} · ${selSchool}`],
            ['Advance Credit', money(schoolAdvance), schoolAdvance > 0 ? 'available credit' : 'no advance balance'],
            ['Discounted', money(schoolDiscounted+schoolBillDiscount), 'discounts / waivers'],
            ['Pending Due', money(schoolPending), schoolPending > 0 ? 'outstanding due' : 'fully cleared'],
            ['Total Invoiced', money(schoolBilled), `${schoolInvoices.length} invoice${schoolInvoices.length === 1 ? '' : 's'}`]
          ] : [
            ['Receipts', String(schoolReceipts.filter(receipt=>receipt.amount>0).length), 'all school collections'],
            ['Total Collected', money(schoolTotal), 'across all schools'],
            ['Discounted', money(allSchoolDiscounted+allSchoolBillDiscount), 'across all schools'],
            ['Advance Credit', money(allSchoolAdvance), 'available across schools'],
            ['Schools', String(schools.length), 'registered institutions']
          ]}/>

          <div className="filterbar school-collection-filters">{yearFilter}<label>School<select value={collectionSchool} onChange={e=>{setCollectionSchool(e.target.value);setSchoolPayment(current=>({...current,school:e.target.value}));}}><option value="">All schools</option>{schools.map(school=><option key={school.id}>{school.name}</option>)}</select></label><label>From date<input type="date" value={collectionFrom} max={collectionTo||undefined} onChange={e=>setCollectionFrom(e.target.value)}/></label><label>To date<input type="date" value={collectionTo} min={collectionFrom||undefined} onChange={e=>setCollectionTo(e.target.value)}/></label><label>Mode<select value={collectionMode} onChange={e=>setCollectionMode(e.target.value)}><option value="">All modes</option>{Array.from(new Set(schoolReceipts.map(row=>row.mode))).map(mode=><option key={mode}>{mode}</option>)}</select></label><button className="outline" onClick={()=>{setCollectionSchool('');setCollectionFrom('');setCollectionTo('');setCollectionMode('');setSchoolPayment(current=>({...current,school:''}));}}>Clear Filters</button><button className="primary" onClick={()=>{setCollectionDiscountEnabled(false);setSchoolPayment(f=>({...f,settlementDiscount:0}));setShowSchoolPayment(true);}}><Plus size={15}/> Record School Payment / Advance</button></div>
          {showSchoolPayment&&<div className="stock-modal-overlay commerce-modal"><article className="card measurement-form entry-modal" role="dialog" aria-modal="true" aria-label="Record School Payment / Advance">
            <div className="form-title">
              <div>
                <h2>Record School Payment / Advance</h2>
                <p>Record invoice payment collections (settles invoices) or advance deposits received from schools.</p>
              </div>
            </div>
            <div className="form-grid">
              <label>
                School
                <select
                  value={schoolPayment.school}
                  onChange={e => {
                    const s = e.target.value;
                    const due = invoices
                      .filter(inv => inv.customer === s)
                      .reduce((sum, inv) => sum + Math.max(0, inv.totalAmount - paidFor(inv.invoiceNo)), 0);
                    setSchoolPayment(f => ({ ...f, school: s, amount: due, settlementDiscount: 0 }));
                    setSelectedInvoiceNo('all');
                  }}
                >
                  <option value="">Select school</option>
                  {schoolOptions}
                </select>
              </label>

              <label>
                Payment / Collection Type
                <select
                  value={collectionType}
                  onChange={e => {
                    const t = e.target.value as 'invoice' | 'advance';
                    setCollectionDiscountEnabled(false);setSchoolPayment(f=>({...f,settlementDiscount:0}));setCollectionType(t);
                    if (t === 'advance') {
                      setSchoolPayment(f => ({ ...f, remarks: f.remarks || 'Advance deposit for uniform order' }));
                    }
                  }}
                >
                  <option value="invoice">Invoice Settlement (Pay Invoices)</option>
                  <option value="advance">School Advance (Pre-delivery Deposit)</option>
                </select>
              </label>

              {collectionType === 'invoice' && (
                <label className="wide">
                  Target Invoice
                  <select
                    value={selectedInvoiceNo}
                    onChange={e => {
                      const invNo = e.target.value;
                      setSelectedInvoiceNo(invNo);
                      if (invNo && invNo !== 'all') {
                        const inv = invoices.find(i => i.invoiceNo === invNo);
                        if (inv) {
                          const bal = Math.max(0, inv.totalAmount - paidFor(inv.invoiceNo));
                          setSchoolPayment(f => ({ ...f, amount: bal, settlementDiscount: 0, remarks: `Payment for ${inv.invoiceNo}` }));
                        }
                      } else {
                        setSchoolPayment(f => ({ ...f, amount: schoolPending, settlementDiscount: 0, remarks: '' }));
                      }
                    }}
                  >
                    <option value="all">Auto-allocate across oldest pending invoices (Total Due: {money(schoolPending)})</option>
                    {schoolPendingInvs.map(inv => {
                      const bal = Math.max(0, inv.totalAmount - paidFor(inv.invoiceNo));
                      return (
                        <option key={inv.invoiceNo} value={inv.invoiceNo}>
                          {inv.invoiceNo} · {inv.product} · Balance Due: {money(bal)} (Total: {money(inv.totalAmount)})
                        </option>
                      );
                    })}
                  </select>
                </label>
              )}

              <label>
                Receipt No
                <input
                  value={schoolPayment.receiptNo}
                  placeholder={`e.g. COL-${String(schoolCollections.length + 1).padStart(3, '0')}`}
                  onChange={e => setSchoolPayment({ ...schoolPayment, receiptNo: e.target.value })}
                />
              </label>
              <label>
                Date
                <input
                  type="date"
                  value={schoolPayment.date}
                  onChange={e => setSchoolPayment({ ...schoolPayment, date: e.target.value })}
                />
              </label>
              <label>
                Amount (₹)
                <input
                  type="number"
                  min="0"
                  value={schoolPayment.amount}
                  onChange={e => setSchoolPayment({ ...schoolPayment, amount: Number(e.target.value) })}
                />
              </label>
              {collectionType === 'invoice' && (
                <label>
                  <span className="explicit-discount-toggle"><input type="checkbox" checked={collectionDiscountEnabled} onChange={e=>{setCollectionDiscountEnabled(e.target.checked);setSchoolPayment(f=>({...f,settlementDiscount:0}));}}/> Apply agreed discount / waiver</span>
                  <input
                    type="number"
                    min="0"
                    disabled={!collectionDiscountEnabled} value={collectionDiscountEnabled?schoolPayment.settlementDiscount||'':''}
                    placeholder="e.g. 2000"
                    onChange={e => {
                      const targetBalance = selectedInvoiceNo !== 'all'
                        ? (() => {
                            const inv = invoices.find(i => i.invoiceNo === selectedInvoiceNo);
                            return inv ? Math.max(0, inv.totalAmount - paidFor(inv.invoiceNo)) : 0;
                          })()
                        : schoolPending;
                      const settlementDiscount = Math.min(targetBalance, Math.max(0, Number(e.target.value)));
                      setSchoolPayment(f => ({
                        ...f,
                        settlementDiscount
                      }));
                    }}
                  />
                </label>
              )}
              <label>
                Payment Mode
                <select
                  value={schoolPayment.paymentMode}
                  onChange={e => setSchoolPayment({ ...schoolPayment, paymentMode: e.target.value })}
                >
                  <option>Cash</option>
                  <option>UPI</option>
                  <option>Bank</option>
                  <option>Cheque</option>
                </select>
              </label>
              <label className="wide">
                Remarks
                <input
                  value={schoolPayment.remarks}
                  placeholder={collectionType === 'advance' ? 'e.g. Opening season advance' : 'e.g. Bank transfer ref / payment note'}
                  onChange={e => setSchoolPayment({ ...schoolPayment, remarks: e.target.value })}
                />
              </label>
              {collectionType==='invoice'&&<div className="payment-entry-breakdown"><span>Current pending <b>{money(selectedInvoiceNo!=='all'?Math.max(0,(invoices.find(i=>i.invoiceNo===selectedInvoiceNo)?.totalAmount||0)-paidFor(selectedInvoiceNo)):schoolPending)}</b></span><span>Paying now <b>{money(schoolPayment.amount)}</b></span><span>Discount now <b>{money(collectionDiscountEnabled?schoolPayment.settlementDiscount:0)}</b></span><span>Remaining after payment <b>{money(Math.max(0,(selectedInvoiceNo!=='all'?Math.max(0,(invoices.find(i=>i.invoiceNo===selectedInvoiceNo)?.totalAmount||0)-paidFor(selectedInvoiceNo)):schoolPending)-schoolPayment.amount-(collectionDiscountEnabled?schoolPayment.settlementDiscount:0)))}</b></span></div>}
            </div>
            <div className="form-actions">
              <button className="primary" onClick={addSchoolCollection}>
                <Plus size={16}/> Record Collection Receipt
              </button>
            </div>
          <div className="form-actions">{message&&<p role="status">{message}</p>}<button className="outline" onClick={()=>setShowSchoolPayment(false)}>Close</button></div></article></div>}

          <Table
            paged sortable
            title="School collection history"
            copy="School invoice payments and collection receipts, including advances and refunds."
            headers={['RECEIPT', 'DATE', 'SCHOOL', 'BILLED', 'PAID THIS TIME', 'BALANCE AFTER PAYMENT', 'REMARKS']}
            rows={schoolRows.filter(row=>(!collectionSchool||row[2]===collectionSchool)&&(!collectionFrom||row[1]>=collectionFrom)&&(!collectionTo||row[1]<=collectionTo)&&(!collectionMode||allSchoolHistoryReceipts.some(receipt=>receipt.number===row[0]&&receipt.date===row[1]&&receipt.school===row[2]&&receipt.mode===collectionMode)))}
            actions={row => {
              return (
                <div className="dropdown-action-cell">
                  <button
                    type="button"
                    className="outline mini-action dropdown-trigger"
                    onClick={e => {
                      e.stopPropagation();
                      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                      setSchoolCollectionMenu(cur => cur?.number === row[0] && cur?.date === row[1] && cur?.school === row[2] ? null : { number: row[0], date: row[1], school: row[2], top: rect.bottom + 4, left: Math.max(8, rect.right - 175) });
                    }}
                  >
                    Actions <span className="dropdown-arrow" />
                  </button>
                </div>
              );
            }}
          />
          {schoolCollectionMenu && (() => {
            const receipt = allSchoolHistoryReceipts.find(r => r.number === schoolCollectionMenu.number && r.date === schoolCollectionMenu.date && r.school === schoolCollectionMenu.school);
            if (!receipt) return null;
            const linkedPayments = receipt.payment ? [receipt.payment] : unitPayments.filter(p => p.reference === receipt.number && p.customer === receipt.school && p.date === receipt.date);
            const resolvedPayment: InvoicePayment = receipt.payment || {
              createdAt: receipt.date,
              id: receipt.number,
              date: receipt.date,
              invoiceNo: linkedPayments.map(p => p.invoiceNo).filter(Boolean).join(', ') || receipt.number,
              customer: receipt.school,
              mode: receipt.mode || 'Cash',
              amount: receipt.amount,
              discount: linkedPayments.reduce((s, p) => s + (p.discount || 0), 0),
              reference: receipt.number,
              remarks: receipt.remarks || '',
            };
            return createPortal(
              <div className="dropdown-menu material-item-action-menu" role="menu" style={{ position: 'fixed', top: schoolCollectionMenu.top, left: schoolCollectionMenu.left, zIndex: 18000 }} onClick={e => e.stopPropagation()}>
                <button type="button" role="menuitem" className="dropdown-item" onClick={() => { setSchoolCollectionMenu(null); setPaymentPreview(resolvedPayment); }}>
                  <Printer size={14} /> View / Print Receipt
                </button>
                <button type="button" role="menuitem" className="dropdown-item" onClick={() => { setSchoolCollectionMenu(null); setSmsPayment(resolvedPayment); }}>
                  <MessageCircle size={14} /> Send SMS
                </button>
                {!receipt.payment && (
                  <button type="button" role="menuitem" className="dropdown-item danger" onClick={() => { const num = receipt.number; setSchoolCollectionMenu(null); deleteSchoolCollection(num); }}>
                    <Trash2 size={14} /> Delete
                  </button>
                )}
              </div>,
              document.body
            );
          })()}
        </>
      );
    })()}
    {showDiscounts&&<div className="stock-modal-overlay commerce-modal"><article className="card measurement-form entry-modal" role="dialog" aria-modal="true" aria-label="Discount details"><div className="form-title"><div><h2>Discounts — {invoiceFilterYear}</h2><p>Bill discounts and agreed payment waivers, with the recipient shown separately.</p></div><button className="outline" onClick={()=>setShowDiscounts(false)}>Close</button></div><Table paged sortable title="Discount recipients" copy="Payment waivers exclude return credits." headers={['DATE','SCHOOL / CUSTOMER','INVOICE','RECEIPT','TYPE','DISCOUNT']} rows={[...invoices.filter(invoice=>inFinancialYear(invoice.invoiceDate,invoiceFilterYear)&&invoice.totalAmount>0&&(invoice.discount||0)>0&&(!collectionSchool||invoice.customer===collectionSchool)&&schools.some(school=>school.name===invoice.customer)).map(invoice=>[invoice.invoiceDate,invoice.customer,invoice.invoiceNo,'—','Bill discount',money(invoice.discount||0)]),...payments.filter(payment=>inFinancialYear(payment.date,invoiceFilterYear)&&payment.mode!=='Return credit'&&(payment.discount||0)>0&&(!collectionSchool||payment.customer===collectionSchool)&&schools.some(school=>school.name===payment.customer)).map(payment=>[payment.date,payment.customer,payment.invoiceNo,paymentReceiptNumber(payment),'Settlement waiver',money(payment.discount||0)])]}/></article></div>}
    {historyInvoice&&<div className="stock-modal-overlay commerce-modal"><article className="card measurement-form entry-modal" role="dialog" aria-modal="true" aria-label="Invoice payment history"><div className="form-title"><h2>Payments — {historyInvoice.customer} · {historyInvoice.invoiceNo}</h2><button className="outline" onClick={()=>setHistoryInvoice(null)}>Close</button></div><Stats values={[["Billed",money(historyInvoice.totalAmount),"invoice amount"],["Total paid",money(payments.filter(p=>p.invoiceNo===historyInvoice.invoiceNo).reduce((sum,p)=>sum+p.amount,0)),"cash / bank received"],["Discounted",money(payments.filter(p=>p.invoiceNo===historyInvoice.invoiceNo).reduce((sum,p)=>sum+(p.discount||0),0)),"explicit settlements"],["Current pending",money(Math.max(0,historyInvoice.totalAmount-paidFor(historyInvoice.invoiceNo))),"latest balance"]]}/><Table paged sortable title="Receipt history" copy="Each balance is the amount remaining immediately after that receipt. Later receipts do not change earlier balances." headers={['RECEIPT','DATE','PAID THIS TIME','DISCOUNT THIS TIME','BALANCE AFTER PAYMENT','STATUS']} rows={paymentBalanceHistory(historyInvoice,payments).map(entry=>[paymentReceiptNumber(entry.payment),entry.payment.date,money(entry.payment.amount),money(entry.payment.discount||0),money(entry.balanceAfter),entry.balanceAfter>0?'Partial':'Paid'])} actions={row=>{const payment=payments.find(p=>p.invoiceNo===historyInvoice.invoiceNo&&paymentReceiptNumber(p)===row[0]);return payment?<div className="table-actions"><button className="outline mini-action" onClick={()=>setPaymentPreview(payment)}>Print</button><button className="outline mini-action" onClick={()=>setSmsPayment(payment)}>Send SMS</button></div>:null;}}/></article></div>}
    {correction&&<div className="stock-modal-overlay commerce-modal"><article className="card measurement-form entry-modal" role="dialog" aria-modal="true" aria-label="Correct payment"><h2>Correct payment / discount</h2><p>{paymentReceiptNumber(correction)} — {correction.invoiceNo}. Enter the actual amount received. No correction is inferred automatically.</p><div className="form-grid"><label>Actual paid amount<input type="number" min="0" step="0.01" value={correctionAmount} onChange={e=>setCorrectionAmount(Number(e.target.value))}/></label><label>Correct discount (0 if none)<input type="number" min="0" step="0.01" value={correctionDiscount} onChange={e=>setCorrectionDiscount(Number(e.target.value))}/></label><label>Reason<input value={correctionReason} onChange={e=>setCorrectionReason(e.target.value)} placeholder="Explain what was incorrect"/></label></div>{message&&<p role="status">{message}</p>}<div className="form-actions"><button className="outline" onClick={()=>setCorrection(null)}>Cancel</button><button className="primary" disabled={!correctionReason.trim()} onClick={()=>{
      if(correction.advanceAmount){setMessage('This receipt includes an advance application and must retain its original amounts.');return;}
      const invoice=invoices.find(row=>row.invoiceNo===correction.invoiceNo);if(!invoice)return;
      if(commerce?.ledger.some(sale=>sale.invoice.invoiceNo===invoice.invoiceNo&&sale.returnDate)){setMessage('A returned invoice must retain its payment/refund history.');return;}
      const others=payments.filter(row=>row.invoiceNo===invoice.invoiceNo&&row.id!==correction.id).reduce((sum,row)=>sum+row.amount+(row.discount||0),0);
      try{validatePaymentEntry(correctionAmount,correctionDiscount,Math.max(0,invoice.totalAmount-others));}catch(error){setMessage((error as Error).message);return;}
      const linked=payments.filter(row=>row.reference===correction.reference&&row.customer===correction.customer&&row.date===correction.date);
      setPayments(current=>current.map(row=>row.id===correction.id?{...row,amount:correctionAmount,discount:correctionDiscount,discountCorrections:[...(row.discountCorrections||[]),{previous:row.discount||0,next:correctionDiscount,previousAmount:row.amount,nextAmount:correctionAmount,at:new Date().toISOString(),reason:correctionReason.trim()}]}:row));
      setSchoolCollections(current=>current.map(row=>row[0]===correction.reference&&row[2]===correction.customer&&row[1]===correction.date?[...row.slice(0,4),money(linked.reduce((sum,p)=>sum+(p.id===correction.id?correctionAmount:p.amount),0)),`Corrected receipt: ${correctionReason.trim()}`]:row));
      const settled=others+correctionAmount+correctionDiscount;setInvoices(current=>current.map(row=>row.invoiceNo===invoice.invoiceNo?{...row,status:settled>=row.totalAmount?'Paid':settled>0?'Partially Paid':'Pending'}:row));
      setCorrection(null);setMessage('Payment corrected. Original amounts and the reason are retained in its correction history.');
    }}>Save Correction</button></div></article></div>}
    {smsPayment&&<div className="stock-modal-overlay invoice-result-overlay"><article className="card measurement-form entry-modal invoice-result-dialog" role="dialog" aria-modal="true" aria-label="Send payment SMS"><h2>Payment receipt</h2><p>{paymentReceiptNumber(smsPayment)} — {smsPayment.customer}</p><div className="invoice-result-actions"><PaymentSmsAction payment={smsPayment} invoice={invoices.find(invoice=>invoice.invoiceNo===smsPayment.invoiceNo)} companyName={company.name}/><button className="outline" onClick={()=>setPaymentPreview(smsPayment)}>View / Print</button><button className="primary" onClick={()=>setSmsPayment(null)}>Close</button></div></article></div>}
    {smsInvoice&&<div className="stock-modal-overlay invoice-result-overlay"><article className="card measurement-form entry-modal invoice-result-dialog" role="dialog" aria-modal="true" aria-label="Send invoice SMS"><h2>Send invoice SMS</h2><p>{smsInvoice.invoiceNo} — {smsInvoice.customer}</p><div className="invoice-result-actions"><GarmentInvoiceSmsButton invoice={smsInvoice} companyName={company.name}/><button className="outline" onClick={()=>setPreviewInvoice(smsInvoice)}>View / Print</button><button className="primary" onClick={()=>setSmsInvoice(null)}>Close</button></div></article></div>}
    {previewInvoice&&<PrintPreview doc={<InvoiceDocument invoice={previewInvoice} company={company} sales={schoolSales}/>} onClose={()=>setPreviewInvoice(null)} extra={<><GarmentInvoiceSmsButton invoice={previewInvoice} companyName={company.name}/><button className="primary" style={{background:'#16a34a',borderColor:'#15803d',display:'flex',alignItems:'center',gap:6,fontWeight:700}} onClick={()=>openWhatsApp({phone:previewInvoice.customerPhone,message:formatInvoiceWhatsAppMessage(previewInvoice,company)})}><MessageCircle size={14}/> Send on WhatsApp</button></>}/>} {viewInvoice&&<PrintPreview doc={<InvoiceDocument invoice={viewInvoice} company={company} sales={schoolSales}/>} onClose={()=>setViewInvoice(null)} extra={<><GarmentInvoiceSmsButton invoice={viewInvoice} companyName={company.name}/><button className="primary" style={{background:'#16a34a',borderColor:'#15803d',display:'flex',alignItems:'center',gap:6,fontWeight:700}} onClick={()=>openWhatsApp({phone:viewInvoice.customerPhone,message:formatInvoiceWhatsAppMessage(viewInvoice,company)})}><MessageCircle size={14}/> Send on WhatsApp</button><button className="outline" onClick={()=>editInvoice(viewInvoice)}><Pencil size={14}/> Edit</button></>}/>} {paymentPreview&&<PrintPreview doc={<PaymentDocument payments={payments} payment={paymentPreview} invoice={invoices.find(invoice=>invoice.invoiceNo===paymentPreview.invoiceNo)} company={company}/>} onClose={()=>setPaymentPreview(null)} extra={<><PaymentSmsAction payment={paymentPreview} invoice={invoices.find(i=>i.invoiceNo===paymentPreview.invoiceNo)} companyName={company.name}/><button className="primary" style={{background:'#16a34a',borderColor:'#15803d',display:'flex',alignItems:'center',gap:6,fontWeight:700}} onClick={()=>{const inv=invoices.find(item=>item.invoiceNo===paymentPreview.invoiceNo);openWhatsApp({phone:inv?.customerPhone,message:formatPaymentReceiptWhatsAppMessage(paymentPreview,inv,company)})}}><MessageCircle size={14}/> Send Receipt on WhatsApp</button></>}/>}
    {collectionAlert&&<div className="stock-modal-overlay collection-validation-overlay" onClick={()=>setCollectionAlert(null)}><article className="card measurement-form entry-modal" onClick={e=>e.stopPropagation()}><div className="form-title"><div><h2>Missing required fields</h2><p>Please fill the following to add this collection.</p></div><button className="outline" onClick={()=>setCollectionAlert(null)}>Close</button></div><div className="alert-list">{collectionAlert.map(field=><div key={field}><AlertTriangle size={15}/><span>{field} is required</span></div>)}</div><div className="form-actions"><button className="primary" onClick={()=>setCollectionAlert(null)}>OK</button></div></article></div>}</section>;
}
