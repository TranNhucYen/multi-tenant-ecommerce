import { cashLedgerLabels as copy } from './labels';
import type { CashEntry } from './types';

type EntrySource = {
  type: keyof typeof copy.sources;
  note: string;
  document?: string;
  originalId?: string;
};

export function cashEntrySource(entry: CashEntry): EntrySource {
  const note = entry.note ?? '';
  if (entry.referenceType === 'order_payment') {
    return {
      type: 'order_payment',
      note: note.replace(
        /^(?:Order payment |COD settlement for shipment \d+ \| )[0-9a-f-]{36} \| /,
        '',
      ),
    };
  }
  if (entry.referenceType === 'sales_return') {
    return {
      type: 'sales_return',
      note: note.replace(/^Sales return refund [0-9a-f-]{36} \| /, ''),
    };
  }
  if (entry.referenceType) {
    const section =
      entry.referenceType === 'purchase_invoice'
        ? 'purchase-invoices'
        : 'purchase-returns';
    return {
      type: entry.referenceType,
      note,
      document: entry.referenceId
        ? `${section}/${entry.referenceId}`
        : undefined,
    };
  }
  const cancellation =
    /^Cancellation refund for order ([1-9]\d*) \([^\r\n]*?\) \| [0-9a-f-]{36} \| [0-9.]+ \| /.exec(
      note,
    );
  if (cancellation) {
    return {
      type: 'cancellation',
      note: note.slice(cancellation[0].length),
      document: `orders/${cancellation[1]}`,
    };
  }
  const reversal = /^Cash reversal for entry ([1-9]\d*) \| /.exec(note);
  if (reversal) {
    return {
      type: 'reversal',
      note: note.slice(reversal[0].length),
      originalId: reversal[1],
    };
  }
  const transfer = /^Cash transfer [0-9a-f-]{36} \| /.exec(note);
  if (transfer)
    return { type: 'transfer', note: note.slice(transfer[0].length) };
  return {
    type: 'manual',
    note: note.replace(/^Manual cash entry [0-9a-f-]{36} \| /, ''),
  };
}

export function canReverseCashEntry(entry: CashEntry) {
  return (
    entry.referenceType === null &&
    Boolean(entry.note?.startsWith('Manual cash entry '))
  );
}
