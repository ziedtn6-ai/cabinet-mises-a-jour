/* Note d'honoraires CNAM — tiers payant (médecin de famille)
 * Reprend les consultations des patients « Médecin de famille » sur une période,
 * permet de corriger chaque ligne, imprime le formulaire en A4 paysage (10 lignes par page,
 * report d'une page à l'autre, total en toutes lettres) et produit le fichier « medecins.txt »
 * au format de dépôt CNAM (enregistrements à longueur fixe : entête 1, factures 2, lignes 3).
 * Réservé au médecin. Les réglages (codes, ticket modérateur) sont gardés sur ce poste. */
(function () {
  'use strict';
  var LIGNES_PAR_PAGE = 10;
  var CLE_REGLAGES = 'cab_honoraires_reglages';
  var CLE_QUALITE = 'cab_honoraires_qualite';
  var CLE_PATIENT = 'cab_honoraires_patient';   // par patient : caisse (CNSS/CNRPS), rang de l'enfant
  var QUALITES = ['Assuré', 'Conjoint', 'Enfant', 'Père', 'Mère'];

  var lire = function (k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
  var ecrire = function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var num = function (v) { var n = parseFloat(String(v == null ? '' : v).replace(/\s/g, '').replace(',', '.')); return isFinite(n) ? n : 0; };
  var mt = function (n) { return num(n).toFixed(3).replace('.', ','); };
  var dFr = function (iso) { if (!iso) return ''; var p = String(iso).slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : iso; };
  var pad2 = function (n) { return (n < 10 ? '0' : '') + n; };
  var isoJour = function (d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); };

  // ── Montant en toutes lettres (dinars et millimes) ──
  var U = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize', 'dix-sept', 'dix-huit', 'dix-neuf'];
  var D = ['', '', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante', 'soixante', 'quatre-vingt', 'quatre-vingt'];
  function moins100(n) {
    if (n < 20) return U[n];
    var d = Math.floor(n / 10), u = n % 10;
    if (d === 7 || d === 9) return D[d] + (d === 7 && u === 1 ? '-et-' : '-') + U[10 + u];
    if (u === 0) return D[d] + (d === 8 ? 's' : '');
    return D[d] + (u === 1 && d !== 8 ? '-et-' : '-') + U[u];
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
  window.__montantEnLettres = montantEnLettres;

  // ── Données ──
  function apciDe(p) {
    try { if (typeof _antecSplit === 'function') return (_antecSplit(p.antec).apci || '').trim(); } catch (e) {}
    var m = /APCI\s*:\s*(.*)$/i.exec(String(p.antec || '')); return m ? m[1].trim() : '';
  }
  function reglages() {
    var P = window.__CAB_PROFIL__ || {};
    var nomMed = [P.titre || 'Dr', P.prenom, P.nom].filter(Boolean).join(' ');
    return Object.assign({ medecin: nomMed, codeConv: P.codeCnam || '', codeActe: '', cotation: '', codeActeVisite: '', cotationVisite: '', ticket: '' }, lire(CLE_REGLAGES, {}));
  }
  function collecter(du, au, R) {
    var qual = lire(CLE_QUALITE, {}), infos = lire(CLE_PATIENT, {}), lignes = [];
    (window.patients || (typeof patients !== 'undefined' ? patients : [])).forEach(function (p) {
      if (p.cnam_type !== 'famille') return;
      (p.consultations || []).forEach(function (c) {
        var iso = String(c.dateISO || c.date_iso || '').slice(0, 10);
        if (!iso || iso < du || iso > au) return;
        var visite = /domicile/i.test(String(c.motif || ''));
        var total = num(c.prix), ticket = R.ticket === '' ? 0 : num(R.ticket);
        lignes.push({
          inclure: true, visite: visite, manuel: {}, pid: p.id, date: iso, iu: p.cnam_matricule || p.cnam_carnet || '', nom: p.name || '',
          qualite: p.cnam_lien || qual[p.id] || 'Assuré', apci: apciDe(p),
          caisse: p.cnam_caisse || (infos[p.id] && infos[p.id].caisse) || 'CNSS', rang: String(p.cnam_rang != null && p.cnam_rang !== '' ? p.cnam_rang : ((infos[p.id] && infos[p.id].rang) || '0')),
          naissance: String(p.dob || p.naissance || '').slice(0, 10),
          codeActe: visite ? (R.codeActeVisite || R.codeActe) : R.codeActe,
          cotation: visite ? (R.cotationVisite || R.cotation) : R.cotation,
          total: total, ticket: Math.min(ticket, total), codeTraitant: ''
        });
      });
    });
    lignes.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : String(a.nom).localeCompare(b.nom); });
    return lignes;
  }
  var cnam = function (l) { return Math.max(0, num(l.total) - num(l.ticket)); };

  // ── Interface ──
  var etat = null;
  function style() {
    if (document.getElementById('nhStyle')) return;
    var st = document.createElement('style'); st.id = 'nhStyle';
    st.textContent = '#nhOverlay{position:fixed;inset:0;z-index:10080;background:rgba(13,27,42,.45);display:flex;align-items:center;justify-content:center;font-family:inherit}'
      + '#nhBox{background:#fff;width:min(1380px,96vw);height:min(900px,94vh);border-radius:14px;display:flex;flex-direction:column;box-shadow:0 20px 60px rgba(0,0,0,.25);overflow:hidden}'
      + '#nhHead{padding:14px 20px;border-bottom:1px solid #e2e8f0;display:flex;align-items:center;gap:12px;flex-wrap:wrap}'
      + '#nhHead h2{margin:0;font-size:17px;color:#1b3a57;flex:1}'
      + '.nh-f{display:flex;flex-direction:column;gap:3px;font-size:11.5px;color:#475569}'
      + '.nh-f input,.nh-f select{border:1px solid #cbd5e1;border-radius:7px;padding:6px 8px;font-size:13px;color:#0f172a;background:#fff}'
      + '#nhReg{padding:10px 20px;background:#f7fafc;border-bottom:1px solid #e2e8f0;display:flex;gap:12px;flex-wrap:wrap;align-items:flex-end}'
      + '#nhTableWrap{flex:1;overflow:auto;padding:0 20px}'
      + '#nhTable{width:100%;border-collapse:collapse;font-size:12.5px;margin:12px 0}'
      + '#nhTable th{position:sticky;top:0;background:#eef3f8;color:#1b3a57;font-weight:600;padding:6px 5px;border-bottom:1px solid #cbd5e1;text-align:left;white-space:nowrap}'
      + '#nhTable td{padding:3px 4px;border-bottom:1px solid #eef2f6}'
      + '#nhTable input,#nhTable select{width:100%;box-sizing:border-box;border:1px solid transparent;border-radius:5px;padding:4px 5px;font-size:12.5px;background:transparent}'
      + '#nhTable input:hover,#nhTable input:focus,#nhTable select:hover{border-color:#cbd5e1;background:#fff}'
      + '#nhTable tr.nh-off td{opacity:.4}'
      + '#nhTable td.nh-n{text-align:right;white-space:nowrap}'
      + '#nhFoot{padding:12px 20px;border-top:1px solid #e2e8f0;display:flex;gap:10px;align-items:center;flex-wrap:wrap}'
      + '#nhFoot .nh-tot{flex:1;font-size:13px;color:#1b3a57}'
      + '.nh-btn{border:none;border-radius:8px;padding:9px 16px;font-size:13px;font-weight:600;cursor:pointer}'
      + '.nh-pri{background:#1b6ca8;color:#fff}.nh-sec{background:#2a9d7f;color:#fff}.nh-gh{background:#f1f5f9;color:#334155}'
      + '.nh-vide{padding:40px;text-align:center;color:#64748b;font-size:14px}';
    document.head.appendChild(st);
  }

  function ouvrir() {
    style();
    var R = reglages(), auj = new Date();
    var du = isoJour(new Date(auj.getFullYear(), auj.getMonth(), 1)), au = isoJour(new Date(auj.getFullYear(), auj.getMonth() + 1, 0));
    var ov = document.getElementById('nhOverlay'); if (ov) ov.remove();
    ov = document.createElement('div'); ov.id = 'nhOverlay';
    ov.innerHTML = '<div id="nhBox">'
      + '<div id="nhHead"><h2>📄 Note d\'honoraires CNAM — tiers payant (médecin de famille)</h2>'
      + '<label class="nh-f">Du<input type="date" id="nhDu" value="' + du + '"></label>'
      + '<label class="nh-f">Au<input type="date" id="nhAu" value="' + au + '"></label>'
      + '<button class="nh-btn nh-pri" id="nhCharger" style="align-self:flex-end">Afficher les consultations</button>'
      + '<button class="nh-btn nh-gh" id="nhFermer" style="align-self:flex-end">Fermer</button></div>'
      + '<div id="nhReg">'
      + '<label class="nh-f">Médecin<input id="nhMed" value="' + esc(R.medecin) + '" style="width:210px"></label>'
      + '<label class="nh-f">Code conventionnel<input id="nhCodeConv" value="' + esc(R.codeConv) + '" style="width:140px"></label>'
      + '<label class="nh-f">Code acte consultation<input id="nhCodeActe" value="' + esc(R.codeActe) + '" placeholder="à renseigner" style="width:120px"></label>'
      + '<label class="nh-f">Cotation consultation<input id="nhCot" value="' + esc(R.cotation) + '" placeholder="à renseigner" style="width:120px"></label>'
      + '<label class="nh-f">Code acte visite à domicile<input id="nhCodeActeV" value="' + esc(R.codeActeVisite) + '" placeholder="à renseigner" style="width:150px"></label>'
      + '<label class="nh-f">Cotation visite<input id="nhCotV" value="' + esc(R.cotationVisite) + '" placeholder="à renseigner" style="width:110px"></label>'
      + '<label class="nh-f">Ticket modérateur par consultation (TND)<input id="nhTicket" value="' + esc(R.ticket) + '" placeholder="montant" style="width:170px;font-weight:600"></label>'
      + '<label class="nh-f">Date de dépôt<input type="date" id="nhDepot" value="' + isoJour(auj) + '"></label>'
      + '<label class="nh-f">Référence du décompte<input id="nhRef" maxlength="20" placeholder="ex. ' + du.slice(0, 7).replace('-', '') + '" style="width:130px"></label>'
      + '</div>'
      + '<div id="nhTableWrap"><div class="nh-vide">Choisissez la période puis « Afficher les consultations ».<br>Seuls les patients dont la couverture CNAM est « Médecin de famille » sont repris.</div></div>'
      + '<div id="nhFoot"><div class="nh-tot" id="nhTot"></div>'
      + '<button class="nh-btn nh-sec" id="nhTxt" disabled title="Fichier de dépôt CNAM à longueur fixe">💾 Fichier CNAM (medecins.txt)</button>'
      + '<button class="nh-btn nh-pri" id="nhPrint" disabled>🖨️ Imprimer (A4 paysage)</button></div>'
      + '</div>';
    document.body.appendChild(ov);
    var $ = function (id) { return document.getElementById(id); };
    $('nhFermer').onclick = function () { ov.remove(); };
    ov.addEventListener('mousedown', function (e) { if (e.target === ov) ov.remove(); });
    $('nhCharger').onclick = function () {
      var R2 = lireReglagesUI(); ecrire(CLE_REGLAGES, R2);
      var d1 = $('nhDu').value, d2 = $('nhAu').value;
      if (!d1 || !d2 || d1 > d2) { toast('Période invalide.', 'warning'); return; }
      etat = { du: d1, au: d2, R: R2, lignes: collecter(d1, d2, R2) };
      rendre();
    };
    // Le ticket modérateur (et les codes) du haut s'appliquent en direct à toutes les lignes
    // qui n'ont pas été modifiées à la main ; le choix est mémorisé pour les fois suivantes.
    ['nhTicket', 'nhCodeActe', 'nhCot', 'nhCodeActeV', 'nhCotV'].forEach(function (id) {
      $(id).addEventListener('input', function () {
        var R2 = lireReglagesUI(); ecrire(CLE_REGLAGES, R2);
        if (!etat) return;
        etat.R = R2;
        etat.lignes.forEach(function (l) {
          if (!l.manuel.ticket) l.ticket = Math.min(R2.ticket === '' ? 0 : num(R2.ticket), num(l.total));
          if (!l.manuel.codeActe) l.codeActe = l.visite ? (R2.codeActeVisite || R2.codeActe) : R2.codeActe;
          if (!l.manuel.cotation) l.cotation = l.visite ? (R2.cotationVisite || R2.cotation) : R2.cotation;
        });
        rendre();
      });
    });
    $('nhPrint').onclick = function () { if (etat) { etat.R = lireReglagesUI(); ecrire(CLE_REGLAGES, etat.R); imprimer(); } };
    $('nhTxt').onclick = function () { if (etat) { etat.R = lireReglagesUI(); ecrire(CLE_REGLAGES, etat.R); enregistrerCnam(); } };
  }
  function lireReglagesUI() {
    var v = function (id) { var e = document.getElementById(id); return e ? e.value.trim() : ''; };
    return { medecin: v('nhMed'), codeConv: v('nhCodeConv'), codeActe: v('nhCodeActe'), cotation: v('nhCot'), codeActeVisite: v('nhCodeActeV'), cotationVisite: v('nhCotV'), ticket: v('nhTicket'), depot: v('nhDepot'), ref: v('nhRef') };
  }
  function toast(m, t) { if (typeof showToast === 'function') showToast(m, t || 'success'); }

  function rendre() {
    var w = document.getElementById('nhTableWrap');
    var L = etat.lignes;
    document.getElementById('nhPrint').disabled = document.getElementById('nhTxt').disabled = !L.length;
    if (!L.length) { w.innerHTML = '<div class="nh-vide">Aucune consultation de patient « Médecin de famille » entre le ' + dFr(etat.du) + ' et le ' + dFr(etat.au) + '.</div>'; majTotaux(); return; }
    var h = '<table id="nhTable"><thead><tr><th></th><th>Date</th><th title="Matricule de l\'assuré : 8 chiffres + clé de 2 chiffres">Matricule assuré</th><th>Bénéficiaire</th><th>Qualité</th><th title="Rang de l\'enfant (0 pour assuré, conjoint, père, mère)">Rang</th><th>Caisse</th><th>Naissance</th><th>Code APCI</th><th>Code acte</th><th>Cotation</th><th>Montant total</th><th>Ticket modérateur</th><th>Part CNAM</th><th>Code méd. traitant</th></tr></thead><tbody>';
    L.forEach(function (l, i) {
      var q = QUALITES.map(function (x) { return '<option' + (x === l.qualite ? ' selected' : '') + '>' + x + '</option>'; }).join('');
      h += '<tr data-i="' + i + '"' + (l.inclure ? '' : ' class="nh-off"') + '>'
        + '<td><input type="checkbox" data-k="inclure"' + (l.inclure ? ' checked' : '') + ' style="width:auto"></td>'
        + '<td><input type="date" data-k="date" value="' + esc(l.date) + '" style="width:135px"></td>'
        + '<td><input data-k="iu" value="' + esc(l.iu) + '" style="width:120px"></td>'
        + '<td><input data-k="nom" value="' + esc(l.nom) + '" style="min-width:160px"></td>'
        + '<td><select data-k="qualite">' + q + '</select></td>'
        + '<td><input data-k="rang" value="' + esc(l.rang) + '" style="width:38px;text-align:center"></td>'
        + '<td><select data-k="caisse"><option' + (l.caisse === 'CNSS' ? ' selected' : '') + '>CNSS</option><option' + (l.caisse === 'CNRPS' ? ' selected' : '') + '>CNRPS</option></select></td>'
        + '<td><input type="date" data-k="naissance" value="' + esc(l.naissance) + '" style="width:130px"></td>'
        + '<td><input data-k="apci" value="' + esc(l.apci) + '" style="width:80px"></td>'
        + '<td><input data-k="codeActe" value="' + esc(l.codeActe) + '" style="width:70px"></td>'
        + '<td><input data-k="cotation" value="' + esc(l.cotation) + '" style="width:70px"></td>'
        + '<td class="nh-n"><input data-k="total" value="' + mt(l.total) + '" style="width:85px;text-align:right"></td>'
        + '<td class="nh-n"><input data-k="ticket" value="' + mt(l.ticket) + '" style="width:85px;text-align:right"></td>'
        + '<td class="nh-n" data-cnam>' + mt(cnam(l)) + '</td>'
        + '<td><input data-k="codeTraitant" value="' + esc(l.codeTraitant) + '" style="width:110px"></td></tr>';
    });
    w.innerHTML = h + '</tbody></table>';
    w.querySelectorAll('#nhTable tr[data-i]').forEach(function (tr) {
      var l = L[+tr.dataset.i];
      tr.querySelectorAll('[data-k]').forEach(function (el) {
        el.addEventListener(el.type === 'checkbox' || el.tagName === 'SELECT' ? 'change' : 'input', function () {
          var k = el.dataset.k;
          l[k] = el.type === 'checkbox' ? el.checked : el.value;
          l.manuel[k] = true;
          if (k === 'inclure') tr.classList.toggle('nh-off', !el.checked);
          if (CHAMPS_PATIENT[k]) {
            enregistrerPatient(l.pid, CHAMPS_PATIENT[k], el.value);
            // même patient sur ses autres lignes : même valeur
            L.forEach(function (x, j) { if (x !== l && x.pid === l.pid && !x.manuel[k]) { x[k] = el.value; var e2 = w.querySelector('tr[data-i="' + j + '"] [data-k="' + k + '"]'); if (e2) e2.value = el.value; } });
          }
          if (k === 'total' || k === 'ticket') tr.querySelector('[data-cnam]').textContent = mt(cnam(l));
          majTotaux();
        });
      });
    });
    majTotaux();
  }
  // Ces informations appartiennent au patient : enregistrées dans sa fiche (base du cabinet, sauvegardée)
  var CHAMPS_PATIENT = { qualite: 'cnam_lien', caisse: 'cnam_caisse', rang: 'cnam_rang', naissance: 'dob', iu: 'cnam_matricule' };
  var minuteurs = {};
  function enregistrerPatient(pid, champ, val) {
    var liste = window.patients || (typeof patients !== 'undefined' ? patients : []);
    var p = liste.find(function (x) { return String(x.id) === String(pid); });
    if (p) p[champ] = val;
    var cle = pid + ':' + champ; clearTimeout(minuteurs[cle]);
    minuteurs[cle] = setTimeout(function () {
      try {
        if (typeof sb === 'undefined') return;
        var maj = {}; maj[champ] = val || null;
        sb.from('patients').update(maj).eq('id', pid).then(function (r) { if (r && r.error) toast('Fiche patient non mise à jour : ' + r.error.message, 'warning'); });
      } catch (e) {}
    }, 600);
  }
  function retenues() { return etat ? etat.lignes.filter(function (l) { return l.inclure; }) : []; }
  function sommes(L) { return L.reduce(function (s, l) { s.total += num(l.total); s.ticket += num(l.ticket); s.cnam += cnam(l); return s; }, { total: 0, ticket: 0, cnam: 0 }); }
  function majTotaux() {
    var L = retenues(), S = sommes(L), el = document.getElementById('nhTot');
    if (!el) return;
    el.innerHTML = L.length ? '<b>' + L.length + '</b> consultation(s) retenue(s) · Total ' + mt(S.total) + ' · Tickets ' + mt(S.ticket) + ' · <b>À la charge de la CNAM : ' + mt(S.cnam) + ' TND</b> · ' + Math.max(1, Math.ceil(L.length / LIGNES_PAR_PAGE)) + ' page(s)' : '';
    var vide = !L.length;
    var b1 = document.getElementById('nhPrint'), b2 = document.getElementById('nhTxt');
    if (b1) b1.disabled = vide; if (b2) b2.disabled = vide;
  }

  // ── Impression : formulaire CNAM, A4 paysage, 10 lignes par page ──
  function imprimer() {
    var L = retenues(), R = etat.R; if (!L.length) return;
    var pages = [], i;
    for (i = 0; i < L.length; i += LIGNES_PAR_PAGE) pages.push(L.slice(i, i + LIGNES_PAR_PAGE));
    var cumul = 0, html = '';
    pages.forEach(function (pg, n) {
      var report = cumul, S = sommes(pg); cumul += S.cnam;
      var derniere = n === pages.length - 1;
      var rows = pg.map(function (l) {
        return '<tr><td>' + dFr(l.date) + '</td><td>' + esc(l.iu) + '</td><td>' + esc(l.nom) + '</td><td>' + esc(l.qualite) + '</td><td>' + esc(l.apci) + '</td><td>' + esc(l.codeActe) + '</td><td>' + esc(l.cotation) + '</td><td class="n">' + mt(l.total) + '</td><td class="n">' + mt(l.ticket) + '</td><td class="n">' + mt(cnam(l)) + '</td><td>' + esc(l.codeTraitant) + '</td></tr>';
      });
      for (i = pg.length; i < LIGNES_PAR_PAGE; i++) rows.push('<tr>' + '<td></td>'.repeat(11) + '</tr>');
      html += '<section class="page">'
        + '<h1>NOTE D\'HONORAIRES DES CONSULTATIONS ET DES ACTES AMBULATOIRES EFFECTUÉS<br>PAR MÉDECIN CONVENTIONNÉ DANS LE CADRE DU TIERS PAYANT</h1>'
        + '<div class="ent"><div><b>Médecin :</b> ' + esc(R.medecin) + '</div><div><b>Code conventionnel :</b> ' + esc(R.codeConv) + '</div><div class="pg"><b>PAGE :</b> ' + (n + 1) + ' / ' + pages.length + '</div></div>'
        + '<div class="ent"><div><b>Période du</b> ' + dFr(etat.du) + ' <b>au</b> ' + dFr(etat.au) + '</div><div class="rep"><b>REPORT</b><span class="case">' + (n ? mt(report) : '') + '</span></div></div>'
        + '<table><colgroup>' + [8, 9, 16, 7, 7, 6, 6, 8, 9, 9, 11].map(function (w) { return '<col style="width:' + w + '%">'; }).join('') + '</colgroup><thead><tr><th rowspan="2" style="width:8%">Date des soins</th><th rowspan="2" style="width:9%">I.U de l\'assuré</th><th colspan="3">L\'identité du bénéficiaire</th><th colspan="2">Acte effectué</th><th rowspan="2" style="width:8%">MONTANT TOTAL</th><th rowspan="2" style="width:9%">Ticket modérateur perçu de l\'assuré</th><th rowspan="2" style="width:9%">Montant à la charge de la CNAM</th><th rowspan="2" style="width:11%">Code conventionnel du médecin traitant **</th></tr>'
        + '<tr><th style="width:15%">Prénom</th><th style="width:7%">Qualité*</th><th style="width:7%">Code APCI</th><th style="width:6%">Code acte</th><th style="width:6%">Cotation</th></tr></thead><tbody>' + rows.join('') + '</tbody>'
        + '<tfoot><tr><td colspan="9" class="lib">TOTAL À REPORTER</td><td class="n fort">' + mt(cumul) + '</td><td></td></tr>'
        + '<tr><td colspan="9" class="lib">Total à payer</td><td class="n fort">' + (derniere ? mt(cumul) : '') + '</td><td></td></tr></tfoot></table>'
        + '<p class="arr"><b>Arrêté le présent décompte à la somme de (en toutes lettres) :</b> ' + (derniere ? esc(montantEnLettres(cumul)) : '') + '</p>'
        + '<p class="nb">* assuré social, conjoint, enfant, père ou mère à charge.<br>** dans le cas où le malade (APCI) vous a été orienté par son médecin traitant (joindre la lettre de liaison).</p>'
        + '</section>';
    });
    var doc = '<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>Note d\'honoraires CNAM</title><style>'
      + '@page{size:A4 landscape;margin:9mm 10mm}*{box-sizing:border-box}body{margin:0;font-family:"Times New Roman",Times,serif;color:#000;font-size:10.5pt}'
      + '.page{page-break-after:always;padding:2mm 0}.page:last-child{page-break-after:auto}'
      + 'h1{text-align:center;font-size:12pt;margin:0 0 5mm;line-height:1.35}'
      + '.ent{display:flex;justify-content:space-between;align-items:center;margin:1.5mm 0}.ent>div{flex:1}.pg,.rep{text-align:right}'
      + '.case{display:inline-block;min-width:42mm;border:1px solid #000;padding:1mm 2mm;margin-left:3mm;text-align:right;min-height:6mm}'
      + 'table{width:100%;border-collapse:collapse;margin-top:3mm;table-layout:fixed}th,td{border:1px solid #000;padding:1.2mm 1.5mm;font-size:9.5pt;vertical-align:middle;overflow:hidden}'
      + 'th{font-weight:bold;text-align:center}tbody td{height:8.6mm}td.n{text-align:right;white-space:nowrap}td.lib{text-align:right;font-weight:bold;border-left:none}td.fort{font-weight:bold;border:2px solid #000}'
      + '.arr{margin:4mm 0 2mm;font-size:10.5pt}.nb{font-size:8.5pt;margin:2mm 0 0;border-top:1px solid #000;padding-top:1.5mm}'
      + '</style></head><body>' + html + '</body></html>';
    var f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
    document.body.appendChild(f);
    f.contentDocument.open(); f.contentDocument.write(doc); f.contentDocument.close();
    setTimeout(function () { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { toast('Impression impossible : ' + e.message, 'error'); } setTimeout(function () { f.remove(); }, 60000); }, 300);
    window.__nhDernierDoc = doc;
  }

  // ── Fichier de dépôt CNAM « medecins.txt » (enregistrements à longueur fixe) ──
  //  1 = entête du décompte (92 car.), 2 = facture (152 car.), 3 = ligne de facture (49 car.)
  //  N(n) : chiffres cadrés à droite, complétés par des zéros ; X(n) : texte cadré à gauche, complété par des espaces.
  //  Montants en millimes. Dates AAAAMMJJ.
  var LIENS = { 'Assuré': 0, 'Conjoint': 1, 'Enfant': 2, 'Père': 3, 'Mère': 4 };
  var sansAccent = function (v) { return String(v == null ? '' : v).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\x20-\x7E]/g, ' '); };
  var X = function (v, n) { return sansAccent(v).toUpperCase().slice(0, n).padEnd(n, ' '); };
  var N = function (v, n) { var d = String(v == null ? '' : v).replace(/\D/g, ''); return d.length > n ? d.slice(-n) : d.padStart(n, '0'); };
  var mil = function (v) { return Math.round(num(v) * 1000); };
  var aaaammjj = function (iso) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? m[1] + m[2] + m[3] : ''; };
  // Code médecin N(2)+N(8)+N(2) : « 12/12345678/34 », « 12 12345678 34 » ou 12 chiffres collés
  function code12(v) {
    var g = String(v || '').split(/\D+/).filter(Boolean);
    if (g.length === 3 && g[0].length <= 2 && g[1].length <= 8 && g[2].length <= 2) return g[0].padStart(2, '0') + g[1].padStart(8, '0') + g[2].padStart(2, '0');
    var d = g.join(''); return d.length === 12 ? d : null;
  }
  // Matricule assuré N(8)+N(2) : « 12345678/12 », « 12345678 12 » ou 10 chiffres collés
  function matricule10(v) {
    var g = String(v || '').split(/\D+/).filter(Boolean);
    if (g.length === 2 && g[0].length <= 8 && g[1].length <= 2) return g[0].padStart(8, '0') + g[1].padStart(2, '0');
    var d = g.join(''); return d.length === 10 && !/[A-Za-z]/.test(String(v)) ? d : null;
  }
  function fichierCnam() {
    var L = retenues(), R = etat.R, S = { total: 0, ticket: 0, cnam: 0 }, pb = [], bloquant = [];
    var codeMed = code12(R.codeConv);
    if (!codeMed) bloquant.push('Code conventionnel du médecin : 12 chiffres attendus (2 + 8 + 2), par ex. 12/12345678/34.');
    var depot = aaaammjj(R.depot) || aaaammjj(isoJour(new Date()));
    var ref = R.ref || etat.du.slice(0, 7).replace('-', '');
    var lignes2 = [], lignes3 = [];
    L.forEach(function (l, i) {
      var ordre = i + 1, qui = (l.nom || '?') + ' (' + dFr(l.date) + ')';
      var mat = matricule10(l.iu);
      if (!mat) pb.push(qui + ' : matricule de l’assuré à corriger (8 chiffres + clé de 2 chiffres)');
      var lien = LIENS.hasOwnProperty(l.qualite) ? LIENS[l.qualite] : 0;
      var rang = lien === 2 ? (parseInt(l.rang, 10) || 0) : 0;
      if (lien === 2 && !rang) pb.push(qui + ' : rang de l’enfant manquant');
      var ddn = aaaammjj(l.naissance);
      if (!ddn) pb.push(qui + ' : date de naissance manquante');
      var apci = String(l.apci || '').replace(/\D/g, '');
      if (apci.length > 4) pb.push(qui + ' : code APCI trop long (4 chiffres)');
      // Code médecin de famille : celui saisi sur la ligne, sinon celui du médecin (médecin de famille du patient)
      var traitant = String(l.codeTraitant || '').trim() ? code12(l.codeTraitant) : (codeMed || '');
      if (traitant === null) { pb.push(qui + ' : code du médecin de famille à corriger (12 chiffres)'); traitant = codeMed || ''; }
      if (!String(l.codeActe || '').trim()) pb.push(qui + ' : code acte manquant');
      var tot = mil(l.total), tic = mil(l.ticket), cn = Math.max(0, tot - tic);
      S.total += tot; S.ticket += tic; S.cnam += cn;
      lignes2.push('2' + N(ordre, 5) + (l.caisse === 'CNRPS' ? '2' : '1') + N(mat || '', 10) + String(lien) + N(rang, 2)
        + X(l.nom, 60) + N(ddn, 8) + N(traitant, 12) + N(aaaammjj(l.date), 8)
        + N(tot, 10) + N(tot, 10) + N(tic, 10) + N(cn, 10) + N(apci, 4));
      lignes3.push('3' + N(ordre, 5) + X(l.codeActe, 10) + N(tot, 10) + N(tic, 10) + 'N' + N('', 12));
    });
    var entete = '1' + (codeMed || N('', 12)) + depot + N(aaaammjj(etat.du), 8) + N(aaaammjj(etat.au), 8)
      + X(ref, 20) + N(L.length, 5) + N(S.total, 10) + N(S.ticket, 10) + N(S.cnam, 10);
    // Ordre : entête, puis chaque facture suivie de sa ligne
    var out = [entete];
    lignes2.forEach(function (f, i) { out.push(f, lignes3[i]); });
    return { texte: out.join('\r\n') + '\r\n', problemes: pb, bloquant: bloquant, nb: L.length };
  }
  function enregistrerCnam() {
    var f = fichierCnam();
    window.__nhDernierCnam = f;
    if (f.bloquant.length) { alert('Fichier CNAM non créé :\n\n• ' + f.bloquant.join('\n• ') + '\n\nCorrigez le champ « Code conventionnel » en haut.'); return; }
    if (f.problemes.length && !confirm('Informations à vérifier avant le dépôt (' + f.problemes.length + ') :\n\n• ' + f.problemes.slice(0, 15).join('\n• ')
      + (f.problemes.length > 15 ? '\n• … et ' + (f.problemes.length - 15) + ' autre(s)' : '') + '\n\nLes champs manquants seront remplis par des zéros. Enregistrer quand même ?')) return;
    var blob = new Blob([f.texte], { type: 'text/plain' });   // ASCII, sans BOM
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'medecins.txt';
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    toast('Fichier CNAM enregistré : medecins.txt (' + f.nb + ' facture(s)).');
  }

  window.ouvrirNoteHonoraires = ouvrir;
})();
