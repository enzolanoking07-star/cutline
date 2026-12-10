import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ExpoLocation from 'expo-location';
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AREAS, Area, DEFAULT_PLACE } from '@/lib/areas';
import { CITIES, cityAsArea, findCity } from '@/lib/places';
import { coarsen, nearestArea } from '@/lib/search';
import { distanceKm } from '@/lib/geo';
import type { GeoPoint } from '@/types/models';

/**
 * Where the customer is searching from: their device location (only after they
 * ask for it), an area or city they picked, or Stockholm Central. Coordinates are
 * rounded to ~100 m and never stored on the server.
 */
type Source = 'device' | 'area' | 'default';
type Saved = { type: 'device' } | { type: 'area'; name: string; point?: GeoPoint };

const STORAGE_KEY = 'cutline.location.v1';

interface LocationValue {
  point: GeoPoint;
  /** Short place name, e.g. "Södermalm", "Göteborg" or "Din position". */
  label: string;
  source: Source;
  locating: boolean;
  /** Last device-location problem, shown in the location picker. */
  problem?: 'denied' | 'unavailable';
  useDeviceLocation(): Promise<boolean>;
  chooseArea(area: Area): void;
}

const Ctx = createContext<LocationValue | null>(null);

function labelFor(point: GeoPoint): string {
  const { area, km } = nearestArea(point);
  if (km <= 2.5) return area.name;
  const city = CITIES.reduce((best, c) => (distanceKm(point, c.location) < distanceKm(point, best.location) ? c : best));
  return distanceKm(point, city.location) <= 15 ? city.name : 'Din position';
}

async function readDevicePosition(): Promise<GeoPoint | null> {
  try {
    const last = await ExpoLocation.getLastKnownPositionAsync({ maxAge: 10 * 60_000 }).catch(() => null);
    const pos =
      last ??
      (await Promise.race([
        ExpoLocation.getCurrentPositionAsync({ accuracy: ExpoLocation.Accuracy.Balanced }),
        new Promise<null>((r) => setTimeout(() => r(null), 12_000)),
      ]));
    return pos ? coarsen({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }) : null;
  } catch {
    return null;
  }
}

export function LocationProvider({ children }: { children: ReactNode }) {
  const [place, setPlace] = useState<{ point: GeoPoint; label: string; source: Source }>({
    point: DEFAULT_PLACE.location,
    label: DEFAULT_PLACE.label,
    source: 'default',
  });
  const [locating, setLocating] = useState(false);
  const [problem, setProblem] = useState<LocationValue['problem']>();

  const locate = useCallback(async () => {
    setLocating(true);
    const p = await readDevicePosition();
    setLocating(false);
    if (!p) {
      setProblem('unavailable');
      return false;
    }
    setProblem(undefined);
    setPlace({ point: p, label: labelFor(p), source: 'device' });
    return true;
  }, []);

  // Restore the last choice. Never prompts for permission on launch.
  useEffect(() => {
    (async () => {
      const raw = await AsyncStorage.getItem(STORAGE_KEY).catch(() => null);
      let saved: Saved | null = null;
      try {
        saved = raw ? (JSON.parse(raw) as Saved) : null;
      } catch {
        saved = null;
      }
      if (saved?.type === 'area') {
        const known = findCity(saved.name);
        const p = saved.point;
        const typed = p && Number.isFinite(p.latitude) && Number.isFinite(p.longitude) ? { name: saved.name, city: saved.name, location: p } : undefined;
        const a = AREAS.find((x) => x.name === saved.name) ?? (known && cityAsArea(known)) ?? typed;
        if (a) setPlace({ point: a.location, label: a.name, source: 'area' });
      } else if (saved?.type === 'device') {
        const perm = await ExpoLocation.getForegroundPermissionsAsync().catch(() => null);
        if (perm?.granted) await locate();
      }
    })();
  }, [locate]);

  const useDeviceLocation = useCallback(async () => {
    const perm = await ExpoLocation.requestForegroundPermissionsAsync().catch(() => null);
    if (!perm?.granted) {
      setProblem('denied');
      return false;
    }
    const ok = await locate();
    if (ok) AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ type: 'device' } satisfies Saved)).catch(() => undefined);
    return ok;
  }, [locate]);

  const chooseArea = useCallback((area: Area) => {
    setProblem(undefined);
    setPlace({ point: area.location, label: area.name, source: 'area' });
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ type: 'area', name: area.name, point: area.location } satisfies Saved)).catch(() => undefined);
  }, []);

  const value = useMemo<LocationValue>(
    () => ({ ...place, locating, problem, useDeviceLocation, chooseArea }),
    [place, locating, problem, useDeviceLocation, chooseArea],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useUserLocation(): LocationValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useUserLocation must be used inside LocationProvider');
  return v;
}
