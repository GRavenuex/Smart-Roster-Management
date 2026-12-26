import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import * as dashboardController from '../controllers/dashboardController.js';

const router = Router();

router.use(requireAuth);
router.get('/summary', dashboardController.getSummary);

export default router;
