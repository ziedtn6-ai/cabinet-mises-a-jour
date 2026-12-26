/* ═══════════════════════════════════════════════════════════════════
 *  Cabinet de gynécologie-obstétrique
 *  • Suivi de grossesse : DDR, datation par la longueur cranio-caudale (Robinson), terme (40 SA) et dépassement (41 SA),
 *    âge gestationnel du jour, calendrier des examens et échographies (fait / à faire / en retard), Rhésus négatif et
 *    prévention anti-D à 28 SA, visites prénatales (poids, TA, hauteur utérine, BCF, protéinurie) avec alertes
 *    (HTA gravidique, suspicion de prééclampsie, HU discordante, BCF anormal), prise de poids selon l'IMC (IOM 2009),
 *    HGPO 75 g (seuils IADPSG), échographies avec poids fœtal estimé (Hadlock), issue de la grossesse.
 *  • Gynécologie : gestité/parité, groupe sanguin, contraception avec échéance, dépistage du cancer du col
 *    (cytologie 25-29 ans, test HPV 30-65 ans) et du sein (mammographie 50-74 ans), ménopause.
 *  • Documents : certificat de grossesse (français et arabe), demande des examens de la période, lettre pour la maternité.
 *  • « Suivi des grossesses » : grossesses en cours, alertes, termes proches, dépistages à faire, motifs et tarifs.
 *  Chargé si la spécialité est la gynécologie ou l'obstétrique (version médicale ou chirurgie).
 *  Données : gyneco_dossiers (une ligne par patiente), gyneco_tarifs. Secrétaire : aucun accès.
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

  // ═════════════ Calculs obstétricaux ═════════════
  // Âge gestationnel d'après la longueur cranio-caudale (Robinson et Fleming) : jours = 8,052 × √LCC(mm) + 23,73 — valable de 15 à 95 mm
  function agLcc(lcc) { return lcc && lcc >= 10 && lcc <= 95 ? 8.052 * Math.sqrt(lcc) + 23.73 : null; }
  // Date de début de grossesse (DDG) : par l'échographie du 1er trimestre si la LCC est connue (référence), sinon DDR + 14 jours
  function datation(g) {
    var parDdr = g.ddr ? ajouterJours(g.ddr, 14) : null, parEcho = null, ecart = null;
    var ag = agLcc(num(g.lcc));
    if (ag && g.date_lcc) parEcho = ajouterJours(g.date_lcc, -Math.round(ag) + 14);
    if (parDdr && parEcho) ecart = ecartJours(parDdr, parEcho);
    var ddg = parEcho || parDdr;
    if (!ddg) return null;
    return { ddg: ddg, source: parEcho ? 'echo' : 'ddr', ecart: ecart, terme: ajouterJours(ddg, 266), depassement: ajouterJours(ddg, 273), ddrCorrigee: ajouterJours(ddg, -14) };
  }
  function saAu(g, date) {
    var d = datation(g); if (!d) return null;
    var j = ecartJours(d.ddrCorrigee, date || aujourdhui());
    return { jours: j, sa: Math.floor(j / 7), j: j - 7 * Math.floor(j / 7), texte: Math.floor(j / 7) + ' SA + ' + (j - 7 * Math.floor(j / 7)) + ' j' };
  }
  function trimestre(sa) { return sa < 14 ? 1 : sa < 28 ? 2 : 3; }
  // Poids fœtal estimé, Hadlock (PC, PA, LF en cm) : log10(EPF) = 1,326 − 0,00326 × PA × LF + 0,0107 × PC + 0,0438 × PA + 0,158 × LF
  function hadlock(pc, pa, lf) { return pc && pa && lf ? Math.pow(10, 1.326 - 0.00326 * pa * lf + 0.0107 * pc + 0.0438 * pa + 0.158 * lf) : null; }
  // Prise de poids recommandée selon l'IMC avant la grossesse (IOM 2009), grossesse unique
  function priseRecommandee(imc) { if (!imc) return null; return imc < 18.5 ? [12.5, 18] : imc < 25 ? [11.5, 16] : imc < 30 ? [7, 11.5] : [5, 9]; }
  // HGPO 75 g (IADPSG, CNGOF 2010) : diabète gestationnel si à jeun ≥ 0,92, à 1 h ≥ 1,80 ou à 2 h ≥ 1,53 g/L
  function hgpo(j0, h1, h2) {
    var v = [[j0, 0.92, 'à jeun'], [h1, 1.80, 'à 1 h'], [h2, 1.53, 'à 2 h']].filter(function (x) { return num(x[0]) != null; });
    if (!v.length) return null;
    var hors = v.filter(function (x) { return num(x[0]) >= x[1]; }).map(function (x) { return x[2] + ' ' + fr(x[0]) + ' g/L (≥ ' + x[1].toFixed(2).replace('.', ',') + ')'; });
    return { dg: hors.length > 0, hors: hors };
  }
  function glycemieT1(g) { var v = num(g); if (v == null) return null; return v >= 1.26 ? 'Diabète préexistant probable (≥ 1,26 g/L)' : v >= 0.92 ? 'Diabète gestationnel précoce (≥ 0,92 g/L)' : 'Normale (< 0,92 g/L)'; }
  // Alertes d'une visite prénatale
  function alertesVisite(v, sa) {
    var a = [], tas = num(v.tas), tad = num(v.tad), hu = num(v.hu), bcf = num(v.bcf), prot = String(v.proteinurie || '');
    var protPos = /\+/.test(prot) && prot !== 'traces';
    if ((tas == null || tas < 30) && (tad == null || tad < 20)) { if (tas != null) tas = Math.round(tas * 10); if (tad != null) tad = Math.round(tad * 10); }   // saisie en cmHg : 16/11 → 160/110
    if ((tas != null && tas >= 160) || (tad != null && tad >= 110)) a.push(['rouge', 'HTA sévère (≥ 160/110) : avis obstétrical urgent']);
    else if ((tas != null && tas >= 140) || (tad != null && tad >= 90)) a.push([protPos && sa >= 20 ? 'rouge' : 'orange', protPos && sa >= 20 ? 'Suspicion de prééclampsie : TA ≥ 140/90 avec protéinurie' : sa >= 20 ? 'HTA gravidique à confirmer : TA ≥ 140/90' : 'HTA à contrôler : TA ≥ 140/90 avant 20 SA (HTA chronique ?)']);
    if (protPos && !((tas != null && tas >= 140) || (tad != null && tad >= 90))) a.push(['orange', 'Protéinurie ' + prot + ' : quantifier (rapport protéines/créatinine) et rechercher une infection urinaire']);
    if (hu != null && sa >= 20 && sa <= 36 && Math.abs(hu - sa) > 3) a.push(['orange', 'Hauteur utérine discordante : ' + fr(hu) + ' cm à ' + sa + ' SA (attendu ≈ ' + sa + ' ± 3 cm) : contrôle échographique (croissance, liquide)']);
    if (bcf != null && (bcf < 110 || bcf > 160)) a.push(['rouge', 'BCF anormal : ' + bcf + '/min (hors de 110-160)']);
    if (v.maf === 'diminués' && sa >= 24) a.push(['rouge', 'MAF diminués : enregistrement du rythme cardiaque fœtal']);
    return a;
  }

  // ═════════════ Calendrier de suivi ═════════════
  // [id, libellé, de (SA), à (SA), condition]
  var CALENDRIER = [
    ['bilan_t1', 'Bilan du 1er trimestre : groupe ABO-Rhésus (2 déterminations), RAI, toxoplasmose, rubéole, syphilis, Ag HBs, VIH (proposé), glycémie à jeun, NFS, ECBU', 6, 15, null],
    ['echo_t1', 'Échographie du 1er trimestre (datation, clarté nucale)', 11, 14, null],
    ['depistage_t21', 'Dépistage combiné de la trisomie 21 (marqueurs sériques)', 11, 14, null],
    ['echo_t2', 'Échographie morphologique du 2e trimestre', 20, 25, null],
    ['hgpo', 'HGPO 75 g (dépistage du diabète gestationnel)', 24, 29, null],
    ['bilan_6m', 'NFS et RAI du 6e mois', 24, 29, null],
    ['anti_d', 'Prévention anti-D (Rhésus négatif)', 28, 29, 'rhneg'],
    ['echo_t3', 'Échographie du 3e trimestre (croissance, présentation, placenta)', 30, 35, null],
    ['anesthesie', 'Consultation d\'anesthésie', 32, 37, null],
    ['strepto_b', 'Prélèvement vaginal (streptocoque B)', 35, 38, null],
    ['toxo_mensuelle', 'Sérologie toxoplasmose mensuelle (non immune)', 6, 42, 'toxoneg'],
  ];
  function examensApplicables(g, dossier) {
    var rhneg = (dossier.atcd || {}).rh === 'negatif';
    return CALENDRIER.filter(function (e) { return !e[4] || (e[4] === 'rhneg' && rhneg) || (e[4] === 'toxoneg' && g.toxo === 'non_immune'); });
  }
  function etatExamen(e, g, sa) {
    var x = (g.examens || {})[e[0]] || {};
    if (e[0] === 'toxo_mensuelle') {
      var der = x.date; if (!der) return { etat: sa >= e[2] ? 'a_faire' : 'a_venir', x: x };
      var j = ecartJours(der, aujourdhui()); return { etat: j > 35 ? 'retard' : j > 28 ? 'a_faire' : 'fait', x: x, prochain: ajouterJours(der, 30) };
    }
    if (x.date) return { etat: 'fait', x: x };
    if (sa == null) return { etat: 'a_venir', x: x };
    return { etat: sa >= e[3] ? 'retard' : sa >= e[2] ? 'a_faire' : 'a_venir', x: x };
  }
  function grossesseEnCours(d) { return (d.grossesses || []).filter(function (g) { return g.statut !== 'terminee'; })[0] || null; }

  // ═════════════ Dépistages gynécologiques ═════════════
  var CONTRACEPTIONS = [['', 'Aucune'], ['pilule_combinee', 'Pilule œstroprogestative'], ['pilule_progestative', 'Pilule progestative'], ['diu_cuivre', 'DIU au cuivre'], ['diu_hormonal', 'DIU hormonal (lévonorgestrel)'],
    ['implant', 'Implant (étonogestrel)'], ['injection', 'Injection progestative'], ['preservatif', 'Préservatif'], ['naturelle', 'Méthode naturelle'], ['sterilisation', 'Stérilisation'], ['autre', 'Autre']];
  var DUREE_DEFAUT = { diu_cuivre: 5, diu_hormonal: 5, implant: 3 };
  function echeanceContraception(c) { if (!c || !c.debut) return null; var a = num(c.duree); if (a) return ajouterMois(c.debut, Math.round(a * 12)); if (c.methode === 'injection') return ajouterJours(c.debut, 84); return null; }
  // Col (HAS) : cytologie à 25-29 ans (2 à 1 an d'intervalle puis tous les 3 ans), test HPV tous les 5 ans de 30 à 65 ans ; sein : mammographie tous les 2 ans de 50 à 74 ans
  function prochainsDepistages(dossier, age) {
    var L = dossier.depistages || [], r = [];
    var der = function (types) { return L.filter(function (x) { return types.indexOf(x.type) >= 0 && x.date; }).sort(function (a, b) { return b.date.localeCompare(a.date); })[0]; };
    if (age != null && age >= 25 && age <= 65 && !dossier.hysterectomie) {
      var dc = der(['frottis', 'hpv']);
      var intervalle = age >= 30 ? (dc && dc.type === 'hpv' && /n[ée]g/i.test(dc.resultat || '') ? 60 : 36) : 36;
      if (dc && /anormal|positif|asc-?us|asc-?h|lsil|hsil|agc|carcinome/i.test(dc.resultat || '')) r.push({ type: 'col', libelle: 'Col : résultat anormal le ' + dFr(dc.date) + ' — suivi à organiser', date: dc.date, urgent: true });
      else r.push({ type: 'col', libelle: age >= 30 ? 'Test HPV (dépistage du col)' : 'Frottis (cytologie)', date: dc ? ajouterMois(dc.date, intervalle) : aujourdhui(), dernier: dc });
    }
    if (age != null && age >= 50 && age <= 74) {
      var dm = der(['mammo']);
      r.push({ type: 'sein', libelle: 'Mammographie de dépistage', date: dm ? ajouterMois(dm.date, 24) : aujourdhui(), dernier: dm });
    }
    var c = dossier.contraception || {}, ec = echeanceContraception(c);
    if (ec) r.push({ type: 'contraception', libelle: (CONTRACEPTIONS.filter(function (x) { return x[0] === c.methode; })[0] || ['', 'Contraception'])[1] + ' : ' + (c.methode === 'injection' ? 'prochaine injection' : 'retrait ou changement'), date: ec });
    return r;
  }

  // ═════════════ Référentiels ═════════════
  var TARIFS_DEFAUT = [['Consultation', ''], ['Contrôle', '0'], ['Consultation prénatale', ''], ['Échographie obstétricale', ''], ['Échographie pelvienne', ''], ['Frottis cervico-vaginal', ''],
    ['Pose de DIU', ''], ['Pose d\'implant', ''], ['Consultation post-natale', ''], ['Certificat', '']];
  var TYPES_ECHO = [['t1', 'Échographie du 1er trimestre'], ['t2', 'Échographie morphologique (2e trimestre)'], ['t3', 'Échographie du 3e trimestre'], ['croissance', 'Échographie de croissance'], ['autre', 'Autre échographie']];
  var TYPES_DEP = [['frottis', 'Frottis (cytologie)'], ['hpv', 'Test HPV'], ['mammo', 'Mammographie'], ['echo_pelv', 'Échographie pelvienne'], ['echo_mam', 'Échographie mammaire'], ['autre', 'Autre']];
  var MODES = ['Voie basse spontanée', 'Voie basse instrumentale', 'Césarienne programmée', 'Césarienne en urgence', 'Fausse couche', 'Interruption de grossesse', 'Grossesse extra-utérine', 'Mort fœtale in utero'];

  // ═════════════ Données ═════════════
  var G0 = null, H = null, tarifs = null;
  async function chargerTarifs() {
    if (tarifs) return tarifs;
    try {
      var l = await q(sb.from('gyneco_tarifs').select('*').order('ordre'));
      if (!l || !l.length) { await q(sb.from('gyneco_tarifs').insert(TARIFS_DEFAUT.map(function (t, i) { return { libelle: t[0], prix: t[1], ordre: i }; }))); l = await q(sb.from('gyneco_tarifs').select('*').order('ordre')); }
      tarifs = l || [];
    } catch (e) { tarifs = TARIFS_DEFAUT.map(function (t, i) { return { libelle: t[0], prix: t[1], ordre: i }; }); }
    return tarifs;
  }
  function normDossier(s, pid) {
    s = s || { patient_id: pid };
    s.atcd = s.atcd || {}; s.contraception = s.contraception || {}; s.menopause = s.menopause || {};
    if (!Array.isArray(s.depistages)) s.depistages = []; if (!Array.isArray(s.grossesses)) s.grossesses = [];
    s.grossesses.forEach(function (g) { g.visites = g.visites || []; g.echos = g.echos || []; g.examens = g.examens || {}; g.issue = g.issue || {}; });
    return s;
  }
  async function chargerDossier(pid) { return normDossier(((await q(sb.from('gyneco_dossiers').select('*').eq('patient_id', pid))) || [])[0], pid); }
  async function sauver() {
    var s = G0.dossier, l = { patient_id: G0.p.id, maj: aujourdhui() };
    ['atcd', 'contraception', 'menopause', 'depistages', 'grossesses', 'hysterectomie'].forEach(function (k) { l[k] = s[k]; });
    if (s.id) await q(sb.from('gyneco_dossiers').update(l).eq('id', s.id));
    else { var r = await q(sb.from('gyneco_dossiers').insert(l).select().single()); s.id = r && r.id; }
    cacheFiche[G0.p.id] = s; badgeFiche();
  }

  // ═════════════ Styles et cadre ═════════════
  var CSS = '#gyOverlay{position:fixed;inset:0;z-index:2147483000;background:rgba(15,23,42,.45);display:flex;justify-content:center;padding:18px;font-family:inherit}'
    + '#gyOverlay .gy-boite{background:#f8fafc;border-radius:18px;width:min(1400px,100%);display:flex;flex-direction:column;overflow:hidden;box-shadow:0 30px 80px rgba(0,0,0,.25)}'
    + '.gy-tete{display:flex;align-items:center;gap:14px;padding:14px 22px;background:#fff;border-bottom:1px solid #e2e8f0;flex-wrap:wrap}'
    + '.gy-tete h2{font-size:19px;color:#6b21a8;margin:0}.gy-pat{color:#475569;font-size:13.5px}'
    + '.gy-onglets{display:flex;gap:6px;flex-wrap:wrap}.gy-onglet{border:0;background:#faf5ff;color:#3b0764;padding:8px 14px;border-radius:20px;font:600 13px inherit;cursor:pointer}'
    + '.gy-onglet.on{background:#7e22ce;color:#fff}'
    + '.gy-fermer{margin-left:auto;border:0;background:#eef2f7;width:36px;height:36px;border-radius:50%;font-size:18px;cursor:pointer;color:#334155}'
    + '.gy-corps{flex:1;overflow:auto;padding:18px 22px}'
    + '.gy-carte{background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:16px 18px;margin-bottom:16px}'
    + '.gy-carte h3{margin:0 0 12px;font-size:13.5px;color:#6b21a8;text-transform:uppercase;letter-spacing:.6px}'
    + '.gy-grille{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:10px 14px}'
    + '.gy-champ{display:flex;flex-direction:column;gap:4px;font-size:12px;color:#475569;font-weight:600}'
    + '.gy-in{padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;font:inherit;font-size:13.5px;color:#0f172a;background:#fff;font-weight:400;min-width:0}'
    + 'textarea.gy-in{resize:vertical;line-height:1.45}'
    + '.gy-btn{border:0;background:#7e22ce;color:#fff;padding:9px 16px;border-radius:10px;font:600 13px inherit;cursor:pointer}'
    + '.gy-btn.sec{background:#faf5ff;color:#6b21a8}.gy-btn.danger{background:#fdecea;color:#b91c1c}.gy-btn.petit{padding:5px 10px;font-size:12px}'
    + '.gy-ligne{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.gy-aide{font-size:12.5px;color:#64748b}'
    + '.gy-badge{display:inline-block;padding:3px 10px;border-radius:99px;font-size:11.5px;font-weight:700}'
    + '.gy-badge.vert{background:#dcfce7;color:#166534}.gy-badge.orange{background:#ffedd5;color:#9a3412}.gy-badge.rouge{background:#fee2e2;color:#b91c1c}.gy-badge.violet{background:#f3e8ff;color:#6b21a8}.gy-badge.gris{background:#eef2f7;color:#475569}'
    + '.gy-table{width:100%;border-collapse:collapse;font-size:13px}.gy-table th{text-align:left;font-size:11.5px;color:#64748b;padding:6px;border-bottom:1px solid #e2e8f0}'
    + '.gy-table td{padding:6px;border-bottom:1px solid #f1f5f9;vertical-align:middle}.gy-table .gy-in{width:100%;box-sizing:border-box;padding:6px 8px;font-size:12.5px}'
    + '.gy-res{background:#faf5ff;border:1px solid #e9d5ff;border-radius:12px;padding:12px 14px;font-size:13.5px;color:#3b0764;margin-top:10px;line-height:1.6}'
    + '.gy-alerte{background:#fff7ed;border:1px solid #fed7aa;color:#9a3412;border-radius:10px;padding:8px 12px;font-size:13px;margin-top:8px}'
    + '.gy-alerte.rouge{background:#fef2f2;border-color:#fecaca;color:#b91c1c}.gy-ok{background:#f0fdf4;border:1px solid #bbf7d0;color:#166534;border-radius:10px;padding:8px 12px;font-size:13px;margin-top:8px}'
    + '.gy-frise{display:flex;height:12px;border-radius:99px;overflow:hidden;background:#f1f5f9;margin:10px 0 4px;position:relative}.gy-frise span{display:block;height:100%}'
    + '.gy-curseur{position:absolute;top:-4px;width:4px;height:20px;background:#3b0764;border-radius:2px}';
  function injecterCss() { if ($('gyCss')) return; var st = document.createElement('style'); st.id = 'gyCss'; st.textContent = CSS; document.head.appendChild(st); }
  function overlay(titre, sous, ongl, actif) {
    fermer(); injecterCss();
    var o = document.createElement('div'); o.id = 'gyOverlay';
    o.innerHTML = '<div class="gy-boite"><div class="gy-tete"><h2>' + titre + '</h2><span class="gy-pat">' + (sous || '') + '</span><div class="gy-onglets">'
      + ongl.map(function (x) { return '<button class="gy-onglet' + (x[0] === actif ? ' on' : '') + '" data-o="' + x[0] + '">' + x[1] + '</button>'; }).join('')
      + '</div><button class="gy-fermer" title="Fermer">✕</button></div><div class="gy-corps" id="gyCorps"></div></div>';
    document.body.appendChild(o);
    o.querySelector('.gy-fermer').onclick = fermer;
    o.addEventListener('mousedown', function (e) { if (e.target === o) fermer(); });
    return o;
  }
  function fermer() { var o = $('gyOverlay'); if (o) o.remove(); }
  function onglets(o, f) { o.querySelectorAll('.gy-onglet').forEach(function (b) { b.onclick = function () { o.querySelectorAll('.gy-onglet').forEach(function (x) { x.classList.toggle('on', x === b); }); f(b.dataset.o); }; }); }
  var champ = function (lib, html, large) { return '<label class="gy-champ"' + (large ? ' style="grid-column:1/-1"' : '') + '>' + lib + html + '</label>'; };
  var inp = function (k, v, ph, type, st) { return '<input class="gy-in" data-k="' + k + '" value="' + esc(v == null ? '' : v) + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : '') + (type ? ' type="' + type + '"' : '') + (st ? ' style="' + st + '"' : '') + '>'; };
  var sel = function (k, v, opts, st) { return '<select class="gy-in" data-k="' + k + '"' + (st ? ' style="' + st + '"' : '') + '>' + opts.map(function (o) { var val = Array.isArray(o) ? o[0] : o, lib = Array.isArray(o) ? o[1] : o; return '<option value="' + esc(val) + '"' + (String(val) === String(v == null ? '' : v) ? ' selected' : '') + '>' + esc(lib === '' ? '—' : lib) + '</option>'; }).join('') + '</select>'; };
  var txt = function (k, v, rows, ph) { return '<textarea class="gy-in" data-k="' + k + '" rows="' + (rows || 3) + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : '') + '>' + esc(v || '') + '</textarea>'; };
  function val(c, k) { var el = c.querySelector('[data-k="' + k + '"]'); return !el ? '' : el.value; }
  function courbe(points, unite, attendu) {
    if (points.length < 2) return '';
    var W = 560, Hh = 150, P = 28, xs = points.map(function (p) { return p.x; }), vals = points.map(function (p) { return p.y; });
    var xmin = Math.min.apply(null, xs), xmax = Math.max.apply(null, xs) || 1, ymin = Math.min.apply(null, vals) * 0.9, ymax = Math.max.apply(null, vals) * 1.1 || 1;
    if (attendu) attendu.forEach(function (a) { ymin = Math.min(ymin, a[1]); ymax = Math.max(ymax, a[1]); });
    var x = function (v) { return P + (v - xmin) / ((xmax - xmin) || 1) * (W - 2 * P); }, y = function (v) { return Hh - P - (v - ymin) / ((ymax - ymin) || 1) * (Hh - 2 * P); };
    return '<svg viewBox="0 0 ' + W + ' ' + Hh + '" style="width:100%;max-width:600px;background:#fff;border:1px solid #e2e8f0;border-radius:10px;margin-top:8px">'
      + (attendu ? '<polyline fill="none" stroke="#c4b5fd" stroke-width="2" stroke-dasharray="5 4" points="' + attendu.map(function (a) { return x(a[0]) + ',' + y(a[1]); }).join(' ') + '"/>' : '')
      + '<polyline fill="none" stroke="#7e22ce" stroke-width="2.5" points="' + points.map(function (p) { return x(p.x) + ',' + y(p.y); }).join(' ') + '"/>'
      + points.map(function (p) { return '<circle cx="' + x(p.x) + '" cy="' + y(p.y) + '" r="4" fill="#7e22ce"/><text x="' + x(p.x) + '" y="' + (y(p.y) - 8) + '" font-size="11" text-anchor="middle" fill="#334155">' + esc(fr(p.y)) + '</text><text x="' + x(p.x) + '" y="' + (Hh - 8) + '" font-size="10" text-anchor="middle" fill="#64748b">' + esc(p.lib) + '</text>'; }).join('')
      + '<text x="6" y="14" font-size="10" fill="#64748b">' + esc(unite || '') + '</text></svg>';
  }

  // ═════════════ Dossier gynéco-obstétrical ═════════════
  var ONGLETS = [['grossesse', 'Grossesse'], ['visites', 'Visites prénatales'], ['examens', 'Examens et échographies'], ['gyneco', 'Gynécologie'], ['documents', 'Documents']];
  async function ouvrirDossier(onglet) {
    var p = patientCourant(); if (!p) { toast('Ouvrez d\'abord la fiche d\'une patiente', 'error'); return; }
    var o = overlay('🤰 Dossier gynéco-obstétrical', esc(p.name) + (p.age ? ' — ' + esc(p.age) + ' ans' : ''), ONGLETS, onglet || 'grossesse');
    $('gyCorps').innerHTML = '<div class="gy-aide">Chargement…</div>';
    try { var r = await Promise.all([chargerDossier(p.id), chargerTarifs()]); G0 = { p: p, dossier: r[0], onglet: onglet || 'grossesse' }; }
    catch (e) { $('gyCorps').innerHTML = '<div class="gy-alerte">Dossier non chargé : ' + esc(e.message) + '</div>'; return; }
    onglets(o, function (k) { G0.onglet = k; rendre(); });
    rendre();
  }
  function rendre() { var c = $('gyCorps'); if (!c || !G0) return; ({ grossesse: vueGrossesse, visites: vueVisites, examens: vueExamens, gyneco: vueGyneco, documents: vueDocuments })[G0.onglet](c); }
  async function enregistrer(msg, vue) { try { await sauver(); toast(msg); vue($('gyCorps')); } catch (e) { toast('Non enregistré : ' + e.message, 'error'); } }
  function sansGrossesse(c) {
    c.innerHTML = '<div class="gy-carte gy-aide">Aucune grossesse en cours. Déclarez-la dans l\'onglet « Grossesse ».</div>';
  }
  function frise(sa) {
    var pct = Math.max(0, Math.min(100, sa.jours / 287 * 100));
    return '<div class="gy-frise"><span style="width:' + (14 / 41 * 100) + '%;background:#e9d5ff"></span><span style="width:' + (14 / 41 * 100) + '%;background:#d8b4fe"></span><span style="flex:1;background:#c084fc"></span><div class="gy-curseur" style="left:calc(' + pct + '% - 2px)"></div></div>'
      + '<div class="gy-ligne gy-aide" style="justify-content:space-between"><span>1er trimestre</span><span>2e trimestre (14 SA)</span><span>3e trimestre (28 SA)</span><span>41 SA</span></div>';
  }

  // ── Grossesse ──
  function vueGrossesse(c) {
    var D = G0.dossier, g = grossesseEnCours(D), A = D.atcd, anciennes = D.grossesses.filter(function (x) { return x.statut === 'terminee'; });
    var h = '<div class="gy-carte"><h3>Antécédents obstétricaux et groupe sanguin</h3><div class="gy-grille">'
      + champ('Gestité (G)', inp('a.gestite', A.gestite)) + champ('Parité (P)', inp('a.parite', A.parite)) + champ('Fausses couches / IVG', inp('a.avortements', A.avortements)) + champ('Césariennes', inp('a.cesariennes', A.cesariennes))
      + champ('Groupe ABO', sel('a.groupe', A.groupe, ['', 'A', 'B', 'AB', 'O'])) + champ('Rhésus', sel('a.rh', A.rh, [['', '—'], ['positif', 'Positif'], ['negatif', 'Négatif']]))
      + champ('Antécédents obstétricaux notables', txt('a.notes', A.notes, 2, 'prééclampsie, diabète gestationnel, hémorragie de la délivrance, prématurité…'), true) + '</div>'
      + '<div class="gy-ligne" style="justify-content:flex-end;margin-top:10px"><button class="gy-btn sec" data-a="sauverA">Enregistrer</button></div></div>';
    if (!g) {
      h += '<div class="gy-carte"><h3>Déclarer une grossesse</h3><div class="gy-grille">' + champ('Date des dernières règles (DDR)', inp('n.ddr', '', '', 'date'))
        + champ('LCC à l\'échographie (mm), si faite', inp('n.lcc', '', 'ex. 45')) + champ('Date de cette échographie', inp('n.date_lcc', '', '', 'date')) + champ('Grossesse', sel('n.nb', 'unique', [['unique', 'Unique'], ['gemellaire', 'Gémellaire']])) + '</div>'
        + '<div class="gy-ligne" style="justify-content:flex-end;margin-top:10px"><button class="gy-btn" data-a="nouvelle">＋ Déclarer la grossesse</button></div></div>';
    } else {
      var d = datation(g), sa = saAu(g);
      h += '<div class="gy-carte"><h3>Grossesse en cours</h3>'
        + (sa ? '<div class="gy-res"><b style="font-size:20px">' + esc(sa.texte) + '</b> — ' + trimestre(sa.sa) + (trimestre(sa.sa) === 1 ? 'er' : 'e') + ' trimestre' + (g.nb === 'gemellaire' ? ' · <b>gémellaire</b>' : '')
          + '<br>Début de grossesse : <b>' + dFr(d.ddg) + '</b> (' + (d.source === 'echo' ? 'datée par l\'échographie du 1er trimestre' : 'd\'après la DDR') + ')'
          + '<br>Terme (40 SA) : <b>' + dFr(d.terme) + '</b> · Dépassement de terme (41 SA) : <b>' + dFr(d.depassement) + '</b>' + frise(sa) + '</div>' : '')
        + (d && d.ecart != null && Math.abs(d.ecart) > 5 ? '<div class="gy-alerte">Écart de ' + Math.abs(d.ecart) + ' jours entre la DDR et l\'échographie : la datation par la LCC fait référence.</div>' : '')
        + (num(g.lcc) && !agLcc(num(g.lcc)) ? '<div class="gy-alerte">LCC hors de la plage de datation (10-95 mm) : datation d\'après la DDR.</div>' : '')
        + (A.rh === 'negatif' ? '<div class="gy-alerte">Rhésus négatif : RAI au 6e mois et prévention anti-D vers 28 SA (et après tout saignement ou geste à risque).</div>' : '')
        + '<div class="gy-grille" style="margin-top:12px">' + champ('DDR', inp('g.ddr', g.ddr, '', 'date')) + champ('LCC (mm)', inp('g.lcc', g.lcc)) + champ('Date de l\'échographie de datation', inp('g.date_lcc', g.date_lcc, '', 'date'))
        + champ('Grossesse', sel('g.nb', g.nb, [['unique', 'Unique'], ['gemellaire', 'Gémellaire']])) + champ('Toxoplasmose', sel('g.toxo', g.toxo, [['', '—'], ['immune', 'Immune'], ['non_immune', 'Non immune'], ['seroconversion', 'Séroconversion']]))
        + champ('Rubéole', sel('g.rubeole', g.rubeole, [['', '—'], ['immune', 'Immune'], ['non_immune', 'Non immune']]))
        + champ('Poids avant la grossesse (kg)', inp('g.poids_avant', g.poids_avant)) + champ('Taille (cm)', inp('g.taille', g.taille))
        + champ('Facteurs de risque', txt('g.risques', g.risques, 2, 'âge, HTA, diabète, obésité, utérus cicatriciel, antécédents…'), true) + '</div>'
        + '<div class="gy-ligne" style="justify-content:flex-end;margin-top:10px"><button class="gy-btn" data-a="sauverG">Enregistrer</button></div></div>'
        + '<div class="gy-carte"><h3>Issue de la grossesse</h3><div class="gy-grille">' + champ('Date', inp('i.date', g.issue.date, '', 'date')) + champ('Issue', sel('i.mode', g.issue.mode, [''].concat(MODES)))
        + champ('Terme', inp('i.terme', g.issue.terme, 'ex. 39 SA + 2 j')) + champ('Sexe', sel('i.sexe', g.issue.sexe, [['', '—'], ['F', 'Fille'], ['M', 'Garçon']])) + champ('Poids de naissance (g)', inp('i.poids', g.issue.poids))
        + champ('Apgar', inp('i.apgar', g.issue.apgar, 'ex. 9/10')) + champ('Maternité', inp('i.lieu', g.issue.lieu)) + champ('Remarques', txt('i.note', g.issue.note, 2), true) + '</div>'
        + '<div class="gy-ligne" style="justify-content:flex-end;margin-top:10px"><button class="gy-btn sec" data-a="terminer">Clore la grossesse</button></div></div>';
    }
    if (anciennes.length) h += '<div class="gy-carte"><h3>Grossesses précédentes suivies au cabinet</h3><table class="gy-table"><tr><th>Date</th><th>Issue</th><th>Terme</th><th>Enfant</th><th>Visites</th></tr>'
      + anciennes.map(function (x) { return '<tr><td>' + dFr(x.issue.date) + '</td><td>' + esc(x.issue.mode || '') + '</td><td>' + esc(x.issue.terme || '') + '</td><td>' + esc([x.issue.sexe === 'F' ? 'Fille' : x.issue.sexe === 'M' ? 'Garçon' : '', x.issue.poids ? x.issue.poids + ' g' : ''].filter(Boolean).join(', ')) + '</td><td>' + x.visites.length + '</td></tr>'; }).join('') + '</table></div>';
    c.innerHTML = h;
    var lireA = function () { ['gestite', 'parite', 'avortements', 'cesariennes', 'groupe', 'rh', 'notes'].forEach(function (k) { A[k] = val(c, 'a.' + k); }); };
    c.querySelector('[data-a="sauverA"]').onclick = function () { lireA(); enregistrer('Antécédents enregistrés', vueGrossesse); };
    var bn = c.querySelector('[data-a="nouvelle"]');
    if (bn) bn.onclick = function () {
      var n = { id: uid(), ddr: val(c, 'n.ddr'), lcc: val(c, 'n.lcc').replace(',', '.'), date_lcc: val(c, 'n.date_lcc'), nb: val(c, 'n.nb'), statut: 'en_cours', visites: [], echos: [], examens: {}, issue: {} };
      if (!n.ddr && !(n.lcc && n.date_lcc)) { toast('Indiquez la DDR ou la LCC avec sa date', 'error'); return; }
      lireA(); D.grossesses.push(n);
      if (num(A.gestite) != null) A.gestite = String(num(A.gestite) + 1); else A.gestite = '1';
      enregistrer('Grossesse déclarée', vueGrossesse);
    };
    var lireG = function () {
      ['ddr', 'date_lcc', 'nb', 'toxo', 'rubeole', 'risques'].forEach(function (k) { g[k] = val(c, 'g.' + k); });
      ['lcc', 'poids_avant', 'taille'].forEach(function (k) { g[k] = val(c, 'g.' + k).replace(',', '.'); });
      ['date', 'mode', 'terme', 'sexe', 'poids', 'apgar', 'lieu', 'note'].forEach(function (k) { g.issue[k] = val(c, 'i.' + k); });
    };
    var bg = c.querySelector('[data-a="sauverG"]');
    if (bg) bg.onclick = function () { lireA(); lireG(); enregistrer('Grossesse enregistrée', vueGrossesse); };
    var bt = c.querySelector('[data-a="terminer"]');
    if (bt) bt.onclick = function () {
      lireA(); lireG();
      if (!g.issue.date || !g.issue.mode) { toast('Indiquez la date et l\'issue', 'error'); return; }
      if (!confirm('Clore cette grossesse (' + g.issue.mode + ' le ' + dFr(g.issue.date) + ') ?')) return;
      g.statut = 'terminee';
      if (/voie basse|c[ée]sarienne/i.test(g.issue.mode)) { A.parite = String((num(A.parite) || 0) + 1); if (/c[ée]sarienne/i.test(g.issue.mode)) A.cesariennes = String((num(A.cesariennes) || 0) + 1); }
      else if (/fausse|interruption/i.test(g.issue.mode)) A.avortements = String((num(A.avortements) || 0) + 1);
      enregistrer('Grossesse close', vueGrossesse);
    };
  }

  // ── Visites prénatales ──
  function vueVisites(c) {
    var g = grossesseEnCours(G0.dossier); if (!g) return sansGrossesse(c);
    var sa = saAu(g), poidsAvant = num(g.poids_avant), taille = num(g.taille), imc = poidsAvant && taille ? poidsAvant / Math.pow(taille / 100, 2) : null, rec = priseRecommandee(imc);
    var V = g.visites.slice().sort(function (a, b) { return a.date.localeCompare(b.date); }), der = V[V.length - 1];
    var h = '<div class="gy-carte"><h3>Nouvelle visite' + (sa ? ' — ' + esc(sa.texte) : '') + '</h3><div class="gy-grille">' + champ('Date', inp('date', aujourdhui(), '', 'date'))
      + champ('Poids (kg)', inp('poids', '')) + champ('TA systolique', inp('tas', '', 'mmHg')) + champ('TA diastolique', inp('tad', '', 'mmHg')) + champ('Hauteur utérine (cm)', inp('hu', ''))
      + champ('BCF (/min)', inp('bcf', '')) + champ('Mouvements actifs fœtaux', sel('maf', '', [['', '—'], ['présents', 'Présents'], ['diminués', 'Diminués']]))
      + champ('Protéinurie (bandelette)', sel('proteinurie', '', [['', '—'], ['négative', 'Négative'], ['traces', 'Traces'], ['+', '+'], ['++', '++'], ['+++', '+++']]))
      + champ('Œdèmes', sel('oedemes', '', [['', '—'], ['absents', 'Absents'], ['membres inférieurs', 'Membres inférieurs'], ['généralisés', 'Généralisés']]))
      + champ('Présentation', sel('presentation', '', [['', '—'], ['céphalique', 'Céphalique'], ['siège', 'Siège'], ['transverse', 'Transverse']]))
      + champ('Col', inp('col', '', 'long, fermé…')) + champ('Remarques', txt('note', '', 2), true) + '</div>'
      + '<div id="gyAlertesVisite"></div><div class="gy-ligne" style="justify-content:flex-end;margin-top:10px"><button class="gy-btn" data-a="ajout">Enregistrer la visite</button></div></div>';
    if (rec) {
      var prise = der && num(der.poids) ? num(der.poids) - poidsAvant : null;
      h += '<div class="gy-carte"><h3>Prise de poids</h3><div class="gy-res">IMC avant la grossesse : <b>' + fr(imc, 1) + ' kg/m²</b> · Prise recommandée (IOM 2009, grossesse unique) : <b>' + fr(rec[0]) + ' à ' + fr(rec[1]) + ' kg</b>'
        + (prise != null ? '<br>Prise actuelle : <b>' + (prise >= 0 ? '+' : '') + fr(prise, 1) + ' kg</b> au ' + dFr(der.date) : '') + '</div>'
        + (prise != null && prise > rec[1] ? '<div class="gy-alerte">Prise de poids déjà au-dessus de la recommandation pour toute la grossesse.</div>' : '')
        + courbe(V.filter(function (v) { return num(v.poids); }).map(function (v) { var s = saAu(g, v.date); return { x: s ? s.jours : 0, y: num(v.poids), lib: s ? s.sa + ' SA' : dFr(v.date).slice(0, 5) }; }), 'Poids (kg)') + '</div>';
    }
    var hus = V.filter(function (v) { return num(v.hu); }).map(function (v) { var s = saAu(g, v.date); return { x: s ? s.jours : 0, y: num(v.hu), lib: s ? s.sa + ' SA' : '' }; });
    if (hus.length >= 2) h += '<div class="gy-carte"><h3>Hauteur utérine</h3><div class="gy-aide">Pointillés : hauteur attendue (≈ nombre de SA, de 20 à 36 SA).</div>' + courbe(hus, 'HU (cm)', hus.map(function (p) { return [p.x, Math.min(36, Math.max(20, p.x / 7))]; })) + '</div>';
    h += '<div class="gy-carte"><h3>Visites</h3>' + (V.length ? '<table class="gy-table"><tr><th>Date</th><th>Terme</th><th>Poids</th><th>TA</th><th>HU</th><th>BCF</th><th>Protéinurie</th><th>Alertes</th><th></th></tr>' + V.slice().reverse().map(function (v) {
      var s = saAu(g, v.date), al = alertesVisite(v, s ? s.sa : 0);
      return '<tr><td>' + dFr(v.date) + '</td><td>' + (s ? esc(s.texte) : '') + '</td><td>' + esc(fr(v.poids)) + '</td><td>' + (v.tas ? esc(v.tas + '/' + v.tad) : '') + '</td><td>' + esc(fr(v.hu)) + '</td><td>' + esc(v.bcf || '') + '</td><td>' + esc(v.proteinurie || '') + '</td><td>'
        + al.map(function (a) { return '<span class="gy-badge ' + (a[0] === 'rouge' ? 'rouge' : 'orange') + '" title="' + esc(a[1]) + '">' + esc(a[1].split(' :')[0]) + '</span>'; }).join(' ') + '</td><td><button class="gy-btn danger petit" data-sup="' + esc(v.id) + '">✕</button></td></tr>';
    }).join('') + '</table>' : '<div class="gy-aide">Aucune visite enregistrée.</div>') + '</div>';
    c.innerHTML = h;
    var lire = function () { var v = { id: uid() }; ['date', 'poids', 'tas', 'tad', 'hu', 'bcf', 'maf', 'proteinurie', 'oedemes', 'presentation', 'col', 'note'].forEach(function (k) { v[k] = val(c, k).replace(/^(\d+),(\d+)$/, '$1.$2'); }); return v; };
    var apercu = function () { var v = lire(), s = saAu(g, v.date || aujourdhui()), al = alertesVisite(v, s ? s.sa : 0); $('gyAlertesVisite').innerHTML = al.map(function (a) { return '<div class="gy-alerte' + (a[0] === 'rouge' ? ' rouge' : '') + '">⚠ ' + esc(a[1]) + '</div>'; }).join(''); };
    c.querySelectorAll('.gy-carte:first-child [data-k]').forEach(function (el) { el.addEventListener('change', apercu); });
    c.querySelector('[data-a="ajout"]').onclick = function () {
      var v = lire(); if (!v.date) v.date = aujourdhui();
      if (!v.poids && !v.tas && !v.hu && !v.bcf && !v.note) { toast('Visite vide', 'error'); return; }
      g.visites.push(v); var s = saAu(g, v.date), al = alertesVisite(v, s ? s.sa : 0);
      enregistrer('Visite enregistrée' + (al.some(function (a) { return a[0] === 'rouge'; }) ? ' — alerte à prendre en charge' : ''), vueVisites);
    };
    c.querySelectorAll('[data-sup]').forEach(function (b) { b.onclick = function () { if (!confirm('Supprimer cette visite ?')) return; g.visites = g.visites.filter(function (v) { return v.id !== b.dataset.sup; }); enregistrer('Visite supprimée', vueVisites); }; });
  }

  // ── Examens et échographies ──
  function vueExamens(c) {
    var g = grossesseEnCours(G0.dossier); if (!g) return sansGrossesse(c);
    var sa = saAu(g), d = datation(g), L = examensApplicables(g, G0.dossier), X = g.examens;
    var badge = function (e) { return { fait: '<span class="gy-badge vert">Fait</span>', a_faire: '<span class="gy-badge orange">À faire</span>', retard: '<span class="gy-badge rouge">En retard</span>', a_venir: '<span class="gy-badge gris">À venir</span>' }[e]; };
    var h = '<div class="gy-carte"><h3>Calendrier de suivi' + (sa ? ' — ' + esc(sa.texte) : '') + '</h3><table class="gy-table"><tr><th>Examen</th><th>Période</th><th>État</th><th style="width:150px">Date</th><th>Résultat</th></tr>'
      + L.map(function (e) {
        var st = etatExamen(e, g, sa ? sa.sa : null), x = st.x;
        return '<tr><td>' + esc(e[1]) + '</td><td style="white-space:nowrap">' + (e[0] === 'toxo_mensuelle' ? 'tous les mois' : e[2] + '-' + e[3] + ' SA' + (d ? '<div class="gy-aide">' + dFr(ajouterJours(d.ddrCorrigee, e[2] * 7)) + ' → ' + dFr(ajouterJours(d.ddrCorrigee, e[3] * 7 - 1)) + '</div>' : '')) + '</td><td>' + badge(st.etat) + (st.prochain ? '<div class="gy-aide">prochaine ' + dFr(st.prochain) + '</div>' : '') + '</td>'
          + '<td>' + inp('x.' + e[0] + '.date', x.date, '', 'date') + '</td><td>' + inp('x.' + e[0] + '.resultat', x.resultat, 'résultat') + '</td></tr>';
      }).join('') + '</table><div class="gy-ligne" style="justify-content:flex-end;margin-top:10px"><button class="gy-btn" data-a="sauverX">Enregistrer</button></div></div>';
    var H1 = g.hgpo || {}, rH = hgpo(H1.j0, H1.h1, H1.h2), gt1 = glycemieT1(g.gaj_t1);
    h += '<div class="gy-carte"><h3>Dépistage du diabète gestationnel</h3><div class="gy-grille">' + champ('Glycémie à jeun du 1er trimestre (g/L)', inp('gaj_t1', g.gaj_t1)) + champ('HGPO 75 g — à jeun (g/L)', inp('h.j0', H1.j0)) + champ('à 1 h (g/L)', inp('h.h1', H1.h1)) + champ('à 2 h (g/L)', inp('h.h2', H1.h2)) + '</div>'
      + (gt1 ? '<div class="' + (/Normale/.test(gt1) ? 'gy-ok' : 'gy-alerte rouge') + '">Glycémie à jeun du 1er trimestre : ' + esc(gt1) + '</div>' : '')
      + (rH ? (rH.dg ? '<div class="gy-alerte rouge">HGPO : diabète gestationnel — ' + esc(rH.hors.join(', ')) + ' (seuils IADPSG).</div>' : '<div class="gy-ok">HGPO normale (à jeun &lt; 0,92, 1 h &lt; 1,80, 2 h &lt; 1,53 g/L).</div>') : '')
      + '<div class="gy-ligne" style="justify-content:flex-end;margin-top:10px"><button class="gy-btn sec" data-a="sauverH">Enregistrer</button></div></div>';
    h += '<div class="gy-carte"><h3>Échographies</h3><div class="gy-grille">' + champ('Date', inp('e.date', aujourdhui(), '', 'date')) + champ('Type', sel('e.type', sa && sa.sa >= 30 ? 't3' : sa && sa.sa >= 18 ? 't2' : 't1', TYPES_ECHO))
      + champ('BIP (mm)', inp('e.bip', '')) + champ('PC (mm)', inp('e.pc', '')) + champ('PA (mm)', inp('e.pa', '')) + champ('LF (mm)', inp('e.lf', '')) + champ('Clarté nucale (mm)', inp('e.cn', ''))
      + champ('Placenta', inp('e.placenta', '', 'antérieur, normalement inséré…')) + champ('Liquide amniotique', sel('e.la', '', [['', '—'], ['normal', 'Normal'], ['oligoamnios', 'Oligoamnios'], ['hydramnios', 'Hydramnios']]))
      + champ('Présentation', sel('e.presentation', '', [['', '—'], ['céphalique', 'Céphalique'], ['siège', 'Siège'], ['transverse', 'Transverse']])) + champ('Conclusion', txt('e.note', '', 2), true) + '</div>'
      + '<div id="gyEpf" class="gy-aide" style="margin-top:6px"></div><div class="gy-ligne" style="justify-content:flex-end;margin-top:10px"><button class="gy-btn" data-a="echo">＋ Ajouter l\'échographie</button></div>'
      + (g.echos.length ? '<table class="gy-table" style="margin-top:12px"><tr><th>Date</th><th>Terme</th><th>Type</th><th>Biométrie (mm)</th><th>EPF</th><th>Conclusion</th></tr>' + g.echos.slice().sort(function (a, b) { return b.date.localeCompare(a.date); }).map(function (e) {
        var s = saAu(g, e.date);
        return '<tr><td>' + dFr(e.date) + '</td><td>' + (s ? esc(s.texte) : '') + '</td><td>' + esc((TYPES_ECHO.filter(function (t) { return t[0] === e.type; })[0] || ['', ''])[1]) + '</td><td>' + esc(['BIP ' + (e.bip || '—'), 'PC ' + (e.pc || '—'), 'PA ' + (e.pa || '—'), 'LF ' + (e.lf || '—')].join(' · ')) + (e.cn ? ' · CN ' + esc(e.cn) : '') + '</td><td>' + (e.epf ? '<b>' + esc(e.epf) + ' g</b>' : '') + '</td><td>' + esc([e.placenta, e.la, e.presentation, e.note].filter(Boolean).join(' · ')) + '</td></tr>';
      }).join('') + '</table>' : '') + '</div>';
    c.innerHTML = h;
    var epf = function () { var r = hadlock(num(val(c, 'e.pc')) / 10, num(val(c, 'e.pa')) / 10, num(val(c, 'e.lf')) / 10); $('gyEpf').innerHTML = r ? 'Poids fœtal estimé (Hadlock, PC-PA-LF) : <b>' + fr(r, 0) + ' g</b>' : ''; return r; };
    ['e.pc', 'e.pa', 'e.lf'].forEach(function (k) { c.querySelector('[data-k="' + k + '"]').addEventListener('input', epf); });
    c.querySelector('[data-a="sauverX"]').onclick = function () {
      L.forEach(function (e) { var dt = val(c, 'x.' + e[0] + '.date'), rs = val(c, 'x.' + e[0] + '.resultat'); if (dt || rs) X[e[0]] = { date: dt, resultat: rs }; else delete X[e[0]]; });
      var t = X.bilan_t1 && X.bilan_t1.resultat || ''; if (!g.toxo && /toxo[^,;]*n[ée]g|toxo[^,;]*non immun/i.test(t)) g.toxo = 'non_immune';
      enregistrer('Examens enregistrés', vueExamens);
    };
    c.querySelector('[data-a="sauverH"]').onclick = function () { g.gaj_t1 = val(c, 'gaj_t1').replace(',', '.'); g.hgpo = { j0: val(c, 'h.j0').replace(',', '.'), h1: val(c, 'h.h1').replace(',', '.'), h2: val(c, 'h.h2').replace(',', '.') }; var r = hgpo(g.hgpo.j0, g.hgpo.h1, g.hgpo.h2); if (r && !X.hgpo) X.hgpo = { date: aujourdhui(), resultat: r.dg ? 'Diabète gestationnel' : 'Normale' }; enregistrer('Glycémies enregistrées', vueExamens); };
    c.querySelector('[data-a="echo"]').onclick = function () {
      var e = { id: uid() }; ['date', 'type', 'bip', 'pc', 'pa', 'lf', 'cn', 'placenta', 'la', 'presentation', 'note'].forEach(function (k) { e[k] = val(c, 'e.' + k).replace(/^(\d+),(\d+)$/, '$1.$2'); });
      var r = epf(); if (r) e.epf = Math.round(r);
      g.echos.push(e);
      var cle = { t1: 'echo_t1', t2: 'echo_t2', t3: 'echo_t3' }[e.type]; if (cle && !X[cle]) X[cle] = { date: e.date, resultat: e.note || 'Faite' };
      enregistrer('Échographie ajoutée', vueExamens);
    };
  }

  // ── Gynécologie ──
  function vueGyneco(c) {
    var D = G0.dossier, C = D.contraception, M = D.menopause, age = num(G0.p.age), P = prochainsDepistages(D, age), ec = echeanceContraception(C);
    var h = '<div class="gy-carte"><h3>Contraception</h3><div class="gy-grille">' + champ('Méthode', sel('c.methode', C.methode, CONTRACEPTIONS)) + champ('Depuis le', inp('c.debut', C.debut, '', 'date'))
      + champ('Durée d\'efficacité (ans)', inp('c.duree', C.duree, 'DIU, implant')) + champ('Remarques', inp('c.note', C.note, 'tolérance, contre-indications…')) + '</div>'
      + (ec ? '<div class="' + (ec < aujourdhui() ? 'gy-alerte rouge' : 'gy-res') + '">' + (C.methode === 'injection' ? 'Prochaine injection' : 'Retrait ou changement prévu') + ' le <b>' + dFr(ec) + '</b></div>' : '')
      + '<div class="gy-aide" style="margin-top:6px">Durée proposée par défaut : DIU au cuivre 5 ans, DIU hormonal 5 ans, implant 3 ans — à adapter au dispositif posé (notice).</div>'
      + '<div class="gy-ligne" style="justify-content:flex-end;margin-top:10px"><button class="gy-btn sec" data-a="sauverC">Enregistrer</button></div></div>';
    h += '<div class="gy-carte"><h3>Dépistages</h3>' + (P.length ? P.map(function (x) { var retard = x.date <= aujourdhui(); return '<div class="' + (x.urgent ? 'gy-alerte rouge' : retard ? 'gy-alerte' : 'gy-ok') + '">' + esc(x.libelle) + (x.urgent ? '' : x.type === 'contraception' ? ' — ' + (retard ? 'échéance dépassée le ' : 'prévu le ') + dFr(x.date) : ' — ' + (retard ? 'à faire' + (x.dernier ? ' (dernier le ' + dFr(x.dernier.date) + ')' : ' (aucun enregistré)') : 'prochain le ' + dFr(x.date))) + '</div>'; }).join('') : '<div class="gy-aide">Aucun dépistage organisé à cet âge.</div>')
      + '<div class="gy-aide" style="margin-top:6px">Col de l\'utérus : cytologie de 25 à 29 ans (deux à un an d\'intervalle puis tous les 3 ans), test HPV tous les 5 ans de 30 à 65 ans. Sein : mammographie tous les 2 ans de 50 à 74 ans.</div>'
      + '<div class="gy-ligne" style="margin-top:12px">' + inp('d.date', aujourdhui(), '', 'date', 'width:160px') + sel('d.type', 'frottis', TYPES_DEP, 'width:200px') + inp('d.resultat', '', 'résultat (normal, négatif, ASC-US, ACR 2…)', '', 'flex:1;min-width:220px') + '<button class="gy-btn" data-a="ajoutD">＋ Ajouter</button></div>'
      + (D.depistages.length ? '<table class="gy-table" style="margin-top:10px"><tr><th>Date</th><th>Examen</th><th>Résultat</th><th></th></tr>' + D.depistages.slice().sort(function (a, b) { return b.date.localeCompare(a.date); }).map(function (x) { return '<tr><td>' + dFr(x.date) + '</td><td>' + esc((TYPES_DEP.filter(function (t) { return t[0] === x.type; })[0] || ['', x.type])[1]) + '</td><td>' + esc(x.resultat || '') + '</td><td><button class="gy-btn danger petit" data-supd="' + esc(x.id) + '">✕</button></td></tr>'; }).join('') + '</table>' : '')
      + '<label class="gy-ligne gy-aide" style="margin-top:10px"><input type="checkbox" data-k="hyst"' + (D.hysterectomie ? ' checked' : '') + '> Hystérectomie totale (plus de dépistage du col)</label></div>';
    h += '<div class="gy-carte"><h3>Cycle et ménopause</h3><div class="gy-grille">' + champ('Âge des premières règles', inp('a.menarche', D.atcd.menarche)) + champ('Cycle', inp('a.cycle', D.atcd.cycle, 'ex. 28 j, régulier'))
      + champ('Date de la ménopause', inp('m.date', M.date, '', 'date')) + champ('Traitement hormonal', sel('m.thm', M.thm, [['', '—'], ['non', 'Non'], ['oui', 'Oui']])) + champ('Remarques', inp('m.note', M.note, 'bouffées de chaleur, densitométrie…')) + '</div>'
      + '<div class="gy-ligne" style="justify-content:flex-end;margin-top:10px"><button class="gy-btn sec" data-a="sauverM">Enregistrer</button></div></div>';
    c.innerHTML = h;
    var meth = c.querySelector('[data-k="c.methode"]');
    meth.addEventListener('change', function () { var dd = c.querySelector('[data-k="c.duree"]'); if (!dd.value && DUREE_DEFAUT[meth.value]) dd.value = DUREE_DEFAUT[meth.value]; });
    c.querySelector('[data-a="sauverC"]').onclick = function () { ['methode', 'debut', 'duree', 'note'].forEach(function (k) { C[k] = val(c, 'c.' + k).replace(',', '.'); }); enregistrer('Contraception enregistrée', vueGyneco); };
    c.querySelector('[data-a="ajoutD"]').onclick = function () { D.depistages.push({ id: uid(), date: val(c, 'd.date') || aujourdhui(), type: val(c, 'd.type'), resultat: val(c, 'd.resultat') }); enregistrer('Dépistage ajouté', vueGyneco); };
    c.querySelectorAll('[data-supd]').forEach(function (b) { b.onclick = function () { if (!confirm('Supprimer ce résultat ?')) return; D.depistages = D.depistages.filter(function (x) { return x.id !== b.dataset.supd; }); enregistrer('Supprimé', vueGyneco); }; });
    c.querySelector('[data-k="hyst"]').onchange = function (e) { D.hysterectomie = e.target.checked; enregistrer('Enregistré', vueGyneco); };
    c.querySelector('[data-a="sauverM"]').onclick = function () { D.atcd.menarche = val(c, 'a.menarche'); D.atcd.cycle = val(c, 'a.cycle'); ['date', 'thm', 'note'].forEach(function (k) { M[k] = val(c, 'm.' + k); }); enregistrer('Enregistré', vueGyneco); };
  }

  // ── Documents ──
  function vueDocuments(c) {
    var g = grossesseEnCours(G0.dossier);
    c.innerHTML = '<div class="gy-carte"><h3>Documents</h3><div class="gy-ligne">'
      + '<button class="gy-btn" data-d="certif_fr"' + (g ? '' : ' disabled') + '>🖨 Certificat de grossesse (français)</button>'
      + '<button class="gy-btn" data-d="certif_ar"' + (g ? '' : ' disabled') + '>🖨 شهادة حمل (arabe)</button>'
      + '<button class="gy-btn sec" data-d="bilan"' + (g ? '' : ' disabled') + '>🖨 Demande des examens de la période</button>'
      + '<button class="gy-btn sec" data-d="maternite"' + (g ? '' : ' disabled') + '>🖨 Lettre pour la maternité</button></div>'
      + (g ? '' : '<div class="gy-aide" style="margin-top:8px">Les documents de grossesse sont disponibles quand une grossesse est en cours.</div>') + '</div>';
    c.querySelectorAll('[data-d]').forEach(function (b) { b.onclick = function () { ({ certif_fr: certifFr, certif_ar: certifAr, bilan: demandeExamens, maternite: lettreMaternite })[b.dataset.d](g); }; });
  }
  function C(k) { try { return (window.__CAB_TEXTE || function () { return ''; })(k); } catch (e) { return ''; } }
  function entete() { return '<div class="ent"><div><div class="cab">' + esc(C('drNom')) + '</div><div>' + esc(C('specialite')) + '</div><div>' + esc(C('adresseVille')) + '</div><div>' + esc(C('tels')) + '</div></div><div style="text-align:right">' + esc(C('ordreLigne')) + '<br>' + esc(C('cnamLigne')) + '</div></div>'; }
  var CSS_IMP = '@page{size:A4;margin:16mm}body{font-family:Arial,sans-serif;color:#111;font-size:13px;line-height:1.55}.ent{display:flex;justify-content:space-between;border-bottom:2px solid #7e22ce;padding-bottom:10px;margin-bottom:18px}.cab{font-size:17px;font-weight:700;color:#7e22ce}'
    + 'h1{font-size:18px;text-align:center;margin:14px 0 18px;letter-spacing:1px}p{margin:6px 0}table{width:100%;border-collapse:collapse;margin:8px 0}td,th{border:1px solid #bbb;padding:6px 8px;text-align:left;vertical-align:top}th{background:#faf5ff}'
    + '.sig{margin-top:46px;text-align:right}.ar{direction:rtl;text-align:right;font-size:15px;line-height:1.9}.ar .sig{text-align:left}.petit{font-size:11px;color:#555}';
  function imprimerHtml(titre, corps, ar) {
    var doc = '<!doctype html><html lang="' + (ar ? 'ar' : 'fr') + '"><head><meta charset="utf-8"><title>' + esc(titre) + '</title><style>' + CSS_IMP + '</style></head><body>' + corps + '</body></html>';
    window.__gyDernierDoc = doc;
    var f = document.createElement('iframe'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'; document.body.appendChild(f);
    f.contentDocument.open(); f.contentDocument.write(doc); f.contentDocument.close();
    setTimeout(function () { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { toast('Impression impossible : ' + e.message, 'error'); } setTimeout(function () { f.remove(); }, 2000); }, 300);
  }
  var villeDate = function () { return esc((C('adresseVille') || '').split(',').pop().trim()) + (C('adresseVille') ? ', le ' : 'Le ') + dFr(aujourdhui()); };
  function certifFr(g) {
    var d = datation(g), sa = saAu(g), p = G0.p;
    imprimerHtml('Certificat de grossesse', entete() + '<h1>CERTIFICAT MÉDICAL DE GROSSESSE</h1><p>Je soussigné(e), ' + esc(C('drNom')) + ', certifie avoir examiné ce jour Madame <b>' + esc(p.name) + '</b>' + (p.age ? ', âgée de ' + esc(p.age) + ' ans' : '') + ',</p>'
      + '<p>et atteste qu\'elle est enceinte de <b>' + esc(sa ? sa.texte : '') + '</b> d\'aménorrhée' + (g.nb === 'gemellaire' ? ' (grossesse gémellaire)' : '') + '.</p>'
      + '<p>Date présumée du début de grossesse : <b>' + dFr(d.ddg) + '</b>.<br>Date prévue de l\'accouchement : <b>' + dFr(d.terme) + '</b>.</p>'
      + '<p>Certificat établi à la demande de l\'intéressée et remis en main propre pour servir et valoir ce que de droit.</p><div class="sig">' + villeDate() + '<br><br>' + esc(C('drNom')) + '</div>');
  }
  function certifAr(g) {
    var d = datation(g), sa = saAu(g), p = G0.p;
    imprimerHtml('شهادة حمل', entete() + '<div class="ar"><h1>شهادة طبية في الحمل</h1><p>أنا الممضي(ة) أسفله، ' + esc(C('drNom')) + '، أشهد أنني فحصت اليوم السيدة <b>' + esc(p.name) + '</b>' + (p.age ? '، البالغة من العمر ' + esc(p.age) + ' سنة' : '') + '،</p>'
      + '<p>وأنها حامل منذ <b>' + (sa ? sa.sa : '') + ' أسبوعا و' + (sa ? sa.j : '') + ' أيام</b> من انقطاع الطمث' + (g.nb === 'gemellaire' ? ' (حمل توأم)' : '') + '.</p>'
      + '<p>تاريخ بداية الحمل المقدّر: <b dir="ltr">' + dFr(d.ddg) + '</b><br>التاريخ المتوقع للولادة: <b dir="ltr">' + dFr(d.terme) + '</b></p>'
      + '<p>سلّمت هذه الشهادة للمعنية بالأمر بطلب منها للإدلاء بها عند الحاجة.</p><div class="sig"><span dir="ltr">' + dFr(aujourdhui()) + '</span><br><br>' + esc(C('drNom')) + '</div></div>', true);
  }
  function demandeExamens(g) {
    var sa = saAu(g), L = examensApplicables(g, G0.dossier).filter(function (e) { var s = etatExamen(e, g, sa ? sa.sa : null).etat; return s === 'a_faire' || s === 'retard'; });
    if (!L.length) { toast('Aucun examen à demander pour cette période', 'warning'); return; }
    imprimerHtml('Demande d\'examens', entete() + '<h1>DEMANDE D\'EXAMENS</h1><p><b>Patiente :</b> ' + esc(G0.p.name) + (G0.p.age ? ' — ' + esc(G0.p.age) + ' ans' : '') + '</p><p><b>Grossesse :</b> ' + esc(sa ? sa.texte : '') + ' — terme prévu le ' + dFr(datation(g).terme) + '</p>'
      + '<p>Merci de bien vouloir réaliser :</p><ul>' + L.map(function (e) { return '<li>' + esc(e[1]) + '</li>'; }).join('') + '</ul><div class="sig">' + villeDate() + '<br><br>' + esc(C('drNom')) + '</div>');
  }
  function lettreMaternite(g) {
    var D = G0.dossier, A = D.atcd, d = datation(g), sa = saAu(g), V = g.visites.slice().sort(function (a, b) { return a.date.localeCompare(b.date); }), der = V[V.length - 1] || {};
    var ex = examensApplicables(g, D).map(function (e) { var x = g.examens[e[0]]; return x && (x.date || x.resultat) ? '<tr><td>' + esc(e[1].split(' :')[0].split(' (')[0]) + '</td><td>' + dFr(x.date) + '</td><td>' + esc(x.resultat || '') + '</td></tr>' : ''; }).join('');
    imprimerHtml('Lettre pour la maternité', entete() + '<h1>LETTRE DE LIAISON — SUIVI DE GROSSESSE</h1><p>Chère consœur, cher confrère,</p><p>Je vous adresse Madame <b>' + esc(G0.p.name) + '</b>' + (G0.p.age ? ', ' + esc(G0.p.age) + ' ans' : '') + ', <b>G' + esc(A.gestite || '?') + ' P' + esc(A.parite || '?') + '</b>' + (num(A.cesariennes) ? ' (' + esc(A.cesariennes) + ' césarienne' + (num(A.cesariennes) > 1 ? 's' : '') + ')' : '') + ', actuellement à <b>' + esc(sa ? sa.texte : '') + '</b>, terme prévu le <b>' + dFr(d.terme) + '</b>.</p>'
      + '<table><tr><th>Groupe sanguin</th><td>' + esc((A.groupe || '?') + ' ' + (A.rh === 'negatif' ? 'Rhésus négatif' : A.rh === 'positif' ? 'Rhésus positif' : '')) + '</td><th>Toxoplasmose / rubéole</th><td>' + esc((g.toxo || '?').replace('_', ' ') + ' / ' + (g.rubeole || '?').replace('_', ' ')) + '</td></tr>'
      + '<tr><th>Dernière visite</th><td>' + (der.date ? dFr(der.date) + ' — TA ' + esc((der.tas || '?') + '/' + (der.tad || '?')) + ', HU ' + esc(der.hu || '?') + ' cm' : '—') + '</td><th>Présentation</th><td>' + esc(der.presentation || '') + '</td></tr></table>'
      + (g.risques ? '<p><b>Facteurs de risque :</b> ' + esc(g.risques) + '</p>' : '') + (A.notes ? '<p><b>Antécédents :</b> ' + esc(A.notes) + '</p>' : '')
      + (ex ? '<p><b>Examens :</b></p><table><tr><th>Examen</th><th>Date</th><th>Résultat</th></tr>' + ex + '</table>' : '')
      + '<p>Je vous remercie de bien vouloir la prendre en charge. Confraternellement,</p><div class="sig">' + villeDate() + '<br><br>' + esc(C('drNom')) + '</div>');
  }

  // ═════════════ Suivi des grossesses (barre latérale) ═════════════
  async function ouvrirSuivi(onglet) {
    var o = overlay('🤰 Suivi des grossesses', 'Grossesses en cours, alertes, dépistages', [['grossesses', 'Grossesses en cours'], ['depistages', 'Dépistages et contraception'], ['tarifs', 'Motifs et tarifs']], onglet || 'grossesses');
    $('gyCorps').innerHTML = '<div class="gy-aide">Chargement…</div>';
    try { var r = await Promise.all([q(sb.from('gyneco_dossiers').select('*')), chargerTarifs()]); H = { dossiers: (r[0] || []).map(function (d) { return normDossier(d, d.patient_id); }), onglet: onglet || 'grossesses' }; }
    catch (e) { $('gyCorps').innerHTML = '<div class="gy-alerte">' + esc(e.message) + '</div>'; return; }
    onglets(o, function (k) { H.onglet = k; rendreSuivi(); });
    rendreSuivi();
  }
  function nomPatiente(id) { var p = patientParId(id); return p ? p.name : 'Patiente supprimée'; }
  function ouvrirPatiente(id, onglet) {
    var idx = patientsListe().findIndex(function (p) { return String(p.id) === String(id); }); if (idx < 0) return;
    fermer(); try { ouvrirConsultation(idx); } catch (e) {}
    setTimeout(function () { ouvrirDossier(onglet || 'grossesse'); }, 600);
  }
  function alertesGrossesse(g, dossier) {
    var sa = saAu(g), d = datation(g), al = [];
    if (!sa) return al;
    examensApplicables(g, dossier).forEach(function (e) { if (etatExamen(e, g, sa.sa).etat === 'retard') al.push(['rouge', e[1].split(' :')[0].split(' (')[0] + ' en retard']); });
    var V = g.visites.slice().sort(function (a, b) { return a.date.localeCompare(b.date); }), der = V[V.length - 1];
    if (der) { var s = saAu(g, der.date); alertesVisite(der, s ? s.sa : 0).forEach(function (a) { al.push(a); }); if (ecartJours(der.date, aujourdhui()) > 35) al.push(['orange', 'Pas de visite depuis ' + ecartJours(der.date, aujourdhui()) + ' jours']); }
    if (aujourdhui() >= d.depassement) al.push(['rouge', 'Terme dépassé (≥ 41 SA)']); else if (ecartJours(aujourdhui(), d.terme) <= 14) al.push(['orange', 'Terme dans ' + Math.max(0, ecartJours(aujourdhui(), d.terme)) + ' jours']);
    var rH = g.hgpo && hgpo(g.hgpo.j0, g.hgpo.h1, g.hgpo.h2); if (rH && rH.dg) al.push(['orange', 'Diabète gestationnel']);
    return al;
  }
  function rendreSuivi() {
    var c = $('gyCorps'); if (!c || !H) return;
    if (H.onglet === 'grossesses') {
      var L = []; H.dossiers.forEach(function (d) { var g = grossesseEnCours(d); if (g && datation(g)) L.push({ d: d, g: g, dat: datation(g), sa: saAu(g), al: alertesGrossesse(g, d) }); });
      L.sort(function (a, b) { return a.dat.terme.localeCompare(b.dat.terme); });
      var mois = aujourdhui().slice(0, 7), ceMois = L.filter(function (x) { return x.dat.terme.slice(0, 7) === mois; }).length;
      c.innerHTML = '<div class="gy-ligne" style="margin-bottom:12px"><span class="gy-badge violet">' + L.length + ' grossesse' + (L.length > 1 ? 's' : '') + ' en cours</span><span class="gy-badge gris">' + ceMois + ' terme' + (ceMois > 1 ? 's' : '') + ' ce mois-ci</span><span class="gy-badge rouge">' + L.filter(function (x) { return x.al.some(function (a) { return a[0] === 'rouge'; }); }).length + ' avec alerte</span></div>'
        + (L.length ? '<div class="gy-carte"><table class="gy-table"><tr><th>Patiente</th><th>Terme du jour</th><th>Terme prévu</th><th>Groupe</th><th>Alertes</th></tr>' + L.map(function (x) {
          return '<tr style="cursor:pointer" data-pat="' + esc(x.d.patient_id) + '"><td><b>' + esc(nomPatiente(x.d.patient_id)) + '</b>' + (x.g.nb === 'gemellaire' ? ' <span class="gy-badge violet">jumeaux</span>' : '') + '</td><td>' + esc(x.sa.texte) + '</td><td>' + dFr(x.dat.terme) + '</td><td>' + esc((x.d.atcd.groupe || '') + (x.d.atcd.rh === 'negatif' ? ' Rh−' : x.d.atcd.rh === 'positif' ? ' Rh+' : '')) + '</td><td>'
            + (x.al.length ? x.al.map(function (a) { return '<span class="gy-badge ' + a[0] + '" style="margin:1px">' + esc(a[1].split(' :')[0]) + '</span>'; }).join(' ') : '<span class="gy-badge vert">RAS</span>') + '</td></tr>';
        }).join('') + '</table></div>' : '<div class="gy-carte gy-aide">Aucune grossesse en cours.</div>');
    } else if (H.onglet === 'depistages') {
      var R = [];
      H.dossiers.forEach(function (d) { var p = patientParId(d.patient_id); prochainsDepistages(d, p ? num(p.age) : null).forEach(function (x) { if (x.urgent || x.date <= ajouterMois(aujourdhui(), 1)) R.push(Object.assign({ pid: d.patient_id }, x)); }); });
      R.sort(function (a, b) { return a.date.localeCompare(b.date); });
      c.innerHTML = '<div class="gy-carte"><h3>À faire dans le mois ou en retard</h3>' + (R.length ? '<table class="gy-table"><tr><th>Date</th><th>Patiente</th><th>À faire</th></tr>' + R.map(function (x) { return '<tr style="cursor:pointer" data-pat="' + esc(x.pid) + '" data-onglet="gyneco"><td><span class="gy-badge ' + (x.urgent || x.date < aujourdhui() ? 'rouge' : 'violet') + '">' + dFr(x.date) + '</span></td><td><b>' + esc(nomPatiente(x.pid)) + '</b></td><td>' + esc(x.libelle) + '</td></tr>'; }).join('') + '</table>' : '<div class="gy-aide">Rien à faire ce mois-ci parmi les patientes ayant un dossier gynécologique.</div>') + '</div>';
    } else {
      c.innerHTML = '<div class="gy-carte"><h3>Motifs et tarifs (proposés dans la fiche de consultation)</h3><table class="gy-table"><tr><th>Motif</th><th style="width:140px">Tarif</th><th style="width:40px"></th></tr>'
        + tarifs.map(function (t, i) { return '<tr><td>' + inp('t.' + i + '.libelle', t.libelle) + '</td><td>' + inp('t.' + i + '.prix', t.prix, 'montant') + '</td><td><button class="gy-btn danger petit" data-sup="' + i + '">✕</button></td></tr>'; }).join('')
        + '</table><div class="gy-ligne" style="margin-top:10px"><button class="gy-btn sec" data-a="ajout">＋ Motif</button><button class="gy-btn" data-a="sauver">Enregistrer</button></div></div>';
      var lireT = function () { c.querySelectorAll('[data-k^="t."]').forEach(function (el) { var k = el.dataset.k.split('.'); tarifs[+k[1]][k[2]] = el.value; }); };
      c.querySelectorAll('[data-sup]').forEach(function (b) { b.onclick = async function () { lireT(); var t = tarifs.splice(+b.dataset.sup, 1)[0]; if (t && t.id) { try { await q(sb.from('gyneco_tarifs').delete().eq('id', t.id)); } catch (e) {} } rendreSuivi(); }; });
      c.querySelector('[data-a="ajout"]').onclick = function () { lireT(); tarifs.push({ libelle: '', prix: '', ordre: tarifs.length }); rendreSuivi(); };
      c.querySelector('[data-a="sauver"]').onclick = async function () {
        lireT();
        try {
          for (var i = 0; i < tarifs.length; i++) { var t = tarifs[i]; if (!String(t.libelle || '').trim()) continue; var l = { libelle: t.libelle.trim(), prix: t.prix, ordre: i }; if (t.id) await q(sb.from('gyneco_tarifs').update(l).eq('id', t.id)); else { var r = await q(sb.from('gyneco_tarifs').insert(l).select().single()); t.id = r && r.id; } }
          motifsPrets = false; toast('Tarifs enregistrés');
        } catch (e) { toast(e.message, 'error'); }
      };
    }
    c.querySelectorAll('[data-pat]').forEach(function (tr) { tr.onclick = function () { ouvrirPatiente(tr.dataset.pat, tr.dataset.onglet); }; });
  }

  // ═════════════ Fiche de consultation ═════════════
  var cacheFiche = {};
  function ajouterFiche() {
    if ($('gyFiche')) return true;
    var grille = document.querySelector('.consult-vitals'); if (!grille) return false;
    var st = 'padding:7px 8px;border:1px solid #cbd5e1;border-radius:8px;font:inherit;font-size:14px';
    grille.insertAdjacentHTML('afterend', '<div id="gyFiche" style="margin:10px 0 4px;background:#faf5ff;border:1px solid #e9d5ff;border-radius:14px;padding:10px 12px;display:flex;gap:14px;flex-wrap:wrap;align-items:flex-end">'
      + '<div style="width:100%;display:flex;gap:10px;align-items:center;flex-wrap:wrap"><span style="font-size:12px;font-weight:700;color:#6b21a8;text-transform:uppercase;letter-spacing:.8px">Gynéco-obstétrique</span><span id="gyBadge"></span></div>'
      + '<label style="display:flex;flex-direction:column;gap:3px;font-size:11.5px;font-weight:600;color:#475569">Hauteur utérine (cm)<input id="gyHu" inputmode="decimal" style="' + st + ';width:110px"></label>'
      + '<label style="display:flex;flex-direction:column;gap:3px;font-size:11.5px;font-weight:600;color:#475569">BCF (/min)<input id="gyBcf" inputmode="numeric" style="' + st + ';width:100px"></label>'
      + '<label style="display:flex;flex-direction:column;gap:3px;font-size:11.5px;font-weight:600;color:#475569">Protéinurie<select id="gyProt" style="' + st + '"><option value="">—</option><option>négative</option><option>traces</option><option>+</option><option>++</option><option>+++</option></select></label>'
      + '<label style="display:flex;flex-direction:column;gap:3px;font-size:11.5px;font-weight:600;color:#475569">Mouvements fœtaux<select id="gyMaf" style="' + st + '"><option value="">—</option><option>présents</option><option>diminués</option></select></label></div>');
    return true;
  }
  function lireFiche() { var o = {}; [['hu', 'gyHu'], ['bcf', 'gyBcf'], ['proteinurie', 'gyProt'], ['maf', 'gyMaf']].forEach(function (x) { var el = $(x[1]); if (el && el.value.trim() !== '') o[x[0]] = el.value.trim().replace(',', '.'); }); return o; }
  function ecrireFiche(o) { o = o || {}; [['hu', 'gyHu'], ['bcf', 'gyBcf'], ['proteinurie', 'gyProt'], ['maf', 'gyMaf']].forEach(function (x) { var el = $(x[1]); if (el) el.value = o[x[0]] || ''; }); }
  function badgeFiche() {
    var b = $('gyBadge'), p = patientCourant(); if (!b) return;
    var d = p && cacheFiche[p.id], g = d && grossesseEnCours(d), sa = g && saAu(g);
    b.innerHTML = sa ? '<span style="background:#7e22ce;color:#fff;border-radius:99px;padding:3px 10px;font-size:12px;font-weight:700">🤰 ' + esc(sa.texte) + ' · terme ' + dFr(datation(g).terme) + '</span>'
      + (d.atcd.rh === 'negatif' ? ' <span style="background:#fee2e2;color:#b91c1c;border-radius:99px;padding:3px 10px;font-size:12px;font-weight:700">Rh négatif</span>' : '') : '';
  }
  async function rafraichirBadge() {
    var p = patientCourant(); if (!p) return;
    if (!(p.id in cacheFiche)) { try { cacheFiche[p.id] = await chargerDossier(p.id); } catch (e) { cacheFiche[p.id] = null; } }
    badgeFiche();
  }
  if (typeof window.getExamChecks === 'function') {
    var getAvant = window.getExamChecks;
    window.getExamChecks = function () { var r = getAvant.apply(this, arguments) || {}; var x = lireFiche(); if (Object.keys(x).length) { var p = patientCourant(), d = p && cacheFiche[p.id], g = d && grossesseEnCours(d), sa = g && saAu(g); if (sa) x.sa = sa.texte; r._gyneco = x; } return r; };
  }
  var motifsPrets = false;
  async function preparerMotifs(valeur) {
    var s = $('consultMotif'); if (!s) return;
    if (!motifsPrets) {
      var l = await chargerTarifs();
      s.innerHTML = l.filter(function (t) { return String(t.libelle || '').trim(); }).map(function (t) { return '<option value="' + esc(t.libelle) + '" data-prix="' + esc(t.prix || '') + '">' + esc(t.libelle) + '</option>'; }).join('');
      if (!s.__gy) { s.__gy = true; s.addEventListener('change', function () { var o = s.options[s.selectedIndex], prix = o && o.getAttribute('data-prix'), ch = $('consultPrix'); if (prix !== null && prix !== '' && ch && num(prix) != null) { ch.value = String(num(prix)); ch.dispatchEvent(new Event('input')); } }); }
      motifsPrets = true;
    }
    if (valeur === undefined) { s.selectedIndex = 0; return; }
    if (valeur && ![].some.call(s.options, function (o) { return o.value === valeur; })) s.insertAdjacentHTML('beforeend', '<option value="' + esc(valeur) + '">' + esc(valeur) + '</option>');
    s.value = valeur || s.options[0].value;
  }
  function ajouterBouton() {
    var ord = document.querySelector('button[onclick="ouvrirOrdonnanceConsult()"]');
    if (!ord || $('btnDossierGyneco')) return !!ord;
    var b = document.createElement('button'); b.id = 'btnDossierGyneco'; b.className = 'btn-primary'; b.type = 'button';
    b.style.cssText = 'background:linear-gradient(135deg,#7e22ce,#a855f7);box-shadow:0 3px 10px rgba(126,34,206,.3)';
    b.innerHTML = '🤰 Dossier gynéco'; b.onclick = function () { ouvrirDossier(); };
    ord.parentNode.insertBefore(b, ord); return true;
  }
  if (!ajouterBouton()) { var essais = 0, it = setInterval(function () { if (ajouterBouton() || ++essais > 40) clearInterval(it); }, 500); }
  if (typeof window.ouvrirConsultation === 'function') {
    var ouvrirAvant = window.ouvrirConsultation;
    window.ouvrirConsultation = function () { var r = ouvrirAvant.apply(this, arguments); try { ajouterFiche(); ecrireFiche({}); preparerMotifs(); ajouterBouton(); rafraichirBadge(); } catch (e) { console.error(e); } return r; };
  }
  if (typeof window.chargerConsultation === 'function') {
    var chargerAvant = window.chargerConsultation;
    window.chargerConsultation = function (cIdx) {
      var r = chargerAvant.apply(this, arguments);
      try { ajouterFiche(); var p = patientCourant(), c = p && p.consultations && p.consultations[cIdx]; ecrireFiche(c && c.examChecks && c.examChecks._gyneco); preparerMotifs(c ? (c.motif || 'Consultation') : undefined); rafraichirBadge(); } catch (e) { console.error(e); }
      return r;
    };
  }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && $('gyOverlay') && !document.querySelector('.cabd-v')) fermer(); });

  // ═════════════ Masquer les éléments sans objet en gynéco-obstétrique ═════════════
  //  Examens ostéo-articulaire, ORL et échographie thyroïdienne ; bouton « Bilans » (bilans de suivi des maladies chroniques).
  function masquer() {
    ['etab-osteo', 'etab-orl', 'etab-thyro', 'epanel-osteo', 'epanel-orl', 'epanel-thyro'].forEach(function (id) { var el = $(id); if (el) el.style.display = 'none'; });
    document.querySelectorAll('button[onclick="ouvrirModalBilans()"]').forEach(function (b) { b.style.display = 'none'; });
    // Si un onglet masqué était actif, basculer sur le premier onglet visible
    var actif = document.querySelector('.exam-sys-tab.active');
    if (actif && actif.style.display === 'none') { var v = [].filter.call(document.querySelectorAll('.exam-sys-tab'), function (t) { return t.style.display !== 'none'; })[0]; if (v) v.click(); }
  }
  var mo = new MutationObserver(function () { if ($('etab-osteo') || document.querySelector('button[onclick="ouvrirModalBilans()"]')) masquer(); });
  mo.observe(document.body, { childList: true, subtree: true });
  masquer();
  if (typeof window.ouvrirConsultation === 'function') { var ocAvant = window.ouvrirConsultation; window.ouvrirConsultation = function () { var r = ocAvant.apply(this, arguments); setTimeout(masquer, 50); return r; }; }

  // ═════════════ Scores et calculettes gynéco-obstétriques ═════════════
  //  Résultats enregistrés dans la consultation (examChecks._gynscores) et imprimables.
  var SCORES = {
    bishop: {
      nom: 'Score de Bishop', cat: 'obst', desc: 'Maturité du col avant déclenchement du travail. ≤ 5 : col défavorable ; ≥ 8 : favorable (déclenchement souvent réussi).',
      items: [
        ['dilatation', 'Dilatation du col', [['0', 'Fermé (0 cm)'], ['1', '1-2 cm'], ['2', '3-4 cm'], ['3', '≥ 5 cm']]],
        ['effacement', 'Effacement', [['0', '0-30 %'], ['1', '40-50 %'], ['2', '60-70 %'], ['3', '≥ 80 %']]],
        ['hauteur', 'Hauteur de la présentation', [['0', '−3'], ['1', '−2'], ['2', '−1 / 0'], ['3', '+1 / +2']]],
        ['consistance', 'Consistance du col', [['0', 'Ferme'], ['1', 'Moyenne'], ['2', 'Molle']]],
        ['position', 'Position du col', [['0', 'Postérieure'], ['1', 'Intermédiaire'], ['2', 'Antérieure']]],
      ],
      interpret: function (t) { return t <= 5 ? ['rouge', 'Col défavorable (≤ 5) : maturation cervicale à envisager avant déclenchement'] : t <= 7 ? ['orange', 'Col intermédiaire (6-7)'] : ['vert', 'Col favorable (≥ 8) : déclenchement généralement favorable']; },
    },
    manning: {
      nom: 'Profil biophysique de Manning', cat: 'obst', desc: 'Bien-être fœtal (chaque item coté 0 ou 2). 8-10 : rassurant ; 6 : équivoque ; ≤ 4 : évoquer une extraction.',
      items: [
        ['mrf', 'Mouvements respiratoires fœtaux', [['0', 'Absents'], ['2', 'Présents (≥ 30 s)']]],
        ['mouvements', 'Mouvements du corps', [['0', '< 3'], ['2', '≥ 3 mouvements']]],
        ['tonus', 'Tonus fœtal', [['0', 'Absent / extension'], ['2', 'Flexion-extension']]],
        ['rcf', 'Rythme cardiaque fœtal (réactivité)', [['0', 'Non réactif'], ['2', 'Réactif']]],
        ['la', 'Liquide amniotique', [['0', 'Oligoamnios (grande citerne < 2 cm)'], ['2', 'Normal (≥ 2 cm)']]],
      ],
      interpret: function (t) { return t >= 8 ? ['vert', 'Rassurant (8-10)'] : t === 6 ? ['orange', 'Équivoque (6) : à recontrôler'] : ['rouge', 'Anormal (≤ 4) : discuter l\'extraction selon le terme']; },
    },
    ferriman: {
      nom: 'Score de Ferriman-Gallwey', cat: 'gyn', desc: 'Évaluation de l\'hirsutisme (9 zones cotées 0-4). ≥ 8 (femme) : hirsutisme, à explorer (SOPK, hyperandrogénie).',
      items: [['levre', 'Lèvre supérieure'], ['menton', 'Menton'], ['thorax', 'Thorax'], ['dos_haut', 'Haut du dos'], ['dos_bas', 'Bas du dos'], ['abdo_haut', 'Abdomen supérieur'], ['abdo_bas', 'Abdomen inférieur'], ['bras', 'Bras'], ['cuisses', 'Cuisses']].map(function (x) { return [x[0], x[1], [['0', '0'], ['1', '1'], ['2', '2'], ['3', '3'], ['4', '4']]]; }),
      interpret: function (t) { return t >= 15 ? ['rouge', 'Hirsutisme marqué (≥ 15)'] : t >= 8 ? ['orange', 'Hirsutisme (≥ 8) : explorer une hyperandrogénie (SOPK…)'] : ['vert', 'Pas d\'hirsutisme significatif (< 8)']; },
    },
    wells: {
      nom: 'Score de Wells (TVP)', cat: 'gyn', desc: 'Probabilité clinique de thrombose veineuse profonde (utile par exemple sous pilule œstroprogestative). Non validé pendant la grossesse : ne pas s\'y fier chez la femme enceinte.',
      items: [
        ['cancer', 'Cancer actif', [['0', 'Non'], ['1', 'Oui']]],
        ['paralysie', 'Paralysie / plâtre d\'un membre inférieur', [['0', 'Non'], ['1', 'Oui']]],
        ['alitement', 'Alitement > 3 j ou chirurgie < 12 semaines', [['0', 'Non'], ['1', 'Oui']]],
        ['trajet', 'Douleur sur un trajet veineux profond', [['0', 'Non'], ['1', 'Oui']]],
        ['oedeme_mb', 'Œdème de tout le membre', [['0', 'Non'], ['1', 'Oui']]],
        ['mollet', 'Mollet augmenté > 3 cm par rapport à l\'autre', [['0', 'Non'], ['1', 'Oui']]],
        ['godet', 'Œdème prenant le godet (côté symptomatique)', [['0', 'Non'], ['1', 'Oui']]],
        ['collaterales', 'Veines collatérales superficielles', [['0', 'Non'], ['1', 'Oui']]],
        ['atcd_tvp', 'Antécédent de TVP documentée', [['0', 'Non'], ['1', 'Oui']]],
        ['autre_dg', 'Autre diagnostic au moins aussi probable', [['0', 'Non'], ['-2', 'Oui (−2)']]],
      ],
      interpret: function (t) { return t >= 3 ? ['rouge', 'Probabilité forte (≥ 3) : écho-Doppler veineux'] : t >= 1 ? ['orange', 'Probabilité modérée (1-2) : D-dimères ± Doppler'] : ['vert', 'Probabilité faible (≤ 0) : D-dimères']; },
    },
    edimbourg: {
      nom: 'Échelle d\'Édimbourg (EPDS)', cat: 'obst', desc: 'Dépistage de la dépression du post-partum (10 items). ≥ 12 : dépistage positif ; item 10 > 0 : idées suicidaires à évaluer.',
      items: [
        ['q1', 'J\'ai pu rire et voir le bon côté des choses', [['0', 'Autant que d\'habitude'], ['1', 'Pas tout à fait autant'], ['2', 'Vraiment moins'], ['3', 'Plus du tout']]],
        ['q2', 'Je me suis réjouie à l\'idée de ce qui allait arriver', [['0', 'Autant qu\'avant'], ['1', 'Un peu moins'], ['2', 'Bien moins'], ['3', 'Presque pas']]],
        ['q3', 'Je me suis reproché, sans raison, d\'être responsable quand les choses allaient mal', [['3', 'Oui, la plupart du temps'], ['2', 'Oui, parfois'], ['1', 'Pas très souvent'], ['0', 'Non, jamais']]],
        ['q4', 'Je me suis sentie inquiète ou soucieuse sans motif', [['0', 'Non, pas du tout'], ['1', 'Presque jamais'], ['2', 'Oui, parfois'], ['3', 'Oui, très souvent']]],
        ['q5', 'Je me suis sentie effrayée ou paniquée sans vraiment de raison', [['3', 'Oui, vraiment souvent'], ['2', 'Oui, parfois'], ['1', 'Non, pas très souvent'], ['0', 'Non, pas du tout']]],
        ['q6', 'J\'ai eu tendance à être dépassée par les événements', [['3', 'Oui, la plupart du temps'], ['2', 'Oui, parfois'], ['1', 'Non, le plus souvent je m\'en sors'], ['0', 'Non, je m\'en sors comme d\'habitude']]],
        ['q7', 'Je me suis sentie si malheureuse que j\'ai eu du mal à dormir', [['3', 'Oui, la plupart du temps'], ['2', 'Oui, parfois'], ['1', 'Pas très souvent'], ['0', 'Non, pas du tout']]],
        ['q8', 'Je me suis sentie triste ou peu heureuse', [['3', 'Oui, la plupart du temps'], ['2', 'Oui, très souvent'], ['1', 'Pas très souvent'], ['0', 'Non, pas du tout']]],
        ['q9', 'Je me suis sentie si malheureuse que j\'en ai pleuré', [['3', 'Oui, la plupart du temps'], ['2', 'Oui, très souvent'], ['1', 'Seulement de temps en temps'], ['0', 'Non, jamais']]],
        ['q10', 'Il m\'est arrivé de penser à me faire du mal', [['3', 'Oui, très souvent'], ['2', 'Parfois'], ['1', 'Presque jamais'], ['0', 'Jamais']]],
      ],
      interpret: function (t, v) { var a = []; if (num(v.q10) > 0) a = ['rouge', '⚠ Item 10 positif : idées suicidaires — évaluation du risque et orientation sans délai']; else if (t >= 12) a = ['rouge', 'Dépistage positif (≥ 12) : évaluation d\'une dépression du post-partum']; else if (t >= 10) a = ['orange', 'Zone intermédiaire (10-11) : à recontrôler']; else a = ['vert', 'Dépistage négatif (< 10)']; return a; },
    },
  };
  var CALCULS = {
    terme: { nom: 'Terme et âge gestationnel', desc: 'Par la date des dernières règles (règle de Naegele) ou la date de début de grossesse.',
      champs: [['ddr', 'Date des dernières règles', 'date'], ['cycle', 'Durée du cycle (jours)', 'num', '28']],
      calcule: function (v) {
        if (!v.ddr) return null;
        var corr = (num(v.cycle) || 28) - 28, ddg = ajouterJours(v.ddr, 14 + corr), terme = ajouterJours(ddg, 266);
        var j = ecartJours(ajouterJours(ddg, -14), aujourdhui()), sa = Math.floor(j / 7);
        return { html: 'Début de grossesse : <b>' + dFr(ddg) + '</b><br>Terme prévu (40 SA) : <b>' + dFr(terme) + '</b> · dépassement à 41 SA : <b>' + dFr(ajouterJours(ddg, 273)) + '</b>' + (j >= 0 && j < 300 ? '<br>Aujourd\'hui : <b>' + sa + ' SA + ' + (j - 7 * sa) + ' j</b>' : '') };
      } },
    bsa: { nom: 'Surface corporelle et IMC', desc: 'Indice de masse corporelle et surface corporelle (Mosteller).',
      champs: [['poids', 'Poids (kg)', 'num'], ['taille', 'Taille (cm)', 'num']],
      calcule: function (v) {
        var p = num(v.poids), t = num(v.taille); if (!p || !t) return null;
        var imc = p / Math.pow(t / 100, 2), sc = Math.sqrt(p * t / 3600), cat = imc < 18.5 ? 'insuffisance pondérale' : imc < 25 ? 'poids normal' : imc < 30 ? 'surpoids' : 'obésité';
        return { html: 'IMC : <b>' + fr(imc, 1) + ' kg/m²</b> (' + cat + ')<br>Surface corporelle : <b>' + fr(sc, 2) + ' m²</b>' };
      } },
    epf: { nom: 'Poids fœtal estimé (Hadlock)', desc: 'À partir de la biométrie échographique (PC, PA, LF).',
      champs: [['pc', 'Périmètre crânien (mm)', 'num'], ['pa', 'Périmètre abdominal (mm)', 'num'], ['lf', 'Longueur fémorale (mm)', 'num']],
      calcule: function (v) { var r = hadlock(num(v.pc) / 10, num(v.pa) / 10, num(v.lf) / 10); return r ? { html: 'Poids fœtal estimé : <b>' + fr(r, 0) + ' g</b> <span class="gy-aide">(formule de Hadlock à 3 paramètres)</span>' } : null; } },
    ddg_lcc: { nom: 'Datation par la LCC', desc: 'Âge gestationnel d\'après la longueur cranio-caudale (Robinson).',
      champs: [['lcc', 'Longueur cranio-caudale (mm)', 'num'], ['date', 'Date de l\'échographie', 'date']],
      calcule: function (v) {
        var ag = agLcc(num(v.lcc)); if (!ag) return v.lcc ? { html: '<span class="gy-aide">LCC hors de la plage de datation (10-95 mm).</span>' } : null;
        var sa = Math.floor(ag / 7), ddg = v.date ? ajouterJours(v.date, -Math.round(ag) + 14) : null;
        return { html: 'Âge gestationnel : <b>' + sa + ' SA + ' + Math.round(ag - 7 * sa) + ' j</b>' + (ddg ? '<br>Début de grossesse estimé : <b>' + dFr(ddg) + '</b> · DDR corrigée : <b>' + dFr(ajouterJours(ddg, -14)) + '</b> · terme : <b>' + dFr(ajouterJours(ddg, 266)) + '</b>' : '') };
      } },
  };
  function ouvrirScores(cle) {
    var p = patientCourant();
    var o = overlay('🧮 Scores et calculettes', p ? esc(p.name) : 'Gynéco-obstétrique', [['obst', 'Obstétrique'], ['gyn', 'Gynécologie'], ['calc', 'Calculettes']], cle || 'obst');
    onglets(o, function (k) { rendreScores(k); });
    rendreScores(cle || 'obst');
  }
  function rendreScores(cat) {
    var c = $('gyCorps'); if (!c) return;
    if (cat === 'calc') {
      c.innerHTML = Object.keys(CALCULS).map(function (k) {
        var s = CALCULS[k];
        return '<div class="gy-carte" data-calc="' + k + '"><h3>' + esc(s.nom) + '</h3><div class="gy-aide" style="margin-bottom:10px">' + esc(s.desc) + '</div><div class="gy-grille">'
          + s.champs.map(function (ch) { return champ(ch[1], ch[2] === 'date' ? inp('c.' + ch[0], '', '', 'date') : inp('c.' + ch[0], ch[3] || '', ch[3] ? '' : '')); }).join('') + '</div><div class="gy-res" id="res-' + k + '" style="display:none"></div></div>';
      }).join('');
      Object.keys(CALCULS).forEach(function (k) {
        var carte = c.querySelector('[data-calc="' + k + '"]'), maj = function () { var v = {}; CALCULS[k].champs.forEach(function (ch) { v[ch[0]] = val(carte, 'c.' + ch[0]); }); var r = CALCULS[k].calcule(v); var res = $('res-' + k); if (r) { res.innerHTML = r.html; res.style.display = 'block'; } else res.style.display = 'none'; };
        carte.querySelectorAll('[data-k]').forEach(function (el) { el.addEventListener('input', maj); el.addEventListener('change', maj); });
      });
      return;
    }
    var liste = Object.keys(SCORES).filter(function (k) { return SCORES[k].cat === cat; });
    c.innerHTML = '<div class="gy-carte"><div class="gy-ligne">' + liste.map(function (k, i) { return '<button class="gy-btn' + (i ? ' sec' : '') + '" data-s="' + k + '">' + esc(SCORES[k].nom) + '</button>'; }).join('') + '</div></div><div id="gyScore"></div>';
    var choisir = function (k) { c.querySelectorAll('[data-s]').forEach(function (b) { b.classList.toggle('sec', b.dataset.s !== k); }); rendreUnScore($('gyScore'), k); };
    c.querySelectorAll('[data-s]').forEach(function (b) { b.onclick = function () { choisir(b.dataset.s); }; });
    if (liste.length) choisir(liste[0]);
  }
  function rendreUnScore(z, cle) {
    var S = SCORES[cle];
    var dessiner = function () {
      var v = {}, total = 0, complet = true;
      z.querySelectorAll('[data-i]').forEach(function (el) { v[el.dataset.i] = el.value; if (el.value === '') complet = false; else total += num(el.value) || 0; });
      var it = S.interpret(total, v), res = $('gyResScore');
      if (res) res.innerHTML = '<div class="gy-ligne" style="justify-content:space-between"><span style="font-size:17px;font-weight:700">Total : ' + total + '</span><span class="gy-badge ' + it[0] + '">' + esc(it[1]) + '</span></div>';
    };
    z.innerHTML = '<div class="gy-carte"><h3>' + esc(S.nom) + '</h3><div class="gy-aide" style="margin-bottom:12px">' + esc(S.desc) + '</div>'
      + '<table class="gy-table">' + S.items.map(function (it) {
        return '<tr><td style="width:48%">' + esc(it[1]) + '</td><td><select class="gy-in" data-i="' + it[0] + '"><option value="">—</option>' + it[2].map(function (o) { return '<option value="' + o[0] + '">' + esc(o[1]) + '</option>'; }).join('') + '</select></td></tr>';
      }).join('') + '</table><div class="gy-res" id="gyResScore" style="margin-top:12px">Complétez les items.</div>'
      + '<div class="gy-ligne" style="justify-content:flex-end;margin-top:12px"><button class="gy-btn sec" data-a="imp">🖨 Imprimer</button>' + (patientCourant() ? '<button class="gy-btn" data-a="save">Enregistrer dans la consultation</button>' : '') + '</div></div>';
    z.querySelectorAll('[data-i]').forEach(function (el) { el.addEventListener('change', dessiner); });
    dessiner();
    z.querySelector('[data-a="imp"]').onclick = function () {
      var total = 0, lignes = [];
      z.querySelectorAll('[data-i]').forEach(function (el) { var it = S.items.filter(function (x) { return x[0] === el.dataset.i; })[0]; var lib = (it[2].filter(function (o) { return o[0] === el.value; })[0] || ['', '—'])[1]; lignes.push([it[1], lib, el.value || '']); if (el.value) total += num(el.value) || 0; });
      var it = S.interpret(total, {});
      imprimerHtml(S.nom, entete() + '<h1>' + esc(S.nom.toUpperCase()) + '</h1>' + (patientCourant() ? lignePatient(patientCourant()) : '') + '<table><tr><th>Item</th><th>Réponse</th><th>Points</th></tr>' + lignes.map(function (l) { return '<tr><td>' + esc(l[0]) + '</td><td>' + esc(l[1]) + '</td><td>' + esc(l[2]) + '</td></tr>'; }).join('') + '<tr><th colspan="2">Total</th><th>' + total + '</th></tr></table><p><b>Interprétation :</b> ' + esc(it[1]) + '</p><div class="sig">' + villeDate() + '<br><br>' + esc(C('drNom')) + '</div>');
    };
    var bs = z.querySelector('[data-a="save"]');
    if (bs) bs.onclick = function () {
      var total = 0, complet = true; z.querySelectorAll('[data-i]').forEach(function (el) { if (el.value === '') complet = false; else total += num(el.value) || 0; });
      if (!complet) { toast('Complétez tous les items avant d\'enregistrer', 'error'); return; }
      try {
        var ta = $('consultNote') || document.querySelector('textarea[id*="ote"]');
        var it = S.interpret(total, {}), ligne = S.nom + ' : ' + total + ' — ' + it[1];
        if (ta) { ta.value = (ta.value ? ta.value + '\n' : '') + ligne; ta.dispatchEvent(new Event('input')); toast('Ajouté à la note de consultation'); }
        else toast('Score : ' + total, 'success');
      } catch (e) { toast(e.message, 'error'); }
    };
  }
  function lignePatient(p) { return '<p><b>Patiente :</b> ' + esc(p.name) + (p.age ? ' — ' + esc(p.age) + ' ans' : '') + '</p>'; }
  window.ouvrirScoresGyneco = ouvrirScores;

  // ═════════════ Fiches d'éducation gynéco-obstétriques (français + arabe tunisien) ═════════════
  //  En gynéco, on remplace la bibliothèque des fiches (maladies chroniques) par des fiches propres à la spécialité.
  var FICHES_GYNECO = {
    gyn_grossesse: {
      pathologie: 'gyneco', icon: '🤰', color: '#7e22ce', title_fr: 'Bien vivre sa grossesse', title_ar: 'كيفاش تعيشي حملك بالباهي',
      intro_fr: 'Quelques conseils simples pour une grossesse en bonne santé, pour vous et votre bébé.',
      intro_ar: 'نصائح بسيطة باش يكون الحمل في صحة باهية ليك وللمولود.',
      sections: [
        { title_ar: '🥗 الماكلة', items_ar: ['كلي خضرة وغلة كل يوم، وبروتينات (لحم، حوت، بيض، حليب)', 'اغسلي الخضرة والغلة مليح، وتجنبي اللحم والحوت الني', 'نقصي القهوة (فنجان ولا زوز في النهار بركة)', 'اشربي الماء بكثرة (1.5 لتر في النهار)', 'كلي حمض الفوليك (أسيد فوليك) كيما قاللك الطبيب'] },
        { title_ar: '🚭 الحوايج اللي تتجنبيها', items_ar: ['الدخان والشيشة (حتى الدخان السلبي)', 'الكحول بالكامل', 'الأدوية بلا استشارة الطبيب', 'التعب الكبير والوقوف بالطول'] },
        { title_ar: '⚠️ علامات لازم تمشي للطبيب دغري', items_ar: ['نزيف ولا ماء يسيل', 'وجيعة بطن قوية ولا تقلصات', 'صداع قوي ولا ضبابية في العين ولا انتفاخ مفاجئ', 'سخانة', 'نقص ولا توقف في حركة المولود'] },
      ],
    },
    gyn_allaitement: {
      pathologie: 'gyneco', icon: '🤱', color: '#db2777', title_fr: 'L\'allaitement maternel', title_ar: 'الرضاعة الطبيعية',
      intro_fr: 'Le lait maternel est l\'aliment idéal du nourrisson. Voici comment bien démarrer l\'allaitement.',
      intro_ar: 'حليب الأم هو أحسن ماكلة للمولود. هاكا كيفاش تبداي الرضاعة بالباهي.',
      sections: [
        { title_ar: '✅ البداية', items_ar: ['رضّعي مولودك في أول ساعة بعد الولادة كان ينجم', 'رضّعي كل ما يطلب (8 لـ 12 مرة في النهار)', 'خلي المولود يفرغ بزولة قبل ما تبدلي للثانية', 'الوضعية المليحة: فم المولود يشد الهالة كاملة موش راس البزولة بركة'] },
        { title_ar: '💧 باش يكفي الحليب', items_ar: ['رضّعي بكثرة — كل ما ترضّعي يزيد الحليب', 'اشربي ماء وكلي مليح', 'ارتاحي قد ما تنجمي', 'المولود يبلل 6 حفّاضات في النهار = الحليب كافي'] },
        { title_ar: '⚠️ شوفي الطبيب كان', items_ar: ['البزولة محمرة، موجعة ولا فيها شقوق كبيرة', 'سخانة مع وجيعة في البزولة (التهاب)', 'المولود ما يزيدش في الوزن'] },
      ],
    },
    gyn_contraception: {
      pathologie: 'gyneco', icon: '💊', color: '#9d174d', title_fr: 'La contraception', title_ar: 'منع الحمل',
      intro_fr: 'Choisir et bien utiliser sa contraception. Parlez-en avec votre médecin pour la méthode la plus adaptée.',
      intro_ar: 'كيفاش تختاري وتستعملي وسيلة منع الحمل. احكي مع طبيبك باش تلقاي اللي تنجم ليك.',
      sections: [
        { title_ar: '💊 الحبوب (البيلول)', items_ar: ['اشربي الحبة كل يوم في نفس الوقت', 'كان نسيتي حبة: اشربيها كيف تفكّري، وكمّلي عادي', 'كان نسيتي أكثر من 12 ساعة: استعملي الكابوت زيادة 7 أيام', 'التقيؤ ولا الإسهال ينجم ينقص الفعالية'] },
        { title_ar: '🔄 وسائل أخرى', items_ar: ['اللولب (ستيريلي): يقعد 5 لـ 10 سنين', 'الزرع تحت الجلد (أنبلان): 3 سنين', 'الإبرة: كل 3 أشهر', 'الكابوت: يحمي زادة من الأمراض المنقولة جنسيا'] },
        { title_ar: '⚠️ شوفي الطبيب كان', items_ar: ['وجيعة ساق ولا صدر ولا ضيق نفس (تحت البيلول)', 'صداع قوي مفاجئ', 'نزيف كثير وغير عادي'] },
      ],
    },
    gyn_dg: {
      pathologie: 'gyneco', icon: '🩸', color: '#ea580c', title_fr: 'Le diabète gestationnel', title_ar: 'سكري الحمل',
      intro_fr: 'Le diabète de la grossesse se contrôle surtout par l\'alimentation et l\'activité. Bien le suivre protège vous et votre bébé.',
      intro_ar: 'سكري الحمل يتسيطر عليه بالماكلة والحركة. المتابعة المليحة تحميك أنت والمولود.',
      sections: [
        { title_ar: '🥗 الماكلة', items_ar: ['نقصي السكريات السريعة: حلويات، مشروبات غازية، عصير', 'اقسمي الماكلة: 3 وجبات + 2 لمجة خفيفة', 'فضّلي الخبز الكامل والبقول والخضرة', 'ما تخلّيش روحك بلا فطور'] },
        { title_ar: '🚶 الحركة والمتابعة', items_ar: ['امشي 30 دقيقة في النهار كان ما كان مانع', 'قيسي السكر في الدم كيما قاللك الطبيب', 'أحيانا يلزم أنسولين — هو بلا خطر على المولود'] },
        { title_ar: 'ℹ️ بعد الولادة', items_ar: ['السكري أغلب الوقت يمشي بعد الولادة', 'أعملي تحليل السكر بعد 6 أسابيع كيما قاللك الطبيب', 'عندك خطر تولي مصابة بالسكري مستقبلا: راقبي وزنك وماكلتك'] },
      ],
    },
    gyn_hta: {
      pathologie: 'gyneco', icon: '💓', color: '#dc2626', title_fr: 'HTA et prééclampsie', title_ar: 'ضغط الدم والتسمّم الحملي',
      intro_fr: 'L\'hypertension de la grossesse doit être surveillée de près. Certains signes imposent une consultation immédiate.',
      intro_ar: 'ارتفاع الضغط في الحمل يلزم مراقبة من قريب. فما علامات لازم تمشي للطبيب دغري.',
      sections: [
        { title_ar: '⚠️ علامات خطيرة — امشي للطبيب دغري', items_ar: ['صداع قوي ما يبراش', 'ضبابية ولا ومضات في العين', 'وجيعة قوية فوق المعدة (تحت الأضلاع)', 'انتفاخ مفاجئ في الوجه واليدين والساقين', 'نقص في البول'] },
        { title_ar: '🩺 المتابعة', items_ar: ['قيسي الضغط بانتظام كيما قاللك الطبيب', 'ما تهمليش مواعيد المتابعة والتحاليل (بول، دم)', 'خذّي الدواء بانتظام كان وصفهولك الطبيب', 'الراحة مهمة'] },
      ],
    },
    gyn_menopause: {
      pathologie: 'gyneco', icon: '🌸', color: '#be185d', title_fr: 'La ménopause', title_ar: 'سن اليأس (الضهي)',
      intro_fr: 'La ménopause est une étape naturelle. Quelques mesures aident à mieux vivre cette période et à protéger les os et le cœur.',
      intro_ar: 'الضهي مرحلة طبيعية. فما حوايج بسيطة تعاونك تعيشي هالفترة بالباهي وتحمي عظامك وقلبك.',
      sections: [
        { title_ar: '🔥 التبوريدة (الهبّات)', items_ar: ['البسي حوايج خفيفة وبطبقات', 'تجنبي القهوة، الحار، والكحول', 'العلاج الهرموني ينجم يعاون في حالات معينة — احكي مع طبيبك'] },
        { title_ar: '🦴 العظام والقلب', items_ar: ['كلي ماكلة فيها كالسيوم (حليب، ياغورت، جبن)', 'امشي وتحرّكي بانتظام', 'نقصي الدخان والملح والدهون', 'طبيبك ينجم يطلب كثافة العظام (أوستيودنسيتومتري)'] },
        { title_ar: '🩺 المتابعة', items_ar: ['كمّلي الفحص المنتظم للثدي (ماموغرافي)', 'أي نزيف بعد الضهي = شوفي الطبيب دغري'] },
      ],
    },
  };
  function fichesGyneco() { try { if (typeof EDUC_FICHES === 'object' && EDUC_FICHES) { Object.keys(FICHES_GYNECO).forEach(function (k) { EDUC_FICHES[k] = FICHES_GYNECO[k]; }); return true; } } catch (e) {} return false; }
  // En gynéco, la bibliothèque n'affiche que les fiches gynéco (grossesse, allaitement, contraception, DG, HTA, ménopause).
  if (typeof window.ouvrirFichesEducation === 'function') {
    var educAvant = window.ouvrirFichesEducation;
    window.ouvrirFichesEducation = function () {
      if (!fichesGyneco()) return educAvant.apply(this, arguments);
      // N'afficher que les fiches gynéco : retirer les autres de la liste (les fiches gynéco restent utilisables au clic).
      var sauve = {};
      try { Object.keys(EDUC_FICHES).forEach(function (k) { if (!FICHES_GYNECO[k]) { sauve[k] = EDUC_FICHES[k]; delete EDUC_FICHES[k]; } }); } catch (e) {}
      try { return educAvant.apply(this, arguments); }
      finally { try { Object.keys(sauve).forEach(function (k) { EDUC_FICHES[k] = sauve[k]; }); } catch (e) {} }
    };
  }

  window.ouvrirDossierGyneco = ouvrirDossier;
  window.ouvrirSuiviGrossesses = ouvrirSuivi;
  window.__gyneco = { agLcc: agLcc, datation: datation, saAu: saAu, hadlock: hadlock, priseRecommandee: priseRecommandee, hgpo: hgpo, glycemieT1: glycemieT1, alertesVisite: alertesVisite, prochainsDepistages: prochainsDepistages, echeanceContraception: echeanceContraception, etatExamen: etatExamen, CALENDRIER: CALENDRIER };
})();
