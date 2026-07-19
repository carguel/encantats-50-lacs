#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Régénère data.js à partir de metadata.json (métadonnées/horaires) et du fichier
GPX du parcours. Les photos elles-mêmes sont lues directement sur le disque
(dossiers photos/<lac>/ et photos/poi/<point>/) — plus besoin de repasser par
l'app mobile pour ajouter, retoucher ou retirer des photos : il suffit de
modifier le contenu des dossiers et de relancer ce script.

Usage :
    python3 generer-data-js.py
    python3 generer-data-js.py --metadata metadata.json --gpx mon-parcours.gpx --out data.js

Par défaut, le script cherche "metadata.json" et un fichier .gpx dans le dossier courant.

Ce script :
  1. Lit les 4 tracés journaliers du GPX (ignore la trace "Non réalisé")
  2. Simplifie chaque tracé (réduction du nombre de points, forme conservée)
  3. Associe chaque lac *visité* de metadata.json à son waypoint GPX réel,
     en gérant les noms en doublon (ex: deux "Estany Llong") via la position
     GPS captée par l'app quand elle est disponible
  4. Pour chaque lac, scanne le dossier photos/<dossier>/ correspondant et
     inclut toutes les images trouvées (peu importe leur nom) — un lac sans
     aucune photo dans son dossier n'est pas affiché sur la carte
  5. Extrait les points d'intérêt : bivouacs (renommés "Bivouac Jour N" selon
     le tracé le plus proche) et les sommets listés dans SOMMETS_VOULUS, et
     scanne de la même façon photos/poi/<point>/
  6. Écrit le résultat dans data.js
"""

import argparse
import glob
import json
import math
import re
import sys
import unicodedata
import xml.etree.ElementTree as ET
from collections import defaultdict
from datetime import datetime
from pathlib import Path

# Pillow est optionnel : nécessaire uniquement pour lire la date EXIF des photos
# des points d'intérêt. Le script continue de fonctionner sans (juste pas de date POI).
try:
    from PIL import Image
    from PIL.ExifTags import TAGS
    PIL_DISPONIBLE = True
except ImportError:
    PIL_DISPONIBLE = False

NS = '{http://www.topografix.com/GPX/1/1}'

# ---------------------------------------------------------------------------
# Paramètres à ajuster si besoin
# ---------------------------------------------------------------------------

# Corrections de noms : si un nom dans metadata.json ne correspond à aucun
# waypoint GPX à cause d'une orthographe différente, ajoutez une entrée ici :
# norm("nom dans metadata.json") -> norm("nom dans le GPX")
ALIASES_BRUTES = {
    'Lac de Naut de Saboredo': 'Lac de Naut de Sabodero',
    'Estany de Saburó': 'Estany de Saturo',
}

# Sommets à faire apparaître comme points d'intérêt (nom exact tel que dans le GPX)
SOMMETS_VOULUS_BRUTS = [
    'Tuc de Ratèra',
    'Gran Tuc de Colomèrs',
    "Tuc deth Pòrt de Vielha",
]

# Altitudes officielles des sommets (le GPX ne les fournit pas de façon fiable)
ALTITUDES_SOMMETS_BRUTES = {
    'Tuc de Ratèra': 2861,
    'Gran Tuc de Colomèrs': 2933,
    "Tuc deth Pòrt de Vielha": 2606,
}

# Couleur par jour (doit rester cohérent avec app.js / style.css)
DAY_COLORS = {'Jour 1': '#4FA8A0', 'Jour 2': '#7FB88A', 'Jour 3': '#C98A4B', 'Jour 4': '#E8A33D'}

# Tolérance de simplification des tracés (plus petit = plus de détail, fichier plus gros)
RDP_EPSILON = 0.00005

# ---------------------------------------------------------------------------
# Fonctions utilitaires
# ---------------------------------------------------------------------------

def norm(s):
    """Normalise un nom : sans accents, minuscules, espaces uniques."""
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode('ascii')
    return re.sub(r'\s+', ' ', s.lower().strip())


def haversine(a, b):
    """Distance en mètres entre deux points (lat, lon)."""
    R = 6371000
    lat1, lon1 = math.radians(a[0]), math.radians(a[1])
    lat2, lon2 = math.radians(b[0]), math.radians(b[1])
    dlat, dlon = lat2 - lat1, lon2 - lon1
    h = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
    return 2 * R * math.asin(math.sqrt(h))


def rdp(points, epsilon):
    """Simplification de Douglas-Peucker : réduit le nombre de points d'un tracé
    tout en conservant sa forme générale."""
    if len(points) < 3:
        return points

    def perp_dist(pt, start, end):
        if start == end:
            return math.hypot(pt[0] - start[0], pt[1] - start[1])
        x1, y1 = start
        x2, y2 = end
        x0, y0 = pt
        num = abs((y2 - y1) * x0 - (x2 - x1) * y0 + x2 * y1 - y2 * x1)
        den = math.hypot(y2 - y1, x2 - x1)
        return num / den

    dmax, idx = 0, 0
    for i in range(1, len(points) - 1):
        d = perp_dist(points[i], points[0], points[-1])
        if d > dmax:
            idx, dmax = i, d

    if dmax > epsilon:
        left = rdp(points[:idx + 1], epsilon)
        right = rdp(points[idx:], epsilon)
        return left[:-1] + right
    return [points[0], points[-1]]


def nearest_day(pos, tracks):
    """Trouve le jour + la position exacte (index dans le tracé) les plus proches de `pos`.
    Retourne (jour, index_dans_le_trace, distance_en_m). L'index sert à ordonner
    chronologiquement les points (lacs et POI) le long du parcours."""
    best_day, best_idx, best_dist = None, None, float('inf')
    for day, pts in tracks.items():
        for i, p in enumerate(pts):
            d = haversine(pos, p)
            if d < best_dist:
                best_dist, best_day, best_idx = d, day, i
    return best_day, best_idx, best_dist


def trouver_fichier_gpx(dossier):
    candidats = sorted(glob.glob(str(dossier / '*.gpx')))
    return candidats[0] if candidats else None


def slug(nom):
    """Convertit un nom en identifiant de dossier (sans accents/espaces/ponctuation)."""
    s = unicodedata.normalize('NFKD', nom).encode('ascii', 'ignore').decode('ascii')
    s = s.lower()
    s = re.sub(r'[^a-z0-9]+', '-', s).strip('-')
    return s


EXTENSIONS_IMAGES = {'.jpg', '.jpeg', '.png', '.webp'}


def photos_du_dossier(chemin_dossier):
    """Liste les fichiers images d'un dossier, triés par nom."""
    if not chemin_dossier.exists():
        return []
    return sorted(f.name for f in chemin_dossier.iterdir() if f.suffix.lower() in EXTENSIONS_IMAGES)


