/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { DEMO_BARBER_ID, DEMO_PASSWORD } from '../src/data/mockData';
import { base64ByteLength, decodeBase64 } from '../src/lib/base64';
import { centerCrop, fitWithin, ownStoragePath, resolveMediaUrl, storagePath } from '../src/lib/mediaRules';
import { mockAuth } from '../src/services/auth/mockAuth';
import { DataSourceError } from '../src/services/dataSource';
import { __resetMockData, mockDataSource as api } from '../src/services/mockDataSource';
import { createSupabaseDataSource } from '../src/services/supabase/supabaseDataSource';
import type { LocalImage } from '../src/types/models';

const USER = 'a0000000-0000-4000-8000-000000000001';
const jpeg = (bytes = 1000): LocalImage => {
  const base64 = Buffer.alloc(bytes, 7).toString('base64');
  return { uri: 'file:///x.jpg', base64, mimeType: 'image/jpeg', width: 100, height: 100, sizeBytes: bytes };
};
const isCode = (code: string) => (e: unknown) => e instanceof DataSourceError && e.code === code;

test('base64 decoding matches Node for all byte values and lengths', () => {
  for (const len of [0, 1, 2, 3, 4, 255, 256, 1000]) {
    const bytes = Buffer.from(Array.from({ length: len }, (_, i) => (i * 37) % 256));
    const b64 = bytes.toString('base64');
    assert.deepEqual(Buffer.from(decodeBase64(b64)), bytes);
    assert.equal(base64ByteLength(b64), len);
  }
  assert.throws(() => decodeBase64('ab$d'));
});

test('images are scaled down, never up', () => {
  assert.deepEqual(fitWithin(4000, 3000, 1600), { width: 1600, height: 1200 });
  assert.deepEqual(fitWithin(3000, 4000, 1600), { width: 1200, height: 1600 });
  assert.deepEqual(fitWithin(800, 600, 1600), { width: 800, height: 600 });
});

test('centre crop to the target aspect ratio', () => {
  assert.deepEqual(centerCrop(3000, 2000, [1, 1]), { originX: 500, originY: 0, width: 2000, height: 2000 });
  assert.deepEqual(centerCrop(1000, 2000, [16, 9]), { originX: 0, originY: 718, width: 1000, height: 563 });
  assert.equal(centerCrop(1600, 900, [16, 9]), null);
});

test('storage paths match the server-side format check', () => {
  const p = storagePath(USER, 'portfolio', 1765000000000, 0.123);
  // Same pattern as _require_own_upload() in supabase/migrations/*_media.sql
  assert.match(p, /^[0-9a-f-]{36}\/[A-Za-z0-9._-]{1,100}\.(jpg|jpeg|png|webp)$/);
  assert.ok(p.startsWith(USER + '/portfolio-'));
  assert.notEqual(storagePath(USER, 'avatar'), storagePath(USER, 'avatar'));
});

test('stored image values resolve to public URLs', () => {
  const base = 'https://abc.supabase.co/';
  assert.equal(resolveMediaUrl('https://images.example.com/a.jpg', base), 'https://images.example.com/a.jpg');
  assert.equal(resolveMediaUrl(`portfolio/${USER}/p.jpg`, base), `https://abc.supabase.co/storage/v1/object/public/portfolio/${USER}/p.jpg`);
  assert.equal(resolveMediaUrl(null, base), '');
  assert.equal(ownStoragePath(`avatars/${USER}/a.jpg`, 'avatars', USER), `${USER}/a.jpg`);
  assert.equal(ownStoragePath(`avatars/someone-else/a.jpg`, 'avatars', USER), undefined);
  assert.equal(ownStoragePath('https://x/a.jpg', 'avatars', USER), undefined);
});

/** Fake Supabase client with Storage, recording calls. */
function fakeClient(rpcResult: { data: unknown; error: unknown }) {
  const calls: { kind: string; name: string; args?: any }[] = [];
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: USER, email: 'adam@example.com' } }, error: null }) },
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string, body: Uint8Array, opts: any) => {
          calls.push({ kind: 'upload', name: `${bucket}/${path}`, args: { size: body.length, ...opts } });
          return { data: { path }, error: null };
        },
        remove: async (paths: string[]) => {
          calls.push({ kind: 'remove', name: bucket, args: paths });
          return { data: [], error: null };
        },
      }),
    },
    rpc: (name: string, args: any) => {
      calls.push({ kind: 'rpc', name, args });
      return Promise.resolve(rpcResult);
    },
  };
  return { client: client as unknown as SupabaseClient, calls };
}

