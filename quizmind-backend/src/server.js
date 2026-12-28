import http from 'node:http';
import mongoose from 'mongoose';
import { Server } from 'socket.io';
import { env } from './config/env.js';
import { connectDB } from './config/db.js';
import { app } from './app.js';
import { initGameSocket } from './sockets/gameSocket.js';
import { startAiGenerationWorker } from './services/aiGenerationQueue.js';

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: env.clientUrl, credentials: true } });
initGameSocket(io);

await connectDB();
await startAiGenerationWorker();
server.listen(env.port, () => {
  console.log(`ChronaxisQuiz API prête sur http://localhost:${env.port} (${env.nodeEnv})`);
  if (env.aiProvider === 'ollama') {
    console.log(`Génération IA via Ollama : ${env.ollamaModel} (${env.ollamaBaseUrl})`);
  } else if (!env.anthropicApiKey) {
    console.warn("ANTHROPIC_API_KEY absente : la génération de QCM par IA est désactivée.");
  }
});

async function shutdown(signal) {
  console.log(`${signal} reçu, arrêt en cours...`);
  io.close();
  server.close(async () => {
    await mongoose.disconnect();
    process.exit(0);
  });
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
