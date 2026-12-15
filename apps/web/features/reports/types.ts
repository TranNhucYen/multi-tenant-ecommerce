import type { Order } from '@/features/seller/api/types';
import type { reportLabels } from './labels';

type SalesSummary = {
  orderCount: string;
  revenue: string;
  cost: string;
  grossProfit: string;
};

type CashSummary = { receipts: string; payments: string; net: string };

export type StoreReport = {
  currencyCode: string;
  sales: SalesSummary & {
    channels: (SalesSummary & { channel: Order['channel'] })[];
  };
  cash: CashSummary & {
    categories: (CashSummary & {
      categoryId: string | null;
      category: string | null;
      referenceType: keyof typeof reportLabels.cashSources | null;
    })[];
  };
  payables: {
    outstanding: string;
    invoiceCount: string;
    suppliers: {
      supplierId: string;
      supplier: string;
      invoiceCount: string;
      invoiced: string;
      paid: string;
      outstanding: string;
    }[];
  };
};
