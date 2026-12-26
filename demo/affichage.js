/* ═══════════════════════════════════════════════════════════════════
   Taille du texte — boutons A− A A+ (barre latérale) et carte « Affichage » de l'Administration.
   Application de bureau : réglage mémorisé sur ce poste (zoom de la fenêtre, voir electron/affichage.js),
   aussi réglable par Ctrl/Cmd + − 0 et Ctrl + molette. Hors application de bureau : zoom CSS mémorisé dans le navigateur.
   ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (window.__affichageCharge) return; window.__affichageCharge = true;
  var D = window.cabinetDesktop && window.cabinetDesktop.affichage;
  var PALIERS = [0.8, 0.9, 1, 1.1, 1.2, 1.3, 1.4, 1.5];
  var PRESETS = [['petit', 'Petit', 0.9], ['normal', 'Normal', 1], ['grand', 'Grand', 1.2], ['tres-grand', 'Très grand', 1.4]];
  var zoom = 1;
  var listeners = [];

  // ── Lecture / réglage (bureau ou navigateur) ──
  function lireLocal() { try { var z = parseFloat(localStorage.getItem('cabinet-zoom')); return z >= 0.8 && z <= 1.5 ? z : 1; } catch (e) { return 1; } }
  function appliquerLocal(z) { document.documentElement.style.zoom = z === 1 ? '' : String(z); try { localStorage.setItem('cabinet-zoom', String(z)); } catch (e) {} }
  function notifier() { listeners.forEach(function (f) { try { f(zoom); } catch (e) {} }); }
  function definir(z) {
    z = Math.round(Math.min(1.5, Math.max(0.8, z)) * 100) / 100;
    if (D) return D.definir(z).then(function (r) { if (r) { zoom = r; notifier(); } });
    zoom = z; appliquerLocal(z); notifier(); return Promise.resolve(z);
  }
  function pas(sens) {
    if (D) return D.pas(sens).then(function (r) { if (r) { zoom = r; notifier(); } });
    if (sens === 0) return definir(1);
    var i = PALIERS.findIndex(function (p) { return p >= zoom - 0.001; }); if (i < 0) i = PALIERS.length - 1;
    var exact = Math.abs(PALIERS[i] - zoom) < 0.001;
    var j = sens > 0 ? (exact ? i + 1 : i) : i - 1;
    return definir(PALIERS[Math.min(PALIERS.length - 1, Math.max(0, j))]);
  }
  if (D) {
    D.get().then(function (r) { if (r) { zoom = r.zoom; notifier(); } }).catch(function () {});
    D.surChange(function (z) { zoom = z; notifier(); });
  } else {
    zoom = lireLocal(); appliquerLocal(zoom);
    // Ctrl + molette dans un navigateur : géré par le navigateur lui-même ; raccourcis clavier idem
  }
  var pct = function () { return Math.round(zoom * 100) + ' %'; };

  var css = document.createElement('style');
  css.textContent = '.tt-barre{display:flex;align-items:center;gap:6px;padding-top:12px;margin-top:12px;border-top:1px solid rgba(255,255,255,.12);color:#e8eefc}'
    + '.tt-barre span.tt-lib{flex:1;font-size:11px;letter-spacing:.6px;text-transform:uppercase;color:rgba(232,238,252,.7);white-space:nowrap}'
    + '.tt-barre button{color:#fff!important;opacity:1!important}'
    + '.tt-barre button,.tt-carte .tt-pas{border:1px solid rgba(255,255,255,.28);background:rgba(255,255,255,.1);color:inherit;border-radius:8px;min-width:34px;height:30px;font:700 13px inherit;cursor:pointer;padding:0 6px}'
    + '.tt-barre button:hover{background:rgba(255,255,255,.2)}.tt-barre button.tt-val{min-width:52px;font-weight:600;font-size:12px}'
    + '.tt-carte{display:flex;flex-wrap:wrap;gap:10px;align-items:center}'
    + '.tt-carte .tt-preset{border:1.5px solid #cbd5e1;background:#fff;color:#16205a;border-radius:10px;padding:8px 14px;cursor:pointer;font:600 14px inherit}'
    + '.tt-carte .tt-preset.on{border-color:#1b6ca8;background:#e8f1f8;color:#1b6ca8}'
    + '.tt-carte .tt-pas{border-color:#cbd5e1;background:#f4f8fb;color:#16205a;height:38px;min-width:42px}'
    + '.tt-carte .tt-val{font-weight:700;color:#16205a;min-width:60px;text-align:center}';
  document.head.appendChild(css);

  // ── Haut de la barre latérale (sous le nom du médecin), toujours visible : A− 100 % A+ ──
  function barreLaterale() {
    var pied = document.querySelector('.sidebar .logo-area');
    if (!pied || document.getElementById('ttBarre')) return !!pied;
    var b = document.createElement('div');
    b.className = 'tt-barre'; b.id = 'ttBarre';
    b.innerHTML = '<span class="tt-lib">Texte</span><button type="button" data-tt="-1" title="Réduire le texte (Ctrl −)" aria-label="Réduire le texte">A−</button>'
      + '<button type="button" class="tt-val" data-tt="0" title="Taille normale (Ctrl 0)" aria-label="Taille normale"></button>'
      + '<button type="button" data-tt="1" title="Agrandir le texte (Ctrl +)" aria-label="Agrandir le texte">A+</button>';
    pied.appendChild(b);
    b.addEventListener('click', function (ev) { var k = ev.target.closest('[data-tt]'); if (k) pas(parseInt(k.dataset.tt, 10)); });
    var maj = function () { b.querySelector('.tt-val').textContent = pct(); };
    listeners.push(maj); maj();
    return true;
  }
  if (!barreLaterale()) { var n = 0, it = setInterval(function () { if (barreLaterale() || ++n > 40) clearInterval(it); }, 500); }

  // ── Carte « Affichage de ce poste » dans l'Administration ──
  function carteAdmin() {
    var ref = document.getElementById('licence');
    if (!ref || document.getElementById('affichage')) return;
    var sec = document.createElement('section');
    sec.className = 'card'; sec.id = 'affichage';
    sec.innerHTML = '<h2>🔠 Affichage de ce poste</h2><p style="margin:0 0 12px;color:#5d6b8a">Taille du texte de l\'application sur cet ordinateur. Chaque poste garde la sienne (la secrétaire peut choisir une autre taille que le médecin). '
      + 'Aussi au clavier : <b>Ctrl +</b> / <b>Ctrl −</b> / <b>Ctrl 0</b> (<b>Cmd</b> sur Mac), ou <b>Ctrl + molette</b> de la souris.</p>'
      + '<div class="tt-carte">' + PRESETS.map(function (p) { return '<button type="button" class="tt-preset" data-z="' + p[2] + '" style="font-size:' + Math.round(14 * p[2]) + 'px">' + p[1] + '</button>'; }).join('')
      + '<span style="flex:1"></span><button type="button" class="tt-pas" data-tt="-1" aria-label="Réduire">A−</button><span class="tt-val"></span><button type="button" class="tt-pas" data-tt="1" aria-label="Agrandir">A+</button></div>';
    ref.parentNode.insertBefore(sec, ref.nextSibling);
    sec.addEventListener('click', function (ev) {
      var p = ev.target.closest('[data-z]'); if (p) return definir(parseFloat(p.dataset.z));
      var k = ev.target.closest('[data-tt]'); if (k) pas(parseInt(k.dataset.tt, 10));
    });
    var maj = function () {
      sec.querySelector('.tt-val').textContent = pct();
      sec.querySelectorAll('[data-z]').forEach(function (b) { b.classList.toggle('on', Math.abs(parseFloat(b.dataset.z) - zoom) < 0.001); });
    };
    listeners.push(maj); maj();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', carteAdmin); else carteAdmin();

  window.cabinetTailleTexte = { pas: pas, definir: definir, get: function () { return zoom; } };
})();
