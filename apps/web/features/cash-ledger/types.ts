import type { cashLedgerLabels } from './labels';

export type CashType = keyof typeof cashLedgerLabels.types;

export interface CashBalance {
  paymentMethodId: string;
  name: string;
  isActive: boolean;
  receipts: string;
  payments: string;
  balance: string;
}

export interface CashCategory {
  id: string;
  name: string;
}

export interface CashEntry {
  id: string;
  paymentMethodId: string;
  categoryId: string | null;
  referenceType:
    | 'order_payment'
    | 'purchase_invoice'
    | 'sales_return'
    | 'purchase_return'
    | null;
  referenceId: string | null;
  type: CashType;
  amount: string;
  note: string | null;
  occurredAt: string;
}

export interface CashLedgerPage {
  entries: CashEntry[];
  nextBeforeId: string | null;
}
