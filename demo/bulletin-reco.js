/* ═══════════════════════════════════════════════════════════════════
 *  Bulletin Reco — accès mobile pour le médecin
 *  Le médecin écoute, depuis son téléphone (même en conduisant), un résumé
 *  lu à voix haute des recommandations médicales récentes de SA spécialité.
 *  Le bulletin est une page web hébergée ; ce module n'offre qu'un bouton
 *  dans Cabinet qui affiche un QR code + le lien, avec la spécialité du
 *  médecin déjà pré-remplie et le mode mains libres (?spec=…&auto=1).
 *  Chargé pour TOUS les profils (généralistes et spécialistes).
 *  QR : réutilise /vendor/qrcode.js (MIT, déjà présent), chargé à la demande.
 *  Aucune donnée patient n'est transmise : seule la spécialité (un mot) part
 *  dans l'URL.
 * ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if ((window.__CABINET_ROLE__ || 'medecin') !== 'medecin') return; // médecin seulement

  var BASE = 'https://ziedtn6-ai.github.io/cabinet-mises-a-jour/bulletin/';

  // Spécialité (texte libre du profil) → identifiant du bulletin
  function specVersId(txt) {
    var s = String(txt || '').toLowerCase();
    if (/cardiolog/.test(s)) return 'cardio';
    if (/p[ée]diatr/.test(s)) return 'pediatrie';
    if (/gyn[ée]co|obst[ée]tri/.test(s)) return 'gyneco';
    if (/oncolog|canc[ée]rolog/.test(s)) return 'onco';
    if (/endocrin|diab[ée]t|thyro/.test(s)) return 'endocrino';
    if (/gastro|h[ée]pato|endoscop/.test(s)) return 'gastro';
    if (/pneumo|respir|pulmo/.test(s)) return 'pneumo';
    if (/neurolog/.test(s)) return 'neuro';
    if (/psychiatr/.test(s)) return 'psy';
    if (/ophtalmo/.test(s)) return 'ophta';
    if (/dentaire|dentist|odontolog/.test(s)) return 'dentaire';
    if (/chirurg/.test(s)) return 'chirurgie';
    if (/infectio|maladies infectieuses/.test(s)) return 'infectio';
    return 'generale';
  }
  function profilSpec() { var P = window.__CAB_PROFIL__ || {}; return specVersId(P.specialite || ''); }
  function urlBulletin() { return BASE + '?spec=' + encodeURIComponent(profilSpec()) + '&auto=1'; }

  // ---------- styles ----------
  var st = document.createElement('style');
  st.textContent =
    '.breco-overlay{position:fixed;inset:0;background:rgba(15,23,42,.55);display:none;align-items:center;justify-content:center;z-index:9600;padding:20px}' +
    '.breco-overlay.open{display:flex}' +
    '.breco-card{background:#fff;border-radius:18px;max-width:420px;width:100%;box-shadow:0 20px 60px rgba(0,0,0,.3);overflow:hidden}' +
    '.breco-top{background:linear-gradient(135deg,#0ea5a4,#14b8a6);color:#fff;padding:16px 18px;display:flex;align-items:center;justify-content:space-between}' +
    '.breco-top b{font-size:16px}.breco-top small{display:block;opacity:.9;font-weight:400;font-size:12px;margin-top:2px}' +
    '.breco-x{background:rgba(255,255,255,.2);border:none;color:#fff;width:32px;height:32px;border-radius:8px;cursor:pointer;font-size:16px}' +
    '.breco-body{padding:20px;text-align:center}' +
    '.breco-qr{width:220px;height:220px;margin:4px auto 14px;display:flex;align-items:center;justify-content:center}' +
    '.breco-qr img,.breco-qr svg{width:100%;height:100%}' +
    '.breco-step{font-size:13.5px;color:#334155;line-height:1.55;text-align:left;margin:0 auto 14px;max-width:320px}' +
    '.breco-step b{color:#0f766e}' +
    '.breco-link{display:block;word-break:break-all;font-size:12px;color:#2563eb;background:#eff6ff;border-radius:9px;padding:9px 11px;text-decoration:none;margin-bottom:10px}' +
    '.breco-copy{background:#0ea5a4;color:#fff;border:none;border-radius:10px;padding:10px 16px;font-weight:600;cursor:pointer;font-size:13.5px}' +
    '.breco-note{font-size:11.5px;color:#64748b;margin-top:12px;line-height:1.5}';
  document.head.appendChild(st);

  // ---------- overlay ----------
  var ov = document.createElement('div');
  ov.className = 'breco-overlay';
  ov.id = 'brecoOverlay';
  ov.innerHTML =
    '<div class="breco-card">' +
      '<div class="breco-top"><div><b>🔊 Bulletin Reco</b><small>Écoutez les recos de votre spécialité sur votre téléphone</small></div>' +
      '<button class="breco-x" title="Fermer" onclick="window.fermerBulletinReco()">✕</button></div>' +
      '<div class="breco-body">' +
        '<div class="breco-qr" id="brecoQr"></div>' +
        '<div class="breco-step">' +
          '1. <b>Scannez ce QR code</b> avec l\'appareil photo de votre téléphone.<br>' +
          '2. La <b>première fois</b>, collez votre clé Gemini gratuite (une seule fois) — à faire à l\'arrêt.<br>' +
          '3. Ensuite, à chaque ouverture, le bulletin se <b>prépare tout seul</b>. Le téléphone peut demander <b>un appui</b> pour lancer le son : faites-le à l\'arrêt, avant de conduire.' +
        '</div>' +
        '<a class="breco-link" id="brecoLink" target="_blank" rel="noopener"></a>' +
        '<button class="breco-copy" onclick="window.copierLienBulletin()">📋 Copier le lien</button>' +
        '<div class="breco-note">Aucune donnée patient n\'est transmise : seule votre spécialité part dans le lien. La clé Gemini reste sur votre téléphone.</div>' +
      '</div>' +
    '</div>';
  function placerOverlay() { if (document.body && !document.getElementById('brecoOverlay')) document.body.appendChild(ov); }
  if (document.body) placerOverlay(); else document.addEventListener('DOMContentLoaded', placerOverlay);

  // ---------- QR (vendor/qrcode.js chargé à la demande) ----------
  function chargerQrLib(cb) {
    if (window.qrcode) return cb();
    var s = document.createElement('script');
    s.src = '/vendor/qrcode.js';
    s.onload = s.onerror = function () { cb(); };
    document.body.appendChild(s);
  }
  function dessinerQr(url) {
    var box = document.getElementById('brecoQr'); if (!box) return;
    if (!window.qrcode) { box.innerHTML = '<div style="font-size:12px;color:#64748b">QR indisponible — utilisez le lien ci-dessous.</div>'; return; }
    try {
      var qr = window.qrcode(0, 'M'); qr.addData(url); qr.make();
      box.innerHTML = qr.createSvgTag({ cellSize: 5, margin: 2, scalable: true });
    } catch (e) {
      box.innerHTML = '<div style="font-size:12px;color:#64748b">QR indisponible — utilisez le lien ci-dessous.</div>';
    }
  }

  // ---------- ouverture / fermeture ----------
  window.ouvrirBulletinReco = function () {
    var url = urlBulletin();
    var a = document.getElementById('brecoLink'); if (a) { a.href = url; a.textContent = url; }
    document.getElementById('brecoOverlay').classList.add('open');
    var box = document.getElementById('brecoQr'); if (box) box.innerHTML = '<div style="font-size:12px;color:#64748b">…</div>';
    chargerQrLib(function () { dessinerQr(url); });
  };
  window.fermerBulletinReco = function () { var o = document.getElementById('brecoOverlay'); if (o) o.classList.remove('open'); };
  window.copierLienBulletin = function () {
    var url = urlBulletin();
    var ok = function () { try { if (typeof showToast === 'function') showToast('Lien copié.', 'success'); } catch (e) {} };
    if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(url).then(ok, function () {}); }
    else { try { var t = document.createElement('textarea'); t.value = url; document.body.appendChild(t); t.select(); document.execCommand('copy'); document.body.removeChild(t); ok(); } catch (e) {} }
  };

  // ---------- bouton dans la barre du haut (à côté de MedActu) ----------
  function poserBouton() {
    if (document.getElementById('brecoBtn')) return;
    var medactu = document.querySelector('button[onclick^="openMedActu"]');
    var btn = document.createElement('button');
    btn.id = 'brecoBtn'; btn.type = 'button';
    btn.title = 'Bulletin Reco — écoutez les recommandations de votre spécialité sur votre téléphone';
    btn.setAttribute('onclick', 'ouvrirBulletinReco()');
    btn.style.cssText = 'position:relative;z-index:2;margin-left:8px;background:linear-gradient(135deg,#0ea5a4,#14b8a6);color:#fff;border:none;border-radius:10px;width:38px;height:38px;cursor:pointer;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(14,165,164,.3);transition:all .15s;font-size:18px';
    btn.onmouseover = function () { this.style.transform = 'scale(1.08)'; };
    btn.onmouseout = function () { this.style.transform = ''; };
    btn.textContent = '🔊';
    if (medactu && medactu.parentNode) { medactu.parentNode.insertBefore(btn, medactu.nextSibling); }
    else { btn.style.cssText += ';position:fixed;top:12px;right:12px;z-index:9000'; document.body.appendChild(btn); }
  }
  if (document.body) poserBouton(); else document.addEventListener('DOMContentLoaded', poserBouton);
  var essais = 0, minuteur = setInterval(function () { poserBouton(); if (document.getElementById('brecoBtn') || ++essais > 20) clearInterval(minuteur); }, 300);
})();
