import { Router } from 'express';
import * as c from '../controllers/adminBilling.controller.js';
import { protect, restrictTo } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { adminPlanSchema } from '../validators/schemas.js';

const router = Router();
router.use(protect, restrictTo('admin'));
router.get('/teachers', c.listTeachers);
router.patch('/teachers/:id/plan', validate(adminPlanSchema), c.updateTeacherPlan);
export default router;
