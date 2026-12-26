/* ═══════════════════════════════════════════════════════════════════
 *  Brouillon de la consultation en cours (1.5.21)
 *  • Toutes les 10 secondes, si le médecin a modifié quelque chose, la consultation non enregistrée est gardée dans la
 *    base chiffrée (table brouillons, refusée à la secrétaire par défaut côté serveur). Idem juste avant le verrouillage
 *    automatique et à la fermeture de la fiche.
 *  • À la réouverture de la fiche : « Consultation non enregistrée du … » avec Reprendre ou Effacer. Rien n'est repris seul.
 *  • Le brouillon est effacé dès que la consultation est enregistrée.
 * ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if ((window.__CABINET_ROLE__ || 'medecin') !== 'medecin') return;
  var $ = function (id) { return document.getElementById(id); };
  var fiche = function () { return $('modal-consultation'); };
  var ouverte = function () { var m = fiche(); return !!m && m.classList.contains('open'); };
  var patient = function () { try { return currentPatientIdx != null ? patients[currentPatientIdx] : null; } catch (e) { return null; } };
  var cleDe = function () { var p = patient(); return p && currentConsultId != null ? p.id + '|' + currentConsultId : null; };
  var signe = function (d) { var o = Object.assign({}, d); delete o.date; return JSON.stringify(o); };
  var cle = null, depart = null, dernier = null, touche = false, file = Promise.resolve(), enBase = {};

  async function q(req) { var r = await req; if (r && r.error) throw new Error(r.error.message || 'erreur'); return r ? r.data : null; }
  function enregistree(p, id) { return ((p && p.consultations) || []).some(function (c) { return c && String(c.id) === String(id); }); }

  // Seuls les gestes du médecin comptent (les remplissages faits par le programme ne créent pas de brouillon)
  ['input', 'change', 'click'].forEach(function (ev) {
    document.addEventListener(ev, function (e) { if (e.isTrusted && ouverte() && e.target && e.target.closest && e.target.closest('#modal-consultation')) touche = true; }, true);
  });

  function garder() {
    if (typeof _lireConsultationEnCours !== 'function') return Promise.resolve();
    var k = cleDe(); if (!k) return Promise.resolve();
    var d; try { d = _lireConsultationEnCours(); } catch (e) { return Promise.resolve(); }
    var s = signe(d);
    if (k !== cle) { cle = k; dernier = null; depart = touche ? null : s; }
    if (!touche) { depart = s; return Promise.resolve(); }
    if (s === depart || s === dernier) return Promise.resolve();
    var p = patient(), id = 'b_' + d.id, pid = p.id, edition = currentConsultIdx !== null;
    dernier = s;
    file = file.catch(function () {}).then(function () {
      return q(sb.from('brouillons').upsert({ id: id, patient_id: pid, maj: new Date().toISOString(), edition: edition, contenu: d })).then(function () { enBase[id] = 1; });
    }).catch(function (e) { dernier = null; console.warn('Brouillon non gardé :', e.message); });
    return file;
  }
  function effacer(id) {
    file = file.catch(function () {}).then(function () { return q(sb.from('brouillons').delete().eq('id', id)); }).then(function () { delete enBase[id]; }).catch(function (e) { console.warn('Brouillon non effacé :', e.message); });
    return file;
  }
  setInterval(function () { if (ouverte()) garder(); }, 10000);
  window.__cabAvantVerrou = function () { return ouverte() ? garder() : file; };
  window.addEventListener('beforeunload', function () { if (ouverte()) garder(); });

  // ───────── Proposer la reprise à l'ouverture de la fiche ─────────
  function quand(iso) { var d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString('fr-FR') + ' à ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }); }
  function retirerBandeau() { var b = $('cabBrouillon'); if (b) b.remove(); }
  async function proposer(p) {
    retirerBandeau();
    var L; try { await file; L = await q(sb.from('brouillons').select('*').eq('patient_id', p.id).order('maj', { ascending: false })); } catch (e) { return; }
    if (!ouverte() || patient() !== p) return;
    (L || []).filter(function (b) { return !b.edition && enregistree(p, b.contenu && b.contenu.id); }).forEach(function (b) { effacer(b.id); });   // déjà enregistrée depuis
    var b = (L || []).filter(function (x) { return x.contenu && (x.edition ? enregistree(p, x.contenu.id) : !enregistree(p, x.contenu.id)) && String(x.contenu.id) !== String(currentConsultId); })[0];
    var ou = $('consultDate'); if (!b || !ou) return;
    var hote = ou.parentElement;
    var z = document.createElement('div'); z.id = 'cabBrouillon';
    z.style.cssText = 'display:flex;align-items:center;gap:10px;flex-wrap:wrap;background:#fff7ed;border:1px solid #fdba74;color:#7c2d12;border-radius:12px;padding:10px 14px;margin-bottom:12px;font-size:13.5px';
    z.innerHTML = '<span style="font-size:18px">📝</span><span style="flex:1;min-width:200px" id="cabBrTexte"></span><button type="button" id="cabBrOui" style="border:0;background:#c2410c;color:#fff;border-radius:9px;padding:8px 14px;font:600 13px inherit;cursor:pointer">Reprendre</button><button type="button" id="cabBrNon" style="border:0;background:transparent;color:#7c2d12;font:600 13px inherit;cursor:pointer">Effacer</button>';
    hote.parentNode.insertBefore(z, hote);
    var diag = b.contenu.diag && b.contenu.diag !== '—' ? ' (' + String(b.contenu.diag).slice(0, 60) + ')' : '';
    $('cabBrTexte').textContent = (b.edition ? 'Modification non enregistrée du ' : 'Consultation non enregistrée du ') + quand(b.maj) + diag;
    $('cabBrOui').onclick = function (e) { e.stopPropagation(); reprendre(p, b); };
    $('cabBrNon').onclick = function (e) { e.stopPropagation(); effacer(b.id); retirerBandeau(); };
  }
  function reprendre(p, b) {
    var d = b.contenu, i = p.consultations.findIndex(function (c) { return String(c.id) === String(d.id); }), vraie = i >= 0 ? p.consultations[i] : null;
    // On passe par la même fonction que « Modifier une consultation » : examens et modules de spécialité compris
    if (vraie) p.consultations[i] = d; else { p.consultations.push(d); i = p.consultations.length - 1; }
    try { chargerConsultation(i); }
    finally { if (vraie) p.consultations[i] = vraie; else p.consultations.splice(i, 1); }
    if (d.diag === '—') $('consultDiag').value = '';
    if (!vraie) { currentConsultIdx = null; currentConsultId = d.id; $('btnSauvegarderLabel').textContent = 'Enregistrer'; }
    if (typeof _syncPrixBtns === 'function') _syncPrixBtns();
    retirerBandeau();
    // Le texte repris est toujours « non enregistré » : il reste gardé jusqu'à l'enregistrement
    cle = cleDe(); depart = null; dernier = null; touche = true; enBase[b.id] = 1;
    if (typeof showToast === 'function') showToast('Consultation reprise : pensez à l’enregistrer', 'info');
  }

  // ───────── Branchements ─────────
  function envelopper(nom, f) { var avant = window[nom]; if (typeof avant === 'function') window[nom] = f(avant); }
  envelopper('ouvrirConsultation', function (avant) {
    return function () {
      if (ouverte()) garder();
      var r = avant.apply(this, arguments); cle = null; touche = false;
      setTimeout(function () { if (ouverte()) { garder(); var p = patient(); if (p) proposer(p); } }, 400);
      return r;
    };
  });
  envelopper('chargerConsultation', function (avant) {
    return function () {
      if (ouverte()) garder();   // une saisie en cours n'est pas perdue quand on ouvre une ancienne consultation du même patient
      var r = avant.apply(this, arguments); cle = null; touche = false; setTimeout(function () { if (ouverte()) garder(); }, 400); return r;
    };
  });
  envelopper('closeModal', function (avant) {
    return function (id) { if (id === 'consultation' && ouverte()) garder(); return avant.apply(this, arguments); };
  });
  envelopper('sauvegarderConsultation', function (avant) {
    return async function () {
      var num = currentConsultId, id = 'b_' + num; cle = null; touche = false; retirerBandeau();
      var r = await avant.apply(this, arguments);
      cle = null; touche = false; setTimeout(function () { if (ouverte()) garder(); }, 300); 
      // Écriture refusée par la base : la consultation est encore dans le filet de sécurité, on garde aussi le brouillon
      try { if (_getConsultBackups()[String(num)]) return r; } catch (e) {}
      if (enBase[id]) effacer(id); else file = file.then(function () { if (enBase[id]) return effacer(id); });
      return r;
    };
  });
})();
