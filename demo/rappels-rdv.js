/* ═══════════════════════════════════════════════════════════════════
 *  Rappels de rendez-vous automatiques (solution « le patient n'a rien à faire »)
 *  • Chaque jour, à l'heure choisie, Cabinet prépare la liste des rendez-vous du lendemain
 *    et affiche une file de rappels WhatsApp déjà rédigés. Un clic par patient ouvre WhatsApp
 *    avec le message prêt (ou « Tout enchaîner »). Le patient reçoit juste un rappel : rien à cliquer.
 *  • Journal anti-doublon : un même rendez-vous n'est jamais proposé deux fois au rappel. Depuis la 1.5.22, ce journal est
 *    dans la base (table rappels_envoyes) : un rappel envoyé par la secrétaire n'est plus proposé au médecin, et inversement.
 *  • Réglage : activer/désactiver, choisir l'heure de préparation et le délai (veille / 2 h avant / le matin même).
 *  Se greffe sur rdvList, buildWhatsAppLink et __CAB déjà présents dans Cabinet. N'envoie jamais tout seul :
 *  l'ouverture de WhatsApp reste un clic (gratuit, sans API payante).
 * ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if ((window.__CABINET_ROLE__ || 'medecin') === 'secretaire') { /* la secrétaire peut aussi envoyer les rappels */ }

  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
  var pad2 = function (n) { return (n < 10 ? '0' : '') + n; };
  var isoJour = function (d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); };
  var toast = function (m, t) { try { if (typeof showToast === 'function') return showToast(m, t || 'success'); } catch (e) {} };
  function CAB(k) { try { return (typeof __CAB === 'function' ? __CAB(k) : '') || ''; } catch (e) { return ''; } }
  function rdvs() { try { return typeof rdvList !== 'undefined' && Array.isArray(rdvList) ? rdvList : (window.rdvList || []); } catch (e) { return []; } }
  function patientsListe() { try { return typeof patients !== 'undefined' ? patients : (window.patients || []); } catch (e) { return []; } }

  // ───────── Réglages (stockés dans localStorage, propres à ce poste) ─────────
  var CLE = 'cab_rappels_rdv';
  function lireConf() {
    try { var o = JSON.parse(localStorage.getItem(CLE) || '{}'); return { actif: !!o.actif, heure: o.heure || '18:00', quand: o.quand || 'veille', dernierJour: o.dernierJour || '', envoyes: o.envoyes || {} }; }
    catch (e) { return { actif: false, heure: '18:00', quand: 'veille', dernierJour: '', envoyes: {} }; }
  }
  function ecrireConf(c) { try { localStorage.setItem(CLE, JSON.stringify(c)); } catch (e) {} }
  // Clé unique d'un rendez-vous (pour l'anti-doublon)
  function cleRdv(r) { return (r.pid || r.patient || '') + '|' + (r.date || '') + '|' + (r.time || ''); }

  // ───────── Rappels déjà envoyés, communs à tous les postes ─────────
  var ENVOYES = {}, charge = false;
  function base() { try { return typeof sb !== 'undefined' ? sb : window.sb; } catch (e) { return null; } }
  function dejaEnvoye(r, conf) { var k = cleRdv(r); return !!(ENVOYES[k] || (conf || lireConf()).envoyes[k]); }
  function ligne(k, quand) { var m = k.split('|'); return { id: k, patient_id: /^\d+$/.test(m[0]) ? +m[0] : null, date_rdv: m[1] || '', envoye_le: new Date(quand || Date.now()).toISOString() }; }
  function garderIci(k) { var cf = lireConf(); cf.envoyes[k] = Date.now(); ecrireConf(cf); }
  function marquer(r) {
    var k = cleRdv(r); ENVOYES[k] = 1;
    var b = base(); if (!b) { garderIci(k); return; }
    Promise.resolve(b.from('rappels_envoyes').upsert(ligne(k))).then(function (x) {
      if (x && x.error) { garderIci(k); toast('Rappel noté sur ce poste seulement : ' + x.error.message, 'warning'); }
    }).catch(function () { garderIci(k); });
  }
  async function chargerEnvoyes() {
    var b = base(); if (!b) return;
    try {
      var hier = new Date(); hier.setDate(hier.getDate() - 1); hier = isoJour(hier);
      var x = await b.from('rappels_envoyes').select('id, date_rdv').gte('date_rdv', hier);
      if (x && x.error) throw new Error(x.error.message);
      (x && x.data || []).forEach(function (l) { ENVOYES[l.id] = 1; });
      charge = true;
      // Reprise du journal gardé sur ce poste par les versions précédentes (rendez-vous à venir seulement), puis effacé
      var cf = lireConf(), cles = Object.keys(cf.envoyes), aVenir = cles.filter(function (k) { return (k.split('|')[1] || '') >= hier && !ENVOYES[k]; });
      if (aVenir.length) {
        var y = await b.from('rappels_envoyes').upsert(aVenir.map(function (k) { return ligne(k, cf.envoyes[k]); }));
        if (y && y.error) return;
        aVenir.forEach(function (k) { ENVOYES[k] = 1; });
      }
      if (cles.length) { cf = lireConf(); cles.forEach(function (k) { delete cf.envoyes[k]; }); ecrireConf(cf); }
    } catch (e) { console.warn('Rappels envoyés non lus :', e && e.message); }
  }
  // Rappel envoyé sur un autre poste pendant que la fenêtre est ouverte : la ligne est grisée tout de suite
  function recu(k) {
    if (ENVOYES[k]) return; ENVOYES[k] = 1;
    [].slice.call(document.querySelectorAll('#rrdvListe .rrdv-ligne')).forEach(function (l) {
      if (l.dataset.k !== k) return; l.classList.add('fait');
      var b = l.querySelector('[data-env]'); if (b) { b.textContent = 'Envoyé par l\'autre poste'; b.disabled = true; }
    });
    majBadge(lireConf().actif ? rdvsARappeler(lireConf()).length : 0);
  }
  function abonner() {
    var b = base(); if (!b) return;
    try {
      b.channel('cabinet_rappels').on('postgres_changes', { event: '*', schema: 'public', table: 'rappels_envoyes' }, function (m) {
        if (m && m.eventType !== 'DELETE' && m.new && m.new.id) recu(m.new.id);
      }).subscribe(function (statut) { if (statut === 'SUBSCRIBED' && charge) chargerEnvoyes(); });
    } catch (e) { console.warn('Rappels entre postes :', e && e.message); }
  }

  // ───────── Numéro et message ─────────
  function telPatient(r) {
    var bon = function (t) { return String(t || '').replace(/\D/g, '').length >= 8 ? t : ''; };   // « — » (patient sans téléphone) n'est pas un numéro
    if (bon(r.phone)) return r.phone;
    var p = patientsListe().filter(function (x) { return String(x.id) === String(r.pid); })[0];
    return p ? bon(p.phone) : '';
  }
  function nomPatient(r) {
    var n = (r.patient || '').split(' — ')[0];
    if (n) return n;
    var p = patientsListe().filter(function (x) { return String(x.id) === String(r.pid); })[0];
    return p ? p.name : 'Patient';
  }
  function dateFr(iso) { if (!iso) return ''; try { return new Date(iso + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }); } catch (e) { var p = iso.split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : iso; } }
  function message(r) {
    var prenom = nomPatient(r).split(' ')[0];
    var tel = (CAB('tels') || CAB('tel') || '').trim();
    return 'Bonjour ' + prenom + ',\n\n'
      + 'Rappel de votre rendez-vous :\n'
      + '📅 ' + dateFr(r.date) + '\n'
      + '🕐 ' + (r.time || '') + '\n'
      + (r.motif ? '🩺 ' + r.motif + '\n' : '')
      + '\nCabinet ' + (CAB('drNom') || 'médical')
      + (tel ? '\nEn cas d\'empêchement, appelez le ' + tel + '.' : '');
  }
  function lienWhatsapp(r) {
    var tel = telPatient(r);
    if (typeof buildWhatsAppLink === 'function') {
      var l = buildWhatsAppLink(tel, nomPatient(r), r.date, r.time, r.motif);
      // buildWhatsAppLink peut déjà composer le texte ; on force notre message si on obtient juste un lien
      if (l && /wa\.me/.test(l)) { var base = l.split('?')[0]; return base + '?text=' + encodeURIComponent(message(r)); }
    }
    if (!tel) return null;
    var num = String(tel).replace(/\s+/g, '').replace(/[^0-9+]/g, '');
    if (num.indexOf('00216') === 0) num = num.slice(2); else if (num.indexOf('216') === 0) num = num; else if (num[0] === '+') num = num.slice(1); else if (num[0] === '0') num = '216' + num.slice(1); else num = '216' + num;
    return 'https://wa.me/' + num + '?text=' + encodeURIComponent(message(r));
  }

  // ───────── Sélection des RDV à rappeler ─────────
  function jourCible(conf) {
    var d = new Date();
    if (conf.quand === 'matin') return isoJour(d); // le matin même
    if (conf.quand === '2h') return isoJour(d);     // 2 h avant (même jour)
    d.setDate(d.getDate() + 1); return isoJour(d);  // la veille → RDV de demain
  }
  function rdvsARappeler(conf) {
    var cible = jourCible(conf), maintenant = new Date();
    return rdvs().filter(function (r) {
      if (r.date !== cible || !telPatient(r)) return false;
      if (dejaEnvoye(r, conf)) return false;
      if (conf.quand === '2h') {
        // seulement les RDV dans les ~2 heures à venir
        var h = (r.time || '00:00').split(':'); var t = new Date(); t.setHours(+h[0] || 0, +h[1] || 0, 0, 0);
        var diff = (t - maintenant) / 60000; return diff > 0 && diff <= 150;
      }
      return true;
    }).sort(function (a, b) { return (a.time || '').localeCompare(b.time || ''); });
  }

  // ───────── Styles ─────────
  function css() {
    if ($('rrdvCss')) return;
    var s = '#rrdvOverlay{position:fixed;inset:0;z-index:2147483000;background:rgba(15,23,42,.45);display:flex;justify-content:center;align-items:flex-start;padding:24px;font-family:inherit}'
      + '#rrdvOverlay .rrdv-boite{background:#f8fafc;border-radius:18px;width:min(720px,100%);max-height:92vh;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 30px 80px rgba(0,0,0,.25)}'
      + '.rrdv-tete{display:flex;align-items:center;gap:12px;padding:16px 22px;background:#fff;border-bottom:1px solid #e2e8f0}'
      + '.rrdv-tete h2{font-size:18px;color:#0d9488;margin:0;flex:1}'
      + '.rrdv-fermer{border:0;background:#eef2f7;width:34px;height:34px;border-radius:50%;font-size:17px;cursor:pointer;color:#334155}'
      + '.rrdv-corps{flex:1;overflow:auto;padding:16px 22px}'
      + '.rrdv-barre{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:14px}'
      + '.rrdv-btn{border:0;background:#0d9488;color:#fff;padding:9px 16px;border-radius:10px;font:600 13px inherit;cursor:pointer}'
      + '.rrdv-btn.sec{background:#ecfeff;color:#0f766e}.rrdv-btn.wa{background:#25d366}.rrdv-btn.petit{padding:6px 12px;font-size:12.5px}'
      + '.rrdv-aide{font-size:12.5px;color:#64748b}'
      + '.rrdv-ligne{display:flex;align-items:center;gap:12px;background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:11px 14px;margin-bottom:9px}'
      + '.rrdv-ligne.fait{opacity:.5}.rrdv-ligne .rrdv-nom{font-weight:700;color:#0f172a}.rrdv-ligne .rrdv-det{font-size:12.5px;color:#64748b}'
      + '.rrdv-ligne .rrdv-mid{flex:1;min-width:0}'
      + '.rrdv-badge{display:inline-block;background:#dcfce7;color:#166534;border-radius:99px;padding:2px 9px;font-size:11px;font-weight:700;margin-left:6px}'
      + '.rrdv-vide{text-align:center;color:#64748b;padding:30px 10px}'
      + '.rrdv-reg{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:14px 16px;margin-bottom:14px}'
      + '.rrdv-reg label{display:flex;align-items:center;gap:8px;font-size:13.5px;color:#334155;margin:6px 0}'
      + '.rrdv-reg select,.rrdv-reg input[type=time]{padding:6px 9px;border:1px solid #cbd5e1;border-radius:8px;font:inherit}';
    var st = document.createElement('style'); st.id = 'rrdvCss'; st.textContent = s; document.head.appendChild(st);
  }

  // ───────── Fenêtre des rappels ─────────
  function ouvrir() {
    css();
    var conf = lireConf();
    var o = document.createElement('div'); o.id = 'rrdvOverlay';
    o.innerHTML = '<div class="rrdv-boite"><div class="rrdv-tete"><h2>📲 Rappels de rendez-vous</h2><button class="rrdv-fermer" title="Fermer">✕</button></div><div class="rrdv-corps" id="rrdvCorps"></div></div>';
    document.body.appendChild(o);
    o.querySelector('.rrdv-fermer').onclick = fermer;
    o.addEventListener('mousedown', function (e) { if (e.target === o) fermer(); });
    rendre();
    if (!charge) chargerEnvoyes().then(rendre);   // ouvert avant la lecture du journal commun
  }
  function fermer() { var o = $('rrdvOverlay'); if (o) o.remove(); }
  function rendre() {
    var c = $('rrdvCorps'); if (!c) return;
    var conf = lireConf(), liste = rdvsARappeler(conf);
    var quandLib = { veille: 'la veille', '2h': '2 h avant', matin: 'le matin même' };
    c.innerHTML = '<div class="rrdv-reg"><label><input type="checkbox" id="rrdvActif"' + (conf.actif ? ' checked' : '') + '> Préparer les rappels automatiquement</label>'
      + '<label>Préparer les rappels à <input type="time" id="rrdvHeure" value="' + esc(conf.heure) + '"> pour les rendez-vous '
      + '<select id="rrdvQuand"><option value="veille"' + (conf.quand === 'veille' ? ' selected' : '') + '>du lendemain</option><option value="matin"' + (conf.quand === 'matin' ? ' selected' : '') + '>du jour même</option><option value="2h"' + (conf.quand === '2h' ? ' selected' : '') + '>dans les 2 heures</option></select></label>'
      + '<div class="rrdv-aide">Cabinet prépare la liste tout seul à l\'heure choisie. Vous (ou la secrétaire) cliquez « Envoyer » : WhatsApp s\'ouvre avec le message prêt. Le patient reçoit juste un rappel, il n\'a rien à faire.</div></div>'
      + '<div class="rrdv-barre"><b>' + liste.length + ' rappel' + (liste.length > 1 ? 's' : '') + ' à envoyer</b> <span class="rrdv-aide">(rendez-vous ' + quandLib[conf.quand] + ', non encore rappelés)</span>'
      + '<span style="flex:1"></span>' + (liste.length ? '<button class="rrdv-btn wa" id="rrdvTout">Tout enchaîner</button><button class="rrdv-btn sec petit" id="rrdvMarquer">Tout marquer envoyé</button>' : '') + '</div>'
      + '<div id="rrdvListe">' + (liste.length ? liste.map(function (r, i) {
        return '<div class="rrdv-ligne" data-k="' + esc(cleRdv(r)) + '"><div class="rrdv-mid"><div class="rrdv-nom">' + esc(nomPatient(r)) + '</div><div class="rrdv-det">' + esc((r.time || '') + ' · ' + (r.motif || 'Consultation') + ' · ' + telPatient(r)) + '</div></div>'
          + (telPatient(r) ? '<button class="rrdv-btn wa petit" data-env="' + i + '">Envoyer</button>' : '<span class="rrdv-aide">pas de téléphone</span>') + '</div>';
      }).join('') : '<div class="rrdv-vide">Aucun rappel à envoyer pour le moment.<br><span class="rrdv-aide">Les rappels apparaissent ici à l\'heure choisie, la veille des rendez-vous.</span></div>') + '</div>';

    // Réglages
    var maj = function () { var cf = lireConf(); cf.actif = $('rrdvActif').checked; cf.heure = $('rrdvHeure').value || '18:00'; cf.quand = $('rrdvQuand').value; ecrireConf(cf); rendre(); };
    $('rrdvActif').onchange = maj; $('rrdvHeure').onchange = maj; $('rrdvQuand').onchange = maj;

    // Envois
    c.querySelectorAll('[data-env]').forEach(function (b) {
      b.onclick = function () { envoyerUn(liste[+b.dataset.env]); b.closest('.rrdv-ligne').classList.add('fait'); b.textContent = 'Envoyé ✓'; b.disabled = true; };
    });
    var bt = $('rrdvTout');
    if (bt) bt.onclick = function () { enchainer(liste, 0); };
    var bm = $('rrdvMarquer');
    if (bm) bm.onclick = function () { liste.forEach(function (r) { if (!dejaEnvoye(r)) marquer(r); }); toast('Rappels marqués comme envoyés'); rendre(); };
  }
  function envoyerUn(r) {
    var l = lienWhatsapp(r); if (!l) { toast('Numéro de téléphone manquant', 'error'); return; }
    marquer(r);
    try { window.open(l, '_blank'); } catch (e) {}
    journaliser(r);
  }
  function enchainer(liste, i) {
    if (i >= liste.length) { toast('Tous les rappels ont été ouverts'); rendre(); return; }
    if (dejaEnvoye(liste[i])) { enchainer(liste, i + 1); return; }   // envoyé entre-temps par un autre poste
    envoyerUn(liste[i]);
    // laisser le temps d'envoyer dans WhatsApp avant d'ouvrir le suivant
    setTimeout(function () { enchainer(liste, i + 1); }, 1500);
  }
  function journaliser(r) {
    try { if (typeof addRappelLog === 'function') addRappelLog(r.pid || '', 'rdv', 'Rappel RDV', 'WhatsApp (rappel auto)', (r.date || '') + ' ' + (r.time || '') + ' — ' + (r.motif || ''), 'envoyé'); } catch (e) {}
  }

  // ───────── Déclenchement automatique ─────────
  //  À l'ouverture de Cabinet et toutes les 10 min : si l'heure choisie est atteinte et qu'on n'a pas
  //  encore préparé aujourd'hui, on signale la file (badge + toast). On n'envoie jamais tout seul.
  function verifierAuto() {
    var conf = lireConf(); if (!conf.actif) { majBadge(0); return; }
    var now = new Date(), hhmm = pad2(now.getHours()) + ':' + pad2(now.getMinutes()), jour = isoJour(now);
    var liste = rdvsARappeler(conf);
    majBadge(liste.length);
    if (hhmm >= conf.heure && conf.dernierJour !== jour && liste.length) {
      conf.dernierJour = jour; ecrireConf(conf);
      toast('📲 ' + liste.length + ' rappel' + (liste.length > 1 ? 's' : '') + ' de rendez-vous à envoyer', 'info');
      try { if (!$('rrdvOverlay')) ouvrir(); } catch (e) {}
    }
  }
  function majBadge(n) {
    var el = $('rrdvBadge'); if (!el) return;
    el.textContent = n ? n : ''; el.style.display = n ? 'inline-flex' : 'none';
  }

  // ───────── Entrée dans le menu ─────────
  function ajouterMenu() {
    if ($('navRappelsRdv')) return true;
    var sidebar = document.querySelector('.sidebar'); if (!sidebar) return false;
    // placer près de l'agenda si possible
    var ancre = [].slice.call(sidebar.querySelectorAll('.nav-item')).filter(function (n) { return /agenda|rendez|calendrier/i.test(n.textContent); })[0];
    var d = document.createElement('div'); d.className = 'nav-item'; d.id = 'navRappelsRdv';
    d.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg> Rappels RDV <span id="rrdvBadge" style="display:none;margin-left:auto;background:#ef4444;color:#fff;border-radius:99px;min-width:18px;height:18px;font-size:11px;font-weight:700;align-items:center;justify-content:center;padding:0 5px"></span>';
    d.onclick = ouvrir;
    if (ancre && ancre.parentNode) ancre.parentNode.insertBefore(d, ancre.nextSibling); else sidebar.appendChild(d);
    return true;
  }
  function demarrer() {
    if (!ajouterMenu()) { var n = 0, it = setInterval(function () { if (ajouterMenu() || ++n > 40) clearInterval(it); }, 500); }
    // Le journal commun est lu avant de proposer quoi que ce soit
    setTimeout(function () { chargerEnvoyes().then(function () { abonner(); }); }, 2500);
    setTimeout(verifierAuto, 8000);
    setInterval(verifierAuto, 10 * 60 * 1000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', demarrer); else demarrer();

  window.ouvrirRappelsRdv = ouvrir;
  window.__rappelsRdv = { rdvsARappeler: rdvsARappeler, message: message, lienWhatsapp: lienWhatsapp, lireConf: lireConf, ecrireConf: ecrireConf, cleRdv: cleRdv, jourCible: jourCible, envoyes: ENVOYES, chargerEnvoyes: chargerEnvoyes };
})();
