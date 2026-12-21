# Tests d'intégration PostgreSQL/Supabase — à exécuter avant tout déploiement

## Vérifications exécutées dans cet espace de travail

Depuis la racine du dépôt, les commandes suivantes ont réussi après l'intégration du client navigateur :

```sh
npm test
npm run check
npx --yes deno check supabase/functions/shared-training/index.ts
```

La suite Node vérifie les régressions de l'application, les garde-fous SQL et la correspondance des paramètres RPC/champs entre modèle, Edge Function et migration; elle ne parse ni n'exécute PostgreSQL. Elle teste aussi le protocole navigateur, les entrées strictes, le rejet des sorties calculées côté client, les clés et horodatages client, la vérification du calendrier et la parité du modèle sur 24 cas. Ces tests n'appellent aucun service. Le contrôle Deno vérifie la compilation/types de l'Edge Function, mais ne la déploie pas et ne teste pas ses appels réseau.

La CLI Supabase, Docker, Podman et Deno global ne sont pas installés; Deno a été lancé via `npx`. Le projet Supabase de développement est disponible : migration `20261218000000_shared_training` appliquée (version `20261221163743`), RLS sur les cinq tables et privilèges principaux vérifiés en lecture seule, Edge Function active (version 7) avec `verify_jwt=true`. Vérifications réseau : le préflight CORS autorisé répond `204`; une requête `consent-status` sans session est rejetée `401 UNAUTHORIZED_NO_AUTH_HEADER`. Un contrôle ponctuel read-only de `GET /status` a reçu HTTP 200 avec la clé API-Football acceptée; aucun match n'a été demandé ni aucune donnée écrite. Cela ne valide pas le parcours Auth ni l'exécution authentifiée de `shared-training`. La fonction de test ponctuel `provider-key-check-once` et son token temporaire ont été supprimés; seule la fonction applicative `shared-training` reste déployée. Aucune contribution réelle n'a été envoyée et la collecte reste désactivée (`SHARED_TRAINING_ENABLED=false`). Aucun SMTP personnalisé n'est configuré. La fonction accepte uniquement le calendrier/résultat `api-football`; les autres fournisseurs cités dans le schéma ne sont pas activés côté fonction.

## Scénarios obligatoires sur un projet jetable

1. Appliquer la migration dans un projet Supabase de développement vide; vérifier la création des tables, fonctions, index, contraintes, RLS, privilèges et l'absence d'accès `anon`/`authenticated` aux tables.
2. Refuser une prévision sans consentement explicite; après l'acceptation de la version exacte, accepter une prévision avant l'heure prévue, avec un horaire fournisseur futur et vérifié.
3. Tenter de fournir `predicted_at`, `created_at` ou `kickoff_at_snapshot` côté client; vérifier qu'ils sont écrasés par l'horloge/valeur de la base.
4. Refuser une prévision à l'heure prévue ou après, après l'heure réelle si elle est renseignée, sans fuseau, ou avec une vérification de calendrier plus vieille que quinze minutes.
5. Refuser un `UPDATE` d'une prévision et un doublon sur match + contributeur + mode + tradition + version + profil; vérifier les soumissions concurrentes.
6. Refuser les figures sources mal formées, le code GEOBOARD qui ne correspond pas à la première source, les propriétés supplémentaires et toute tentative d'envoyer score/probabilité/bouclier dérivé depuis le client; vérifier les contraintes sur les valeurs recalculées par le serveur.
7. Refuser un doublon d'identifiant fournisseur; permettre plusieurs références uniquement si elles sont explicitement reliées au même `match_id` canonique. Tester aussi le conflit entre une référence et une autre rencontre.
8. Refuser un doublon de résultat fournisseur et un second résultat manuel/communautaire du même contributeur pour la rencontre.
9. Vérifier que `get_training_samples` exclut les résultats `pending`/`rejected`, les rencontres sans `actual_kickoff_at` confirmé, les calendriers non vérifiés et les prévisions horodatées après l'heure réelle.
10. Vérifier la priorité du résultat `provider_verified` sur `community_verified` et que les clients ne peuvent pas s'attribuer le statut vérifié. Confirmer que la fonction serveur contrôle effectivement la réponse du fournisseur.
11. Garder les champs d'événements inconnus à `NULL`/incomplets; contrôler la cohérence mi-temps/score final et le filtrage des résultats non finaux.
12. Vérifier qu'`anon` et `authenticated` ne peuvent ni lire/écrire les tables ni appeler l'export. Vérifier que seul le retrait individuel est accordé à `authenticated`, que le JWT est validé par l'Edge Function, et que `service_role` et la clé API-Football demeurent côté serveur.
13. Vérifier le retrait : supprimer les prévisions, observations communautaires et consentement du compte courant, sans supprimer les matchs partagés ni les observations fournisseur.
14. Tester les refus CORS, origines autorisées, payloads volumineux, limites de débit, erreurs réseau/fournisseur/base, répétitions, journalisation minimale, secrets, sauvegarde, conservation et restauration.
15. Valider une source fiable pour `actual_kickoff_at`. La synchronisation de résultat actuelle ne la déduit pas de l'horaire prévu : tant que l'heure réelle n'est pas renseignée de manière vérifiable, l'export doit rester vide pour cette rencontre.
16. Rejouer la parité du profil `shared-baseline-v1` entre Edge Function et application pour Latourou/GEOBOARD et les trois traditions. Vérifier que les sorties calculées ne sont pas présentes dans la requête client, que les biais personnels sont exclus du partage et que le profil/version enregistrés correspondent au calcul exécuté.

## Compilation/déploiement

Sur une machine où Deno et la CLI Supabase sont installés, exécuter d'abord `deno check supabase/functions/shared-training/index.ts`, puis lancer la fonction avec des secrets de test et la faire appeler uniquement un projet jetable. Ne jamais utiliser la clé `service_role` dans le navigateur ou un dépôt public. Ajouter des tests Postgres/Edge automatisés avant toute mise en service.
