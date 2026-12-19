import { router } from 'expo-router';
import { EmailToggle } from '@/components/notifications/EmailToggle';
import { PushToggle } from '@/components/notifications/PushToggle';
import { Section, SettingsPage } from '@/components/settings/SettingsPage';
import { Card, ListGroup, ListRow } from '@/components/ui';

export default function AlertsSettings() {
  return (
    <SettingsPage intro="Ändringarna här sparas direkt.">
      <Section title="Hur vill du få notiser?">
        <Card>
          <PushToggle />
          <EmailToggle />
        </Card>
      </Section>
      <Section title="Se">
        <ListGroup>
          <ListRow icon="notifications-outline" label="Alla notiser" onPress={() => router.push('/notifications')} />
          <ListRow icon="star-outline" label="Recensioner och svar" last onPress={() => router.push('/my-reviews')} />
        </ListGroup>
      </Section>
    </SettingsPage>
  );
}
