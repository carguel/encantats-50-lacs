(function () {
  'use strict';

  // Filet de sécurité : affiche toute erreur inattendue directement sur la page
  // au lieu d'un échec silencieux qui bloquerait l'ensemble des interactions.
  function showFatalError(msg) {
    var box = document.createElement('div');
    box.style.cssText = 'position:fixed;inset:16px auto auto 16px;z-index:5000;max-width:340px;' +
      'background:#3a1414;border:1px solid #a33;color:#ffdada;padding:12px 16px;border-radius:10px;' +
      'font-family:monospace;font-size:12px;box-shadow:0 8px 24px rgba(0,0,0,0.5);';
    box.textContent = '⚠️ Erreur : ' + msg;
    document.body.appendChild(box);
  }
  window.addEventListener('error', function (e) {
    showFatalError(e.message);
  });

  // ---------- Identifiant visiteur (anonyme, local au navigateur) ----------
  function getVisitorId() {
    var key = 'encantats_visitor_id';
    var id = localStorage.getItem(key);
    if (!id) {
      id = (crypto && crypto.randomUUID) ? crypto.randomUUID() :
        'v-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10);
      localStorage.setItem(key, id);
    }
    return id;
  }
  var visitorId = getVisitorId();

  // ---------- Firebase : votes + compteur de visites ----------
  var votesData = {};       // { lacId: { visitorId: note, ... }, ... }
  var firebaseReady = (typeof db !== 'undefined');

  if (firebaseReady) {
    try {
      // Compteur de visites (total + visiteurs uniques)
      db.ref('visits/totalCount').transaction(function (v) { return (v || 0) + 1; });

      var uniqueRef = db.ref('visits/uniqueVisitors/' + visitorId);
      uniqueRef.once('value').then(function (snap) {
        if (!snap.exists()) {
          uniqueRef.set(Date.now());
          db.ref('visits/uniqueCount').transaction(function (v) { return (v || 0) + 1; });
        }
      }).catch(function (err) { console.error('Compteur visiteurs uniques:', err); });

      db.ref('visits').on('value', function (snap) {
        var v = snap.val() || {};
        var total = v.totalCount || 0;
        var uniques = v.uniqueCount || 0;
        var el = document.getElementById('hudVisits');
        if (el) el.textContent = '👣 ' + total + ' visite' + (total > 1 ? 's' : '') + ' · ' + uniques + ' visiteur' + (uniques > 1 ? 's' : '') + ' unique' + (uniques > 1 ? 's' : '');
      }, function (err) { console.error('Lecture visites:', err); });

      // Votes (mis à jour en direct)
      db.ref('votes').on('value', function (snap) {
        votesData = snap.val() || {};
        refreshOpenViews();
      }, function (err) { console.error('Lecture votes:', err); });

    } catch (err) {
      console.error('Firebase indisponible:', err);
      firebaseReady = false;
    }
  } else {
    console.warn('Firebase non chargé : votes et compteur de visites désactivés.');
  }

  function lacStats(lacId) {
    var votes = votesData[lacId] || {};
    var vals = Object.keys(votes).map(function (k) { return votes[k]; });
    var count = vals.length;
    var avg = count ? vals.reduce(function (a, b) { return a + b; }, 0) / count : 0;
    return { count: count, avg: avg, mine: votes[visitorId] || 0 };
  }

  function castVote(lacId, rating) {
    if (!firebaseReady) {
      alert('⚠️ Le vote n\'est pas disponible pour le moment (connexion au serveur impossible).');
      return;
    }
    db.ref('votes/' + lacId + '/' + visitorId).set(rating);
  }

  // Rafraîchit les vues actuellement ouvertes quand les votes changent en direct
  function refreshOpenViews() {
    if (currentLacId !== null && panel.classList.contains('open')) {
      renderPanelStars();
    }
    if (!top10Overlay.hidden) buildTop10();
    if (!listOverlay.hidden) buildListe();
  }

  var lacsById = {};
  DATA.lacs.forEach(function (l) { lacsById[l.id] = l; });

  var dayLayers = {};   // nom du jour -> { line, glow, markers: [] }
  var activeDays = new Set(DATA.jours.map(function (j) { return j.nom; }));

  // ---------- Carte ----------
  var map = L.map('map', {
    zoomControl: false,
    attributionControl: true,
    minZoom: 10,
    maxZoom: 18
  });

  L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
    subdomains: 'abcd',
    maxZoom: 19
  }).addTo(map);

  var allBounds = [];

  DATA.jours.forEach(function (jour) {
    try {
      var latlngs = jour.trace;
      allBounds = allBounds.concat(latlngs);

      // Liseré clair sous le tracé : garantit la lisibilité quel que soit le fond de carte
      var halo = L.polyline(latlngs, {
        color: '#fff8ec', weight: 6, opacity: 0.7, lineJoin: 'round'
      }).addTo(map);

      var line = L.polyline(latlngs, {
        color: jour.couleur, weight: 3.5, opacity: 1, lineJoin: 'round'
      }).addTo(map);

      dayLayers[jour.nom] = { line: line, glow: halo, markers: [] };
    } catch (err) {
      console.error('Tracé ignoré (' + (jour && jour.nom) + '):', err);
    }
  });

  // ---------- Marqueurs lacs ----------
  DATA.lacs.forEach(function (lac) {
    try {
      var jourInfo = DATA.jours.find(function (j) { return j.nom === lac.jour; });
      var color = jourInfo ? jourInfo.couleur : '#8B95A1';

      var icon = L.divIcon({
        className: '',
        html: '<div class="gem-marker" style="background:' + color + '" tabindex="0" role="button" aria-label="' + lac.nom.replace(/"/g, '&quot;') + '"></div>',
        iconSize: [16, 16],
        iconAnchor: [8, 8]
      });

      var marker = L.marker([lac.lat, lac.lon], { icon: icon, keyboard: false });
      marker.on('click', function () { openPanel(lac.id); });
      marker.bindTooltip(lac.nom, { direction: 'top', offset: [0, -10], className: 'lac-tooltip' });
      marker.addTo(map);

      if (dayLayers[lac.jour]) dayLayers[lac.jour].markers.push(marker);

      // rendre le div focusable/clavier-accessible (attaché après coup, l'événement 'add' initial est déjà passé)
      var el = marker.getElement();
      if (el) {
        var gem = el.querySelector('.gem-marker');
        if (gem) {
          gem.addEventListener('keydown', function (e) {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openPanel(lac.id); }
          });
        }
      }
    } catch (err) {
      console.error('Marqueur ignoré (' + (lac && lac.nom) + '):', err);
    }
  });

  // ---------- Marqueurs points d'intérêt (bivouac / sommet) ----------
  (DATA.poi || []).forEach(function (p) {
    try {
      var symbole = p.type === 'bivouac' ? '⛺' : '🏔️';
      var icon = L.divIcon({
        className: '',
        html: '<div class="poi-marker poi-marker--' + p.type + '" tabindex="0" role="button" aria-label="' + p.nom.replace(/"/g, '&quot;') + '">' + symbole + '</div>',
        iconSize: [26, 26],
        iconAnchor: [13, 13]
      });
      var marker = L.marker([p.lat, p.lon], { icon: icon, keyboard: false, zIndexOffset: -100 });
      marker.bindTooltip(p.nom, { direction: 'top', offset: [0, -14], className: 'lac-tooltip' });
      marker.on('click', function () { openPoiPanel(p); });
      marker.addTo(map);
      allBounds.push([p.lat, p.lon]);

      var el = marker.getElement();
      if (el) {
        var div = el.querySelector('.poi-marker');
        if (div) {
          div.addEventListener('keydown', function (e) {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openPoiPanel(p); }
          });
        }
      }
    } catch (err) {
      console.error('POI ignoré (' + (p && p.nom) + '):', err);
    }
  });

  if (allBounds.length) {
    map.fitBounds(L.latLngBounds(allBounds), { padding: [40, 40] });
  }

  // ---------- Filtres par jour ----------
  document.querySelectorAll('.chip[data-jour]').forEach(function (chip) {
    chip.addEventListener('click', function () {
      var jour = chip.dataset.jour;
      var layer = dayLayers[jour];
      if (!layer) return;
      if (activeDays.has(jour)) {
        activeDays.delete(jour);
        chip.classList.add('is-off');
        map.removeLayer(layer.line);
        map.removeLayer(layer.glow);
        layer.markers.forEach(function (m) { map.removeLayer(m); });
      } else {
        activeDays.add(jour);
        chip.classList.remove('is-off');
        layer.glow.addTo(map);
        layer.line.addTo(map);
        layer.markers.forEach(function (m) { m.addTo(map); });
      }
    });
  });

  // ---------- Panel galerie ----------
  var panel = document.getElementById('panel');
  var panelContent = document.getElementById('panelContent');
  var backdrop = document.getElementById('backdrop');
  var currentLacId = null;
  var currentPhotos = [];
  var highlightMarker = null;

  function highlightLac(lac) {
    removeHighlight();
    var icon = L.divIcon({
      className: '',
      html: '<div class="highlight-ring"></div>',
      iconSize: [34, 34],
      iconAnchor: [17, 17]
    });
    highlightMarker = L.marker([lac.lat, lac.lon], { icon: icon, interactive: false, zIndexOffset: 900 }).addTo(map);
  }

  function removeHighlight() {
    if (highlightMarker) {
      map.removeLayer(highlightMarker);
      highlightMarker = null;
    }
  }

  function findLacIndex(lacId) {
    return DATA.lacs.findIndex(function (l) { return l.id === lacId; });
  }

  function goToLac(offset) {
    var idx = findLacIndex(currentLacId);
    if (idx === -1) return;
    var total = DATA.lacs.length;
    var newIdx = (idx + offset + total) % total; // boucle en début/fin de liste
    openPanel(DATA.lacs[newIdx].id);
  }

  // Centre la carte sur le point, mais dans la zone réellement VISIBLE
  // (le panneau photo masque jusqu'à 82% de l'écran sur mobile, ou 400px à droite sur desktop —
  // un panTo classique centrerait le point juste derrière le panneau, invisible).
  function panToVisible(latlng) {
    latlng = L.latLng(latlng);
    var zoom = map.getZoom();
    var targetPoint = map.project(latlng, zoom);
    var size = map.getSize();
    var offset;

    if (size.x < 820) {
      // Feuille du bas (mobile) : zone visible = bande du haut (~18% de la hauteur)
      var visibleH = size.y * 0.18;
      offset = L.point(0, (visibleH / 2) - (size.y / 2));
    } else {
      // Panneau latéral (desktop, 400px de large à droite) : zone visible = reste à gauche
      var visibleW = size.x - 400;
      offset = L.point((visibleW / 2) - (size.x / 2), 0);
    }

    var newCenterPoint = targetPoint.subtract(offset);
    map.panTo(map.unproject(newCenterPoint, zoom), { animate: true });
  }

  function openPanel(lacId) {
    var lac = lacsById[lacId];
    if (!lac) return;
    currentLacId = lacId;
    currentPhotos = lac.photos.map(function (f) { return 'photos/' + lac.dossier + '/' + f; });

    var photosHtml = currentPhotos.map(function (src, i) {
      return '<img src="' + src + '" alt="' + lac.nom + ' — photo ' + (i + 1) + '" loading="lazy" decoding="async" data-idx="' + i + '">';
    }).join('');

    panelContent.innerHTML =
      '<div class="lac-eyebrow-row">' +
        '<p class="lac-eyebrow">' + (lac.jour || '') + ' · #' + lac.ordre + '</p>' +
        '<div class="lac-nav">' +
          '<button class="lac-nav-btn" id="lacPrev" aria-label="Lac précédent">◀</button>' +
          '<button class="lac-nav-btn" id="lacNext" aria-label="Lac suivant">▶</button>' +
        '</div>' +
      '</div>' +
      '<h2 class="lac-title">' + lac.nom + '</h2>' +
      '<div class="lac-meta">' +
        '<span>⛰️ ' + lac.altitude + ' m</span>' +
        '<span>📅 ' + (lac.date || '') + '</span>' +
        '<span>📸 ' + currentPhotos.length + ' photo' + (currentPhotos.length > 1 ? 's' : '') + '</span>' +
      '</div>' +
      '<div id="panelStars"></div>' +
      '<div class="photo-grid">' + photosHtml + '</div>';

    renderPanelStars();

    var prevBtn = document.getElementById('lacPrev');
    var nextBtn = document.getElementById('lacNext');
    if (prevBtn) prevBtn.addEventListener('click', function () { goToLac(-1); });
    if (nextBtn) nextBtn.addEventListener('click', function () { goToLac(1); });

    panelContent.querySelectorAll('img').forEach(function (img) {
      img.addEventListener('click', function () {
        openLightbox(parseInt(img.dataset.idx, 10));
      });
    });

    panel.classList.add('open');
    panel.setAttribute('aria-hidden', 'false');
    backdrop.hidden = false;

    history.replaceState(null, '', '#lac-' + lacId);

    highlightLac(lac);
    panToVisible([lac.lat, lac.lon]);
  }

  function openPoiPanel(p) {
    currentLacId = null; // ce n'est pas un lac : pas d'étoiles, pas de #lac- dans l'URL
    removeHighlight();
    var photos = p.photos || [];
    currentPhotos = photos.map(function (f) { return 'photos/poi/' + p.dossier + '/' + f; });

    var photosHtml = currentPhotos.map(function (src, i) {
      return '<img src="' + src + '" alt="' + p.nom + ' — photo ' + (i + 1) + '" loading="lazy" decoding="async" data-idx="' + i + '">';
    }).join('');

    var typeLabel = p.type === 'bivouac' ? '⛺ Bivouac' : '🏔️ Sommet';

    panelContent.innerHTML =
      '<p class="lac-eyebrow">' + typeLabel + '</p>' +
      '<h2 class="lac-title">' + p.nom + '</h2>' +
      (currentPhotos.length
        ? '<div class="photo-grid">' + photosHtml + '</div>'
        : '<p class="poi-empty">Pas encore de photo pour ce point.</p>');

    panelContent.querySelectorAll('img').forEach(function (img) {
      img.addEventListener('click', function () {
        openLightbox(parseInt(img.dataset.idx, 10));
      });
    });

    panel.classList.add('open');
    panel.setAttribute('aria-hidden', 'false');
    backdrop.hidden = false;

    if (location.hash) history.replaceState(null, '', location.pathname);

    panToVisible([p.lat, p.lon]);
  }

  function closePanel() {
    panel.classList.remove('open');
    panel.setAttribute('aria-hidden', 'true');
    backdrop.hidden = true;
    currentLacId = null;
    removeHighlight();
    if (location.hash) history.replaceState(null, '', location.pathname);
  }

  document.getElementById('panelClose').addEventListener('click', closePanel);
  backdrop.addEventListener('click', function () {
    if (!listOverlay.hidden) { closeListe(); }
    if (!top10Overlay.hidden) { closeTop10(); }
    closePanel();
  });

  // ---------- Étoiles (notation interactive dans le panneau) ----------
  function renderPanelStars() {
    var box = document.getElementById('panelStars');
    if (!box || currentLacId === null) return;
    var stats = lacStats(currentLacId);

    var starsHtml = '';
    for (var i = 1; i <= 5; i++) {
      var filled = i <= stats.mine;
      starsHtml += '<button class="star-btn' + (filled ? ' is-filled' : '') + '" data-rating="' + i + '" aria-label="Noter ' + i + ' étoile' + (i > 1 ? 's' : '') + '">★</button>';
    }

    box.innerHTML =
      '<div class="stars-row">' + starsHtml + '</div>' +
      '<div class="stars-summary">' +
        (stats.count > 0
          ? '⭐ ' + stats.avg.toFixed(1) + '/5 · ' + stats.count + ' vote' + (stats.count > 1 ? 's' : '')
          : 'Soyez le premier à voter !') +
        (stats.mine ? ' · <span class="stars-mine">votre note : ' + stats.mine + '/5</span>' : '') +
      '</div>';

    box.querySelectorAll('.star-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        castVote(currentLacId, parseInt(btn.dataset.rating, 10));
      });
    });
  }

  // Rendu étoiles compact (lecture seule), pour la liste et le Top 10
  function starsCompactHtml(lacId) {
    var stats = lacStats(lacId);
    if (!stats.count) return '<span class="stars-compact stars-compact--empty">— pas encore noté</span>';
    return '<span class="stars-compact">⭐ ' + stats.avg.toFixed(1) + ' <span class="stars-compact-count">(' + stats.count + ')</span></span>';
  }

  // ---------- Liste complete (fallback) ----------
  var listOverlay = document.getElementById('listOverlay');
  var listItems = document.getElementById('listItems');

  function buildListe() {
    var sorted = DATA.lacs.slice().sort(function (a, b) { return a.ordre - b.ordre; });
    listItems.innerHTML = sorted.map(function (lac) {
      var jourInfo = DATA.jours.find(function (j) { return j.nom === lac.jour; });
      var color = jourInfo ? jourInfo.couleur : '#8B95A1';
      return '<button class="list-item" data-id="' + lac.id + '">' +
        '<span class="num">#' + lac.ordre + '</span>' +
        '<span class="dot" style="background:' + color + '"></span>' +
        '<span class="info"><div class="name">' + lac.nom + '</div>' +
        '<div class="sub">' + lac.altitude + ' m · ' + lac.photos.length + ' photo' + (lac.photos.length > 1 ? 's' : '') + ' · ' + starsCompactHtml(lac.id) + '</div></span>' +
        '</button>';
    }).join('');

    listItems.querySelectorAll('.list-item').forEach(function (btn) {
      btn.addEventListener('click', function () {
        closeListe();
        openPanel(parseInt(btn.dataset.id, 10));
      });
    });
  }

  function openListe() {
    buildListe();
    listOverlay.hidden = false;
  }
  function closeListe() { listOverlay.hidden = true; }

  document.getElementById('btnListe').addEventListener('click', openListe);
  document.getElementById('listClose').addEventListener('click', closeListe);

  // ---------- Top 10 ----------
  var top10Overlay = document.getElementById('top10Overlay');
  var top10Items = document.getElementById('top10Items');

  function buildTop10() {
    var ranked = DATA.lacs
      .map(function (lac) { return { lac: lac, stats: lacStats(lac.id) }; })
      .filter(function (r) { return r.stats.count > 0; })
      .sort(function (a, b) {
        if (b.stats.avg !== a.stats.avg) return b.stats.avg - a.stats.avg;
        return b.stats.count - a.stats.count;
      })
      .slice(0, 10);

    if (!ranked.length) {
      top10Items.innerHTML = '<p class="top10-empty">Aucun vote pour l\'instant — soyez les premiers à noter des lacs !</p>';
      return;
    }

    top10Items.innerHTML = ranked.map(function (r, i) {
      return '<button class="list-item top10-item" data-id="' + r.lac.id + '">' +
        '<span class="num top10-rank">' + (i + 1) + '</span>' +
        '<span class="info"><div class="name">' + r.lac.nom + '</div>' +
        '<div class="sub">' + r.lac.altitude + ' m · ⭐ ' + r.stats.avg.toFixed(1) + '/5 · ' + r.stats.count + ' vote' + (r.stats.count > 1 ? 's' : '') + '</div></span>' +
        '</button>';
    }).join('');

    top10Items.querySelectorAll('.top10-item').forEach(function (btn) {
      btn.addEventListener('click', function () {
        closeTop10();
        openPanel(parseInt(btn.dataset.id, 10));
      });
    });
  }

  function openTop10() {
    buildTop10();
    top10Overlay.hidden = false;
  }
  function closeTop10() { top10Overlay.hidden = true; }

  document.getElementById('btnTop10').addEventListener('click', openTop10);
  document.getElementById('top10Close').addEventListener('click', closeTop10);

  // ---------- Lightbox ----------
  var lightbox = document.getElementById('lightbox');
  var lightboxImg = document.getElementById('lightboxImg');
  var lightboxIdx = 0;

  function openLightbox(idx) {
    lightboxIdx = idx;
    updateLightbox();
    lightbox.hidden = false;
  }
  function updateLightbox() {
    lightboxImg.src = currentPhotos[lightboxIdx];
  }
  function closeLightbox() { lightbox.hidden = true; }

  document.getElementById('lightboxClose').addEventListener('click', closeLightbox);
  document.getElementById('lightboxPrev').addEventListener('click', function () {
    lightboxIdx = (lightboxIdx - 1 + currentPhotos.length) % currentPhotos.length;
    updateLightbox();
  });
  document.getElementById('lightboxNext').addEventListener('click', function () {
    lightboxIdx = (lightboxIdx + 1) % currentPhotos.length;
    updateLightbox();
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      if (!lightbox.hidden) closeLightbox();
      else if (!listOverlay.hidden) closeListe();
      else if (!top10Overlay.hidden) closeTop10();
      else if (panel.classList.contains('open')) closePanel();
    }
    if (!lightbox.hidden) {
      if (e.key === 'ArrowLeft') document.getElementById('lightboxPrev').click();
      if (e.key === 'ArrowRight') document.getElementById('lightboxNext').click();
    }
  });

  // ---------- Lien direct (#lac-ID) ----------
  function openFromHash() {
    var m = location.hash.match(/^#lac-(\d+)$/);
    if (m) openPanel(parseInt(m[1], 10));
  }
  window.addEventListener('hashchange', openFromHash);
  openFromHash();

})();
