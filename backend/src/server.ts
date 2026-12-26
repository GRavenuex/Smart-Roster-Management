import { createApp } from './app.js';
import { env, isSupabaseConfigured } from './config/env.js';

const app = createApp();

if (!process.env.VERCEL) {
  app.listen(env.port, '0.0.0.0', () => {
    console.log(`Smart Roster API running on http://0.0.0.0:${env.port}`);
    if (!isSupabaseConfigured()) {
      console.warn(
        'Warning: SUPABASE_URL / SUPABASE_ANON_KEY are not set. Health check works, but protected routes will return 503 until configured in backend/.env.'
      );
    }
  });
}

export default app;
