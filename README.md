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

## 🔄 Mettre à jour vous-même (nouvelles photos, etc.)

Un script régénère `data.js` automatiquement. **La liste des lacs visités est figée** (basée sur votre dernier export `metadata.json`, qui ne sert plus qu'aux métadonnées : nom, altitude, horaire, position) — **plus besoin de repasser par l'app mobile** pour gérer les photos : le script scanne directement le contenu des dossiers `photos/<lac>/` et `photos/poi/<point>/` sur votre disque.

### Ce qu'il vous faut (une fois pour toutes)

- Le fichier **`metadata.json`** (celui déjà utilisé, pas besoin de le régénérer sauf si la liste des lacs visités change un jour)
- Le fichier **`.gpx`** de votre parcours (celui avec les traces "Jour 1" à "Jour 4")
- Python 3 installé sur votre ordinateur
- *(Optionnel)* Le module Pillow (`pip install Pillow`) pour que la date des photos de bivouacs/sommets soit détectée automatiquement — sans lui, tout fonctionne quand même, seule cette date sera absente

### Ajouter, retoucher ou retirer des photos

Plus simple qu'avant : ajoutez, remplacez ou supprimez directement des fichiers images dans `photos/<dossier-du-lac>/` (n'importe quel nom de fichier, formats `.jpg`, `.jpeg`, `.png` ou `.webp`), puis relancez :

```bash
python3 generer-data-js.py
```

Le script prend automatiquement en compte le contenu actuel des dossiers. Un lac visité dont le dossier photo est vide (ou absent) n'apparaît simplement pas sur la carte — pratique si vous voulez temporairement retirer un lac le temps de retoucher ses photos.

### Détecter automatiquement les fichiers

```bash
# Placez metadata.json et le .gpx dans le dossier du site, puis :
python3 generer-data-js.py
```

Le script détecte automatiquement le fichier `.gpx` du dossier (s'il n'y en a qu'un) et cherche `metadata.json` par défaut. Pour préciser les chemins explicitement :

```bash
python3 generer-data-js.py --metadata chemin/metadata.json --gpx chemin/parcours.gpx
```

Il affiche un résumé complet : lacs affichés, lacs visités mais sans photo pour l'instant (donc non affichés), noms non reconnus le cas échéant, et photos trouvées pour chaque point d'intérêt. Il ne touche à rien d'autre (`app.js`, `style.css` restent inchangés).

**Ensuite :** republiez sur GitHub Pages (voir plus haut) comme d'habitude.

### Si un lac n'est pas reconnu

Le script affiche un avertissement si un nom de `metadata.json` ne correspond à aucun waypoint du GPX (typiquement en cas de faute d'orthographe différente entre les deux fichiers). Ouvrez `generer-data-js.py`, repérez le dictionnaire `ALIASES_BRUTES` en haut du fichier, et ajoutez une ligne :

```python
ALIASES_BRUTES = {
    'Nom tel que dans metadata.json': 'Nom tel que dans le GPX',
    ...
}
```

### Ajouter des photos pour les bivouacs et sommets

Contrairement aux lacs, les bivouacs et sommets ne sont pas suivis par l'app mobile — il n'y a donc pas de `metadata.json` pour eux. Le principe est plus simple : **vous déposez vous-même les photos dans le bon dossier**, et le script les détecte automatiquement à la prochaine régénération.

**Dossiers attendus** (déjà les bons noms pour vos points actuels) :

```
photos/poi/bivouac-jour-1/
photos/poi/bivouac-jour-2/
photos/poi/bivouac-jour-3/
photos/poi/tuc-de-ratera/
photos/poi/gran-tuc-de-colomers/
photos/poi/tuc-deth-port-de-vielha/
```

Déposez-y vos photos (n'importe quel nom de fichier, formats `.jpg`, `.jpeg`, `.png` ou `.webp`), puis relancez :

```bash
python3 generer-data-js.py
```

Le résumé affiché vous confirme combien de photos ont été trouvées pour chaque point. Un dossier vide ou absent = le point reste cliquable sur la carte mais affiche "Pas encore de photo pour ce point."



Le site inclut désormais :
- Un cœur "j'aime" ♥ sur chaque lac, activable/désactivable par tous les visiteurs
- Un classement **🏆 Top 10** basé sur le nombre de "j'aime"
- Un compteur de visites (total + visiteurs uniques) affiché dans le bandeau titre

### ⚠️ Étape indispensable : les règles de sécurité Firebase

Le fichier `firebase-rules.json` contient les règles à appliquer sur votre base de données Firebase.

**Pourquoi c'est important** : par défaut, Firebase démarre en "mode test", qui **expire automatiquement au bout de 30 jours** — passé ce délai, les "j'aime" et le compteur cesseraient de fonctionner sans prévenir. Il faut donc remplacer ces règles temporaires par des règles permanentes.

**Comment faire :**
1. Allez sur [console.firebase.google.com](https://console.firebase.google.com) → votre projet → **Realtime Database** → onglet **Règles**
2. Remplacez tout le contenu par celui du fichier `firebase-rules.json` fourni
3. **Publier**

Ces règles autorisent la lecture/écriture des "j'aime" et compteurs (nécessaire puisqu'il n'y a pas de compte utilisateur), tout en validant que chaque entrée est bien un simple booléen `true`, et en bloquant l'accès à toute autre partie de la base.

### Comment ça fonctionne (pour info)

- Chaque visiteur reçoit un identifiant anonyme stocké dans son navigateur (`localStorage`) — pas de compte, pas de mot de passe
- Il peut aimer puis retirer son "j'aime" en re-cliquant sur le cœur
- ⚠️ Ce n'est pas un système anti-triche robuste (navigation privée, autre appareil = un nouveau "j'aime" possible) — largement suffisant pour un partage familial, mais à savoir
- Le classement Top 10 n'inclut que les lacs ayant reçu au moins un "j'aime"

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
