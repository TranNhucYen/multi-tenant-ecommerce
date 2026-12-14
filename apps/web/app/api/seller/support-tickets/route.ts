import { sellerRoute } from '@/features/seller/api/route-handlers';

export const GET = sellerRoute('/support-tickets', ['beforeId', 'status', 'storeId']);
export const POST = sellerRoute('/support-tickets');
