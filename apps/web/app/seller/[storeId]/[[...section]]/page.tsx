import { notFound, redirect } from 'next/navigation';
import { storePage } from '@/features/seller/api/client';
import { CashCategoriesScreen } from '@/features/cash-ledger/components/cash-categories';
import { CashLedgerScreen } from '@/features/cash-ledger/components/cash-ledger-screen';
import { CategoriesScreen } from '@/features/categories/components/categories-screen';
import {
  InventoryScreen,
  LowStockScreen,
} from '@/features/inventory/components/inventory-screen';
import { StockCheckScreen } from '@/features/inventory/components/stock-check-detail';
import { StockChecksScreen } from '@/features/inventory/components/stock-checks-screen';
import { VariantInventory } from '@/features/inventory/components/variant-inventory';
import { PaymentsScreen } from '@/features/payment-methods/components/payments-screen';
import { ProductForm } from '@/features/products/components/product-form';
import { ProductsScreen } from '@/features/products/components/products-screen';
import { OrderDetails } from '@/features/orders/components/order-details';
import { OrdersScreen } from '@/features/orders/components/orders-screen';
import {
  CustomerCartScreen,
  ManualOrderScreen,
} from '@/features/orders/components/order-entry';
import { PosScreen } from '@/features/pos/components/pos-screen';
import { PromotionDetails } from '@/features/promotions/components/promotion-details';
import { PromotionForm } from '@/features/promotions/components/promotion-form';
import { PromotionsScreen } from '@/features/promotions/components/promotions-screen';
import { PurchaseDocumentForm } from '@/features/purchasing/components/purchase-document-form';
import { PurchaseInvoiceDetail } from '@/features/purchasing/components/purchase-invoices';
import { PurchaseList } from '@/features/purchasing/components/purchase-list';
import { PurchaseOrderDetail } from '@/features/purchasing/components/purchase-order-detail';
import { PurchaseReturnDetail } from '@/features/purchasing/components/purchase-return-detail';
import { SuppliersScreen } from '@/features/purchasing/components/suppliers-screen';
import { ReportsScreen } from '@/features/reports/components/reports-screen';
import { CarriersScreen } from '@/features/shipping/components/carriers-screen';
import { MembersScreen } from '@/features/staff/components/members-screen';
import { RolesScreen } from '@/features/staff/components/roles-screen';
import { DomainsScreen } from '@/features/store-settings/components/domains-screen';
import { SettingsScreen } from '@/features/store-settings/components/settings-screen';
import { SupportScreen } from '@/features/support/components/support-screen';

export default async function StorePage({
  params,
}: {
  params: Promise<{ storeId: string; section?: string[] }>;
}) {
  const { storeId, section = [] } = await params;
  const path = section.join('/');
  if (!path) redirect(storePage(storeId, 'products'));
  switch (path) {
    case 'reports':
      return <ReportsScreen key={storeId} storeId={storeId} />;
    case 'cash-ledger':
      return (
        <CashLedgerScreen
          key={storeId}
          storeId={storeId}
        />
      );
    case 'cash-ledger/categories':
      return (
        <CashCategoriesScreen
          key={storeId}
          storeId={storeId}
        />
      );
    case 'categories':
      return <CategoriesScreen storeId={storeId} />;
    case 'products':
      return <ProductsScreen storeId={storeId} />;
    case 'products/new':
      return <ProductForm storeId={storeId} />;
    case 'settings/payment-methods':
      return <PaymentsScreen storeId={storeId} />;
    case 'settings/staff':
      return <MembersScreen key={storeId} storeId={storeId} />;
    case 'settings/roles':
      return <RolesScreen key={storeId} storeId={storeId} />;
    case 'settings/store':
      return <SettingsScreen key={storeId} storeId={storeId} />;
    case 'settings/domains':
      return <DomainsScreen key={storeId} storeId={storeId} />;
    case 'support':
      return <SupportScreen key={storeId} storeId={storeId} />;
    case 'settings/shipping-carriers':
      return <CarriersScreen storeId={storeId} />;
    case 'pos':
      return (
        <PosScreen
          key={storeId}
          storeId={storeId}
        />
      );
    case 'orders':
      return <OrdersScreen storeId={storeId} />;
    case 'orders/new':
      return (
        <ManualOrderScreen
          key={storeId}
          storeId={storeId}
        />
      );
    case 'orders/cart':
      return (
        <CustomerCartScreen
          key={storeId}
          storeId={storeId}
        />
      );
    case 'promotions':
      return <PromotionsScreen storeId={storeId} />;
    case 'promotions/new':
      return <PromotionForm storeId={storeId} />;
    case 'inventory':
      return <InventoryScreen storeId={storeId} />;
    case 'inventory/low-stock':
      return (
        <LowStockScreen
          key={storeId}
          storeId={storeId}
        />
      );
    case 'stock-checks':
      return (
        <StockChecksScreen
          key={storeId}
          storeId={storeId}
        />
      );
    case 'suppliers':
      return (
        <SuppliersScreen
          key={storeId}
          storeId={storeId}
        />
      );
    case 'purchase-orders':
    case 'purchase-returns':
      return (
        <PurchaseList
          storeId={storeId}
          kind={path}
        />
      );
    case 'purchase-orders/new':
    case 'purchase-returns/new':
      return (
        <PurchaseDocumentForm
          key={`${storeId}/${path}`}
          storeId={storeId}
          kind={
            path === 'purchase-orders/new'
              ? 'purchase-orders'
              : 'purchase-returns'
          }
        />
      );
    default:
      if (section.length === 2 && /^[1-9]\d*$/.test(section[1]!)) {
        const id = section[1]!;
        const key = `${storeId}/${path}`;
        switch (section[0]) {
          case 'inventory':
            return (
              <VariantInventory
                key={key}
                storeId={storeId}
                variantId={id}
              />
            );
          case 'stock-checks':
            return (
              <StockCheckScreen
                key={key}
                storeId={storeId}
                checkId={id}
              />
            );
          case 'purchase-orders':
            return (
              <PurchaseOrderDetail
                key={key}
                storeId={storeId}
                orderId={id}
              />
            );
          case 'purchase-invoices':
            return (
              <PurchaseInvoiceDetail
                key={key}
                storeId={storeId}
                invoiceId={id}
              />
            );
          case 'purchase-returns':
            return (
              <PurchaseReturnDetail
                key={key}
                storeId={storeId}
                returnId={id}
              />
            );
        }
      }
      if (
        section.length === 2 &&
        section[0] === 'orders' &&
        /^[1-9]\d*$/.test(section[1]!)
      ) {
        return (
          <OrderDetails
            storeId={storeId}
            orderId={section[1]!}
          />
        );
      }
      if (
        section.length === 2 &&
        section[0] === 'promotions' &&
        /^[1-9]\d*$/.test(section[1]!)
      ) {
        return (
          <PromotionDetails
            storeId={storeId}
            promotionId={section[1]!}
          />
        );
      }
      notFound();
  }
}
