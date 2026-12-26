import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { env, isSupabaseConfigured } from './env.js';
import { AppError } from '../utils/AppError.js';

/**
 * Creates a request-scoped Supabase client authenticated with the caller's
 * bearer access token so all database queries execute under PostgreSQL RLS.
 */
export function createUserSupabaseClient(accessToken: string): SupabaseClient {
  if (!isSupabaseConfigured()) {
    throw new AppError(
      'Supabase is not configured on the server. Set SUPABASE_URL and SUPABASE_ANON_KEY in backend/.env.',
      503
    );
  }

  return createClient(env.supabaseUrl, env.supabaseAnonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });
}

/**
 * Creates an unauthenticated Supabase client strictly for verifying JWTs via
 * supabase.auth.getUser(token).
 */
export function createAnonSupabaseClient(): SupabaseClient {
  if (!isSupabaseConfigured()) {
    throw new AppError(
      'Supabase is not configured on the server. Set SUPABASE_URL and SUPABASE_ANON_KEY in backend/.env.',
      503
    );
  }

  return createClient(env.supabaseUrl, env.supabaseAnonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
