/* ═══════════════════════════════════════════════════════════════════════
   DÉMO Cabinet — fausse base de données « Supabase » en mémoire.
   Remplace le client supabase-js réel : aucune connexion réseau, aucune
   donnée réelle. Tout vit dans un objet JS, repart à zéro au rechargement.
   Reproduit la partie de l'API supabase-js que l'application utilise :
   from().select/insert/update/delete/upsert + filtres + order/limit/range
   + single/maybeSingle, rpc() (renvoie vide), channel() (sans effet).
   ═══════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  // ───────── Données fictives de démonstration ─────────
  var now = Date.now();
  function iso(daysAgo) { return new Date(now - daysAgo * 86400000).toISOString(); }
  function jj(daysAgo) {
    var d = new Date(now - daysAgo * 86400000);
    return ('0' + d.getDate()).slice(-2) + '/' + ('0' + (d.getMonth() + 1)).slice(-2) + '/' + d.getFullYear();
  }
  function jjiso(daysAgo) {
    var d = new Date(now - daysAgo * 86400000);
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }

  var DB = {
    patients: [
      {
        id: 'demo-p1', name: 'Besma Trabelsi (exemple)', age: 58, sex: 'F',
        phone: '—', adresse: 'Jdeida, Manouba',
        antec: 'HTA depuis 2015 · Diabète type 2 · Dyslipidémie',
        allergies: 'Pénicilline (éruption cutanée)',
        fdr: 'HTA, diabète, surpoids',
        colors: null, suivi: {}, bilans_sc_state: null, bilans_sc_state_modal: null,
        cnam_type: 'Tiers payant', cnam_carnet: 'oui',
        traitement_chronique: 'Amlor 5 mg : 1 cp/j\nMetformine 850 mg : 2 cp/j\nAtorvastatine 20 mg : 1 cp le soir',
        dob: '1968-03-14', notes: '', cnam_caisse: 'CNSS', cnam_rang: 'Assuré(e)',
        cnam_lien: '', cnam_matricule: '—', created_at: iso(420)
      },
      {
        id: 'demo-p2', name: 'Khaled Mejri (exemple)', age: 45, sex: 'M',
        phone: '—', adresse: 'Tebourba, Manouba',
        antec: 'Tabagisme actif (20 PA) · Lombalgie chronique',
        allergies: 'Aucune connue', fdr: 'Tabac, sédentarité',
        colors: null, suivi: {}, bilans_sc_state: null, bilans_sc_state_modal: null,
        cnam_type: 'APCI', cnam_carnet: 'oui',
        traitement_chronique: '',
        dob: '1981-07-02', notes: '', cnam_caisse: 'CNRPS', cnam_rang: 'Assuré(e)',
        cnam_lien: '', cnam_matricule: '—', created_at: iso(200)
      },
      {
        id: 'demo-p3', name: 'Lina Bouazizi (exemple)', age: 6, sex: 'F',
        phone: '—', adresse: 'Jdeida, Manouba',
        antec: 'RAS · Vaccinations à jour', allergies: 'Aucune connue', fdr: '',
        colors: null, suivi: {}, bilans_sc_state: null, bilans_sc_state_modal: null,
        cnam_type: 'Tiers payant', cnam_carnet: 'oui', traitement_chronique: '',
        dob: '2020-01-20', notes: '', cnam_caisse: 'CNSS', cnam_rang: 'Enfant',
        cnam_lien: 'Mère', cnam_matricule: '—', created_at: iso(90)
      }
    ],
    consultations: [
      {
        id: 'demo-c1', patient_id: 'demo-p1', date: jj(90), date_iso: jjiso(90),
        motif: 'Suivi HTA + diabète', diag: 'HTA non contrôlée', notes: 'Observance correcte.',
        traitement: 'Amlor 5 mg 1cp/j ; Metformine 850 2cp/j',
        ta: '16/9', pouls: '78', poids: '84', temp: '36.8', prix: '0',
        prochain_rdv: '', created_at: iso(90),
        glyc: '1.4', taille: '162', sat_o2: '98', hba1c: '7.8', ldl: '1.3', hdl: '0.4', exam_checks: null
      },
      {
        id: 'demo-c2', patient_id: 'demo-p1', date: jj(30), date_iso: jjiso(30),
        motif: 'Contrôle tension', diag: 'Amélioration TA', notes: 'Bonne tolérance du traitement.',
        traitement: 'Poursuite du traitement',
        ta: '14/8', pouls: '72', poids: '83', temp: '36.7', prix: '0',
        prochain_rdv: '', created_at: iso(30),
        glyc: '1.2', taille: '162', sat_o2: '99', hba1c: '7.2', ldl: '1.1', hdl: '0.45', exam_checks: null
      },
      {
        id: 'demo-c3', patient_id: 'demo-p2', date: jj(60), date_iso: jjiso(60),
        motif: 'Lombalgie', diag: 'Lombalgie commune', notes: 'Conseils posturaux.',
        traitement: 'Paracétamol 1 g si douleur', ta: '13/8', pouls: '70', poids: '78', temp: '36.6',
        prix: '0', prochain_rdv: '', created_at: iso(60),
        glyc: '', taille: '176', sat_o2: '98', hba1c: '', ldl: '', hdl: '', exam_checks: null
      }
    ]
  };

  // tables connues de l'app mais vides en démo : créées à la volée
  function tbl(name) { if (!DB[name]) DB[name] = []; return DB[name]; }
  var SEQ = {};
  function nextId(name) { SEQ[name] = (SEQ[name] || 0) + 1; return 'demo-' + name + '-' + SEQ[name]; }

  // ───────── Moteur de filtre ─────────
  function like(val, pat, ci) {
    val = String(val == null ? '' : val); pat = String(pat);
    if (ci) { val = val.toLowerCase(); pat = pat.toLowerCase(); }
    var re = '^' + pat.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.') + '$';
    try { return new RegExp(re).test(val); } catch (e) { return false; }
  }
  function applyPred(rows, p) {
    return rows.filter(function (r) {
      var v = r[p.col];
      switch (p.op) {
        case 'eq': return v == p.val;
        case 'neq': return v != p.val;
        case 'gt': return v > p.val;
        case 'gte': return v >= p.val;
        case 'lt': return v < p.val;
        case 'lte': return v <= p.val;
        case 'in': return (p.val || []).indexOf(v) !== -1;
        case 'like': return like(v, p.val, false);
        case 'ilike': return like(v, p.val, true);
        case 'is': return p.val === null ? (v === null || v === undefined) : v === p.val;
        case 'not_is': return p.val === null ? !(v === null || v === undefined) : v !== p.val;
        case 'contains':
          if (Array.isArray(v)) { var want = Array.isArray(p.val) ? p.val : [p.val]; return want.every(function (w) { return v.indexOf(w) !== -1; }); }
          return false;
        default: return true;
      }
    });
  }

  // ───────── Query builder thenable ─────────
  function Query(name) {
    this.name = name; this.preds = []; this.op = 'select';
    this.payload = null; this.projection = null;
    this._order = null; this._limit = null; this._range = null;
    this._single = false; this._maybe = false; this._returning = false;
    this._count = null; this._head = false;
  }
  var P = Query.prototype;
  function f(op) { return function (col, val) { this.preds.push({ col: col, op: op, val: val }); return this; }; }
  P.eq = f('eq'); P.neq = f('neq'); P.gt = f('gt'); P.gte = f('gte');
  P.lt = f('lt'); P.lte = f('lte'); P.like = f('like'); P.ilike = f('ilike'); P.in = f('in');
  P.is = function (col, val) { this.preds.push({ col: col, op: 'is', val: val }); return this; };
  P.contains = function (col, val) { this.preds.push({ col: col, op: 'contains', val: val }); return this; };
  P.not = function (col, op, val) { this.preds.push({ col: col, op: op === 'is' ? 'not_is' : ('neq'), val: val }); return this; };
  P.match = function (obj) { var self = this; Object.keys(obj || {}).forEach(function (k) { self.preds.push({ col: k, op: 'eq', val: obj[k] }); }); return this; };
  P.order = function (col, opts) { this._order = { col: col, asc: !opts || opts.ascending !== false }; return this; };
  P.limit = function (n) { this._limit = n; return this; };
  P.range = function (a, b) { this._range = [a, b]; return this; };
  P.single = function () { this._single = true; return this; };
  P.maybeSingle = function () { this._maybe = true; return this; };
  P.select = function (cols, opts) {
    this.projection = cols || '*';
    if (opts && opts.count) this._count = opts.count;
    if (opts && opts.head) this._head = true;
    if (this.op !== 'select') this._returning = true;
    return this;
  };
  P.insert = function (vals) { this.op = 'insert'; this.payload = vals; return this; };
  P.update = function (vals) { this.op = 'update'; this.payload = vals; return this; };
  P.upsert = function (vals) { this.op = 'upsert'; this.payload = vals; return this; };
  P.delete = function () { this.op = 'delete'; return this; };

  P._run = function () {
    var rows = tbl(this.name);
    try {
      if (this.op === 'select') {
        var out = applyPredAll(rows.slice(), this.preds);
        if (this._order) {
          var o = this._order;
          out.sort(function (a, b) { var x = a[o.col], y = b[o.col]; if (x == y) return 0; return (x > y ? 1 : -1) * (o.asc ? 1 : -1); });
        }
        if (this._range) out = out.slice(this._range[0], this._range[1] + 1);
        if (this._limit != null) out = out.slice(0, this._limit);
        if (this._head) return { data: null, error: null, count: rows.length, status: 200 };
        if (this._single || this._maybe) return { data: out[0] != null ? out[0] : null, error: null, status: 200 };
        return { data: out, error: null, count: this._count ? rows.length : undefined, status: 200 };
      }
      if (this.op === 'insert' || this.op === 'upsert') {
        var arr = Array.isArray(this.payload) ? this.payload : [this.payload];
        var ins = [];
        var self = this;
        arr.forEach(function (row) {
          row = Object.assign({}, row);
          if (self.op === 'upsert' && row.id != null) {
            var i = rows.findIndex(function (r) { return r.id === row.id; });
            if (i !== -1) { rows[i] = Object.assign({}, rows[i], row); ins.push(rows[i]); return; }
          }
          if (row.id == null) row.id = nextId(self.name);
          if (row.created_at == null) row.created_at = new Date().toISOString();
          rows.push(row); ins.push(row);
        });
        var d = this._returning ? (this._single ? ins[0] : ins) : null;
        return { data: d, error: null, status: 201 };
      }
      if (this.op === 'update') {
        var match = applyPredAll(rows, this.preds);
        var pl = this.payload || {};
        match.forEach(function (r) { Object.keys(pl).forEach(function (k) { r[k] = pl[k]; }); });
        var du = this._returning ? (this._single ? match[0] : match) : null;
        return { data: du, error: null, status: 200 };
      }
      if (this.op === 'delete') {
        var toDel = applyPredAll(rows, this.preds);
        DB[this.name] = rows.filter(function (r) { return toDel.indexOf(r) === -1; });
        return { data: this._returning ? toDel : null, error: null, status: 200 };
      }
    } catch (e) {
      return { data: null, error: { message: String(e && e.message || e) }, status: 500 };
    }
    return { data: null, error: null, status: 200 };
  };
  function applyPredAll(rows, preds) { preds.forEach(function (p) { rows = applyPred(rows, p); }); return rows; }

  P.then = function (resolve, reject) { try { return Promise.resolve(this._run()).then(resolve, reject); } catch (e) { return Promise.reject(e).catch(reject); } };
  P.catch = function (fn) { return Promise.resolve(this._run()).catch(fn); };
  P.finally = function (fn) { return Promise.resolve(this._run()).finally(fn); };

  // ───────── Client ─────────
  function createClient() {
    var channelObj = {
      on: function () { return this; },
      subscribe: function (cb) { if (typeof cb === 'function') try { cb('SUBSCRIBED'); } catch (e) {} return this; },
      unsubscribe: function () { return Promise.resolve('ok'); },
      send: function () { return Promise.resolve('ok'); }
    };
    return {
      from: function (name) { return new Query(name); },
      rpc: function () { return Promise.resolve({ data: [], error: null, status: 200 }); },
      channel: function () { return channelObj; },
      removeChannel: function () { return Promise.resolve('ok'); },
      removeAllChannels: function () { return Promise.resolve([]); },
      getChannels: function () { return []; },
      auth: {
        getSession: function () { return Promise.resolve({ data: { session: null }, error: null }); },
        getUser: function () { return Promise.resolve({ data: { user: null }, error: null }); },
        onAuthStateChange: function () { return { data: { subscription: { unsubscribe: function () {} } } }; },
        signOut: function () { return Promise.resolve({ error: null }); }
      }
    };
  }

  window.supabase = { createClient: createClient };
  window.__DEMO_DB__ = DB; // exposé pour inspection éventuelle
})();
