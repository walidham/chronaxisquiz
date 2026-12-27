# ChronaxisQuiz : frontend (React + Vite)

Interface web de ChronaxisQuiz : espace enseignant (création de quiz, génération par IA, lancement de parties,
résultats) et espace joueur (rejoindre avec un code, jouer depuis son téléphone).

## Démarrage

Prérequis : Node.js 18+ et le backend ChronaxisQuiz démarré sur `http://localhost:5000`.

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
| `/quizzes` | Catalogue public consultable par tous, avec recherche par titre/description, langue et difficulté |
| `/quiz/:id/take` | Passer un quiz public sans compte ; score et corrections à la fin, sans enregistrer la tentative |
| `/exam/:id` | Inscription et passage d’un examen public chronométré, avec pagination, sauvegarde automatique et résultat final |
| `/login`, `/register` | Connexion et inscription enseignant |
| `/dashboard` | Mes quiz, quiz publics des enseignants, historique des parties |
| `/quiz/new`, `/quiz/:id/edit` | Éditeur de quiz : choix unique ou multiples, 2 à 8 choix modifiables, import PDF, génération IA |
| `/host/:sessionId` | Écran de l'enseignant : salle d'attente (code + QR code), questions, classement, podium |
| `/play` | Écran du joueur (mobile) : réponses, score et rang après chaque question |
| `/results/:id` | Résultats : classement, taux de réussite par question, export CSV |

Déroulement d'une partie : depuis le tableau de bord, « Lancer » crée la session et ouvre la salle.
Les étudiants saisissent le code sur la page d'accueil (ou scannent le QR code), puis l'enseignant lance la partie.
Pour une question à choix multiples, les joueurs sélectionnent les réponses puis les valident ;
il faut sélectionner exactement toutes les bonnes réponses pour marquer des points.

L’import PDF accepte les documents textuels (pas les PDF scannés sans OCR). Les réponses correctes
en gras sont détectées lorsqu’elles sont présentes ; dans un PDF sans corrigé, elles doivent être
indiquées dans l’éditeur avant l’enregistrement. Un quiz peut contenir jusqu’à 100 questions.
Dans l’éditeur, publier un quiz le rend visible dans le catalogue public ; les visiteurs peuvent le chercher et le passer sans compte.
Le mode examen ajoute une durée (5 à 240 minutes), une navigation question par question et le choix d’un démarrage direct ou après approbation par l’enseignant.
Les candidatures et résultats sont conservés pour l’enseignant ; l’email déclaré n’est pas vérifié et ne prouve pas l’identité du candidat.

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
