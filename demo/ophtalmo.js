/* ═══════════════════════════════════════════════════════════════════
 *  Cabinet d'ophtalmologie (spécialité chirurgicale)
 *  • Examen clinique réduit à l'examen ophtalmique : acuité visuelle (loin/près, sans/avec correction),
 *    réfraction (sphère, cylindre, axe, addition), tonus oculaire (PIO) avec repères, segment antérieur,
 *    fond d'œil — pour chaque œil (OD / OG). Les boutons « Photo bilan » et « Photo compte rendu radio » restent.
 *  • Dossier ophtalmologique : antécédents (correction, chirurgie, pathologies), suivi du glaucome (PIO, C/D,
 *    champ visuel, OCT RNFL), rétinopathie diabétique (stade, œdème maculaire), DMLA, biométrie et calcul
 *    d'implant avant chirurgie de la cataracte, gestes et injections intravitréennes.
 *  • Scores et calculettes : équivalent sphérique, kératométrie moyenne, cible d'implant (SRK, estimation),
 *    delta de PIO, conversion dioptries, acuité logMAR.
 *  • Fiches d'éducation ophtalmologiques (français + arabe tunisien) : glaucome, cataracte, DMLA,
 *    rétinopathie diabétique, sécheresse oculaire, conjonctivite, collyres.
 *  Chargé si la spécialité du profil est l'ophtalmologie. Reste une spécialité chirurgicale (bloc opératoire).
 *  Données : ophta_dossiers (une ligne par patient), ophta_tarifs. Secrétaire : aucun accès.
 * ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if ((window.__CABINET_ROLE__ || 'medecin') !== 'medecin') return;

  var esc = function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
  var $ = function (id) { return document.getElementById(id); };
  var pad2 = function (n) { return (n < 10 ? '0' : '') + n; };
  var isoJour = function (d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); };
  var aujourdhui = function () { return isoJour(new Date()); };
  var dFr = function (iso) { if (!iso) return ''; var p = String(iso).slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : iso; };
  var ajouterMois = function (iso, n) { var d = new Date(iso + 'T12:00:00'); d.setMonth(d.getMonth() + n); return isoJour(d); };
  var num = function (v) { var n = parseFloat(String(v == null ? '' : v).replace(',', '.')); return isNaN(n) ? null : n; };
  var arr = function (x, d) { var k = Math.pow(10, d || 0); return Math.round(x * k) / k; };
  var fr = function (x, d) { return x == null ? '' : String(d == null ? x : arr(x, d)).replace('.', ','); };
  var toast = function (m, t) { try { if (typeof showToast === 'function') return showToast(m, t || 'success'); } catch (e) {} };
  var uid = function () { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); };
  async function q(prom) { var r = await prom; if (r && r.error) throw new Error(r.error.message || String(r.error)); return r ? r.data : null; }
  function patientsListe() { try { return typeof patients !== 'undefined' ? patients : (window.patients || []); } catch (e) { return []; } }
  function patientCourant() { try { if (typeof currentPatientIdx === 'number' && currentPatientIdx !== null) return patientsListe()[currentPatientIdx] || null; } catch (e) {} return null; }
  function patientParId(id) { return patientsListe().filter(function (p) { return String(p.id) === String(id); })[0] || null; }

  // ═════════════ Calculs ophtalmologiques ═════════════
  // Équivalent sphérique = sphère + cylindre/2
  function equivSph(sph, cyl) { var s = num(sph), c = num(cyl); return s == null ? null : s + (c || 0) / 2; }
  // Acuité décimale → logMAR = −log10(acuité)
  function logMAR(dec) { var d = num(dec); return d && d > 0 ? -Math.log(d) / Math.LN10 : null; }
  // Kératométrie moyenne (dioptries) à partir de K1 et K2
  function kMoy(k1, k2) { var a = num(k1), b = num(k2); return a && b ? (a + b) / 2 : null; }
  // Puissance d'implant — formule SRK (Sanders-Retzlaff-Kraff) : P = A − 0,9·K − 2,5·AL.
  //   A = constante A de l'implant, K = kératométrie moyenne (D), AL = longueur axiale (mm).
  //   C'est une ESTIMATION indicative (ordre de grandeur) : le calcul définitif se fait sur le biomètre
  //   (IOLMaster / Lenstar) avec SRK/T, Barrett ou Haigis. Pour les yeux courts (< 22 mm) et longs
  //   (> 24,5 mm), un facteur de correction est ajouté à la constante A (modification SRK II).
  function srk(A, K, AL) {
    var a = num(A), k = num(K), L = num(AL); if (a == null || k == null || L == null) return null;
    return a - 0.9 * k - 2.5 * L;
  }
  // Correction SRK II de la constante A selon la longueur axiale (yeux courts et longs)
  function aCorrige(A, AL) {
    var a = num(A), L = num(AL); if (a == null || L == null) return a;
    if (L < 20) return a + 3; if (L < 21) return a + 2; if (L < 22) return a + 1; if (L <= 24.5) return a; return a - 0.5;
  }
  function srk2(A, K, AL) { var a = aCorrige(A, AL), k = num(K), L = num(AL); return a == null || k == null || L == null ? null : a - 0.9 * k - 2.5 * L; }
  // Pour viser une réfraction cible, chaque dioptrie de correction ≈ 1,25 D sur l'implant près de l'emmétropie (règle de dégrossissage)
  function implantCible(Pemmetrope, cibleDiopt) { var p = num(Pemmetrope), c = num(cibleDiopt); return p == null ? null : p - (c || 0) * 1.25; }

  var NORMES = { pio: [10, 21] };
  function alertePio(v) { var p = num(v); if (p == null) return null; return p > 21 ? ['rouge', 'PIO ' + fr(p) + ' mmHg > 21 : hypertonie oculaire — rechercher un glaucome'] : p < 8 ? ['orange', 'PIO ' + fr(p) + ' mmHg basse'] : ['vert', 'PIO normale (' + fr(p) + ' mmHg)']; }

  // ═════════════ Examen ophtalmique (dans la fiche de consultation) ═════════════
  var YEUX = [['od', 'Œil droit (OD)'], ['og', 'Œil gauche (OG)']];
  var CHAMPS_OEIL = [
    ['av_loin', 'AV de loin (sans corr.)', 'ex. 10/10, 6/10, CLD, VBLM'],
    ['av_loin_corr', 'AV de loin (avec corr.)', ''],
    ['av_pres', 'AV de près (Parinaud)', 'ex. P2, P3'],
    ['sphere', 'Sphère (D)', 'ex. −2.00'],
    ['cylindre', 'Cylindre (D)', 'ex. −0.75'],
    ['axe', 'Axe (°)', '0-180'],
    ['addition', 'Addition (D)', 'ex. +2.00'],
    ['pio', 'Tonus oculaire (mmHg)', '10-21'],
  ];
  var SEGMENTS = [
    ['sa', 'Segment antérieur', 'cornée, chambre antérieure, iris, cristallin…'],
    ['fo', 'Fond d\'œil', 'papille (excavation C/D), macula, vaisseaux, rétine périphérique…'],
  ];
  function panneauOphtaHtml() {
    var cols = YEUX.map(function (y) {
      return '<div class="oph-col"><div class="oph-col-t">' + y[1] + '</div>'
        + CHAMPS_OEIL.map(function (c) { return '<label class="oph-f"><span>' + c[1] + '</span><input class="oph-in" data-of="' + y[0] + '.' + c[0] + '" placeholder="' + esc(c[2]) + '"></label>'; }).join('')
        + SEGMENTS.map(function (s) { return '<label class="oph-f oph-f-wide"><span>' + s[1] + '</span><textarea class="oph-in" rows="2" data-of="' + y[0] + '.' + s[0] + '" placeholder="' + esc(s[2]) + '"></textarea></label>'; }).join('')
        + '</div>';
    }).join('');
    return '<div class="oph-grid">' + cols + '</div><div class="oph-pio-alerte" id="ophPioAlerte"></div>';
  }
  function styleOphta() {
    if ($('ophExamCss')) return;
    var css = '#epanel-ophta .oph-grid{display:grid;grid-template-columns:1fr 1fr;gap:14px}'
      + '#epanel-ophta .oph-col{border:1px solid #e2e8f0;border-radius:12px;padding:12px;background:#fff}'
      + '#epanel-ophta .oph-col-t{font-weight:700;color:#0e7490;font-size:13px;margin-bottom:10px;text-transform:uppercase;letter-spacing:.5px}'
      + '#epanel-ophta .oph-f{display:flex;flex-direction:column;gap:3px;font-size:11.5px;font-weight:600;color:#475569;margin-bottom:8px}'
      + '#epanel-ophta .oph-in{padding:7px 9px;border:1px solid #cbd5e1;border-radius:8px;font:inherit;font-size:13.5px;color:#0f172a;font-weight:400}'
      + '#epanel-ophta textarea.oph-in{resize:vertical;line-height:1.4}'
      + '#epanel-ophta .oph-pio-alerte>div{margin-top:10px;border-radius:10px;padding:8px 12px;font-size:13px}'
      + '#epanel-ophta .oph-al-rouge{background:#fef2f2;border:1px solid #fecaca;color:#b91c1c}#epanel-ophta .oph-al-orange{background:#fff7ed;border:1px solid #fed7aa;color:#9a3412}#epanel-ophta .oph-al-vert{background:#f0fdf4;border:1px solid #bbf7d0;color:#166534}'
      + '@media(max-width:800px){#epanel-ophta .oph-grid{grid-template-columns:1fr}}';
    var st = document.createElement('style'); st.id = 'ophExamCss'; st.textContent = css; document.head.appendChild(st);
  }
  // Construire l'onglet « Examen ophtalmique » et masquer les autres onglets/boutons
  function installerExamen() {
    styleOphta();
    var tabs = $('examSysTabs'); if (!tabs) return false;
    // Masquer tous les onglets d'examen d'origine
    tabs.querySelectorAll('.exam-sys-tab').forEach(function (b) { if (b.id !== 'etab-ophta') b.style.display = 'none'; });
    document.querySelectorAll('.exam-sys-panel').forEach(function (p) { if (p.id !== 'epanel-ophta') p.classList.remove('active'); });
    // Créer l'onglet ophta s'il n'existe pas
    if (!$('etab-ophta')) {
      var b = document.createElement('button');
      b.className = 'exam-sys-tab active'; b.id = 'etab-ophta'; b.type = 'button';
      b.style.cssText = 'font-size:11.5px;padding:5px 14px;background:#0e7490;color:#fff;border-color:#0e7490';
      b.textContent = '👁 Examen ophtalmique';
      b.onclick = function () { switchExamSys('ophta', b); };
      tabs.insertBefore(b, tabs.firstChild);
    }
    if (!$('epanel-ophta')) {
      var panneau = document.createElement('div');
      panneau.className = 'exam-sys-panel active'; panneau.id = 'epanel-ophta';
      panneau.innerHTML = panneauOphtaHtml();
      var ancien = document.querySelector('.exam-sys-panel'); if (ancien && ancien.parentNode) ancien.parentNode.insertBefore(panneau, ancien);
      panneau.addEventListener('input', function (e) { if (e.target && /\.pio$/.test(e.target.dataset.of || '')) majPio(); });
    }
    switchExamSys('ophta', $('etab-ophta'));
    majPio();
    return true;
  }
  function majPio() {
    var z = $('ophPioAlerte'); if (!z) return;
    var al = YEUX.map(function (y) { var el = document.querySelector('[data-of="' + y[0] + '.pio"]'); var a = el ? alertePio(el.value) : null; return a && a[0] !== 'vert' ? [y[1].match(/\((O[DG])\)/)[1], a] : null; }).filter(Boolean);
    z.innerHTML = al.map(function (x) { return '<div class="oph-al-' + x[1][0] + '">' + x[0] + ' : ' + esc(x[1][1]) + '</div>'; }).join('');
  }
  function lireExamen() {
    var o = {};
    document.querySelectorAll('#epanel-ophta [data-of]').forEach(function (el) { if (el.value && el.value.trim() !== '') o[el.dataset.of] = el.value.trim(); });
    return o;
  }
  function ecrireExamen(o) {
    o = o || {};
    document.querySelectorAll('#epanel-ophta [data-of]').forEach(function (el) { el.value = o[el.dataset.of] || ''; });
    majPio();
  }
  if (typeof window.getExamChecks === 'function') {
    var getAvant = window.getExamChecks;
    window.getExamChecks = function () { var r = getAvant.apply(this, arguments) || {}; var x = lireExamen(); if (Object.keys(x).length) r._ophta = x; return r; };
  }

  // ═════════════ Dossier ophtalmologique ═════════════
  var O0 = null, H = null, tarifs = null;
  var TARIFS_DEFAUT = [['Consultation', ''], ['Contrôle', '0'], ['Champ visuel', ''], ['OCT', ''], ['Angiographie', ''], ['Injection intravitréenne', ''], ['Laser (YAG / argon)', ''], ['Bilan préopératoire cataracte', ''], ['Consultation post-opératoire', ''], ['Certificat', '']];
  async function chargerTarifs() {
    if (tarifs) return tarifs;
    try {
      var l = await q(sb.from('ophta_tarifs').select('*').order('ordre'));
      if (!l || !l.length) { await q(sb.from('ophta_tarifs').insert(TARIFS_DEFAUT.map(function (t, i) { return { libelle: t[0], prix: t[1], ordre: i }; }))); l = await q(sb.from('ophta_tarifs').select('*').order('ordre')); }
      tarifs = l || [];
    } catch (e) { tarifs = TARIFS_DEFAUT.map(function (t, i) { return { libelle: t[0], prix: t[1], ordre: i }; }); }
    return tarifs;
  }
  function normDossier(s, pid) {
    s = s || { patient_id: pid };
    s.atcd = s.atcd || {};
    ['glaucome', 'rd', 'dmla', 'biometrie', 'gestes'].forEach(function (k) { if (!Array.isArray(s[k])) s[k] = []; });
    return s;
  }
  async function chargerDossier(pid) { return normDossier(((await q(sb.from('ophta_dossiers').select('*').eq('patient_id', pid))) || [])[0], pid); }
  async function sauver() {
    var s = O0.dossier, l = { patient_id: O0.p.id, maj: aujourdhui() };
    ['atcd', 'glaucome', 'rd', 'dmla', 'biometrie', 'gestes'].forEach(function (k) { l[k] = s[k]; });
    if (s.id) await q(sb.from('ophta_dossiers').update(l).eq('id', s.id));
    else { var r = await q(sb.from('ophta_dossiers').insert(l).select().single()); s.id = r && r.id; }
  }

  var CSS = '#ophOverlay{position:fixed;inset:0;z-index:2147483000;background:rgba(15,23,42,.45);display:flex;justify-content:center;padding:18px;font-family:inherit}'
    + '#ophOverlay .oph-boite{background:#f8fafc;border-radius:18px;width:min(1400px,100%);display:flex;flex-direction:column;overflow:hidden;box-shadow:0 30px 80px rgba(0,0,0,.25)}'
    + '.oph-tete{display:flex;align-items:center;gap:14px;padding:14px 22px;background:#fff;border-bottom:1px solid #e2e8f0;flex-wrap:wrap}'
    + '.oph-tete h2{font-size:19px;color:#0e7490;margin:0}.oph-pat{color:#475569;font-size:13.5px}'
    + '.oph-onglets{display:flex;gap:6px;flex-wrap:wrap}.oph-onglet{border:0;background:#ecfeff;color:#164e63;padding:8px 14px;border-radius:20px;font:600 13px inherit;cursor:pointer}.oph-onglet.on{background:#0e7490;color:#fff}'
    + '.oph-fermer{margin-left:auto;border:0;background:#eef2f7;width:36px;height:36px;border-radius:50%;font-size:18px;cursor:pointer;color:#334155}'
    + '.oph-corps{flex:1;overflow:auto;padding:18px 22px}'
    + '.oph-carte{background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:16px 18px;margin-bottom:16px}'
    + '.oph-carte h3{margin:0 0 12px;font-size:13.5px;color:#0e7490;text-transform:uppercase;letter-spacing:.6px}'
    + '.oph-grille{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:10px 14px}'
    + '.oph-champ{display:flex;flex-direction:column;gap:4px;font-size:12px;color:#475569;font-weight:600}'
    + '.oph-in{padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;font:inherit;font-size:13.5px;color:#0f172a;background:#fff;font-weight:400;min-width:0}textarea.oph-in{resize:vertical;line-height:1.45}'
    + '.oph-btn{border:0;background:#0e7490;color:#fff;padding:9px 16px;border-radius:10px;font:600 13px inherit;cursor:pointer}.oph-btn.sec{background:#ecfeff;color:#164e63}.oph-btn.danger{background:#fdecea;color:#b91c1c}.oph-btn.petit{padding:5px 10px;font-size:12px}'
    + '.oph-ligne{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.oph-aide{font-size:12.5px;color:#64748b}'
    + '.oph-res{background:#ecfeff;border:1px solid #a5f3fc;border-radius:12px;padding:12px 14px;font-size:13.5px;color:#164e63;margin-top:10px;line-height:1.6}'
    + '.oph-alerte{background:#fff7ed;border:1px solid #fed7aa;color:#9a3412;border-radius:10px;padding:8px 12px;font-size:13px;margin-top:8px}.oph-alerte.rouge{background:#fef2f2;border-color:#fecaca;color:#b91c1c}.oph-ok{background:#f0fdf4;border:1px solid #bbf7d0;color:#166534;border-radius:10px;padding:8px 12px;font-size:13px;margin-top:8px}'
    + '.oph-table{width:100%;border-collapse:collapse;font-size:13px}.oph-table th{text-align:left;font-size:11.5px;color:#64748b;padding:6px;border-bottom:1px solid #e2e8f0}.oph-table td{padding:6px;border-bottom:1px solid #f1f5f9;vertical-align:middle}.oph-table .oph-in{width:100%;box-sizing:border-box;padding:6px 8px;font-size:12.5px}'
    + '.oph-badge{display:inline-block;padding:3px 10px;border-radius:99px;font-size:11.5px;font-weight:700}.oph-badge.vert{background:#dcfce7;color:#166534}.oph-badge.orange{background:#ffedd5;color:#9a3412}.oph-badge.rouge{background:#fee2e2;color:#b91c1c}.oph-badge.bleu{background:#cffafe;color:#155e75}';
  function injecterCss() { if ($('ophCss')) return; var st = document.createElement('style'); st.id = 'ophCss'; st.textContent = CSS; document.head.appendChild(st); }
  function overlay(titre, sous, ongl, actif) {
    fermer(); injecterCss();
    var o = document.createElement('div'); o.id = 'ophOverlay';
    o.innerHTML = '<div class="oph-boite"><div class="oph-tete"><h2>' + titre + '</h2><span class="oph-pat">' + (sous || '') + '</span><div class="oph-onglets">'
      + ongl.map(function (x) { return '<button class="oph-onglet' + (x[0] === actif ? ' on' : '') + '" data-o="' + x[0] + '">' + x[1] + '</button>'; }).join('')
      + '</div><button class="oph-fermer" title="Fermer">✕</button></div><div class="oph-corps" id="ophCorps"></div></div>';
    document.body.appendChild(o);
    o.querySelector('.oph-fermer').onclick = fermer;
    o.addEventListener('mousedown', function (e) { if (e.target === o) fermer(); });
    return o;
  }
  function fermer() { var o = $('ophOverlay'); if (o) o.remove(); }
  function onglets(o, f) { o.querySelectorAll('.oph-onglet').forEach(function (b) { b.onclick = function () { o.querySelectorAll('.oph-onglet').forEach(function (x) { x.classList.toggle('on', x === b); }); f(b.dataset.o); }; }); }
  var champ = function (lib, html, large) { return '<label class="oph-champ"' + (large ? ' style="grid-column:1/-1"' : '') + '>' + lib + html + '</label>'; };
  var inp = function (k, v, ph, type) { return '<input class="oph-in" data-k="' + k + '" value="' + esc(v == null ? '' : v) + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : '') + (type ? ' type="' + type + '"' : '') + '>'; };
  var sel = function (k, v, opts) { return '<select class="oph-in" data-k="' + k + '">' + opts.map(function (o) { var val = Array.isArray(o) ? o[0] : o, lib = Array.isArray(o) ? o[1] : o; return '<option value="' + esc(val) + '"' + (String(val) === String(v == null ? '' : v) ? ' selected' : '') + '>' + esc(lib === '' ? '—' : lib) + '</option>'; }).join('') + '</select>'; };
  var txt = function (k, v, rows, ph) { return '<textarea class="oph-in" data-k="' + k + '" rows="' + (rows || 3) + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : '') + '>' + esc(v || '') + '</textarea>'; };
  function val(c, k) { var el = c.querySelector('[data-k="' + k + '"]'); return !el ? '' : el.value; }

  var ONGLETS = [['atcd', 'Antécédents'], ['glaucome', 'Glaucome'], ['rd', 'Rétinopathie diabétique'], ['dmla', 'DMLA'], ['cataracte', 'Cataracte / biométrie'], ['gestes', 'Gestes et injections']];
  async function ouvrirDossier(onglet) {
    var p = patientCourant(); if (!p) { toast('Ouvrez d\'abord la fiche d\'un patient', 'error'); return; }
    var o = overlay('👁 Dossier ophtalmologique', esc(p.name) + (p.age ? ' — ' + esc(p.age) + ' ans' : ''), ONGLETS, onglet || 'atcd');
    $('ophCorps').innerHTML = '<div class="oph-aide">Chargement…</div>';
    try { var r = await Promise.all([chargerDossier(p.id), chargerTarifs()]); O0 = { p: p, dossier: r[0], onglet: onglet || 'atcd' }; }
    catch (e) { $('ophCorps').innerHTML = '<div class="oph-alerte">Dossier non chargé : ' + esc(e.message) + '</div>'; return; }
    onglets(o, function (k) { O0.onglet = k; rendre(); });
    rendre();
  }
  function rendre() { var c = $('ophCorps'); if (!c || !O0) return; ({ atcd: vueAtcd, glaucome: vueGlaucome, rd: vueRd, dmla: vueDmla, cataracte: vueCataracte, gestes: vueGestes })[O0.onglet](c); }
  async function enregistrer(msg, vue) { try { await sauver(); toast(msg); vue($('ophCorps')); } catch (e) { toast('Non enregistré : ' + e.message, 'error'); } }

  // ── Antécédents ──
  function vueAtcd(c) {
    var A = O0.dossier.atcd;
    c.innerHTML = '<div class="oph-carte"><h3>Correction optique habituelle</h3><div class="oph-grille">'
      + champ('OD — sphère', inp('a.od_sph', A.od_sph, 'ex. −2.00')) + champ('OD — cylindre', inp('a.od_cyl', A.od_cyl)) + champ('OD — axe', inp('a.od_axe', A.od_axe)) + champ('OD — addition', inp('a.od_add', A.od_add))
      + champ('OG — sphère', inp('a.og_sph', A.og_sph)) + champ('OG — cylindre', inp('a.og_cyl', A.og_cyl)) + champ('OG — axe', inp('a.og_axe', A.og_axe)) + champ('OG — addition', inp('a.og_add', A.og_add)) + '</div>'
      + '<div class="oph-res" id="ophEquiv"></div></div>'
      + '<div class="oph-carte"><h3>Antécédents ophtalmologiques</h3><div class="oph-grille">'
      + champ('Port de correction', sel('a.port', A.port, [['', '—'], ['lunettes', 'Lunettes'], ['lentilles', 'Lentilles'], ['les deux', 'Les deux'], ['aucun', 'Aucun']]))
      + champ('Chirurgie oculaire', inp('a.chirurgie', A.chirurgie, 'cataracte, LASIK, trabéculectomie…'))
      + champ('Pathologies connues', inp('a.pathologies', A.pathologies, 'glaucome, DMLA, RD, kératocône…')) + '</div>'
      + champ('Antécédents généraux pertinents', txt('a.generaux', A.generaux, 2, 'diabète, HTA, corticothérapie, terrain atopique…'), true)
      + '<div class="oph-ligne" style="justify-content:flex-end;margin-top:10px"><button class="oph-btn" data-a="sauver">Enregistrer</button></div></div>';
    var equiv = function () {
      var od = equivSph(val(c, 'a.od_sph'), val(c, 'a.od_cyl')), og = equivSph(val(c, 'a.og_sph'), val(c, 'a.og_cyl'));
      $('ophEquiv').innerHTML = 'Équivalent sphérique : OD <b>' + (od == null ? '—' : (od > 0 ? '+' : '') + fr(od, 2) + ' D') + '</b> · OG <b>' + (og == null ? '—' : (og > 0 ? '+' : '') + fr(og, 2) + ' D') + '</b>';
    };
    ['a.od_sph', 'a.od_cyl', 'a.og_sph', 'a.og_cyl'].forEach(function (k) { c.querySelector('[data-k="' + k + '"]').addEventListener('input', equiv); });
    equiv();
    c.querySelector('[data-a="sauver"]').onclick = function () { ['od_sph', 'od_cyl', 'od_axe', 'od_add', 'og_sph', 'og_cyl', 'og_axe', 'og_add', 'port', 'chirurgie', 'pathologies', 'generaux'].forEach(function (k) { A[k] = val(c, 'a.' + k); }); enregistrer('Antécédents enregistrés', vueAtcd); };
  }

  // ── Glaucome ──
  function vueGlaucome(c) {
    var L = O0.dossier.glaucome.slice().sort(function (a, b) { return a.date.localeCompare(b.date); });
    c.innerHTML = '<div class="oph-carte"><h3>Nouveau relevé de suivi du glaucome</h3><div class="oph-grille">' + champ('Date', inp('date', aujourdhui(), '', 'date'))
      + champ('PIO OD (mmHg)', inp('pio_od', '')) + champ('PIO OG (mmHg)', inp('pio_og', '')) + champ('C/D OD', inp('cd_od', '', 'ex. 0.6')) + champ('C/D OG', inp('cd_og', ''))
      + champ('Champ visuel (MD, dB)', inp('cv', '', 'déficit moyen')) + champ('OCT RNFL (µm)', inp('oct', '')) + champ('Traitement', inp('tt', '', 'collyre(s) en cours')) + '</div>'
      + '<div id="ophGlaucomeAlerte"></div><div class="oph-ligne" style="justify-content:flex-end;margin-top:10px"><button class="oph-btn" data-a="ajout">Enregistrer le relevé</button></div></div>'
      + (L.length ? '<div class="oph-carte"><h3>Historique</h3>' + courbe(L.map(function (x) { return { date: x.date, od: num(x.pio_od), og: num(x.pio_og) }; }))
        + '<table class="oph-table" style="margin-top:10px"><tr><th>Date</th><th>PIO OD/OG</th><th>C/D OD/OG</th><th>CV</th><th>OCT</th><th>Traitement</th><th></th></tr>' + L.slice().reverse().map(function (x) {
          var aod = alertePio(x.pio_od), aog = alertePio(x.pio_og);
          return '<tr><td>' + dFr(x.date) + '</td><td>' + badgePio(x.pio_od, aod) + ' / ' + badgePio(x.pio_og, aog) + '</td><td>' + esc((x.cd_od || '—') + ' / ' + (x.cd_og || '—')) + '</td><td>' + esc(x.cv || '') + '</td><td>' + esc(x.oct || '') + '</td><td>' + esc(x.tt || '') + '</td><td><button class="oph-btn danger petit" data-sup="' + esc(x.id) + '">✕</button></td></tr>';
        }).join('') + '</table></div>' : '');
    var apercu = function () { var a = [alertePio(val(c, 'pio_od')), alertePio(val(c, 'pio_og'))].filter(function (x) { return x && x[0] === 'rouge'; }); $('ophGlaucomeAlerte').innerHTML = a.map(function (x) { return '<div class="oph-alerte rouge">' + esc(x[1]) + '</div>'; }).join(''); };
    ['pio_od', 'pio_og'].forEach(function (k) { c.querySelector('[data-k="' + k + '"]').addEventListener('input', apercu); });
    c.querySelector('[data-a="ajout"]').onclick = function () {
      var r = { id: uid() }; ['date', 'pio_od', 'pio_og', 'cd_od', 'cd_og', 'cv', 'oct', 'tt'].forEach(function (k) { r[k] = val(c, k); });
      if (!r.pio_od && !r.pio_og && !r.cv) { toast('Relevé vide', 'error'); return; }
      O0.dossier.glaucome.push(r); enregistrer('Relevé enregistré', vueGlaucome);
    };
    c.querySelectorAll('[data-sup]').forEach(function (b) { b.onclick = function () { if (!confirm('Supprimer ce relevé ?')) return; O0.dossier.glaucome = O0.dossier.glaucome.filter(function (x) { return x.id !== b.dataset.sup; }); enregistrer('Supprimé', vueGlaucome); }; });
  }
  function badgePio(v, a) { return v ? '<span class="oph-badge ' + (a ? a[0] : 'vert') + '">' + esc(v) + '</span>' : '—'; }
  function courbe(pts) {
    pts = pts.filter(function (p) { return p.od != null || p.og != null; }); if (pts.length < 2) return '';
    var W = 580, Hh = 150, P = 28, vals = []; pts.forEach(function (p) { if (p.od != null) vals.push(p.od); if (p.og != null) vals.push(p.og); });
    var mn = Math.min(8, Math.min.apply(null, vals)) - 1, mx = Math.max(24, Math.max.apply(null, vals)) + 1;
    var x = function (i) { return P + i * (W - 2 * P) / (pts.length - 1); }, y = function (v) { return Hh - P - (v - mn) / (mx - mn) * (Hh - 2 * P); };
    var ligne = function (cle, col) { var pp = pts.map(function (p, i) { return p[cle] != null ? x(i) + ',' + y(p[cle]) : null; }).filter(Boolean); return '<polyline fill="none" stroke="' + col + '" stroke-width="2.5" points="' + pp.join(' ') + '"/>'; };
    return '<svg viewBox="0 0 ' + W + ' ' + Hh + '" style="width:100%;max-width:620px;background:#fff;border:1px solid #e2e8f0;border-radius:10px">'
      + '<line x1="' + P + '" y1="' + y(21) + '" x2="' + (W - P) + '" y2="' + y(21) + '" stroke="#fca5a5" stroke-dasharray="4 4"/><text x="' + (W - P) + '" y="' + (y(21) - 3) + '" font-size="9" text-anchor="end" fill="#b91c1c">21 mmHg</text>'
      + ligne('od', '#0e7490') + ligne('og', '#db2777')
      + pts.map(function (p, i) { return (p.od != null ? '<circle cx="' + x(i) + '" cy="' + y(p.od) + '" r="3.5" fill="#0e7490"/>' : '') + (p.og != null ? '<circle cx="' + x(i) + '" cy="' + y(p.og) + '" r="3.5" fill="#db2777"/>' : '') + '<text x="' + x(i) + '" y="' + (Hh - 8) + '" font-size="9" text-anchor="middle" fill="#64748b">' + esc(dFr(p.date).slice(0, 5)) + '</text>'; }).join('')
      + '<text x="' + P + '" y="14" font-size="10" fill="#0e7490">● OD</text><text x="' + (P + 42) + '" y="14" font-size="10" fill="#db2777">● OG</text></svg>';
  }

  // ── Rétinopathie diabétique ──
  var STADES_RD = [['', '—'], ['absente', 'Pas de rétinopathie'], ['rdnp_minime', 'RDNP minime'], ['rdnp_moderee', 'RDNP modérée'], ['rdnp_severe', 'RDNP sévère (préproliférante)'], ['rdp', 'RD proliférante'], ['rdp_compliquee', 'RDP compliquée']];
  function vueRd(c) {
    var L = O0.dossier.rd.slice().sort(function (a, b) { return a.date.localeCompare(b.date); });
    c.innerHTML = '<div class="oph-carte"><h3>Nouveau bilan de rétinopathie diabétique</h3><div class="oph-grille">' + champ('Date', inp('date', aujourdhui(), '', 'date'))
      + champ('Stade OD', sel('rd_od', '', STADES_RD)) + champ('Stade OG', sel('rd_og', '', STADES_RD))
      + champ('Œdème maculaire OD', sel('om_od', '', [['', '—'], ['non', 'Non'], ['oui', 'Oui'], ['oui_centre', 'Oui, atteinte centrale']])) + champ('Œdème maculaire OG', sel('om_og', '', [['', '—'], ['non', 'Non'], ['oui', 'Oui'], ['oui_centre', 'Oui, atteinte centrale']]))
      + champ('HbA1c (%)', inp('hba1c', '')) + champ('Conduite', inp('conduite', '', 'surveillance, laser pan-rétinien, anti-VEGF…')) + '</div>'
      + '<div id="ophRdAlerte"></div><div class="oph-ligne" style="justify-content:flex-end;margin-top:10px"><button class="oph-btn" data-a="ajout">Enregistrer</button></div></div>'
      + (L.length ? '<div class="oph-carte"><h3>Historique</h3><table class="oph-table"><tr><th>Date</th><th>Stade OD / OG</th><th>Œdème maculaire</th><th>HbA1c</th><th>Conduite</th><th></th></tr>' + L.slice().reverse().map(function (x) {
        var lib = function (v) { return (STADES_RD.filter(function (s) { return s[0] === v; })[0] || ['', v || '—'])[1]; };
        var grave = /severe|rdp/.test(x.rd_od || '') || /severe|rdp/.test(x.rd_og || '') || /centre/.test(x.om_od || '') || /centre/.test(x.om_og || '');
        return '<tr><td>' + dFr(x.date) + '</td><td>' + (grave ? '<span class="oph-badge rouge">' : '') + esc(lib(x.rd_od) + ' / ' + lib(x.rd_og)) + (grave ? '</span>' : '') + '</td><td>' + esc([x.om_od, x.om_og].filter(function (v) { return v && v !== 'non'; }).join(' / ') || '—') + '</td><td>' + esc(x.hba1c ? x.hba1c + ' %' : '') + '</td><td>' + esc(x.conduite || '') + '</td><td><button class="oph-btn danger petit" data-sup="' + esc(x.id) + '">✕</button></td></tr>';
      }).join('') + '</table></div>' : '');
    var apercu = function () {
      var z = $('ophRdAlerte'), a = [];
      if (/rdp/.test(val(c, 'rd_od')) || /rdp/.test(val(c, 'rd_og'))) a.push('RD proliférante : indication de photocoagulation pan-rétinienne');
      if (/centre/.test(val(c, 'om_od')) || /centre/.test(val(c, 'om_og'))) a.push('Œdème maculaire avec atteinte centrale : discuter les anti-VEGF');
      z.innerHTML = a.map(function (t) { return '<div class="oph-alerte rouge">' + esc(t) + '</div>'; }).join('');
    };
    ['rd_od', 'rd_og', 'om_od', 'om_og'].forEach(function (k) { c.querySelector('[data-k="' + k + '"]').addEventListener('change', apercu); });
    c.querySelector('[data-a="ajout"]').onclick = function () {
      var r = { id: uid() }; ['date', 'rd_od', 'rd_og', 'om_od', 'om_og', 'hba1c', 'conduite'].forEach(function (k) { r[k] = val(c, k); });
      if (!r.rd_od && !r.rd_og) { toast('Indiquez au moins un stade', 'error'); return; }
      O0.dossier.rd.push(r); enregistrer('Bilan enregistré', vueRd);
    };
    c.querySelectorAll('[data-sup]').forEach(function (b) { b.onclick = function () { if (!confirm('Supprimer ?')) return; O0.dossier.rd = O0.dossier.rd.filter(function (x) { return x.id !== b.dataset.sup; }); enregistrer('Supprimé', vueRd); }; });
  }

  // ── DMLA ──
  function vueDmla(c) {
    var L = O0.dossier.dmla.slice().sort(function (a, b) { return a.date.localeCompare(b.date); });
    c.innerHTML = '<div class="oph-carte"><h3>Nouveau bilan DMLA</h3><div class="oph-grille">' + champ('Date', inp('date', aujourdhui(), '', 'date'))
      + champ('Forme OD', sel('f_od', '', [['', '—'], ['non', 'Pas de DMLA'], ['precoce', 'Maculopathie liée à l\'âge'], ['atrophique', 'DMLA atrophique (sèche)'], ['exsudative', 'DMLA exsudative (humide)']]))
      + champ('Forme OG', sel('f_og', '', [['', '—'], ['non', 'Pas de DMLA'], ['precoce', 'Maculopathie liée à l\'âge'], ['atrophique', 'DMLA atrophique (sèche)'], ['exsudative', 'DMLA exsudative (humide)']]))
      + champ('OCT maculaire', inp('oct', '', 'logette, DSR, épaisseur…')) + champ('Conduite', inp('conduite', '', 'anti-VEGF, surveillance, grille d\'Amsler…')) + '</div>'
      + '<div id="ophDmlaAlerte"></div><div class="oph-ligne" style="justify-content:flex-end;margin-top:10px"><button class="oph-btn" data-a="ajout">Enregistrer</button></div></div>'
      + (L.length ? '<div class="oph-carte"><h3>Historique</h3><table class="oph-table"><tr><th>Date</th><th>Forme OD / OG</th><th>OCT</th><th>Conduite</th><th></th></tr>' + L.slice().reverse().map(function (x) {
        var lib = function (v) { return ({ non: 'Pas de DMLA', precoce: 'MLA', atrophique: 'Atrophique', exsudative: 'Exsudative' })[v] || '—'; };
        var h = /exsudative/.test(x.f_od || '') || /exsudative/.test(x.f_og || '');
        return '<tr><td>' + dFr(x.date) + '</td><td>' + (h ? '<span class="oph-badge rouge">' : '') + esc(lib(x.f_od) + ' / ' + lib(x.f_og)) + (h ? '</span>' : '') + '</td><td>' + esc(x.oct || '') + '</td><td>' + esc(x.conduite || '') + '</td><td><button class="oph-btn danger petit" data-sup="' + esc(x.id) + '">✕</button></td></tr>';
      }).join('') + '</table></div>' : '');
    c.querySelector('[data-a="ajout"]').onclick = function () {
      var r = { id: uid() }; ['date', 'f_od', 'f_og', 'oct', 'conduite'].forEach(function (k) { r[k] = val(c, k); });
      if (!r.f_od && !r.f_og) { toast('Indiquez au moins une forme', 'error'); return; }
      O0.dossier.dmla.push(r); enregistrer('Bilan enregistré', vueDmla);
    };
    var apercu = function () { var z = $('ophDmlaAlerte'); z.innerHTML = (/exsudative/.test(val(c, 'f_od')) || /exsudative/.test(val(c, 'f_og'))) ? '<div class="oph-alerte rouge">DMLA exsudative : injections intravitréennes d\'anti-VEGF à discuter sans délai</div>' : ''; };
    ['f_od', 'f_og'].forEach(function (k) { c.querySelector('[data-k="' + k + '"]').addEventListener('change', apercu); });
    c.querySelectorAll('[data-sup]').forEach(function (b) { b.onclick = function () { if (!confirm('Supprimer ?')) return; O0.dossier.dmla = O0.dossier.dmla.filter(function (x) { return x.id !== b.dataset.sup; }); enregistrer('Supprimé', vueDmla); }; });
  }

  // ── Cataracte / biométrie ──
  function vueCataracte(c) {
    var L = O0.dossier.biometrie.slice().sort(function (a, b) { return a.date.localeCompare(b.date); });
    c.innerHTML = '<div class="oph-carte"><h3>Biométrie et calcul d\'implant</h3><div class="oph-aide" style="margin-bottom:10px">Estimation indicative (formule SRK, ordre de grandeur). Le calcul définitif de l\'implant se fait sur votre biomètre (IOLMaster, Lenstar) avec SRK/T, Barrett ou Haigis.</div><div class="oph-grille">'
      + champ('Date', inp('date', aujourdhui(), '', 'date')) + champ('Œil', sel('oeil', 'od', [['od', 'OD'], ['og', 'OG']]))
      + champ('K1 (D)', inp('k1', '', 'ex. 43.5')) + champ('K2 (D)', inp('k2', '', 'ex. 44.5')) + champ('Longueur axiale (mm)', inp('la', '', 'ex. 23.5')) + champ('Constante A de l\'implant', inp('consA', '118.0', 'ex. 118.0'))
      + champ('Réfraction cible (D)', inp('cible', '0', 'ex. 0 ou −0.50')) + '</div>'
      + '<div class="oph-res" id="ophBiomRes"></div><div class="oph-ligne" style="justify-content:flex-end;margin-top:10px"><button class="oph-btn" data-a="ajout">Enregistrer</button></div></div>'
      + (L.length ? '<div class="oph-carte"><h3>Historique</h3><table class="oph-table"><tr><th>Date</th><th>Œil</th><th>Km</th><th>LA</th><th>Implant emmétrope</th><th>Pour la cible</th><th></th></tr>' + L.slice().reverse().map(function (x) {
        return '<tr><td>' + dFr(x.date) + '</td><td>' + esc(x.oeil ? x.oeil.toUpperCase() : '') + '</td><td>' + esc(x.km ? fr(x.km, 2) + ' D' : '') + '</td><td>' + esc(x.la ? x.la + ' mm' : '') + '</td><td>' + esc(x.p_emmetrope != null ? fr(x.p_emmetrope, 1) + ' D' : '') + '</td><td><b>' + esc(x.p_cible != null ? fr(x.p_cible, 1) + ' D' : '') + '</b></td><td><button class="oph-btn danger petit" data-sup="' + esc(x.id) + '">✕</button></td></tr>';
      }).join('') + '</table></div>' : '');
    var calc = function () {
      var km = kMoy(val(c, 'k1'), val(c, 'k2')), pe = srk2(val(c, 'consA'), km, val(c, 'la')), pc = pe == null ? null : implantCible(pe, val(c, 'cible'));
      $('ophBiomRes').innerHTML = km == null ? '<span class="oph-aide">Renseignez K1, K2, la longueur axiale et la constante A.</span>'
        : 'Kératométrie moyenne : <b>' + fr(km, 2) + ' D</b>' + (pe != null ? '<br>Implant pour l\'emmétropie : <b>' + fr(pe, 1) + ' D</b>' + (pc != null ? '<br>Implant pour la réfraction cible (' + (num(val(c, 'cible')) > 0 ? '+' : '') + fr(num(val(c, 'cible')) || 0, 2) + ' D) : <b>' + fr(pc, 1) + ' D</b>' : '') : '<br><span class="oph-aide">Longueur axiale et constante A nécessaires.</span>');
      return { km: km, pe: pe, pc: pc };
    };
    ['k1', 'k2', 'la', 'consA', 'cible'].forEach(function (k) { c.querySelector('[data-k="' + k + '"]').addEventListener('input', calc); });
    calc();
    c.querySelector('[data-a="ajout"]').onclick = function () {
      var r = calc(); if (r.pe == null) { toast('Complétez la biométrie', 'error'); return; }
      var e = { id: uid(), date: val(c, 'date'), oeil: val(c, 'oeil'), k1: val(c, 'k1'), k2: val(c, 'k2'), la: val(c, 'la'), consA: val(c, 'consA'), cible: val(c, 'cible'), km: r.km, p_emmetrope: arr(r.pe, 1), p_cible: r.pc == null ? null : arr(r.pc, 1) };
      O0.dossier.biometrie.push(e); enregistrer('Biométrie enregistrée', vueCataracte);
    };
    c.querySelectorAll('[data-sup]').forEach(function (b) { b.onclick = function () { if (!confirm('Supprimer ?')) return; O0.dossier.biometrie = O0.dossier.biometrie.filter(function (x) { return x.id !== b.dataset.sup; }); enregistrer('Supprimé', vueCataracte); }; });
  }

  // ── Gestes et injections ──
  var TYPES_GESTE = ['Injection intravitréenne (anti-VEGF)', 'Injection intravitréenne (corticoïde)', 'Laser YAG (capsulotomie)', 'Laser argon / pan-rétinien', 'Laser SLT (glaucome)', 'Ablation de corps étranger', 'Autre geste'];
  function vueGestes(c) {
    var L = O0.dossier.gestes.slice().sort(function (a, b) { return b.date.localeCompare(a.date); });
    c.innerHTML = '<div class="oph-carte"><h3>Nouveau geste</h3><div class="oph-grille">' + champ('Date', inp('date', aujourdhui(), '', 'date')) + champ('Type', sel('type', '', [''].concat(TYPES_GESTE)))
      + champ('Œil', sel('oeil', 'od', [['od', 'OD'], ['og', 'OG'], ['odg', 'Les deux']])) + champ('Produit / détail', inp('produit', '', 'ex. ranibizumab, aflibercept…')) + champ('Numéro d\'injection', inp('numero', '', 'ex. 3e IVT')) + '</div>'
      + champ('Remarque', txt('note', '', 2), true) + '<div class="oph-ligne" style="justify-content:flex-end;margin-top:10px"><button class="oph-btn" data-a="ajout">Enregistrer</button><button class="oph-btn sec" data-a="imp">🖨 Protocole</button></div></div>'
      + (L.length ? '<div class="oph-carte"><h3>Historique des gestes</h3><table class="oph-table"><tr><th>Date</th><th>Geste</th><th>Œil</th><th>Détail</th><th></th></tr>' + L.map(function (x) {
        return '<tr><td>' + dFr(x.date) + '</td><td>' + esc(x.type || '') + '</td><td>' + esc(({ od: 'OD', og: 'OG', odg: 'ODG' })[x.oeil] || '') + '</td><td>' + esc([x.produit, x.numero].filter(Boolean).join(' · ')) + '</td><td><button class="oph-btn danger petit" data-sup="' + esc(x.id) + '">✕</button></td></tr>';
      }).join('') + '</table></div>' : '');
    var lire = function () { var r = { id: uid() }; ['date', 'type', 'oeil', 'produit', 'numero', 'note'].forEach(function (k) { r[k] = val(c, k); }); return r; };
    c.querySelector('[data-a="ajout"]').onclick = function () { var r = lire(); if (!r.type) { toast('Choisissez un type de geste', 'error'); return; } O0.dossier.gestes.push(r); enregistrer('Geste enregistré', vueGestes); };
    c.querySelector('[data-a="imp"]').onclick = function () { var r = lire(); if (!r.type) { toast('Choisissez un type', 'error'); return; } imprimerGeste(r); };
    c.querySelectorAll('[data-sup]').forEach(function (b) { b.onclick = function () { if (!confirm('Supprimer ?')) return; O0.dossier.gestes = O0.dossier.gestes.filter(function (x) { return x.id !== b.dataset.sup; }); enregistrer('Supprimé', vueGestes); }; });
  }

  // ── Impression ──
  function C(k) { try { return (window.__CAB_TEXTE || function () { return ''; })(k); } catch (e) { return ''; } }
  function entete() { return '<div class="ent"><div><div class="cab">' + esc(C('drNom')) + '</div><div>' + esc(C('specialite')) + '</div><div>' + esc(C('adresseVille')) + '</div><div>' + esc(C('tels')) + '</div></div><div style="text-align:right">' + esc(C('ordreLigne')) + '<br>' + esc(C('cnamLigne')) + '</div></div>'; }
  var CSS_IMP = '@page{size:A4;margin:16mm}body{font-family:Arial,sans-serif;color:#111;font-size:13px;line-height:1.55}.ent{display:flex;justify-content:space-between;border-bottom:2px solid #0e7490;padding-bottom:10px;margin-bottom:18px}.cab{font-size:17px;font-weight:700;color:#0e7490}h1{font-size:18px;text-align:center;margin:14px 0 18px;letter-spacing:1px}p{margin:6px 0}table{width:100%;border-collapse:collapse;margin:8px 0}td,th{border:1px solid #bbb;padding:6px 8px;text-align:left}th{background:#ecfeff}.sig{margin-top:46px;text-align:right}.petit{font-size:11px;color:#555}';
  function imprimerHtml(titre, corps) {
    var doc = '<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>' + esc(titre) + '</title><style>' + CSS_IMP + '</style></head><body>' + corps + '</body></html>';
    window.__ophDernierDoc = doc;
    var f = document.createElement('iframe'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'; document.body.appendChild(f);
    f.contentDocument.open(); f.contentDocument.write(doc); f.contentDocument.close();
    setTimeout(function () { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { toast('Impression impossible : ' + e.message, 'error'); } setTimeout(function () { f.remove(); }, 2000); }, 300);
  }
  var villeDate = function () { return esc((C('adresseVille') || '').split(',').pop().trim()) + (C('adresseVille') ? ', le ' : 'Le ') + dFr(aujourdhui()); };
  function lignePatient(p) { return '<p><b>Patient :</b> ' + esc(p.name) + (p.age ? ' — ' + esc(p.age) + ' ans' : '') + '</p>'; }
  function imprimerGeste(r) {
    imprimerHtml(r.type, entete() + '<h1>' + esc(r.type.toUpperCase()) + '</h1>' + lignePatient(O0.p)
      + '<table><tr><td style="width:32%;background:#ecfeff;font-weight:700">Date</td><td>' + dFr(r.date) + '</td></tr><tr><td style="background:#ecfeff;font-weight:700">Œil</td><td>' + esc(({ od: 'Œil droit', og: 'Œil gauche', odg: 'Les deux yeux' })[r.oeil] || '') + '</td></tr>'
      + (r.produit ? '<tr><td style="background:#ecfeff;font-weight:700">Produit</td><td>' + esc(r.produit) + '</td></tr>' : '') + (r.numero ? '<tr><td style="background:#ecfeff;font-weight:700">Numéro</td><td>' + esc(r.numero) + '</td></tr>' : '') + '</table>'
      + (r.note ? '<p>' + esc(r.note) + '</p>' : '') + '<p class="petit">Geste réalisé dans les conditions d\'asepsie requises.</p><div class="sig">' + villeDate() + '<br><br>' + esc(C('drNom')) + '</div>');
  }

  // ═════════════ Scores et calculettes ═════════════
  var CALCULS = {
    equiv: { nom: 'Équivalent sphérique', desc: 'Sphère + cylindre / 2.', champs: [['sph', 'Sphère (D)'], ['cyl', 'Cylindre (D)']],
      calcule: function (v) { var r = equivSph(v.sph, v.cyl); return r == null ? null : { html: 'Équivalent sphérique : <b>' + (r > 0 ? '+' : '') + fr(r, 2) + ' D</b>' }; } },
    logmar: { nom: 'Acuité décimale → logMAR', desc: 'Conversion d\'une acuité décimale (ex. 0.5 pour 5/10) en logMAR.', champs: [['dec', 'Acuité décimale']],
      calcule: function (v) { var r = logMAR(v.dec); return r == null ? null : { html: 'logMAR : <b>' + fr(r, 2) + '</b>' }; } },
    km: { nom: 'Kératométrie moyenne', desc: 'Moyenne de K1 et K2.', champs: [['k1', 'K1 (D)'], ['k2', 'K2 (D)']],
      calcule: function (v) { var r = kMoy(v.k1, v.k2); return r == null ? null : { html: 'Kératométrie moyenne : <b>' + fr(r, 2) + ' D</b>' }; } },
    implant: { nom: 'Puissance d\'implant (SRK)', desc: 'Estimation indicative (ordre de grandeur). Le calcul définitif se fait sur le biomètre (SRK/T, Barrett, Haigis).', champs: [['A', 'Constante A'], ['K', 'Kératométrie moyenne (D)'], ['LA', 'Longueur axiale (mm)']],
      calcule: function (v) { var r = srk2(v.A, v.K, v.LA); return r == null ? null : { html: 'Implant estimé pour l\'emmétropie : <b>' + fr(r, 1) + ' D</b> <span class="oph-aide">(SRK — à confirmer au biomètre)</span>' }; } },
  };
  function ouvrirScores() {
    var p = patientCourant();
    var o = overlay('🧮 Calculettes ophtalmologiques', p ? esc(p.name) : '', [['calc', 'Calculettes']], 'calc');
    rendreCalc();
  }
  function rendreCalc() {
    var c = $('ophCorps'); if (!c) return;
    c.innerHTML = Object.keys(CALCULS).map(function (k) {
      var s = CALCULS[k];
      return '<div class="oph-carte" data-calc="' + k + '"><h3>' + esc(s.nom) + '</h3><div class="oph-aide" style="margin-bottom:10px">' + esc(s.desc) + '</div><div class="oph-grille">'
        + s.champs.map(function (ch) { return champ(ch[1], inp('c.' + ch[0], '')); }).join('') + '</div><div class="oph-res" id="ores-' + k + '" style="display:none"></div></div>';
    }).join('');
    Object.keys(CALCULS).forEach(function (k) {
      var carte = c.querySelector('[data-calc="' + k + '"]'), maj = function () { var v = {}; CALCULS[k].champs.forEach(function (ch) { v[ch[0]] = val(carte, 'c.' + ch[0]); }); var r = CALCULS[k].calcule(v); var res = $('ores-' + k); if (r) { res.innerHTML = r.html; res.style.display = 'block'; } else res.style.display = 'none'; };
      carte.querySelectorAll('[data-k]').forEach(function (el) { el.addEventListener('input', maj); });
    });
  }

  // ═════════════ Motifs et tarifs ═════════════
  var motifsPrets = false;
  async function preparerMotifs(valeur) {
    var s = $('consultMotif'); if (!s) return;
    if (!motifsPrets) {
      var l = await chargerTarifs();
      s.innerHTML = l.filter(function (t) { return String(t.libelle || '').trim(); }).map(function (t) { return '<option value="' + esc(t.libelle) + '" data-prix="' + esc(t.prix || '') + '">' + esc(t.libelle) + '</option>'; }).join('');
      if (!s.__oph) { s.__oph = true; s.addEventListener('change', function () { var o = s.options[s.selectedIndex], prix = o && o.getAttribute('data-prix'), ch = $('consultPrix'); if (prix !== null && prix !== '' && ch && num(prix) != null) { ch.value = String(num(prix)); ch.dispatchEvent(new Event('input')); } }); }
      motifsPrets = true;
    }
    if (valeur === undefined) { s.selectedIndex = 0; return; }
    if (valeur && ![].some.call(s.options, function (o) { return o.value === valeur; })) s.insertAdjacentHTML('beforeend', '<option value="' + esc(valeur) + '">' + esc(valeur) + '</option>');
    s.value = valeur || s.options[0].value;
  }
  function ouvrirTarifs() {
    var o = overlay('💶 Motifs et tarifs', 'Proposés dans la fiche de consultation', [['t', 'Motifs et tarifs']], 't');
    var c = $('ophCorps');
    chargerTarifs().then(function () {
      c.innerHTML = '<div class="oph-carte"><h3>Motifs et tarifs</h3><table class="oph-table"><tr><th>Motif</th><th style="width:140px">Tarif</th><th style="width:40px"></th></tr>'
        + tarifs.map(function (t, i) { return '<tr><td>' + inp('t.' + i + '.libelle', t.libelle) + '</td><td>' + inp('t.' + i + '.prix', t.prix, 'montant') + '</td><td><button class="oph-btn danger petit" data-sup="' + i + '">✕</button></td></tr>'; }).join('')
        + '</table><div class="oph-ligne" style="margin-top:10px"><button class="oph-btn sec" data-a="ajout">＋ Motif</button><button class="oph-btn" data-a="sauver">Enregistrer</button></div></div>';
      var lireT = function () { c.querySelectorAll('[data-k^="t."]').forEach(function (el) { var k = el.dataset.k.split('.'); tarifs[+k[1]][k[2]] = el.value; }); };
      c.querySelectorAll('[data-sup]').forEach(function (b) { b.onclick = async function () { lireT(); var t = tarifs.splice(+b.dataset.sup, 1)[0]; if (t && t.id) { try { await q(sb.from('ophta_tarifs').delete().eq('id', t.id)); } catch (e) {} } ouvrirTarifs(); }; });
      c.querySelector('[data-a="ajout"]').onclick = function () { lireT(); tarifs.push({ libelle: '', prix: '', ordre: tarifs.length }); ouvrirTarifs(); };
      c.querySelector('[data-a="sauver"]').onclick = async function () {
        lireT();
        try { for (var i = 0; i < tarifs.length; i++) { var t = tarifs[i]; if (!String(t.libelle || '').trim()) continue; var l = { libelle: t.libelle.trim(), prix: t.prix, ordre: i }; if (t.id) await q(sb.from('ophta_tarifs').update(l).eq('id', t.id)); else { var r = await q(sb.from('ophta_tarifs').insert(l).select().single()); t.id = r && r.id; } } motifsPrets = false; toast('Tarifs enregistrés'); }
        catch (e) { toast(e.message, 'error'); }
      };
    });
  }

  // ═════════════ Fiches d'éducation ophtalmologiques (français + arabe tunisien) ═════════════
  var FICHES_OPHTA = {
    oph_glaucome: {
      pathologie: 'ophta', icon: '👁', color: '#0e7490', title_fr: 'Le glaucome', title_ar: 'الماء الزرقاء (الڤلوكوم)',
      intro_fr: 'Le glaucome est une maladie du nerf optique liée souvent à une pression trop élevée dans l\'œil. Il est silencieux : le traitement protège la vue mais ne récupère pas ce qui est perdu.',
      intro_ar: 'الماء الزرقاء مرض في عصب العين، أغلب الوقت بسبب ضغط عالي في العين. ما يعطيش علامات في البداية. الدواء يحمي النظر أما ما يرجّعش اللي تلف.',
      sections: [
        { title_ar: '💧 القطرة (الكولير)', items_ar: ['استعمل القطرة كل يوم في نفس الوقت، حتى كان ما تحسش بحتة', 'بعد القطرة اغمض عينك دقيقة وأكبس على الزاوية الداخلية', 'ما تبدّلش ولا توقّف الدواء بلا استشارة الطبيب'] },
        { title_ar: '🩺 المتابعة', items_ar: ['قيس الضغط في العين بانتظام كيما قاللك الطبيب', 'أعمل الحقل البصري والـ OCT في مواعيدهم', 'كان عندك حد في العائلة عندو ڤلوكوم، قول للطبيب'] },
        { title_ar: 'ℹ️ حاجات مهمة', items_ar: ['النظر اللي تلف ما يرجعش، آما نقدرو نوقفو التدهور', 'الكشف المبكر يحمي النظر'] },
      ],
    },
    oph_cataracte: {
      pathologie: 'ophta', icon: '🔍', color: '#0891b2', title_fr: 'La cataracte', title_ar: 'الماء البيضاء (الكتاراكت)',
      intro_fr: 'La cataracte est l\'opacification du cristallin, fréquente avec l\'âge. Le seul traitement est chirurgical : on remplace le cristallin par un implant.',
      intro_ar: 'الماء البيضاء هي تعكّر عدسة العين، تجي مع الكبر. العلاج الوحيد هو العملية: نبدلو العدسة بعدسة اصطناعية (أنبلان).',
      sections: [
        { title_ar: '👁 العلامات', items_ar: ['النظر يولّي مغبّش كيما من ورا زجاج موسّخ', 'حساسية للضوء وبهر في الليل', 'الألوان تولّي باهتة'] },
        { title_ar: '🔪 العملية', items_ar: ['عملية قصيرة، أغلب الوقت بالتخدير الموضعي', 'ترجع لدارك في نفس النهار', 'استعمل القطرات كيما وصفهملك الطبيب بعد العملية', 'تجنب الغبار، الماء الوسخ، والحك في العين'] },
        { title_ar: '⚠️ شوف الطبيب كان', items_ar: ['وجيعة قوية في العين بعد العملية', 'نقص مفاجئ في النظر', 'احمرار قوي ولا إفرازات'] },
      ],
    },
    oph_dmla: {
      pathologie: 'ophta', icon: '🎯', color: '#7c3aed', title_fr: 'La DMLA', title_ar: 'تلف الشبكية مع الكبر (DMLA)',
      intro_fr: 'La DMLA touche le centre de la rétine (la macula) et la vision centrale. La forme humide se traite par injections ; un dépistage précoce est essentiel.',
      intro_ar: 'الـ DMLA تمسّ وسط الشبكية (الماكولا) والنظر المركزي. النوع الرطب يتعالج بالحقن. الكشف المبكر مهم برشة.',
      sections: [
        { title_ar: '🔎 راقب روحك', items_ar: ['استعمل شبكة أمسلر: كان الخطوط تبان معوّجة ولا فما بقعة في الوسط، شوف الطبيب دغري', 'كل عين وحدها (غطّي الثانية)'] },
        { title_ar: '💉 العلاج', items_ar: ['النوع الرطب يتعالج بحقن في العين (anti-VEGF)، أغلب الوقت كل شهر في البداية', 'النوع الجاف: مكمّلات وراقبة منتظمة'] },
        { title_ar: '🥗 نصائح', items_ar: ['بطّل الدخان (عامل خطر كبير)', 'كلي خضرة خضراء وحوت', 'احمي عينيك من الشمس'] },
      ],
    },
    oph_rd: {
      pathologie: 'ophta', icon: '🩸', color: '#dc2626', title_fr: 'La rétinopathie diabétique', title_ar: 'تلف الشبكية من السكري',
      intro_fr: 'Le diabète peut abîmer la rétine sans symptôme au début. Un bon équilibre du diabète et un fond d\'œil régulier protègent la vue.',
      intro_ar: 'السكري ينجم يتلف الشبكية بلا علامات في البداية. التوازن المليح للسكري وفحص قعر العين بانتظام يحميو النظر.',
      sections: [
        { title_ar: '🩺 المتابعة', items_ar: ['أعمل فحص قعر العين مرة في العام على الأقل', 'توازن السكري (HbA1c) والضغط مهم برشة', 'كان حامل وعندك سكري: الفحص أكثر'] },
        { title_ar: '💉 العلاج كان يلزم', items_ar: ['الليزر يوقف تطور المرض', 'الحقن في العين للوذمة في الماكولا', 'كل ما الكشف بكري، كل ما النتيجة أحسن'] },
        { title_ar: '⚠️ شوف الطبيب دغري كان', items_ar: ['نقص مفاجئ في النظر', 'بقع سوداء ولا خيوط تعوم في النظر', 'ستار ولا ظل في جزء من النظر'] },
      ],
    },
    oph_secheresse: {
      pathologie: 'ophta', icon: '💧', color: '#0d9488', title_fr: 'La sécheresse oculaire', title_ar: 'جفاف العين',
      intro_fr: 'La sécheresse oculaire est fréquente et gênante mais se soulage bien avec des larmes artificielles et quelques habitudes.',
      intro_ar: 'جفاف العين شيء شائع ومزعج آما يتحسّن بالدموع الاصطناعية وبعض العادات.',
      sections: [
        { title_ar: '💧 العلاج', items_ar: ['استعمل الدموع الاصطناعية قد ما تحتاج (بلا مواد حافظة كان برشة)', 'كمادات دافية على الجفون في الصباح', 'ما تفركش عينيك'] },
        { title_ar: '💻 عادات', items_ar: ['كل 20 دقيقة قدام الشاشة، ريّح عينيك 20 ثانية وشوف للبعيد', 'رمّش بانتظام قدام الكمبيوتر والتليفون', 'تجنب التيار المباشر للكليماتيزور والمروحة', 'اشرب ماء بكثرة'] },
      ],
    },
    oph_conjonctivite: {
      pathologie: 'ophta', icon: '🔴', color: '#ea580c', title_fr: 'La conjonctivite', title_ar: 'التهاب الملتحمة (العين الحمراء)',
      intro_fr: 'La conjonctivite rend l\'œil rouge et collant. Souvent bénigne, elle guérit vite avec de l\'hygiène et, si besoin, un collyre.',
      intro_ar: 'التهاب الملتحمة يخلي العين حمراء ولازقة. أغلب الوقت بسيط ويبرا بسرعة بالنظافة، وكان يلزم بقطرة.',
      sections: [
        { title_ar: '🧼 النظافة', items_ar: ['اغسل يديك بكثرة', 'نظّف العين بمصل فيزيولوجي من الداخل للخارج', 'كل عين بقطنة وحدها', 'ما تشاركش الفوطة ولا المخدة'] },
        { title_ar: '💧 العلاج', items_ar: ['القطرة كيما وصفهالك الطبيب', 'كان تلبس عدسات: نحّيها حتى يبرا', 'العدوى تعدّي: تجنب الحك والملامسة'] },
        { title_ar: '⚠️ شوف الطبيب كان', items_ar: ['وجيعة قوية ولا نقص في النظر', 'حساسية كبيرة للضوء', 'ما تحسّنش بعد يومين-ثلاثة'] },
      ],
    },
    oph_collyres: {
      pathologie: 'ophta', icon: '💊', color: '#0e7490', title_fr: 'Bien utiliser ses collyres', title_ar: 'كيفاش تستعمل القطرة بالباهي',
      intro_fr: 'Une bonne technique rend les collyres plus efficaces et réduit les effets secondaires.',
      intro_ar: 'الطريقة المليحة تخلي القطرة أنجع وتنقّص الأعراض الجانبية.',
      sections: [
        { title_ar: '👁 الطريقة', items_ar: ['اغسل يديك', 'رجّع راسك للور وشدّ الجفن السفلي', 'حط قطرة وحدة في الكيس اللي يتكوّن، بلا ما تلمس العين بفم القنينة', 'اغمض عينك دقيقة وأكبس على الزاوية الداخلية'] },
        { title_ar: '⏱️ كان عندك أكثر من قطرة', items_ar: ['استنى 5 دقائق بين كل قطرة وقطرة', 'الپوماد في الآخر', 'احترم الأوقات اللي قاللك عليهم الطبيب'] },
        { title_ar: 'ℹ️ حاجات مهمة', items_ar: ['كان تلبس عدسات، نحّيها قبل وأرجعها بعد 15 دقيقة', 'احترم تاريخ الصلوحية بعد الفتح', 'ما تشاركش قطرتك مع حد آخر'] },
      ],
    },
  };
  function fichesOphta() { try { if (typeof EDUC_FICHES === 'object' && EDUC_FICHES) { Object.keys(FICHES_OPHTA).forEach(function (k) { EDUC_FICHES[k] = FICHES_OPHTA[k]; }); return true; } } catch (e) {} return false; }
  if (typeof window.ouvrirFichesEducation === 'function') {
    var educAvant = window.ouvrirFichesEducation;
    window.ouvrirFichesEducation = function () {
      if (!fichesOphta()) return educAvant.apply(this, arguments);
      var sauve = {};
      try { Object.keys(EDUC_FICHES).forEach(function (k) { if (!FICHES_OPHTA[k]) { sauve[k] = EDUC_FICHES[k]; delete EDUC_FICHES[k]; } }); } catch (e) {}
      try { return educAvant.apply(this, arguments); }
      finally { try { Object.keys(sauve).forEach(function (k) { EDUC_FICHES[k] = sauve[k]; }); } catch (e) {} }
    };
  }

  // ═════════════ Boutons dans la fiche + masquage ═════════════
  function ajouterBouton() {
    var ord = document.querySelector('button[onclick="ouvrirOrdonnanceConsult()"]');
    if (!ord || $('btnDossierOphta')) return !!ord;
    var b = document.createElement('button'); b.id = 'btnDossierOphta'; b.className = 'btn-primary'; b.type = 'button';
    b.style.cssText = 'background:linear-gradient(135deg,#0e7490,#06b6d4);box-shadow:0 3px 10px rgba(14,116,144,.3)';
    b.innerHTML = '👁 Dossier ophtalmo'; b.onclick = function () { ouvrirDossier(); };
    ord.parentNode.insertBefore(b, ord); return true;
  }
  function appliquer() { installerExamen(); ajouterBouton(); }
  if (!installerExamen()) { var essais = 0, it = setInterval(function () { if (installerExamen() || ++essais > 40) clearInterval(it); }, 400); }
  ajouterBouton();
  if (!$('btnDossierOphta')) { var e2 = 0, it2 = setInterval(function () { if (ajouterBouton() || ++e2 > 40) clearInterval(it2); }, 500); }
  if (typeof window.ouvrirConsultation === 'function') {
    var ouvrirAvant = window.ouvrirConsultation;
    window.ouvrirConsultation = function () { var r = ouvrirAvant.apply(this, arguments); try { appliquer(); ecrireExamen({}); preparerMotifs(); } catch (e) { console.error(e); } return r; };
  }
  if (typeof window.chargerConsultation === 'function') {
    var chargerAvant = window.chargerConsultation;
    window.chargerConsultation = function (cIdx) {
      var r = chargerAvant.apply(this, arguments);
      try { appliquer(); var p = patientCourant(), c = p && p.consultations && p.consultations[cIdx]; ecrireExamen(c && c.examChecks && c.examChecks._ophta); preparerMotifs(c ? (c.motif || 'Consultation') : undefined); } catch (e) { console.error(e); }
      return r;
    };
  }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && $('ophOverlay')) fermer(); });

  window.ouvrirDossierOphta = ouvrirDossier;
  window.ouvrirCalculettesOphta = ouvrirScores;
  window.ouvrirTarifsOphta = ouvrirTarifs;
  window.__ophta = { equivSph: equivSph, logMAR: logMAR, kMoy: kMoy, srk2: srk2, implantCible: implantCible, alertePio: alertePio };
})();
