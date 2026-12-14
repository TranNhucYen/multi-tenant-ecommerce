import { sellerLabels as labels } from '../constants/labels';

export class SellerApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

function errorMessage(status: number, path: string) {
  if (status === 401 && path === '/auth/login') return labels.invalidLogin;
  if (status === 401 || status === 403) return labels.noAccess;
  if (status === 404) return labels.notFound;
  if (status === 409) return labels.conflict;
  if (status >= 500) return labels.unavailable;
  return labels.invalid;
}

export async function sellerApi<T>(
  path: string,
  method = 'GET',
  data?: unknown,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/seller${path}`, {
      method,
      headers:
        data === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: data === undefined ? undefined : JSON.stringify(data),
    });
  } catch {
    throw new SellerApiError(0, labels.unavailable);
  }

  if (!response.ok) {
    if (response.status === 401 && !path.startsWith('/auth/')) {
      window.location.replace('/seller/login');
    }
    throw new SellerApiError(
      response.status,
      errorMessage(response.status, path),
    );
  }

  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export function storePath(storeId: string, section = '') {
  return `/stores/${storeId}${section}`;
}

export function storePage(storeId: string, section: string) {
  return `/seller/${storeId}/${section}`;
}

export function money(value: string) {
  const negative = value.startsWith('-');
  const [whole, fractional] = (negative ? value.slice(1) : value).split('.');
  return (
    (negative ? '-' : '') +
    new Intl.NumberFormat('vi-VN').format(BigInt(whole!)) +
    (fractional ? `,${fractional}` : '')
  );
}
