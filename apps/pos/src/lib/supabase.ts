import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const envUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const envKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

const savedUrl =
  typeof localStorage !== 'undefined'
    ? localStorage.getItem('simora_pos_supabase_url') || undefined
    : undefined;
const savedKey =
  typeof localStorage !== 'undefined'
    ? localStorage.getItem('simora_pos_supabase_anon_key') || undefined
    : undefined;

const supabaseUrl = envUrl || savedUrl || 'https://offline-placeholder.supabase.co';
const supabaseAnonKey = envKey || savedKey || 'offline-placeholder-anon-key';

export const isSupabaseConfigured = Boolean((envUrl || savedUrl) && (envKey || savedKey));

if (!isSupabaseConfigured) {
  console.warn(
    '[SimoraPOS] Supabase URL/Key not configured yet — running in local offline mode.'
  );
}

export const supabase: SupabaseClient = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
  },
  realtime: {
    params: {
      eventsPerSecond: 2,
    },
  },
});

export default supabase;
