import type { DataSource } from './dataSource';
import { mockDataSource } from './mockDataSource';

/**
 * Active data source. Phase 4 switches this to the Supabase implementation
 * (selected via EXPO_PUBLIC_DATA_SOURCE) without touching any screen.
 */
export const api: DataSource = mockDataSource;
export { DataSourceError } from './dataSource';
export type { DataSource } from './dataSource';
