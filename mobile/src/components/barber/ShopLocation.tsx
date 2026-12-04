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
    const ok = await confirm('Use your current location?', 'Stand in your shop when you do this. Customers will see distances to this point.', 'Use location');
    if (!ok) return;
    setBusy(true);
    try {
      const perm = await ExpoLocation.requestForegroundPermissionsAsync();
      if (!perm.granted) return notify('Location access is off', 'Turn it on in Settings to set your shop position.');
      const pos = await ExpoLocation.getCurrentPositionAsync({ accuracy: ExpoLocation.Accuracy.High });
      const p = { latitude: Math.round(pos.coords.latitude * 1e5) / 1e5, longitude: Math.round(pos.coords.longitude * 1e5) / 1e5 };
      if (distanceKm(p, DEFAULT_PLACE.location) > 60) {
        const go = await confirm('Outside Stockholm', 'Cutline currently launches in the Stockholm area. Save this position anyway?', 'Save');
        if (!go) return;
      }
      await onChange(p);
      notify('Shop position updated');
    } catch {
      notify('Could not get your location', 'Please try again outdoors or near a window.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: spacing.sm }}>
      <AppText variant="caption" color="textMuted">
        Map position: {near.km < 2.5 ? `in ${near.area.name}` : 'custom'} ({location.latitude.toFixed(4)}, {location.longitude.toFixed(4)}). Distances in search are measured to this point.
      </AppText>
      <Button title="Set to my current location" icon="navigate-outline" variant="secondary" size="sm" onPress={useHere} loading={busy} />
    </View>
  );
}
