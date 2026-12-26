import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/errorHandler.js';
import { updateAvailabilitySchema } from '../validators/availabilityValidator.js';
import * as availabilityController from '../controllers/availabilityController.js';

const router = Router();

router.use(requireAuth);
router.patch('/:id', validateBody(updateAvailabilitySchema), availabilityController.update);
router.delete('/:id', availabilityController.remove);

export default router;
