import { redirect } from 'next/navigation';
import { sellerToken } from '@/features/seller/api/server';
import { StoresScreen } from '@/features/seller/components/stores-screen';

export default async function SellerHome() {
  if (!(await sellerToken())) redirect('/seller/login');
  return <StoresScreen />;
}
