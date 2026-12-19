import { useState } from 'react';
import { ServiceEditor } from '@/components/barber/ServiceEditor';
import { ServiceRow } from '@/components/barber/ServiceRow';
import { Section, SettingsPage, WithMyBarber } from '@/components/settings/SettingsPage';
import { AppText, Button } from '@/components/ui';
import type { Barber, BarberService } from '@/types/models';

export default function ServicesSettings() {
  return <WithMyBarber>{(barber, refresh) => <ServicesList key={barber.id} barber={barber} onSaved={refresh} />}</WithMyBarber>;
}

function ServicesList({ barber, onSaved }: { barber: Barber; onSaved: () => void }) {
  const [services, setServices] = useState<BarberService[]>(barber.services.filter((s) => s.isActive));
  const [editing, setEditing] = useState<BarberService | 'new' | null>(null);

  return (
    <SettingsPage intro="Tryck på en tjänst för att ändra den. Varje tjänst sparas för sig.">
      <Section title="Tjänster och priser">
        {services.length === 0 && !editing && <AppText color="textSecondary">Du har inga tjänster än. Kunder kan inte boka förrän du lagt till en.</AppText>}
        {services.map((s) => (
          <ServiceRow key={s.id} service={s} trailing="book" onPress={() => setEditing(s)} />
        ))}
        {editing ? (
          <ServiceEditor
            barberId={barber.id}
            service={editing === 'new' ? undefined : editing}
            onCancel={() => setEditing(null)}
            onSaved={(s, removed) => {
              setServices((list) => (removed ? list.filter((x) => x.id !== s.id) : list.some((x) => x.id === s.id) ? list.map((x) => (x.id === s.id ? s : x)) : [...list, s]));
              setEditing(null);
              onSaved();
            }}
          />
        ) : (
          <Button title="Lägg till tjänst" variant="secondary" icon="add" onPress={() => setEditing('new')} />
        )}
      </Section>
    </SettingsPage>
  );
}
