import { z } from 'zod';

const language = z.enum(['fr', 'en', 'ar']);
const difficulty = z.enum(['facile', 'moyen', 'difficile']);

export const registerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8, 'Le mot de passe doit contenir au moins 8 caractères').max(128),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
});

export const questionSchema = z
  .object({
    text: z.string().trim().min(5).max(500),
    choices: z.array(z.string().trim().min(1).max(200)).min(2, 'Une question doit avoir au moins 2 choix').max(8, 'Une question ne peut pas dépasser 8 choix'),
    type: z.enum(['single', 'multiple']).default('single'),
    correctIndices: z.array(z.number().int().min(0).max(7)).max(8).optional(),
    correctIndex: z.number().int().min(0).max(7).optional(),
    duration: z.number().int().min(5).max(120).default(20),
    explanation: z.string().trim().max(500).optional().default(''),
  })
  .refine((q) => new Set(q.choices.map((c) => c.toLowerCase())).size === q.choices.length, {
    message: 'Les choix doivent être différents',
    path: ['choices'],
  })
  .refine((q) => {
    const indices = q.correctIndices ?? (q.correctIndex === undefined ? [] : [q.correctIndex]);
    return (
      indices.length >= (q.type === 'multiple' ? 2 : 1) &&
      indices.length <= (q.type === 'multiple' ? 8 : 1) &&
      new Set(indices).size === indices.length &&
      indices.every((index) => index < q.choices.length)
    );
  }, {
    message: 'Sélectionnez une bonne réponse en choix unique, ou au moins deux en choix multiples',
    path: ['correctIndices'],
  });

export const quizSchema = z.object({
  title: z.string().trim().min(2).max(150),
  description: z.string().trim().max(500).optional().default(''),
  language: language.default('fr'),
  difficulty: difficulty.default('moyen'),
  isPublic: z.boolean().default(false),
  examMode: z.boolean().default(false),
  examDurationMinutes: z.number().int().min(5).max(240).default(60),
  examAccessMode: z.enum(['direct', 'approval']).default('direct'),
  source: z.enum(['manual', 'ai', 'pdf']).default('manual'),
  questions: z.array(questionSchema).min(1).max(100),
}).refine((quiz) => !quiz.examMode || quiz.isPublic, {
  message: 'Un examen doit être publié pour être accessible aux candidats.',
  path: ['isPublic'],
});

export const generateSchema = z.object({
  topic: z.string().trim().min(2).max(200),
  count: z.number().int().min(1).max(20).default(10),
  difficulty: difficulty.default('moyen'),
  language: language.default('fr'),
  // Texte de cours optionnel : le QCM sera généré à partir de ce contenu
  context: z.string().trim().max(12000).optional(),
});

export const regenerateSchema = z.object({
  topic: z.string().trim().min(2).max(200),
  difficulty: difficulty.default('moyen'),
  language: language.default('fr'),
  context: z.string().trim().max(12000).optional(),
  // Questions déjà présentes, pour éviter les doublons
  avoid: z.array(z.string().trim().max(500)).max(50).default([]),
});

export const checkoutSchema = z.object({
  plan: z.enum(['pro', 'pro_max']),
});

export const adminPlanSchema = z.object({
  plan: z.enum(['free', 'pro', 'pro_max']),
});

export const createSessionSchema = z.object({
  quizId: z.string().regex(/^[a-f\d]{24}$/i, 'Identifiant de quiz invalide'),
});

export const publicAttemptSchema = z.object({
  answers: z.array(z.array(z.number().int().min(0).max(7)).max(8)).min(1).max(100),
});

export const publicQuizSearchSchema = z.object({
  q: z.string().trim().max(100).optional(),
  language: language.optional(),
  difficulty: difficulty.optional(),
});

export const createExamAttemptSchema = z.object({
  firstName: z.string().trim().min(2).max(80),
  lastName: z.string().trim().min(2).max(80),
  email: z.string().trim().toLowerCase().email().max(254),
  consent: z.literal(true),
});

export const saveExamAnswerSchema = z.object({
  questionIndex: z.number().int().min(0).max(99),
  selectedIndices: z.array(z.number().int().min(0).max(7)).max(8),
});