def date_exif(chemin_photo):
    """Lit la date de prise de vue (EXIF) d'une photo. Retourne None si indisponible
    (pas de Pillow installé, pas de métadonnées EXIF, format non supporté, etc.)."""
    if not PIL_DISPONIBLE:
        return None
    try:
        img = Image.open(chemin_photo)
        exif = img.getexif()
        if not exif:
            return None
        for tag_id, valeur in exif.items():
            tag = TAGS.get(tag_id, tag_id)
            if tag in ('DateTimeOriginal', 'DateTime'):
                dt = datetime.strptime(str(valeur), '%Y:%m:%d %H:%M:%S')
                return dt.strftime('%d/%m/%Y %H:%M:%S')
    except Exception:
        pass
    return None


# ---------------------------------------------------------------------------
# Programme principal
# ---------------------------------------------------------------------------

def main():
    parser = argparse.ArgumentParser(description="Régénère data.js à partir de metadata.json + GPX")
    parser.add_argument('--metadata', default='metadata.json', help="Chemin du fichier metadata.json")
    parser.add_argument('--gpx', default=None, help="Chemin du fichier GPX (auto-détecté si omis)")
    parser.add_argument('--out', default='data.js', help="Fichier de sortie")
    args = parser.parse_args()

    ici = Path('.').resolve()

    meta_path = Path(args.metadata)
    if not meta_path.exists():
        sys.exit(f"❌ Fichier introuvable : {meta_path}\n"
                  f"   Placez metadata.json dans ce dossier, ou utilisez --metadata chemin/vers/metadata.json")

    if args.gpx:
        gpx_path = Path(args.gpx)
        if not gpx_path.exists():
            sys.exit(f"❌ Fichier GPX introuvable : {gpx_path}")
    else:
        trouve = trouver_fichier_gpx(ici)
        if not trouve:
            sys.exit("❌ Aucun fichier .gpx trouvé dans ce dossier.\n"
                      "   Utilisez --gpx chemin/vers/fichier.gpx")
        gpx_path = Path(trouve)
        print(f"📄 GPX auto-détecté : {gpx_path.name}")

    ALIASES = {norm(k): norm(v) for k, v in ALIASES_BRUTES.items()}
    SOMMETS_VOULUS = {norm(n) for n in SOMMETS_VOULUS_BRUTS}

    # --- Lecture du GPX ---
    tree = ET.parse(gpx_path)
    root = tree.getroot()

    candidates_by_norm = defaultdict(list)
    for w in root.findall(f'{NS}wpt'):
        type_el = w.find(f'{NS}type')
        if type_el is None or type_el.text != 'river':
            continue
        name = w.find(f'{NS}name').text
        candidates_by_norm[norm(name)].append((float(w.get('lat')), float(w.get('lon'))))

    tracks = {}
    for trk in root.findall(f'{NS}trk'):
        name_el = trk.find(f'{NS}name')
        name = name_el.text.strip() if name_el is not None else ''
        if norm(name).startswith('non realis'):
            continue  # trace "Non réalisé" ignorée
        pts = [(float(p.get('lat')), float(p.get('lon'))) for p in trk.findall(f'{NS}trkseg/{NS}trkpt')]
        tracks[name] = pts

    print(f"🥾 Tracés trouvés : {', '.join(f'{n} ({len(p)} pts)' for n, p in tracks.items())}")

    # --- Points d'intérêt : bivouacs + sommets choisis ---
    ALTITUDES_SOMMETS = {norm(k): v for k, v in ALTITUDES_SOMMETS_BRUTES.items()}
    poi = []
    for w in root.findall(f'{NS}wpt'):
        type_el = w.find(f'{NS}type')
        name_el = w.find(f'{NS}name')
        ele_el = w.find(f'{NS}ele')
        typ = type_el.text if type_el is not None else ''
        name = name_el.text if name_el is not None else ''
        lat, lon = float(w.get('lat')), float(w.get('lon'))
        if typ == 'camping':
            day, idx, _ = nearest_day((lat, lon), tracks)
            altitude = round(float(ele_el.text)) if ele_el is not None else None
            poi.append({'nom': f'Bivouac {day}', 'type': 'bivouac', 'lat': lat, 'lon': lon,
                        'altitude': altitude, '_navDay': day, '_navIdx': idx})
        elif typ == 'sommet' and norm(name) in SOMMETS_VOULUS:
            day, idx, _ = nearest_day((lat, lon), tracks)
            altitude = ALTITUDES_SOMMETS.get(norm(name))
            poi.append({'nom': name, 'type': 'sommet', 'lat': lat, 'lon': lon,
                        'altitude': altitude, '_navDay': day, '_navIdx': idx})

    print(f"📍 Points d'intérêt : {len(poi)} ({sum(1 for p in poi if p['type']=='bivouac')} bivouacs, "
          f"{sum(1 for p in poi if p['type']=='sommet')} sommets)")

    # --- Photos des points d'intérêt (dossiers remplis manuellement) ---
    poi_photos_dir = ici / 'photos' / 'poi'
    total_photos_poi = 0
    if not PIL_DISPONIBLE:
        print("ℹ️  Pillow non installé (pip install Pillow) : date des POI non disponible (altitude OK quand même)")
    for p in poi:
        d = slug(p['nom'])
        p['dossier'] = d
        fichiers = photos_du_dossier(poi_photos_dir / d)
        p['photos'] = fichiers
        p['date'] = date_exif(poi_photos_dir / d / fichiers[0]) if fichiers else None
        total_photos_poi += len(fichiers)
        marque = f"{len(fichiers)} photo(s)" if fichiers else "aucune photo (dossier vide ou absent)"
        print(f"   📷 {p['nom']:25} → photos/poi/{d}/  [{marque}]")
    print(f"   Total photos POI : {total_photos_poi}")

    # --- Simplification des tracés ---
    simplified = {}
    for name, pts in tracks.items():
        s = rdp(pts, RDP_EPSILON)
        simplified[name] = s
        print(f"   {name} : {len(pts)} → {len(s)} points")

    # --- Lecture et matching des lacs ---
    with open(meta_path, 'r', encoding='utf-8') as f:
        data = json.load(f)

    # metadata.json ne sert plus qu'aux métadonnées (nom, altitude, horaire, position,
    # dossier) — les photos elles-mêmes sont lues directement sur le disque, ce qui
    # permet d'en ajouter/retoucher/retirer sans repasser par l'app mobile.
    visites = [v for v in data['visites'] if v.get('valide')]
    # On traite d'abord les lacs ayant une position GPS captée (pour désambiguïser
    # les noms en doublon en priorité), les autres récupèrent ce qu'il reste.
    visites_sorted = sorted(visites, key=lambda v: 0 if v.get('position') else 1)

    lacs_out = []
    unmatched = []
    sans_photo = []
    for v in visites_sorted:
        key = norm(v['nom'])
        key = ALIASES.get(key, key)
        cands = candidates_by_norm.get(key, [])
        if not cands:
            unmatched.append(v['nom'])
            continue

        if len(cands) == 1:
            chosen = cands[0]
        elif v.get('position'):
            own = (v['position']['lat'], v['position']['lng'])
            chosen = min(cands, key=lambda c: haversine(own, c))
        else:
            chosen = cands[0]  # pas de position propre : on prend ce qu'il reste

        cands.remove(chosen)  # ce candidat n'est plus disponible pour un éventuel doublon

        # Dossier photos : celui connu de l'app, ou à défaut un nom calculé de la
        # même façon (utile si ce lac n'a jamais eu de photo exportée depuis l'app)
        dossier = v.get('dossierPhotos') or f"{v['ordre']}-{slug(v['nom'])}"
        fichiers = photos_du_dossier(ici / 'photos' / dossier)
        if not fichiers:
            sans_photo.append(f"{v['nom']} (photos/{dossier}/)")
            continue

        day, idx, dist = nearest_day(chosen, tracks)
        lacs_out.append({
            'id': v['id'], 'nom': v['nom'], 'altitude': v['altitude'], 'ordre': v['ordre'],
            'date': v['dateVisiteFormatee'], 'lat': chosen[0], 'lon': chosen[1],
            'jour': day, 'distJour': round(dist),
            'dossier': dossier,
            'photos': fichiers,
            '_navDay': day, '_navIdx': idx
        })

    lacs_out.sort(key=lambda l: l['ordre'])
    # Renumérotation 1..N pour l'affichage (l'ordre chronologique d'origine, sur 60 lacs,
    # sert uniquement au tri ci-dessus ; "id" reste inchangé, seul "ordre" est renuméroté)
    for i, l in enumerate(lacs_out, start=1):
        l['ordre'] = i

    print(f"\n✅ Lacs affichés (avec photo) : {len(lacs_out)} / {len(visites)} lacs visités")
    if sans_photo:
        print(f"ℹ️  Visités mais sans photo pour l'instant (non affichés) :")
        for s in sans_photo:
            print(f"   - {s}")
    if unmatched:
        print(f"⚠️  Non trouvés dans le GPX (vérifiez l'orthographe ou ajoutez un alias) : {unmatched}")

    # --- Ordre chronologique combiné (lacs + POI), pour la navigation précédent/suivant ---
    # Basé sur la position réelle de chaque point le long des 4 tracés (jour + index dans le tracé),
    # calculée automatiquement à partir du GPX — pas besoin de le spécifier à la main.
    DAY_ORDER = {'Jour 1': 0, 'Jour 2': 1, 'Jour 3': 2, 'Jour 4': 3}
    combinable = [('lac', l) for l in lacs_out] + [('poi', p) for p in poi]
    combinable.sort(key=lambda t: (DAY_ORDER.get(t[1]['_navDay'], 99), t[1]['_navIdx']))
    for i, (_, obj) in enumerate(combinable):
        obj['navIndex'] = i
        del obj['_navDay']
        del obj['_navIdx']

    print(f"🧭 Ordre de navigation calculé sur {len(combinable)} points (lacs + POI mélangés chronologiquement)")

    # --- Construction du payload final ---
    payload = {
        'meta': {
            'titre': "Le défi des 50 lacs — Encantats",
            'sousTitre': "4 jours à travers les Encantats, Pyrénées",
        },
        'jours': [
            {'nom': n, 'couleur': DAY_COLORS[n], 'trace': simplified[n]}
            for n in ['Jour 1', 'Jour 2', 'Jour 3', 'Jour 4'] if n in simplified
        ],
        'lacs': lacs_out,
        'poi': poi,
    }

    out_path = Path(args.out)
    with open(out_path, 'w', encoding='utf-8') as f:
        f.write('const DATA = ')
        json.dump(payload, f, ensure_ascii=False)
        f.write(';\n')

    taille_ko = out_path.stat().st_size / 1024
    print(f"\n📦 {out_path} généré ({taille_ko:.1f} Ko)")
    print("   → Rechargez index.html (ou republiez sur GitHub Pages) pour voir les changements.")


if __name__ == '__main__':
    main()
