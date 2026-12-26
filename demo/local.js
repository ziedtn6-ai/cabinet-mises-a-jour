/* ═══════════════════════════════════════════════════════════════════
   Version locale « sans IA » — chargée APRÈS le code de l'application.
   Les fonctions qui envoyaient des données à un service en ligne
   (Claude, Gemini, OCR.space, outils hébergés) sont neutralisées :
   aucune donnée de patient ne quitte le cabinet.
   L'OCR des bilans reste disponible : Tesseract tourne sur le PC.
   ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  // Saisie d'un texte (remplace window.prompt(), absent de l'application de bureau Electron).
  // cabDemander(message, défaut) → Promise : le texte saisi, ou null si l'utilisateur annule.
  window.cabDemander = function (message, defaut) {
    return new Promise(function (fin) {
      var multi = /\n/.test(String(defaut || ''));
      var o = document.createElement('div');
      o.style.cssText = 'position:fixed;inset:0;z-index:2147483600;background:rgba(15,23,42,.42);display:flex;align-items:center;justify-content:center;font-family:inherit';
      o.innerHTML = '<div role="dialog" aria-modal="true" style="background:#fff;color:#0f172a;border-radius:16px;padding:20px 22px;width:min(' + (multi ? 620 : 480) + 'px,92vw);box-shadow:0 30px 80px rgba(0,0,0,.28)">'
        + '<div class="cabd-m" style="white-space:pre-wrap;font-size:14px;line-height:1.45;margin-bottom:12px;max-height:46vh;overflow:auto"></div>'
        + (multi ? '<textarea class="cabd-v" rows="8" style="width:100%;box-sizing:border-box;padding:9px 11px;border:1.5px solid #cbd5e1;border-radius:9px;font:inherit;font-size:14px;resize:vertical"></textarea>'
                 : '<input class="cabd-v" autocomplete="off" style="width:100%;box-sizing:border-box;padding:9px 11px;border:1.5px solid #cbd5e1;border-radius:9px;font:inherit;font-size:14px">')
        + '<div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px"><button type="button" class="cabd-non" style="border:0;border-radius:9px;padding:8px 18px;font:600 14px inherit;cursor:pointer;background:#eef2f7;color:#16205a">Annuler</button>'
        + '<button type="button" class="cabd-oui" style="border:0;border-radius:9px;padding:8px 18px;font:600 14px inherit;cursor:pointer;background:#16205a;color:#fff">OK</button></div></div>';
      document.body.appendChild(o);
      o.querySelector('.cabd-m').textContent = String(message == null ? '' : message);
      var v = o.querySelector('.cabd-v'); v.value = defaut == null ? '' : String(defaut);
      var finir = function (r) { document.removeEventListener('keydown', clavier, true); o.remove(); fin(r); };
      var clavier = function (e) {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finir(null); }
        else if (e.key === 'Enter' && (!multi || e.ctrlKey || e.metaKey)) { e.preventDefault(); e.stopPropagation(); finir(v.value); }
      };
      document.addEventListener('keydown', clavier, true);
      o.querySelector('.cabd-oui').onclick = function () { finir(v.value); };
      o.querySelector('.cabd-non').onclick = function () { finir(null); };
      setTimeout(function () { v.focus(); if (!multi) v.select(); }, 30);
    });
  };

  var MSG = 'Fonction non disponible dans la version locale : aucune donnée ne quitte le cabinet.';
  function avertir() { if (typeof showToast === 'function') showToast(MSG, 'info'); else alert(MSG); }

  var NEUTRALISEES = {
    // IA générative
    dgAnalyseIA: function () { avertir(); },
    cmDgAnalyseIA: function () { avertir(); },
    egCallClaude: function (_prompt, resId) {
      var el = resId && document.getElementById(resId);
      if (el) { el.classList && el.classList.remove('eg-cursor'); el.textContent = MSG; }
    },
    // OCR en ligne (secours) : désactivé, l'OCR local Tesseract reste actif
    _ocrSpace: function () { return Promise.reject(new Error('OCR en ligne désactivé (version locale)')); },
    // Outils hébergés en ligne (à intégrer plus tard dans le logiciel)
    openMedClinique: function () { avertir(); },
    openOrdokine: function () { avertir(); },
    openRxinsuline: function () { avertir(); },
    openOutils: function () { avertir(); },
  };
  Object.keys(NEUTRALISEES).forEach(function (nom) {
    try { window[nom] = NEUTRALISEES[nom]; } catch (e) {}
  });

  // ── Bouton « Sauvegarde » du menu : sauvegarde CHIFFRÉE (plus d'export en clair) ──
  // L'ancien bouton téléchargeait toutes les données en JSON lisible. Ici il lance la même
  // sauvegarde chiffrée que la sauvegarde quotidienne (+ copie sur la clé USB si configurée).
  window.sauvegarderDonnees = async function (silencieux) {
    var t = function (m, k) { if (typeof showToast === 'function') showToast(m, k); };
    var C = window.__CABINET__ || {};
    if (!C.token) return;
    try {
      var r = await fetch('/local/v1/backup', { method: 'POST', headers: { Authorization: 'Bearer ' + C.token } });
      var j = await r.json().catch(function () { return null; });
      if (!r.ok) throw new Error((j && j.message) || ('Erreur ' + r.status));
      var res = Array.isArray(j) ? j : (j && j.results) || [];
      var exts = res.slice(1), ko = exts.filter(function (x) { return !x.ok; }).length;
      var ext = !exts.length ? '' : !ko ? ' et copiée hors du PC (' + exts.length + ' destination' + (exts.length > 1 ? 's' : '') + ')' : ' — ⚠️ ' + ko + ' copie(s) hors du PC impossible(s) (clé USB branchée ?)';
      if (!silencieux) t('🔒 Sauvegarde chiffrée effectuée' + ext + '.', ko ? 'warning' : 'success');
      verifierRappelSauvegarde();
    } catch (e) { t('Sauvegarde impossible : ' + e.message, 'error'); }
  };
  // ── Rappel : aucune copie hors du PC (clé USB, Google Drive) ou copie en retard ──
  // Bandeau discret pour le médecin, sur le poste principal ; « Plus tard » le masque 24 h.
  async function verifierRappelSauvegarde() {
    var C = window.__CABINET__ || {};
    if (!C.token || (window.__CABINET_ROLE__ || 'medecin') !== 'medecin') return;
    try {
      var r = await fetch('/local/v1/backup', { headers: { Authorization: 'Bearer ' + C.token } }); if (!r.ok) return;
      var b = await r.json(), el = document.getElementById('cabRappelSauv');
      var masque = 0; try { masque = +localStorage.getItem('cab_rappel_sauv') || 0; } catch (e) {}
      if (!b.rappel || Date.now() < masque) { if (el) el.remove(); return; }
      if (el) return;
      var aucune = !(b.destinations || []).length;
      el = document.createElement('div'); el.id = 'cabRappelSauv';
      el.style.cssText = 'position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:99990;background:#fff7ed;border:1px solid #fdba74;color:#7c2d12;border-radius:14px;padding:12px 16px;box-shadow:0 10px 30px rgba(0,0,0,.15);display:flex;gap:12px;align-items:center;font-size:14px;max-width:min(760px,94vw)';
      el.innerHTML = '<span style="font-size:22px">💾</span><div style="flex:1"><b>' + (aucune ? 'Vos dossiers ne sont sauvegardés que sur ce PC.' : 'Une copie de sauvegarde hors du PC est en retard.') + '</b><br>'
        + (aucune ? 'En cas de vol, de panne ou de virus, tout serait perdu. Ajoutez une clé USB ou votre Google Drive (2 minutes).' : 'Rebranchez la clé USB ou vérifiez la synchronisation de Google Drive.') + '</div>'
        + '<button id="cabRappelOk" style="border:0;background:#c2410c;color:#fff;border-radius:10px;padding:9px 14px;font-weight:700;cursor:pointer">Régler</button><button id="cabRappelPlusTard" style="border:0;background:transparent;color:#7c2d12;cursor:pointer;text-decoration:underline">Plus tard</button>';
      document.body.appendChild(el);
      document.getElementById('cabRappelOk').onclick = function () { location.href = '/admin.html#sauvegardes'; };
      document.getElementById('cabRappelPlusTard').onclick = function () { try { localStorage.setItem('cab_rappel_sauv', String(Date.now() + 24 * 3600 * 1000)); } catch (e) {} el.remove(); };
    } catch (e) {}
  }
  window.verifierRappelSauvegarde = verifierRappelSauvegarde;
  setTimeout(verifierRappelSauvegarde, 8000);
  setInterval(verifierRappelSauvegarde, 3 * 3600 * 1000);
  (function () {
    var lier = function () { var el = document.getElementById('navSauvegarde'); if (el) el.title = 'Sauvegarde chiffrée maintenant (restauration : Administration › Sauvegardes)'; else setTimeout(lier, 1500); };
    lier();
  })();

  // ── DCI d'un médicament prescrit (interactions) : correspondance stricte ──
  // 1) liste de l'application (MED_DB) sur le nom exact ; 2) catalogue local (DCI reconstituée).
  var dciCache = new Map();
  var nrm = function (x) { return String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); };
  window._resolveDCI = async function (nomCommercial) {
    if (!nomCommercial) return null;
    var brut = String(nomCommercial).trim(); if (dciCache.has(brut)) return dciCache.get(brut);
    var q = nrm(brut), mot = q.split(/[^a-z0-9-]+/)[0], dci = null;
    if (typeof MED_DB !== 'undefined' && mot.length > 2) {
      var m = MED_DB.find(function (x) { var nx = nrm(x.nom); return nx === q || nx.split(/[^a-z0-9-]+/)[0] === mot; });
      if (m && m.generique) dci = m.generique;
    }
    if (!dci && typeof sb !== 'undefined' && mot.length > 1) {
      try {
        var r = await sb.from('medicaments_tn').select('nom_commercial,dci').ilike('nom_commercial', brut.split(/\s+/)[0] + '%').not('dci', 'is', null).limit(20);
        var rows = (r && r.data) || [];
        var exact = rows.find(function (x) { return q.indexOf(nrm(x.nom_commercial)) === 0; });
        dci = (exact || rows[0] || {}).dci || null;
      } catch (e) { /* silencieux */ }
    }
    dciCache.set(brut, dci); return dci;
  };

  // Cartes 3D en fenêtre flottante et courbes des constantes au survol : faites par la page elle-même
  // (version de Zied du 3 déc. 2026) ; les anciens modules commerciaux sont retirés pour éviter les doublons.

  // ── Note d'honoraires CNAM (tiers payant, médecin de famille) : module à part ──
  var DENTISTE = ((window.__CAB_PROFIL__ || {}).typeCabinet === 'dentiste');
  if ((window.__CABINET_ROLE__ || 'medecin') === 'medecin' && !DENTISTE) {
    var sh = document.createElement('script'); sh.src = '/honoraires.js'; document.body.appendChild(sh);
  }
  // ── Cabinet dentaire : schéma dentaire, plans de traitement, devis, paiements, relevé CNAM ──
  if (DENTISTE) { var sd = document.createElement('script'); sd.src = '/dentaire.js'; document.body.appendChild(sd); }
  // ── Taille du texte : boutons A− A A+ dans la barre latérale (réglage mémorisé sur ce poste) ──
  var sa = document.createElement('script'); sa.src = '/affichage.js'; document.body.appendChild(sa);
  // ── Mode discret : confidentialité d'écran (code qui masque ~30 % des consultations) — tous les médecins ──
  if ((window.__CABINET_ROLE__ || 'medecin') === 'medecin') { var smd = document.createElement('script'); smd.src = '/masquage.js'; document.body.appendChild(smd); }
  // ── Bulletin Reco : accès mobile (QR + lien) pour écouter les recos de sa spécialité — tous les médecins ──
  if ((window.__CABINET_ROLE__ || 'medecin') === 'medecin') { var sbr = document.createElement('script'); sbr.src = '/bulletin-reco.js'; document.body.appendChild(sbr); }
  // ── Import de fiches papier : joindre une image/scan ou importer un fichier Word — tous les médecins ──
  if ((window.__CABINET_ROLE__ || 'medecin') === 'medecin') { var sif = document.createElement('script'); sif.src = '/import-fiche.js'; document.body.appendChild(sif); }
  // ── Cabinet de chirurgie : parcours du patient opéré, programme opératoire, compte rendu, suivi post-opératoire ──
  var CHIRURGIEN = ((window.__CAB_PROFIL__ || {}).typeCabinet === 'chirurgien');
  if (CHIRURGIEN) {
    // Modèles de comptes rendus par spécialité, puis la version chirurgie (dans cet ordre)
    var sm = document.createElement('script'); sm.src = '/chirurgie-modeles.js';
    sm.onload = sm.onerror = function () { var sc = document.createElement('script'); sc.src = '/chirurgie.js'; document.body.appendChild(sc); };
    document.body.appendChild(sm);
  }
  // ── Cabinet d'hépato-gastro-entérologie : endoscopies, anatomopathologie, surveillance, hépatologie, MICI, H. pylori ──
  var PROF = window.__CAB_PROFIL__ || {};
  var GASTRO = (PROF.typeCabinet || 'medecin') === 'medecin' && /gastro|h[ée]pato|endoscop/i.test(PROF.specialite || '');
  window.__CAB_GASTRO__ = GASTRO;
  if (GASTRO) { var sg = document.createElement('script'); sg.src = '/gastro.js'; document.body.appendChild(sg); }
  // ── Premier démarrage guidé, visite guidée et cabinet de démonstration ──
  if ((window.__CABINET_ROLE__ || 'medecin') === 'medecin') { var sv = document.createElement('script'); sv.src = '/visite.js'; document.body.appendChild(sv); }
  // ── Cabinet d'oncologie médicale : protocoles et cures, doses, toxicités, marqueurs, RCP, hôpital de jour ──
  var ONCO = (PROF.typeCabinet || 'medecin') === 'medecin' && /oncolog|canc[ée]rolog/i.test(PROF.specialite || '');
  window.__CAB_ONCO__ = ONCO;
  if (ONCO) { var so = document.createElement('script'); so.src = '/onco.js'; document.body.appendChild(so); }
  // ── Cabinet de gynécologie-obstétrique : suivi de grossesse, échographies, dépistages, contraception (version médicale ou chirurgie) ──
  // ── Cabinet d'ophtalmologie (spécialité chirurgicale) : examen ophtalmique, dossier, calculettes, fiches propres ──
  var OPHTA = (PROF.typeCabinet || 'medecin') !== 'dentiste' && /ophtalmolog|ophtalmo/i.test(PROF.specialite || '');
  window.__CAB_OPHTA__ = OPHTA;
  if (OPHTA) { var soph = document.createElement('script'); soph.src = '/ophtalmo.js'; document.body.appendChild(soph); }
  var GYNECO = (PROF.typeCabinet || 'medecin') !== 'dentiste' && /gyn[ée]co|obst[ée]tri/i.test(PROF.specialite || '');
  window.__CAB_GYNECO__ = GYNECO;
  if (GYNECO) { var sgy = document.createElement('script'); sgy.src = '/gyneco.js'; document.body.appendChild(sgy); }
  // ── Cabinet de psychiatrie : échelles, risque suicidaire, surveillance des traitements, injections retard, psychothérapie ──
  var PSY = (PROF.typeCabinet || 'medecin') === 'medecin' && /psychiatr/i.test(PROF.specialite || '');
  window.__CAB_PSY__ = PSY;
  if (PSY) { var sp = document.createElement('script'); sp.src = '/psy.js'; document.body.appendChild(sp); }
  // ── 1.5.21 : fiche de spécialité dans la base chiffrée (cardiologie, pédiatrie) : { dossier, mesures }, une ligne par patient ──
  // Avant, les mesures restaient dans le navigateur de ce poste (hors sauvegarde) et le dossier n'était enregistré nulle part.
  window.cabFicheSpecialite = function (table, prefixe) {
    var file = Promise.resolve();
    var q = async function (req) { var r = await req; if (r && r.error) throw new Error(r.error.message || 'erreur de la base'); return r ? r.data : null; };
    function anciennes(pid) { try { var a = JSON.parse(localStorage.getItem(prefixe + pid) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
    var signe = function (m) { return JSON.stringify(Object.keys(m).filter(function (k) { return m[k] != null; }).sort().map(function (k) { return [k, m[k]]; })); };
    var trier = function (L) { return L.sort(function (x, y) { return (x.date || '') < (y.date || '') ? -1 : (x.date || '') > (y.date || '') ? 1 : 0; }); };
    function fusionner(L, ajout) {
      var vus = {}; L.forEach(function (m) { vus[signe(m)] = 1; });
      ajout.forEach(function (m) { if (m && typeof m === 'object' && !vus[signe(m)]) { vus[signe(m)] = 1; L.push(m); } });
      return trier(L);
    }
    function sauver(f) {
      file = file.catch(function () {}).then(function () {
        return q(sb.from(table).upsert({ id: f.patient_id, patient_id: f.patient_id, dossier: f.dossier, mesures: f.mesures, maj: new Date().toISOString() }));
      });
      return file;
    }
    async function lire(pid) {
      await file.catch(function () {});
      var l = ((await q(sb.from(table).select('*').eq('patient_id', pid))) || [])[0] || {};
      var f = { patient_id: pid, dossier: l.dossier && typeof l.dossier === 'object' ? l.dossier : {}, mesures: Array.isArray(l.mesures) ? l.mesures : [] };
      var a = anciennes(pid);
      if (a.length) {
        fusionner(f.mesures, a);
        try { await sauver(f); localStorage.removeItem(prefixe + pid); }   // effacées du navigateur seulement une fois dans la base
        catch (e) { console.warn('Mesures gardées sur ce poste en attendant :', e.message); }
      }
      return f;
    }
    // Au démarrage : reprendre d'un coup toutes les mesures gardées sur ce poste, pour qu'elles soient dans la prochaine sauvegarde
    async function reprendre() {
      var cles = []; for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k && k.indexOf(prefixe) === 0) cles.push(k); }
      for (var j = 0; j < cles.length; j++) {
        var pid = cles[j].slice(prefixe.length), p = typeof _patientParId === 'function' ? _patientParId(pid) : null;
        if (p) { try { await lire(p.id); } catch (e) { console.warn('Reprise de ' + cles[j] + ' :', e.message); } }
      }
    }
    var essais = 0, it = setInterval(function () {
      if (typeof patients !== 'undefined' && patients.length) { clearInterval(it); reprendre(); } else if (++essais > 60) clearInterval(it);
    }, 1000);
    return { lire: lire, sauver: sauver, fusionner: fusionner, trier: trier };
  };
  if ((window.__CABINET_ROLE__ || 'medecin') === 'medecin') { var sbr = document.createElement('script'); sbr.src = '/brouillon.js'; document.body.appendChild(sbr); }
  // ── Cabinet de cardiologie : examen cardiovasculaire/ECG mis en avant, dossier, scores (CHA₂DS₂-VASc, HAS-BLED, NYHA, clairance), fiches propres ──
  var CARDIO = (PROF.typeCabinet || 'medecin') !== 'dentiste' && /cardiolog/i.test(PROF.specialite || '');
  window.__CAB_CARDIO__ = CARDIO;
  if (CARDIO) { var scd = document.createElement('script'); scd.src = '/cardio.js'; document.body.appendChild(scd); }
  // ── Cabinet de pneumologie : EFR, BPCO, asthme, sommeil, tabac, tuberculose, nodule, oxygène et VNI, comptes rendus ──
  var PNEUMO = (PROF.typeCabinet || 'medecin') === 'medecin' && /pneumolog/i.test(PROF.specialite || '');
  window.__CAB_PNEUMO__ = PNEUMO;
  if (PNEUMO) { var spn = document.createElement('script'); spn.src = '/pneumo.js'; document.body.appendChild(spn); }
  // ── Cabinet de pédiatrie : examen pédiatrique dédié (croissance, DPM, vaccinal), dossier, scores (posologie au poids, BSA, Westley), fiches propres ──
  var PEDIA = (PROF.typeCabinet || 'medecin') === 'medecin' && /p[ée]diatr/i.test(PROF.specialite || '');
  window.__CAB_PEDIA__ = PEDIA;
  if (PEDIA) {
    // Charger d'abord les références de croissance OMS (percentiles), puis le module pédiatrie.
    var soms = document.createElement('script'); soms.src = '/who-lms.js';
    soms.onload = soms.onerror = function () { var spd = document.createElement('script'); spd.src = '/pediatrie.js'; document.body.appendChild(spd); };
    document.body.appendChild(soms);
  }

  // ── MedActu : veille médicale (site en ligne, sans résumeur IA) ──
  // Le site s'affiche dans un cadre isolé : il ne peut lire aucune donnée de l'application.
  var MEDACTU_URL = 'https://medicours.pages.dev/';
  window.openMedActu = function () {
    var ov = document.getElementById('medactuOverlay'), fr = document.getElementById('medactuFrame');
    if (!ov || !fr) return;
    if (!navigator.onLine) { if (typeof showToast === 'function') showToast('MedActu nécessite une connexion Internet.', 'warning'); return; }
    fr.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox');
    fr.setAttribute('referrerpolicy', 'no-referrer');
    ov.classList.add('open');
    if (!fr.src || fr.src === 'about:blank') fr.src = MEDACTU_URL;
  };
  // L'overlay passe devant les boutons flottants (z-index 9000)
  (function () { var st = document.createElement('style'); st.textContent = '.medactu-overlay{z-index:9500}'; document.head.appendChild(st); })();
  window.closeMedActu = function () {
    var ov = document.getElementById('medactuOverlay'); if (ov) ov.classList.remove('open');
  };
  ['resumeArticleMedActu', 'copyResumeMedActu', 'openMedActuKeyModal', 'closeMedActuKeyModal', 'saveMedActuGeminiKey']
    .forEach(function (n) { try { window[n] = function () {}; } catch (e) {} });

  // ── Modules retirés de la version commerciale : Holter ECG, MAPA ; Anamnèse pour le médecin (toutes licences valides) ──
  var OFFRE = window.__CAB_OFFRE__ || {};
  var PRO = OFFRE.ecriture !== false && (window.__CABINET_ROLE__ || 'medecin') === 'medecin';
  window.__CAB_PRO__ = PRO;
  var RETIRES = ['mapa', 'holter'];
  if (typeof window.switchConsultTab === 'function') {
    var origSwitch = window.switchConsultTab;
    window.switchConsultTab = function (t) { if (RETIRES.indexOf(t) !== -1) t = 'form'; return origSwitch.apply(this, [t].concat([].slice.call(arguments, 1))); };
  }
  if (!PRO) ['anamneseDockBasculer', 'anamneseDockOuvrir'].forEach(function (n) { if (typeof window[n] === 'function') window[n] = function () {}; });

  // ── Tarifs paramétrables (Administration › Tarifs) ──
  var PARAMS = window.__CAB_PARAMS__ || { tarifs: { base: [], actes: [] }, rubriquesSortie: [] };
  function eHtml(x) { return String(x == null ? '' : x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); }
  function rendreTarifs() {
    var zb = document.getElementById('tarifsBase'), za = document.getElementById('tarifsActes');
    if (zb) zb.innerHTML = (PARAMS.tarifs.base || []).map(function (t) {
      return '<button type="button" onclick="acteToggle(this,' + Number(t.p) + ')" class="cprix-btn acte-base" data-acte="base" data-val="' + Number(t.p) + '">' + eHtml(t.l) + ' · ' + Number(t.p) + '</button>';
    }).join('');
    if (za) za.innerHTML = (PARAMS.tarifs.actes || []).map(function (t) {
      return '<button type="button" onclick="acteToggle(this,' + Number(t.p) + ')" class="cprix-btn acte-add" data-acte="add" data-val="' + Number(t.p) + '">' + eHtml(t.l) + ' · ' + Number(t.p) + '</button>';
    }).join('');
  }
  rendreTarifs();

  // ── Caisse : rubriques de sortie personnalisées ──
  function rendreRubriques() {
    var z = document.getElementById('caisseChipsPerso');
    if (!z) return;
    z.innerHTML = (PARAMS.rubriquesSortie || []).map(function (r) {
      return '<button class="caisse-sortie-chip" onclick="caisseSortieChip(' + eHtml(JSON.stringify(r)) + ',this)" oncontextmenu="event.preventDefault();caisseRetirerRubrique(' + eHtml(JSON.stringify(r)) + ')" title="Clic droit pour retirer">🏷️ ' + eHtml(r) + '</button>';
    }).join('');
  }
  function enregistrerParams(maj) {
    var C = window.__CABINET__ || {};
    return fetch('/local/v1/parametres', { method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + C.token }, body: JSON.stringify(maj) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.message || 'Erreur'); return j; }); })
      .then(function (j) { PARAMS = j; window.__CAB_PARAMS__ = j; return j; });
  }
  window.caisseAjouterRubrique = async function () {
    var nom = await window.cabDemander('Nom de la nouvelle rubrique de sortie (ex. Salaire, Électricité, Ménage…) :', '');
    if (!nom || !nom.trim()) return;
    var liste = (PARAMS.rubriquesSortie || []).concat([nom.trim()]);
    enregistrerParams({ rubriquesSortie: liste }).then(function () { rendreRubriques(); if (typeof showToast === 'function') showToast('Rubrique « ' + nom.trim() + ' » ajoutée', 'success'); })
      .catch(function (e) { alert(e.message); });
  };
  window.caisseRetirerRubrique = function (nom) {
    if (!confirm('Retirer la rubrique « ' + nom + ' » ? (les sorties déjà enregistrées ne changent pas)')) return;
    enregistrerParams({ rubriquesSortie: (PARAMS.rubriquesSortie || []).filter(function (r) { return r !== nom; }) }).then(rendreRubriques).catch(function (e) { alert(e.message); });
  };
  rendreRubriques();

  // ── Médicaments chroniques : ajout rapide d'un médicament ──
  window.chroniqueAjouterOuvrir = function () {
    var p = (typeof patients !== 'undefined' && typeof currentPatientIdx !== 'undefined') ? patients[currentPatientIdx] : null;
    if (!p) return;
    var old = document.getElementById('chroAjoutModal'); if (old) old.remove();
    var noms = [];
    try { if (typeof MED_DB !== 'undefined') noms = MED_DB.map(function (m) { return m.nom; }); } catch (e) {}
    var m = document.createElement('div');
    m.id = 'chroAjoutModal';
    m.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,.35);z-index:10050;display:flex;align-items:center;justify-content:center';
    m.innerHTML = '<div style="background:#fff;border-radius:14px;padding:20px 22px;width:440px;max-width:92vw;box-shadow:0 20px 60px rgba(0,0,0,.2);font-family:inherit">' +
      '<div style="font-size:16px;font-weight:700;color:#7b5ea7;margin-bottom:12px">💊 Ajouter un médicament chronique</div>' +
      '<label style="font-size:12px;font-weight:600;display:block;margin-bottom:4px">Médicament</label>' +
      '<input id="chroNom" list="chroNoms" class="form-input" style="width:100%;box-sizing:border-box" placeholder="Ex. Amlodipine 5mg">' +
      '<datalist id="chroNoms">' + noms.map(function (n) { return '<option value="' + eHtml(n) + '">'; }).join('') + '</datalist>' +
      '<label style="font-size:12px;font-weight:600;display:block;margin:10px 0 4px">Posologie</label>' +
      '<input id="chroPoso" class="form-input" style="width:100%;box-sizing:border-box" placeholder="Ex. 1 cp le matin">' +
      '<div style="font-size:11.5px;color:#667085;margin-top:8px">Liste actuelle : ' + (eHtml(p.traitementCours) || '<i>aucun</i>') + '</div>' +
      '<div style="display:flex;justify-content:flex-end;gap:8px;margin-top:16px">' +
      '<button class="btn-ghost" id="chroAnnuler">Annuler</button><button class="btn-primary" id="chroOk" style="background:#7b5ea7">Ajouter</button></div></div>';
    document.body.appendChild(m);
    var nomEl = document.getElementById('chroNom'), posoEl = document.getElementById('chroPoso');
    nomEl.addEventListener('change', function () {
      if (posoEl.value) return;
      try { var med = MED_DB.find(function (x) { return x.nom === nomEl.value; }); if (med && med.dose) posoEl.value = med.dose; } catch (e) {}
    });
    document.getElementById('chroAnnuler').onclick = function () { m.remove(); };
    m.addEventListener('click', function (e) { if (e.target === m) m.remove(); });
    document.getElementById('chroOk').onclick = function () {
      var nom = nomEl.value.trim(); if (!nom) { nomEl.focus(); return; }
      var ligne = nom + (posoEl.value.trim() ? ' — ' + posoEl.value.trim() : '');
      var actuel = String(p.traitementCours || '').trim();
      var deja = actuel.split(/\r?\n|;/).some(function (l) { return l.trim().toLowerCase().indexOf(nom.toLowerCase()) === 0; });
      if (deja && !confirm(nom + ' figure déjà dans la liste. L\'ajouter quand même ?')) return;
      var texte = actuel ? actuel + '\n' + ligne : ligne;
      setTraitementChronique(p.id, texte);
      p.traitementCours = texte;
      var el = document.getElementById('consultTraitementChronique');
      if (el) el.textContent = texte;
      m.remove();
      if (typeof showToast === 'function') showToast('💊 ' + nom + ' ajouté aux médicaments chroniques', 'success');
    };
    setTimeout(function () { nomEl.focus(); }, 50);
  };

  // ── Certificats : recherche de patient rapide (nom, prénom dans n'importe quel ordre, téléphone, âge) ──
  function norm(x) { return String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }
  function derniereVisite(p) {
    var d = '';
    (p.consultations || []).forEach(function (c) { var v = c.dateISO || c.date_iso || ''; if (v > d) d = v; });
    return d || String(p.created_at || '').slice(0, 10);
  }
  function chercherPatients(q) {
    var liste = (typeof patients !== 'undefined' ? patients : []).slice();
    var nq = norm(q).trim();
    var chiffres = q.replace(/\D/g, '');
    if (!nq) return liste.sort(function (a, b) { return derniereVisite(b).localeCompare(derniereVisite(a)); }).slice(0, 8);
    var toks = nq.split(/\s+/).filter(Boolean);
    var res = [];
    liste.forEach(function (p) {
      var nom = norm(p.name), mots = nom.split(/[\s'-]+/), tel = String(p.phone || '').replace(/\D/g, '');
      var score = 0;
      var tousMots = toks.every(function (t) { return mots.some(function (m) { return m.indexOf(t) === 0; }) || (/^\d+$/.test(t) && (tel.indexOf(t) !== -1 || String(p.age) === t)); });
      if (nom.indexOf(nq) === 0) score = 100;
      else if (tousMots) score = 80;
      else if (nom.indexOf(nq) !== -1) score = 50;
      else if (chiffres.length >= 3 && tel.indexOf(chiffres) !== -1) score = 40;
      if (score) res.push({ p: p, s: score, d: derniereVisite(p) });
    });
    return res.sort(function (a, b) { return b.s - a.s || b.d.localeCompare(a.d) || a.p.name.localeCompare(b.p.name, 'fr'); }).slice(0, 12).map(function (r) { return r.p; });
  }
  function surligner(nom, q) {
    var out = eHtml(nom), toks = norm(q).trim().split(/\s+/).filter(function (t) { return t && !/^\d+$/.test(t); });
    if (!toks.length) return out;
    var n = norm(nom), marques = new Array(nom.length).fill(false);
    toks.forEach(function (t) { var re = new RegExp('(^|[\\s\'-])' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), m; while ((m = re.exec(n))) { var st = m.index + m[1].length; for (var k = st; k < st + t.length; k++) marques[k] = true; } });
    var r = '', ouvert = false;
    for (var i = 0; i < nom.length; i++) { if (marques[i] && !ouvert) { r += '<b>'; ouvert = true; } if (!marques[i] && ouvert) { r += '</b>'; ouvert = false; } r += eHtml(nom[i]); }
    return r + (ouvert ? '</b>' : '');
  }
  function ameliorerSelectPatient(selectId) {
    var sel = document.getElementById(selectId);
    if (!sel) return;
    var zone = document.getElementById(selectId + '__rech');
    if (!zone) {
      zone = document.createElement('div');
      zone.id = selectId + '__rech';
      zone.className = 'rp-zone';
      zone.innerHTML = '<input class="form-input rp-input" type="text" autocomplete="off" placeholder="🔎 Nom, prénom, téléphone ou âge…">' +
        '<div class="rp-choisi" style="display:none"></div><div class="rp-liste" style="display:none"></div>';
      sel.parentNode.insertBefore(zone, sel);
      sel.style.display = 'none';
      var inp = zone.querySelector('.rp-input'), liste = zone.querySelector('.rp-liste'), choisi = zone.querySelector('.rp-choisi');
      var idx = -1, items = [];
      var choisir = function (p) {
        sel.value = String(p.id);
        if (sel.value !== String(p.id)) { var o = document.createElement('option'); o.value = p.id; o.textContent = p.name; sel.appendChild(o); sel.value = String(p.id); }
        sel.dispatchEvent(new Event('change', { bubbles: true }));
        choisi.innerHTML = '<span>👤 <b>' + eHtml(p.name) + '</b> — ' + eHtml(p.age) + ' ans' + (p.phone ? ' · ' + eHtml(p.phone) : '') + '</span><button type="button" title="Changer de patient">✕</button>';
        choisi.style.display = 'flex'; inp.style.display = 'none'; liste.style.display = 'none';
        choisi.querySelector('button').onclick = function () { sel.value = ''; sel.dispatchEvent(new Event('change', { bubbles: true })); choisi.style.display = 'none'; inp.style.display = ''; inp.value = ''; inp.focus(); };
      };
      var afficher = function () {
        items = chercherPatients(inp.value); idx = items.length ? 0 : -1;
        var titre = inp.value.trim() ? '' : '<div class="rp-titre">Patients vus récemment</div>';
        liste.innerHTML = items.length ? titre + items.map(function (p, i) {
          var d = derniereVisite(p);
          return '<div class="rp-item' + (i === idx ? ' actif' : '') + '" data-i="' + i + '"><span>' + surligner(p.name, inp.value) + '</span><small>' + eHtml(p.age) + ' ans' + (p.sex ? ' · ' + (p.sex === 'F' ? 'F' : 'M') : '') + (p.phone ? ' · ' + eHtml(p.phone) : '') + (d ? ' · vu le ' + d.split('-').reverse().join('/') : '') + '</small></div>';
        }).join('') : '<div class="rp-vide">Aucun patient trouvé</div>';
        liste.style.display = 'block';
        liste.querySelectorAll('.rp-item').forEach(function (el) { el.onmousedown = function (e) { e.preventDefault(); choisir(items[+el.dataset.i]); }; });
      };
      var marquer = function () { liste.querySelectorAll('.rp-item').forEach(function (el, i) { el.classList.toggle('actif', i === idx); if (i === idx) el.scrollIntoView({ block: 'nearest' }); }); };
      inp.addEventListener('input', afficher);
      inp.addEventListener('focus', afficher);
      inp.addEventListener('blur', function () { setTimeout(function () { liste.style.display = 'none'; }, 150); });
      inp.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowDown') { e.preventDefault(); if (items.length) { idx = (idx + 1) % items.length; marquer(); } }
        else if (e.key === 'ArrowUp') { e.preventDefault(); if (items.length) { idx = (idx - 1 + items.length) % items.length; marquer(); } }
        else if (e.key === 'Enter') { e.preventDefault(); if (idx >= 0 && items[idx]) choisir(items[idx]); }
        else if (e.key === 'Escape') { liste.style.display = 'none'; }
      });
      zone.__choisir = choisir;
    }
    // Patient de la fiche ouverte : présélectionné
    try {
      if (!sel.value && typeof currentPatientIdx !== 'undefined' && currentPatientIdx !== null && patients[currentPatientIdx]) zone.__choisir(patients[currentPatientIdx]);
    } catch (e) {}
  }
  ['initCertificats', 'initCMI'].forEach(function (nom) {
    if (typeof window[nom] !== 'function') return;
    var orig = window[nom];
    window[nom] = function () {
      var r = orig.apply(this, arguments);
      ['certPresencePatient', 'certReposPatient', 'cmiPatient'].forEach(ameliorerSelectPatient);
      return r;
    };
  });

  var css = document.createElement('style');
  css.id = 'cssSansIA';
  css.textContent = Object.keys(NEUTRALISEES).filter(function (n) { return n.charAt(0) !== '_' && n !== 'egCallClaude'; })
    .map(function (n) { return '[onclick*="' + n + '"]'; }).join(',\n') + '{display:none !important}' +
    '\n#ctab-mapa,#ctab-holter' + (PRO ? '' : ',#ctab-anamnese,#anmPillOpen,#anmDock') + '{display:none !important}' +
    '\n.nav-item[onclick*="\'chroniques\'"],.nav-item[onclick*="\'sms-rappels\'"],#mobileNav [onclick*="\'chroniques\'"],#mobileNav [onclick*="\'sms-rappels\'"]{display:none !important}' +
    '\n.rp-zone{position:relative}.rp-liste{position:absolute;left:0;right:0;top:100%;z-index:80;background:#fff;border:1.5px solid var(--gray-soft,#e2e8f0);border-radius:10px;box-shadow:0 10px 30px rgba(15,23,42,.12);max-height:320px;overflow:auto;margin-top:4px}' +
    '\n.rp-item{padding:8px 12px;cursor:pointer;display:flex;flex-direction:column;gap:1px;border-bottom:1px solid #f1f5f9}.rp-item small{color:#64748b;font-size:11.5px}.rp-item b{color:var(--teal,#0f766e)}' +
    '\n.rp-item.actif,.rp-item:hover{background:#f0f9ff}.rp-titre{font-size:10.5px;font-weight:700;text-transform:uppercase;letter-spacing:.6px;color:#94a3b8;padding:8px 12px 4px}.rp-vide{padding:12px;color:#94a3b8;font-style:italic}' +
    '\n.rp-choisi{align-items:center;justify-content:space-between;gap:8px;padding:9px 12px;border:1.5px solid var(--teal,#0f766e);border-radius:10px;background:#f0fdfa}.rp-choisi button{border:none;background:none;cursor:pointer;color:#64748b;font-size:14px}' +
    '\n#bioCheckboxes{max-height:340px;overflow:auto;padding-right:6px}' +
    '\n#bioCheckboxes .bio-sect{font-size:10.5px;font-weight:700;text-transform:uppercase;letter-spacing:.7px;color:var(--teal);margin:8px 0 2px;border-bottom:1px solid var(--gray-soft);padding-bottom:2px}' +
    '\n#bioCheckboxes .bio-sect:first-child{margin-top:0}';
  document.head.appendChild(css);
})();

