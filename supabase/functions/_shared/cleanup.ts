/** Groups orphaned storage objects by bucket, in batches the Storage API accepts. */
export function cleanupBatches(rows: { bucket_id: string; name: string }[], size = 100): { bucket: string; paths: string[] }[] {
  const byBucket = new Map<string, string[]>();
  for (const r of rows) {
    if (!['avatars', 'portfolio'].includes(r.bucket_id)) continue;
    if (!r.name || r.name.includes('..') || r.name.startsWith('/')) continue;
    byBucket.set(r.bucket_id, [...(byBucket.get(r.bucket_id) ?? []), r.name]);
  }
  const out: { bucket: string; paths: string[] }[] = [];
  for (const [bucket, paths] of byBucket) {
    for (let i = 0; i < paths.length; i += size) out.push({ bucket, paths: paths.slice(i, i + size) });
  }
  return out;
}
