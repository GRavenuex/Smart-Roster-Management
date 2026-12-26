import { Router } from 'express';
import healthRoutes from './healthRoutes.js';
import dashboardRoutes from './dashboardRoutes.js';
import employeeRoutes from './employeeRoutes.js';
import availabilityRoutes from './availabilityRoutes.js';
import podRoutes from './podRoutes.js';
import brandRoutes from './brandRoutes.js';
import processRoutes from './processRoutes.js';
import brandProcessRoutes from './brandProcessRoutes.js';
import assignmentRoutes from './assignmentRoutes.js';
import workingRuleRoutes from './workingRuleRoutes.js';
import leaveRoutes from './leaveRoutes.js';
import holidayRoutes from './holidayRoutes.js';
import rosterRoutes from './rosterRoutes.js';
import conflictRoutes from './conflictRoutes.js';

const router = Router();

router.use('/health', healthRoutes);
router.use('/dashboard', dashboardRoutes);
router.use('/employees', employeeRoutes);
router.use('/availability', availabilityRoutes);
router.use('/pods', podRoutes);
router.use('/brands', brandRoutes);
router.use('/processes', processRoutes);
router.use('/brand-processes', brandProcessRoutes);
router.use('/assignments', assignmentRoutes);
router.use('/working-rules', workingRuleRoutes);
router.use('/leaves', leaveRoutes);
router.use('/holidays', holidayRoutes);
router.use('/rosters', rosterRoutes);
router.use('/conflicts', conflictRoutes);

export default router;
