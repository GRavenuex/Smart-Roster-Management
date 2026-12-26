import { Router } from 'express';
import { isSupabaseConfigured } from '../config/env.js';
import { sendSuccess } from '../utils/apiResponse.js';

const router = Router();

router.get('/', (_req, res) => {
  sendSuccess(
    res,
    {
      status: 'ok',
      service: 'smart-roster-api',
      phase: 1,
      supabaseConfigured: isSupabaseConfigured(),
      timestamp: new Date().toISOString(),
    },
    'API is healthy.'
  );
});

export default router;
