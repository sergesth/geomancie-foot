# Entraînement partagé — voie Supabase/PostgreSQL

## État réel

Supabase/PostgreSQL et une fonction serveur sont la voie retenue pour l'étape 2. **Aucun projet, identifiant, secret, déploiement ni connexion à l'application n'est configuré dans cet espace de travail.** La migration SQL n'a pas été exécutée et aucune donnée locale n'est envoyée. L'application `index.html` reste autonome et hors ligne pour son historique et son apprentissage local; aucun écran d'opt-in ou client Supabase n'y est encore branché.

Ce dossier est donc un prototype vérifiable du schéma et de la fonction serveur, pas une base opérationnelle. La première voie serveur est volontairement limitée à API-Football : sa clé doit être un secret serveur distinct, jamais la clé personnelle saisie dans le navigateur. Le schéma garde les identifiants de plusieurs fournisseurs pour permettre une extension ultérieure, mais la fonction n'accepte actuellement que `api-football`.

## Fichiers

- `migrations/20261218_shared_training.sql` — tables, contraintes, provenance de calendrier, fonctions PostgreSQL protégées, garde pré-coup d'envoi, export d'entraînement et retrait des contributions.
- `functions/shared-training/index.ts` — Edge Function : authentifie le JWT Supabase, vérifie le consentement, interroge API-Football côté serveur, et appelle les fonctions SQL autorisées.
- `functions/shared-training/validation.mjs` et `validation.d.mts` — validateurs purs et leurs types TypeScript pour l'Edge Function.
- `tests/schema-contract-regression.js` — contrôles textuels statiques du SQL seulement; il ne parse ni n'exécute PostgreSQL.
- `tests/shared-training-validation.test.mjs` — tests Node des validateurs déterministes; pas de réseau, de Deno ou de base.
- `tests/README.md` — scénarios PostgreSQL/Supabase restant à exécuter sur un projet jetable.

## Modèle

- `matches` : rencontre canonique, équipes, compétition, coup d'envoi prévu et, lorsqu'il sera confirmé par une source fiable, coup d'envoi réel.
- `match_sources` : identifiants fournisseurs uniques et reliés à la rencontre canonique.
- `contribution_consents` : opt-in versionné par utilisateur Supabase Auth.
- `forecasts` : snapshot immuable avec mode (`latourou`/`geoboard`), tradition, version explicite, quatre figures sources, seize figures du bouclier, scores et probabilités.
- `result_observations` : observations distinctes des prévisions, avec provenance et niveau de vérification. Les joueurs et les chronologies brutes ne sont pas collectés.

Les figures sont des chaînes de quatre caractères `1`/`2`. Le code de départ GEOBOARD est distinct. Le mode de calcul est distinct de la tradition. Aucune clé personnelle de fournisseur n'est un champ des tables ou un paramètre accepté par la fonction.

## Garde-fous

