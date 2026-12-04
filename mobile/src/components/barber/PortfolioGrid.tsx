import { StyleSheet, View } from 'react-native';
import { RemoteImage } from '@/components/ui';
import { radius, spacing } from '@/theme';
import type { PortfolioItem } from '@/types/models';

/** Three-column grid; tiles are square. */
export function PortfolioGrid({ items, max = 6 }: { items: PortfolioItem[]; max?: number }) {
  return (
    <View style={styles.grid}>
      {items.slice(0, max).map((p) => (
        <View key={p.id} style={styles.cell}>
          <RemoteImage uri={p.imageUrl} style={styles.img} accessibilityLabel={p.caption ?? 'Portfolio photo'} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  cell: { width: '32.5%', aspectRatio: 1 },
  img: { width: '100%', height: '100%', borderRadius: radius.sm },
});
