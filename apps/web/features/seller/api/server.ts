import { cookies } from 'next/headers';

export const sessionCookie = 'seller_access_token';

export async function sellerToken() {
  return (await cookies()).get(sessionCookie)?.value;
}

export function backendRequest(
  path: string,
  init?: RequestInit,
  token?: string,
) {
  const baseUrl = process.env.API_BASE_URL ?? 'http://localhost:3000';
  const headers = new Headers(init?.headers);
  if (token) headers.set('Authorization', `Bearer ${token}`);

  return fetch(`${baseUrl.replace(/\/$/, '')}${path}`, {
    ...init,
    headers,
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
  });
}
