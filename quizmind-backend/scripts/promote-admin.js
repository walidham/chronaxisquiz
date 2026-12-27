import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import { connectDB } from '../src/config/db.js';
import { User } from '../src/models/User.js';

const email = process.argv[2]?.trim().toLowerCase();
const confirmProduction = process.argv.includes('--confirm-production');

if (!email || !email.includes('@')) {
  throw new Error('Usage: npm run admin:promote -- <email> [--confirm-production]');
}

const mongoUrl = new URL(env.mongoUri);
const localHosts = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

if (!localHosts.has(mongoUrl.hostname)) {
  throw new Error('Refus : cette commande accepte uniquement une base MongoDB locale.');
}

if (env.nodeEnv === 'production' && !confirmProduction) {
  throw new Error('En production, ajoutez --confirm-production pour confirmer cette opération.');
}

try {
  await connectDB();

  const user = await User.findOne({ email });
  if (!user) {
    throw new Error(`Aucun compte trouvé pour ${email}. Inscrivez-le d’abord comme enseignant.`);
  }

  if (user.role !== 'admin') {
    user.role = 'admin';
    await user.save();
  }

  console.log(`Le compte ${user.email} a le rôle admin.`);
} finally {
  await mongoose.disconnect();
}
