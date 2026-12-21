# Entraînement partagé — voie Supabase/PostgreSQL

## État réel

**Choix de région :** conserver le projet de développement déjà configuré, `geomancie-foot-dev` en Ireland (`eu-west-1`); aucune région n'a été changée et aucun nouveau projet Paris n'a été créé. La migration `20261218000000_shared_training` y est appliquée (version Supabase `20261221163743`); les cinq tables attendues ont RLS activé et les privilèges ont été vérifiés. L'Edge Function `shared-training` est active (version 7) avec `verify_jwt=true`. Le préflight CORS du site autorisé répond `204`; une requête sans authentification est bloquée `401 UNAUTHORIZED_NO_AUTH_HEADER`. Un contrôle fournisseur ponctuel en lecture seule a appelé `GET /status` avec `API_FOOTBALL_SERVER_KEY` et reçu HTTP 200 avec identifiant accepté; aucune donnée de match n'a été demandée ni écrite. L'URL et la clé `publishable` sont inscrites dans `browser-config.js`, mais le client garde `enabled: false` et `SHARED_TRAINING_ENABLED=false`. **Aucune contribution ni collecte partagée n'a été activée.**

Le site GitHub Pages public sert encore l'ancienne version sans la carte Supabase; les fichiers navigateur mis à jour doivent être publiés avant tout test depuis le site. Le secret serveur `API_FOOTBALL_SERVER_KEY` a été accepté par un appel de statut read-only; sa valeur n'est pas exposée. Aucun SMTP personnalisé n'est configuré, et aucun parcours e-mail ni test Auth authentifié n'a été exécuté. Une fonction de diagnostic temporaire `provider-key-check-once` demeure présente mais a été neutralisée : son token temporaire est supprimé, `verify_jwt=true`, et son code renvoie HTTP 410 sans appeler de fournisseur. La voie partagée reste limitée à `api-football`; aucun autre fournisseur n'est accepté par `shared-training`.

## Fichiers

- `config.toml` — configuration Supabase CLI avec vérification JWT active pour l'Edge Function.
- `migrations/20261218000000_shared_training.sql` — tables, contraintes, provenance de calendrier, fonctions PostgreSQL protégées, garde pré-coup d'envoi, export d'entraînement et retrait des contributions. Le nom suit le format horodaté requis par le CLI.
- `functions/shared-training/index.ts` — Edge Function : authentifie le JWT Supabase, vérifie le consentement, interroge API-Football côté serveur, et appelle les fonctions SQL autorisées. Elle privilégie les clés `SUPABASE_PUBLISHABLE_KEYS`/`SUPABASE_SECRET_KEYS` et conserve le repli sur les clés historiques.
- `functions/.env.example` — modèle des secrets personnalisés nécessaires en local; il ne contient aucune vraie clé.
- `functions/shared-training/validation.mjs` et `validation.d.mts` — validation des entrées et dérivation serveur du bouclier.
- `functions/shared-training/model.mjs` et `model.d.mts` — calcul déterministe partagé, sans apprentissage personnalisé, profil `shared-baseline-v1`.
- `browser-config.js` — URL et clé `publishable` publiques du projet dev, avec `enabled: false`; ne jamais y placer un secret.
- `browser/shared-client.js` — connexion par lien e-mail, état du consentement, retrait et partage/synchronisation déclenchés manuellement; il ne se charge qu'avec la configuration explicite.
- `browser/protocol.mjs` — projection en liste blanche des quatre figures sources et de l'identifiant API-Football; les prédictions et clés locales restent exclues.
- `tests/schema-contract-regression.js` — contrôle statique du SQL et de la correspondance des arguments/champs entre modèle, Edge Function et RPC; il ne parse ni n'exécute PostgreSQL.
- `tests/shared-training-validation.test.mjs` — tests Node des entrées API et des réponses fournisseur; pas de réseau, de Deno ou de base.
- `tests/shared-model-regression.test.mjs` — compare le modèle serveur et `index.html` dans 24 cas de mode/tradition/sources, biais locaux remis à zéro.
- `tests/browser-protocol.test.mjs` — vérifie le garde de session/consentement, la liste blanche envoyée par le navigateur, les versions/modes et l'absence de clés ou de sorties locales.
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
- Une contrainte unique dédoublonne les prévisions par match, contributeur, mode, tradition, version et profil; les snapshots ne peuvent pas être modifiés. L'Edge Function et le RPC SQL n'acceptent que `latourou-v1` avec Latourou et `geoboard-v1` avec GEOBOARD.
- Le navigateur envoie seulement mode, tradition, version et quatre sources. Le serveur reconstruit les seize figures puis calcule scores, probabilités, buts/corners attendus et événements; aucune de ces valeurs dérivées n'est acceptée du client. Le profil enregistré `shared-baseline-v1` fixe les biais/apprentissages personnels à zéro. Le test de parité compare le modèle serveur à `index.html` sur 24 cas.
- **Portée à noter :** cette fiche partagée est la prévision de référence reproductible, pas nécessairement la prévision personnalisée affichée localement après apprentissage. Les ajustements individuels restent sur l'appareil et ne sont pas partagés. S'ils doivent un jour être collectés, il faudra créer un profil distinct et un consentement/documentation adaptés.
- Les résultats du fournisseur sont dédoublonnés et marqués `provider_verified` seulement par l'appel serveur protégé. Les résultats non vérifiés ne participent pas à l'export.
- **L'export `get_training_samples` exige un `actual_kickoff_at` confirmé et exclut toute prévision horodatée après celui-ci.** La fonction de synchronisation de résultat présente ne fabrique pas l'heure réelle à partir de l'horaire prévu. Il faut encore décider comment enregistrer une heure réelle vérifiée avant de pouvoir obtenir des échantillons d'entraînement.
- RLS est activé et aucun accès direct aux tables n'est accordé à `anon` ou `authenticated`. Les fonctions sensibles et l'export sont réservés à `service_role`; le retrait individuel est l'unique RPC explicitement accordé à `authenticated` et s'appuie sur `auth.uid()`.
- L'Edge Function ne transmet pas au navigateur la clé `service_role` ni la clé API-Football serveur. Elle refuse les propriétés inconnues, les horodatages fabriqués par le client, les probabilités incohérentes, les figures mal formées, les horaires ambigus ou passés et les résultats non finaux.
- Les contributions sont facultatives. L'interface d'authentification, de consentement et de partage manuel est intégrée, mais elle n'est chargée que si `GF_SUPABASE_CONFIG` est activé. Le serveur exige l'acceptation explicite de `shared-training-v1` et refuse toute écriture sans `SHARED_TRAINING_ENABLED=true`. En cas d'absence de session, de consentement ou d'activation serveur, le navigateur bloque aussi localement les requêtes de partage; **la configuration fournie reste désactivée par défaut**.
- Le retrait via `delete_my_shared_contributions()` supprime les prévisions, observations communautaires et consentement du compte authentifié, sans supprimer les matchs partagés ni les observations de résultat fournisseur.

