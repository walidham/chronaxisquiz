import { Router } from 'express';
import * as c from '../controllers/exam.controller.js';
import { protect } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { createExamAttemptSchema, saveExamAnswerSchema } from '../validators/schemas.js';

const router = Router();

router.get('/quizzes/:quizId', c.getPublicExamInfo);
router.post('/quizzes/:quizId/attempts', validate(createExamAttemptSchema), c.createAttempt);
router.get('/attempts/:id', c.getCandidateAttempt);
router.put('/attempts/:id/answers', validate(saveExamAnswerSchema), c.saveAnswer);
router.post('/attempts/:id/submit', c.submitAttempt);

router.get('/teacher/attempts', protect, c.listTeacherAttempts);
router.post('/teacher/attempts/:id/approve', protect, c.approveAttempt);
router.post('/teacher/attempts/:id/reject', protect, c.rejectAttempt);

export default router;
