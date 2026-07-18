# 🏔️ Le défi des 50 lacs — Site de partage

## Ce que contient ce dossier

```
index.html      → la page du site
style.css       → mise en forme (thème "nuit alpine")
app.js          → logique (carte, panneau, galerie, lightbox)
data.js         → données des 50 lacs + tracés (déjà généré, rien à toucher)
photos/         → DOSSIER VIDE — à remplir (voir étape 1)
```

## Contenu du site

- **50 lacs** affichés sur la carte (ceux avec au moins une photo — "Lac de Mar" a été exclu car validé sans photo)
- **4 tracés journaliers** (Jour 1 à 4), chacun dans une couleur distincte ; la trace "Non réalisé" n'apparaît pas
- Chaque lac est positionné avec les coordonnées du waypoint GPX d'origine (pas la position GPS captée pendant la rando)
- Clic sur un lac → panneau avec galerie photo (plein écran sur mobile, panneau latéral sur desktop)
- Bouton "☰ Liste" en alternative à la carte
- Chaque lac a un lien direct partageable (ex: `...#lac-3` ouvre directement sa galerie)

---

## Étape 1 — Ajouter vos photos

Copiez votre dossier **`photos/`** existant (celui généré par l'app lors de l'export, avec les sous-dossiers `1-estanyola-de-gerber/`, `3-estany-de-gerber/`, etc.) directement dans ce dossier, en remplaçant le dossier `photos/` vide fourni ici.

Les noms de sous-dossiers et de fichiers correspondent exactement à ceux de votre export — aucun renommage nécessaire.

## Étape 2 — Tester en local

Double-cliquez sur `index.html` pour l'ouvrir dans votre navigateur (PC). La carte a besoin d'internet pour charger le fond de carte, mais vos photos s'affichent même sans connexion si elles sont bien présentes dans `photos/`.

## Étape 3 — Publier sur GitHub Pages (gratuit)

### Si vous n'avez jamais utilisé GitHub

1. Créer un compte sur [github.com](https://github.com) (gratuit)
2. Installer [GitHub Desktop](https://desktop.github.com/) (interface graphique, pas de ligne de commande nécessaire)

### Publication

1. Dans GitHub Desktop : **File → New Repository**, nommez-le par exemple `encantats-50-lacs`
2. Choisissez comme dossier local celui-ci (contenant `index.html`, `photos/`, etc.)
3. **Publish repository** (laissez "Keep this code private" décoché si vous voulez que le site soit accessible publiquement — nécessaire pour GitHub Pages gratuit)
4. Sur github.com, ouvrez votre nouveau repository → **Settings → Pages**
5. Sous "Source", choisissez la branche `main` et le dossier `/ (root)` → **Save**
6. Après 1-2 minutes, votre site est en ligne à une adresse du type :
   ```
   https://votre-pseudo.github.io/encantats-50-lacs/
   ```

### Mises à jour ultérieures

Si vous ajoutez ou modifiez des photos plus tard : dans GitHub Desktop, les changements apparaissent automatiquement → écrivez un message de commit → **Commit** → **Push origin**. Le site se met à jour en 1-2 minutes.

---

## ⭐ Votes, Top 10 et compteur de visites

Le site inclut désormais :
- Une notation par étoiles (1 à 5) sur chaque lac, votable par tous les visiteurs
- Un classement **🏆 Top 10** basé sur la moyenne des votes
- Un compteur de visites (total + visiteurs uniques) affiché dans le bandeau titre

### ⚠️ Étape indispensable : les règles de sécurité Firebase

Le fichier `firebase-rules.json` contient les règles à appliquer sur votre base de données Firebase.

**Pourquoi c'est important** : par défaut, Firebase démarre en "mode test", qui **expire automatiquement au bout de 30 jours** — passé ce délai, les votes et le compteur cesseraient de fonctionner sans prévenir. Il faut donc remplacer ces règles temporaires par des règles permanentes.

**Comment faire :**
1. Allez sur [console.firebase.google.com](https://console.firebase.google.com) → votre projet → **Realtime Database** → onglet **Règles**
2. Remplacez tout le contenu par celui du fichier `firebase-rules.json` fourni
3. **Publier**

Ces règles autorisent la lecture/écriture des votes et compteurs (nécessaire puisqu'il n'y a pas de compte utilisateur), tout en validant que les notes sont bien des nombres entre 1 et 5, et en bloquant l'accès à toute autre partie de la base.

### Comment ça fonctionne (pour info)

- Chaque visiteur reçoit un identifiant anonyme stocké dans son navigateur (`localStorage`) — pas de compte, pas de mot de passe
- Il peut voter puis changer d'avis (son vote précédent est simplement remplacé)
- ⚠️ Ce n'est pas un système anti-triche robuste (navigation privée, autre appareil = un nouveau "vote" possible) — largement suffisant pour un partage familial, mais à savoir
- Le classement Top 10 n'inclut que les lacs ayant reçu au moins un vote

### Fichiers ajoutés

| Fichier | Rôle |
|---|---|
| `firebase-config.js` | Connexion à votre base Firebase (clés publiques, sans risque) |
| `firebase-rules.json` | Règles de sécurité à coller dans la console Firebase (voir ci-dessus) |



Avec vos ~400 Mo de photos, vous êtes bien en dessous de la limite de 1 Go de GitHub Pages — aucune compression nécessaire.

## 🔗 Partager

Le lien complet (`https://votre-pseudo.github.io/encantats-50-lacs/`) montre la carte. Pour envoyer un lien qui ouvre directement un lac précis à quelqu'un, ajoutez `#lac-ID` à la fin (l'ID de chaque lac est visible dans `data.js` si besoin, ou plus simplement : ouvrez le lac sur le site déjà en ligne, copiez l'URL affichée dans la barre d'adresse une fois le panneau ouvert — elle se met à jour automatiquement).

## 🛠️ Si vous voulez modifier quelque chose plus tard

- **Textes du titre/sous-titre** : dans `index.html`, section `<header class="hud">`
- **Couleurs des jours** : dans `app.js`... en fait non — elles sont dans `data.js` (champ `couleur` de chaque jour) et dans `index.html` (attributs `style="--chip-color:..."` des boutons de légende) : il faut modifier les deux pour rester cohérent
- **Données des lacs/tracés** : générées automatiquement à partir de votre GPX + metadata.json — si vous voulez les régénérer (nouvelles photos associées, etc.), renvoyez-moi le nouveau `metadata.json`
