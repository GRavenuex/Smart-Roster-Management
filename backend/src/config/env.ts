import dotenv from 'dotenv';

dotenv.config();

export interface EnvConfig {
  port: number;
  supabaseUrl: string;
  supabaseAnonKey: string;
  frontendOrigins: string[];
  nodeEnv: string;
}

const rawOrigins = process.env.FRONTEND_URL || 'http://localhost:5173';

export const env: EnvConfig = {
  port: Number(process.env.PORT) || 5000,
  supabaseUrl: (process.env.SUPABASE_URL || '').trim(),
  supabaseAnonKey: (process.env.SUPABASE_ANON_KEY || '').trim(),
  frontendOrigins: rawOrigins
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  nodeEnv: process.env.NODE_ENV || 'development',
};

export function isSupabaseConfigured(): boolean {
  return Boolean(env.supabaseUrl && env.supabaseAnonKey);
}
