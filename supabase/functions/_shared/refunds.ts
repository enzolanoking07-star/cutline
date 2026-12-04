/**
 * Decides whether a bookings UPDATE (from a Database Webhook) should refund a card payment.
 * Policy: a paid booking that is cancelled (by either side) or rejected is refunded in full,
 * including Cutline's application fee. Late-cancellation fees are a later business decision.
 */
const CANCELLED = new Set(['cancelled_by_customer', 'cancelled_by_barber', 'rejected']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function bookingToRefund(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null;
  const p = payload as { type?: string; table?: string; record?: { id?: unknown; status?: unknown }; old_record?: { status?: unknown } };
  if (p.type !== 'UPDATE' || p.table !== 'bookings') return null;
  const id = p.record?.id;
  const now = p.record?.status;
  const before = p.old_record?.status;
  if (typeof id !== 'string' || !UUID.test(id) || typeof now !== 'string') return null;
  if (!CANCELLED.has(now) || (typeof before === 'string' && CANCELLED.has(before))) return null;
  return id;
}
