export type MaterialSalePayment = {
  id: string;
  date: string;
  amount: number;
  mode: 'Cash' | 'UPI' | 'Bank' | string;
  remarks?: string;
  proofFile?: string;
  proofFileName?: string;
};

export type MaterialSale = {
  id: string;
  number: string;
  stockOutId: string;
  date: string;
  customer: string;
  customerPhone?: string;
  customerAddress?: string;
  item: string;
  subcategory: string;
  unit: string;
  quantity: number;
  rate: number;
  gstPercent: number;
  subtotal: number;
  gstAmount: number;
  total: number;
  garmentUnit?: string;
  remarks: string;
  payments: MaterialSalePayment[];
};

export const materialSalePaid = (sale: MaterialSale) =>
  Math.round(sale.payments.reduce((sum, row) => sum + Number(row.amount || 0), 0) * 100) / 100;

export const materialSalePending = (sale: MaterialSale) =>
  Math.max(0, Math.round((sale.total - materialSalePaid(sale)) * 100) / 100);

export const nextMaterialSaleNumber = (sales: MaterialSale[]) => {
  const max = sales.reduce((m, row) => {
    const match = /^MSAL-(\d+)$/.exec(row.number || '');
    return match ? Math.max(m, Number(match[1])) : m;
  }, 0);
  return `MSAL-${String(max + 1).padStart(6, '0')}`;
};

export function addMaterialSalePayment(
  sale: MaterialSale,
  payment: MaterialSalePayment
): MaterialSale {
  if (sale.payments.some(row => row.id === payment.id)) return sale;
  const pending = materialSalePending(sale);
  if (!Number.isFinite(payment.amount) || payment.amount <= 0 || payment.amount > pending + 0.001) {
    throw new Error('Payment must be positive and cannot exceed the pending balance.');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(payment.date)) {
    throw new Error('Select a valid payment date.');
  }
  return {
    ...sale,
    payments: [...sale.payments, { ...payment, amount: Math.round(payment.amount * 100) / 100 }],
  };
}
