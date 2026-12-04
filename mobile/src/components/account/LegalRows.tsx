import { Linking, Platform } from 'react-native';
import { ListRow } from '@/components/ui';
import { notify } from '@/lib/confirm';
import { legalUrls } from '@/lib/features';

const WEB_PAGES = { privacy: '/integritetspolicy', terms: '/anvandarvillkor', barberTerms: '/frisorvillkor' };

export function openLegal(kind: keyof typeof legalUrls) {
  const titles = { privacy: 'Integritetspolicy', terms: 'Användarvillkor', barberTerms: 'Villkor för frisörer' };
  // On the website the texts are published as pages of the site itself (scripts/finish-web-build.mjs).
  const url = legalUrls[kind] || (Platform.OS === 'web' ? WEB_PAGES[kind] : '');
  if (!url) return notify(titles[kind], 'Länken är inte inställd i den här versionen än.');
  Linking.openURL(url).catch(() => notify(titles[kind], `Öppna ${url} i webbläsaren.`));
}

/** Terms and privacy policy rows; barbers also see their own terms. */
export function LegalRows({ barber = false }: { barber?: boolean }) {
  return (
    <>
      <ListRow icon="document-text-outline" label="Användarvillkor" onPress={() => openLegal('terms')} />
      {barber && <ListRow icon="briefcase-outline" label="Villkor för frisörer" onPress={() => openLegal('barberTerms')} />}
      <ListRow icon="lock-closed-outline" label="Integritetspolicy" onPress={() => openLegal('privacy')} />
    </>
  );
}
