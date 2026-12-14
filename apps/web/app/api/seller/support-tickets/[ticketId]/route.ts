import type { NextRequest } from 'next/server';
import { sellerRoute } from '@/features/seller/api/route-handlers';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ ticketId: string }> },
) {
  const { ticketId } = await params;
  if (!/^[1-9]\d*$/.test(ticketId)) return new Response(null, { status: 404 });
  return sellerRoute(`/support-tickets/${ticketId}`)(request);
}
