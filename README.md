# Application de gestion d’élevage

Le code de l’application se trouve dans le dossier **[`elevage-app/`](./elevage-app/)**. Ouvre ce dossier pour accéder au frontend, à l’API Go, aux migrations PostgreSQL et aux scripts du projet.

## Application en ligne

- **Interface :** https://elevage-demo-frontend.onrender.com
- **API :** https://elevage-demo-api.onrender.com/api/sante

Version démo publique, à connecter à une base PostgreSQL **neuve et distincte**. Les arrivages, mortalités, ventes et encaissements sont persistants lorsque le service et la base sont disponibles. Les données de démonstration sont fictives et partagées; aucune donnée personnelle ou réelle ne doit être saisie. L'ancienne base gratuite expirait le 31 octobre 2026; ne pas réutiliser son adresse.

## À quoi sert l’application ?

Cette application web aide à suivre l’activité d’un élevage : arrivages, lots, ventes, paiements et mortalités. Elle comprend une interface React, une API écrite en Go et une base PostgreSQL.

## Accès direct aux fichiers

- [Tout le code de l’application](./elevage-app/)
- [Commandes du projet — Makefile](./elevage-app/Makefile)
- [Exemple de configuration — .env.example](./elevage-app/.env.example)
- [Interface web — frontend](./elevage-app/frontend/)
- [Écran « Aujourd’hui »](./elevage-app/frontend/src/pages/Aujourd_hui.jsx)
- [Saisie d’un nouvel arrivage](./elevage-app/frontend/src/pages/NouvelArrivage.jsx)
- [Saisie des ventes](./elevage-app/frontend/src/pages/EnregistrerVente.jsx)
- [Saisie des paiements](./elevage-app/frontend/src/pages/EnregistrerPaiement.jsx)
- [Saisie des mortalités](./elevage-app/frontend/src/pages/SaisieMortalite.jsx)
- [API Go](./elevage-app/backend/)
- [Point de démarrage de l’API](./elevage-app/backend/cmd/api/main.go)
- [Gestion des routes HTTP](./elevage-app/backend/internal/http/)
- [Schéma initial de la base de données](./elevage-app/backend/migrations/001_schema.sql)
- [Tests du backend](./elevage-app/backend/tests/)

## Organisation du projet

```text
elevage-app/
├── backend/
│   ├── cmd/api/                 Démarrage de l’API Go
│   ├── internal/http/           Routes et gestion des requêtes
│   ├── internal/service/        Règles métier
│   ├── internal/store/          Accès aux données
│   ├── migrations/              Schéma, vues et données initiales
│   └── tests/                   Tests Go
├── frontend/
│   └── src/
│       ├── components/          Composants réutilisables
│       ├── hooks/               Connexion aux données
│       ├── pages/               Écrans de l’application
│       └── utils/               Fonctions utilitaires et API
├── scripts/                     Sauvegarde et retour arrière
├── .env.example                 Exemple de variables locales
└── Makefile                     Commandes de développement
```

## Technologies

- **Interface :** React 18 et Vite
- **API :** Go et HTTP
- **Base de données :** PostgreSQL

## Lancer le projet en local

Préparer une base PostgreSQL vide et distincte. Les commandes ci-dessous supposent que PostgreSQL écoute déjà en local et que la variable `DB_URL` contient la connexion de cette base.

```bash
cd elevage-app
make migrate DB_URL="$DB_URL"
make seed-demo DB_URL="$DB_URL"
make dev-back DB_URL="$DB_URL" ELEVAGE_DEMO=true
```

Dans un autre terminal (Node.js 22.12 ou version supérieure) :

```bash
cd elevage-app/frontend
npm ci
npm run dev
```

La configuration Vite redirige `/api` vers le backend sur le port 8080. `make test` exécute les tests Go et frontend. Pour les tests d'intégration HTTP et PostgreSQL, fournir `ELEVAGE_TEST_DATABASE_URL` pointant uniquement vers une base de test locale: chaque test crée puis supprime son propre schéma. Ne jamais utiliser une base réelle.

## Sécurité, mode privé et démonstration

- Par défaut, l'API n'est pas publique. Elle exige un jeton administrateur d'au moins 32 caractères via `ELEVAGE_ACCESS_TOKEN`; il ne doit jamais être publié. L'interface privée se construit avec `VITE_PRIVATE_MODE=true`; le jeton est fourni à l'ouverture, pas au build.
- Cette version privée possède un compte administrateur unique; elle n'est pas une solution multi-tenant. Une authentification individuelle, la gestion des rôles, les sauvegardes et la protection des données doivent précéder l'usage par plusieurs utilisateurs réels.
- `ELEVAGE_DEMO=true` doit uniquement être employé avec une base **neuve et dédiée**. `seed-demo` refuse toute base non marquée contenant déjà des données métier; il crée des clients, lots et paiements fictifs, et marque la base. Le backend refuse le mode public si ce marqueur manque. Aucun numéro de téléphone ni changement de PIN n'est accepté publiquement.
- La démo est partagée; n'y saisir aucune donnée réelle ou personnelle. Elle ne traite jamais de véritables transferts d'argent : elle enregistre des paiements.
- Les mutations demandent une clé `Idempotency-Key`. Une relecture restitue le résultat original, sans créer deux mouvements ni deux paiements. Les mises à jour concurrentes verrouillent le lot ou la vente dans PostgreSQL.
- La file hors ligne de la démonstration réessaie au retour de la connexion. Une opération non confirmée reste visible dans la file. La version privée ne stocke pas de données métier hors ligne.
- Le point de santé `GET /api/sante` vérifie également la disponibilité de PostgreSQL.

## Déploiement Render

Configurer une nouvelle base dédiée et sa connexion via `DATABASE_URL` dans les secrets Render. Ne jamais inscrire une chaîne de connexion dans Git. Les commandes de démarrage exécutent les migrations puis le seed de démonstration et le serveur. Aucun ancien enregistrement n'est copié. Configurer `ELEVAGE_DEMO=true` pour la version publique; la migration et le seed sont idempotents.
