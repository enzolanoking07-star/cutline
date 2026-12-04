import { demoProfiles } from '@/data/mockData';
import type { Profile } from '@/types/models';
import { DataSourceError } from '../dataSource';

/**
 * In-memory "server" state for demo mode: registered profiles and the signed-in user.
 * Shared by mockAuth and mockDataSource so they behave like one backend.
 */
export const mockProfiles = new Map<string, Profile>(demoProfiles.map((p) => [p.id, { ...p }]));

let currentUserId: string | null = null;

export const mockSession = {
  get userId() {
    return currentUserId;
  },
  set(userId: string | null) {
    currentUserId = userId;
  },
  requireUser(): Profile {
    const p = currentUserId ? mockProfiles.get(currentUserId) : undefined;
    if (!p) throw new DataSourceError('not_authenticated', 'Please sign in to continue.');
    return p;
  },
};
