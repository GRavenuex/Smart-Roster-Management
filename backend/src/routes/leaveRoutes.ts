import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/errorHandler.js';
import { createLeaveSchema, updateLeaveSchema } from '../validators/leaveValidator.js';
import * as leaveController from '../controllers/leaveController.js';

const router = Router();

router.use(requireAuth);
router.get('/', leaveController.list);
router.get('/:id', leaveController.getById);
router.post('/', validateBody(createLeaveSchema), leaveController.create);
router.patch('/:id', validateBody(updateLeaveSchema), leaveController.update);
router.delete('/:id', leaveController.remove);

export default router;
