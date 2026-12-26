import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/errorHandler.js';
import { createBrandSchema, updateBrandSchema } from '../validators/brandValidator.js';
import * as brandController from '../controllers/brandController.js';

const router = Router();

router.use(requireAuth);
router.get('/', brandController.list);
router.get('/:id', brandController.getById);
router.post('/', validateBody(createBrandSchema), brandController.create);
router.patch('/:id', validateBody(updateBrandSchema), brandController.update);
router.delete('/:id', brandController.remove);

export default router;
