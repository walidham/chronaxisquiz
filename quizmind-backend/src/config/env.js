import 'dotenv/config';

const required = ['MONGODB_URI', 'JWT_SECRET'];
const missing = required.filter((k) => !process.env[k]);
if (missing.length) {
  console.error(`Variables d'environnement manquantes : ${missing.join(', ')}. Copiez .env.example vers .env et complétez-le.`);
  process.exit(1);
}

const aiProvider = process.env.AI_PROVIDER || 'anthropic';
if (!['anthropic', 'ollama'].includes(aiProvider)) {
  throw new Error('AI_PROVIDER doit être "anthropic" ou "ollama".');
}

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT) || 5000,
  clientUrl: (process.env.CLIENT_URL || 'http://localhost:5173').split(',').map((s) => s.trim()),
  publicApiUrl: process.env.PUBLIC_API_URL || '',
  publicAppUrl: process.env.PUBLIC_APP_URL || '',
  mongoUri: process.env.MONGODB_URI,
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  aiProvider,
  anthropicApiKey: process.env.ANTHROPIC_API_KEY || '',
  anthropicModel: process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5',
  ollamaBaseUrl: process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434',
  ollamaModel: process.env.OLLAMA_MODEL || 'qwen3.5:4b',
  konnectApiKey: process.env.KONNECT_API_KEY || '',
  konnectWalletId: process.env.KONNECT_WALLET_ID || '',
  konnectApiBaseUrl:
    process.env.KONNECT_API_BASE_URL ||
    (process.env.NODE_ENV === 'production'
      ? 'https://api.konnect.network/api/v2'
      : 'https://api.sandbox.konnect.network/api/v2'),
};
