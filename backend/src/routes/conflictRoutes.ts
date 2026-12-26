import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/errorHandler.js';
import { applyRecommendationSchema } from '../validators/rosterValidator.js';
import * as rosterController from '../controllers/rosterController.js';

const router = Router();

router.use(requireAuth);
router.get('/:id', rosterController.getConflict);
router.get('/:id/recommendations', rosterController.getRecommendations);
router.post(
  '/:id/apply-recommendation',
  validateBody(applyRecommendationSchema),
  rosterController.applyRecommendation
);

export default router;
