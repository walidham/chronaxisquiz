import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import * as c from '../controllers/billing.controller.js';
import { protect } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { checkoutSchema } from '../validators/schemas.js';

const router = Router();
const paymentStatusLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  limit: 15,
  keyGenerator: (req) => req.user.id,
  validate: { keyGeneratorIpFallback: false },
  message: { message: 'Trop de vérifications de paiement, réessayez dans quelques minutes.' },
});

router.get('/konnect/webhook', c.konnectWebhook);
router.use(protect);
router.get('/me', c.getMyBilling);
router.post('/checkout', validate(checkoutSchema), c.startCheckout);
router.get('/payments/:id', paymentStatusLimiter, c.getPaymentStatus);
export default router;
