/* ═══════════════════════════════════════════════════════════════════
 *  Cabinet d'hépato-gastro-entérologie
 *  • Dossier gastro du patient : endoscopies (FOGD, coloscopie, rectosigmoïdoscopie, CPRE, écho-endoscopie,
 *    ligature de varices) avec lésions, classifications, images, biopsies et anatomopathologie, surveillance
 *    après coloscopie (ESGE 2020) ; hépatologie (Child-Pugh, MELD, MELD-Na, FIB-4, APRI, FibroScan, virologie,
 *    dépistage du CHC) ; MICI (Harvey-Bradshaw, Mayo, calprotectine, biothérapie) ; Helicobacter pylori ;
 *    préparation colique et consentement à imprimer (français et arabe).
 *  • Salle d'endoscopie : programme, résultats d'anatomopathologie attendus, rappels, indicateurs de qualité, tarifs.
 *  • Fiche de consultation : bilan hépatique et motifs « consultation, contrôle, endoscopies ».
 *  Chargé si la spécialité du profil est la gastro-entérologie / hépatologie.
 *  Données : gastro_examens, gastro_images, gastro_suivi (une ligne par patient), gastro_tarifs — base chiffrée du cabinet.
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
  var arr = function (x, d) { return Math.round(x * Math.pow(10, d || 0)) / Math.pow(10, d || 0); };
  var fr = function (x, d) { return x == null ? '' : String(arr(x, d)).replace('.', ','); };
  var toast = function (m, t) { try { if (typeof showToast === 'function') return showToast(m, t || 'success'); } catch (e) {} };
  var uid = function () { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); };
  async function q(prom) { var r = await prom; if (r && r.error) throw new Error(r.error.message || String(r.error)); return r ? r.data : null; }
  function patientsListe() { try { return typeof patients !== 'undefined' ? patients : (window.patients || []); } catch (e) { return []; } }
  function patientCourant() { try { if (typeof currentPatientIdx === 'number' && currentPatientIdx !== null) return patientsListe()[currentPatientIdx] || null; } catch (e) {} return null; }
  function patientParId(id) { return patientsListe().filter(function (p) { return String(p.id) === String(id); })[0] || null; }

  // ═════════════ Référentiels ═════════════
  var TYPES = [
    ['fogd', 'Fibroscopie œso-gastro-duodénale (FOGD)', 'FOGD'],
    ['colo', 'Coloscopie totale', 'Coloscopie'],
    ['recto', 'Rectosigmoïdoscopie', 'Rectosigmoïdoscopie'],
    ['cpre', 'Cholangio-pancréatographie rétrograde (CPRE)', 'CPRE'],
    ['echoendo', 'Écho-endoscopie', 'Écho-endoscopie'],
    ['ligature', 'Ligature de varices œsophagiennes', 'Ligature de varices'],
  ];
  var NOM_TYPE = {}, COURT_TYPE = {}; TYPES.forEach(function (t) { NOM_TYPE[t[0]] = t[1]; COURT_TYPE[t[0]] = t[2]; });
  var BAS = { colo: 1, recto: 1 }; // explorations basses (préparation colique, retrait, polypes)
  var SEDATIONS = ['Sans sédation', 'Anesthésie locale pharyngée', 'Sédation consciente', 'Sédation au propofol (anesthésiste)', 'Anesthésie générale'];
  var SIEGES = {
    haut: ['Œsophage cervical', 'Œsophage moyen', 'Œsophage distal', 'Jonction œso-gastrique', 'Cardia', 'Fundus', 'Corps gastrique', 'Angle', 'Antre', 'Pylore', 'Bulbe duodénal', 'D2'],
    bas: ['Iléon terminal', 'Cæcum', 'Côlon ascendant', 'Angle droit', 'Côlon transverse', 'Angle gauche', 'Côlon descendant', 'Sigmoïde', 'Charnière recto-sigmoïdienne', 'Rectum', 'Canal anal'],
  };
  var PARIS = ['0-Ip (pédiculé)', '0-Isp (semi-pédiculé)', '0-Is (sessile)', '0-IIa (plan surélevé)', '0-IIb (plan)', '0-IIc (plan déprimé)', '0-III (ulcéré)', 'LST granulaire', 'LST non granulaire'];
  var GESTES = ['Aucun', 'Biopsies', 'Polypectomie à l\'anse froide', 'Polypectomie à l\'anse diathermique', 'Pince à biopsie (exérèse)', 'Mucosectomie monobloc', 'Mucosectomie fragmentée (piecemeal)', 'Dissection sous-muqueuse', 'Clip / hémostase', 'Tatouage'];
  var HISTOS = [
    ['', '— résultat —'], ['adenome_bg', 'Adénome, dysplasie de bas grade'], ['adenome_hg', 'Adénome, dysplasie de haut grade'],
    ['ssl', 'Lésion festonnée sessile sans dysplasie'], ['ssl_d', 'Lésion festonnée avec dysplasie'], ['tsa', 'Adénome festonné traditionnel'],
    ['hyperplasique', 'Polype hyperplasique'], ['adk', 'Adénocarcinome'], ['inflammatoire', 'Inflammatoire / autre bénin'], ['autre', 'Autre'],
  ];
  var NOM_HISTO = {}; HISTOS.forEach(function (h) { NOM_HISTO[h[0]] = h[1]; });
  var FESTONNES = { ssl: 1, ssl_d: 1, tsa: 1 };
  // Classifications à cliquer (FOGD)
  var CLASSIFS = [
    ['la', 'Œsophagite (Los Angeles)', ['Aucune', 'A', 'B', 'C', 'D']],
    ['forrest', 'Ulcère (Forrest)', ['—', 'Ia', 'Ib', 'IIa', 'IIb', 'IIc', 'III']],
    ['varices', 'Varices œsophagiennes', ['Absentes', 'Petites', 'Grandes', 'Grandes avec signes rouges']],
    ['hp', 'Biopsies H. pylori', ['Non', 'Protocole de Sydney (5 biopsies)']],
  ];
  var MODELES = {
    fogd: 'Œsophage : muqueuse normale, jonction œso-gastrique à [ ] cm des arcades dentaires.\nEstomac : lac muqueux clair, muqueuse fundique et antrale [normale], pylore perméable.\nDuodénum : bulbe et D2 normaux.',
    colo: 'Progression jusqu\'au cæcum (orifice appendiculaire et valvule de Bauhin vus)[, intubation de l\'iléon terminal].\nMuqueuse colique [normale] sur l\'ensemble du cadre.\nRectum : [normal] en rétrovision.',
    recto: 'Progression jusqu\'à [ ] cm de la marge anale.\nMuqueuse rectale et sigmoïdienne [normale].',
    cpre: 'Cathétérisme [sélectif] de la voie biliaire principale.\nCholangiographie : VBP de [ ] mm, [calcul(s) / sténose].\nGestes : [sphinctérotomie biliaire, extraction au ballonnet / panier, prothèse].',
    echoendo: 'Indication : [ ].\nÉtude de [ ].\nConstatations : [ ].\n[Ponction à l\'aiguille de [ ] G : [ ] passages.]',
    ligature: 'Varices œsophagiennes [grade ], [signes rouges].\nPose de [ ] élastiques sur les varices du tiers inférieur.\n[Varices gastriques : ].',
  };
  var TARIFS_DEFAUT = [
    ['Consultation', ''], ['Contrôle', '0'], ['FOGD', ''], ['FOGD avec biopsies', ''], ['Coloscopie totale', ''], ['Coloscopie avec polypectomie', ''],
    ['Rectosigmoïdoscopie', ''], ['CPRE', ''], ['Écho-endoscopie', ''], ['Ligature de varices œsophagiennes', ''], ['Mucosectomie', ''], ['FibroScan', ''],
  ];

  // ═════════════ Calculs ═════════════
  // Child-Pugh : bilirubine (µmol/L), albumine (g/L), INR, ascite et encéphalopathie (0 absente, 1 minime/grade 1-2, 2 modérée-importante/grade 3-4)
  function childPugh(v) {
    if ([v.bili, v.albu, v.inr].some(function (x) { return x == null; })) return null;
    var p = (v.bili < 34 ? 1 : v.bili <= 50 ? 2 : 3) + (v.albu > 35 ? 1 : v.albu >= 28 ? 2 : 3) + (v.inr < 1.7 ? 1 : v.inr <= 2.3 ? 2 : 3)
      + 1 + (+v.ascite || 0) + 1 + (+v.ence || 0);
    return { points: p, classe: p <= 6 ? 'A' : p <= 9 ? 'B' : 'C' };
  }
  // MELD (UNOS) et MELD-Na : bilirubine et créatinine converties en mg/dL, bornes usuelles
  function meld(v) {
    if ([v.bili, v.inr, v.creat].some(function (x) { return x == null; })) return null;
    var b = Math.max(1, v.bili / 17.1), i = Math.max(1, v.inr), c = v.dialyse ? 4 : Math.min(4, Math.max(1, v.creat / 88.4));
    var m = 3.78 * Math.log(b) + 11.2 * Math.log(i) + 9.57 * Math.log(c) + 6.43;
    var mi = Math.round(m * 10) / 10, mr = Math.round(m);
    var res = { meld: mr };
    if (v.na != null) {
      var na = Math.min(137, Math.max(125, v.na));
      var r = mi > 11 ? mi + 1.32 * (137 - na) - 0.033 * mi * (137 - na) : mi;
      res.meldna = Math.round(r);
    }
    return res;
  }
  function fib4(v) { if ([v.age, v.asat, v.alat, v.plaq].some(function (x) { return !x; })) return null; return v.age * v.asat / (v.plaq * Math.sqrt(v.alat)); }
  function apri(v) { if (!v.asat || !v.plaq) return null; return (v.asat / (v.lsnAsat || 40)) * 100 / v.plaq; }
  // Harvey-Bradshaw (Crohn) : bien-être 0-4, douleur 0-3, selles liquides/jour, masse 0-3, complications (1 point chacune)
  function hbi(v) { var s = (+v.bienetre || 0) + (+v.douleur || 0) + (+v.selles || 0) + (+v.masse || 0) + (+v.compl || 0); return { score: s, activite: s < 5 ? 'rémission' : s <= 7 ? 'activité légère' : s <= 16 ? 'activité modérée' : 'activité sévère' }; }
  // Mayo (RCH) : fréquence des selles, saignement, avis global (score partiel 0-9) + sous-score endoscopique (score complet 0-12)
  function mayo(v) { var p = (+v.selles || 0) + (+v.sang || 0) + (+v.global || 0); return { partiel: p, complet: v.endo === '' || v.endo == null ? null : p + (+v.endo) }; }

  // Surveillance après coloscopie, d'après ESGE 2020 (Hassan et al., Endoscopy 2020;52:687-700) :
  //  • mucosectomie fragmentée d'un polype ≥ 20 mm : contrôle à 3-6 mois ;
  //  • ≥ 1 adénome ≥ 10 mm ou avec dysplasie de haut grade, ou ≥ 5 adénomes, ou lésion festonnée ≥ 10 mm ou avec dysplasie : coloscopie à 3 ans ;
  //  • 1 à 4 adénomes < 10 mm en dysplasie de bas grade, ou lésions festonnées < 10 mm sans dysplasie : pas de surveillance endoscopique,
  //    retour au dépistage (coloscopie à 10 ans s'il n'y a pas de dépistage organisé) ;
  //  • coloscopie de surveillance sans lésion justifiant une surveillance : coloscopie à 5 ans, puis retour au dépistage.
  function surveillanceColo(e) {
    var L = (e.lesions || []), dateRef = e.date || aujourdhui();
    if (e.type !== 'colo') return null;
    if (L.some(function (l) { return l.histo === 'adk'; })) return { cle: 'cancer', texte: 'Adénocarcinome : prise en charge spécialisée (RCP), hors surveillance standard.', date: '' };
    if (L.some(function (l) { return /piecemeal/.test(l.geste || '') && num(l.taille) >= 20; })) return { cle: 'piecemeal', texte: 'Mucosectomie fragmentée d\'un polype ≥ 20 mm : coloscopie de contrôle du site à 3-6 mois (ESGE 2020).', date: ajouterMois(dateRef, 6) };
    var aden = L.filter(function (l) { return /^adenome/.test(l.histo) || l.histo === 'tsa'; });
    var fest = L.filter(function (l) { return FESTONNES[l.histo]; });
    var hautRisque = aden.some(function (l) { return num(l.taille) >= 10 || l.histo === 'adenome_hg'; }) || aden.length >= 5
      || fest.some(function (l) { return num(l.taille) >= 10 || l.histo === 'ssl_d' || l.histo === 'tsa'; });
    var enAttente = L.some(function (l) { return l.geste && l.geste !== 'Aucun' && !l.histo; });
    if (enAttente && !hautRisque) return { cle: 'attente', texte: 'En attente de l\'anatomopathologie pour proposer la surveillance.', date: '' };
    if (hautRisque) return { cle: '3ans', texte: (e.surv_colo ? 'Lésion justifiant une surveillance à la coloscopie de surveillance' : 'Adénome ≥ 10 mm ou dysplasie de haut grade, ≥ 5 adénomes, ou lésion festonnée ≥ 10 mm ou avec dysplasie') + ' : coloscopie à 3 ans (ESGE 2020).', date: ajouterMois(dateRef, 36) };
    if (e.surv_colo) return { cle: '5ans', texte: 'Coloscopie de surveillance sans lésion justifiant une surveillance : nouvelle coloscopie à 5 ans, puis retour au dépistage (ESGE 2020).', date: ajouterMois(dateRef, 60) };
    if (aden.length || fest.length) return { cle: 'faible', texte: '1 à 4 adénomes < 10 mm en dysplasie de bas grade ou lésions festonnées < 10 mm sans dysplasie : pas de surveillance endoscopique, retour au dépistage (coloscopie à 10 ans sans dépistage organisé) (ESGE 2020).', date: ajouterMois(dateRef, 120) };
    if (e.caecum === 'oui' && bostonOk(e)) return { cle: 'normale', texte: 'Coloscopie complète sans lésion néoplasique : retour au dépistage (ESGE 2020).', date: ajouterMois(dateRef, 120) };
    return { cle: 'incomplete', texte: 'Coloscopie incomplète ou préparation insuffisante : à refaire selon le contexte (pas de calcul automatique).', date: '' };
  }
  function bostonTotal(e) { var b = e.boston || {}; if (b.d === '' || b.t === '' || b.g === '' || b.d == null || b.t == null || b.g == null) return null; return (+b.d) + (+b.t) + (+b.g); }
  function bostonOk(e) { var t = bostonTotal(e), b = e.boston || {}; return t != null && t >= 6 && +b.d >= 2 && +b.t >= 2 && +b.g >= 2; }
  function nbPots(e) { return (e.biopsies || []).length + (e.lesions || []).filter(function (l) { return l.geste && l.geste !== 'Aucun' && l.geste !== 'Clip / hémostase' && l.geste !== 'Tatouage'; }).length; }
  function statutAnapath(e) {
    if (e.statut !== 'fait') return '';
    if (!nbPots(e)) return '';
    return (e.anapath && e.anapath.recu) ? 'recu' : 'attendu';
  }

  // ═════════════ État et chargement ═════════════
  var D = null;   // dossier du patient : { p, examens, suivi, onglet, ex (examen ouvert), images }
  var S = null;   // salle d'endoscopie
  var tarifs = null;
  async function chargerTarifs() {
    if (tarifs) return tarifs;
    try {
      var l = await q(sb.from('gastro_tarifs').select('*').order('ordre'));
      if (!l || !l.length) { await q(sb.from('gastro_tarifs').insert(TARIFS_DEFAUT.map(function (t, i) { return { libelle: t[0], prix: t[1], ordre: i }; }))); l = await q(sb.from('gastro_tarifs').select('*').order('ordre')); }
      tarifs = l || [];
    } catch (e) { tarifs = TARIFS_DEFAUT.map(function (t, i) { return { libelle: t[0], prix: t[1], ordre: i }; }); }
    return tarifs;
  }
  function normExamen(x) {
    x = x || {};
    ['lesions', 'biopsies'].forEach(function (k) { if (!Array.isArray(x[k])) x[k] = []; });
    ['classifs', 'boston', 'check', 'anapath', 'surveillance'].forEach(function (k) { if (!x[k] || typeof x[k] !== 'object') x[k] = {}; });
    return x;
  }
  function normSuivi(s, p) {
    s = s || { patient_id: p.id };
    s.hepato = s.hepato || {}; s.hepato.scores = s.hepato.scores || []; s.hepato.fibroscan = s.hepato.fibroscan || []; s.hepato.vhb = s.hepato.vhb || {}; s.hepato.vhc = s.hepato.vhc || {};
    s.mici = s.mici || {}; s.mici.scores = s.mici.scores || []; s.mici.calpro = s.mici.calpro || []; s.mici.pre = s.mici.pre || {}; s.mici.perfusions = s.mici.perfusions || [];
    s.hp = s.hp || {}; s.hp.cures = s.hp.cures || [];
    return s;
  }

  // ═════════════ Styles ═════════════
  var CSS = '#gzOverlay{position:fixed;inset:0;z-index:2147483000;background:rgba(15,23,42,.45);display:flex;justify-content:center;padding:18px;font-family:inherit}'
    + '#gzOverlay .gz-boite{background:#f8fafc;border-radius:18px;width:min(1380px,100%);display:flex;flex-direction:column;overflow:hidden;box-shadow:0 30px 80px rgba(0,0,0,.25)}'
    + '.gz-tete{display:flex;align-items:center;gap:14px;padding:14px 22px;background:#fff;border-bottom:1px solid #e2e8f0;flex-wrap:wrap}'
    + '.gz-tete h2{font-size:19px;color:#0f4c5c;margin:0}.gz-pat{color:#475569;font-size:13.5px}'
    + '.gz-onglets{display:flex;gap:6px;flex-wrap:wrap}.gz-onglet{border:0;background:#eef2f7;color:#334155;padding:8px 14px;border-radius:20px;font:600 13px inherit;cursor:pointer}'
    + '.gz-onglet.on{background:#0f4c5c;color:#fff}'
    + '.gz-fermer{margin-left:auto;border:0;background:#eef2f7;width:36px;height:36px;border-radius:50%;font-size:18px;cursor:pointer;color:#334155}'
    + '.gz-corps{flex:1;overflow:auto;padding:18px 22px}'
    + '.gz-carte{background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:16px 18px;margin-bottom:16px}'
    + '.gz-carte h3{margin:0 0 12px;font-size:13.5px;color:#0f4c5c;text-transform:uppercase;letter-spacing:.6px}'
    + '.gz-grille{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:10px 14px}'
    + '.gz-champ{display:flex;flex-direction:column;gap:4px;font-size:12px;color:#475569;font-weight:600}'
    + '.gz-in{padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;font:inherit;font-size:13.5px;color:#0f172a;background:#fff;font-weight:400;min-width:0}'
    + 'textarea.gz-in{resize:vertical;line-height:1.45}'
    + '.gz-btn{border:0;background:#0f4c5c;color:#fff;padding:9px 16px;border-radius:10px;font:600 13px inherit;cursor:pointer}'
    + '.gz-btn.sec{background:#e6f4f1;color:#0f4c5c}.gz-btn.danger{background:#fdecea;color:#b91c1c}.gz-btn.petit{padding:5px 10px;font-size:12px}'
    + '.gz-ligne{display:flex;gap:10px;align-items:center;flex-wrap:wrap}'
    + '.gz-aide{font-size:12.5px;color:#64748b}'
    + '.gz-badge{display:inline-block;padding:3px 10px;border-radius:99px;font-size:11.5px;font-weight:700}'
    + '.gz-badge.bleu{background:#dbeafe;color:#1e40af}.gz-badge.vert{background:#dcfce7;color:#166534}.gz-badge.orange{background:#ffedd5;color:#9a3412}.gz-badge.rouge{background:#fee2e2;color:#b91c1c}.gz-badge.gris{background:#eef2f7;color:#475569}'
    + '.gz-cols{display:grid;grid-template-columns:300px 1fr;gap:16px;align-items:start}'
    + '.gz-liste{display:flex;flex-direction:column;gap:8px}'
    + '.gz-item{padding:10px 12px;border:1px solid #e2e8f0;border-radius:12px;background:#fff;cursor:pointer;font-size:13px}'
    + '.gz-item:hover{border-color:#0f4c5c}.gz-item.on{border-color:#0f4c5c;box-shadow:0 0 0 2px #ccecea}.gz-item b{display:block;color:#0f172a}'
    + '.gz-puces{display:flex;gap:6px;flex-wrap:wrap}.gz-puce{border:1px solid #cbd5e1;background:#fff;border-radius:99px;padding:5px 11px;font:600 12px inherit;cursor:pointer;color:#334155}'
    + '.gz-puce.on{background:#0f4c5c;border-color:#0f4c5c;color:#fff}'
    + '.gz-table{width:100%;border-collapse:collapse;font-size:13px}.gz-table th{text-align:left;font-size:11.5px;color:#64748b;padding:6px 6px;border-bottom:1px solid #e2e8f0}'
    + '.gz-table td{padding:5px 6px;border-bottom:1px solid #f1f5f9;vertical-align:middle}.gz-table .gz-in{width:100%;box-sizing:border-box;padding:6px 8px;font-size:12.5px}'
    + '.gz-res{background:#f0fdfa;border:1px solid #99f6e4;border-radius:12px;padding:12px 14px;font-size:13.5px;color:#134e4a;margin-top:10px}'
    + '.gz-alerte{background:#fff7ed;border:1px solid #fed7aa;color:#9a3412;border-radius:10px;padding:8px 12px;font-size:13px;margin-bottom:10px}'
    + '.gz-images{display:flex;gap:10px;flex-wrap:wrap}.gz-image{width:150px;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;background:#fff;cursor:pointer}'
    + '.gz-image img{width:100%;height:100px;object-fit:cover;display:block;background:#e2e8f0}.gz-image div{padding:4px 7px;font-size:11.5px;color:#334155}'
    + '.gz-ajout{width:150px;min-height:122px;border:2px dashed #cbd5e1;border-radius:10px;background:#fff;color:#0f4c5c;font:600 12.5px inherit;cursor:pointer}'
    + '.gz-ajout:hover{border-color:#0f4c5c;background:#f0fdfa}'
    + '.gz-kpi{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:12px}.gz-kpi div{background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:14px}'
    + '.gz-kpi b{display:block;font-size:26px;color:#0f4c5c}.gz-kpi span{font-size:12.5px;color:#64748b}'
    + '@media(max-width:900px){.gz-cols{grid-template-columns:1fr}}';
  function injecterCss() { if ($('gzCss')) return; var st = document.createElement('style'); st.id = 'gzCss'; st.textContent = CSS; document.head.appendChild(st); }

  function overlay(titre, sous, onglets, actif) {
    fermer();
    injecterCss();
    var o = document.createElement('div'); o.id = 'gzOverlay';
    o.innerHTML = '<div class="gz-boite"><div class="gz-tete"><h2>' + titre + '</h2><span class="gz-pat">' + (sous || '') + '</span>'
      + '<div class="gz-onglets">' + onglets.map(function (x) { return '<button class="gz-onglet' + (x[0] === actif ? ' on' : '') + '" data-o="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>'
      + '<button class="gz-fermer" title="Fermer">✕</button></div><div class="gz-corps" id="gzCorps"></div></div>';
    document.body.appendChild(o);
    o.querySelector('.gz-fermer').onclick = function () { fermer(); };
    o.addEventListener('mousedown', function (e) { if (e.target === o) fermer(); });
    return o;
  }
  function fermer() { var o = $('gzOverlay'); if (o) o.remove(); }
  function onglets(o, f) { o.querySelectorAll('.gz-onglet').forEach(function (b) { b.onclick = function () { o.querySelectorAll('.gz-onglet').forEach(function (x) { x.classList.toggle('on', x === b); }); f(b.dataset.o); }; }); }
  var champ = function (lib, html, large) { return '<label class="gz-champ"' + (large ? ' style="grid-column:1/-1"' : '') + '>' + lib + html + '</label>'; };
  var inp = function (k, v, ph, type) { return '<input class="gz-in" data-k="' + k + '" value="' + esc(v == null ? '' : v) + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : '') + (type ? ' type="' + type + '"' : '') + '>'; };
  var sel = function (k, v, opts) { return '<select class="gz-in" data-k="' + k + '">' + opts.map(function (o) { var val = Array.isArray(o) ? o[0] : o, lib = Array.isArray(o) ? o[1] : o; return '<option value="' + esc(val) + '"' + (String(val) === String(v == null ? '' : v) ? ' selected' : '') + '>' + esc(lib) + '</option>'; }).join('') + '</select>'; };
  var txt = function (k, v, rows, ph) { return '<textarea class="gz-in" data-k="' + k + '" rows="' + (rows || 3) + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : '') + '>' + esc(v || '') + '</textarea>'; };
  // Lit les champs data-k d'un conteneur dans un objet (clés pointées : « a.b »)
  function lireChamps(c, o) {
    c.querySelectorAll('[data-k]').forEach(function (el) {
      var k = el.dataset.k.split('.'), cible = o;
      for (var i = 0; i < k.length - 1; i++) { cible[k[i]] = cible[k[i]] || {}; cible = cible[k[i]]; }
      cible[k[k.length - 1]] = el.type === 'checkbox' ? el.checked : el.value;
    });
    return o;
  }

  // ═════════════ Dossier gastro du patient ═════════════
  async function ouvrirDossier(onglet, examenId) {
    var p = patientCourant(); if (!p) { toast('Ouvrez d\'abord la fiche d\'un patient', 'error'); return; }
    var o = overlay('🔬 Dossier gastro-entérologique', esc(p.name) + (p.age ? ' — ' + esc(p.age) + ' ans' : ''),
      [['endos', 'Endoscopies'], ['hepato', 'Hépatologie'], ['mici', 'MICI'], ['hp', 'H. pylori'], ['docs', 'Préparation et consentement']], onglet || 'endos');
    $('gzCorps').innerHTML = '<div class="gz-aide">Chargement…</div>';
    try {
      var r = await Promise.all([
        q(sb.from('gastro_examens').select('*').eq('patient_id', p.id).order('date', { ascending: false })),
        q(sb.from('gastro_suivi').select('*').eq('patient_id', p.id)),
        chargerTarifs(),
      ]);
      D = { p: p, examens: (r[0] || []).map(normExamen), suivi: normSuivi((r[1] || [])[0], p), onglet: onglet || 'endos', ex: null, images: [] };
    } catch (e) { $('gzCorps').innerHTML = '<div class="gz-alerte">Dossier non chargé : ' + esc(e.message) + '</div>'; return; }
    if (examenId) D.ex = D.examens.filter(function (x) { return String(x.id) === String(examenId); })[0] || null;
    onglets(o, function (k) { D.onglet = k; rendre(); });
    rendre();
  }
  function rendre() {
    var c = $('gzCorps'); if (!c || !D) return;
    if (D.onglet === 'endos') return vueEndos(c);
    if (D.onglet === 'hepato') return vueHepato(c);
    if (D.onglet === 'mici') return vueMici(c);
    if (D.onglet === 'hp') return vueHp(c);
    if (D.onglet === 'docs') return vueDocs(c);
  }
  async function sauverSuivi() {
    var s = D.suivi, ligne = { patient_id: D.p.id, hepato: s.hepato, mici: s.mici, hp: s.hp };
    if (s.id) await q(sb.from('gastro_suivi').update(ligne).eq('id', s.id));
    else { var r = await q(sb.from('gastro_suivi').insert(ligne).select().single()); s.id = r && r.id; }
  }

  // ── Endoscopies ──
  function badgeStatut(e) {
    if (e.statut !== 'fait') return '<span class="gz-badge bleu">Programmé ' + dFr(e.date) + (e.heure ? ' ' + esc(e.heure) : '') + '</span>';
    var a = statutAnapath(e);
    if (a === 'attendu') { var j = ecartJours(e.date, aujourdhui()); return '<span class="gz-badge ' + (j > 21 ? 'rouge' : 'orange') + '">Anapath attendue' + (j > 0 ? ' (J' + j + ')' : '') + '</span>'; }
    if (a === 'recu') return '<span class="gz-badge vert">Anapath reçue</span>';
    return '<span class="gz-badge gris">Fait</span>';
  }
  function vueEndos(c) {
    var ex = D.ex;
    c.innerHTML = '<div class="gz-cols"><div><div class="gz-ligne" style="margin-bottom:10px">' + sel('nouveauType', 'colo', TYPES.map(function (t) { return [t[0], t[2]]; }))
      + '<button class="gz-btn" id="gzNouveau">＋ Nouvel examen</button></div><div class="gz-liste">'
      + (D.examens.length ? D.examens.map(function (e) {
        return '<div class="gz-item' + (ex && ex.id === e.id ? ' on' : '') + '" data-ex="' + esc(e.id) + '"><b>' + esc(COURT_TYPE[e.type] || e.type) + ' — ' + dFr(e.date) + '</b>' + badgeStatut(e)
          + (e.surveillance && e.surveillance.date ? '<div class="gz-aide" style="margin-top:4px">Prochaine coloscopie : ' + dFr(e.surveillance.date) + '</div>' : '') + '</div>';
      }).join('') : '<div class="gz-aide">Aucun examen pour ce patient.</div>')
      + '</div></div><div id="gzExamen">' + (ex ? '' : '<div class="gz-carte gz-aide">Choisissez un examen ou créez-en un.</div>') + '</div></div>';
    c.querySelectorAll('[data-ex]').forEach(function (el) { el.onclick = function () { D.ex = D.examens.filter(function (x) { return String(x.id) === el.dataset.ex; })[0]; vueEndos(c); }; });
    $('gzNouveau').onclick = function () {
      var t = c.querySelector('[data-k="nouveauType"]').value;
      D.ex = normExamen({ patient_id: D.p.id, type: t, date: aujourdhui(), statut: 'fait', constatations: MODELES[t] || '', sedation: t === 'fogd' ? 'Anesthésie locale pharyngée' : 'Sédation au propofol (anesthésiste)', nouveau: true });
      vueEndos(c);
    };
    if (ex) vueExamen($('gzExamen'), ex);
  }
  function vueExamen(z, e) {
    var bas = !!BAS[e.type], haut = e.type === 'fogd' || e.type === 'ligature' || e.type === 'echoendo';
    var surv = e.statut === 'fait' ? surveillanceColo(e) : null;
    // Date de la prochaine coloscopie : suit la proposition tant que le médecin ne l'a pas changée
    if (e.type === 'colo' && e.statut === 'fait') { var sd0 = e.surveillance; if (!sd0.manuel) sd0.date = (surv && surv.date) || ''; }
    var pots = nbPots(e);
    var h = '<div class="gz-carte"><h3>' + esc(NOM_TYPE[e.type] || e.type) + '</h3><div class="gz-grille">'
      + champ('Statut', sel('statut', e.statut, [['programme', 'Programmé'], ['fait', 'Réalisé']])) + champ('Date', inp('date', e.date, '', 'date')) + champ('Heure', inp('heure', e.heure, '08:30', 'time'))
      + champ('Lieu', inp('lieu', e.lieu, 'Clinique, salle…')) + champ('Sédation', sel('sedation', e.sedation, SEDATIONS)) + champ('Anesthésiste', inp('anesthesiste', e.anesthesiste))
      + champ('Endoscope', inp('endoscope', e.endoscope, 'référence'))
      + champ('Indication', txt('indication', e.indication, 2, 'ex. anémie ferriprive, rectorragies, dépistage (antécédent familial)…'), true) + '</div></div>';
    if (e.statut !== 'fait') {
      h += '<div class="gz-carte"><h3>Avant l\'examen</h3><div class="gz-grille">'
        + [['jeun', 'À jeun confirmé'], ['prepa', 'Préparation remise et expliquée'], ['anticoag', 'Anticoagulants / antiagrégants vérifiés'], ['consentement', 'Consentement signé']].map(function (x) {
          return '<label class="gz-ligne" style="font-size:13.5px"><input type="checkbox" data-k="check.' + x[0] + '"' + (e.check[x[0]] ? ' checked' : '') + '> ' + x[1] + '</label>';
        }).join('') + champ('Traitement antithrombotique : conduite décidée', txt('anticoag_note', e.anticoag_note, 2, 'molécule, date d\'arrêt, relais… (selon les recommandations BSG/ESGE et le risque du geste)'), true) + '</div></div>';
    }
    if (bas) {
      var bt = bostonTotal(e);
      h += '<div class="gz-carte"><h3>Préparation et qualité</h3><div class="gz-grille">' + champ('Produit de préparation', inp('prepa_produit', e.prepa_produit, 'PEG, picosulfate…'))
        + ['d', 't', 'g'].map(function (k, i) { return champ('Boston — côlon ' + ['droit', 'transverse', 'gauche'][i] + ' (0 à 3)', sel('boston.' + k, e.boston[k], [['', '—'], '0', '1', '2', '3'])); }).join('')
        + (e.type === 'colo' ? champ('Cæcum atteint', sel('caecum', e.caecum, [['', '—'], ['oui', 'Oui (orifice appendiculaire et valvule vus)'], ['non', 'Non']])) + champ('Iléon intubé', sel('ileon', e.ileon, [['', '—'], ['oui', 'Oui'], ['non', 'Non']]))
          + champ('Temps de retrait (min)', inp('retrait', e.retrait, 'ex. 8')) + '<label class="gz-ligne" style="font-size:13px"><input type="checkbox" data-k="surv_colo"' + (e.surv_colo ? ' checked' : '') + '> Coloscopie de surveillance (après polypectomie)</label>' : '')
        + '</div><div class="gz-aide" style="margin-top:6px">Score de Boston total : <b>' + (bt == null ? '—' : bt + ' / 9') + '</b>' + (bt != null ? (bostonOk(e) ? ' — préparation adéquate' : ' — préparation insuffisante (total < 6 ou un segment < 2)') : '')
        + (e.type === 'colo' && e.retrait && num(e.retrait) < 6 ? ' · <span style="color:#b45309">temps de retrait < 6 min</span>' : '') + '</div></div>';
    }
    if (haut) {
      h += '<div class="gz-carte"><h3>Classifications</h3>' + CLASSIFS.map(function (cl) {
        return '<div style="margin-bottom:8px"><div class="gz-aide" style="margin-bottom:4px">' + cl[1] + '</div><div class="gz-puces">' + cl[2].map(function (v) { return '<button class="gz-puce' + (e.classifs[cl[0]] === v ? ' on' : '') + '" data-classif="' + cl[0] + '" data-v="' + esc(v) + '">' + esc(v) + '</button>'; }).join('') + '</div></div>';
      }).join('') + '<div class="gz-grille">' + champ('Barrett — Prague C (cm)', inp('classifs.pragueC', e.classifs.pragueC)) + champ('Barrett — Prague M (cm)', inp('classifs.pragueM', e.classifs.pragueM)) + '</div></div>';
    }
    h += '<div class="gz-carte"><h3>Compte rendu</h3><div class="gz-grille">' + champ('Constatations', txt('constatations', e.constatations, 6), true)
      + champ('Conclusion', txt('conclusion', e.conclusion, 2), true) + champ('Conduite à tenir', txt('conduite', e.conduite, 2), true) + '</div></div>';
    // Lésions
    var sieges = bas ? SIEGES.bas : haut ? SIEGES.haut : SIEGES.haut.concat(SIEGES.bas);
    h += '<div class="gz-carte"><h3>Lésions et gestes</h3>' + (e.lesions.length ? '<table class="gz-table"><tr><th>Siège</th><th style="width:70px">Taille (mm)</th><th>Paris</th><th>Geste</th><th style="width:60px">Pot n°</th><th>Histologie</th><th style="width:30px"></th></tr>'
      + e.lesions.map(function (l, i) {
        return '<tr data-lesion="' + i + '"><td>' + sel('lesions.' + i + '.siege', l.siege, [''].concat(sieges)) + '</td><td>' + inp('lesions.' + i + '.taille', l.taille) + '</td><td>' + sel('lesions.' + i + '.paris', l.paris, [''].concat(PARIS)) + '</td>'
          + '<td>' + sel('lesions.' + i + '.geste', l.geste, GESTES) + '</td><td>' + inp('lesions.' + i + '.pot', l.pot) + '</td><td>' + sel('lesions.' + i + '.histo', l.histo, HISTOS) + '</td>'
          + '<td><button class="gz-btn danger petit" data-suppr-lesion="' + i + '">✕</button></td></tr>';
      }).join('') + '</table>' : '<div class="gz-aide">Aucune lésion notée.</div>')
      + '<div class="gz-ligne" style="margin-top:10px"><button class="gz-btn sec petit" data-a="ajoutLesion">＋ Lésion / polype</button><button class="gz-btn sec petit" data-a="ajoutBiopsie">＋ Biopsies systématiques</button>'
      + (haut ? '<button class="gz-btn sec petit" data-a="sydney">＋ Protocole de Sydney</button>' : '') + '</div>'
      + (e.biopsies.length ? '<table class="gz-table" style="margin-top:10px"><tr><th>Pot n°</th><th>Siège des biopsies</th><th style="width:90px">Nombre</th><th style="width:30px"></th></tr>' + e.biopsies.map(function (b, i) {
        return '<tr><td style="width:70px">' + inp('biopsies.' + i + '.pot', b.pot) + '</td><td>' + inp('biopsies.' + i + '.siege', b.siege) + '</td><td>' + inp('biopsies.' + i + '.nb', b.nb) + '</td><td><button class="gz-btn danger petit" data-suppr-biopsie="' + i + '">✕</button></td></tr>';
      }).join('') + '</table>' : '') + '</div>';
    // Anatomopathologie
    if (e.statut === 'fait' && pots) {
      h += '<div class="gz-carte"><h3>Anatomopathologie (' + pots + ' prélèvement' + (pots > 1 ? 's' : '') + ')</h3><div class="gz-grille">'
        + champ('Laboratoire', inp('anapath.labo', e.anapath.labo)) + champ('Envoyé le', inp('anapath.envoi', e.anapath.envoi || e.date, '', 'date'))
        + champ('Résultat reçu le', inp('anapath.recu', e.anapath.recu, '', 'date')) + champ('Compte rendu d\'anatomopathologie', txt('anapath.texte', e.anapath.texte, 3, 'Résumé du compte rendu (et histologie de chaque polype dans le tableau ci-dessus)'), true) + '</div></div>';
    }
    // Surveillance
    if (e.type === 'colo' && e.statut === 'fait') {
      var sd = e.surveillance || {};
      h += '<div class="gz-carte"><h3>Surveillance après coloscopie</h3>' + (surv ? '<div class="gz-res">' + esc(surv.texte) + (surv.date ? '<br><b>Date proposée : ' + dFr(surv.date) + '</b>' : '') + '</div>' : '')
        + '<div class="gz-grille" style="margin-top:10px">' + champ('Prochaine coloscopie (rappel)' + (sd.manuel ? ' <button type="button" class="gz-btn sec petit" data-a="survAuto">↺ proposition</button>' : ''), inp('surveillance.date', sd.date || '', '', 'date')) + champ('Remarque', inp('surveillance.note', sd.note, 'ex. antécédent familial : intervalle raccourci'))
        + '</div><div class="gz-aide" style="margin-top:6px">Règles ESGE 2020 (Hassan et al., Endoscopy 2020) : proposition à valider par le médecin. Le rappel apparaît dans « Salle d\'endoscopie › Rappels ».</div></div>';
    }
    // Images
    h += '<div class="gz-carte"><h3>Images</h3><div class="gz-images" id="gzImages"><div class="gz-aide">Chargement…</div></div><input type="file" id="gzImageFichier" accept="image/*" multiple style="display:none"></div>';
    h += '<div class="gz-ligne" style="justify-content:flex-end;margin-bottom:20px">' + (e.id ? '<button class="gz-btn danger" data-a="supprimer">Supprimer</button>' : '')
      + '<button class="gz-btn sec" data-a="imprimer">🖨 Compte rendu</button><button class="gz-btn sec" data-a="lettre">✉ Courrier au médecin traitant</button><button class="gz-btn" data-a="sauver">Enregistrer</button></div>';
    z.innerHTML = h;
    var lire = function () { lireChamps(z, e); e.lesions = (e.lesions || []).filter(Boolean); e.biopsies = (e.biopsies || []).filter(Boolean); };
    z.querySelectorAll('[data-classif]').forEach(function (b) { b.onclick = function () { lire(); e.classifs[b.dataset.classif] = b.dataset.v; vueExamen(z, e); }; });
    z.querySelectorAll('select[data-k="statut"], [data-k^="boston"], [data-k="caecum"], [data-k="surv_colo"], [data-k$=".histo"], [data-k$=".geste"], [data-k$=".taille"]').forEach(function (el) {
      el.addEventListener('change', function () { lire(); vueExamen(z, e); });
    });
    var champSurv = z.querySelector('[data-k="surveillance.date"]');
    if (champSurv) champSurv.addEventListener('change', function () { e.surveillance.manuel = champSurv.value !== ((surv && surv.date) || ''); });
    z.querySelectorAll('[data-suppr-lesion]').forEach(function (b) { b.onclick = function () { lire(); e.lesions.splice(+b.dataset.supprLesion, 1); vueExamen(z, e); }; });
    z.querySelectorAll('[data-suppr-biopsie]').forEach(function (b) { b.onclick = function () { lire(); e.biopsies.splice(+b.dataset.supprBiopsie, 1); vueExamen(z, e); }; });
    var potSuivant = function () { return 1 + Math.max(0, Math.max.apply(null, e.lesions.concat(e.biopsies).map(function (x) { return num(x.pot) || 0; }).concat([0]))); };
    z.querySelectorAll('[data-a]').forEach(function (b) {
      b.onclick = async function () {
        lire();
        var a = b.dataset.a;
        if (a === 'ajoutLesion') { e.lesions.push({ id: uid(), siege: '', taille: '', paris: '', geste: 'Aucun', pot: '', histo: '' }); return vueExamen(z, e); }
        if (a === 'ajoutBiopsie') { e.biopsies.push({ pot: String(potSuivant()), siege: '', nb: '2' }); return vueExamen(z, e); }
        if (a === 'sydney') {
          var n = potSuivant();
          e.biopsies.push({ pot: String(n), siege: 'Antre (2) et angle (1)', nb: '3' }, { pot: String(n + 1), siege: 'Fundus / corps (2)', nb: '2' });
          e.classifs.hp = 'Protocole de Sydney (5 biopsies)'; return vueExamen(z, e);
        }
        if (a === 'survAuto') { e.surveillance.manuel = false; return vueExamen(z, e); }
        if (a === 'sauver') return sauverExamen(e);
        if (a === 'supprimer') {
          if (!confirm('Supprimer définitivement cet examen et ses images ?')) return;
          try { await q(sb.from('gastro_examens').delete().eq('id', e.id)); await q(sb.from('gastro_images').delete().eq('examen_id', e.id)); D.examens = D.examens.filter(function (x) { return x !== e; }); D.ex = null; rendre(); toast('Examen supprimé'); } catch (er) { toast(er.message, 'error'); }
          return;
        }
        if (a === 'imprimer') return imprimerCompteRendu(e);
        if (a === 'lettre') return imprimerLettre(e);
      };
    });
    // Images de l'examen
    chargerImages(e);
    $('gzImageFichier').onchange = function () { var f = [].slice.call(this.files || []); this.value = ''; ajouterImages(e, f); };
  }
  async function sauverExamen(e) {
    var ligne = {};
    Object.keys(e).forEach(function (k) { if (k !== 'nouveau' && k !== 'id') ligne[k] = e[k]; });
    ligne.patient_id = D.p.id;
    if (e.type === 'colo' && e.statut === 'fait') {
      var s = surveillanceColo(e); e.surveillance = e.surveillance || {};
      if (!e.surveillance.manuel) e.surveillance.date = (s && s.date) || '';
      e.surveillance.cle = s ? s.cle : ''; ligne.surveillance = e.surveillance;
    }
    try {
      if (e.id) await q(sb.from('gastro_examens').update(ligne).eq('id', e.id));
      else { var r = await q(sb.from('gastro_examens').insert(ligne).select().single()); e.id = r && r.id; delete e.nouveau; D.examens.unshift(e); }
      D.examens.sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
      toast('Examen enregistré'); vueEndos($('gzCorps'));
    } catch (er) { toast('Non enregistré : ' + er.message, 'error'); }
  }
  // Images : réduites à 1600 px, vignette 300 px
  function chargerImage(f) { return new Promise(function (ok, ko) { var u = URL.createObjectURL(f), im = new Image(); im.onload = function () { URL.revokeObjectURL(u); ok(im); }; im.onerror = function () { URL.revokeObjectURL(u); ko(new Error('Image illisible')); }; im.src = u; }); }
  function reduire(im, maxi, qual) { var k = Math.min(1, maxi / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k); var x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', qual); }
  async function chargerImages(e) {
    var z = $('gzImages'); if (!z) return;
    D.images = [];
    if (e.id) { try { D.images = await q(sb.from('gastro_images').select('id, examen_id, legende, miniature').eq('examen_id', e.id)) || []; } catch (er) {} }
    if (D.ex !== e || !$('gzImages')) return;
    z.innerHTML = D.images.map(function (im) { return '<div class="gz-image" data-im="' + esc(im.id) + '"><img src="' + esc(im.miniature) + '" alt=""><div>' + esc(im.legende || '') + '</div></div>'; }).join('')
      + (e.id ? '<button class="gz-ajout" id="gzAjoutImage">＋ Ajouter des images<br><span class="gz-aide" style="font-weight:400">ou glisser / coller</span></button>' : '<div class="gz-aide">Enregistrez l\'examen pour ajouter des images.</div>');
    z.querySelectorAll('[data-im]').forEach(function (el) { el.onclick = function () { voirImage(el.dataset.im); }; });
    var aj = $('gzAjoutImage'); if (!aj) return;
    aj.onclick = function () { $('gzImageFichier').click(); };
    z.ondragover = function (ev) { ev.preventDefault(); }; z.ondrop = function (ev) { ev.preventDefault(); ajouterImages(e, [].slice.call((ev.dataTransfer && ev.dataTransfer.files) || [])); };
  }
  document.addEventListener('paste', function (ev) {
    if (!$('gzImages') || !D || !D.ex || !D.ex.id) return;
    var t = ev.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
    var f = [].slice.call((ev.clipboardData && ev.clipboardData.files) || []).filter(function (x) { return /^image\//.test(x.type); });
    if (f.length) { ev.preventDefault(); ajouterImages(D.ex, f); }
  });
  async function ajouterImages(e, fichiers) {
    fichiers = (fichiers || []).filter(function (f) { return /^image\//.test(f.type); }); if (!fichiers.length || !e.id) return;
    var leg = (await window.cabDemander('Légende des images (facultatif) :', '')) || '';
    for (var i = 0; i < fichiers.length; i++) {
      try { var im = await chargerImage(fichiers[i]); await q(sb.from('gastro_images').insert({ patient_id: D.p.id, examen_id: e.id, legende: leg, image: reduire(im, 1600, 0.86), miniature: reduire(im, 300, 0.7) })); }
      catch (er) { toast('Image non enregistrée : ' + er.message, 'error'); }
    }
    chargerImages(e); toast(fichiers.length > 1 ? fichiers.length + ' images ajoutées' : 'Image ajoutée');
  }
  async function voirImage(id) {
    var l; try { l = (await q(sb.from('gastro_images').select('*').eq('id', id)) || [])[0]; } catch (e) {}
    if (!l) return;
    var o = document.createElement('div');
    o.style.cssText = 'position:fixed;inset:0;z-index:2147483200;background:#eef2f7;display:flex;flex-direction:column';
    o.innerHTML = '<div style="display:flex;gap:10px;align-items:center;padding:10px 16px;background:#fff;border-bottom:1px solid #e2e8f0;font-size:13px"><b style="color:#0f4c5c">' + esc(l.legende || 'Image endoscopique') + '</b>'
      + '<button class="gz-btn danger petit" style="margin-left:auto" id="gzImSup">Supprimer</button><button class="gz-btn sec petit" id="gzImFermer">Fermer ✕</button></div>'
      + '<div style="flex:1;display:grid;place-items:center;overflow:auto;padding:12px"><img src="' + esc(l.image) + '" style="max-width:100%;max-height:100%"></div>';
    document.body.appendChild(o);
    $('gzImFermer').onclick = function () { o.remove(); };
    $('gzImSup').onclick = async function () { if (!confirm('Supprimer définitivement cette image ?')) return; try { await q(sb.from('gastro_images').delete().eq('id', id)); o.remove(); chargerImages(D.ex); } catch (e) { toast(e.message, 'error'); } };
  }

  // ── Impressions ──
  function entete() {
    var C = window.__CAB_TEXTE || function () { return ''; };
    return '<div class="ent"><div><div class="cab">' + esc(C('drNom')) + '</div><div>' + esc(C('specialite')) + '</div><div>' + esc(C('adresseVille')) + '</div><div>' + esc(C('tels')) + '</div></div>'
      + '<div style="text-align:right">' + esc(C('ordreLigne')) + '<br>' + esc(C('cnamLigne')) + '</div></div>';
  }
  var CSS_IMP = '@page{size:A4;margin:14mm}body{font-family:Arial,sans-serif;color:#111;font-size:12.5px;line-height:1.45}.ent{display:flex;justify-content:space-between;border-bottom:2px solid #0f4c5c;padding-bottom:10px;margin-bottom:16px}.cab{font-size:17px;font-weight:700;color:#0f4c5c}'
    + 'h1{font-size:18px;text-align:center;margin:10px 0 4px;letter-spacing:1.5px}.sous{text-align:center;color:#555;margin-bottom:14px}h2{font-size:13px;margin:14px 0 4px;color:#0f4c5c;text-transform:uppercase;letter-spacing:.6px}'
    + 'p{margin:3px 0;white-space:pre-wrap}table{width:100%;border-collapse:collapse;margin:6px 0}td,th{border:1px solid #bbb;padding:5px 8px;vertical-align:top;text-align:left}td.l{width:30%;background:#f3f6fa;font-weight:700}th{background:#f3f6fa}'
    + '.sig{display:flex;justify-content:space-between;margin-top:40px}.sig div{width:45%;border-top:1px solid #999;padding-top:6px;text-align:center;color:#444}.ar{direction:rtl;text-align:right;font-size:14px}.imgs img{width:31%;margin:1%;border:1px solid #ccc}';
  function imprimerHtml(titre, corps) {
    var doc = '<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>' + esc(titre) + '</title><style>' + CSS_IMP + '</style></head><body>' + corps + '</body></html>';
    window.__gzDernierDoc = doc;
    var f = document.createElement('iframe'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'; document.body.appendChild(f);
    f.contentDocument.open(); f.contentDocument.write(doc); f.contentDocument.close();
    setTimeout(function () { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { toast('Impression impossible : ' + e.message, 'error'); } setTimeout(function () { f.remove(); }, 2000); }, 400);
  }
  function lignePatient(p) { return '<p><b>Patient :</b> ' + esc(p.name) + (p.age ? ' — ' + esc(p.age) + ' ans' : '') + (p.sex ? ' — ' + (p.sex === 'F' ? 'Femme' : 'Homme') : '') + '</p>'; }
  function lignesClassifs(e) {
    var l = [];
    CLASSIFS.forEach(function (c) { var v = e.classifs[c[0]]; if (v && v !== '—' && v !== 'Non') l.push(c[1] + ' : ' + v); });
    if (e.classifs.pragueC || e.classifs.pragueM) l.push('Barrett : Prague C' + (e.classifs.pragueC || '?') + ' M' + (e.classifs.pragueM || '?'));
    return l;
  }
  async function imprimerCompteRendu(e) {
    var p = D.p, bt = bostonTotal(e), C = window.__CAB_TEXTE || function () { return ''; };
    var imgs = []; try { if (e.id) imgs = await q(sb.from('gastro_images').select('image, legende').eq('examen_id', e.id)) || []; } catch (er) {}
    var corps = entete() + '<h1>COMPTE RENDU D\'ENDOSCOPIE</h1><div class="sous">' + esc(NOM_TYPE[e.type]) + '</div>' + lignePatient(p)
      + '<table><tr><td class="l">Date</td><td>' + dFr(e.date) + (e.heure ? ' à ' + esc(e.heure) : '') + (e.lieu ? ' — ' + esc(e.lieu) : '') + '</td></tr>'
      + (e.indication ? '<tr><td class="l">Indication</td><td>' + esc(e.indication) + '</td></tr>' : '')
      + '<tr><td class="l">Sédation</td><td>' + esc(e.sedation || '') + (e.anesthesiste ? ' — ' + esc(e.anesthesiste) : '') + '</td></tr>'
      + (e.endoscope ? '<tr><td class="l">Endoscope</td><td>' + esc(e.endoscope) + '</td></tr>' : '')
      + (BAS[e.type] ? '<tr><td class="l">Préparation</td><td>' + esc(e.prepa_produit || '') + (bt != null ? ' — Boston ' + bt + '/9 (D' + e.boston.d + ' T' + e.boston.t + ' G' + e.boston.g + ')' : '') + '</td></tr>' : '')
      + (e.type === 'colo' ? '<tr><td class="l">Exploration</td><td>Cæcum ' + (e.caecum === 'oui' ? 'atteint' : e.caecum === 'non' ? 'non atteint' : '—') + (e.ileon === 'oui' ? ', iléon intubé' : '') + (e.retrait ? ' — temps de retrait ' + esc(e.retrait) + ' min' : '') + '</td></tr>' : '')
      + '</table><h2>Constatations</h2><p>' + esc(e.constatations || '') + '</p>'
      + (lignesClassifs(e).length ? '<h2>Classifications</h2><p>' + esc(lignesClassifs(e).join('\n')) + '</p>' : '')
      + (e.lesions.length ? '<h2>Lésions et gestes</h2><table><tr><th>Siège</th><th>Taille</th><th>Paris</th><th>Geste</th><th>Pot</th></tr>' + e.lesions.map(function (l) { return '<tr><td>' + esc(l.siege) + '</td><td>' + (l.taille ? esc(l.taille) + ' mm' : '') + '</td><td>' + esc(l.paris) + '</td><td>' + esc(l.geste) + '</td><td>' + esc(l.pot) + '</td></tr>'; }).join('') + '</table>' : '')
      + (e.biopsies.length ? '<h2>Biopsies</h2><p>' + esc(e.biopsies.map(function (b) { return 'Pot ' + b.pot + ' : ' + b.siege + (b.nb ? ' (' + b.nb + ')' : ''); }).join('\n')) + '</p>' : '')
      + (e.conclusion ? '<h2>Conclusion</h2><p>' + esc(e.conclusion) + '</p>' : '') + (e.conduite ? '<h2>Conduite à tenir</h2><p>' + esc(e.conduite) + '</p>' : '')
      + (imgs.length ? '<h2>Images</h2><div class="imgs">' + imgs.map(function (i) { return '<img src="' + i.image + '">'; }).join('') + '</div>' : '')
      + '<div class="sig"><div></div><div>' + esc(C('drNom')) + '</div></div>';
    imprimerHtml('Compte rendu d\'endoscopie', corps);
  }
  function imprimerLettre(e) {
    var p = D.p, C = window.__CAB_TEXTE || function () { return ''; }, s = e.type === 'colo' ? surveillanceColo(e) : null;
    var corps = entete() + '<p style="text-align:right">Le ' + dFr(aujourdhui()) + '</p><p><b>Cher Confrère,</b></p>'
      + '<p>J\'ai réalisé le ' + dFr(e.date) + ' chez votre patient(e) ' + esc(p.name) + (p.age ? ', ' + esc(p.age) + ' ans' : '') + ', une ' + esc((NOM_TYPE[e.type] || 'endoscopie').toLowerCase()) + (e.indication ? ' pour ' + esc(e.indication.toLowerCase()) : '') + '.</p>'
      + (e.conclusion ? '<p><b>Conclusion :</b> ' + esc(e.conclusion) + '</p>' : '<p>' + esc(e.constatations || '') + '</p>')
      + (e.anapath && e.anapath.texte ? '<p><b>Anatomopathologie :</b> ' + esc(e.anapath.texte) + '</p>' : nbPots(e) ? '<p>Les prélèvements sont en cours d\'analyse ; je vous communiquerai les résultats.</p>' : '')
      + (e.conduite ? '<p><b>Conduite à tenir :</b> ' + esc(e.conduite) + '</p>' : '')
      + (e.surveillance && e.surveillance.date ? '<p><b>Prochaine coloscopie :</b> ' + dFr(e.surveillance.date) + (s ? ' — ' + esc(s.texte) : '') + '</p>' : '')
      + '<p>Je vous remercie de votre confiance et vous prie de croire, cher Confrère, à mes sentiments confraternels.</p><div class="sig"><div></div><div>' + esc(C('drNom')) + '</div></div>';
    imprimerHtml('Courrier au médecin traitant', corps);
  }

  // ── Hépatologie ──
  function derniereBio() {
    var cs = (D.p.consultations || []).slice().reverse();
    for (var i = 0; i < cs.length; i++) { var b = cs[i].examChecks && cs[i].examChecks._bioGastro; if (b && Object.keys(b).length) return b; }
    return {};
  }
  function vueHepato(c) {
    var H = D.suivi.hepato, b = derniereBio(), v = H.calc || {};
    var val = function (k, d) { return v[k] != null && v[k] !== '' ? v[k] : (d == null ? '' : d); };
    var prochaineEcho = H.cirrhose && H.echo ? ajouterMois(H.echo, 6) : '';
    c.innerHTML = '<div class="gz-carte"><h3>Scores (valeurs du dernier bilan pré-remplies)</h3><div class="gz-grille">'
      + champ('Âge (ans)', inp('calc.age', val('age', D.p.age))) + champ('Bilirubine totale (µmol/L)', inp('calc.bili', val('bili', b.bili))) + champ('Albumine (g/L)', inp('calc.albu', val('albu', b.albu)))
      + champ('INR', inp('calc.inr', val('inr', b.inr))) + champ('Créatinine (µmol/L)', inp('calc.creat', val('creat', b.creat))) + champ('Sodium (mmol/L)', inp('calc.na', val('na', b.na)))
      + champ('ASAT (UI/L)', inp('calc.asat', val('asat', b.asat))) + champ('ALAT (UI/L)', inp('calc.alat', val('alat', b.alat))) + champ('Plaquettes (G/L)', inp('calc.plaq', val('plaq', b.plaq)))
      + champ('ASAT : limite supérieure de la normale', inp('calc.lsn', val('lsn', 40))) + champ('Ascite', sel('calc.ascite', val('ascite', '0'), [['0', 'Absente'], ['1', 'Minime / contrôlée'], ['2', 'Modérée à importante']]))
      + champ('Encéphalopathie', sel('calc.ence', val('ence', '0'), [['0', 'Absente'], ['1', 'Grade 1-2'], ['2', 'Grade 3-4']])) + '<label class="gz-ligne" style="font-size:13px"><input type="checkbox" data-k="calc.dialyse"' + (v.dialyse ? ' checked' : '') + '> Dialyse ≥ 2 fois / semaine</label>'
      + '</div><div id="gzScores"></div><div class="gz-ligne" style="margin-top:10px"><button class="gz-btn" data-a="noterScores">Noter ces scores au dossier</button></div>'
      + (H.scores.length ? '<table class="gz-table" style="margin-top:12px"><tr><th>Date</th><th>Child-Pugh</th><th>MELD</th><th>MELD-Na</th><th>FIB-4</th><th>APRI</th></tr>' + H.scores.slice().reverse().map(function (s) { return '<tr><td>' + dFr(s.date) + '</td><td>' + esc(s.child || '') + '</td><td>' + esc(s.meld == null ? '' : s.meld) + '</td><td>' + esc(s.meldna == null ? '' : s.meldna) + '</td><td>' + esc(s.fib4 || '') + '</td><td>' + esc(s.apri || '') + '</td></tr>'; }).join('') + '</table>' : '')
      + '</div>'
      + '<div class="gz-carte"><h3>Cirrhose et dépistage du carcinome hépatocellulaire</h3><div class="gz-grille"><label class="gz-ligne" style="font-size:13.5px"><input type="checkbox" data-k="cirrhose"' + (H.cirrhose ? ' checked' : '') + '> Patient cirrhotique</label>'
      + champ('Cause', inp('cause', H.cause, 'alcool, VHB, VHC, MASLD…')) + champ('Dernière échographie hépatique', inp('echo', H.echo, '', 'date')) + champ('Résultat', inp('echoRes', H.echoRes))
      + '</div>' + (prochaineEcho ? '<div class="gz-res">Prochaine échographie de dépistage : <b>' + dFr(prochaineEcho) + '</b> (tous les 6 mois chez le cirrhotique).</div>' : '') + '</div>'
      + '<div class="gz-carte"><h3>Élastométrie (FibroScan)</h3><div class="gz-ligne">' + inp('fsDate', aujourdhui(), '', 'date').replace('class="gz-in"', 'class="gz-in" style="width:160px"') + inp('fsKpa', '', 'kPa').replace('class="gz-in"', 'class="gz-in" style="width:100px"') + inp('fsCap', '', 'CAP dB/m (facultatif)').replace('class="gz-in"', 'class="gz-in" style="width:170px"') + '<button class="gz-btn sec" data-a="fs">＋ Ajouter</button></div>'
      + (H.fibroscan.length ? '<table class="gz-table" style="margin-top:10px"><tr><th>Date</th><th>Élasticité (kPa)</th><th>CAP (dB/m)</th></tr>' + H.fibroscan.slice().reverse().map(function (f) { return '<tr><td>' + dFr(f.date) + '</td><td>' + esc(f.kpa) + '</td><td>' + esc(f.cap || '') + '</td></tr>'; }).join('') + '</table>' : '') + '</div>'
      + '<div class="gz-carte"><h3>Hépatites virales</h3><div class="gz-grille">'
      + champ('VHB — Ag HBs', sel('vhb.ag', H.vhb.ag, ['', 'Négatif', 'Positif'])) + champ('VHB — Ag HBe', sel('vhb.age', H.vhb.age, ['', 'Négatif', 'Positif'])) + champ('VHB — ADN (UI/mL)', inp('vhb.adn', H.vhb.adn)) + champ('VHB — date', inp('vhb.date', H.vhb.date, '', 'date')) + champ('VHB — traitement', inp('vhb.ttt', H.vhb.ttt, 'molécule, début'))
      + champ('VHC — anticorps', sel('vhc.ac', H.vhc.ac, ['', 'Négatif', 'Positif'])) + champ('VHC — ARN', inp('vhc.arn', H.vhc.arn, 'UI/mL ou indétectable')) + champ('VHC — génotype', inp('vhc.geno', H.vhc.geno)) + champ('VHC — traitement', inp('vhc.ttt', H.vhc.ttt, 'molécules, durée'))
      + champ('VHC — guérison (RVS12)', sel('vhc.rvs', H.vhc.rvs, ['', 'Oui', 'Non', 'En cours'])) + '</div></div>'
      + '<div class="gz-ligne" style="justify-content:flex-end;margin-bottom:20px"><button class="gz-btn" data-a="sauverH">Enregistrer</button></div>';
    var calculer = function () {
      var x = {}; c.querySelectorAll('[data-k^="calc."]').forEach(function (el) { x[el.dataset.k.slice(5)] = el.type === 'checkbox' ? el.checked : el.value; });
      var n = { age: num(x.age), bili: num(x.bili), albu: num(x.albu), inr: num(x.inr), creat: num(x.creat), na: num(x.na), asat: num(x.asat), alat: num(x.alat), plaq: num(x.plaq), lsnAsat: num(x.lsn) || 40, ascite: x.ascite, ence: x.ence, dialyse: x.dialyse };
      // 1.5.19 : créatinine ou albumine dans la mauvaise unité → scores faux sans alerte ; on bloque et on explique
      var errU = [];
      if (n.creat != null && n.creat < 20) { errU.push('Créatinine ' + fr(n.creat, 2) + ' : trop basse pour des µmol/L (mg/L × 8,84 ; mg/dL × 88,4). MELD non calculé.'); n.creat = null; }
      if (n.albu != null && n.albu < 10) { errU.push('Albumine ' + fr(n.albu, 2) + ' : trop basse pour des g/L (g/dL × 10). Child-Pugh non calculé.'); n.albu = null; }
      if (n.bili != null && n.bili <= 0) { errU.push('Bilirubine nulle ou négative : vérifiez la saisie.'); n.bili = null; }
      var cp = childPugh(n), m = meld(n), f4 = fib4(n), ap = apri(n);
      var r = {
        child: cp ? cp.classe + ' (' + cp.points + ' pts)' : '', meld: m ? m.meld : null, meldna: m && m.meldna != null ? m.meldna : null,
        fib4: f4 != null ? fr(f4, 2) : '', apri: ap != null ? fr(ap, 2) : '',
      };
      var interpF4 = f4 == null ? '' : (n.age && (n.age < 35 || n.age > 65) ? ' (seuils validés entre 35 et 65 ans)' : f4 < 1.3 ? ' — fibrose avancée peu probable (< 1,30)' : f4 > 2.67 ? ' — fibrose avancée probable (> 2,67)' : ' — zone intermédiaire : élastométrie');
      $('gzScores').innerHTML = '<div class="gz-res">'
        + (errU.length ? '<div style="color:#b91c1c;font-weight:600;margin-bottom:6px">⚠ ' + errU.map(esc).join('<br>⚠ ') + '</div>' : '')
        + '<div style="font-size:12px;opacity:.8;margin-bottom:4px">Unités : bilirubine et créatinine en µmol/L (bilirubine mg/L × 1,71), albumine en g/L.</div>'
        + '<b>Child-Pugh :</b> ' + (cp ? 'classe ' + cp.classe + ' — ' + cp.points + ' points' : 'bilirubine, albumine et INR nécessaires') + '<br>'
        + '<b>MELD :</b> ' + (m ? m.meld + (m.meldna != null ? ' · <b>MELD-Na :</b> ' + m.meldna : '') : 'bilirubine, INR et créatinine nécessaires') + '<br>'
        + '<b>FIB-4 :</b> ' + (f4 != null ? fr(f4, 2) + interpF4 : 'âge, ASAT, ALAT et plaquettes nécessaires') + '<br>'
        + '<b>APRI :</b> ' + (ap != null ? fr(ap, 2) : 'ASAT et plaquettes nécessaires') + '</div>';
      return r;
    };
    c.querySelectorAll('[data-k^="calc."]').forEach(function (el) { el.addEventListener('input', calculer); el.addEventListener('change', calculer); });
    calculer();
    var lireH = function () {
      var o = {}; lireChamps(c, o);
      H.calc = o.calc; H.cirrhose = !!o.cirrhose; H.cause = o.cause; H.echo = o.echo; H.echoRes = o.echoRes; H.vhb = o.vhb; H.vhc = o.vhc;
    };
    c.querySelectorAll('[data-a]').forEach(function (b2) {
      b2.onclick = async function () {
        lireH();
        if (b2.dataset.a === 'noterScores') { var r = calculer(); r.date = aujourdhui(); H.scores.push(r); }
        if (b2.dataset.a === 'fs') {
          var kpa = c.querySelector('[data-k="fsKpa"]').value.trim(); if (!kpa) { toast('Indiquez l\'élasticité en kPa', 'error'); return; }
          H.fibroscan.push({ date: c.querySelector('[data-k="fsDate"]').value || aujourdhui(), kpa: kpa, cap: c.querySelector('[data-k="fsCap"]').value.trim() });
        }
        try { await sauverSuivi(); toast('Hépatologie enregistrée'); vueHepato(c); } catch (e) { toast(e.message, 'error'); }
      };
    });
  }

  // ── MICI ──
  function courbe(points, unite) {
    if (points.length < 2) return '';
    var W = 520, Hh = 130, P = 26, vals = points.map(function (p) { return num(p.val) || 0; }), max = Math.max.apply(null, vals) * 1.1 || 1;
    var x = function (i) { return P + i * (W - 2 * P) / (points.length - 1); }, y = function (v) { return Hh - P - v / max * (Hh - 2 * P); };
    return '<svg viewBox="0 0 ' + W + ' ' + Hh + '" style="width:100%;max-width:560px;background:#fff;border:1px solid #e2e8f0;border-radius:10px;margin-top:10px">'
      + '<polyline fill="none" stroke="#0f4c5c" stroke-width="2.5" points="' + vals.map(function (v, i) { return x(i) + ',' + y(v); }).join(' ') + '"/>'
      + vals.map(function (v, i) { return '<circle cx="' + x(i) + '" cy="' + y(v) + '" r="4" fill="#0f4c5c"/><text x="' + x(i) + '" y="' + (y(v) - 8) + '" font-size="11" text-anchor="middle" fill="#334155">' + esc(String(v)) + '</text><text x="' + x(i) + '" y="' + (Hh - 6) + '" font-size="10" text-anchor="middle" fill="#64748b">' + esc(dFr(points[i].date).slice(0, 5)) + '</text>'; }).join('')
      + '<text x="6" y="14" font-size="10" fill="#64748b">' + esc(unite) + '</text></svg>';
  }
  function vueMici(c) {
    var M = D.suivi.mici, pre = M.pre;
    var dernPerf = M.perfusions.length ? M.perfusions[M.perfusions.length - 1] : null;
    var prochaine = dernPerf && num(M.rythme) ? ajouterJours(dernPerf.date, num(M.rythme)) : '';
    var PRE = [['igra', 'Tuberculose latente : IGRA (Quantiféron) ou IDR'], ['radio', 'Radiographie thoracique'], ['vhb', 'Sérologies VHB (Ag HBs, Ac anti-HBc, Ac anti-HBs)'], ['vhc', 'Sérologie VHC'], ['vih', 'Sérologie VIH'], ['vzv', 'Sérologie VZV'], ['vaccins', 'Vaccinations à jour (vaccins vivants avant le traitement)'], ['grossesse', 'Contraception / projet de grossesse abordés']];
    c.innerHTML = '<div class="gz-carte"><h3>Maladie</h3><div class="gz-grille">' + champ('Diagnostic', sel('type', M.type, ['', 'Maladie de Crohn', 'Rectocolite hémorragique', 'Colite indéterminée'])) + champ('Localisation / extension', inp('loc', M.loc, 'Montréal : L, B / E…')) + champ('Date du diagnostic', inp('diag', M.diag, '', 'date')) + '</div></div>'
      + '<div class="gz-carte"><h3>Score d\'activité</h3><div class="gz-grille" id="gzHbi">'
      + '<div style="grid-column:1/-1;font-weight:700;color:#0f4c5c;font-size:13px">Maladie de Crohn — Harvey-Bradshaw</div>'
      + champ('Bien-être général', sel('h.bienetre', '0', [['0', 'Très bon'], ['1', 'Légèrement altéré'], ['2', 'Mauvais'], ['3', 'Très mauvais'], ['4', 'Terrible']]))
      + champ('Douleurs abdominales', sel('h.douleur', '0', [['0', 'Aucune'], ['1', 'Légères'], ['2', 'Modérées'], ['3', 'Sévères']])) + champ('Selles liquides / jour', inp('h.selles', '0'))
      + champ('Masse abdominale', sel('h.masse', '0', [['0', 'Aucune'], ['1', 'Douteuse'], ['2', 'Certaine'], ['3', 'Certaine et sensible']])) + champ('Complications (arthralgies, uvéite, érythème noueux, aphtes, pyoderma, fissure, fistule, abcès : 1 point chacune)', inp('h.compl', '0'))
      + '<div style="grid-column:1/-1;font-weight:700;color:#0f4c5c;font-size:13px;margin-top:6px">Rectocolite hémorragique — Mayo</div>'
      + champ('Fréquence des selles', sel('m.selles', '0', [['0', 'Normale'], ['1', '1-2 de plus que la normale'], ['2', '3-4 de plus'], ['3', '≥ 5 de plus']]))
      + champ('Saignement rectal', sel('m.sang', '0', [['0', 'Aucun'], ['1', 'Traces < la moitié du temps'], ['2', 'Sang évident la plupart du temps'], ['3', 'Sang seul']]))
      + champ('Appréciation globale du médecin', sel('m.global', '0', [['0', 'Normale'], ['1', 'Légère'], ['2', 'Modérée'], ['3', 'Sévère']]))
      + champ('Sous-score endoscopique', sel('m.endo', '', [['', 'Non fait'], ['0', '0 — normal'], ['1', '1 — érythème, vascularisation diminuée'], ['2', '2 — érosions, friabilité marquée'], ['3', '3 — ulcérations, saignement spontané']]))
      + '</div><div id="gzMiciRes"></div><div class="gz-ligne" style="margin-top:10px"><button class="gz-btn" data-a="noterHbi">Noter Harvey-Bradshaw</button><button class="gz-btn" data-a="noterMayo">Noter Mayo</button></div>'
      + (M.scores.length ? '<table class="gz-table" style="margin-top:10px"><tr><th>Date</th><th>Score</th><th>Résultat</th></tr>' + M.scores.slice().reverse().map(function (s) { return '<tr><td>' + dFr(s.date) + '</td><td>' + esc(s.nom) + '</td><td>' + esc(s.res) + '</td></tr>'; }).join('') + '</table>' : '') + '</div>'
      + '<div class="gz-carte"><h3>Calprotectine fécale</h3><div class="gz-ligne">' + inp('cpDate', aujourdhui(), '', 'date').replace('class="gz-in"', 'class="gz-in" style="width:160px"') + inp('cpVal', '', 'µg/g').replace('class="gz-in"', 'class="gz-in" style="width:110px"') + '<button class="gz-btn sec" data-a="cp">＋ Ajouter</button></div>'
      + courbe(M.calpro, 'µg/g') + '</div>'
      + '<div class="gz-carte"><h3>Bilan avant biothérapie / immunosuppresseur</h3><div class="gz-grille">' + PRE.map(function (x) { return '<label class="gz-ligne" style="font-size:13.5px"><input type="checkbox" data-k="pre.' + x[0] + '"' + (pre[x[0]] ? ' checked' : '') + '> ' + x[1] + '</label>'; }).join('') + '</div></div>'
      + '<div class="gz-carte"><h3>Traitement de fond et perfusions / injections</h3><div class="gz-grille">' + champ('Molécule', inp('molecule', M.molecule, 'infliximab, adalimumab, védolizumab, ustékinumab…')) + champ('Posologie', inp('poso', M.poso)) + champ('Intervalle entre administrations (jours)', inp('rythme', M.rythme, 'ex. 56')) + '</div>'
      + '<div class="gz-ligne" style="margin-top:10px">' + inp('pfDate', aujourdhui(), '', 'date').replace('class="gz-in"', 'class="gz-in" style="width:160px"') + inp('pfDose', '', 'dose / remarque').replace('class="gz-in"', 'class="gz-in" style="width:220px"') + '<button class="gz-btn sec" data-a="pf">＋ Administration faite</button></div>'
      + (prochaine ? '<div class="gz-res">Prochaine administration : <b>' + dFr(prochaine) + '</b></div>' : '')
      + (M.perfusions.length ? '<table class="gz-table" style="margin-top:10px"><tr><th>Date</th><th>Dose / remarque</th></tr>' + M.perfusions.slice().reverse().map(function (x) { return '<tr><td>' + dFr(x.date) + '</td><td>' + esc(x.dose || '') + '</td></tr>'; }).join('') + '</table>' : '') + '</div>'
      + '<div class="gz-ligne" style="justify-content:flex-end;margin-bottom:20px"><button class="gz-btn" data-a="sauverM">Enregistrer</button></div>';
    var calc = function () {
      var g = function (k) { var el = c.querySelector('[data-k="' + k + '"]'); return el ? el.value : ''; };
      var h = hbi({ bienetre: g('h.bienetre'), douleur: g('h.douleur'), selles: num(g('h.selles')) || 0, masse: g('h.masse'), compl: num(g('h.compl')) || 0 });
      var m = mayo({ selles: g('m.selles'), sang: g('m.sang'), global: g('m.global'), endo: g('m.endo') });
      $('gzMiciRes').innerHTML = '<div class="gz-res"><b>Harvey-Bradshaw :</b> ' + h.score + ' — ' + h.activite + ' (< 5 rémission, 5-7 légère, 8-16 modérée, > 16 sévère)<br><b>Mayo partiel :</b> ' + m.partiel + ' / 9' + (m.complet != null ? ' · <b>Mayo complet :</b> ' + m.complet + ' / 12' : '') + '</div>';
      return { h: h, m: m };
    };
    c.querySelectorAll('[data-k^="h."], [data-k^="m."]').forEach(function (el) { el.addEventListener('input', calc); el.addEventListener('change', calc); });
    calc();
    var lireM = function () {
      var o = {}; c.querySelectorAll('[data-k]').forEach(function (el) { if (/^(h|m)\./.test(el.dataset.k)) return; });
      lireChamps(c, o);
      M.type = o.type; M.loc = o.loc; M.diag = o.diag; M.pre = o.pre || {}; M.molecule = o.molecule; M.poso = o.poso; M.rythme = o.rythme;
      return o;
    };
    c.querySelectorAll('[data-a]').forEach(function (b2) {
      b2.onclick = async function () {
        var o = lireM(), a = b2.dataset.a, r = calc();
        if (a === 'noterHbi') M.scores.push({ date: aujourdhui(), nom: 'Harvey-Bradshaw', res: r.h.score + ' — ' + r.h.activite });
        if (a === 'noterMayo') M.scores.push({ date: aujourdhui(), nom: 'Mayo', res: 'partiel ' + r.m.partiel + '/9' + (r.m.complet != null ? ', complet ' + r.m.complet + '/12' : '') });
        if (a === 'cp') { if (!String(o.cpVal || '').trim()) { toast('Indiquez la valeur', 'error'); return; } M.calpro.push({ date: o.cpDate || aujourdhui(), val: String(o.cpVal).trim() }); M.calpro.sort(function (x, y) { return String(x.date).localeCompare(y.date); }); }
        if (a === 'pf') { M.perfusions.push({ date: o.pfDate || aujourdhui(), dose: o.pfDose || '' }); M.perfusions.sort(function (x, y) { return String(x.date).localeCompare(y.date); }); }
        try { await sauverSuivi(); toast('MICI enregistrée'); vueMici(c); } catch (e) { toast(e.message, 'error'); }
      };
    });
  }

  // ── Helicobacter pylori ──
  // Contrôle de l'éradication au moins 4 semaines après la fin des antibiotiques et 2 semaines après l'arrêt des IPP (Maastricht VI).
  function dateControleHp(cure) {
    if (!cure.debut || !num(cure.duree)) return '';
    var fin = ajouterJours(cure.debut, num(cure.duree) - 1), d = ajouterJours(fin, 28);
    if (cure.finIpp) { var d2 = ajouterJours(cure.finIpp, 14); if (d2 > d) d = d2; }
    return d;
  }
  function vueHp(c) {
    var P = D.suivi.hp;
    c.innerHTML = '<div class="gz-carte"><h3>Nouveau traitement d\'éradication</h3><div class="gz-grille">' + champ('Début', inp('debut', aujourdhui(), '', 'date')) + champ('Durée (jours)', inp('duree', '14'))
      + champ('Schéma', inp('schema', '', 'ex. quadrithérapie bismuthée, concomitante…')) + champ('Arrêt prévu des IPP', inp('finIpp', '', '', 'date')) + '</div>'
      + '<div class="gz-ligne" style="margin-top:10px"><button class="gz-btn" data-a="ajout">Enregistrer le traitement</button><span class="gz-aide">Contrôle proposé ≥ 4 semaines après la fin des antibiotiques et ≥ 2 semaines après l\'arrêt des IPP (Maastricht VI).</span></div></div>'
      + '<div class="gz-carte"><h3>Traitements et contrôles</h3>' + (P.cures.length ? '<table class="gz-table"><tr><th>Début</th><th>Durée</th><th>Schéma</th><th>Contrôle à partir du</th><th>Test</th><th>Résultat</th><th></th></tr>'
        + P.cures.map(function (x, i) { return '<tr><td>' + dFr(x.debut) + '</td><td>' + esc(x.duree) + ' j</td><td>' + esc(x.schema || '') + '</td><td><b>' + dFr(dateControleHp(x)) + '</b></td><td>' + sel('cures.' + i + '.test', x.test, ['', 'Test respiratoire à l\'urée', 'Antigène fécal', 'Biopsies']) + '</td><td>' + sel('cures.' + i + '.res', x.res, ['', 'Éradication obtenue', 'Échec']) + '</td><td><button class="gz-btn sec petit" data-sauv="' + i + '">OK</button></td></tr>'; }).join('') + '</table>' : '<div class="gz-aide">Aucun traitement noté.</div>') + '</div>';
    c.querySelectorAll('[data-sauv]').forEach(function (b2) {
      b2.onclick = async function () {
        var i = +b2.dataset.sauv; P.cures[i].test = c.querySelector('[data-k="cures.' + i + '.test"]').value; P.cures[i].res = c.querySelector('[data-k="cures.' + i + '.res"]').value;
        try { await sauverSuivi(); toast('Résultat enregistré'); vueHp(c); } catch (e) { toast(e.message, 'error'); }
      };
    });
    c.querySelector('[data-a="ajout"]').onclick = async function () {
      var g = function (k) { return c.querySelector('[data-k="' + k + '"]').value; };
      if (!g('debut') || !num(g('duree'))) { toast('Début et durée nécessaires', 'error'); return; }
      P.cures.push({ debut: g('debut'), duree: g('duree'), schema: g('schema'), finIpp: g('finIpp'), test: '', res: '' });
      try { await sauverSuivi(); toast('Traitement enregistré'); vueHp(c); } catch (e) { toast(e.message, 'error'); }
    };
  }

  // ── Préparation et consentement (français et arabe) ──
  var DOCS = {
    prepaColo: { titre: 'Préparation à la coloscopie', ar: 'التحضير لتنظير القولون',
      fr: 'Votre coloscopie est prévue le [date] à [heure] à [lieu].\n\n3 jours avant : régime sans résidus (pas de fruits, légumes, crudités, céréales complètes, graines). Vous pouvez manger : riz, pâtes, pain blanc, viande, poisson, œufs, fromage.\nLa veille : petit-déjeuner et déjeuner sans résidus, puis uniquement des liquides clairs (eau, thé, café sans lait, jus sans pulpe, bouillon).\n\nPréparation : [produit]. Suivez exactement la notice et les horaires donnés par le médecin : une partie la veille au soir, une partie le matin de l\'examen.\nTerminez la préparation au moins 2 heures avant l\'examen, puis restez à jeun (ni boire, ni manger, ni fumer).\n\nSignalez au médecin avant l\'examen : traitement anticoagulant ou antiagrégant, diabète, fer (à arrêter [ ] jours avant), allergies, grossesse.\nVenez accompagné(e) : après une sédation, vous ne devez pas conduire le jour de l\'examen.',
      arTexte: 'موعد تنظير القولون يوم [التاريخ] على الساعة [الساعة] في [المكان].\n\nقبل 3 أيام: نظام غذائي بدون ألياف (لا فواكه ولا خضر ولا حبوب كاملة ولا بذور). يمكنك أكل: الأرز، المعجنات، الخبز الأبيض، اللحم، السمك، البيض، الجبن.\nفي اليوم السابق: فطور وغداء بدون ألياف، ثم سوائل صافية فقط (ماء، شاي، قهوة بدون حليب، عصير بدون لب، مرق).\n\nالتحضير: [الدواء]. اتبع بدقة النشرة والمواعيد التي حددها الطبيب: جزء في مساء اليوم السابق وجزء صباح يوم الفحص.\nأنهِ التحضير قبل الفحص بساعتين على الأقل، ثم ابقَ صائماً (لا أكل ولا شرب ولا تدخين).\n\nأعلم الطبيب قبل الفحص إذا كنت تتناول دواءً مميعاً للدم، أو إذا كنت مصاباً بالسكري، أو تتناول الحديد، أو لديك حساسية، أو في حالة حمل.\nتعال مع مرافق: بعد التخدير لا يجوز لك السياقة يوم الفحص.' },
    prepaFogd: { titre: 'Préparation à la fibroscopie gastrique (FOGD)', ar: 'التحضير لتنظير المعدة',
      fr: 'Votre fibroscopie est prévue le [date] à [heure] à [lieu].\n\nRestez à jeun : ne mangez pas pendant les 6 heures qui précèdent l\'examen. Les liquides clairs (eau) sont permis jusqu\'à 2 heures avant. Ne fumez pas.\nPrenez vos médicaments habituels avec un peu d\'eau sauf avis contraire du médecin.\nSignalez au médecin : traitement anticoagulant ou antiagrégant, diabète, allergies, grossesse.\nSi une sédation est prévue, venez accompagné(e) et ne conduisez pas le jour de l\'examen.',
      arTexte: 'موعد تنظير المعدة يوم [التاريخ] على الساعة [الساعة] في [المكان].\n\nابقَ صائماً: لا تأكل خلال 6 ساعات قبل الفحص. يُسمح بالسوائل الصافية (الماء) حتى ساعتين قبل الفحص. لا تدخن.\nتناول أدويتك المعتادة مع قليل من الماء ما لم يطلب الطبيب غير ذلك.\nأعلم الطبيب إذا كنت تتناول دواءً مميعاً للدم، أو إذا كنت مصاباً بالسكري، أو لديك حساسية، أو في حالة حمل.\nإذا كان التخدير مبرمجاً، تعال مع مرافق ولا تقد السيارة يوم الفحص.' },
    consentement: { titre: 'Information et consentement à l\'endoscopie digestive', ar: 'الموافقة المستنيرة على التنظير الهضمي',
      fr: 'Examen prévu : [examen].\n\nJ\'ai été informé(e) par le Dr [nom] du but de l\'examen, de son déroulement, de la sédation éventuelle et des gestes qui peuvent être réalisés pendant l\'examen (biopsies, ablation de polypes, dilatation, hémostase).\nJ\'ai été informé(e) des complications possibles, rares, notamment la perforation, l\'hémorragie, les complications liées à la sédation et, après une ablation de polype, un saignement retardé ; elles peuvent nécessiter une hospitalisation, voire une intervention.\nJ\'ai pu poser mes questions et j\'ai reçu des réponses claires.\n\nJ\'accepte la réalisation de cet examen et des gestes nécessaires.',
      arTexte: 'الفحص المبرمج: [الفحص].\n\nأقرّ بأن الطبيب [الاسم] أعلمني بالهدف من الفحص وطريقة إجرائه والتخدير المحتمل والإجراءات التي قد تُجرى أثناءه (أخذ خزعات، إزالة اللحميات، توسيع، إيقاف نزيف).\nوأعلمني بالمضاعفات الممكنة وهي نادرة، ومنها ثقب الجهاز الهضمي والنزيف والمضاعفات المرتبطة بالتخدير، والنزيف المتأخر بعد إزالة اللحميات، وقد تتطلب الإقامة في المستشفى أو تدخلاً جراحياً.\nتمكنت من طرح أسئلتي وتلقيت أجوبة واضحة.\n\nأوافق على إجراء هذا الفحص والإجراءات اللازمة.' },
  };
  function vueDocs(c) {
    var p = D.p, prog = D.examens.filter(function (e) { return e.statut !== 'fait'; })[0];
    var rempl = function (t, ar) {
      var C = window.__CAB_TEXTE || function () { return ''; };
      var date = prog ? dFr(prog.date) : '', heure = prog ? (prog.heure || '') : '', lieu = prog ? (prog.lieu || '') : '', ex = prog ? (NOM_TYPE[prog.type] || '') : '';
      return t.replace(ar ? '[التاريخ]' : '[date]', date || (ar ? '[التاريخ]' : '[date]')).replace(ar ? '[الساعة]' : '[heure]', heure || (ar ? '[الساعة]' : '[heure]'))
        .replace(ar ? '[المكان]' : '[lieu]', lieu || (ar ? '[المكان]' : '[lieu]')).replace('[examen]', ex || '[examen]').replace(ar ? '[الفحص]' : '[examen]', ex || (ar ? '[الفحص]' : '[examen]'))
        .replace(ar ? '[الاسم]' : '[nom]', C('drNom') || (ar ? '[الاسم]' : '[nom]')).replace('[produit]', (prog && prog.prepa_produit) || '[produit]');
    };
    c.innerHTML = '<div class="gz-carte"><h3>Document à imprimer</h3><div class="gz-ligne">' + sel('doc', 'prepaColo', [['prepaColo', 'Préparation à la coloscopie'], ['prepaFogd', 'Préparation à la FOGD'], ['consentement', 'Consentement à l\'endoscopie']])
      + '<span class="gz-aide">' + (prog ? 'Rempli avec l\'examen programmé le ' + dFr(prog.date) + '.' : 'Aucun examen programmé : complétez les crochets avant d\'imprimer.') + '</span></div>'
      + '<div class="gz-grille" style="margin-top:12px">' + champ('Texte en français (modifiable)', txt('fr', '', 12), true) + champ('النص بالعربية (قابل للتعديل)', '<textarea class="gz-in" data-k="ar" rows="12" dir="rtl" style="font-size:14px"></textarea>', true) + '</div>'
      + '<div class="gz-ligne" style="justify-content:flex-end;margin-top:10px"><button class="gz-btn" data-a="imp">🖨 Imprimer (français et arabe)</button></div>'
      + '<div class="gz-aide" style="margin-top:6px">Textes types à adapter à votre pratique et au produit de préparation (suivre sa notice). Les modifications servent à cette impression.</div></div>';
    var choisir = function () { var d = DOCS[c.querySelector('[data-k="doc"]').value]; c.querySelector('[data-k="fr"]').value = rempl(d.fr); c.querySelector('[data-k="ar"]').value = rempl(d.arTexte, true); };
    c.querySelector('[data-k="doc"]').onchange = choisir; choisir();
    c.querySelector('[data-a="imp"]').onclick = function () {
      var d = DOCS[c.querySelector('[data-k="doc"]').value], cons = d === DOCS.consentement;
      imprimerHtml(d.titre, entete() + '<h1>' + esc(d.titre.toUpperCase()) + '</h1><div class="sous ar">' + esc(d.ar) + '</div>' + lignePatient(p)
        + '<p>' + esc(c.querySelector('[data-k="fr"]').value) + '</p><hr style="margin:16px 0;border:0;border-top:1px solid #ccc"><p class="ar">' + esc(c.querySelector('[data-k="ar"]').value) + '</p>'
        + (cons ? '<div class="sig"><div>Signature du patient — إمضاء المريض<br><br>Date : ' + dFr(aujourdhui()) + '</div><div>Signature du médecin — إمضاء الطبيب</div></div>' : ''));
    };
  }

  // ═════════════ Salle d'endoscopie ═════════════
  async function ouvrirSalle(onglet) {
    var o = overlay('🔬 Salle d\'endoscopie', 'Programme, anatomopathologie, rappels et qualité',
      [['programme', 'Programme'], ['anapath', 'Anapath attendues'], ['rappels', 'Rappels'], ['qualite', 'Qualité'], ['tarifs', 'Tarifs']], onglet || 'programme');
    $('gzCorps').innerHTML = '<div class="gz-aide">Chargement…</div>';
    try {
      var r = await Promise.all([q(sb.from('gastro_examens').select('*').order('date')), q(sb.from('gastro_suivi').select('*')), chargerTarifs()]);
      S = { examens: (r[0] || []).map(normExamen), suivis: r[1] || [], onglet: onglet || 'programme', mois: 12 };
    } catch (e) { $('gzCorps').innerHTML = '<div class="gz-alerte">' + esc(e.message) + '</div>'; return; }
    onglets(o, function (k) { S.onglet = k; rendreSalle(); });
    rendreSalle();
  }
  function nomPatient(id) { var p = patientParId(id); return p ? p.name : 'Patient supprimé'; }
  function telPatient(id) { var p = patientParId(id); return p && p.phone ? p.phone : ''; }
  function ouvrirPatient(id, onglet, exId) {
    var idx = patientsListe().findIndex(function (p) { return String(p.id) === String(id); }); if (idx < 0) return;
    fermer(); try { ouvrirConsultation(idx); } catch (e) {}
    setTimeout(function () { ouvrirDossier(onglet || 'endos', exId); }, 600);
  }
  function rendreSalle() {
    var c = $('gzCorps'); if (!c || !S) return;
    var auj = aujourdhui();
    if (S.onglet === 'programme') {
      var prog = S.examens.filter(function (e) { return e.statut !== 'fait'; }).sort(function (a, b) { return (a.date + (a.heure || '')).localeCompare(b.date + (b.heure || '')); });
      var jours = {}; prog.forEach(function (e) { (jours[e.date] = jours[e.date] || []).push(e); });
      c.innerHTML = (prog.length ? Object.keys(jours).map(function (j) {
        return '<div class="gz-carte"><div class="gz-ligne" style="justify-content:space-between"><h3 style="margin:0">' + dFr(j) + (j === auj ? ' — aujourd\'hui' : j < auj ? ' — en retard' : '') + '</h3><button class="gz-btn sec petit" data-imp="' + j + '">🖨 Programme du jour</button></div>'
          + '<table class="gz-table" style="margin-top:8px"><tr><th>Heure</th><th>Patient</th><th>Examen</th><th>Lieu</th><th>Sédation</th><th>Check-list</th></tr>' + jours[j].map(function (e) {
            var ck = e.check || {}, n = ['jeun', 'prepa', 'anticoag', 'consentement'].filter(function (k) { return ck[k]; }).length;
            return '<tr style="cursor:pointer" data-pat="' + esc(e.patient_id) + '" data-ex="' + esc(e.id) + '"><td>' + esc(e.heure || '') + '</td><td><b>' + esc(nomPatient(e.patient_id)) + '</b></td><td>' + esc(COURT_TYPE[e.type]) + '</td><td>' + esc(e.lieu || '') + '</td><td>' + esc(e.sedation || '') + '</td><td><span class="gz-badge ' + (n === 4 ? 'vert' : 'orange') + '">' + n + '/4</span></td></tr>';
          }).join('') + '</table></div>';
      }).join('') : '<div class="gz-carte gz-aide">Aucun examen programmé. Programmez-les depuis le dossier gastro du patient (statut « Programmé »).</div>');
      c.querySelectorAll('[data-imp]').forEach(function (b) { b.onclick = function () { imprimerProgramme(b.dataset.imp, jours[b.dataset.imp]); }; });
    } else if (S.onglet === 'anapath') {
      var att = S.examens.filter(function (e) { return statutAnapath(e) === 'attendu'; }).sort(function (a, b) { return a.date.localeCompare(b.date); });
      c.innerHTML = '<div class="gz-carte"><h3>Résultats d\'anatomopathologie attendus (' + att.length + ')</h3>' + (att.length ? '<table class="gz-table"><tr><th>Examen du</th><th>Patient</th><th>Examen</th><th>Prélèvements</th><th>Délai</th></tr>' + att.map(function (e) {
        var j = ecartJours(e.date, auj);
        return '<tr style="cursor:pointer" data-pat="' + esc(e.patient_id) + '" data-ex="' + esc(e.id) + '"><td>' + dFr(e.date) + '</td><td><b>' + esc(nomPatient(e.patient_id)) + '</b></td><td>' + esc(COURT_TYPE[e.type]) + '</td><td>' + nbPots(e) + '</td><td><span class="gz-badge ' + (j > 21 ? 'rouge' : 'orange') + '">J' + j + (j > 21 ? ' — à relancer' : '') + '</span></td></tr>';
      }).join('') + '</table><div class="gz-aide" style="margin-top:8px">Cliquez sur une ligne pour saisir le résultat. En rouge : plus de 3 semaines.</div>' : '<div class="gz-aide">Aucun résultat en attente.</div>') + '</div>';
    } else if (S.onglet === 'rappels') {
      var R = [];
      var vus = {};
      S.examens.slice().sort(function (a, b) { return b.date.localeCompare(a.date); }).forEach(function (e) {
        if (e.type !== 'colo' || e.statut !== 'fait' || vus[e.patient_id]) return; vus[e.patient_id] = 1;
        if (e.surveillance && e.surveillance.date) R.push({ date: e.surveillance.date, pid: e.patient_id, quoi: 'Coloscopie de surveillance', ex: e.id, onglet: 'endos' });
      });
      S.suivis.forEach(function (s0) {
        var s = normSuivi(s0, { id: s0.patient_id });
        if (s.hepato.cirrhose && s.hepato.echo) R.push({ date: ajouterMois(s.hepato.echo, 6), pid: s.patient_id, quoi: 'Échographie de dépistage du CHC', onglet: 'hepato' });
        s.hp.cures.forEach(function (x) { if (!x.res) R.push({ date: dateControleHp(x), pid: s.patient_id, quoi: 'Contrôle de l\'éradication de H. pylori', onglet: 'hp' }); });
        var pf = s.mici.perfusions; if (pf.length && num(s.mici.rythme)) R.push({ date: ajouterJours(pf[pf.length - 1].date, num(s.mici.rythme)), pid: s.patient_id, quoi: 'Biothérapie : ' + (s.mici.molecule || 'administration'), onglet: 'mici' });
      });
      R = R.filter(function (r) { return r.date; }).sort(function (a, b) { return a.date.localeCompare(b.date); });
      var horizon = ajouterJours(auj, 90);
      var proches = R.filter(function (r) { return r.date <= horizon; });
      c.innerHTML = '<div class="gz-carte"><h3>À faire dans les 3 mois (' + proches.length + ')</h3>' + (proches.length ? '<table class="gz-table"><tr><th>Date</th><th>Patient</th><th>Téléphone</th><th>Rappel</th></tr>' + proches.map(function (r) {
        return '<tr style="cursor:pointer" data-pat="' + esc(r.pid) + '" data-onglet="' + r.onglet + '"' + (r.ex ? ' data-ex="' + esc(r.ex) + '"' : '') + '><td><span class="gz-badge ' + (r.date < auj ? 'rouge' : 'bleu') + '">' + dFr(r.date) + '</span></td><td><b>' + esc(nomPatient(r.pid)) + '</b></td><td>' + esc(telPatient(r.pid)) + '</td><td>' + esc(r.quoi) + '</td></tr>';
      }).join('') + '</table>' : '<div class="gz-aide">Rien dans les 3 prochains mois.</div>') + '</div>'
        + (R.length > proches.length ? '<div class="gz-carte"><h3>Plus tard (' + (R.length - proches.length) + ')</h3><table class="gz-table">' + R.filter(function (r) { return r.date > horizon; }).map(function (r) { return '<tr><td>' + dFr(r.date) + '</td><td>' + esc(nomPatient(r.pid)) + '</td><td>' + esc(r.quoi) + '</td></tr>'; }).join('') + '</table></div>' : '');
    } else if (S.onglet === 'qualite') {
      var debut = ajouterMois(auj, -S.mois);
      var colos = S.examens.filter(function (e) { return e.type === 'colo' && e.statut === 'fait' && e.date >= debut; });
      var avecCaecum = colos.filter(function (e) { return e.caecum; }), caecum = avecCaecum.filter(function (e) { return e.caecum === 'oui'; });
      var avecBoston = colos.filter(function (e) { return bostonTotal(e) != null; }), bostonBons = avecBoston.filter(bostonOk);
      var retraits = colos.map(function (e) { return num(e.retrait); }).filter(function (x) { return x; });
      var avecHisto = colos.filter(function (e) { return e.lesions.some(function (l) { return l.histo; }) || !e.lesions.length; });
      var adr = avecHisto.filter(function (e) { return e.lesions.some(function (l) { return /^adenome/.test(l.histo) || l.histo === 'tsa' || l.histo === 'adk'; }); });
      var pct = function (a, b) { return b ? Math.round(a / b * 100) + ' %' : '—'; };
      c.innerHTML = '<div class="gz-ligne" style="margin-bottom:12px">Période : ' + sel('mois', String(S.mois), [['3', '3 derniers mois'], ['6', '6 derniers mois'], ['12', '12 derniers mois'], ['24', '24 derniers mois']]) + '<span class="gz-aide">' + colos.length + ' coloscopie(s) réalisée(s)</span></div>'
        + '<div class="gz-kpi"><div><b>' + pct(adr.length, avecHisto.length) + '</b><span>Taux de détection des adénomes (coloscopies avec ≥ 1 adénome, histologie connue : ' + avecHisto.length + ')</span></div>'
        + '<div><b>' + pct(caecum.length, avecCaecum.length) + '</b><span>Taux d\'intubation cæcale (' + avecCaecum.length + ' renseignées)</span></div>'
        + '<div><b>' + (retraits.length ? fr(retraits.reduce(function (s, x) { return s + x; }, 0) / retraits.length, 1) + ' min' : '—') + '</b><span>Temps de retrait moyen (' + retraits.length + ' renseignés)</span></div>'
        + '<div><b>' + pct(bostonBons.length, avecBoston.length) + '</b><span>Préparations adéquates (Boston ≥ 6, chaque segment ≥ 2)</span></div></div>'
        + '<div class="gz-aide" style="margin-top:12px">Repères ESGE (indicateurs de qualité de la coloscopie) : intubation cæcale ≥ 90 %, détection des adénomes ≥ 25 % (à interpréter sur les coloscopies de dépistage ou de diagnostic chez l\'adulte de 50 ans et plus), temps de retrait ≥ 6 min, préparation adéquate ≥ 90 %.</div>';
      c.querySelector('[data-k="mois"]').onchange = function () { S.mois = +this.value; rendreSalle(); };
    } else if (S.onglet === 'tarifs') {
      c.innerHTML = '<div class="gz-carte"><h3>Motifs et tarifs (proposés dans la fiche de consultation)</h3><table class="gz-table"><tr><th>Acte</th><th style="width:140px">Tarif</th><th style="width:40px"></th></tr>'
        + tarifs.map(function (t, i) { return '<tr><td>' + inp('t.' + i + '.libelle', t.libelle) + '</td><td>' + inp('t.' + i + '.prix', t.prix, 'montant') + '</td><td><button class="gz-btn danger petit" data-sup="' + i + '">✕</button></td></tr>'; }).join('')
        + '</table><div class="gz-ligne" style="margin-top:10px"><button class="gz-btn sec" data-a="ajout">＋ Acte</button><button class="gz-btn" data-a="sauver">Enregistrer</button></div></div>';
      var lireT = function () { c.querySelectorAll('[data-k^="t."]').forEach(function (el) { var k = el.dataset.k.split('.'); tarifs[+k[1]][k[2]] = el.value; }); };
      c.querySelectorAll('[data-sup]').forEach(function (b) { b.onclick = async function () { lireT(); var t = tarifs.splice(+b.dataset.sup, 1)[0]; if (t && t.id) { try { await q(sb.from('gastro_tarifs').delete().eq('id', t.id)); } catch (e) {} } rendreSalle(); }; });
      c.querySelector('[data-a="ajout"]').onclick = function () { lireT(); tarifs.push({ libelle: '', prix: '', ordre: tarifs.length }); rendreSalle(); };
      c.querySelector('[data-a="sauver"]').onclick = async function () {
        lireT();
        try {
          for (var i = 0; i < tarifs.length; i++) {
            var t = tarifs[i]; if (!String(t.libelle || '').trim()) continue; var l = { libelle: t.libelle.trim(), prix: t.prix, ordre: i };
            if (t.id) await q(sb.from('gastro_tarifs').update(l).eq('id', t.id)); else { var r = await q(sb.from('gastro_tarifs').insert(l).select().single()); t.id = r && r.id; }
          }
          motifsPrets = false; toast('Tarifs enregistrés');
        } catch (e) { toast(e.message, 'error'); }
      };
    }
    c.querySelectorAll('[data-pat]').forEach(function (tr) { tr.onclick = function () { ouvrirPatient(tr.dataset.pat, tr.dataset.onglet, tr.dataset.ex); }; });
  }
  function imprimerProgramme(j, l) {
    imprimerHtml('Programme d\'endoscopie', entete() + '<h1>PROGRAMME D\'ENDOSCOPIE</h1><div class="sous">' + dFr(j) + '</div><table><tr><th>Heure</th><th>Patient</th><th>Âge</th><th>Examen</th><th>Lieu</th><th>Sédation</th><th>Indication</th></tr>'
      + l.map(function (e) { var p = patientParId(e.patient_id) || {}; return '<tr><td>' + esc(e.heure || '') + '</td><td>' + esc(p.name || '') + '</td><td>' + esc(p.age || '') + '</td><td>' + esc(COURT_TYPE[e.type]) + '</td><td>' + esc(e.lieu || '') + '</td><td>' + esc(e.sedation || '') + '</td><td>' + esc(e.indication || '') + '</td></tr>'; }).join('') + '</table>');
  }

  // ═════════════ Fiche de consultation ═════════════
  var BIO = [
    ['asat', 'ASAT', 'UI/L'], ['alat', 'ALAT', 'UI/L'], ['ggt', 'GGT', 'UI/L'], ['pal', 'PAL', 'UI/L'], ['bili', 'Bilirubine', 'µmol/L'],
    ['albu', 'Albumine', 'g/L'], ['inr', 'INR', ''], ['plaq', 'Plaquettes', 'G/L'], ['hb', 'Hémoglobine', 'g/dL'], ['creat', 'Créatinine', 'µmol/L'], ['na', 'Sodium', 'mmol/L'],
  ];
  function ajouterBio() {
    if ($('gzBio')) return true;
    var grille = document.querySelector('.consult-vitals'); if (!grille) return false;
    grille.insertAdjacentHTML('afterend', '<div id="gzBio" style="margin:10px 0 4px;background:#f0fdfa;border:1px solid #99f6e4;border-radius:14px;padding:10px 12px">'
      + '<div style="font-size:12px;font-weight:700;color:#0f4c5c;text-transform:uppercase;letter-spacing:.8px;margin-bottom:8px">Bilan hépatique et biologie</div>'
      + '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:8px">' + BIO.map(function (b) {
        return '<label style="display:flex;flex-direction:column;gap:3px;font-size:11.5px;font-weight:600;color:#475569"><span style="white-space:nowrap">' + b[1] + (b[2] ? ' <span style="font-weight:400;color:#94a3b8">' + b[2] + '</span>' : '') + '</span>'
          + '<input id="gzb-' + b[0] + '" inputmode="decimal" style="padding:7px 8px;border:1px solid #cbd5e1;border-radius:8px;font:inherit;font-size:14px"></label>';
      }).join('') + '</div></div>');
    return true;
  }
  function lireBio() { var o = {}; BIO.forEach(function (b) { var el = $('gzb-' + b[0]); var v = el ? String(el.value || '').trim().replace(',', '.') : ''; if (v) o[b[0]] = v; }); return o; }
  function ecrireBio(o) { o = o || {}; BIO.forEach(function (b) { var el = $('gzb-' + b[0]); if (el) el.value = o[b[0]] || ''; }); }
  if (typeof window.getExamChecks === 'function') {
    var getAvant = window.getExamChecks;
    window.getExamChecks = function () { var r = getAvant.apply(this, arguments) || {}; var b = lireBio(); if (Object.keys(b).length) r._bioGastro = b; return r; };
  }
  var motifsPrets = false;
  async function preparerMotifs(valeur) {
    var s = $('consultMotif'); if (!s) return;
    if (!motifsPrets) {
      var l = await chargerTarifs();
      s.innerHTML = l.filter(function (t) { return String(t.libelle || '').trim(); }).map(function (t) { return '<option value="' + esc(t.libelle) + '" data-prix="' + esc(t.prix || '') + '">' + esc(t.libelle) + '</option>'; }).join('');
      if (!s.__gz) {
        s.__gz = true;
        s.addEventListener('change', function () {
          var o = s.options[s.selectedIndex], prix = o && o.getAttribute('data-prix'), champ = $('consultPrix');
          if (prix !== null && prix !== '' && champ && num(prix) != null) { champ.value = String(num(prix)); champ.dispatchEvent(new Event('input')); }
        });
      }
      motifsPrets = true;
    }
    if (valeur === undefined) { s.selectedIndex = 0; return; }
    if (![].some.call(s.options, function (o) { return o.value === valeur; }) && valeur) s.insertAdjacentHTML('beforeend', '<option value="' + esc(valeur) + '">' + esc(valeur) + '</option>');
    s.value = valeur || s.options[0].value;
  }
  function ajouterBouton() {
    var ord = document.querySelector('button[onclick="ouvrirOrdonnanceConsult()"]');
    if (!ord || $('btnDossierGastro')) return !!ord;
    var b = document.createElement('button');
    b.id = 'btnDossierGastro'; b.className = 'btn-primary'; b.type = 'button';
    b.style.cssText = 'background:linear-gradient(135deg,#0f4c5c,#1f8a8a);box-shadow:0 3px 10px rgba(15,76,92,.3)';
    b.innerHTML = '🔬 Dossier gastro';
    b.onclick = function () { ouvrirDossier(); };
    ord.parentNode.insertBefore(b, ord);
    return true;
  }
  if (!ajouterBouton()) { var essais = 0, it = setInterval(function () { if (ajouterBouton() || ++essais > 40) clearInterval(it); }, 500); }
  if (typeof window.ouvrirConsultation === 'function') {
    var ouvrirAvant = window.ouvrirConsultation;
    window.ouvrirConsultation = function () { var r = ouvrirAvant.apply(this, arguments); try { ajouterBio(); ecrireBio({}); preparerMotifs(); ajouterBouton(); } catch (e) { console.error(e); } return r; };
  }
  if (typeof window.chargerConsultation === 'function') {
    var chargerAvant = window.chargerConsultation;
    window.chargerConsultation = function (cIdx) {
      var r = chargerAvant.apply(this, arguments);
      try { ajouterBio(); var p = patientCourant(), c = p && p.consultations && p.consultations[cIdx]; ecrireBio(c && c.examChecks && c.examChecks._bioGastro); preparerMotifs(c ? (c.motif || 'Consultation') : undefined); } catch (e) { console.error(e); }
      return r;
    };
  }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && $('gzOverlay') && !document.querySelector('.cabd-v')) fermer(); });

  window.ouvrirDossierGastro = ouvrirDossier;
  window.ouvrirSalleEndoscopie = ouvrirSalle;
  window.__gastro = {
    etat: function () { return D; }, salle: function () { return S; },
    childPugh: childPugh, meld: meld, fib4: fib4, apri: apri, hbi: hbi, mayo: mayo, surveillanceColo: surveillanceColo, dateControleHp: dateControleHp, bostonOk: bostonOk,
  };
})();
