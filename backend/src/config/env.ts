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
const originSet = new Set(
  rawOrigins
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)
);
if (process.env.VERCEL_URL) {
  originSet.add(`https://${process.env.VERCEL_URL}`);
}
if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
  originSet.add(`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`);
}

export const env: EnvConfig = {
  port: Number(process.env.PORT) || 5000,
  supabaseUrl: (process.env.SUPABASE_URL || '').trim(),
  supabaseAnonKey: (process.env.SUPABASE_ANON_KEY || '').trim(),
  frontendOrigins: Array.from(originSet),
  nodeEnv: process.env.NODE_ENV || 'development',
};

export function isSupabaseConfigured(): boolean {
  return Boolean(env.supabaseUrl && env.supabaseAnonKey);
}
