/* ═══════════════════════════════════════════════════════════════════
   Couche « rôle » de la version locale — chargée juste après supabase.js,
   AVANT le code de l'application.
   - Poste secrétaire : l'interface n'interroge pas les tables médicales
     (réponse vide au lieu d'une erreur 403), et les colonnes médicales
     sont retirées des écritures. Le SERVEUR reste l'arbitre des droits.
   - Fournit cabinetLogout() et le bandeau utilisateur.
   ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var C = window.__CABINET__ || {};
  var user = C.user || {};
  var role = user.role || null;
  var perms = user.permissions || null;
  var isSec = role === 'secretaire';
  window.__CABINET_ROLE__ = role;
  // OCR local : Tesseract charge ses fichiers depuis le PC, jamais depuis Internet
  window.__TESS_OPTS__ = { workerPath: location.origin + '/vendor/tesseract/worker.min.js', corePath: location.origin + '/vendor/tesseract/core', langPath: location.origin + '/vendor/tesseract/lang' };

  window.cabinetLogout = function () {
    try { fetch('/local/v1/logout', { method: 'POST', headers: { Authorization: 'Bearer ' + C.token } }); } catch (e) {}
    try { sessionStorage.removeItem('cab_token'); sessionStorage.removeItem('cab_user'); } catch (e) {}
    location.replace('/login.html');
  };

  // L'ancien mode secrétaire « par code » est remplacé par le rôle du compte
  try { localStorage.removeItem('modeSecretaire'); } catch (e) {}

  // Version locale : les sauvegardes sont automatiques et chiffrées (serveur).
  // Le bandeau qui proposait de télécharger un fichier JSON en clair est masqué.
  var g = document.createElement('style');
  g.id = 'cssVersionLocale';
  g.textContent = '#bandeauSauvegarde{display:none !important}';
  document.head.appendChild(g);

  // Barre latérale à la hauteur de la fenêtre : le menu défile, le pied (adresse) reste en bas.
  // Sans cela, les derniers boutons sortaient de l'écran sur les fenêtres peu hautes.
  (function () {
    var st = document.createElement('style');
    st.textContent = '.sidebar{height:100vh;min-height:0 !important}'
      + '.sidebar nav.nav{flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:rgba(255,255,255,.25) transparent;padding-bottom:12px}'
      + '.sidebar nav.nav::-webkit-scrollbar{width:6px}.sidebar nav.nav::-webkit-scrollbar-thumb{background:rgba(255,255,255,.25);border-radius:3px}'
      + '.sidebar-footer{flex-shrink:0;padding:12px 24px !important}';
    (document.head || document.documentElement).appendChild(st);
  })();

  // Cabinet de chirurgie : pas de Pédiatrie dans la barre latérale
  if ((window.__CAB_PROFIL__ || {}).typeCabinet === 'chirurgien') {
    var stChir = document.createElement('style');
    stChir.textContent = '.sidebar .nav-item[onclick^="showPage(\'pedia\'"]{display:none!important}';
    (document.head || document.documentElement).appendChild(stChir);
  }
  // Cabinet dentaire : pas de Pédiatrie ni de Certificats médicaux dans la barre latérale
  if ((window.__CAB_PROFIL__ || {}).typeCabinet === 'dentiste') {
    var stDent = document.createElement('style');
    stDent.textContent = '.sidebar .nav-item[onclick^="showPage(\'pedia\'"],.sidebar .nav-item[onclick^="showPage(\'certificats\'"]{display:none!important}';
    (document.head || document.documentElement).appendChild(stDent);
  }

  // Barre latérale : accès direct à l'Administration et à la déconnexion
  window.addEventListener('load', function () {
    var nav = document.querySelector('.sidebar nav.nav');
    if (!nav || document.getElementById('navCabinetLocal')) return;
    var svg = function (d) { return '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">' + d + '</svg>'; };
    var html = '<div class="nav-section" id="navCabinetLocal">Cabinet</div>';
    if (role === 'medecin') {
      html += '<div class="nav-item" onclick="location.href=\'/admin.html\'">' + svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>') + 'Administration</div>';
      var dentiste = (window.__CAB_PROFIL__ || {}).typeCabinet === 'dentiste';
      var icoNote = svg('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14,2 14,8 20,8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="16" y2="17"/>');
      if ((window.__CAB_PROFIL__ || {}).typeCabinet === 'chirurgien') {
        html += '<div class="nav-item" onclick="window.ouvrirBlocOperatoire && ouvrirBlocOperatoire()">' + svg('<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4"/><path d="M12 12v6M9 15h6"/>') + 'Bloc opératoire</div>';
      }
      if (/gastro|h[ée]pato|endoscop/i.test((window.__CAB_PROFIL__ || {}).specialite || '') && !dentiste && (window.__CAB_PROFIL__ || {}).typeCabinet !== 'chirurgien') {
        html += '<div class="nav-item" id="navSalleEndo" onclick="window.ouvrirSalleEndoscopie && ouvrirSalleEndoscopie()">' + svg('<circle cx="6" cy="6" r="3"/><path d="M8.5 8.5c3 3 2 7 5.5 9.5s6 0 6-3-3-4-5-3"/><circle cx="18" cy="15" r="1.5"/>') + 'Salle d\'endoscopie</div>';
        html += '<div class="nav-item" onclick="window.ouvrirSalleEndoscopie && ouvrirSalleEndoscopie(\'anapath\')">' + svg('<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4a2 2 0 0 0 1.8-3l-5-9V3"/>') + 'Anapath attendues</div>';
        html += '<div class="nav-item" onclick="window.ouvrirSalleEndoscopie && ouvrirSalleEndoscopie(\'qualite\')">' + svg('<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/>') + 'Indicateurs qualité</div>';
      }
      if (/ophtalmolog|ophtalmo/i.test((window.__CAB_PROFIL__ || {}).specialite || '') && !dentiste) {
        html += '<div class="nav-item" onclick="window.ouvrirCalculettesOphta && ouvrirCalculettesOphta()">' + svg('<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M8 6h8M8 10h8M8 14h3M8 18h3"/>') + 'Calculettes ophtalmo</div>';
        html += '<div class="nav-item" onclick="window.ouvrirTarifsOphta && ouvrirTarifsOphta()">' + svg('<path d="M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>') + 'Motifs et tarifs</div>';
      }
      if (/gyn[ée]co|obst[ée]tri/i.test((window.__CAB_PROFIL__ || {}).specialite || '') && !dentiste) {
        html += '<div class="nav-item" id="navGrossesses" onclick="window.ouvrirSuiviGrossesses && ouvrirSuiviGrossesses()">' + svg('<circle cx="12" cy="5" r="2.5"/><path d="M10 9.5c-1.5 1-2 3-1.5 5l.5 2.5v4M14 9.5c2.5 1 4 3 3.5 5.5-.4 2-2.5 2.5-3.5 2v4"/>') + 'Suivi des grossesses</div>';
        html += '<div class="nav-item" onclick="window.ouvrirSuiviGrossesses && ouvrirSuiviGrossesses(\'depistages\')">' + svg('<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>') + 'Dépistages gynécologiques</div>';
        html += '<div class="nav-item" onclick="window.ouvrirScoresGyneco && ouvrirScoresGyneco()">' + svg('<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M8 6h8M8 10h8M8 14h3M8 18h3"/>') + 'Scores et calculettes</div>';
      }
      if (/oncolog|canc[ée]rolog/i.test((window.__CAB_PROFIL__ || {}).specialite || '') && !dentiste && (window.__CAB_PROFIL__ || {}).typeCabinet !== 'chirurgien') {
        html += '<div class="nav-item" id="navHdj" onclick="window.ouvrirHopitalDeJour && ouvrirHopitalDeJour()">' + svg('<path d="M12 21s-6-4.4-6-10a6 6 0 0 1 12 0c0 5.6-6 10-6 10Z"/><path d="M9.5 8.5 14.5 16M14.5 8.5 12 12.5"/>') + 'Hôpital de jour</div>';
        html += '<div class="nav-item" onclick="window.ouvrirHopitalDeJour && ouvrirHopitalDeJour(\'protocoles\')">' + svg('<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4a2 2 0 0 0 1.8-3l-5-9V3"/>') + 'Protocoles</div>';
      }
      if (/psychiatr/i.test((window.__CAB_PROFIL__ || {}).specialite || '') && !dentiste && (window.__CAB_PROFIL__ || {}).typeCabinet !== 'chirurgien') {
        html += '<div class="nav-item" id="navSuiviPsy" onclick="window.ouvrirSuiviPsy && ouvrirSuiviPsy()">' + svg('<path d="M12 5a3 3 0 1 0-5.997.125 4 4 0 0 0-2.526 5.77 4 4 0 0 0 .556 6.588A4 4 0 1 0 12 18Z"/><path d="M12 5a3 3 0 1 1 5.997.125 4 4 0 0 1 2.526 5.77 4 4 0 0 1-.556 6.588A4 4 0 1 1 12 18Z"/><path d="M12 5v13"/>') + 'Suivi psychiatrique</div>';
      }
      if (/cardiolog/i.test((window.__CAB_PROFIL__ || {}).specialite || '') && !dentiste) {
        html += '<div class="nav-item" onclick="window.ouvrirScoresCardio && ouvrirScoresCardio()">' + svg('<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M8 6h8M8 10h8M8 14h3M8 18h3"/>') + 'Scores cardio</div>';
      }
      if (/pneumolog/i.test((window.__CAB_PROFIL__ || {}).specialite || '') && !dentiste && (window.__CAB_PROFIL__ || {}).typeCabinet !== 'chirurgien') {
        html += '<div class="nav-item" id="navSuiviPneumo" onclick="window.ouvrirSuiviPneumo && ouvrirSuiviPneumo()">' + svg('<path d="M12 3v9"/><path d="M12 12c-1 1.5-2 2-3.5 2.5"/><path d="M12 12c1 1.5 2 2 3.5 2.5"/><path d="M8.5 7C5.5 8 3.5 13 3.5 17.5c0 2 1 3 2.5 3 2 0 3.5-1 3.5-3.5V9c0-1.4-.2-2-1-2z"/><path d="M15.5 7c3 1 5 6 5 10.5 0 2-1 3-2.5 3-2 0-3.5-1-3.5-3.5V9c0-1.4.2-2 1-2z"/>') + 'Suivi respiratoire</div>';
      }
      if (/p[ée]diatr/i.test((window.__CAB_PROFIL__ || {}).specialite || '') && !dentiste && (window.__CAB_PROFIL__ || {}).typeCabinet !== 'chirurgien') {
        html += '<div class="nav-item" onclick="window.ouvrirScoresPedia && ouvrirScoresPedia()">' + svg('<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M8 6h8M8 10h8M8 14h3M8 18h3"/>') + 'Scores pédiatriques</div>';
      }
      if (dentiste) {
        html += '<div class="nav-item" onclick="window.ouvrirActesDentaires && ouvrirActesDentaires()">' + svg('<path d="M7 3c-2.2 0-4 1.8-4 4.2 0 2.6 1.3 4 1.8 6.6.5 2.6.7 7.2 2.6 7.2 1.6 0 1.6-4.6 3.1-6.4.7-.8 2.3-.8 3 0 1.5 1.8 1.5 6.4 3.1 6.4 1.9 0 2.1-4.6 2.6-7.2.5-2.6 1.8-4 1.8-6.6C21 4.8 19.2 3 17 3c-1.9 0-3 1.2-5 1.2S8.9 3 7 3z"/>') + 'Actes et tarifs dentaires</div>';
      } else {
        html += '<div class="nav-item" onclick="window.ouvrirNoteHonoraires && ouvrirNoteHonoraires()">' + icoNote + 'Note d\'honoraires CNAM</div>';
      }
      html += '<div class="nav-item" onclick="location.href=\'/admin.html#tarifs\'">' + svg('<line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>') + 'Tarifs</div>';
    }
    html += '<div class="nav-item" onclick="cabinetLogout()">' + svg('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16,17 21,12 16,7"/><line x1="21" y1="12" x2="9" y2="12"/>') + 'Se déconnecter</div>';
    nav.insertAdjacentHTML('beforeend', html);
    if (role === 'secretaire') { var st = document.createElement('style'); st.textContent = 'body.secretaire #navCabinetLocal, body.secretaire #navCabinetLocal ~ .nav-item{display:flex !important}'; document.head.appendChild(st); }
  });

  // Médecin : rappel tant que le profil du cabinet (en-tête des documents) n'est pas rempli
  if (role === 'medecin' && !((window.__CAB_PROFIL__ || {}).nom)) {
    window.addEventListener('load', function () {
      var b = document.createElement('div');
      b.id = 'bandeauProfil';
      b.style.cssText = 'position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:9900;background:#fffaeb;color:#93370d;border:1px solid #fedf89;border-radius:10px;padding:10px 16px;font:600 13.5px system-ui,Segoe UI,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.08)';
      b.innerHTML = 'Complétez le profil du cabinet (nom, spécialité, adresse, téléphone) : il figure sur vos ordonnances et certificats. <a href="/admin.html#profil" style="color:#1b6ca8;margin-left:8px">Compléter →</a>';
      document.body.appendChild(b);
    });
  }

  // Licence : bandeau si essai bientôt fini, expiration, ou lecture seule
  window.addEventListener('load', function () {
    fetch('/local/v1/licence', { headers: { Authorization: 'Bearer ' + C.token } }).then(function (r) { return r.ok ? r.json() : null; }).then(function (l) {
      if (!l || !l.message || l.etat === 'developpement') return;
      window.__CABINET_LICENCE__ = l;
      var lectureSeule = l.ecriture === false;
      var b = document.createElement('div');
      b.id = 'bandeauLicence';
      b.style.cssText = 'position:fixed;top:12px;right:16px;z-index:9900;max-width:520px;border-radius:10px;padding:10px 14px;font:600 13px/1.45 system-ui,Segoe UI,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.08);' +
        (lectureSeule ? 'background:#fef3f2;color:#912018;border:1px solid #fecdca' : 'background:#fffaeb;color:#93370d;border:1px solid #fedf89');
      b.textContent = (lectureSeule ? '🔒 ' : '⏳ ') + l.message;
      if (role === 'medecin') {
        var a = document.createElement('a'); a.href = '/admin.html#licence'; a.textContent = ' Gérer la licence →'; a.style.cssText = 'color:#1b6ca8;margin-left:6px';
        b.appendChild(a);
      }
      if (!lectureSeule) { var x = document.createElement('span'); x.textContent = ' ✕'; x.style.cssText = 'cursor:pointer;margin-left:10px;opacity:.6'; x.onclick = function () { b.remove(); }; b.appendChild(x); }
      document.body.appendChild(b);
    }).catch(function () {});
  });

  if (!isSec || !perms || perms === '*' || !window.supabase || !window.supabase.createClient) return;

  // ── Réponse vide/refus sans appel réseau, compatible avec la chaîne supabase-js ──
  function stub(kind) {
    var single = false;
    var result = function () {
      if (kind === 'read') return { data: single ? null : [], error: null, count: 0, status: 200, statusText: 'OK' };
      return { data: null, error: { message: 'Action réservée au médecin', code: '42501', details: null, hint: null }, count: null, status: 403, statusText: 'Forbidden' };
    };
    var target = function () {};
    var proxy = new Proxy(target, {
      get: function (_t, k) {
        if (k === 'then') return function (res, rej) { return Promise.resolve(result()).then(res, rej); };
        if (k === 'catch') return function (f) { return Promise.resolve(result()).catch(f); };
        if (k === 'finally') return function (f) { return Promise.resolve(result()).finally(f); };
        if (k === 'single' || k === 'maybeSingle') return function () { single = true; return proxy; };
        return function () { return proxy; };
      },
      apply: function () { return proxy; },
    });
    return proxy;
  }

  var warned = false;
  function cleanRow(table, row) {
    var rule = perms[table];
    if (!rule || rule.write === '*' || !row || typeof row !== 'object') return row;
    var allowed = rule.write || [];
    var out = {}, dropped = [];
    Object.keys(row).forEach(function (k) {
      if (allowed.indexOf(k) !== -1) out[k] = row[k];
      else {
        var v = row[k];
        var empty = v === null || v === undefined || v === '' || v === '—' || (typeof v === 'string' && /^ras$/i.test(v.trim())) || (Array.isArray(v) && !v.length) ||
          (typeof v === 'object' && v && !Array.isArray(v) && !Object.keys(v).length);
        if (!empty) dropped.push(k);
      }
    });
    if (dropped.length && !warned) {
      warned = true;
      setTimeout(function () {
        if (typeof showToast === 'function') showToast('Les informations médicales ne sont pas enregistrées depuis le poste secrétaire', 'warning');
      }, 300);
      console.info('[poste secrétaire] colonnes non enregistrées :', dropped.join(', '));
    }
    return out;
  }

  var origCreate = window.supabase.createClient;
  window.supabase.createClient = function () {
    var client = origCreate.apply(this, arguments);
    var origFrom = client.from.bind(client);
    client.from = function (table) {
      var rule = perms[table];
      if (!rule || !rule.read) return { select: function () { return stub('read'); }, insert: function () { return stub('write'); }, upsert: function () { return stub('write'); }, update: function () { return stub('write'); }, delete: function () { return stub('write'); } };
      var qb = origFrom(table);
      if (!rule.write) {
        ['insert', 'upsert', 'update'].forEach(function (m) { qb[m] = function () { return stub('write'); }; });
      } else if (rule.write !== '*') {
        ['insert', 'upsert', 'update'].forEach(function (m) {
          var orig = qb[m].bind(qb);
          qb[m] = function (values, opts) {
            var v = Array.isArray(values) ? values.map(function (r) { return cleanRow(table, r); }) : cleanRow(table, values);
            return orig(v, opts);
          };
        });
      }
      if (!rule.del) qb['delete'] = function () { return stub('write'); };
      return qb;
    };
    client.rpc = function () { return stub('read'); };
    return client;
  };

  // ── Habillage du poste secrétaire ──
  var css = document.createElement('style');
  css.id = 'cssPosteSecretaire';
  css.textContent = [
    // pages autorisées : patients, salle d'attente, rendez-vous
    'body.secretaire .page:not(#page-patients):not(#page-salle-attente):not(#page-rdv){display:none !important}',
    'body.secretaire #page-rdv.active{display:block !important}',
    'body.secretaire .nav-item[onclick*="\'rdv\'"]{display:flex !important}',
    // formulaire nouveau patient : champs médicaux masqués
    'body.secretaire #modal-nouveau-patient .form-group:has(#newAntec),',
    'body.secretaire #modal-nouveau-patient .form-group:has(#newApci),',
    'body.secretaire #modal-nouveau-patient .form-group:has(#newAllergies),',
    'body.secretaire #modal-nouveau-patient .form-group:has(#newFdr),',
    'body.secretaire #modal-nouveau-patient .form-group:has(#newTraitementChronique){display:none !important}',
    // outils cliniques, recherche de cohortes, filtres par alerte clinique, consultation rapide
    'body.secretaire [onclick*="openMedClinique"], body.secretaire [onclick*="openOrdokine"],',
    'body.secretaire [onclick*="openRxinsuline"], body.secretaire [onclick*="openMedActu"],',
    'body.secretaire [onclick*="ouvrirRechercheIntelligente"], body.secretaire #patient-filters-container,',
    'body.secretaire #fabConsult{display:none !important}',
    // pas de suppression de dossier depuis le poste secrétaire
    'body.secretaire [onclick*="supprimerPat"]{display:none !important}',
  ].join('\n');
  document.head.appendChild(css);
  document.addEventListener('DOMContentLoaded', function () { document.body.classList.add('secretaire'); });
  // Page d'accueil du poste secrétaire : la liste des patients (le tableau de bord est réservé au médecin)
  window.addEventListener('load', function () {
    setTimeout(function () {
      var cur = document.querySelector('.page.active');
      if (typeof showPage === 'function' && (!cur || ['page-patients', 'page-salle-attente', 'page-rdv'].indexOf(cur.id) === -1)) {
        var nav = document.querySelector('.nav-item[onclick*="\'patients\'"]');
        try { showPage('patients', nav); } catch (e) {}
      }
    }, 50);
  });
})();
