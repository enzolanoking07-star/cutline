import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { CLIENTELE } from '@/lib/clientele';
import { ActivityIndicator, FlatList, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BarberRow } from '@/components/barber/BarberRow';
import { AppText, Chip, EmptyState, SearchBar } from '@/components/ui';
import { formatPrice } from '@/lib/format';
import { LocationButton } from '@/components/navigation/LocationButton';
import { useBarberSearch } from '@/hooks/useBarberSearch';
import { useAppState } from '@/state/AppState';
import { useUserLocation } from '@/state/Location';
import { colors, screenPadding, spacing } from '@/theme';
import type { BarberSearchFilters, SortOption } from '@/types/models';

const SORTS: { key: SortOption; label: string }[] = [
  { key: 'recommended', label: 'Rekommenderade' },
  { key: 'distance', label: 'Närmast' },
  { key: 'price_low', label: 'Lägst pris' },
  { key: 'rating', label: 'Högst betyg' },
];
const PRICE_STEPS = [undefined, 200_00, 300_00, 400_00];
const DISTANCE_STEPS = [undefined, 2, 5, 10];

/** Cycle through a list of option values on each tap. */
const cycle = <T,>(steps: T[], current: T) => steps[(steps.indexOf(current) + 1) % steps.length];

function useDebounced<T>(value: T, ms = 250) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export default function Explore() {
  const params = useLocalSearchParams<{ q?: string }>();
  const { dataVersion } = useAppState();
  const [query, setQuery] = useState(params.q ?? '');
  const [filters, setFilters] = useState<BarberSearchFilters>({ sort: 'recommended' });
  const q = useDebounced(query.slice(0, 100), 300);
  const { point } = useUserLocation();

  const search = useBarberSearch({ ...filters, query: q.trim() || undefined, near: point }, dataVersion);
  const { items, total, loading, loadingMore, error, reload } = search;
  const set = (patch: Partial<BarberSearchFilters>) => setFilters((f) => ({ ...f, ...patch }));
  const activeCount = [filters.maxPriceMinor, filters.minRating, filters.maxDistanceKm, filters.availableToday, filters.clientele].filter(Boolean).length;

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <View style={{ paddingHorizontal: screenPadding, gap: spacing.md, paddingTop: spacing.md, paddingBottom: spacing.sm }}>
        <AppText variant="title">Utforska</AppText>
        <SearchBar value={query} onChangeText={setQuery} placeholder="Sök frisör, stad eller stil" />
        <LocationButton />
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll} contentContainerStyle={styles.chips}>
        {CLIENTELE.map((c) => (
          <Chip key={c.key} label={c.label} selected={filters.clientele === c.key} onPress={() => set({ clientele: filters.clientele === c.key ? undefined : c.key })} />
        ))}
        <Chip
          icon="cash-outline"
          label={filters.maxPriceMinor ? `≤ ${formatPrice(filters.maxPriceMinor)}` : 'Alla priser'}
          selected={!!filters.maxPriceMinor}
          onPress={() => set({ maxPriceMinor: cycle(PRICE_STEPS, filters.maxPriceMinor) })}
        />
        <Chip icon="star-outline" label="4.5+" selected={!!filters.minRating} onPress={() => set({ minRating: filters.minRating ? undefined : 4.5 })} />
        <Chip
          icon="navigate-outline"
          label={filters.maxDistanceKm ? `≤ ${filters.maxDistanceKm} km` : 'Alla avstånd'}
          selected={!!filters.maxDistanceKm}
          onPress={() => set({ maxDistanceKm: cycle(DISTANCE_STEPS, filters.maxDistanceKm) })}
        />
        <Chip icon="time-outline" label="Ledig idag" selected={!!filters.availableToday} onPress={() => set({ availableToday: !filters.availableToday || undefined })} />
      </ScrollView>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll} contentContainerStyle={styles.chips}>
        {SORTS.map((s) => (
          <Chip key={s.key} label={s.label} selected={filters.sort === s.key} onPress={() => set({ sort: s.key })} />
        ))}
      </ScrollView>

      <View style={styles.countRow}>
        <AppText variant="caption" color="textSecondary">
          {total != null && !loading ? `${total} ${total === 1 ? 'frisör' : 'frisörer'}` : ' '}
          {activeCount > 0 ? ` · ${activeCount} filter` : ''}
        </AppText>
        {loading && <ActivityIndicator size="small" color={colors.textSecondary} />}
      </View>

      <FlatList
        data={loading ? [] : items}
        onEndReached={search.loadMore}
        onEndReachedThreshold={0.5}
        ListFooterComponent={loadingMore ? <ActivityIndicator color={colors.textSecondary} style={{ marginVertical: spacing.lg }} /> : undefined}
        keyExtractor={(b) => b.id}
        contentContainerStyle={{ paddingHorizontal: screenPadding, paddingBottom: spacing.huge, gap: spacing.md }}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item, index }) => (
          <Animated.View entering={FadeInDown.delay(Math.min(index, 6) * 50).duration(300)}>
            <BarberRow barber={item} />
          </Animated.View>
        )}
        ListEmptyComponent={
          error && !items.length ? (
            <EmptyState icon="cloud-offline-outline" title="Kunde inte hämta frisörer" message={error.message} actionLabel="Försök igen" onAction={reload} />
          ) : !loading ? (
            <EmptyState
              icon="search-outline"
              title="Inga frisörer matchar"
              message="Prova ett högre pris eller längre avstånd, eller sök i ett område i närheten."
              actionLabel="Rensa filter"
              onAction={() => {
                setFilters({ sort: 'recommended' });
                setQuery('');
              }}
            />
          ) : undefined
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  chipScroll: { flexGrow: 0, flexShrink: 0, height: 34 + spacing.md },
  chips: { gap: spacing.sm, paddingHorizontal: screenPadding, alignItems: 'center' },
  countRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: screenPadding, paddingBottom: spacing.md, minHeight: 28 },
});
