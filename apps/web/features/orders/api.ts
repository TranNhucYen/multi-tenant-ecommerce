import { SellerApiError } from '@/features/seller/api/client';

export const idPattern = '[1-9][0-9]*';
export const moneyPattern = '(?:0|[1-9][0-9]{0,12})(?:[.][0-9]{1,2})?';

export type OrderLineInput = { variantUnitId: string; quantity: number };

export function readField(data: FormData, name: string) {
  return String(data.get(name) ?? '').trim();
}

export function promotionCodes(value: string) {
  return [
    ...new Set(
      value
        .split(',')
        .map((code) => code.trim().toUpperCase())
        .filter(Boolean),
    ),
  ];
}

export function minorAmount(value: string) {
  if (!new RegExp(`^${moneyPattern}$`).test(value)) return undefined;
  const [whole, fractional = ''] = value.split('.');
  return BigInt(whole!) * 100n + BigInt(fractional.padEnd(2, '0'));
}

export function isUncertainWrite(error: unknown) {
  return (
    !(error instanceof SellerApiError) ||
    error.status === 0 ||
    error.status >= 500
  );
}
