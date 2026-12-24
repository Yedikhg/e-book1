# Nouveau mode privé multi-exploitations

## Déploiement
1. Conserver la base historique ; ne supprimer ni recopier ses données. Migration 009 additive, n'attribue aucun compte à l'espace historique démo.
2. Exécuter `cmd/migrate` avant le démarrage API. La DB doit permettre CREATE SCHEMA au rôle de service, sans exposer les schémas métier à une Data API publique. `cmd/api` refuse de démarrer sans migration ou privilège CREATE. Utiliser le rôle dédié à cette application.
3. Exécuter `cmd/api` sans ELEVAGE_DEMO ni ELEVAGE_ACCESS_TOKEN. Ces anciennes variables sont ignorées ; le binaire seed-demo n'insère plus de données. Frontend : conserver l'URL API et supprimer VITE_PRIVATE_MODE (mode privé permanent).
4. Déployer frontend après API ; vérifier depuis une session anonyme /api/arrivages = 401, puis inscription vide, création d'un lot et invitation lecteur. Ces contrôles doivent utiliser une base de validation ou des comptes explicitement fictifs, et non des données clients.

## Sécurité
- Répertoire auth dans schéma initial qualifié par le serveur, coordonnées compte séparées des références propriétaires animaux. Mot de passe bcrypt coût 12; session aléatoire 256 bits à durée 24 h, empreinte SHA-256 seule en base. Bearer dans sessionStorage, pas de cookie inter-origine, ni jeton dans URL/localStorage ; CORS limité et API no-store.
- Une exploitation est un schéma aléatoire indépendant, exclusivement généré serveur, non exposé publiquement, avec schéma SQL complet (tables, contraintes, séquences et vues). Toutes les requêtes métier passent en transaction avec `SET LOCAL search_path` limité à ce schéma et pg_catalog. Le registre auth vérifie sessions et membres ; le verrou est conservé jusqu'à la validation. Pas d'accès de repli au pool global, même pour les écritures/idempotences. Les IDs de lot/vente ne sont significatifs que dans le workspace actif.
- Compte propriétaire créé seul et référence propriétaire issue de son vrai nom ; pas de lot, vente, client ou donnée fictive ajouté. Le registre d'associés animaux reste distinct des personnes autorisées à consulter.
- Invitation liée à l'email, code aléatoire affiché une fois au propriétaire, valide 48 heures, stocké sous empreinte seule; aucun e-mail automatique. Lecteur autorisé GET uniquement, ne peut pas inviter ni modifier les données. Révocation immédiate des sessions de l'exploitation. Pas de promotion automatique.
- Hors connexion : pas de stockage privé ou de retransmission automatique des transactions ; anciens caches et files de la démo effacés, session isolée par onglet. Les opérations non confirmées ne sont pas présentées comme réussies. Réseau requis pour lire/écrire. Les futures fonctions hors ligne devront chiffrer et partitionner les données et gérer l'idempotence.
- Les anciennes tables historiques ne sont jamais sélectionnées par les transactions des comptes ; aucun compte, membre ni session n'y est associé.

## Limites opérationnelles
Le code d'invitation est transmis par le propriétaire, mais l'application n'a pas de confirmation autonome de propriété de l'e-mail ni de récupération de mot de passe par e-mail : ceci doit être ajouté avant ouverture publique avec garantie d'identité. Une politique de sauvegardes et quotas d'inscriptions, protection anti-abus partagée entre instances, vérification de sécurité indépendante et migration des futurs schémas existants sont requises pour un SaaS de grande taille. Les futures migrations métier doivent être appliquées à chaque schéma d'exploitation, puis au modèle intégré `internal/store/tenant_schema.sql` (001,002,006,008); ne pas exécuter les anciens seeds dans les schémas clients. Les comptes existants sans exploitation active ne peuvent pas accéder aux données.

## Vérifications
Tests PostgreSQL en local : accès sans session, deux comptes vides, isolation du lot/vente/paiement/dépense/journal/mortalité/rapports/clients, invitations (email, expiration, rejeu), révocation, changement d'exploitation, répartition des propriétaires et conservation de l'archive.