/* ═══════════════════════════════════════════════════════════════════
   Staff — bouton flottant (médecin, application de bureau seulement)
   • Ouvre Staff : cas cliniques, avis et visioconférence entre confrères, sans serveur.
   • Si une consultation est ouverte : « Partager ce cas » prépare la fiche dans Staff.
     L'identité du patient reste sur ce PC : Staff s'en sert uniquement pour l'effacer du texte,
     puis montre un aperçu anonymisé ; rien n'est envoyé sans la validation du médecin.
   ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var D = window.cabinetDesktop;
  if (!D || !D.staff) return;
  if ((window.__CABINET_ROLE__ || 'medecin') !== 'medecin') return;

  function val(id) { var el = document.getElementById(id); return el && el.value ? String(el.value).trim() : ''; }
  function consultationOuverte() {
    var m = document.getElementById('modal-consultation');
    return !!(m && m.classList.contains('open') && typeof currentPatientIdx !== 'undefined' && currentPatientIdx !== null && typeof patients !== 'undefined' && patients[currentPatientIdx]);
  }
  function examenCoche() {
    var lignes = [];
    try {
      Object.keys(_examSysLabels).forEach(function (sys) {
        var cfg = _examSysLabels[sys];
        var items = [].slice.call(document.querySelectorAll('#epanel-' + sys + ' input[type=checkbox]:checked')).map(function (cb) {
          var i = parseInt(cb.id.replace('ec-' + sys + '-', ''), 10);
          var t = cfg.items.find(function (it) { return it[0] === i; });
          return t ? t[1] : '';
        }).filter(Boolean);
        if (items.length) lignes.push(cfg.label + ' : ' + items.join(', '));
      });
    } catch (e) {}
    return lignes;
  }
  // Fiche de la consultation en cours, rubrique par rubrique (identité comprise, pour l'anonymisation)
  function ficheConsultation() {
    if (!consultationOuverte()) return null;
    var p = patients[currentPatientIdx] || {};
    var motifSel = document.getElementById('consultMotif');
    var motif = motifSel && motifSel.value && motifSel.selectedIndex > 0 ? motifSel.options[motifSel.selectedIndex].text : '';
    var constantes = [['TA', 'vTA', ' mmHg'], ['Pouls', 'vPouls', ' bpm'], ['Poids', 'vPoids', ' kg'], ['Taille', 'vTaille', ' cm'], ['T°', 'vTemp', ' °C'], ['SpO2', 'vSatO2', ' %'], ['Glycémie', 'vGlyc', ' g/L']]
      .map(function (c) { var v = val(c[1]); return v ? c[0] + ' ' + v + c[2] : ''; }).filter(Boolean).join(', ');
    var bio = [['HbA1c', 'vHbA1c', ' %'], ['LDL', 'vLDL', ''], ['HDL', 'vHDL', '']].map(function (c) { var v = val(c[1]); return v ? c[0] + ' ' + v + c[2] : ''; }).filter(Boolean).join(', ');
    var atcd = [p.antec && p.antec !== 'RAS' ? p.antec : '', p.fdr ? 'Facteurs de risque : ' + p.fdr : '', p.traitementCours ? 'Traitement au long cours : ' + p.traitementCours : '', p.allergies ? 'Allergies : ' + p.allergies : ''].filter(Boolean).join('\n');
    var noms = String(p.name || '').trim();
    return {
      nom: noms, sexe: p.sex === 'F' || p.sex === 'M' ? p.sex : '', age: p.age != null ? String(p.age) : '', naissance: p.dob || '',
      telephone: p.phone || '', cnam: p.cnam_carnet || '', autresIds: [p.cin, p.cnam_matricule].filter(Boolean), adresse: p.adresse || '',
      dateConsultation: val('consultDate'),
      motif: motif, antecedents: atcd, histoire: val('consultNotes'),
      examen: [constantes].concat(examenCoche()).filter(Boolean).join('\n'),
      paraclinique: bio, hypotheses: val('consultDiag'), traitement: val('consultTraitement'),
    };
  }

  var css = document.createElement('style');
  css.textContent = '#staffFlottant{position:fixed;right:20px;bottom:20px;z-index:2147483000;display:flex;flex-direction:column;align-items:flex-end;gap:8px;font-family:inherit}'
    + '#staffFlottant .sf-bouton{width:58px;height:58px;border-radius:50%;border:0;cursor:pointer;background:linear-gradient(135deg,#1b6ca8,#16205a);color:#fff;box-shadow:0 8px 22px rgba(22,32,90,.32);display:grid;place-items:center;position:relative;transition:transform .15s}'
    + '#staffFlottant .sf-bouton:hover{transform:scale(1.07)}'
    + '#staffFlottant .sf-bouton b{font-size:11px;letter-spacing:.4px;margin-top:-2px}'
    + '#staffFlottant .sf-badge{position:absolute;top:-3px;right:-3px;min-width:20px;height:20px;border-radius:10px;background:#c0392b;color:#fff;font-size:11px;font-weight:700;display:none;align-items:center;justify-content:center;padding:0 5px;border:2px solid #fff}'
    + '#staffFlottant .sf-menu{display:none;flex-direction:column;gap:6px;background:#fff;border:1px solid #dfe8f0;border-radius:12px;padding:8px;box-shadow:0 10px 28px rgba(22,32,90,.18);min-width:250px}'
    + '#staffFlottant.ouvert .sf-menu{display:flex}'
    + '#staffFlottant .sf-menu button{border:0;background:#f4f8fb;color:#16205a;border-radius:8px;padding:9px 12px;text-align:left;font:inherit;font-size:13px;font-weight:600;cursor:pointer}'
    + '#staffFlottant .sf-menu button:hover{background:#e8f1f8;color:#1b6ca8}'
    + '#staffFlottant .sf-menu small{display:block;font-weight:400;color:#5d6b8a;font-size:11px}'
    + '#staffFlottant.consult .sf-bouton{box-shadow:0 0 0 4px #f6ead0,0 8px 22px rgba(22,32,90,.32)}'
    + '@media print{#staffFlottant{display:none}}';
  document.head.appendChild(css);

  var bloc = document.createElement('div');
  bloc.id = 'staffFlottant';
  bloc.innerHTML = '<div class="sf-menu">'
    + '<button type="button" data-sf="partager">🩺 Partager ce cas dans Staff<small>Fiche préparée et anonymisée — aperçu avant envoi</small></button>'
    + '<button type="button" data-sf="ouvrir">💬 Ouvrir Staff<small>Cas des confrères, avis, visioconférence</small></button>'
    + '</div>'
    + '<button type="button" class="sf-bouton" title="Staff — cas cliniques et visio entre confrères"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M12 7v6M9 10h6"/></svg><b>Staff</b><span class="sf-badge"></span></button>';
  function placer() { if (!document.body.contains(bloc)) document.body.appendChild(bloc); }
  if (document.body) placer(); else document.addEventListener('DOMContentLoaded', placer);

  function badge(n) {
    var b = bloc.querySelector('.sf-badge');
    b.textContent = n > 9 ? '9+' : String(n || '');
    b.style.display = n > 0 ? 'flex' : 'none';
  }
  D.staff.surBadge(badge);
  D.staff.badge().then(badge).catch(function () {});

  function ouvrir(fiche) {
    bloc.classList.remove('ouvert');
    var P = window.__CAB_PROFIL__ || {};
    var profil = { nom: [P.titre || 'Dr', P.prenom, P.nom].filter(Boolean).join(' '), specialite: P.specialite || '' };
    if (!P.nom && !P.prenom) profil = null;
    D.staff.ouvrir(fiche || null, profil).then(function () { badge(0); }).catch(function (e) {
      if (typeof showToast === 'function') showToast('Staff : ' + (e && e.message || e), 'error');
    });
  }
  bloc.querySelector('.sf-bouton').addEventListener('click', function () {
    if (consultationOuverte()) bloc.classList.toggle('ouvert');
    else ouvrir();
  });
  bloc.querySelector('.sf-menu').addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-sf]'); if (!b) return;
    if (b.dataset.sf === 'partager') ouvrir(ficheConsultation());
    else ouvrir();
  });
  document.addEventListener('click', function (ev) { if (!bloc.contains(ev.target)) bloc.classList.remove('ouvert'); });
  // Halo doré quand une consultation est ouverte : le bouton propose alors de partager le cas
  setInterval(function () { placer(); bloc.classList.toggle('consult', consultationOuverte()); }, 1500);
  window.__staffFiche = ficheConsultation; // pour les tests
})();
