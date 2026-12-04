import { Ionicons } from '@expo/vector-icons';
import { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '@/components/ui';
import { colors, radius, screenPadding, spacing } from '@/theme';

/** Shared layout for the sign-in / sign-up / code screens. */
export function AuthForm({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <SafeAreaView style={styles.root} edges={['bottom']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <View style={{ gap: spacing.sm }}>
            <AppText variant="display" style={{ fontSize: 30, lineHeight: 36 }}>
              {title}
            </AppText>
            {subtitle && <AppText color="textSecondary">{subtitle}</AppText>}
          </View>
          <View style={{ gap: spacing.lg }}>{children}</View>
          {footer && <View style={{ gap: spacing.md, alignItems: 'center' }}>{footer}</View>}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** Inline error/info banner for forms. */
export function FormMessage({ tone = 'danger', children }: { tone?: 'danger' | 'info'; children: ReactNode }) {
  const color = tone === 'danger' ? colors.danger : colors.textSecondary;
  return (
    <View style={[styles.msg, { borderColor: tone === 'danger' ? colors.danger : colors.border }]} accessibilityLiveRegion="polite">
      <Ionicons name={tone === 'danger' ? 'alert-circle-outline' : 'information-circle-outline'} size={18} color={color} />
      <AppText variant="caption" style={{ flex: 1, color }}>
        {children}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: screenPadding, paddingTop: spacing.xl, gap: spacing.xxl, paddingBottom: spacing.huge },
  msg: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center', borderWidth: 1, borderRadius: radius.md, padding: spacing.md, backgroundColor: colors.surface },
});
