/* ═══════════════════════════════════════════════════════════════════════
   DÉMO Cabinet — amorçage. Chargé EN PREMIER, avant tout script de l'app.
   - Ouvre l'app directement en session « médecin » (pas d'écran de connexion)
   - Intercepte les appels /local/v1/* (serveur local absent en démo)
   - Neutralise les écrans non inclus (Administration, déconnexion)
   - Bandeau « DÉMO » ; rien n'est enregistré, tout repart à zéro au rechargement
   ═══════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  // ── Réécriture des chemins absolus (/x) vers le dossier de la démo ──
  // L'application installée est servie à la racine ("/role.js", "/cardio.js"…).
  // Sur GitHub Pages la démo vit dans un sous-dossier, donc on réécrit les
  // injections dynamiques de <script>/<link>/<img> à chemin absolu.
  var BASE = (function () { var p = location.pathname; return p.slice(0, p.lastIndexOf('/') + 1) || '/'; })();
  function fixUrl(v) {
    if (typeof v === 'string' && v.charAt(0) === '/' && v.charAt(1) !== '/') return BASE + v.slice(1);
    return v;
  }
  [['HTMLScriptElement', 'src'], ['HTMLLinkElement', 'href'], ['HTMLImageElement', 'src']].forEach(function (pair) {
    try {
      var proto = window[pair[0]] && window[pair[0]].prototype;
      if (!proto) return;
      var d = Object.getOwnPropertyDescriptor(proto, pair[1]);
      if (!d || !d.set) return;
      Object.defineProperty(proto, pair[1], {
        configurable: true, enumerable: d.enumerable,
        get: d.get, set: function (v) { d.set.call(this, fixUrl(v)); }
      });
    } catch (e) {}
  });

  // ── Session médecin fictive ──
  window.__CABINET__ = {
    url: 'https://demo.local',
    token: 'demo-token',
    user: { display_name: 'Dr Démo', role: 'medecin', username: 'demo' }
  };
  window.__CAB_PROFIL__ = {
    nom: 'Cabinet médical — DÉMO',
    specialite: 'Médecine générale',
    adresse: 'Cité El Najet, Jdeida, Manouba',
    tel: '—', typeCabinet: undefined
  };
  try {
    sessionStorage.setItem('cab_token', 'demo-token');
    sessionStorage.setItem('cab_user', JSON.stringify(window.__CABINET__.user));
  } catch (e) {}

  // ── Profil du cabinet (normalement injecté par l'application installée) ──
  // En démo on le fournit ici pour que les ordonnances, certificats et cartes patient s'affichent.
  var PROFIL = {
    drNom: 'Dr Démo', drNomMaj: 'DR DÉMO', drCourt: 'Dr Démo',
    nomPrenom: 'Démo (exemple)',
    specialite: 'Médecine générale',
    adresse: 'Cité El Najet', adresseComplete: 'Cité El Najet, Jdeida, Manouba',
    adresseVille: 'Jdeida, Manouba', ville: 'Jdeida', villeLeBr: 'Jdeida, le ',
    tels: '—', tel1: '—', gsmLigne: '', cnamLigne: '', ordreLigne: 'CNOM —',
    papNom: 'Cabinet médical — DÉMO', smsSender: 'Cabinet', appelArabe: ''
  };
  window.__CAB = function (k) { return Object.prototype.hasOwnProperty.call(PROFIL, k) ? PROFIL[k] : ''; };

  // ── Interception des appels au serveur local (/local/v1/*) ──
  var realFetch = window.fetch ? window.fetch.bind(window) : null;
  function jsonResp(obj, status) {
    return Promise.resolve(new Response(JSON.stringify(obj), {
      status: status || 200, headers: { 'Content-Type': 'application/json' }
    }));
  }
  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    if (url.indexOf('/local/') !== -1) {
      if (url.indexOf('/local/v1/status') !== -1) return jsonResp({ cabinet: 'Cabinet — DÉMO' });
      if (url.indexOf('/local/v1/licence') !== -1) return jsonResp({ etat: 'developpement' }); // pas de bandeau licence
      if (url.indexOf('/local/v1/backup') !== -1) {
        if (init && (init.method || '').toUpperCase() === 'POST') return jsonResp({ ok: true });
        return jsonResp({ rappel: false, destinations: ['Démo'] });
      }
      if (url.indexOf('/local/v1/parametres') !== -1) {
        if (init && (init.method || '').toUpperCase() === 'PUT') return jsonResp({ ok: true });
        return jsonResp({});
      }
      if (url.indexOf('/local/v1/login') !== -1) return jsonResp({ token: 'demo-token', user: window.__CABINET__.user });
      if (url.indexOf('/local/v1/logout') !== -1) return jsonResp({ ok: true });
      return jsonResp({ ok: true });
    }
    // tout le reste (polices, vendor, images locales) : fetch réel
    if (realFetch) return realFetch(input, init);
    return jsonResp({}, 200);
  };

  // ── Empêcher la navigation vers les écrans non inclus dans la démo ──
  function toastDemo(msg) {
    try { if (typeof window.showToast === 'function') { window.showToast(msg, 'info'); return; } } catch (e) {}
    var t = document.createElement('div');
    t.textContent = msg;
    t.style.cssText = 'position:fixed;left:50%;bottom:72px;transform:translateX(-50%);z-index:100000;background:#1d2939;color:#fff;padding:11px 18px;border-radius:10px;font:600 13.5px system-ui,Segoe UI,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.25);max-width:88vw;text-align:center';
    document.body.appendChild(t); setTimeout(function () { t.remove(); }, 3800);
  }
  window.addEventListener('click', function (e) {
    var el = e.target;
    for (var i = 0; i < 6 && el; i++, el = el.parentElement) {
      var oc = el.getAttribute && el.getAttribute('onclick');
      var href = el.getAttribute && el.getAttribute('href');
      var hit = (oc && /admin\.html|login\.html/.test(oc)) || (href && /admin\.html|login\.html/.test(href));
      if (hit) {
        e.preventDefault(); e.stopImmediatePropagation();
        toastDemo('🔒 Écran « Administration » non inclus dans la démo. Téléchargez Cabinet pour l’activer.');
        return;
      }
    }
  }, true);

  // ── Déconnexion : recharge simplement la démo (pas de page de login ici) ──
  window.addEventListener('load', function () {
    window.cabinetLogout = function () { location.reload(); };
  });

  // ── Masquer le message de bienvenue (premier lancement) : on arrive directement sur l'app peuplée ──
  function fermerBienvenue() {
    ['cvFond', 'cvBienvenue'].forEach(function (id) { var x = document.getElementById(id); if (x) x.remove(); });
  }
  window.addEventListener('load', function () {
    fermerBienvenue();
    [400, 900, 1600, 2600, 4000].forEach(function (t) { setTimeout(fermerBienvenue, t); });
  });

  // ── Bandeau DÉMO + note « données fictives » ──
  window.addEventListener('load', function () {
    if (document.getElementById('demoBanner')) return;
    var b = document.createElement('div');
    b.id = 'demoBanner';
    b.style.cssText = 'position:fixed;left:50%;bottom:14px;transform:translateX(-50%);z-index:99995;background:linear-gradient(90deg,#0d4a78,#1b6ca8);color:#fff;padding:9px 16px;border-radius:999px;font:600 12.5px system-ui,Segoe UI,sans-serif;box-shadow:0 8px 24px rgba(16,24,40,.25);display:flex;gap:10px;align-items:center;max-width:94vw';
    b.innerHTML = '<span>🧪 Démonstration — patients fictifs. Rien n’est enregistré ; tout repart à zéro au rechargement.</span>'
      + '<a href="../" style="background:#fff;color:#0d4a78;text-decoration:none;padding:4px 11px;border-radius:999px;font-weight:800;white-space:nowrap">Télécharger Cabinet</a>';
    document.body.appendChild(b);
  });
})();
