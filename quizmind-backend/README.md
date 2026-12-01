# ChronaxisQuiz : backend (Node.js / Express / MongoDB)

API REST + temps réel (Socket.IO) pour une application de quiz en ligne type Kahoot,
avec génération de QCM par un agent IA.

## Démarrage

Prérequis : Node.js 18+ et MongoDB (local ou MongoDB Atlas).

```bash
npm install
cp .env.example .env      # Windows : copy .env.example .env
# éditer .env : MONGODB_URI, JWT_SECRET, ANTHROPIC_API_KEY
npm run dev               # serveur avec rechargement automatique
npm test                  # tests unitaires
```

L'API écoute sur `http://localhost:5000`. Test rapide : `GET /api/health`.

La génération par IA nécessite une clé `ANTHROPIC_API_KEY` (https://console.anthropic.com).
Sans clé, tout le reste fonctionne et les routes `/api/ai/*` répondent 503.

## Structure

```
src/
  server.js              point d'entrée (HTTP + Socket.IO + MongoDB)
  app.js                 configuration Express (sécurité, routes)
  config/                variables d'environnement, connexion MongoDB
  models/                User, Quiz, GameSession (Mongoose)
  routes/ controllers/   API REST
  services/aiService.js  appel à l'agent IA, validation et mélange des choix
  sockets/gameSocket.js  moteur de jeu temps réel
  middleware/            auth JWT, validation (zod), gestion d'erreurs
  validators/schemas.js  schémas de validation des entrées
  utils/                 scoring, génération de PIN
test/                    tests unitaires (node:test)
```

## API REST

Les routes marquées 🔒 demandent l'en-tête `Authorization: Bearer <token>`.

| Méthode | Route | Description |
|---|---|---|
| POST | `/api/auth/register` | Inscription (`name`, `email`, `password`) |
| POST | `/api/auth/login` | Connexion, retourne `token` et `user` |
| GET | `/api/auth/me` 🔒 | Utilisateur courant |
| GET | `/api/quizzes` 🔒 | Mes quiz |
| GET | `/api/quizzes/public` 🔒 | Quiz publics des collègues |
| POST | `/api/quizzes/import-pdf` 🔒 | Importer les questions d’un PDF (`multipart/form-data`, champ `file`, 10 Mo max) |
| POST | `/api/quizzes` 🔒 | Créer un quiz |
| GET / PUT / DELETE | `/api/quizzes/:id` 🔒 | Lire, modifier, supprimer |
| POST | `/api/quizzes/:id/duplicate` 🔒 | Dupliquer |
| POST | `/api/ai/generate-quiz` 🔒 | Génère un brouillon de QCM (non enregistré) |
| POST | `/api/ai/regenerate-question` 🔒 | Régénère une seule question |
| POST | `/api/sessions` 🔒 | Crée une session et renvoie le code PIN |
| GET | `/api/sessions` 🔒 | Mes sessions |
| GET | `/api/sessions/pin/:pin` | Public : vérifie qu'un PIN est valide |
| GET | `/api/sessions/:id/results` 🔒 | Classement, taux de réussite par question |
| GET | `/api/sessions/:id/export.csv` 🔒 | Export CSV des résultats |

Format d'un quiz :

```json
{
  "title": "Introduction à Scrum",
  "language": "fr",
  "difficulty": "moyen",
  "isPublic": false,
  "questions": [
    {
      "text": "Qui est responsable du Product Backlog ?",
      "choices": ["Le Scrum Master", "Le Product Owner", "Les Developers", "Le client"],
      "type": "single",
      "correctIndices": [1],
      "duration": 20,
      "explanation": "Le Product Owner gère et ordonne le Product Backlog."
    }
  ]
}
```

Chaque quiz peut contenir jusqu’à 100 questions. Chaque question accepte de 2 à 8 choix. `type` vaut `single` ou `multiple` et
`correctIndices` contient les indices des bonnes réponses (à partir de 0). Les anciens
quiz utilisant `correctIndex` restent compatibles. Pour une question multi-choix, une réponse
n'obtient des points que si elle contient exactement toutes les bonnes réponses.

L’import PDF crée un brouillon dans l’éditeur. Il prend en charge les PDF contenant du texte
sélectionnable et les réponses correctes mises en gras ; les questions sans corrigé doivent être
complétées manuellement. Les PDF scannés nécessitent une reconnaissance OCR et ne sont pas pris
en charge. L’import ne fait aucun appel à l’IA.

### Génération par IA

```bash
curl -X POST http://localhost:5000/api/ai/generate-quiz \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"topic":"Les rôles dans Scrum","count":5,"difficulty":"facile","language":"fr"}'
```

La réponse contient un `draft` que l'enseignant relit et corrige, puis enregistre avec
`POST /api/quizzes`. On peut aussi passer un `context` (texte de cours, 12 000 caractères max)
pour que les questions soient tirées de ce texte.

## Temps réel (Socket.IO)

Déroulement d'une partie :

1. L'enseignant crée la session : `POST /api/sessions` avec `{ "quizId": "..." }` → `pin`.
2. Il se connecte au socket avec son token et ouvre la salle :
   ```js
   const socket = io("http://localhost:5000", { auth: { token } });
   socket.emit("host:join", { pin }, (res) => console.log(res));
   ```
3. Les étudiants se connectent sans token et rejoignent :
   ```js
   socket.emit("player:join", { pin: "123456", nickname: "Sami" }, (res) => console.log(res));
   ```
4. L'hôte lance (`host:start`), puis passe de question en question (`host:next`).

| Événement | Sens | Données |
|---|---|---|
| `host:join` | client → serveur | `{ pin }` |
| `player:join` | client → serveur | `{ pin, nickname }` |
| `host:start` / `host:next` / `host:endQuestion` | client → serveur (hôte) | aucune |
| `player:answer` | client → serveur | `{ choiceIndices }` (indices des choix sélectionnés) |
| `lobby:update` | serveur → salle | `{ players }` |
| `question:show` | serveur → salle | `{ index, total, text, choices, type, duration, endsAt }` |
| `answer:count` | serveur → hôte | `{ answered, total }` |
| `answer:feedback` | serveur → joueur | `{ answered, correct, points, score, rank }` |
| `question:result` | serveur → salle | `{ correctIndices, explanation, distribution, leaderboard, isLast }` |
| `game:end` | serveur → salle | `{ leaderboard }` |

Règles de jeu : la bonne réponse n'est jamais envoyée avec la question. Le score est calculé côté serveur
(de 1000 points pour une réponse immédiate à 500 à la dernière seconde, 0 si fausse). Pour les questions à choix
multiples, le joueur doit sélectionner exactement toutes les bonnes réponses. Un pseudo doit être unique dans
la partie. Les résultats sont enregistrés en base à la fin de la partie.

## Sécurité

Mots de passe hachés (bcrypt), JWT, en-têtes `helmet`, CORS restreint à `CLIENT_URL`, limitation de débit
sur l'authentification et sur l'IA, validation de toutes les entrées (zod), clés uniquement via `.env`.

## Pistes pour la suite

- Import de PDF de cours (US10) : extraire le texte côté serveur puis le passer en `context`.
- Gestion des utilisateurs et quotas IA par administrateur (US16).
- Tests d'intégration des routes avec une base MongoDB de test.
