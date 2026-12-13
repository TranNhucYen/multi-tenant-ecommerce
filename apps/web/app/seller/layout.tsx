import type { ReactNode } from 'react';
import { SellerProviders } from '@/features/seller/components/seller-providers';

export default function SellerLayout({ children }: { children: ReactNode }) {
  return <SellerProviders>{children}</SellerProviders>;
}
