/* ═══════════════════════════════════════════════════════════════════
 *  Cabinet de chirurgie
 *  Parcours du patient opéré (indication → pré-opératoire → programmé → opéré → suivi → clos),
 *  programme opératoire par clinique, compte rendu opératoire avec modèles,
 *  suivi post-opératoire (J7/J15/J30, complications Clavien-Dindo, photos de la cicatrice).
 *  Chargé seulement si le profil du cabinet est « Cabinet de chirurgie ».
 *  Données : chir_dossiers (une ligne par intervention), chir_photos, chir_modeles — base chiffrée du cabinet.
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
  var ecartJours = function (a, b) { return Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5); };
  var toast = function (m, t) { try { if (typeof showToast === 'function') return showToast(m, t || 'success'); } catch (e) {} };
  var uid = function () { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); };
  async function q(prom) { var r = await prom; if (r && r.error) throw new Error(r.error.message || String(r.error)); return r ? r.data : null; }
  function patientsListe() { try { return typeof patients !== 'undefined' ? patients : (window.patients || []); } catch (e) { return []; } }
  function patientCourant() { try { if (typeof currentPatientIdx === 'number' && currentPatientIdx !== null) return patientsListe()[currentPatientIdx] || null; } catch (e) {} return null; }
  function patientParId(id) { return patientsListe().filter(function (p) { return String(p.id) === String(id); })[0] || null; }

  // ═════════════ Référentiels ═════════════
  var STATUTS = [
    ['indication', 'Indication posée', '#64748b'], ['preop', 'Pré-opératoire', '#b45309'], ['programme', 'Programmé', '#1b6ca8'],
    ['opere', 'Opéré', '#7c3aed'], ['suivi', 'Suivi post-op', '#0f766e'], ['clos', 'Dossier clos', '#94a3b8'],
  ];
  var NOM_STATUT = {}; var COUL_STATUT = {}; STATUTS.forEach(function (s) { NOM_STATUT[s[0]] = s[1]; COUL_STATUT[s[0]] = s[2]; });
  var ASA = [['1', 'ASA 1 — patient en bonne santé'], ['2', 'ASA 2 — maladie systémique légère'], ['3', 'ASA 3 — maladie systémique sévère'],
    ['4', 'ASA 4 — menace vitale constante'], ['5', 'ASA 5 — moribond']];
  var CLAVIEN = [['I', 'I — écart des suites normales sans traitement spécifique (antalgiques, antiémétiques, kiné, soins de plaie)'],
    ['II', 'II — traitement médicamenteux spécifique, transfusion, nutrition parentérale'], ['IIIa', 'IIIa — reprise sans anesthésie générale'],
    ['IIIb', 'IIIb — reprise sous anesthésie générale'], ['IVa', 'IVa — défaillance d\'un organe (réanimation)'], ['IVb', 'IVb — défaillance multiviscérale'], ['V', 'V — décès']];
  // Repères usuels d'arrêt avant chirurgie (EHRA 2021, ESC 2022 chirurgie non cardiaque). À adapter au risque
  // hémorragique de l'intervention, à la fonction rénale et à l'avis de l'anesthésiste.
  var ANTITHROMBO = [
    ['', 'Aucun', 0, ''],
    ['aspirine', 'Aspirine (prévention secondaire)', 0, 'Poursuivie le plus souvent ; arrêt 5 à 7 j seulement si risque hémorragique majeur (avis anesthésiste).'],
    ['clopidogrel', 'Clopidogrel', 5, 'Arrêt 5 j (ne pas arrêter dans les suites d\'une pose de stent sans avis cardiologique).'],
    ['ticagrelor', 'Ticagrélor', 5, 'Arrêt 3 à 5 j (5 j retenus ici).'],
    ['prasugrel', 'Prasugrel', 7, 'Arrêt 7 j.'],
    ['avk', 'AVK (acénocoumarol, warfarine)', 5, 'Arrêt 5 j, INR la veille (objectif < 1,5) ; relais par héparine selon le risque thrombotique.'],
    ['apixaban', 'Apixaban / rivaroxaban / édoxaban', 2, 'Risque hémorragique élevé : arrêt 48 h (24 h si risque faible), clairance ≥ 30 mL/min.'],
    ['dabigatran', 'Dabigatran', 2, 'Risque élevé : 48 h si ClCr ≥ 80, 72 h si 50–79, 96 h si 30–49 mL/min.'],
  ];
  // Délai d'arrêt des anticoagulants oraux directs selon la clairance et le risque hémorragique (EHRA 2021), en heures.
  // Renvoie { jours, heures } ou { motif } quand aucun délai ne peut être proposé.
  function numFr(v) { var n = parseFloat(String(v == null ? '' : v).replace(',', '.')); return isNaN(n) ? null : n; }
  function delaiAod(code, clcr, risque) {
    var c = numFr(clcr), eleve = risque !== 'faible';
    if (code !== 'dabigatran' && code !== 'apixaban') return null;
    if (c == null) return { motif: 'indiquer la clairance de la créatinine' };
    var h = null;
    if (code === 'dabigatran') {
      if (c >= 80) h = eleve ? 48 : 24; else if (c >= 50) h = eleve ? 72 : 36; else if (c >= 30) h = eleve ? 96 : 48;
      else return { motif: 'clairance < 30 mL/min : délai à fixer avec l\'anesthésiste ou le cardiologue' };
    } else {
      if (c >= 30) h = eleve ? 48 : 24; else if (c >= 15) h = eleve ? 48 : 36;
      else return { motif: 'clairance < 15 mL/min : délai à fixer avec l\'anesthésiste ou le cardiologue' };
    }
    return { heures: h, jours: Math.ceil(h / 24) };
  }
  var ANESTHESIE = ['Anesthésie générale', 'Rachianesthésie', 'Anesthésie locorégionale', 'Anesthésie locale', 'Sédation + anesthésie locale'];

  // Modèles de compte rendu (chirurgie générale et viscérale) — modifiables, et le chirurgien peut en ajouter
  var MODELES_DEFAUT = [
    { nom: 'Cholécystectomie cœlioscopique', voie: 'Cœlioscopie : open-cœlioscopie ombilicale, pneumopéritoine à 12 mmHg, 3 trocarts complémentaires.',
      constatations: 'Vésicule lithiasique, paroi épaissie, pas de dilatation de la voie biliaire principale.',
      gestes: 'Dissection du triangle de Calot, obtention de la « vue critique de sécurité ». Clipage et section de l\'artère et du canal cystiques. Cholécystectomie rétrograde. Hémostase et vérification. Extraction de la pièce en sac.',
      fermeture: 'Exsufflation sous contrôle de la vue. Fermeture aponévrotique ombilicale. Surjet intradermique.', drains: 'Pas de drainage.', anapath: 'Vésicule adressée en anatomopathologie.' },
    { nom: 'Appendicectomie cœlioscopique', voie: 'Cœlioscopie : open-cœlioscopie ombilicale, 2 trocarts complémentaires.',
      constatations: 'Appendice inflammatoire, pas de perforation, pas de péritonite.',
      gestes: 'Section du méso-appendice après coagulation. Ligature de la base appendiculaire. Appendicectomie. Lavage et aspiration de la fosse iliaque droite.',
      fermeture: 'Exsufflation. Fermeture aponévrotique ombilicale. Fermeture cutanée.', drains: 'Pas de drainage.', anapath: 'Appendice adressé en anatomopathologie.' },
    { nom: 'Cure de hernie inguinale (Lichtenstein)', voie: 'Incision inguinale.',
      constatations: 'Hernie inguinale [oblique externe / directe], sac non compliqué.',
      gestes: 'Ouverture de l\'aponévrose du grand oblique, isolement du cordon. Dissection et réintégration du sac. Mise en place d\'une prothèse selon Lichtenstein, fixée au ligament inguinal et au tendon conjoint.',
      fermeture: 'Fermeture de l\'aponévrose du grand oblique. Plan sous-cutané. Surjet intradermique.', drains: 'Pas de drainage.', anapath: '' },
    { nom: 'Cure de hernie ombilicale', voie: 'Incision péri-ombilicale.', constatations: 'Hernie ombilicale de [ ] cm de collet.',
      gestes: 'Dissection et réintégration du sac. Fermeture du collet [± renfort prothétique].', fermeture: 'Plan sous-cutané. Fermeture cutanée.', drains: 'Pas de drainage.', anapath: '' },
    { nom: 'Exérèse de kyste pilonidal', voie: 'Incision elliptique sacro-coccygienne.', constatations: 'Kyste pilonidal avec [ ] orifices.',
      gestes: 'Exérèse en bloc jusqu\'à l\'aponévrose sacrée. Hémostase.', fermeture: 'Cicatrisation dirigée [ou fermeture selon technique].', drains: '', anapath: 'Pièce adressée en anatomopathologie.' },
    { nom: 'Exérèse de lésion cutanée / lipome', voie: 'Incision cutanée en regard de la lésion.', constatations: 'Lésion de [ ] cm, bien limitée.',
      gestes: 'Exérèse complète avec marges de [ ] mm. Hémostase.', fermeture: 'Fermeture cutanée par points séparés.', drains: '', anapath: 'Pièce orientée adressée en anatomopathologie.' },
    { nom: 'Hémorroïdectomie (Milligan-Morgan)', voie: 'Position de la taille, voie anale.', constatations: 'Hémorroïdes de grade [ ].',
      gestes: 'Résection des paquets hémorroïdaires en préservant des ponts cutanéo-muqueux. Ligature des pédicules. Hémostase.', fermeture: 'Plaies laissées ouvertes.', drains: '', anapath: 'Pièces adressées en anatomopathologie.' },
    { nom: 'Modèle libre', voie: '', constatations: '', gestes: '', fermeture: '', drains: '', anapath: '' },
  ];
  // Modèles de toutes les spécialités chirurgicales (chirurgie-modeles.js) ; ceux de la spécialité du cabinet d'abord
  MODELES_DEFAUT.forEach(function (m) { if (m.nom !== 'Modèle libre') m.spec = 'generale'; });
  var SPEC = typeof window.chirSpecialite === 'function' ? window.chirSpecialite() : 'generale';
  var NOMS_SPEC = {}; (window.CHIR_SPECIALITES || [['generale', 'Chirurgie générale et digestive']]).forEach(function (x) { NOMS_SPEC[x[0]] = x[1]; });
  function tousModeles() {
    var libre = MODELES_DEFAUT.filter(function (m) { return m.nom === 'Modèle libre'; });
    return MODELES_DEFAUT.filter(function (m) { return m.nom !== 'Modèle libre'; }).concat(window.CHIR_MODELES_SPEC || []).concat(libre);
  }
  function modelesDeMaSpecialite() { return tousModeles().filter(function (m) { return m.spec === SPEC; }); }
  var CHAMPS_CRO = [['voie', 'Installation et voie d\'abord', 2], ['constatations', 'Constatations', 3], ['gestes', 'Gestes réalisés', 5], ['fermeture', 'Fermeture', 2],
    ['drains', 'Drainage', 1], ['incidents', 'Incidents per-opératoires', 1], ['pertes', 'Pertes sanguines', 1], ['materiel', 'Matériel implanté (référence, lot)', 2],
    ['anapath', 'Prélèvements / anatomopathologie', 1], ['consignes', 'Consignes post-opératoires', 3]];
  var SUIVIS = [[7, 'Contrôle J7 — cicatrice'], [15, 'Contrôle J15 — ablation des fils / agrafes'], [30, 'Contrôle J30 — bilan des suites']];

  // ═════════════ Styles (thème clair) ═════════════
  var CSS = '#chOverlay{position:fixed;inset:0;z-index:2147483000;background:rgba(15,23,42,.45);display:flex;justify-content:center;padding:18px;font-family:inherit}'
    + '#chOverlay .ch-boite{background:#f8fafc;border-radius:18px;width:min(1380px,100%);display:flex;flex-direction:column;overflow:hidden;box-shadow:0 30px 80px rgba(0,0,0,.25)}'
    + '.ch-tete{display:flex;align-items:center;gap:14px;padding:14px 22px;background:#fff;border-bottom:1px solid #e2e8f0;flex-wrap:wrap}'
    + '.ch-tete h2{font-size:19px;color:#16205a;margin:0}.ch-pat{color:#475569;font-size:13.5px}'
    + '.ch-onglets{display:flex;gap:6px;flex-wrap:wrap}.ch-onglet{border:0;background:#eef2f7;color:#334155;padding:8px 14px;border-radius:20px;font:600 13px inherit;cursor:pointer}'
    + '.ch-onglet.on{background:#16205a;color:#fff}.ch-onglet:disabled{opacity:.45;cursor:default}'
    + '.ch-fermer{margin-left:auto;border:0;background:#eef2f7;width:36px;height:36px;border-radius:50%;font-size:18px;cursor:pointer;color:#334155}'
    + '.ch-corps{flex:1;overflow:auto;padding:18px 22px}'
    + '.ch-carte{background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:16px 18px;margin-bottom:16px}'
    + '.ch-carte h3{margin:0 0 12px;font-size:13.5px;color:#16205a;text-transform:uppercase;letter-spacing:.6px}'
    + '.ch-grille{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px 14px}'
    + '.ch-champ{display:flex;flex-direction:column;gap:4px;font-size:12px;color:#475569;font-weight:600}'
    + '.ch-in{padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;font:inherit;font-size:13.5px;color:#0f172a;background:#fff;font-weight:400}'
    + 'textarea.ch-in{resize:vertical;line-height:1.45}'
    + '.ch-btn{border:0;background:#16205a;color:#fff;padding:9px 16px;border-radius:10px;font:600 13px inherit;cursor:pointer}'
    + '.ch-btn.sec{background:#e8f1f8;color:#1b6ca8}.ch-btn.ok{background:#0f766e}.ch-btn.danger{background:#fdecea;color:#b91c1c}'
    + '.ch-ligne{display:flex;gap:10px;align-items:center;flex-wrap:wrap}'
    + '.ch-aide{font-size:12.5px;color:#64748b}'
    + '.ch-badge{display:inline-block;padding:3px 10px;border-radius:99px;font-size:11.5px;font-weight:700;color:#fff}'
    + '.ch-liste{display:flex;flex-direction:column;gap:8px}'
    + '.ch-dossier{display:flex;align-items:center;gap:12px;padding:10px 14px;border:1px solid #e2e8f0;border-radius:12px;background:#fff;cursor:pointer}'
    + '.ch-dossier:hover{border-color:#1b6ca8}.ch-dossier.on{border-color:#1b6ca8;box-shadow:0 0 0 2px #dbeafe}'
    + '.ch-check{display:flex;gap:10px;align-items:flex-start;padding:8px 10px;border:1px solid #e2e8f0;border-radius:10px;background:#fff;font-size:13.5px}'
    + '.ch-check.fait{background:#ecfdf5;border-color:#a7f3d0}.ch-check input[type=checkbox]{margin-top:3px;width:16px;height:16px}'
    + '.ch-etapes{display:flex;gap:4px;margin:4px 0 14px}.ch-etape{flex:1;text-align:center;padding:7px 4px;font-size:11.5px;font-weight:700;border-radius:8px;background:#eef2f7;color:#64748b}'
    + '.ch-etape.faite{background:#dbeafe;color:#1b6ca8}.ch-etape.ici{background:#16205a;color:#fff}'
    + '.ch-alerte{background:#fff7ed;border:1px solid #fed7aa;color:#9a3412;border-radius:10px;padding:8px 12px;font-size:13px;margin-bottom:10px}'
    + '.ch-kanban{display:grid;grid-template-columns:repeat(6,minmax(170px,1fr));gap:12px;align-items:start}'
    + '.ch-col{background:#eef2f7;border-radius:14px;padding:10px;min-height:120px}.ch-col h4{margin:2px 4px 10px;font-size:12.5px;display:flex;justify-content:space-between;color:#16205a}'
    + '.ch-ticket{background:#fff;border-radius:10px;padding:9px 10px;margin-bottom:8px;border-left:4px solid #94a3b8;cursor:pointer;font-size:12.5px;box-shadow:0 1px 2px rgba(15,23,42,.06)}'
    + '.ch-ticket b{display:block;font-size:13px;color:#0f172a}.ch-ticket .rouge{color:#b91c1c;font-weight:700}'
    + '.ch-semaine{display:grid;grid-template-columns:repeat(7,1fr);gap:8px}.ch-jour{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:8px;min-height:140px}'
    + '.ch-jour.auj{border-color:#1b6ca8;box-shadow:0 0 0 2px #dbeafe}.ch-jour h5{margin:0 0 8px;font-size:12px;color:#16205a}'
    + '.ch-op{border-radius:8px;padding:6px 8px;margin-bottom:6px;background:#eff6ff;font-size:12px;cursor:pointer}.ch-op b{display:block}'
    + '.ch-photos{display:flex;flex-wrap:wrap;gap:10px}.ch-photo{width:170px}.ch-photo img{width:170px;height:128px;object-fit:cover;border-radius:10px;border:1px solid #e2e8f0;cursor:zoom-in;display:block}'
    + '.ch-photo div{font-size:11.5px;color:#475569;margin-top:3px}'
    + '.ch-compare{display:grid;grid-template-columns:1fr 1fr;gap:12px}.ch-compare img{width:100%;max-height:360px;object-fit:contain;background:#f1f5f9;border-radius:10px}'
    + '.ch-table{width:100%;border-collapse:collapse;font-size:13px}.ch-table td,.ch-table th{border-bottom:1px solid #e2e8f0;padding:7px 8px;text-align:left;vertical-align:top}';

  function injecterCss() { if ($('chCss')) return; var st = document.createElement('style'); st.id = 'chCss'; st.textContent = CSS; document.head.appendChild(st); }
  function fermer() { var o = $('chOverlay'); if (o) o.remove(); }
  function overlay(titre, sousTitre, onglets) {
    injecterCss(); fermer();
    var o = document.createElement('div'); o.id = 'chOverlay';
    o.innerHTML = '<div class="ch-boite"><div class="ch-tete"><div><h2>' + titre + '</h2><div class="ch-pat">' + (sousTitre || '') + '</div></div>'
      + (onglets ? '<div class="ch-onglets">' + onglets.map(function (x) { return '<button class="ch-onglet" data-o="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>' : '')
      + '<button class="ch-fermer" title="Fermer">✕</button></div><div class="ch-corps" id="chCorps"><div class="ch-aide">Chargement…</div></div></div>';
    document.body.appendChild(o);
    o.querySelector('.ch-fermer').onclick = fermer;
    o.addEventListener('mousedown', function (e) { if (e.target === o) fermer(); });
    return o;
  }

  // ═════════════ Données ═════════════
  function normaliser(d) {
    d.preop = d.preop || {}; d.cro = d.cro || {}; d.suivis = Array.isArray(d.suivis) ? d.suivis : []; d.complications = Array.isArray(d.complications) ? d.complications : [];
    d.statut = d.statut || 'indication';
    return d;
  }
  async function enregistrer(d) {
    var champs = { patient_id: d.patient_id, patient_nom: d.patient_nom, intervention: d.intervention || '', cote: d.cote || '', urgence: d.urgence || 'programme', asa: d.asa || '',
      risques: d.risques || '', indication_date: d.indication_date || aujourdhui(), statut: d.statut, clinique: d.clinique || '', date_op: d.date_op || '', heure: d.heure || '',
      duree_min: d.duree_min || '', aide: d.aide || '', anesthesiste: d.anesthesiste || '', materiel_prevoir: d.materiel_prevoir || '', preop: d.preop, cro: d.cro, suivis: d.suivis,
      complications: d.complications, notes: d.notes || '', updated_at: new Date().toISOString() };
    if (d.id) await q(sb.from('chir_dossiers').update(champs).eq('id', d.id));
    else { var r = await q(sb.from('chir_dossiers').insert(champs).select().single()); d.id = r.id; d.created_at = r.created_at; }
    return d;
  }
  // Le statut avance tout seul quand l'étape suivante est remplie (il reste modifiable à la main)
  function statutAuto(d) {
    var ordre = STATUTS.map(function (s) { return s[0]; });
    var i = ordre.indexOf(d.statut);
    var cible = 'indication';
    if (d.preop.consultAnesth || d.preop.bilan || d.preop.consentement) cible = 'preop';
    if (d.date_op) cible = 'programme';
    if (d.cro && d.cro.date) cible = 'suivi';
    if (d.cro && d.cro.date && d.suivis.length && d.suivis.every(function (s) { return s.fait; })) cible = 'clos';
    if (ordre.indexOf(cible) > i && d.statut !== 'clos') d.statut = cible;
  }

  // ═════════════ Dossier chirurgical d'un patient ═════════════
  var D = null;
  async function ouvrirDossier(p, dossierId) {
    p = p || patientCourant();
    if (!p) { toast('Ouvrez d\'abord la fiche d\'un patient.', 'warning'); return; }
    D = { p: p, dossiers: [], d: null, onglet: 'indication', photos: [] };
    overlay('🔪 Dossier chirurgical', esc(p.name) + (p.age ? ' · ' + esc(p.age) + ' ans' : '') + (p.phone ? ' · ' + esc(p.phone) : ''),
      [['indication', '1. Indication et pré-op'], ['programmation', '2. Programmation'], ['cro', '3. Compte rendu opératoire'], ['suivi', '4. Suivi et photos']]);
    document.querySelectorAll('#chOverlay .ch-onglet').forEach(function (b) { b.onclick = async function () {
      if (!D.d) return;
      lireChamps(); statutAuto(D.d);
      try { await enregistrer(D.d); } catch (e) { toast('Enregistrement impossible : ' + e.message, 'error'); }
      D.onglet = b.dataset.o; rendre();
    }; });
    try {
      D.dossiers = (await q(sb.from('chir_dossiers').select('*').eq('patient_id', p.id).order('created_at')) || []).map(normaliser);
      D.d = (dossierId && D.dossiers.filter(function (x) { return String(x.id) === String(dossierId); })[0]) || D.dossiers.filter(function (x) { return x.statut !== 'clos'; }).slice(-1)[0] || D.dossiers.slice(-1)[0] || null;
      if (D.d) await chargerPhotos();
      rendre();
    } catch (e) { $('chCorps').innerHTML = '<div class="ch-carte" style="color:#b91c1c">Erreur de chargement : ' + esc(e.message) + '</div>'; }
  }
  async function chargerPhotos() { D.photos = D.d && D.d.id ? (await q(sb.from('chir_photos').select('*').eq('dossier_id', D.d.id).order('date_iso')) || []) : []; }

  function barreDossiers() {
    var h = '<div class="ch-carte"><div class="ch-ligne" style="justify-content:space-between"><h3 style="margin:0">Interventions du patient</h3><button class="ch-btn" id="chNouveau">＋ Nouvelle indication opératoire</button></div>';
    if (D.dossiers.length) h += '<div class="ch-liste" style="margin-top:12px">' + D.dossiers.map(function (x) {
      return '<div class="ch-dossier' + (D.d && x.id === D.d.id ? ' on' : '') + '" data-id="' + esc(x.id) + '"><span class="ch-badge" style="background:' + COUL_STATUT[x.statut] + '">' + NOM_STATUT[x.statut] + '</span><b style="flex:1">' + esc(x.intervention || 'Intervention à préciser') + (x.cote ? ' (' + esc(x.cote) + ')' : '') + '</b><span class="ch-aide">'
        + (x.date_op ? 'Opéré' + (x.cro && x.cro.date ? '' : ' prévu') + ' le ' + dFr(x.date_op) + (x.clinique ? ' — ' + esc(x.clinique) : '') : 'Indication du ' + dFr(x.indication_date)) + '</span></div>';
    }).join('') + '</div>';
    else h += '<div class="ch-aide" style="margin-top:8px">Aucune intervention pour ce patient. Posez une indication opératoire pour démarrer son parcours.</div>';
    return h + '</div>';
  }
  function etapes(d) {
    var ordre = STATUTS.map(function (s) { return s[0]; }), i = ordre.indexOf(d.statut);
    return '<div class="ch-etapes">' + STATUTS.map(function (s, k) { return '<div class="ch-etape' + (k < i ? ' faite' : k === i ? ' ici' : '') + '">' + s[1] + '</div>'; }).join('') + '</div>';
  }
  function rendre() {
    var c = $('chCorps'); if (!c) return;
    document.querySelectorAll('#chOverlay .ch-onglet').forEach(function (b) { b.classList.toggle('on', b.dataset.o === D.onglet); b.disabled = !D.d; });
    var h = barreDossiers();
    if (D.d) {
      h += etapes(D.d);
      h += D.onglet === 'indication' ? vueIndication() : D.onglet === 'programmation' ? vueProgrammation() : D.onglet === 'cro' ? vueCro() : vueSuivi();
    }
    c.innerHTML = h;
    $('chNouveau').onclick = nouveauDossier;
    c.querySelectorAll('.ch-dossier').forEach(function (el) { el.onclick = async function () { D.d = D.dossiers.filter(function (x) { return String(x.id) === el.dataset.id; })[0]; await chargerPhotos(); rendre(); }; });
    if (D.d) brancher();
  }
  async function nouveauDossier() {
    var d = normaliser({ patient_id: D.p.id, patient_nom: D.p.name, indication_date: aujourdhui(), statut: 'indication', urgence: 'programme' });
    await enregistrer(d); D.dossiers.push(d); D.d = d; D.onglet = 'indication'; D.photos = []; rendre();
    var i = $('chIntervention'); if (i) i.focus();
  }
  // Lecture des champs data-k (dossier) et data-p (pré-op) de l'écran
  function lireChamps() {
    var d = D.d;
    document.querySelectorAll('#chCorps [data-k]').forEach(function (el) { d[el.dataset.k] = el.type === 'checkbox' ? el.checked : el.value; });
    document.querySelectorAll('#chCorps [data-p]').forEach(function (el) { d.preop[el.dataset.p] = el.type === 'checkbox' ? el.checked : el.value; });
    document.querySelectorAll('#chCorps [data-c]').forEach(function (el) { d.cro[el.dataset.c] = el.value; });
  }
  async function sauver(msg) {
    lireChamps(); statutAuto(D.d);
    try { await enregistrer(D.d); toast(msg || 'Dossier chirurgical enregistré'); rendre(); } catch (e) { toast('Enregistrement impossible : ' + e.message, 'error'); }
  }
  function champ(lbl, html, large) { return '<label class="ch-champ"' + (large ? ' style="grid-column:1/-1"' : '') + '>' + lbl + html + '</label>'; }
  function inp(k, v, attrs) { return '<input class="ch-in" data-k="' + k + '" value="' + esc(v) + '" ' + (attrs || '') + '>'; }
  function sel(attr, v, opts) { return '<select class="ch-in" ' + attr + '>' + opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(v) === String(o[0]) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select>'; }

  // ── 1. Indication et pré-opératoire ──
  function vueIndication() {
    var d = D.d, p = d.preop, at = ANTITHROMBO.filter(function (a) { return a[0] === (p.antithrombo || ''); })[0] || ANTITHROMBO[0];
    var aod = delaiAod(at[0], p.clairance, p.risqueHemo), nj = aod ? aod.jours : at[2];
    var arret = nj && d.date_op ? ajouterJours(d.date_op, -nj) : '';
    var h = '<div class="ch-carte"><h3>Indication opératoire</h3><div class="ch-grille">'
      + champ('Intervention', '<input class="ch-in" id="chIntervention" data-k="intervention" list="chListeInterv" value="' + esc(d.intervention) + '" placeholder="ex. ' + esc((modelesDeMaSpecialite()[0] || MODELES_DEFAUT[0]).nom) + '"><datalist id="chListeInterv">' + modelesDeMaSpecialite().concat(tousModeles().filter(function (m) { return m.spec && m.spec !== SPEC; })).map(function (m) { return '<option value="' + esc(m.nom) + '">'; }).join('') + '</datalist>')
      + champ('Côté', sel('data-k="cote"', d.cote, [['', '—'], ['droit', 'Droit'], ['gauche', 'Gauche'], ['bilatéral', 'Bilatéral'], ['médian', 'Médian']]))
      + champ('Caractère', sel('data-k="urgence"', d.urgence, [['programme', 'Programmé'], ['urgence', 'Urgence'], ['semi-urgence', 'Semi-urgence']]))
      + champ('Score ASA', sel('data-k="asa"', d.asa, [['', '—']].concat(ASA)))
      + champ('Date de l\'indication', inp('indication_date', d.indication_date, 'type="date"'))
      + champ('Risques particuliers, terrain', '<textarea class="ch-in" data-k="risques" rows="2" placeholder="ex. diabète, obésité, apnée du sommeil, allergie…">' + esc(d.risques) + '</textarea>', true)
      + '</div></div>';
    h += '<div class="ch-carte"><h3>Pré-opératoire</h3><div class="ch-grille" style="grid-template-columns:repeat(auto-fill,minmax(300px,1fr))">'
      + check('consultAnesth', 'Consultation d\'anesthésie faite', 'dateAnesth', p)
      + check('bilan', 'Bilan pré-opératoire complet', 'dateBilan', p)
      + check('consentement', 'Information donnée et consentement signé', 'dateConsentement', p)
      + check('jeune', 'Consignes de jeûne et de préparation remises', null, p)
      + '</div>'
      + '<div class="ch-grille" style="margin-top:12px">' + champ('Antithrombotique', sel('data-p="antithrombo"', p.antithrombo || '', ANTITHROMBO.map(function (a) { return [a[0], a[1]]; })))
      + (aod ? champ('Clairance de la créatinine (mL/min)', '<input class="ch-in" data-p="clairance" value="' + esc(p.clairance || '') + '" placeholder="Cockcroft-Gault">')
        + champ('Risque hémorragique de l\'intervention', sel('data-p="risqueHemo"', p.risqueHemo || 'eleve', [['eleve', 'Élevé'], ['faible', 'Faible']])) : '')
      + (at[0] ? champ('Arrêt prévu le', '<div class="ch-in" style="background:#f8fafc">' + (aod && aod.motif ? esc(aod.motif) : nj ? (arret ? dFr(arret) + ' (J-' + nj + (aod ? ', dernière prise au moins ' + aod.heures + ' h avant' : '') + ')' : 'fixer d\'abord la date opératoire') : 'pas d\'arrêt systématique') + '</div>') : '') + '</div>'
      + (at[0] ? '<div class="ch-aide" style="margin-top:6px">' + esc(at[3]) + ' Repères usuels (EHRA 2021, ESC 2022) — à adapter au risque hémorragique, à la fonction rénale et à l\'avis de l\'anesthésiste.</div>' : '')
      + '<div class="ch-ligne" style="margin-top:14px"><button class="ch-btn" data-a="sauver">Enregistrer</button><button class="ch-btn sec" data-a="consentement">🖨 Fiche d\'information et de consentement</button>'
      + '<button class="ch-btn sec" data-a="bilan">Prescrire le bilan pré-opératoire</button><span style="flex:1"></span><button class="ch-btn danger" data-a="supprimer">Supprimer cette intervention</button></div></div>';
    return h;
  }
  function check(k, lbl, kDate, p) {
    return '<div class="ch-check' + (p[k] ? ' fait' : '') + '"><input type="checkbox" data-p="' + k + '"' + (p[k] ? ' checked' : '') + '><div style="flex:1">' + lbl
      + (kDate ? '<div style="margin-top:6px"><input type="date" class="ch-in" style="padding:5px 8px;font-size:12.5px" data-p="' + kDate + '" value="' + esc(p[kDate] || '') + '"></div>' : '') + '</div></div>';
  }

  // ── 2. Programmation ──
  function vueProgrammation() {
    var d = D.d;
    var cliniques = cliniquesConnues();
    return '<div class="ch-carte"><h3>Programmation au bloc</h3><div class="ch-grille">'
      + champ('Clinique', '<input class="ch-in" data-k="clinique" list="chListeCliniques" value="' + esc(d.clinique) + '" placeholder="Nom de la clinique"><datalist id="chListeCliniques">' + cliniques.map(function (c) { return '<option value="' + esc(c) + '">'; }).join('') + '</datalist>')
      + champ('Date opératoire', inp('date_op', d.date_op, 'type="date"'))
      + champ('Heure', inp('heure', d.heure, 'type="time"'))
      + champ('Durée prévue (min)', inp('duree_min', d.duree_min, 'type="number" min="0" step="15"'))
      + champ('Aide opératoire', inp('aide', d.aide))
      + champ('Anesthésiste', inp('anesthesiste', d.anesthesiste))
      + champ('Matériel à prévoir', '<textarea class="ch-in" data-k="materiel_prevoir" rows="2" placeholder="ex. colonne de cœlioscopie, prothèse 10×15, amplificateur de brillance…">' + esc(d.materiel_prevoir) + '</textarea>', true)
      + '</div>' + alertesPreop(d)
      + '<div class="ch-ligne" style="margin-top:14px"><button class="ch-btn" data-a="sauver">Enregistrer la programmation</button><button class="ch-btn sec" data-a="programme">Voir le programme opératoire</button></div></div>';
  }
  function alertesPreop(d) {
    var manque = [];
    if (!d.preop.consultAnesth) manque.push('consultation d\'anesthésie'); if (!d.preop.bilan) manque.push('bilan pré-opératoire'); if (!d.preop.consentement) manque.push('consentement signé');
    return d.date_op && manque.length && !(d.cro && d.cro.date) ? '<div class="ch-alerte" style="margin-top:12px">⚠ Avant le ' + dFr(d.date_op) + ' : ' + manque.join(', ') + '.</div>' : '';
  }
  function cliniquesConnues() {
    var s = {}; (window.__chTous || []).concat(D ? D.dossiers : []).forEach(function (x) { if (x.clinique) s[x.clinique] = 1; });
    return Object.keys(s).sort();
  }

  // ── 3. Compte rendu opératoire ──
  var modelesPerso = null;
  async function modeles() {
    if (!modelesPerso) { try { modelesPerso = await q(sb.from('chir_modeles').select('*').order('nom')) || []; } catch (e) { modelesPerso = []; } }
    return modelesPerso.concat(tousModeles().filter(function (m) { return !modelesPerso.some(function (x) { return x.nom === m.nom; }); }));
  }
  function vueCro() {
    var d = D.d, c = d.cro, P = window.__CAB_PROFIL__ || {};
    var h = '<div class="ch-carte"><div class="ch-ligne" style="justify-content:space-between;margin-bottom:10px"><h3 style="margin:0">Compte rendu opératoire</h3>'
      + '<div class="ch-ligne"><select class="ch-in" id="chModele"><option value="">Partir d\'un modèle…</option></select><button class="ch-btn sec" data-a="appliquerModele">Appliquer</button><button class="ch-btn sec" data-a="garderModele" title="Enregistrer ce texte comme modèle pour cette intervention">Enregistrer comme modèle</button></div></div>'
      + '<div class="ch-grille">'
      + champ('Date', '<input class="ch-in" type="date" data-c="date" value="' + esc(c.date || d.date_op || aujourdhui()) + '">')
      + champ('Opérateur', '<input class="ch-in" data-c="operateur" value="' + esc(c.operateur || ((P.titre || 'Dr') + ' ' + [P.prenom, P.nom].filter(Boolean).join(' '))) + '">')
      + champ('Aide', '<input class="ch-in" data-c="aide" value="' + esc(c.aide || d.aide || '') + '">')
      + champ('Anesthésiste', '<input class="ch-in" data-c="anesthesiste" value="' + esc(c.anesthesiste || d.anesthesiste || '') + '">')
      + champ('Anesthésie', sel('data-c="anesthesie"', c.anesthesie || ANESTHESIE[0], ANESTHESIE.map(function (a) { return [a, a]; })))
      + champ('Début', '<input class="ch-in" type="time" data-c="debut" value="' + esc(c.debut || '') + '">')
      + champ('Fin', '<input class="ch-in" type="time" data-c="fin" value="' + esc(c.fin || '') + '">')
      + champ('Intervention réalisée', '<input class="ch-in" data-c="intitule" value="' + esc(c.intitule || d.intervention || '') + '">')
      + champ('Diagnostic', '<input class="ch-in" data-c="diagnostic" value="' + esc(c.diagnostic || '') + '">', true)
      + CHAMPS_CRO.map(function (f) { return champ(f[1], '<textarea class="ch-in" data-c="' + f[0] + '" rows="' + f[2] + '">' + esc(c[f[0]] || '') + '</textarea>', true); }).join('')
      + '</div><div class="ch-ligne" style="margin-top:14px"><button class="ch-btn" data-a="sauverCro">Enregistrer le compte rendu</button><button class="ch-btn sec" data-a="imprimerCro">🖨 Imprimer le compte rendu</button>'
      + '<button class="ch-btn sec" data-a="lettre">✉ Lettre au médecin traitant</button><span class="ch-aide">À l\'enregistrement, les contrôles J7, J15 et J30 sont programmés.</span></div></div>';
    setTimeout(async function () {
      var liste = await modeles(), s = $('chModele'); if (!s) return;
      // Regroupés : mes modèles, ma spécialité, les autres spécialités, modèle libre
      var opt = function (m) { var i = liste.indexOf(m); return '<option value="' + i + '"' + (m.nom === d.intervention ? ' selected' : '') + '>' + esc(m.nom) + '</option>'; };
      var groupe = function (titre, l) { return l.length ? '<optgroup label="' + esc(titre) + '">' + l.map(opt).join('') + '</optgroup>' : ''; };
      var miens = liste.filter(function (m) { return m.id; }), libres = liste.filter(function (m) { return !m.id && !m.spec; });
      var autres = Object.keys(NOMS_SPEC).filter(function (k) { return k !== SPEC; });
      s.innerHTML = '<option value="">Partir d\'un modèle…</option>' + groupe('Mes modèles', miens)
        + groupe(NOMS_SPEC[SPEC] || 'Ma spécialité', liste.filter(function (m) { return !m.id && m.spec === SPEC; }))
        + autres.map(function (k) { return groupe(NOMS_SPEC[k], liste.filter(function (m) { return !m.id && m.spec === k; })); }).join('')
        + libres.map(opt).join('');
      s.__liste = liste;
    }, 0);
    return h;
  }
  async function appliquerModele() {
    var s = $('chModele'); if (!s || s.value === '') return toast('Choisissez un modèle.', 'warning');
    var m = s.__liste[+s.value]; lireChamps();
    var nonVide = ['voie', 'constatations', 'gestes', 'fermeture'].some(function (k) { return (D.d.cro[k] || '').trim(); });
    if (nonVide && !confirm('Remplacer le texte déjà saisi par le modèle « ' + m.nom + ' » ?')) return;
    ['voie', 'constatations', 'gestes', 'fermeture', 'drains', 'anapath', 'consignes'].forEach(function (k) { if (m[k] != null) D.d.cro[k] = m[k]; });
    if (!D.d.cro.intitule) D.d.cro.intitule = m.nom === 'Modèle libre' ? D.d.intervention : m.nom;
    rendre();
  }
  async function garderModele() {
    lireChamps();
    var nom = await window.cabDemander('Nom du modèle :', D.d.cro.intitule || D.d.intervention || ''); if (!nom) return;
    var m = { nom: nom.trim() }; ['voie', 'constatations', 'gestes', 'fermeture', 'drains', 'anapath', 'consignes'].forEach(function (k) { m[k] = D.d.cro[k] || ''; });
    try {
      var exist = (modelesPerso || []).filter(function (x) { return x.nom === m.nom; })[0];
      if (exist) { await q(sb.from('chir_modeles').update(m).eq('id', exist.id)); Object.assign(exist, m); }
      else { var r = await q(sb.from('chir_modeles').insert(m).select().single()); (modelesPerso = modelesPerso || []).push(r); }
      toast('Modèle « ' + m.nom + ' » enregistré'); rendre();
    } catch (e) { toast('Modèle non enregistré : ' + e.message, 'error'); }
  }
  async function sauverCro() {
    lireChamps();
    var c = D.d.cro;
    if (!c.date) return toast('Indiquez la date de l\'intervention.', 'warning');
    if (!D.d.date_op) D.d.date_op = c.date;
    // Suivi post-opératoire programmé à partir de la date de l'intervention
    SUIVIS.forEach(function (s) {
      var ex = D.d.suivis.filter(function (x) { return x.j === s[0]; })[0];
      if (!ex) D.d.suivis.push({ j: s[0], libelle: s[1], date_prevue: ajouterJours(c.date, s[0]), fait: false, date: '', notes: '' });
      else if (!ex.fait) ex.date_prevue = ajouterJours(c.date, s[0]);
    });
    D.d.suivis.sort(function (a, b) { return a.j - b.j; });
    await sauver('Compte rendu enregistré — contrôles J7, J15 et J30 programmés');
  }

  // ── 4. Suivi post-opératoire et photos ──
  function vueSuivi() {
    var d = D.d, dateOp = (d.cro && d.cro.date) || d.date_op;
    if (!dateOp) return '<div class="ch-carte ch-aide">Le suivi commence après l\'enregistrement du compte rendu opératoire.</div>';
    var auj = aujourdhui();
    var h = '<div class="ch-carte"><h3>Contrôles post-opératoires</h3>' + (d.suivis.length ? '<table class="ch-table"><tr><th>Contrôle</th><th>Prévu le</th><th>Fait</th><th>Notes</th></tr>' + d.suivis.map(function (s, i) {
      var retard = !s.fait && s.date_prevue < auj;
      return '<tr><td><b>' + esc(s.libelle || ('Contrôle J' + s.j)) + '</b></td><td>' + dFr(s.date_prevue) + (retard ? ' <span style="color:#b91c1c;font-weight:700">en retard</span>' : s.date_prevue === auj && !s.fait ? ' <b style="color:#1b6ca8">aujourd\'hui</b>' : '') + '</td>'
        + '<td><input type="checkbox" data-suivi="' + i + '"' + (s.fait ? ' checked' : '') + '> ' + (s.date ? dFr(s.date) : '') + '</td><td><input class="ch-in" style="width:100%" data-suivinote="' + i + '" value="' + esc(s.notes) + '" placeholder="Cicatrice, douleur, reprise d\'activité…"></td></tr>';
    }).join('') + '</table>' : '<div class="ch-aide">Aucun contrôle programmé.</div>')
      + '<div class="ch-ligne" style="margin-top:10px"><button class="ch-btn" data-a="sauverSuivi">Enregistrer le suivi</button><button class="ch-btn sec" data-a="ajoutSuivi">＋ Contrôle supplémentaire</button></div></div>';
    h += '<div class="ch-carte"><h3>Complications (classification de Clavien-Dindo)</h3>'
      + (d.complications.length ? '<table class="ch-table">' + d.complications.map(function (x, i) { return '<tr><td style="width:110px">' + dFr(x.date) + ' (J+' + ecartJours(dateOp, x.date) + ')</td><td style="width:70px"><b>Grade ' + esc(x.grade) + '</b></td><td>' + esc(x.texte) + '</td><td style="width:40px"><button class="ch-btn danger" style="padding:4px 9px" data-delcomp="' + i + '">✕</button></td></tr>'; }).join('') + '</table>' : '<div class="ch-aide">Aucune complication notée.</div>')
      + '<div class="ch-grille" style="margin-top:10px;grid-template-columns:160px 1fr 2fr auto;align-items:end">' + champ('Date', '<input class="ch-in" type="date" id="chCompDate" value="' + auj + '">')
      + champ('Grade', '<select class="ch-in" id="chCompGrade">' + CLAVIEN.map(function (c) { return '<option value="' + c[0] + '" title="' + esc(c[1]) + '">' + esc(c[1].length > 60 ? c[1].slice(0, 58) + '…' : c[1]) + '</option>'; }).join('') + '</select>')
      + champ('Description', '<input class="ch-in" id="chCompTexte" placeholder="ex. infection superficielle du site opératoire, antibiothérapie orale">')
      + '<button class="ch-btn" data-a="ajoutComp">Ajouter</button></div></div>';
    h += '<div class="ch-carte"><div class="ch-ligne" style="justify-content:space-between"><h3 style="margin:0">Photos de la cicatrice</h3><div class="ch-ligne"><input type="file" id="chPhotoIn" accept="image/*" capture="environment" multiple hidden><button class="ch-btn" data-a="photo">📷 Ajouter des photos</button>'
      + (D.photos.length > 1 ? '<button class="ch-btn sec" data-a="comparer">Comparer deux photos</button>' : '') + '</div></div>'
      + '<div class="ch-aide" style="margin:6px 0 10px">Photos réduites et réencodées : les métadonnées (lieu, appareil) sont supprimées. Elles restent dans la base chiffrée du cabinet.</div>'
      + (D.photos.length ? '<div class="ch-photos">' + D.photos.map(function (ph) { return '<div class="ch-photo"><img src="' + ph.src + '" data-zoom="' + esc(ph.id) + '"><div><b>J+' + ecartJours(dateOp, ph.date_iso) + '</b> · ' + dFr(ph.date_iso) + (ph.legende ? ' · ' + esc(ph.legende) : '') + '</div></div>'; }).join('') + '</div>' : '<div class="ch-aide">Aucune photo.</div>')
      + '<div id="chComparaison"></div></div>';
    return h;
  }
  function reduirePhoto(fichier) {
    return new Promise(function (res, rej) {
      var url = URL.createObjectURL(fichier), img = new Image();
      img.onload = function () {
        var k = Math.min(1, 1400 / Math.max(img.naturalWidth, img.naturalHeight)), cv = document.createElement('canvas');
        cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url);
        res(cv.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = function () { URL.revokeObjectURL(url); rej(new Error('image illisible')); };
      img.src = url;
    });
  }
  async function ajouterPhotos(fichiers) {
    var leg = fichiers.length ? ((await window.cabDemander('Légende (facultatif) :', '')) || '') : '';
    for (var i = 0; i < fichiers.length; i++) {
      try {
        var src = await reduirePhoto(fichiers[i]);
        var r = await q(sb.from('chir_photos').insert({ dossier_id: D.d.id, patient_id: D.p.id, date_iso: aujourdhui(), legende: leg, src: src }).select().single());
        D.photos.push(r);
      } catch (e) { toast('Photo non ajoutée : ' + e.message, 'error'); }
    }
    rendre();
  }
  function comparer() {
    var dateOp = (D.d.cro && D.d.cro.date) || D.d.date_op;
    var opts = D.photos.map(function (ph, i) { return '<option value="' + i + '">J+' + ecartJours(dateOp, ph.date_iso) + ' — ' + dFr(ph.date_iso) + (ph.legende ? ' — ' + esc(ph.legende) : '') + '</option>'; }).join('');
    var z = $('chComparaison');
    z.innerHTML = '<div class="ch-compare" style="margin-top:14px"><div><select class="ch-in" id="chCmpA">' + opts + '</select><img id="chImgA" style="margin-top:8px"></div><div><select class="ch-in" id="chCmpB">' + opts + '</select><img id="chImgB" style="margin-top:8px"></div></div>';
    $('chCmpB').value = String(D.photos.length - 1);
    var maj = function () { $('chImgA').src = D.photos[+$('chCmpA').value].src; $('chImgB').src = D.photos[+$('chCmpB').value].src; };
    $('chCmpA').onchange = $('chCmpB').onchange = maj; maj();
  }

  // ── Branchements des boutons ──
  function brancher() {
    var c = $('chCorps');
    c.querySelectorAll('[data-a]').forEach(function (b) {
      b.onclick = async function () {
        var a = b.dataset.a;
        if (a === 'sauver') return sauver();
        if (a === 'supprimer') { if (!confirm('Supprimer définitivement cette intervention, son compte rendu et ses photos ?')) return;
          try { await q(sb.from('chir_dossiers').delete().eq('id', D.d.id)); for (var i = 0; i < D.photos.length; i++) await q(sb.from('chir_photos').delete().eq('id', D.photos[i].id)); } catch (e) { return toast(e.message, 'error'); }
          D.dossiers = D.dossiers.filter(function (x) { return x !== D.d; }); D.d = D.dossiers.slice(-1)[0] || null; await chargerPhotos(); return rendre(); }
        if (a === 'consentement') { lireChamps(); return imprimerConsentement(D.d); }
        if (a === 'bilan') { fermer(); try { if (typeof ouvrirBilan === 'function') return ouvrirBilan(); } catch (e) {} return; }
        if (a === 'programme') { await sauver(); return ouvrirBloc('semaine', D.d.date_op); }
        if (a === 'appliquerModele') return appliquerModele();
        if (a === 'garderModele') return garderModele();
        if (a === 'sauverCro') return sauverCro();
        if (a === 'imprimerCro') { lireChamps(); return imprimerCro(D.d); }
        if (a === 'lettre') { lireChamps(); return imprimerLettre(D.d); }
        if (a === 'sauverSuivi' || a === 'ajoutSuivi') {
          c.querySelectorAll('[data-suivi]').forEach(function (el) { var s = D.d.suivis[+el.dataset.suivi]; if (el.checked && !s.fait) s.date = aujourdhui(); if (!el.checked) s.date = ''; s.fait = el.checked; });
          c.querySelectorAll('[data-suivinote]').forEach(function (el) { D.d.suivis[+el.dataset.suivinote].notes = el.value; });
          if (a === 'ajoutSuivi') { var n = parseInt(await window.cabDemander('Contrôle à combien de jours de l\'intervention ? (ex. 90)', '90'), 10); if (!n) return rendre();
            D.d.suivis.push({ j: n, libelle: 'Contrôle J' + n, date_prevue: ajouterJours((D.d.cro && D.d.cro.date) || D.d.date_op, n), fait: false, date: '', notes: '' }); D.d.suivis.sort(function (x, y) { return x.j - y.j; }); }
          return sauver('Suivi enregistré');
        }
        if (a === 'ajoutComp') {
          var t = $('chCompTexte').value.trim(); if (!t) return toast('Décrivez la complication.', 'warning');
          D.d.complications.push({ date: $('chCompDate').value || aujourdhui(), grade: $('chCompGrade').value, texte: t }); return sauver('Complication notée');
        }
        if (a === 'photo') return $('chPhotoIn').click();
        if (a === 'comparer') return comparer();
      };
    });
    c.querySelectorAll('[data-delcomp]').forEach(function (b) { b.onclick = function () { if (!confirm('Retirer cette complication ?')) return; D.d.complications.splice(+b.dataset.delcomp, 1); sauver('Complication retirée'); }; });
    c.querySelectorAll('[data-zoom]').forEach(function (im) { im.onclick = function () { var w = window.open('', '_blank'); if (w) { w.document.write('<title>Photo</title><body style="margin:0;background:#f1f5f9;display:grid;place-items:center;min-height:100vh"><img src="' + im.src + '" style="max-width:100%;max-height:100vh">'); } }; });
    var fp = $('chPhotoIn'); if (fp) fp.onchange = function () { var l = [].slice.call(fp.files); fp.value = ''; if (l.length) ajouterPhotos(l); };
    var at = c.querySelector('[data-p="antithrombo"]'); if (at) at.onchange = function () { lireChamps(); rendre(); };
    ['clairance', 'risqueHemo'].forEach(function (k) { var el = c.querySelector('[data-p="' + k + '"]'); if (el) el.onchange = function () { lireChamps(); rendre(); }; });
    c.querySelectorAll('.ch-check input[type=checkbox]').forEach(function (cb) { cb.addEventListener('change', function () { var d = cb.closest('.ch-check'); d.classList.toggle('fait', cb.checked); var di = d.querySelector('input[type=date]'); if (cb.checked && di && !di.value) di.value = aujourdhui(); }); });
  }

  // ═════════════ Impressions ═════════════
  function entete() {
    var C = window.__CAB_TEXTE || function () { return ''; };
    return '<div class="ent"><div><div class="cab">' + esc(C('drNom')) + '</div><div>' + esc(C('specialite')) + '</div><div>' + esc(C('adresseVille')) + '</div><div>' + esc(C('tels')) + '</div></div>'
      + '<div style="text-align:right">' + esc(C('ordreLigne')) + '<br>' + esc(C('cnamLigne')) + '</div></div>';
  }
  var CSS_IMP = '@page{size:A4;margin:14mm}body{font-family:Arial,sans-serif;color:#111;font-size:12.5px;line-height:1.45}.ent{display:flex;justify-content:space-between;border-bottom:2px solid #16205a;padding-bottom:10px;margin-bottom:16px}.cab{font-size:17px;font-weight:700;color:#16205a}'
    + 'h1{font-size:18px;text-align:center;margin:10px 0 4px;letter-spacing:1.5px}.sous{text-align:center;color:#555;margin-bottom:14px}h2{font-size:13px;margin:14px 0 4px;color:#16205a;text-transform:uppercase;letter-spacing:.6px}'
    + 'p{margin:3px 0;white-space:pre-wrap}table{width:100%;border-collapse:collapse;margin:6px 0}td{border:1px solid #bbb;padding:5px 8px;vertical-align:top}td.l{width:32%;background:#f3f6fa;font-weight:700}'
    + '.sig{display:flex;justify-content:space-between;margin-top:40px}.sig div{width:45%;border-top:1px solid #999;padding-top:6px;text-align:center;color:#444}.ar{direction:rtl;text-align:right}';
  function imprimerHtml(titre, corps) {
    var doc = '<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>' + esc(titre) + '</title><style>' + CSS_IMP + '</style></head><body>' + corps + '</body></html>';
    window.__chDernierDoc = doc;
    var f = document.createElement('iframe'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'; document.body.appendChild(f);
    f.contentDocument.open(); f.contentDocument.write(doc); f.contentDocument.close();
    setTimeout(function () { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { toast('Impression impossible : ' + e.message, 'error'); } setTimeout(function () { f.remove(); }, 2000); }, 300);
  }
  function lignePatient(p) { return '<p><b>Patient :</b> ' + esc(p.name) + (p.age ? ' — ' + esc(p.age) + ' ans' : '') + (p.sex ? ' — ' + (p.sex === 'F' ? 'Femme' : 'Homme') : '') + '</p>'; }
  function imprimerCro(d) {
    var c = d.cro, p = D.p;
    var duree = c.debut && c.fin ? (function () { var a = c.debut.split(':'), b = c.fin.split(':'); var m = (b[0] * 60 + +b[1]) - (a[0] * 60 + +a[1]); if (m < 0) m += 1440; return Math.floor(m / 60) + ' h ' + pad2(m % 60); })() : '';
    var corps = entete() + '<h1>COMPTE RENDU OPÉRATOIRE</h1><div class="sous">' + esc(c.intitule || d.intervention) + (d.cote ? ' — côté ' + esc(d.cote) : '') + '</div>' + lignePatient(p)
      + '<table><tr><td class="l">Date</td><td>' + dFr(c.date) + (d.clinique ? ' — ' + esc(d.clinique) : '') + '</td></tr><tr><td class="l">Opérateur</td><td>' + esc(c.operateur) + '</td></tr>'
      + (c.aide ? '<tr><td class="l">Aide</td><td>' + esc(c.aide) + '</td></tr>' : '') + '<tr><td class="l">Anesthésie</td><td>' + esc(c.anesthesie) + (c.anesthesiste ? ' — ' + esc(c.anesthesiste) : '') + '</td></tr>'
      + (c.debut ? '<tr><td class="l">Horaires</td><td>' + esc(c.debut) + ' – ' + esc(c.fin || '') + (duree ? ' (' + duree + ')' : '') + '</td></tr>' : '')
      + (d.asa ? '<tr><td class="l">Score ASA</td><td>' + esc(d.asa) + '</td></tr>' : '') + (c.diagnostic ? '<tr><td class="l">Diagnostic</td><td>' + esc(c.diagnostic) + '</td></tr>' : '') + '</table>'
      + CHAMPS_CRO.filter(function (f) { return (c[f[0]] || '').trim(); }).map(function (f) { return '<h2>' + esc(f[1]) + '</h2><p>' + esc(c[f[0]]) + '</p>'; }).join('')
      + '<div class="sig"><div></div><div>' + esc(c.operateur) + '</div></div>';
    imprimerHtml('Compte rendu opératoire', corps);
  }
  function imprimerLettre(d) {
    var c = d.cro, p = D.p, suivis = d.suivis.filter(function (s) { return !s.fait; });
    var corps = entete() + '<p style="text-align:right">Le ' + dFr(aujourdhui()) + '</p><p><b>Cher Confrère,</b></p>'
      + '<p>J\'ai opéré le ' + dFr(c.date || d.date_op) + (d.clinique ? ' à la ' + esc(d.clinique) : '') + ' votre patient(e) ' + esc(p.name) + (p.age ? ', ' + esc(p.age) + ' ans' : '') + ', d\'une ' + esc((c.intitule || d.intervention || 'intervention').toLowerCase()) + (d.cote ? ' (côté ' + esc(d.cote) + ')' : '') + '.</p>'
      + (c.diagnostic ? '<p><b>Diagnostic :</b> ' + esc(c.diagnostic) + '</p>' : '') + (c.constatations ? '<p><b>Constatations :</b> ' + esc(c.constatations) + '</p>' : '')
      + (c.incidents ? '<p><b>Incidents :</b> ' + esc(c.incidents) + '</p>' : '') + (c.anapath ? '<p><b>Anatomopathologie :</b> ' + esc(c.anapath) + ' — résultat à suivre.</p>' : '')
      + (c.consignes ? '<p><b>Consignes post-opératoires :</b> ' + esc(c.consignes) + '</p>' : '')
      + (suivis.length ? '<p><b>Contrôles prévus :</b> ' + suivis.map(function (s) { return esc(s.libelle) + ' le ' + dFr(s.date_prevue); }).join(' ; ') + '.</p>' : '')
      + '<p>Je reste à votre disposition et vous prie de croire, cher Confrère, à mes sentiments confraternels.</p><div class="sig"><div></div><div>' + esc(c.operateur || '') + '</div></div>';
    imprimerHtml('Lettre au médecin traitant', corps);
  }
  function imprimerConsentement(d) {
    var p = D.p;
    var corps = entete() + '<h1>INFORMATION ET CONSENTEMENT ÉCLAIRÉ</h1><div class="sous ar">الموافقة المستنيرة على العملية الجراحية</div>' + lignePatient(p)
      + '<table><tr><td class="l">Intervention proposée</td><td>' + esc(d.intervention) + (d.cote ? ' — côté ' + esc(d.cote) : '') + '</td></tr>' + (d.date_op ? '<tr><td class="l">Date prévue</td><td>' + dFr(d.date_op) + (d.clinique ? ' — ' + esc(d.clinique) : '') + '</td></tr>' : '') + '</table>'
      + '<h2>Ce qui m\'a été expliqué</h2><p>Le chirurgien m\'a expliqué, avec des mots compréhensibles : la nature de ma maladie, le but de l\'intervention, son déroulement, les autres traitements possibles et les conséquences d\'une absence de traitement.</p>'
      + '<p>Il m\'a informé(e) des risques fréquents et des risques graves, même rares, de l\'intervention et de l\'anesthésie, ainsi que des suites habituelles (douleur, durée d\'hospitalisation, arrêt d\'activité, soins de la cicatrice).</p>'
      + '<h2>Risques particuliers discutés</h2><p>' + (esc(d.risques) || '……………………………………………………………………………………………………………………') + '</p><p>……………………………………………………………………………………………………………………………</p>'
      + '<h2>Mon accord</h2><p>J\'ai pu poser toutes mes questions et j\'ai reçu des réponses claires. J\'ai disposé d\'un délai de réflexion. J\'accepte l\'intervention proposée ainsi que les gestes complémentaires que le chirurgien jugerait nécessaires pendant l\'opération dans mon intérêt.</p>'
      + '<p class="ar">أقرّ بأنني تلقيت شرحاً واضحاً عن العملية وأهدافها ومخاطرها والبدائل الممكنة، وأوافق على إجرائها.</p>'
      + '<p style="margin-top:14px">Fait à ……………………, le ' + dFr(aujourdhui()) + '</p><div class="sig"><div>Signature du patient (ou du représentant légal)<br>précédée de « lu et approuvé »</div><div>Signature du chirurgien</div></div>';
    imprimerHtml('Consentement éclairé', corps);
  }

  // ═════════════ Bloc opératoire : parcours de tous les patients et programme ═════════════
  var B = { vue: 'parcours', debut: null, tous: [] };
  async function ouvrirBloc(vue, date) {
    B.vue = vue || 'parcours';
    if (date) B.debut = lundi(date);
    overlay('🏥 Bloc opératoire', 'Parcours des patients opérés et programme opératoire', [['parcours', 'Parcours des patients'], ['semaine', 'Programme opératoire']]);
    document.querySelectorAll('#chOverlay .ch-onglet').forEach(function (b) { b.onclick = function () { B.vue = b.dataset.o; rendreBloc(); }; });
    try { B.tous = (await q(sb.from('chir_dossiers').select('*').order('date_op')) || []).map(normaliser); window.__chTous = B.tous; rendreBloc(); }
    catch (e) { $('chCorps').innerHTML = '<div class="ch-carte" style="color:#b91c1c">Erreur : ' + esc(e.message) + '</div>'; }
  }
  function lundi(iso) { var d = new Date((iso || aujourdhui()) + 'T12:00:00'); var j = (d.getDay() + 6) % 7; d.setDate(d.getDate() - j); return isoJour(d); }
  function rendreBloc() {
    document.querySelectorAll('#chOverlay .ch-onglet').forEach(function (b) { b.classList.toggle('on', b.dataset.o === B.vue); });
    $('chCorps').innerHTML = B.vue === 'parcours' ? vueParcours() : vueSemaine();
    $('chCorps').querySelectorAll('[data-dossier]').forEach(function (el) {
      el.onclick = function () { var d = B.tous.filter(function (x) { return String(x.id) === el.dataset.dossier; })[0]; var p = d && patientParId(d.patient_id); if (p) ouvrirDossier(p, d.id); else toast('Patient introuvable.', 'warning'); };
    });
    var nav = function (id, f) { var b = $(id); if (b) b.onclick = f; };
    nav('chSemPrec', function () { B.debut = ajouterJours(B.debut, -7); rendreBloc(); });
    nav('chSemSuiv', function () { B.debut = ajouterJours(B.debut, 7); rendreBloc(); });
    nav('chSemAuj', function () { B.debut = lundi(aujourdhui()); rendreBloc(); });
    nav('chSemImp', imprimerProgramme);
    var fc = $('chFiltreClinique'); if (fc) fc.onchange = function () { B.clinique = fc.value; rendreBloc(); };
  }
  function alertes(d) {
    var auj = aujourdhui(), a = [];
    if (d.date_op && !(d.cro && d.cro.date) && d.date_op >= auj) { if (!d.preop.consultAnesth) a.push('anesthésie'); if (!d.preop.bilan) a.push('bilan'); if (!d.preop.consentement) a.push('consentement'); }
    if (d.date_op && d.date_op < auj && !(d.cro && d.cro.date)) a.push('compte rendu à faire');
    d.suivis.forEach(function (s) { if (!s.fait && s.date_prevue < auj) a.push(s.libelle.split(' — ')[0] + ' en retard'); });
    return a;
  }
  function vueParcours() {
    var nb = {}; STATUTS.forEach(function (s) { nb[s[0]] = []; });
    B.tous.forEach(function (d) { (nb[d.statut] || nb.indication).push(d); });
    var auj = aujourdhui();
    var aFaire = B.tous.filter(function (d) { return d.suivis.some(function (s) { return !s.fait && s.date_prevue <= auj; }); }).length;
    var semaine = B.tous.filter(function (d) { return d.date_op && d.date_op >= lundi(auj) && d.date_op < ajouterJours(lundi(auj), 7); }).length;
    var h = '<div class="ch-ligne" style="margin-bottom:14px"><div class="ch-carte" style="margin:0;padding:10px 16px"><b style="font-size:20px;color:#16205a">' + semaine + '</b> <span class="ch-aide">intervention(s) cette semaine</span></div>'
      + '<div class="ch-carte" style="margin:0;padding:10px 16px"><b style="font-size:20px;color:' + (aFaire ? '#b91c1c' : '#0f766e') + '">' + aFaire + '</b> <span class="ch-aide">patient(s) à revoir en contrôle (aujourd\'hui ou en retard)</span></div>'
      + '<div class="ch-carte" style="margin:0;padding:10px 16px"><b style="font-size:20px;color:#16205a">' + (nb.suivi.length) + '</b> <span class="ch-aide">en suivi post-opératoire</span></div></div>';
    h += '<div class="ch-kanban">' + STATUTS.map(function (s) {
      var liste = nb[s[0]].slice().sort(function (a, b) { return String(a.date_op || a.indication_date).localeCompare(String(b.date_op || b.indication_date)); });
      if (s[0] === 'clos') liste = liste.slice(-15).reverse();
      return '<div class="ch-col"><h4><span>' + s[1] + '</span><span>' + nb[s[0]].length + '</span></h4>' + liste.map(function (d) {
        var al = alertes(d);
        return '<div class="ch-ticket" style="border-left-color:' + s[2] + '" data-dossier="' + esc(d.id) + '"><b>' + esc(d.patient_nom || '?') + '</b>' + esc(d.intervention || 'Intervention à préciser')
          + (d.date_op ? '<div>' + dFr(d.date_op) + (d.clinique ? ' · ' + esc(d.clinique) : '') + '</div>' : '') + (al.length ? '<div class="rouge">⚠ ' + esc(al.join(', ')) + '</div>' : '') + '</div>';
      }).join('') + '</div>';
    }).join('') + '</div>';
    if (!B.tous.length) h += '<div class="ch-carte ch-aide" style="margin-top:14px">Aucune intervention. Ouvrez la fiche d\'un patient puis « 🔪 Dossier chirurgical » pour poser une indication opératoire.</div>';
    return h;
  }
  function opsSemaine() {
    var fin = ajouterJours(B.debut, 7);
    return B.tous.filter(function (d) { return d.date_op && d.date_op >= B.debut && d.date_op < fin && (!B.clinique || d.clinique === B.clinique); })
      .sort(function (a, b) { return (a.date_op + (a.heure || '99')).localeCompare(b.date_op + (b.heure || '99')); });
  }
  function vueSemaine() {
    if (!B.debut) B.debut = lundi(aujourdhui());
    var cliniques = {}; B.tous.forEach(function (d) { if (d.clinique) cliniques[d.clinique] = 1; });
    var ops = opsSemaine(), jours = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'], auj = aujourdhui();
    var h = '<div class="ch-ligne" style="margin-bottom:12px"><button class="ch-btn sec" id="chSemPrec">◀</button><b style="color:#16205a">Semaine du ' + dFr(B.debut) + ' au ' + dFr(ajouterJours(B.debut, 6)) + '</b><button class="ch-btn sec" id="chSemSuiv">▶</button><button class="ch-btn sec" id="chSemAuj">Cette semaine</button>'
      + '<select class="ch-in" id="chFiltreClinique"><option value="">Toutes les cliniques</option>' + Object.keys(cliniques).sort().map(function (c) { return '<option' + (B.clinique === c ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select>'
      + '<span style="flex:1"></span><button class="ch-btn" id="chSemImp">🖨 Imprimer le programme</button></div><div class="ch-semaine">';
    for (var i = 0; i < 7; i++) {
      var j = ajouterJours(B.debut, i), duJour = ops.filter(function (d) { return d.date_op === j; });
      h += '<div class="ch-jour' + (j === auj ? ' auj' : '') + '"><h5>' + jours[i] + ' ' + dFr(j).slice(0, 5) + '</h5>' + duJour.map(function (d) {
        var al = alertes(d);
        return '<div class="ch-op" data-dossier="' + esc(d.id) + '" style="border-left:3px solid ' + COUL_STATUT[d.statut] + '"><b>' + esc(d.heure || '—') + ' · ' + esc(d.patient_nom) + '</b>' + esc(d.intervention) + (d.cote ? ' (' + esc(d.cote) + ')' : '')
          + '<div class="ch-aide">' + esc(d.clinique || '') + (d.duree_min ? ' · ' + esc(d.duree_min) + ' min' : '') + '</div>' + (al.length ? '<div style="color:#b91c1c;font-weight:700">⚠ ' + esc(al.join(', ')) + '</div>' : '') + '</div>';
      }).join('') + '</div>';
    }
    return h + '</div>';
  }
  function imprimerProgramme() {
    var ops = opsSemaine();
    var parClinique = {}; ops.forEach(function (d) { (parClinique[d.clinique || 'Clinique non précisée'] = parClinique[d.clinique || 'Clinique non précisée'] || []).push(d); });
    var corps = entete() + '<h1>PROGRAMME OPÉRATOIRE</h1><div class="sous">Semaine du ' + dFr(B.debut) + ' au ' + dFr(ajouterJours(B.debut, 6)) + '</div>'
      + (ops.length ? Object.keys(parClinique).sort().map(function (c) {
        return '<h2>' + esc(c) + '</h2><table><tr><td class="l" style="width:14%">Date</td><td class="l" style="width:8%">Heure</td><td class="l">Patient</td><td class="l">Intervention</td><td class="l" style="width:9%">Durée</td><td class="l">Anesthésiste / aide</td><td class="l">Matériel</td></tr>'
          + parClinique[c].map(function (d) { var p = patientParId(d.patient_id) || {}; return '<tr><td>' + dFr(d.date_op) + '</td><td>' + esc(d.heure) + '</td><td>' + esc(d.patient_nom) + (p.age ? ', ' + esc(p.age) + ' ans' : '') + '</td><td>' + esc(d.intervention) + (d.cote ? ' (' + esc(d.cote) + ')' : '') + (d.asa ? ' — ASA ' + esc(d.asa) : '') + '</td><td>' + (d.duree_min ? esc(d.duree_min) + ' min' : '') + '</td><td>' + esc([d.anesthesiste, d.aide].filter(Boolean).join(' / ')) + '</td><td>' + esc(d.materiel_prevoir) + '</td></tr>'; }).join('') + '</table>';
      }).join('') : '<p>Aucune intervention programmée cette semaine.</p>');
    imprimerHtml('Programme opératoire', corps);
  }

  // ═════════════ Branchements dans l'application ═════════════
  function ajouterBouton() {
    var ord = document.querySelector('button[onclick="ouvrirOrdonnanceConsult()"]');
    if (!ord || $('btnDossierChir')) return !!ord;
    var b = document.createElement('button');
    b.id = 'btnDossierChir'; b.className = 'btn-primary'; b.type = 'button';
    b.style.cssText = 'background:linear-gradient(135deg,#16205a,#3b4fa8);box-shadow:0 3px 10px rgba(22,32,90,.3)';
    b.innerHTML = '🔪 Dossier chirurgical';
    b.onclick = function () { ouvrirDossier(); };
    ord.parentNode.insertBefore(b, ord);
    return true;
  }
  if (!ajouterBouton()) { var essais = 0, it = setInterval(function () { if (ajouterBouton() || ++essais > 40) clearInterval(it); }, 500); }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && $('chOverlay')) fermer(); });

  window.ouvrirDossierChirurgical = ouvrirDossier;
  window.ouvrirBlocOperatoire = ouvrirBloc;
  window.__chirurgie = { etat: function () { return D; }, bloc: function () { return B; }, statutAuto: statutAuto, ANTITHROMBO: ANTITHROMBO, delaiAod: delaiAod };
})();