## Contrat de la fonction serveur (prototype)

Route de déploiement prévue : `shared-training`. Chaque requête est un POST JSON avec un JWT d'une session Supabase Auth. Les valeurs d'identité sont prises du JWT vérifié, jamais d'un identifiant utilisateur envoyé par le navigateur.

- Consentement : `{"action":"consent","accept":true,"consentVersion":"shared-training-v1"}`. Le texte versionné est affiché dans la carte de partage de `index.html`; le responsable doit encore le relire et compléter les coordonnées, la finalité et la durée de conservation avant toute activation.
- Prévision : `{"action":"forecast","fixtureSource":"api-football","fixtureId":"123456","forecast":{"calculation_mode":"latourou","tradition":"latourou","algorithm_version":"latourou-v1","start_code":null,"source_figures":["1111","1212","2121","2222"]}}`. Le serveur récupère la fiche fournisseur, vérifie son horaire, recalcule le bouclier et tous les champs de prédiction avec le profil partagé, puis horodate en base. Le JSON ne peut pas fournir un score, une probabilité, un bouclier dérivé, sa date de prédiction, l'identité contributeur ou une clé API.
- Résultat : `{"action":"sync-result","fixtureSource":"api-football","fixtureId":"123456"}`. Cette action est limitée à une rencontre pour laquelle le compte a une prévision partagée; le résultat n'est récupéré que lorsque le fournisseur la marque finale.
- Retrait : `{"action":"withdraw"}`; supprime les contributions de la session authentifiée.

La validation rejette toute propriété de prévision non prévue et ne conserve que les entrées canoniques. Le client navigateur appelle maintenant cette route après connexion et consentement vérifié; la prévision et la synchronisation de résultat restent deux actions manuelles distinctes depuis l'historique. Les quatre figures sources sont envoyées, puis le serveur recalcule le profil de référence. L'interface affiche les erreurs de fonction sans supposer de succès. La configuration d'Auth, les quotas, les tests de bout en bout et les vérifications de politique de conservation restent à réaliser avant mise en service.

## Secrets, tests locaux et déploiement

Supabase injecte dans l'Edge Runtime `SUPABASE_URL` et les clés du projet. Le code privilégie les variables modernes `SUPABASE_PUBLISHABLE_KEYS` et `SUPABASE_SECRET_KEYS` (entrée `default`); il accepte aussi `SUPABASE_ANON_KEY` et `SUPABASE_SERVICE_ROLE_KEY` historiques. Avec les clés modernes, la clé secrète n'est envoyée que dans l'en-tête `apikey`, jamais comme Bearer token. Ne crée pas toi-même de secrets dont le nom commence par `SUPABASE_`.

