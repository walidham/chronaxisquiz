import { Router } from 'express';
import * as c from '../controllers/session.controller.js';
import { protect } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { createSessionSchema } from '../validators/schemas.js';

const router = Router();
// Publique : vérifier qu'un PIN correspond à une partie en attente
router.get('/pin/:pin', c.pinInfo);

router.use(protect);
router.post('/', validate(createSessionSchema), c.createSession);
router.get('/', c.listMine);
router.get('/:id/results', c.getResults);
router.get('/:id/export.csv', c.exportCsv);
export default router;
