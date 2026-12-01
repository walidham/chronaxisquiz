import { io } from 'socket.io-client';
import { apiBase, getToken } from './api.js';

/** Crée une connexion Socket.IO. L'enseignant (hôte) envoie son token, les joueurs non. */
export function createSocket({ asHost = false } = {}) {
  return io(apiBase || undefined, {
    auth: asHost ? { token: getToken() } : {},
    // Un joueur qui perd la connexion doit rejoindre à nouveau (nouveau socket = nouveau joueur côté serveur)
    reconnection: asHost,
  });
}
