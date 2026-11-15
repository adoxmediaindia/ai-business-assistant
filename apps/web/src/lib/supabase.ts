import { createClient, SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';

let supabaseBrowserClient: SupabaseClient | null = null;

/**
 * Returns a browser-safe Supabase client.
 * SECURITY: Only uses the public anon key. NEVER uses service role credentials!
 */
export function getBrowserSupabaseClient(): SupabaseClient | null {
  if (typeof window === 'undefined') return null;
  if (supabaseBrowserClient) return supabaseBrowserClient;

  if (supabaseUrl && supabaseAnonKey && !supabaseAnonKey.includes('[YOUR-')) {
    supabaseBrowserClient = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    });
    return supabaseBrowserClient;
  }

  return null;
}