Le secret personnalisé requis par cette fonction est `API_FOOTBALL_SERVER_KEY`. `ALLOWED_ORIGINS` doit contenir les origines exactes autorisées, séparées par des virgules (en local, inclure par exemple `http://localhost:8000`; la valeur fournie comprend aussi `https://sergesth.github.io`). Copie `supabase/functions/.env.example` vers `supabase/functions/.env` pour les tests locaux; ne committe jamais le fichier réel. La fonction exige aussi l'activation explicite `SHARED_TRAINING_ENABLED=true` dans son environnement lorsqu'il est temps d'activer la collecte; garde cette valeur absente ou à `false` jusque-là.

Le seul élément Supabase placé dans le navigateur est public : `supabase/browser-config.js` contient actuellement l'URL de développement et sa clé `publishable` dans `GF_SUPABASE_CONFIG`, avec `enabled: false`. Ces valeurs sont faites pour être publiques; ne jamais y mettre `service_role`, une clé `secret` ou la clé API-Football serveur. Remplace-les seulement si tu relies le site à un autre projet.

### Préparer et tester localement

Il faut Node.js, le Supabase CLI et Docker pour démarrer toute la pile locale. Depuis la racine :

```sh
npm test
npm run check
npm run check:edge      # nécessite Deno
cp supabase/functions/.env.example supabase/functions/.env
# renseigner API_FOOTBALL_SERVER_KEY dans le fichier local non versionné
supabase start
supabase db reset
supabase functions serve shared-training --env-file supabase/functions/.env
```

Le `verify_jwt = true` de `supabase/config.toml` doit rester actif. La migration est nommée `YYYYMMDDHHmmss_description.sql`, comme l'exige le CLI Supabase.

### Déployer sur un projet Supabase

À faire seulement après avoir créé/choisi un projet de développement et vérifié son identifiant :

```sh
supabase login
supabase link --project-ref <PROJECT_REF>
supabase db push --dry-run
supabase secrets set --env-file supabase/functions/.env
supabase db push --yes
supabase functions deploy shared-training
```

Relire le dry-run avant `db push`; ne pas utiliser `--no-verify-jwt`. Configurer les URL de redirection Auth et le modèle d'e-mail/SMTP dans le tableau de bord; ajouter les origines de test exactes à `ALLOWED_ORIGINS`. Les clés système Supabase sont fournies par la plateforme et ne doivent pas être recopiées dans le fichier de secrets.

Pour le projet `geomancie-foot-dev`, l'URL et la clé `publishable` sont déjà renseignées dans `supabase/browser-config.js`; le paramètre `enabled` reste `false`. Pour basculer vers un autre projet, remplacer ces deux valeurs publiques. Ne passer `enabled` à `true` qu'après les tests de consentement et la publication de tous les fichiers navigateur; cet exemple illustre la forme de la configuration, pas l'état actuel :

```js
window.GF_SUPABASE_CONFIG = Object.freeze({
  enabled: true,
  url: "https://PROJECT_REF.supabase.co",
  publishableKey: "sb_publishable_…",
  functionName: "shared-training"
});
```

N'activer `SHARED_TRAINING_ENABLED=true` côté Edge qu'après avoir contrôlé la migration, le consentement, l'origine CORS, les e-mails de connexion et les tests d'intégration. Publier aussi `supabase/browser/shared-client.js` et `supabase/browser/protocol.mjs` au chemin relatif attendu par le site statique. Ne pas activer la collecte sur un projet de production sans validation explicite du responsable et de la gouvernance des données.

**État présent :** le projet `geomancie-foot-dev` est actif; migration appliquée, tables/RLS et privilèges vérifiés, Edge Function active avec JWT obligatoire. Les redirections Auth pointent vers le site GitHub Pages et localhost. Le client browser contient les valeurs publiques du projet mais reste désactivé; `SHARED_TRAINING_ENABLED=false`. Le secret `API_FOOTBALL_SERVER_KEY` a passé le contrôle de statut read-only; le parcours Auth et les appels authentifiés de `shared-training` ne sont pas encore testés. Aucun SMTP personnalisé n'est configuré; le site public n'a pas encore reçu la dernière version du client navigateur. Aucun scénario complet de connexion → consentement → partage n'a été exécuté. Enfin, `get_training_samples` reste vide tant qu'une source fiable ne renseigne pas `actual_kickoff_at`; l'horaire prévu ne doit pas être présenté comme l'heure réelle. Ne pas activer la collecte ni prétendre que le jeu de données entraîne un modèle avant de résoudre ces points.

## Tests locaux disponibles

À la racine, `npm test` exécute les sept scripts de régression Node; `npm run check` vérifie la syntaxe JavaScript. `npm run check:edge` utilise `deno check` si Deno est installé globalement; sinon `npx --yes deno check supabase/functions/shared-training/index.ts` convient. Les tests vérifient les garde-fous statiques, les entrées serveur, le protocole navigateur et la parité du modèle; ils ne prouvent pas que PostgreSQL compile la migration ni que les appels RPC fonctionnent réellement. Les scénarios d'intégration sont détaillés dans `tests/README.md` et doivent être exécutés sur un projet jetable avant toute mise en service.
