// Legacy movement reasons are stored as text. Translate only known system messages;
// explanations written by users must remain exactly as entered.
export function formatInventoryReason(reason: string | null): string | null {
  if (!reason) return reason;

  if (reason === 'Customer return') return 'Müşteri iadesi';

  const salesReservation = /^Reservation for sales order (.+)$/.exec(reason);
  if (salesReservation) return `Satış siparişi ${salesReservation[1]} için stok ayrıldı`;

  const salesShipment = /^Shipment for sales order (.+)$/.exec(reason);
  if (salesShipment) return `Satış siparişi ${salesShipment[1]} sevk edildi`;

  const goodsReceipt = /^Goods receipt for purchase order (.+)$/.exec(reason);
  if (goodsReceipt) return `Satın alma siparişi ${goodsReceipt[1]} için mal kabul`;

  return reason;
}
