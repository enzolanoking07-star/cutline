import * as ExpoLocation from 'expo-location';
import { useState } from 'react';
import { View } from 'react-native';
import { AppText, Button } from '@/components/ui';
import { inSweden } from '@/lib/places';
import { confirm, notify } from '@/lib/confirm';
import { nearestArea } from '@/lib/search';
import { spacing } from '@/theme';
import type { GeoPoint } from '@/types/models';

/**
 * The position customers' distances are measured to. Barbers can set it from
 * their phone where they cut; never tracked in the background. The exact point
 * is private: customers only see it rounded to about 1 km.
 */
export function ShopLocation({ location, onChange }: { location: GeoPoint; onChange: (p: GeoPoint) => Promise<unknown> }) {
  const [busy, setBusy] = useState(false);
  const near = nearestArea(location);

  const useHere = async () => {
    const ok = await confirm('Använda din nuvarande position?', 'Stå där du klipper när du gör det här. Kunderna ser bara ungefär var (cirka 1 km), aldrig den exakta punkten.', 'Använd position');
    if (!ok) return;
    setBusy(true);
    try {
      const perm = await ExpoLocation.requestForegroundPermissionsAsync();
      if (!perm.granted) return notify('Platsåtkomst är avstängd', 'Slå på den i Inställningar för att ange din position.');
      const pos = await ExpoLocation.getCurrentPositionAsync({ accuracy: ExpoLocation.Accuracy.High });
      const p = { latitude: Math.round(pos.coords.latitude * 1e5) / 1e5, longitude: Math.round(pos.coords.longitude * 1e5) / 1e5 };
      if (!inSweden(p)) {
        const go = await confirm('Utanför Sverige', 'Positionen ligger utanför Sverige. Spara den ändå?', 'Spara');
        if (!go) return;
      }
      await onChange(p);
      notify('Din position är uppdaterad');
    } catch {
      notify('Kunde inte hämta din position', 'Försök igen utomhus eller nära ett fönster.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: spacing.sm }}>
      <AppText variant="caption" color="textMuted">
        Kartposition: {near.km < 2.5 ? `i ${near.area.name}` : 'egen'}. Kunder ser bara ungefär var du är (cirka 1 km) tills du bekräftar en bokning.
      </AppText>
      <Button title="Använd min nuvarande position" icon="navigate-outline" variant="secondary" size="sm" onPress={useHere} loading={busy} />
    </View>
  );
}
