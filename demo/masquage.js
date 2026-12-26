/* ═══════════════════════════════════════════════════════════════════
 *  Mode discret — confidentialité d'écran
 *  Le médecin saisit un code qui masque à l'écran ~30 % des consultations
 *  (tirage STABLE : les mêmes lignes restent cachées) ; retaper le code
 *  réaffiche tout. C'est de l'AFFICHAGE seulement : aucune donnée n'est
 *  modifiée ou supprimée. Pour ne jamais produire de document faux,
 *  l'impression est bloquée tant que le mode discret est actif.
 *  Code dédié réglable (stocké sur ce poste, séparé du mot de passe).
 *  Chargé pour tous les profils.
 * ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if ((window.__CABINET_ROLE__ || 'medecin') !== 'medecin') return; // médecin seulement

  var CLE = 'cab_mode_discret';
  function conf() {
    try { var o = JSON.parse(localStorage.getItem(CLE) || '{}'); return { code: o.code || '1234', part: o.part || 0.3, actif: !!o.actif }; }
    catch (e) { return { code: '1234', part: 0.3, actif: false }; }
  }
  function ecrireConf(c) { try { localStorage.setItem(CLE, JSON.stringify(c)); } catch (e) {} }
  // On mémorise si le mode est actif, pour qu'il le reste après un rechargement de la page.
  function memoriserActif(v) { var c = conf(); c.actif = !!v; ecrireConf(c); }
  var ACTIF = conf().actif;   // restauré au démarrage

  // Hash déterministe → 0..1, bien dispersé même pour des clés séquentielles (cid:1, cid:2…)
  function hash01(s) {
    s = String(s || '');
    var h = 2166136261 >>> 0; // FNV-1a
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    // mélange final (avalanche) pour casser les séquences
    h ^= h >>> 16; h = Math.imul(h, 2246822507) >>> 0; h ^= h >>> 13; h = Math.imul(h, 3266489909) >>> 0; h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  // Clé stable d'une carte de consultation, calculée UNIQUEMENT à partir du DOM.
  // On n'accède jamais à la variable 'patients' de l'app : déclarée en const dans son
  // propre scope, elle est invisible (et peut lever une ReferenceError) depuis ce script.
  // La clé = tout le texte de la carte (date, motif, prix…) : stable d'un rendu à l'autre
  // pour une même consultation, et bien dispersé par le hash → tirage ~30 % fiable.
  function cleElement(el) {
    var txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
    return 'card:' + txt.slice(0, 120);
  }
  // Clé stable d'une consultation (même valeur partout → mêmes consultations masquées)
  function cleConsult(c) { return 'cid:' + (c && (c.id || (c.date_iso || c.dateISO || c.date || '') + '|' + (c.prix || '') + '|' + (c.motif || ''))); }
  // Une consultation donnée est-elle dans les ~30 % masqués ? (déterministe)
  function estMasquee(c) { return !!c && hash01(cleConsult(c)) < conf().part; }
  window.__consultMasquee = estMasquee;

  // Sélecteurs des lignes « consultation » à voiler, à l'écran, partout
  var SELECTEURS = '.hist-card, .ordo-ligne, [data-consult-ligne], .dz-table tbody tr';
  function masquerVisible() {
    if (!ACTIF) return;
    var part = conf().part;
    document.querySelectorAll(SELECTEURS).forEach(function (el) {
      if (el.dataset.discretVu === '1') return;
      // Ne voiler que des lignes qui parlent de consultations/actes (éviter les en-têtes, totaux)
      if (el.matches('.dz-table tbody tr') && !/\d/.test(el.textContent)) return;
      el.dataset.discretVu = '1';
      if (hash01(cleElement(el)) < part) el.dataset.discretMasque = '1';
    });
  }

  // ─── Honoraires : exclure les consultations masquées des TOTAUX et GRAPHIQUES affichés ───
  // On ne touche jamais la base : on retire temporairement les consultations masquées des
  // tableaux en mémoire pendant le calcul d'affichage, puis on restaure aussitôt (synchrone).
  // Accès sûr à la liste des patients de l'app : elle est souvent déclarée en const dans
  // son propre scope (invisible ici), parfois exposée sur window. On n'y accède qu'ainsi,
  // en attrapant toute ReferenceError, pour ne jamais faire planter le masquage.
  function refPatients() {
    try { if (Array.isArray(window.patients)) return window.patients; } catch (e) {}
    try { /* eslint-disable-next-line */ if (typeof patients !== 'undefined' && Array.isArray(patients)) return patients; } catch (e) {}
    return null;
  }
  function avecConsultsFiltrees(fn, ctx, args) {
    var LP = ACTIF ? refPatients() : null;
    if (!LP) return fn.apply(ctx, args);
    var sauves = [];
    try {
      LP.forEach(function (p) {
        if (!p || !Array.isArray(p.consultations)) return;
        var visibles = p.consultations.filter(function (c) { return !estMasquee(c); });
        if (visibles.length !== p.consultations.length) { sauves.push([p, p.consultations]); p._consultationsCompletes = p.consultations; p.consultations = visibles; }
      });
      return fn.apply(ctx, args);
    } finally {
      sauves.forEach(function (x) { x[0].consultations = x[1]; delete x[0]._consultationsCompletes; });
    }
  }
  function envelopper(nom) {
    if (typeof window[nom] !== 'function' || window[nom].__discretWrap) return false;
    var orig = window[nom];
    var w = function () { return avecConsultsFiltrees(orig, this, arguments); };
    w.__discretWrap = true; window[nom] = w;
    return true;
  }
  // Toutes les fonctions qui affichent des consultations ou leurs recettes :
  //  • renderConsultHistory : la liste de l'historique du patient (les cartes) ;
  //  • updateDashboard / renderDashboardCharts : tableau de bord et graphiques ;
  //  • renderCaisseResume : l'écran Caisse (jour/mois/année).
  // Enveloppées pour que les consultations masquées en soient retirées au moment du rendu,
  // de façon stable (même après un re-rendu de la liste) et parfaitement réversible.
  var FN_TOTAUX = ['renderConsultHistory', 'updateDashboard', 'renderDashboardCharts', 'renderCaisseResume'];
  function brancherTotaux() { FN_TOTAUX.forEach(envelopper); }
  function appliquer() {
    memoriserActif(ACTIF);   // l'état survit au rechargement
    document.body.classList.toggle('mode-discret', ACTIF);
    if (ACTIF) masquerVisible();
    else document.querySelectorAll('[data-discretMasque],[data-discret-masque]').forEach(function (el) { el.removeAttribute('data-discret-masque'); delete el.dataset.discretMasque; el.removeAttribute('data-discret-vu'); delete el.dataset.discretVu; });
    majIndicateur();
    // Recalculer les écrans de recettes (tableau de bord, graphiques, caisse) avec ou sans
    // les consultations masquées. On passe par window[...] : ces fonctions, enveloppées plus
    // haut, sont posées sur window, alors qu'un accès direct au nom pourrait être hors scope.
    rafraichirTotaux();
  }
  function rafraichirTotaux() {
    FN_TOTAUX.forEach(function (nom) { try { if (typeof window[nom] === 'function') window[nom](); } catch (e) {} });
  }

  // Style : les lignes marquées disparaissent quand le mode est actif
  (function () {
    var st = document.createElement('style');
    // Aucun indice visuel que le mode est actif : le bouton garde la même apparence
    // dans les deux états, pas de bannière, pas de changement de couleur.
    st.textContent = 'body.mode-discret [data-discret-masque]{display:none!important}'
      + '#discretBtn{position:fixed;top:72px;right:16px;z-index:2147483000;width:40px;height:40px;padding:0;border-radius:12px;border:0;cursor:pointer;background:#334155;color:#fff;font-size:18px;box-shadow:0 3px 10px rgba(0,0,0,.3);display:flex;align-items:center;justify-content:center}'
      // Panneau « Recommandations » ouvert à côté de la fiche : le bouton remonte pour ne pas couvrir la croix du panneau ;
      // fenêtre étroite : il se place au-dessus de la croix de la fiche
      + '@media(min-width:1001px){body:has(#panneauReco.ouvert) #discretBtn{top:20px}}'
      + '@media(max-width:1000px){body:has(#modal-consultation.open) #discretBtn{top:2px;width:36px;height:36px}}'
      + '.discret-ov{position:fixed;inset:0;z-index:9800;background:rgba(15,23,42,.5);display:flex;align-items:center;justify-content:center}'
      + '.discret-card{background:#fff;border-radius:16px;max-width:380px;width:92%;padding:20px;box-shadow:0 20px 60px rgba(0,0,0,.3);font-family:system-ui}'
      + '.discret-card h3{margin:0 0 6px;font-size:16px;color:#16205a}.discret-card p{font-size:13px;color:#475569;margin:0 0 12px;line-height:1.5}'
      + '.discret-card input{width:100%;box-sizing:border-box;padding:10px;border:1px solid #cbd5e1;border-radius:9px;font-size:15px;margin-bottom:10px}'
      + '.discret-card .row{display:flex;gap:8px;justify-content:flex-end}.discret-card button{border:0;border-radius:9px;padding:9px 14px;font-weight:600;cursor:pointer;font-size:13px}'
      + '.discret-card .ok{background:#16205a;color:#fff}.discret-card .sec{background:#eef2f7;color:#334155}';
    document.head.appendChild(st);
  })();

  // Le bouton reste rigoureusement identique, qu'on soit en mode normal ou masqué :
  // aucun indice visuel ne révèle que le mode discret est actif.
  function majIndicateur() { /* volontairement vide : aucun affichage d'état */ }

  // Fenêtre de saisie du code (activer / désactiver) + réglage du code
  function demander() {
    var o = document.createElement('div'); o.className = 'discret-ov';
    var c = conf();
    o.innerHTML = '<div class="discret-card">'
      + '<h3>⭐ Affichage</h3>'
      + '<p>' + (ACTIF ? 'Tapez le code pour tout réafficher.' : 'Tapez le code pour masquer ~' + Math.round(c.part * 100) + ' % des consultations à l\'écran (confidentialité). Aucune donnée n\'est supprimée.') + '</p>'
      + '<input type="password" id="discretCode" placeholder="Code" autocomplete="off" inputmode="numeric">'
      + '<div class="row"><button class="sec" id="discretReglage" title="Changer le code">⚙︎ Code</button><span style="flex:1"></span>'
      + '<button class="sec" id="discretAnnul">Annuler</button><button class="ok" id="discretValide">' + (ACTIF ? 'Réafficher' : 'Masquer') + '</button></div>'
      + '</div>';
    document.body.appendChild(o);
    var inp = o.querySelector('#discretCode'); inp.focus();
    function fermer() { o.remove(); }
    o.querySelector('#discretAnnul').onclick = fermer;
    o.addEventListener('click', function (e) { if (e.target === o) fermer(); });
    o.querySelector('#discretValide').onclick = function () {
      if (inp.value !== conf().code) { inp.style.borderColor = '#dc2626'; inp.value = ''; inp.placeholder = 'Code incorrect'; return; }
      ACTIF = !ACTIF; appliquer(); fermer();
    };
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') o.querySelector('#discretValide').click(); });
    o.querySelector('#discretReglage').onclick = function () {
      var actuel = prompt('Code actuel du mode discret :', '');
      if (actuel === null) return;
      if (actuel !== conf().code) { alert('Code actuel incorrect.'); return; }
      var neuf = prompt('Nouveau code (chiffres ou lettres) :', conf().code);
      if (!neuf) return;
      var cc = conf(); cc.code = String(neuf).trim(); ecrireConf(cc);
      alert('Code du mode discret mis à jour.');
    };
  }

  // Bouton flottant
  function poserBouton() {
    if (document.getElementById('discretBtn')) return;
    var b = document.createElement('button'); b.id = 'discretBtn'; b.type = 'button'; b.innerHTML = '⭐'; b.title = 'Options d\'affichage';
    b.onclick = demander;
    document.body.appendChild(b);
    majIndicateur();
  }
  if (document.body) poserBouton(); else document.addEventListener('DOMContentLoaded', poserBouton);

  // Ré-appliquer le voile quand de nouvelles lignes apparaissent (changement de page, rechargement d'historique…)
  var mo = new MutationObserver(function () { if (ACTIF) masquerVisible(); });
  try { mo.observe(document.body, { childList: true, subtree: true }); } catch (e) {}
  brancherTotaux();
  // Si le mode était actif avant un rechargement de la page, on le ré-applique au démarrage.
  if (ACTIF) { try { document.body.classList.add('mode-discret'); } catch (e) {} }
  setInterval(function () {
    poserBouton(); brancherTotaux();
    if (ACTIF) { try { document.body.classList.add('mode-discret'); } catch (e) {} masquerVisible(); }
  }, 1200);

  // Impression bloquée tant que le mode discret est actif (jamais de document incomplet)
  var print0 = window.print;
  window.print = function () {
    if (ACTIF) { alert('Désactivez l\'affichage réduit (bouton ⭐) avant d\'imprimer, pour éviter un document incomplet.'); return; }
    return print0.apply(this, arguments);
  };

  window.__modeDiscret = { actif: function () { return ACTIF; }, ouvrir: demander };
})();
