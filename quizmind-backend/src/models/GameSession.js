import mongoose from 'mongoose';

const answerSchema = new mongoose.Schema(
  {
    questionIndex: Number,
    choiceIndex: Number,
    choiceIndices: [Number],
    correct: Boolean,
    timeMs: Number,
    points: Number,
  },
  { _id: false }
);

const playerSchema = new mongoose.Schema(
  {
    nickname: { type: String, required: true },
    score: { type: Number, default: 0 },
    answers: [answerSchema],
  },
  { _id: false }
);

// Copie figée du quiz au moment de la session : modifier le quiz ensuite n'altère pas les résultats.
const snapshotQuestionSchema = new mongoose.Schema(
  {
    text: String,
    choices: [String],
    type: { type: String, enum: ['single', 'multiple'], default: 'single' },
    correctIndices: [Number],
    correctIndex: Number,
    duration: Number,
    explanation: String,
  },
  { _id: false }
);

const gameSessionSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    quiz: { type: mongoose.Schema.Types.ObjectId, ref: 'Quiz', required: true },
    quizTitle: { type: String, required: true },
    questions: [snapshotQuestionSchema],
    pin: { type: String, required: true, index: true },
    status: { type: String, enum: ['lobby', 'running', 'ended'], default: 'lobby' },
    players: [playerSchema],
    startedAt: Date,
    endedAt: Date,
  },
  { timestamps: true }
);

export const GameSession = mongoose.model('GameSession', gameSessionSchema);
