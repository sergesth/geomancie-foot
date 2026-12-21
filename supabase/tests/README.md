# Tests d'intégration PostgreSQL/Supabase — à exécuter avant tout déploiement

## Ce qui a été testé localement

Depuis la racine du dépôt :

```sh
node supabase/tests/schema-contract-regression.js
node supabase/tests/shared-training-validation.test.mjs
```

Le premier test vérifie des motifs textuels dans le SQL; il ne le parse ni ne l'exécute. Le second exerce les validateurs Node partagés par la fonction Deno : forme des requêtes, rejet des clés API et horodatages client, probabilités/figures, vérification du calendrier avec fuseau, et résultat final. Il n'appelle aucun service. Aucun serveur PostgreSQL local, projet ou CLI Supabase n'est configuré dans l'espace de travail; aucun scénario ci-dessous n'a donc été exécuté contre une base réelle.

La fonction Edge elle-même n'a pas été compilée avec Deno ni déployée ici. La première implémentation réseau accepte uniquement le calendrier/résultat `api-football`; les autres fournisseurs cités dans le schéma ne sont pas encore activés côté fonction.

## Scénarios obligatoires sur un projet jetable

1. Appliquer la migration dans un projet Supabase de développement vide; vérifier la création des tables, fonctions, index, contraintes, RLS, privilèges et l'absence d'accès `anon`/`authenticated` aux tables.
2. Refuser une prévision sans consentement explicite; après l'acceptation de la version exacte, accepter une prévision avant l'heure prévue, avec un horaire fournisseur futur et vérifié.
3. Tenter de fournir `predicted_at`, `created_at` ou `kickoff_at_snapshot` côté client; vérifier qu'ils sont écrasés par l'horloge/valeur de la base.
4. Refuser une prévision à l'heure prévue ou après, après l'heure réelle si elle est renseignée, sans fuseau, ou avec une vérification de calendrier plus vieille que quinze minutes.
5. Refuser un `UPDATE` d'une prévision et un doublon sur match + contributeur + mode + tradition + version; vérifier les soumissions concurrentes.
6. Refuser les figures mal formées, le code GEOBOARD nul/hors limites, les probabilités hors intervalle ou incohérentes, les scores hors limites, les mi-temps incomplètes et les propriétés supplémentaires.
7. Refuser un doublon d'identifiant fournisseur; permettre plusieurs références uniquement si elles sont explicitement reliées au même `match_id` canonique. Tester aussi le conflit entre une référence et une autre rencontre.
8. Refuser un doublon de résultat fournisseur et un second résultat manuel/communautaire du même contributeur pour la rencontre.
9. Vérifier que `get_training_samples` exclut les résultats `pending`/`rejected`, les rencontres sans `actual_kickoff_at` confirmé, les calendriers non vérifiés et les prévisions horodatées après l'heure réelle.
10. Vérifier la priorité du résultat `provider_verified` sur `community_verified` et que les clients ne peuvent pas s'attribuer le statut vérifié. Confirmer que la fonction serveur contrôle effectivement la réponse du fournisseur.
11. Garder les champs d'événements inconnus à `NULL`/incomplets; contrôler la cohérence mi-temps/score final et le filtrage des résultats non finaux.
12. Vérifier qu'`anon` et `authenticated` ne peuvent ni lire/écrire les tables ni appeler l'export. Vérifier que seul le retrait individuel est accordé à `authenticated`, que le JWT est validé par l'Edge Function, et que `service_role` et la clé API-Football demeurent côté serveur.
13. Vérifier le retrait : supprimer les prévisions, observations communautaires et consentement du compte courant, sans supprimer les matchs partagés ni les observations fournisseur.
14. Tester les refus CORS, origines autorisées, payloads volumineux, limites de débit, erreurs réseau/fournisseur/base, répétitions, journalisation minimale, secrets, sauvegarde, conservation et restauration.
15. Valider une source fiable pour `actual_kickoff_at`. La synchronisation de résultat actuelle ne la déduit pas de l'horaire prévu : tant que l'heure réelle n'est pas renseignée de manière vérifiable, l'export doit rester vide pour cette rencontre.
16. Avant d'ouvrir l'ingestion, recalculer côté serveur la relation sources → figures → statistiques/prédiction, ou enregistrer un profil d'apprentissage reproductible et versionné. Vérifier qu'un client ne peut pas envoyer une figure dérivée ou une probabilité arbitraire tout en se déclarant `latourou-v1`/`geoboard-v1`.

## Compilation/déploiement

Sur une machine où Deno et la CLI Supabase sont installés, exécuter d'abord `deno check supabase/functions/shared-training/index.ts`, puis lancer la fonction avec des secrets de test et la faire appeler uniquement un projet jetable. Ne jamais utiliser la clé `service_role` dans le navigateur ou un dépôt public. Ajouter des tests Postgres/Edge automatisés avant toute mise en service.
