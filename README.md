# Géomancie Foot — Latourou

Application web de prédiction ludique par géomancie africaine Latourou. L'expérience locale fonctionne comme un site statique sans compilation, serveur applicatif, base de données ni framework; l'historique et l'apprentissage restent dans le navigateur. L'intégration facultative Supabase ne charge son client distant que si elle est configurée et activée explicitement.

Dans **Match unique**, les menus de ligues/compétitions sont filtrés selon les matchs repérés pour la date sélectionnée. Le filtre utilise les calendriers date entière des fournisseurs activés et fusionne leurs résultats ; il affiche aussi les compétitions non préconfigurées lorsqu'un fournisseur les identifie. La liste conserve **Autre / personnalisée** pour la saisie manuelle. Si aucun calendrier ne peut être vérifié, la liste complète reste disponible avec un message explicatif. Après le choix d'une ligue et d'une date, ses rencontres se chargent automatiquement ; sélectionner un match remplit les champs domicile/extérieur et conserve l'identifiant pour retrouver plus facilement son résultat. En **Journée**, le menu est filtré selon la date de cette journée et le calendrier se recharge après le choix de la ligue ou de la date.

Dans **Réglages → Calcul et présentation du bouclier**, **Latourou** reste le mode par défaut et conserve son calcul classique. **GEOBOARD** reproduit la feuille Excel : les quatre figures de départ correspondent aux sources `Traçage!M1:M4`, les Filles sont obtenues par transposition, puis les associations sont calculées ligne par ligne. Le code de la première figure (table `Nature!D2:E17`, nom défini `Figure`) décale cycliquement les maisons **et leur disposition dans la grille**. Les lignes s'affichent en `I`/`II` ; l'addition suit `EST.PAIR` (somme impaire → `I`, paire → `II`). Le choix de tradition pour les interprétations/prévisions reste indépendant du mode de calcul.

Vérifications de référence :

- Pour les sources `2111`, `2212`, `2211`, `1122`, le code de départ est `3`. Les valeurs par maison M1–M16 sont `2211, 1122, 2221, 1221, 1112, 1212, 2121, 1111, 1222, 2122, 1212, 1122, 2112, 2221, 2111, 2212`. L'ordre visuel Excel commence par `6, 5, 4, 3, 2, 1, 16, 15`.
- Pour la capture Chelsea–Aston Villa, les sources sont `1111`, `2111`, `2222`, `2121`, avec code de départ `5`. Les valeurs par maison M1–M16 sont `1222, 1121, 1122, 1121, 1222, 2121, 2121, 2221, 1121, 2122, 1221, 2112, 1111, 2111, 2222, 2121`. L'ordre visuel commence par `4, 3, 2, 1, 16, 15, 14, 13`, puis `8, 7, 6, 5`, `10, 9`, `11, 12`.

## Fiabilité des données locales

Chaque nouvelle prédiction enregistre `predictedAt` au moment où le calcul est produit et `createdAt` au moment où la fiche est sauvegardée. Elle porte aussi le mode, la tradition, une version du calcul (`latourou-v1` ou `geoboard-v1`) et, si le calendrier fournit un horodatage avec fuseau, l'heure prévue du coup d'envoi. Un horaire sans fuseau (par exemple une heure seule) n'est pas présenté comme vérifiable. L'historique indique si le calcul précède l'horaire prévu ; ces dates locales ne sont pas une preuve serveur et ne doivent pas être utilisées seules comme preuve de soumission pré-match.

Les enregistrements anciens sont conservés, mais restent explicitement sans horodatage/version fiable (`legacy-unknown`) : aucune date ni version n'est inventée. Le schéma local est maintenant v2 : au chargement, les bases v1 normalisées sont immédiatement réécrites dans le stockage local; l'import applique aussi la normalisation sans effacer l'historique. Les corrections de résultats sont horodatées, la source est normalisée, un identifiant fournisseur est conservé lorsqu'il existe et un résumé des versions précédentes est gardé. Les scores saisis ou reçus sont contrôlés (entiers, bornes, cohérence mi-temps/score final). Une seconde prédiction de même match, mode, tradition et version est refusée pour éviter de surpondérer l'apprentissage ; un ancien enregistrement sans version bloque aussi le doublon correspondant. Les doublons d'une journée sont signalés.

Aucun calcul GEOBOARD/Latourou ni classeur Excel n'a été modifié par ces contrôles. Latourou reste le mode par défaut.

Les régressions vérifient les exemples GEOBOARD, le rendu pour les 16 codes de départ, le maintien de Latourou par défaut, le filtrage des ligues par date, l'ajout des compétitions hors catalogue, la fusion/déduplication des fournisseurs, l'horodatage/version, la migration de l'historique ancien, la détection des doublons, la validation partagée et la parité du modèle. Depuis la racine, lancez :

```sh
npm test
npm run check
npm run check:edge  # Deno requis
```

