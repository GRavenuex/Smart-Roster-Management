import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/errorHandler.js';
import {
  createBrandProcessSchema,
  updateBrandProcessSchema,
} from '../validators/brandProcessValidator.js';
import * as brandProcessController from '../controllers/brandProcessController.js';

const router = Router();

router.use(requireAuth);
router.get('/', brandProcessController.list);
router.post('/', validateBody(createBrandProcessSchema), brandProcessController.create);
router.patch(
  '/:id',
  validateBody(updateBrandProcessSchema),
  brandProcessController.update
);
router.delete('/:id', brandProcessController.remove);

export default router;
