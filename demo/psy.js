/* ═══════════════════════════════════════════════════════════════════
 *  Cabinet de psychiatrie
 *  • Dossier psychiatrique du patient : échelles cotées avec courbes (PHQ-9, GAD-7, HAM-D 17, MADRS, YMRS, CGI, AUDIT, EPDS),
 *    risque suicidaire (C-SSRS, version de dépistage) et plan de sécurité (Stanley-Brown) en français et en arabe,
 *    surveillance des traitements (lithium, clozapine, valproate chez la femme en âge de procréer, bilan métabolique sous
 *    antipsychotiques), injections à libération prolongée, notes de psychothérapie confidentielles, certificats.
 *  • Suivi psychiatrique : rappels, patients perdus de vue, motifs et tarifs.
 *  • Fiche de consultation : examen psychiatrique structuré, motifs propres à la psychiatrie.
 *  Chargé si la spécialité du profil est la psychiatrie.
 *  Données : psy_suivi (une ligne par patient), psy_seances (notes de psychothérapie), psy_tarifs.
 *  La secrétaire n'a accès à aucune de ces tables (accès refusé par défaut côté serveur).
 *  BDI-II et PANSS sont sous licence payante : non incluses.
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
  var fr = function (x) { return x == null ? '' : String(x).replace('.', ','); };
  var toast = function (m, t) { try { if (typeof showToast === 'function') return showToast(m, t || 'success'); } catch (e) {} };
  async function q(prom) { var r = await prom; if (r && r.error) throw new Error(r.error.message || String(r.error)); return r ? r.data : null; }
  function patientsListe() { try { return typeof patients !== 'undefined' ? patients : (window.patients || []); } catch (e) { return []; } }
  function patientCourant() { try { if (typeof currentPatientIdx === 'number' && currentPatientIdx !== null) return patientsListe()[currentPatientIdx] || null; } catch (e) {} return null; }
  function patientParId(id) { return patientsListe().filter(function (p) { return String(p.id) === String(id); })[0] || null; }

  // ═════════════ Échelles ═════════════
  var FREQ = [[0, 'Jamais'], [1, 'Plusieurs jours'], [2, 'Plus de la moitié des jours'], [3, 'Presque tous les jours']];
  var FREQ_AUDIT = [[0, 'Jamais'], [1, 'Moins d\'une fois par mois'], [2, 'Une fois par mois'], [3, 'Une fois par semaine'], [4, 'Tous les jours ou presque']];
  var NON_OUI = [[0, 'Non'], [2, 'Oui, mais pas au cours de l\'année'], [4, 'Oui, au cours de l\'année']];
  var plage = function (max, pas) { var o = []; for (var i = 0; i <= max; i += (pas || 1)) o.push([i, String(i)]); return o; };
  var ECHELLES = {
    phq9: { nom: 'PHQ-9', titre: 'PHQ-9 — dépression (2 dernières semaines)', items: [
      ['Peu d\'intérêt ou de plaisir à faire les choses', FREQ], ['Tristesse, déprime ou désespoir', FREQ], ['Troubles du sommeil (endormissement, réveils, ou trop dormir)', FREQ],
      ['Fatigue ou manque d\'énergie', FREQ], ['Peu d\'appétit ou manger trop', FREQ], ['Mauvaise opinion de soi, sentiment d\'échec', FREQ],
      ['Difficultés de concentration', FREQ], ['Lenteur ou au contraire agitation remarquées par d\'autres', FREQ], ['Pensées qu\'il vaudrait mieux être mort ou de se faire du mal', FREQ]],
      interp: function (s) { return s < 5 ? 'minimal' : s < 10 ? 'léger' : s < 15 ? 'modéré' : s < 20 ? 'modérément sévère' : 'sévère'; },
      alerte: function (v) { return v[8] > 0 ? 'Item 9 positif : évaluer le risque suicidaire (onglet « Risque suicidaire »).' : ''; } },
    gad7: { nom: 'GAD-7', titre: 'GAD-7 — anxiété généralisée (2 dernières semaines)', items: [
      ['Sentiment de nervosité, d\'anxiété ou de tension', FREQ], ['Incapacité à arrêter de s\'inquiéter ou à contrôler ses inquiétudes', FREQ], ['Inquiétudes excessives à propos de tout', FREQ],
      ['Difficulté à se détendre', FREQ], ['Agitation telle qu\'il est difficile de rester tranquille', FREQ], ['Irritabilité, s\'énerver facilement', FREQ], ['Peur que quelque chose de terrible arrive', FREQ]],
      interp: function (s) { return s < 5 ? 'minimal' : s < 10 ? 'léger' : s < 15 ? 'modéré' : 'sévère'; } },
    hamd: { nom: 'HAM-D 17', titre: 'Échelle de dépression de Hamilton (17 items)', items: [
      ['Humeur dépressive', plage(4)], ['Sentiments de culpabilité', plage(4)], ['Suicide', plage(4)], ['Insomnie du début de nuit', plage(2)], ['Insomnie du milieu de nuit', plage(2)],
      ['Insomnie du matin', plage(2)], ['Travail et activités', plage(4)], ['Ralentissement', plage(4)], ['Agitation', plage(4)], ['Anxiété psychique', plage(4)], ['Anxiété somatique', plage(4)],
      ['Symptômes somatiques gastro-intestinaux', plage(2)], ['Symptômes somatiques généraux', plage(2)], ['Symptômes génitaux', plage(2)], ['Hypocondrie', plage(4)], ['Perte de poids', plage(2)], ['Prise de conscience', plage(2)]],
      interp: function (s) { return s <= 7 ? 'pas de dépression' : s <= 13 ? 'légère' : s <= 18 ? 'modérée' : s <= 22 ? 'sévère' : 'très sévère'; },
      alerte: function (v) { return v[2] >= 2 ? 'Item « Suicide » ≥ 2 : évaluer le risque suicidaire.' : ''; } },
    madrs: { nom: 'MADRS', titre: 'MADRS — Montgomery-Åsberg', items: [
      ['Tristesse apparente', plage(6)], ['Tristesse exprimée', plage(6)], ['Tension intérieure', plage(6)], ['Réduction du sommeil', plage(6)], ['Réduction de l\'appétit', plage(6)],
      ['Difficultés de concentration', plage(6)], ['Lassitude', plage(6)], ['Incapacité à ressentir', plage(6)], ['Pensées pessimistes', plage(6)], ['Idées de suicide', plage(6)]],
      interp: function (s) { return s <= 6 ? 'pas de dépression' : s <= 19 ? 'légère' : s <= 34 ? 'modérée' : 'sévère'; },
      alerte: function (v) { return v[9] >= 2 ? 'Item « Idées de suicide » ≥ 2 : évaluer le risque suicidaire.' : ''; } },
    ymrs: { nom: 'YMRS', titre: 'YMRS — échelle de manie de Young', items: [
      ['Élévation de l\'humeur', plage(4)], ['Activité motrice et énergie', plage(4)], ['Intérêt sexuel', plage(4)], ['Sommeil', plage(4)], ['Irritabilité', plage(8, 2)], ['Discours (débit et quantité)', plage(8, 2)],
      ['Troubles du cours de la pensée', plage(4)], ['Contenu de la pensée', plage(8, 2)], ['Comportement agressif ou perturbateur', plage(8, 2)], ['Apparence', plage(4)], ['Conscience des troubles', plage(4)]],
      interp: function (s) { return s <= 12 ? 'rémission ou symptômes minimes' : s < 20 ? 'symptômes maniaques légers' : 'épisode maniaque cliniquement significatif (≥ 20)'; } },
    audit: { nom: 'AUDIT', titre: 'AUDIT — consommation d\'alcool (OMS)', items: [
      ['Fréquence de consommation d\'alcool', [[0, 'Jamais'], [1, 'Une fois par mois ou moins'], [2, '2 à 4 fois par mois'], [3, '2 à 3 fois par semaine'], [4, '4 fois par semaine ou plus']]],
      ['Nombre de verres standard un jour de consommation', [[0, '1 ou 2'], [1, '3 ou 4'], [2, '5 ou 6'], [3, '7 à 9'], [4, '10 ou plus']]],
      ['Au moins 6 verres en une même occasion', FREQ_AUDIT], ['Incapable de s\'arrêter une fois commencé (dernière année)', FREQ_AUDIT],
      ['N\'a pas fait ce qui était attendu à cause de l\'alcool', FREQ_AUDIT], ['Besoin d\'un premier verre le matin', FREQ_AUDIT], ['Culpabilité ou remords après avoir bu', FREQ_AUDIT],
      ['Incapable de se souvenir de la veille', FREQ_AUDIT], ['Vous ou quelqu\'un d\'autre blessé du fait de votre consommation', NON_OUI], ['Un proche ou un soignant s\'est inquiété de votre consommation', NON_OUI]],
      interp: function (s) { return s <= 7 ? 'zone I (risque faible)' : s <= 15 ? 'zone II (consommation à risque)' : s <= 19 ? 'zone III (usage nocif)' : 'zone IV (dépendance probable : évaluation spécialisée)'; } },
    epds: { nom: 'EPDS', titre: 'EPDS — Édimbourg (période périnatale) : reporter le score de chaque item du questionnaire', items: [
      ['Capacité à rire et à voir le bon côté des choses', plage(3)], ['Plaisir anticipé', plage(3)], ['Reproches injustifiés envers soi-même', plage(3)], ['Anxiété ou inquiétude sans raison', plage(3)],
      ['Peur ou panique sans raison', plage(3)], ['Sentiment d\'être dépassée', plage(3)], ['Difficultés de sommeil liées au malheur', plage(3)], ['Tristesse', plage(3)], ['Pleurs liés au malheur', plage(3)], ['Idées de se faire du mal', plage(3)]],
      interp: function (s) { return s < 11 ? 'sous le seuil de dépistage' : 'au-dessus du seuil de dépistage (≥ 11 ; ≥ 13 selon les validations) : évaluation clinique'; },
      alerte: function (v) { return v[9] > 0 ? 'Item 10 positif : évaluer le risque suicidaire.' : ''; } },
    cgi: { nom: 'CGI', titre: 'Impression clinique globale (CGI)', sansTotal: true, items: [
      ['Gravité (CGI-S)', [[1, '1 — Normal'], [2, '2 — À la limite'], [3, '3 — Légèrement malade'], [4, '4 — Modérément malade'], [5, '5 — Manifestement malade'], [6, '6 — Gravement malade'], [7, '7 — Parmi les plus malades']]],
      ['Amélioration (CGI-I)', [['', '— non coté —'], [1, '1 — Très fortement amélioré'], [2, '2 — Fortement amélioré'], [3, '3 — Légèrement amélioré'], [4, '4 — Pas de changement'], [5, '5 — Légèrement aggravé'], [6, '6 — Fortement aggravé'], [7, '7 — Très fortement aggravé']]]],
      interp: function (s, v) { return 'CGI-S ' + v[0] + (v[1] !== '' && v[1] != null ? ' · CGI-I ' + v[1] : ''); } },
  };
  var ORDRE = ['phq9', 'gad7', 'hamd', 'madrs', 'ymrs', 'cgi', 'audit', 'epds'];
  function maxEchelle(k) { return ECHELLES[k].items.reduce(function (s, it) { return s + Math.max.apply(null, it[1].map(function (o) { return +o[0] || 0; })); }, 0); }
  function coter(k, valeurs) {
    var E = ECHELLES[k], v = valeurs.map(function (x) { return x === '' || x == null ? '' : +x; });
    var total = E.sansTotal ? v[0] : v.reduce(function (s, x) { return s + (+x || 0); }, 0);
    return { total: total, interp: E.interp(total, v), alerte: E.alerte ? E.alerte(v) : '' };
  }

  // C-SSRS (version de dépistage) — triage habituel : Q3 ou Q6 ancien → modéré ; Q4, Q5 ou Q6 récent (3 mois) → élevé
  var CSSRS = [
    ['q1', 'Avez-vous souhaité être mort(e) ou vous endormir sans vous réveiller ? (dernier mois)'],
    ['q2', 'Avez-vous réellement pensé à vous suicider ? (dernier mois)'],
    ['q3', 'Avez-vous pensé à la manière dont vous pourriez le faire ? (dernier mois)'],
    ['q4', 'Avez-vous eu ces pensées avec une certaine intention de passer à l\'acte ? (dernier mois)'],
    ['q5', 'Avez-vous commencé à élaborer ou élaboré les détails d\'un plan, avec l\'intention de le réaliser ? (dernier mois)'],
    ['q6', 'Avez-vous déjà fait, commencé à faire ou préparé quelque chose pour mettre fin à vos jours ? (au cours de la vie)'],
    ['q6r', 'Si oui à la question 6 : était-ce au cours des 3 derniers mois ?'],
  ];
  function risqueCssrs(r) {
    if (r.q4 || r.q5 || (r.q6 && r.q6r)) return { niveau: 'eleve', texte: 'Risque élevé' };
    if (r.q3 || r.q6) return { niveau: 'modere', texte: 'Risque modéré' };
    if (r.q1 || r.q2) return { niveau: 'faible', texte: 'Risque faible' };
    return { niveau: 'aucun', texte: 'Aucune idéation rapportée' };
  }
  var PLAN = [
    ['signes', 'Mes signes d\'alerte (pensées, images, humeur, situations)', 'علامات الإنذار عندي (أفكار، صور، مزاج، مواقف)'],
    ['strategies', 'Ce que je peux faire seul(e) pour me calmer', 'ما يمكنني فعله وحدي لأهدأ'],
    ['lieux', 'Personnes et lieux qui me changent les idées', 'أشخاص وأماكن تساعدني على تغيير أفكاري'],
    ['aide', 'Personnes à qui je peux demander de l\'aide (nom, téléphone)', 'أشخاص يمكنني طلب المساعدة منهم (الاسم، الهاتف)'],
    ['pros', 'Professionnels et urgences (médecin, SAMU 190, urgences)', 'المهنيون والطوارئ (الطبيب، الإسعاف 190، الاستعجالي)'],
    ['securite', 'Rendre mon environnement plus sûr (médicaments, objets dangereux)', 'جعل محيطي أكثر أماناً (الأدوية، الأدوات الخطرة)'],
    ['raison', 'Ce qui compte le plus pour moi et me donne envie de vivre', 'أهم ما في حياتي وما يجعلني أرغب في الحياة'],
  ];

  // Clozapine : NFS hebdomadaire pendant 18 semaines, toutes les 2 semaines jusqu'à 1 an, puis toutes les 4 semaines (RCP européen ; réglable)
  function prochaineNfs(c) {
    if (!c.debut) return '';
    var L = (c.nfs || []).filter(function (n) { return n && n.date; }).slice().sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
    var dern = L.length ? L[L.length - 1] : null, der = dern ? dern.date : c.debut;
    // 1.5.19 : zone orange → NFS au moins 2 fois par semaine ; zone rouge → arrêt et NFS quotidienne (RCP européen)
    var z = dern ? zoneNfs(dern) : '';
    if (z === 'rouge') return ajouterJours(der, 1);
    if (z === 'orange') return ajouterJours(der, 3);
    var sem = ecartJours(c.debut, der) / 7;
    var pas = sem < (num(c.s1) || 18) ? 7 : sem < (num(c.s2) || 52) ? 14 : 28;
    return ajouterJours(der, pas);
  }
  function zoneDerniereNfs(c) {
    var L = (c.nfs || []).filter(function (n) { return n && n.date; }).slice().sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
    return L.length ? zoneNfs(L[L.length - 1]) : '';
  }
  function zoneNfs(n) {
    var gb = num(n.gb), pnn = num(n.pnn);
    if (gb == null && pnn == null) return '';
    if ((gb != null && gb < 3) || (pnn != null && pnn < 1.5)) return 'rouge';
    if ((gb != null && gb < 3.5) || (pnn != null && pnn < 2)) return 'orange';
    return 'vert';
  }
  // Bilan métabolique sous antipsychotique (consensus ADA/APA 2004) : poids à 4, 8, 12 semaines puis tous les 3 mois ;
  // glycémie, lipides et TA à 12 semaines puis tous les ans ; tour de taille chaque année.
  function prochainsMetab(m) {
    if (!m.debut) return {};
    var L = (m.mesures || []).slice().sort(function (a, b) { return a.date.localeCompare(b.date); });
    var der = function (champ) { var x = L.filter(function (z) { return String(z[champ] || '').trim(); }); return x.length ? x[x.length - 1].date : ''; };
    var dPoids = der('poids'), dGly = der('glycemie'), d12 = ajouterJours(m.debut, 84);
    var poids = !dPoids ? m.debut : dPoids < d12 ? [28, 56, 84].map(function (j) { return ajouterJours(m.debut, j); }).filter(function (x) { return x > dPoids; })[0] || ajouterMois(dPoids, 3) : ajouterMois(dPoids, 3);
    var bio = !dGly ? m.debut : dGly < ajouterJours(d12, -14) ? d12 : ajouterMois(dGly, 12);
    return { poids: poids, bio: bio };
  }

  var TARIFS_DEFAUT = [['Consultation', ''], ['Contrôle', '0'], ['Première consultation psychiatrique', ''], ['Séance de psychothérapie', ''], ['Téléconsultation', ''], ['Injection à libération prolongée', ''], ['Expertise', ''], ['Certificat', '']];

  // ═════════════ Données ═════════════
  var D = null, S = null, tarifs = null;
  async function chargerTarifs() {
    if (tarifs) return tarifs;
    try {
      var l = await q(sb.from('psy_tarifs').select('*').order('ordre'));
      if (!l || !l.length) { await q(sb.from('psy_tarifs').insert(TARIFS_DEFAUT.map(function (t, i) { return { libelle: t[0], prix: t[1], ordre: i }; }))); l = await q(sb.from('psy_tarifs').select('*').order('ordre')); }
      tarifs = l || [];
    } catch (e) { tarifs = TARIFS_DEFAUT.map(function (t, i) { return { libelle: t[0], prix: t[1], ordre: i }; }); }
    return tarifs;
  }
  function normSuivi(s, pid) {
    s = s || { patient_id: pid };
    s.echelles = s.echelles || []; s.risques = s.risques || []; s.plan = s.plan || {};
    s.lithium = s.lithium || {}; s.lithium.dosages = s.lithium.dosages || [];
    s.clozapine = s.clozapine || {}; s.clozapine.nfs = s.clozapine.nfs || [];
    s.valproate = s.valproate || {}; s.metab = s.metab || {}; s.metab.mesures = s.metab.mesures || [];
    s.lai = s.lai || {}; s.lai.injections = s.lai.injections || [];
    return s;
  }
  async function sauverSuivi() {
    var s = D.suivi, ligne = {}; ['echelles', 'risques', 'plan', 'lithium', 'clozapine', 'valproate', 'metab', 'lai', 'actif'].forEach(function (k) { ligne[k] = s[k]; });
    ligne.patient_id = D.p.id; ligne.maj = aujourdhui();
    if (s.id) await q(sb.from('psy_suivi').update(ligne).eq('id', s.id));
    else { var r = await q(sb.from('psy_suivi').insert(ligne).select().single()); s.id = r && r.id; }
  }

  // ═════════════ Styles et cadre ═════════════
  var CSS = '#psOverlay{position:fixed;inset:0;z-index:2147483000;background:rgba(15,23,42,.45);display:flex;justify-content:center;padding:18px;font-family:inherit}'
    + '#psOverlay .ps-boite{background:#f8fafc;border-radius:18px;width:min(1380px,100%);display:flex;flex-direction:column;overflow:hidden;box-shadow:0 30px 80px rgba(0,0,0,.25)}'
    + '.ps-tete{display:flex;align-items:center;gap:14px;padding:14px 22px;background:#fff;border-bottom:1px solid #e2e8f0;flex-wrap:wrap}'
    + '.ps-tete h2{font-size:19px;color:#4c1d95;margin:0}.ps-pat{color:#475569;font-size:13.5px}'
    + '.ps-onglets{display:flex;gap:6px;flex-wrap:wrap}.ps-onglet{border:0;background:#f1effa;color:#3f3a5a;padding:8px 14px;border-radius:20px;font:600 13px inherit;cursor:pointer}'
    + '.ps-onglet.on{background:#5b3fa0;color:#fff}'
    + '.ps-fermer{margin-left:auto;border:0;background:#eef2f7;width:36px;height:36px;border-radius:50%;font-size:18px;cursor:pointer;color:#334155}'
    + '.ps-corps{flex:1;overflow:auto;padding:18px 22px}'
    + '.ps-carte{background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:16px 18px;margin-bottom:16px}'
    + '.ps-carte h3{margin:0 0 12px;font-size:13.5px;color:#4c1d95;text-transform:uppercase;letter-spacing:.6px}'
    + '.ps-grille{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:10px 14px}'
    + '.ps-champ{display:flex;flex-direction:column;gap:4px;font-size:12px;color:#475569;font-weight:600}'
    + '.ps-in{padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;font:inherit;font-size:13.5px;color:#0f172a;background:#fff;font-weight:400;min-width:0}'
    + 'textarea.ps-in{resize:vertical;line-height:1.45}'
    + '.ps-btn{border:0;background:#5b3fa0;color:#fff;padding:9px 16px;border-radius:10px;font:600 13px inherit;cursor:pointer}'
    + '.ps-btn.sec{background:#f1effa;color:#4c1d95}.ps-btn.danger{background:#fdecea;color:#b91c1c}.ps-btn.petit{padding:5px 10px;font-size:12px}'
    + '.ps-ligne{display:flex;gap:10px;align-items:center;flex-wrap:wrap}'
    + '.ps-aide{font-size:12.5px;color:#64748b}'
    + '.ps-badge{display:inline-block;padding:3px 10px;border-radius:99px;font-size:11.5px;font-weight:700}'
    + '.ps-badge.vert{background:#dcfce7;color:#166534}.ps-badge.orange{background:#ffedd5;color:#9a3412}.ps-badge.rouge{background:#fee2e2;color:#b91c1c}.ps-badge.bleu{background:#ede9fe;color:#5b21b6}.ps-badge.gris{background:#eef2f7;color:#475569}'
    + '.ps-table{width:100%;border-collapse:collapse;font-size:13px}.ps-table th{text-align:left;font-size:11.5px;color:#64748b;padding:6px;border-bottom:1px solid #e2e8f0}'
    + '.ps-table td{padding:6px;border-bottom:1px solid #f1f5f9;vertical-align:middle}.ps-table .ps-in{width:100%;box-sizing:border-box;padding:6px 8px;font-size:12.5px}'
    + '.ps-res{background:#f5f3ff;border:1px solid #ddd6fe;border-radius:12px;padding:12px 14px;font-size:13.5px;color:#3b0764;margin-top:10px}'
    + '.ps-alerte{background:#fff7ed;border:1px solid #fed7aa;color:#9a3412;border-radius:10px;padding:8px 12px;font-size:13px;margin-top:10px}'
    + '.ps-alerte.rouge{background:#fef2f2;border-color:#fecaca;color:#b91c1c}'
    + '.ps-items{display:grid;grid-template-columns:1fr minmax(200px,280px);gap:6px 14px;align-items:center;font-size:13px}'
    + '.ps-puces{display:flex;gap:6px;flex-wrap:wrap}.ps-puce{border:1px solid #cbd5e1;background:#fff;border-radius:99px;padding:5px 11px;font:600 12px inherit;cursor:pointer;color:#334155}'
    + '.ps-puce.on{background:#5b3fa0;border-color:#5b3fa0;color:#fff}'
    + '.ps-cols{display:grid;grid-template-columns:260px 1fr;gap:16px;align-items:start}'
    + '.ps-item{padding:9px 12px;border:1px solid #e2e8f0;border-radius:12px;background:#fff;cursor:pointer;font-size:13px;margin-bottom:8px}'
    + '.ps-item:hover{border-color:#5b3fa0}.ps-item.on{border-color:#5b3fa0;box-shadow:0 0 0 2px #ede9fe}.ps-item b{display:block}'
    + '@media(max-width:900px){.ps-cols,.ps-items{grid-template-columns:1fr}}';
  function injecterCss() { if ($('psCss')) return; var st = document.createElement('style'); st.id = 'psCss'; st.textContent = CSS; document.head.appendChild(st); }
  function overlay(titre, sous, ongl, actif) {
    fermer(); injecterCss();
    var o = document.createElement('div'); o.id = 'psOverlay';
    o.innerHTML = '<div class="ps-boite"><div class="ps-tete"><h2>' + titre + '</h2><span class="ps-pat">' + (sous || '') + '</span><div class="ps-onglets">'
      + ongl.map(function (x) { return '<button class="ps-onglet' + (x[0] === actif ? ' on' : '') + '" data-o="' + x[0] + '">' + x[1] + '</button>'; }).join('')
      + '</div><button class="ps-fermer" title="Fermer">✕</button></div><div class="ps-corps" id="psCorps"></div></div>';
    document.body.appendChild(o);
    o.querySelector('.ps-fermer').onclick = fermer;
    o.addEventListener('mousedown', function (e) { if (e.target === o) fermer(); });
    return o;
  }
  function fermer() { var o = $('psOverlay'); if (o) o.remove(); }
  function onglets(o, f) { o.querySelectorAll('.ps-onglet').forEach(function (b) { b.onclick = function () { o.querySelectorAll('.ps-onglet').forEach(function (x) { x.classList.toggle('on', x === b); }); f(b.dataset.o); }; }); }
  var champ = function (lib, html, large) { return '<label class="ps-champ"' + (large ? ' style="grid-column:1/-1"' : '') + '>' + lib + html + '</label>'; };
  var inp = function (k, v, ph, type) { return '<input class="ps-in" data-k="' + k + '" value="' + esc(v == null ? '' : v) + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : '') + (type ? ' type="' + type + '"' : '') + '>'; };
  var sel = function (k, v, opts) { return '<select class="ps-in" data-k="' + k + '">' + opts.map(function (o) { var val = Array.isArray(o) ? o[0] : o, lib = Array.isArray(o) ? o[1] : o; return '<option value="' + esc(val) + '"' + (String(val) === String(v == null ? '' : v) ? ' selected' : '') + '>' + esc(lib) + '</option>'; }).join('') + '</select>'; };
  var txt = function (k, v, rows, ph, extra) { return '<textarea class="ps-in" data-k="' + k + '" rows="' + (rows || 3) + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : '') + (extra || '') + '>' + esc(v || '') + '</textarea>'; };
  var coche = function (k, v, lib) { return '<label class="ps-ligne" style="font-size:13.5px;gap:8px"><input type="checkbox" data-k="' + k + '"' + (v ? ' checked' : '') + '> ' + lib + '</label>'; };
  function val(c, k) { var el = c.querySelector('[data-k="' + k + '"]'); return !el ? '' : el.type === 'checkbox' ? el.checked : el.value; }
  function courbe(points, max, unite) {
    if (points.length < 2) return '';
    var W = 560, H = 140, P = 26, vals = points.map(function (p) { return +p.val || 0; }), m = max || (Math.max.apply(null, vals) * 1.15) || 1;
    var x = function (i) { return P + i * (W - 2 * P) / (points.length - 1); }, y = function (v) { return H - P - v / m * (H - 2 * P); };
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;max-width:600px;background:#fff;border:1px solid #e2e8f0;border-radius:10px;margin-top:10px">'
      + '<polyline fill="none" stroke="#5b3fa0" stroke-width="2.5" points="' + vals.map(function (v, i) { return x(i) + ',' + y(v); }).join(' ') + '"/>'
      + vals.map(function (v, i) { return '<circle cx="' + x(i) + '" cy="' + y(v) + '" r="4" fill="#5b3fa0"/><text x="' + x(i) + '" y="' + (y(v) - 8) + '" font-size="11" text-anchor="middle" fill="#334155">' + esc(fr(v)) + '</text><text x="' + x(i) + '" y="' + (H - 6) + '" font-size="10" text-anchor="middle" fill="#64748b">' + esc(dFr(points[i].date).slice(0, 5)) + '</text>'; }).join('')
      + '<text x="6" y="14" font-size="10" fill="#64748b">' + esc(unite || '') + '</text></svg>';
  }

  // ═════════════ Dossier psychiatrique ═════════════
  var ONGLETS = [['echelles', 'Échelles'], ['risque', 'Risque suicidaire'], ['traitements', 'Surveillance des traitements'], ['lai', 'Injections retard'], ['psycho', 'Psychothérapie'], ['certif', 'Certificats']];
  async function ouvrirDossier(onglet) {
    var p = patientCourant(); if (!p) { toast('Ouvrez d\'abord la fiche d\'un patient', 'error'); return; }
    var o = overlay('🧠 Dossier psychiatrique', esc(p.name) + (p.age ? ' — ' + esc(p.age) + ' ans' : ''), ONGLETS, onglet || 'echelles');
    $('psCorps').innerHTML = '<div class="ps-aide">Chargement…</div>';
    try {
      var r = await Promise.all([q(sb.from('psy_suivi').select('*').eq('patient_id', p.id)), q(sb.from('psy_seances').select('*').eq('patient_id', p.id).order('date', { ascending: false })), chargerTarifs()]);
      D = { p: p, suivi: normSuivi((r[0] || [])[0], p.id), seances: r[1] || [], onglet: onglet || 'echelles', echelle: 'phq9', seance: null };
    } catch (e) { $('psCorps').innerHTML = '<div class="ps-alerte">Dossier non chargé : ' + esc(e.message) + '</div>'; return; }
    onglets(o, function (k) { D.onglet = k; rendre(); });
    rendre();
  }
  function rendre() {
    var c = $('psCorps'); if (!c || !D) return;
    ({ echelles: vueEchelles, risque: vueRisque, traitements: vueTraitements, lai: vueLai, psycho: vuePsycho, certif: vueCertif })[D.onglet](c);
  }
  async function enregistrer(msg, vue) { try { D.suivi.actif = true; await sauverSuivi(); toast(msg); vue($('psCorps')); } catch (e) { toast('Non enregistré : ' + e.message, 'error'); } }

  // ── Échelles ──
  function vueEchelles(c) {
    var k = D.echelle, E = ECHELLES[k], hist = D.suivi.echelles.filter(function (x) { return x.cle === k; }).sort(function (a, b) { return a.date.localeCompare(b.date); });
    c.innerHTML = '<div class="ps-carte"><div class="ps-puces">' + ORDRE.map(function (x) { var n = D.suivi.echelles.filter(function (z) { return z.cle === x; }).length; return '<button class="ps-puce' + (x === k ? ' on' : '') + '" data-ech="' + x + '">' + ECHELLES[x].nom + (n ? ' (' + n + ')' : '') + '</button>'; }).join('') + '</div></div>'
      + '<div class="ps-carte"><h3>' + esc(E.titre) + '</h3><div class="ps-items">' + E.items.map(function (it, i) {
        return '<div>' + (i + 1) + '. ' + esc(it[0]) + '</div>' + sel('it.' + i, it[1][0][0], it[1].map(function (o) { return [o[0], o[0] === '' || String(o[1]) === String(o[0]) || /^\d — /.test(o[1]) ? String(o[1]) : o[0] + ' — ' + o[1]]; }));
      }).join('') + '</div><div id="psCote"></div>'
      + '<div class="ps-ligne" style="margin-top:12px">' + inp('date', aujourdhui(), '', 'date').replace('class="ps-in"', 'class="ps-in" style="width:170px"') + '<button class="ps-btn" data-a="noter">Noter au dossier</button></div></div>'
      + '<div class="ps-carte"><h3>Évolution — ' + esc(E.nom) + '</h3>' + (hist.length ? courbe(hist.map(function (h) { return { date: h.date, val: h.total }; }), E.sansTotal ? 7 : maxEchelle(k), E.sansTotal ? 'CGI-S' : '/ ' + maxEchelle(k))
        + '<table class="ps-table" style="margin-top:10px"><tr><th>Date</th><th>Score</th><th>Interprétation</th><th></th></tr>' + hist.slice().reverse().map(function (h) { return '<tr><td>' + dFr(h.date) + '</td><td><b>' + esc(E.sansTotal ? h.interp : h.total + ' / ' + maxEchelle(k)) + '</b></td><td>' + esc(E.sansTotal ? '' : h.interp) + (h.alerte ? ' <span class="ps-badge rouge">' + esc(h.alerte) + '</span>' : '') + '</td><td><button class="ps-btn danger petit" data-suppr="' + D.suivi.echelles.indexOf(h) + '">✕</button></td></tr>'; }).join('') + '</table>'
        : '<div class="ps-aide">Aucune cotation enregistrée.</div>') + '</div>';
    var lire = function () { return E.items.map(function (it, i) { return val(c, 'it.' + i); }); };
    var maj = function () { var r = coter(k, lire()); $('psCote').innerHTML = '<div class="ps-res">' + (E.sansTotal ? '<b>' + esc(r.interp) + '</b>' : 'Score : <b>' + r.total + ' / ' + maxEchelle(k) + '</b> — ' + esc(r.interp)) + '</div>' + (r.alerte ? '<div class="ps-alerte rouge">' + esc(r.alerte) + '</div>' : ''); return r; };
    c.querySelectorAll('[data-k^="it."]').forEach(function (el) { el.addEventListener('change', maj); });
    maj();
    c.querySelectorAll('[data-ech]').forEach(function (b) { b.onclick = function () { D.echelle = b.dataset.ech; vueEchelles(c); }; });
    c.querySelectorAll('[data-suppr]').forEach(function (b) { b.onclick = function () { D.suivi.echelles.splice(+b.dataset.suppr, 1); enregistrer('Cotation supprimée', vueEchelles); }; });
    c.querySelector('[data-a="noter"]').onclick = function () { var r = maj(); D.suivi.echelles.push({ cle: k, date: val(c, 'date') || aujourdhui(), valeurs: lire(), total: r.total, interp: r.interp, alerte: r.alerte }); enregistrer(E.nom + ' noté au dossier', vueEchelles); };
  }

  // ── Risque suicidaire et plan de sécurité ──
  function vueRisque(c) {
    var P = D.suivi.plan, hist = D.suivi.risques.slice().reverse();
    c.innerHTML = '<div class="ps-carte"><h3>C-SSRS — version de dépistage</h3>' + CSSRS.map(function (x) { return coche('c.' + x[0], false, esc(x[1])); }).join('<div style="height:6px"></div>')
      + '<div id="psRisque"></div><div class="ps-grille" style="margin-top:10px">' + champ('Conduite décidée', txt('conduite', '', 2, 'ex. plan de sécurité remis, proche informé, revu dans 48 h, orientation aux urgences…'), true) + '</div>'
      + '<div class="ps-ligne" style="margin-top:10px"><button class="ps-btn" data-a="noterRisque">Noter l\'évaluation</button><span class="ps-aide">Outil d\'aide au repérage : il ne remplace pas le jugement clinique.</span></div>'
      + (hist.length ? '<table class="ps-table" style="margin-top:12px"><tr><th>Date</th><th>Niveau</th><th>Conduite</th></tr>' + hist.map(function (h) { return '<tr><td>' + dFr(h.date) + '</td><td><span class="ps-badge ' + ({ eleve: 'rouge', modere: 'orange', faible: 'bleu' }[h.niveau] || 'gris') + '">' + esc(h.texte) + '</span></td><td>' + esc(h.conduite || '') + '</td></tr>'; }).join('') + '</table>' : '') + '</div>'
      + '<div class="ps-carte"><h3>Plan de sécurité (Stanley-Brown) — rédigé avec le patient</h3><div class="ps-grille">'
      + PLAN.map(function (x) { return champ(esc(x[1]) + ' <span dir="rtl" style="font-weight:400;color:#64748b">' + esc(x[2]) + '</span>', txt('plan.' + x[0], P[x[0]], 2), true); }).join('')
      + '</div><div class="ps-ligne" style="justify-content:flex-end;margin-top:10px"><button class="ps-btn sec" data-a="sauverPlan">Enregistrer</button><button class="ps-btn" data-a="imprimerPlan">🖨 Imprimer le plan</button></div></div>';
    var lireC = function () { var r = {}; CSSRS.forEach(function (x) { r[x[0]] = !!val(c, 'c.' + x[0]); }); return r; };
    var maj = function () { var r = risqueCssrs(lireC()); $('psRisque').innerHTML = '<div class="' + (r.niveau === 'eleve' ? 'ps-alerte rouge' : r.niveau === 'modere' ? 'ps-alerte' : 'ps-res') + '"><b>' + esc(r.texte) + '</b>'
      + (r.niveau === 'eleve' ? ' — évaluation immédiate, sécurisation, envisager une hospitalisation.' : r.niveau === 'modere' ? ' — évaluation approfondie, plan de sécurité, suivi rapproché.' : '') + '</div>'; return r; };
    c.querySelectorAll('[data-k^="c."]').forEach(function (el) { el.addEventListener('change', maj); }); maj();
    var lireP = function () { PLAN.forEach(function (x) { P[x[0]] = val(c, 'plan.' + x[0]); }); };
    c.querySelector('[data-a="noterRisque"]').onclick = function () { var r = maj(); lireP(); D.suivi.risques.push({ date: aujourdhui(), reponses: lireC(), niveau: r.niveau, texte: r.texte, conduite: val(c, 'conduite') }); enregistrer('Évaluation notée', vueRisque); };
    c.querySelector('[data-a="sauverPlan"]').onclick = function () { lireP(); P.date = aujourdhui(); enregistrer('Plan de sécurité enregistré', vueRisque); };
    c.querySelector('[data-a="imprimerPlan"]').onclick = function () {
      lireP();
      imprimerHtml('Plan de sécurité', entete() + '<h1>MON PLAN DE SÉCURITÉ</h1><div class="sous ar">خطة السلامة الخاصة بي</div>' + lignePatient(D.p)
        + '<table>' + PLAN.map(function (x) { return '<tr><td class="l">' + esc(x[1]) + '<div class="ar" style="font-weight:400">' + esc(x[2]) + '</div></td><td style="height:58px">' + esc(P[x[0]] || '') + '</td></tr>'; }).join('') + '</table>'
        + '<p><b>En cas d\'urgence : SAMU 190 — urgences de l\'hôpital le plus proche.</b></p><p class="ar"><b>في حالة الطوارئ: الإسعاف 190 — قسم الاستعجالي بأقرب مستشفى.</b></p>');
    };
  }

  // ── Surveillance des traitements ──
  function vueTraitements(c) {
    var s = D.suivi, Li = s.lithium, Cz = s.clozapine, Va = s.valproate, M = s.metab;
    var dLi = Li.dosages.slice().sort(function (a, b) { return a.date.localeCompare(b.date); }), derLi = dLi[dLi.length - 1];
    var prochLi = derLi ? ajouterMois(derLi.date, num(Li.intervalle) || 3) : '', prochRein = Li.rein ? ajouterMois(Li.rein, 6) : (Li.actif ? aujourdhui() : '');
    var pNfs = Cz.actif ? prochaineNfs(Cz) : '', pM = M.actif ? prochainsMetab(M) : {};
    var tabNfs = Cz.nfs.length ? '<table class="ps-table" style="margin-top:8px"><tr><th>Date</th><th>Leucocytes (G/L)</th><th>PNN (G/L)</th><th>Zone</th></tr>' + Cz.nfs.slice().reverse().map(function (n) { var z = zoneNfs(n); return '<tr><td>' + dFr(n.date) + '</td><td>' + esc(n.gb) + '</td><td>' + esc(n.pnn) + '</td><td><span class="ps-badge ' + z + '">' + ({ vert: 'Verte', orange: 'Orange : contrôles rapprochés', rouge: 'Rouge : arrêt de la clozapine selon le RCP' }[z] || '') + '</span></td></tr>'; }).join('') + '</table>' : '';
    c.innerHTML = '<div class="ps-carte"><h3>Lithium</h3><div class="ps-grille">' + coche('Li.actif', Li.actif, 'Patient sous lithium') + champ('Intervalle des lithiémies (mois)', inp('Li.intervalle', Li.intervalle || 3)) + champ('Cible fixée pour ce patient (mmol/L)', inp('Li.cible', Li.cible || '', 'ex. 0,6 – 0,8'))
      + champ('Dernier bilan rénal et thyroïdien', inp('Li.rein', Li.rein, '', 'date')) + '</div>'
      + '<div class="ps-ligne" style="margin-top:10px">' + inp('liDate', aujourdhui(), '', 'date').replace('class="ps-in"', 'class="ps-in" style="width:160px"') + inp('liVal', '', 'mmol/L (12 h après la prise)').replace('class="ps-in"', 'class="ps-in" style="width:220px"') + '<button class="ps-btn sec" data-a="li">＋ Lithiémie</button></div>'
      + (derLi && num(derLi.val) > 1.2 ? '<div class="ps-alerte rouge">Dernière lithiémie ' + esc(fr(derLi.val)) + ' mmol/L (&gt; 1,2) : rechercher des signes de surdosage et contrôler.</div>' : '')
      + courbe(dLi.map(function (d) { return { date: d.date, val: num(d.val) }; }), 1.6, 'mmol/L')
      + (Li.actif ? '<div class="ps-res">Prochaine lithiémie : <b>' + (prochLi ? dFr(prochLi) : 'à programmer') + '</b> · bilan rénal et thyroïdien : <b>' + dFr(prochRein) + '</b> (tous les 6 mois, NICE). Après un changement de dose : lithiémie hebdomadaire jusqu\'à stabilisation.</div>' : '') + '</div>'
      + '<div class="ps-carte"><h3>Clozapine — surveillance de la NFS</h3><div class="ps-grille">' + coche('Cz.actif', Cz.actif, 'Patient sous clozapine') + champ('Début du traitement', inp('Cz.debut', Cz.debut, '', 'date'))
      + champ('NFS hebdomadaire jusqu\'à la semaine', inp('Cz.s1', Cz.s1 || 18)) + champ('Puis toutes les 2 semaines jusqu\'à la semaine', inp('Cz.s2', Cz.s2 || 52)) + '</div>'
      + '<div class="ps-ligne" style="margin-top:10px">' + inp('czDate', aujourdhui(), '', 'date').replace('class="ps-in"', 'class="ps-in" style="width:160px"') + inp('czGb', '', 'Leucocytes G/L').replace('class="ps-in"', 'class="ps-in" style="width:150px"') + inp('czPnn', '', 'PNN G/L').replace('class="ps-in"', 'class="ps-in" style="width:120px"') + '<button class="ps-btn sec" data-a="nfs">＋ NFS</button></div>'
      + tabNfs + (Cz.actif && zoneDerniereNfs(Cz) === 'rouge' ? '<div class="ps-alerte rouge">Dernière NFS en zone rouge : arrêt de la clozapine, NFS quotidienne jusqu\'à remontée, avis spécialisé. Ne pas reprendre sans avis.</div>' : '')
      + (Cz.actif && zoneDerniereNfs(Cz) === 'orange' ? '<div class="ps-alerte">Dernière NFS en zone orange : NFS au moins 2 fois par semaine jusqu\'au retour en zone verte.</div>' : '')
      + (pNfs ? '<div class="ps-res">Prochaine NFS : <b>' + dFr(pNfs) + '</b>. Seuils du RCP européen : zone verte leucocytes ≥ 3,5 et PNN ≥ 2 G/L ; orange entre 3,0–3,5 ou 1,5–2 ; rouge &lt; 3,0 ou &lt; 1,5. Calendrier et seuils à adapter au RCP en vigueur.</div>' : '') + '</div>'
      + '<div class="ps-carte"><h3>Valproate chez la femme en âge de procréer</h3><div class="ps-grille">' + coche('Va.actif', Va.actif, 'Patiente concernée')
      + coche('Va.contraception', Va.contraception, 'Contraception efficace en place') + coche('Va.test', Va.test, 'Test de grossesse négatif avant le début') + coche('Va.info', Va.info, 'Information sur les risques remise et comprise')
      + coche('Va.accord', Va.accord, 'Accord de soins signé') + champ('Dernière réévaluation annuelle', inp('Va.reeval', Va.reeval, '', 'date')) + '</div>'
      + (Va.actif ? '<div class="ps-res">Programme de prévention des grossesses : réévaluation au moins une fois par an — prochaine le <b>' + dFr(Va.reeval ? ajouterMois(Va.reeval, 12) : aujourdhui()) + '</b>.</div>' : '') + '</div>'
      + '<div class="ps-carte"><h3>Bilan métabolique sous antipsychotique</h3><div class="ps-grille">' + coche('M.actif', M.actif, 'Patient sous antipsychotique') + champ('Molécule', inp('M.molecule', M.molecule)) + champ('Début du traitement', inp('M.debut', M.debut, '', 'date')) + '</div>'
      + '<table class="ps-table" style="margin-top:10px"><tr><th>Date</th><th>Poids (kg)</th><th>Tour de taille (cm)</th><th>TA</th><th>Glycémie (g/L)</th><th>LDL (g/L)</th><th>Triglycérides (g/L)</th><th>QTc (ms)</th></tr>'
      + '<tr>' + ['mDate', 'mPoids', 'mTaille', 'mTa', 'mGly', 'mLdl', 'mTg', 'mQtc'].map(function (k, i) { return '<td>' + inp(k, i === 0 ? aujourdhui() : '', '', i === 0 ? 'date' : '') + '</td>'; }).join('') + '</tr>'
      + M.mesures.slice().reverse().map(function (m) { return '<tr><td>' + dFr(m.date) + '</td><td>' + esc(m.poids) + '</td><td>' + esc(m.taille) + '</td><td>' + esc(m.ta) + '</td><td>' + esc(m.glycemie) + '</td><td>' + esc(m.ldl) + '</td><td>' + esc(m.tg) + '</td><td>' + esc(m.qtc) + (num(m.qtc) > 500 ? ' <span class="ps-badge rouge">&gt; 500</span>' : '') + '</td></tr>'; }).join('') + '</table>'
      + '<div class="ps-ligne" style="margin-top:8px"><button class="ps-btn sec" data-a="metab">＋ Ajouter les mesures</button></div>'
      + (M.actif && M.debut ? '<div class="ps-res">Prochaine pesée : <b>' + dFr(pM.poids) + '</b> · glycémie, lipides et TA : <b>' + dFr(pM.bio) + '</b> (consensus ADA/APA : poids à 4, 8 et 12 semaines puis tous les 3 mois ; glycémie, lipides et TA à 12 semaines puis chaque année).</div>' : '') + '</div>'
      + '<div class="ps-ligne" style="justify-content:flex-end;margin-bottom:20px"><button class="ps-btn" data-a="sauver">Enregistrer</button></div>';
    var lire = function () {
      ['actif', 'intervalle', 'cible', 'rein'].forEach(function (k) { Li[k] = val(c, 'Li.' + k); });
      ['actif', 'debut', 's1', 's2'].forEach(function (k) { Cz[k] = val(c, 'Cz.' + k); });
      ['actif', 'contraception', 'test', 'info', 'accord', 'reeval'].forEach(function (k) { Va[k] = val(c, 'Va.' + k); });
      ['actif', 'molecule', 'debut'].forEach(function (k) { M[k] = val(c, 'M.' + k); });
    };
    c.querySelectorAll('[data-a]').forEach(function (b) {
      b.onclick = function () {
        lire(); var a = b.dataset.a;
        if (a === 'li') { var v = val(c, 'liVal').trim(); if (!v) { toast('Indiquez la lithiémie', 'error'); return; } Li.dosages.push({ date: val(c, 'liDate') || aujourdhui(), val: v.replace(',', '.') }); Li.actif = true; }
        if (a === 'nfs') { if (!val(c, 'czGb').trim() && !val(c, 'czPnn').trim()) { toast('Indiquez les leucocytes ou les PNN', 'error'); return; } Cz.nfs.push({ date: val(c, 'czDate') || aujourdhui(), gb: val(c, 'czGb').replace(',', '.'), pnn: val(c, 'czPnn').replace(',', '.') }); Cz.nfs.sort(function (x, y) { return x.date.localeCompare(y.date); }); }
        if (a === 'metab') { var m = { date: val(c, 'mDate') || aujourdhui(), poids: val(c, 'mPoids'), taille: val(c, 'mTaille'), ta: val(c, 'mTa'), glycemie: val(c, 'mGly'), ldl: val(c, 'mLdl'), tg: val(c, 'mTg'), qtc: val(c, 'mQtc') }; M.mesures.push(m); M.mesures.sort(function (x, y) { return x.date.localeCompare(y.date); }); }
        enregistrer('Surveillance enregistrée', vueTraitements);
      };
    });
  }

  // ── Injections à libération prolongée ──
  function vueLai(c) {
    var L = D.suivi.lai, inj = L.injections.slice().sort(function (a, b) { return a.date.localeCompare(b.date); }), der = inj[inj.length - 1];
    var proch = der && num(L.intervalle) ? ajouterJours(der.date, num(L.intervalle)) : '', retard = proch && proch < aujourdhui() ? ecartJours(proch, aujourdhui()) : 0;
    c.innerHTML = '<div class="ps-carte"><h3>Traitement injectable à libération prolongée</h3><div class="ps-grille">' + coche('actif', L.actif, 'Traitement en cours') + champ('Molécule', inp('molecule', L.molecule, 'ex. palmitate de palipéridone')) + champ('Dose', inp('dose', L.dose)) + champ('Intervalle (jours)', inp('intervalle', L.intervalle, 'ex. 28')) + champ('Site habituel / remarque', inp('note', L.note)) + '</div>'
      + '<div class="ps-ligne" style="margin-top:10px">' + inp('iDate', aujourdhui(), '', 'date').replace('class="ps-in"', 'class="ps-in" style="width:160px"') + inp('iSite', '', 'site : deltoïde, fessier…').replace('class="ps-in"', 'class="ps-in" style="width:220px"') + '<button class="ps-btn" data-a="inj">＋ Injection faite</button><button class="ps-btn sec" data-a="sauver">Enregistrer</button></div>'
      + (proch ? '<div class="' + (retard ? 'ps-alerte rouge' : 'ps-res') + '">Prochaine injection : <b>' + dFr(proch) + '</b>' + (retard ? ' — en retard de ' + retard + ' jour(s)' : '') + '</div>' : '')
      + (inj.length ? '<table class="ps-table" style="margin-top:10px"><tr><th>Date</th><th>Dose</th><th>Site</th></tr>' + inj.slice().reverse().map(function (x) { return '<tr><td>' + dFr(x.date) + '</td><td>' + esc(x.dose || '') + '</td><td>' + esc(x.site || '') + '</td></tr>'; }).join('') + '</table>' : '') + '</div>';
    var lire = function () { ['actif', 'molecule', 'dose', 'intervalle', 'note'].forEach(function (k) { L[k] = val(c, k); }); };
    c.querySelector('[data-a="inj"]').onclick = function () { lire(); L.actif = true; L.injections.push({ date: val(c, 'iDate') || aujourdhui(), dose: L.dose, site: val(c, 'iSite') }); enregistrer('Injection notée', vueLai); };
    c.querySelector('[data-a="sauver"]').onclick = function () { lire(); enregistrer('Traitement enregistré', vueLai); };
  }

  // ── Psychothérapie (notes confidentielles) ──
  function vuePsycho(c) {
    var s = D.seance;
    c.innerHTML = '<div class="ps-cols"><div><button class="ps-btn" id="psNouvelle" style="width:100%;margin-bottom:10px">＋ Nouvelle séance</button>'
      + (D.seances.length ? D.seances.map(function (x) { return '<div class="ps-item' + (s && s.id === x.id ? ' on' : '') + '" data-se="' + esc(x.id) + '"><b>Séance ' + esc(x.numero || '') + ' — ' + dFr(x.date) + '</b>' + esc(x.type || '') + '</div>'; }).join('') : '<div class="ps-aide">Aucune séance.</div>')
      + '<div class="ps-aide" style="margin-top:8px">🔒 Notes réservées au médecin : la secrétaire n\'y a pas accès.</div></div><div id="psSeance"></div></div>';
    c.querySelectorAll('[data-se]').forEach(function (el) { el.onclick = function () { D.seance = D.seances.filter(function (x) { return String(x.id) === el.dataset.se; })[0]; vuePsycho(c); }; });
    $('psNouvelle').onclick = function () { var n = D.seances.reduce(function (m, x) { return Math.max(m, +x.numero || 0); }, 0) + 1; D.seance = { date: aujourdhui(), numero: n, type: (D.seances[0] || {}).type || 'Thérapie cognitivo-comportementale', duree: '45' }; vuePsycho(c); };
    if (!s) { $('psSeance').innerHTML = '<div class="ps-carte ps-aide">Choisissez une séance ou créez-en une.</div>'; return; }
    var z = $('psSeance');
    z.innerHTML = '<div class="ps-carte"><h3>Séance ' + esc(s.numero) + '</h3><div class="ps-grille">' + champ('Date', inp('date', s.date, '', 'date')) + champ('N° de séance', inp('numero', s.numero))
      + champ('Approche', sel('type', s.type, ['Thérapie cognitivo-comportementale', 'Psychothérapie de soutien', 'Psychothérapie psychodynamique', 'Thérapie familiale / systémique', 'Thérapie interpersonnelle', 'EMDR', 'Psychoéducation', 'Autre'])) + champ('Durée (min)', inp('duree', s.duree))
      + champ('Objectifs travaillés', txt('objectifs', s.objectifs, 2), true) + champ('Contenu de la séance (confidentiel)', txt('contenu', s.contenu, 7), true) + champ('Tâches entre les séances', txt('taches', s.taches, 2), true)
      + champ('Prochaine séance', inp('prochaine', s.prochaine, '', 'date')) + '</div><div class="ps-ligne" style="justify-content:flex-end;margin-top:10px">' + (s.id ? '<button class="ps-btn danger" data-a="suppr">Supprimer</button>' : '') + '<button class="ps-btn" data-a="sauver">Enregistrer</button></div></div>';
    z.querySelector('[data-a="sauver"]').onclick = async function () {
      ['date', 'numero', 'type', 'duree', 'objectifs', 'contenu', 'taches', 'prochaine'].forEach(function (k) { s[k] = val(z, k); });
      var ligne = { patient_id: D.p.id }; ['date', 'numero', 'type', 'duree', 'objectifs', 'contenu', 'taches', 'prochaine'].forEach(function (k) { ligne[k] = s[k]; });
      try {
        if (s.id) await q(sb.from('psy_seances').update(ligne).eq('id', s.id));
        else { var r = await q(sb.from('psy_seances').insert(ligne).select().single()); s.id = r && r.id; D.seances.unshift(s); }
        D.seances.sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
        if (!D.suivi.actif) { D.suivi.actif = true; await sauverSuivi(); }
        toast('Séance enregistrée'); vuePsycho(c);
      } catch (e) { toast('Non enregistrée : ' + e.message, 'error'); }
    };
    var bs = z.querySelector('[data-a="suppr"]');
    if (bs) bs.onclick = async function () { if (!confirm('Supprimer définitivement cette séance ?')) return; try { await q(sb.from('psy_seances').delete().eq('id', s.id)); D.seances = D.seances.filter(function (x) { return x !== s; }); D.seance = null; vuePsycho(c); } catch (e) { toast(e.message, 'error'); } };
  }

  // ── Certificats ──
  var CERTIFS = {
    hdt: { titre: 'Certificat médical — hospitalisation à la demande d\'un tiers', texte: 'Je soussigné(e), [médecin], certifie avoir examiné ce jour [patient], né(e) le [naissance], demeurant [adresse].\n\nL\'examen met en évidence : [description clinique précise des troubles mentaux constatés].\n\nCes troubles rendent impossible son consentement et son état impose des soins immédiats assortis d\'une surveillance constante en milieu hospitalier.\n\nJe demande en conséquence son hospitalisation dans un établissement habilité, conformément à la loi n° 92-83 du 3 août 1992 relative à la santé mentale, telle que modifiée.\n\nCertificat établi à la demande de [tiers demandeur, lien avec le patient], et remis en main propre pour valoir ce que de droit.' },
    ho: { titre: 'Certificat médical circonstancié — hospitalisation d\'office', texte: 'Je soussigné(e), [médecin], certifie avoir examiné ce jour [patient], né(e) le [naissance].\n\nL\'examen met en évidence : [description clinique précise].\n\nCes troubles mentaux compromettent la sécurité des personnes ou l\'ordre public : [faits constatés].\n\nSon état nécessite une hospitalisation en établissement habilité, conformément à la loi n° 92-83 du 3 août 1992 relative à la santé mentale, telle que modifiée.\n\nCertificat établi pour valoir ce que de droit.' },
    suivi: { titre: 'Certificat de suivi', texte: 'Je soussigné(e), [médecin], certifie que [patient] est suivi(e) à ma consultation depuis le [date de début].\n\nCertificat établi à la demande de l\'intéressé(e) et remis en main propre pour valoir ce que de droit.' },
    arret: { titre: 'Certificat d\'arrêt de travail', texte: 'Je soussigné(e), [médecin], certifie que l\'état de santé de [patient] nécessite un arrêt de travail de [nombre] jours, du [date de début] au [date de fin] inclus.\n\nCertificat établi à la demande de l\'intéressé(e) et remis en main propre pour valoir ce que de droit.' },
    aptitude: { titre: 'Certificat médical', texte: 'Je soussigné(e), [médecin], certifie avoir examiné ce jour [patient].\n\nL\'examen ne met pas en évidence de contre-indication d\'ordre psychiatrique à [activité / emploi].\n\nCertificat établi à la demande de l\'intéressé(e) et remis en main propre pour valoir ce que de droit.' },
  };
  function vueCertif(c) {
    c.innerHTML = '<div class="ps-carte"><h3>Certificat</h3><div class="ps-ligne">' + sel('modele', 'hdt', Object.keys(CERTIFS).map(function (k) { return [k, CERTIFS[k].titre]; })) + '</div>'
      + '<div class="ps-alerte" id="psCertAvert">Modèle à vérifier et à adapter : le nombre de certificats, leurs auteurs et les délais sont fixés par la loi n° 92-83 modifiée et ses textes d\'application.</div>'
      + '<div class="ps-grille" style="margin-top:10px">' + champ('Texte (modifiable)', txt('texte', '', 14), true) + '</div><div class="ps-ligne" style="justify-content:flex-end;margin-top:10px"><button class="ps-btn" data-a="imp">🖨 Imprimer</button></div></div>';
    var remplir = function () {
      var k = val(c, 'modele'), p = D.p, C = window.__CAB_TEXTE || function () { return ''; };
      c.querySelector('#psCertAvert').style.display = (k === 'hdt' || k === 'ho') ? '' : 'none';
      c.querySelector('[data-k="texte"]').value = CERTIFS[k].texte.replace('[médecin]', C('drNom') || '[médecin]').replace(/\[patient\]/g, p.name || '[patient]').replace('[naissance]', p.dob ? dFr(p.dob) : '[date de naissance]').replace('[adresse]', p.address || '[adresse]');
    };
    c.querySelector('[data-k="modele"]').onchange = remplir; remplir();
    c.querySelector('[data-a="imp"]').onclick = function () {
      var k = val(c, 'modele'), C = window.__CAB_TEXTE || function () { return ''; };
      imprimerHtml(CERTIFS[k].titre, entete() + '<h1>' + esc(CERTIFS[k].titre.toUpperCase()) + '</h1><p style="margin-top:18px">' + esc(val(c, 'texte')) + '</p><p style="text-align:right;margin-top:24px">Fait le ' + dFr(aujourdhui()) + '</p><div class="sig"><div></div><div>' + esc(C('drNom')) + '</div></div>');
    };
  }

  // ── Impression ──
  function entete() {
    var C = window.__CAB_TEXTE || function () { return ''; };
    return '<div class="ent"><div><div class="cab">' + esc(C('drNom')) + '</div><div>' + esc(C('specialite')) + '</div><div>' + esc(C('adresseVille')) + '</div><div>' + esc(C('tels')) + '</div></div><div style="text-align:right">' + esc(C('ordreLigne')) + '<br>' + esc(C('cnamLigne')) + '</div></div>';
  }
  var CSS_IMP = '@page{size:A4;margin:14mm}body{font-family:Arial,sans-serif;color:#111;font-size:12.5px;line-height:1.45}.ent{display:flex;justify-content:space-between;border-bottom:2px solid #4c1d95;padding-bottom:10px;margin-bottom:16px}.cab{font-size:17px;font-weight:700;color:#4c1d95}'
    + 'h1{font-size:18px;text-align:center;margin:10px 0 4px;letter-spacing:1px}.sous{text-align:center;color:#555;margin-bottom:14px}p{margin:4px 0;white-space:pre-wrap}table{width:100%;border-collapse:collapse;margin:8px 0}td{border:1px solid #bbb;padding:6px 8px;vertical-align:top}td.l{width:38%;background:#f6f4fb;font-weight:700}'
    + '.sig{display:flex;justify-content:space-between;margin-top:40px}.sig div{width:45%;border-top:1px solid #999;padding-top:6px;text-align:center;color:#444}.ar{direction:rtl;text-align:right;font-size:13.5px}';
  function imprimerHtml(titre, corps) {
    var doc = '<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>' + esc(titre) + '</title><style>' + CSS_IMP + '</style></head><body>' + corps + '</body></html>';
    window.__psDernierDoc = doc;
    var f = document.createElement('iframe'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'; document.body.appendChild(f);
    f.contentDocument.open(); f.contentDocument.write(doc); f.contentDocument.close();
    setTimeout(function () { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { toast('Impression impossible : ' + e.message, 'error'); } setTimeout(function () { f.remove(); }, 2000); }, 300);
  }
  function lignePatient(p) { return '<p><b>Patient :</b> ' + esc(p.name) + (p.age ? ' — ' + esc(p.age) + ' ans' : '') + '</p>'; }

  // ═════════════ Suivi psychiatrique (tous les patients) ═════════════
  function rappelsDe(s0) {
    var s = normSuivi(s0, s0.patient_id), R = [], pid = s.patient_id;
    var dLi = s.lithium.dosages.slice().sort(function (a, b) { return a.date.localeCompare(b.date); });
    if (s.lithium.actif) {
      R.push({ date: dLi.length ? ajouterMois(dLi[dLi.length - 1].date, num(s.lithium.intervalle) || 3) : aujourdhui(), pid: pid, quoi: 'Lithiémie', onglet: 'traitements' });
      R.push({ date: s.lithium.rein ? ajouterMois(s.lithium.rein, 6) : aujourdhui(), pid: pid, quoi: 'Lithium : bilan rénal et thyroïdien', onglet: 'traitements' });
    }
    if (s.clozapine.actif && s.clozapine.debut) R.push({ date: prochaineNfs(s.clozapine), pid: pid, quoi: 'Clozapine : NFS', onglet: 'traitements' });
    if (s.valproate.actif) R.push({ date: s.valproate.reeval ? ajouterMois(s.valproate.reeval, 12) : aujourdhui(), pid: pid, quoi: 'Valproate : réévaluation annuelle', onglet: 'traitements' });
    if (s.metab.actif && s.metab.debut) { var m = prochainsMetab(s.metab); R.push({ date: m.poids, pid: pid, quoi: 'Antipsychotique : poids', onglet: 'traitements' }); if (m.bio !== m.poids) R.push({ date: m.bio, pid: pid, quoi: 'Antipsychotique : glycémie, lipides, TA', onglet: 'traitements' }); }
    var inj = s.lai.injections.slice().sort(function (a, b) { return a.date.localeCompare(b.date); });
    if (s.lai.actif && inj.length && num(s.lai.intervalle)) R.push({ date: ajouterJours(inj[inj.length - 1].date, num(s.lai.intervalle)), pid: pid, quoi: 'Injection : ' + (s.lai.molecule || 'libération prolongée'), onglet: 'lai' });
    return R;
  }
  function derniereConsult(p) {
    var d = ''; (p.consultations || []).forEach(function (c) { var x = c.dateISO || c.date_iso || ''; if (!x && c.date && /^\d{2}\/\d{2}\/\d{4}$/.test(c.date)) x = c.date.split('/').reverse().join('-'); if (x > d) d = String(x).slice(0, 10); });
    return d;
  }
  async function ouvrirSuivi(onglet) {
    var o = overlay('🧠 Suivi psychiatrique', 'Rappels, patients perdus de vue, tarifs', [['rappels', 'Rappels'], ['perdus', 'Perdus de vue'], ['tarifs', 'Motifs et tarifs']], onglet || 'rappels');
    $('psCorps').innerHTML = '<div class="ps-aide">Chargement…</div>';
    try { var r = await Promise.all([q(sb.from('psy_suivi').select('*')), q(sb.from('psy_seances').select('patient_id, date')), chargerTarifs()]); S = { suivis: r[0] || [], seances: r[1] || [], onglet: onglet || 'rappels', mois: 3 }; }
    catch (e) { $('psCorps').innerHTML = '<div class="ps-alerte">' + esc(e.message) + '</div>'; return; }
    onglets(o, function (k) { S.onglet = k; rendreSuivi(); });
    rendreSuivi();
  }
  function nomPatient(id) { var p = patientParId(id); return p ? p.name : 'Patient supprimé'; }
  function telPatient(id) { var p = patientParId(id); return p && p.phone ? p.phone : ''; }
  function ouvrirPatient(id, onglet) {
    var idx = patientsListe().findIndex(function (p) { return String(p.id) === String(id); }); if (idx < 0) return;
    fermer(); try { ouvrirConsultation(idx); } catch (e) {}
    setTimeout(function () { ouvrirDossier(onglet || 'echelles'); }, 600);
  }
  function rendreSuivi() {
    var c = $('psCorps'); if (!c || !S) return;
    var auj = aujourdhui();
    if (S.onglet === 'rappels') {
      var R = []; S.suivis.forEach(function (s) { R = R.concat(rappelsDe(s)); });
      R = R.filter(function (r) { return r.date; }).sort(function (a, b) { return a.date.localeCompare(b.date); });
      var horizon = ajouterJours(auj, 30), proches = R.filter(function (r) { return r.date <= horizon; });
      c.innerHTML = '<div class="ps-carte"><h3>En retard ou dans les 30 jours (' + proches.length + ')</h3>' + (proches.length ? '<table class="ps-table"><tr><th>Date</th><th>Patient</th><th>Téléphone</th><th>À faire</th></tr>' + proches.map(function (r) {
        return '<tr style="cursor:pointer" data-pat="' + esc(r.pid) + '" data-onglet="' + r.onglet + '"><td><span class="ps-badge ' + (r.date < auj ? 'rouge' : 'bleu') + '">' + dFr(r.date) + (r.date < auj ? ' — en retard' : '') + '</span></td><td><b>' + esc(nomPatient(r.pid)) + '</b></td><td>' + esc(telPatient(r.pid)) + '</td><td>' + esc(r.quoi) + '</td></tr>';
      }).join('') + '</table>' : '<div class="ps-aide">Rien dans les 30 prochains jours.</div>') + '</div>'
        + (R.length > proches.length ? '<div class="ps-carte"><h3>Plus tard (' + (R.length - proches.length) + ')</h3><table class="ps-table">' + R.filter(function (r) { return r.date > horizon; }).map(function (r) { return '<tr><td>' + dFr(r.date) + '</td><td>' + esc(nomPatient(r.pid)) + '</td><td>' + esc(r.quoi) + '</td></tr>'; }).join('') + '</table></div>' : '');
    } else if (S.onglet === 'perdus') {
      var limite = ajouterMois(auj, -S.mois), suivis = {};
      S.suivis.forEach(function (s) { if (s.actif !== false) suivis[s.patient_id] = 1; });
      S.seances.forEach(function (s) { suivis[s.patient_id] = 1; });
      var L = Object.keys(suivis).map(function (id) {
        var p = patientParId(id); if (!p) return null;
        var d = derniereConsult(p); S.seances.forEach(function (s) { if (String(s.patient_id) === String(id) && s.date > d) d = s.date; });
        return { id: id, p: p, der: d };
      }).filter(function (x) { return x && (!x.der || x.der < limite); }).sort(function (a, b) { return String(a.der).localeCompare(String(b.der)); });
      c.innerHTML = '<div class="ps-carte"><div class="ps-ligne" style="margin-bottom:10px">Sans consultation ni séance depuis plus de ' + sel('mois', String(S.mois), [['1', '1 mois'], ['2', '2 mois'], ['3', '3 mois'], ['6', '6 mois'], ['12', '12 mois']]) + '<span class="ps-aide">Patients ayant un dossier psychiatrique</span></div>'
        + (L.length ? '<table class="ps-table"><tr><th>Patient</th><th>Téléphone</th><th>Dernière venue</th></tr>' + L.map(function (x) { return '<tr style="cursor:pointer" data-pat="' + esc(x.id) + '"><td><b>' + esc(x.p.name) + '</b></td><td>' + esc(x.p.phone || '') + '</td><td>' + (x.der ? dFr(x.der) + ' (' + Math.round(ecartJours(x.der, auj) / 30) + ' mois)' : '—') + '</td></tr>'; }).join('') + '</table>' : '<div class="ps-aide">Aucun patient perdu de vue.</div>') + '</div>';
      c.querySelector('[data-k="mois"]').onchange = function () { S.mois = +this.value; rendreSuivi(); };
    } else if (S.onglet === 'tarifs') {
      c.innerHTML = '<div class="ps-carte"><h3>Motifs et tarifs (proposés dans la fiche de consultation)</h3><table class="ps-table"><tr><th>Motif</th><th style="width:140px">Tarif</th><th style="width:40px"></th></tr>'
        + tarifs.map(function (t, i) { return '<tr><td>' + inp('t.' + i + '.libelle', t.libelle) + '</td><td>' + inp('t.' + i + '.prix', t.prix, 'montant') + '</td><td><button class="ps-btn danger petit" data-sup="' + i + '">✕</button></td></tr>'; }).join('')
        + '</table><div class="ps-ligne" style="margin-top:10px"><button class="ps-btn sec" data-a="ajout">＋ Motif</button><button class="ps-btn" data-a="sauver">Enregistrer</button></div></div>';
      var lireT = function () { c.querySelectorAll('[data-k^="t."]').forEach(function (el) { var k = el.dataset.k.split('.'); tarifs[+k[1]][k[2]] = el.value; }); };
      c.querySelectorAll('[data-sup]').forEach(function (b) { b.onclick = async function () { lireT(); var t = tarifs.splice(+b.dataset.sup, 1)[0]; if (t && t.id) { try { await q(sb.from('psy_tarifs').delete().eq('id', t.id)); } catch (e) {} } rendreSuivi(); }; });
      c.querySelector('[data-a="ajout"]').onclick = function () { lireT(); tarifs.push({ libelle: '', prix: '', ordre: tarifs.length }); rendreSuivi(); };
      c.querySelector('[data-a="sauver"]').onclick = async function () {
        lireT();
        try {
          for (var i = 0; i < tarifs.length; i++) {
            var t = tarifs[i]; if (!String(t.libelle || '').trim()) continue; var l = { libelle: t.libelle.trim(), prix: t.prix, ordre: i };
            if (t.id) await q(sb.from('psy_tarifs').update(l).eq('id', t.id)); else { var r = await q(sb.from('psy_tarifs').insert(l).select().single()); t.id = r && r.id; }
          }
          motifsPrets = false; toast('Tarifs enregistrés');
        } catch (e) { toast(e.message, 'error'); }
      };
    }
    c.querySelectorAll('[data-pat]').forEach(function (tr) { tr.onclick = function () { ouvrirPatient(tr.dataset.pat, tr.dataset.onglet); }; });
  }

  // ═════════════ Fiche de consultation : examen psychiatrique ═════════════
  var EXAMEN = [
    ['presentation', 'Présentation', ['Adaptée', 'Négligée', 'Bizarre', 'Agitée', 'Ralentie']],
    ['contact', 'Contact', ['Bon', 'Réticent', 'Méfiant', 'Familier', 'Hostile']],
    ['humeur', 'Humeur', ['Euthymique', 'Triste', 'Anxieuse', 'Irritable', 'Exaltée']],
    ['affect', 'Affects', ['Adaptés', 'Émoussés', 'Labiles', 'Discordants']],
    ['discours', 'Discours', ['Normal', 'Pauvre', 'Logorrhée', 'Ralenti']],
    ['pensee', 'Cours de la pensée', ['Organisé', 'Ralenti', 'Accéléré / fuite des idées', 'Désorganisé']],
    ['contenu', 'Contenu de la pensée', ['Sans particularité', 'Idées délirantes', 'Obsessions', 'Idées de dévalorisation']],
    ['perceptions', 'Perceptions', ['Sans hallucination', 'Hallucinations auditives', 'Hallucinations visuelles', 'Autres hallucinations']],
    ['cognition', 'Vigilance et orientation', ['Normales', 'Troubles attentionnels', 'Désorientation']],
    ['insight', 'Conscience des troubles', ['Bonne', 'Partielle', 'Absente']],
    ['risque', 'Risque suicidaire', ['Pas d\'idées', 'Idées passives', 'Idées actives', 'Projet']],
  ];
  function ajouterExamen() {
    if ($('psExamen')) return true;
    var grille = document.querySelector('.consult-vitals'); if (!grille) return false;
    var h = '<div id="psExamen" style="margin:10px 0 4px;background:#faf8ff;border:1px solid #ddd6fe;border-radius:14px;padding:10px 12px">'
      + '<div style="font-size:12px;font-weight:700;color:#4c1d95;text-transform:uppercase;letter-spacing:.8px;margin-bottom:8px">Examen psychiatrique</div>'
      + '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:8px 14px">' + EXAMEN.map(function (x) {
        return '<div style="font-size:12px"><div style="font-weight:600;color:#475569;margin-bottom:4px">' + x[1] + '</div><div style="display:flex;gap:5px;flex-wrap:wrap">' + x[2].map(function (v) {
          return '<button type="button" class="ps-ex" data-ex="' + x[0] + '" data-v="' + esc(v) + '" style="border:1px solid #cbd5e1;background:#fff;border-radius:99px;padding:3px 9px;font:600 11.5px inherit;cursor:pointer;color:#334155">' + esc(v) + '</button>';
        }).join('') + '</div></div>';
      }).join('') + '</div><textarea id="psExNote" rows="2" placeholder="Précisions de l\'examen psychiatrique" style="width:100%;box-sizing:border-box;margin-top:8px;padding:7px 9px;border:1px solid #cbd5e1;border-radius:8px;font:inherit;font-size:13px"></textarea></div>';
    grille.insertAdjacentHTML('afterend', h);
    document.querySelectorAll('#psExamen .ps-ex').forEach(function (b) {
      b.onclick = function () {
        var on = b.dataset.on === '1';
        document.querySelectorAll('#psExamen .ps-ex[data-ex="' + b.dataset.ex + '"]').forEach(function (x) { if (b.dataset.ex !== 'contenu' && b.dataset.ex !== 'perceptions') marquer(x, false); });
        marquer(b, !on);
      };
    });
    return true;
  }
  function marquer(b, on) { b.dataset.on = on ? '1' : ''; b.style.setProperty('background', on ? '#5b3fa0' : '#fff', 'important'); b.style.setProperty('color', on ? '#fff' : '#334155', 'important'); b.style.setProperty('border-color', on ? '#5b3fa0' : '#cbd5e1', 'important'); }
  function lireExamen() {
    var o = {}; document.querySelectorAll('#psExamen .ps-ex[data-on="1"]').forEach(function (b) { (o[b.dataset.ex] = o[b.dataset.ex] || []).push(b.dataset.v); });
    var n = $('psExNote'); if (n && n.value.trim()) o.note = n.value.trim();
    return o;
  }
  function ecrireExamen(o) {
    o = o || {};
    document.querySelectorAll('#psExamen .ps-ex').forEach(function (b) { marquer(b, (o[b.dataset.ex] || []).indexOf(b.dataset.v) >= 0); });
    var n = $('psExNote'); if (n) n.value = o.note || '';
  }
  if (typeof window.getExamChecks === 'function') {
    var getAvant = window.getExamChecks;
    window.getExamChecks = function () { var r = getAvant.apply(this, arguments) || {}; var e = lireExamen(); if (Object.keys(e).length) r._psyExamen = e; return r; };
  }
  var motifsPrets = false;
  async function preparerMotifs(valeur) {
    var s = $('consultMotif'); if (!s) return;
    if (!motifsPrets) {
      var l = await chargerTarifs();
      s.innerHTML = l.filter(function (t) { return String(t.libelle || '').trim(); }).map(function (t) { return '<option value="' + esc(t.libelle) + '" data-prix="' + esc(t.prix || '') + '">' + esc(t.libelle) + '</option>'; }).join('');
      if (!s.__ps) {
        s.__ps = true;
        s.addEventListener('change', function () { var o = s.options[s.selectedIndex], prix = o && o.getAttribute('data-prix'), ch = $('consultPrix'); if (prix !== null && prix !== '' && ch && num(prix) != null) { ch.value = String(num(prix)); ch.dispatchEvent(new Event('input')); } });
      }
      motifsPrets = true;
    }
    if (valeur === undefined) { s.selectedIndex = 0; return; }
    if (valeur && ![].some.call(s.options, function (o) { return o.value === valeur; })) s.insertAdjacentHTML('beforeend', '<option value="' + esc(valeur) + '">' + esc(valeur) + '</option>');
    s.value = valeur || s.options[0].value;
  }
  function ajouterBouton() {
    var ord = document.querySelector('button[onclick="ouvrirOrdonnanceConsult()"]');
    if (!ord || $('btnDossierPsy')) return !!ord;
    var b = document.createElement('button');
    b.id = 'btnDossierPsy'; b.className = 'btn-primary'; b.type = 'button';
    b.style.cssText = 'background:linear-gradient(135deg,#4c1d95,#7c5cc4);box-shadow:0 3px 10px rgba(76,29,149,.3)';
    b.innerHTML = '🧠 Dossier psy'; b.onclick = function () { ouvrirDossier(); };
    ord.parentNode.insertBefore(b, ord);
    return true;
  }
  if (!ajouterBouton()) { var essais = 0, it = setInterval(function () { if (ajouterBouton() || ++essais > 40) clearInterval(it); }, 500); }
  if (typeof window.ouvrirConsultation === 'function') {
    var ouvrirAvant = window.ouvrirConsultation;
    window.ouvrirConsultation = function () { var r = ouvrirAvant.apply(this, arguments); try { ajouterExamen(); ecrireExamen({}); preparerMotifs(); ajouterBouton(); } catch (e) { console.error(e); } return r; };
  }
  if (typeof window.chargerConsultation === 'function') {
    var chargerAvant = window.chargerConsultation;
    window.chargerConsultation = function (cIdx) {
      var r = chargerAvant.apply(this, arguments);
      try { ajouterExamen(); var p = patientCourant(), c = p && p.consultations && p.consultations[cIdx]; ecrireExamen(c && c.examChecks && c.examChecks._psyExamen); preparerMotifs(c ? (c.motif || 'Consultation') : undefined); } catch (e) { console.error(e); }
      return r;
    };
  }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && $('psOverlay') && !document.querySelector('.cabd-v')) fermer(); });

  window.ouvrirDossierPsy = ouvrirDossier;
  window.ouvrirSuiviPsy = ouvrirSuivi;
  window.__psy = { etat: function () { return D; }, coter: coter, maxEchelle: maxEchelle, risqueCssrs: risqueCssrs, prochaineNfs: prochaineNfs, zoneNfs: zoneNfs, prochainsMetab: prochainsMetab, rappelsDe: rappelsDe, ECHELLES: ECHELLES };
})();
