# ChronaxisQuiz : backend (Node.js / Express / MongoDB)

API REST + temps réel (Socket.IO) pour une application de quiz en ligne type Kahoot,
avec génération de QCM par un agent IA.

## Démarrage

Prérequis : Node.js 18+ et MongoDB (local ou MongoDB Atlas).

```bash
npm install
cp .env.example .env      # Windows : copy .env.example .env
# éditer .env : MONGODB_URI, JWT_SECRET et configuration du fournisseur IA
npm run dev               # serveur avec rechargement automatique
npm test                  # tests unitaires
```

L'API écoute sur `http://localhost:5000`. Test rapide : `GET /api/health`.

La génération par IA utilise Anthropic par défaut et nécessite `ANTHROPIC_API_KEY`
(https://console.anthropic.com). Pour tester Ollama localement, démarrez Ollama et son modèle,
puis ajoutez ces valeurs dans le `.env` du backend :

```env
AI_PROVIDER=ollama
OLLAMA_BASE_URL=http://127.0.0.1:11434
OLLAMA_MODEL=qwen3.5:4b
```

Le backend appelle Ollama sur son interface locale ; n'exposez pas le port `11434` sur Internet.
Pour revenir à Anthropic, définissez `AI_PROVIDER=anthropic`.

## Structure

```
src/
  server.js              point d'entrée (HTTP + Socket.IO + MongoDB)
  app.js                 configuration Express (sécurité, routes)
  config/                variables d'environnement, connexion MongoDB
  models/                User, Quiz, GameSession, AiGenerationJob (Mongoose)
  routes/ controllers/   API REST
  services/                 providers IA, file de génération et abonnements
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
| GET | `/api/quizzes/discover?q=Scrum&language=fr&difficulty=facile` | Rechercher les quiz publics |
| GET | `/api/quizzes/discover/:id` | Lire un quiz public sans les réponses correctes |
| POST | `/api/quizzes/discover/:id/submit` | Corriger une tentative publique sans l’enregistrer |
| GET | `/api/exams/quizzes/:quizId` | Lire les informations publiques d’un examen (sans ses questions) |
| POST | `/api/exams/quizzes/:quizId/attempts` | Créer une candidature ou démarrer un examen public |
| GET | `/api/exams/attempts/:id?questionIndex=0` | Lire une seule question avec le jeton privé reçu à l’inscription |
| PUT | `/api/exams/attempts/:id/answers` | Enregistrer une réponse pendant l’examen |
| POST | `/api/exams/attempts/:id/submit` | Terminer et corriger l’examen |
| GET | `/api/exams/teacher/attempts` 🔒 | Voir les candidatures et résultats des examens personnels |
| POST | `/api/exams/teacher/attempts/:id/approve` 🔒 | Approuver une candidature (le chronomètre démarre alors) |
| POST | `/api/exams/teacher/attempts/:id/reject` 🔒 | Refuser une candidature |
| POST | `/api/quizzes/import-pdf` 🔒 | Importer les questions d’un PDF (`multipart/form-data`, champ `file`, 10 Mo max) |
| POST | `/api/quizzes` 🔒 | Créer un quiz |
| GET / PUT / DELETE | `/api/quizzes/:id` 🔒 | Lire, modifier, supprimer |
| POST | `/api/quizzes/:id/duplicate` 🔒 | Dupliquer |
| POST | `/api/ai/generate-quiz` 🔒 | Lance la génération asynchrone d’un brouillon de QCM |
| GET | `/api/ai/generate-quiz/:jobId` 🔒 | Vérifie l’état d’une génération et récupère le brouillon terminé |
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

Un enseignant peut publier un quiz depuis l’éditeur (`isPublic: true`). Les visiteurs peuvent alors le retrouver dans le catalogue
et le passer sans compte. Les réponses correctes et explications ne sont envoyées qu’après la soumission. Les tentatives publiques
ne sont pas conservées.

### Examens publics

L’enseignant peut activer le mode examen, régler la durée (5 à 240 minutes) et choisir l’accès direct ou l’approbation préalable.
Le candidat fournit son prénom, son nom et son email, accepte l’enregistrement de sa tentative, puis répond une question à la fois.
Seule la question demandée est transmise au candidat. Les réponses sont sauvegardées côté serveur au fur et à mesure ; le délai de fin est calculé par le serveur et une tentative arrivée
à échéance est corrigée automatiquement. Une demande en attente ne consomme pas le temps d’examen : le délai commence à l’approbation.
Les demandes et résultats sont visibles par l’enseignant et sont supprimés avec le quiz. L’adresse email n’est pas vérifiée et ne
constitue pas une preuve d’identité.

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

Le `POST` renvoie immédiatement un `jobId` avec le statut `queued`. Le frontend vérifie ensuite
`GET /api/ai/generate-quiz/:jobId` jusqu'à réception du brouillon ou d'une erreur. Les tâches sont
stockées en MongoDB, reprises après un redémarrage du backend et conservées 24 heures après leur fin.
La réservation du quota est libérée si la génération échoue. Quand `AI_PROVIDER=ollama`, le worker
traite les générations sans garder une requête HTTP ouverte pendant l'inférence.
Une fois terminé, le `draft` est relu et corrigé par l'enseignant, puis enregistré avec `POST /api/quizzes`.
On peut aussi passer un `context` (texte de cours, 12 000 caractères max) pour que les questions soient
tirées de ce texte.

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

## Forfaits enseignants et paiement Konnect

Les crédits IA comptent les questions validées et retournées, pas les tokens du modèle : Gratuit (20/mois),
Pro (200/mois, 5 TND) et Pro Max (500/mois, 10 TND). Les quotas sont contrôlés côté serveur et les générations
échouées libèrent leur réservation. Un paiement validé active le forfait pour un mois ; le renouvellement est
manuel. Un achat ou changement de forfait payant pendant une période active la remplace immédiatement et remet
le quota à zéro. Les limites de requêtes IA sur 15 minutes restent une protection distincte contre les abus.

Avant la production, tester le parcours complet dans le sandbox Konnect. Configurer dans le `.env` du serveur :

- `KONNECT_API_KEY` et `KONNECT_WALLET_ID` depuis le compte marchand Konnect.
- `KONNECT_API_BASE_URL=https://api.sandbox.konnect.network/api/v2` pour les essais, puis
  `https://api.konnect.network/api/v2` en production.
- `PUBLIC_API_URL` : origine HTTPS publique qui expose `/api/billing/konnect/webhook`.
- `PUBLIC_APP_URL` : origine HTTPS publique du frontend pour le retour du paiement.

Les webhooks ne suffisent pas à confirmer un paiement : le backend demande également les détails du paiement à
Konnect, puis vérifie la référence, la commande, le montant en millimes et la devise TND avant d'activer le forfait.
Aucune donnée de carte n'est stockée par ChronaxisQuiz. Le compte marchand doit être vérifié par Konnect.

L'écran `/admin/billing` est réservé au rôle `admin`. Attribuer ce rôle uniquement depuis une opération
d'administration fiable sur la base de données ; aucune inscription publique ne peut créer un administrateur.

Pour créer le premier admin en local, inscrivez d’abord son adresse via l’inscription normale (elle crée un
compte enseignant), puis lancez depuis `quizmind-backend` :

```powershell
npm run admin:promote -- oualid.hamami@gafsa.r-iset.tn
```

Cette commande ne crée pas de compte et refuse toute base MongoDB distante. Pour promouvoir ce compte sur
le VPS après déploiement, exécutez-la depuis le dossier backend du serveur avec son `.env` de production :

```bash
NODE_ENV=production npm run admin:promote -- oualid.hamami@gafsa.r-iset.tn --confirm-production
```

Elle exige alors la confirmation explicite et ne fonctionne que si MongoDB écoute sur la machine du backend.

## CI et déploiement OVH

Le workflow `.github/workflows/ci.yml` lance les tests backend et le build frontend sur les pull requests,
les pushs vers `main` et les déclenchements manuels. Après un push ou déclenchement manuel sur `main`
validé, le déploiement OVH est activé uniquement si la variable de dépôt `OVH_DEPLOY_ENABLED` vaut `true`.

Configurer dans **Settings → Secrets and variables → Actions** :

- Secrets `OVH_HOST`, `OVH_USER` et `OVH_SSH_KEY` (clé privée SSH dédiée ; ne jamais la committer).
- Variable `OVH_KNOWN_HOSTS` contenant la clé d’hôte SSH vérifiée du serveur.
- Variable facultative `OVH_SSH_PORT` (valeur par défaut : `22`).
- Variable `OVH_DEPLOY_ENABLED=true` pour activer le déploiement automatique.

`OVH_KNOWN_HOSTS` doit contenir l’entrée `known_hosts` du serveur correspondant à l’hôte et au port SSH,
après vérification de son empreinte via une source de confiance.

Le job attend la réussite des tests et du build. Il met à jour le clone `$HOME/chronaxisquiz`, installe les
dépendances backend, recharge `chronaxisquiz-api` via PM2 et vérifie `/api/health` avant de transférer le
frontend vers `/var/www/chronaxisquiz/`. L’utilisateur SSH doit pouvoir mettre à jour le clone, écrire dans le
dossier frontend et administrer son processus PM2. Le job source NVM depuis `$HOME/.nvm/nvm.sh` avant
d’appeler Node, npm ou PM2. Le déploiement n’exécute pas de commande sur l’autre application du VPS.

## Pistes pour la suite

- Import de PDF de cours (US10) : extraire le texte côté serveur puis le passer en `context`.
- Tests d'intégration des routes avec une base MongoDB de test.