Le test `schema-contract-regression.js` vérifie statiquement le SQL et l'accord des champs entre modèle, Edge Function et RPC, mais n'exécute pas PostgreSQL/Supabase. `shared-training-validation.test.mjs` teste les entrées strictes de la fonction, sans réseau/base. `shared-model-regression.test.mjs` compare le calcul partagé au modèle de l'application pour 24 cas, sans biais d'apprentissage personnel. `browser-protocol.test.mjs` confirme que le client n'envoie que les entrées approuvées, sans prédictions locales ni clés API.

## Entraînement partagé (prototype Supabase)

Supabase/PostgreSQL et une fonction Edge serveur sont le prototype d'entraînement partagé. Le projet de développement est actif; la migration et la fonction `shared-training` sont déployées, JWT vérifié, et les tables ont RLS. **Les écritures restent bloquées** (`SHARED_TRAINING_ENABLED=false`) et le client du navigateur reste désactivé (`enabled: false`). Le site GitHub Pages public n'a pas encore reçu les fichiers navigateur récents : aucune donnée locale n'est envoyée depuis ce site pour l'instant. Consultez [`supabase/README.md`](supabase/README.md) pour l'état exact et les étapes restantes.

## Publier gratuitement sur GitHub Pages

GitHub Pages héberge gratuitement les sites des dépôts publics avec le plan GitHub Free. Pour un dépôt nommé `geomancie-foot`, l'adresse sera :

```text
https://VOTRE-PSEUDO.github.io/geomancie-foot/
```

1. Créez un compte sur [github.com](https://github.com/) ou connectez-vous.
2. Créez un nouveau dépôt public nommé exactement `geomancie-foot`. Pour éviter un conflit de fichiers, ne l'initialisez pas avec un README.
3. Décompressez le paquet de publication, puis importez `index.html`, `README.md` et `.nojekyll` à la racine du dépôt avec **Add file → Upload files**. Pour conserver l'intégration Supabase facultative disponible (désactivée tant que non configurée), ajoutez aussi `supabase/browser-config.js` et le dossier `supabase/browser/` avec `shared-client.js` et `protocol.mjs`. Ajoutez le dossier `tests` pour conserver les régressions avec le code source; il n'est pas requis pour servir le site. Vous pouvez également importer les autres fichiers présents dans ce dépôt.
4. Dans le dépôt, ouvrez **Settings → Pages**.
5. Dans **Build and deployment**, choisissez **Deploy from a branch**, sélectionnez `main` et le dossier `/(root)`, puis cliquez **Save**.
6. Attendez la publication, puis cliquez sur **Visit site** dans la page Pages. La première publication peut prendre quelques minutes.

### Mettre à jour une version publiée

Sur la page **Code** du dépôt, utilisez **Add file → Upload files** et téléversez le nouveau `index.html` à la racine. Si le paquet contient des mises à jour, téléversez aussi `supabase/browser-config.js` (en conservant vos valeurs publiques si l'intégration est activée) et les fichiers de `supabase/browser/` avec leurs chemins. Les fichiers existants seront remplacés ; cliquez **Commit changes** sur `main`. GitHub Pages republiera le site automatiquement.

La page publiée sera publique. Le code source du dépôt sera également public.

## Clés API et données personnelles

- Ne mettez **aucune clé privée/API fournisseur** dans les fichiers du dépôt. Chaque utilisateur saisit sa clé fournisseur personnelle dans les réglages de l'application.
- Les clés fournisseurs personnelles sont conservées dans le stockage local du navigateur et ne sont pas incluses dans l'export JSON. Elles restent visibles par l'utilisateur dans son propre navigateur; cette version n'a pas de serveur privé pour les protéger comme des secrets côté serveur.
- L'intégration partagée facultative utilise `supabase/browser-config.js` pour l'objet `GF_SUPABASE_CONFIG`. Il contient l'URL de développement et une clé `publishable` publique, mais `enabled` reste `false`. Ces valeurs ne sont pas des secrets; ne mettez jamais de clé `secret`/`service_role` ou de clé API-Football serveur dans ce fichier.
- L'historique et l'auto-entraînement restent dans le navigateur de chaque utilisateur. Ils ne sont ni synchronisés entre appareils ni envoyés au dépôt. Utilisez l'export/import JSON pour transférer les données ; les clés API ne sont pas exportées.
- La récupération des scores et événements nécessite une connexion Internet, une clé API lorsque le fournisseur l'exige, et une couverture suffisante de la ligue/saison. Les quotas des fournisseurs sont séparés de l'hébergement GitHub Pages.

## Limites

GitHub Pages convient à cette application statique et personnelle. Le plan gratuit exige un dépôt public, et GitHub applique des limites d'utilisation à son service Pages. Il ne s'agit pas d'une garantie d'hébergement permanent sans conditions ; consultez les conditions officielles avant tout usage important.

Documentation : [Créer un site GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site) · [Limites GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)

## Utilisation locale

Ouvrez `index.html` dans un navigateur moderne pour tester les fonctions sans hébergement. Les fonctions qui appellent des API externes demandent Internet et peuvent dépendre des restrictions CORS du fournisseur.

> Application récréative : les estimations ne sont ni des garanties ni un conseil de pari.
