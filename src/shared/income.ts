import { cashPaymentAmount } from './schoolAdvances';
import type { MaterialSale } from './materialSales';
import type { Invoice, InvoicePayment } from './types';

export type IncomeEntry = {date:string;type:string;ref:string;party:string;description:string;mode:string;amount:number;garmentUnit?:string};

// A school receipt is the cash source; invoice allocations only settle its bills.
export function cashInvoicePayments(payments:InvoicePayment[], collections:string[][]):InvoicePayment[] {
  const normalize=(value:string)=>String(value||'').trim().toLowerCase();
  const receiptKey=(ref:string,party:string,date:string)=>JSON.stringify([normalize(ref),normalize(party),date]);
  const receipts=new Set(collections.filter(row=>row[0]?.trim()).map(row=>receiptKey(row[0],row[2],row[1])));
  return payments.map(payment=>({...payment,amount:cashPaymentAmount(payment)})).filter(payment=>
    (Number(payment.amount)>0 || (payment.refund===true&&Number(payment.amount)<0)) && normalize(payment.mode)!=='advance adjustment' &&
    !receipts.has(receiptKey(payment.reference,payment.customer,payment.date))
  );
}

export function buildIncomeEntries(invoices:Invoice[], payments:InvoicePayment[], collections:string[][],customerAdvances:string[][]=[],materialSales:MaterialSale[]=[]):IncomeEntry[] {
  const invoiceEntries=cashInvoicePayments(payments,[...collections,...customerAdvances]).map(payment=>{
    const inv=invoices.find(invoice=>invoice.invoiceNo===payment.invoiceNo);
    return {
      date:payment.date,type:'Invoice Payment',ref:payment.invoiceNo,party:payment.customer,
      description:inv?.product||'Invoice payment',
      mode:payment.mode,amount:Number(payment.amount),garmentUnit:inv?.garmentUnit||''
    };
  });
  const schoolEntries=collections.map(row=>({
    date:row[1],type:'School Collection',ref:row[0],party:row[2],
    description:row[5]&&row[5]!=='-'?row[5]:'School collection',mode:row[3],
    amount:Number((String(row[4]||'').match(/\d[\d,]*(?:\.\d+)?/)?.[0]||'0').replace(/,/g,''))
  })).filter(row=>row.amount>0);
  const customerEntries=customerAdvances.map(row=>({date:row[1],type:'Customer Advance',ref:row[0],party:row[2],description:row[5]||'Customer advance deposit',mode:row[3],amount:Number(row[4])})).filter(row=>row.amount>0);
  const materialSaleEntries=materialSales.flatMap(sale=>sale.payments.filter(p=>Number(p.amount)>0).map(p=>({
    date:p.date,type:'Material Sale',ref:sale.number,party:sale.customer,
    description:`${sale.item} / ${sale.subcategory} (${sale.quantity} ${sale.unit})${p.remarks?` · ${p.remarks}`:''}`,
    mode:p.mode,amount:Number(p.amount),garmentUnit:sale.garmentUnit||''
  })));
  return [...invoiceEntries,...schoolEntries,...customerEntries,...materialSaleEntries];
}
