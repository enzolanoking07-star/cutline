import { useCallback, useState } from 'react';
import { notify } from '@/lib/confirm';
import { DataSourceError } from '@/services';

/** Tracks which upload is running and shows a friendly error if it fails. */
export function useUpload() {
  const [busy, setBusy] = useState<string | null>(null);
  const run = useCallback(async (key: string, task: () => Promise<unknown>) => {
    setBusy(key);
    try {
      await task();
      return true;
    } catch (e) {
      notify('Uppladdningen misslyckades', e instanceof DataSourceError ? e.message : 'Försök igen.');
      return false;
    } finally {
      setBusy(null);
    }
  }, []);
  return { busy, run };
}
