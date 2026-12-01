import crypto from 'node:crypto';
import { GameSession } from '../models/GameSession.js';
import { HttpError } from './httpError.js';

/** Génère un code PIN à 6 chiffres unique parmi les sessions non terminées. */
export async function generatePin() {
  for (let attempt = 0; attempt < 10; attempt++) {
    const pin = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
    const taken = await GameSession.exists({ pin, status: { $ne: 'ended' } });
    if (!taken) return pin;
  }
  throw new HttpError(503, 'Impossible de générer un code PIN, réessayez.');
}
