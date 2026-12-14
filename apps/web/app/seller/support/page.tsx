import { Container } from '@mantine/core';
import { redirect } from 'next/navigation';
import { sellerToken } from '@/features/seller/api/server';
import { SupportScreen } from '@/features/support/components/support-screen';

export default async function SellerSupportPage() {
  if (!(await sellerToken())) redirect('/seller/login');
  return (
    <Container
      component="main"
      size={1100}
      py={{ base: 'lg', sm: 'xl' }}
    >
      <SupportScreen />
    </Container>
  );
}
