import assert from 'node:assert/strict';
import { cleanupBatches } from './cleanup.ts';

Deno.test('groups by bucket and batches', () => {
  const rows = [
    ...Array.from({ length: 3 }, (_, i) => ({ bucket_id: 'avatars', name: `u/a${i}.jpg` })),
    { bucket_id: 'portfolio', name: 'u/p.jpg' },
  ];
  assert.deepEqual(cleanupBatches(rows, 2), [
    { bucket: 'avatars', paths: ['u/a0.jpg', 'u/a1.jpg'] },
    { bucket: 'avatars', paths: ['u/a2.jpg'] },
    { bucket: 'portfolio', paths: ['u/p.jpg'] },
  ]);
});

Deno.test('ignores other buckets and odd paths', () => {
  assert.deepEqual(cleanupBatches([
    { bucket_id: 'private', name: 'x.jpg' },
    { bucket_id: 'avatars', name: '../x.jpg' },
    { bucket_id: 'avatars', name: '/x.jpg' },
    { bucket_id: 'avatars', name: '' },
  ]), []);
});
