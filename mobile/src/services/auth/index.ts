import { supabase } from '@/lib/supabase';
import { dataSourceName } from '../index';
import type { AuthService } from './authService';
import { mockAuth } from './mockAuth';
import { createSupabaseAuth } from './supabaseAuth';

/** Auth follows the data source: demo accounts with demo data, Supabase Auth with Supabase. */
export const auth: AuthService = dataSourceName === 'supabase' && supabase ? createSupabaseAuth(supabase) : mockAuth;

export { AuthError } from './authService';
export type { AuthErrorCode, AuthService, AuthUser, SignUpInput, SignUpRole } from './authService';
