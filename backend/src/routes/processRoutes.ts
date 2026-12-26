import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/errorHandler.js';
import {
  createProcessSchema,
  updateProcessSchema,
} from '../validators/processValidator.js';
import * as processController from '../controllers/processController.js';

const router = Router();

router.use(requireAuth);
router.get('/', processController.list);
router.get('/:id', processController.getById);
router.post('/', validateBody(createProcessSchema), processController.create);
router.patch('/:id', validateBody(updateProcessSchema), processController.update);
router.delete('/:id', processController.remove);

export default router;
