import { useState } from 'react';
import { View } from 'react-native';
import { AppText, Button, TextField } from '@/components/ui';
import { confirm } from '@/lib/confirm';
import { REVIEW_REPLY_MAX, validateReply } from '@/lib/validation';
import { api } from '@/services';
import { spacing } from '@/theme';
import type { Review } from '@/types/models';

/** Barber's public reply to a review: write, edit or remove. */
export function ReplyEditor({ review, onSaved }: { review: Review; onSaved: (r: Review) => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(review.reply ?? '');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function save(value: string) {
    const v = validateReply(value);
    if (v) return setError(v);
    setBusy(true);
    setError(undefined);
    try {
      onSaved(await api.replyToReview(review.id, value.trim()));
      setOpen(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <Button size="sm" variant="secondary" title={review.reply ? 'Redigera svar' : 'Svara'} onPress={() => setOpen(true)} />
        {review.reply && (
          <Button
            size="sm"
            variant="ghost"
            title="Ta bort svar"
            loading={busy}
            onPress={async () => {
              if (await confirm('Ta bort svaret?', 'Ditt publika svar raderas.', 'Ta bort', true)) save('');
            }}
          />
        )}
        {error && !open && (
          <AppText variant="caption" color="danger">
            {error}
          </AppText>
        )}
      </View>
    );
  }

  return (
    <View style={{ gap: spacing.sm }}>
      <TextField
        label={`Svar till ${review.customerName}`}
        value={text}
        onChangeText={setText}
        multiline
        maxLength={REVIEW_REPLY_MAX}
        placeholder="Tacka kunden, eller bemöt kritiken lugnt."
        error={error}
        hint={`${text.length}/${REVIEW_REPLY_MAX} · Visas publikt under recensionen.`}
      />
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <Button size="sm" variant="ghost" title="Avbryt" onPress={() => { setOpen(false); setText(review.reply ?? ''); setError(undefined); }} />
        <Button size="sm" title="Publicera svar" loading={busy} disabled={!text.trim()} onPress={() => save(text)} />
      </View>
    </View>
  );
}
