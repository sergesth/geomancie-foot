# Géomancie Foot — Latourou

Application web autonome de prédiction ludique par géomancie africaine Latourou. Elle est composée d'un seul fichier HTML, sans compilation, serveur applicatif, base de données, framework ni dépendance externe.

Dans **Match unique**, les rencontres de la ligue et de la date choisies sont chargées automatiquement. Sélectionner une rencontre remplit les champs domicile/extérieur et conserve l'identifiant du match pour retrouver plus facilement son résultat. En **Journée**, le calendrier se recharge automatiquement après le choix de la ligue ou de la date.

Dans **Réglages → Calcul et présentation du bouclier**, **Latourou** reste le mode par défaut et conserve son calcul classique. **GEOBOARD** reproduit la séquence de la feuille Excel : les quatre figures de départ sont les sources `Traçage!M1:M4`, les Filles sont obtenues par transposition, puis les associations sont calculées ligne par ligne. Le code de la première figure (table `Nature!D2:E17`, nom défini `Figure`) sélectionne le décalage de maisons via la table `Numero`. Les lignes s'affichent en `I`/`II` ; l'addition suit `EST.PAIR` (somme impaire → `I`, paire → `II`).

Vérification de référence : pour les sources `2111`, `2212`, `2211`, `1122`, le code Excel de la première figure est `3`. Le mode GEOBOARD reproduit alors les 16 valeurs de la capture, de M1 à M16 : `2211, 1122, 2221, 1221, 1112, 1212, 2121, 1111, 1222, 2122, 1212, 1122, 2112, 2221, 2111, 2212`. Le choix de tradition pour les interprétations/prévisions reste indépendant du mode de calcul.

## Publier gratuitement sur GitHub Pages

GitHub Pages héberge gratuitement les sites des dépôts publics avec le plan GitHub Free. Pour un dépôt nommé `geomancie-foot`, l'adresse sera :

```text
https://VOTRE-PSEUDO.github.io/geomancie-foot/
```

1. Créez un compte sur [github.com](https://github.com/) ou connectez-vous.
2. Créez un nouveau dépôt public nommé exactement `geomancie-foot`. Pour éviter un conflit de fichiers, ne l'initialisez pas avec un README.
3. Décompressez le paquet de publication, puis importez `index.html`, `README.md` et `.nojekyll` à la racine du dépôt avec **Add file → Upload files**. Vous pouvez aussi simplement importer les fichiers présents dans ce dossier.
4. Dans le dépôt, ouvrez **Settings → Pages**.
5. Dans **Build and deployment**, choisissez **Deploy from a branch**, sélectionnez `main` et le dossier `/(root)`, puis cliquez **Save**.
6. Attendez la publication, puis cliquez sur **Visit site** dans la page Pages. La première publication peut prendre quelques minutes.

### Mettre à jour une version publiée

Sur la page **Code** du dépôt, utilisez **Add file → Upload files** et téléversez le nouveau `index.html` depuis le paquet décompressé, à la racine. Le fichier existant sera remplacé ; cliquez **Commit changes** sur `main`. GitHub Pages republiera le site automatiquement.

La page publiée sera publique. Le code source du dépôt sera également public.

## Clés API et données personnelles

- Ne mettez **aucune clé API dans les fichiers du dépôt**. Chaque utilisateur saisit sa propre clé dans les réglages de l'application.
- Les clés API sont conservées dans le stockage local du navigateur et ne sont pas incluses dans l'export JSON. Elles restent toutefois visibles par l'utilisateur dans son propre navigateur ; cette version n'a pas de serveur privé pour les protéger comme des secrets côté serveur.
- L'historique et l'auto-entraînement restent dans le navigateur de chaque utilisateur. Ils ne sont ni synchronisés entre appareils ni envoyés au dépôt. Utilisez l'export/import JSON pour transférer les données ; les clés API ne sont pas exportées.
- La récupération des scores et événements nécessite une connexion Internet, une clé API lorsque le fournisseur l'exige, et une couverture suffisante de la ligue/saison. Les quotas des fournisseurs sont séparés de l'hébergement GitHub Pages.

## Limites

GitHub Pages convient à cette application statique et personnelle. Le plan gratuit exige un dépôt public, et GitHub applique des limites d'utilisation à son service Pages. Il ne s'agit pas d'une garantie d'hébergement permanent sans conditions ; consultez les conditions officielles avant tout usage important.

Documentation : [Créer un site GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site) · [Limites GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)

## Utilisation locale

Ouvrez `index.html` dans un navigateur moderne pour tester les fonctions sans hébergement. Les fonctions qui appellent des API externes demandent Internet et peuvent dépendre des restrictions CORS du fournisseur.

> Application récréative : les estimations ne sont ni des garanties ni un conseil de pari.
