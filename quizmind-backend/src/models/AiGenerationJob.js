import mongoose from 'mongoose';

const generationInputSchema = new mongoose.Schema(
  {
    topic: { type: String, required: true, maxlength: 200 },
    count: { type: Number, required: true, min: 1, max: 20 },
    difficulty: { type: String, enum: ['facile', 'moyen', 'difficile'], required: true },
    language: { type: String, enum: ['fr', 'en', 'ar'], required: true },
    context: { type: String, maxlength: 12000 },
  },
  { _id: false }
);

const aiGenerationJobSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    status: {
      type: String,
      enum: [
        'preparing',
        'reserving',
        'queued',
        'processing',
        'settling_success',
        'settling_failure',
        'finalizing_success',
        'finalizing_failure',
        'completed',
        'failed',
      ],
      required: true,
    },
    input: { type: generationInputSchema, required: true },
    subscriptionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subscription' },
    periodKey: { type: String },
    reservedCount: { type: Number, min: 1, max: 20 },
    generatedCount: { type: Number, min: 0, max: 20, default: 0 },
    draft: { type: mongoose.Schema.Types.Mixed },
    usage: { type: mongoose.Schema.Types.Mixed },
    failureMessage: { type: String, maxlength: 500 },
    startedAt: { type: Date },
    finishedAt: { type: Date },
    expiresAt: { type: Date, default: null },
  },
  { timestamps: true }
);

aiGenerationJobSchema.index({ status: 1, createdAt: 1 });
aiGenerationJobSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const AiGenerationJob = mongoose.model('AiGenerationJob', aiGenerationJobSchema);
