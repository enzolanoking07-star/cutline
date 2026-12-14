import type { WorkingHours } from '@/types/models';

/** Monday first, as Swedes read a week. weekday: 0 = Sunday … 6 = Saturday. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;
export const WEEKDAY_NAMES = ['Söndag', 'Måndag', 'Tisdag', 'Onsdag', 'Torsdag', 'Fredag', 'Lördag'] as const;

const minutes = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + (m || 0);
};
const short = (hhmm: string) => hhmm.slice(0, 5);

/** "09:00–18:00" or "Stängt". */
export function hoursFor(hours: WorkingHours[], weekday: number): string {
  const h = hours.find((x) => x.weekday === weekday);
  return h ? `${short(h.start)}–${short(h.end)}` : 'Stängt';
}

/** "Öppet nu · stänger 18:00", "Stängt · öppnar 09:00", "Stängt · öppnar tisdag 09:00" or "Inga öppettider". */
export function openStatus(hours: WorkingHours[], now = new Date()): { open: boolean; text: string } {
  if (hours.length === 0) return { open: false, text: 'Inga öppettider angivna' };
  const day = now.getDay();
  const mins = now.getHours() * 60 + now.getMinutes();
  const today = hours.find((h) => h.weekday === day);
  if (today && mins >= minutes(today.start) && mins < minutes(today.end)) {
    return { open: true, text: `Öppet nu · stänger ${short(today.end)}` };
  }
  if (today && mins < minutes(today.start)) return { open: false, text: `Stängt · öppnar ${short(today.start)}` };
  for (let i = 1; i <= 7; i++) {
    const d = (day + i) % 7;
    const h = hours.find((x) => x.weekday === d);
    if (h) {
      const when = i === 1 ? 'imorgon' : WEEKDAY_NAMES[d].toLowerCase();
      return { open: false, text: `Stängt · öppnar ${when} ${short(h.start)}` };
    }
  }
  return { open: false, text: 'Stängt' };
}
