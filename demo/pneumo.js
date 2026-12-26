/* ═══════════════════════════════════════════════════════════════════
 *  Cabinet de pneumologie
 *  • Dossier respiratoire du patient, en 9 onglets : spirométrie / EFR, BPCO, asthme, sommeil, tabac, tuberculose,
 *    nodule pulmonaire, oxygène et VNI, comptes rendus (fibroscopie, ponction pleurale, EFR).
 *  • Suivi respiratoire : contrôles à prévoir pour tous les patients (tuberculose, nodules, oxygène, PPC, sevrage).
 *  • Fiche de consultation : examen pulmonaire ouvert par défaut ; examen ostéo-articulaire, échographie thyroïdienne,
 *    échographie abdominale et bandelette urinaire retirés, ainsi que les constantes LDL et HDL.
 *    Les données déjà saisies à ces endroits restent enregistrées.
 *  • Panneau « Recommandations » réduit à la pneumologie (BPCO, asthme, cancer du poumon, sevrage, grippe, pneumocoque).
 *  Chargé si la spécialité du profil est la pneumologie.
 *  Données : pneumo_suivi (une ligne par patient). La secrétaire n'y a pas accès (accès refusé par défaut côté serveur).
 *
 *  Sources : GOLD 2026 (groupes A/B/E, une seule exacerbation modérée suffit pour E) ; GINA 2026 (contrôle, paliers piste 1) ;
 *  ERS/ATS 2022 (z-scores, réversibilité > 10 % de la théorique) ; Fleischner 2017 (nodules) ; HAS 2012 (oxygénothérapie) ;
 *  HAS 2014 (test de Fagerström) ; OMS module 4 (tuberculose sensible) et ATS 2006 (hépatotoxicité).
 *  CAT, ACT, Epworth et STOP-Bang sont sous licence : seules les notes totales sont saisies, les questions ne sont pas reproduites.
 * ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if ((window.__CABINET_ROLE__ || 'medecin') !== 'medecin') return;

  // ═════════════ Outils ═════════════
  var esc = function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
  var $ = function (id) { return document.getElementById(id); };
  var pad2 = function (n) { return (n < 10 ? '0' : '') + n; };
  var isoJour = function (d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); };
  var aujourdhui = function () { return isoJour(new Date()); };
  var dFr = function (iso) { if (!iso) return ''; var p = String(iso).slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : iso; };
  var ajouterJours = function (iso, n) { var d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return isoJour(d); };
  // Ajout de mois sans débordement : 31 janvier + 1 mois = 28 (ou 29) février
  var ajouterMois = function (iso, n) {
    var p = String(iso).slice(0, 10).split('-').map(Number), m = p[1] - 1 + n, a = p[0] + Math.floor(m / 12); m = ((m % 12) + 12) % 12;
    return a + '-' + pad2(m + 1) + '-' + pad2(Math.min(p[2], new Date(a, m + 1, 0).getDate()));
  };
  var ecartJours = function (a, b) { return Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5); };
  var num = function (v) { var n = parseFloat(String(v == null ? '' : v).replace(',', '.').replace('−', '-')); return isNaN(n) ? null : n; };
  var arr = function (x, n) { var f = Math.pow(10, n || 0); return Math.round((x + Number.EPSILON) * f) / f; };
  var fr = function (x, n) { return x == null || x === '' ? '' : String(n == null ? x : arr(+x, n)).replace('.', ','); };
  var toast = function (m, t) { try { if (typeof showToast === 'function') return showToast(m, t || 'success'); } catch (e) {} };
  var parDate = function (a, b) { return String(a.date).localeCompare(String(b.date)); };
  async function q(prom) { var r = await prom; if (r && r.error) throw new Error(r.error.message || String(r.error)); return r ? r.data : null; }
  function patientsListe() { try { return typeof patients !== 'undefined' ? patients : (window.patients || []); } catch (e) { return []; } }
  function patientCourant() { try { if (typeof currentPatientIdx === 'number' && currentPatientIdx !== null) return patientsListe()[currentPatientIdx] || null; } catch (e) {} return null; }
  function patientParId(id) { return patientsListe().filter(function (p) { return String(p.id) === String(id); })[0] || null; }

  // ═════════════ 1. Spirométrie ═════════════
  // Saisies invraisemblables : message, aucun calcul
  function controleEfr(e) {
    var L = [['vems', 'VEMS'], ['cvf', 'CVF'], ['vemsPost', 'VEMS après bronchodilatateur'], ['cvfPost', 'CVF après bronchodilatateur']];
    for (var i = 0; i < L.length; i++) {
      var v = num(e[L[i][0]]);
      if (v != null && (v <= 0 || v > 10)) return L[i][1] + ' ' + fr(v) + ' : valeur invraisemblable en litres' + (v >= 100 ? ' (saisie en mL ? diviser par 1000)' : '') + '. Aucun calcul fait.';
    }
    var a = num(e.vems), b = num(e.cvf), c = num(e.vemsPost), d = num(e.cvfPost);
    if (a != null && b != null && a > b) return 'Le VEMS dépasse la CVF : vérifiez la saisie. Aucun calcul fait.';
    if (c != null && d != null && c > d) return 'Après bronchodilatateur, le VEMS dépasse la CVF : vérifiez la saisie. Aucun calcul fait.';
    var P = [['vemsPct', 'VEMS % théorique'], ['cvfPct', 'CVF % théorique'], ['cptPct', 'CPT % théorique'], ['dlcoPct', 'DLCO % théorique']];
    for (i = 0; i < P.length; i++) { v = num(e[P[i][0]]); if (v != null && (v < 5 || v > 250)) return P[i][1] + ' ' + fr(v) + ' : valeur invraisemblable. Aucun calcul fait.'; }
    var Z = [['zVems', 'z-score du VEMS'], ['zCvf', 'z-score de la CVF'], ['zRatio', 'z-score du rapport']];
    for (i = 0; i < Z.length; i++) { v = num(e[Z[i][0]]); if (v != null && Math.abs(v) > 10) return Z[i][1] + ' ' + fr(v) + ' : valeur invraisemblable. Aucun calcul fait.'; }
    v = num(e.linRatio); if (v != null && (v < 40 || v > 95)) return 'Limite inférieure du rapport ' + fr(v) + ' : à saisir en %, par exemple 70,2. Aucun calcul fait.';
    return null;
  }
  // Réversibilité : ERS/ATS 2022 (> 10 % de la valeur théorique) et critère antérieur (≥ 12 % et ≥ 200 mL)
  function reversibilite(avant, apres, pctTheo) {
    var a = num(avant), b = num(apres), t = num(pctTheo); if (a == null || b == null) return null;
    var d = arr(b - a, 3), pctBase = d / a * 100, pctTheoDelta = t ? d / (a / (t / 100)) * 100 : null;
    return { mL: Math.round(d * 1000), pctBase: arr(pctBase, 1), pctTheo: pctTheoDelta == null ? null : arr(pctTheoDelta, 1),
      crit2022: pctTheoDelta == null ? null : arr(pctTheoDelta, 1) > 10, crit2005: d >= 0.2 && arr(pctBase, 1) >= 12 };
  }
  var BORNE = -1.645;
  function severiteZ(z) { z = num(z); return z == null ? null : z >= BORNE ? 'normal' : z >= -2.5 ? 'léger' : z >= -4 ? 'modéré' : 'sévère'; }
  function gradeGold(pct) { pct = num(pct); return pct == null ? null : pct >= 80 ? 1 : pct >= 50 ? 2 : pct >= 30 ? 3 : 4; }
  function interpreterEfr(e) {
    var err = controleEfr(e); if (err) return { erreur: err };
    var v = num(e.vems), c = num(e.cvf), vp = num(e.vemsPost), cp = num(e.cvfPost);
    if (v == null || c == null) return { incomplet: true };
    var rAvant = v / c * 100, rApres = vp != null && cp != null ? vp / cp * 100 : null, r = rApres != null ? rApres : rAvant;
    var z = num(e.zRatio), lin = num(e.linRatio), fixe = r < 70, obs, critere;
    if (z != null) { obs = z < BORNE; critere = 'z-score du rapport ' + fr(z) + ' (seuil −1,645)'; }
    else if (lin != null) { obs = r < lin; critere = 'rapport ' + fr(r, 1) + ' % comparé à la limite inférieure ' + fr(lin) + ' %'; }
    else { obs = fixe; critere = 'rapport ' + fr(r, 1) + ' % comparé au seuil fixe de 70 %'; }
    var notes = [];
    if (z != null || lin != null) {
      if (fixe && !obs) notes.push('Rapport sous 70 % mais au-dessus de la limite inférieure de la normale : le seuil fixe surdiagnostique chez le sujet âgé.');
      if (!fixe && obs) notes.push('Rapport au-dessus de 70 % mais sous la limite inférieure de la normale : le seuil fixe sous-diagnostique chez le sujet jeune.');
    }
    if (obs && rApres == null) notes.push('Mesure sans bronchodilatateur : une BPCO se confirme sur le rapport après bronchodilatateur.');
    var zc = num(e.zCvf), pc = num(e.cvfPct), zv = num(e.zVems), pv = num(e.vemsPct), cpt = num(e.cptPct);
    var cvfBasse = zc != null ? zc < BORNE : pc != null ? pc < 80 : null, vemsBas = zv != null ? zv < BORNE : pv != null ? pv < 80 : null, profil;
    if (obs) {
      if (cvfBasse) profil = cpt == null ? 'Trouble obstructif avec CVF basse : mesurer la CPT (trouble mixte ou distension)' : cpt < 80 ? 'Trouble mixte, obstructif et restrictif' : 'Trouble obstructif avec CVF basse et CPT conservée (distension)';
      else profil = 'Trouble ventilatoire obstructif';
    } else if (cvfBasse) profil = cpt == null ? 'CVF basse sans obstruction : suspicion de trouble restrictif, à confirmer par la CPT' : cpt < 80 ? 'Trouble ventilatoire restrictif' : 'CVF basse avec CPT conservée : profil non spécifique';
    else if (vemsBas) profil = 'VEMS bas avec rapport conservé (PRISm)';
    else if (cvfBasse == null) profil = 'Pas d\'obstruction ; restriction non évaluable sans la CVF en % ou en z-score';
    else profil = 'Pas de trouble ventilatoire';
    if (cpt != null && cvfBasse) notes.push('CPT jugée ici sur 80 % de la théorique ; la limite inférieure de la normale de l\'appareil est préférable.');
    var out = { rapport: arr(r, 1), apres: rApres != null, obstruction: obs, critere: critere, profil: profil, notes: notes,
      severite: severiteZ(zv), gold: rApres != null && rApres < 70 ? gradeGold(num(e.vemsPostPct) != null ? e.vemsPostPct : e.vemsPct) : null,
      revVems: reversibilite(v, vp, pv), revCvf: reversibilite(c, cp, pc) };
    var R = [out.revVems, out.revCvf].filter(Boolean);
    out.reversible = R.length ? R.some(function (x) { return x.crit2022 === true; }) || (R.every(function (x) { return x.crit2022 === null; }) ? R.some(function (x) { return x.crit2005; }) : false) : null;
    out.reversible2005 = R.length ? R.some(function (x) { return x.crit2005; }) : null;
    return out;
  }
  function texteEfr(e) {
    var r = interpreterEfr(e); if (r.erreur) return r.erreur; if (r.incomplet) return '';
    var t = r.profil + ' (' + r.critere + ').';
    if (r.severite) t += ' VEMS : ' + (r.severite === 'normal' ? 'dans les limites de la normale' : 'atteinte de degré ' + r.severite) + ' (z-score ' + fr(num(e.zVems)) + ').';
    if (r.gold) t += ' Grade GOLD ' + r.gold + ' si le diagnostic de BPCO est retenu.';
    var dire = function (nom, x) {
      return x ? ' ' + nom + ' après bronchodilatateur : ' + (x.mL >= 0 ? '+' : '−') + Math.abs(x.mL) + ' mL, soit ' + fr(x.pctBase) + ' % de la valeur initiale' + (x.pctTheo != null ? ' et ' + fr(x.pctTheo) + ' % de la théorique' : '') + '.' : '';
    };
    t += dire('VEMS', r.revVems) + dire('CVF', r.revCvf);
    if (r.reversible != null) t += r.reversible ? ' Réversibilité significative.' : ' Réversibilité non significative.';
    if (r.reversible != null && r.reversible !== r.reversible2005) t += ' Les deux critères divergent : ERS/ATS 2022 (> 10 % de la théorique) ' + (r.reversible ? 'positif' : 'négatif') + ', critère ≥ 12 % et ≥ 200 mL ' + (r.reversible2005 ? 'positif' : 'négatif') + '.';
    return t;
  }

  // ═════════════ 2. BPCO ═════════════
  var MMRC = ['0 — essoufflé seulement à l\'effort intense', '1 — essoufflé en marche rapide ou en légère pente', '2 — marche moins vite que ceux de son âge ou s\'arrête', '3 — s\'arrête après environ 100 m ou quelques minutes', '4 — trop essoufflé pour sortir, ou à l\'habillage'];
  function exacerbationsSurUnAn(L, date) {
    var debut = ajouterMois(date, -12), M = (L || []).filter(function (x) { return x.date && x.date > debut && x.date <= date; });
    return { moderees: M.filter(function (x) { return x.gravite === 'moderee'; }).length, severes: M.filter(function (x) { return x.gravite === 'severe'; }).length };
  }
  function groupeGold(mmrc, cat, moderees, severes) {
    var m = num(mmrc), c = num(cat);
    if (c != null && (c < 0 || c > 40)) return { erreur: 'Le CAT va de 0 à 40.' };
    if ((moderees || 0) + (severes || 0) >= 1) return { groupe: 'E', motif: 'au moins une exacerbation modérée ou sévère en 12 mois' };
    if (m == null && c == null) return { groupe: null, motif: 'mMRC ou CAT à renseigner' };
    var sympto = (m != null && m >= 2) || (c != null && c >= 10);
    return { groupe: sympto ? 'B' : 'A', motif: sympto ? 'mMRC ≥ 2 ou CAT ≥ 10, sans exacerbation' : 'peu de symptômes, sans exacerbation' };
  }
  function conseilGold(g, eos) {
    var e = num(eos);
    if (g === 'A') return 'Traitement initial : un bronchodilatateur, de préférence de longue durée d\'action.';
    if (g === 'B') return 'Traitement initial : association LABA + LAMA.';
    if (g === 'E') return 'Traitement initial : association LABA + LAMA ; corticoïde inhalé à discuter selon les éosinophiles' + (e == null ? ' (à doser).' : e >= 300 ? ' (≥ 300/µL : en faveur).' : e < 100 ? ' (< 100/µL : bénéfice peu probable).' : ' (100 à 299/µL : au cas par cas).');
    return '';
  }

  // ═════════════ 3. Asthme ═════════════
  var CONTROLE = [['jour', 'Symptômes le jour plus de 2 fois par semaine'], ['nuit', 'Réveil nocturne dû à l\'asthme'], ['secours', 'Bronchodilatateur de courte durée plus de 2 fois par semaine (hors avant l\'effort)'], ['activite', 'Activités limitées par l\'asthme']];
  var RISQUES = [['exac', 'Exacerbation sévère dans l\'année'], ['rea', 'Antécédent d\'intubation ou de réanimation pour asthme'], ['saba', '3 flacons ou plus de bronchodilatateur de courte durée par an'], ['csi', 'Pas de corticoïde inhalé, oublis ou mauvaise technique'], ['vems', 'VEMS < 60 % de la théorique'], ['tabac', 'Tabac, vapotage ou exposition'], ['comorb', 'Obésité, rhinosinusite, reflux, allergie alimentaire ou grossesse'], ['eos', 'Éosinophiles ou FeNO élevés']];
  var PALIERS = [['', 'Palier actuel'], ['1', 'Palier 1–2 : CSI-formotérol faible dose, à la demande'], ['3', 'Palier 3 : CSI-formotérol faible dose, matin et soir et à la demande'], ['4', 'Palier 4 : CSI-formotérol dose moyenne, matin et soir et à la demande'], ['5', 'Palier 5 : avis spécialisé, phénotype, traitement additionnel'], ['autre', 'Autre schéma (piste 2, sans formotérol)']];
  function controleGina(r) { var n = CONTROLE.filter(function (x) { return r && r[x[0]]; }).length; return { n: n, niveau: n === 0 ? 'controle' : n <= 2 ? 'partiel' : 'non', texte: n === 0 ? 'Asthme bien contrôlé' : n <= 2 ? 'Asthme partiellement contrôlé' : 'Asthme non contrôlé' }; }
  function interpAct(t) { t = num(t); return t == null ? '' : t < 5 || t > 25 ? 'L\'ACT va de 5 à 25' : t >= 20 ? 'bien contrôlé (≥ 20)' : t >= 16 ? 'insuffisamment contrôlé (16 à 19)' : 'très mal contrôlé (≤ 15)'; }
  function zonesDep(meilleur) { var m = num(meilleur); return m == null || m < 60 || m > 900 ? null : { vert: Math.round(m * 0.8), rouge: Math.round(m * 0.6) }; }
  var DISPOSITIFS = {
    ad: ['Aérosol-doseur', ['Agite le flacon', 'Vide ses poumons avant', 'Déclenche au début d\'une inspiration lente', 'Inspire profondément', 'Retient son souffle 10 secondes', 'Rince la bouche (corticoïde)']],
    chambre: ['Aérosol-doseur avec chambre', ['Agite le flacon', 'Adapte bien l\'embout ou le masque', 'Une seule bouffée à la fois', 'Inspire lentement ou respire 5 à 10 fois', 'Entretien de la chambre connu', 'Rince la bouche (corticoïde)']],
    poudre: ['Inhalateur de poudre', ['Charge la dose correctement', 'Vide ses poumons hors de l\'appareil', 'Inspire vite et fort', 'Retient son souffle 10 secondes', 'Vérifie que la dose est prise', 'Rince la bouche (corticoïde)']],
    brume: ['Brumisat', ['Arme et ouvre correctement', 'Vide ses poumons avant', 'Déclenche en début d\'inspiration lente', 'Inspire profondément', 'Retient son souffle 10 secondes']],
  };

  // ═════════════ 4. Sommeil ═════════════
  function interpEpworth(t) { t = num(t); return t == null ? '' : t < 0 || t > 24 ? 'L\'échelle va de 0 à 24' : t > 10 ? 'somnolence diurne excessive (> 10)' : 'pas de somnolence excessive (≤ 10)'; }
  function interpStop(t) { t = num(t); return t == null ? '' : t < 0 || t > 8 ? 'Le score va de 0 à 8' : t <= 2 ? 'risque faible (0–2)' : t <= 4 ? 'risque intermédiaire (3–4)' : 'risque élevé (5–8)'; }
  function interpIah(t) { t = num(t); return t == null ? '' : t < 0 || t > 200 ? 'valeur invraisemblable' : t < 5 ? 'pas de syndrome d\'apnées (< 5/h)' : t < 15 ? 'léger (5 à < 15/h)' : t < 30 ? 'modéré (15 à < 30/h)' : 'sévère (≥ 30/h)'; }
  function interpPpc(r) {
    var h = num(r.heures), n = num(r.nuits), i = num(r.iah), A = [];
    if (h != null && h < 4) A.push('moins de 4 h par nuit');
    if (n != null && n < 70) A.push('moins de 70 % des nuits à 4 h ou plus');
    if (i != null && i >= 5) A.push('IAH résiduel ≥ 5/h');
    return A;
  }

  // ═════════════ 5. Tabac ═════════════
  function paquetsAnnees(periodes) { return arr((periodes || []).reduce(function (s, p) { return s + (num(p.cig) || 0) / 20 * (num(p.annees) || 0); }, 0), 1); }
  var FAGER = [
    ['Première cigarette après le réveil', [[3, 'dans les 5 minutes'], [2, '6 à 30 minutes'], [1, '31 à 60 minutes'], [0, 'après 60 minutes']]],
    ['Difficile de s\'abstenir là où c\'est interdit', [[1, 'oui'], [0, 'non']]],
    ['Cigarette la plus difficile à supprimer', [[1, 'la première du matin'], [0, 'une autre']]],
    ['Cigarettes par jour', [[0, '10 ou moins'], [1, '11 à 20'], [2, '21 à 30'], [3, '31 ou plus']]],
    ['Fume davantage le matin que le reste de la journée', [[1, 'oui'], [0, 'non']]],
    ['Fume même malade et alité', [[1, 'oui'], [0, 'non']]],
  ];
  function fagerstrom(v) {
    if (!v || v.length < 6 || v.some(function (x) { return x === '' || x == null; })) return null;
    var t = v.reduce(function (s, x) { return s + (+x); }, 0);
    return { total: t, texte: t <= 2 ? 'pas de dépendance' : t <= 4 ? 'dépendance faible' : t <= 6 ? 'dépendance moyenne' : 'dépendance forte' };
  }

  // ═════════════ 6. Tuberculose ═════════════
  // Comprimé quadruple : H 75, R 150, Z 400, E 275 mg ; comprimé double : H 75, R 150 mg
  var ADF = { h: 75, r: 150, z: 400, e: 275 }, FOURCHETTES = { h: [4, 6, 'Isoniazide'], r: [8, 12, 'Rifampicine'], z: [20, 30, 'Pyrazinamide'], e: [15, 20, 'Éthambutol'] };
  function dosesAdf(poids, cp, phase) {
    var p = num(poids), n = num(cp); if (p == null || n == null || p < 25 || p > 200 || n <= 0 || n > 6) return null;
    return (phase === 'entretien' ? ['h', 'r'] : ['h', 'r', 'z', 'e']).map(function (k) {
      var mg = ADF[k] * n, d = arr(mg / p, 1), F = FOURCHETTES[k];
      return { nom: F[2], mg: mg, parKg: d, fourchette: F[0] + '–' + F[1], etat: d < F[0] ? 'bas' : d > F[1] ? 'haut' : 'ok' };
    });
  }
  function calendrierTb(t) {
    if (!t || !t.debut) return [];
    var duree = num(t.duree) || 6, L = [{ cle: 'm2', mois: 2, quoi: 'Contrôle du 2e mois (fin de la phase intensive)' }];
    if (duree > 5) L.push({ cle: 'm5', mois: 5, quoi: 'Contrôle du 5e mois' });
    L.push({ cle: 'fin', mois: duree, quoi: 'Contrôle de fin de traitement (' + duree + 'e mois)' });
    return L.map(function (x) { x.date = ajouterMois(t.debut, x.mois); return x; });
  }
  function interpFoie(b) {
    var lsn = num(b.lsn) || 40, m = Math.max(num(b.asat) || 0, num(b.alat) || 0) / lsn, bili = num(b.bili);
    if (!num(b.asat) && !num(b.alat)) return null;
    var stop = m >= 5 || (m >= 3 && b.sympt) || (bili != null && bili > 2);
    return { fois: arr(m, 1), niveau: stop ? 'rouge' : m >= 3 ? 'orange' : m > 1 ? 'jaune' : 'vert',
      texte: stop ? 'Arrêt de l\'isoniazide, de la rifampicine et du pyrazinamide, bilan hépatique complet et avis spécialisé.'
        : m >= 3 ? 'Sans symptôme sous 5 N : poursuite possible avec contrôle rapproché ; arrêt si symptômes.' : m > 1 ? 'Élévation modérée : surveillance clinique et biologique.' : 'Normal.' };
  }

  // ═════════════ 7. Nodule (Fleischner 2017) ═════════════
  function fleischner(n) {
    var brut = num(n.taille); if (brut == null) return null;
    if (brut <= 0 || brut > 30) return { texte: brut > 30 ? 'Plus de 30 mm : masse pulmonaire, hors du cadre des nodules. Bilan diagnostique sans attendre.' : 'Taille à vérifier.', controles: [], urgent: brut > 30 };
    if (n.exclu) return { texte: 'Recommandations Fleischner non applicables (moins de 35 ans, cancer connu, immunodépression ou dépistage organisé) : décision au cas par cas.', controles: [] };
    var t = Math.round(brut), haut = n.risque === 'eleve', mult = n.nombre === 'multiple', C = function (a, b, o, quoi) { return { de: a, a: b, option: !!o, quoi: quoi || 'Scanner de contrôle' }; };
    if (n.type === 'solide') {
      if (t < 6) return haut ? { texte: 'Solide < 6 mm, risque élevé : scanner facultatif à 12 mois.', controles: [C(12, 12, true)] } : { texte: 'Solide < 6 mm, risque faible : pas de contrôle systématique.', controles: [] };
      if (mult) return { texte: 'Nodules solides multiples ≥ 6 mm : scanner à 3–6 mois, puis à 18–24 mois' + (haut ? '.' : ' (second à discuter).') + ' Se régler sur le nodule le plus suspect.', controles: [C(3, 6), C(18, 24, !haut)] };
      if (t <= 8) return { texte: 'Solide de 6 à 8 mm : scanner à 6–12 mois, puis à 18–24 mois' + (haut ? '.' : ' (second à discuter).'), controles: [C(6, 12), C(18, 24, !haut)] };
      return { texte: 'Solide > 8 mm : scanner à 3 mois, TEP-scanner ou prélèvement, à discuter en réunion pluridisciplinaire.', controles: [C(3, 3)], urgent: true };
    }
    if (mult) return t < 6 ? { texte: 'Nodules subsolides multiples < 6 mm : scanner à 3–6 mois ; si stables, à 2 et 4 ans à discuter.', controles: [C(3, 6), C(24, 24, true), C(48, 48, true)] }
      : { texte: 'Nodules subsolides multiples ≥ 6 mm : scanner à 3–6 mois, puis conduite selon le nodule le plus suspect.', controles: [C(3, 6)] };
    if (t < 6) return { texte: 'Nodule subsolide < 6 mm : pas de contrôle systématique.', controles: [] };
    if (n.type === 'depoli') return { texte: 'Verre dépoli pur ≥ 6 mm : scanner à 6–12 mois ; s\'il persiste, tous les 2 ans jusqu\'à 5 ans.', controles: [C(6, 12), C(36, 36), C(60, 60)] };
    var s = num(n.solide), susp = s != null && Math.round(s) >= 6;
    return susp ? { texte: 'Mixte avec composante solide ≥ 6 mm : très suspect s\'il persiste à 3–6 mois. TEP-scanner, prélèvement ou chirurgie à discuter.', controles: [C(3, 6)], urgent: true }
      : { texte: 'Mixte ≥ 6 mm : scanner à 3–6 mois ; s\'il est stable avec une composante solide < 6 mm, tous les ans pendant 5 ans.', controles: [C(3, 6), C(12, 12), C(24, 24), C(36, 36), C(48, 48), C(60, 60)] };
  }
  // Prochain scanner : le énième contrôle prévu est couvert par le énième scanner de suivi
  function prochainNodule(n) {
    var r = n && n.date ? fleischner(n) : null; if (!r || n.clos) return null;
    // Croissance de 2 mm ou plus : le calendrier ne s'applique plus, le dossier est à revoir dès maintenant
    if (croissance(n) >= 2) { var d = (n.suivis || []).slice().sort(parDate).pop().date; return { du: d, au: d, croissance: true }; }
    var faits = (n.suivis || []).filter(function (s) { return s.date > n.date; }).length, c = r.controles[faits]; if (!c) return null;
    return { du: ajouterMois(n.date, c.de), au: ajouterMois(n.date, c.a), option: c.option, rang: faits + 1 };
  }
  function croissance(n) {
    var L = [{ date: n.date, taille: n.taille }].concat(n.suivis || []).filter(function (x) { return x.date && num(x.taille) != null; }).sort(parDate); if (L.length < 2) return null;
    return arr(num(L[L.length - 1].taille) - num(L[0].taille), 1);
  }

  // ═════════════ 8. Oxygène et VNI ═════════════
  function controleGds(g) {
    var o = num(g.pao2), c = num(g.paco2), h = num(g.ph);
    if (o != null && o < 20) return 'PaO₂ ' + fr(o) + ' : trop bas pour des mmHg. Si le résultat est en kPa, multiplier par 7,5. Non enregistré.';
    if (c != null && c < 12) return 'PaCO₂ ' + fr(c) + ' : trop bas pour des mmHg. Si le résultat est en kPa, multiplier par 7,5. Non enregistré.';
    if ((o != null && o > 600) || (c != null && c > 200)) return 'Valeur invraisemblable : vérifiez la saisie. Non enregistré.';
    if (h != null && (h < 6.7 || h > 7.8)) return 'pH ' + fr(h) + ' : valeur invraisemblable. Non enregistré.';
    return null;
  }
  // Oxygénothérapie de longue durée (HAS 2012) : air ambiant, état stable, deux gaz du sang à au moins 3 semaines
  function evaluerOld(o) {
    var L = (o.gds || []).filter(function (g) { return g.air !== false && g.stable !== false && num(g.pao2) != null; }).sort(parDate); if (!L.length) return { niveau: 'gris', texte: 'Aucun gaz du sang en air ambiant et à l\'état stable.' };
    var signes = !!(o.signeHtap || o.signePoly || o.signeCoeur || o.signeNuit), bpco = (o.cause || 'bpco') === 'bpco';
    var ok = function (g) { var p = num(g.pao2); return bpco ? p <= 55 || (p < 60 && signes) : p < 60; };
    var der = L[L.length - 1]; if (!ok(der)) return { niveau: 'vert', texte: 'Critères d\'oxygénothérapie de longue durée non réunis sur le dernier gaz du sang (PaO₂ ' + fr(num(der.pao2)) + ' mmHg).' };
    var avant = L.filter(function (g) { return ecartJours(g.date, der.date) >= 21; }), prec = avant[avant.length - 1];
    if (prec && ok(prec)) return { niveau: 'orange', indique: true, texte: 'Critères réunis sur deux gaz du sang à au moins 3 semaines d\'intervalle : oxygénothérapie de longue durée indiquée, au moins 15 h par jour.' };
    return { niveau: '', texte: 'Critères réunis sur le dernier gaz du sang : à confirmer par un second, à l\'état stable, à partir du ' + dFr(ajouterJours(der.date, 21)) + '.' };
  }
  function evaluerVni(o) {
    var L = (o.gds || []).filter(function (g) { return num(g.paco2) != null; }).sort(parDate), g = L[L.length - 1]; if (!g) return '';
    var c = num(g.paco2), bpco = (o.cause || 'bpco') === 'bpco', h = num(g.ph);
    if (h != null && h < 7.35 && c > 45) return 'Acidose respiratoire (pH ' + fr(h) + ', PaCO₂ ' + fr(c) + ' mmHg) : prise en charge urgente en milieu hospitalier.';
    if (bpco && c > 55) return 'PaCO₂ > 55 mmHg : VNI au long cours à discuter en milieu spécialisé.';
    if (!bpco && c > 45) return 'PaCO₂ > 45 mmHg : dans l\'obésité-hypoventilation et les maladies neuromusculaires ou pariétales, VNI à discuter en milieu spécialisé.';
    return '';
  }
  function finOxygene(o) { return o && o.actif && o.debut && num(o.duree) ? ajouterMois(o.renouvele || o.debut, num(o.duree)) : ''; }

  // ═════════════ 9. Ponction pleurale : critères de Light ═════════════
  function light(p) {
    var a = num(p.protPl), b = num(p.protS), c = num(p.ldhPl), d = num(p.ldhS), n = num(p.ldhN), C = [], evaluables = 0;
    if (a != null && b) { evaluables++; if (a / b > 0.5) C.push('protéines pleurales/sériques > 0,5'); }
    if (c != null && d) { evaluables++; if (c / d > 0.6) C.push('LDH pleurales/sériques > 0,6'); }
    if (c != null && n) { evaluables++; if (c > n * 2 / 3) C.push('LDH pleurales > 2/3 de la normale sérique'); }
    if (C.length) return { type: 'exsudat', texte: 'Exsudat selon Light (' + C.join(', ') + ').' };
    return evaluables === 3 ? { type: 'transsudat', texte: 'Transsudat selon Light (aucun critère présent).' } : evaluables ? { type: null, texte: 'Aucun critère d\'exsudat pour l\'instant : renseigner les 5 valeurs pour conclure.' } : null;
  }

  // ═════════════ Données ═════════════
  var D = null, S = null, file = Promise.resolve();
  var BLOCS = ['efr', 'bpco', 'asthme', 'sommeil', 'tabac', 'tb', 'nodule', 'oxygene', 'cr', 'brouillons'];
  function normSuivi(s, pid) {
    s = s || { patient_id: pid };
    var obj = function (k, listes) { s[k] = s[k] && !Array.isArray(s[k]) ? s[k] : {}; listes.forEach(function (l) { s[k][l] = s[k][l] || []; }); };
    s.efr = Array.isArray(s.efr) ? s.efr : []; s.cr = Array.isArray(s.cr) ? s.cr : [];
    obj('bpco', ['exac', 'evals']); obj('asthme', ['evals']); obj('sommeil', ['evals', 'releves']); obj('tabac', ['periodes', 'visites', 'fagers']);
    obj('tb', ['foie']); s.tb.controles = s.tb.controles || {}; obj('nodule', ['suivis']); obj('oxygene', ['gds']); obj('brouillons', []);
    s.asthme.controle = s.asthme.controle || {}; s.asthme.risques = s.asthme.risques || {}; s.asthme.gestes = s.asthme.gestes || {}; s.asthme.plan = s.asthme.plan || {};
    return s;
  }
  // Enregistrements faits l'un après l'autre : la première écriture crée la ligne, les suivantes la mettent à jour
  function sauver(dossier) {
    var d = dossier || D; if (!d) return Promise.resolve();
    file = file.catch(function () {}).then(async function () {
      var s = d.suivi, ligne = { patient_id: d.p.id, maj: aujourdhui() }; BLOCS.forEach(function (k) { ligne[k] = s[k]; });
      if (s.id) await q(sb.from('pneumo_suivi').update(ligne).eq('id', s.id));
      else { var r = await q(sb.from('pneumo_suivi').insert(ligne).select().single()); s.id = r && r.id; }
    });
    return file;
  }
  function enSilence() { return sauver().catch(function (e) { toast('Non enregistré : ' + e.message, 'error'); }); }
  async function enregistrer(msg) { try { await sauver(); toast(msg); } catch (e) { toast('Non enregistré : ' + e.message, 'error'); } rendre(); }

  // ═════════════ Styles et cadre ═════════════
  var CSS = '#pnOverlay{position:fixed;inset:0;z-index:2147483000;background:rgba(15,23,42,.45);display:flex;justify-content:center;padding:18px;font-family:inherit}'
    + '#pnOverlay .pn-boite{background:#f8fafc;border-radius:18px;width:min(1320px,100%);display:flex;flex-direction:column;overflow:hidden;box-shadow:0 30px 80px rgba(0,0,0,.25)}'
    + '.pn-tete{display:flex;align-items:center;gap:12px;padding:14px 22px 10px;background:#fff;flex-wrap:wrap}.pn-tete h2{font-size:19px;color:#155e75;margin:0}.pn-pat{color:#475569;font-size:13.5px}'
    + '.pn-onglets{display:flex;gap:6px;flex-wrap:wrap;padding:0 22px 12px;background:#fff;border-bottom:1px solid #e2e8f0}.pn-onglet{border:0;background:#ecf6f8;color:#164e63;padding:8px 14px;border-radius:20px;font-family:inherit;font-weight:600;font-size:13px;cursor:pointer}.pn-onglet.on{background:#0e7490;color:#fff}'
    + '.pn-fermer{margin-left:auto;border:0;background:#eef2f7;width:36px;height:36px;border-radius:50%;font-size:18px;cursor:pointer;color:#334155}'
    + '.pn-corps{flex:1;overflow:auto;padding:18px 22px}.pn-carte{background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:16px 18px;margin-bottom:16px}.pn-carte h3{margin:0 0 12px;font-size:15px;color:#155e75}'
    + '.pn-grille{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:10px 14px;align-items:end}.pn-champ{display:flex;flex-direction:column;gap:4px;font-size:12.5px;color:#475569;font-weight:600}.pn-champ.large{grid-column:1/-1}.pn-champ.double{grid-column:span 2}'
    + '.pn-in{padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;font:inherit;font-size:13.5px;color:#0f172a;background:#fff;font-weight:400;min-width:0;width:100%;box-sizing:border-box}input.pn-in,select.pn-in{height:37px}textarea.pn-in{resize:vertical;line-height:1.5}'
    + '.pn-coche{display:flex;gap:8px;align-items:flex-start;font-size:13.5px;color:#1e293b;line-height:1.4;cursor:pointer}.pn-coche input{margin-top:2px}.pn-coches{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:9px 16px}'
    + '.pn-btn{border:0;background:#0e7490;color:#fff;padding:9px 16px;border-radius:10px;font-family:inherit;font-weight:600;font-size:13px;cursor:pointer}.pn-btn.sec{background:#ecf6f8;color:#155e75}.pn-btn.petit{padding:4px 9px;font-size:12px;background:#fdecea;color:#b91c1c}'
    + '.pn-ligne{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:12px}.pn-aide{font-size:12.5px;color:#64748b;line-height:1.5}'
    + '.pn-res{background:#ecfeff;border:1px solid #a5e3ee;border-radius:12px;padding:11px 14px;font-size:13.5px;color:#134e5e;margin-top:12px;line-height:1.55}.pn-res.orange{background:#fff7ed;border-color:#fed7aa;color:#9a3412}.pn-res.rouge{background:#fef2f2;border-color:#fecaca;color:#b91c1c}.pn-res.vert{background:#f0fdf4;border-color:#bbf7d0;color:#166534}.pn-res.gris{background:#f8fafc;border-color:#e2e8f0;color:#475569}'
    + '.pn-table{width:100%;border-collapse:collapse;font-size:13px}.pn-table th{text-align:left;font-size:12px;color:#64748b;padding:6px;border-bottom:1px solid #e2e8f0}.pn-table td{padding:7px 6px;border-bottom:1px solid #f1f5f9;vertical-align:middle}.pn-table tr[data-pat]{cursor:pointer}.pn-table tr[data-pat]:hover td{background:#f4fbfc}'
    + '.pn-badge{display:inline-block;padding:3px 10px;border-radius:99px;font-size:12px;font-weight:700;background:#eef2f7;color:#475569}.pn-badge.vert{background:#dcfce7;color:#166534}.pn-badge.orange,.pn-badge.jaune{background:#ffedd5;color:#9a3412}.pn-badge.rouge{background:#fee2e2;color:#b91c1c}.pn-badge.bleu{background:#cffafe;color:#155e75}'
    + '.pn-deux{display:grid;grid-template-columns:1fr 1fr;gap:16px;align-items:start}.pn-deux .pn-carte{margin-bottom:0}.pn-deux{margin-bottom:16px}@media(max-width:980px){.pn-deux{grid-template-columns:1fr}}';
  function injecterCss() { if ($('pnCss')) return; var st = document.createElement('style'); st.id = 'pnCss'; st.textContent = CSS; document.head.appendChild(st); }
  function overlay(titre, sous, ongl, actif) {
    fermer(); injecterCss();
    var o = document.createElement('div'); o.id = 'pnOverlay';
    o.innerHTML = '<div class="pn-boite"><div class="pn-tete"><h2>' + titre + '</h2><span class="pn-pat">' + (sous || '') + '</span><button class="pn-fermer" title="Fermer" aria-label="Fermer">✕</button></div>'
      + (ongl ? '<div class="pn-onglets">' + ongl.map(function (x) { return '<button class="pn-onglet' + (x[0] === actif ? ' on' : '') + '" data-o="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>' : '')
      + '<div class="pn-corps" id="pnCorps"></div></div>';
    document.body.appendChild(o);
    o.querySelector('.pn-fermer').onclick = fermer;
    o.addEventListener('mousedown', function (e) { if (e.target === o) fermer(); });
    return o;
  }
  function fermer() {
    var o = $('pnOverlay'); if (!o) return;
    if (D && D.ouvert) { lireChamps(); enSilence(); D.ouvert = false; }
    o.remove();
  }
  var champ = function (lib, html, large) { return '<label class="pn-champ' + (large ? (large === 2 ? ' double' : ' large') : '') + '"><span>' + lib + '</span>' + html + '</label>'; };
  // data-b : champ du dossier, enregistré dès qu'il change ; data-k : champ de saisie d'une nouvelle ligne
  var entree = function (attr, v, ph, type) { return '<input class="pn-in" ' + attr + ' value="' + esc(v == null ? '' : v) + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : '') + ' type="' + (type || 'text') + '"' + (type ? '' : ' autocomplete="off"') + '>'; };
  var choix = function (attr, v, opts) { return '<select class="pn-in" ' + attr + '>' + opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(v == null ? '' : v) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select>'; };
  var B = function (chemin) { return 'data-b="' + chemin + '"'; }, K = function (k) { return 'data-k="' + k + '"'; };
  var coche = function (attr, v, lib) { return '<label class="pn-coche"><input type="checkbox" ' + attr + (v ? ' checked' : '') + '><span>' + lib + '</span></label>'; };
  var texte = function (attr, v, rows, ph) { return '<textarea class="pn-in" ' + attr + ' rows="' + (rows || 3) + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : '') + '>' + esc(v || '') + '</textarea>'; };
  var carte = function (titre, corps) { return '<div class="pn-carte"><h3>' + titre + '</h3>' + corps + '</div>'; };
  var res = function (niveau, html) { return html ? '<div class="pn-res ' + (niveau || '') + '">' + html + '</div>' : ''; };
  var bouton = function (a, lib, sec) { return '<button type="button" class="pn-btn' + (sec ? ' sec' : '') + '" data-a="' + a + '">' + lib + '</button>'; };
  var suppr = function (liste, i) { return '<button type="button" class="pn-btn petit" data-suppr="' + liste + ':' + i + '" title="Supprimer cette ligne" aria-label="Supprimer cette ligne">✕</button>'; };
  function tableau(entetes, lignes) { return lignes.length ? '<table class="pn-table" style="margin-top:12px"><tr>' + entetes.map(function (h) { return '<th>' + h + '</th>'; }).join('') + '</tr>' + lignes.join('') + '</table>' : ''; }
  function valK(k) { var el = $('pnCorps').querySelector('[data-k="' + k + '"]'); return !el ? '' : el.type === 'checkbox' ? el.checked : el.value.trim(); }
  function chercher(chemin) { return chemin.split('.').reduce(function (o, k) { return o == null ? o : o[k]; }, D.suivi); }
  function lireChamps() {
    var c = $('pnCorps'); if (!c || !D) return;
    c.querySelectorAll('[data-b]').forEach(function (el) {
      var p = el.dataset.b.split('.'), der = p.pop(), o = p.reduce(function (x, k) { return (x[k] = x[k] || {}); }, D.suivi);
      o[der] = el.type === 'checkbox' ? el.checked : el.value.trim();
    });
    // Compte rendu en cours de rédaction : gardé même si l'on change d'onglet ou si l'on ferme le dossier
    var t = c.querySelector('[data-k="texte"]');
    if (t && D.onglet === 'cr') { if (t.value.trim() && t.value !== modeleCr(D.crType)) D.suivi.brouillons[D.crType] = { date: valK('date'), texte: t.value }; else delete D.suivi.brouillons[D.crType]; }
  }
  // Courbe SVG : une ou deux séries datées, axe des dates proportionnel au temps
  function courbe(series, unite, dec) {
    var L = []; series.forEach(function (s) { s.pts = s.pts.filter(function (p) { return p.date && p.v != null; }).sort(parDate); L = L.concat(s.pts); });
    if (!series.some(function (s) { return s.pts.length > 1; })) return '';
    var W = 640, H = 190, G = 40, Dr = 16, Ht = 26, Bs = 28, t = function (d) { return new Date(d + 'T12:00:00').getTime(); };
    var t0 = Math.min.apply(null, L.map(function (p) { return t(p.date); })), t1 = Math.max.apply(null, L.map(function (p) { return t(p.date); })), vals = L.map(function (p) { return p.v; });
    var mn = Math.min.apply(null, vals), mx = Math.max.apply(null, vals), m = (mx - mn || mx || 1) * 0.18; mn = Math.max(0, mn - m); mx += m;
    var x = function (d) { return G + (t1 === t0 ? 0 : (t(d) - t0) / (t1 - t0)) * (W - G - Dr); }, y = function (v) { return H - Bs - (v - mn) / (mx - mn) * (H - Ht - Bs); };
    var axe = [mn, (mn + mx) / 2, mx].map(function (v) { return '<line x1="' + G + '" x2="' + (W - Dr) + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="#eef2f7"/><text x="' + (G - 6) + '" y="' + (y(v) + 4) + '" font-size="10.5" text-anchor="end" fill="#64748b">' + fr(v, dec) + '</text>'; }).join('');
    var der = -99, dates = series[0].pts.map(function (p, i, T) { var px = x(p.date); if (i !== T.length - 1 && (px - der < 62 || x(T[T.length - 1].date) - px < 90)) return ''; der = px; return '<text x="' + px + '" y="' + (H - 9) + '" font-size="10.5" text-anchor="' + (px < G + 30 ? 'start' : px > W - 50 ? 'end' : 'middle') + '" fill="#64748b">' + dFr(p.date).slice(0, 6) + dFr(p.date).slice(8) + '</text>'; }).join('');
    return '<svg class="pn-courbe" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Évolution" style="width:100%;max-width:760px;background:#fff;border:1px solid #e2e8f0;border-radius:10px;margin-top:12px">' + axe + dates
      + series.map(function (s) { return '<polyline fill="none" stroke="' + s.coul + '" stroke-width="2.5" points="' + s.pts.map(function (p) { return x(p.date) + ',' + y(p.v); }).join(' ') + '"/>' + s.pts.map(function (p) { return '<circle cx="' + x(p.date) + '" cy="' + y(p.v) + '" r="4" fill="' + s.coul + '"><title>' + s.nom + ' ' + dFr(p.date) + ' : ' + fr(p.v) + '</title></circle>'; }).join(''); }).join('')
      + series.map(function (s, i) { return '<circle cx="' + (G + 6 + i * 110) + '" cy="12" r="4" fill="' + s.coul + '"/><text x="' + (G + 15 + i * 110) + '" y="16" font-size="11.5" fill="#334155">' + s.nom + (unite ? ' (' + unite + ')' : '') + '</text>'; }).join('') + '</svg>';
  }

  // ═════════════ Dossier respiratoire ═════════════
  var ONGLETS = [['efr', 'Spirométrie / EFR'], ['bpco', 'BPCO'], ['asthme', 'Asthme'], ['sommeil', 'Sommeil'], ['tabac', 'Tabac'], ['tb', 'Tuberculose'], ['nodule', 'Nodule'], ['oxygene', 'Oxygène et VNI'], ['cr', 'Comptes rendus']];
  async function ouvrirDossier(onglet) {
    var p = patientCourant(); if (!p) { toast('Ouvrez d\'abord la fiche d\'un patient', 'error'); return; }
    var o = overlay('🫁 Dossier respiratoire', esc(p.name) + (p.age ? ' — ' + esc(p.age) + ' ans' : ''), ONGLETS, onglet || 'efr');
    $('pnCorps').innerHTML = '<div class="pn-aide">Chargement…</div>';
    try {
      await file.catch(function () {});
      var r = await q(sb.from('pneumo_suivi').select('*').eq('patient_id', p.id));
      D = { p: p, suivi: normSuivi((r || [])[0], p.id), onglet: onglet || 'efr', ouvert: true, crType: Object.keys(MODELES)[0] };
    } catch (e) { $('pnCorps').innerHTML = res('rouge', 'Dossier non chargé : ' + esc(e.message)); return; }
    o.querySelectorAll('.pn-onglet').forEach(function (b) {
      b.onclick = function () { lireChamps(); enSilence(); D.onglet = b.dataset.o; o.querySelectorAll('.pn-onglet').forEach(function (x) { x.classList.toggle('on', x === b); }); rendre(); $('pnCorps').scrollTop = 0; };
    });
    rendre();
  }
  var VUES = {}, ACTIONS = {}, DIRECT = {};
  function rendre() {
    var c = $('pnCorps'); if (!c || !D || !D.ouvert) return;
    c.innerHTML = VUES[D.onglet]();
    if (DIRECT[D.onglet]) DIRECT[D.onglet]();
    c.querySelectorAll('[data-b]').forEach(function (el) { el.addEventListener('change', function () { lireChamps(); enSilence(); if (REFAIRE.test(el.dataset.b)) return rafraichir(); if (DIRECT[D.onglet]) DIRECT[D.onglet](); }); });
    c.querySelectorAll('[data-k="texte"]').forEach(function (el) { el.addEventListener('change', function () { lireChamps(); enSilence(); }); });
    c.querySelectorAll('[data-k]').forEach(function (el) { el.addEventListener('input', function () { if (DIRECT[D.onglet]) DIRECT[D.onglet](); }); });
    c.querySelectorAll('[data-a]').forEach(function (b) { b.onclick = function () { lireChamps(); ACTIONS[b.dataset.a](b); }; });
    c.querySelectorAll('[data-suppr]').forEach(function (b) {
      b.onclick = function () {
        // Deux appuis pour supprimer : pas de boîte de dialogue du navigateur
        if (b.dataset.sur !== '1') { b.dataset.sur = '1'; b.textContent = 'Supprimer ?'; setTimeout(function () { if (b.isConnected) { b.dataset.sur = ''; b.textContent = '✕'; } }, 3500); return; }
        lireChamps(); var x = b.dataset.suppr.split(':'); chercher(x[0]).splice(+x[1], 1); enregistrer('Ligne supprimée');
      };
    });
  }
  // Champs qui changent un calendrier ou une liste : l'onglet est redessiné, en gardant les saisies en cours et le curseur
  var REFAIRE = /^(nodule\.|tb\.(debut|duree|actif|controles)|asthme\.dispositif|oxygene\.(debut|duree|renouvele|actif))/;
  function rafraichir() {
    setTimeout(function () {
      var c = $('pnCorps'); if (!c || !D || !D.ouvert) return; var a = document.activeElement, cle = a && c.contains(a) ? (a.dataset.b ? '[data-b="' + a.dataset.b + '"]' : a.dataset.k ? '[data-k="' + a.dataset.k + '"]' : '') : '', V = {}, haut = c.scrollTop;
      lireChamps(); c.querySelectorAll('[data-k]').forEach(function (el) { V[el.dataset.k] = el.type === 'checkbox' ? el.checked : el.value; });
      rendre();
      c.querySelectorAll('[data-k]').forEach(function (el) { if (el.dataset.k in V) { if (el.type === 'checkbox') el.checked = V[el.dataset.k]; else el.value = V[el.dataset.k]; } });
      if (DIRECT[D.onglet]) DIRECT[D.onglet](); c.scrollTop = haut; if (cle) { var n = c.querySelector(cle); if (n) n.focus(); }
    }, 0);
  }
  function ajouter(liste, ligne, msg) { ligne.date = ligne.date || aujourdhui(); if (ligne.date > aujourdhui()) { toast('La date est dans le futur.', 'error'); return false; } chercher(liste).push(ligne); chercher(liste).sort(parDate); enregistrer(msg); return true; }
  function zone(id, niveau, html) { var z = $(id); if (z) z.innerHTML = res(niveau, html); }
  // Les listes sont affichées de la plus récente à la plus ancienne ; l'indice d'origine sert à la suppression
  function lignes(liste, f) { return chercher(liste).map(function (x, i) { return f(x, i); }).reverse(); }

  // ── Spirométrie ──
  var CH_EFR = [['vems', 'VEMS (L)', 'ex. 1,85'], ['vemsPct', 'VEMS (% théorique)', ''], ['zVems', 'VEMS (z-score)', 'ex. −2,1'], ['cvf', 'CVF (L)', 'ex. 3,10'], ['cvfPct', 'CVF (% théorique)', ''], ['zCvf', 'CVF (z-score)', ''], ['zRatio', 'VEMS/CVF (z-score)', ''], ['linRatio', 'VEMS/CVF : limite inférieure (%)', 'ex. 70,2'],
    ['vemsPost', 'VEMS après BD (L)', ''], ['cvfPost', 'CVF après BD (L)', ''], ['vemsPostPct', 'VEMS après BD (% théorique)', ''], ['cptPct', 'CPT (% théorique)', ''], ['dlcoPct', 'DLCO (% théorique)', '']];
  function saisieEfr() { var e = { date: valK('date') }; CH_EFR.forEach(function (x) { var v = valK(x[0]); if (v !== '') e[x[0]] = v; }); return e; }
  VUES.efr = function () {
    var L = D.suivi.efr;
    var serie = function (nom, coul, k, kp) { return { nom: nom, coul: coul, pts: L.map(function (e) { var p = num(e[kp]); return { date: e.date, v: p != null ? p : num(e[k]) }; }) }; };
    return carte('Nouvelle spirométrie', '<div class="pn-grille">' + champ('Date', entree(K('date'), aujourdhui(), '', 'date')) + CH_EFR.map(function (x) { return champ(x[1], entree(K(x[0]), '', x[2])); }).join('') + '</div><div id="pnEfr"></div>'
        + '<div class="pn-ligne">' + bouton('efr', 'Enregistrer la spirométrie') + '<span class="pn-aide">BD : bronchodilatateur. Les z-scores de l\'appareil (références GLI) passent avant les seuils fixes.</span></div>')
      + (L.length ? carte('Évolution', courbe([serie('VEMS', '#0e7490', 'vems', 'vemsPost'), serie('CVF', '#c2620e', 'cvf', 'cvfPost')], 'L', 2)
        + tableau(['Date', 'VEMS', 'CVF', 'VEMS/CVF', 'Interprétation', ''], lignes('efr', function (e, i) {
          var r = interpreterEfr(e), m = function (a, b) { return fr(a) + (b ? ' → ' + fr(b) : ''); };
          return '<tr><td>' + dFr(e.date) + '</td><td>' + m(e.vems, e.vemsPost) + (e.vemsPct ? ' (' + fr(e.vemsPct) + ' %)' : '') + '</td><td>' + m(e.cvf, e.cvfPost) + (e.cvfPct ? ' (' + fr(e.cvfPct) + ' %)' : '') + '</td><td>' + (r.rapport ? fr(r.rapport) + ' %' : '') + '</td><td>' + esc(r.profil || r.erreur || '') + (r.reversible ? ' <span class="pn-badge bleu">réversible</span>' : '') + '</td><td>' + suppr('efr', i) + '</td></tr>';
        })) + '<div class="pn-aide" style="margin-top:8px">La courbe retient la mesure après bronchodilatateur quand elle existe.</div>') : '');
  };
  DIRECT.efr = function () {
    var e = saisieEfr(), r = interpreterEfr(e);
    if (r.erreur) return zone('pnEfr', 'rouge', esc(r.erreur)); if (r.incomplet) return zone('pnEfr', '', '');
    zone('pnEfr', r.profil === 'Pas de trouble ventilatoire' ? 'vert' : '', esc(texteEfr(e)) + r.notes.map(function (n) { return '<br>' + esc(n); }).join(''));
  };
  ACTIONS.efr = function () { var e = saisieEfr(), r = interpreterEfr(e); if (r.erreur) return toast(r.erreur, 'error'); if (r.incomplet) return toast('Renseignez au moins le VEMS et la CVF.', 'error'); ajouter('efr', e, 'Spirométrie enregistrée'); };

  // ── BPCO ──
  var GRAV = [['legere', 'Légère (bronchodilatateur de courte durée seul)'], ['moderee', 'Modérée (antibiotique ou corticoïde oral)'], ['severe', 'Sévère (urgences ou hospitalisation)']];
  VUES.bpco = function () {
    var X = D.suivi.bpco;
    return carte('Exacerbations', '<div class="pn-grille">' + champ('Date', entree(K('xDate'), aujourdhui(), '', 'date')) + champ('Gravité', choix(K('xGrav'), 'moderee', GRAV), 2) + champ('Traitement reçu', entree(K('xTtt'), '', '')) + bouton('exac', 'Ajouter', true) + '</div>'
        + tableau(['Date', 'Gravité', 'Traitement', ''], lignes('bpco.exac', function (e, i) { return '<tr><td>' + dFr(e.date) + '</td><td>' + esc(GRAV.filter(function (g) { return g[0] === e.gravite; })[0][1]) + '</td><td>' + esc(e.ttt) + '</td><td>' + suppr('bpco.exac', i) + '</td></tr>'; })))
      + carte('Évaluation : groupe GOLD', '<div class="pn-grille">' + champ('Date', entree(K('date'), aujourdhui(), '', 'date')) + champ('Dyspnée mMRC', choix(K('mmrc'), '', [['', 'À choisir']].concat(MMRC.map(function (m, i) { return [i, m]; }))), 2) + champ('CAT, note totale (0–40)', entree(K('cat'), '')) + champ('Éosinophiles (/µL)', entree(K('eos'), '')) + champ('Traitement en cours', entree(K('ttt'), '')) + '</div><div id="pnGold"></div>'
        + '<div class="pn-ligne">' + bouton('evalBpco', 'Enregistrer l\'évaluation') + '<span class="pn-aide">CAT : faire remplir le questionnaire officiel (catestonline.org), puis saisir la note.</span></div>'
        + courbe([{ nom: 'CAT', coul: '#0e7490', pts: X.evals.map(function (e) { return { date: e.date, v: num(e.cat) }; }) }], 'sur 40', 0)
        + tableau(['Date', 'mMRC', 'CAT', 'Exacerbations (12 mois)', 'Groupe', 'Traitement', ''], lignes('bpco.evals', function (e, i) { return '<tr><td>' + dFr(e.date) + '</td><td>' + esc(e.mmrc) + '</td><td>' + esc(e.cat) + '</td><td>' + (+e.moderees + +e.severes) + (e.severes ? ' dont ' + e.severes + ' sévère(s)' : '') + '</td><td><span class="pn-badge ' + (e.groupe === 'E' ? 'rouge' : e.groupe === 'B' ? 'orange' : 'vert') + '">' + esc(e.groupe || '—') + '</span></td><td>' + esc(e.ttt) + '</td><td>' + suppr('bpco.evals', i) + '</td></tr>'; })));
  };
  function saisieBpco() { var d = valK('date') || aujourdhui(), x = exacerbationsSurUnAn(D.suivi.bpco.exac, d), g = groupeGold(valK('mmrc'), valK('cat'), x.moderees, x.severes); return { ligne: { date: d, mmrc: valK('mmrc'), cat: valK('cat'), eos: valK('eos'), ttt: valK('ttt'), moderees: x.moderees, severes: x.severes, groupe: g.groupe }, g: g, x: x }; }
  DIRECT.bpco = function () {
    var s = saisieBpco(); if (s.g.erreur) return zone('pnGold', 'rouge', s.g.erreur);
    if (!s.g.groupe) return zone('pnGold', 'gris', 'Exacerbations des 12 derniers mois : aucune modérée ni sévère. Renseignez le mMRC ou le CAT.');
    zone('pnGold', s.g.groupe === 'E' ? 'rouge' : s.g.groupe === 'B' ? 'orange' : 'vert', '<b>Groupe ' + s.g.groupe + '</b> (' + s.g.motif + '). ' + esc(conseilGold(s.g.groupe, s.ligne.eos)) + '<br>GOLD 2026 : le groupe guide le traitement initial. Sous traitement de fond, l\'adaptation dépend de la dyspnée et des exacerbations.');
  };
  ACTIONS.exac = function () { ajouter('bpco.exac', { date: valK('xDate'), gravite: valK('xGrav'), ttt: valK('xTtt') }, 'Exacerbation ajoutée'); };
  ACTIONS.evalBpco = function () { var s = saisieBpco(); if (s.g.erreur) return toast(s.g.erreur, 'error'); if (!s.g.groupe) return toast('Renseignez le mMRC ou le CAT.', 'error'); ajouter('bpco.evals', s.ligne, 'Évaluation enregistrée'); };

  // ── Asthme ──
  VUES.asthme = function () {
    var A = D.suivi.asthme, d = DISPOSITIFS[A.dispositif];
    return carte('Contrôle sur les 4 dernières semaines (GINA)', '<div class="pn-coches">' + CONTROLE.map(function (x) { return coche(B('asthme.controle.' + x[0]), A.controle[x[0]], x[1]); }).join('') + '</div>'
        + '<div class="pn-grille" style="margin-top:12px">' + champ('Date', entree(K('date'), aujourdhui(), '', 'date')) + champ('ACT, note totale (5–25)', entree(K('act'), '')) + champ('Palier de traitement', choix(B('asthme.palier'), A.palier, PALIERS), 2) + champ('Prochaine réévaluation', entree(B('asthme.prochain'), A.prochain, '', 'date')) + '</div><div id="pnAsthme"></div>'
        + '<div class="pn-ligne">' + bouton('evalAsthme', 'Enregistrer l\'évaluation') + '<span class="pn-aide">ACT : faire remplir le questionnaire officiel, puis saisir la note.</span></div>'
        + tableau(['Date', 'Contrôle', 'ACT', 'Palier', ''], lignes('asthme.evals', function (e, i) { return '<tr><td>' + dFr(e.date) + '</td><td><span class="pn-badge ' + ({ controle: 'vert', partiel: 'orange', non: 'rouge' }[e.niveau]) + '">' + esc(e.texte) + '</span></td><td>' + esc(e.act) + (e.act ? ' — ' + esc(interpAct(e.act)) : '') + '</td><td>' + esc(e.palier === '1' ? '1–2' : e.palier) + '</td><td>' + suppr('asthme.evals', i) + '</td></tr>'; })))
      + '<div class="pn-deux">' + carte('Risque d\'exacerbation', '<div class="pn-coches" style="grid-template-columns:1fr">' + RISQUES.map(function (x) { return coche(B('asthme.risques.' + x[0]), A.risques[x[0]], x[1]); }).join('') + '</div>')
      + carte('Technique d\'inhalation', champ('Dispositif', choix(B('asthme.dispositif'), A.dispositif, [['', 'À choisir']].concat(Object.keys(DISPOSITIFS).map(function (k) { return [k, DISPOSITIFS[k][0]]; })))) + (d ? '<div class="pn-coches" style="grid-template-columns:1fr;margin-top:12px">' + d[1].map(function (g, i) { return coche(B('asthme.gestes.' + A.dispositif + i), A.gestes[A.dispositif + i], g); }).join('') + '</div>' : '<div class="pn-aide" style="margin-top:10px">Choisissez le dispositif pour afficher les gestes à vérifier.</div>')
        + '<div id="pnGestes"></div><div class="pn-ligne">' + bouton('ficheInhal', 'Fiche du patient en arabe', true) + '</div>') + '</div>'
      + carte('Plan d\'action écrit', '<div class="pn-grille">' + champ('Meilleur débit de pointe (L/min)', entree(B('asthme.plan.dep'), A.plan.dep, 'ex. 450')) + champ('Traitement de fond', entree(B('asthme.plan.fond'), A.plan.fond, 'ex. budésonide-formotérol 160/4,5')) + champ('Traitement de secours', entree(B('asthme.plan.secours'), A.plan.secours)) + '</div><div id="pnDep"></div>'
        + '<div class="pn-grille" style="margin-top:12px">' + champ('Zone orange : que faire', texte(B('asthme.plan.orange'), A.plan.orange, 3, 'ex. bouffées supplémentaires, dose maximale par jour'), true) + champ('Zone rouge : que faire', texte(B('asthme.plan.rouge'), A.plan.rouge, 3, 'ex. prednisolone (GINA, adulte : 40 à 50 mg par jour, 5 à 7 jours) et consultation'), true) + '</div><div class="pn-ligne">' + bouton('planAsthme', '🖨 Imprimer le plan (français et arabe)') + '</div>');
  };
  DIRECT.asthme = function () {
    lireChamps();
    var A = D.suivi.asthme, r = controleGina(A.controle), n = RISQUES.filter(function (x) { return A.risques[x[0]]; }).length, act = interpAct(valK('act'));
    var conseil = r.niveau === 'controle' ? 'Si ce contrôle dure depuis 2 à 3 mois, une diminution d\'un palier se discute, sans arrêter le corticoïde inhalé.' : 'Avant de monter d\'un palier : vérifier la technique, l\'observance, le diagnostic et les facteurs évitables.';
    zone('pnAsthme', { controle: 'vert', partiel: 'orange', non: 'rouge' }[r.niveau], '<b>' + r.texte + '</b> (' + r.n + ' critère' + (r.n > 1 ? 's' : '') + ' sur 4)' + (act ? ' · ACT ' + esc(act) : '') + '. ' + conseil + (n ? '<br>' + n + ' facteur' + (n > 1 ? 's' : '') + ' de risque d\'exacerbation, même si les symptômes sont contrôlés.' : ''));
    var z = zonesDep(A.plan.dep); zone('pnDep', 'gris', z ? 'Vert : plus de ' + z.vert + ' L/min (80 %) · Orange : de ' + z.rouge + ' à ' + z.vert + ' L/min · Rouge : moins de ' + z.rouge + ' L/min (60 %)' : '');
    var d = DISPOSITIFS[A.dispositif]; if (d) { var ko = d[1].filter(function (g, i) { return !A.gestes[A.dispositif + i]; }).length; zone('pnGestes', ko ? 'orange' : 'vert', ko ? ko + ' geste' + (ko > 1 ? 's' : '') + ' à revoir avec le patient.' : 'Technique correcte.'); }
  };
  ACTIONS.evalAsthme = function () { var r = controleGina(D.suivi.asthme.controle), a = valK('act'); if (a && /va de/.test(interpAct(a))) return toast(interpAct(a), 'error'); ajouter('asthme.evals', { date: valK('date'), niveau: r.niveau, texte: r.texte, act: a, palier: D.suivi.asthme.palier || '' }, 'Évaluation enregistrée'); };
  ACTIONS.ficheInhal = function () { fermer(); try { _educSelectFiche('asthme_inhal'); } catch (e) { toast('Fiche indisponible', 'error'); } };
  ACTIONS.planAsthme = function () {
    var P = D.suivi.asthme.plan, z = zonesDep(P.dep); enSilence();
    if (!P.secours || !P.orange || !P.rouge) return toast('Remplissez le traitement de secours et la conduite des zones orange et rouge avant d\'imprimer.', 'error');
    var bloc = function (coul, titre, ar, dep, signes, signesAr, faire) { return '<tr><td class="l" style="background:' + coul + '">' + titre + '<div class="ar">' + ar + '</div>' + (dep ? '<div>' + dep + '</div>' : '') + '</td><td>' + signes + '<div class="ar">' + signesAr + '</div></td><td>' + (esc(faire) || '&nbsp;') + '</td></tr>'; };
    imprimerHtml('Plan d\'action asthme', entete() + '<h1>PLAN D\'ACTION CONTRE L\'ASTHME</h1><div class="sous ar" style="text-align:center">خطة العمل ضد الربو</div>' + lignePatient()
      + '<table><tr><td class="l">Zone<div class="ar">المنطقة</div></td><td class="l">Signes<div class="ar">العلامات</div></td><td class="l">Que faire<div class="ar">ماذا أفعل</div></td></tr>'
      + bloc('#dcfce7', 'VERT', 'أخضر', z ? 'plus de ' + z.vert + ' L/min' : '', 'Pas de gêne, sommeil normal, activités normales.', 'لا ضيق في التنفس، نوم عادي، نشاط عادي.', (P.fond ? 'Traitement de fond : ' + P.fond + '\n' : '') + (P.secours ? 'En cas de gêne : ' + P.secours : ''))
      + bloc('#ffedd5', 'ORANGE', 'برتقالي', z ? z.rouge + ' à ' + z.vert + ' L/min' : '', 'Toux, sifflements, gêne à l\'effort, réveil la nuit, traitement de secours plus fréquent.', 'سعال، صفير، ضيق عند الجهد، استيقاظ في الليل، استعمال متكرر لدواء الإسعاف.', P.orange)
      + bloc('#fee2e2', 'ROUGE', 'أحمر', z ? 'moins de ' + z.rouge + ' L/min' : '', 'Essoufflement au repos, difficulté à parler, pas de soulagement avec le traitement de secours.', 'ضيق في التنفس عند الراحة، صعوبة في الكلام، لا تحسن بدواء الإسعاف.', P.rouge)
      + '</table><p><b>Difficulté à parler, lèvres bleues ou aggravation rapide : appeler le SAMU au 190.</b></p><p class="ar"><b>صعوبة في الكلام أو زرقة في الشفتين أو تدهور سريع: اتصلوا بالإسعاف على 190.</b></p>' + signature());
  };

  // ── Sommeil ──
  VUES.sommeil = function () {
    var X = D.suivi.sommeil;
    return carte('Dépistage et enregistrement du sommeil', '<div class="pn-grille">' + champ('Date', entree(K('date'), aujourdhui(), '', 'date')) + champ('Epworth, note totale (0–24)', entree(K('epw'), '')) + champ('STOP-Bang, note totale (0–8)', entree(K('stop'), '')) + champ('IAH (/h)', entree(K('iah'), '')) + champ('SpO₂ minimale (%)', entree(K('spo2'), '')) + champ('Temps sous 90 % (%)', entree(K('t90'), '')) + champ('Examen', choix(K('exam'), '', [['', 'Non fait'], ['Polygraphie', 'Polygraphie'], ['Polysomnographie', 'Polysomnographie']])) + '</div><div id="pnSom"></div>'
        + '<div class="pn-ligne">' + bouton('evalSom', 'Enregistrer') + '<span class="pn-aide">Epworth et STOP-Bang : faire remplir les questionnaires officiels, puis saisir la note.</span></div>'
        + tableau(['Date', 'Epworth', 'STOP-Bang', 'IAH', 'SpO₂ min', 'T90', 'Examen', ''], lignes('sommeil.evals', function (e, i) { return '<tr><td>' + dFr(e.date) + '</td><td>' + esc(e.epw) + '</td><td>' + esc(e.stop) + '</td><td>' + fr(e.iah) + (e.iah ? ' — ' + esc(interpIah(e.iah)) : '') + '</td><td>' + esc(e.spo2) + '</td><td>' + esc(e.t90) + '</td><td>' + esc(e.exam) + '</td><td>' + suppr('sommeil.evals', i) + '</td></tr>'; })))
      + carte('Traitement par PPC', '<div class="pn-grille"><div>' + coche(B('sommeil.ppc'), X.ppc, 'Patient sous PPC') + '</div>' + champ('Mise en route', entree(B('sommeil.ppcDebut'), X.ppcDebut, '', 'date')) + champ('Mode et pression (cmH₂O)', entree(B('sommeil.ppcPression'), X.ppcPression, 'ex. auto 6–12')) + champ('Masque', entree(B('sommeil.ppcMasque'), X.ppcMasque, 'nasal, facial…')) + champ('Prochain contrôle', entree(B('sommeil.prochain'), X.prochain, '', 'date')) + '</div>'
        + '<div class="pn-grille" style="margin-top:14px">' + champ('Relevé du', entree(K('rDate'), aujourdhui(), '', 'date')) + champ('Utilisation (h par nuit)', entree(K('rH'), '')) + champ('Nuits à 4 h ou plus (%)', entree(K('rN'), '')) + champ('IAH résiduel (/h)', entree(K('rI'), '')) + champ('Fuites, tolérance', entree(K('rF'), '')) + bouton('relPpc', 'Ajouter le relevé', true) + '</div>'
        + courbe([{ nom: 'Heures par nuit', coul: '#0e7490', pts: X.releves.map(function (r) { return { date: r.date, v: num(r.heures) }; }) }], '', 1)
        + tableau(['Date', 'Heures par nuit', 'Nuits ≥ 4 h', 'IAH résiduel', 'Fuites, tolérance', 'À revoir', ''], lignes('sommeil.releves', function (r, i) { var a = interpPpc(r); return '<tr><td>' + dFr(r.date) + '</td><td>' + fr(r.heures) + '</td><td>' + (r.nuits ? esc(r.nuits) + ' %' : '') + '</td><td>' + fr(r.iah) + '</td><td>' + esc(r.fuites) + '</td><td>' + (a.length ? '<span class="pn-badge orange">' + a.join(', ') + '</span>' : '<span class="pn-badge vert">objectifs atteints</span>') + '</td><td>' + suppr('sommeil.releves', i) + '</td></tr>'; })));
  };
  DIRECT.sommeil = function () {
    var T = [['Epworth', interpEpworth(valK('epw'))], ['STOP-Bang', interpStop(valK('stop'))], ['IAH', interpIah(valK('iah'))]].filter(function (x) { return x[1]; });
    zone('pnSom', '', T.map(function (x) { return x[0] + ' : <b>' + esc(x[1]) + '</b>'; }).join(' · '));
  };
  ACTIONS.evalSom = function () {
    var e = { date: valK('date'), epw: valK('epw'), stop: valK('stop'), iah: valK('iah'), spo2: valK('spo2'), t90: valK('t90'), exam: valK('exam') };
    if (!e.epw && !e.stop && !e.iah) return toast('Renseignez au moins une note ou l\'IAH.', 'error');
    var ko = [interpEpworth(e.epw), interpStop(e.stop), interpIah(e.iah)].filter(function (x) { return /va de|invraisemblable/.test(x); })[0]; if (ko) return toast(ko, 'error');
    ajouter('sommeil.evals', e, 'Évaluation enregistrée');
  };
  ACTIONS.relPpc = function () { var r = { date: valK('rDate'), heures: valK('rH'), nuits: valK('rN'), iah: valK('rI'), fuites: valK('rF') }; if (num(r.heures) == null || num(r.heures) > 24) return toast('Indiquez les heures d\'utilisation par nuit.', 'error'); ajouter('sommeil.releves', r, 'Relevé ajouté'); };

  // ── Tabac ──
  VUES.tabac = function () {
    var T = D.suivi.tabac;
    return '<div class="pn-deux">' + carte('Consommation cumulée', '<div class="pn-grille">' + champ('Cigarettes par jour', entree(K('cig'), '')) + champ('Pendant (années)', entree(K('ans'), '')) + bouton('periode', 'Ajouter la période', true) + '</div>'
        + tableau(['Cigarettes par jour', 'Années', 'Paquets-années', ''], T.periodes.map(function (p, i) { return '<tr><td>' + esc(p.cig) + '</td><td>' + esc(p.annees) + '</td><td>' + fr(paquetsAnnees([p])) + '</td><td>' + suppr('tabac.periodes', i) + '</td></tr>'; })) + (T.periodes.length ? res('', 'Total : <b>' + fr(paquetsAnnees(T.periodes)) + ' paquets-années</b>') : '')
        + '<div class="pn-grille" style="margin-top:12px">' + champ('Autres (chicha, neffa, vapotage…)', entree(B('tabac.autres'), T.autres), true) + '</div>')
      + carte('Dépendance : test de Fagerström', FAGER.map(function (f, i) { return '<div style="margin-bottom:8px">' + champ(f[0], choix(K('f' + i), '', [['', 'À choisir']].concat(f[1]))) + '</div>'; }).join('') + '<div id="pnFag"></div><div class="pn-ligne">' + bouton('fager', 'Enregistrer') + '</div>'
        + tableau(['Date', 'Note', ''], lignes('tabac.fagers', function (f, i) { return '<tr><td>' + dFr(f.date) + '</td><td>' + f.total + ' / 10 — ' + esc(f.texte) + '</td><td>' + suppr('tabac.fagers', i) + '</td></tr>'; }))) + '</div>'
      + carte('Sevrage', '<div class="pn-grille">' + champ('Situation', choix(B('tabac.statut'), T.statut, [['', 'À choisir'], ['actif', 'Fumeur, pas prêt'], ['pret', 'Prêt à arrêter'], ['sevrage', 'Sevrage en cours'], ['arrete', 'Arrêté'], ['jamais', 'Jamais fumé']])) + champ('Date d\'arrêt', entree(B('tabac.arret'), T.arret, '', 'date')) + champ('Aide prescrite', entree(B('tabac.aide'), T.aide, 'ex. patch + gommes')) + champ('Prochain rendez-vous', entree(B('tabac.prochain'), T.prochain, '', 'date')) + '</div><div id="pnArret"></div>'
        + '<div class="pn-grille" style="margin-top:14px">' + champ('Visite du', entree(K('vDate'), aujourdhui(), '', 'date')) + champ('Cigarettes par jour', entree(K('vCig'), '')) + champ('CO expiré (ppm)', entree(K('vCo'), '')) + champ('Remarques', entree(K('vNote'), '')) + bouton('visiteTabac', 'Ajouter la visite', true) + '</div>'
        + courbe([{ nom: 'Cigarettes par jour', coul: '#0e7490', pts: T.visites.map(function (v) { return { date: v.date, v: num(v.cig) }; }) }], '', 0)
        + tableau(['Date', 'Cigarettes par jour', 'CO (ppm)', 'Remarques', ''], lignes('tabac.visites', function (v, i) { return '<tr><td>' + dFr(v.date) + '</td><td>' + esc(v.cig) + '</td><td>' + esc(v.co) + '</td><td>' + esc(v.note) + '</td><td>' + suppr('tabac.visites', i) + '</td></tr>'; })));
  };
  DIRECT.tabac = function () {
    var f = fagerstrom(FAGER.map(function (x, i) { return valK('f' + i); })); zone('pnFag', '', f ? '<b>' + f.total + ' / 10</b> : ' + f.texte : '');
    var a = D.suivi.tabac.arret, j = a ? ecartJours(a, aujourdhui()) : -1; zone('pnArret', 'vert', a && j >= 0 && /sevrage|arrete/.test(D.suivi.tabac.statut || '') ? 'Sans tabac depuis ' + (j < 60 ? j + ' jour' + (j > 1 ? 's' : '') : Math.floor(j / 30.44) + ' mois') + '.' : '');
  };
  ACTIONS.periode = function () { var c = num(valK('cig')), a = num(valK('ans')); if (!c || !a || c > 150 || a > 90) return toast('Indiquez les cigarettes par jour et le nombre d\'années.', 'error'); D.suivi.tabac.periodes.push({ cig: c, annees: a }); enregistrer('Période ajoutée'); };
  ACTIONS.fager = function () { var v = FAGER.map(function (x, i) { return valK('f' + i); }), f = fagerstrom(v); if (!f) return toast('Répondez aux 6 questions.', 'error'); ajouter('tabac.fagers', { date: aujourdhui(), valeurs: v, total: f.total, texte: f.texte }, 'Test enregistré'); };
  ACTIONS.visiteTabac = function () { if (valK('vCig') === '' && valK('vCo') === '') return toast('Indiquez les cigarettes par jour ou le CO.', 'error'); ajouter('tabac.visites', { date: valK('vDate'), cig: valK('vCig'), co: valK('vCo'), note: valK('vNote') }, 'Visite ajoutée'); };

  // ── Tuberculose ──
  VUES.tb = function () {
    var T = D.suivi.tb, C = calendrierTb(T);
    return carte('Maladie et traitement', '<div class="pn-grille"><div>' + coche(B('tb.actif'), T.actif, 'Traitement en cours') + '</div>' + champ('Localisation', choix(B('tb.forme'), T.forme, [['', 'À choisir'], ['pulmonaire', 'Pulmonaire'], ['pleurale', 'Pleurale'], ['ganglionnaire', 'Ganglionnaire'], ['autre', 'Autre, ou plusieurs']])) + champ('Bacilloscopie initiale', choix(B('tb.bk'), T.bk, [['', 'Non faite'], ['pos', 'Positive'], ['neg', 'Négative']])) + champ('Test moléculaire (rifampicine)', choix(B('tb.rif'), T.rif, [['', 'Non fait'], ['sensible', 'Sensible'], ['resistant', 'Résistance détectée'], ['neg', 'Non détecté']]))
        + champ('Début du traitement', entree(B('tb.debut'), T.debut, '', 'date')) + champ('Durée totale (mois)', choix(B('tb.duree'), T.duree || '6', [['6', '6'], ['8', '8'], ['9', '9'], ['12', '12'], ['18', '18']])) + champ('Poids (kg)', entree(B('tb.poids'), T.poids)) + champ('Comprimés RHZE par jour', entree(B('tb.cpI'), T.cpI)) + champ('Comprimés RH par jour (entretien)', entree(B('tb.cpE'), T.cpE)) + '</div><div id="pnRif"></div><div id="pnAdf"></div>'
        + '<div class="pn-aide" style="margin-top:10px">Forme pulmonaire sensible : 2 mois de RHZE puis 4 mois de RH, tous les jours. Pour les autres localisations, durée à fixer selon le guide national (PNLT). Comprimés par poids : le barème du guide national prévaut ; les barèmes publiés ne concordent pas tous.</div>'
        + '<div class="pn-coches" style="margin-top:14px">' + coche(B('tb.declare'), T.declare, 'Déclaration obligatoire faite') + coche(B('tb.entourage'), T.entourage, 'Entourage examiné') + coche(B('tb.vih'), T.vih, 'Sérologie VIH proposée') + coche(B('tb.vision'), T.vision, 'Acuité et vision des couleurs vérifiées (éthambutol)') + '</div>')
      + carte('Contrôles bactériologiques', C.length ? '<table class="pn-table"><tr><th>Échéance</th><th>Contrôle</th><th>Résultat</th><th>Fait le</th></tr>' + C.map(function (x) { var r = T.controles[x.cle] || {}, retard = !r.res && x.date < aujourdhui(); return '<tr><td><span class="pn-badge ' + (r.res === 'pos' ? 'rouge' : r.res ? 'vert' : retard ? 'rouge' : 'bleu') + '">' + dFr(x.date) + (retard ? ' — en retard' : '') + '</span></td><td>' + x.quoi + '</td><td>' + choix(B('tb.controles.' + x.cle + '.res'), r.res, [['', 'À faire'], ['neg', 'Négatif'], ['pos', 'Positif'], ['nr', 'Pas de crachat']]) + '</td><td>' + entree(B('tb.controles.' + x.cle + '.fait'), r.fait, '', 'date') + '</td></tr>'; }).join('') + '</table><div id="pnBk"></div>' : '<div class="pn-aide">Indiquez la date de début : les dates de contrôle se calculent seules.</div>')
      + carte('Tolérance hépatique', '<div class="pn-grille">' + champ('Date', entree(K('date'), aujourdhui(), '', 'date')) + champ('ASAT (UI/L)', entree(K('asat'), '')) + champ('ALAT (UI/L)', entree(K('alat'), '')) + champ('Limite supérieure (UI/L)', entree(K('lsn'), '40')) + champ('Bilirubine (× la normale)', entree(K('bili'), '')) + '<div>' + coche(K('sympt'), false, 'Nausées, douleur, ictère ou fatigue') + '</div></div><div id="pnFoie"></div>'
        + '<div class="pn-ligne">' + bouton('foie', 'Enregistrer le bilan') + '</div>'
        + '<div class="pn-grille" style="margin-top:12px">' + champ('Prochain bilan prévu', entree(B('tb.prochainFoie'), T.prochainFoie, '', 'date')) + '</div>'
        + tableau(['Date', 'ASAT', 'ALAT', 'Niveau', 'Conduite', ''], lignes('tb.foie', function (b, i) { var r = interpFoie(b); return '<tr><td>' + dFr(b.date) + '</td><td>' + esc(b.asat) + '</td><td>' + esc(b.alat) + '</td><td><span class="pn-badge ' + r.niveau + '">' + fr(r.fois) + ' N</span></td><td>' + esc(r.texte) + '</td><td>' + suppr('tb.foie', i) + '</td></tr>'; }))
        + '<div class="pn-aide" style="margin-top:8px">Seuils d\'arrêt : 5 N sans symptôme, 3 N avec symptômes (OMS, ATS). Reprise quand les transaminases sont sous 2 N, un médicament après l\'autre, en commençant par la rifampicine et l\'éthambutol.</div>');
  };
  DIRECT.tb = function () {
    var T = D.suivi.tb; zone('pnRif', 'rouge', T.rif === 'resistant' ? 'Résistance à la rifampicine : ce schéma ne s\'applique pas. Adresser au centre spécialisé pour les formes résistantes.' : '');
    var tab = function (titre, L) { return L ? '<b>' + titre + '</b> : ' + L.map(function (x) { return x.nom + ' ' + x.mg + ' mg (' + fr(x.parKg) + ' mg/kg' + (x.etat === 'ok' ? '' : ', ' + (x.etat === 'bas' ? 'sous' : 'au-dessus de') + ' ' + x.fourchette) + ')'; }).join(' · ') : ''; };
    var I = dosesAdf(T.poids, T.cpI), E = dosesAdf(T.poids, T.cpE, 'entretien'), hors = (I || []).concat(E || []).some(function (x) { return x.etat !== 'ok'; });
    zone('pnAdf', hors ? 'orange' : '', [tab('Phase intensive', I), tab('Entretien', E)].filter(Boolean).join('<br>') + (hors ? '<br>Une dose sort de la fourchette habituelle en mg/kg : vérifier le nombre de comprimés sur le guide national.' : ''));
    var C = T.controles || {}, m = [];
    if ((C.m2 || {}).res === 'pos') m.push('Positif au 2e mois : culture et antibiogramme, vérifier l\'observance. L\'OMS ne recommande pas de prolonger la phase intensive.');
    if ((C.m5 || {}).res === 'pos' || (C.fin || {}).res === 'pos') m.push('Positif au 5e mois ou après : échec thérapeutique. Test de résistance et avis du centre spécialisé.');
    zone('pnBk', m.length > 1 || (m[0] && /échec/.test(m[0])) ? 'rouge' : 'orange', m.join('<br>'));
    var r = interpFoie({ asat: valK('asat'), alat: valK('alat'), lsn: valK('lsn'), bili: valK('bili'), sympt: valK('sympt') }); zone('pnFoie', r && (r.niveau === 'jaune' ? 'orange' : r.niveau), r ? '<b>' + fr(r.fois) + ' fois la normale.</b> ' + r.texte : '');
  };
  ACTIONS.foie = function () { var b = { date: valK('date'), asat: valK('asat'), alat: valK('alat'), lsn: valK('lsn') || '40', bili: valK('bili'), sympt: valK('sympt') }; if (!interpFoie(b)) return toast('Renseignez l\'ASAT ou l\'ALAT.', 'error'); ajouter('tb.foie', b, 'Bilan enregistré'); };

  // ── Nodule ──
  VUES.nodule = function () {
    var N = D.suivi.nodule, r = N.date ? fleischner(N) : null, g = croissance(N), pr = prochainNodule(N);
    return carte('Nodule de découverte fortuite', '<div class="pn-grille">' + champ('Scanner du', entree(B('nodule.date'), N.date, '', 'date')) + champ('Taille moyenne (mm)', entree(B('nodule.taille'), N.taille)) + champ('Type', choix(B('nodule.type'), N.type || 'solide', [['solide', 'Solide'], ['depoli', 'Verre dépoli pur'], ['mixte', 'Mixte']])) + champ('Partie solide, si mixte (mm)', entree(B('nodule.solide'), N.solide)) + champ('Nombre', choix(B('nodule.nombre'), N.nombre || 'unique', [['unique', 'Unique'], ['multiple', 'Multiple']])) + champ('Risque de cancer', choix(B('nodule.risque'), N.risque || 'faible', [['faible', 'Faible'], ['eleve', 'Élevé']])) + champ('Siège', entree(B('nodule.siege'), N.siege, 'ex. lobe supérieur droit')) + '</div>'
        + '<div class="pn-coches" style="margin-top:12px">' + coche(B('nodule.exclu'), N.exclu, 'Moins de 35 ans, cancer connu, immunodépression ou dépistage organisé') + coche(B('nodule.clos'), N.clos, 'Surveillance terminée') + '</div>'
        + (r ? res(r.urgent ? 'rouge' : r.controles.length ? '' : 'gris', esc(r.texte)) : '<div class="pn-aide" style="margin-top:12px">Indiquez la date du scanner et la taille pour obtenir le calendrier.</div>')
        + (g != null && g >= 2 ? res('rouge', 'Croissance de ' + fr(g) + ' mm (seuil de 2 mm) : revoir le dossier sans attendre le prochain contrôle.') : '')
        + (pr && !pr.croissance ? res('', 'Prochain scanner' + (pr.option ? ' (facultatif)' : '') + ' : <b>' + (pr.du === pr.au ? 'vers le ' + dFr(pr.du) : 'entre le ' + dFr(pr.du) + ' et le ' + dFr(pr.au)) + '</b>') : '')
        + '<div class="pn-aide" style="margin-top:8px">Fleischner 2017 : taille arrondie au mm, moyenne du grand et du petit axe sur la même coupe. Risque élevé : âge, tabagisme important, contours irréguliers ou spiculés, lobe supérieur.</div>')
      + carte('Scanners de contrôle', '<div class="pn-grille">' + champ('Date', entree(K('date'), aujourdhui(), '', 'date')) + champ('Taille moyenne (mm)', entree(K('taille'), '')) + champ('Remarques', entree(K('note'), '')) + bouton('scanner', 'Ajouter le scanner', true) + '</div>'
        + courbe([{ nom: 'Taille', coul: '#0e7490', pts: (N.date ? [{ date: N.date, v: num(N.taille) }] : []).concat(N.suivis.map(function (s) { return { date: s.date, v: num(s.taille) }; })) }], 'mm', 1)
        + tableau(['Date', 'Taille', 'Remarques', ''], lignes('nodule.suivis', function (s, i) { return '<tr><td>' + dFr(s.date) + '</td><td>' + fr(s.taille) + ' mm</td><td>' + esc(s.note) + '</td><td>' + suppr('nodule.suivis', i) + '</td></tr>'; })));
  };
  ACTIONS.scanner = function () { if (!D.suivi.nodule.date) return toast('Indiquez d\'abord la date du premier scanner.', 'error'); if (num(valK('taille')) == null) return toast('Indiquez la taille.', 'error'); if (valK('date') <= D.suivi.nodule.date) return toast('Le contrôle doit être postérieur au premier scanner.', 'error'); ajouter('nodule.suivis', { date: valK('date'), taille: valK('taille'), note: valK('note') }, 'Scanner ajouté'); };

  // ── Oxygène et VNI ──
  VUES.oxygene = function () {
    var O = D.suivi.oxygene, e = evaluerOld(O), v = evaluerVni(O), f = finOxygene(O);
    return carte('Gaz du sang', '<div class="pn-grille">' + champ('Date', entree(K('date'), aujourdhui(), '', 'date')) + champ('pH', entree(K('ph'), '')) + champ('PaO₂ (mmHg)', entree(K('pao2'), '')) + champ('PaCO₂ (mmHg)', entree(K('paco2'), '')) + champ('HCO₃⁻ (mmol/L)', entree(K('hco3'), '')) + champ('SaO₂ (%)', entree(K('sao2'), '')) + '<div>' + coche(K('air'), true, 'En air ambiant') + '</div><div>' + coche(K('stable'), true, 'À l\'état stable') + '</div></div><div class="pn-ligne">' + bouton('gds', 'Enregistrer') + '</div>'
        + tableau(['Date', 'pH', 'PaO₂', 'PaCO₂', 'HCO₃⁻', 'SaO₂', 'Conditions', ''], lignes('oxygene.gds', function (g, i) { return '<tr><td>' + dFr(g.date) + '</td><td>' + fr(g.ph) + '</td><td>' + fr(g.pao2) + '</td><td>' + fr(g.paco2) + '</td><td>' + fr(g.hco3) + '</td><td>' + fr(g.sao2) + '</td><td>' + (g.air === false ? 'sous oxygène' : 'air ambiant') + (g.stable === false ? ', hors état stable' : '') + '</td><td>' + suppr('oxygene.gds', i) + '</td></tr>'; })))
      + carte('Indication', '<div class="pn-grille">' + champ('Maladie', choix(B('oxygene.cause'), O.cause || 'bpco', [['bpco', 'BPCO'], ['autre', 'Autre insuffisance respiratoire chronique']])) + '</div><div class="pn-coches" style="margin-top:12px">' + coche(B('oxygene.signePoly'), O.signePoly, 'Polyglobulie (hématocrite > 55 %)') + coche(B('oxygene.signeCoeur'), O.signeCoeur, 'Cœur pulmonaire chronique') + coche(B('oxygene.signeHtap'), O.signeHtap, 'Hypertension pulmonaire') + coche(B('oxygene.signeNuit'), O.signeNuit, 'Désaturations nocturnes') + '</div><div id="pnOld">' + res(e.niveau, esc(e.texte)) + '</div><div id="pnVni">' + (v ? res(/urgente/.test(v) ? 'rouge' : 'orange', esc(v)) : '') + '</div>')
      + '<div class="pn-deux">' + carte('Prescription d\'oxygène', '<div class="pn-grille"><div>' + coche(B('oxygene.actif'), O.actif, 'Oxygène en cours') + '</div>' + champ('Débit au repos (L/min)', entree(B('oxygene.repos'), O.repos)) + champ('Débit à l\'effort (L/min)', entree(B('oxygene.effort'), O.effort)) + champ('Débit la nuit (L/min)', entree(B('oxygene.nuit'), O.nuit)) + champ('Heures par jour', entree(B('oxygene.heures'), O.heures, '15 ou plus')) + champ('Source', choix(B('oxygene.source'), O.source, [['', 'À choisir'], ['Concentrateur', 'Concentrateur'], ['Concentrateur portable', 'Concentrateur portable'], ['Oxygène liquide', 'Oxygène liquide'], ['Bouteilles', 'Bouteilles']])) + champ('Interface', entree(B('oxygene.interface'), O.interface, 'ex. lunettes nasales')) + champ('Première prescription', entree(B('oxygene.debut'), O.debut, '', 'date')) + champ('Dernier renouvellement', entree(B('oxygene.renouvele'), O.renouvele, '', 'date')) + champ('Durée (mois)', entree(B('oxygene.duree'), O.duree, 'ex. 3')) + '</div>' + (f ? res(f < aujourdhui() ? 'rouge' : '', 'Renouvellement ' + (f < aujourdhui() ? 'dépassé depuis le ' : 'avant le ') + '<b>' + dFr(f) + '</b>') : '') + '<div class="pn-ligne">' + bouton('ordO2', '🖨 Imprimer la prescription') + '</div>')
      + carte('Ventilation non invasive', '<div class="pn-grille"><div>' + coche(B('oxygene.vni'), O.vni, 'VNI en cours') + '</div>' + champ('Mode', entree(B('oxygene.vniMode'), O.vniMode, 'ex. VS-AI-PEP')) + champ('Aide inspiratoire (cmH₂O)', entree(B('oxygene.vniAi'), O.vniAi)) + champ('PEP (cmH₂O)', entree(B('oxygene.vniPep'), O.vniPep)) + champ('Fréquence (/min)', entree(B('oxygene.vniFr'), O.vniFr)) + champ('Masque', entree(B('oxygene.vniMasque'), O.vniMasque)) + champ('Heures par jour', entree(B('oxygene.vniHeures'), O.vniHeures)) + champ('Prochain contrôle', entree(B('oxygene.vniProchain'), O.vniProchain, '', 'date')) + '</div><div class="pn-ligne">' + bouton('ordVni', '🖨 Imprimer la prescription') + '</div>') + '</div>';
  };
  DIRECT.oxygene = function () { lireChamps(); var e = evaluerOld(D.suivi.oxygene), v = evaluerVni(D.suivi.oxygene); zone('pnOld', e.niveau, esc(e.texte)); zone('pnVni', /urgente/.test(v) ? 'rouge' : 'orange', esc(v)); };
  ACTIONS.gds = function () { var g = { date: valK('date'), ph: valK('ph'), pao2: valK('pao2'), paco2: valK('paco2'), hco3: valK('hco3'), sao2: valK('sao2'), air: valK('air'), stable: valK('stable') }, err = controleGds(g); if (err) return toast(err, 'error'); if (num(g.pao2) == null) return toast('Renseignez la PaO₂.', 'error'); ajouter('oxygene.gds', g, 'Gaz du sang enregistrés'); };
  function ordonnance(titre, L, bas) { imprimerHtml(titre, entete() + '<h1>' + titre.toUpperCase() + '</h1>' + lignePatient() + '<table>' + L.filter(function (x) { return x[1]; }).map(function (x) { return '<tr><td class="l">' + x[0] + '</td><td>' + esc(x[1]) + '</td></tr>'; }).join('') + '</table>' + (bas || '') + signature()); }
  ACTIONS.ordO2 = function () {
    var O = D.suivi.oxygene, d = (O.gds || []).slice().sort(parDate).pop(), u = function (v, t) { return v ? fr(v) + ' ' + t : ''; }; if (!O.repos && !O.effort && !O.nuit) return toast('Indiquez au moins un débit.', 'error'); enSilence();
    ordonnance('Oxygénothérapie à domicile', [['Débit au repos', u(O.repos, 'L/min')], ['Débit à l\'effort', u(O.effort, 'L/min')], ['Débit la nuit', u(O.nuit, 'L/min')], ['Durée quotidienne', u(O.heures, 'heures par jour')], ['Source', O.source], ['Interface', O.interface], ['Durée de la prescription', u(O.duree, 'mois')], ['Gaz du sang', d ? dFr(d.date) + (d.air === false ? ', sous oxygène' : ', en air ambiant') + ' : PaO₂ ' + fr(d.pao2) + ' mmHg' + (d.paco2 ? ', PaCO₂ ' + fr(d.paco2) + ' mmHg' : '') : '']],
      '<p><b>Sécurité :</b> ne pas fumer ni laisser fumer près de l\'oxygène, pas de flamme ni de corps gras au contact du matériel, ne pas modifier le débit sans avis médical.</p><p class="ar"><b>السلامة:</b> ممنوع التدخين قرب الأكسجين، لا نار ولا مواد دهنية قرب الجهاز، لا تغيروا الكمية دون استشارة الطبيب.</p>');
  };
  ACTIONS.ordVni = function () { var O = D.suivi.oxygene, u = function (v, t) { return v ? fr(v) + ' ' + t : ''; }; if (!O.vniMode && !O.vniAi) return toast('Indiquez au moins le mode ou l\'aide inspiratoire.', 'error'); enSilence(); ordonnance('Ventilation non invasive à domicile', [['Mode', O.vniMode], ['Aide inspiratoire', u(O.vniAi, 'cmH₂O')], ['PEP', u(O.vniPep, 'cmH₂O')], ['Fréquence', u(O.vniFr, 'par minute')], ['Masque', O.vniMasque], ['Durée quotidienne', u(O.vniHeures, 'heures par jour')]]); };

  // ── Comptes rendus ──
  var MODELES = {
    fibro: ['Fibroscopie bronchique', 'Indication : [motif].\n\nHémostase et traitements : [vérifiés / anticoagulant ou antiagrégant arrêté le …].\nAnesthésie : [locale / sédation]. SpO₂ de départ : [..] %.\n\nLarynx et cordes vocales : [normaux, mobiles].\nTrachée : [calibre, muqueuse]. Carène : [fine, mobile].\nArbre bronchique droit : [lobes supérieur, moyen, inférieur].\nArbre bronchique gauche : [culmen, lingula, lobe inférieur].\nSécrétions : [absentes / muqueuses / purulentes / hémorragiques].\n\nPrélèvements : [aspiration, LBA, brossage, biopsies : sites et nombre].\nTolérance : [bonne]. Complications : [aucune].\n\nConclusion : [..].'],
    ponction: ['Ponction pleurale', 'Indication : [épanchement pleural droit / gauche, abondance].\n\nHémostase vérifiée. Consentement recueilli. Repérage : [échographique / clinique].\nPosition [assise], asepsie, anesthésie locale à la lidocaïne. Ponction au bord supérieur de la côte inférieure, [..]e espace intercostal, ligne [axillaire postérieure].\n\nAspect du liquide : [citrin / hématique / purulent / chyleux]. Volume retiré : [..] mL.\nAnalyses demandées : [protéines, LDH, glucose, pH, cytologie, bactériologie, recherche de BK, ADA].\n[LIGHT]\nBiopsie pleurale : [non faite / nombre].\n\nTolérance : [bonne]. Radiographie de contrôle : [..].\n\nConclusion : [..].'],
    efr: ['Exploration fonctionnelle respiratoire', 'Indication : [motif].\nQualité des courbes : [acceptables et reproductibles].\n\n[RÉSULTATS]\n\nInterprétation : [INTERPRÉTATION]\n\nConclusion : [..].'],
  };
  function resultatsEfr() {
    var e = D.suivi.efr[D.suivi.efr.length - 1]; if (!e) return null; var r = interpreterEfr(e), L = ['Examen du ' + dFr(e.date) + '.'];
    var l = function (nom, a, p, z, b) { if (a) L.push(nom + ' : ' + fr(a) + ' L' + (p ? ', ' + fr(p) + ' % de la théorique' : '') + (z ? ', z-score ' + fr(z) : '') + (b ? ' ; après bronchodilatateur ' + fr(b) + ' L' : '') + '.'); };
    l('VEMS', e.vems, e.vemsPct, e.zVems, e.vemsPost); l('CVF', e.cvf, e.cvfPct, e.zCvf, e.cvfPost); if (r.rapport) L.push('VEMS/CVF' + (r.apres ? ' après bronchodilatateur' : '') + ' : ' + fr(r.rapport) + ' %.');
    if (e.cptPct) L.push('CPT : ' + fr(e.cptPct) + ' % de la théorique.'); if (e.dlcoPct) L.push('DLCO : ' + fr(e.dlcoPct) + ' % de la théorique.');
    return { resultats: L.join('\n'), interpretation: texteEfr(e) };
  }
  function modeleCr(k) { var t = MODELES[k][1]; if (k === 'efr') { var r = resultatsEfr(); if (r) t = t.replace('[RÉSULTATS]', function () { return r.resultats; }).replace('[INTERPRÉTATION]', function () { return r.interpretation; }); } return t; }
  VUES.cr = function () {
    var k = D.crType, B2 = D.suivi.brouillons[k] || {};
    return carte('Nouveau compte rendu', '<div class="pn-grille">' + champ('Type', choix(K('type'), k, Object.keys(MODELES).map(function (x) { return [x, MODELES[x][0]]; }))) + champ('Date de l\'examen', entree(K('date'), B2.date || aujourdhui(), '', 'date')) + '</div>'
        + (k === 'ponction' ? '<div class="pn-grille" style="margin-top:12px">' + champ('Protéines pleurales (g/L)', entree(K('protPl'), '')) + champ('Protéines sériques (g/L)', entree(K('protS'), '')) + champ('LDH pleurales (UI/L)', entree(K('ldhPl'), '')) + champ('LDH sériques (UI/L)', entree(K('ldhS'), '')) + champ('LDH, limite du labo (UI/L)', entree(K('ldhN'), '')) + '</div><div id="pnLight"></div>' : '')
        + (k === 'efr' && !D.suivi.efr.length ? res('gris', 'Aucune spirométrie enregistrée : saisissez-la dans le premier onglet, le compte rendu se remplira seul.') : '')
        + '<div style="margin-top:12px">' + champ('Texte, à adapter', texte(K('texte'), B2.texte || modeleCr(k), 17), true) + '</div><div id="pnCrochets"></div><div class="pn-ligne">' + bouton('crSauver', 'Enregistrer') + bouton('crImprimer', '🖨 Enregistrer et imprimer', true) + '</div>')
      + (D.suivi.cr.length ? carte('Comptes rendus enregistrés', tableau(['Date', 'Type', '', ''], lignes('cr', function (x, i) { return '<tr><td>' + dFr(x.date) + '</td><td>' + esc(MODELES[x.type][0]) + '</td><td><button type="button" class="pn-btn sec" data-a="crRelire" data-i="' + i + '">Imprimer</button></td><td>' + suppr('cr', i) + '</td></tr>'; }))) : '');
  };
  DIRECT.cr = function () {
    if (valK('type') !== D.crType) { lireChamps(); enSilence(); D.crType = valK('type'); return rendre(); }
    var l = light({ protPl: valK('protPl'), protS: valK('protS'), ldhPl: valK('ldhPl'), ldhS: valK('ldhS'), ldhN: valK('ldhN') }), t = $('pnCorps').querySelector('[data-k="texte"]');
    zone('pnLight', '', l ? '<b>' + esc(l.texte) + '</b>' : '');
    // La conclusion de Light remplace son repère dans le texte, et se met à jour si les valeurs changent
    if (D.crType === 'ponction' && l && l.type) t.value = t.value.replace(/\[LIGHT\]|(?:Exsudat|Transsudat) selon Light \([^)\n]*\)\./, function () { return l.texte; });
    var n = (t.value.match(/\[[^\]]*\]/g) || []).length; zone('pnCrochets', 'orange', n ? n + ' passage' + (n > 1 ? 's' : '') + ' entre crochets à compléter ou à effacer.' : '');
  };
  function sauverCr() { var t = $('pnCorps').querySelector('[data-k="texte"]').value.trim(), d = valK('date') || aujourdhui(); if (!t) { toast('Le compte rendu est vide.', 'error'); return null; } var x = { date: d, type: D.crType, texte: t }; delete D.suivi.brouillons[D.crType]; return ajouter('cr', x, 'Compte rendu enregistré') ? x : null; }
  function imprimerCr(x) { imprimerHtml(MODELES[x.type][0], entete() + '<h1>' + esc(MODELES[x.type][0].toUpperCase()) + '</h1>' + lignePatient() + '<p>Examen du ' + dFr(x.date) + '</p><p style="margin-top:14px">' + esc(x.texte) + '</p>' + signature()); }
  function refuserCrochets(t) { if (/\[[^\]]*\]/.test(t)) { toast('Complétez ou effacez les passages entre crochets avant d\'imprimer.', 'error'); return true; } return false; }
  ACTIONS.crSauver = function () { sauverCr(); };
  ACTIONS.crImprimer = function () { if (refuserCrochets($('pnCorps').querySelector('[data-k="texte"]').value)) return; var x = sauverCr(); if (x) imprimerCr(x); };
  ACTIONS.crRelire = function (b) { var x = D.suivi.cr[+b.dataset.i]; if (!refuserCrochets(x.texte)) imprimerCr(x); };

  // ═════════════ Impression ═════════════
  function C(k) { return (window.__CAB_TEXTE || function () { return ''; })(k) || ''; }
  function entete() { return '<div class="ent"><div><div class="cab">' + esc(C('drNom')) + '</div><div>' + esc(C('specialite')) + '</div><div>' + esc(C('adresseVille')) + '</div><div>' + esc(C('tels')) + '</div></div><div style="text-align:right">' + esc(C('ordreLigne')) + '<br>' + esc(C('cnamLigne')) + '</div></div>'; }
  function lignePatient() { var p = D.p; return '<p><b>Patient :</b> ' + esc(p.name) + (p.age ? ' — ' + esc(p.age) + ' ans' : '') + '</p>'; }
  function signature() { return '<p style="text-align:right;margin-top:26px">Fait le ' + dFr(aujourdhui()) + '</p><div style="text-align:right;margin-top:46px">' + esc(C('drNom')) + '</div>'; }
  var CSS_IMP = '@page{size:A4;margin:14mm}body{font-family:Arial,sans-serif;color:#111;font-size:13px;line-height:1.5}.ent{display:flex;justify-content:space-between;border-bottom:2px solid #0e7490;padding-bottom:10px;margin-bottom:16px}.cab{font-size:17px;font-weight:700;color:#155e75}h1{font-size:18px;text-align:center;margin:12px 0 6px}.sous{margin-bottom:12px}p{margin:5px 0;white-space:pre-wrap}table{width:100%;border-collapse:collapse;margin:10px 0}td{border:1px solid #bbb;padding:8px;vertical-align:top;white-space:pre-wrap}td.l{width:26%;background:#f1f8fa;font-weight:700}.ar{direction:rtl;text-align:right;font-size:14px}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}';
  function imprimerHtml(titre, corps) {
    var doc = '<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>' + esc(titre) + '</title><style>' + CSS_IMP + '</style></head><body>' + corps + '</body></html>'; window.__pnDernierDoc = doc;
    var f = document.createElement('iframe'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'; document.body.appendChild(f);
    f.contentDocument.open(); f.contentDocument.write(doc); f.contentDocument.close();
    setTimeout(function () { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { toast('Impression impossible : ' + e.message, 'error'); } setTimeout(function () { f.remove(); }, 2000); }, 300);
  }

  // ═════════════ Suivi respiratoire (tous les patients) ═════════════
  function rappelsDe(s0) {
    var s = normSuivi(s0, s0.patient_id), R = [], A = function (date, quoi, onglet) { if (date) R.push({ date: date, pid: s.patient_id, quoi: quoi, onglet: onglet }); };
    if (s.tb.actif) { calendrierTb(s.tb).forEach(function (x) { if (!(s.tb.controles[x.cle] || {}).res) A(x.date, 'Tuberculose : ' + x.quoi.charAt(0).toLowerCase() + x.quoi.slice(1), 'tb'); }); A(s.tb.prochainFoie, 'Tuberculose : bilan hépatique', 'tb'); }
    var n = prochainNodule(s.nodule); if (n && n.croissance) A(n.au, 'Nodule en croissance : dossier à revoir', 'nodule'); else if (n) A(n.au, 'Nodule : scanner de contrôle' + (n.option ? ' (facultatif)' : '') + (n.du !== n.au ? ', possible dès le ' + dFr(n.du) : ''), 'nodule');
    A(finOxygene(s.oxygene), 'Oxygène : renouvellement', 'oxygene'); if (s.oxygene.vni) A(s.oxygene.vniProchain, 'VNI : contrôle', 'oxygene');
    if (s.sommeil.ppc) A(s.sommeil.prochain, 'PPC : contrôle', 'sommeil'); A(s.asthme.prochain, 'Asthme : réévaluation', 'asthme');
    if (/pret|sevrage/.test(s.tabac.statut || '')) A(s.tabac.prochain, 'Sevrage tabagique : rendez-vous', 'tabac');
    return R;
  }
  function ouvrirPatient(id, onglet) {
    var idx = patientsListe().findIndex(function (p) { return String(p.id) === String(id); }); if (idx < 0) return;
    fermer(); try { ouvrirConsultation(idx); } catch (e) {} setTimeout(function () { ouvrirDossier(onglet); }, 600);
  }
  async function ouvrirSuivi() {
    overlay('🫁 Suivi respiratoire', 'Contrôles à prévoir, tous les patients', null); var c = $('pnCorps'); c.innerHTML = '<div class="pn-aide">Chargement…</div>';
    try { await file.catch(function () {}); S = await q(sb.from('pneumo_suivi').select('*')) || []; } catch (e) { c.innerHTML = res('rouge', esc(e.message)); return; }
    var auj = aujourdhui(), horizon = ajouterJours(auj, 30), R = [];
    S.forEach(function (s) { if (patientParId(s.patient_id)) R = R.concat(rappelsDe(s)); }); R.sort(parDate);
    var bloc = function (titre, L, vide) { return carte(titre + ' (' + L.length + ')', L.length ? tableau(['Date', 'Patient', 'Téléphone', 'À faire'], L.map(function (r) { var p = patientParId(r.pid); return '<tr data-pat="' + esc(r.pid) + '" data-onglet="' + r.onglet + '"><td><span class="pn-badge ' + (r.date < auj ? 'rouge' : 'bleu') + '">' + dFr(r.date) + '</span></td><td><b>' + esc(p.name) + '</b></td><td>' + esc(p.phone || '') + '</td><td>' + esc(r.quoi) + '</td></tr>'; })) : '<div class="pn-aide">' + vide + '</div>'); };
    c.innerHTML = bloc('En retard', R.filter(function (r) { return r.date < auj; }), 'Aucun contrôle en retard.') + bloc('Dans les 30 jours', R.filter(function (r) { return r.date >= auj && r.date <= horizon; }), 'Rien dans les 30 prochains jours.') + (R.some(function (r) { return r.date > horizon; }) ? bloc('Plus tard', R.filter(function (r) { return r.date > horizon; }), '') : '');
    c.querySelectorAll('[data-pat]').forEach(function (tr) { tr.onclick = function () { ouvrirPatient(tr.dataset.pat, tr.dataset.onglet); }; });
  }

  // ═════════════ Panneau « Recommandations » : seulement la pneumologie ═════════════
  // Suivi : BPCO, asthme. Dépistage : cancer du poumon, sevrage tabagique. Vaccins : grippe, pneumocoque. Aucun score cardiovasculaire.
  // Interactions gardées : médicaments courants en pneumologie (macrolides, fluoroquinolones, azolés, cotrimoxazole, corticoïdes,
  // rifampicine, anticoagulants) et risque respiratoire. Les autres interactions graves restent sur une ligne repliée.
  var RECO = { 'sui-bpco': 1, 'sui-asthme': 1, 'dep-poumon': 1, 'dep-sevrage': 1, 'vac-grippe': 1, 'vac-pneumo': 1 };
  var RECO_MED = /clarithromycine|erythromycine|telithromycine|azithromycine|floxacine|fluoroquinolone|conazole|cotrimoxazole|sulfamethoxazole|trimethoprime|bactrim|corticoide|anticoagulant|\bavk\b|\baod\b|acenocoumarol|warfarine|fluindione|sintrom|coumadine|previscan|apixaban|rivaroxaban|dabigatran|edoxaban/i;
  window.__cabRecoFiltre = function (x) {
    var garde = function (i) {
      if (/^Inducteur enzymatique/.test(i.titre)) return /rifampicine/i.test(x.classes.induct || '');
      return RECO_MED.test(String(i.titre).normalize('NFD').replace(/[\u0300-\u036f]/g, '')) || /respiratoire|bronchospasme/i.test(i.detail);
    };
    return { nom: 'pneumologie', scores: [], inter: x.inter.filter(garde), autres: x.inter.filter(function (i) { return i.niv === 'rouge' && !garde(i); }),
      groupes: x.groupes.map(function (g) { return { titre: g.titre, items: g.items.filter(function (it) { return RECO[it.id]; }) }; }) };
  };

  // ═════════════ Fiche de consultation ═════════════
  // Retirés : examen ostéo-articulaire, échographies thyroïdienne et abdominale, bandelette urinaire. L'examen pulmonaire s'ouvre en premier.
  var RETIRES = ['osteo', 'thyro', 'echoabdo', 'bu'];
  // Constantes lipidiques retirées : les champs sont masqués, pas supprimés, pour garder les valeurs des anciennes consultations.
  // Restent 8 constantes, présentées sur 4 colonnes quand la fenêtre est assez large.
  (function () { var st = document.createElement('style'); st.id = 'pnFiche'; st.textContent = '#vbox-LDL,#vbox-HDL{display:none!important}@media(min-width:901px){.consult-vitals{grid-template-columns:repeat(4,1fr)!important}}'; document.head.appendChild(st); })();
  function reglerOnglets(ouvrir) {
    var tabs = $('examSysTabs'), pulm = $('etab-pulm'); if (!tabs || !pulm) return false;
    RETIRES.forEach(function (id) { var b = $('etab-' + id), p = $('epanel-' + id); if (b) b.style.display = 'none'; if (p) p.classList.remove('active'); });
    var actif = tabs.querySelector('.exam-sys-tab.active');
    if (ouvrir || !actif || actif.style.display === 'none') { try { switchExamSys('pulm', pulm); } catch (e) {} }
    return true;
  }
  function ajouterBouton() {
    var ord = document.querySelector('button[onclick="ouvrirOrdonnanceConsult()"]'); if (!ord || $('btnDossierPneumo')) return !!ord;
    var b = document.createElement('button'); b.id = 'btnDossierPneumo'; b.className = 'btn-primary'; b.type = 'button';
    b.style.cssText = 'background:linear-gradient(135deg,#0e7490,#22a3bd);box-shadow:0 3px 10px rgba(14,116,144,.3)'; b.innerHTML = '🫁 Dossier respiratoire'; b.onclick = function () { ouvrirDossier(); };
    ord.parentNode.insertBefore(b, ord); return true;
  }
  function installer() { return reglerOnglets(true) & ajouterBouton(); }
  if (!installer()) { var essais = 0, it = setInterval(function () { if (installer() || ++essais > 40) clearInterval(it); }, 500); }
  ['ouvrirConsultation', 'chargerConsultation'].forEach(function (nom) {
    if (typeof window[nom] !== 'function') return; var avant = window[nom];
    window[nom] = function () { var r = avant.apply(this, arguments); try { reglerOnglets(nom === 'ouvrirConsultation'); ajouterBouton(); } catch (e) { console.error(e); } return r; };
  });
  // Échap ferme le dossier seulement : sans cela, l'application demanderait aussi de fermer la fiche du patient
  window.addEventListener('keydown', function (e) { if (e.key === 'Escape' && $('pnOverlay')) { e.preventDefault(); e.stopImmediatePropagation(); fermer(); } }, true);

  window.ouvrirDossierPneumo = ouvrirDossier;
  window.ouvrirSuiviPneumo = ouvrirSuivi;
  window.__pneumo = { etat: function () { return D; }, attendre: function () { return file; }, ajouterMois: ajouterMois, controleEfr: controleEfr, interpreterEfr: interpreterEfr, texteEfr: texteEfr, reversibilite: reversibilite, severiteZ: severiteZ, gradeGold: gradeGold,
    exacerbationsSurUnAn: exacerbationsSurUnAn, groupeGold: groupeGold, controleGina: controleGina, interpAct: interpAct, zonesDep: zonesDep, interpEpworth: interpEpworth, interpStop: interpStop, interpIah: interpIah, interpPpc: interpPpc,
    paquetsAnnees: paquetsAnnees, fagerstrom: fagerstrom, dosesAdf: dosesAdf, calendrierTb: calendrierTb, interpFoie: interpFoie, fleischner: fleischner, prochainNodule: prochainNodule, croissance: croissance, controleGds: controleGds, evaluerOld: evaluerOld, evaluerVni: evaluerVni, finOxygene: finOxygene, light: light, rappelsDe: rappelsDe };
})();
