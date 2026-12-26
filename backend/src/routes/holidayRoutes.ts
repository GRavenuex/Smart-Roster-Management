import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/errorHandler.js';
import {
  createHolidaySchema,
  updateHolidaySchema,
} from '../validators/holidayValidator.js';
import * as holidayController from '../controllers/holidayController.js';

const router = Router();

router.use(requireAuth);
router.get('/', holidayController.list);
router.post('/', validateBody(createHolidaySchema), holidayController.create);
router.patch('/:id', validateBody(updateHolidaySchema), holidayController.update);
router.delete('/:id', holidayController.remove);

export default router;
