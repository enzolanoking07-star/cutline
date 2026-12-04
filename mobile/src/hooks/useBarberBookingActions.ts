import { useState } from 'react';
import type { BookingAction } from '@/components/booking/BookingCard';
import { canCancel } from '@/lib/bookingRules';
import { canRecordOutcome } from '@/lib/notifications';
import { confirm, notify } from '@/lib/confirm';
import { api } from '@/services';
import { useAppState } from '@/state/AppState';
import type { Booking } from '@/types/models';

/** Accept / reject / cancel actions for a barber's bookings, shared by Dashboard and Bookings tab. */
export function useBarberBookingActions() {
  const { invalidate } = useAppState();
  const [busy, setBusy] = useState<string>();

  async function run(key: string, fn: () => Promise<unknown>) {
    setBusy(key);
    try {
      await fn();
      invalidate();
    } catch (e) {
      notify('Something went wrong', (e as Error).message);
    } finally {
      setBusy(undefined);
    }
  }

  function actionsFor(b: Booking): BookingAction[] {
    if (b.status === 'pending') {
      return [
        {
          label: 'Decline',
          variant: 'ghost',
          loading: busy === `${b.id}:reject`,
          onPress: async () => {
            if (await confirm('Decline request?', `${b.customerName} will be notified and the time released.`, 'Decline', true)) {
              run(`${b.id}:reject`, () => api.respondToBooking(b.id, false));
            }
          },
        },
        { label: 'Accept', variant: 'primary', loading: busy === `${b.id}:accept`, onPress: () => run(`${b.id}:accept`, () => api.respondToBooking(b.id, true)) },
      ];
    }
    if (canRecordOutcome(b)) {
      return [
        {
          label: 'No-show',
          variant: 'ghost',
          loading: busy === `${b.id}:no_show`,
          onPress: async () => {
            if (await confirm('Mark as no-show?', `Only do this if ${b.customerName} did not come. This cannot be undone.`, 'Mark no-show', true)) {
              run(`${b.id}:no_show`, () => api.setBookingOutcome(b.id, 'no_show'));
            }
          },
        },
        { label: 'Completed', variant: 'primary', loading: busy === `${b.id}:completed`, onPress: () => run(`${b.id}:completed`, () => api.setBookingOutcome(b.id, 'completed')) },
      ];
    }
    if (b.status === 'confirmed' && canCancel(b, 'barber').allowed) {
      return [
        {
          label: 'Cancel appointment',
          variant: 'danger',
          loading: busy === `${b.id}:cancel`,
          onPress: async () => {
            const late = canCancel(b, 'barber').late;
            const msg = late
              ? 'This is a late cancellation. Repeated late cancellations affect your standing on the platform.'
              : `${b.customerName} will be notified.`;
            if (await confirm('Cancel appointment?', msg, 'Cancel appointment', true)) run(`${b.id}:cancel`, () => api.cancelBooking(b.id, 'barber'));
          },
        },
      ];
    }
    return [];
  }

  return { actionsFor };
}
