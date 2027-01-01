import { LocalDemoPortalRepository } from './localDemoRepository';
import { SupabasePortalRepository } from './supabaseRepository';
import type { PortalRepository } from './types';

let cachedRepo: PortalRepository | null = null;

export function getPortalRepository(): PortalRepository {
  if (cachedRepo) return cachedRepo;

  const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
  const anonKey = (
    (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined) ||
    (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)
  )?.trim();

  if (supabaseUrl && anonKey) {
    cachedRepo = new SupabasePortalRepository(supabaseUrl, anonKey);
  } else {
    cachedRepo = new LocalDemoPortalRepository();
  }
  return cachedRepo;
}
