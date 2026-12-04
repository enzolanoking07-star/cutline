import * as ExpoLocation from 'expo-location';
import { useState } from 'react';
import { View } from 'react-native';
import { AppText, Button } from '@/components/ui';
import { DEFAULT_PLACE } from '@/lib/areas';
import { confirm, notify } from '@/lib/confirm';
import { distanceKm } from '@/lib/geo';
import { nearestArea } from '@/lib/search';
import { spacing } from '@/theme';
import type { GeoPoint } from '@/types/models';

/**
 * The map position customers' distances are measured to. Barbers can set it
 * from their phone while standing in the shop; it is public, so it is the
 * shop's position, never tracked in the background.
 */
export function ShopLocation({ location, onChange }: { location: GeoPoint; onChange: (p: GeoPoint) => Promise<unknown> }) {
  const [busy, setBusy] = useState(false);
  const near = nearestArea(location);

  const useHere = async () => {
    const ok = await confirm('Använda din nuvarande position?', 'Stå i din salong när du gör det här. Kunderna ser avståndet till den här punkten.', 'Använd position');
    if (!ok) return;
    setBusy(true);
    try {
      const perm = await ExpoLocation.requestForegroundPermissionsAsync();
      if (!perm.granted) return notify('Platsåtkomst är avstängd', 'Slå på den i Inställningar för att ange salongens position.');
      const pos = await ExpoLocation.getCurrentPositionAsync({ accuracy: ExpoLocation.Accuracy.High });
      const p = { latitude: Math.round(pos.coords.latitude * 1e5) / 1e5, longitude: Math.round(pos.coords.longitude * 1e5) / 1e5 };
      if (distanceKm(p, DEFAULT_PLACE.location) > 60) {
        const go = await confirm('Utanför Stockholm', 'Cutline lanseras först i Stockholmsområdet. Spara positionen ändå?', 'Spara');
        if (!go) return;
      }
      await onChange(p);
      notify('Salongens position är uppdaterad');
    } catch {
      notify('Kunde inte hämta din position', 'Försök igen utomhus eller nära ett fönster.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: spacing.sm }}>
      <AppText variant="caption" color="textMuted">
        Kartposition: {near.km < 2.5 ? `i ${near.area.name}` : 'egen'} ({location.latitude.toFixed(4)}, {location.longitude.toFixed(4)}). Avstånd i sökningen mäts till den här punkten.
      </AppText>
      <Button title="Använd min nuvarande position" icon="navigate-outline" variant="secondary" size="sm" onPress={useHere} loading={busy} />
    </View>
  );
}
