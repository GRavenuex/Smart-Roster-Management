import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/errorHandler.js';
import { createPodSchema, updatePodSchema } from '../validators/podValidator.js';
import * as podController from '../controllers/podController.js';

const router = Router();

router.use(requireAuth);
router.get('/', podController.list);
router.get('/:id', podController.getById);
router.post('/', validateBody(createPodSchema), podController.create);
router.patch('/:id', validateBody(updatePodSchema), podController.update);
router.delete('/:id', podController.remove);

export default router;
