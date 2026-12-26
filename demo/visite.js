/* ═══════════════════════════════════════════════════════════════════
 *  Premier démarrage guidé
 *  • Au premier lancement : fenêtre de bienvenue (visite guidée, cabinet de démonstration, ou démarrage direct).
 *  • Visite guidée : chaque étape éclaire un élément de l'écran avec une explication courte.
 *    Elle se relance à tout moment depuis « Visite guidée » dans la barre latérale.
 *  • Cabinet de démonstration : patients, consultations et salle d'attente fictifs, signalés par un bandeau,
 *    effaçables en un clic sans toucher aux vrais dossiers.
 * ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if ((window.__CABINET_ROLE__ || 'medecin') !== 'medecin') return;
  var $ = function (id) { return document.getElementById(id); };
  var C = function () { return window.__CABINET__ || {}; };
  function api(chemin, post) {
    return fetch('/local/v1' + chemin, { method: post ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + C().token, 'Content-Type': 'application/json' }, body: post ? '{}' : undefined })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error((j && j.message) || ('Erreur ' + r.status)); return j; }); });
  }
  var PROFIL = window.__CAB_PROFIL__ || {}, TYPE = PROFIL.typeCabinet || 'medecin';

  var CSS = '#cvFond{position:fixed;inset:0;z-index:2147482990;background:rgba(15,23,42,.45)}'
    + '#cvBienvenue{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:18px;font-family:inherit}'
    + '#cvBienvenue .cv-boite{background:#fff;border-radius:22px;max-width:640px;width:100%;padding:30px 30px 24px;box-shadow:0 30px 80px rgba(0,0,0,.25)}'
    + '#cvBienvenue h2{margin:0 0 6px;font-size:24px;color:#16205a}#cvBienvenue p{margin:0 0 18px;color:#475569;font-size:14.5px;line-height:1.5}'
    + '.cv-choix{display:flex;gap:14px;align-items:center;width:100%;text-align:left;border:1px solid #e2e8f0;background:#fff;border-radius:16px;padding:14px 16px;margin-bottom:10px;cursor:pointer;font:inherit}'
    + '.cv-choix:hover{border-color:#1b6ca8;box-shadow:0 0 0 3px #dbeafe}.cv-choix b{display:block;font-size:15.5px;color:#0f172a}.cv-choix span{font-size:13px;color:#64748b}.cv-choix i{font-style:normal;font-size:28px}'
    + '#cvHalo{position:fixed;z-index:2147483001;border-radius:12px;box-shadow:0 0 0 4px #fbbf24,0 0 0 9999px rgba(15,23,42,.5);pointer-events:none;transition:all .3s ease}'
    + '#cvBulle{position:fixed;z-index:2147483002;background:#fff;border-radius:16px;padding:16px 18px 14px;width:340px;box-shadow:0 20px 60px rgba(0,0,0,.3);font-family:inherit;transition:top .3s ease,left .3s ease}'
    + '#cvBulle h3{margin:0 0 6px;font-size:16.5px;color:#16205a}#cvBulle p{margin:0 0 14px;font-size:13.8px;line-height:1.5;color:#334155}'
    + '.cv-bas{display:flex;align-items:center;gap:8px}.cv-bas .cv-n{font-size:12px;color:#94a3b8;margin-right:auto}'
    + '.cv-btn{border:0;border-radius:10px;padding:8px 14px;font:600 13px inherit;cursor:pointer;background:#e8f1f8;color:#1b6ca8}.cv-btn.p{background:#16205a;color:#fff}.cv-btn.l{background:none;color:#64748b;padding:8px 6px}'
    + '#cvDemo{position:fixed;top:0;right:96px;z-index:99980;background:#fef3c7;border:1px solid #fcd34d;border-top:0;color:#78350f;border-radius:0 0 14px 14px;padding:7px 14px;font-size:13px;display:flex;gap:10px;align-items:center;box-shadow:0 6px 18px rgba(0,0,0,.08)}'
    + '#cvDemo button{border:0;background:#b45309;color:#fff;border-radius:8px;padding:5px 10px;font:600 12px inherit;cursor:pointer}';
  function css() { if ($('cvCss')) return; var s = document.createElement('style'); s.id = 'cvCss'; s.textContent = CSS; document.head.appendChild(s); }

  // ── Étapes : chaque élément est cherché à l'écran ; une étape absente (selon la version) est sautée ──
  function nav(debut) { return function () { return [].filter.call(document.querySelectorAll('.sidebar .nav-item'), function (n) { return n.offsetParent && (n.getAttribute('onclick') || '').indexOf(debut) >= 0; })[0]; }; }
  function navTexte(t) { return function () { return [].filter.call(document.querySelectorAll('.sidebar .nav-item'), function (n) { return n.offsetParent && n.textContent.trim().indexOf(t) === 0; })[0]; }; }
  var ETAPES = [
    { el: nav("showPage('dashboard'"), titre: 'Votre journée', texte: 'Le tableau de bord résume la journée : rendez-vous, patients en salle d\'attente, recettes et rappels des patients chroniques.' },
    { el: nav("showPage('patients'"), titre: 'Les dossiers patients', texte: 'Tous vos patients. Recherchez par nom ou téléphone, ouvrez une fiche pour voir l\'historique et faire une consultation. Raccourci : touche N pour un nouveau patient.' },
    { el: nav("showPage('rdv'"), titre: 'Les rendez-vous', texte: 'L\'agenda du cabinet. La secrétaire peut le tenir depuis son poste, et les rappels partent la veille.' },
    { el: nav("showPage('ordonnances-type'"), titre: 'Ordonnances types', texte: 'Vos ordonnances habituelles, prêtes en un clic. Les interactions entre médicaments sont vérifiées à la prescription.' },
    { el: nav("showPage('caisse'"), titre: 'La caisse', texte: 'Les honoraires du jour, les dépenses et le relevé CNAM.' },
    { el: nav("showPage('stats'"), titre: 'Statistiques', texte: 'Fréquentation, diagnostics les plus vus, évolution des recettes.' },
    { el: function () { return $('navBloc') || navTexte('Bloc opératoire')() || navTexte('Salle d\'endoscopie')() || navTexte('Suivi psychiatrique')() || navTexte('Hôpital de jour')() || navTexte('Suivi des grossesses')() || navTexte('Calculettes ophtalmo')() || navTexte('Actes et tarifs dentaires')(); }, titre: 'Votre spécialité', texte: 'Les outils propres à votre spécialité, choisis à l\'installation. Vous pouvez changer de spécialité dans Administration › Profil du cabinet.' },
    { el: function () { var s = $('staffFlottant'); return s && s.getBoundingClientRect().width > 0 ? s : null; }, titre: 'Staff', texte: 'Discutez de vos cas avec des confrères, en groupes sur invitation, avec visioconférence.' },
    { el: navTexte('Administration'), titre: 'Administration', texte: 'Le profil du cabinet, la secrétaire, la licence, la salle d\'attente sur votre téléphone, et surtout les sauvegardes : ajoutez une clé USB ou votre Google Drive dès aujourd\'hui.' },
    { el: function () { return $('navVisite'); }, titre: 'C\'est tout !', texte: 'Vous pouvez relancer cette visite à tout moment ici. Une question ? Appelez le 20 80 10 75, tous les jours de 12 h à 14 h.' },
  ];

  var etape = 0, liste = [];
  function demarrerVisite() {
    fermerBienvenue(); css();
    liste = ETAPES.filter(function (e) { try { return !!e.el(); } catch (x) { return false; } });
    if (!liste.length) return;
    etape = 0;
    if (!$('cvHalo')) { var h = document.createElement('div'); h.id = 'cvHalo'; document.body.appendChild(h); }
    if (!$('cvBulle')) { var b = document.createElement('div'); b.id = 'cvBulle'; document.body.appendChild(b); }
    montrer();
    document.addEventListener('keydown', clavier, true);
    window.addEventListener('resize', montrer);
  }
  function clavier(e) { if (!$('cvBulle')) return; if (e.key === 'Escape') { e.stopPropagation(); finir(); } else if (e.key === 'ArrowRight' || e.key === 'Enter') { e.preventDefault(); suivant(); } else if (e.key === 'ArrowLeft') { e.preventDefault(); precedent(); } }
  function montrer() {
    var e = liste[etape], el = e && e.el(); if (!el) return finir();
    try { el.scrollIntoView({ block: 'nearest' }); } catch (x) {}
    var r = el.getBoundingClientRect(), h = $('cvHalo'), b = $('cvBulle');
    h.style.left = (r.left - 6) + 'px'; h.style.top = (r.top - 6) + 'px'; h.style.width = (r.width + 12) + 'px'; h.style.height = (r.height + 12) + 'px';
    var derniere = etape === liste.length - 1;
    b.innerHTML = '<h3>' + e.titre + '</h3><p>' + e.texte + '</p><div class="cv-bas"><span class="cv-n">' + (etape + 1) + ' / ' + liste.length + '</span>'
      + (etape ? '<button class="cv-btn" id="cvPrec">← Précédent</button>' : '<button class="cv-btn l" id="cvQuit">Passer</button>')
      + '<button class="cv-btn p" id="cvSuiv">' + (derniere ? 'Terminer' : 'Suivant →') + '</button></div>';
    var W = window.innerWidth, H = window.innerHeight, bw = 340, bh = b.offsetHeight || 170;
    var left = r.right + 18, top = r.top + r.height / 2 - bh / 2;
    if (left + bw > W - 10) { left = Math.max(10, Math.min(W - bw - 10, r.left + r.width / 2 - bw / 2)); top = r.bottom + 16 + bh > H ? r.top - bh - 16 : r.bottom + 16; }
    b.style.left = left + 'px'; b.style.top = Math.max(10, Math.min(H - bh - 10, top)) + 'px';
    $('cvSuiv').onclick = suivant;
    if ($('cvPrec')) $('cvPrec').onclick = precedent;
    if ($('cvQuit')) $('cvQuit').onclick = finir;
  }
  function suivant() { if (etape >= liste.length - 1) return finir(); etape++; montrer(); }
  function precedent() { if (etape > 0) { etape--; montrer(); } }
  function finir() {
    ['cvHalo', 'cvBulle'].forEach(function (id) { var x = $(id); if (x) x.remove(); });
    document.removeEventListener('keydown', clavier, true); window.removeEventListener('resize', montrer);
    api('/demo/bienvenue', true).catch(function () {});
  }

  // ── Bienvenue ──
  function fermerBienvenue() { ['cvFond', 'cvBienvenue'].forEach(function (id) { var x = $(id); if (x) x.remove(); }); }
  function bienvenue() {
    css(); fermerBienvenue();
    var f = document.createElement('div'); f.id = 'cvFond'; document.body.appendChild(f);
    var o = document.createElement('div'); o.id = 'cvBienvenue';
    o.innerHTML = '<div class="cv-boite"><h2>Bienvenue dans Cabinet 👋</h2><p>Votre cabinet est prêt. Comment voulez-vous commencer ?</p>'
      + '<button class="cv-choix" id="cvVisite"><i>🎓</i><div><b>Visite guidée</b><span>Deux minutes pour découvrir l\'essentiel, écran par écran.</span></div></button>'
      + '<button class="cv-choix" id="cvEssai"><i>🧪</i><div><b>Essayer avec des patients fictifs</b><span>Un cabinet de démonstration rempli (dossiers, consultations, salle d\'attente), effaçable en un clic.</span></div></button>'
      + '<button class="cv-choix" id="cvDirect"><i>🚀</i><div><b>Commencer avec mon cabinet</b><span>Créer mes patients, ou reprendre ceux de mon ancien logiciel (Administration › Importer).</span></div></button></div>';
    document.body.appendChild(o);
    $('cvVisite').onclick = demarrerVisite;
    $('cvDirect').onclick = function () { fermerBienvenue(); api('/demo/bienvenue', true).catch(function () {}); };
    $('cvEssai').onclick = function () {
      $('cvEssai').disabled = true; $('cvEssai').querySelector('span').textContent = 'Préparation du cabinet de démonstration…';
      api('/demo/charger', true).then(function () { try { sessionStorage.setItem('cv_visite_apres', '1'); } catch (e) {} location.reload(); })
        .catch(function (e) { $('cvEssai').disabled = false; if (typeof showToast === 'function') showToast('Démonstration impossible : ' + e.message, 'error'); });
    };
  }

  // ── Bandeau du mode démonstration ──
  function bandeau(etat) {
    var x = $('cvDemo');
    if (!etat.charge) { if (x) x.remove(); return; }
    if (x) return;
    css(); x = document.createElement('div'); x.id = 'cvDemo';
    x.innerHTML = '🧪 <span>Mode démonstration : <b>' + etat.patients + ' patients fictifs</b>.</span><button id="cvEffacer">Effacer les données de démonstration</button>';
    document.body.appendChild(x);
    $('cvEffacer').onclick = function () {
      if (!confirm('Effacer les patients fictifs, leurs consultations et la salle d\'attente de démonstration ?\nVos vrais dossiers ne sont pas touchés.')) return;
      api('/demo/effacer', true).then(function () { location.reload(); }).catch(function (e) { alert(e.message); });
    };
  }

  // ── Entrée « Visite guidée » dans la barre latérale ──
  function ajouterEntree() {
    if ($('navVisite')) return true;
    var items = [].slice.call(document.querySelectorAll('.sidebar .nav-item')), admin = items.filter(function (n) { return n.textContent.trim().indexOf('Administration') === 0; })[0];
    if (!admin) return false;
    var d = document.createElement('div'); d.className = 'nav-item'; d.id = 'navVisite';
    d.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:18px;height:18px"><circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>Visite guidée';
    d.onclick = demarrerVisite;
    admin.parentNode.insertBefore(d, admin.nextSibling);
    return true;
  }

  function lancer() {
    var essais = 0, t = setInterval(function () { if (ajouterEntree() || ++essais > 30) clearInterval(t); }, 500);
    api('/demo').then(function (e) {
      bandeau(e);
      var apres = false; try { apres = sessionStorage.getItem('cv_visite_apres') === '1'; sessionStorage.removeItem('cv_visite_apres'); } catch (x) {}
      if (apres) setTimeout(demarrerVisite, 2500);
      else if (!e.bienvenue_vue) setTimeout(bienvenue, 2500);
    }).catch(function () {});
  }
  window.CabVisite = { demarrer: demarrerVisite, bienvenue: bienvenue };
  if (document.readyState === 'complete') lancer(); else window.addEventListener('load', lancer);
})();
