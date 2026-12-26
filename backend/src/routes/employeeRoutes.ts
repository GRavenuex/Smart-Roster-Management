import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/errorHandler.js';
import {
  createEmployeeSchema,
  updateEmployeeSchema,
} from '../validators/employeeValidator.js';
import { createAvailabilitySchema } from '../validators/availabilityValidator.js';
import * as employeeController from '../controllers/employeeController.js';
import * as availabilityController from '../controllers/availabilityController.js';

const router = Router();

router.use(requireAuth);
router.get('/', employeeController.list);
router.get('/:id', employeeController.getById);
router.post('/', validateBody(createEmployeeSchema), employeeController.create);
router.patch('/:id', validateBody(updateEmployeeSchema), employeeController.update);
router.delete('/:id', employeeController.remove);

// Nested availability endpoints per API specification
router.get('/:id/availability', availabilityController.listForEmployee);
router.post(
  '/:id/availability',
  validateBody(createAvailabilitySchema),
  availabilityController.createForEmployee
);

export default router;
