/* ═══════════════════════════════════════════════════════════════════
 *  Cabinet de pédiatrie
 *  • Examen clinique réduit à un examen pédiatrique dédié (onglet unique qui remplace les onglets
 *    adultes) : croissance (poids, taille, périmètre crânien, IMC avec interprétation), constantes
 *    (FC, FR, SpO2, température), développement psychomoteur par âge, examen par appareil adapté à
 *    l'enfant, statut vaccinal. Les boutons « Photo bilan » et « Photo compte rendu radio » restent.
 *  • Dossier pédiatrique (stocké dans la consultation, sans table SQL dédiée) : naissance et
 *    antécédents périnataux, suivi de croissance, étapes du développement, vaccinations.
 *  • Scores et calculettes : posologie au poids (mg/kg → mg et mL), surface corporelle de l'enfant
 *    (Mosteller), besoins hydriques (règle 4-2-1 et Holliday-Segar), degré de déshydratation,
 *    score de Westley (laryngite), interprétation rapide poids/taille.
 *  • Fiches d'éducation pédiatriques (français + arabe tunisien) : fièvre, bronchiolite,
 *    diversification alimentaire, allaitement, gastro-entérite / SRO, vaccination.
 *  Chargé si la spécialité du profil est la pédiatrie.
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
  function ageMois(p) {
    if (!p) return null;
    var d = p.dob || p.naissance || p.dateNaissance;
    if (d) { var n = new Date(d); if (!isNaN(n)) { var a = new Date(); var m = (a.getFullYear() - n.getFullYear()) * 12 + (a.getMonth() - n.getMonth()); if (a.getDate() < n.getDate()) m--; if (m >= 0 && m < 1300) return m; } }
    var an = num(p.age); return an != null ? an * 12 : null;
  }

  // ═════════════ Calculs pédiatriques ═════════════
  // Surface corporelle (Mosteller) = √(taille cm × poids kg / 3600)
  function bsaMosteller(tcm, pkg) { var t = num(tcm), p = num(pkg); return t && p ? Math.sqrt(t * p / 3600) : null; }
  // IMC
  function imc(pkg, tcm) { var p = num(pkg), t = num(tcm); return p && t ? p / Math.pow(t / 100, 2) : null; }
  // Posologie au poids : dose mg/kg/prise, nb prises, poids ; + concentration pour le volume
  function posoPoids(mgkg, poids, prises, concMg, concMl) {
    var d = num(mgkg), p = num(poids), n = num(prises) || 1; if (d == null || p == null) return null;
    var parPrise = d * p; var parJour = parPrise * n;
    var vol = null; var cm = num(concMg), cv = num(concMl);
    if (cm && cv) vol = parPrise * cv / cm;
    return { parPrise: parPrise, parJour: parJour, volPrise: vol };
  }
  // Besoins hydriques d'entretien — Holliday-Segar (mL/jour) et règle 4-2-1 (mL/h)
  function besoinsHydriques(poids) {
    var p = num(poids); if (p == null || p <= 0) return null;
    var jour, heure;
    if (p <= 10) { jour = 100 * p; heure = 4 * p; }
    else if (p <= 20) { jour = 1000 + 50 * (p - 10); heure = 40 + 2 * (p - 10); }
    else { jour = 1500 + 20 * (p - 20); heure = 60 + 1 * (p - 20); }
    return { jour: jour, heure: heure };
  }
  // Score de Westley (laryngite aiguë)
  function westley(o) {
    var s = 0;
    s += num(o.conscience) || 0;   // normal 0 / désorienté 5
    s += num(o.cyanose) || 0;      // non 0 / à l'agitation 4 / au repos 5
    s += num(o.stridor) || 0;      // non 0 / à l'agitation 1 / au repos 2
    s += num(o.tirage) || 0;       // non 0 / léger 1 / modéré 2 / sévère 3
    s += num(o.entreeAir) || 0;    // normale 0 / diminuée 1 / très diminuée 2
    return s;
  }

  // ═════════════ Examen pédiatrique (onglet dédié dans la consultation) ═════════════
  function panneauHtml() {
    return '<div class="ped-grid">'
      + '<div class="ped-col"><div class="ped-col-t">Croissance</div>'
      + champ('Poids (kg)', inp('croissance.poids', 'ex. 12,4')) + champ('Taille (cm)', inp('croissance.taille', 'ex. 86'))
      + champ('Périmètre crânien (cm)', inp('croissance.pc', 'ex. 48')) + champ('IMC', inp('croissance.imc', 'calculé'))
      + '<div class="ped-interp" id="pedCroissanceInterp"></div></div>'
      + '<div class="ped-col"><div class="ped-col-t">Constantes</div>'
      + champ('Température (°C)', inp('const.temp', 'ex. 38,2')) + champ('FC (bpm)', inp('const.fc', ''))
      + champ('FR (/min)', inp('const.fr', '')) + champ('SpO₂ (%)', inp('const.spo2', ''))
      + '</div>'
      + '<div class="ped-col ped-col-wide"><div class="ped-col-t">Développement psychomoteur</div>'
      + champL('Posture / motricité', txt('dev.motricite', 'tient sa tête, s\'assoit, marche…')) + champL('Langage', txt('dev.langage', ''))
      + champL('Social / fin', txt('dev.social', 'sourire, préhension, interaction…')) + '</div>'
      + '<div class="ped-col ped-col-wide"><div class="ped-col-t">Examen par appareil</div>'
      + champL('Général / cutané', txt('ex.general', 'état général, hydratation, téguments, fontanelle…'))
      + champL('Cardio-pulmonaire', txt('ex.cardioresp', 'auscultation, souffle, signes de lutte…'))
      + champL('Abdomen / ORL', txt('ex.abdoorl', 'abdomen, tympans, gorge…'))
      + champL('Neurologique', txt('ex.neuro', 'tonus, réflexes, contact…')) + '</div>'
      + '<div class="ped-col ped-col-wide"><div class="ped-col-t">Vaccination</div>'
      + champL('Statut vaccinal', txt('vaccin.statut', 'à jour selon le calendrier tunisien ? vaccins faits / à faire…')) + '</div>'
      + '</div>';
  }
  function champ(lib, html) { return '<label class="ped-f"><span>' + lib + '</span>' + html + '</label>'; }
  function champL(lib, html) { return '<label class="ped-f ped-f-wide"><span>' + lib + '</span>' + html + '</label>'; }
  function inp(k, ph) { return '<input class="ped-in" data-pf="' + k + '" placeholder="' + esc(ph || '') + '">'; }
  function txt(k, ph) { return '<textarea class="ped-in" rows="2" data-pf="' + k + '" placeholder="' + esc(ph || '') + '"></textarea>'; }
  function styleExam() {
    if ($('pedExamCss')) return;
    var css = '#epanel-pedia .ped-grid{display:grid;grid-template-columns:1fr 1fr;gap:14px}'
      + '#epanel-pedia .ped-col{border:1px solid #e2e8f0;border-radius:12px;padding:12px;background:#fff}'
      + '#epanel-pedia .ped-col-wide{grid-column:1/-1}'
      + '#epanel-pedia .ped-col-t{font-weight:700;color:#7c3aed;font-size:13px;margin-bottom:10px;text-transform:uppercase;letter-spacing:.5px}'
      + '#epanel-pedia .ped-f{display:flex;flex-direction:column;gap:3px;font-size:11.5px;font-weight:600;color:#475569;margin-bottom:8px}'
      + '#epanel-pedia .ped-in{padding:7px 9px;border:1px solid #cbd5e1;border-radius:8px;font:inherit;font-size:13.5px;color:#0f172a;font-weight:400}'
      + '#epanel-pedia textarea.ped-in{resize:vertical;line-height:1.4}'
      + '#epanel-pedia .ped-interp{font-size:12.5px;margin-top:4px;color:#166534}'
      + '@media(max-width:800px){#epanel-pedia .ped-grid{grid-template-columns:1fr}}';
    var st = document.createElement('style'); st.id = 'pedExamCss'; st.textContent = css; document.head.appendChild(st);
  }
  function installerExamen() {
    var tabs = $('examSysTabs'); if (!tabs) return false;
    tabs.querySelectorAll('.exam-sys-tab').forEach(function (b) { if (b.id !== 'etab-pedia') b.style.display = 'none'; });
    document.querySelectorAll('.exam-sys-panel').forEach(function (p) { if (p.id !== 'epanel-pedia') p.classList.remove('active'); });
    if (!$('etab-pedia')) {
      var b = document.createElement('button');
      b.className = 'exam-sys-tab active'; b.id = 'etab-pedia'; b.type = 'button';
      b.textContent = '👶 Examen pédiatrique';
      b.onclick = function () { try { switchExamSys('pedia', b); } catch (e) {} };
      tabs.insertBefore(b, tabs.firstChild);
    }
    if (!$('epanel-pedia')) {
      styleExam();
      var panneau = document.createElement('div');
      panneau.className = 'exam-sys-panel active'; panneau.id = 'epanel-pedia';
      panneau.innerHTML = panneauHtml();
      var ref = document.querySelector('.exam-sys-panel'); if (ref && ref.parentNode) ref.parentNode.appendChild(panneau);
      brancherInterp();
    }
    try { switchExamSys('pedia', $('etab-pedia')); } catch (e) {}
    return true;
  }
  function brancherInterp() {
    var panel = $('epanel-pedia'); if (!panel) return;
    function maj() {
      var p = panel.querySelector('[data-pf="croissance.poids"]'), t = panel.querySelector('[data-pf="croissance.taille"]'), imcI = panel.querySelector('[data-pf="croissance.imc"]');
      var v = imc(p && p.value, t && t.value);
      if (imcI && v != null) imcI.value = fr(v, 1);
      var box = $('pedCroissanceInterp');
      if (box) box.textContent = v != null ? ('IMC ≈ ' + fr(v, 1) + ' kg/m² — à reporter sur la courbe adaptée à l\'âge et au sexe.') : '';
    }
    panel.addEventListener('input', function (e) { if (e.target && /croissance\.(poids|taille)/.test(e.target.dataset.pf || '')) maj(); });
  }
  function lireExamen() {
    var o = {};
    document.querySelectorAll('#epanel-pedia [data-pf]').forEach(function (el) { if (el.value && el.value.trim() !== '') o[el.dataset.pf] = el.value.trim(); });
    return o;
  }
  function ecrireExamen(o) {
    o = o || {};
    document.querySelectorAll('#epanel-pedia [data-pf]').forEach(function (el) { el.value = o[el.dataset.pf] || ''; });
    var panel = $('epanel-pedia'); if (panel) { var ev = new Event('input', { bubbles: true }); var f = panel.querySelector('[data-pf="croissance.taille"]'); if (f) f.dispatchEvent(ev); }
  }
  if (typeof window.getExamChecks === 'function') {
    var getAvant = window.getExamChecks;
    window.getExamChecks = function () { var r = getAvant.apply(this, arguments) || {}; var x = lireExamen(); if (Object.keys(x).length) r._pedia = x; return r; };
  }

  // ═════════════ Styles overlays ═════════════
  var CSS = '#pedOverlay{position:fixed;inset:0;z-index:2147483000;background:rgba(15,23,42,.45);display:flex;justify-content:center;padding:18px;font-family:inherit}'
    + '#pedOverlay .ped-boite{background:#f8fafc;border-radius:18px;width:min(1100px,100%);display:flex;flex-direction:column;overflow:hidden;box-shadow:0 30px 80px rgba(0,0,0,.25)}'
    + '.ped-tete{display:flex;align-items:center;gap:14px;padding:14px 22px;background:#fff;border-bottom:1px solid #e2e8f0;flex-wrap:wrap}'
    + '.ped-tete h2{font-size:19px;color:#7c3aed;margin:0}.ped-pat{color:#475569;font-size:13.5px}'
    + '.ped-onglets{display:flex;gap:6px;flex-wrap:wrap}.ped-onglet{border:0;background:#f5f3ff;color:#5b21b6;padding:8px 14px;border-radius:20px;font:600 13px inherit;cursor:pointer}.ped-onglet.on{background:#7c3aed;color:#fff}'
    + '.ped-fermer{margin-left:auto;border:0;background:#eef2f7;width:36px;height:36px;border-radius:50%;font-size:18px;cursor:pointer;color:#334155}'
    + '.ped-corps{flex:1;overflow:auto;padding:18px 22px}'
    + '.ped-carte{background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:16px 18px;margin-bottom:16px}'
    + '.ped-carte h3{margin:0 0 12px;font-size:13.5px;color:#7c3aed;text-transform:uppercase;letter-spacing:.6px}'
    + '.ped-grille{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:10px 14px}'
    + '.ped-champ{display:flex;flex-direction:column;gap:4px;font-size:12px;color:#475569;font-weight:600}'
    + '.ped-cin{padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;font:inherit;font-size:13.5px;color:#0f172a;background:#fff;font-weight:400;min-width:0}'
    + '.ped-res{background:#f5f3ff;border:1px solid #ddd6fe;border-radius:12px;padding:12px 14px;font-size:13.5px;color:#5b21b6;margin-top:10px;line-height:1.6}'
    + '.ped-res.orange{background:#fff7ed;border-color:#fed7aa;color:#9a3412}.ped-res.rouge{background:#fef2f2;border-color:#fecaca;color:#b91c1c}'
    + '.ped-btn{border:0;background:#7c3aed;color:#fff;padding:9px 16px;border-radius:10px;font:600 13px inherit;cursor:pointer}'
    + '.ped-aide{font-size:12px;color:#64748b;margin-top:6px}';
  function injecterCss() { if ($('pedCss')) return; var st = document.createElement('style'); st.id = 'pedCss'; st.textContent = CSS; document.head.appendChild(st); }
  function overlay(titre, sous, ongl, actif) {
    fermer(); injecterCss();
    var o = document.createElement('div'); o.id = 'pedOverlay';
    o.innerHTML = '<div class="ped-boite"><div class="ped-tete"><h2>' + titre + '</h2><span class="ped-pat">' + (sous || '') + '</span><div class="ped-onglets">'
      + ongl.map(function (x) { return '<button class="ped-onglet' + (x[0] === actif ? ' on' : '') + '" data-o="' + x[0] + '">' + x[1] + '</button>'; }).join('')
      + '</div><button class="ped-fermer" title="Fermer">✕</button></div><div class="ped-corps" id="pedCorps"></div></div>';
    document.body.appendChild(o);
    o.querySelector('.ped-fermer').onclick = fermer;
    o.addEventListener('mousedown', function (e) { if (e.target === o) fermer(); });
    return o;
  }
  function fermer() { var o = $('pedOverlay'); if (o) o.remove(); }
  function onglets(o, f) { o.querySelectorAll('.ped-onglet').forEach(function (b) { b.onclick = function () { o.querySelectorAll('.ped-onglet').forEach(function (x) { x.classList.toggle('on', x === b); }); f(b.dataset.o); }; }); }
  function cinp(k, lib, ph, val) { return '<label class="ped-champ">' + lib + '<input class="ped-cin" data-k="' + k + '" inputmode="decimal" placeholder="' + esc(ph || '') + '" value="' + esc(val == null ? '' : val) + '"></label>'; }

  // ═════════════ Scores et calculettes ═════════════
  var SCORES = [['poso', 'Posologie au poids'], ['bsa', 'Surface corporelle'], ['hydr', 'Besoins hydriques'], ['deshy', 'Déshydratation'], ['westley', 'Westley (laryngite)']];
  function ouvrirScores(onglet) {
    var o = overlay('👶 Scores et calculettes pédiatriques', '', SCORES, onglet || 'poso');
    var etat = { onglet: onglet || 'poso' };
    function rendre() { ({ poso: vuePoso, bsa: vueBsa, hydr: vueHydr, deshy: vueDeshy, westley: vueWestley })[etat.onglet]($('pedCorps')); }
    onglets(o, function (k) { etat.onglet = k; rendre(); });
    rendre();
  }
  function poidsCourant() { var p = patientCourant(); return p ? num(p.poids) : null; }
  function vuePoso(c) {
    var pc = poidsCourant();
    c.innerHTML = '<div class="ped-carte"><h3>Posologie au poids</h3><div class="ped-grille">'
      + cinp('mgkg', 'Dose (mg/kg/prise)', 'ex. 15') + cinp('poids', 'Poids (kg)', 'ex. 12', pc != null ? pc : '')
      + cinp('prises', 'Nombre de prises/jour', 'ex. 3')
      + cinp('concMg', 'Concentration — mg', 'ex. 120') + cinp('concMl', '… par mL', 'ex. 5')
      + '</div><button class="ped-btn" id="pedPoso" style="margin-top:12px">Calculer</button><div id="pedPosoRes"></div>'
      + '<div class="ped-aide">Exemple : paracétamol 15 mg/kg/prise, sirop 120 mg / 5 mL. Vérifiez toujours la dose maximale du produit et le RCP.</div></div>';
    $('pedPoso').onclick = function () {
      var g = function (k) { var e = c.querySelector('[data-k="' + k + '"]'); return e ? e.value : ''; };
      var r = posoPoids(g('mgkg'), g('poids'), g('prises'), g('concMg'), g('concMl'));
      if (!r) { $('pedPosoRes').innerHTML = '<div class="ped-res orange">Renseignez la dose et le poids.</div>'; return; }
      $('pedPosoRes').innerHTML = '<div class="ped-res"><b>' + fr(r.parPrise, 1) + ' mg par prise</b>' + (r.volPrise != null ? ' ≈ <b>' + fr(r.volPrise, 1) + ' mL</b> par prise' : '') + '<br>Total ≈ ' + fr(r.parJour, 1) + ' mg/jour.</div>';
    };
  }
  function vueBsa(c) {
    var p = patientCourant();
    c.innerHTML = '<div class="ped-carte"><h3>Surface corporelle (Mosteller)</h3><div class="ped-grille">'
      + cinp('taille', 'Taille (cm)', 'ex. 86') + cinp('poids', 'Poids (kg)', 'ex. 12', p ? num(p.poids) : '')
      + '</div><button class="ped-btn" id="pedBsa" style="margin-top:12px">Calculer</button><div id="pedBsaRes"></div></div>';
    $('pedBsa').onclick = function () {
      var g = function (k) { var e = c.querySelector('[data-k="' + k + '"]'); return e ? e.value : ''; };
      var b = bsaMosteller(g('taille'), g('poids'));
      $('pedBsaRes').innerHTML = b == null ? '<div class="ped-res orange">Renseignez taille et poids.</div>' : '<div class="ped-res"><b>Surface corporelle ≈ ' + fr(b, 2) + ' m²</b></div>';
    };
  }
  function vueHydr(c) {
    var p = patientCourant();
    c.innerHTML = '<div class="ped-carte"><h3>Besoins hydriques d\'entretien</h3><div class="ped-grille">'
      + cinp('poids', 'Poids (kg)', 'ex. 14', p ? num(p.poids) : '')
      + '</div><button class="ped-btn" id="pedHydr" style="margin-top:12px">Calculer</button><div id="pedHydrRes"></div>'
      + '<div class="ped-aide">Règle de Holliday-Segar (entretien). Les besoins augmentent en cas de fièvre, pertes ou déshydratation.</div></div>';
    $('pedHydr').onclick = function () {
      var g = c.querySelector('[data-k="poids"]');
      var r = besoinsHydriques(g ? g.value : '');
      $('pedHydrRes').innerHTML = r == null ? '<div class="ped-res orange">Renseignez le poids.</div>' : '<div class="ped-res"><b>' + fr(r.jour, 0) + ' mL / 24 h</b> (≈ ' + fr(r.heure, 0) + ' mL/h).</div>';
    };
  }
  function vueDeshy(c) {
    c.innerHTML = '<div class="ped-carte"><h3>Degré de déshydratation (clinique)</h3>'
      + '<div style="font-size:13.5px;line-height:1.9;color:#334155">'
      + '<b>Légère (&lt; 5 %)</b> — soif, muqueuses à peine sèches, examen par ailleurs normal.<br>'
      + '<b>Modérée (5-10 %)</b> — yeux cernés, pli cutané paresseux, muqueuses sèches, oligurie, enfant irritable.<br>'
      + '<b>Sévère (&gt; 10 %)</b> — pli persistant, yeux très creux, fontanelle déprimée, tachycardie, marbrures, troubles de conscience — <b>urgence</b>.'
      + '</div><div class="ped-aide">Réhydratation par SRO en cas de déshydratation légère à modérée ; voie veineuse et avis urgent si sévère ou échec de la voie orale.</div></div>';
  }
  function vueWestley(c) {
    c.innerHTML = '<div class="ped-carte"><h3>Score de Westley — laryngite aiguë</h3><div class="ped-grille">'
      + selk('stridor', 'Stridor', [['0', 'Absent'], ['1', 'À l\'agitation'], ['2', 'Au repos']])
      + selk('tirage', 'Tirage', [['0', 'Absent'], ['1', 'Léger'], ['2', 'Modéré'], ['3', 'Sévère']])
      + selk('entreeAir', 'Entrée d\'air', [['0', 'Normale'], ['1', 'Diminuée'], ['2', 'Très diminuée']])
      + selk('cyanose', 'Cyanose', [['0', 'Absente'], ['4', 'À l\'agitation'], ['5', 'Au repos']])
      + selk('conscience', 'Conscience', [['0', 'Normale'], ['5', 'Altérée']])
      + '</div><button class="ped-btn" id="pedWest" style="margin-top:12px">Calculer</button><div id="pedWestRes"></div></div>';
    $('pedWest').onclick = function () {
      var g = function (k) { var e = c.querySelector('[data-k="' + k + '"]'); return e ? e.value : '0'; };
      var s = westley({ stridor: g('stridor'), tirage: g('tirage'), entreeAir: g('entreeAir'), cyanose: g('cyanose'), conscience: g('conscience') });
      var cls = s <= 2 ? '' : (s <= 7 ? 'orange' : 'rouge');
      var txt = s <= 2 ? 'Laryngite légère — traitement ambulatoire (corticoïde en dose unique).' : (s <= 7 ? 'Laryngite modérée — corticoïde ± aérosol d\'adrénaline, surveillance.' : 'Laryngite sévère — urgence : adrénaline en aérosol, corticoïde, surveillance rapprochée.');
      $('pedWestRes').innerHTML = '<div class="ped-res ' + cls + '"><b>Score : ' + s + '</b><br>' + txt + '</div>';
    };
  }
  function selk(k, lib, opts) { return '<label class="ped-champ">' + lib + '<select class="ped-cin" data-k="' + k + '">' + opts.map(function (o) { return '<option value="' + o[0] + '">' + esc(o[1]) + '</option>'; }).join('') + '</select></label>'; }

  // ═════════════ Dossier pédiatrique (bouton dans la fiche) ═════════════
  function champsDossierHtml() {
    return '<div class="ped-carte"><h3>Naissance et période périnatale</h3><div class="ped-grille">'
      + dinp('naiss_terme', 'Terme (SA)', 'ex. 39') + dinp('naiss_poids', 'Poids de naissance (g)', 'ex. 3200') + dinp('naiss_voie', 'Voie / particularités', 'VB / césarienne…') + dinp('naiss_allait', 'Allaitement', 'maternel / artificiel / mixte')
      + '</div></div>'
      + '<div class="ped-carte"><h3>Antécédents</h3><div class="ped-grille">'
      + dtxt('atcd', 'Antécédents (médicaux, allergies, hospitalisations)', '')
      + '</div></div>'
      + '<div class="ped-carte"><h3>Développement</h3><div class="ped-grille">'
      + dtxt('dev', 'Étapes acquises / à surveiller', 'tenue de tête, assise, marche, langage…')
      + '</div></div>'
      + '<div class="ped-carte"><h3>Vaccination</h3><div class="ped-grille">'
      + dtxt('vaccins', 'Vaccins faits / à faire (calendrier tunisien)', '')
      + '</div></div>'
      + '<div class="ped-aide" id="pedEtat">Enregistré automatiquement dans le dossier du patient.</div>';
  }
  function dinp(k, lib, ph) { return '<label class="ped-champ">' + lib + '<input class="ped-cin" data-pd="' + k + '" placeholder="' + esc(ph || '') + '"></label>'; }
  function dtxt(k, lib, ph) { return '<label class="ped-champ" style="grid-column:1/-1">' + lib + '<textarea class="ped-cin" rows="2" data-pd="' + k + '" placeholder="' + esc(ph || '') + '"></textarea></label>'; }
  // ═════════════ Dossier et croissance : une fiche par patient, dans la base chiffrée (table pedia_suivi) ═════════════
  // 1.5.21 : enregistré à chaque modification. Avant, le dossier n'était jamais enregistré et les mesures restaient hors de la base.
  var BASE = window.cabFicheSpecialite && window.cabFicheSpecialite('pedia_suivi', 'cab_pedia_suivi_');
  function lireDossier(zone) { var o = {}; zone.querySelectorAll('[data-pd]').forEach(function (el) { if (el.value && el.value.trim() !== '') o[el.dataset.pd] = el.value.trim(); }); return o; }
  function ecrireDossier(zone, o) { o = o || {}; zone.querySelectorAll('[data-pd]').forEach(function (el) { el.value = o[el.dataset.pd] || ''; }); }
  function ancienDossier(p) {
    var L = ((p && p.consultations) || []).filter(function (c) { return c.examChecks && c.examChecks._pediaDossier; }).sort(function (a, b) { return String(b.dateISO || '').localeCompare(String(a.dateISO || '')); });
    return L.length ? Object.assign({}, L[0].examChecks._pediaDossier) : {};
  }
  function aujourdhui() { var d = new Date(); var p = function (n) { return (n < 10 ? '0' : '') + n; }; return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }
  function dFrLong(iso) { if (!iso) return ''; var p = String(iso).slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : iso; }
  // âge en mois à une date donnée (pour placer le point sur l'axe des âges)
  function ageMoisA(p, iso) {
    if (!p) return null; var d = p.dob || p.naissance || p.dateNaissance; if (!d || !iso) return null;
    var n = new Date(d), a = new Date(iso); if (isNaN(n) || isNaN(a)) return null;
    var m = (a.getFullYear() - n.getFullYear()) * 12 + (a.getMonth() - n.getMonth()); if (a.getDate() < n.getDate()) m--;
    return m >= 0 ? m : null;
  }

  // Courbe de croissance : mesure (cle) en fonction de l'âge en mois ; couloirs OMS superposés SI disponibles (window.__OMS_LMS)
  function courbeCroissance(p, pts, cle, col, unite, titre) {
    var ok = pts.filter(function (x) { return x[cle] != null && x.ageM != null; });
    if (ok.length < 1) return '<div class="ped-aide">Aucune mesure de ' + esc(titre.toLowerCase()) + ' avec un âge calculable (la date de naissance du patient doit être renseignée).</div>';
    var W = 640, Hh = 230, P = 40;
    var sexe = (p && (p.sexe || p.sex) || '').toString().toLowerCase().charAt(0) === 'f' ? 'F' : 'M';
    var ref = refOMS(cle, sexe); // null si données OMS non chargées
    var ages = ok.map(function (x) { return x.ageM; }); var vals = ok.map(function (x) { return x[cle]; });
    var aMin = 0, aMax = Math.max(12, Math.max.apply(null, ages) + 2);
    var vMin = Math.min.apply(null, vals), vMax = Math.max.apply(null, vals);
    if (ref) { ref.courbes.forEach(function (cv) { cv.pts.forEach(function (q) { if (q.age <= aMax) { vMin = Math.min(vMin, q.val); vMax = Math.max(vMax, q.val); } }); }); }
    var marge = (vMax - vMin) * 0.1 || 1; vMin -= marge; vMax += marge;
    var x = function (a) { return P + a / aMax * (W - 2 * P); }, y = function (v) { return Hh - P - (v - vMin) / (vMax - vMin) * (Hh - 2 * P); };
    var svg = '<svg viewBox="0 0 ' + W + ' ' + Hh + '" style="width:100%;max-width:660px;background:#fff;border:1px solid #e2e8f0;border-radius:10px">';
    // couloirs OMS
    if (ref) {
      ref.courbes.forEach(function (cv) {
        var pp = cv.pts.filter(function (q) { return q.age <= aMax; }).map(function (q) { return x(q.age) + ',' + y(q.val); });
        if (pp.length > 1) svg += '<polyline fill="none" stroke="#cbd5e1" stroke-width="1" points="' + pp.join(' ') + '"/><text x="' + (W - P + 2) + '" y="' + y(cv.pts[cv.pts.length - 1].val) + '" font-size="8" fill="#94a3b8">' + cv.label + '</text>';
      });
    }
    // courbe de l'enfant
    var pts2 = ok.map(function (q) { return x(q.ageM) + ',' + y(q[cle]); });
    svg += '<polyline fill="none" stroke="' + col + '" stroke-width="2.5" points="' + pts2.join(' ') + '"/>';
    svg += ok.map(function (q) { return '<circle cx="' + x(q.ageM) + '" cy="' + y(q[cle]) + '" r="3.5" fill="' + col + '"/>'; }).join('');
    // axes
    svg += '<text x="' + P + '" y="14" font-size="10" fill="' + col + '">● ' + esc(titre) + ' (' + unite + ')</text>';
    svg += '<text x="' + (W / 2) + '" y="' + (Hh - 4) + '" font-size="9" text-anchor="middle" fill="#64748b">âge (mois)</text>';
    for (var a = 0; a <= aMax; a += Math.max(3, Math.ceil(aMax / 8 / 3) * 3)) { svg += '<text x="' + x(a) + '" y="' + (Hh - P + 12) + '" font-size="8" text-anchor="middle" fill="#94a3b8">' + a + '</text>'; }
    svg += '</svg>';
    if (!ref) svg += '<div class="ped-aide">Couloirs de référence OMS non chargés sur ce poste : la courbe montre l\'évolution de l\'enfant. Importez le fichier de références OMS pour superposer les percentiles P3–P97.</div>';
    return '<div style="margin-top:8px">' + svg + '</div>';
  }
  // Référence OMS : lue depuis window.__OMS_LMS si présent (fichier chargé par l'app), sinon null.
  // Format attendu : window.__OMS_LMS = { poids:{M:{...},F:{...}}, taille:{...}, pc:{...} } avec par sexe { lms:[{age,L,M,S}...] }
  function refOMS(cle, sexe) {
    try {
      var map = { poids: 'poids', taille: 'taille', pc: 'pc' }; var k = map[cle]; if (!k) return null;
      var db = window.__OMS_LMS; if (!db || !db[k] || !db[k][sexe]) return null;
      var lms = db[k][sexe].lms || db[k][sexe]; if (!lms || !lms.length) return null;
      var Z = [[-1.881, 'P3'], [-1.036, 'P15'], [0, 'P50'], [1.036, 'P85'], [1.881, 'P97']];
      var courbes = Z.map(function (z) { return { label: z[1], pts: lms.map(function (r) { var L = r.L, M = r.M, S = r.S; var v = L !== 0 ? M * Math.pow(1 + L * S * z[0], 1 / L) : M * Math.exp(S * z[0]); return { age: r.age, val: v }; }) }; });
      return { courbes: courbes };
    } catch (e) { return null; }
  }

  async function changer(c, p, F, f, message) {
    var avant = F.mesures.slice(); f();
    try { await BASE.sauver(F); toast(message); } catch (e) { F.mesures = avant; toast('Non enregistré : ' + e.message, 'error'); }
    if ($('pedCorps') === c) vueSuivi(c, p, F);
  }
  function vueSuivi(c, p, F) {
    var L = F.mesures.map(function (m) { return Object.assign({}, m, { ageM: ageMoisA(p, m.date) }); });
    c.innerHTML = '<div class="ped-carte"><h3>Nouvelle mesure</h3><div class="ped-grille">'
      + '<label class="ped-champ">Date<input class="ped-cin" type="date" data-k="date" value="' + aujourdhui() + '"></label>'
      + cinp('poids', 'Poids (kg)', 'ex. 12,4') + cinp('taille', 'Taille (cm)', 'ex. 86') + cinp('pc', 'Périmètre crânien (cm)', 'ex. 48')
      + '</div><button class="ped-btn" id="pedAdd" style="margin-top:12px">Ajouter la mesure</button>'
      + (ageMois(p) == null ? '<div class="ped-aide">⚠️ La date de naissance du patient n\'est pas renseignée : les courbes par âge ne pourront pas situer les points. Renseignez-la dans la fiche patient.</div>' : '') + '</div>'
      + '<div class="ped-carte"><h3>Courbes de croissance</h3>'
      + courbeCroissance(p, L, 'poids', '#7c3aed', 'kg', 'Poids')
      + courbeCroissance(p, L, 'taille', '#0d9488', 'cm', 'Taille')
      + courbeCroissance(p, L, 'pc', '#db2777', 'cm', 'Périmètre crânien') + '</div>'
      + '<div class="ped-carte"><h3>Historique (' + L.length + ')</h3>'
      + (L.length ? '<table style="width:100%;border-collapse:collapse;font-size:13px"><tr style="color:#64748b;font-size:11.5px;text-align:left"><th style="padding:5px">Date</th><th>Âge</th><th>Poids</th><th>Taille</th><th>PC</th><th></th></tr>'
        + L.map(function (m, i) { return '<tr style="border-top:1px solid #f1f5f9"><td style="padding:5px">' + esc(dFrLong(m.date)) + '</td><td>' + (m.ageM != null ? (m.ageM < 24 ? m.ageM + ' m' : Math.floor(m.ageM / 12) + ' a') : '—') + '</td><td>' + (m.poids != null ? esc(m.poids) : '—') + '</td><td>' + (m.taille != null ? esc(m.taille) : '—') + '</td><td>' + (m.pc != null ? esc(m.pc) : '—') + '</td><td><button class="ped-del" data-i="' + i + '" style="border:0;background:#fdecea;color:#b91c1c;border-radius:6px;padding:3px 8px;cursor:pointer;font:inherit;font-size:12px">✕</button></td></tr>'; }).join('')
        + '</table>' : '<div class="ped-aide">Aucune mesure enregistrée.</div>')
      + '<div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap"><button class="ped-btn" id="pedExport" style="background:#eef2f7;color:#334155">⬇ Exporter</button><button class="ped-btn" id="pedImport" style="background:#eef2f7;color:#334155">⬆ Importer</button><input type="file" id="pedImportFile" accept="application/json" style="display:none"></div>'
      + '<div class="ped-aide">Enregistré dans la base chiffrée de Cabinet et compris dans les sauvegardes.</div></div>';
    $('pedAdd').onclick = function () {
      var g = function (k) { var e = c.querySelector('[data-k="' + k + '"]'); return e ? e.value : ''; };
      var m = { date: g('date') || aujourdhui(), poids: num(g('poids')), taille: num(g('taille')), pc: num(g('pc')) };
      if (m.poids == null && m.taille == null && m.pc == null) { toast('Renseignez au moins une valeur.', 'warning'); return; }
      changer(c, p, F, function () { F.mesures.push(m); BASE.trier(F.mesures); }, 'Mesure ajoutée.');
    };
    c.querySelectorAll('.ped-del').forEach(function (b) { b.onclick = function () { if (confirm('Supprimer cette mesure ?')) changer(c, p, F, function () { F.mesures.splice(+b.dataset.i, 1); }, 'Mesure supprimée.'); }; });
    $('pedExport').onclick = function () {
      try { var blob = new Blob([JSON.stringify({ type: 'cabinet-pedia-suivi', patient: F.patient_id, mesures: F.mesures }, null, 2)], { type: 'application/json' });
        var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'suivi-croissance-' + F.patient_id + '.json'; a.click(); } catch (e) { toast('Export impossible.', 'error'); }
    };
    $('pedImport').onclick = function () { $('pedImportFile').click(); };
    $('pedImportFile').onchange = function (ev) {
      var f = ev.target.files[0]; if (!f) return; var rd = new FileReader();
      rd.onload = function () { try { var d = JSON.parse(rd.result); var arr = Array.isArray(d) ? d : d.mesures; if (!Array.isArray(arr)) throw 0; changer(c, p, F, function () { BASE.fusionner(F.mesures, arr); }, 'Suivi importé.'); } catch (e) { toast('Fichier invalide.', 'error'); } };
      rd.readAsText(f);
    };
  }

  async function ouvrirDossier(onglet) {
    injecterCss(); fermer();
    var p = patientCourant(); if (!p || p.id == null) { toast('Ouvrez d\'abord la fiche d\'un patient.', 'warning'); return; }
    var m = ageMois(p), ageTxt = m == null ? '' : (m < 24 ? m + ' mois' : Math.floor(m / 12) + ' ans');
    var o = overlay('👶 Dossier pédiatrique', esc(p.name) + (ageTxt ? ' — ' + ageTxt : ''), [['dossier', 'Dossier'], ['suivi', 'Croissance et suivi']], onglet || 'dossier');
    var etat = { onglet: onglet || 'dossier' }, F = null, c = $('pedCorps');
    c.innerHTML = '<div class="ped-aide">Chargement…</div>';
    onglets(o, function (k) { etat.onglet = k; if (F) rendre(); });
    try { F = await BASE.lire(p.id); if (!Object.keys(F.dossier).length) F.dossier = ancienDossier(p); }
    catch (e) { c.innerHTML = '<div class="ped-res rouge">Dossier non chargé : ' + esc(e.message) + '</div>'; return; }
    function rendre() {
      if (etat.onglet === 'suivi') { vueSuivi(c, p, F); return; }
      c.innerHTML = '<div id="pediaPanel">' + champsDossierHtml() + '</div>';
      var zone = $('pediaPanel'), t = null; ecrireDossier(zone, F.dossier);
      var garder = function () {
        clearTimeout(t); F.dossier = lireDossier(zone); var e = $('pedEtat'); if (e) e.textContent = 'Enregistrement…';
        BASE.sauver(F).then(function () { if (e) e.textContent = '✓ Enregistré dans le dossier du patient.'; }, function (x) { if (e) e.textContent = '⚠️ Non enregistré : ' + x.message; toast('Dossier pédiatrique non enregistré : ' + x.message, 'error'); });
      };
      zone.addEventListener('change', garder);
      zone.addEventListener('input', function () { F.dossier = lireDossier(zone); clearTimeout(t); t = setTimeout(garder, 700); });
    }
    if (o.isConnected) rendre();
  }

  // ═════════════ Fiches d'éducation pédiatriques (fr + ar) ═════════════
  var FICHES_PEDIA = {
    ped_fievre: {
      pathologie: 'pedia', icon: '🌡️', color: '#7c3aed', title_fr: 'La fièvre de l\'enfant', title_ar: 'السخانة عند الطفل',
      intro_fr: 'La fièvre est une réaction normale de défense. L\'important est le confort de l\'enfant, pas seulement le chiffre.',
      intro_ar: 'السخانة ردّة فعل طبيعية للدفاع. المهم راحة الطفل، موش الرقم في الميزان برك.',
      sections: [
        { title_ar: '🏠 شنوة تعمل', items_ar: ['لبّس الطفل خفيف وما تغطّيهش برشة', 'خلّي البيت معتدل وهوّيه شوية', 'اسقيه ماء بكثرة وبصفة متكررة', 'باراسيتامول 15 ملغ/كغ كل 6 ساعات كان مزعوج (حسب الوزن)'] },
        { title_ar: '⚠️ امشي للطبيب فيسع كان', items_ar: ['الطفل أقل من 3 أشهر وعندو سخانة', 'سخانة تدوم أكثر من 48 ساعة', 'الطفل خامل، ما يشربش، يبكي بلا دموع', 'بقع حمراء ما تختفيش بالضغط، تشنجات، صعوبة في التنفس — مستعجل'] },
        { title_ar: '❌ ما تعملش', items_ar: ['ما تخلطش برشة أدوية للسخانة', 'ما تعطيش أسبيرين للطفل', 'ما تعملش حمام بارد ولا كحول على الجلد'] },
      ],
    },
    ped_bronchio: {
      pathologie: 'pedia', icon: '🫁', color: '#0ea5e9', title_fr: 'La bronchiolite', title_ar: 'التهاب القصيبات (برونكيوليت)',
      intro_fr: 'Infection respiratoire fréquente du nourrisson en hiver. Le plus souvent bénigne, elle se soigne à la maison avec surveillance.',
      intro_ar: 'عدوى تنفسية شائعة عند الرضيع في الشتاء. أغلب الوقت بسيطة وتتعالج في الدار مع المراقبة.',
      sections: [
        { title_ar: '🏠 العناية في الدار', items_ar: ['نظّف الأنف بالمصل الفيزيولوجي قبل الماكلة والنوم', 'قسّم الرضعات: كميات صغيرة وبصفة متكررة', 'خلّيه نصف جالس', 'اسقيه بكثرة', 'ما تدخّنش في البيت'] },
        { title_ar: '⚠️ امشي للمستعجل كان', items_ar: ['صعوبة في التنفس، تنفس سريع ولا ضلوع تتشدّ', 'توقف قصير في التنفس ولا لون أزرق', 'يرفض الماكلة ولا يرجّع، قلة التبول', 'رضيع أقل من 3 أشهر'] },
        { title_ar: 'ℹ️ معلومة', items_ar: ['الأنتيبيوتيك ما ينفعش (فيروس)', 'المرض يدوم 7 إلى 10 أيام، والسعلة ممكن تطول', 'النظافة وغسل اليدين يمنعوا العدوى'] },
      ],
    },
    ped_diversif: {
      pathologie: 'pedia', icon: '🥣', color: '#16a34a', title_fr: 'La diversification alimentaire', title_ar: 'تنويع ماكلة الرضيع',
      intro_fr: 'Vers 4 à 6 mois, on introduit progressivement de nouveaux aliments, un par un, tout en gardant le lait.',
      intro_ar: 'نحو 4 إلى 6 أشهر، نبداو ندخّلو ماكلة جديدة شوية بشوية، وحدة وحدة، مع الاحتفاظ بالحليب.',
      sections: [
        { title_ar: '🗓️ كيفاش', items_ar: ['ابدا نحو 4-6 أشهر، موش قبل', 'ماكلة وحدة جديدة كل 2-3 أيام باش تعرف كان في حساسية', 'ابدا بالخضرة والفواكه المهروسة، ثم الحبوب واللحم/الحوت المهروس', 'الحليب يبقى الأساس حتى عام'] },
        { title_ar: '✅ نصائح', items_ar: ['ملعقة صغيرة في البداية وزيد تدريجياً', 'بلا ملح وبلا سكر مضاف', 'ما تجبرهوش كان رفض، عاود المرة الجاية', 'خلّيه يكتشف الأذواق والقوام'] },
        { title_ar: '⚠️ انتبه', items_ar: ['ما تعطيش عسل قبل عام (خطر التسمم الوشيقي)', 'انتبه للأكلات اللي تخنق (مكسرات، حبات صغيرة صحيحة)', 'كان عيلة فيها حساسية، شاور الطبيب'] },
      ],
    },
    ped_allait: {
      pathologie: 'pedia', icon: '🤱', color: '#db2777', title_fr: 'L\'allaitement maternel', title_ar: 'الرضاعة الطبيعية',
      intro_fr: 'Le lait maternel est l\'aliment idéal du nourrisson. Quelques repères aident à bien démarrer et à continuer.',
      intro_ar: 'حليب الأم هو الماكلة المثالية للرضيع. شوية نصائح يعاونوك تبداي وتكمّلي مليح.',
      sections: [
        { title_ar: '🤱 باش يمشي مليح', items_ar: ['رضّعي عند الطلب، نهار وليل (8 إلى 12 مرة في اليوم في البداية)', 'وضعية مليحة: الفم يلقف الهالة كاملة موش الحلمة برك', 'بدّلي بين الصدرين', 'كان الطفل يبلّل 5-6 حفاضات في اليوم ويزيد في الوزن، الحليب كافي'] },
        { title_ar: '💪 حافظي على صحتك', items_ar: ['اشربي ماء بكثرة وكلي متوازن', 'ارتاحي قد ما تنجمي', 'كلّمي الطبيب قبل ما تاخذي أي دواء'] },
        { title_ar: '⚠️ شوفي الطبيب كان', items_ar: ['وجيعة قوية ولا تشققات في الحلمة', 'احمرار وسخانة في الصدر (التهاب)', 'الطفل ما يزيدش في الوزن ولا خامل'] },
      ],
    },
    ped_gea: {
      pathologie: 'pedia', icon: '💧', color: '#0d9488', title_fr: 'La gastro-entérite (diarrhée)', title_ar: 'النزلة المعوية (الإسهال)',
      intro_fr: 'Diarrhée et vomissements font perdre de l\'eau. Le plus important est de réhydrater avec le SRO.',
      intro_ar: 'الإسهال والتقيؤ يخسّروا الماء. الأهم هو التعويض بمحلول الإماهة (SRO).',
      sections: [
        { title_ar: '💧 الإماهة هي الأساس', items_ar: ['اعطي SRO (محلول الإماهة من الصيدلية) بصفة متكررة وبكميات صغيرة', 'بعد كل إسهال ولا تقيؤ، زيد شوية', 'كمّل الرضاعة والماكلة العادية ما أمكن'] },
        { title_ar: '🍽️ الماكلة', items_ar: ['كمّل الحليب (الأم ولا العادي)', 'ماكلة خفيفة: أرز، بطاطا، موز، تفاح مسلوق', 'تجنب المشروبات المحلّاة والعصير'] },
        { title_ar: '⚠️ امشي للطبيب فيسع كان', items_ar: ['علامات جفاف: ما يبولش، عينين غائرتين، خمول، يبكي بلا دموع', 'دم في البراز ولا تقيؤ أخضر', 'سخانة عالية، تقيؤ متكرر يمنع الشرب', 'رضيع صغير ولا إسهال يدوم أكثر من 3 أيام'] },
      ],
    },
    ped_vaccin: {
      pathologie: 'pedia', icon: '💉', color: '#2563eb', title_fr: 'La vaccination', title_ar: 'التلاقيح',
      intro_fr: 'Les vaccins protègent l\'enfant de maladies graves. Respecter le calendrier est essentiel.',
      intro_ar: 'التلاقيح تحمي الطفل من أمراض خطيرة. احترام الروزنامة شيء ضروري.',
      sections: [
        { title_ar: '📅 الروزنامة', items_ar: ['اتبع روزنامة التلاقيح التونسية الرسمية', 'احترم المواعيد وما تأخّرش بلا سبب', 'جيب دفتر التلاقيح في كل زيارة'] },
        { title_ar: '🌡️ بعد التلقيح', items_ar: ['عادي يكون في احمرار خفيف ولا سخانة خفيفة', 'باراسيتامول حسب الوزن كان مزعوج', 'عادي الطفل يكون متضايق يوم ولا يومين'] },
        { title_ar: '⚠️ شوف الطبيب كان', items_ar: ['سخانة عالية تدوم', 'بكاء غير عادي ومستمر', 'ردّة فعل قوية في مكان الحقنة', 'أي علامة تقلقك'] },
      ],
    },
  };
  function appliquerFiches() { try { if (typeof EDUC_FICHES === 'object' && EDUC_FICHES) { Object.keys(FICHES_PEDIA).forEach(function (k) { EDUC_FICHES[k] = FICHES_PEDIA[k]; }); return true; } } catch (e) {} return false; }
  if (typeof window.ouvrirFichesEducation === 'function') {
    var educAvant = window.ouvrirFichesEducation;
    window.ouvrirFichesEducation = function () {
      if (!appliquerFiches()) return educAvant.apply(this, arguments);
      var sauve = {};
      try { Object.keys(EDUC_FICHES).forEach(function (k) { if (!FICHES_PEDIA[k]) { sauve[k] = EDUC_FICHES[k]; delete EDUC_FICHES[k]; } }); } catch (e) {}
      try { return educAvant.apply(this, arguments); }
      finally { try { Object.keys(sauve).forEach(function (k) { EDUC_FICHES[k] = sauve[k]; }); } catch (e) {} }
    };
  }

  // ═════════════ Bouton + branchement consultation ═════════════
  function ajouterBouton() {
    var ord = document.querySelector('button[onclick="ouvrirOrdonnanceConsult()"]');
    if (!ord || $('btnDossierPedia')) return !!ord;
    var b = document.createElement('button'); b.id = 'btnDossierPedia'; b.className = 'btn-primary'; b.type = 'button';
    b.style.cssText = 'background:linear-gradient(135deg,#7c3aed,#a855f7);box-shadow:0 3px 10px rgba(124,58,237,.3)';
    b.innerHTML = '👶 Dossier pédiatrique'; b.onclick = function () { ouvrirDossier(); };
    ord.parentNode.insertBefore(b, ord); return true;
  }
  function appliquer() { installerExamen(); ajouterBouton(); }
  if (!installerExamen()) { var essais = 0, it = setInterval(function () { if (installerExamen() || ++essais > 40) clearInterval(it); }, 400); }
  ajouterBouton();
  if (!$('btnDossierPedia')) { var e2 = 0, it2 = setInterval(function () { if (ajouterBouton() || ++e2 > 40) clearInterval(it2); }, 500); }
  if (typeof window.ouvrirConsultation === 'function') {
    var ouvrirAvant = window.ouvrirConsultation;
    window.ouvrirConsultation = function () { var r = ouvrirAvant.apply(this, arguments); try { appliquer(); ecrireExamen({}); } catch (e) { console.error(e); } return r; };
  }
  if (typeof window.chargerConsultation === 'function') {
    var chargerAvant = window.chargerConsultation;
    window.chargerConsultation = function (cIdx) {
      var r = chargerAvant.apply(this, arguments);
      try { appliquer(); var p = patientCourant(), c = p && p.consultations && p.consultations[cIdx]; ecrireExamen(c && c.examChecks && c.examChecks._pedia); } catch (e) { console.error(e); }
      return r;
    };
  }
  // Échap ferme seulement ce dossier, pas la consultation en dessous
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && $('pedOverlay')) { e.preventDefault(); e.stopImmediatePropagation(); fermer(); } }, true);

  window.ouvrirDossierPedia = ouvrirDossier;
  window.ouvrirScoresPedia = ouvrirScores;
  window.__pedia = { bsaMosteller: bsaMosteller, imc: imc, posoPoids: posoPoids, besoinsHydriques: besoinsHydriques, westley: westley };
})();
