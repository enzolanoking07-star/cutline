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
      notify('Något gick fel', (e as Error).message);
    } finally {
      setBusy(undefined);
    }
  }

  function actionsFor(b: Booking): BookingAction[] {
    if (b.status === 'pending') {
      return [
        {
          label: 'Avböj',
          variant: 'ghost',
          loading: busy === `${b.id}:reject`,
          onPress: async () => {
            if (await confirm('Avböja förfrågan?', `${b.customerName} meddelas och tiden släpps.`, 'Avböj', true)) {
              run(`${b.id}:reject`, () => api.respondToBooking(b.id, false));
            }
          },
        },
        { label: 'Acceptera', variant: 'primary', loading: busy === `${b.id}:accept`, onPress: () => run(`${b.id}:accept`, () => api.respondToBooking(b.id, true)) },
      ];
    }
    if (canRecordOutcome(b)) {
      return [
        {
          label: 'Uteblev',
          variant: 'ghost',
          loading: busy === `${b.id}:no_show`,
          onPress: async () => {
            if (await confirm('Markera som uteblivet besök?', `Gör bara det här om ${b.customerName} inte kom. Det går inte att ångra.`, 'Markera som uteblivet', true)) {
              run(`${b.id}:no_show`, () => api.setBookingOutcome(b.id, 'no_show'));
            }
          },
        },
        { label: 'Genomförd', variant: 'primary', loading: busy === `${b.id}:completed`, onPress: () => run(`${b.id}:completed`, () => api.setBookingOutcome(b.id, 'completed')) },
      ];
    }
    if (b.status === 'confirmed' && canCancel(b, 'barber').allowed) {
      return [
        {
          label: 'Avboka tiden',
          variant: 'danger',
          loading: busy === `${b.id}:cancel`,
          onPress: async () => {
            const late = canCancel(b, 'barber').late;
            const msg = late
              ? 'Det här är en sen avbokning. Upprepade sena avbokningar påverkar din ställning på plattformen.'
              : `${b.customerName} meddelas.`;
            if (await confirm('Avboka tiden?', msg, 'Avboka tiden', true)) run(`${b.id}:cancel`, () => api.cancelBooking(b.id, 'barber'));
          },
        },
      ];
    }
    return [];
  }

  return { actionsFor };
}
