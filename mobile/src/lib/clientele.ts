import type { Clientele } from '@/types/models';

export const CLIENTELE: { key: Clientele; label: string }[] = [
  { key: 'men', label: 'Herr' },
  { key: 'women', label: 'Dam' },
  { key: 'kids', label: 'Barn' },
];

const NAMES: Record<Clientele, string> = { men: 'herr', women: 'dam', kids: 'barn' };

/** Barbers saved before the setting existed cut men's hair. */
export const clienteleOf = (b: { clientele?: Clientele[] }): Clientele[] => (b.clientele?.length ? b.clientele : ['men']);

/** "Klipper herr, dam och barn" */
export function clienteleText(list: Clientele[]): string {
  const names = CLIENTELE.filter((c) => list.includes(c.key)).map((c) => NAMES[c.key]);
  if (names.length === 0) return '';
  const last = names.pop()!;
  return `Klipper ${names.length ? `${names.join(', ')} och ${last}` : last}`;
}

/** Toggle one group, never leaving the list empty. */
export function toggleClientele(list: Clientele[], key: Clientele): Clientele[] {
  const next = list.includes(key) ? list.filter((k) => k !== key) : [...list, key];
  return next.length ? CLIENTELE.map((c) => c.key).filter((k) => next.includes(k)) : list;
}
