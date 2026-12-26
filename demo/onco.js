/* ═══════════════════════════════════════════════════════════════════
 *  Cabinet d'oncologie médicale
 *  • Dossier oncologique : diagnostic (siège, histologie, TNM, stade, biomarqueurs), état général (ECOG),
 *    traitements par protocole avec calcul des doses (surface corporelle de Mosteller, mg/kg, Calvert pour le
 *    carboplatine avec clairance de Cockcroft-Gault plafonnée à 125 mL/min), cures (bilan avant cure, report,
 *    réduction, doses délivrées, toxicités CTCAE v5), doses cumulées d'anthracyclines, marqueurs tumoraux,
 *    réunions de concertation pluridisciplinaire, surveillance après traitement, soins de support.
 *  • Hôpital de jour : planning des cures, rappels, bibliothèque de protocoles modifiable, tarifs.
 *  • Fiche de consultation : état général (ECOG), douleur (EVA), motifs propres à l'oncologie.
 *  Chargé si la spécialité du profil est l'oncologie / la cancérologie.
 *  Données : onco_dossiers (une ligne par patient), onco_protocoles, onco_tarifs. Secrétaire : aucun accès.
 *  Les doses des protocoles fournis sont les doses standard de référence : elles restent à vérifier par le
 *  médecin selon le protocole de son établissement et le RCP de chaque médicament.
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
  var ajouterJours = function (iso, n) { var d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return isoJour(d); };
  var ajouterMois = function (iso, n) { var d = new Date(iso + 'T12:00:00'); d.setMonth(d.getMonth() + n); return isoJour(d); };
  var ecartJours = function (a, b) { return Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5); };
  var num = function (v) { var n = parseFloat(String(v == null ? '' : v).replace(',', '.')); return isNaN(n) ? null : n; };
  var arr = function (x, d) { var k = Math.pow(10, d || 0); return Math.round(x * k) / k; };
  var fr = function (x, d) { return x == null ? '' : String(d == null ? x : arr(x, d)).replace('.', ','); };
  var toast = function (m, t) { try { if (typeof showToast === 'function') return showToast(m, t || 'success'); } catch (e) {} };
  var uid = function () { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); };
  async function q(prom) { var r = await prom; if (r && r.error) throw new Error(r.error.message || String(r.error)); return r ? r.data : null; }
  function patientsListe() { try { return typeof patients !== 'undefined' ? patients : (window.patients || []); } catch (e) { return []; } }
  function patientCourant() { try { if (typeof currentPatientIdx === 'number' && currentPatientIdx !== null) return patientsListe()[currentPatientIdx] || null; } catch (e) {} return null; }
  function patientParId(id) { return patientsListe().filter(function (p) { return String(p.id) === String(id); })[0] || null; }

  // ═════════════ Calculs ═════════════
  // Surface corporelle de Mosteller : √(taille cm × poids kg / 3600)
  function surface(poids, taille) { return poids && taille ? Math.sqrt(poids * taille / 3600) : null; }
  // Clairance de la créatinine (Cockcroft-Gault, créatinine en µmol/L) : (140 − âge) × poids × k / créat, k = 1,23 (homme) ou 1,04 (femme)
  function cockcroft(age, poids, creat, sexe) { return age && poids && creat ? (140 - age) * poids * (sexe === 'F' ? 1.04 : 1.23) / creat : null; }
  // Formule de Calvert : dose de carboplatine (mg) = AUC × (DFG + 25), DFG plafonné à 125 mL/min
  function calvert(auc, dfg) { return auc && dfg ? auc * (Math.min(dfg, 125) + 25) : null; }
  function doseDrogue(d, m, numCure) {
    if (d.cures === 'c1' && numCure > 1) return null;
    if (d.cures === 'suivantes' && numCure === 1) return null;
    var base = num(d.dose), r = null;
    if (base == null) return null;
    if (d.unite === 'mg/m²') r = m.sc ? base * m.sc : null;
    else if (d.unite === 'mg/kg') r = m.poids ? base * m.poids : null;
    else if (d.unite === 'AUC') r = calvert(base, m.dfg);
    else r = base;
    if (r == null) return null;
    return r * (1 - (num(m.reduction) || 0) / 100);
  }
  // Doses cumulées d'anthracyclines (mg/m²) : seuils de cardiotoxicité usuels
  var ANTHRA = { doxorubicine: { nom: 'Doxorubicine', seuil: 450, max: 550 }, epirubicine: { nom: 'Épirubicine', seuil: 900, max: 1000 } };
  var cleDci = function (s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z]/g, ''); };
  function cumulAnthra(dossier) {
    var r = {};
    (dossier.traitements || []).forEach(function (t) {
      (t.cures || []).forEach(function (c) {
        if (c.decision !== 'faite' || !num(c.sc)) return;
        (c.doses || []).forEach(function (d) {
          var k = Object.keys(ANTHRA).filter(function (a) { return cleDci(d.dci).indexOf(a) === 0; })[0];
          if (k && num(d.mg)) r[k] = (r[k] || 0) + num(d.mg) / num(c.sc);
        });
      });
    });
    return r;
  }
  // Feu vert avant cure : PNN ≥ 1,5 G/L et plaquettes ≥ 100 G/L (seuils habituels, à adapter au protocole)
  function feuVert(c) {
    var pb = [];
    if (num(c.pnn) != null && num(c.pnn) < 1.5) pb.push('PNN ' + fr(c.pnn) + ' G/L (< 1,5)');
    if (num(c.plaq) != null && num(c.plaq) < 100) pb.push('plaquettes ' + fr(c.plaq) + ' G/L (< 100)');
    if (num(c.hb) != null && num(c.hb) < 8) pb.push('hémoglobine ' + fr(c.hb) + ' g/dL (< 8)');
    return pb;
  }
  function prochaineCure(t) {
    if (t.statut === 'termine' || t.statut === 'arrete') return null;
    var faites = (t.cures || []).filter(function (c) { return c.decision === 'faite'; });
    if (num(t.cycles) && faites.length >= num(t.cycles)) return null;
    var der = (t.cures || []).slice().sort(function (a, b) { return a.date.localeCompare(b.date); }).pop();
    if (!der) return { date: t.debut || aujourdhui(), n: 1 };
    if (der.decision === 'reportee') return { date: der.report || ajouterJours(der.date, 7), n: faites.length + 1 };
    return { date: ajouterJours(der.date, num((t.protocole || {}).cycle) || 21), n: faites.length + 1 };
  }

  // ═════════════ Référentiels ═════════════
  var ECOG = [['0', '0 — Activité normale'], ['1', '1 — Symptômes, ambulatoire, travaux légers possibles'], ['2', '2 — Ambulatoire, autonome, alité < 50 % du temps'], ['3', '3 — Autonomie limitée, alité > 50 % du temps'], ['4', '4 — Grabataire, totalement dépendant']];
  var BIOMARQUEURS = [['re', 'Récepteurs aux œstrogènes', ['', 'Positifs', 'Négatifs']], ['rp', 'Récepteurs à la progestérone', ['', 'Positifs', 'Négatifs']], ['her2', 'HER2', ['', '0', '1+ (faible)', '2+ ISH négative', '2+ ISH positive', '3+']],
    ['ki67', 'Ki-67 (%)', null], ['egfr', 'EGFR', ['', 'Non muté', 'Muté']], ['alk', 'ALK', ['', 'Négatif', 'Réarrangé']], ['pdl1', 'PD-L1 (%)', null], ['kras', 'KRAS / NRAS', ['', 'Sauvage', 'Muté']],
    ['braf', 'BRAF', ['', 'Sauvage', 'V600E']], ['msi', 'MSI / MMR', ['', 'MSS / pMMR', 'MSI-H / dMMR']], ['brca', 'BRCA1/2', ['', 'Non muté', 'Muté']]];
  var TOXICITES = [['neutro', 'Neutropénie'], ['neutrofeb', 'Neutropénie fébrile'], ['anemie', 'Anémie'], ['thrombo', 'Thrombopénie'], ['nausees', 'Nausées'], ['vomis', 'Vomissements'], ['diarrhee', 'Diarrhée'],
    ['mucite', 'Mucite'], ['neuropathie', 'Neuropathie périphérique'], ['mainpied', 'Syndrome main-pied'], ['fatigue', 'Fatigue'], ['cutane', 'Toxicité cutanée']];
  var MARQUEURS = ['ACE', 'CA 15-3', 'CA 125', 'CA 19-9', 'PSA', 'AFP', 'β-hCG', 'LDH'];
  var INTENTIONS = ['Néoadjuvant', 'Adjuvant', 'Curatif', 'Palliatif / métastatique', 'Concomitant à la radiothérapie'];
  var EMETO = { eleve: ['Risque émétogène élevé', 'Anti-NK1 + sétron + dexaméthasone + olanzapine (MASCC/ESMO).'], modere: ['Risque émétogène modéré', 'Sétron + dexaméthasone ; ajouter un anti-NK1 avec le carboplatine AUC ≥ 4 (MASCC/ESMO).'], faible: ['Risque émétogène faible', 'Dose unique de sétron, de dexaméthasone ou de métoclopramide (MASCC/ESMO).'], minimal: ['Risque émétogène minimal', 'Pas de prévention systématique.'] };
  var D = function (dci, dose, unite, jours, voie, extra) { var o = { dci: dci, dose: String(dose), unite: unite, jours: jours, voie: voie || 'IV' }; if (extra) for (var k in extra) o[k] = extra[k]; return o; };
  var PROTOCOLES_DEFAUT = [
    { nom: 'FOLFOX 6 modifié', cycle: 14, emeto: 'modere', drogues: [D('Oxaliplatine', 85, 'mg/m²', 'J1', 'IV 2 h'), D('Acide folinique', 400, 'mg/m²', 'J1', 'IV 2 h'), D('5-fluorouracile (bolus)', 400, 'mg/m²', 'J1', 'IV bolus'), D('5-fluorouracile (perfusion continue)', 2400, 'mg/m²', 'J1-J2', 'IV 46 h')] },
    { nom: 'FOLFIRI', cycle: 14, emeto: 'modere', drogues: [D('Irinotécan', 180, 'mg/m²', 'J1', 'IV 90 min'), D('Acide folinique', 400, 'mg/m²', 'J1', 'IV 2 h'), D('5-fluorouracile (bolus)', 400, 'mg/m²', 'J1', 'IV bolus'), D('5-fluorouracile (perfusion continue)', 2400, 'mg/m²', 'J1-J2', 'IV 46 h')] },
    { nom: 'CAPOX (XELOX)', cycle: 21, emeto: 'modere', drogues: [D('Oxaliplatine', 130, 'mg/m²', 'J1', 'IV 2 h'), D('Capécitabine', 1000, 'mg/m²', 'J1-J14', 'per os, 2 prises par jour', { parPrise: true })] },
    { nom: 'Capécitabine', cycle: 21, emeto: 'faible', drogues: [D('Capécitabine', 1250, 'mg/m²', 'J1-J14', 'per os, 2 prises par jour', { parPrise: true })] },
    { nom: 'AC 60/600', cycle: 21, emeto: 'eleve', drogues: [D('Doxorubicine', 60, 'mg/m²', 'J1', 'IV'), D('Cyclophosphamide', 600, 'mg/m²', 'J1', 'IV')] },
    { nom: 'EC 90/600', cycle: 21, emeto: 'eleve', drogues: [D('Épirubicine', 90, 'mg/m²', 'J1', 'IV'), D('Cyclophosphamide', 600, 'mg/m²', 'J1', 'IV')] },
    { nom: 'Paclitaxel hebdomadaire', cycle: 7, emeto: 'faible', drogues: [D('Paclitaxel', 80, 'mg/m²', 'J1', 'IV 1 h')], remarque: 'Prémédication anti-allergique selon le protocole.' },
    { nom: 'Docétaxel 75', cycle: 21, emeto: 'faible', drogues: [D('Docétaxel', 75, 'mg/m²', 'J1', 'IV 1 h')], remarque: 'Prémédication par corticoïdes selon le protocole.' },
    { nom: 'TC (docétaxel-cyclophosphamide)', cycle: 21, emeto: 'modere', drogues: [D('Docétaxel', 75, 'mg/m²', 'J1', 'IV 1 h'), D('Cyclophosphamide', 600, 'mg/m²', 'J1', 'IV')] },
    { nom: 'Carboplatine AUC 5 – paclitaxel', cycle: 21, emeto: 'modere', drogues: [D('Paclitaxel', 175, 'mg/m²', 'J1', 'IV 3 h'), D('Carboplatine', 5, 'AUC', 'J1', 'IV 1 h')] },
    { nom: 'Cisplatine – pémétrexed', cycle: 21, emeto: 'eleve', drogues: [D('Pémétrexed', 500, 'mg/m²', 'J1', 'IV 10 min'), D('Cisplatine', 75, 'mg/m²', 'J1', 'IV 2 h')], remarque: 'Acide folique et vitamine B12 avant et pendant le traitement ; hyperhydratation pour le cisplatine.' },
    { nom: 'Gemcitabine', cycle: 28, emeto: 'faible', drogues: [D('Gemcitabine', 1000, 'mg/m²', 'J1, J8, J15', 'IV 30 min')] },
    { nom: 'Trastuzumab (toutes les 3 semaines)', cycle: 21, emeto: 'minimal', drogues: [D('Trastuzumab (dose de charge)', 8, 'mg/kg', 'J1', 'IV 90 min', { cures: 'c1' }), D('Trastuzumab (entretien)', 6, 'mg/kg', 'J1', 'IV 30 min', { cures: 'suivantes' })], remarque: 'Surveillance de la fraction d\'éjection ventriculaire gauche tous les 3 mois.' },
  ];
  var TARIFS_DEFAUT = [['Consultation', ''], ['Contrôle', '0'], ['Consultation d\'annonce', ''], ['Cure de chimiothérapie', ''], ['Consultation de surveillance', ''], ['Réunion de concertation (RCP)', ''], ['Certificat', '']];
  var AVERTISSEMENT = 'Doses standard de référence : à vérifier selon le protocole de votre établissement, le RCP de chaque médicament et l\'état du patient.';

  // ═════════════ Données ═════════════
  var D0 = null, H = null, tarifs = null, protocoles = null;
  async function chargerTarifs() {
    if (tarifs) return tarifs;
    try {
      var l = await q(sb.from('onco_tarifs').select('*').order('ordre'));
      if (!l || !l.length) { await q(sb.from('onco_tarifs').insert(TARIFS_DEFAUT.map(function (t, i) { return { libelle: t[0], prix: t[1], ordre: i }; }))); l = await q(sb.from('onco_tarifs').select('*').order('ordre')); }
      tarifs = l || [];
    } catch (e) { tarifs = TARIFS_DEFAUT.map(function (t, i) { return { libelle: t[0], prix: t[1], ordre: i }; }); }
    return tarifs;
  }
  async function chargerProtocoles() {
    if (protocoles) return protocoles;
    try {
      var l = await q(sb.from('onco_protocoles').select('*').order('ordre'));
      if (!l || !l.length) { await q(sb.from('onco_protocoles').insert(PROTOCOLES_DEFAUT.map(function (p, i) { return Object.assign({ ordre: i, fourni: true }, p); }))); l = await q(sb.from('onco_protocoles').select('*').order('ordre')); }
      protocoles = l || [];
    } catch (e) { protocoles = PROTOCOLES_DEFAUT.slice(); }
    return protocoles;
  }
  function normDossier(s, pid) {
    s = s || { patient_id: pid };
    s.diagnostic = s.diagnostic || {}; s.diagnostic.bio = s.diagnostic.bio || {};
    ['ecog', 'marqueurs', 'rcp', 'traitements', 'support'].forEach(function (k) { if (!Array.isArray(s[k])) s[k] = []; });
    s.surveillance = s.surveillance || {};
    s.traitements.forEach(function (t) { t.cures = t.cures || []; t.protocole = t.protocole || { drogues: [] }; });
    return s;
  }
  async function sauver() {
    var s = D0.dossier, l = { patient_id: D0.p.id, maj: aujourdhui(), actif: true };
    ['diagnostic', 'ecog', 'marqueurs', 'rcp', 'traitements', 'support', 'surveillance'].forEach(function (k) { l[k] = s[k]; });
    if (s.id) await q(sb.from('onco_dossiers').update(l).eq('id', s.id));
    else { var r = await q(sb.from('onco_dossiers').insert(l).select().single()); s.id = r && r.id; }
  }

  // ═════════════ Styles et cadre ═════════════
  var CSS = '#onOverlay{position:fixed;inset:0;z-index:2147483000;background:rgba(15,23,42,.45);display:flex;justify-content:center;padding:18px;font-family:inherit}'
    + '#onOverlay .on-boite{background:#f8fafc;border-radius:18px;width:min(1400px,100%);display:flex;flex-direction:column;overflow:hidden;box-shadow:0 30px 80px rgba(0,0,0,.25)}'
    + '.on-tete{display:flex;align-items:center;gap:14px;padding:14px 22px;background:#fff;border-bottom:1px solid #e2e8f0;flex-wrap:wrap}'
    + '.on-tete h2{font-size:19px;color:#831843;margin:0}.on-pat{color:#475569;font-size:13.5px}'
    + '.on-onglets{display:flex;gap:6px;flex-wrap:wrap}.on-onglet{border:0;background:#fdf2f8;color:#500724;padding:8px 14px;border-radius:20px;font:600 13px inherit;cursor:pointer}'
    + '.on-onglet.on{background:#9d174d;color:#fff}'
    + '.on-fermer{margin-left:auto;border:0;background:#eef2f7;width:36px;height:36px;border-radius:50%;font-size:18px;cursor:pointer;color:#334155}'
    + '.on-corps{flex:1;overflow:auto;padding:18px 22px}'
    + '.on-carte{background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:16px 18px;margin-bottom:16px}'
    + '.on-carte h3{margin:0 0 12px;font-size:13.5px;color:#831843;text-transform:uppercase;letter-spacing:.6px}'
    + '.on-grille{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:10px 14px}'
    + '.on-champ{display:flex;flex-direction:column;gap:4px;font-size:12px;color:#475569;font-weight:600}'
    + '.on-in{padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;font:inherit;font-size:13.5px;color:#0f172a;background:#fff;font-weight:400;min-width:0}'
    + 'textarea.on-in{resize:vertical;line-height:1.45}'
    + '.on-btn{border:0;background:#9d174d;color:#fff;padding:9px 16px;border-radius:10px;font:600 13px inherit;cursor:pointer}'
    + '.on-btn.sec{background:#fdf2f8;color:#831843}.on-btn.danger{background:#fdecea;color:#b91c1c}.on-btn.petit{padding:5px 10px;font-size:12px}'
    + '.on-ligne{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.on-aide{font-size:12.5px;color:#64748b}'
    + '.on-badge{display:inline-block;padding:3px 10px;border-radius:99px;font-size:11.5px;font-weight:700}'
    + '.on-badge.vert{background:#dcfce7;color:#166534}.on-badge.orange{background:#ffedd5;color:#9a3412}.on-badge.rouge{background:#fee2e2;color:#b91c1c}.on-badge.rose{background:#fce7f3;color:#9d174d}.on-badge.gris{background:#eef2f7;color:#475569}'
    + '.on-table{width:100%;border-collapse:collapse;font-size:13px}.on-table th{text-align:left;font-size:11.5px;color:#64748b;padding:6px;border-bottom:1px solid #e2e8f0}'
    + '.on-table td{padding:6px;border-bottom:1px solid #f1f5f9;vertical-align:middle}.on-table .on-in{width:100%;box-sizing:border-box;padding:6px 8px;font-size:12.5px}'
    + '.on-res{background:#fdf2f8;border:1px solid #fbcfe8;border-radius:12px;padding:12px 14px;font-size:13.5px;color:#500724;margin-top:10px}'
    + '.on-alerte{background:#fff7ed;border:1px solid #fed7aa;color:#9a3412;border-radius:10px;padding:8px 12px;font-size:13px;margin-top:10px}'
    + '.on-alerte.rouge{background:#fef2f2;border-color:#fecaca;color:#b91c1c}.on-ok{background:#f0fdf4;border:1px solid #bbf7d0;color:#166534;border-radius:10px;padding:8px 12px;font-size:13px;margin-top:10px}'
    + '.on-cols{display:grid;grid-template-columns:280px 1fr;gap:16px;align-items:start}'
    + '.on-item{padding:9px 12px;border:1px solid #e2e8f0;border-radius:12px;background:#fff;cursor:pointer;font-size:13px;margin-bottom:8px}'
    + '.on-item:hover{border-color:#9d174d}.on-item.on{border-color:#9d174d;box-shadow:0 0 0 2px #fce7f3}.on-item b{display:block}'
    + '@media(max-width:900px){.on-cols{grid-template-columns:1fr}}';
  function injecterCss() { if ($('onCss')) return; var st = document.createElement('style'); st.id = 'onCss'; st.textContent = CSS; document.head.appendChild(st); }
  function overlay(titre, sous, ongl, actif) {
    fermer(); injecterCss();
    var o = document.createElement('div'); o.id = 'onOverlay';
    o.innerHTML = '<div class="on-boite"><div class="on-tete"><h2>' + titre + '</h2><span class="on-pat">' + (sous || '') + '</span><div class="on-onglets">'
      + ongl.map(function (x) { return '<button class="on-onglet' + (x[0] === actif ? ' on' : '') + '" data-o="' + x[0] + '">' + x[1] + '</button>'; }).join('')
      + '</div><button class="on-fermer" title="Fermer">✕</button></div><div class="on-corps" id="onCorps"></div></div>';
    document.body.appendChild(o);
    o.querySelector('.on-fermer').onclick = fermer;
    o.addEventListener('mousedown', function (e) { if (e.target === o) fermer(); });
    return o;
  }
  function fermer() { var o = $('onOverlay'); if (o) o.remove(); }
  function onglets(o, f) { o.querySelectorAll('.on-onglet').forEach(function (b) { b.onclick = function () { o.querySelectorAll('.on-onglet').forEach(function (x) { x.classList.toggle('on', x === b); }); f(b.dataset.o); }; }); }
  var champ = function (lib, html, large) { return '<label class="on-champ"' + (large ? ' style="grid-column:1/-1"' : '') + '>' + lib + html + '</label>'; };
  var inp = function (k, v, ph, type) { return '<input class="on-in" data-k="' + k + '" value="' + esc(v == null ? '' : v) + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : '') + (type ? ' type="' + type + '"' : '') + '>'; };
  var sel = function (k, v, opts) { return '<select class="on-in" data-k="' + k + '">' + opts.map(function (o) { var val = Array.isArray(o) ? o[0] : o, lib = Array.isArray(o) ? o[1] : o; return '<option value="' + esc(val) + '"' + (String(val) === String(v == null ? '' : v) ? ' selected' : '') + '>' + esc(lib === '' ? '—' : lib) + '</option>'; }).join('') + '</select>'; };
  var txt = function (k, v, rows, ph) { return '<textarea class="on-in" data-k="' + k + '" rows="' + (rows || 3) + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : '') + '>' + esc(v || '') + '</textarea>'; };
  function val(c, k) { var el = c.querySelector('[data-k="' + k + '"]'); return !el ? '' : el.type === 'checkbox' ? el.checked : el.value; }
  function courbe(points, unite) {
    if (points.length < 2) return '';
    var W = 560, Hh = 140, P = 26, vals = points.map(function (p) { return num(p.val) || 0; }), m = Math.max.apply(null, vals) * 1.15 || 1;
    var x = function (i) { return P + i * (W - 2 * P) / (points.length - 1); }, y = function (v) { return Hh - P - v / m * (Hh - 2 * P); };
    return '<svg viewBox="0 0 ' + W + ' ' + Hh + '" style="width:100%;max-width:600px;background:#fff;border:1px solid #e2e8f0;border-radius:10px;margin-top:8px">'
      + '<polyline fill="none" stroke="#9d174d" stroke-width="2.5" points="' + vals.map(function (v, i) { return x(i) + ',' + y(v); }).join(' ') + '"/>'
      + vals.map(function (v, i) { return '<circle cx="' + x(i) + '" cy="' + y(v) + '" r="4" fill="#9d174d"/><text x="' + x(i) + '" y="' + (y(v) - 8) + '" font-size="11" text-anchor="middle" fill="#334155">' + esc(fr(v)) + '</text><text x="' + x(i) + '" y="' + (Hh - 6) + '" font-size="10" text-anchor="middle" fill="#64748b">' + esc(dFr(points[i].date).slice(0, 5)) + '</text>'; }).join('')
      + '<text x="6" y="14" font-size="10" fill="#64748b">' + esc(unite || '') + '</text></svg>';
  }

  // ═════════════ Dossier oncologique ═════════════
  var ONGLETS = [['diag', 'Diagnostic'], ['traitement', 'Traitements et cures'], ['marqueurs', 'Marqueurs'], ['rcp', 'RCP'], ['suivi', 'Surveillance et support']];
  async function ouvrirDossier(onglet, traitementId) {
    var p = patientCourant(); if (!p) { toast('Ouvrez d\'abord la fiche d\'un patient', 'error'); return; }
    var o = overlay('🎗️ Dossier oncologique', esc(p.name) + (p.age ? ' — ' + esc(p.age) + ' ans' : ''), ONGLETS, onglet || 'diag');
    $('onCorps').innerHTML = '<div class="on-aide">Chargement…</div>';
    try {
      var r = await Promise.all([q(sb.from('onco_dossiers').select('*').eq('patient_id', p.id)), chargerProtocoles(), chargerTarifs()]);
      D0 = { p: p, dossier: normDossier((r[0] || [])[0], p.id), onglet: onglet || 'diag', traitement: null };
    } catch (e) { $('onCorps').innerHTML = '<div class="on-alerte">Dossier non chargé : ' + esc(e.message) + '</div>'; return; }
    if (traitementId) D0.traitement = D0.dossier.traitements.filter(function (t) { return t.id === traitementId; })[0] || null;
    if (!D0.traitement) D0.traitement = D0.dossier.traitements.filter(function (t) { return t.statut !== 'termine' && t.statut !== 'arrete'; })[0] || null;
    onglets(o, function (k) { D0.onglet = k; rendre(); });
    rendre();
  }
  function rendre() { var c = $('onCorps'); if (!c || !D0) return; ({ diag: vueDiag, traitement: vueTraitement, marqueurs: vueMarqueurs, rcp: vueRcp, suivi: vueSuivi })[D0.onglet](c); }
  async function enregistrer(msg, vue) { try { await sauver(); toast(msg); vue($('onCorps')); } catch (e) { toast('Non enregistré : ' + e.message, 'error'); } }

  // ── Diagnostic ──
  function vueDiag(c) {
    var g = D0.dossier.diagnostic, b = g.bio, ec = D0.dossier.ecog;
    c.innerHTML = '<div class="on-carte"><h3>Tumeur</h3><div class="on-grille">'
      + champ('Localisation primitive', inp('siege', g.siege, 'ex. sein gauche, côlon sigmoïde, poumon')) + champ('Histologie', inp('histologie', g.histologie, 'ex. carcinome canalaire infiltrant')) + champ('Grade', inp('grade', g.grade, 'ex. SBR II, G2'))
      + champ('Date du diagnostic', inp('date', g.date, '', 'date')) + champ('Prélèvement', inp('prelevement', g.prelevement, 'biopsie, pièce opératoire…')) + '</div></div>'
      + '<div class="on-carte"><h3>Classification TNM (8ᵉ édition) et stade</h3><div class="on-grille">'
      + champ('cT', inp('cT', g.cT, 'ex. T2')) + champ('cN', inp('cN', g.cN, 'ex. N1')) + champ('cM', inp('cM', g.cM, 'M0 / M1')) + champ('pT (après chirurgie)', inp('pT', g.pT)) + champ('pN', inp('pN', g.pN)) + champ('ypT / ypN (après traitement néoadjuvant)', inp('yp', g.yp))
      + champ('Stade', inp('stade', g.stade, 'ex. IIB, IV')) + champ('Sites métastatiques', inp('metastases', g.metastases, 'foie, os, poumon…')) + '</div></div>'
      + '<div class="on-carte"><h3>Biomarqueurs</h3><div class="on-grille">' + BIOMARQUEURS.map(function (x) { return champ(x[1], x[2] ? sel('bio.' + x[0], b[x[0]], x[2]) : inp('bio.' + x[0], b[x[0]])); }).join('')
      + champ('Autres', inp('bio.autres', b.autres, 'ex. NTRK, ROS1, HRD…')) + '</div></div>'
      + '<div class="on-carte"><h3>État général (ECOG)</h3><div class="on-ligne">' + sel('ecog', '', [['', 'Coter aujourd\'hui…']].concat(ECOG)) + '<button class="on-btn sec" data-a="ecog">＋ Noter</button></div>'
      + (ec.length ? '<table class="on-table" style="margin-top:8px"><tr><th>Date</th><th>ECOG</th></tr>' + ec.slice().reverse().map(function (e) { return '<tr><td>' + dFr(e.date) + '</td><td><b>' + esc(e.score) + '</b> — ' + esc((ECOG[+e.score] || [])[1] || '').replace(/^\d — /, '') + '</td></tr>'; }).join('') + '</table>' : '') + '</div>'
      + '<div class="on-ligne" style="justify-content:flex-end;margin-bottom:20px"><button class="on-btn" data-a="sauver">Enregistrer</button></div>';
    var lire = function () {
      ['siege', 'histologie', 'grade', 'date', 'prelevement', 'cT', 'cN', 'cM', 'pT', 'pN', 'yp', 'stade', 'metastases'].forEach(function (k) { g[k] = val(c, k); });
      BIOMARQUEURS.forEach(function (x) { b[x[0]] = val(c, 'bio.' + x[0]); }); b.autres = val(c, 'bio.autres');
    };
    c.querySelector('[data-a="ecog"]').onclick = function () { lire(); var v = val(c, 'ecog'); if (v === '') { toast('Choisissez un score', 'error'); return; } ec.push({ date: aujourdhui(), score: v }); enregistrer('ECOG noté', vueDiag); };
    c.querySelector('[data-a="sauver"]').onclick = function () { lire(); enregistrer('Diagnostic enregistré', vueDiag); };
  }

  // ── Traitements et cures ──
  function badgeTraitement(t) {
    var faites = t.cures.filter(function (c) { return c.decision === 'faite'; }).length, pc = prochaineCure(t);
    if (t.statut === 'termine') return '<span class="on-badge gris">Terminé</span>';
    if (t.statut === 'arrete') return '<span class="on-badge gris">Arrêté</span>';
    return '<span class="on-badge rose">Cure ' + faites + (num(t.cycles) ? '/' + t.cycles : '') + '</span>' + (pc ? ' <span class="on-aide">prochaine ' + dFr(pc.date) + '</span>' : '');
  }
  function vueTraitement(c) {
    var L = D0.dossier.traitements, t = D0.traitement;
    c.innerHTML = '<div class="on-cols"><div><div class="on-ligne" style="margin-bottom:10px">' + sel('nouveauProto', '', [['', 'Protocole…']].concat(protocoles.map(function (p, i) { return [String(i), p.nom]; })))
      + '<button class="on-btn" id="onNouveau">＋ Nouveau traitement</button></div>'
      + (L.length ? L.slice().reverse().map(function (x) { return '<div class="on-item' + (t && t.id === x.id ? ' on' : '') + '" data-t="' + esc(x.id) + '"><b>' + esc(x.protocole.nom) + '</b>' + esc(x.intention || '') + ' · début ' + dFr(x.debut) + '<br>' + badgeTraitement(x) + '</div>'; }).join('') : '<div class="on-aide">Aucun traitement.</div>')
      + '</div><div id="onTraitement"></div></div>';
    c.querySelectorAll('[data-t]').forEach(function (el) { el.onclick = function () { D0.traitement = L.filter(function (x) { return x.id === el.dataset.t; })[0]; vueTraitement(c); }; });
    $('onNouveau').onclick = function () {
      var i = val(c, 'nouveauProto'); if (i === '') { toast('Choisissez un protocole', 'error'); return; }
      var p = JSON.parse(JSON.stringify(protocoles[+i])); delete p.id; delete p.ordre; delete p.fourni; delete p.created_at;
      D0.traitement = { id: uid(), protocole: p, debut: aujourdhui(), cycles: p.cycle === 7 ? 12 : 6, intention: 'Adjuvant', statut: 'en_cours', cures: [], nouveau: true };
      vueTraitement(c);
    };
    if (!t) { $('onTraitement').innerHTML = '<div class="on-carte on-aide">Choisissez un traitement ou créez-en un à partir d\'un protocole.</div>'; return; }
    vueUnTraitement($('onTraitement'), t);
  }
  function vueUnTraitement(z, t) {
    var P = t.protocole, E = EMETO[P.emeto] || EMETO.faible, cum = cumulAnthra(D0.dossier), pc = prochaineCure(t);
    var h = '<div class="on-carte"><h3>' + esc(P.nom) + ' — toutes les ' + esc(P.cycle) + ' jours</h3><div class="on-grille">'
      + champ('Intention', sel('intention', t.intention, INTENTIONS)) + champ('Début', inp('debut', t.debut, '', 'date')) + champ('Nombre de cures prévues', inp('cycles', t.cycles))
      + champ('Statut', sel('statut', t.statut, [['en_cours', 'En cours'], ['termine', 'Terminé'], ['arrete', 'Arrêté']])) + champ('Motif d\'arrêt / remarque', inp('remarque', t.remarque)) + '</div>'
      + '<table class="on-table" style="margin-top:10px"><tr><th>Médicament</th><th>Dose</th><th>Jours</th><th>Voie / durée</th></tr>' + P.drogues.map(function (d) {
        return '<tr><td><b>' + esc(d.dci) + '</b>' + (d.cures === 'c1' ? ' <span class="on-aide">(cure 1)</span>' : d.cures === 'suivantes' ? ' <span class="on-aide">(à partir de la cure 2)</span>' : '') + '</td><td>' + esc(fr(d.dose)) + ' ' + esc(d.unite) + (d.parPrise ? ' par prise' : '') + '</td><td>' + esc(d.jours) + '</td><td>' + esc(d.voie) + '</td></tr>';
      }).join('') + '</table>'
      + '<div class="on-res"><b>' + esc(E[0]) + '</b> — ' + esc(E[1]) + (P.remarque ? '<br>' + esc(P.remarque) : '') + '</div>'
      + Object.keys(cum).map(function (k) { var a = ANTHRA[k], v = cum[k]; return '<div class="' + (v >= a.seuil ? 'on-alerte rouge' : 'on-ok') + '">' + a.nom + ' : dose cumulée <b>' + fr(v, 0) + ' mg/m²</b> (seuil de vigilance ' + a.seuil + ', maximum habituel ' + a.max + ' mg/m²)' + (v >= a.seuil ? ' — évaluer la fonction cardiaque avant de poursuivre.' : '') + '</div>'; }).join('')
      + '<div class="on-ligne" style="justify-content:flex-end;margin-top:12px">' + (t.nouveau ? '' : '<button class="on-btn danger" data-a="suppr">Supprimer</button>') + '<button class="on-btn" data-a="sauverT">Enregistrer</button></div></div>';
    // Cures
    h += '<div class="on-carte"><h3>Cures</h3>' + (t.nouveau ? '<div class="on-aide">Enregistrez le traitement pour programmer les cures.</div>' : (pc ? '<div class="on-ligne"><span>Cure ' + pc.n + ' prévue le <b>' + dFr(pc.date) + '</b></span><button class="on-btn" data-a="cure">Préparer la cure ' + pc.n + '</button></div>' : '<div class="on-aide">Toutes les cures prévues sont faites.</div>'))
      + (t.cures.length ? '<table class="on-table" style="margin-top:10px"><tr><th>N°</th><th>Date</th><th>Poids</th><th>SC</th><th>PNN</th><th>Plaq.</th><th>Décision</th><th>Toxicité max</th><th></th></tr>' + t.cures.slice().sort(function (a, b) { return b.date.localeCompare(a.date); }).map(function (cu) {
        var tm = toxMax(cu);
        return '<tr><td>' + esc(cu.n) + '</td><td>' + dFr(cu.date) + '</td><td>' + esc(fr(cu.poids)) + '</td><td>' + esc(fr(cu.sc, 2)) + '</td><td>' + esc(fr(cu.pnn)) + '</td><td>' + esc(fr(cu.plaq)) + '</td><td>'
          + (cu.decision === 'faite' ? '<span class="on-badge vert">Faite' + (num(cu.reduction) ? ' −' + cu.reduction + ' %' : '') + '</span>' : '<span class="on-badge orange">Reportée</span>')
          + '</td><td>' + (tm ? '<span class="on-badge ' + (tm.g >= 3 ? 'rouge' : 'gris') + '">' + esc(tm.nom) + ' grade ' + tm.g + '</span>' : '') + '</td><td style="white-space:nowrap"><button class="on-btn sec petit" data-cu="' + esc(cu.id) + '">Ouvrir</button> <button class="on-btn sec petit" data-imp="' + esc(cu.id) + '">🖨</button></td></tr>';
      }).join('') + '</table>' : '') + '</div><div id="onCure"></div>';
    z.innerHTML = h;
    var lire = function () { ['intention', 'debut', 'cycles', 'statut', 'remarque'].forEach(function (k) { t[k] = val(z, k); }); };
    z.querySelector('[data-a="sauverT"]').onclick = function () {
      lire(); if (t.nouveau) { delete t.nouveau; D0.dossier.traitements.push(t); }
      enregistrer('Traitement enregistré', vueTraitement);
    };
    var bs = z.querySelector('[data-a="suppr"]');
    if (bs) bs.onclick = function () { if (!confirm('Supprimer définitivement ce traitement et ses cures ?')) return; D0.dossier.traitements = D0.dossier.traitements.filter(function (x) { return x !== t; }); D0.traitement = null; enregistrer('Traitement supprimé', vueTraitement); };
    var bc = z.querySelector('[data-a="cure"]');
    if (bc) bc.onclick = function () { lire(); vueCure($('onCure'), t, nouvelleCure(t, pc)); };
    z.querySelectorAll('[data-cu]').forEach(function (b) { b.onclick = function () { vueCure($('onCure'), t, t.cures.filter(function (x) { return x.id === b.dataset.cu; })[0]); }; });
    z.querySelectorAll('[data-imp]').forEach(function (b) { b.onclick = function () { imprimerPrescription(t, t.cures.filter(function (x) { return x.id === b.dataset.imp; })[0]); }; });
  }
  function toxMax(cu) {
    var m = null; TOXICITES.forEach(function (x) { var g = num((cu.toxicites || {})[x[0]]); if (g && (!m || g > m.g)) m = { nom: x[1], g: g }; }); return m;
  }
  function nouvelleCure(t, pc) {
    var der = t.cures.filter(function (c) { return c.decision === 'faite'; }).sort(function (a, b) { return b.date.localeCompare(a.date); })[0] || {};
    return { id: uid(), n: pc.n, date: pc.date > aujourdhui() ? pc.date : aujourdhui(), poids: der.poids || '', taille: der.taille || '', creat: '', pnn: '', plaq: '', hb: '', reduction: der.reduction || '', decision: 'faite', doses: [], toxicites: {}, nouvelle: true };
  }
  // Âge : calculé d'après la date de naissance si elle est connue, sinon l'âge saisi dans la fiche
  function agePatient(p) {
    var dn = p && (p.dob || p.naissance), d = dn ? new Date(String(dn).slice(0, 10) + 'T12:00:00') : null;
    if (d && !isNaN(d)) { var n = new Date(), a = n.getFullYear() - d.getFullYear(); if (n.getMonth() < d.getMonth() || (n.getMonth() === d.getMonth() && n.getDate() < d.getDate())) a--; return { age: a, source: 'naissance' }; }
    var s = num(p && p.age); return { age: s, source: s == null ? '' : 'fiche' };
  }
  // Contrôles de saisie (1.5.11) : aucune dose n'est calculée sur une valeur implausible ou une unité douteuse
  function mesures(t, cu, pat) {
    var p = pat || D0.p, poids = num(cu.poids), taille = num(cu.taille), creat = num(cu.creat), manuel = num(cu.dfg_manuel);
    var A = agePatient(p), age = A.age, sexe = p.sex === 'F' || p.sex === 'M' ? p.sex : '';
    var errPoids = [], errSc = [], errDfg = [], avert = [];
    if (poids != null && (poids < 25 || poids > 250)) errPoids.push('Poids ' + fr(poids) + ' kg hors de la plage plausible (25-250 kg) : vérifier la saisie.');
    if (taille != null && (taille < 100 || taille > 230)) errSc.push('Taille ' + fr(taille) + ' hors de la plage plausible (100-230 cm) : la taille se saisit en centimètres (170, pas 1,70).');
    errSc = errPoids.concat(errSc);
    var sc = errSc.length ? null : surface(poids, taille);
    if (sc && (sc < 1.1 || sc > 2.6)) avert.push('Surface corporelle ' + fr(sc, 2) + ' m² inhabituelle : vérifier le poids et la taille.');
    var dfg = null;
    if (manuel != null) {
      if (manuel < 5 || manuel > 250) errDfg.push('Clairance mesurée ' + fr(manuel) + ' mL/min hors de la plage plausible (5-250).'); else dfg = manuel;
    } else if (creat != null) {
      if (creat < 20) errDfg.push('Créatinine ' + fr(creat) + ' : valeur trop basse pour des µmol/L. Si le résultat est en mg/L, multiplier par 8,84 ; en mg/dL, par 88,4 (ex. 9 mg/L = 0,9 mg/dL = 80 µmol/L).');
      else if (creat > 1500) errDfg.push('Créatinine ' + fr(creat) + ' µmol/L hors de la plage plausible : vérifier la saisie.');
      if (!sexe) errDfg.push('Sexe non renseigné dans la fiche du patient : nécessaire pour la clairance de Cockcroft-Gault.');
      if (age == null) errDfg.push('Âge inconnu : renseigner la date de naissance du patient.');
      else if (age < 18 || age > 110) errDfg.push('Âge ' + age + ' ans hors du domaine de la formule de Cockcroft-Gault (adulte).');
      if (errPoids.length || poids == null) errDfg.push('Poids nécessaire et plausible pour la clairance.');
      if (!errDfg.length) dfg = cockcroft(age, poids, creat, sexe);
      if (dfg != null && A.source === 'fiche') avert.push('Âge repris du champ « âge » de la fiche (pas de date de naissance) : vérifier qu\'il est à jour.');
    }
    return { poids: errPoids.length ? null : poids, taille: taille, sc: sc, dfg: dfg, reduction: cu.reduction, age: age, errPoids: errPoids, errSc: errSc, errDfg: errDfg, avert: avert };
  }
  function vueCure(z, t, cu) {
    var P = t.protocole;
    var dessiner = function () {
      var m = mesures(t, cu), pb = feuVert(cu);
      var premiere = t.cures.filter(function (c) { return c.decision === 'faite' && c.id !== cu.id; }).sort(function (a, b) { return a.date.localeCompare(b.date); })[0];
      var varPoids = premiere && num(premiere.poids) && m.poids ? (m.poids - num(premiere.poids)) / num(premiere.poids) * 100 : null;
      var lignes = P.drogues.map(function (d, i) {
        var calc = doseDrogue(d, m, num(cu.n));
        if (calc == null && (d.cures === 'c1' && num(cu.n) > 1 || d.cures === 'suivantes' && num(cu.n) === 1)) return '';
        var deja = (cu.doses || []).filter(function (x) { return x.dci === d.dci; })[0];
        return '<tr><td><b>' + esc(d.dci) + '</b><div class="on-aide">' + esc(fr(d.dose)) + ' ' + esc(d.unite) + (d.parPrise ? ' par prise' : '') + ' · ' + esc(d.jours) + ' · ' + esc(d.voie) + '</div></td>'
          + '<td>' + (calc == null ? '<span class="on-aide">' + (d.unite === 'AUC' ? (m.errDfg.length ? 'non calculée : voir l\'alerte' : 'créatinine nécessaire') : d.unite === 'mg/kg' ? (m.errPoids.length ? 'non calculée : voir l\'alerte' : 'poids nécessaire') : (m.errSc.length ? 'non calculée : voir l\'alerte' : 'poids et taille nécessaires')) + '</span>' : '<b>' + fr(calc, 0) + ' mg</b>' + (d.parPrise ? ' par prise' : '')) + '</td>'
          + '<td>' + inp('dose.' + i, deja ? deja.mg : (calc == null ? '' : Math.round(calc)), 'mg') + '</td></tr>';
      }).join('');
      z.innerHTML = '<div class="on-carte"><h3>Cure ' + esc(cu.n) + ' — ' + esc(P.nom) + '</h3><div class="on-grille">'
        + champ('Date', inp('date', cu.date, '', 'date')) + champ('Poids (kg)', inp('poids', cu.poids)) + champ('Taille (cm)', inp('taille', cu.taille)) + champ('Créatinine (µmol/L)', inp('creat', cu.creat))
        + champ('PNN (G/L)', inp('pnn', cu.pnn)) + champ('Plaquettes (G/L)', inp('plaq', cu.plaq)) + champ('Hémoglobine (g/dL)', inp('hb', cu.hb)) + champ('Réduction de dose (%)', inp('reduction', cu.reduction, '0'))
        + champ('Clairance mesurée (mL/min), si disponible', inp('dfg_manuel', cu.dfg_manuel)) + '</div>'
        + '<div class="on-res">Surface corporelle (Mosteller) : <b>' + (m.sc ? fr(m.sc, 2) + ' m²' : '—') + '</b> · Clairance (Cockcroft-Gault) : <b>' + (m.dfg ? fr(m.dfg, 0) + ' mL/min' : '—') + '</b>' + (m.dfg > 125 ? ' (plafonnée à 125 pour Calvert)' : '') + '</div>'
        + (m.errSc.concat(m.errDfg.filter(function (x) { return m.errSc.indexOf(x) < 0; })).length ? '<div class="on-alerte rouge">⚠ Doses non calculées : ' + esc(m.errSc.concat(m.errDfg.filter(function (x) { return m.errSc.indexOf(x) < 0; })).join(' ')) + '</div>' : '')
        + (m.avert.length ? '<div class="on-alerte">' + esc(m.avert.join(' ')) + '</div>' : '')
        + (pb.length ? '<div class="on-alerte rouge">⚠ Bilan avant cure : ' + esc(pb.join(', ')) + '. Envisager un report ou une réduction selon le protocole.</div>' : (num(cu.pnn) != null && num(cu.plaq) != null ? '<div class="on-ok">✔ Bilan avant cure compatible (PNN ≥ 1,5 G/L, plaquettes ≥ 100 G/L).</div>' : ''))
        + (varPoids != null && Math.abs(varPoids) >= 10 ? '<div class="on-alerte">Poids ' + (varPoids > 0 ? '+' : '') + fr(varPoids, 0) + ' % depuis la première cure : doses recalculées sur le poids du jour.</div>' : '')
        + (m.dfg && m.dfg < 60 && P.drogues.some(function (d) { return /cisplatine/i.test(d.dci); }) ? '<div class="on-alerte rouge">Clairance &lt; 60 mL/min avec du cisplatine : vérifier l\'indication (néphrotoxicité).</div>' : '')
        + '<table class="on-table" style="margin-top:12px"><tr><th>Médicament</th><th>Dose calculée</th><th style="width:140px">Dose délivrée (mg)</th></tr>' + lignes + '</table>'
        + '<div class="on-aide" style="margin-top:6px">' + esc(AVERTISSEMENT) + '</div>'
        + '<h3 style="margin-top:16px">Toxicités depuis la cure précédente (CTCAE v5)</h3><div class="on-grille">' + TOXICITES.map(function (x) { return champ(x[1], sel('tox.' + x[0], (cu.toxicites || {})[x[0]], [['', '—'], ['0', 'Grade 0'], ['1', 'Grade 1'], ['2', 'Grade 2'], ['3', 'Grade 3'], ['4', 'Grade 4']])); }).join('') + '</div>'
        + '<div class="on-grille" style="margin-top:10px">' + champ('Décision', sel('decision', cu.decision, [['faite', 'Cure faite'], ['reportee', 'Cure reportée']])) + champ('Si reportée : nouvelle date', inp('report', cu.report, '', 'date')) + champ('Remarque', txt('note', cu.note, 2), true) + '</div>'
        + '<div class="on-ligne" style="justify-content:flex-end;margin-top:12px">' + (cu.nouvelle ? '' : '<button class="on-btn danger" data-a="supprCure">Supprimer</button>') + '<button class="on-btn sec" data-a="imp">🖨 Prescription</button><button class="on-btn" data-a="valider">Enregistrer la cure</button></div></div>';
      z.querySelectorAll('[data-k]').forEach(function (el) { el.addEventListener('change', function () { lire(); if (/^dose\./.test(el.dataset.k)) return; cu.doses = []; dessiner(); }); });
      z.querySelector('[data-a="valider"]').onclick = function () {
        lire(); var mm = mesures(t, cu); cu.sc = mm.sc ? arr(mm.sc, 2) : ''; cu.dfg = mm.dfg ? arr(mm.dfg, 0) : '';
        var mx = toxMax(cu);
        if (cu.nouvelle) { delete cu.nouvelle; t.cures.push(cu); }
        enregistrer('Cure ' + cu.n + ' enregistrée' + (mx && mx.g >= 3 ? ' — toxicité de grade ' + mx.g + ' : adapter la cure suivante' : ''), vueTraitement);
      };
      z.querySelector('[data-a="imp"]').onclick = function () { lire(); var mm = mesures(t, cu); cu.sc = mm.sc ? arr(mm.sc, 2) : ''; cu.dfg = mm.dfg ? arr(mm.dfg, 0) : ''; imprimerPrescription(t, cu); };
      var bs = z.querySelector('[data-a="supprCure"]');
      if (bs) bs.onclick = function () { if (!confirm('Supprimer cette cure ?')) return; t.cures = t.cures.filter(function (x) { return x !== cu; }); enregistrer('Cure supprimée', vueTraitement); };
      try { z.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) {}
    };
    var lire = function () {
      ['date', 'poids', 'taille', 'creat', 'pnn', 'plaq', 'hb', 'reduction', 'dfg_manuel', 'decision', 'report', 'note'].forEach(function (k) { cu[k] = val(z, k); });
      cu.toxicites = {}; TOXICITES.forEach(function (x) { var v = val(z, 'tox.' + x[0]); if (v !== '') cu.toxicites[x[0]] = v; });
      var anciennes = cu.doses || []; cu.doses = [];
      P.drogues.forEach(function (d, i) { var el = z.querySelector('[data-k="dose.' + i + '"]'); if (el) cu.doses.push({ dci: d.dci, mg: el.value.replace(',', '.') }); });
      if (!cu.doses.length) cu.doses = anciennes;
    };
    dessiner();
  }

  // ── Marqueurs tumoraux ──
  function vueMarqueurs(c) {
    var M = D0.dossier.marqueurs, noms = MARQUEURS.concat(M.map(function (x) { return x.nom; })).filter(function (x, i, a) { return a.indexOf(x) === i; });
    var suivis = noms.filter(function (n) { return M.some(function (x) { return x.nom === n; }); });
    c.innerHTML = '<div class="on-carte"><h3>Nouveau dosage</h3><div class="on-ligne">' + inp('date', aujourdhui(), '', 'date').replace('class="on-in"', 'class="on-in" style="width:160px"') + sel('nom', 'ACE', noms) + inp('valeur', '', 'valeur').replace('class="on-in"', 'class="on-in" style="width:120px"') + inp('unite', '', 'unité (ng/mL, UI/mL…)').replace('class="on-in"', 'class="on-in" style="width:180px"') + '<button class="on-btn" data-a="ajout">＋ Ajouter</button></div></div>'
      + (suivis.length ? suivis.map(function (n) {
        var pts = M.filter(function (x) { return x.nom === n; }).sort(function (a, b) { return a.date.localeCompare(b.date); });
        return '<div class="on-carte"><h3>' + esc(n) + '</h3>' + courbe(pts.map(function (x) { return { date: x.date, val: x.valeur }; }), pts[pts.length - 1].unite)
          + '<div class="on-aide" style="margin-top:6px">' + pts.slice().reverse().map(function (x) { return dFr(x.date) + ' : <b>' + esc(fr(x.valeur)) + '</b> ' + esc(x.unite || ''); }).join(' · ') + '</div></div>';
      }).join('') : '<div class="on-carte on-aide">Aucun marqueur noté.</div>');
    c.querySelector('[data-a="ajout"]').onclick = function () {
      var v = val(c, 'valeur').trim(); if (!v) { toast('Indiquez la valeur', 'error'); return; }
      var n = val(c, 'nom'), u = val(c, 'unite') || ((M.filter(function (x) { return x.nom === n; }).pop() || {}).unite || '');
      M.push({ date: val(c, 'date') || aujourdhui(), nom: n, valeur: v.replace(',', '.'), unite: u }); enregistrer(n + ' noté', vueMarqueurs);
    };
  }

  // ── RCP ──
  function vueRcp(c) {
    var R = D0.dossier.rcp;
    c.innerHTML = '<div class="on-carte"><h3>Nouvelle présentation en RCP</h3><div class="on-grille">' + champ('Date', inp('date', aujourdhui(), '', 'date')) + champ('Lieu / établissement', inp('lieu', '')) + champ('Participants', inp('participants', '', 'oncologue, chirurgien, radiothérapeute, pathologiste…'))
      + champ('Question posée', txt('question', '', 2), true) + champ('Proposition thérapeutique', txt('decision', '', 3), true) + '</div><div class="on-ligne" style="justify-content:flex-end;margin-top:10px"><button class="on-btn" data-a="ajout">Enregistrer</button></div></div>'
      + R.slice().reverse().map(function (x, i) { var k = R.length - 1 - i; return '<div class="on-carte"><div class="on-ligne" style="justify-content:space-between"><h3 style="margin:0">RCP du ' + dFr(x.date) + (x.lieu ? ' — ' + esc(x.lieu) : '') + '</h3><button class="on-btn sec petit" data-imp="' + k + '">🖨 Fiche RCP</button></div>'
        + '<p style="margin:8px 0 4px"><b>Question :</b> ' + esc(x.question) + '</p><p style="margin:0"><b>Proposition :</b> ' + esc(x.decision) + '</p>' + (x.participants ? '<p class="on-aide" style="margin:6px 0 0">' + esc(x.participants) + '</p>' : '') + '</div>'; }).join('');
    c.querySelector('[data-a="ajout"]').onclick = function () {
      if (!val(c, 'decision').trim()) { toast('Indiquez la proposition thérapeutique', 'error'); return; }
      R.push({ date: val(c, 'date') || aujourdhui(), lieu: val(c, 'lieu'), participants: val(c, 'participants'), question: val(c, 'question'), decision: val(c, 'decision') }); enregistrer('RCP enregistrée', vueRcp);
    };
    c.querySelectorAll('[data-imp]').forEach(function (b) { b.onclick = function () { imprimerRcp(R[+b.dataset.imp]); }; });
  }

  // ── Surveillance et soins de support ──
  function vueSuivi(c) {
    var S = D0.dossier.surveillance, Sp = D0.dossier.support, proch = S.fin && num(S.rythme) ? prochaineSurveillance(S) : '';
    c.innerHTML = '<div class="on-carte"><h3>Surveillance après traitement</h3><div class="on-grille">' + champ('Fin du traitement', inp('fin', S.fin, '', 'date')) + champ('Consultation tous les (mois)', inp('rythme', S.rythme, 'ex. 3'))
      + champ('Dernière consultation de surveillance', inp('derniere', S.derniere, '', 'date')) + champ('Examens à prévoir', txt('examens', S.examens, 2, 'ex. mammographie annuelle, scanner TAP à 6 mois, ACE…'), true) + '</div>'
      + (proch ? '<div class="on-res">Prochaine consultation de surveillance : <b>' + dFr(proch) + '</b></div>' : '') + '<div class="on-ligne" style="justify-content:flex-end;margin-top:10px"><button class="on-btn" data-a="sauverS">Enregistrer</button></div></div>'
      + '<div class="on-carte"><h3>Soins de support</h3><div class="on-ligne">' + inp('sDate', aujourdhui(), '', 'date').replace('class="on-in"', 'class="on-in" style="width:160px"')
      + sel('sEva', '', [['', 'Douleur EVA…']].concat([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(function (i) { return [String(i), 'EVA ' + i + '/10']; }))) + inp('sNote', '', 'nutrition, psychologue, kinésithérapie, soins palliatifs…').replace('class="on-in"', 'class="on-in" style="flex:1;min-width:240px"') + '<button class="on-btn sec" data-a="support">＋ Noter</button></div>'
      + courbe(Sp.filter(function (x) { return x.eva !== '' && x.eva != null; }).map(function (x) { return { date: x.date, val: x.eva }; }), 'EVA /10')
      + (Sp.length ? '<table class="on-table" style="margin-top:8px"><tr><th>Date</th><th>EVA</th><th>Remarque</th></tr>' + Sp.slice().reverse().map(function (x) { return '<tr><td>' + dFr(x.date) + '</td><td>' + (x.eva !== '' && x.eva != null ? '<span class="on-badge ' + (+x.eva >= 7 ? 'rouge' : +x.eva >= 4 ? 'orange' : 'vert') + '">' + esc(x.eva) + '/10</span>' : '') + '</td><td>' + esc(x.note || '') + '</td></tr>'; }).join('') + '</table>' : '') + '</div>';
    c.querySelector('[data-a="sauverS"]').onclick = function () { ['fin', 'rythme', 'derniere', 'examens'].forEach(function (k) { S[k] = val(c, k); }); enregistrer('Surveillance enregistrée', vueSuivi); };
    c.querySelector('[data-a="support"]').onclick = function () { var e = val(c, 'sEva'), n = val(c, 'sNote').trim(); if (e === '' && !n) { toast('Notez une EVA ou une remarque', 'error'); return; } Sp.push({ date: val(c, 'sDate') || aujourdhui(), eva: e, note: n }); enregistrer('Noté', vueSuivi); };
  }
  function prochaineSurveillance(S) { var base = S.derniere && S.derniere > (S.fin || '') ? S.derniere : S.fin; return base ? ajouterMois(base, num(S.rythme) || 3) : ''; }

  // ── Impressions ──
  function entete() {
    var C = window.__CAB_TEXTE || function () { return ''; };
    return '<div class="ent"><div><div class="cab">' + esc(C('drNom')) + '</div><div>' + esc(C('specialite')) + '</div><div>' + esc(C('adresseVille')) + '</div><div>' + esc(C('tels')) + '</div></div><div style="text-align:right">' + esc(C('ordreLigne')) + '<br>' + esc(C('cnamLigne')) + '</div></div>';
  }
  var CSS_IMP = '@page{size:A4;margin:14mm}body{font-family:Arial,sans-serif;color:#111;font-size:12.5px;line-height:1.45}.ent{display:flex;justify-content:space-between;border-bottom:2px solid #9d174d;padding-bottom:10px;margin-bottom:16px}.cab{font-size:17px;font-weight:700;color:#9d174d}'
    + 'h1{font-size:18px;text-align:center;margin:10px 0 4px;letter-spacing:1px}.sous{text-align:center;color:#555;margin-bottom:14px}h2{font-size:13px;margin:14px 0 4px;color:#9d174d;text-transform:uppercase;letter-spacing:.6px}p{margin:4px 0;white-space:pre-wrap}'
    + 'table{width:100%;border-collapse:collapse;margin:8px 0}td,th{border:1px solid #bbb;padding:6px 8px;vertical-align:top;text-align:left}th,td.l{background:#fdf2f8}td.l{width:32%;font-weight:700}.sig{display:flex;justify-content:space-between;margin-top:40px}.sig div{width:45%;border-top:1px solid #999;padding-top:6px;text-align:center;color:#444}.petit{font-size:10.5px;color:#555}';
  function imprimerHtml(titre, corps) {
    var doc = '<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>' + esc(titre) + '</title><style>' + CSS_IMP + '</style></head><body>' + corps + '</body></html>';
    window.__onDernierDoc = doc;
    var f = document.createElement('iframe'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'; document.body.appendChild(f);
    f.contentDocument.open(); f.contentDocument.write(doc); f.contentDocument.close();
    setTimeout(function () { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { toast('Impression impossible : ' + e.message, 'error'); } setTimeout(function () { f.remove(); }, 2000); }, 300);
  }
  function lignePatient(p) { return '<p><b>Patient :</b> ' + esc(p.name) + (p.age ? ' — ' + esc(p.age) + ' ans' : '') + (p.sex ? ' — ' + (p.sex === 'F' ? 'Femme' : 'Homme') : '') + '</p>'; }
  function imprimerPrescription(t, cu) {
    var P = t.protocole, m = mesures(t, cu), C = window.__CAB_TEXTE || function () { return ''; }, g = D0.dossier.diagnostic;
    var lignes = P.drogues.map(function (d) {
      var calc = doseDrogue(d, m, num(cu.n)); if (calc == null && d.cures) return '';
      var del = (cu.doses || []).filter(function (x) { return x.dci === d.dci; })[0];
      return '<tr><td><b>' + esc(d.dci) + '</b></td><td>' + esc(fr(d.dose)) + ' ' + esc(d.unite) + '</td><td>' + (num(cu.reduction) ? '−' + esc(cu.reduction) + ' %' : '') + '</td><td><b>' + esc(del && del.mg ? fr(del.mg) : calc == null ? '' : fr(calc, 0)) + ' mg</b>' + (d.parPrise ? ' par prise' : '') + '</td><td>' + esc(d.jours) + '</td><td>' + esc(d.voie) + '</td></tr>';
    }).join('');
    imprimerHtml('Prescription de chimiothérapie', entete() + '<h1>PRESCRIPTION DE CHIMIOTHÉRAPIE</h1><div class="sous">' + esc(P.nom) + ' — cure ' + esc(cu.n) + (num(t.cycles) ? ' / ' + esc(t.cycles) : '') + ' — ' + dFr(cu.date) + '</div>' + lignePatient(D0.p)
      + (g.siege ? '<p><b>Diagnostic :</b> ' + esc([g.siege, g.histologie, g.stade ? 'stade ' + g.stade : ''].filter(Boolean).join(', ')) + '</p>' : '')
      + '<table><tr><td class="l">Poids / taille</td><td>' + esc(fr(cu.poids)) + ' kg / ' + esc(fr(cu.taille)) + ' cm</td><td class="l">Surface corporelle (Mosteller)</td><td>' + (m.sc ? fr(m.sc, 2) + ' m²' : '—') + '</td></tr>'
      + '<tr><td class="l">Clairance de la créatinine</td><td>' + (m.dfg ? fr(m.dfg, 0) + ' mL/min' : '—') + '</td><td class="l">PNN / plaquettes / Hb</td><td>' + esc([fr(cu.pnn), fr(cu.plaq), fr(cu.hb)].map(function (x) { return x || '—'; }).join(' / ')) + '</td></tr></table>'
      + '<h2>Médicaments</h2><table><tr><th>Médicament</th><th>Dose de référence</th><th>Réduction</th><th>Dose prescrite</th><th>Jours</th><th>Voie / durée</th></tr>' + lignes + '</table>'
      + '<p><b>' + esc((EMETO[P.emeto] || EMETO.faible)[0]) + ' :</b> ' + esc((EMETO[P.emeto] || EMETO.faible)[1]) + '</p>' + (P.remarque ? '<p>' + esc(P.remarque) + '</p>' : '')
      + '<p class="petit">' + esc(AVERTISSEMENT) + '</p><div class="sig"><div>Vérification pharmacie / infirmier(e)</div><div>' + esc(C('drNom')) + '</div></div>');
  }
  function imprimerRcp(x) {
    var g = D0.dossier.diagnostic, b = g.bio, C = window.__CAB_TEXTE || function () { return ''; };
    var bios = BIOMARQUEURS.filter(function (y) { return b[y[0]]; }).map(function (y) { return y[1] + ' : ' + b[y[0]]; }).concat(b.autres ? [b.autres] : []);
    imprimerHtml('Fiche RCP', entete() + '<h1>FICHE DE RÉUNION DE CONCERTATION PLURIDISCIPLINAIRE</h1><div class="sous">' + dFr(x.date) + (x.lieu ? ' — ' + esc(x.lieu) : '') + '</div>' + lignePatient(D0.p)
      + '<table><tr><td class="l">Localisation, histologie</td><td>' + esc([g.siege, g.histologie, g.grade].filter(Boolean).join(', ')) + '</td></tr><tr><td class="l">TNM, stade</td><td>' + esc([g.cT, g.cN, g.cM].filter(Boolean).join(' ') + (g.pT || g.pN ? ' — p' + [g.pT, g.pN].filter(Boolean).join(' ') : '') + (g.stade ? ' — stade ' + g.stade : '')) + '</td></tr>'
      + '<tr><td class="l">Biomarqueurs</td><td>' + esc(bios.join(' · ')) + '</td></tr><tr><td class="l">État général</td><td>' + esc(D0.dossier.ecog.length ? 'ECOG ' + D0.dossier.ecog[D0.dossier.ecog.length - 1].score : '') + '</td></tr></table>'
      + '<h2>Question posée</h2><p>' + esc(x.question) + '</p><h2>Proposition thérapeutique</h2><p>' + esc(x.decision) + '</p>' + (x.participants ? '<h2>Participants</h2><p>' + esc(x.participants) + '</p>' : '')
      + '<div class="sig"><div></div><div>' + esc(C('drNom')) + '</div></div>');
  }

  // ═════════════ Hôpital de jour ═════════════
  async function ouvrirHdj(onglet) {
    var o = overlay('🎗️ Hôpital de jour', 'Cures programmées, rappels, protocoles', [['planning', 'Planning des cures'], ['rappels', 'Rappels'], ['protocoles', 'Protocoles'], ['tarifs', 'Motifs et tarifs']], onglet || 'planning');
    $('onCorps').innerHTML = '<div class="on-aide">Chargement…</div>';
    try { var r = await Promise.all([q(sb.from('onco_dossiers').select('*')), chargerProtocoles(), chargerTarifs()]); H = { dossiers: (r[0] || []).map(function (d) { return normDossier(d, d.patient_id); }), onglet: onglet || 'planning', proto: null }; }
    catch (e) { $('onCorps').innerHTML = '<div class="on-alerte">' + esc(e.message) + '</div>'; return; }
    onglets(o, function (k) { H.onglet = k; rendreHdj(); });
    rendreHdj();
  }
  function nomPatient(id) { var p = patientParId(id); return p ? p.name : 'Patient supprimé'; }
  function ouvrirPatient(id, onglet, tid) {
    var idx = patientsListe().findIndex(function (p) { return String(p.id) === String(id); }); if (idx < 0) return;
    fermer(); try { ouvrirConsultation(idx); } catch (e) {}
    setTimeout(function () { ouvrirDossier(onglet || 'traitement', tid); }, 600);
  }
  function curesProgrammees() {
    var L = [];
    H.dossiers.forEach(function (d) { d.traitements.forEach(function (t) { var pc = prochaineCure(t); if (pc) L.push({ date: pc.date, n: pc.n, pid: d.patient_id, t: t }); }); });
    return L.sort(function (a, b) { return a.date.localeCompare(b.date); });
  }
  function rendreHdj() {
    var c = $('onCorps'); if (!c || !H) return;
    var auj = aujourdhui();
    if (H.onglet === 'planning') {
      var L = curesProgrammees(), jours = {}; L.forEach(function (x) { (jours[x.date < auj ? 'retard' : x.date] = jours[x.date < auj ? 'retard' : x.date] || []).push(x); });
      c.innerHTML = L.length ? Object.keys(jours).sort().map(function (j) {
        return '<div class="on-carte"><div class="on-ligne" style="justify-content:space-between"><h3 style="margin:0">' + (j === 'retard' ? 'En retard' : dFr(j) + (j === auj ? ' — aujourd\'hui' : '')) + ' (' + jours[j].length + ')</h3>' + (j !== 'retard' ? '<button class="on-btn sec petit" data-jour="' + j + '">🖨 Planning du jour</button>' : '') + '</div>'
          + '<table class="on-table" style="margin-top:8px"><tr><th>Date</th><th>Patient</th><th>Protocole</th><th>Cure</th></tr>' + jours[j].map(function (x) { return '<tr style="cursor:pointer" data-pat="' + esc(x.pid) + '" data-tid="' + esc(x.t.id) + '"><td>' + (x.date < auj ? '<span class="on-badge rouge">' + dFr(x.date) + '</span>' : dFr(x.date)) + '</td><td><b>' + esc(nomPatient(x.pid)) + '</b></td><td>' + esc(x.t.protocole.nom) + '</td><td>' + x.n + (num(x.t.cycles) ? ' / ' + esc(x.t.cycles) : '') + '</td></tr>'; }).join('') + '</table></div>';
      }).join('') : '<div class="on-carte on-aide">Aucune cure programmée.</div>';
      c.querySelectorAll('[data-jour]').forEach(function (b) { b.onclick = function () { imprimerPlanning(b.dataset.jour, jours[b.dataset.jour]); }; });
    } else if (H.onglet === 'rappels') {
      var R = [];
      H.dossiers.forEach(function (d) {
        var S = d.surveillance; if (S.fin && num(S.rythme)) R.push({ date: prochaineSurveillance(S), pid: d.patient_id, quoi: 'Consultation de surveillance' + (S.examens ? ' — ' + S.examens : ''), onglet: 'suivi' });
        d.traitements.forEach(function (t) { if (/trastuzumab/i.test(t.protocole.nom) && t.statut === 'en_cours') { R.push({ date: ajouterMois(t.debut, 3 * (1 + Math.floor(ecartJours(t.debut, auj) / 91))), pid: d.patient_id, quoi: 'Trastuzumab : échographie cardiaque (FEVG) tous les 3 mois', onglet: 'traitement', tid: t.id }); } });
      });
      var cum = []; H.dossiers.forEach(function (d) { var x = cumulAnthra(d); Object.keys(x).forEach(function (k) { if (x[k] >= ANTHRA[k].seuil * 0.8) cum.push({ pid: d.patient_id, txt: ANTHRA[k].nom + ' : ' + fr(x[k], 0) + ' mg/m² cumulés' }); }); });
      R = R.filter(function (r) { return r.date; }).sort(function (a, b) { return a.date.localeCompare(b.date); });
      c.innerHTML = '<div class="on-carte"><h3>Rappels</h3>' + (R.length ? '<table class="on-table"><tr><th>Date</th><th>Patient</th><th>À faire</th></tr>' + R.map(function (r) { return '<tr style="cursor:pointer" data-pat="' + esc(r.pid) + '" data-onglet="' + r.onglet + '"' + (r.tid ? ' data-tid="' + esc(r.tid) + '"' : '') + '><td><span class="on-badge ' + (r.date < auj ? 'rouge' : 'rose') + '">' + dFr(r.date) + '</span></td><td><b>' + esc(nomPatient(r.pid)) + '</b></td><td>' + esc(r.quoi) + '</td></tr>'; }).join('') + '</table>' : '<div class="on-aide">Aucun rappel.</div>') + '</div>'
        + (cum.length ? '<div class="on-carte"><h3>Anthracyclines : doses cumulées proches du seuil</h3>' + cum.map(function (x) { return '<div class="on-alerte" style="cursor:pointer" data-pat="' + esc(x.pid) + '"><b>' + esc(nomPatient(x.pid)) + '</b> — ' + esc(x.txt) + '</div>'; }).join('') + '</div>' : '');
    } else if (H.onglet === 'protocoles') {
      vueProtocoles(c); return;
    } else if (H.onglet === 'tarifs') {
      c.innerHTML = '<div class="on-carte"><h3>Motifs et tarifs (proposés dans la fiche de consultation)</h3><table class="on-table"><tr><th>Motif</th><th style="width:140px">Tarif</th><th style="width:40px"></th></tr>'
        + tarifs.map(function (t, i) { return '<tr><td>' + inp('t.' + i + '.libelle', t.libelle) + '</td><td>' + inp('t.' + i + '.prix', t.prix, 'montant') + '</td><td><button class="on-btn danger petit" data-sup="' + i + '">✕</button></td></tr>'; }).join('')
        + '</table><div class="on-ligne" style="margin-top:10px"><button class="on-btn sec" data-a="ajout">＋ Motif</button><button class="on-btn" data-a="sauver">Enregistrer</button></div></div>';
      var lireT = function () { c.querySelectorAll('[data-k^="t."]').forEach(function (el) { var k = el.dataset.k.split('.'); tarifs[+k[1]][k[2]] = el.value; }); };
      c.querySelectorAll('[data-sup]').forEach(function (b) { b.onclick = async function () { lireT(); var t = tarifs.splice(+b.dataset.sup, 1)[0]; if (t && t.id) { try { await q(sb.from('onco_tarifs').delete().eq('id', t.id)); } catch (e) {} } rendreHdj(); }; });
      c.querySelector('[data-a="ajout"]').onclick = function () { lireT(); tarifs.push({ libelle: '', prix: '', ordre: tarifs.length }); rendreHdj(); };
      c.querySelector('[data-a="sauver"]').onclick = async function () {
        lireT();
        try {
          for (var i = 0; i < tarifs.length; i++) { var t = tarifs[i]; if (!String(t.libelle || '').trim()) continue; var l = { libelle: t.libelle.trim(), prix: t.prix, ordre: i }; if (t.id) await q(sb.from('onco_tarifs').update(l).eq('id', t.id)); else { var r = await q(sb.from('onco_tarifs').insert(l).select().single()); t.id = r && r.id; } }
          motifsPrets = false; toast('Tarifs enregistrés');
        } catch (e) { toast(e.message, 'error'); }
      };
    }
    c.querySelectorAll('[data-pat]').forEach(function (tr) { tr.onclick = function () { ouvrirPatient(tr.dataset.pat, tr.dataset.onglet, tr.dataset.tid); }; });
  }
  function vueProtocoles(c) {
    var P = H.proto;
    c.innerHTML = '<div class="on-cols"><div><button class="on-btn" id="onNouveauProto" style="width:100%;margin-bottom:10px">＋ Nouveau protocole</button>' + protocoles.map(function (p, i) { return '<div class="on-item' + (P === p ? ' on' : '') + '" data-p="' + i + '"><b>' + esc(p.nom) + '</b>toutes les ' + esc(p.cycle) + ' jours · ' + p.drogues.length + ' médicament(s)</div>'; }).join('') + '</div><div id="onProto"></div></div>';
    c.querySelectorAll('[data-p]').forEach(function (el) { el.onclick = function () { H.proto = protocoles[+el.dataset.p]; vueProtocoles(c); }; });
    $('onNouveauProto').onclick = function () { H.proto = { nom: '', cycle: 21, emeto: 'faible', drogues: [{ dci: '', dose: '', unite: 'mg/m²', jours: 'J1', voie: 'IV' }], nouveau: true }; vueProtocoles(c); };
    var z = $('onProto');
    if (!P) { z.innerHTML = '<div class="on-carte on-aide">Choisissez un protocole pour le modifier, ou créez le vôtre.<br><br>' + esc(AVERTISSEMENT) + '</div>'; return; }
    z.innerHTML = '<div class="on-carte"><h3>' + (P.nouveau ? 'Nouveau protocole' : esc(P.nom)) + '</h3><div class="on-grille">' + champ('Nom', inp('nom', P.nom)) + champ('Cycle (jours)', inp('cycle', P.cycle))
      + champ('Risque émétogène', sel('emeto', P.emeto, [['eleve', 'Élevé'], ['modere', 'Modéré'], ['faible', 'Faible'], ['minimal', 'Minimal']])) + champ('Remarque', txt('remarque', P.remarque, 2), true) + '</div>'
      + '<table class="on-table" style="margin-top:10px"><tr><th>Médicament</th><th style="width:90px">Dose</th><th style="width:110px">Unité</th><th style="width:110px">Jours</th><th>Voie / durée</th><th style="width:130px">Cures</th><th></th></tr>' + P.drogues.map(function (d, i) {
        return '<tr><td>' + inp('d.' + i + '.dci', d.dci) + '</td><td>' + inp('d.' + i + '.dose', d.dose) + '</td><td>' + sel('d.' + i + '.unite', d.unite, ['mg/m²', 'mg/kg', 'AUC', 'mg']) + '</td><td>' + inp('d.' + i + '.jours', d.jours) + '</td><td>' + inp('d.' + i + '.voie', d.voie) + '</td><td>' + sel('d.' + i + '.cures', d.cures || '', [['', 'Toutes'], ['c1', 'Cure 1 seulement'], ['suivantes', 'À partir de la cure 2']]) + '</td><td><button class="on-btn danger petit" data-supd="' + i + '">✕</button></td></tr>';
      }).join('') + '</table><div class="on-ligne" style="margin-top:10px"><button class="on-btn sec petit" data-a="ajoutD">＋ Médicament</button></div>'
      + '<div class="on-aide" style="margin-top:8px">' + esc(AVERTISSEMENT) + '</div>'
      + '<div class="on-ligne" style="justify-content:flex-end;margin-top:12px">' + (P.nouveau ? '' : '<button class="on-btn danger" data-a="suppr">Supprimer</button>') + '<button class="on-btn" data-a="sauver">Enregistrer</button></div></div>';
    var lire = function () {
      P.nom = val(z, 'nom'); P.cycle = num(val(z, 'cycle')) || 21; P.emeto = val(z, 'emeto'); P.remarque = val(z, 'remarque');
      P.drogues = P.drogues.map(function (d, i) { var o = { dci: val(z, 'd.' + i + '.dci'), dose: val(z, 'd.' + i + '.dose').replace(',', '.'), unite: val(z, 'd.' + i + '.unite'), jours: val(z, 'd.' + i + '.jours'), voie: val(z, 'd.' + i + '.voie') }; var cu = val(z, 'd.' + i + '.cures'); if (cu) o.cures = cu; if (d.parPrise) o.parPrise = true; return o; });
    };
    z.querySelector('[data-a="ajoutD"]').onclick = function () { lire(); P.drogues.push({ dci: '', dose: '', unite: 'mg/m²', jours: 'J1', voie: 'IV' }); vueProtocoles(c); };
    z.querySelectorAll('[data-supd]').forEach(function (b) { b.onclick = function () { lire(); P.drogues.splice(+b.dataset.supd, 1); vueProtocoles(c); }; });
    z.querySelector('[data-a="sauver"]').onclick = async function () {
      lire(); P.drogues = P.drogues.filter(function (d) { return d.dci.trim(); });
      if (!P.nom.trim() || !P.drogues.length) { toast('Nom et au moins un médicament nécessaires', 'error'); return; }
      var l = { nom: P.nom.trim(), cycle: P.cycle, emeto: P.emeto, remarque: P.remarque, drogues: P.drogues, ordre: P.ordre != null ? P.ordre : protocoles.length };
      try {
        if (P.id) await q(sb.from('onco_protocoles').update(l).eq('id', P.id));
        else { var r = await q(sb.from('onco_protocoles').insert(l).select().single()); P.id = r && r.id; delete P.nouveau; P.ordre = l.ordre; protocoles.push(P); }
        toast('Protocole enregistré'); vueProtocoles(c);
      } catch (e) { toast(e.message, 'error'); }
    };
    var bs = z.querySelector('[data-a="suppr"]');
    if (bs) bs.onclick = async function () { if (!confirm('Supprimer définitivement le protocole « ' + P.nom + ' » ?\n(Les traitements déjà commencés gardent leur copie.)')) return; try { await q(sb.from('onco_protocoles').delete().eq('id', P.id)); protocoles = protocoles.filter(function (x) { return x !== P; }); H.proto = null; vueProtocoles(c); } catch (e) { toast(e.message, 'error'); } };
  }
  function imprimerPlanning(j, L) {
    imprimerHtml('Planning de l\'hôpital de jour', entete() + '<h1>PLANNING DE L\'HÔPITAL DE JOUR</h1><div class="sous">' + dFr(j) + '</div><table><tr><th>Patient</th><th>Âge</th><th>Protocole</th><th>Cure</th><th>Bilan reçu</th></tr>'
      + L.map(function (x) { var p = patientParId(x.pid) || {}; return '<tr><td>' + esc(p.name || '') + '</td><td>' + esc(p.age || '') + '</td><td>' + esc(x.t.protocole.nom) + '</td><td>' + x.n + (num(x.t.cycles) ? ' / ' + esc(x.t.cycles) : '') + '</td><td>☐</td></tr>'; }).join('') + '</table>');
  }

  // ═════════════ Fiche de consultation : ECOG, douleur, motifs ═════════════
  function ajouterFiche() {
    if ($('onFiche')) return true;
    var grille = document.querySelector('.consult-vitals'); if (!grille) return false;
    grille.insertAdjacentHTML('afterend', '<div id="onFiche" style="margin:10px 0 4px;background:#fdf2f8;border:1px solid #fbcfe8;border-radius:14px;padding:10px 12px;display:flex;gap:16px;flex-wrap:wrap;align-items:flex-end">'
      + '<div style="font-size:12px;font-weight:700;color:#831843;text-transform:uppercase;letter-spacing:.8px;width:100%">Oncologie</div>'
      + '<label style="display:flex;flex-direction:column;gap:3px;font-size:11.5px;font-weight:600;color:#475569">État général (ECOG)<select id="onEcog" style="padding:7px 8px;border:1px solid #cbd5e1;border-radius:8px;font:inherit;font-size:13.5px;min-width:280px"><option value="">—</option>' + ECOG.map(function (e) { return '<option value="' + e[0] + '">' + esc(e[1]) + '</option>'; }).join('') + '</select></label>'
      + '<label style="display:flex;flex-direction:column;gap:3px;font-size:11.5px;font-weight:600;color:#475569">Douleur (EVA /10)<input id="onEva" inputmode="numeric" style="padding:7px 8px;border:1px solid #cbd5e1;border-radius:8px;font:inherit;font-size:14px;width:110px"></label></div>');
    return true;
  }
  function lireFiche() { var o = {}, e = $('onEcog'), v = $('onEva'); if (e && e.value !== '') o.ecog = e.value; if (v && v.value.trim() !== '') o.eva = v.value.trim(); return o; }
  function ecrireFiche(o) { o = o || {}; if ($('onEcog')) $('onEcog').value = o.ecog || ''; if ($('onEva')) $('onEva').value = o.eva || ''; }
  if (typeof window.getExamChecks === 'function') {
    var getAvant = window.getExamChecks;
    window.getExamChecks = function () { var r = getAvant.apply(this, arguments) || {}; var x = lireFiche(); if (Object.keys(x).length) r._onco = x; return r; };
  }
  var motifsPrets = false;
  async function preparerMotifs(valeur) {
    var s = $('consultMotif'); if (!s) return;
    if (!motifsPrets) {
      var l = await chargerTarifs();
      s.innerHTML = l.filter(function (t) { return String(t.libelle || '').trim(); }).map(function (t) { return '<option value="' + esc(t.libelle) + '" data-prix="' + esc(t.prix || '') + '">' + esc(t.libelle) + '</option>'; }).join('');
      if (!s.__on) { s.__on = true; s.addEventListener('change', function () { var o = s.options[s.selectedIndex], prix = o && o.getAttribute('data-prix'), ch = $('consultPrix'); if (prix !== null && prix !== '' && ch && num(prix) != null) { ch.value = String(num(prix)); ch.dispatchEvent(new Event('input')); } }); }
      motifsPrets = true;
    }
    if (valeur === undefined) { s.selectedIndex = 0; return; }
    if (valeur && ![].some.call(s.options, function (o) { return o.value === valeur; })) s.insertAdjacentHTML('beforeend', '<option value="' + esc(valeur) + '">' + esc(valeur) + '</option>');
    s.value = valeur || s.options[0].value;
  }
  function ajouterBouton() {
    var ord = document.querySelector('button[onclick="ouvrirOrdonnanceConsult()"]');
    if (!ord || $('btnDossierOnco')) return !!ord;
    var b = document.createElement('button'); b.id = 'btnDossierOnco'; b.className = 'btn-primary'; b.type = 'button';
    b.style.cssText = 'background:linear-gradient(135deg,#9d174d,#db2777);box-shadow:0 3px 10px rgba(157,23,77,.3)';
    b.innerHTML = '🎗️ Dossier onco'; b.onclick = function () { ouvrirDossier(); };
    ord.parentNode.insertBefore(b, ord); return true;
  }
  if (!ajouterBouton()) { var essais = 0, it = setInterval(function () { if (ajouterBouton() || ++essais > 40) clearInterval(it); }, 500); }
  if (typeof window.ouvrirConsultation === 'function') {
    var ouvrirAvant = window.ouvrirConsultation;
    window.ouvrirConsultation = function () { var r = ouvrirAvant.apply(this, arguments); try { ajouterFiche(); ecrireFiche({}); preparerMotifs(); ajouterBouton(); } catch (e) { console.error(e); } return r; };
  }
  if (typeof window.chargerConsultation === 'function') {
    var chargerAvant = window.chargerConsultation;
    window.chargerConsultation = function (cIdx) {
      var r = chargerAvant.apply(this, arguments);
      try { ajouterFiche(); var p = patientCourant(), c = p && p.consultations && p.consultations[cIdx]; ecrireFiche(c && c.examChecks && c.examChecks._onco); preparerMotifs(c ? (c.motif || 'Consultation') : undefined); } catch (e) { console.error(e); }
      return r;
    };
  }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && $('onOverlay') && !document.querySelector('.cabd-v')) fermer(); });

  window.ouvrirDossierOnco = ouvrirDossier;
  window.ouvrirHopitalDeJour = ouvrirHdj;
  window.__onco = { surface: surface, cockcroft: cockcroft, calvert: calvert, doseDrogue: doseDrogue, cumulAnthra: cumulAnthra, feuVert: feuVert, prochaineCure: prochaineCure, mesures: mesures, agePatient: agePatient, PROTOCOLES: PROTOCOLES_DEFAUT, etat: function () { return D0; } };
})();
