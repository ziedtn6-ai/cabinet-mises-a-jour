/* ═══════════════════════════════════════════════════════════════════
 *  Cabinet dentaire
 *  Schéma dentaire (numérotation FDI), plans de traitement, devis,
 *  paiements et acomptes, catalogue d'actes et relevé d'actes CNAM.
 *  Chargé seulement si le profil du cabinet est « Cabinet dentaire ».
 *  Données : tables dent_dents (schéma, une ligne par patient), dent_plans,
 *  dent_paiements, dent_actes (catalogue) — dans la base chiffrée du cabinet.
 * ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if ((window.__CABINET_ROLE__ || 'medecin') !== 'medecin') return;
  var P = window.__CAB_PROFIL__ || {};

  var num = function (v) { var n = parseFloat(String(v == null ? '' : v).replace(/\s/g, '').replace(',', '.')); return isFinite(n) ? n : 0; };
  var mt = function (n) { return num(n).toFixed(3).replace('.', ','); };
  var dFr = function (iso) { if (!iso) return ''; var p = String(iso).slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : iso; };
  var pad2 = function (n) { return (n < 10 ? '0' : '') + n; };
  var isoJour = function (d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); };

  // ── Montant en toutes lettres (dinars et millimes) ──
  var U = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize', 'dix-sept', 'dix-huit', 'dix-neuf'];
  var DIZ = ['', '', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante', 'soixante', 'quatre-vingt', 'quatre-vingt'];
  function moins100(n) {
    if (n < 20) return U[n];
    var d = Math.floor(n / 10), u = n % 10;
    if (d === 7 || d === 9) return DIZ[d] + (d === 7 && u === 1 ? '-et-' : '-') + U[10 + u];
    if (u === 0) return DIZ[d] + (d === 8 ? 's' : '');
    return DIZ[d] + (u === 1 && d !== 8 ? '-et-' : '-') + U[u];
  }
  function moins1000(n) {
    var c = Math.floor(n / 100), r = n % 100, s = '';
    if (c) s = (c > 1 ? U[c] + ' cent' + (r === 0 ? 's' : '') : 'cent');
    if (r) s += (s ? ' ' : '') + moins100(r);
    return s;
  }
  function enLettres(n) {
    n = Math.floor(n);
    if (n === 0) return 'zéro';
    var parts = [];
    var mil = Math.floor(n / 1000000), mille = Math.floor((n % 1000000) / 1000), reste = n % 1000;
    if (mil) parts.push(moins1000(mil) + ' million' + (mil > 1 ? 's' : ''));
    if (mille) parts.push(mille === 1 ? 'mille' : moins1000(mille).replace(/cents$/, 'cent') + ' mille');
    if (reste) parts.push(moins1000(reste));
    return parts.join(' ');
  }
  function montantEnLettres(v) {
    var tot = Math.round(num(v) * 1000), dinars = Math.floor(tot / 1000), millimes = tot % 1000;
    var s = enLettres(dinars) + (dinars >= 1000000 && dinars % 1000000 === 0 ? ' de' : '') + ' dinar' + (dinars > 1 ? 's' : '');
    if (millimes) s += ' et ' + enLettres(millimes) + ' millime' + (millimes > 1 ? 's' : '');
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  var esc = function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
  var $ = function (id) { return document.getElementById(id); };
  var aujourdhui = function () { return isoJour(new Date()); };
  var toast = function (m, t) { try { if (typeof showToast === 'function') return showToast(m, t || 'success'); } catch (e) {} };
  var uid = function () { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); };
  async function q(prom) { var r = await prom; if (r && r.error) throw new Error(r.error.message || String(r.error)); return r ? r.data : null; }
  function patientsListe() { try { return typeof patients !== 'undefined' ? patients : (window.patients || []); } catch (e) { return []; } }
  function patientCourant() {
    try { if (typeof currentPatientIdx === 'number' && currentPatientIdx !== null) return patientsListe()[currentPatientIdx] || null; } catch (e) {}
    return null;
  }

  // ═════════════ Numérotation FDI et états ═════════════
  var ADULTE = { haut: [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28], bas: [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38] };
  var LAIT = { haut: [55, 54, 53, 52, 51, 61, 62, 63, 64, 65], bas: [85, 84, 83, 82, 81, 71, 72, 73, 74, 75] };
  var OUTILS = [
    { k: 'carie', nom: 'Carie', type: 'face', c: '#e11d48' },
    { k: 'obturation', nom: 'Obturation', type: 'face', c: '#2563eb' },
    { k: 'couronne', nom: 'Couronne', type: 'dent', c: '#c99a16' },
    { k: 'canal', nom: 'Traitement canalaire', type: 'dent', c: '#7c3aed' },
    { k: 'implant', nom: 'Implant', type: 'dent', c: '#0f766e' },
    { k: 'extraire', nom: 'À extraire', type: 'dent', c: '#dc2626' },
    { k: 'absente', nom: 'Absente', type: 'dent', c: '#64748b' },
    { k: 'fracture', nom: 'Fracture', type: 'dent', c: '#be123c' },
    { k: 'apicale', nom: 'Lésion apicale', type: 'dent', c: '#ea580c' },
    { k: 'bridge', nom: 'Bridge', type: 'dent', c: '#0891b2' },
    { k: 'gomme', nom: 'Effacer', type: 'gomme', c: '#94a3b8' },
    { k: 'choisir', nom: 'Choisir des dents', type: 'choix', c: '#16205a' },
  ];
  var COULEUR = {}; OUTILS.forEach(function (o) { COULEUR[o.k] = o.c; });
  var NOM_FACE = { O: 'occlusale', M: 'mésiale', D: 'distale', V: 'vestibulaire', L: 'linguale/palatine' };
  // Faces dessinées : haut / bas / gauche / droite selon la position de la dent dans la bouche
  function facesDe(n) {
    var q = Math.floor(n / 10), haut = (q === 1 || q === 2 || q === 5 || q === 6);
    var droiteDuPatient = (q === 1 || q === 4 || q === 5 || q === 8);   // affichée à gauche de l'écran
    return { haut: haut ? 'V' : 'L', bas: haut ? 'L' : 'V', gauche: droiteDuPatient ? 'D' : 'M', droite: droiteDuPatient ? 'M' : 'D' };
  }

  // ═════════════ Catalogue d'actes (modifiable dans « Actes et tarifs dentaires ») ═════════════
  var CATALOGUE_DEFAUT = [
    ['Consultation', 'Consultation et examen bucco-dentaire'], ['Consultation', 'Consultation d\'urgence'],
    ['Radiologie', 'Radiographie rétro-alvéolaire'], ['Radiologie', 'Radiographie panoramique'],
    ['Prévention et parodontie', 'Détartrage et polissage'], ['Prévention et parodontie', 'Surfaçage radiculaire (par quadrant)'], ['Prévention et parodontie', 'Scellement de sillons'],
    ['Soins conservateurs', 'Obturation composite 1 face'], ['Soins conservateurs', 'Obturation composite 2 faces'], ['Soins conservateurs', 'Obturation composite 3 faces'], ['Soins conservateurs', 'Obturation amalgame'],
    ['Endodontie', 'Traitement canalaire monoradiculée'], ['Endodontie', 'Traitement canalaire biradiculée'], ['Endodontie', 'Traitement canalaire pluriradiculée'], ['Endodontie', 'Retraitement canalaire'], ['Endodontie', 'Pulpotomie (dent de lait)'],
    ['Chirurgie', 'Extraction simple'], ['Chirurgie', 'Extraction de dent de sagesse'], ['Chirurgie', 'Extraction chirurgicale'],
    ['Prothèse', 'Couronne céramo-métallique'], ['Prothèse', 'Couronne zircone'], ['Prothèse', 'Inlay-core'], ['Prothèse', 'Élément de bridge'], ['Prothèse', 'Prothèse amovible partielle'], ['Prothèse', 'Prothèse complète (par arcade)'],
    ['Implantologie', 'Pose d\'implant'], ['Implantologie', 'Pilier et couronne sur implant'],
    ['Orthodontie', 'Traitement orthodontique (par semestre)'],
    ['Esthétique', 'Blanchiment'], ['Esthétique', 'Facette céramique'],
  ];
  // Effet d'un acte réalisé sur le schéma (repéré par son libellé)
  function effetSurSchema(libelle) {
    var l = String(libelle || '').toLowerCase();
    if (/extraction/.test(l)) return { f: 'absente' };
    if (/implant/.test(l) && /pose/.test(l)) return { f: 'implant' };
    if (/couronne/.test(l)) return { f: 'couronne' };
    if (/canalaire|pulpotomie/.test(l)) return { f: 'canal' };
    if (/obturation/.test(l)) return { faceSoin: true };
    return null;
  }
  var catalogue = null;
  async function chargerCatalogue() {
    if (catalogue) return catalogue;
    var rows = await q(sb.from('dent_actes').select('*').order('ordre'));
    if (!rows || !rows.length) {
      var seed = CATALOGUE_DEFAUT.map(function (x, i) { return { categorie: x[0], libelle: x[1], code: '', cotation: '', prix: '', ordre: i }; });
      rows = await q(sb.from('dent_actes').insert(seed).select());
    }
    catalogue = (rows || []).sort(function (a, b) { return (a.ordre || 0) - (b.ordre || 0); });
    return catalogue;
  }

  // ═════════════ Styles (thème clair) ═════════════
  var CSS = '\
#dtOverlay{position:fixed;inset:0;z-index:2147483000;background:rgba(15,23,42,.45);display:flex;align-items:stretch;justify-content:center;padding:18px;font-family:inherit}\
#dtOverlay .dz-boite{background:#f8fafc;border-radius:18px;width:min(1380px,100%);display:flex;flex-direction:column;overflow:hidden;box-shadow:0 30px 80px rgba(0,0,0,.25)}\
.dz-tete{display:flex;align-items:center;gap:14px;padding:14px 22px;background:#fff;border-bottom:1px solid #e2e8f0}\
.dz-tete h2{font-size:19px;color:#16205a;margin:0}.dz-tete .dz-pat{color:#475569;font-size:13.5px}\
.dz-onglets{display:flex;gap:6px;margin-left:24px}.dz-onglet{border:0;background:#eef2f7;color:#334155;padding:8px 16px;border-radius:20px;font:600 13px inherit;cursor:pointer}\
.dz-onglet.on{background:#16205a;color:#fff}\
.dz-fermer{margin-left:auto;border:0;background:#eef2f7;width:36px;height:36px;border-radius:50%;font-size:18px;cursor:pointer;color:#334155}\
.dz-corps{flex:1;overflow:auto;padding:18px 22px}\
.dz-carte{background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:16px 18px;margin-bottom:16px}\
.dz-carte h3{margin:0 0 10px;font-size:14px;color:#16205a;text-transform:uppercase;letter-spacing:.6px}\
.dz-outils{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px}\
.dz-outil{display:flex;align-items:center;gap:7px;border:1.5px solid #e2e8f0;background:#fff;padding:7px 12px;border-radius:10px;font:600 12.5px inherit;color:#334155;cursor:pointer}\
.dz-outil i{width:12px;height:12px;border-radius:3px;display:inline-block}\
.dz-outil.on{border-color:#16205a;box-shadow:0 0 0 2px rgba(22,32,90,.15);background:#f1f5ff}\
.dz-cadre{background:#f5f8fb;border:1.5px solid #dce5ec;border-radius:18px;padding:14px 10px 6px}\
.dz-schema{width:100%;display:block;user-select:none}\
.dz-schema .face{cursor:pointer}.dz-schema .face.vide:hover{fill:#bfdbfe;fill-opacity:.75}.dz-schema .face:hover{stroke:#16205a;stroke-width:2.4}\
.dz-schema .num{cursor:pointer}.dz-schema .num:hover{fill:#2563eb}\
.dz-btn{border:0;background:#16205a;color:#fff;padding:9px 16px;border-radius:10px;font:600 13px inherit;cursor:pointer}\
.dz-btn.sec{background:#eef2f7;color:#16205a}.dz-btn.vert{background:#0f766e}.dz-btn:disabled{opacity:.5;cursor:default}\
.dz-table{width:100%;border-collapse:collapse;font-size:13px}\
.dz-table th{text-align:left;font-size:11px;text-transform:uppercase;letter-spacing:.5px;color:#64748b;padding:7px 8px;border-bottom:1.5px solid #e2e8f0;background:#f8fafc}\
.dz-table td{padding:6px 8px;border-bottom:1px solid #f1f5f9;vertical-align:middle}\
.dz-table input,.dz-table select,.dz-in{border:1px solid #cbd5e1;border-radius:7px;padding:6px 8px;font:inherit;font-size:13px;background:#fff;color:#0f172a}\
.dz-table tr.fait td{background:#f0fdf4}\
.dz-tot{display:flex;gap:26px;justify-content:flex-end;align-items:baseline;margin-top:12px;font-size:14px;color:#334155}\
.dz-tot b{font-size:19px;color:#16205a}\
.dz-badge{display:inline-block;padding:3px 10px;border-radius:12px;font-size:11.5px;font-weight:700}\
.dz-ligne{display:flex;gap:10px;align-items:center;flex-wrap:wrap}\
.dz-aide{font-size:12.5px;color:#64748b}\
.dz-resume{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-bottom:16px}\
.dz-resume div{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:12px 14px}\
.dz-resume small{display:block;color:#64748b;font-size:11.5px;text-transform:uppercase;letter-spacing:.5px}\
.dz-resume b{font-size:20px;color:#16205a}\
.dz-legende{display:flex;flex-wrap:wrap;gap:14px;font-size:12px;color:#475569;margin-top:8px}\
.dz-legende span{display:flex;align-items:center;gap:6px}.dz-legende i{width:11px;height:11px;border-radius:3px;display:inline-block}\
';
  /* Cabinet dentaire : pas de panneau de rappels de dépistage de médecine générale */
  (function () { var st = document.createElement('style'); st.textContent = '#panneauReco{display:none!important}'; document.head.appendChild(st); })();
  function injecterCss() { if ($('dtCss')) return; var st = document.createElement('style'); st.id = 'dtCss'; st.textContent = CSS + CSS_SCHEMA; document.head.appendChild(st); }

  // ═════════════ Dossier dentaire d'un patient ═════════════
  var D = null;   // { p, ligneDents, dents, lait, plans, paiements, plan (courant), outil, choix:Set, onglet }
  async function ouvrirDossier(p) {
    p = p || patientCourant();
    if (!p) { toast('Ouvrez d\'abord la fiche d\'un patient.', 'warning'); return; }
    injecterCss();
    fermer(true);
    var inl = $('dtInline'); if (inl) inl.innerHTML = '<div class="dz-aide" style="padding:10px">Odontogramme ouvert dans le dossier dentaire…</div>';
    D = { p: p, dents: {}, denture: 'permanente', plans: [], paiements: [], plan: null, outil: 'carie', choix: new Set(), onglet: 'schema', historique: [], dentActive: null };
    var o = document.createElement('div'); o.id = 'dtOverlay';
    o.innerHTML = '<div class="dz-boite"><div class="dz-tete"><div><h2>🦷 Dossier dentaire</h2><div class="dz-pat">' + esc(p.name) + (p.age ? ' · ' + esc(p.age) + ' ans' : '') + (p.phone ? ' · ' + esc(p.phone) : '') + '</div></div>'
      + '<div class="dz-onglets"><button class="dz-onglet" data-o="schema">Schéma dentaire</button><button class="dz-onglet" data-o="plan">Plan de traitement et devis</button><button class="dz-onglet" data-o="paie">Paiements</button></div>'
      + '<button class="dz-fermer" title="Fermer">✕</button></div><div class="dz-corps" id="dtCorps"><div class="dz-aide">Chargement…</div></div></div>';
    document.body.appendChild(o);
    o.querySelector('.dz-fermer').onclick = function () { fermer(); };
    o.addEventListener('mousedown', function (e) { if (e.target === o) fermer(); });
    o.querySelectorAll('.dz-onglet').forEach(function (b) { b.onclick = function () { D.onglet = b.dataset.o; rendre(); }; });
    try {
      var r = await Promise.all([
        q(sb.from('dent_dents').select('*').eq('patient_id', p.id)),
        q(sb.from('dent_plans').select('*').eq('patient_id', p.id).order('created_at')),
        q(sb.from('dent_paiements').select('*').eq('patient_id', p.id).order('date_iso')),
        chargerCatalogue(),
      ]);
      D.ligneDents = (r[0] || [])[0] || null;
      D.dents = (D.ligneDents && D.ligneDents.dents) || {};
      var age = Number(p.age) || 0, L0 = D.ligneDents || {};
      D.denture = DISPOSITIONS[L0.denture] ? L0.denture : L0.lait ? 'mixte' : (age && age < 6) ? 'temporaire' : (age && age < 12) ? 'mixte' : 'permanente';
      D.plans = (r[1] || []).map(normPlan);
      D.paiements = r[2] || [];
      D.plan = D.plans.filter(function (x) { return x.statut !== 'refuse'; }).slice(-1)[0] || D.plans.slice(-1)[0] || null;
      rendre();
    } catch (e) { $('dtCorps').innerHTML = '<div class="dz-carte" style="color:#b91c1c">Erreur de chargement : ' + esc(e.message) + '</div>'; }
  }
  function fermer(sansRemonter) {
    var o = $('dtOverlay'); if (!o) return; o.remove();
    // Fiche de consultation encore ouverte : l'odontogramme de la fiche est rechargé (modifications du dossier)
    if (!sansRemonter && $('dtInline') && typeof window.__dentMonterFiche === 'function') setTimeout(window.__dentMonterFiche, 0);
  }
  function normPlan(pl) { pl.actes = Array.isArray(pl.actes) ? pl.actes : []; pl.remise = pl.remise || ''; pl.statut = pl.statut || 'propose'; return pl; }

  function rendre() {
    var c = corps(); if (!c) return;
    document.querySelectorAll('#dtOverlay .dz-onglet').forEach(function (b) { b.classList.toggle('on', b.dataset.o === D.onglet); });
    if (D.onglet === 'schema') c.innerHTML = vueSchema();
    else if (D.onglet === 'plan') c.innerHTML = vuePlan();
    else c.innerHTML = vuePaiements();
    brancher();
  }

  // ── Résumé financier ──
  function totalPlan(pl) { var t = pl.actes.reduce(function (s, a) { return s + num(a.prix); }, 0); return { brut: t, net: Math.max(0, t - num(pl.remise)), fait: pl.actes.filter(function (a) { return a.fait; }).reduce(function (s, a) { return s + num(a.prix); }, 0) }; }
  function resume() {
    var engage = 0, realise = 0;
    D.plans.forEach(function (pl) { if (pl.statut === 'refuse') return; var t = totalPlan(pl); realise += t.fait; if (pl.statut !== 'propose') engage += t.net; });
    var paye = D.paiements.reduce(function (s, x) { return s + num(x.montant); }, 0);
    return { engage: engage, realise: realise, paye: paye, reste: Math.max(0, Math.max(engage, realise) - paye) };
  }
  function blocResume() {
    var r = resume();
    return '<div class="dz-resume"><div><small>Plans acceptés</small><b>' + mt(r.engage) + '</b></div><div><small>Soins réalisés</small><b>' + mt(r.realise) + '</b></div>'
      + '<div><small>Payé</small><b style="color:#0f766e">' + mt(r.paye) + '</b></div><div><small>Reste dû</small><b style="color:' + (r.reste > 0 ? '#b91c1c' : '#0f766e') + '">' + mt(r.reste) + '</b></div></div>';
  }

  // ═════════════ Vue : schéma dentaire (odontogramme FDI) ═════════════
  //  Dessin repris de l'odontogramme fourni : contour lobé, dégradé, ombre, centre = face occlusale.
  //  L'anneau autour du centre est partagé en 4 faces (vestibulaire, linguale, mésiale, distale).
  var NOM_POS = { 1: 'incisive centrale', 2: 'incisive latérale', 3: 'canine', 4: 'première prémolaire', 5: 'deuxième prémolaire', 6: 'première molaire', 7: 'deuxième molaire', 8: 'troisième molaire (dent de sagesse)' };
  var NOM_POS_LAIT = { 1: 'incisive centrale', 2: 'incisive latérale', 3: 'canine', 4: 'première molaire', 5: 'deuxième molaire' };
  var NOM_QUAD = { 1: 'supérieure droite', 2: 'supérieure gauche', 3: 'inférieure gauche', 4: 'inférieure droite' };
  function nomDent(n) {
    n = Number(n); var q = Math.floor(n / 10), p = n % 10, lait = q >= 5;
    var nom = (lait ? NOM_POS_LAIT : NOM_POS)[p] || 'dent';
    return n + ' — ' + nom.charAt(0).toUpperCase() + nom.slice(1) + ' ' + NOM_QUAD[lait ? q - 4 : q] + (lait ? ' (dent de lait)' : '');
  }
  // Demi-largeur et rayon du centre par position (mêmes proportions que l'odontogramme de référence)
  var DIM = { 1: [24.1, 11.2], 2: [22.4, 10.4], 3: [23.2, 10.8], 4: [24.5, 11.4], 5: [25.8, 12], 6: [27.5, 12.8], 7: [29.2, 13.6], 8: [30.1, 14] };
  function cheminDent(cx, cy, a, k) {   // k > 0 : lobes vers le haut (maxillaire) ; k < 0 : vers le bas (mandibule)
    var P = function (x, y) { return (cx + x * a).toFixed(1) + ' ' + (cy + y * k).toFixed(1); };
    return 'M' + P(-1, 13.4) + ' C' + P(-1.349, -13.4) + ', ' + P(-0.93, -41.4) + ', ' + P(-0.465, -38.1)
      + ' C' + P(-0.186, -58.2) + ', ' + P(0.186, -58.2) + ', ' + P(0.465, -38.1)
      + ' C' + P(1, -42.6) + ', ' + P(1.349, -13.4) + ', ' + P(1, 13.4)
      + ' C' + P(0.837, 44.8) + ', ' + P(0.419, 53.8) + ', ' + P(0, 48.2)
      + ' C' + P(-0.419, 53.8) + ', ' + P(-0.837, 44.8) + ', ' + P(-1, 13.4) + ' Z';
  }
  function etatDent(n) { var t = D.dents[n] || {}; return { f: t.f || {}, faces: t.faces || {}, note: t.note || '' }; }
  function resumeDent(n) {
    var e = etatDent(n), l = [];
    OUTILS.forEach(function (o) { if (o.type === 'dent' && e.f[o.k]) l.push(o.nom.toLowerCase()); });
    Object.keys(e.faces).forEach(function (k) { l.push(e.faces[k] + ' ' + NOM_FACE[k]); });
    if (e.note) l.push('note : ' + e.note);
    return l.length ? ' — ' + l.join(', ') : '';
  }
  function svgDent(n, cx, cy, sc, haut, opt) {
    var p = n % 10, lait = n >= 50, pp = lait ? { 1: 1, 2: 2, 3: 3, 4: 6, 5: 7 }[p] : p, molaire = pp >= 6;
    var a = DIM[pp][0] * sc, rx = DIM[pp][1] * sc, ry = (molaire ? 14.56 : 13.65) * sc, kv = (molaire ? 1 : 0.938) * sc, k = haut ? kv : -kv;
    var d = cheminDent(cx, cy, a, k), e = etatDent(n), F = facesDe(n), Fl = e.f, id = 'dzc' + (opt.prefixe || '') + n;
    var choisie = D.choix.has(String(n)), active = String(D.dentActive) === String(n);
    var pontique = Fl.absente && Fl.bridge, efface = Fl.absente && !Fl.bridge && !Fl.implant;
    var s = '<g class="dent" data-dent="' + n + '"' + (efface ? ' opacity=".3"' : '') + '><title>' + esc(nomDent(n) + resumeDent(n)) + '</title>';
    s += '<clipPath id="' + id + '"><path d="' + d + '"/></clipPath>';
    if (Fl.apicale) s += '<path d="' + d + '" fill="' + COULEUR.apicale + '" fill-opacity=".18" stroke="' + COULEUR.apicale + '" stroke-opacity=".45" stroke-width="12" stroke-linejoin="round" pointer-events="none"/>';
    s += '<path d="' + d + '" fill="' + (Fl.couronne ? 'url(#dzOr)' : pontique ? '#e0f2fe' : 'url(#dzEmail)') + '" filter="url(#dzOmbre)"/>';
    // Secteurs du centre vers les « angles » de la dent ; leur milieu reste dans la dent (clic fiable)
    var Rx = a * 1.4, Ry = 62 * kv, pts = {
      haut: [cx, cy, cx - Rx, cy - Ry, cx + Rx, cy - Ry], droite: [cx, cy, cx + Rx, cy - Ry, cx + Rx, cy + Ry],
      bas: [cx, cy, cx + Rx, cy + Ry, cx - Rx, cy + Ry], gauche: [cx, cy, cx - Rx, cy + Ry, cx - Rx, cy - Ry] };
    Object.keys(pts).forEach(function (cote) {
      var face = F[cote], etat = e.faces[face];
      s += '<polygon class="face' + (etat ? '' : ' vide') + '" data-d="' + n + '" data-f="' + face + '" clip-path="url(#' + id + ')" points="' + pts[cote].map(function (v) { return v.toFixed(1); }).join(' ') + '" fill="' + (etat ? COULEUR[etat] : '#ffffff') + '" fill-opacity="' + (etat ? 0.8 : 0) + '"><title>' + esc(nomDent(n)) + ' — face ' + NOM_FACE[face] + (etat ? ' : ' + etat : '') + '</title></polygon>';
    });
    var trait = active ? '#eab308' : choisie ? '#2563eb' : Fl.couronne ? COULEUR.couronne : Fl.bridge ? COULEUR.bridge : Fl.implant ? COULEUR.implant : '#6f8799';
    s += '<path d="' + d + '" fill="none" stroke="' + trait + '" stroke-width="' + (active || choisie || Fl.couronne || Fl.bridge ? 3.6 : 2.4) + '"' + (efface || Fl.implant ? ' stroke-dasharray="6 4"' : '') + ' pointer-events="none"/>';
    var etatO = e.faces.O;
    s += '<ellipse class="face' + (etatO ? '' : ' vide') + ' centre" data-d="' + n + '" data-f="O" cx="' + cx + '" cy="' + cy + '" rx="' + rx.toFixed(1) + '" ry="' + ry.toFixed(1) + '" fill="' + (etatO ? COULEUR[etatO] : '#f9fbfd') + '"' + (etatO ? ' fill-opacity=".85"' : '') + '><title>' + esc(nomDent(n)) + ' — face occlusale' + (etatO ? ' : ' + etatO : '') + '</title></ellipse>';
    // États de la dent entière (dessins sans clic)
    var pe = ' pointer-events="none"';
    if (Fl.canal) s += '<circle cx="' + cx + '" cy="' + cy + '" r="' + (5 * sc).toFixed(1) + '" fill="' + COULEUR.canal + '"' + pe + '/><circle cx="' + cx + '" cy="' + cy + '" r="' + (rx * 0.75).toFixed(1) + '" fill="none" stroke="' + COULEUR.canal + '" stroke-width="2"' + pe + '/>';
    if (Fl.implant) {
      var hi = ry * 1.25, li = 5 * sc;
      s += '<rect x="' + (cx - li) + '" y="' + (cy - hi) + '" width="' + 2 * li + '" height="' + 2 * hi + '" rx="2" fill="' + COULEUR.implant + '"' + pe + '/>';
      for (var j = -hi + 4; j < hi - 2; j += 5) s += '<line x1="' + (cx - li - 3) + '" y1="' + (cy + j) + '" x2="' + (cx + li + 3) + '" y2="' + (cy + j + 2.5) + '" stroke="' + COULEUR.implant + '" stroke-width="1.6"' + pe + '/>';
    }
    if (Fl.fracture) s += '<path d="M' + (cx - a * 0.9) + ' ' + (cy - 22 * k) + ' L' + (cx - a * 0.25) + ' ' + (cy + 4 * k) + ' L' + (cx + a * 0.15) + ' ' + (cy - 12 * k) + ' L' + (cx + a * 0.9) + ' ' + (cy + 24 * k) + '" fill="none" stroke="' + COULEUR.fracture + '" stroke-width="3.2" stroke-linejoin="round" stroke-linecap="round"' + pe + '/>';
    if (Fl.extraire) { var ex = a * 0.95, ey = 50 * kv; s += '<path d="M' + (cx - ex) + ' ' + (cy - ey) + 'L' + (cx + ex) + ' ' + (cy + ey) + 'M' + (cx + ex) + ' ' + (cy - ey) + 'L' + (cx - ex) + ' ' + (cy + ey) + '" stroke="' + COULEUR.extraire + '" stroke-width="4" stroke-linecap="round"' + pe + '/>'; }
    if (efface) s += '<path d="M' + (cx - a * 0.6) + ' ' + (cy - 30 * kv) + 'L' + (cx + a * 0.6) + ' ' + (cy + 30 * kv) + 'M' + (cx + a * 0.6) + ' ' + (cy - 30 * kv) + 'L' + (cx - a * 0.6) + ' ' + (cy + 30 * kv) + '" stroke="' + COULEUR.absente + '" stroke-width="3"' + pe + '/>';
    s += '</g>';
    // Numéro FDI, côté extérieur de l'arcade
    var ny = haut ? cy - 78 * sc : cy + 83 * sc, fs = sc < 1 ? 17 : 20;
    if (choisie || active) s += '<rect x="' + (cx - 21) + '" y="' + (ny - fs + 1) + '" width="42" height="' + (fs + 7) + '" rx="' + ((fs + 7) / 2) + '" fill="' + (active ? '#eab308' : '#16205a') + '"/>';
    s += '<text class="num' + (choisie || active ? ' sel' : '') + '" data-num="' + n + '" x="' + cx + '" y="' + ny.toFixed(1) + '" text-anchor="middle" font-size="' + fs + '">' + n + '</text>';
    return s;
  }
  // Rangées selon la denture : cy au centre de l'arcade, l'arcade s'écarte de la ligne médiane vers les molaires
  var DISPOSITIONS = {
    permanente: { H: 505, milieu: 255, haut: 30, bas: 304, rangs: [{ dents: ADULTE.haut, haut: true, sc: 1, cy: 171 }, { dents: ADULTE.bas, haut: false, sc: 1, cy: 380 }] },
    mixte: { H: 765, milieu: 395, haut: 30, bas: 444, rangs: [{ dents: ADULTE.haut, haut: true, sc: 1, cy: 171 }, { dents: LAIT.haut, haut: true, sc: 0.78, cy: 330 }, { dents: LAIT.bas, haut: false, sc: 0.78, cy: 500 }, { dents: ADULTE.bas, haut: false, sc: 1, cy: 640 }] },
    temporaire: { H: 425, milieu: 225, haut: 30, bas: 274, rangs: [{ dents: LAIT.haut, haut: true, sc: 0.78, cy: 140 }, { dents: LAIT.bas, haut: false, sc: 0.78, cy: 330 }] },
  };
  function svgSchema(opt) {
    opt = opt || {};
    var L = DISPOSITIONS[D.denture] || DISPOSITIONS.permanente, W = 1600, s = '';
    s += '<svg class="dz-schema" viewBox="0 0 ' + W + ' ' + L.H + '" xmlns="http://www.w3.org/2000/svg" font-family="Arial,sans-serif">';
    s += '<defs><linearGradient id="dzEmail" x1="0" y1="0" x2="0.9" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#e8edf2"/></linearGradient>'
      + '<linearGradient id="dzOr" x1="0" y1="0" x2="0.9" y2="1"><stop offset="0" stop-color="#fff4c2"/><stop offset="1" stop-color="#f0cf63"/></linearGradient>'
      + '<filter id="dzOmbre" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="5" stdDeviation="5" flood-color="#19324a" flood-opacity=".13"/></filter></defs>';
    s += '<text x="800" y="' + L.haut + '" text-anchor="middle" class="sect">MAXILLAIRE — ARCADE SUPÉRIEURE</text>';
    s += '<line x1="110" y1="' + L.milieu + '" x2="1490" y2="' + L.milieu + '" class="guide"/>';
    s += '<text x="800" y="' + (L.milieu + 22) + '" text-anchor="middle" class="petit">LIGNE MÉDIANE</text>';
    s += '<text x="40" y="' + (L.milieu - 10) + '" class="petit">DROITE DU PATIENT</text><text x="1560" y="' + (L.milieu - 10) + '" text-anchor="end" class="petit">GAUCHE DU PATIENT</text>';
    s += '<text x="800" y="' + L.bas + '" text-anchor="middle" class="sect">MANDIBULE — ARCADE INFÉRIEURE</text>';
    s += '<line x1="800" y1="' + (L.haut + 18) + '" x2="800" y2="' + (L.milieu - 30) + '" class="guide"/><line x1="800" y1="' + (L.bas + 16) + '" x2="800" y2="' + (L.H - 30) + '" class="guide"/>';
    L.rangs.forEach(function (r, ir) {
      var n = r.dents.length, demi = n / 2, pas = r.sc < 1 ? 80 : 92.7, courbe = r.sc < 1 ? 2 : 3;
      var pos = r.dents.map(function (d, i) {
        var rang = i < demi ? demi - 1 - i : i - demi;   // 0 pour les incisives centrales
        return { d: d, cx: 800 + (i < demi ? -1 : 1) * (pas / 2 + pas * rang), cy: r.cy + (r.haut ? -1 : 1) * courbe * rang };
      });
      // Bridges : barre entre deux dents voisines du même bridge (sous les dents)
      for (var i = 0; i < n - 1; i++) {
        if (etatDent(pos[i].d).f.bridge && etatDent(pos[i + 1].d).f.bridge) s += '<rect x="' + pos[i].cx + '" y="' + ((pos[i].cy + pos[i + 1].cy) / 2 - 4) + '" width="' + (pos[i + 1].cx - pos[i].cx) + '" height="8" rx="4" fill="' + COULEUR.bridge + '"/>';
      }
      pos.forEach(function (x) { s += svgDent(x.d, x.cx, x.cy, r.sc, r.haut, opt); });
    });
    return s + '</svg>';
  }
  function compteEtats() {
    var c = {};
    Object.keys(D.dents).forEach(function (n) {
      var e = etatDent(n);
      Object.keys(e.faces).forEach(function (k) { c[e.faces[k]] = (c[e.faces[k]] || 0) + 1; });
      Object.keys(e.f).forEach(function (k) { if (e.f[k]) c[k] = (c[k] || 0) + 1; });
    });
    return c;
  }
  function vueSchema() {
    var h = D.inline ? '' : blocResume();
    h += '<div class="dz-carte"><div class="dz-ligne" style="justify-content:space-between;margin-bottom:10px"><div><h3 style="margin:0">Odontogramme</h3><div class="dz-aide">Numérotation internationale FDI</div></div><div class="dz-ligne">'
      + '<span class="dz-aide">Denture</span><select class="dz-in" id="dtDenture">' + [['permanente', 'Permanente'], ['mixte', 'Mixte (enfant de 6 à 12 ans)'], ['temporaire', 'Temporaire (dents de lait)']].map(function (x) { return '<option value="' + x[0] + '"' + (D.denture === x[0] ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('') + '</select>'
      + '<button class="dz-btn sec" id="dtAnnuler"' + (D.historique.length ? '' : ' disabled') + ' title="Annuler la dernière modification">↶ Annuler</button><button class="dz-btn sec" id="dtImpSchema">🖨 Imprimer</button></div></div>';
    h += '<div class="dz-outils">' + OUTILS.map(function (o) { return '<button class="dz-outil' + (D.outil === o.k ? ' on' : '') + '" data-outil="' + o.k + '"><i style="background:' + o.c + '"></i>' + o.nom + '</button>'; }).join('') + '</div>';
    var o = OUTILS.filter(function (x) { return x.k === D.outil; })[0];
    h += '<div class="dz-aide" style="margin-bottom:4px">' + (o.type === 'choix' ? 'Cliquez sur les dents ou leur numéro pour les choisir, puis ajoutez un acte au plan de traitement.' : o.type === 'face' ? 'Cliquez sur une face : le centre est la face occlusale, le pourtour les faces vestibulaire, linguale, mésiale et distale. Un second clic l\'efface.' : o.type === 'gomme' ? 'Cliquez sur une face pour l\'effacer, ou sur une face vide pour effacer toute la dent.' : 'Cliquez sur la dent. Un second clic l\'efface.') + (o.type === 'choix' ? '' : ' Cliquez sur un numéro pour ouvrir la fiche de la dent.') + '</div>';
    h += '<div class="dz-cadre">' + svgSchema() + '</div>';
    var c = compteEtats(), parts = OUTILS.filter(function (x) { return x.type === 'face' || x.type === 'dent'; }).map(function (x) { return '<span' + (c[x.k] ? '' : ' style="opacity:.55"') + '><i style="background:' + x.c + '"></i>' + x.nom + (c[x.k] ? ' : <b>' + c[x.k] + '</b>' : '') + '</span>'; });
    h += '<div class="dz-legende">' + parts.join('') + '</div>';
    var notees = Object.keys(D.dents).filter(function (k) { return D.dents[k] && D.dents[k].note; }).sort();
    if (notees.length) h += '<div style="margin-top:10px;font-size:13px;color:#334155">' + notees.map(function (k) { return '<div style="padding:2px 0"><b>' + k + '</b> — ' + esc(D.dents[k].note) + '</div>'; }).join('') + '</div>';
    h += '</div>';
    if (D.dentActive) h += vueFicheDent(D.dentActive);
    h += '<div class="dz-carte"><h3>Ajouter au plan de traitement</h3><div class="dz-ligne">'
      + '<span class="dz-aide">Dents choisies : <b id="dtChoix">' + (D.choix.size ? Array.from(D.choix).sort().join(', ') : 'aucune (acte global)') + '</b></span>'
      + selectActe('dtActeRapide') + '<button class="dz-btn" id="dtAjoutRapide">+ Ajouter</button>'
      + (D.choix.size ? '<button class="dz-btn sec" id="dtViderChoix">Vider le choix</button>' : '') + '</div>'
      + '<div class="dz-aide" style="margin-top:8px">Un acte est ajouté pour chaque dent choisie, dans le plan « ' + esc(D.plan ? D.plan.titre : 'nouveau plan') + ' ».</div></div>';
    return h;
  }
  // Fiche d'une dent : états, note, actes prévus et réalisés
  function vueFicheDent(n) {
    var e = etatDent(n), actes = [];
    D.plans.forEach(function (pl) { pl.actes.forEach(function (a) { if (String(a.dent || '').split(/[,;\s]+/).indexOf(String(n)) >= 0) actes.push({ a: a, pl: pl }); }); });
    var puces = OUTILS.filter(function (o) { return o.type === 'dent' && e.f[o.k]; }).map(function (o) { return '<span class="dz-badge" style="background:' + o.c + '1f;color:' + o.c + '">' + o.nom + '</span>'; })
      .concat(Object.keys(e.faces).map(function (k) { var c = COULEUR[e.faces[k]]; return '<span class="dz-badge" style="background:' + c + '1f;color:' + c + '">' + (e.faces[k] === 'carie' ? 'Carie' : 'Obturation') + ' ' + NOM_FACE[k] + '</span>'; }));
    var h = '<div class="dz-carte" id="dtFiche" style="border-color:#eab308;box-shadow:0 0 0 3px #fef9c3"><div class="dz-ligne" style="justify-content:space-between"><h3 style="margin:0;text-transform:none;letter-spacing:0;font-size:15px">Dent ' + esc(nomDent(n)) + '</h3><button class="dz-btn sec" id="dtFicheFermer">Fermer</button></div>';
    h += '<div class="dz-ligne" style="margin:10px 0">' + (puces.length ? puces.join('') : '<span class="dz-aide">Rien de noté sur cette dent.</span>') + (puces.length ? '<button class="dz-btn sec" id="dtFicheEffacer" style="margin-left:auto">Effacer les états de cette dent</button>' : '') + '</div>';
    h += '<textarea class="dz-in" id="dtFicheNote" placeholder="Remarque sur cette dent (mobilité, sensibilité, teinte, antécédent…)" style="width:100%;min-height:52px;box-sizing:border-box">' + esc(e.note) + '</textarea>';
    h += '<div style="margin-top:12px"><b style="font-size:13px;color:#16205a">Actes sur cette dent</b>' + (actes.length ? '<table class="dz-table" style="margin-top:6px"><thead><tr><th>Acte</th><th>Plan</th><th>Prix</th><th>État</th></tr></thead><tbody>' + actes.map(function (x) { return '<tr' + (x.a.fait ? ' class="fait"' : '') + '><td>' + esc(x.a.libelle) + '</td><td>' + esc(x.pl.titre) + '</td><td>' + mt(x.a.prix) + '</td><td>' + (x.a.fait ? 'Réalisé' + (x.a.date_fait ? ' le ' + dFr(x.a.date_fait) : '') : 'À faire') + '</td></tr>'; }).join('') + '</tbody></table>' : '<div class="dz-aide" style="margin-top:4px">Aucun acte prévu ni réalisé.</div>') + '</div>';
    h += '<div class="dz-ligne" style="margin-top:12px">' + selectActe('dtFicheActe') + '<button class="dz-btn" id="dtFicheAjout">+ Prévoir sur la ' + esc(String(n)) + '</button></div></div>';
    return h;
  }
  function selectActe(id) {
    var cats = {};
    catalogue.forEach(function (a) { (cats[a.categorie || 'Autres'] = cats[a.categorie || 'Autres'] || []).push(a); });
    return '<select class="dz-in" id="' + id + '" style="min-width:320px"><option value="">Choisir un acte…</option>' + Object.keys(cats).map(function (c) {
      return '<optgroup label="' + esc(c) + '">' + cats[c].map(function (a) { return '<option value="' + esc(a.id) + '">' + esc(a.libelle) + (num(a.prix) ? ' — ' + mt(a.prix) : '') + '</option>'; }).join('') + '</optgroup>';
    }).join('') + '</select>';
  }

  // ── Enregistrement du schéma (regroupé) ──
  var minuteurSchema = null;
  function sauverSchema() {
    clearTimeout(minuteurSchema);
    minuteurSchema = setTimeout(async function () {
      try {
        var ligne = { patient_id: D.p.id, dents: D.dents, denture: D.denture, lait: D.denture !== 'permanente', updated_at: new Date().toISOString() };
        if (D.ligneDents && D.ligneDents.id) await q(sb.from('dent_dents').update(ligne).eq('id', D.ligneDents.id));
        else D.ligneDents = await q(sb.from('dent_dents').insert(ligne).select().single());
      } catch (e) { toast('Schéma non enregistré : ' + e.message, 'error'); }
    }, 400);
  }
  function memoriser() { D.historique.push(JSON.stringify(D.dents)); if (D.historique.length > 50) D.historique.shift(); }
  function nettoyer(dent) { var t = D.dents[dent]; if (t && !Object.keys(t.faces || {}).length && !Object.keys(t.f || {}).some(function (k) { return t.f[k]; }) && !t.note) delete D.dents[dent]; }
  function appliquer(dent, face) {
    var o = OUTILS.filter(function (x) { return x.k === D.outil; })[0];
    if (o.type === 'choix') { basculerChoix(dent); return; }
    memoriser();
    var t = D.dents[dent] = D.dents[dent] || { faces: {}, f: {} };
    t.faces = t.faces || {}; t.f = t.f || {};
    if (o.type === 'gomme') { if (face && t.faces[face]) delete t.faces[face]; else { t.faces = {}; t.f = {}; } }
    else if (o.type === 'face') { var fc = face || 'O'; if (t.faces[fc] === o.k) delete t.faces[fc]; else t.faces[fc] = o.k; }
    else {
      t.f[o.k] = !t.f[o.k];
      if (o.k === 'absente' && t.f.absente) { t.f.extraire = false; t.f.canal = false; t.f.apicale = false; t.f.fracture = false; t.faces = {}; }
      if (o.k === 'implant' && t.f.implant) { t.f.absente = false; t.f.canal = false; t.f.extraire = false; }
    }
    nettoyer(dent);
    sauverSchema(); rendre();
  }
  function basculerChoix(d) { d = String(d); if (D.choix.has(d)) D.choix.delete(d); else D.choix.add(d); rendre(); }
  var CSS_SCHEMA = '.dz-schema .sect{font:700 21px Arial,sans-serif;fill:#24445e;letter-spacing:1px}.dz-schema .petit{font:14px Arial,sans-serif;fill:#617487;letter-spacing:.5px}'
    + '.dz-schema .guide{stroke:#d9e2e9;stroke-width:2;stroke-dasharray:7 8}.dz-schema .num{font-weight:700;fill:#24445e}.dz-schema .num.sel{fill:#fff}'
    + '.dz-schema .face{stroke:#d3dde6;stroke-width:1.2}.dz-schema .face.centre{stroke:#9aabba;stroke-width:1.5}';
  function imprimerSchema() {
    var c = compteEtats(), notes = Object.keys(D.dents).filter(function (k) { return D.dents[k].note; }).sort();
    var choix = D.choix, active = D.dentActive; D.choix = new Set(); D.dentActive = null;
    var svg = svgSchema({ prefixe: 'i' }); D.choix = choix; D.dentActive = active;
    var corps = '<style>@page{size:A4 landscape;margin:9mm}' + CSS_SCHEMA + '.leg{display:flex;flex-wrap:wrap;gap:16px;margin-top:6px;font-size:12px}.leg i{display:inline-block;width:11px;height:11px;border-radius:3px;margin-right:5px;vertical-align:-1px}</style>'
      + entete() + '<h1>ODONTOGRAMME DENTAIRE</h1><div class="sous">' + esc(D.p.name) + (D.p.age ? ' — ' + esc(D.p.age) + ' ans' : '') + ' — ' + dFr(aujourdhui()) + ' — Numérotation internationale FDI</div>'
      + svg.replace('class="dz-schema"', 'class="dz-schema" style="width:100%;height:auto;max-height:118mm"')
      + '<div class="leg">' + OUTILS.filter(function (x) { return x.type === 'face' || x.type === 'dent'; }).map(function (x) { return '<span><i style="background:' + x.c + '"></i>' + x.nom + (c[x.k] ? ' (' + c[x.k] + ')' : '') + '</span>'; }).join('') + '</div>'
      + (notes.length ? '<div class="note"><b>Notes :</b><br>' + notes.map(function (k) { return esc(nomDent(k)) + ' : ' + esc(D.dents[k].note); }).join('<br>') + '</div>' : '');
    imprimerHtml('Odontogramme', corps);
  }

  // ═════════════ Vue : plan de traitement et devis ═════════════
  var STATUTS = { propose: ['Proposé', '#b45309', '#fef3c7'], accepte: ['Accepté', '#1d4ed8', '#dbeafe'], encours: ['En cours', '#7c3aed', '#ede9fe'], termine: ['Terminé', '#047857', '#d1fae5'], refuse: ['Refusé', '#64748b', '#f1f5f9'] };
  function badge(st) { var s = STATUTS[st] || STATUTS.propose; return '<span class="dz-badge" style="color:' + s[1] + ';background:' + s[2] + '">' + s[0] + '</span>'; }
  function vuePlan() {
    var h = blocResume();
    h += '<div class="dz-carte"><div class="dz-ligne" style="justify-content:space-between"><h3 style="margin:0">Plans de traitement</h3><button class="dz-btn sec" id="dtNouveauPlan">+ Nouveau plan</button></div>';
    if (!D.plans.length) h += '<div class="dz-aide" style="margin-top:10px">Aucun plan pour l\'instant. Ajoutez des actes depuis le schéma dentaire ou créez un plan.</div>';
    else h += '<div class="dz-ligne" style="margin-top:10px">' + D.plans.map(function (pl) { var t = totalPlan(pl); return '<button class="dz-outil' + (D.plan === pl ? ' on' : '') + '" data-plan="' + esc(pl.id) + '">' + esc(pl.titre) + ' · ' + mt(t.net) + ' ' + badge(pl.statut) + '</button>'; }).join('') + '</div>';
    h += '</div>';
    if (D.plan) {
      var pl = D.plan, t = totalPlan(pl);
      h += '<div class="dz-carte"><div class="dz-ligne" style="margin-bottom:10px"><input class="dz-in" id="dtTitre" value="' + esc(pl.titre) + '" style="font-weight:700;min-width:260px">'
        + '<select class="dz-in" id="dtStatut">' + Object.keys(STATUTS).map(function (k) { return '<option value="' + k + '"' + (pl.statut === k ? ' selected' : '') + '>' + STATUTS[k][0] + '</option>'; }).join('') + '</select>'
        + '<span class="dz-aide">Créé le ' + dFr(pl.date_iso) + '</span><span style="margin-left:auto"></span>'
        + '<button class="dz-btn vert" id="dtDevis">🖨 Imprimer le devis</button><button class="dz-btn sec" id="dtSupPlan" title="Supprimer ce plan">🗑</button></div>';
      h += '<table class="dz-table"><thead><tr><th style="width:70px">Dent</th><th>Acte</th><th style="width:90px">Code</th><th style="width:90px">Cotation</th><th style="width:120px">Prix (TND)</th><th style="width:150px">Réalisé le</th><th style="width:40px"></th></tr></thead><tbody>';
      if (!pl.actes.length) h += '<tr><td colspan="7" class="dz-aide" style="padding:14px">Aucun acte dans ce plan.</td></tr>';
      pl.actes.forEach(function (a, i) {
        h += '<tr data-i="' + i + '" class="' + (a.fait ? 'fait' : '') + '"><td><input data-k="dent" value="' + esc(a.dent) + '" style="width:56px;text-align:center"></td><td><input data-k="libelle" value="' + esc(a.libelle) + '" style="width:100%"></td>'
          + '<td><input data-k="code" value="' + esc(a.code) + '" style="width:80px"></td><td><input data-k="cotation" value="' + esc(a.cotation) + '" style="width:80px"></td>'
          + '<td><input data-k="prix" value="' + esc(a.prix) + '" style="width:105px;text-align:right"></td>'
          + '<td><label style="display:flex;gap:6px;align-items:center"><input type="checkbox" data-k="fait"' + (a.fait ? ' checked' : '') + '>' + (a.fait ? '<input type="date" data-k="date_fait" value="' + esc(a.date_fait || '') + '" style="width:120px">' : '<span class="dz-aide">à faire</span>') + '</label></td>'
          + '<td><button class="dz-btn sec" data-sup="' + i + '" style="padding:5px 9px">✕</button></td></tr>';
      });
      h += '</tbody></table><div class="dz-ligne" style="margin-top:12px">' + selectActe('dtActePlan') + '<input class="dz-in" id="dtDentPlan" placeholder="Dent(s) : 16, 17" style="width:150px"><button class="dz-btn" id="dtAjoutPlan">+ Ajouter l\'acte</button></div>';
      h += '<div class="dz-tot"><span>Total : ' + mt(t.brut) + '</span><span>Remise <input class="dz-in" id="dtRemise" value="' + esc(pl.remise) + '" style="width:100px;text-align:right"></span><span>Net à payer : <b>' + mt(t.net) + ' TND</b></span></div>'
        + '<div class="dz-ligne" style="margin-top:10px"><textarea class="dz-in" id="dtNotesPlan" placeholder="Remarques imprimées sur le devis (durée, nombre de séances, garanties…)" style="flex:1;min-height:54px">' + esc(pl.notes || '') + '</textarea></div></div>';
    }
    return h;
  }
  async function creerPlan(titre) {
    var pl = normPlan(await q(sb.from('dent_plans').insert({ patient_id: D.p.id, titre: titre || 'Plan du ' + dFr(aujourdhui()), date_iso: aujourdhui(), statut: 'propose', actes: [], remise: '', notes: '' }).select().single()));
    D.plans.push(pl); D.plan = pl; return pl;
  }
  var minuteurPlan = null;
  function sauverPlan(pl, vite) {
    clearTimeout(minuteurPlan);
    var f = async function () {
      try { await q(sb.from('dent_plans').update({ titre: pl.titre, statut: pl.statut, actes: pl.actes, remise: pl.remise, notes: pl.notes || '', updated_at: new Date().toISOString() }).eq('id', pl.id)); }
      catch (e) { toast('Plan non enregistré : ' + e.message, 'error'); }
    };
    if (vite) return f(); minuteurPlan = setTimeout(f, 500);
  }
  async function ajouterActes(acteId, dents) {
    var a = catalogue.filter(function (x) { return String(x.id) === String(acteId); })[0];
    if (!a) { toast('Choisissez un acte.', 'warning'); return; }
    var pl = D.plan && D.plan.statut !== 'termine' && D.plan.statut !== 'refuse' ? D.plan : await creerPlan();
    (dents.length ? dents : ['']).forEach(function (d) { pl.actes.push({ id: uid(), dent: d, libelle: a.libelle, code: a.code || '', cotation: a.cotation || '', prix: a.prix || '', fait: false, date_fait: '' }); });
    await sauverPlan(pl, true);
    toast(dents.length > 1 ? dents.length + ' actes ajoutés au plan.' : 'Acte ajouté au plan.');
  }
  function marquerFait(a, fait) {
    a.fait = fait; a.date_fait = fait ? (a.date_fait || aujourdhui()) : '';
    if (fait && a.dent) {
      var e = effetSurSchema(a.libelle);
      if (e) String(a.dent).split(/[,\s]+/).filter(Boolean).forEach(function (d) {
        var t = D.dents[d] = D.dents[d] || { faces: {}, f: {} }; t.f = t.f || {}; t.faces = t.faces || {};
        if (e.f) { t.f[e.f] = true; if (e.f === 'absente') t.f.extraire = false; }
        if (e.faceSoin) Object.keys(t.faces).forEach(function (k) { if (t.faces[k] === 'carie') t.faces[k] = 'obturation'; });
      });
      sauverSchema();
    }
  }

  // ═════════════ Vue : paiements ═════════════
  var MODES = ['Espèces', 'Chèque', 'Carte bancaire', 'Virement'];
  function vuePaiements() {
    var h = blocResume();
    h += '<div class="dz-carte"><h3>Nouveau paiement</h3><div class="dz-ligne">'
      + '<input type="date" class="dz-in" id="dtPDate" value="' + aujourdhui() + '"><input class="dz-in" id="dtPMontant" placeholder="Montant (TND)" style="width:150px;text-align:right">'
      + '<select class="dz-in" id="dtPMode">' + MODES.map(function (m) { return '<option>' + m + '</option>'; }).join('') + '</select>'
      + '<select class="dz-in" id="dtPPlan"><option value="">Sans plan précis</option>' + D.plans.filter(function (p) { return p.statut !== 'refuse'; }).map(function (p) { return '<option value="' + esc(p.id) + '"' + (D.plan === p ? ' selected' : '') + '>' + esc(p.titre) + '</option>'; }).join('') + '</select>'
      + '<input class="dz-in" id="dtPNote" placeholder="Remarque (acompte, solde…)" style="flex:1;min-width:180px"><button class="dz-btn vert" id="dtPAjout">Enregistrer le paiement</button></div></div>';
    h += '<div class="dz-carte"><h3>Historique des paiements</h3>';
    if (!D.paiements.length) h += '<div class="dz-aide">Aucun paiement enregistré.</div>';
    else {
      h += '<table class="dz-table"><thead><tr><th>Date</th><th>Montant</th><th>Mode</th><th>Plan</th><th>Remarque</th><th></th></tr></thead><tbody>'
        + D.paiements.slice().sort(function (a, b) { return a.date_iso < b.date_iso ? 1 : -1; }).map(function (x) {
          var pl = D.plans.filter(function (p) { return String(p.id) === String(x.plan_id); })[0];
          return '<tr><td>' + dFr(x.date_iso) + '</td><td style="font-weight:700">' + mt(x.montant) + '</td><td>' + esc(x.mode) + '</td><td>' + esc(pl ? pl.titre : '—') + '</td><td>' + esc(x.note || '') + '</td><td><button class="dz-btn sec" data-recu="' + esc(x.id) + '" style="padding:5px 10px">🖨 Reçu</button></td></tr>';
        }).join('') + '</tbody></table>';
    }
    return h + '</div>';
  }

  // ═════════════ Événements ═════════════
  // Conteneur du dossier : la fenêtre « Dossier dentaire », sinon l'odontogramme intégré à la fiche de consultation
  function corps() {
    if ($('dtOverlay')) return D && !D.inline ? $('dtCorps') : null;
    return D && D.inline ? $('dtInlineCorps') : null;
  }
  function brancher() {
    var c = corps(); if (!c) return;
    c.querySelectorAll('[data-outil]').forEach(function (b) { b.onclick = function () { D.outil = b.dataset.outil; rendre(); }; });
    c.querySelectorAll('.face').forEach(function (f) { f.addEventListener('click', function () { appliquer(f.dataset.d, f.dataset.f); }); });
    c.querySelectorAll('.num').forEach(function (t) { t.addEventListener('click', function () {
      if (D.outil === 'choisir') { basculerChoix(t.dataset.num); return; }
      D.dentActive = String(D.dentActive) === t.dataset.num ? null : t.dataset.num; rendre();
      var fi = $('dtFiche'); if (fi) fi.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }); });
    var dn = $('dtDenture'); if (dn) dn.onchange = function () { D.denture = dn.value; sauverSchema(); rendre(); };
    var an = $('dtAnnuler'); if (an) an.onclick = function () { if (!D.historique.length) return; D.dents = JSON.parse(D.historique.pop()); sauverSchema(); rendre(); };
    var is = $('dtImpSchema'); if (is) is.onclick = imprimerSchema;
    var ff = $('dtFicheFermer'); if (ff) ff.onclick = function () { D.dentActive = null; rendre(); };
    var fn = $('dtFicheNote'); if (fn) fn.oninput = function () { var n = D.dentActive, t = D.dents[n] = D.dents[n] || { faces: {}, f: {} }; t.note = fn.value.trim(); if (!t.note) delete t.note; nettoyer(n); sauverSchema(); };
    var fe = $('dtFicheEffacer'); if (fe) fe.onclick = function () { var n = D.dentActive, t = D.dents[n]; if (!t) return; memoriser(); t.faces = {}; t.f = {}; nettoyer(n); sauverSchema(); rendre(); };
    var fa = $('dtFicheAjout'); if (fa) fa.onclick = async function () { await ajouterActes($('dtFicheActe').value, [String(D.dentActive)]); rendre(); };
    var ar = $('dtAjoutRapide'); if (ar) ar.onclick = async function () { await ajouterActes($('dtActeRapide').value, Array.from(D.choix).sort()); D.choix.clear(); rendre(); };
    var vc = $('dtViderChoix'); if (vc) vc.onclick = function () { D.choix.clear(); rendre(); };
    // Plan
    c.querySelectorAll('[data-plan]').forEach(function (b) { b.onclick = function () { D.plan = D.plans.filter(function (p) { return String(p.id) === b.dataset.plan; })[0]; rendre(); }; });
    var np = $('dtNouveauPlan'); if (np) np.onclick = async function () { await creerPlan(); rendre(); };
    if (D.plan && $('dtTitre')) {
      var pl = D.plan;
      $('dtTitre').oninput = function () { pl.titre = this.value; sauverPlan(pl); };
      $('dtStatut').onchange = function () { pl.statut = this.value; sauverPlan(pl, true); rendre(); };
      $('dtRemise').onchange = function () { pl.remise = this.value; sauverPlan(pl, true); rendre(); };
      $('dtNotesPlan').oninput = function () { pl.notes = this.value; sauverPlan(pl); };
      $('dtDevis').onclick = function () { imprimerDevis(pl); };
      $('dtSupPlan').onclick = async function () {
        if (!confirm('Supprimer le plan « ' + pl.titre + ' » ? Les paiements déjà enregistrés sont conservés.')) return;
        try { await q(sb.from('dent_plans').delete().eq('id', pl.id)); D.plans = D.plans.filter(function (x) { return x !== pl; }); D.plan = D.plans.slice(-1)[0] || null; rendre(); } catch (e) { toast(e.message, 'error'); }
      };
      $('dtAjoutPlan').onclick = async function () { var ds = $('dtDentPlan').value.split(/[,;\s]+/).map(function (x) { return x.trim(); }).filter(Boolean); await ajouterActes($('dtActePlan').value, ds); rendre(); };
      c.querySelectorAll('tr[data-i]').forEach(function (tr) {
        var a = pl.actes[+tr.dataset.i];
        tr.querySelectorAll('[data-k]').forEach(function (el) {
          var k = el.dataset.k;
          if (k === 'fait') el.onchange = function () { marquerFait(a, el.checked); sauverPlan(pl, true); rendre(); };
          else el.oninput = function () { a[k] = el.value; sauverPlan(pl); if (k === 'prix') majTotaux(); };
          if (k === 'prix' || k === 'date_fait') el.onchange = function () { a[k] = el.value; sauverPlan(pl, true); rendre(); };
        });
      });
      c.querySelectorAll('[data-sup]').forEach(function (b) { b.onclick = function () { pl.actes.splice(+b.dataset.sup, 1); sauverPlan(pl, true); rendre(); }; });
    }
    // Paiements
    var pa = $('dtPAjout'); if (pa) pa.onclick = async function () {
      var m = num($('dtPMontant').value); if (!(m > 0)) { toast('Indiquez un montant.', 'warning'); return; }
      try {
        var x = await q(sb.from('dent_paiements').insert({ patient_id: D.p.id, patient_nom: D.p.name, plan_id: $('dtPPlan').value || null, date_iso: $('dtPDate').value || aujourdhui(), montant: m, mode: $('dtPMode').value, note: $('dtPNote').value.trim() }).select().single());
        D.paiements.push(x); toast('Paiement de ' + mt(m) + ' TND enregistré.'); rendre();
      } catch (e) { toast('Paiement non enregistré : ' + e.message, 'error'); }
    };
    c.querySelectorAll('[data-recu]').forEach(function (b) { b.onclick = function () { imprimerRecu(D.paiements.filter(function (x) { return String(x.id) === b.dataset.recu; })[0]); }; });
  }
  function majTotaux() { /* les totaux sont recalculés au prochain affichage (changement de champ) */ }

  // ═════════════ Impressions ═════════════
  function entete() {
    var C = window.__CAB_TEXTE || function () { return ''; };
    return '<div class="ent"><div><div class="cab">' + esc(C('drNom')) + '</div><div>' + esc(C('specialite')) + '</div><div>' + esc(C('adresseVille')) + '</div><div>' + esc(C('tels')) + '</div></div>'
      + '<div style="text-align:right">' + esc(C('ordreLigne')) + '<br>' + esc(C('cnamLigne')) + '</div></div>';
  }
  var CSS_IMP = '@page{size:A4;margin:14mm}body{font-family:Arial,sans-serif;color:#111;font-size:12.5px}.ent{display:flex;justify-content:space-between;border-bottom:2px solid #16205a;padding-bottom:10px;margin-bottom:16px}.cab{font-size:17px;font-weight:700;color:#16205a}'
    + 'h1{font-size:20px;text-align:center;margin:10px 0 4px;letter-spacing:2px}.sous{text-align:center;color:#555;margin-bottom:16px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #999;padding:6px 8px}th{background:#eef2f7;font-size:11.5px;text-transform:uppercase}'
    + '.r{text-align:right}.tot td{font-weight:700}.lettres{margin-top:12px;font-style:italic}.sig{display:flex;justify-content:space-between;margin-top:46px}.sig div{width:45%;border-top:1px solid #999;padding-top:6px;text-align:center;color:#444}.note{margin-top:14px;white-space:pre-wrap;border:1px dashed #bbb;padding:8px 10px}';
  function imprimerHtml(titre, corps) {
    var doc = '<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>' + esc(titre) + '</title><style>' + CSS_IMP + '</style></head><body>' + corps + '</body></html>';
    window.__dtDernierDoc = doc;
    var f = document.createElement('iframe'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'; document.body.appendChild(f);
    f.contentDocument.open(); f.contentDocument.write(doc); f.contentDocument.close();
    setTimeout(function () { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { toast('Impression impossible : ' + e.message, 'error'); } setTimeout(function () { f.remove(); }, 2000); }, 300);
  }
  function imprimerDevis(pl) {
    var t = totalPlan(pl), p = D.p;
    var lignes = pl.actes.map(function (a) { return '<tr><td style="text-align:center">' + esc(a.dent || '—') + '</td><td>' + esc(a.libelle) + '</td><td>' + esc(a.code) + (a.cotation ? ' ' + esc(a.cotation) : '') + '</td><td class="r">' + mt(a.prix) + '</td></tr>'; }).join('');
    var corps = entete() + '<h1>DEVIS</h1><div class="sous">N° ' + esc(String(pl.id).slice(-6).toUpperCase()) + ' — établi le ' + dFr(aujourdhui()) + '</div>'
      + '<p><b>Patient :</b> ' + esc(p.name) + (p.age ? ' — ' + esc(p.age) + ' ans' : '') + (p.phone ? ' — Tél : ' + esc(p.phone) : '') + '<br><b>Plan :</b> ' + esc(pl.titre) + '</p>'
      + '<table><thead><tr><th style="width:60px">Dent</th><th>Désignation de l\'acte</th><th style="width:110px">Code</th><th style="width:110px">Montant (TND)</th></tr></thead><tbody>' + lignes
      + '<tr class="tot"><td colspan="3" class="r">Total</td><td class="r">' + mt(t.brut) + '</td></tr>'
      + (num(pl.remise) ? '<tr class="tot"><td colspan="3" class="r">Remise</td><td class="r">− ' + mt(pl.remise) + '</td></tr>' : '')
      + '<tr class="tot"><td colspan="3" class="r">Net à payer</td><td class="r">' + mt(t.net) + '</td></tr></tbody></table>'
      + '<div class="lettres">Arrêté le présent devis à la somme de : <b>' + esc(montantEnLettres(t.net)) + '</b>.</div>'
      + (pl.notes ? '<div class="note">' + esc(pl.notes) + '</div>' : '')
      + '<p style="margin-top:14px;color:#444">Devis valable trois mois. Les actes non prévus au devis feront l\'objet d\'un accord préalable.</p>'
      + '<div class="sig"><div>Le praticien</div><div>Bon pour accord — le patient (date et signature)</div></div>';
    imprimerHtml('Devis', corps);
  }
  function imprimerRecu(x) {
    if (!x) return;
    var pl = D.plans.filter(function (p) { return String(p.id) === String(x.plan_id); })[0], r = resume();
    var corps = entete() + '<h1>REÇU</h1><div class="sous">Paiement du ' + dFr(x.date_iso) + '</div>'
      + '<p>Reçu de <b>' + esc(D.p.name) + '</b> la somme de <b>' + mt(x.montant) + ' TND</b> (' + esc(montantEnLettres(x.montant)) + '), réglée par ' + esc(String(x.mode || '').toLowerCase()) + '.</p>'
      + (pl ? '<p>Au titre du plan de traitement : ' + esc(pl.titre) + '.</p>' : '') + (x.note ? '<p>' + esc(x.note) + '</p>' : '')
      + '<p>Total payé à ce jour : ' + mt(r.paye) + ' TND — reste dû : ' + mt(r.reste) + ' TND.</p><div class="sig"><div></div><div>Le praticien</div></div>';
    imprimerHtml('Reçu', corps);
  }

  // ═════════════ Catalogue : actes et tarifs ═════════════
  async function ouvrirActes() {
    injecterCss(); fermer();
    var o = document.createElement('div'); o.id = 'dtOverlay';
    o.innerHTML = '<div class="dz-boite" style="width:min(1100px,100%)"><div class="dz-tete"><div><h2>🦷 Actes et tarifs dentaires</h2><div class="dz-pat">Libellés, codes et cotations CNAM, et vos tarifs. Ils servent aux plans de traitement et aux devis.</div></div><button class="dz-fermer">✕</button></div><div class="dz-corps" id="dtCorps">Chargement…</div></div>';
    document.body.appendChild(o); o.querySelector('.dz-fermer').onclick = function () { fermer(); };
    var liste = (await chargerCatalogue()).map(function (a) { return Object.assign({}, a); });
    var supprimes = [];
    function rendreCat() {
      var h = '<div class="dz-carte"><table class="dz-table"><thead><tr><th style="width:190px">Catégorie</th><th>Libellé</th><th style="width:110px">Code CNAM</th><th style="width:110px">Cotation</th><th style="width:120px">Tarif (TND)</th><th style="width:40px"></th></tr></thead><tbody>'
        + liste.map(function (a, i) { return '<tr data-i="' + i + '"><td><input data-k="categorie" value="' + esc(a.categorie) + '" style="width:100%"></td><td><input data-k="libelle" value="' + esc(a.libelle) + '" style="width:100%"></td><td><input data-k="code" value="' + esc(a.code) + '" style="width:95px"></td><td><input data-k="cotation" value="' + esc(a.cotation) + '" style="width:95px"></td><td><input data-k="prix" value="' + esc(a.prix) + '" style="width:105px;text-align:right" placeholder="à compléter"></td><td><button class="dz-btn sec" data-sup="' + i + '" style="padding:5px 9px">✕</button></td></tr>'; }).join('')
        + '</tbody></table><div class="dz-ligne" style="margin-top:12px"><button class="dz-btn sec" id="dtCatAjout">+ Ajouter un acte</button><span style="margin-left:auto"></span><button class="dz-btn vert" id="dtCatSauver">Enregistrer</button></div>'
        + '<div class="dz-aide" style="margin-top:10px">Les codes et cotations CNAM sont à compléter selon la nomenclature en vigueur. Les modifications s\'appliquent aux nouveaux actes ; les devis déjà faits ne changent pas.</div></div>';
      $('dtCorps').innerHTML = h;
      $('dtCorps').querySelectorAll('tr[data-i] [data-k]').forEach(function (el) { el.oninput = function () { liste[+el.closest('tr').dataset.i][el.dataset.k] = el.value; }; });
      $('dtCorps').querySelectorAll('[data-sup]').forEach(function (b) { b.onclick = function () { var a = liste.splice(+b.dataset.sup, 1)[0]; if (a.id) supprimes.push(a.id); rendreCat(); }; });
      $('dtCatAjout').onclick = function () { liste.push({ categorie: 'Autres', libelle: '', code: '', cotation: '', prix: '' }); rendreCat(); };
      $('dtCatSauver').onclick = async function () {
        try {
          for (var i = 0; i < liste.length; i++) {
            var a = liste[i], row = { categorie: a.categorie, libelle: a.libelle, code: a.code, cotation: a.cotation, prix: a.prix, ordre: i };
            if (!String(a.libelle || '').trim()) continue;
            if (a.id) await q(sb.from('dent_actes').update(row).eq('id', a.id)); else a.id = (await q(sb.from('dent_actes').insert(row).select().single())).id;
          }
          for (var j = 0; j < supprimes.length; j++) await q(sb.from('dent_actes').delete().eq('id', supprimes[j]));
          supprimes = []; catalogue = null; motifsPrets = false; await chargerCatalogue(); toast('Actes et tarifs enregistrés.');
        } catch (e) { toast('Enregistrement impossible : ' + e.message, 'error'); }
      };
    }
    rendreCat();
  }

  // ═════════════ Relevé d'actes CNAM (patients assurés) ═════════════
  async function ouvrirReleve() {
    injecterCss(); fermer();
    var d = new Date(), du = isoJour(new Date(d.getFullYear(), d.getMonth(), 1)), au = aujourdhui();
    var o = document.createElement('div'); o.id = 'dtOverlay';
    o.innerHTML = '<div class="dz-boite"><div class="dz-tete"><div><h2>🦷 Relevé d\'actes CNAM</h2><div class="dz-pat">Actes réalisés sur la période, pour les patients assurés CNAM.</div></div><button class="dz-fermer">✕</button></div>'
      + '<div class="dz-corps"><div class="dz-carte"><div class="dz-ligne"><label class="dz-aide">Du <input type="date" class="dz-in" id="dtRDu" value="' + du + '"></label><label class="dz-aide">au <input type="date" class="dz-in" id="dtRAu" value="' + au + '"></label>'
      + '<label class="dz-aide" style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="dtRCnam" checked> Patients CNAM seulement</label><button class="dz-btn" id="dtRVoir">Afficher</button><span style="margin-left:auto"></span><button class="dz-btn vert" id="dtRImp" disabled>🖨 Imprimer</button></div></div><div id="dtRListe"></div></div></div>';
    document.body.appendChild(o); o.querySelector('.dz-fermer').onclick = function () { fermer(); };
    var lignes = [];
    $('dtRVoir').onclick = async function () {
      var du = $('dtRDu').value, au = $('dtRAu').value, cnam = $('dtRCnam').checked;
      var plans = await q(sb.from('dent_plans').select('*'));
      var parId = {}; patientsListe().forEach(function (p) { parId[String(p.id)] = p; });
      lignes = [];
      (plans || []).forEach(function (pl) {
        var p = parId[String(pl.patient_id)]; if (!p) return;
        if (cnam && !p.cnam_type && !p.cnam_carnet && !p.cnam_matricule) return;
        (pl.actes || []).forEach(function (a) { if (a.fait && a.date_fait >= du && a.date_fait <= au) lignes.push({ date: a.date_fait, nom: p.name, mat: p.cnam_matricule || p.cnam_carnet || '', dent: a.dent, libelle: a.libelle, code: a.code, cotation: a.cotation, prix: num(a.prix) }); });
      });
      lignes.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : String(a.nom).localeCompare(b.nom); });
      var tot = lignes.reduce(function (s, l) { return s + l.prix; }, 0);
      $('dtRListe').innerHTML = '<div class="dz-carte">' + (lignes.length ? '<table class="dz-table"><thead><tr><th>Date</th><th>Patient</th><th>Matricule / carnet</th><th>Dent</th><th>Acte</th><th>Code</th><th>Cotation</th><th>Montant</th></tr></thead><tbody>'
        + lignes.map(function (l) { return '<tr><td>' + dFr(l.date) + '</td><td>' + esc(l.nom) + '</td><td>' + esc(l.mat) + '</td><td>' + esc(l.dent) + '</td><td>' + esc(l.libelle) + '</td><td>' + esc(l.code) + '</td><td>' + esc(l.cotation) + '</td><td style="text-align:right">' + mt(l.prix) + '</td></tr>'; }).join('')
        + '</tbody></table><div class="dz-tot"><span>' + lignes.length + ' acte(s)</span><span>Total : <b>' + mt(tot) + ' TND</b></span></div>' : '<div class="dz-aide">Aucun acte réalisé sur cette période.</div>') + '</div>';
      $('dtRImp').disabled = !lignes.length;
    };
    $('dtRImp').onclick = function () {
      var tot = lignes.reduce(function (s, l) { return s + l.prix; }, 0);
      var corps = '<style>@page{size:A4 landscape}</style>' + entete() + '<h1>RELEVÉ D\'ACTES DENTAIRES</h1><div class="sous">Période du ' + dFr($('dtRDu').value) + ' au ' + dFr($('dtRAu').value) + '</div>'
        + '<table><thead><tr><th>Date</th><th>Patient</th><th>Matricule / carnet</th><th>Dent</th><th>Acte</th><th>Code</th><th>Cotation</th><th>Montant</th></tr></thead><tbody>'
        + lignes.map(function (l) { return '<tr><td>' + dFr(l.date) + '</td><td>' + esc(l.nom) + '</td><td>' + esc(l.mat) + '</td><td>' + esc(l.dent) + '</td><td>' + esc(l.libelle) + '</td><td>' + esc(l.code) + '</td><td>' + esc(l.cotation) + '</td><td class="r">' + mt(l.prix) + '</td></tr>'; }).join('')
        + '<tr class="tot"><td colspan="7" class="r">Total</td><td class="r">' + mt(tot) + '</td></tr></tbody></table><div class="lettres">Arrêté à la somme de : <b>' + esc(montantEnLettres(tot)) + '</b>.</div><div class="sig"><div></div><div>Le praticien</div></div>';
      imprimerHtml('Relevé d\'actes', corps);
    };
    $('dtRVoir').onclick();
  }

  // ═════════════ Branchements dans l'application ═════════════
  // Bouton « Dossier dentaire » dans la fiche patient (à côté de l'ordonnance)
  function ajouterBouton() {
    var ord = document.querySelector('button[onclick="ouvrirOrdonnanceConsult()"]');
    if (!ord || $('btnDossierDentaire')) return !!ord;
    var b = document.createElement('button');
    b.id = 'btnDossierDentaire'; b.className = 'btn-primary'; b.type = 'button';
    b.style.cssText = 'background:linear-gradient(135deg,#16205a,#3b4fa8);box-shadow:0 3px 10px rgba(22,32,90,.3)';
    b.innerHTML = '🦷 Dossier dentaire';
    b.onclick = function () { ouvrirDossier(); };
    ord.parentNode.insertBefore(b, ord);
    return true;
  }
  if (!ajouterBouton()) { var essais = 0, it = setInterval(function () { if (ajouterBouton() || ++essais > 40) clearInterval(it); }, 500); }

  // ═════════════ Fiche patient adaptée au cabinet dentaire ═════════════
  // Retirés : onglet « Suivi IMC », boutons « Renouveler » et « Assistant Bilan » (et son bouton flottant),
  // examens médicaux (cardio, ECG, pulmonaire, abdominal, dermato, ostéo, échographies, ORL, BU).
  // Gardés : examen bucco-dentaire (nouvel onglet) ; photo du bilan sanguin et du compte rendu radiologique.
  (function () {
    var st = document.createElement('style');
    st.textContent = '#ctab-imc,#cpanel-imc,button[onclick="renouvelerOrdonnance()"],button[onclick="ouvrirAssistantBilan()"],#fabBilan{display:none!important}'
      + '#examSysTabs .exam-sys-tab:not(#etab-bucco){display:none!important}'
      + '#examSysTabs{justify-content:flex-start!important}#examSysTabs #etab-bucco{flex:0 0 auto!important;width:auto!important;min-width:0!important;background:transparent!important;border:0!important}'
      + '#examSysTabs #etab-bucco .ico-exam{width:62px!important;height:62px!important;max-width:none!important}'
      + '#etab-bucco .ico-exam-bucco{opacity:1!important;filter:none!important}#etab-bucco.active .ico-exam-bucco{box-shadow:0 0 0 3px #1b6ca8,0 2px 7px rgba(22,90,140,.22)!important}'
      + '#examSysTabs #etab-bucco .ico-exam-bucco{background:#eaf4fb url("data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path d="M20 10c-6 0-11 5-11 12 0 7 3 11 4.5 18 1.3 7 1.8 16 6.5 16 4 0 4-11 8-15.5 1.8-2 5.2-2 7 0 4 4.5 4 15.5 8 15.5 4.7 0 5.2-9 6.5-16C51 33 55 29 55 22c0-7-5-12-11-12-5 0-7.5 3-12 3s-7-3-12-3z" fill="#ffffff" stroke="#1b6ca8" stroke-width="3.2" stroke-linejoin="round"/><path d="M24 18c-3 0-5 2-5.5 5" fill="none" stroke="#9cc3e0" stroke-width="3" stroke-linecap="round"/></svg>') + '") center/70% no-repeat!important}';
    document.head.appendChild(st);
  })();
  // ═════════════ Bouton CNAM de la consultation : en dentaire, ne garder que le BS1 (huitaine de soins) ═════════════
  // On masque APCI, AP1, AP4, l'historique et le séparateur ; seul le BS1 — Bulletin de soins reste.
  (function () {
    var st = document.createElement('style');
    st.textContent = '#cnamConsultMenu > button[onclick*="ouvrirCNAMDepuisConsult"],'
      + '#cnamConsultMenu > button[onclick*="ap1"],'
      + '#cnamConsultMenu > button[onclick*="ap4"],'
      + '#cnamConsultMenu > button[onclick*="ouvrirHistoriqueCnamPatient"],'
      + '#cnamConsultMenu > div{display:none!important}'
      // libellé allégé du bouton CNAM : « Huitaine de soins »
      + 'button[onclick^="toggleCnamMenu"]{} ';
    document.head.appendChild(st);
    // Renommer le bouton et l'entrée BS1 pour parler « huitaine de soins » au dentiste
    function renommerCnam() {
      var btn = document.querySelector('button[onclick^="toggleCnamMenu"]');
      if (btn && !btn.dataset.dtRenomme) {
        // garder l'icône éventuelle, remplacer le texte
        btn.innerHTML = '🧾 Huitaine de soins';
        btn.title = 'Huitaine de soins (CNAM dentaire)';
        btn.dataset.dtRenomme = '1';
      }
      var bs1 = document.querySelector('#cnamConsultMenu > button[onclick*="bs1"]');
      if (bs1 && !bs1.dataset.dtRenomme) { bs1.textContent = '🧾 Huitaine de soins (bulletin de soins BS1)'; bs1.dataset.dtRenomme = '1'; }
    }
    renommerCnam();
    var e = 0, it = setInterval(function () { renommerCnam(); if (++e > 40) clearInterval(it); }, 500);
  })();

  var BUCCO = [[1, 'Hygiène bucco-dentaire correcte'], [2, 'Plaque dentaire'], [3, 'Tartre'], [4, 'Gingivite / saignement au sondage'], [5, 'Récessions gingivales'],
    [6, 'Poches parodontales'], [7, 'Mobilité dentaire'], [8, 'Caries visibles'], [9, 'Douleur à la percussion'], [10, 'Tuméfaction / abcès'], [11, 'Fistule'],
    [12, 'Lésion des muqueuses'], [13, 'Halitose'], [14, 'Douleur / bruit de l\'ATM'], [15, 'Limitation de l\'ouverture buccale'], [16, 'Malocclusion'],
    [17, 'Adénopathies cervico-faciales'], [18, 'Prothèse amovible'], [19, 'Examen normal']];
  try { if (typeof _examSysLabels !== 'undefined') _examSysLabels.bucco = { label: 'Bucco-dentaire', items: BUCCO }; } catch (e) {}
  function cocheesBucco() { return [].slice.call(document.querySelectorAll('#epanel-bucco input[type=checkbox]:checked')).map(function (cb) { return cb.id.replace('ec-bucco-', ''); }); }
  function ajouterExamenBucco() {
    var tabs = $('examSysTabs'); if (!tabs) return false;
    if ($('etab-bucco')) return true;
    var premierPanneau = document.querySelector('.exam-sys-panel'); if (!premierPanneau) return false;
    tabs.insertAdjacentHTML('afterbegin', '<button type="button" class="exam-sys-tab exam-tab-ico" id="etab-bucco" onclick="switchExamSys(\'bucco\',this)" data-label="Examen bucco-dentaire" aria-label="Examen bucco-dentaire" title="Examen bucco-dentaire"><span class="ico-exam ico-exam-bucco"></span></button>');
    premierPanneau.insertAdjacentHTML('beforebegin', '<div class="exam-sys-panel" id="epanel-bucco"><div style="font-size:11px;text-transform:uppercase;letter-spacing:.8px;color:var(--gray-mid);margin-bottom:6px;font-weight:600">Examen bucco-dentaire</div><div class="exam-checklist-grid">'
      + BUCCO.map(function (it) { return '<label class="exam-check-item" id="eci-bucco-' + it[0] + '"><input type="checkbox" id="ec-bucco-' + it[0] + '" onchange="onExamCheck(this,\'bucco\')"><span>' + esc(it[1]) + '</span></label>'; }).join('')
      + '</div><div style="font-size:12px;color:#5d6b8a;margin-top:8px">Le détail dent par dent se note dans le <b>🦷 Dossier dentaire</b> (schéma, plan de traitement, devis).</div></div>');
    activerBucco();
    return true;
  }
  function activerBucco() { if (typeof switchExamSys === 'function' && $('etab-bucco')) switchExamSys('bucco', $('etab-bucco')); }
  // Enregistrement, rechargement et effacement de l'examen bucco-dentaire avec la consultation
  if (typeof window.getExamChecks === 'function') {
    var origGet = window.getExamChecks;
    window.getExamChecks = function () { var r = origGet.apply(this, arguments) || {}; var b = cocheesBucco(); if (b.length) r.bucco = b; return r; };
  }
  if (typeof window.clearAllExamChecks === 'function') {
    var origClear = window.clearAllExamChecks;
    window.clearAllExamChecks = function () { var r = origClear.apply(this, arguments); try { _updateExamTabBadge('bucco'); } catch (e) {} return r; };
  }
  ['ouvrirConsultation', 'chargerConsultation'].forEach(function (nom) {
    if (typeof window[nom] !== 'function') return;
    var orig = window[nom];
    window[nom] = function () { var r = orig.apply(this, arguments); ajouterExamenBucco(); activerBucco(); return r; };
  });
  if (!ajouterExamenBucco()) { var essaisB = 0, itB = setInterval(function () { if (ajouterExamenBucco() || ++essaisB > 40) clearInterval(itB); }, 500); }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && $('dtOverlay')) fermer(); });


  // ═════════════ Fiche de consultation du cabinet dentaire ═════════════
  //  • Constantes : on garde température, glycémie, HbA1c ; on retire TA, pouls, poids, taille, SpO2, LDL, HDL ;
  //    on ajoute GB, TP et INR (enregistrés avec la consultation dans exam_checks._bioDent).
  //  • Motif : Consultation, Contrôle et les actes dentaires du catalogue (le prix de l'acte remplit le total).
  //  • Odontogramme directement dans la fiche, et radiographies (panoramique…) du patient.
  //  • Total : pas de bouton « envoyer le montant à la secrétaire ».
  (function () {
    var st = document.createElement('style');
    st.textContent = '#vbox-TA,#vbox-Pouls,#vbox-Poids,#vbox-Taille,#vbox-SatO2,#vbox-LDL,#vbox-HDL,#btnNoteSecretaire{display:none!important}'
      + '.dent-fiche{margin:14px 0 6px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:16px;padding:14px 14px 4px}'
      + '.dent-fiche-tete{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px}'
      + '.dent-fiche-tete b{font-size:12.5px;text-transform:uppercase;letter-spacing:1px;color:#16205a}'
      + '.dent-fiche .dz-carte{padding:12px 12px;margin-bottom:12px}.dent-fiche .dz-outil{padding:5px 9px;font-size:12px}'
      + '.dent-radios{display:flex;gap:10px;flex-wrap:wrap;align-items:stretch}'
      + '.dent-radio{width:200px;border:1px solid #e2e8f0;border-radius:12px;background:#fff;overflow:hidden;cursor:pointer;display:flex;flex-direction:column}'
      + '.dent-radio:hover{border-color:#16205a;box-shadow:0 0 0 2px rgba(22,32,90,.12)}'
      + '.dent-radio img{width:100%;height:100px;object-fit:cover;background:#0b0f19;display:block}'
      + '.dent-radio div{padding:6px 9px;font-size:12px;color:#334155}.dent-radio small{color:#64748b}'
      + '.dent-ajout{width:200px;min-height:132px;border:2px dashed #cbd5e1;border-radius:12px;background:#fff;color:#16205a;font:600 13px inherit;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;text-align:center;padding:8px}'
      + '.dent-ajout:hover,.dent-ajout.survol{border-color:#16205a;background:#f1f5ff}'
      + '#dtVisio{position:fixed;inset:0;z-index:2147483100;background:#eef2f7;display:flex;flex-direction:column;color:#0f172a;font-family:inherit}'
      + '#dtVisio .barre{display:flex;align-items:center;gap:12px;padding:10px 16px;background:#fff;border-bottom:1px solid #e2e8f0;flex-wrap:wrap;font-size:13px;color:#334155}'
      + '#dtVisio .barre b{color:#16205a}#dtVisio .barre button{border:0;border-radius:9px;padding:7px 12px;background:#eef2f7;color:#16205a;font:600 13px inherit;cursor:pointer}'
      + '#dtVisio .barre button.rouge{background:#fee2e2;color:#b91c1c}#dtVisio .barre input[type=range]{width:110px}'
      + '#dtVisio .zone{flex:1;overflow:hidden;position:relative;cursor:grab}#dtVisio .zone.tire{cursor:grabbing}'
      + '#dtVisio .zone img{position:absolute;left:0;top:0;transform-origin:0 0;user-select:none;-webkit-user-drag:none;max-width:none}';
    document.head.appendChild(st);
  })();

  // ── Biologie utile en chirurgie dentaire : GB, TP, INR ──
  var BIO = [
    { k: 'GB', lib: '🩸 GB', unite: 'G/L', ph: '7', min: 4, max: 10, aide: 'Globules blancs (normale 4 à 10 G/L)' },
    { k: 'TP', lib: '⏱ TP', unite: '%', ph: '90', min: 70, max: 100, aide: 'Taux de prothrombine (normale 70 à 100 %)' },
    { k: 'INR', lib: '🧪 INR', unite: '', ph: '1.0', min: 0.8, max: 1.2, aide: 'INR (normale 0,8 à 1,2 sans anticoagulant ; sous AVK, comparer à la cible du patient)' },
  ];
  function statutBio(b) {
    var el = $('v' + b.k), s = $('vstatus-' + b.k), box = $('vbox-' + b.k); if (!el || !s) return;
    var v = String(el.value || '').trim(); box.className = 'vital-box'; s.className = 'vital-status'; s.textContent = '';
    if (!v) return;
    var n = num(v);
    if (!n && v !== '0') { s.textContent = '?'; return; }
    if (n < b.min) { s.textContent = '↓ bas'; s.style.color = '#b45309'; box.style.borderColor = '#f59e0b'; }
    else if (n > b.max) { s.textContent = '↑ élevé'; s.style.color = '#b91c1c'; box.style.borderColor = '#ef4444'; }
    else { s.textContent = 'normal'; s.style.color = '#0f766e'; box.style.borderColor = '#10b981'; }
  }
  function ajouterBio() {
    var grille = document.querySelector('.consult-vitals'); if (!grille) return false;
    if ($('vbox-GB')) return true;
    grille.insertAdjacentHTML('beforeend', BIO.map(function (b) {
      return '<div class="vital-box" id="vbox-' + b.k + '" title="' + esc(b.aide) + '" style="border:1.5px solid rgba(22,32,90,.25)"><div class="vital-label" style="color:#16205a">' + b.lib + '</div>'
        + '<input class="vital-input" id="v' + b.k + '" placeholder="' + b.ph + '" inputmode="decimal" style="font-size:22px"><div class="vital-unit">' + (b.unite || '&nbsp;') + '</div><div class="vital-status" id="vstatus-' + b.k + '"></div></div>';
    }).join(''));
    BIO.forEach(function (b) { $('v' + b.k).addEventListener('input', function () { statutBio(b); }); });
    return true;
  }
  function lireBio() { var o = {}; BIO.forEach(function (b) { var el = $('v' + b.k); var v = el ? String(el.value || '').trim().replace(',', '.') : ''; if (v) o[b.k.toLowerCase()] = v; }); return o; }
  function ecrireBio(o) { o = o || {}; BIO.forEach(function (b) { var el = $('v' + b.k); if (el) { el.value = o[b.k.toLowerCase()] || ''; statutBio(b); } }); }
  if (typeof window.getExamChecks === 'function') {
    var getAvecBio = window.getExamChecks;
    window.getExamChecks = function () { var r = getAvecBio.apply(this, arguments) || {}; var b = lireBio(); if (Object.keys(b).length) r._bioDent = b; return r; };
  }

  // ── Motif de consultation : Consultation, Contrôle et actes dentaires ──
  var motifsPrets = false;
  async function preparerMotifs(valeur) {
    var sel = $('consultMotif'); if (!sel) return;
    if (!motifsPrets) {
      try { await chargerCatalogue(); } catch (e) {}
      var cats = {};
      (catalogue || []).forEach(function (a) { if (!a.libelle) return; (cats[a.categorie || 'Actes'] = cats[a.categorie || 'Actes'] || []).push(a); });
      sel.innerHTML = '<option value="Consultation">Consultation</option><option value="Contrôle">Contrôle</option>'
        + Object.keys(cats).map(function (c) {
          return '<optgroup label="' + esc(c) + '">' + cats[c].map(function (a) { return '<option value="' + esc(a.libelle) + '" data-prix="' + esc(a.prix || '') + '">' + esc(a.libelle) + '</option>'; }).join('') + '</optgroup>';
        }).join('');
      sel.addEventListener('change', function () {
        var o = sel.options[sel.selectedIndex]; var prix = o && o.getAttribute('data-prix');
        var champ = $('consultPrix');
        if (prix && num(prix) && champ) { champ.value = String(num(prix)); champ.dispatchEvent(new Event('input')); }
      });
      motifsPrets = true;
    }
    if (valeur === undefined) { sel.selectedIndex = 0; return; }
    // Consultation ancienne au motif d'un autre libellé : le motif est gardé tel quel
    var trouve = [].some.call(sel.options, function (o) { return o.value === valeur; });
    if (!trouve && valeur) sel.insertAdjacentHTML('beforeend', '<option value="' + esc(valeur) + '">' + esc(valeur) + '</option>');
    sel.value = valeur || 'Consultation';
  }

  // ── Odontogramme et radiographies dans la fiche ──
  function ajouterSectionFiche() {
    if ($('dentFiche')) return true;
    var exam = document.querySelector('.exam-checklist-wrap'); if (!exam) return false;
    exam.insertAdjacentHTML('afterend', '<div class="dent-fiche" id="dentFiche">'
      + '<div class="dent-fiche-tete"><span class="dz-aide">🦷 Odontogramme du patient : chaque clic est enregistré tout de suite dans son dossier.</span>'
      + '<button type="button" class="dz-btn sec" id="dfDossier" style="margin-left:auto">Plan de traitement, devis et paiements</button></div>'
      + '<div id="dtInline"></div>'
      + '<div class="dent-fiche-tete" style="margin-top:4px"><b>📷 Radiographies</b><span class="dz-aide">Panoramique, rétro-alvéolaire… : glissez l\'image ici, collez-la (Ctrl+V) ou choisissez le fichier.</span></div>'
      + '<div class="dent-radios" id="dfRadios"></div>'
      + '<input type="file" id="dfRadioFichier" accept="image/*" multiple style="display:none"></div>');
    $('dfDossier').onclick = function () { ouvrirDossier(); };
    $('dfRadioFichier').onchange = function () { var f = [].slice.call(this.files || []); this.value = ''; ajouterRadios(f); };
    return true;
  }
  var montage = 0;
  async function monterFiche() {
    if (!ajouterSectionFiche()) return;
    var p = patientCourant(); if (!p || !p.id) return;
    if ($('dtOverlay')) return;
    injecterCss();
    var jeton = ++montage;
    var inl = $('dtInline');
    inl.innerHTML = '<div class="dz-corps" id="dtInlineCorps" style="padding:0"><div class="dz-aide" style="padding:10px">Chargement de l\'odontogramme…</div></div>';
    var E = { p: p, dents: {}, denture: 'permanente', plans: [], paiements: [], plan: null, outil: 'carie', choix: new Set(), onglet: 'schema', historique: [], dentActive: null, inline: true };
    try {
      var r = await Promise.all([
        q(sb.from('dent_dents').select('*').eq('patient_id', p.id)),
        q(sb.from('dent_plans').select('*').eq('patient_id', p.id).order('created_at')),
        chargerCatalogue(),
      ]);
      if (jeton !== montage || $('dtOverlay')) return;
      E.ligneDents = (r[0] || [])[0] || null;
      E.dents = (E.ligneDents && E.ligneDents.dents) || {};
      var age = Number(p.age) || 0, L0 = E.ligneDents || {};
      E.denture = DISPOSITIONS[L0.denture] ? L0.denture : L0.lait ? 'mixte' : (age && age < 6) ? 'temporaire' : (age && age < 12) ? 'mixte' : 'permanente';
      E.plans = (r[1] || []).map(normPlan);
      E.plan = E.plans.filter(function (x) { return x.statut !== 'refuse'; }).slice(-1)[0] || E.plans.slice(-1)[0] || null;
      D = E; rendre();
    } catch (e) { if (jeton === montage) inl.innerHTML = '<div class="dz-carte" style="color:#b91c1c">Odontogramme non chargé : ' + esc(e.message) + '</div>'; }
    chargerRadios(p, jeton);
  }
  window.__dentMonterFiche = monterFiche;

  // Radiographies : image réduite (2600 px au plus) et vignette, enregistrées dans dent_radios
  var TYPES_RADIO = [['panoramique', 'Panoramique'], ['retro', 'Rétro-alvéolaire'], ['occlusal', 'Occlusal'], ['cbct', 'Coupe CBCT'], ['photo', 'Photo intrabuccale'], ['autre', 'Autre cliché']];
  var nomType = function (k) { var t = TYPES_RADIO.filter(function (x) { return x[0] === k; })[0]; return t ? t[1] : 'Cliché'; };
  var radios = [];
  async function chargerRadios(p, jeton) {
    var zone = $('dfRadios'); if (!zone) return;
    try {
      var l = await q(sb.from('dent_radios').select('id, patient_id, date_iso, type, note, miniature').eq('patient_id', p.id).order('date_iso', { ascending: false }));
      if (jeton !== montage) return;
      radios = l || [];
    } catch (e) { radios = []; }
    dessinerRadios();
  }
  function dessinerRadios() {
    var zone = $('dfRadios'); if (!zone) return;
    zone.innerHTML = radios.map(function (r) {
      return '<div class="dent-radio" data-radio="' + esc(r.id) + '" title="Ouvrir"><img src="' + esc(r.miniature || '') + '" alt=""><div><b>' + esc(nomType(r.type)) + '</b><br><small>' + esc(dFr(r.date_iso)) + (r.note ? ' · ' + esc(r.note) : '') + '</small></div></div>';
    }).join('') + '<button type="button" class="dent-ajout" id="dfAjoutRadio"><span style="font-size:24px">＋</span>Ajouter une radiographie<span class="dz-aide" style="font-weight:400">panoramique ou autre</span></button>';
    zone.querySelectorAll('[data-radio]').forEach(function (el) { el.onclick = function () { voirRadio(el.dataset.radio); }; });
    var aj = $('dfAjoutRadio');
    aj.onclick = function () { $('dfRadioFichier').click(); };
    ['dragenter', 'dragover'].forEach(function (ev) { zone.addEventListener(ev, function (e) { e.preventDefault(); aj.classList.add('survol'); }); });
    zone.addEventListener('dragleave', function () { aj.classList.remove('survol'); });
    zone.addEventListener('drop', function (e) { e.preventDefault(); aj.classList.remove('survol'); ajouterRadios([].slice.call((e.dataTransfer && e.dataTransfer.files) || [])); });
  }
  document.addEventListener('paste', function (e) {
    if (!$('dentFiche') || !$('dentFiche').offsetParent) return;
    var t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    var f = [].slice.call((e.clipboardData && e.clipboardData.files) || []).filter(function (x) { return /^image\//.test(x.type); });
    if (f.length) { e.preventDefault(); ajouterRadios(f); }
  });
  function chargerImage(fichier) {
    return new Promise(function (ok, ko) {
      var url = URL.createObjectURL(fichier), img = new Image();
      img.onload = function () { URL.revokeObjectURL(url); ok(img); };
      img.onerror = function () { URL.revokeObjectURL(url); ko(new Error('Image illisible (formats acceptés : JPEG, PNG, WebP…)')); };
      img.src = url;
    });
  }
  function reduire(img, maxi, qualite) {
    var w = img.naturalWidth, h = img.naturalHeight, k = Math.min(1, maxi / Math.max(w, h));
    var c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
    var x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', qualite);
  }
  async function ajouterRadios(fichiers) {
    fichiers = (fichiers || []).filter(function (f) { return /^image\//.test(f.type); });
    var p = patientCourant(); if (!fichiers.length || !p) return;
    var type = await demanderType(fichiers.length);
    if (!type) return;
    for (var i = 0; i < fichiers.length; i++) {
      try {
        var img = await chargerImage(fichiers[i]);
        var ligne = { patient_id: p.id, date_iso: aujourdhui(), type: type.type, note: type.note, image: reduire(img, 2600, 0.88), miniature: reduire(img, 420, 0.72) };
        var ins = await q(sb.from('dent_radios').insert(ligne).select('id, patient_id, date_iso, type, note, miniature').single());
        radios.unshift(ins || ligne);
      } catch (e) { toast('Radiographie non enregistrée : ' + e.message, 'error'); }
    }
    dessinerRadios();
    toast(fichiers.length > 1 ? fichiers.length + ' radiographies ajoutées au dossier' : 'Radiographie ajoutée au dossier');
  }
  // Petite fenêtre : type de cliché et remarque
  function demanderType(n) {
    return new Promise(function (fin) {
      var o = document.createElement('div'); o.id = 'dtVisio'; o.style.background = 'rgba(15,23,42,.45)'; o.style.alignItems = 'center'; o.style.justifyContent = 'center';
      o.innerHTML = '<div style="background:#fff;color:#0f172a;border-radius:16px;padding:20px 22px;width:min(420px,92vw);box-shadow:0 30px 80px rgba(0,0,0,.3)">'
        + '<div style="font-weight:700;font-size:16px;color:#16205a;margin-bottom:12px">' + (n > 1 ? n + ' images à ajouter' : 'Ajouter la radiographie') + '</div>'
        + '<div class="dz-aide" style="margin-bottom:4px">Type de cliché</div><select class="dz-in" id="dtTypeRadio" style="width:100%">' + TYPES_RADIO.map(function (t) { return '<option value="' + t[0] + '">' + t[1] + '</option>'; }).join('') + '</select>'
        + '<div class="dz-aide" style="margin:10px 0 4px">Remarque (facultatif)</div><input class="dz-in" id="dtNoteRadio" placeholder="ex. bilan initial, contrôle 36…" style="width:100%;box-sizing:border-box">'
        + '<div class="dz-ligne" style="justify-content:flex-end;margin-top:16px"><button class="dz-btn sec" id="dtTypeNon">Annuler</button><button class="dz-btn" id="dtTypeOui">Ajouter</button></div></div>';
      document.body.appendChild(o);
      var finir = function (v) { o.remove(); fin(v); };
      $('dtTypeOui').onclick = function () { finir({ type: $('dtTypeRadio').value, note: $('dtNoteRadio').value.trim().slice(0, 80) }); };
      $('dtTypeNon').onclick = function () { finir(null); };
      $('dtNoteRadio').onkeydown = function (e) { if (e.key === 'Enter') $('dtTypeOui').click(); };
      o.addEventListener('mousedown', function (e) { if (e.target === o) finir(null); });
    });
  }
  // Visionneuse : zoom (molette), déplacement (glisser), luminosité, contraste, négatif
  async function voirRadio(id) {
    var r = radios.filter(function (x) { return String(x.id) === String(id); })[0]; if (!r) return;
    var o = document.createElement('div'); o.id = 'dtVisio';
    o.innerHTML = '<div class="barre"><b>' + esc(nomType(r.type)) + '</b><span style="color:#94a3b8">' + esc(dFr(r.date_iso)) + (r.note ? ' · ' + esc(r.note) : '') + '</span>'
      + '<span style="margin-left:auto">Luminosité</span><input type="range" id="vxLum" min="40" max="200" value="100">'
      + '<span>Contraste</span><input type="range" id="vxCon" min="40" max="250" value="100">'
      + '<button id="vxNeg">Négatif</button><button id="vxAjuster">Ajuster</button><button id="vxPlus">＋</button><button id="vxMoins">－</button>'
      + '<button class="rouge" id="vxSup">Supprimer</button><button id="vxFermer">Fermer ✕</button></div>'
      + '<div class="zone" id="vxZone"><div style="padding:30px;color:#64748b">Chargement…</div></div>';
    document.body.appendChild(o);
    var fermerV = function () { o.remove(); document.removeEventListener('keydown', clavier); };
    var clavier = function (e) { if (e.key === 'Escape') fermerV(); };
    document.addEventListener('keydown', clavier);
    $('vxFermer').onclick = fermerV;
    $('vxSup').onclick = async function () {
      if (!confirm('Supprimer définitivement cette radiographie du dossier ?')) return;
      try { await q(sb.from('dent_radios').delete().eq('id', r.id)); radios = radios.filter(function (x) { return x !== r; }); dessinerRadios(); fermerV(); toast('Radiographie supprimée'); }
      catch (e) { toast(e.message, 'error'); }
    };
    var ligne;
    try { ligne = (await q(sb.from('dent_radios').select('image').eq('id', r.id)) || [])[0]; } catch (e) {}
    var zone = $('vxZone'); if (!zone) return;
    if (!ligne || !ligne.image) { zone.innerHTML = '<div style="padding:30px;color:#b91c1c">Image introuvable.</div>'; return; }
    zone.innerHTML = '<img id="vxImg" alt="">';
    var img = $('vxImg'), z = 1, x = 0, y = 0, neg = false;
    var appliquerV = function () {
      img.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + z + ')';
      img.style.filter = 'brightness(' + $('vxLum').value / 100 + ') contrast(' + $('vxCon').value / 100 + ')' + (neg ? ' invert(1)' : '');
    };
    var ajuster = function () { var W = zone.clientWidth, H = zone.clientHeight; z = Math.min(W / img.naturalWidth, H / img.naturalHeight); x = (W - img.naturalWidth * z) / 2; y = (H - img.naturalHeight * z) / 2; appliquerV(); };
    img.onload = ajuster; img.src = ligne.image;
    var zoomer = function (f, cx, cy) { cx = cx == null ? zone.clientWidth / 2 : cx; cy = cy == null ? zone.clientHeight / 2 : cy; var nz = Math.max(0.05, Math.min(12, z * f)); x = cx - (cx - x) * nz / z; y = cy - (cy - y) * nz / z; z = nz; appliquerV(); };
    zone.addEventListener('wheel', function (e) { e.preventDefault(); var b = zone.getBoundingClientRect(); zoomer(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX - b.left, e.clientY - b.top); }, { passive: false });
    var tire = null;
    zone.addEventListener('mousedown', function (e) { tire = { sx: e.clientX, sy: e.clientY, x: x, y: y }; zone.classList.add('tire'); });
    window.addEventListener('mousemove', function (e) { if (!tire) return; x = tire.x + e.clientX - tire.sx; y = tire.y + e.clientY - tire.sy; appliquerV(); });
    window.addEventListener('mouseup', function () { tire = null; if (zone) zone.classList.remove('tire'); });
    $('vxLum').oninput = $('vxCon').oninput = appliquerV;
    $('vxNeg').onclick = function () { neg = !neg; appliquerV(); };
    $('vxAjuster').onclick = ajuster;
    $('vxPlus').onclick = function () { zoomer(1.3); };
    $('vxMoins').onclick = function () { zoomer(1 / 1.3); };
  }

  // ── Branchement sur l'ouverture et le rechargement d'une consultation ──
  function preparerFiche() { ajouterBio(); ajouterSectionFiche(); }
  if (typeof window.ouvrirConsultation === 'function') {
    var ouvrirAvant = window.ouvrirConsultation;
    window.ouvrirConsultation = function () {
      var r = ouvrirAvant.apply(this, arguments);
      try { preparerFiche(); ecrireBio({}); preparerMotifs(); monterFiche(); } catch (e) { console.error(e); }
      return r;
    };
  }
  if (typeof window.chargerConsultation === 'function') {
    var chargerAvant = window.chargerConsultation;
    window.chargerConsultation = function (cIdx) {
      var r = chargerAvant.apply(this, arguments);
      try {
        preparerFiche();
        var p = patientCourant(), c = p && p.consultations && p.consultations[cIdx];
        ecrireBio(c && c.examChecks && c.examChecks._bioDent);
        preparerMotifs(c ? (c.motif || 'Consultation') : undefined);
      } catch (e) { console.error(e); }
      return r;
    };
  }
  // Historique : GB, TP, INR affichés sur la carte de la consultation
  if (typeof window.renderConsultHistory === 'function') {
    var histAvant = window.renderConsultHistory;
    window.renderConsultHistory = function () {
      var r = histAvant.apply(this, arguments);
      try {
        var p = patientCourant(), cs = (p && p.consultations) || [], cartes = document.querySelectorAll('.hist-card');
        cs.forEach(function (c, i) {
          var b = c.examChecks && c.examChecks._bioDent, carte = cartes[cs.length - 1 - i];
          if (!b || !carte || carte.querySelector('.bio-dent')) return;
          var t = ['gb', 'tp', 'inr'].filter(function (k) { return b[k]; }).map(function (k) { return k.toUpperCase() + ' ' + String(b[k]).replace('.', ',') + (k === 'gb' ? ' G/L' : k === 'tp' ? ' %' : ''); });
          if (t.length) carte.insertAdjacentHTML('beforeend', '<div class="bio-dent" style="font-size:11.5px;color:#16205a;margin-top:4px">🧪 ' + esc(t.join(' · ')) + '</div>');
        });
      } catch (e) {}
      return r;
    };
  }
  window.__dentFiche = { monter: monterFiche, radios: function () { return radios; }, ajouterRadios: ajouterRadios, lireBio: lireBio };

  // ═════════════ Contrôle dentaire : satisfaction esthétique et fonctionnelle (remplace « stable ») ═════════════
  // On retire l'option « stable » du select d'évolution clinique (sans sens en odontologie),
  // et on ajoute deux appréciations enregistrées dans exam_checks._dentSatisf.
  (function () {
    var SAT = [['', '— Non précisée —'], ['satisfait', '😊 Satisfaisant'], ['non', '😐 Non satisfaisant']];
    function opts(val) { return SAT.map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === (val || '') ? ' selected' : '') + '>' + o[1] + '</option>'; }).join(''); }
    function retirerStable() {
      var sel = document.getElementById('consultEvolStatut');
      if (!sel) return;
      var o = sel.querySelector('option[value="stable"]');
      if (o) o.remove();
    }
    function injecter() {
      var bloc = document.getElementById('consultEvolBlock');
      if (!bloc) return false;
      retirerStable();
      if (document.getElementById('dentSatisfBloc')) return true;
      bloc.insertAdjacentHTML('beforeend',
        '<div id="dentSatisfBloc" style="display:flex;gap:10px;flex-wrap:wrap;margin-top:10px">'
        + '<label style="flex:1 1 230px;min-width:0"><span class="dz-aide" style="display:block;margin-bottom:3px">🪞 Résultat esthétique</span>'
        + '<select class="form-select" id="dentSatisfEsth" style="width:100%">' + opts('') + '</select></label>'
        + '<label style="flex:1 1 230px;min-width:0"><span class="dz-aide" style="display:block;margin-bottom:3px">🦷 Résultat fonctionnel</span>'
        + '<select class="form-select" id="dentSatisfFonc" style="width:100%">' + opts('') + '</select></label>'
        + '</div>');
      return true;
    }
    function lire() {
      var e = document.getElementById('dentSatisfEsth'), f = document.getElementById('dentSatisfFonc');
      var esth = e ? e.value : '', fonc = f ? f.value : '';
      if (!esth && !fonc) return null;
      return { esthetique: esth, fonctionnel: fonc };
    }
    function restaurer(s) {
      var e = document.getElementById('dentSatisfEsth'), f = document.getElementById('dentSatisfFonc');
      if (e) e.value = s && s.esthetique ? s.esthetique : '';
      if (f) f.value = s && s.fonctionnel ? s.fonctionnel : '';
    }
    // getExamChecks : ajoute _dentSatisf
    if (typeof window.getExamChecks === 'function') {
      var g0 = window.getExamChecks;
      window.getExamChecks = function () { var r = g0.apply(this, arguments) || {}; var s = lire(); if (s) r._dentSatisf = s; return r; };
    }
    // Ouverture / rechargement : injecter les champs, puis restaurer la valeur de la consultation chargée
    if (typeof window.ouvrirConsultation === 'function') {
      var o0 = window.ouvrirConsultation;
      window.ouvrirConsultation = function () { var r = o0.apply(this, arguments); try { injecter(); restaurer(null); } catch (e) {} return r; };
    }
    if (typeof window.chargerConsultation === 'function') {
      var c0 = window.chargerConsultation;
      window.chargerConsultation = function (cIdx) {
        var r = c0.apply(this, arguments);
        try { injecter(); var p = (typeof patientCourant === 'function') && patientCourant(); var c = p && p.consultations && p.consultations[cIdx]; restaurer(c && c.examChecks && c.examChecks._dentSatisf); } catch (e) {}
        return r;
      };
    }
    // Carte d'historique : pastille satisfaction
    if (typeof window.renderConsultHistory === 'function') {
      var h0 = window.renderConsultHistory;
      window.renderConsultHistory = function () {
        var r = h0.apply(this, arguments);
        try {
          var p = (typeof patientCourant === 'function') && patientCourant(), cs = (p && p.consultations) || [], cartes = document.querySelectorAll('.hist-card');
          cs.forEach(function (c, i) {
            var s = c.examChecks && c.examChecks._dentSatisf, carte = cartes[cs.length - 1 - i];
            if (!s || !carte || carte.querySelector('.dent-satisf')) return;
            var txt = [];
            if (s.esthetique) txt.push('Esthétique : ' + (s.esthetique === 'satisfait' ? 'satisfaisant' : 'non satisfaisant'));
            if (s.fonctionnel) txt.push('Fonctionnel : ' + (s.fonctionnel === 'satisfait' ? 'satisfaisant' : 'non satisfaisant'));
            if (txt.length) carte.insertAdjacentHTML('beforeend', '<div class="dent-satisf" style="font-size:11.5px;color:#16205a;margin-top:4px">🪞 ' + esc(txt.join(' · ')) + '</div>');
          });
        } catch (e) {}
        return r;
      };
    }
    // Premier passage (si une fiche est déjà ouverte)
    injecter();
    var n = 0, it = setInterval(function () { if (injecter() || ++n > 40) { /* garder le retrait de stable actif */ retirerStable(); if (n > 40) clearInterval(it); } }, 500);
  })();

  // ═════════════ Filtre de la liste des patients : actes terminés / non terminés (dentaire) ═════════════
  (function () {
    // Cache : pour chaque patient, a-t-il au moins un acte, et un acte non terminé ?
    var etatActe = {}; // { patientId : { aActe:bool, enCours:bool } }
    async function chargerEtatActes() {
      try {
        var plans = await q(sb.from('dent_plans').select('patient_id,statut,actes'));
        var m = {};
        (plans || []).forEach(function (pl) {
          var id = String(pl.patient_id); if (!id) return;
          var e = m[id] = m[id] || { aActe: false, enCours: false };
          var actif = pl.statut !== 'refuse'; // un plan refusé ne compte pas
          (pl.actes || []).forEach(function (a) {
            e.aActe = true;
            if (actif && !a.fait) e.enCours = true;
          });
        });
        etatActe = m;
      } catch (e) { etatActe = {}; }
    }
    function etatDe(p) { return etatActe[String(p && p.id)] || { aActe: false, enCours: false }; }

    // Boutons de filtre insérés dans la page patients (dentaire seulement)
    function injecterBoutons() {
      var cont = document.getElementById('groupes-filter-buttons');
      if (!cont || document.getElementById('dentActeFiltres')) return !!cont;
      var row = document.createElement('div');
      row.id = 'dentActeFiltres';
      row.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px';
      var mk = function (val, lib, couleur) {
        return '<button type="button" data-acte="' + val + '" onclick="window.__dentFiltreActe(\'' + val + '\')" style="padding:6px 12px;border-radius:8px;border:1.5px solid ' + couleur + ';background:' + (val === 'all' ? couleur : 'white') + ';color:' + (val === 'all' ? 'white' : couleur) + ';cursor:pointer;font-weight:600;font-size:12px">' + lib + '</button>';
      };
      row.innerHTML = '<span style="font-size:11px;color:#64748b;align-self:center;margin-right:2px">Actes :</span>'
        + mk('all', 'Tous', '#16205a') + mk('encours', '🟠 En cours', '#f39c12') + mk('fini', '🟢 Terminés', '#27ae60');
      cont.parentNode.insertBefore(row, cont.nextSibling);
      return true;
    }

    window.__dentFiltreActe = function (val) {
      try { _filtreChoisi = true; } catch (e) {}   // le filtre reste en place quand la liste est actualisée
      if (typeof window._patientCurrentFilter === 'object' && window._patientCurrentFilter) window._patientCurrentFilter.acte = val;
      else if (typeof _patientCurrentFilter === 'object') _patientCurrentFilter.acte = val;
      document.querySelectorAll('#dentActeFiltres [data-acte]').forEach(function (b) {
        var on = b.dataset.acte === val;
        var coul = b.dataset.acte === 'encours' ? '#f39c12' : b.dataset.acte === 'fini' ? '#27ae60' : '#16205a';
        b.style.background = on ? coul : 'white'; b.style.color = on ? 'white' : coul;
      });
      if (typeof _applyPatientFilters === 'function') _applyPatientFilters();
    };

    // On enveloppe _applyPatientFilters pour filtrer aussi par état d'acte
    function brancherFiltre() {
      if (typeof window._applyPatientFilters !== 'function' || window._applyPatientFilters.__dentWrap) return false;
      var orig = window._applyPatientFilters;
      var wrap = function () {
        var f = (typeof _patientCurrentFilter === 'object' && _patientCurrentFilter) ? _patientCurrentFilter : null;
        var acte = f && f.acte ? f.acte : 'all';
        if (acte === 'all') return orig.apply(this, arguments);
        // Filtrage par état d'acte : on masque temporairement via un pré-filtre de la liste rendue.
        // Comme _applyPatientFilters lit la variable globale `patients`, on filtre en enveloppant renderPatientsGrid.
        var origRender = window.renderPatientsGrid;
        window.renderPatientsGrid = function (list) {
          var sousListe = (list || []).filter(function (p) {
            var e = etatDe(p);
            if (acte === 'encours') return e.enCours;
            if (acte === 'fini') return e.aActe && !e.enCours;
            return true;
          });
          window.renderPatientsGrid = origRender;
          return origRender.call(this, sousListe);
        };
        var r = orig.apply(this, arguments);
        window.renderPatientsGrid = origRender;
        return r;
      };
      wrap.__dentWrap = true;
      window._applyPatientFilters = wrap;
      return true;
    }

    // Mise en place : charger l'état, injecter les boutons, brancher le filtre, et rafraîchir à l'ouverture de la page patients
    function initFiltre() { injecterBoutons(); brancherFiltre(); }
    chargerEtatActes().then(function () { initFiltre(); if (typeof _applyPatientFilters === 'function') { try { _applyPatientFilters(); } catch (e) {} } });
    var n = 0, it = setInterval(function () { initFiltre(); if (++n > 40) clearInterval(it); }, 500);
    // Recharger l'état des actes quand on revient sur la liste des patients (après avoir modifié un plan)
    if (typeof window.showPage === 'function') {
      var sp0 = window.showPage;
      window.showPage = function (page) {
        var r = sp0.apply(this, arguments);
        if (page === 'patients') { chargerEtatActes().then(function () { initFiltre(); }); }
        return r;
      };
    }
    window.__dentActes = { recharger: chargerEtatActes, etat: function () { return etatActe; } };
  })();

  // ═════════════ Fiches d'éducation dentaires (FR + arabe tunisien) ═════════════
  var FICHES_DENT = {
    dent_extraction: {
      pathologie: 'dentaire', icon: '🦷', color: '#b45309',
      title_fr: 'Après une extraction dentaire', title_ar: 'بعد قلع السنة',
      intro_fr: 'Les bons gestes après une extraction pour une cicatrisation rapide et sans complication.',
      intro_ar: 'الحركات الصحيحة بعد قلع السنة باش يبرا الجرح بسرعة وبلا مشاكل.',
      sections: [
        { title_ar: '🩸 أول ساعتين', items_ar: [
          'عض على القطنة بقوة لمدة 30 إلى 45 دقيقة باش يوقف الدم',
          'ما تبصقش وما تمصّش (لا سيجارة لا شلومة) باش ما يطيحش الخثرة',
          'إذا تواصل نزيف الدم، بدّل القطنة وعض مرة أخرى 30 دقيقة',
          'ما تحلّش فمك بالماء في النهار الأول' ] },
        { title_ar: '🍲 الماكلة والشراب', items_ar: [
          'استنى باش يبرد الفم قبل ما تاكل',
          'ماكلة باردة أو فاترة ولينة (ياغورت، شربة فاترة، بطاطا مهروسة)',
          'تجنب الماكل السخون، الحار والقاسي في أول يومين',
          'ماضغ من الجهة الأخرى' ] },
        { title_ar: '💊 الوجيعة والعناية', items_ar: [
          'اشرب الدواء اللي وصفهولك الطبيب في وقته',
          'بعد 24 ساعة: مضمضة خفيفة بالماء الفاتر والملح (معلقة صغيرة في كاس ماء) 2-3 مرات في النهار',
          'فمّة شوية تورم: حطّ تلج من برّة على الخد (15 دقيقة)',
          'نظّف سنانك عادي لكن بلطف حذو مكان القلع' ] },
        { title_ar: '⚠️ ارجع للطبيب إذا', items_ar: [
          'نزيف دم قوي ما يوقفش بعد ساعتين',
          'وجيعة قوية تزيد بعد 3 أيام (خطر التهاب السنخ)',
          'تورم كبير، حمى، أو صعوبة في الفتح والبلع' ] }
      ]
    },
    dent_hygiene: {
      pathologie: 'dentaire', icon: '🪥', color: '#0ea5a4',
      title_fr: 'Hygiène bucco-dentaire', title_ar: 'نظافة الفم والسنان',
      intro_fr: 'Un brossage efficace et régulier prévient caries, gingivite et perte des dents.',
      intro_ar: 'تنظيف منتظم ومليح للسنان يحميك من التسوّس، التهاب اللثة وطيحان السنان.',
      sections: [
        { title_ar: '🪥 التنظيف بالفرشة', items_ar: [
          'نظّف سنانك مرتين في النهار على الأقل: الصباح وقبل النوم',
          'الفرشة الليلية هي الأهم — ما تنساهاش',
          'استعمل معجون فيه الفلور',
          'نظّف 2 دقايق، كل السنان: برّة، داخل، وفوق',
          'بدّل الفرشة كل 3 شهور، ووقت تولّي شعرها مفركح' ] },
        { title_ar: '🧵 بين السنان', items_ar: [
          'استعمل خيط السنان مرة في النهار باش تنقّي بين السنان',
          'ولا استعمل فرشة صغيرة بين السنان كيف قاللك الطبيب' ] },
        { title_ar: '🥤 نصائح', items_ar: [
          'نقّص من السكر والمشروبات الغازية والحلويات',
          'ما تنظّفش سنانك مباشرة بعد ماكل أو شراب حامض — استنى نص ساعة',
          'زيارة طبيب الأسنان مرة في العام للفحص والتنظيف' ] }
      ]
    },
    dent_parodontite: {
      pathologie: 'dentaire', icon: '🦠', color: '#be123c',
      title_fr: 'Gingivite et parodontite', title_ar: 'التهاب اللثة',
      intro_fr: 'Après un détartrage ou un surfaçage, l\'entretien quotidien est essentiel pour stabiliser la maladie.',
      intro_ar: 'بعد التنظيف العميق، العناية اليومية ضرورية باش يستقر المرض وما يتعدّاش.',
      sections: [
        { title_ar: '🩸 شنوة هو؟', items_ar: [
          'اللثة تنزف، تورّم، أو تتبعّد على السنة',
          'إذا ما يتعالجش، السنان تتحرّك وتطيح',
          'التدخين والسكري يزيدوا في المرض' ] },
        { title_ar: '✅ العناية في الدار', items_ar: [
          'تنظيف بالفرشة مرتين في النهار بحركة لطيفة على طول اللثة',
          'خيط السنان أو الفرشة الصغيرة كل يوم',
          'المضمضة اللي وصفهالك الطبيب (كلورهيكسيدين) للمدة اللي قاللك بركة',
          'ما تدخّنش — التدخين أكبر عدو للثة' ] },
        { title_ar: '🗓 المتابعة', items_ar: [
          'التنظيف العميق عند الطبيب كيما برمج',
          'فحص دوري كل 3 إلى 6 شهور',
          'إذا عندك سكري، راقبو مليح — علاقة متبادلة مع اللثة' ] }
      ]
    },
    dent_prothese: {
      pathologie: 'dentaire', icon: '👑', color: '#7c3aed',
      title_fr: 'Après une prothèse ou un implant', title_ar: 'بعد التركيبة أو الزرعة',
      intro_fr: 'Prendre soin de sa prothèse ou de son implant pour qu\'il dure longtemps.',
      intro_ar: 'كيفاش تعتني بالتركيبة أو الزرعة باش تعيش معاك مدة طويلة.',
      sections: [
        { title_ar: '👑 التركيبة الثابتة (كورون/بريدج)', items_ar: [
          'نظّفها كيف السنان العاديين: فرشة ومعجون فيه فلور',
          'استعمل خيط خاص أو فرشة صغيرة باش تنقّي تحت البريدج',
          'ما تعضّش حاجة قاسية برشة (تلج، قشور) باش ما تتكسّرش' ] },
        { title_ar: '🦷 التركيبة المتحركة (دونتيي)', items_ar: [
          'نحّيها في الليل وخلّيها في الماء',
          'نظّفها كل يوم بفرشة وصابون، موش بمعجون السنان',
          'نظّف لثتك ولسانك قبل ما ترجّعها',
          'إذا تعمل جرح أو تبقى ما تثبتش، ارجع للطبيب للتعديل' ] },
        { title_ar: '🔩 الزرعة (implant)', items_ar: [
          'النظافة حول الزرعة ضرورية باش ما يلتهبش اللثة',
          'فرشة لطيفة + خيط/فرشة صغيرة خاصة بالزرعات',
          'ما تدخّنش — التدخين يزيد خطر فشل الزرعة',
          'فحص ومتابعة منتظمة عند الطبيب' ] }
      ]
    }
  };
  // Injecter les fiches dentaires dans le catalogue global
  (function () {
    try {
      if (typeof EDUC_FICHES !== 'undefined') { Object.keys(FICHES_DENT).forEach(function (k) { EDUC_FICHES[k] = FICHES_DENT[k]; }); }
    } catch (e) {}
  })();
  // En mode dentaire : n'afficher que les fiches dentaires (masquer temporairement les autres pendant l'ouverture)
  if (typeof window.ouvrirFichesEducation === 'function') {
    var ouvrirFichesAvant = window.ouvrirFichesEducation;
    window.ouvrirFichesEducation = function () {
      var sauves = null;
      try {
        if (typeof EDUC_FICHES !== 'undefined') {
          sauves = {};
          Object.keys(EDUC_FICHES).forEach(function (k) {
            if (!FICHES_DENT[k]) { sauves[k] = EDUC_FICHES[k]; delete EDUC_FICHES[k]; }
          });
        }
      } catch (e) {}
      try { return ouvrirFichesAvant.apply(this, arguments); }
      finally { try { if (sauves) Object.keys(sauves).forEach(function (k) { EDUC_FICHES[k] = sauves[k]; }); } catch (e) {} }
    };
  }

  // ═════════════ Assistance clinique dentaire (réutilise le bouton 🧠) ═════════════
  // Quatre outils : patient à risque, antalgiques/AINS, antibioprophylaxie, dose max d'anesthésique.
  // Valeurs de référence prudentes et usuelles ; le praticien reste juge et adapte au contexte.
  (function () {
    function patientActuel() { var p = patientCourant(); return p; }
    function poidsDe(p) {
      // poids éventuellement renseigné ; sinon demandé dans la calculette
      var v = p && (p.poids || p.weight); var n = num(v); return n > 0 ? n : null;
    }
    // ---- 1) Dose max anesthésique ----
    var ANESTH = [
      { k: 'lido_adre', nom: 'Lidocaïne 2 % adrénalinée (1/100 000)', mgml: 20, maxmgkg: 7, maxabs: 500, cart: 1.8 },
      { k: 'lido', nom: 'Lidocaïne 2 % sans adrénaline', mgml: 20, maxmgkg: 4.4, maxabs: 300, cart: 1.8 },
      { k: 'artic_adre', nom: 'Articaïne 4 % adrénalinée', mgml: 40, maxmgkg: 7, maxabs: 500, cart: 1.7 },
    ];
    function calcAnesth(poids, kind) {
      var a = ANESTH.filter(function (x) { return x.k === kind; })[0]; if (!a || !poids) return null;
      var maxMg = Math.min(a.maxmgkg * poids, a.maxabs);
      var cartouches = maxMg / (a.mgml * a.cart);
      return { nom: a.nom, maxMg: Math.round(maxMg), cart: Math.floor(cartouches * 10) / 10, parCart: Math.round(a.mgml * a.cart) };
    }
    // ---- 2) Antalgiques / AINS ----
    var ANTALG_HTML = ''
      + '<div class="dz-carte"><b>Adulte</b><ul style="margin:6px 0 0;padding-left:18px;font-size:13px;line-height:1.6">'
      + '<li>Paracétamol 1 g × 3 à 4/j (max 4 g/j ; 3 g/j si petit poids ou hépatique)</li>'
      + '<li>Ibuprofène 400 mg × 3/j au milieu du repas (si pas de contre-indication : ulcère, insuffisance rénale, grossesse 3ᵉ trimestre, AVK)</li>'
      + '<li>Douleur forte : paracétamol + AINS en alternance ; ± codéine sur avis</li></ul></div>'
      + '<div class="dz-carte"><b>Enfant</b><ul style="margin:6px 0 0;padding-left:18px;font-size:13px;line-height:1.6">'
      + '<li>Paracétamol 15 mg/kg × 4/j (max 60 mg/kg/j)</li>'
      + '<li>Ibuprofène 10 mg/kg × 3/j (max 30 mg/kg/j) si &gt; 3 mois et pas de contre-indication</li></ul></div>'
      + '<div class="dz-aide">⚠️ Vérifier allergies, grossesse/allaitement, rein, estomac et interactions (AVK/AOD) avant toute prescription.</div>';
    // ---- 3) Antibioprophylaxie ----
    var ATBP_HTML = ''
      + '<div class="dz-carte"><b>Antibioprophylaxie de l\'endocardite</b> — seulement chez les patients à <b>haut risque</b> (prothèse valvulaire, antécédent d\'endocardite, certaines cardiopathies congénitales) et pour les gestes avec manipulation gingivale/péri-apicale ou effraction muqueuse.'
      + '<ul style="margin:6px 0 0;padding-left:18px;font-size:13px;line-height:1.6">'
      + '<li>Prise unique 30 à 60 min avant le geste</li>'
      + '<li>Adulte : Amoxicilline 2 g per os</li>'
      + '<li>Enfant : Amoxicilline 50 mg/kg (max 2 g)</li>'
      + '<li>Allergie β-lactamines : Clindamycine 600 mg adulte / 20 mg/kg enfant</li></ul></div>'
      + '<div class="dz-aide">La prophylaxie n\'est PAS recommandée en routine pour le risque faible/modéré. Se référer aux recommandations en vigueur et à l\'avis du cardiologue.</div>';
    // ---- 4) Patient à risque ----
    var RISK_HTML = ''
      + '<div class="dz-carte"><b>Sous anticoagulant / antiagrégant</b><ul style="margin:6px 0 0;padding-left:18px;font-size:13px;line-height:1.6">'
      + '<li>AVK : ne pas arrêter pour un acte courant ; vérifier INR récent (&lt; 24-72 h) et idéalement &lt; 3-3,5. Hémostase locale.</li>'
      + '<li>AOD : acte simple sans arrêt en général ; pour un geste à risque, voir le prescripteur (décalage/saut de dose).</li>'
      + '<li>Antiagrégants (aspirine, clopidogrel) : ne pas arrêter ; hémostase locale (compression, suture, colle).</li></ul></div>'
      + '<div class="dz-carte"><b>Bisphosphonates / anti-résorptifs</b> — risque d\'ostéonécrose des mâchoires. Éviter les extractions non indispensables, gestes a minima, avis spécialisé si IV/oncologie.</div>'
      + '<div class="dz-carte"><b>Diabétique</b> — rendez-vous courts, de préférence le matin après le repas et le traitement ; bon contrôle glycémique avant chirurgie ; attention aux infections.</div>'
      + '<div class="dz-carte"><b>Femme enceinte</b> — soins possibles, de préférence au 2ᵉ trimestre ; éviter AINS (surtout 3ᵉ trimestre) ; paracétamol permis ; radios avec tablier plombé si indispensable.</div>'
      + '<div class="dz-aide">Document d\'aide : la décision revient au praticien selon le contexte et les recommandations à jour.</div>';

    function overlay() {
      injecterCss(); fermer();
      var p = patientActuel();
      var o = document.createElement('div'); o.id = 'dtOverlay';
      o.innerHTML = '<div class="dz-boite" style="width:min(680px,100%)"><div class="dz-tete"><div><h2>🧠 Assistance clinique dentaire</h2><div class="dz-pat">' + (p ? esc(p.name) : 'Aide à la décision — le praticien reste juge') + '</div></div><button class="dz-fermer">✕</button></div>'
        + '<div class="dz-corps">'
        + '<div class="dz-onglets" style="margin-left:0;flex-wrap:wrap" id="acOnglets">'
        + '<button class="dz-onglet on" data-o="risk">Patient à risque</button>'
        + '<button class="dz-onglet" data-o="antalg">Antalgiques / AINS</button>'
        + '<button class="dz-onglet" data-o="atbp">Antibioprophylaxie</button>'
        + '<button class="dz-onglet" data-o="anesth">Dose anesthésique</button>'
        + '</div><div id="acCorps" style="margin-top:12px"></div></div></div>';
      document.body.appendChild(o);
      o.querySelector('.dz-fermer').onclick = function () { fermer(); };
      var ong = 'risk';
      function rendre() {
        o.querySelectorAll('#acOnglets .dz-onglet').forEach(function (b) { b.classList.toggle('on', b.dataset.o === ong); });
        var c = $('acCorps');
        if (ong === 'risk') c.innerHTML = RISK_HTML;
        else if (ong === 'antalg') c.innerHTML = ANTALG_HTML;
        else if (ong === 'atbp') c.innerHTML = ATBP_HTML;
        else if (ong === 'anesth') {
          var poids = poidsDe(p) || '';
          c.innerHTML = '<div class="dz-carte"><div class="dz-ligne"><label class="dz-aide">Poids du patient <input class="dz-in" id="acPoids" type="number" min="1" step="1" value="' + poids + '" style="width:90px"> kg</label>'
            + '<select class="dz-in" id="acType">' + ANESTH.map(function (a) { return '<option value="' + a.k + '">' + esc(a.nom) + '</option>'; }).join('') + '</select></div>'
            + '<div id="acRes" class="dz-aide" style="margin-top:10px">Saisissez le poids pour calculer la dose maximale.</div>'
            + '<div class="dz-aide" style="margin-top:8px">Rappel : rester bien en dessous du maximum, aspirer avant d\'injecter, adapter au terrain (cardiaque, âge, grossesse).</div></div>';
          var maj = function () {
            var r = calcAnesth(num($('acPoids').value), $('acType').value);
            $('acRes').innerHTML = r ? '<b style="color:#16205a">Dose maximale : ' + r.maxMg + ' mg</b> — soit environ <b>' + r.cart + ' cartouche(s)</b> (≈ ' + r.parCart + ' mg/cartouche).' : 'Saisissez le poids pour calculer la dose maximale.';
          };
          $('acPoids').oninput = maj; $('acType').onchange = maj; maj();
        }
      }
      o.querySelectorAll('#acOnglets .dz-onglet').forEach(function (b) { b.onclick = function () { ong = b.dataset.o; rendre(); }; });
      rendre();
    }

    // Réutiliser le bouton 🧠 : en dentaire, ouvrir cet overlay au lieu de la fenêtre médicale
    function brancher() {
      if (typeof window.cpOpenClinicalWindow === 'function' && !window.cpOpenClinicalWindow.__dentWrap) {
        var orig = window.cpOpenClinicalWindow;
        var w = function () { try { overlay(); } catch (e) { console.error(e); return orig.apply(this, arguments); } };
        w.__dentWrap = true; window.cpOpenClinicalWindow = w;
        return true;
      }
      return false;
    }
    if (!brancher()) { var n = 0, it = setInterval(function () { if (brancher() || ++n > 40) clearInterval(it); }, 500); }
    window.ouvrirAssistanceDentaire = overlay;
  })();

  window.ouvrirDossierDentaire = ouvrirDossier;
  window.ouvrirActesDentaires = ouvrirActes;
  window.ouvrirReleveCnamDentaire = ouvrirReleve;
  window.__dentaire = { etat: function () { return D; }, facesDe: facesDe, effetSurSchema: effetSurSchema, totalPlan: totalPlan };
})();
