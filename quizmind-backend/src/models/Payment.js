import mongoose from 'mongoose';

const paymentSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    plan: { type: String, enum: ['pro', 'pro_max'], required: true },
    provider: { type: String, enum: ['konnect'], default: 'konnect', required: true },
    amountMillimes: { type: Number, required: true, min: 1 },
    currency: { type: String, enum: ['TND'], default: 'TND', required: true },
    status: { type: String, enum: ['pending', 'paid', 'expired', 'review', 'failed'], default: 'pending', required: true },
    activeCheckoutUser: { type: mongoose.Schema.Types.ObjectId, unique: true, sparse: true, select: false },
    providerPaymentRef: { type: String, unique: true, sparse: true, select: false },
    payUrl: { type: String, select: false },
    expiresAt: { type: Date, required: true },
    verifiedAt: { type: Date, default: null },
    entitlementAppliedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export const Payment = mongoose.model('Payment', paymentSchema);
