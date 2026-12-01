# QuizMind : frontend (React + Vite)

Interface web de QuizMind : espace enseignant (création de quiz, génération par IA, lancement de parties,
résultats) et espace joueur (rejoindre avec un code, jouer depuis son téléphone).

## Démarrage

Prérequis : Node.js 18+ et le backend QuizMind démarré sur `http://localhost:5000`.

```bash
npm install
npm run dev        # http://localhost:5173
```

En développement, les appels `/api` et `/socket.io` sont redirigés vers le backend par Vite
(voir `vite.config.js`) : aucune configuration CORS n'est nécessaire.

Production :

```bash
cp .env.example .env     # renseigner VITE_API_URL (URL publique du backend)
npm run build            # génère le dossier dist/
```

Le backend doit autoriser l'origine du frontend (variable `CLIENT_URL` du backend).

## Écrans

| Route | Description |
|---|---|
| `/` | Accueil : rejoindre une partie (code à 6 chiffres + pseudo). `/?pin=123456` pré-remplit le code |
| `/login`, `/register` | Connexion et inscription enseignant |
| `/dashboard` | Mes quiz, quiz publics, historique des parties |
| `/quiz/new`, `/quiz/:id/edit` | Éditeur de quiz, avec génération IA (quiz entier ou question seule) |
| `/host/:sessionId` | Écran de l'enseignant : salle d'attente (code + QR code), questions, classement, podium |
| `/play` | Écran du joueur (mobile) : réponses, score et rang après chaque question |
| `/results/:id` | Résultats : classement, taux de réussite par question, export CSV |

Déroulement d'une partie : depuis le tableau de bord, « Lancer » crée la session et ouvre la salle.
Les étudiants saisissent le code sur la page d'accueil (ou scannent le QR code), puis l'enseignant lance la partie.

## Structure

```
src/
  main.jsx, App.jsx        point d'entrée et routes
  styles.css               design system (thème clair/sombre automatique)
  lib/                     client API (fetch + JWT), Socket.IO, formats
  context/                 authentification, notifications
  components/              Navbar, Modal, AnswerTile, Countdown, Leaderboard, AiGenerateModal…
  pages/                   Home, AuthForm, Dashboard, QuizEditor, HostGame, PlayGame, Results
```

## Choix de conception

- Chaque réponse a une couleur **et** une forme (triangle, losange, rond, carré) : l'interface reste lisible pour les daltoniens.
- Interface responsive, pensée mobile d'abord pour les joueurs ; thème sombre selon les préférences du système.
- Les textes de questions utilisent `dir="auto"` : les quiz en arabe s'affichent de droite à gauche.
- Un joueur qui perd sa connexion doit rejoindre à nouveau (le serveur ne conserve pas son identité) ;
  l'enseignant, lui, se reconnecte automatiquement.
- `<StrictMode>` est volontairement désactivé : en développement il ouvrirait deux connexions Socket.IO par page de jeu.