test('portfolio upload goes to the user folder, then is attached server-side', async () => {
  const row = { id: 'pf1', barber_id: 'b1', image_url: `portfolio/${USER}/x.jpg`, caption: 'Fade', sort_order: 3 };
  const { client, calls } = fakeClient({ data: row, error: null });
  const ds = createSupabaseDataSource(client, { getUserLocation: () => ({ latitude: 0, longitude: 0 }), supabaseUrl: 'https://abc.supabase.co' });
  const item = await ds.addPortfolioPhoto('b1', jpeg(), ' Fade ');

  const up = calls.find((c) => c.kind === 'upload')!;
  assert.ok(up.name.startsWith(`portfolio/${USER}/portfolio-`));
  assert.equal(up.args.contentType, 'image/jpeg');
  assert.equal(up.args.upsert, false);
  assert.equal(up.args.size, 1000);
  const rpc = calls.find((c) => c.kind === 'rpc')!;
  assert.equal(rpc.name, 'add_portfolio_photo');
  assert.equal(`portfolio/${rpc.args.p_path}`, up.name);
  assert.equal(rpc.args.p_caption, 'Fade');
  assert.equal(item.imageUrl, `https://abc.supabase.co/storage/v1/object/public/portfolio/${USER}/x.jpg`);
});

test('a rejected attach removes the uploaded file again', async () => {
  const { client, calls } = fakeClient({ data: null, error: { message: 'portfolio_full', code: 'P0001' } });
  const ds = createSupabaseDataSource(client, { getUserLocation: () => ({ latitude: 0, longitude: 0 }) });
  await assert.rejects(ds.addPortfolioPhoto('b1', jpeg()), (e: unknown) => e instanceof DataSourceError && /portfolio is full/.test(e.message));
  await new Promise((r) => setTimeout(r, 0));
  const up = calls.find((c) => c.kind === 'upload')!;
  const rm = calls.find((c) => c.kind === 'remove')!;
  assert.equal(`${rm.name}/${rm.args[0]}`, up.name);
});

test('oversized images are refused before uploading', async () => {
  const { client, calls } = fakeClient({ data: null, error: null });
  const ds = createSupabaseDataSource(client, { getUserLocation: () => ({ latitude: 0, longitude: 0 }) });
  await assert.rejects(ds.addPortfolioPhoto('b1', jpeg(6 * 1024 * 1024)), isCode('invalid_input'));
  assert.equal(calls.filter((c) => c.kind === 'upload').length, 0);
});

test('demo mode: barber manages own photos only; customers cannot', async () => {
  __resetMockData();
  await mockAuth.signIn('adam@example.com', DEMO_PASSWORD);
  const before = (await api.getBarber(DEMO_BARBER_ID))!.portfolio.length;
  const item = await api.addPortfolioPhoto(DEMO_BARBER_ID, jpeg(), 'New');
  assert.ok(item.imageUrl.startsWith('data:image/jpeg;base64,'));
  assert.equal((await api.getBarber(DEMO_BARBER_ID))!.portfolio.length, before + 1);
  const withCover = await api.setBarberImage(DEMO_BARBER_ID, 'cover', jpeg());
  assert.ok(withCover.coverUrl.startsWith('data:'));
  await api.removePortfolioPhoto(DEMO_BARBER_ID, item.id);
  assert.equal((await api.getBarber(DEMO_BARBER_ID))!.portfolio.length, before);
  await assert.rejects(api.addPortfolioPhoto('b0000000-0000-4000-8000-000000000002', jpeg()), isCode('forbidden'));
  await assert.rejects(api.addPortfolioPhoto(DEMO_BARBER_ID, jpeg(6 * 1024 * 1024)), isCode('invalid_input'));

  await mockAuth.signOut();
  await mockAuth.signIn('oskar.holm@example.com', DEMO_PASSWORD);
  await assert.rejects(api.setBarberImage(DEMO_BARBER_ID, 'avatar', jpeg()), isCode('forbidden'));
  const me = await api.setMyAvatar(jpeg());
  assert.ok(me.avatarUrl?.startsWith('data:'));
  assert.equal((await api.setMyAvatar(null)).avatarUrl, undefined);
});