- `predicted_at` et `created_at` sont remplacés par l'horloge PostgreSQL à l'insertion; les horodatages fournis par le client ne sont pas utilisés. `kickoff_at_snapshot` conserve l'horaire contrôlé.
- La fiche du calendrier est vérifiée par le serveur et l'horodatage de vérification doit dater de moins de quinze minutes au moment de l'enregistrement. Un match dont l'horaire prévu est passé est refusé.
- Une contrainte unique dédoublonne les prévisions par match, contributeur, mode, tradition et version; les snapshots ne peuvent pas être modifiés. L'Edge Function et le RPC SQL n'acceptent pour l'instant que `latourou-v1` avec Latourou et `geoboard-v1` avec GEOBOARD.
- Les résultats du fournisseur sont dédoublonnés et marqués `provider_verified` seulement par l'appel serveur protégé. Les résultats non vérifiés ne participent pas à l'export.
- **Limite pré-déploiement :** l'Edge Function recalcule les 16 figures à partir des quatre sources et vérifie le code de départ, mais ne recalcule pas encore les scores, probabilités ni biais d'apprentissage reçus. L'auto-apprentissage local peut modifier une prédiction sous la même version. Avant d'activer l'ingestion, il faut soit recalculer côté serveur une prédiction reproductible, soit définir et enregistrer un profil d'apprentissage précisément versionné; autrement, des valeurs forgées ou non comparables pourraient entrer dans une base active.
- **L'export `get_training_samples` exige un `actual_kickoff_at` confirmé et exclut toute prévision horodatée après celui-ci.** La fonction de synchronisation de résultat présente ne fabrique pas l'heure réelle à partir de l'horaire prévu. Il faut encore décider comment enregistrer une heure réelle vérifiée avant de pouvoir obtenir des échantillons d'entraînement.
- RLS est activé et aucun accès direct aux tables n'est accordé à `anon` ou `authenticated`. Les fonctions sensibles et l'export sont réservés à `service_role`; le retrait individuel est l'unique RPC explicitement accordé à `authenticated` et s'appuie sur `auth.uid()`.
- L'Edge Function ne transmet pas au navigateur la clé `service_role` ni la clé API-Football serveur. Elle refuse les propriétés inconnues, les horodatages fabriqués par le client, les probabilités incohérentes, les figures mal formées, les horaires ambigus ou passés et les résultats non finaux.
- Les contributions sont facultatives dans la conception. La fonction exige l'acceptation explicite de la version `shared-training-v1`. Comme aucun écran de consentement n'est encore intégré à l'application, **la collecte reste inactive**.
- Le retrait via `delete_my_shared_contributions()` supprime les prévisions, observations communautaires et consentement du compte authentifié, sans supprimer les matchs partagés ni les observations de résultat fournisseur.

## Contrat de la fonction serveur (prototype)

Route de déploiement prévue : `shared-training`. Chaque requête est un POST JSON avec un JWT d'une session Supabase Auth. Les valeurs d'identité sont prises du JWT vérifié, jamais d'un identifiant utilisateur envoyé par le navigateur.

- Consentement : `{"action":"consent","accept":true,"consentVersion":"shared-training-v1"}`. Le texte exact à afficher et la gestion du retrait devront être revus avant intégration.
- Prévision : `{"action":"forecast","fixtureSource":"api-football","fixtureId":"123456","forecast":{...}}`. La fonction récupère elle-même la fiche fournisseur, contrôle son identifiant, son statut « pas commencé » et son horaire futur avec fuseau, puis horodate la prévision en base. Le JSON ne peut pas fournir sa propre date de prédiction ni une clé API.
- Résultat : `{"action":"sync-result","fixtureSource":"api-football","fixtureId":"123456"}`. Cette action est limitée à une rencontre pour laquelle le compte a une prévision partagée; le résultat n'est récupéré que lorsque le fournisseur la marque finale.
- Retrait : `{"action":"withdraw"}`; supprime les contributions de la session authentifiée.

La validation porte sur les colonnes attendues par le schéma. Le navigateur n'appelle pas encore cette route : il faudra un client Auth/opt-in, une conversion explicite des objets du calcul en figures et statistiques, puis une gestion UX des erreurs et des quotas.

## Secrets et déploiement futur

À configurer uniquement dans les secrets de la fonction Supabase (jamais dans `index.html`, le dépôt ou le paquet GitHub Pages) : `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `API_FOOTBALL_SERVER_KEY`, et facultativement `ALLOWED_ORIGINS` sous forme de liste d'origines séparées par des virgules. À défaut de configuration, l'origine permise par défaut est `https://sergesth.github.io`. L'autorisation CORS n'est pas une authentification; le JWT reste obligatoire.

Avant tout usage réel : créer un projet de développement isolé, contrôler le texte d'opt-in et la politique de conservation, exécuter la migration et tous les scénarios SQL, déployer la fonction avec uniquement des secrets serveur, tester les permissions/erreurs/limites de débit, puis brancher l'application avec collecte désactivée par défaut. Aucun identifiant réel de projet ou secret n'est présent dans ce dossier.

## Tests locaux disponibles

À la racine du dépôt :

```sh
node supabase/tests/schema-contract-regression.js
node supabase/tests/shared-training-validation.test.mjs
```

Ces deux commandes ne prouvent pas que la migration SQL compile ni que les appels Supabase fonctionnent. Les contrôles d'intégration et la validation de déploiement sont listés dans `tests/README.md` et n'ont pas été exécutés, faute de PostgreSQL local, de CLI/projet Supabase et de secrets configurés.
