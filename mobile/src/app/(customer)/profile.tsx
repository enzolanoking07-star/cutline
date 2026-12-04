import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { AppText, Avatar, Card, ListGroup, ListRow, Screen } from '@/components/ui';
import { demoCustomer } from '@/data/mockData';
import { isUpcoming } from '@/lib/bookingRules';
import { confirm, notify } from '@/lib/confirm';
import { formatMonthYear } from '@/lib/format';
import { useAsync } from '@/lib/useAsync';
import { api } from '@/services';
import { useAppState } from '@/state/AppState';
import { spacing } from '@/theme';

const soon = (what: string, phase: string) => () => notify(what, `Coming in ${phase}.`);

export default function CustomerProfile() {
  const { customerId, dataVersion, signOut, signInAs } = useAppState();
  const { data: bookings } = useAsync(() => api.getCustomerBookings(customerId), [customerId, dataVersion]);
  const me = demoCustomer;
  const upcoming = bookings?.filter((b) => isUpcoming(b)).length ?? 0;
  const completed = bookings?.filter((b) => b.status === 'completed').length ?? 0;

  return (
    <Screen>
      <View style={styles.header}>
        <Avatar uri={me.avatarUrl} name={me.fullName} size={84} ring />
        <View style={{ alignItems: 'center', gap: 2 }}>
          <AppText variant="title">{me.fullName}</AppText>
          <AppText variant="caption" color="textSecondary">
            Member since {formatMonthYear(me.createdAt)}
          </AppText>
        </View>
      </View>

      <View style={styles.stats}>
        <Card style={styles.stat}>
          <AppText variant="title">{upcoming}</AppText>
          <AppText variant="caption" color="textSecondary">
            Upcoming
          </AppText>
        </Card>
        <Card style={styles.stat}>
          <AppText variant="title">{completed}</AppText>
          <AppText variant="caption" color="textSecondary">
            Completed cuts
          </AppText>
        </Card>
      </View>

      <View style={{ gap: spacing.xxl }}>
        <ListGroup title="Personal information">
          <ListRow icon="person-outline" label="Name" value={me.fullName} onPress={soon('Edit profile', 'Phase 5 (accounts)')} />
          <ListRow icon="mail-outline" label="Email" value={me.email} />
          <ListRow icon="call-outline" label="Phone" value={me.phone} />
          <ListRow icon="location-outline" label="City" value={me.city} last />
        </ListGroup>

        <ListGroup title="Bookings">
          <ListRow icon="calendar-outline" label="Upcoming appointments" value={String(upcoming)} onPress={() => router.push('/bookings')} />
          <ListRow icon="time-outline" label="Booking history" onPress={() => router.push('/bookings')} last />
        </ListGroup>

        <ListGroup title="Settings">
          <ListRow icon="notifications-outline" label="Notifications" onPress={soon('Notifications', 'a later phase')} />
          <ListRow icon="card-outline" label="Payment methods" value="Not available yet" onPress={soon('Payments', 'Phase 11 (Stripe)')} />
          <ListRow icon="lock-closed-outline" label="Privacy & data" onPress={soon('Privacy', 'Phase 5')} />
          <ListRow icon="help-circle-outline" label="Help & support" last onPress={soon('Support', 'a later phase')} />
        </ListGroup>

        <ListGroup title="Account">
          <ListRow
            icon="swap-horizontal-outline"
            label="Switch to barber demo"
            onPress={() => {
              signInAs('barber');
              router.replace('/dashboard');
            }}
          />
          <ListRow
            icon="log-out-outline"
            label="Sign out"
            onPress={() => {
              signOut();
              router.replace('/');
            }}
          />
          <ListRow
            icon="trash-outline"
            label="Delete account"
            tone="danger"
            last
            onPress={async () => {
              const ok = await confirm('Delete account', 'Account deletion will permanently remove your data (GDPR). Available once accounts are live.', 'OK');
              if (ok) notify('Not available in demo');
            }}
          />
        </ListGroup>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { alignItems: 'center', gap: spacing.md, paddingTop: spacing.xl, paddingBottom: spacing.xl },
  stats: { flexDirection: 'row', gap: spacing.md, marginBottom: spacing.xxl },
  stat: { flex: 1, alignItems: 'center', gap: 2 },
});
