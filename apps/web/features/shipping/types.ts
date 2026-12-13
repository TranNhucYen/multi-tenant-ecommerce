import { shippingLabels } from './labels';

export type ShipmentStatus = keyof typeof shippingLabels.statuses;

export interface ShippingCarrier {
  id: string;
  name: string;
  phone: string | null;
  trackingUrlTemplate: string | null;
  isActive: boolean;
}

export interface InspectionItem {
  variantId: string;
  receivedBaseQuantity: number;
  sellableBaseQuantity: number;
}

export interface Shipment {
  id: string;
  carrier: Pick<ShippingCarrier, 'name' | 'trackingUrlTemplate'>;
  trackingCode: string | null;
  status: ShipmentStatus;
  shippingCost: string;
  customerShippingFee: string;
  codAmount: string;
  note: string | null;
  createdAt: string;
  returnInspection: {
    note: string;
    items: InspectionItem[];
    occurredAt: string;
  } | null;
  events: {
    id: string;
    status: ShipmentStatus;
    note: string | null;
    occurredAt: string;
  }[];
}

export const shipmentTransitions: Record<ShipmentStatus, ShipmentStatus[]> = {
  pending: ['picked_up', 'failed'],
  picked_up: ['in_transit', 'failed', 'returned'],
  in_transit: ['delivered', 'failed', 'returned'],
  failed: ['returned'],
  returned: [],
  delivered: [],
};

export function canInspect(status: ShipmentStatus) {
  return status === 'failed' || status === 'returned';
}

export function trackingUrl(shipment: Shipment) {
  const template = shipment.carrier.trackingUrlTemplate;
  if (!template || !shipment.trackingCode) return undefined;
  const url = URL.parse(
    template.replaceAll(
      '{trackingCode}',
      encodeURIComponent(shipment.trackingCode),
    ),
  );
  if (
    url &&
    ['https:', 'http:'].includes(url.protocol) &&
    !url.username &&
    !url.password
  )
    return url.href;
}
