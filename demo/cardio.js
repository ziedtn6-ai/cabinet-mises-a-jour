/* ═══════════════════════════════════════════════════════════════════
 *  Cabinet de cardiologie
 *  • Examen clinique : on garde les onglets pertinents (examen cardiovasculaire, ECG,
 *    examen pulmonaire) déjà présents dans Cabinet et on masque les onglets non pertinents
 *    (dermato, ostéo-articulaire, écho thyroïdienne, écho abdomino-pelvienne, ORL, bandelette).
 *    Les boutons « Photo bilan » et « Photo compte rendu radio » restent.
 *  • Dossier cardiologique et suivi (table cardio_suivi, une ligne par patient, base chiffrée et sauvegardée) : facteurs de
 *    risque, suivi tensionnel, insuffisance cardiaque (NYHA, FEVG), fibrillation atriale (anticoagulation), coronaropathie.
 *    1.5.21 : enregistré à chaque modification. Avant, le dossier n'était jamais enregistré et les mesures restaient hors de la base.
 *  • Scores et calculettes : CHA₂DS₂-VASc, HAS-BLED, NYHA, classification PA (ESC/ESH),
 *    fréquence cardiaque corrigée, clairance de la créatinine (Cockcroft) pour l'adaptation
 *    des anticoagulants, pression pulsée. SCORE2 existe déjà dans le panneau d'assistance de Cabinet.
 *  • Fiches d'éducation cardiologiques (français + arabe tunisien) : HTA, insuffisance cardiaque,
 *    anticoagulants (AVK/AOD), fibrillation atriale, post-infarctus, cholestérol.
 *  Chargé si la spécialité du profil est la cardiologie.
 * ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if ((window.__CABINET_ROLE__ || 'medecin') !== 'medecin') return;

  var esc = function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
  var $ = function (id) { return document.getElementById(id); };
  var num = function (v) { var n = parseFloat(String(v == null ? '' : v).replace(',', '.')); return isNaN(n) ? null : n; };
  var arr = function (x, d) { var k = Math.pow(10, d || 0); return Math.round(x * k) / k; };
  var fr = function (x, d) { return x == null ? '' : String(d == null ? x : arr(x, d)).replace('.', ','); };
  var toast = function (m, t) { try { if (typeof showToast === 'function') return showToast(m, t || 'success'); } catch (e) {} };
  function patientsListe() { try { return typeof patients !== 'undefined' ? patients : (window.patients || []); } catch (e) { return []; } }
  function patientCourant() { try { if (typeof currentPatientIdx === 'number' && currentPatientIdx !== null) return patientsListe()[currentPatientIdx] || null; } catch (e) {} return null; }
  function agePatient(p) {
    if (!p) return null;
    var d = p.dob || p.naissance || p.dateNaissance;
    if (d) { var n = new Date(d); if (!isNaN(n)) { var a = new Date(); var ans = a.getFullYear() - n.getFullYear(); var m = a.getMonth() - n.getMonth(); if (m < 0 || (m === 0 && a.getDate() < n.getDate())) ans--; if (ans >= 0 && ans < 130) return ans; } }
    var ag = num(p.age); return ag;
  }
  function sexePatient(p) { var s = (p && (p.sexe || p.sex || p.genre) || '').toString().toLowerCase(); if (/f|femme|female/.test(s)) return 'F'; if (/m|homme|male/.test(s)) return 'M'; return ''; }

  // ═════════════ Calculs cardiologiques ═════════════
  // CHA₂DS₂-VASc : risque thrombo-embolique dans la FA non valvulaire
  function cha2ds2vasc(o) {
    var s = 0, det = [];
    if (o.ic) { s += 1; det.push('Insuffisance cardiaque / dysfonction VG (+1)'); }
    if (o.hta) { s += 1; det.push('HTA (+1)'); }
    if (o.age75) { s += 2; det.push('Âge ≥ 75 ans (+2)'); }
    else if (o.age65) { s += 1; det.push('Âge 65-74 ans (+1)'); }
    if (o.diabete) { s += 1; det.push('Diabète (+1)'); }
    if (o.avc) { s += 2; det.push('AVC / AIT / embolie (+2)'); }
    if (o.vasc) { s += 1; det.push('Maladie vasculaire (+1)'); }
    if (o.femme) { s += 1; det.push('Sexe féminin (+1)'); }
    // risque annuel approximatif d'AVC (repères ESC)
    var risque = [0.2, 0.6, 2.2, 3.2, 4.8, 7.2, 9.7, 11.2, 10.8, 12.2][Math.min(s, 9)];
    return { score: s, risque: risque, details: det };
  }
  // HAS-BLED : risque hémorragique sous anticoagulant
  function hasbled(o) {
    var s = 0, det = [];
    if (o.hta160) { s += 1; det.push('HTA non contrôlée (PAS > 160) (+1)'); }
    if (o.rein) { s += 1; det.push('Insuffisance rénale (+1)'); }
    if (o.foie) { s += 1; det.push('Insuffisance hépatique (+1)'); }
    if (o.avc) { s += 1; det.push('Antécédent d\'AVC (+1)'); }
    if (o.saignement) { s += 1; det.push('Antécédent / prédisposition hémorragique (+1)'); }
    if (o.inrLabile) { s += 1; det.push('INR labile (+1)'); }
    if (o.age65) { s += 1; det.push('Âge > 65 ans (+1)'); }
    if (o.medic) { s += 1; det.push('Médicaments favorisants (AINS, antiplaquettaires) (+1)'); }
    if (o.alcool) { s += 1; det.push('Alcool (≥ 8 verres/sem) (+1)'); }
    return { score: s, details: det };
  }
  // Pression saisie en cmHg (16/10) → mmHg (160/100). Une PAD basse à côté d'une PAS en mmHg n'est pas touchée.
  function paMmHg(pas, pad) {
    var s = num(pas), d = num(pad);
    if ((s == null || s < 30) && (d == null || d < 20)) { if (s != null) s = Math.round(s * 10); if (d != null) d = Math.round(d * 10); }
    return { s: s, d: d };
  }
  // Classification de la pression artérielle (ESC/ESH 2023, au cabinet)
  function classePA(pas, pad) {
    var t = paMmHg(pas, pad), s = t.s, d = t.d; if (s == null && d == null) return null;
    function niv(sv, dv) {
      if (sv >= 180 || dv >= 110) return ['rouge', 'HTA grade 3 (sévère)'];
      if (sv >= 160 || dv >= 100) return ['rouge', 'HTA grade 2 (modérée)'];
      if (sv >= 140 || dv >= 90) return ['orange', 'HTA grade 1 (légère)'];
      if (sv >= 130 || dv >= 85) return ['orange', 'Normale haute'];
      if (sv >= 120 || dv >= 80) return ['vert', 'Normale'];
      return ['vert', 'Optimale'];
    }
    return niv(s || 0, d || 0);
  }
  // Clairance de la créatinine (Cockcroft-Gault) — adaptation des AOD
  function cockcroft(poids, age, creat, sexe) {
    var p = num(poids), a = num(age), c = num(creat); if (p == null || a == null || c == null || c <= 0) return null;
    var k = sexe === 'F' ? 0.85 : 1; // créatinine en µmol/L
    return ((140 - a) * p * k) / (0.814 * c);
  }
  // 1.5.19 : saisies invraisemblables (unités) — renvoie un message ou null
  function controleCockcroft(p, a, c) {
    if (c != null && c < 20) return 'Créatinine ' + String(c).replace('.', ',') + ' : valeur trop basse pour des µmol/L. Si le résultat est en mg/L, multiplier par 8,84 ; en mg/dL, par 88,4 (ex. 9 mg/L = 0,9 mg/dL = 80 µmol/L). Aucun calcul fait.';
    if (c != null && c > 2000) return 'Créatinine ' + String(c).replace('.', ',') + ' µmol/L : valeur invraisemblable, vérifiez la saisie. Aucun calcul fait.';
    if (p != null && (p < 2 || p > 300)) return 'Poids ' + String(p).replace('.', ',') + ' kg : valeur invraisemblable. Aucun calcul fait.';
    if (a != null && (a < 18 || a > 120)) return 'Âge ' + a + ' ans : Cockcroft-Gault est validé chez l\'adulte. Aucun calcul fait.';
    return null;
  }
  // Pression pulsée
  function pressionPulsee(pas, pad) { var t = paMmHg(pas, pad), s = t.s, d = t.d; return s != null && d != null ? s - d : null; }

  // ═════════════ Masquage des onglets d'examen non pertinents ═════════════
  // On garde : cardio, ecg, pulm. On masque : dermato, osteo, thyro, echoabdo, orl, bu.
  var GARDER = { cardio: 1, ecg: 1, pulm: 1 };
  var MASQUER = ['dermato', 'osteo', 'thyro', 'echoabdo', 'orl', 'bu'];
  function masquerOnglets() {
    var tabs = $('examSysTabs'); if (!tabs) return false;
    MASQUER.forEach(function (id) {
      var b = $('etab-' + id); if (b) b.style.display = 'none';
      var p = $('epanel-' + id); if (p) p.classList.remove('active');
    });
    // S'assurer que l'onglet cardio est actif par défaut
    var cardioTab = $('etab-cardio');
    if (cardioTab && cardioTab.style.display !== 'none') {
      var actif = tabs.querySelector('.exam-sys-tab.active');
      if (!actif || actif.style.display === 'none') { try { switchExamSys('cardio', cardioTab); } catch (e) {} }
    }
    return true;
  }

  // ═════════════ Dossier cardiologique (une fiche par patient, dans la base) ═════════════
  var BASE = window.cabFicheSpecialite && window.cabFicheSpecialite('cardio_suivi', 'cab_cardio_suivi_');
  function lireDossier(zone) {
    var o = {};
    zone.querySelectorAll('[data-cd]').forEach(function (el) {
      var v = el.type === 'checkbox' ? el.checked : el.value.trim();
      if (v !== '' && v !== false && v != null) o[el.dataset.cd] = v;
    });
    return o;
  }
  function ecrireDossier(zone, o) {
    o = o || {};
    zone.querySelectorAll('[data-cd]').forEach(function (el) {
      if (el.type === 'checkbox') el.checked = !!o[el.dataset.cd];
      else el.value = o[el.dataset.cd] || '';
    });
  }
  // Un dossier rempli avant la 1.5.21 a pu être gardé avec une consultation : on le reprend s'il n'y a rien dans la fiche
  function ancienDossier(p) {
    var L = ((p && p.consultations) || []).filter(function (c) { return c.examChecks && c.examChecks._cardio; }).sort(function (a, b) { return String(b.dateISO || '').localeCompare(String(a.dateISO || '')); });
    return L.length ? Object.assign({}, L[0].examChecks._cardio) : {};
  }

  // ═════════════ Styles partagés (overlays) ═════════════
  var CSS = '#cardioOverlay{position:fixed;inset:0;z-index:2147483000;background:rgba(15,23,42,.45);display:flex;justify-content:center;padding:18px;font-family:inherit}'
    + '#cardioOverlay .cd-boite{background:#f8fafc;border-radius:18px;width:min(1200px,100%);display:flex;flex-direction:column;overflow:hidden;box-shadow:0 30px 80px rgba(0,0,0,.25)}'
    + '.cd-tete{display:flex;align-items:center;gap:14px;padding:14px 22px;background:#fff;border-bottom:1px solid #e2e8f0;flex-wrap:wrap}'
    + '.cd-tete h2{font-size:19px;color:#b91c1c;margin:0}.cd-pat{color:#475569;font-size:13.5px}'
    + '.cd-onglets{display:flex;gap:6px;flex-wrap:wrap}.cd-onglet{border:0;background:#fef2f2;color:#991b1b;padding:8px 14px;border-radius:20px;font:600 13px inherit;cursor:pointer}.cd-onglet.on{background:#b91c1c;color:#fff}'
    + '.cd-fermer{margin-left:auto;border:0;background:#eef2f7;width:36px;height:36px;border-radius:50%;font-size:18px;cursor:pointer;color:#334155}'
    + '.cd-corps{flex:1;overflow:auto;padding:18px 22px}'
    + '.cd-carte{background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:16px 18px;margin-bottom:16px}'
    + '.cd-carte h3{margin:0 0 12px;font-size:13.5px;color:#b91c1c;text-transform:uppercase;letter-spacing:.6px}'
    + '.cd-grille{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:10px 14px}'
    + '.cd-champ{display:flex;flex-direction:column;gap:4px;font-size:12px;color:#475569;font-weight:600}'
    + '.cd-champ.chk{flex-direction:row;align-items:center;gap:8px;font-size:13px}'
    + '.cd-in{padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;font:inherit;font-size:13.5px;color:#0f172a;background:#fff;font-weight:400;min-width:0}'
    + '.cd-res{background:#fef2f2;border:1px solid #fecaca;border-radius:12px;padding:12px 14px;font-size:13.5px;color:#991b1b;margin-top:10px;line-height:1.6}'
    + '.cd-res.vert{background:#f0fdf4;border-color:#bbf7d0;color:#166534}.cd-res.orange{background:#fff7ed;border-color:#fed7aa;color:#9a3412}'
    + '.cd-btn{border:0;background:#b91c1c;color:#fff;padding:9px 16px;border-radius:10px;font:600 13px inherit;cursor:pointer}'
    + '.cd-aide{font-size:12px;color:#64748b;margin-top:6px}';
  function injecterCss() { if ($('cardioCss')) return; var st = document.createElement('style'); st.id = 'cardioCss'; st.textContent = CSS; document.head.appendChild(st); }
  function overlay(titre, sous, ongl, actif) {
    fermer(); injecterCss();
    var o = document.createElement('div'); o.id = 'cardioOverlay';
    o.innerHTML = '<div class="cd-boite"><div class="cd-tete"><h2>' + titre + '</h2><span class="cd-pat">' + (sous || '') + '</span><div class="cd-onglets">'
      + ongl.map(function (x) { return '<button class="cd-onglet' + (x[0] === actif ? ' on' : '') + '" data-o="' + x[0] + '">' + x[1] + '</button>'; }).join('')
      + '</div><button class="cd-fermer" title="Fermer">✕</button></div><div class="cd-corps" id="cardioCorps"></div></div>';
    document.body.appendChild(o);
    o.querySelector('.cd-fermer').onclick = fermer;
    o.addEventListener('mousedown', function (e) { if (e.target === o) fermer(); });
    return o;
  }
  function fermer() { var o = $('cardioOverlay'); if (o) o.remove(); }
  function onglets(o, f) { o.querySelectorAll('.cd-onglet').forEach(function (b) { b.onclick = function () { o.querySelectorAll('.cd-onglet').forEach(function (x) { x.classList.toggle('on', x === b); }); f(b.dataset.o); }; }); }

  // ═════════════ Scores et calculettes ═════════════
  var SCORES = [['cha', 'CHA₂DS₂-VASc'], ['hasbled', 'HAS-BLED'], ['pa', 'Pression artérielle'], ['clair', 'Clairance (Cockcroft)'], ['nyha', 'NYHA']];
  function ouvrirScores(onglet) {
    var o = overlay('🫀 Scores et calculettes cardiologiques', '', SCORES, onglet || 'cha');
    var etat = { onglet: onglet || 'cha' };
    function rendre() { ({ cha: vueCha, hasbled: vueHasbled, pa: vuePa, clair: vueClair, nyha: vueNyha })[etat.onglet]($('cardioCorps')); }
    onglets(o, function (k) { etat.onglet = k; rendre(); });
    rendre();
  }
  function chk(k, lib) { return '<label class="cd-champ chk"><input type="checkbox" class="cd-in" data-k="' + k + '" style="width:auto;flex:0 0 auto"> ' + lib + '</label>'; }
  function inpn(k, lib, ph) { return '<label class="cd-champ">' + lib + '<input class="cd-in" data-k="' + k + '" inputmode="decimal" placeholder="' + esc(ph || '') + '"></label>'; }

  function vueCha(c) {
    var p = patientCourant(), age = agePatient(p), fem = sexePatient(p) === 'F';
    c.innerHTML = '<div class="cd-carte"><h3>CHA₂DS₂-VASc — risque thrombo-embolique (FA non valvulaire)</h3>'
      + '<div class="cd-grille">'
      + chk('ic', 'Insuffisance cardiaque / dysfonction VG')
      + chk('hta', 'Hypertension artérielle')
      + chk('diabete', 'Diabète')
      + chk('avc', 'AVC / AIT / embolie')
      + chk('vasc', 'Maladie vasculaire (IDM, AOMI, plaque aortique)')
      + '</div>'
      + '<div class="cd-aide">Âge et sexe pré-remplis depuis le dossier : ' + (age != null ? age + ' ans' : 'âge inconnu') + (fem ? ', femme' : (sexePatient(p) === 'M' ? ', homme' : '')) + '. Ajustez si besoin ci-dessous.</div>'
      + '<div class="cd-grille" style="margin-top:8px">'
      + '<label class="cd-champ">Âge<input class="cd-in" data-k="age" inputmode="numeric" value="' + (age != null ? age : '') + '"></label>'
      + '<label class="cd-champ chk"><input type="checkbox" class="cd-in" data-k="femme" style="width:auto;flex:0 0 auto"' + (fem ? ' checked' : '') + '> Sexe féminin</label>'
      + '</div>'
      + '<button class="cd-btn" id="cdCalcCha" style="margin-top:12px">Calculer</button><div id="cdChaRes"></div></div>';
    $('cdCalcCha').onclick = function () {
      var g = function (k) { var e = c.querySelector('[data-k="' + k + '"]'); return e ? (e.type === 'checkbox' ? e.checked : e.value) : ''; };
      var a = num(g('age'));
      var r = cha2ds2vasc({ ic: g('ic'), hta: g('hta'), diabete: g('diabete'), avc: g('avc'), vasc: g('vasc'), femme: g('femme'), age75: a != null && a >= 75, age65: a != null && a >= 65 && a < 75 });
      // 1.5.21 : la conduite dépend du score SANS le sexe (CHA₂DS₂-VA, ESC 2024). Équivaut à l'ESC 2020 : ≥ 2 chez l'homme, ≥ 3 chez la femme.
      var va = r.score - (g('femme') ? 1 : 0), cls = va >= 2 ? '' : (va === 1 ? 'orange' : 'vert');
      var conduite = (va >= 2 ? 'Anticoagulation recommandée (sauf contre-indication).' : (va === 1 ? 'Anticoagulation à envisager, au cas par cas.' : 'Pas d\'anticoagulation recommandée.'))
        + (g('femme') ? ' <span style="font-size:12px;opacity:.85">CHA₂DS₂-VA (sans le sexe, ESC 2024) : ' + va + '.</span>' : '');
      $('cdChaRes').innerHTML = '<div class="cd-res ' + cls + '"><b>Score : ' + r.score + '</b> — risque d\'AVC ≈ ' + fr(r.risque, 1) + ' %/an.<br>' + conduite + (r.details.length ? '<br><span style="font-size:12px;opacity:.8">' + r.details.join(' · ') + '</span>' : '') + '</div>';
    };
  }
  function vueHasbled(c) {
    c.innerHTML = '<div class="cd-carte"><h3>HAS-BLED — risque hémorragique sous anticoagulant</h3><div class="cd-grille">'
      + chk('hta160', 'HTA non contrôlée (PAS > 160 mmHg)')
      + chk('rein', 'Insuffisance rénale (dialyse, greffe, créat ↑)')
      + chk('foie', 'Insuffisance hépatique')
      + chk('avc', 'Antécédent d\'AVC')
      + chk('saignement', 'Antécédent / prédisposition hémorragique')
      + chk('inrLabile', 'INR labile (si AVK)')
      + chk('age65', 'Âge > 65 ans')
      + chk('medic', 'Médicaments (AINS, antiplaquettaires)')
      + chk('alcool', 'Alcool (≥ 8 verres/semaine)')
      + '</div><button class="cd-btn" id="cdCalcHb" style="margin-top:12px">Calculer</button><div id="cdHbRes"></div></div>';
    $('cdCalcHb').onclick = function () {
      var g = function (k) { var e = c.querySelector('[data-k="' + k + '"]'); return e && e.checked; };
      var r = hasbled({ hta160: g('hta160'), rein: g('rein'), foie: g('foie'), avc: g('avc'), saignement: g('saignement'), inrLabile: g('inrLabile'), age65: g('age65'), medic: g('medic'), alcool: g('alcool') });
      var cls = r.score >= 3 ? '' : 'vert';
      $('cdHbRes').innerHTML = '<div class="cd-res ' + cls + '"><b>Score : ' + r.score + '</b>' + (r.score >= 3 ? ' — risque hémorragique élevé : prudence, corriger les facteurs réversibles et renforcer la surveillance (ne contre-indique pas l\'anticoagulation à lui seul).' : ' — risque hémorragique non élevé.') + (r.details.length ? '<br><span style="font-size:12px;opacity:.8">' + r.details.join(' · ') + '</span>' : '') + '</div>';
    };
  }
  function vuePa(c) {
    c.innerHTML = '<div class="cd-carte"><h3>Classification de la pression artérielle (au cabinet)</h3><div class="cd-grille">'
      + inpn('pas', 'PAS (mmHg)', 'ex. 145') + inpn('pad', 'PAD (mmHg)', 'ex. 92')
      + '</div><button class="cd-btn" id="cdCalcPa" style="margin-top:12px">Classer</button><div id="cdPaRes"></div></div>';
    $('cdCalcPa').onclick = function () {
      var g = function (k) { var e = c.querySelector('[data-k="' + k + '"]'); return e ? e.value : ''; };
      var cl = classePA(g('pas'), g('pad')); var pp = pressionPulsee(g('pas'), g('pad'));
      if (!cl) { $('cdPaRes').innerHTML = '<div class="cd-res orange">Saisissez au moins une valeur.</div>'; return; }
      var cls = cl[0] === 'rouge' ? '' : (cl[0] === 'orange' ? 'orange' : 'vert');
      $('cdPaRes').innerHTML = '<div class="cd-res ' + cls + '"><b>' + cl[1] + '</b>' + (pp != null ? '<br>Pression pulsée : ' + pp + ' mmHg' + (pp >= 60 ? ' (élevée — rigidité artérielle)' : '') : '') + '<br><span style="font-size:12px;opacity:.8">Seuils ESC/ESH au cabinet. Confirmer par une MAPA ou une automesure avant de poser le diagnostic d\'HTA.</span></div>';
    };
  }
  function vueClair(c) {
    var p = patientCourant(), age = agePatient(p), sx = sexePatient(p);
    c.innerHTML = '<div class="cd-carte"><h3>Clairance de la créatinine (Cockcroft-Gault)</h3><div class="cd-grille">'
      + '<label class="cd-champ">Âge<input class="cd-in" data-k="age" inputmode="numeric" value="' + (age != null ? age : '') + '"></label>'
      + inpn('poids', 'Poids (kg)', 'ex. 78')
      + inpn('creat', 'Créatinine (µmol/L)', 'ex. 95')
      + '<label class="cd-champ">Sexe<select class="cd-in" data-k="sexe"><option value="M"' + (sx === 'M' ? ' selected' : '') + '>Homme</option><option value="F"' + (sx === 'F' ? ' selected' : '') + '>Femme</option></select></label>'
      + '</div><button class="cd-btn" id="cdCalcCl" style="margin-top:12px">Calculer</button><div id="cdClRes"></div></div>';
    $('cdCalcCl').onclick = function () {
      var g = function (k) { var e = c.querySelector('[data-k="' + k + '"]'); return e ? e.value : ''; };
      var cl = cockcroft(g('poids'), g('age'), g('creat'), g('sexe'));
      if (cl == null) { $('cdClRes').innerHTML = '<div class="cd-res orange">Renseignez poids, âge et créatinine.</div>'; return; }
      // 1.5.19 : contrôle d'unité (créatinine en mg/L ou mg/dL prise pour des µmol/L → clairance énorme)
      var cr = num(g('creat')), po = num(g('poids')), ag = num(g('age'));
      var errU = controleCockcroft(po, ag, cr);
      if (errU) { $('cdClRes').innerHTML = '<div class="cd-res">' + errU + '</div>'; return; }
      var cls = cl >= 50 ? 'vert' : (cl >= 30 ? 'orange' : '');
      var note = cl >= 50 ? 'Fonction rénale conservée.' : (cl >= 30 ? 'Insuffisance rénale modérée : adapter la dose des AOD.' : (cl >= 15 ? 'Insuffisance rénale sévère : AOD à éviter ou forte prudence, avis spécialisé.' : 'Clairance < 15 : AOD contre-indiqués.'));
      $('cdClRes').innerHTML = '<div class="cd-res ' + cls + '"><b>Clairance ≈ ' + fr(cl, 0) + ' mL/min</b><br>' + note + '<br><span style="font-size:12px;opacity:.8">Créatinine attendue en µmol/L. Pour le dosage des AOD, suivre le RCP du produit.</span></div>';
    };
  }
  function vueNyha(c) {
    c.innerHTML = '<div class="cd-carte"><h3>Classe NYHA — insuffisance cardiaque</h3>'
      + '<div style="font-size:13.5px;line-height:1.9;color:#334155">'
      + '<b>I</b> — Aucune limitation : activité ordinaire sans gêne.<br>'
      + '<b>II</b> — Limitation légère : gêne à l\'effort ordinaire (dyspnée, fatigue, palpitations).<br>'
      + '<b>III</b> — Limitation marquée : gêne au moindre effort, confortable au repos.<br>'
      + '<b>IV</b> — Symptômes au repos, aggravés au moindre effort.'
      + '</div><div class="cd-aide">Classification fonctionnelle, à réévaluer à chaque consultation.</div></div>';
  }

  // ═════════════ Dossier cardiologique (bouton dans la fiche) ═════════════
  function champsDossierHtml() {
    return '<div class="cd-carte"><h3>Facteurs de risque cardiovasculaire</h3><div class="cd-grille">'
      + chk2('cd', 'fdr_tabac', 'Tabac') + chk2('cd', 'fdr_hta', 'HTA') + chk2('cd', 'fdr_diab', 'Diabète') + chk2('cd', 'fdr_chol', 'Dyslipidémie') + chk2('cd', 'fdr_hered', 'Hérédité coronarienne') + chk2('cd', 'fdr_obesite', 'Obésité / sédentarité')
      + '</div></div>'
      + '<div class="cd-carte"><h3>Suivi tensionnel</h3><div class="cd-grille">'
      + inp2('cd', 'pa_cab', 'PA cabinet (mmHg)', 'ex. 145/92') + inp2('cd', 'pa_mapa', 'MAPA / automesure (mmHg)', '') + inp2('cd', 'ttt_hta', 'Traitement antihypertenseur', '')
      + '</div></div>'
      + '<div class="cd-carte"><h3>Insuffisance cardiaque</h3><div class="cd-grille">'
      + '<label class="cd-champ">Classe NYHA<select class="cd-in" data-cd="nyha"><option value=""></option><option>I</option><option>II</option><option>III</option><option>IV</option></select></label>'
      + inp2('cd', 'fevg', 'FEVG (%)', 'ex. 45') + inp2('cd', 'ic_etio', 'Étiologie', '')
      + '</div></div>'
      + '<div class="cd-carte"><h3>Fibrillation atriale / rythme</h3><div class="cd-grille">'
      + chk2('cd', 'fa', 'Fibrillation atriale') + inp2('cd', 'fa_anticoag', 'Anticoagulant', 'AVK / AOD') + inp2('cd', 'fc', 'Fréquence cardiaque (bpm)', '')
      + '</div></div>'
      + '<div class="cd-carte"><h3>Coronaropathie</h3><div class="cd-grille">'
      + chk2('cd', 'coro', 'Antécédent coronarien / IDM') + inp2('cd', 'coro_geste', 'Geste (angioplastie, pontage…)', '') + inp2('cd', 'coro_date', 'Date', '')
      + '</div></div>'
      + '<div class="cd-aide" id="cdEtat">Enregistré automatiquement dans le dossier du patient.</div>';
  }
  function chk2(attr, k, lib) { return '<label class="cd-champ chk"><input type="checkbox" class="cd-in" data-' + attr + '="' + k + '" style="width:auto;flex:0 0 auto"> ' + lib + '</label>'; }
  function inp2(attr, k, lib, ph) { return '<label class="cd-champ">' + lib + '<input class="cd-in" data-' + attr + '="' + k + '" placeholder="' + esc(ph || '') + '"></label>'; }

  // ═════════════ Suivi longitudinal ═════════════
  // Courbe SVG autonome (sans librairie) — PAS/PAD avec seuils HTA, ou une série simple
  function courbePA(pts) {
    var ok = pts.filter(function (p) { return p.pas != null || p.pad != null; }).map(function (p) { var t = paMmHg(p.pas, p.pad); return { date: p.date, pas: t.s, pad: t.d }; });
    if (ok.length < 2) return '<div class="cd-aide">Ajoutez au moins deux mesures datées de pression artérielle pour afficher la courbe.</div>';
    var W = 620, Hh = 190, P = 34, vals = [];
    ok.forEach(function (p) { if (p.pas != null) vals.push(p.pas); if (p.pad != null) vals.push(p.pad); });
    var mn = Math.min(60, Math.min.apply(null, vals)) - 5, mx = Math.max(160, Math.max.apply(null, vals)) + 5;
    var x = function (i) { return P + i * (W - 2 * P) / (ok.length - 1); }, y = function (v) { return Hh - P - (v - mn) / (mx - mn) * (Hh - 2 * P); };
    var ligne = function (cle, col) { var pp = ok.map(function (p, i) { return p[cle] != null ? x(i) + ',' + y(p[cle]) : null; }).filter(Boolean); return '<polyline fill="none" stroke="' + col + '" stroke-width="2.5" points="' + pp.join(' ') + '"/>'; };
    var seuil = function (v, txt, col) { return '<line x1="' + P + '" y1="' + y(v) + '" x2="' + (W - P) + '" y2="' + y(v) + '" stroke="' + col + '" stroke-dasharray="4 4"/><text x="' + (W - P) + '" y="' + (y(v) - 3) + '" font-size="9" text-anchor="end" fill="' + col + '">' + txt + '</text>'; };
    return '<svg viewBox="0 0 ' + W + ' ' + Hh + '" style="width:100%;max-width:640px;background:#fff;border:1px solid #e2e8f0;border-radius:10px">'
      + seuil(140, '140 (PAS)', '#b91c1c') + seuil(90, '90 (PAD)', '#ea580c')
      + ligne('pas', '#b91c1c') + ligne('pad', '#2563eb')
      + ok.map(function (p, i) { return (p.pas != null ? '<circle cx="' + x(i) + '" cy="' + y(p.pas) + '" r="3.5" fill="#b91c1c"/>' : '') + (p.pad != null ? '<circle cx="' + x(i) + '" cy="' + y(p.pad) + '" r="3.5" fill="#2563eb"/>' : '') + '<text x="' + x(i) + '" y="' + (Hh - 8) + '" font-size="8.5" text-anchor="middle" fill="#64748b">' + esc(dateCourte(p.date)) + '</text>'; }).join('')
      + '<text x="' + P + '" y="14" font-size="10" fill="#b91c1c">● PAS</text><text x="' + (P + 42) + '" y="14" font-size="10" fill="#2563eb">● PAD</text></svg>';
  }
  function courbeSimple(pts, cle, col, unite, titre) {
    var ok = pts.filter(function (p) { return p[cle] != null; });
    if (ok.length < 2) return '';
    var W = 620, Hh = 150, P = 34, vals = ok.map(function (p) { return p[cle]; });
    var mn = Math.min.apply(null, vals), mx = Math.max.apply(null, vals); if (mn === mx) { mn -= 1; mx += 1; } var marge = (mx - mn) * 0.1; mn -= marge; mx += marge;
    var x = function (i) { return P + i * (W - 2 * P) / (ok.length - 1); }, y = function (v) { return Hh - P - (v - mn) / (mx - mn) * (Hh - 2 * P); };
    var pp = ok.map(function (p, i) { return x(i) + ',' + y(p[cle]); });
    return '<div style="margin-top:14px"><div style="font-size:12.5px;font-weight:700;color:' + col + ';margin-bottom:4px">' + esc(titre) + '</div>'
      + '<svg viewBox="0 0 ' + W + ' ' + Hh + '" style="width:100%;max-width:640px;background:#fff;border:1px solid #e2e8f0;border-radius:10px">'
      + '<polyline fill="none" stroke="' + col + '" stroke-width="2.5" points="' + pp.join(' ') + '"/>'
      + ok.map(function (p, i) { return '<circle cx="' + x(i) + '" cy="' + y(p[cle]) + '" r="3.5" fill="' + col + '"/><text x="' + x(i) + '" y="' + y(p[cle]) + '" dy="-7" font-size="8.5" text-anchor="middle" fill="#475569">' + esc(fr(p[cle], 0)) + '</text><text x="' + x(i) + '" y="' + (Hh - 8) + '" font-size="8.5" text-anchor="middle" fill="#64748b">' + esc(dateCourte(p.date)) + '</text>'; }).join('')
      + '</svg></div>';
  }
  function dateCourte(iso) { if (!iso) return ''; var p = String(iso).slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] : iso; }
  function aujourdhui() { var d = new Date(); var p = function (n) { return (n < 10 ? '0' : '') + n; }; return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }

  // La modification n'est gardée à l'écran que si la base l'a acceptée
  async function changer(c, F, f, message) {
    var avant = F.mesures.slice(); f();
    try { await BASE.sauver(F); toast(message); } catch (e) { F.mesures = avant; toast('Non enregistré : ' + e.message, 'error'); }
    if ($('cardioCorps') === c) vueSuivi(c, F);
  }
  function vueSuivi(c, F) {
    var L = F.mesures;
    c.innerHTML = '<div class="cd-carte"><h3>Nouvelle mesure</h3><div class="cd-grille">'
      + '<label class="cd-champ">Date<input class="cd-in" type="date" data-k="date" value="' + aujourdhui() + '"></label>'
      + inpn('pas', 'PAS (mmHg)', 'ex. 142') + inpn('pad', 'PAD (mmHg)', 'ex. 88') + inpn('fc', 'FC (bpm)', 'ex. 72') + inpn('fevg', 'FEVG (%)', 'ex. 55') + inpn('poids', 'Poids (kg)', '')
      + '</div><button class="cd-btn" id="cdAddMesure" style="margin-top:12px">Ajouter la mesure</button></div>'
      + '<div class="cd-carte"><h3>Évolution de la pression artérielle</h3>' + courbePA(L)
      + courbeSimple(L, 'fc', '#7c3aed', 'bpm', 'Fréquence cardiaque') + courbeSimple(L, 'fevg', '#0d9488', '%', 'FEVG') + courbeSimple(L, 'poids', '#64748b', 'kg', 'Poids') + '</div>'
      + '<div class="cd-carte"><h3>Historique (' + L.length + ')</h3>'
      + (L.length ? '<table style="width:100%;border-collapse:collapse;font-size:13px"><tr style="color:#64748b;font-size:11.5px;text-align:left"><th style="padding:5px">Date</th><th>PA</th><th>FC</th><th>FEVG</th><th>Poids</th><th></th></tr>'
        + L.map(function (m, i) { return '<tr style="border-top:1px solid #f1f5f9"><td style="padding:5px">' + esc(dFrLong(m.date)) + '</td><td>' + (m.pas != null ? esc(m.pas) + '/' + esc(m.pad != null ? m.pad : '?') : '—') + '</td><td>' + (m.fc != null ? esc(m.fc) : '—') + '</td><td>' + (m.fevg != null ? esc(m.fevg) + '%' : '—') + '</td><td>' + (m.poids != null ? esc(m.poids) : '—') + '</td><td><button class="cd-del" data-i="' + i + '" style="border:0;background:#fdecea;color:#b91c1c;border-radius:6px;padding:3px 8px;cursor:pointer;font:inherit;font-size:12px">✕</button></td></tr>'; }).join('')
        + '</table>' : '<div class="cd-aide">Aucune mesure enregistrée.</div>')
      + '<div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap"><button class="cd-btn" id="cdExport" style="background:#eef2f7;color:#334155">⬇ Exporter</button><button class="cd-btn" id="cdImport" style="background:#eef2f7;color:#334155">⬆ Importer</button><input type="file" id="cdImportFile" accept="application/json" style="display:none"></div>'
      + '<div class="cd-aide">Enregistré dans la base chiffrée de Cabinet et compris dans les sauvegardes.</div></div>';
    $('cdAddMesure').onclick = function () {
      var g = function (k) { var e = c.querySelector('[data-k="' + k + '"]'); return e ? e.value : ''; };
      var pa = paMmHg(g('pas'), g('pad')), m = { date: g('date') || aujourdhui(), pas: pa.s, pad: pa.d, fc: num(g('fc')), fevg: num(g('fevg')), poids: num(g('poids')) };
      if (m.pas == null && m.pad == null && m.fc == null && m.fevg == null && m.poids == null) { toast('Renseignez au moins une valeur.', 'warning'); return; }
      changer(c, F, function () { F.mesures.push(m); BASE.trier(F.mesures); }, 'Mesure ajoutée.');
    };
    c.querySelectorAll('.cd-del').forEach(function (b) { b.onclick = function () { if (confirm('Supprimer cette mesure ?')) changer(c, F, function () { F.mesures.splice(+b.dataset.i, 1); }, 'Mesure supprimée.'); }; });
    $('cdExport').onclick = function () {
      try { var blob = new Blob([JSON.stringify({ type: 'cabinet-cardio-suivi', patient: F.patient_id, mesures: F.mesures }, null, 2)], { type: 'application/json' });
        var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'suivi-cardio-' + F.patient_id + '.json'; a.click(); } catch (e) { toast('Export impossible.', 'error'); }
    };
    $('cdImport').onclick = function () { $('cdImportFile').click(); };
    $('cdImportFile').onchange = function (ev) {
      var f = ev.target.files[0]; if (!f) return; var rd = new FileReader();
      rd.onload = function () { try { var d = JSON.parse(rd.result); var arr = Array.isArray(d) ? d : d.mesures; if (!Array.isArray(arr)) throw 0; changer(c, F, function () { BASE.fusionner(F.mesures, arr); }, 'Suivi importé.'); } catch (e) { toast('Fichier invalide.', 'error'); } };
      rd.readAsText(f);
    };
  }
  function dFrLong(iso) { if (!iso) return ''; var p = String(iso).slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : iso; }

  async function ouvrirDossier(onglet) {
    injecterCss(); fermer();
    var p = patientCourant(); if (!p || p.id == null) { toast('Ouvrez d\'abord la fiche d\'un patient.', 'warning'); return; }
    var o = overlay('🫀 Dossier cardiologique', esc(p.name) + (agePatient(p) != null ? ' — ' + agePatient(p) + ' ans' : ''), [['dossier', 'Dossier'], ['suivi', 'Suivi et courbes']], onglet || 'dossier');
    var etat = { onglet: onglet || 'dossier' }, F = null, c = $('cardioCorps');
    c.innerHTML = '<div class="cd-aide">Chargement…</div>';
    onglets(o, function (k) { etat.onglet = k; if (F) rendre(); });
    try { F = await BASE.lire(p.id); if (!Object.keys(F.dossier).length) F.dossier = ancienDossier(p); }
    catch (e) { c.innerHTML = '<div class="cd-res">Dossier non chargé : ' + esc(e.message) + '</div>'; return; }
    function rendre() {
      if (etat.onglet === 'suivi') { vueSuivi(c, F); return; }
      c.innerHTML = '<div id="cardioPanel">' + champsDossierHtml() + '</div>';
      var zone = $('cardioPanel'), t = null; ecrireDossier(zone, F.dossier);
      var garder = function () {
        clearTimeout(t); F.dossier = lireDossier(zone); var e = $('cdEtat'); if (e) e.textContent = 'Enregistrement…';
        BASE.sauver(F).then(function () { if (e) e.textContent = '✓ Enregistré dans le dossier du patient.'; }, function (x) { if (e) e.textContent = '⚠️ Non enregistré : ' + x.message; toast('Dossier cardiologique non enregistré : ' + x.message, 'error'); });
      };
      zone.addEventListener('change', garder);
      zone.addEventListener('input', function () { F.dossier = lireDossier(zone); clearTimeout(t); t = setTimeout(garder, 700); });
    }
    if (o.isConnected) rendre();
  }

  // ═════════════ Fiches d'éducation cardiologiques (fr + ar) ═════════════
  var FICHES_CARDIO = {
    cardio_hta: {
      pathologie: 'cardio', icon: '🩸', color: '#b91c1c', title_fr: 'Vivre avec l\'hypertension', title_ar: 'التعايش مع ارتفاع الضغط',
      intro_fr: 'L\'hypertension fatigue le cœur et les artères sans faire mal. Bien la contrôler protège le cœur, le cerveau et les reins.',
      intro_ar: 'ارتفاع الضغط يتعب القلب والشرايين بلا وجيعة. كي تتحكم فيه مليح، تحمي قلبك ومخك وكلاويك.',
      sections: [
        { title_ar: '🧂 الماكلة', items_ar: ['نقّص في الملح برشة (ما تزيدش ملح في الصحن، تجنب المعلبات والشطيطة)', 'كل خضرة وفواكه بكثرة', 'نقّص في الدهون والمقلي', 'تجنب المشروبات المحلّاة'] },
        { title_ar: '🏃 الحياة اليومية', items_ar: ['تحرّك كل نهار: مشي 30 دقيقة', 'نقّص الوزن كان زايد', 'بطّل التدخين', 'نقّص القهوة والمنبّهات', 'نقّص التوتر وارتاح مليح'] },
        { title_ar: '💊 الدواء', items_ar: ['خذ دواءك كل يوم في نفس الوقت حتى كان الضغط ولّى عادي', 'ما تبطّلش الدواء وحدك', 'قيس ضغطك في الدار وسجّل الأرقام'] },
        { title_ar: '⚠️ شوف الطبيب فيسع كان', items_ar: ['وجيعة راس قوية، دوخة، ضبابية في النظر', 'وجيعة صدر ولا ضيق نفس', 'ضغط فوق 18 بصفة متكررة'] },
      ],
    },
    cardio_ic: {
      pathologie: 'cardio', icon: '💓', color: '#b91c1c', title_fr: 'L\'insuffisance cardiaque', title_ar: 'قصور القلب',
      intro_fr: 'Le cœur pompe moins bien : l\'eau et le sel s\'accumulent. Surveiller son poids et bien suivre son traitement évite l\'hospitalisation.',
      intro_ar: 'القلب ما يضخّش مليح: الماء والملح يتجمّعوا. كي تراقب وزنك وتتبع دواءك، تتجنب المستشفى.',
      sections: [
        { title_ar: '⚖️ راقب وزنك', items_ar: ['اوزن روحك كل صباح في نفس الوقت وسجّل', 'كان زدت 2 كيلو في 3 أيام، كلّم طبيبك: علامة على تجمّع الماء'] },
        { title_ar: '🧂 الملح والماء', items_ar: ['نقّص الملح برشة', 'ما تزيدش تشرب ماء بكثرة كان قاللك الطبيب', 'تجنب المعلبات والماكلة الجاهزة'] },
        { title_ar: '💊 الدواء', items_ar: ['خذ أدويتك كل يوم بالترتيب', 'ما تبطّلش مدرّ البول وحدك', 'كان نسيت جرعة، ما تاخذش جرعتين'] },
        { title_ar: '⚠️ شوف الطبيب كان', items_ar: ['ضيق نفس زايد ولا كي ترقد', 'نفخة في الساقين ولا البطن', 'تعب كبير ولا خفقان', 'زيادة سريعة في الوزن'] },
      ],
    },
    cardio_anticoag: {
      pathologie: 'cardio', icon: '💊', color: '#9a3412', title_fr: 'Les anticoagulants', title_ar: 'أدوية تمييع الدم',
      intro_fr: 'Les anticoagulants empêchent les caillots mais augmentent le risque de saignement. Quelques règles les rendent sûrs.',
      intro_ar: 'أدوية تمييع الدم تمنع الخثرات آما تزيد خطر النزيف. شوية قواعد تخليهم آمنين.',
      sections: [
        { title_ar: '✅ باش تاخذهم مليح', items_ar: ['خذ الدواء كل يوم في نفس الوقت', 'ما تبطّلش وحدك حتى كان حسّيت روحك باهي', 'كان على AVK: اعمل تحليل INR بانتظام', 'قل للطبيب وطبيب الأسنان بلّي تاخذ مميّع'] },
        { title_ar: '🩸 انتبه للنزيف', items_ar: ['نزيف من اللثة ولا الأنف يتكرر', 'بول أحمر ولا براز أسود', 'كدمات برشة بلا سبب', 'كان وقع حادث ولا ضربة على الراس، امشي للمستعجل'] },
        { title_ar: '⚠️ تجنب', items_ar: ['الأسبيرين ومضادات الالتهاب (AINS) كان ما وصفهمش الطبيب', 'الرياضات العنيفة اللي فيها خطر الضرب', 'كثرة تبديل الماكلة الخضراء كان على AVK'] },
      ],
    },
    cardio_fa: {
      pathologie: 'cardio', icon: '🫀', color: '#b91c1c', title_fr: 'La fibrillation atriale', title_ar: 'الرجفان الأذيني (خفقان القلب)',
      intro_fr: 'Le cœur bat de façon irrégulière. Le risque principal est l\'AVC, bien prévenu par l\'anticoagulant.',
      intro_ar: 'القلب يخفق بصفة غير منتظمة. الخطر الأكبر هو الجلطة في المخ، ونتجنّبوها بمميّع الدم.',
      sections: [
        { title_ar: 'ℹ️ أعراض', items_ar: ['خفقان ولا إحساس بضربات غير منتظمة', 'تعب، ضيق نفس، دوخة', 'ساعات بلا أعراض، يتلقى في الفحص'] },
        { title_ar: '💊 العلاج', items_ar: ['مميّع الدم مهم باش يتجنّب الجلطة', 'دواء باش يهدّي نسق القلب', 'خذ أدويتك بانتظام وما تبطّلهمش وحدك'] },
        { title_ar: '⚠️ شوف الطبيب كان', items_ar: ['وجيعة صدر ولا ضيق نفس قوي', 'ضعف ولا تنميل في جهة من الجسم، صعوبة في الكلام (علامات جلطة — مستعجل)', 'دوخة قوية ولا إغماء'] },
      ],
    },
    cardio_postidm: {
      pathologie: 'cardio', icon: '❤️‍🩹', color: '#991b1b', title_fr: 'Après un infarctus', title_ar: 'بعد الجلطة القلبية',
      intro_fr: 'Après un infarctus, le traitement et un mode de vie sain évitent la récidive et aident le cœur à récupérer.',
      intro_ar: 'بعد الجلطة القلبية، الدواء والحياة الصحية يتجنّبوا العودة ويعاونوا القلب يتعافى.',
      sections: [
        { title_ar: '💊 الدواء ضروري', items_ar: ['ما تبطّلش الأدوية وحدك، خاصة مضادات التخثر', 'الستاتين (دواء الكوليسترول) حتى كان الكوليسترول عادي', 'خذ كل شيء بالترتيب اللي قاللك عليه الطبيب'] },
        { title_ar: '🏃 نمط الحياة', items_ar: ['بطّل التدخين تماماً', 'ماكلة قليلة الدهون والملح، كثيرة الخضرة', 'نشاط بدني تدريجي حسب نصيحة الطبيب (إعادة تأهيل قلبي)', 'تحكّم في السكري والضغط والوزن'] },
        { title_ar: '⚠️ مستعجل كان', items_ar: ['وجيعة صدر تعاود (ضغط، ثقل، تمتد للذراع ولا الفك)', 'ضيق نفس مفاجئ، عرق بارد', 'نادِ النجدة فيسع — ما تستناش'] },
      ],
    },
    cardio_chol: {
      pathologie: 'cardio', icon: '🧈', color: '#ca8a04', title_fr: 'Le cholestérol', title_ar: 'الكوليسترول',
      intro_fr: 'Trop de « mauvais » cholestérol (LDL) bouche les artères. L\'alimentation et parfois un traitement le font baisser.',
      intro_ar: 'الكوليسترول الخايب (LDL) كي يزيد يسدّ الشرايين. الماكلة وساعات الدواء ينقّصوه.',
      sections: [
        { title_ar: '🥗 الماكلة', items_ar: ['نقّص الدهون الحيوانية: زبدة، شحم، لحم دسم، جبن دسم', 'استعمل زيت الزيتون', 'كل حوت 2 مرات في الجمعة', 'زيد خضرة، فواكه، بقول، حبوب كاملة', 'نقّص الحلويات والمقلي'] },
        { title_ar: '🏃 الحركة', items_ar: ['مشي ولا رياضة خفيفة 30 دقيقة في اليوم', 'نقّص الوزن كان زايد', 'بطّل التدخين'] },
        { title_ar: '💊 الدواء', items_ar: ['كان وصفلك الطبيب ستاتين، خذه بانتظام في الليل عادة', 'ما تبطّلش وحدك', 'اعمل التحاليل اللي طلبهم الطبيب'] },
      ],
    },
  };
  function appliquerFiches() { try { if (typeof EDUC_FICHES === 'object' && EDUC_FICHES) { Object.keys(FICHES_CARDIO).forEach(function (k) { EDUC_FICHES[k] = FICHES_CARDIO[k]; }); return true; } } catch (e) {} return false; }
  if (typeof window.ouvrirFichesEducation === 'function') {
    var educAvant = window.ouvrirFichesEducation;
    window.ouvrirFichesEducation = function () {
      if (!appliquerFiches()) return educAvant.apply(this, arguments);
      var sauve = {};
      try { Object.keys(EDUC_FICHES).forEach(function (k) { if (!FICHES_CARDIO[k]) { sauve[k] = EDUC_FICHES[k]; delete EDUC_FICHES[k]; } }); } catch (e) {}
      try { return educAvant.apply(this, arguments); }
      finally { try { Object.keys(sauve).forEach(function (k) { EDUC_FICHES[k] = sauve[k]; }); } catch (e) {} }
    };
  }

  // ═════════════ Bouton « Dossier cardio » dans la fiche + branchement consultation ═════════════
  function ajouterBouton() {
    var ord = document.querySelector('button[onclick="ouvrirOrdonnanceConsult()"]');
    if (!ord || $('btnDossierCardio')) return !!ord;
    var b = document.createElement('button'); b.id = 'btnDossierCardio'; b.className = 'btn-primary'; b.type = 'button';
    b.style.cssText = 'background:linear-gradient(135deg,#b91c1c,#ef4444);box-shadow:0 3px 10px rgba(185,28,28,.3)';
    b.innerHTML = '🫀 Dossier cardio'; b.onclick = function () { ouvrirDossier(); };
    ord.parentNode.insertBefore(b, ord); return true;
  }
  function appliquer() { masquerOnglets(); ajouterBouton(); }
  if (!masquerOnglets()) { var essais = 0, it = setInterval(function () { if (masquerOnglets() || ++essais > 40) clearInterval(it); }, 400); }
  ajouterBouton();
  if (!$('btnDossierCardio')) { var e2 = 0, it2 = setInterval(function () { if (ajouterBouton() || ++e2 > 40) clearInterval(it2); }, 500); }
  if (typeof window.ouvrirConsultation === 'function') {
    var ouvrirAvant = window.ouvrirConsultation;
    window.ouvrirConsultation = function () { var r = ouvrirAvant.apply(this, arguments); try { appliquer(); } catch (e) { console.error(e); } return r; };
  }
  if (typeof window.chargerConsultation === 'function') {
    var chargerAvant = window.chargerConsultation;
    window.chargerConsultation = function () { var r = chargerAvant.apply(this, arguments); try { appliquer(); } catch (e) { console.error(e); } return r; };
  }
  // Échap ferme seulement ce dossier, pas la consultation en dessous
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && $('cardioOverlay')) { e.preventDefault(); e.stopImmediatePropagation(); fermer(); } }, true);

  window.ouvrirDossierCardio = ouvrirDossier;
  window.ouvrirScoresCardio = ouvrirScores;
  window.__cardio = { cha2ds2vasc: cha2ds2vasc, hasbled: hasbled, classePA: classePA, cockcroft: cockcroft, controleCockcroft: controleCockcroft };
})();
