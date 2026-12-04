import { DEMO_USER_LOCATION } from '@/data/mockData';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import type { DataSource } from './dataSource';
import { mockDataSource } from './mockDataSource';
import { createSupabaseDataSource } from './supabase/supabaseDataSource';

/**
 * Active data source, chosen at build time:
 *   EXPO_PUBLIC_DATA_SOURCE=mock      in-memory demo data (default)
 *   EXPO_PUBLIC_DATA_SOURCE=supabase  real backend (needs EXPO_PUBLIC_SUPABASE_URL + _ANON_KEY)
 * Screens only ever import `api`, so switching needs no UI changes.
 */
const requested = process.env.EXPO_PUBLIC_DATA_SOURCE === 'supabase' ? 'supabase' : 'mock';

if (requested === 'supabase' && !isSupabaseConfigured) {
  console.warn('[data] EXPO_PUBLIC_DATA_SOURCE=supabase but Supabase URL/key are missing. Falling back to demo data.');
}

export const dataSourceName: 'mock' | 'supabase' = requested === 'supabase' && supabase ? 'supabase' : 'mock';

export const api: DataSource =
  dataSourceName === 'supabase' && supabase
    ? createSupabaseDataSource(supabase, { getUserLocation: () => DEMO_USER_LOCATION, supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL })
    : mockDataSource;

export { DataSourceError } from './dataSource';
export type { DataSource, DataSourceErrorCode } from './dataSource';
