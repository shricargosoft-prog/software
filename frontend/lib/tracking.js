// Labels for shipment statuses (same names as the backend TrackingStatus enum)
export const STATUS_LABELS = {
  BOOKED: 'Booked',
  OUTWARD: 'In Transit',
  INWARD: 'Reached at Godown',
  OUT_FOR_DELIVERY: 'Out for Delivery',
  CROSSING: 'Handed to delivery partner',
  DELIVERY_FAILED: 'Delivery attempt failed',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

// Main journey shown as a progress bar
export const JOURNEY = ['BOOKED', 'OUTWARD', 'INWARD', 'OUT_FOR_DELIVERY', 'DELIVERED'];

// How far along the journey a status is (a failed attempt and a crossing count as "out for delivery")
export function journeyIndex(status) {
  if (status === 'DELIVERY_FAILED' || status === 'CROSSING') return JOURNEY.indexOf('OUT_FOR_DELIVERY');
  return JOURNEY.indexOf(status);
}
