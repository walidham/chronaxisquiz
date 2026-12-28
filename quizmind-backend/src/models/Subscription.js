import mongoose from 'mongoose';

const aiReservationSchema = new mongoose.Schema(
  {
    reservationId: { type: String, required: true },
    reservedCount: { type: Number, required: true },
    status: { type: String, enum: ['reserved', 'settled'], default: 'reserved', required: true },
    generatedCount: { type: Number, default: null },
    settledAt: { type: Date, default: null },
  },
  { _id: false }
);

const subscriptionSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    plan: { type: String, enum: ['free', 'pro', 'pro_max'], default: 'free', required: true },
    status: { type: String, enum: ['active', 'expired'], default: 'active', required: true },
    periodKey: { type: String, required: true },
    periodStart: { type: Date, required: true },
    periodEnd: { type: Date, required: true },
    usedQuestions: { type: Number, min: 0, default: 0 },
    aiReservations: { type: [aiReservationSchema], default: [] },
    lastPayment: { type: mongoose.Schema.Types.ObjectId, ref: 'Payment', default: null },
    lastUpdatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    updateSource: { type: String, enum: ['system', 'konnect', 'admin'], default: 'system' },
  },
  { timestamps: true }
);

export const Subscription = mongoose.model('Subscription', subscriptionSchema);
