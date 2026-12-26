/* ═══════════════════════════════════════════════════════════════════
 *  Import de fiches papier — pour les médecins qui ont encore des dossiers
 *  papier ou rédigés dans Word.
 *   • Image (photo/scan d'une fiche) : jointe au dossier du patient (consultable).
 *   • Fichier Word (.docx) : le texte est extrait dans une nouvelle consultation
 *     ET le fichier d'origine est joint au dossier.
 *  Aucun envoi réseau : tout se fait localement sur le poste.
 *  Chargé pour le profil médecin uniquement.
 * ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if ((window.__CABINET_ROLE__ || 'medecin') !== 'medecin') return;

  // ── Petit utilitaire : patient courant ────────────────────────────
  function patientCourant() {
    try {
      var LP = Array.isArray(window.patients) ? window.patients : (typeof patients !== 'undefined' ? patients : null);
      var idx = (typeof window.currentPatientIdx !== 'undefined') ? window.currentPatientIdx
              : (typeof currentPatientIdx !== 'undefined' ? currentPatientIdx : null);
      if (LP && idx != null && LP[idx]) return LP[idx];
    } catch (e) {}
    return null;
  }
  function toast(msg, type) { try { if (typeof showToast === 'function') showToast(msg, type || 'info'); } catch (e) {} }
  // Écriture en base AVANT l'affichage : un import n'est annoncé réussi que s'il est enregistré.
  // (Ne jamais appeler savePatient() ici : elle crée un nouveau patient, elle n'enregistre pas le dossier.)
  function base() { if (typeof sb === 'undefined' || !sb) throw new Error('base de données indisponible'); return sb; }
  async function inserer(table, ligne) {
    var r = await base().from(table).insert(ligne).select().single();
    if (r.error) throw new Error(r.error.message || 'enregistrement refusé');
    if (!r.data || !r.data.id) throw new Error('enregistrement non confirmé');
    return r.data;
  }
  function rafraichirDocs() {
    try { if (typeof renderConsultDocs === 'function') renderConsultDocs(); } catch (e) {}
    try { if (typeof renderConsultHistory === 'function') renderConsultHistory(); } catch (e) {}
    try { if (typeof _updateConsultTabBadges === 'function') _updateConsultTabBadges(); } catch (e) {}
  }

  // ── Lecture d'un fichier ───────────────────────────────────────────
  function lireDataURL(file) {
    return new Promise(function (res, rej) {
      var r = new FileReader(); r.onload = function () { res(r.result); }; r.onerror = rej; r.readAsDataURL(file);
    });
  }
  // 1.5.19 : photo réduite (2000 px au plus, JPEG) avant l'enregistrement : moins lourd au démarrage,
  // et le réencodage retire les métadonnées (position GPS du téléphone, etc.)
  var MAX_PX = 2000, MAX_OCTETS = 10 * 1024 * 1024;
  function reduireImage(file) {
    return new Promise(function (res, rej) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        try {
          var l = img.naturalWidth, h = img.naturalHeight, k = Math.min(1, MAX_PX / Math.max(l, h || 1));
          var cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(l * k)); cv.height = Math.max(1, Math.round(h * k));
          var cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(img, 0, 0, cv.width, cv.height);
          URL.revokeObjectURL(url); res(cv.toDataURL('image/jpeg', 0.82));
        } catch (e) { URL.revokeObjectURL(url); rej(e); }
      };
      img.onerror = function () { URL.revokeObjectURL(url); rej(new Error('image illisible (format HEIC ou TIFF ? enregistrez-la en JPEG)')); };
      img.src = url;
    });
  }
  function nomSur(n, defaut) { return String(n || defaut).replace(/[<>"'&`]/g, '_').slice(0, 120); }
  function lireArrayBuffer(file) {
    return new Promise(function (res, rej) {
      var r = new FileReader(); r.onload = function () { res(r.result); }; r.onerror = rej; r.readAsArrayBuffer(file);
    });
  }

  // ── Extraction du texte d'un .docx (ZIP → word/document.xml) ───────
  // Un .docx est un ZIP. On lit l'entrée word/document.xml et on enlève les
  // balises XML pour récupérer le texte. Décompression via DecompressionStream
  // (natif), présent dans l'Electron de Cabinet.
  async function litEntreeZip(buf, nomCible) {
    var dv = new DataView(buf); var u8 = new Uint8Array(buf);
    // Parcours des en-têtes locaux (signature 0x04034b50)
    var i = 0;
    while (i + 4 <= u8.length) {
      if (dv.getUint32(i, true) !== 0x04034b50) break;
      var methode = dv.getUint16(i + 8, true);
      var tailleComp = dv.getUint32(i + 18, true);
      var lgNom = dv.getUint16(i + 26, true);
      var lgExtra = dv.getUint16(i + 28, true);
      var debutNom = i + 30;
      var nom = new TextDecoder().decode(u8.subarray(debutNom, debutNom + lgNom));
      var debutData = debutNom + lgNom + lgExtra;
      var donnees = u8.subarray(debutData, debutData + tailleComp);
      if (nom === nomCible) {
        if (methode === 0) return new TextDecoder().decode(donnees); // stocké
        if (methode === 8) { // deflate
          var ds = new DecompressionStream('deflate-raw');
          var ab = await new Response(new Blob([donnees]).stream().pipeThrough(ds)).arrayBuffer();
          return new TextDecoder().decode(new Uint8Array(ab));
        }
        throw new Error('Compression non prise en charge');
      }
      i = debutData + tailleComp;
    }
    throw new Error('Entrée introuvable dans le fichier Word');
  }
  function xmlVersTexte(xml) {
    // Les sauts de paragraphe Word : </w:p>  ;  les tabulations : <w:tab/>
    var t = xml
      .replace(/<w:tab[^>]*\/?>/g, '\t')
      .replace(/<\/w:p>/g, '\n')
      .replace(/<w:br[^>]*\/?>/g, '\n')
      .replace(/<[^>]+>/g, '');            // retire toutes les autres balises
    // décoder les entités XML courantes
    t = t.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
         .replace(/&quot;/g, '"').replace(/&apos;/g, "'");
    return t.replace(/\n{3,}/g, '\n\n').trim();
  }

  // ── Création d'une consultation pré-remplie à partir d'un texte ────
  async function creerConsultationAvecTexte(p, texte, source) {
    var d = new Date();
    var iso = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    var ligne = { patient_id: p.id, date: d.toLocaleDateString('fr-FR'), date_iso: iso,
      motif: 'Fiche importée (' + source + ')', diag: '', notes: texte, traitement: '', prix: '' };
    var ins = await inserer('consultations', ligne);
    if (!p.consultations) p.consultations = [];
    p.consultations.push({ id: ins.id, date: ligne.date, dateISO: iso, date_iso: iso, motif: ligne.motif, diag: '', notes: texte, traitement: '', prix: '' });
  }

  // ── Ajout d'un document (image ou fichier joint) au dossier ────────
  async function ajouterDocument(p, docObj) {
    var ins = await inserer('documents', { patient_id: p.id, consult_id: null, type: docObj.type, titre: docObj.titre, detail: docObj.detail, html: docObj.html, date: docObj.date });
    docObj.supa_id = ins.id;
    if (!p.documents) p.documents = [];
    p.documents.unshift(docObj);
  }

  // ── Traitement d'une IMAGE ─────────────────────────────────────────
  async function importerImage(p, file) {
    var dataURL = await reduireImage(file);
    var dateStr = new Date().toLocaleDateString('fr-FR');
    var html = '<div style="max-width:800px;margin:0 auto;background:#fff;padding:16px;border-radius:8px">'
      + '<h3 style="font-family:sans-serif;color:#16205a;margin-bottom:12px">Fiche papier importée — ' + dateStr + '</h3>'
      + '<img src="' + dataURL + '" style="max-width:100%;height:auto;border:1px solid #e2e8f0;border-radius:6px">'
      + '</div>';
    await ajouterDocument(p, {
      type: 'fiche-papier',
      date: dateStr,
      titre: 'Fiche papier — ' + nomSur(file.name, 'image'),
      detail: 'Image importée',
      html: html
    });
    toast('✓ Image jointe au dossier de ' + (p.name || 'patient'), 'success');
  }

  // ── Traitement d'un fichier WORD (.docx) ───────────────────────────
  async function importerWord(p, file) {
    var buf = await lireArrayBuffer(file);
    var texte = '';
    try {
      var xml = await litEntreeZip(buf, 'word/document.xml');
      texte = xmlVersTexte(xml);
    } catch (e) {
      texte = '';
    }
    var dateStr = new Date().toLocaleDateString('fr-FR');

    // 1) Le fichier Word d'origine est joint au dossier (toujours)
    var dataURL = await lireDataURL(file);
    var htmlDoc = '<div style="max-width:800px;margin:0 auto;background:#fff;padding:20px;border-radius:8px;font-family:sans-serif">'
      + '<h3 style="color:#16205a;margin-bottom:12px">Fiche Word importée — ' + dateStr + '</h3>'
      + (texte ? '<pre style="white-space:pre-wrap;font-family:inherit;font-size:14px;line-height:1.6;color:#1e293b">' + echapper(texte) + '</pre>'
               : '<p style="color:#b45309">Le texte n\'a pas pu être extrait automatiquement. Le fichier d\'origine reste joint ci-dessous.</p>')
      + '<p style="margin-top:14px"><a href="' + dataURL + '" download="' + nomSur(file.name, 'fiche.docx') + '" style="color:#1b6ca8;font-weight:600">⬇ Télécharger le fichier Word d\'origine</a></p>'
      + '</div>';
    await ajouterDocument(p, {
      type: 'fiche-word',
      date: dateStr,
      titre: 'Fiche Word — ' + nomSur(file.name, 'document'),
      detail: 'Document Word importé',
      html: htmlDoc
    });

    // 2) Le texte extrait crée une consultation pré-remplie (si texte trouvé)
    if (texte) {
      await creerConsultationAvecTexte(p, texte, 'Word');
      toast('✓ Texte importé dans une consultation + fichier Word joint', 'success');
    } else {
      toast('✓ Fichier Word joint (texte non extrait — fichier conservé)', 'warning');
    }
  }
  function echapper(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  // ── Point d'entrée : un fichier choisi ─────────────────────────────
  async function traiterFichier(file) {
    var p = patientCourant();
    if (!p) { toast('Ouvrez d\'abord la fiche d\'un patient', 'warning'); return; }
    var nom = (file.name || '').toLowerCase();
    var estImage = /^image\//.test(file.type) || /\.(jpe?g|png|gif|webp|bmp|heic)$/.test(nom);
    var estWord = /\.docx?$/.test(nom) || /officedocument\.wordprocessing/.test(file.type);
    var estPdf = file.type === 'application/pdf' || /\.pdf$/.test(nom);

    if (!estImage && file.size > MAX_OCTETS) { toast('Fichier trop lourd (' + Math.round(file.size / 1048576) + ' Mo, 10 Mo au plus). Réduisez-le ou scannez-le en qualité standard.', 'warning'); return; }
    try {
      if (estImage) { await importerImage(p, file); }
      else if (estWord) { await importerWord(p, file); }
      else if (estPdf) {
        // Un PDF : on le joint comme document (visualisable via le lien)
        var dataURL = await lireDataURL(file);
        var dateStr = new Date().toLocaleDateString('fr-FR');
        await ajouterDocument(p, {
          type: 'fiche-papier', date: dateStr, titre: 'Fiche PDF — ' + nomSur(file.name, 'document'),
          detail: 'PDF importé',
          html: '<div style="padding:16px;font-family:sans-serif"><h3 style="color:#16205a">Fiche PDF importée — ' + dateStr + '</h3>'
            + '<iframe src="' + dataURL + '" style="width:100%;height:80vh;border:1px solid #e2e8f0;border-radius:6px"></iframe></div>'
        });
        toast('✓ PDF joint au dossier', 'success');
      }
      else { toast('Format non reconnu. Utilisez une image (JPG, PNG), un PDF ou un fichier Word (.docx).', 'warning'); return; }
      rafraichirDocs();
    } catch (e) {
      console.error('Import fiche:', e);
      rafraichirDocs();
      toast('Fiche NON enregistrée : ' + (e.message || e) + '. Gardez l\'original et réessayez.', 'error');
    }
  }

  // ── Bouton d'import dans l'onglet « Documents du patient » ─────────
  function poserBouton() {
    var panneau = document.getElementById('cpanel-docs');
    if (!panneau || document.getElementById('btnImportFiche')) return;
    // Barre au-dessus de la liste des documents
    var barre = document.createElement('div');
    barre.id = 'barreImportFiche';
    barre.style.cssText = 'margin-bottom:14px';
    barre.innerHTML =
      '<input type="file" id="fichierImportFiche" accept="image/*,.pdf,.doc,.docx" style="display:none">'
      + '<button type="button" id="btnImportFiche" '
      + 'style="display:inline-flex;align-items:center;gap:8px;padding:9px 16px;border-radius:10px;border:1.5px solid #1b6ca8;'
      + 'background:#1b6ca8;color:#fff;font-size:13px;font-weight:600;font-family:inherit;cursor:pointer">'
      + '📎 Importer une fiche papier (image ou Word)</button>'
      + '<div style="font-size:11.5px;color:#64748b;margin-top:6px">'
      + 'Photo/scan d\'une fiche → jointe au dossier · Fichier Word (.docx) → texte importé dans une consultation + fichier conservé.</div>';
    // Insérer en tête du panneau, avant le titre « Documents du patient »
    var premier = panneau.firstElementChild;
    panneau.insertBefore(barre, premier);

    var input = barre.querySelector('#fichierImportFiche');
    barre.querySelector('#btnImportFiche').onclick = function () { input.value = ''; input.click(); };
    input.onchange = function () { if (input.files && input.files[0]) traiterFichier(input.files[0]); };
  }

  // Le panneau docs peut être recréé : on repose le bouton régulièrement.
  if (document.body) poserBouton();
  document.addEventListener('DOMContentLoaded', poserBouton);
  setInterval(poserBouton, 1500);
})();
