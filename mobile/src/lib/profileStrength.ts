import type { Barber } from '@/types/models';

export type ManageTab = 'profile' | 'services' | 'account';

export interface ProfileCheck {
  key: string;
  label: string;
  done: boolean;
  /** Where in "Min profil" the barber fixes it. */
  tab: ManageTab;
}

export const MIN_PORTFOLIO = 3;
export const MIN_BIO = 60;

/** What makes a profile convincing to customers, in the order a barber should fix it. */
export function profileChecks(b: Pick<Barber, 'avatarUrl' | 'coverUrl' | 'portfolio' | 'bio' | 'specialties' | 'services' | 'workingHours' | 'address'>): ProfileCheck[] {
  return [
    { key: 'services', label: 'Lägg till minst en tjänst med pris', done: b.services.some((s) => s.isActive), tab: 'services' },
    { key: 'hours', label: 'Ställ in dina arbetstider', done: b.workingHours.length > 0, tab: 'services' },
    { key: 'avatar', label: 'Lägg upp en profilbild', done: !!b.avatarUrl, tab: 'profile' },
    { key: 'portfolio', label: `Lägg upp minst ${MIN_PORTFOLIO} bilder på ditt arbete`, done: b.portfolio.length >= MIN_PORTFOLIO, tab: 'profile' },
    { key: 'cover', label: 'Lägg upp en omslagsbild', done: !!b.coverUrl, tab: 'profile' },
    { key: 'bio', label: `Skriv några meningar om dig (minst ${MIN_BIO} tecken)`, done: b.bio.trim().length >= MIN_BIO, tab: 'profile' },
    { key: 'specialties', label: 'Lägg till dina specialiteter', done: b.specialties.length > 0, tab: 'profile' },
    { key: 'address', label: 'Fyll i gatuadress', done: b.address.trim().length > 0, tab: 'profile' },
  ];
}

export function profileStrength(b: Parameters<typeof profileChecks>[0]): { percent: number; missing: ProfileCheck[] } {
  const checks = profileChecks(b);
  const done = checks.filter((c) => c.done).length;
  return { percent: Math.round((done / checks.length) * 100), missing: checks.filter((c) => !c.done) };
}
