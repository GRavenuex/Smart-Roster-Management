import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/errorHandler.js';
import {
  createWorkingRuleSchema,
  updateWorkingRuleSchema,
} from '../validators/workingRuleValidator.js';
import * as workingRuleController from '../controllers/workingRuleController.js';

const router = Router();

router.use(requireAuth);
router.get('/', workingRuleController.list);
router.get('/:id', workingRuleController.getById);
router.post('/', validateBody(createWorkingRuleSchema), workingRuleController.create);
router.patch(
  '/:id',
  validateBody(updateWorkingRuleSchema),
  workingRuleController.update
);
router.delete('/:id', workingRuleController.remove);

export default router;
