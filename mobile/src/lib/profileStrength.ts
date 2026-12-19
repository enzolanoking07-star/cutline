import type { Barber } from '@/types/models';

/** The settings page in "Min profil" where each part of the profile is edited. */
export type SettingsRoute = '/settings/photos' | '/settings/about' | '/settings/services' | '/settings/hours' | '/settings/place';

export interface ProfileCheck {
  key: string;
  label: string;
  done: boolean;
  /** The page where the barber fixes it. */
  route: SettingsRoute;
}

export const MIN_PORTFOLIO = 3;
export const MIN_BIO = 60;

/** What makes a profile convincing to customers, in the order a barber should fix it. */
export function profileChecks(b: Pick<Barber, 'avatarUrl' | 'coverUrl' | 'portfolio' | 'bio' | 'specialties' | 'services' | 'workingHours' | 'address'>): ProfileCheck[] {
  return [
    { key: 'services', label: 'Lägg till minst en tjänst med pris', done: b.services.some((s) => s.isActive), route: '/settings/services' },
    { key: 'hours', label: 'Ställ in dina arbetstider', done: b.workingHours.length > 0, route: '/settings/hours' },
    { key: 'avatar', label: 'Lägg upp en profilbild', done: !!b.avatarUrl, route: '/settings/photos' },
    { key: 'portfolio', label: `Lägg upp minst ${MIN_PORTFOLIO} bilder på ditt arbete`, done: b.portfolio.length >= MIN_PORTFOLIO, route: '/settings/photos' },
    { key: 'cover', label: 'Lägg upp en omslagsbild', done: !!b.coverUrl, route: '/settings/photos' },
    { key: 'bio', label: `Skriv några meningar om dig (minst ${MIN_BIO} tecken)`, done: b.bio.trim().length >= MIN_BIO, route: '/settings/about' },
    { key: 'specialties', label: 'Lägg till dina specialiteter', done: b.specialties.length > 0, route: '/settings/about' },
    { key: 'address', label: 'Fyll i gatuadress', done: b.address.trim().length > 0, route: '/settings/place' },
  ];
}

export function profileStrength(b: Parameters<typeof profileChecks>[0]): { percent: number; missing: ProfileCheck[] } {
  const checks = profileChecks(b);
  const done = checks.filter((c) => c.done).length;
  return { percent: Math.round((done / checks.length) * 100), missing: checks.filter((c) => !c.done) };
}
