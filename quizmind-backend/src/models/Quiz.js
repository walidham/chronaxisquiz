import mongoose from 'mongoose';

const questionSchema = new mongoose.Schema(
  {
    text: { type: String, required: true, trim: true, maxlength: 500 },
    choices: {
      type: [{ type: String, trim: true, maxlength: 200 }],
      validate: [(v) => v.length >= 2 && v.length <= 8, 'Une question doit avoir entre 2 et 8 choix'],
    },
    type: { type: String, enum: ['single', 'multiple'], default: 'single' },
    correctIndices: {
      type: [{ type: Number, min: 0, max: 7 }],
      default: undefined,
      validate: [(v) => !v || new Set(v).size === v.length, 'Les bonnes réponses doivent être différentes'],
    },
    correctIndex: { type: Number, min: 0, max: 7 },
    duration: { type: Number, default: 20, min: 5, max: 120 }, // secondes
    explanation: { type: String, trim: true, maxlength: 500, default: '' },
  },
  { _id: true }
);

const quizSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 150 },
    description: { type: String, trim: true, maxlength: 500, default: '' },
    language: { type: String, enum: ['fr', 'en', 'ar'], default: 'fr' },
    difficulty: { type: String, enum: ['facile', 'moyen', 'difficile'], default: 'moyen' },
    isPublic: { type: Boolean, default: false },
    examMode: { type: Boolean, default: false },
    examDurationMinutes: { type: Number, default: 60, min: 5, max: 240 },
    examAccessMode: { type: String, enum: ['direct', 'approval'], default: 'direct' },
    source: { type: String, enum: ['manual', 'ai', 'pdf'], default: 'manual' },
    questions: {
      type: [questionSchema],
      validate: [(v) => v.length >= 1 && v.length <= 100, 'Un quiz doit contenir entre 1 et 100 questions'],
    },
  },
  { timestamps: true }
);

export const Quiz = mongoose.model('Quiz', quizSchema);
