import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import * as c from '../controllers/ai.controller.js';
import { protect } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { generateSchema, regenerateSchema } from '../validators/schemas.js';

// Limite l'usage de l'IA (coût) : 20 appels par 15 minutes et par utilisateur
const aiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  keyGenerator: (req) => req.user?.id || req.ip,
  validate: { keyGeneratorIpFallback: false },
  message: { message: "Trop de générations IA, réessayez dans quelques minutes." },
});

const aiStatusLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  keyGenerator: (req) => req.user?.id || req.ip,
  validate: { keyGeneratorIpFallback: false },
  message: { message: 'Trop de vérifications de génération, patientez un instant.' },
});

const router = Router();
router.use(protect);
router.post('/generate-quiz', aiLimiter, validate(generateSchema), c.generateQuiz);
router.get('/generate-quiz/:jobId', aiStatusLimiter, c.getGenerationJob);
router.post('/regenerate-question', aiLimiter, validate(regenerateSchema), c.regenerateQuestion);
export default router;
