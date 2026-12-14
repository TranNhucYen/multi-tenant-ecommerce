import type { purchasingLabels } from './labels';

export interface Supplier {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  taxCode: string | null;
  note: string | null;
}
export interface PurchaseLine {
  id: string;
  variantId: string;
  unitName: string;
  conversionRate: number;
  quantity: number;
  unitCost: string;
}
export interface PurchaseOrder {
  id: string;
  code: string;
  supplier: Pick<Supplier, 'id' | 'name'>;
  status: keyof typeof purchasingLabels.orderStatuses;
  receivingStopped: boolean;
  totalAmount: string;
  note: string | null;
  createdAt: string;
  items: (PurchaseLine & {
    variantName: string;
    sku: string;
    receivedQuantity: number;
    lineTotal: string;
  })[];
}
export interface PurchaseInvoice {
  id: string;
  purchaseOrderId: string;
  code: string;
  supplierInvoiceNo: string | null;
  status: keyof typeof purchasingLabels.invoiceStatuses;
  totalAmount: string;
  paidAmount: string;
  outstandingAmount: string;
  issuedAt: string;
}
export interface PurchaseReturn {
  id: string;
  supplierId: string;
  code: string;
  status: keyof typeof purchasingLabels.returnStatuses;
  reason: string | null;
  totalAmount: string;
  createdAt: string;
}
export interface PurchaseCashEntry {
  id: string;
  paymentMethodId: string;
  amount: string;
  note: string | null;
  occurredAt: string;
}
export interface PurchaseReturnDetail extends PurchaseReturn {
  items: PurchaseLine[];
  refundedAmount: string;
  refunds: PurchaseCashEntry[];
}
