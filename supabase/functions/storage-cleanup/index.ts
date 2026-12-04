// Supabase Edge Function: storage-cleanup
//
// Deletes uploaded photos that nothing references any more (replaced avatars/covers,
// portfolio photos removed by the barber or by an admin). The list comes from the
// database function storage_orphans(), which skips files younger than a day. Files are
// deleted through the Storage API (deleting rows in storage.objects would leave the files).
//
// Run it on a schedule (pg_cron + pg_net, see supabase/README.md) or by hand.
// Security: requires the shared secret header x-cron-secret (CLEANUP_CRON_SECRET);
// deploy with --no-verify-jwt.
//
// Secrets: CLEANUP_CRON_SECRET
// Deploy:  supabase functions deploy storage-cleanup --no-verify-jwt

import { cleanupBatches } from '../_shared/cleanup.ts';
import { reply, serviceClient, supabaseEnv } from '../_shared/http.ts';
import { timingSafeEqual } from '../_shared/security.ts';

Deno.serve(async (req) => {
  if (req.method !== 'POST') return reply(405, { error: 'method_not_allowed' });
  const secret = Deno.env.get('CLEANUP_CRON_SECRET');
  if (!secret || !timingSafeEqual(req.headers.get('x-cron-secret') ?? '', secret)) return reply(401, { error: 'unauthorized' });
  const env = supabaseEnv();
  if (!env) return reply(500, { error: 'server_misconfigured' });

  const admin = serviceClient(env);
  const { data, error } = await admin.rpc('storage_orphans', { p_limit: 500 });
  if (error) return reply(500, { error: 'lookup_failed' });

  let removed = 0;
  const failed: string[] = [];
  for (const batch of cleanupBatches((data ?? []) as { bucket_id: string; name: string }[])) {
    const res = await admin.storage.from(batch.bucket).remove(batch.paths);
    if (res.error) failed.push(batch.bucket);
    else removed += res.data?.length ?? 0;
  }
  return reply(failed.length ? 207 : 200, { removed, failedBuckets: failed });
});
