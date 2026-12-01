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

const router = Router();
router.use(protect, aiLimiter);
router.post('/generate-quiz', validate(generateSchema), c.generateQuiz);
router.post('/regenerate-question', validate(regenerateSchema), c.regenerateQuestion);
export default router;
