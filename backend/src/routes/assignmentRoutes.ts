import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/errorHandler.js';
import {
  createAssignmentSchema,
  updateAssignmentSchema,
} from '../validators/assignmentValidator.js';
import * as assignmentController from '../controllers/assignmentController.js';

const router = Router();

router.use(requireAuth);
router.get('/', assignmentController.list);
router.get('/:id', assignmentController.getById);
router.post('/', validateBody(createAssignmentSchema), assignmentController.create);
router.patch('/:id', validateBody(updateAssignmentSchema), assignmentController.update);
router.delete('/:id', assignmentController.remove);

export default router;
