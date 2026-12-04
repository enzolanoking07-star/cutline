// Supabase Edge Function: delete-account
//
// Permanently deletes the CALLING user's account (GDPR right to erasure; required by
// App Store / Google Play for apps with sign-up).
//
// Security:
//  * The caller is identified only from their own JWT (Authorization header): a user
//    can never delete someone else's account; no user id is accepted from the body.
//  * The service-role key exists only here, as a Supabase Function secret
//    (SUPABASE_SERVICE_ROLE_KEY is provided automatically). It is never in the app.
//
// Deploy:  supabase functions deploy delete-account
// Effects: prepare_account_deletion() cancels future bookings and suspends/anonymises a
//          barber profile; then the auth user is deleted (profile cascades; booking
//          history is kept without the personal link).

import { createClient } from 'jsr:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });

  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) return json(401, { error: 'not_authenticated' });

  const url = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !anonKey || !serviceKey) return json(500, { error: 'server_misconfigured' });

  // 1. Who is calling? Verified by Supabase Auth from the caller's own token.
  const asUser = createClient(url, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });
  const { data: userData, error: userError } = await asUser.auth.getUser();
  if (userError || !userData.user) return json(401, { error: 'not_authenticated' });
  const userId = userData.user.id;

  // 2. Privileged operations with the service role.
  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });

  const { error: prepError } = await admin.rpc('prepare_account_deletion', { p_user_id: userId });
  if (prepError) {
    console.error('prepare_account_deletion failed', prepError);
    return json(500, { error: 'deletion_failed' });
  }

  // Remove the user's uploaded files (avatars/portfolio live under "<userId>/").
  for (const bucket of ['avatars', 'portfolio']) {
    const { data: files } = await admin.storage.from(bucket).list(userId, { limit: 1000 });
    if (files?.length) {
      await admin.storage.from(bucket).remove(files.map((f) => `${userId}/${f.name}`));
    }
  }

  const { error: deleteError } = await admin.auth.admin.deleteUser(userId);
  if (deleteError) {
    console.error('deleteUser failed', deleteError);
    return json(500, { error: 'deletion_failed' });
  }

  return json(200, { deleted: true });
});
