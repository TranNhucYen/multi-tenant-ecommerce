export interface SalesReturn {
  id: string;
  code: string;
  reason: string | null;
  status: 'draft' | 'completed' | 'cancelled';
  createdAt: string;
  refundAmount: string;
  refundedAmount: string;
  remainingRefundAmount: string;
  items: {
    id: string;
    orderItemId: string;
    quantity: number;
    restock: boolean;
  }[];
}

export interface SalesReturnDetail extends SalesReturn {
  refunds: {
    id: string;
    paymentMethodId: string;
    amount: string;
    note: string | null;
    occurredAt: string;
  }[];
}
