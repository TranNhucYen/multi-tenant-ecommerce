import { notFound, redirect } from 'next/navigation';
import { storePage } from '@/features/seller/api/client';
import { CategoriesScreen } from '@/features/categories/components/categories-screen';
import { PaymentsScreen } from '@/features/payment-methods/components/payments-screen';
import { ProductForm } from '@/features/products/components/product-form';
import { ProductsScreen } from '@/features/products/components/products-screen';
import {
  OrderDetails,
  OrdersScreen,
} from '@/features/orders/components/orders-screen';
import { PosScreen } from '@/features/pos/components/pos-screen';

export default async function StorePage({
  params,
}: {
  params: Promise<{ storeId: string; section?: string[] }>;
}) {
  const { storeId, section = [] } = await params;
  const path = section.join('/');
  if (!path) redirect(storePage(storeId, 'products'));
  switch (path) {
    case 'categories':
      return <CategoriesScreen storeId={storeId} />;
    case 'products':
      return <ProductsScreen storeId={storeId} />;
    case 'products/new':
      return <ProductForm storeId={storeId} />;
    case 'settings/payment-methods':
      return <PaymentsScreen storeId={storeId} />;
    case 'pos':
      return (
        <PosScreen
          key={storeId}
          storeId={storeId}
        />
      );
    case 'orders':
      return <OrdersScreen storeId={storeId} />;
    default:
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
      notFound();
  }
}
