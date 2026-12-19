import { View } from 'react-native';
import { Section, SettingsPage, WithMyBarber } from '@/components/settings/SettingsPage';
import { AvatarEditor, CoverEditor, PortfolioEditor } from '@/components/media/PhotoEditors';
import { api } from '@/services';
import { spacing } from '@/theme';

export default function PhotosSettings() {
  return (
    <WithMyBarber>
      {(barber, refresh) => (
        <SettingsPage intro="Bilderna sparas direkt när du laddar upp dem.">
          <Section title="Profilbild">
            <View style={{ alignItems: 'center', marginTop: spacing.sm }}>
              <AvatarEditor uri={barber.avatarUrl || undefined} name={barber.displayName} onChange={(img) => api.setBarberImage(barber.id, 'avatar', img).then(refresh)} />
            </View>
          </Section>
          <Section title="Omslagsbild" subtitle="Visas överst på din profil och i sökresultaten. Liggande format (16:9).">
            <CoverEditor uri={barber.coverUrl || undefined} onChange={(img) => api.setBarberImage(barber.id, 'cover', img).then(refresh)} />
          </Section>
          <Section title="Portfolio" subtitle="Visa upp ditt bästa arbete. Bilderna beskärs kvadratiskt och förminskas före uppladdning.">
            <PortfolioEditor
              items={barber.portfolio}
              onAdd={(img) => api.addPortfolioPhoto(barber.id, img).then(refresh)}
              onRemove={(item) => api.removePortfolioPhoto(barber.id, item.id).then(refresh)}
            />
          </Section>
        </SettingsPage>
      )}
    </WithMyBarber>
  );
}
