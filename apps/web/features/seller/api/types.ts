export interface Store {
  id: string;
  name: string;
  slug: string;
  status: string;
  role: { id: string; name: string } | null;
}

export interface Category {
  id: string;
  name: string;
  isDefault: boolean;
}

export interface ProductUnit {
  id: string;
  name: string;
  conversionRate: number;
  isBase: boolean;
  price: string;
  barcode: string | null;
}

export interface Product {
  id: string;
  name: string;
  status: string;
  isPublished: boolean;
  category: Category;
  variants: {
    id: string;
    name: string;
    sku: string;
    costPrice: string;
    status: string;
    inventory: number;
    units: ProductUnit[];
  }[];
}

export type PaymentType =
  'cash' | 'bank_transfer' | 'card' | 'e_wallet' | 'cod' | 'other';

export interface PaymentMethod {
  id: string;
  name: string;
  type: PaymentType;
  isActive?: boolean;
}

export interface PosQuote {
  subtotal: string;
  discountAmount: string;
  totalAmount: string;
  currencyCode: string;
}

export interface Order {
  id: string;
  code: string;
  totalAmount: string;
  channel: 'online' | 'pos' | 'manual';
  paymentStatus: PaymentStatus;
  status: 'pending' | 'confirmed' | 'processing' | 'completed' | 'cancelled';
  createdAt: string;
}

export interface OrderDetail extends Order {
  receiverName: string | null;
  receiverPhone: string | null;
  shippingAddress: string | null;
  shippingFee: string;
  note: string | null;
  orderStatusLogs: {
    id: string;
    status: Order['status'];
    note: string | null;
    createdAt: string;
  }[];
  payments: OrderPayment[];
  salesInvoices: SalesInvoice[];
  orderItems: {
    id: string;
    variantId: string;
    baseQuantity: number;
    sku: string;
    productName: string;
    unitName: string;
    quantity: number;
    lineTotal: string;
  }[];
}

export type PaymentStatus = 'unpaid' | 'partial' | 'paid' | 'refunded';

export interface OrderPayment {
  id: string;
  amount: string;
  paidAt: string;
  paymentMethodId: string;
  note: string | null;
}

export interface OrderPaymentSummary {
  paidAmount: string;
  remainingAmount: string | null;
  paymentStatus: PaymentStatus;
  payments: OrderPayment[];
}

export interface SalesInvoice {
  id: string;
  code: string;
  status: 'issued' | 'voided';
  totalAmount: string;
  issuedAt: string;
  sellerName: string;
  sellerAddress: string | null;
  sellerPhone: string | null;
  sellerTaxCode: string | null;
}

export interface OrderPage {
  orders: Order[];
  nextBeforeId: string | null;
}
