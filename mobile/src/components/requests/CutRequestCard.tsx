import { Ionicons } from '@expo/vector-icons';
import { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText, Card, RemoteImage } from '@/components/ui';
import { CLIENTELE } from '@/lib/clientele';
import { dayLabel } from '@/lib/cutRequests';
import { formatPrice } from '@/lib/format';
import { locationLabel } from '@/lib/serviceLocations';
import { colors, radius, spacing } from '@/theme';
import type { Clientele, ServiceLocation } from '@/types/models';

interface Props {
  imageUrl?: string;
  budgetMinor: number;
  wantedDate: string;
  area: string;
  city: string;
  locationType: ServiceLocation;
  clientele: Clientele;
  note?: string;
  /** Shown top right, e.g. "2 svar" or a status. */
  badge?: ReactNode;
  children?: ReactNode;
}

/** The facts of a cut request: photo, budget, day, area, place. Never an address. */
export function CutRequestCard({ imageUrl, budgetMinor, wantedDate, area, city, locationType, clientele, note, badge, children }: Props) {
  const who = CLIENTELE.find((c) => c.key === clientele)?.label ?? 'Herr';
  return (
    <Card style={{ gap: spacing.md }}>
      <View style={styles.row}>
        {imageUrl ? (
          <RemoteImage uri={imageUrl} style={styles.image} accessibilityLabel="Bild på önskad frisyr" />
        ) : (
          <View style={[styles.image, styles.noImage]}>
            <Ionicons name="cut-outline" size={26} color={colors.textMuted} />
          </View>
        )}
        <View style={{ flex: 1, gap: 4 }}>
          <View style={styles.top}>
            <AppText variant="heading">Budget {formatPrice(budgetMinor)}</AppText>
            {badge}
          </View>
          <Line icon="calendar-outline" text={dayLabel(wantedDate)} />
          <Line icon="location-outline" text={[area, city].filter(Boolean).join(', ')} />
          <Line icon={locationType === 'customer_home' ? 'home-outline' : 'storefront-outline'} text={`${locationLabel(locationType)} · ${who}`} />
        </View>
      </View>
      {!!note && <AppText color="textSecondary">“{note}”</AppText>}
      {children}
    </Card>
  );
}

function Line({ icon, text }: { icon: keyof typeof Ionicons.glyphMap; text: string }) {
  return (
    <View style={styles.line}>
      <Ionicons name={icon} size={14} color={colors.textSecondary} />
      <AppText variant="caption" color="textSecondary" style={{ flexShrink: 1 }}>
        {text}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.md },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  image: { width: 96, height: 96, borderRadius: radius.md },
  noImage: { backgroundColor: colors.surfaceHigh, alignItems: 'center', justifyContent: 'center' },
  line: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
