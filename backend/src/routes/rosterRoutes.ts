import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/errorHandler.js';
import {
  createAllocationSchema,
  entryEditSchema,
  generateRosterSchema,
  publishRosterSchema,
  regenerateRosterSchema,
  updateAllocationSchema,
} from '../validators/rosterValidator.js';
import * as rosterController from '../controllers/rosterController.js';

const router = Router();

router.use(requireAuth);

router.get('/', rosterController.list);
router.post('/generate', validateBody(generateRosterSchema), rosterController.generate);
router.get('/:id', rosterController.getById);
router.post('/:id/regenerate', validateBody(regenerateRosterSchema), rosterController.regenerate);
router.post('/:id/validate', rosterController.validate);
router.post('/:id/publish', validateBody(publishRosterSchema), rosterController.publish);
router.post('/:id/revise', rosterController.revise);

// Entries
router.get('/:id/entries', rosterController.listEntries);
router.get('/:id/entries/:entryId', rosterController.getEntry);
router.post(
  '/:id/entries/:entryId/preview',
  validateBody(entryEditSchema),
  rosterController.previewEntry
);
router.patch(
  '/:id/entries/:entryId',
  validateBody(entryEditSchema),
  rosterController.updateEntry
);

// Allocations
router.get('/:id/allocations', rosterController.listAllocations);
router.post(
  '/:id/allocations',
  validateBody(createAllocationSchema),
  rosterController.createAllocation
);
router.patch(
  '/:id/allocations/:allocationId',
  validateBody(updateAllocationSchema),
  rosterController.updateAllocation
);
router.delete('/:id/allocations/:allocationId', rosterController.deleteAllocation);

// Coverage, reports & summary
router.get('/:id/coverage', rosterController.getCoverage);
router.get('/:id/coverage/brands', rosterController.getBrandCoverage);
router.get('/:id/coverage/processes', rosterController.getProcessCoverage);
router.get('/:id/summary', rosterController.getSummary);
router.get('/:id/reports', rosterController.getReports);

// Roster-scoped conflicts
router.get('/:id/conflicts', rosterController.listConflicts);

export default router;
