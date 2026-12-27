import mongoose from 'mongoose';

const questionSchema = new mongoose.Schema(
  {
    text: { type: String, required: true },
    choices: [{ type: String, required: true }],
    type: { type: String, enum: ['single', 'multiple'], default: 'single' },
    correctIndices: { type: [Number], default: undefined },
    correctIndex: Number,
    explanation: { type: String, default: '' },
  },
  { _id: false }
);

const answerSchema = new mongoose.Schema(
  {
    selectedIndices: { type: [Number], default: [] },
  },
  { _id: false }
);

const examAttemptSchema = new mongoose.Schema(
  {
    quiz: { type: mongoose.Schema.Types.ObjectId, ref: 'Quiz', required: true, index: true },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    quizTitle: { type: String, required: true },
    candidate: {
      firstName: { type: String, required: true, trim: true, maxlength: 80 },
      lastName: { type: String, required: true, trim: true, maxlength: 80 },
      email: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
    },
    status: {
      type: String,
      enum: ['pending', 'in_progress', 'submitted', 'expired', 'rejected'],
      required: true,
      index: true,
    },
    questions: { type: [questionSchema], required: true },
    answers: { type: [answerSchema], required: true },
    durationMinutes: { type: Number, required: true },
    accessTokenHash: { type: String, required: true, select: false, unique: true },
    consentedAt: { type: Date, required: true },
    startedAt: Date,
    expiresAt: Date,
    submittedAt: Date,
    score: { type: Number, min: 0 },
    percentage: { type: Number, min: 0, max: 100 },
  },
  { timestamps: true }
);

examAttemptSchema.index({ owner: 1, createdAt: -1 });

export const ExamAttempt = mongoose.model('ExamAttempt', examAttemptSchema);
