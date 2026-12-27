import { Router } from 'express';
import * as c from '../controllers/quiz.controller.js';
import { protect } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { publicAttemptSchema, quizSchema } from '../validators/schemas.js';
import { HttpError } from '../utils/httpError.js';
import multer from 'multer';

const router = Router();
router.get('/discover', c.searchPublic);
router.get('/discover/:id', c.getPublicQuiz);
router.post('/discover/:id/submit', validate(publicAttemptSchema), c.submitPublicAttempt);

const uploadPdf = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter(_req, file, callback) {
    if (!file.originalname.toLowerCase().endsWith('.pdf')) {
      callback(new HttpError(400, 'Seuls les fichiers PDF peuvent être importés.'));
      return;
    }
    callback(null, true);
  },
});

router.use(protect);
router.get('/', c.listMine);
router.get('/public', c.listPublic);
router.post('/import-pdf', uploadPdf.single('file'), c.importPdf);
router.post('/', validate(quizSchema), c.create);
router.get('/:id', c.getOne);
router.put('/:id', validate(quizSchema), c.update);
router.delete('/:id', c.remove);
router.post('/:id/duplicate', c.duplicate);
export default router;
