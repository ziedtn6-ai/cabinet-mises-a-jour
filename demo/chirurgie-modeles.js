/* ═════════════════════════════════════════════════
   Cabinet de chirurgie — modèles de comptes rendus opératoires par spécialité.
   Ce sont des trames à compléter : les crochets [ ] marquent ce qu'il faut préciser.
   Le chirurgien les modifie librement et peut garder ses propres modèles (« Garder comme modèle »).
   Chargé avant chirurgie.js, qui lit window.CHIR_MODELES_SPEC et window.chirSpecialite().
   ═════════════════════════════════════════════════ */
(function () {
  'use strict';
  var SPECIALITES = [
    ['generale', 'Chirurgie générale et digestive'],
    ['ortho', 'Orthopédie et traumatologie'],
    ['uro', 'Urologie'],
    ['gyneco', 'Gynécologie-obstétrique'],
    ['orl', 'ORL et chirurgie cervico-faciale'],
    ['ophtalmo', 'Ophtalmologie'],
    ['plastique', 'Chirurgie plastique, reconstructrice et esthétique'],
    ['neuro', 'Neurochirurgie'],
    ['vasculaire', 'Chirurgie vasculaire'],
    ['thoracique', 'Chirurgie thoracique et cardiovasculaire'],
    ['pediatrique', 'Chirurgie pédiatrique'],
    ['maxillo', 'Chirurgie maxillo-faciale'],
  ];
  // Spécialité du cabinet, d'après le libellé imprimé du profil (ex. « Chirurgien orthopédiste »)
  function chirSpecialite(texte) {
    var t = String(texte == null ? ((window.__CAB_PROFIL__ || {}).specialite || '') : texte).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    if (/neurochir/.test(t)) return 'neuro';
    if (/maxillo|stomato/.test(t)) return 'maxillo';
    if (/thorac|cardio/.test(t)) return 'thoracique';
    if (/vascul/.test(t)) return 'vasculaire';
    if (/orthop|traumato/.test(t)) return 'ortho';
    if (/urolog/.test(t)) return 'uro';
    if (/gyneco|obstet/.test(t)) return 'gyneco';
    if (/\borl\b|oto-?rhino/.test(t)) return 'orl';
    if (/ophtalm/.test(t)) return 'ophtalmo';
    if (/plastic|plastique|esthet/.test(t)) return 'plastique';
    if (/pediatr/.test(t)) return 'pediatrique';
    return 'generale';
  }
  var M = function (spec, nom, voie, constatations, gestes, fermeture, drains, anapath) {
    return { spec: spec, nom: nom, voie: voie, constatations: constatations, gestes: gestes, fermeture: fermeture, drains: drains || '', anapath: anapath || '' };
  };
  var L = [
    // ── Orthopédie et traumatologie ──
    M('ortho', 'Prothèse totale de hanche', 'Décubitus latéral [voie postéro-latérale / antérieure]. Antibioprophylaxie avant l\'incision.',
      'Coxarthrose [ ] : tête fémorale [ ], cotyle [ ].',
      'Arthrotomie, luxation de la hanche. Ostéotomie du col fémoral à [ ] mm du petit trochanter. Préparation du cotyle, mise en place d\'un cotyle [cimenté / non cimenté] taille [ ]. Préparation du fût fémoral, tige [cimentée / non cimentée] taille [ ], tête [ ] mm, col [ ]. Essais : stabilité et longueur satisfaisantes. Réduction.',
      'Réparation capsulaire et des pelvi-trochantériens. Fermeture plan par plan. Agrafes.', 'Drain de Redon [oui / non].', ''),
    M('ortho', 'Prothèse totale de genou', 'Décubitus dorsal, garrot pneumatique à [ ] mmHg. Voie para-patellaire interne.',
      'Gonarthrose [fémoro-tibiale interne / tricompartimentaire], déformation en [varus / valgus] de [ ]°.',
      'Coupes tibiale et fémorales avec ancillaire, équilibrage ligamentaire. Mise en place des implants : fémur taille [ ], tibia taille [ ], insert [ ] mm, [resurfaçage rotulien / pas de resurfaçage]. Implants [cimentés / non cimentés]. Flexion-extension et stabilité satisfaisantes.',
      'Lâcher du garrot, hémostase. Fermeture de l\'arthrotomie, plan sous-cutané, agrafes.', 'Drain de Redon [oui / non].', ''),
    M('ortho', 'Ostéosynthèse d\'une fracture par plaque vissée', 'Installation [ ], garrot [oui / non]. Abord [ ] en regard du foyer de fracture.',
      'Fracture [ ] de [ ], déplacement [ ], [fermée / ouverte Cauchoix [ ]].',
      'Nettoyage du foyer, réduction anatomique contrôlée à l\'amplificateur de brillance. Ostéosynthèse par plaque [ ] de [ ] trous, [ ] vis [verrouillées / corticales]. Contrôle radioscopique de face et de profil satisfaisant.',
      'Fermeture plan par plan. Agrafes.', 'Drain de Redon [oui / non].', ''),
    M('ortho', 'Enclouage centromédullaire', 'Table orthopédique, traction [ ]. Abord [ ] pour le point d\'entrée.',
      'Fracture [diaphysaire / pertrochantérienne] de [ ].',
      'Réduction à foyer fermé sous amplificateur. Point d\'entrée, alésage [ ]. Mise en place d\'un clou [ ] de [ ] mm × [ ] mm, verrouillage [proximal / distal / statique / dynamique]. Contrôle radioscopique satisfaisant.',
      'Fermeture des incisions. Pansements.', '', ''),
    M('ortho', 'Arthroscopie du genou (méniscectomie / ligamentoplastie)', 'Décubitus dorsal, garrot pneumatique. Voies d\'abord antéro-latérale et antéro-médiale.',
      'Ménisque [interne / externe] : lésion [ ]. LCA [intact / rompu]. Cartilage [ ].',
      '[Méniscectomie partielle économe / suture méniscienne]. [Ligamentoplastie du LCA au [DIDT / tendon rotulien / tendon quadricipital], tunnels tibial et fémoral, fixation par [ ].] Lavage articulaire.',
      'Fermeture des voies d\'abord. Pansement compressif.', '', ''),
    M('ortho', 'Canal carpien (libération)', 'Décubitus dorsal, bras sur table à main, garrot. Anesthésie [locale / locorégionale].',
      'Nerf médian [ ] sous le ligament annulaire.', 'Incision palmaire. Section complète du ligament annulaire antérieur du carpe sous contrôle de la vue. Nerf médian libéré, [aspect ].',
      'Fermeture cutanée. Pansement.', '', ''),
    // ── Urologie ──
    M('uro', 'Résection transurétrale de prostate (RTUP)', 'Position de la taille. Résecteur [mono / bipolaire] [ ] Ch.',
      'Urètre [ ]. Prostate [ ] g, lobe médian [oui / non]. Vessie [ ].',
      'Résection de l\'adénome du col au veru montanum. Hémostase soigneuse. Évacuation des copeaux, poids [ ] g.',
      'Sonde vésicale à double courant [ ] Ch, lavage continu.', 'Lavage vésical continu.', 'Copeaux adressés en anatomopathologie.'),
    M('uro', 'Urétéroscopie souple au laser', 'Position de la taille. Fil guide de sécurité sous contrôle radioscopique.',
      'Calcul de [ ] mm [urétéral / caliciel / pyélique] à [droite / gauche].',
      'Gaine d\'accès urétérale [ ]. Urétéroscopie souple, fragmentation du calcul au laser Holmium [dusting / extraction par panier]. Contrôle final sans fragment résiduel significatif.',
      'Mise en place d\'une sonde JJ [ ] Ch × [ ] cm [oui / non].', '', 'Fragments adressés pour analyse morpho-constitutionnelle.'),
    M('uro', 'Cure d\'hydrocèle', 'Décubitus dorsal. Incision scrotale [droite / gauche].', 'Hydrocèle vaginale de [ ] mL, testicule [ ].',
      'Ouverture de la vaginale, évacuation du liquide. Résection et éversion de la vaginale. Hémostase soigneuse.', 'Fermeture en plans.', '', ''),
    M('uro', 'Circoncision', 'Décubitus dorsal. Anesthésie [locale / générale].', 'Phimosis [ ].',
      'Résection du prépuce. Hémostase à la pince bipolaire. Suture muco-cutanée par points résorbables.', 'Pansement.', '', ''),
    // ── Gynécologie-obstétrique ──
    M('gyneco', 'Césarienne', 'Décubitus dorsal, incision de Pfannenstiel. Antibioprophylaxie.',
      'Indication : [ ]. Liquide amniotique [ ].',
      'Hystérotomie segmentaire transversale. Extraction d\'un nouveau-né de sexe [ ], poids [ ] g, Apgar [ ]/[ ]. Délivrance [dirigée], révision utérine. Hystérorraphie en [un / deux] plans. Annexes [ ].',
      'Fermeture pariétale plan par plan. Surjet intradermique.', '', ''),
    M('gyneco', 'Hystérectomie totale', 'Voie [cœlioscopique / abdominale / vaginale].', 'Utérus de [ ] cm, [myomes / ]. Annexes [ ].',
      'Coagulation et section des ligaments ronds et [utéro-ovariens / lombo-ovariens]. Décollement vésico-utérin. Contrôle des pédicules utérins. Colpotomie, ablation de l\'utérus [± annexes]. Fermeture du fond vaginal.',
      'Contrôle de l\'hémostase. Fermeture pariétale.', '', 'Pièce adressée en anatomopathologie.'),
    M('gyneco', 'Cœlioscopie : kystectomie ovarienne', 'Cœlioscopie, open-cœlioscopie ombilicale, [ ] trocarts.',
      'Kyste ovarien [droit / gauche] de [ ] cm, aspect [ ]. Pelvis [ ].',
      'Kystectomie par clivage en conservant le parenchyme ovarien. Hémostase [bipolaire]. Extraction en sac.', 'Exsufflation, fermeture des orifices.', '', 'Kyste adressé en anatomopathologie.'),
    M('gyneco', 'Aspiration endo-utérine', 'Position gynécologique. Anesthésie [ ].', 'Utérus [ ], terme [ ] SA.',
      'Dilatation du col. Aspiration endo-utérine à la canule [ ]. Vacuité utérine contrôlée [échographie].', '', '', 'Produit adressé en anatomopathologie.'),
    // ── ORL et cervico-faciale ──
    M('orl', 'Amygdalectomie', 'Décubitus dorsal, ouvre-bouche de Boyle-Davis. Intubation orotrachéale.', 'Amygdales [hypertrophiques / cryptiques].',
      'Amygdalectomie bilatérale par dissection [froide / bipolaire]. Hémostase soigneuse des loges. Contrôle final sans saignement.', '', '', ''),
    M('orl', 'Septoplastie', 'Décubitus dorsal, tête surélevée. Infiltration de la cloison.', 'Déviation septale [ ].',
      'Incision [hémitransfixiante / de Killian]. Décollement muco-périchondral. Résection et repositionnement des parties déviées [cartilagineuses / osseuses]. [Turbinoplastie inférieure.]',
      'Fermeture muqueuse. [Méchage / attelles de Silastic].', '', ''),
    M('orl', 'Thyroïdectomie totale', 'Décubitus dorsal, billot sous les épaules. Cervicotomie de Kocher.', 'Thyroïde [multinodulaire / nodule de [ ] cm].',
      'Ouverture de la ligne blanche. Lobectomies [droite et gauche] avec repérage et conservation des nerfs récurrents [neuromonitoring] et des parathyroïdes. Ligature des pédicules.',
      'Hémostase. Fermeture plan par plan. Surjet intradermique.', 'Drain [oui / non].', 'Pièce adressée en anatomopathologie.'),
    M('orl', 'Aérateurs transtympaniques', 'Décubitus dorsal, microscope.', 'Otite séro-muqueuse [bilatérale], tympans [ ].',
      'Myringotomie antéro-inférieure, aspiration de [ ]. Mise en place d\'aérateurs [type ] des deux côtés.', '', '', ''),
    // ── Ophtalmologie ──
    M('ophtalmo', 'Phacoémulsification avec implant', 'Œil [droit / gauche]. Anesthésie [topique / péribulbaire].', 'Cataracte [ ].',
      'Incision principale cornéenne [ ] mm et contre-incision. Viscoélastique. Capsulorhexis circulaire continu. Hydrodissection. Phacoémulsification du noyau, aspiration des masses. Implant [ ] de [ ] D dans le sac. Lavage du viscoélastique. [Injection intracamérulaire de céfuroxime.]',
      'Incisions étanches [suture / sans suture].', '', ''),
    M('ophtalmo', 'Exérèse de ptérygion avec autogreffe conjonctivale', 'Œil [ ]. Anesthésie [ ].', 'Ptérygion [nasal / temporal] envahissant la cornée sur [ ] mm.',
      'Exérèse du ptérygion. [Application de mitomycine C.] Autogreffe conjonctivale prélevée en supéro-temporal, fixée par [colle / points].', '', '', 'Pièce adressée en anatomopathologie.'),
    M('ophtalmo', 'Trabéculectomie', 'Œil [ ]. Anesthésie [ ].', 'Glaucome [ ], PIO préopératoire [ ] mmHg.',
      'Volet conjonctival, volet scléral. [Antimétabolite.] Trabéculectomie, iridectomie périphérique. Suture du volet scléral.', 'Fermeture conjonctivale étanche.', '', ''),
    // ── Chirurgie plastique ──
    M('plastique', 'Abdominoplastie', 'Décubitus dorsal. Dessin préopératoire.', 'Tablier abdominal [ ], diastasis des droits [ ].',
      'Incision sus-pubienne, décollement jusqu\'au rebord costal. [Plicature des grands droits.] Transposition de l\'ombilic. Résection cutanéo-graisseuse de [ ] g.',
      'Fermeture en plans, surjet intradermique.', 'Drains de Redon [ ].', 'Pièce adressée en anatomopathologie.'),
    M('plastique', 'Réduction mammaire', 'Décubitus dorsal, demi-assis. Dessin préopératoire.', 'Hypertrophie mammaire bilatérale.',
      'Technique à pédicule [supérieur / supéro-interne / inférieur], cicatrice [en T inversé / verticale]. Résection [droite [ ] g / gauche [ ] g]. Ascension de la plaque aréolo-mamelonnaire.',
      'Fermeture en plans.', 'Drains [oui / non].', 'Pièces adressées en anatomopathologie.'),
    M('plastique', 'Greffe de peau mince', 'Installation [ ].', 'Perte de substance de [ ] cm² en [ ].',
      'Parage de la perte de substance. Prélèvement au dermatome de peau mince de [ ] mm à [ ]. [Expansion en filet]. Application et fixation de la greffe.', 'Pansement compressif [bourdonnet].', '', ''),
    M('plastique', 'Lipoaspiration', 'Installation [ ]. Infiltration [ ] mL.', 'Zones : [ ].',
      'Lipoaspiration à la canule de [ ] mm. Volume aspiré : [ ] mL.', 'Fermeture des orifices. Vêtement de contention.', '', ''),
    // ── Neurochirurgie ──
    M('neuro', 'Cure de hernie discale lombaire', 'Décubitus ventral. Repérage radioscopique du niveau [L4-L5 / L5-S1].',
      'Hernie discale [ ] [exclue / sous-ligamentaire] comprimant la racine [ ].',
      'Abord interlamaire [ ], flavectomie. Libération de la racine. Exérèse de la hernie et des fragments libres. Racine libre en fin d\'intervention.',
      'Hémostase. Fermeture plan par plan.', '', ''),
    M('neuro', 'Laminectomie lombaire (canal étroit)', 'Décubitus ventral. Repérage radioscopique.', 'Canal lombaire étroit [ ] aux niveaux [ ].',
      'Laminectomie [ ], recalibrage, foraminotomies [ ]. Dure-mère libre et battante.', 'Fermeture plan par plan.', 'Drain [oui / non].', ''),
    M('neuro', 'Dérivation ventriculo-péritonéale', 'Décubitus dorsal, tête tournée. Repérage du point de ponction [ ].', 'Hydrocéphalie [ ].',
      'Trou de trépan, ponction ventriculaire, LCR [ ]. Mise en place d\'une valve [ ] réglée à [ ]. Tunnelisation, cathéter péritonéal par mini-laparotomie.', 'Fermeture des incisions.', '', 'LCR adressé au laboratoire.'),
    // ── Chirurgie vasculaire ──
    M('vasculaire', 'Crossectomie et stripping de la grande veine saphène', 'Décubitus dorsal. Cartographie écho-doppler préopératoire.', 'Incontinence de la grande veine saphène [droite / gauche].',
      'Incision au pli de l\'aine. Crossectomie avec ligature des collatérales. Stripping [ ]. Phlébectomies étagées.', 'Fermeture. Bandage compressif.', '', ''),
    M('vasculaire', 'Création de fistule artério-veineuse (hémodialyse)', 'Bras [ ] sur table à main. Anesthésie [locale / locorégionale].', 'Artère [radiale / humérale] [ ], veine [céphalique / basilique] [ ] mm.',
      'Anastomose [termino-latérale] veine-artère au fil [ ]. Thrill présent en fin d\'intervention.', 'Fermeture cutanée.', '', ''),
    M('vasculaire', 'Pontage fémoro-poplité', 'Décubitus dorsal. Abords fémoral et poplité [sus / sous-articulaire].', 'Lésion [ ] de l\'artère fémorale superficielle.',
      'Héparinisation. Pontage [veineux saphène inversé / prothétique] fémoro-poplité. Anastomoses [ ]. Contrôle [doppler / artériographie] satisfaisant.', 'Fermeture plan par plan.', 'Drains [ ].', ''),
    M('vasculaire', 'Endartériectomie carotidienne', 'Décubitus dorsal, tête en rotation. Anesthésie [générale / locorégionale].', 'Sténose carotidienne interne [droite / gauche] de [ ] %.',
      'Cervicotomie présterno-cléido-mastoïdienne. Héparinisation, clampage [± shunt]. Endartériectomie. Fermeture [patch / directe]. Déclampage, contrôle.', 'Fermeture plan par plan.', 'Drain [ ].', 'Plaque adressée en anatomopathologie.'),
    // ── Chirurgie thoracique et cardiovasculaire ──
    M('thoracique', 'Drainage thoracique', 'Décubitus [dorsal / latéral]. Anesthésie locale.', '[Pneumothorax / épanchement pleural] [droit / gauche].',
      'Incision au [ ] espace intercostal ligne axillaire [ ]. Mise en place d\'un drain [ ] Ch. Issue de [air / liquide [ ]].', 'Fixation du drain, pansement.', 'Drain en aspiration à [ ] cmH2O.', 'Liquide adressé au laboratoire.'),
    M('thoracique', 'Lobectomie pulmonaire par vidéothoracoscopie', 'Décubitus latéral, intubation sélective. [ ] trocarts.', 'Lésion [ ] du lobe [ ].',
      'Dissection et section des éléments du hile lobaire (veine, artères, bronche) à la pince mécanique. Curage ganglionnaire [ ]. Extraction en sac.', 'Fermeture.', 'Drain thoracique [ ] Ch.', 'Pièce et ganglions adressés en anatomopathologie.'),
    M('thoracique', 'Pontage aorto-coronarien', 'Sternotomie médiane. Circulation extracorporelle [oui / non].', 'Lésions coronaires : [ ].',
      'Prélèvement [artère mammaire interne gauche / greffons veineux]. [ ] pontages : [ ]. Sevrage de la CEC [ ].', 'Fermeture sternale par fils d\'acier. Fermeture plan par plan.', 'Drains médiastinaux [ ].', ''),
    // ── Chirurgie pédiatrique ──
    M('pediatrique', 'Cure de hernie inguinale de l\'enfant', 'Décubitus dorsal. Incision dans le pli inguinal.', 'Hernie inguinale [droite / gauche], canal péritonéo-vaginal perméable.',
      'Ouverture de l\'aponévrose, dissection du sac du cordon. Ligature haute du sac.', 'Fermeture en plans, surjet intradermique résorbable.', '', ''),
    M('pediatrique', 'Orchidopexie', 'Décubitus dorsal. Incision inguinale [ ].', 'Testicule [ ] en position [ ].',
      'Libération du cordon, ligature du canal péritonéo-vaginal. Abaissement du testicule et fixation dans une poche sous-dartoïque.', 'Fermeture des incisions.', '', ''),
    M('pediatrique', 'Appendicectomie de l\'enfant', 'Voie [cœlioscopique / Mac Burney].', 'Appendice [ ], péritonite [non / localisée / généralisée].',
      'Appendicectomie. [Lavage péritonéal.]', 'Fermeture.', '', 'Appendice adressé en anatomopathologie.'),
    // ── Chirurgie maxillo-faciale ──
    M('maxillo', 'Extraction de dents de sagesse incluses', 'Décubitus dorsal. Anesthésie [locale / générale].', 'Dents [38 / 48 / 18 / 28] [incluses / enclavées].',
      'Incision, lambeau muco-périosté. Ostéotomie, [séparation coronoradiculaire]. Avulsion. Curetage, régularisation osseuse.', 'Sutures résorbables.', '', ''),
    M('maxillo', 'Ostéosynthèse d\'une fracture de la mandibule', 'Décubitus dorsal, intubation [nasotrachéale].', 'Fracture [ ] de la mandibule.',
      'Blocage maxillo-mandibulaire peropératoire. Abord [endobuccal]. Réduction et ostéosynthèse par miniplaques [ ]. Contrôle de l\'occlusion.', 'Fermeture muqueuse.', '', ''),
    M('maxillo', 'Énucléation d\'un kyste des maxillaires', 'Décubitus dorsal. Anesthésie [ ].', 'Kyste [ ] de [ ] cm en regard de [ ].',
      'Lambeau, fenêtre osseuse. Énucléation complète du kyste. [Extraction / traitement de la dent causale.]', 'Fermeture muqueuse.', '', 'Kyste adressé en anatomopathologie.'),
  ];
  window.CHIR_SPECIALITES = SPECIALITES;
  window.CHIR_MODELES_SPEC = L;
  window.chirSpecialite = chirSpecialite;
})();
