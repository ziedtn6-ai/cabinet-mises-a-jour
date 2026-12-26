/* ═══════════════════════════════════════════════════════════════════════════
   Cabinet — MIGRATION : reprise des dossiers patients d'un autre logiciel
   (MEDWIN et tout logiciel qui exporte ses données).

   Formats lus SANS Internet et sans bibliothèque :
     • dBase / FoxPro / Visual FoxPro (.dbf) avec mémos (.fpt, .dbt)  ← MEDWIN
     • CSV / TSV / TXT délimité (; , tabulation |), tout encodage
     • Excel .xlsx / .xlsm, LibreOffice .ods, Excel 2003 XML, tableaux HTML (.xls/.htm)
     • JSON (dont l'export complet de Cabinet), XML
     • Archives .zip (sauvegarde complète), dossier entier
   Avec bibliothèque chargée à la demande (vendor/ ou Internet) :
     • ancien Excel .xls (BIFF), .xlsb, .numbers  → SheetJS
     • SQLite (.db, .sqlite)                        → sql.js

   Écrit dans les tables `patients` et `consultations` par le client `sb`
   (Supabase en ligne, ou serveur local compatible pour la version de bureau).
   Chaque import est enregistré et peut être annulé.
   Point d'entrée : CabMigration.ouvrir()
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (window.CabMigration) return;

  var VERSION = '1.0.0';
  var MANIFEST_KEY = 'cab_migration_imports_v1';

  /* ───────────────────────── 1. Petits outils ───────────────────────── */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function norm(s) { return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, ''); }
  function normTxt(s) { return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9؀-ۿ]+/g, ' ').trim(); }
  function DV(u8) { return new DataView(u8.buffer, u8.byteOffset, u8.byteLength); }
  function ascii(u8) { var s = ''; for (var i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]); return s; }
  function isEmpty(v) { return v == null || (typeof v === 'string' && v.trim() === ''); }
  function str(v) { if (v == null) return ''; if (typeof v === 'boolean') return v ? 'Oui' : 'Non'; return String(v).trim(); }
  function pause() { return new Promise(function (r) { setTimeout(r, 0); }); }
  function fmtN(n) { return Number(n || 0).toLocaleString('fr-FR'); }
  function pct(x) { return Math.round((x || 0) * 100) + ' %'; }
  function base(name) { return String(name).split(/[\\/]/).pop(); }
  function stem(name) { return base(name).replace(/\.[^.]*$/, ''); }
  function ext(name) { var m = /\.([^.\\/]+)$/.exec(name); return m ? m[1].toLowerCase() : ''; }
  function dir(name) { var i = Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\')); return i < 0 ? '' : name.slice(0, i).toLowerCase(); }
  function humanCol(c) { return String(c).replace(/_/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase().replace(/^./, function (x) { return x.toUpperCase(); }); }

  /* ───────────────────────── 2. Encodages ───────────────────────── */
  var HI = {
    cp437: 'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■ ',
    cp850: 'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜø£Ø×ƒáíóúñÑªº¿®¬½¼¡«»░▒▓│┤ÁÂÀ©╣║╗╝¢¥┐└┴┬├─┼ãÃ╚╔╩╦╠═╬¤ðÐÊËÈıÍÎÏ┘┌█▄¦Ì▀ÓßÔÒõÕµþÞÚÛÙýÝ¯´­±‗¾¶§÷¸°¨·¹³²■ '
  };
  var ENCODAGES = [
    ['auto', 'Automatique'], ['windows-1252', 'Windows Europe (1252)'], ['windows-1256', 'Windows arabe (1256)'],
    ['utf-8', 'UTF-8'], ['cp850', 'DOS Europe (850)'], ['cp437', 'DOS US (437)'], ['iso-8859-1', 'ISO-8859-1'],
    ['iso-8859-6', 'ISO arabe (8859-6)'], ['utf-16le', 'UTF-16']
  ];
  var _dec = {};
  function decode(u8, enc) {
    if (!u8 || !u8.length) return '';
    if (HI[enc]) {
      var t = HI[enc], out = '';
      for (var i = 0; i < u8.length; i++) { var b = u8[i]; out += b < 128 ? String.fromCharCode(b) : t[b - 128]; }
      return out;
    }
    try { return (_dec[enc] || (_dec[enc] = new TextDecoder(enc))).decode(u8); }
    catch (e) { return (_dec.w || (_dec.w = new TextDecoder('windows-1252'))).decode(u8); }
  }
  // Devine l'encodage d'octets sans BOM : UTF-8 valide, arabe 1256, DOS 850, sinon Windows 1252
  function guessSingleByte(u8) {
    var fr = 0, ar = 0, dos = 0, hi = 0;
    for (var i = 0; i < u8.length; i++) {
      var b = u8[i]; if (b < 0x80) continue; hi++;
      if (b === 0x82 || b === 0x85 || b === 0x87 || b === 0x88 || b === 0x8A || b === 0x93 || b === 0x96 || b === 0x97 || b === 0x8C || b === 0x83) dos++;
      if (b === 0xE0 || b === 0xE2 || (b >= 0xE7 && b <= 0xEB) || b === 0xEE || b === 0xEF || b === 0xF4 || b === 0xF9 || b === 0xFB) fr++;
      if ((b >= 0xC1 && b <= 0xDF && b !== 0xD7) || b === 0xE1 || (b >= 0xE3 && b <= 0xE6) || b === 0xEC || b === 0xED) ar++;
    }
    if (!hi) return 'windows-1252';
    if (dos > hi * 0.4 && dos > fr) return 'cp850';
    if (ar > 20 && ar > fr * 2) return 'windows-1256';
    return 'windows-1252';
  }
  function guessEncoding(u8) {
    if (u8[0] === 0xEF && u8[1] === 0xBB && u8[2] === 0xBF) return 'utf-8';
    if (u8[0] === 0xFF && u8[1] === 0xFE) return 'utf-16le';
    if (u8[0] === 0xFE && u8[1] === 0xFF) return 'utf-16be';
    var s = u8.subarray(0, Math.min(u8.length, 4e6)), hi = false;
    for (var i = 0; i < s.length; i++) if (s[i] >= 0x80) { hi = true; break; }
    if (!hi) return 'utf-8';
    var end = s.length; while (end > 0 && end > s.length - 4 && s[end - 1] >= 0x80) end--;
    try { new TextDecoder('utf-8', { fatal: true }).decode(s.subarray(0, end)); return 'utf-8'; } catch (e) { /* pas UTF-8 */ }
    return guessSingleByte(s);
  }
  function decodeText(u8, enc) {
    var e = enc && enc !== 'auto' ? enc : guessEncoding(u8);
    var t = decode(u8, e);
    if (t.charCodeAt(0) === 0xFEFF) t = t.slice(1);
    return { text: t, encoding: e };
  }

  /* ───────────────────────── 3. RTF → texte (mémos) ───────────────────────── */
  function rtfToText(rtf, enc) {
    var out = '', i = 0, depth = 0, skip = [], skipDepth = -1, uc = 1;
    var bytes = [];
    function flush() { if (bytes.length) { out += decode(new Uint8Array(bytes), enc); bytes = []; } }
    while (i < rtf.length) {
      var c = rtf[i];
      if (c === '{') { depth++; i++; continue; }
      if (c === '}') { if (depth === skipDepth) skipDepth = -1; depth--; i++; continue; }
      if (c === '\\') {
        var n = rtf[i + 1];
        if (n === "'") { if (skipDepth < 0) bytes.push(parseInt(rtf.substr(i + 2, 2), 16)); i += 4; continue; }
        flush();
        if (n === '\\' || n === '{' || n === '}') { if (skipDepth < 0) out += n; i += 2; continue; }
        if (n === '*') { if (skipDepth < 0) skipDepth = depth; i += 2; continue; }
        var m = /^\\([a-zA-Z]+)(-?\d+)? ?/.exec(rtf.slice(i, i + 40));
        if (!m) { i += 2; continue; }
        var w = m[1], arg = m[2];
        i += m[0].length;
        if (skipDepth >= 0) continue;
        if (/^(fonttbl|colortbl|stylesheet|info|pict|object|header|footer|listtable|listoverridetable|rsidtbl|generator|themedata|latentstyles)$/.test(w)) { skipDepth = depth; continue; }
        if (w === 'par' || w === 'line' || w === 'row') out += '\n';
        else if (w === 'tab' || w === 'cell') out += '\t';
        else if (w === 'uc') uc = +arg || 1;
        else if (w === 'u') { var cp = +arg; if (cp < 0) cp += 65536; out += String.fromCharCode(cp); i += uc; }
        continue;
      }
      if (c === '\r' || c === '\n') { i++; continue; }
      flush(); if (skipDepth < 0) out += c; i++;
    }
    flush();
    return out.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }
  function cleanMemo(t, enc) {
    if (!t) return '';
    t = t.replace(/\u0000+$/g, '').replace(/\u0000/g, ' ');
    if (/^\s*\{\\rtf/.test(t)) t = rtfToText(t, enc);
    return t.replace(/\r\n?/g, '\n').trim();
  }

  /* ───────────────────────── 4. dBase / FoxPro / Visual FoxPro ───────────────────────── */
  var DBF_VERSIONS = [0x02, 0x03, 0x30, 0x31, 0x32, 0x43, 0x63, 0x83, 0x8B, 0x8E, 0xCB, 0xE5, 0xF5, 0xFB];
  var DBF_CP = { 0x01: 'cp437', 0x02: 'cp850', 0x03: 'windows-1252', 0x57: 'windows-1252', 0x58: 'windows-1252', 0x59: 'windows-1252',
    0x64: 'windows-1250', 0x65: 'ibm866', 0x7D: 'windows-1255', 0x7E: 'windows-1256', 0xC8: 'windows-1250', 0xC9: 'windows-1251',
    0xCA: 'windows-1254', 0xCB: 'windows-1253', 0x26: 'ibm866', 0x7C: 'windows-874' };
  function looksLikeDBF(u8) {
    if (u8.length < 66 || DBF_VERSIONS.indexOf(u8[0]) < 0) return false;
    var dv = DV(u8), hlen = dv.getUint16(8, true), rlen = dv.getUint16(10, true);
    if (hlen < 65 || rlen < 1 || hlen > u8.length || u8[2] > 12 || u8[3] > 31) return false;
    for (var p = 32; p < hlen; p += 32) if (u8[p] === 0x0D) return true;
    return false;
  }
  function memoReader(memo, ver) {
    if (!memo) return null;
    var m = memo.u8, dv = DV(m);
    if (memo.kind === 'fpt') {
      var bs = dv.getUint16(6, false) || 64;
      return function (ptr) {
        var o = ptr * bs; if (!ptr || o + 8 > m.length) return null;
        var t = dv.getUint32(o, false), L = dv.getUint32(o + 4, false);
        if (o + 8 + L > m.length) L = m.length - o - 8;
        return { binary: t === 0, data: m.subarray(o + 8, o + 8 + L) };
      };
    }
    var bs2 = (ver === 0x8B || ver === 0xCB || ver === 0x8E) ? (dv.getUint16(20, true) || 512) : 512;
    return function (ptr) {
      var o = ptr * bs2; if (!ptr || o >= m.length) return null;
      if (m[o] === 0xFF && m[o + 1] === 0xFF && m[o + 2] === 0x08 && m[o + 3] === 0x00) {
        var L = dv.getUint32(o + 4, true); return { binary: false, data: m.subarray(o + 8, Math.min(m.length, o + L)) };
      }
      var e = o; while (e < m.length && m[e] !== 0x1A) e++;
      return { binary: false, data: m.subarray(o, e) };
    };
  }
  function pad(n, w) { n = String(n); while (n.length < (w || 2)) n = '0' + n; return n; }
  function parseDBF(name, u8, memo, encChoice, inclureSupprimes) {
    var dv = DV(u8), ver = u8[0], n = dv.getUint32(4, true), hlen = dv.getUint16(8, true), rlen = dv.getUint16(10, true);
    var vfp = ver === 0x30 || ver === 0x31 || ver === 0x32;
    var fields = [], p = 32, off = 1;
    while (p + 32 <= hlen && u8[p] !== 0x0D) {
      var fname = ascii(u8.subarray(p, p + 11)).replace(/\0[\s\S]*$/, '').trim();
      var type = String.fromCharCode(u8[p + 11]).toUpperCase();
      var len = u8[p + 16], dec = u8[p + 17];
      if (type === 'C' && !vfp && dec) len += dec * 256;
      fields.push({ name: fname || ('CHAMP' + (fields.length + 1)), type: type, off: off, len: len });
      off += len; p += 32;
    }
    if (vfp && off !== rlen) { // déplacement déclaré par Visual FoxPro
      p = 32; for (var k = 0; k < fields.length; k++, p += 32) { var d = dv.getUint32(p + 12, true); if (d) fields[k].off = d; }
    }
    var declared = DBF_CP[u8[29]] || null, enc = encChoice;
    if (!enc || enc === 'auto') {
      var sample = [], total = 0;
      for (var r = 0; r < Math.min(n, 3000) && total < 400000; r++) {
        var b0 = hlen + r * rlen;
        for (var f = 0; f < fields.length; f++) if (fields[f].type === 'C' || fields[f].type === 'V') {
          var sub = u8.subarray(b0 + fields[f].off, b0 + fields[f].off + fields[f].len); sample.push(sub); total += sub.length;
        }
      }
      var flat = new Uint8Array(total), q = 0; sample.forEach(function (s) { flat.set(s, q); q += s.length; });
      var guess = guessEncoding(flat);
      enc = declared && declared !== 'windows-1252' ? declared : (guess === 'utf-8' ? (flat.some(function (x) { return x >= 0x80; }) ? 'utf-8' : (declared || 'windows-1252')) : guess);
    }
    var readMemo = memoReader(memo, ver), memoMissing = false;
    var cols = [], rows = [], deleted = 0, binary = 0;
    fields.forEach(function (fd) {
      if (fd.type === '0') return;
      var t = 'text';
      if (fd.type === 'N' || fd.type === 'F' || fd.type === 'I' || fd.type === 'Y' || (fd.type === 'B' && vfp)) t = 'number';
      else if (fd.type === 'D' || fd.type === 'T' || fd.type === '@') t = 'date';
      else if (fd.type === 'L') t = 'bool';
      else if (fd.type === 'G' || fd.type === 'P' || fd.type === 'Q' || fd.type === 'W') t = 'binary';
      cols.push({ name: fd.name, type: t, dbfType: fd.type });
    });
    var useful = fields.filter(function (fd) { return fd.type !== '0'; });
    var lim = Math.min(n, Math.floor((u8.length - hlen) / rlen));
    for (var i = 0; i < lim; i++) {
      var base0 = hlen + i * rlen;
      if (u8[base0] === 0x2A) { deleted++; if (!inclureSupprimes) continue; }
      if (u8[base0] === 0x1A) break;
      var row = {};
      for (var j = 0; j < useful.length; j++) {
        var fd2 = useful[j], o = base0 + fd2.off, raw = u8.subarray(o, o + fd2.len), v = null;
        switch (fd2.type) {
          case 'C': case 'V': v = decode(raw, enc).replace(/[\u0000\s]+$/, ''); if (v === '') v = null; break;
          case 'N': case 'F': { var s = ascii(raw).trim(); v = s === '' || /^\*+$/.test(s) ? null : parseFloat(s.replace(',', '.')); if (v !== v) v = null; break; }
          case 'I': v = dv.getInt32(o, true); break;
          case 'Y': v = Number(dv.getBigInt64(o, true)) / 10000; break;
          case 'B':
            if (vfp && fd2.len === 8) { v = dv.getFloat64(o, true); break; }
          /* falls through : mémo binaire dBase */
          case 'M': case 'G': case 'P': case 'W': {
            var ptr = fd2.len === 4 ? dv.getUint32(o, true) : parseInt(ascii(raw).trim() || '0', 10);
            if (!ptr) { v = null; break; }
            if (!readMemo) { memoMissing = true; v = null; break; }
            var mm = readMemo(ptr);
            if (!mm) { v = null; break; }
            if (fd2.type !== 'M' && fd2.type !== 'B' || mm.binary) { binary++; v = null; break; }
            v = cleanMemo(decode(mm.data, enc), enc) || null; break;
          }
          case 'D': { var ds = ascii(raw).trim(); v = /^\d{8}$/.test(ds) && ds !== '00000000' ? ds.slice(0, 4) + '-' + ds.slice(4, 6) + '-' + ds.slice(6, 8) : null; break; }
          case 'T': case '@': {
            var jd = dv.getInt32(o, fd2.type === 'T'), ms = dv.getInt32(o + 4, fd2.type === 'T');
            if (fd2.type === '@') { v = null; break; }
            if (!jd) { v = null; break; }
            var dt = new Date((jd - 2440588) * 86400000 + ms);
            v = dt.getUTCFullYear() + '-' + pad(dt.getUTCMonth() + 1) + '-' + pad(dt.getUTCDate());
            if (ms) v += ' ' + pad(dt.getUTCHours()) + ':' + pad(dt.getUTCMinutes());
            break;
          }
          case 'L': { var c = String.fromCharCode(raw[0]); v = /[TtYyOo]/.test(c) ? true : /[FfNn]/.test(c) ? false : null; break; }
          default: v = null;
        }
        row[fd2.name] = v;
      }
      rows.push(row);
    }
    var warn = [];
    if (memoMissing) warn.push('Fichier mémo (.FPT / .DBT) absent : les textes longs (observations, antécédents…) ne sont pas lus. Ajoutez le fichier ' + stem(name) + '.FPT.');
    if (lim < n) warn.push('Fichier tronqué : ' + fmtN(n - lim) + ' fiche(s) illisible(s) à la fin.');
    return { name: stem(name), file: name, kind: 'DBF' + (vfp ? ' Visual FoxPro' : ' dBase/FoxPro'), columns: cols, rows: rows,
      encoding: enc, encodable: true, deleted: deleted, warnings: warn, memo: !!memo };
  }

  /* ───────────────────────── 5. Texte délimité (CSV…) ───────────────────────── */
  function parseDelimited(text, delim) {
    var rows = [], row = [], cell = '', q = false, i = 0, L = text.length;
    while (i < L) {
      var c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i += 2; continue; } q = false; i++; continue; }
        cell += c; i++; continue;
      }
      if (c === '"' && cell === '') { q = true; i++; continue; }
      if (c === delim) { row.push(cell); cell = ''; i++; continue; }
      if (c === '\n' || c === '\r') { row.push(cell); rows.push(row); row = []; cell = ''; if (c === '\r' && text[i + 1] === '\n') i++; i++; continue; }
      cell += c; i++;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(function (r) { return r.length > 1 || (r[0] || '').trim() !== ''; });
  }
  function detectDelim(text) {
    var lines = text.split(/\r?\n/).filter(function (l) { return l.trim(); }).slice(0, 30), best = ',', bestScore = -1;
    [';', ',', '\t', '|'].forEach(function (d) {
      var counts = lines.map(function (l) { return l.replace(/"[^"]*"/g, '').split(d).length - 1; });
      if (!counts.length || !counts[0]) return;
      var same = counts.filter(function (c) { return c === counts[0]; }).length / counts.length;
      var score = counts[0] * same;
      if (score > bestScore) { bestScore = score; best = d; }
    });
    return best;
  }
  function tableFromMatrix(name, file, kind, m, extra) {
    m = m.filter(function (r) { return r && r.some(function (v) { return !isEmpty(v); }); });
    if (!m.length) return null;
    var width = m.reduce(function (w, r) { return Math.max(w, r.length); }, 0);
    var head = m[0], textHead = head.filter(function (v) { return !isEmpty(v) && !/^[\d.,\/\-: ]+$/.test(String(v)); }).length;
    var hasHeader = textHead >= Math.max(1, Math.ceil(head.filter(function (v) { return !isEmpty(v); }).length * 0.6));
    var names = [], seen = {};
    for (var c = 0; c < width; c++) {
      var nm = hasHeader && !isEmpty(head[c]) ? String(head[c]).trim() : 'Colonne ' + (c + 1);
      var k = nm; var z = 2; while (seen[k]) k = nm + ' ' + (z++); seen[k] = 1; names.push(k);
    }
    var rows = m.slice(hasHeader ? 1 : 0).map(function (r) {
      var o = {}; for (var c2 = 0; c2 < width; c2++) { var v = r[c2]; o[names[c2]] = isEmpty(v) ? null : (typeof v === 'string' ? v.trim() : v); } return o;
    });
    var t = { name: name, file: file, kind: kind, columns: names.map(function (n) { return { name: n, type: 'auto' }; }), rows: rows, warnings: [] };
    if (extra) for (var k2 in extra) t[k2] = extra[k2];
    return t;
  }

  /* ───────────────────────── 6. ZIP (natif, sans bibliothèque) ───────────────────────── */
  async function inflateRaw(data) {
    if (typeof DecompressionStream === 'undefined') throw new Error('Décompression non disponible dans ce navigateur : décompressez l\'archive puis choisissez le dossier.');
    var stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  function zipEntries(u8) {
    var dv = DV(u8), eocd = -1;
    for (var i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('Archive ZIP illisible');
    var count = dv.getUint16(eocd + 10, true), p = dv.getUint32(eocd + 16, true), out = [];
    for (var k = 0; k < count && p + 46 <= u8.length; k++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      var flag = dv.getUint16(p + 8, true), method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true),
        nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
      var nb = u8.subarray(p + 46, p + 46 + nl), name = flag & 0x800 ? new TextDecoder('utf-8').decode(nb) : decode(nb, 'cp437');
      out.push({ name: name, method: method, csize: csize, lo: lo, crypt: !!(flag & 1), dir: /\/$/.test(name) });
      p += 46 + nl + xl + cl;
    }
    return out;
  }
  async function zipRead(u8, e) {
    var dv = DV(u8), lo = e.lo;
    if (dv.getUint32(lo, true) !== 0x04034b50) throw new Error('Entrée ZIP invalide : ' + e.name);
    var start = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true), data = u8.subarray(start, start + e.csize);
    if (e.crypt) throw new Error('Archive protégée par mot de passe : ' + e.name);
    if (e.method === 0) return data;
    if (e.method === 8) return inflateRaw(data);
    throw new Error('Compression non prise en charge (' + e.method + ') : ' + e.name);
  }
  async function zipToMap(u8, filter) {
    var map = {}, es = zipEntries(u8);
    for (var i = 0; i < es.length; i++) if (!es[i].dir && (!filter || filter(es[i].name))) map[es[i].name] = await zipRead(u8, es[i]);
    return map;
  }

  /* ───────────────────────── 7. Tableurs : xlsx, ods, XML 2003, HTML ───────────────────────── */
  function xml(u8) {
    var d = new DOMParser().parseFromString(typeof u8 === 'string' ? u8 : new TextDecoder('utf-8').decode(u8), 'application/xml');
    if (d.getElementsByTagName('parsererror').length) throw new Error('XML illisible');
    return d;
  }
  function kids(el, local) { var r = []; for (var c = el.firstElementChild; c; c = c.nextElementSibling) if (c.localName === local) r.push(c); return r; }
  function all(el, local) { return Array.prototype.filter.call(el.getElementsByTagName('*'), function (x) { return x.localName === local; }); }
  function serialToISO(n, d1904) {
    if (typeof n !== 'number' || !isFinite(n)) return n;
    var ms = Math.round((n - (d1904 ? -1462 : 0) - 25569) * 86400000), d = new Date(ms);
    var s = d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
    if (n % 1) s += ' ' + pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes());
    return s;
  }
  function colIdx(ref) { var m = /^([A-Z]+)/.exec(ref || ''), n = 0; if (!m) return -1; for (var i = 0; i < m[1].length; i++) n = n * 26 + m[1].charCodeAt(i) - 64; return n - 1; }
  function isDateFmt(code) {
    if (!code) return false;
    var c = code.replace(/"[^"]*"/g, '').replace(/\[[^\]]*\]/g, '').replace(/\\./g, '');
    return /[dy]/i.test(c) || (/m/i.test(c) && /[dy:]/i.test(c));
  }
  async function readXLSX(file, files) {
    var get = function (n) { if (files[n]) return files[n]; var k = Object.keys(files).find(function (x) { return x.toLowerCase() === n.toLowerCase(); }); return k ? files[k] : null; };
    var wb = xml(get('xl/workbook.xml')), relsU8 = get('xl/_rels/workbook.xml.rels'), rels = {};
    if (relsU8) all(xml(relsU8), 'Relationship').forEach(function (r) { rels[r.getAttribute('Id')] = r.getAttribute('Target'); });
    var pr = all(wb, 'workbookPr')[0], d1904 = pr && /^(1|true)$/.test(pr.getAttribute('date1904') || '');
    var shared = [];
    var ssU8 = get('xl/sharedStrings.xml');
    if (ssU8) all(xml(ssU8), 'si').forEach(function (si) {
      var t = ''; all(si, 't').forEach(function (te) { if (!te.parentNode || te.parentNode.localName !== 'rPh') t += te.textContent; }); shared.push(t);
    });
    var dateStyles = [];
    var stU8 = get('xl/styles.xml');
    if (stU8) {
      var st = xml(stU8), custom = {};
      all(st, 'numFmt').forEach(function (nf) { custom[nf.getAttribute('numFmtId')] = nf.getAttribute('formatCode'); });
      var xfs = all(st, 'cellXfs')[0];
      if (xfs) kids(xfs, 'xf').forEach(function (xf, i) {
        var id = +xf.getAttribute('numFmtId');
        dateStyles[i] = (id >= 14 && id <= 22) || (id >= 45 && id <= 47) || (id >= 27 && id <= 36) || (id >= 50 && id <= 58) || isDateFmt(custom[id]);
      });
    }
    var tables = [];
    var sheets = all(wb, 'sheet');
    for (var s = 0; s < sheets.length; s++) {
      var sh = sheets[s], rid = sh.getAttribute('r:id') || sh.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
      var target = rels[rid] || ('worksheets/sheet' + (s + 1) + '.xml');
      var path = target.charAt(0) === '/' ? target.slice(1) : 'xl/' + target.replace(/^\.\//, '');
      var su8 = get(path); if (!su8) continue;
      var doc = xml(su8), m = [];
      all(doc, 'row').forEach(function (rw) {
        var r = [], idx = 0;
        kids(rw, 'c').forEach(function (c) {
          var ci = colIdx(c.getAttribute('r')); if (ci >= 0) idx = ci;
          var t = c.getAttribute('t'), v = kids(c, 'v')[0], val = null, vs = v ? v.textContent : null;
          if (t === 's') val = vs != null ? shared[+vs] : null;
          else if (t === 'inlineStr') { val = ''; all(c, 't').forEach(function (x) { val += x.textContent; }); }
          else if (t === 'b') val = vs === '1';
          else if (t === 'str' || t === 'e' || t === 'd') val = vs;
          else if (vs != null) { val = parseFloat(vs); if (dateStyles[+(c.getAttribute('s') || 0)]) val = serialToISO(val, d1904); }
          r[idx++] = val;
        });
        var ri = +(rw.getAttribute('r') || 0) - 1; if (ri >= 0 && ri < 1e6) m[ri] = r; else m.push(r);
      });
      var tb = tableFromMatrix(sh.getAttribute('name') || ('Feuille ' + (s + 1)), file, 'Excel (xlsx)', m.filter(Boolean));
      if (tb) tables.push(tb);
    }
    return tables;
  }
  function readODS(file, files) {
    var u8 = files['content.xml']; if (!u8) throw new Error('Fichier ODS invalide');
    var doc = xml(u8), out = [];
    all(doc, 'table').forEach(function (tb) {
      if (tb.namespaceURI.indexOf('table') < 0) return;
      var m = [];
      all(tb, 'table-row').forEach(function (rw) {
        var rep = Math.min(+(rw.getAttribute('table:number-rows-repeated') || 1), 1000), r = [];
        kids(rw, 'table-cell').concat(kids(rw, 'covered-table-cell')).forEach(function (c) {
          var n = Math.min(+(c.getAttribute('table:number-columns-repeated') || 1), 200), vt = c.getAttribute('office:value-type'), v = null;
          if (vt === 'float' || vt === 'currency' || vt === 'percentage') v = parseFloat(c.getAttribute('office:value'));
          else if (vt === 'date') v = (c.getAttribute('office:date-value') || '').replace('T', ' ').replace(/ 00:00(:00)?$/, '');
          else if (vt === 'boolean') v = c.getAttribute('office:boolean-value') === 'true';
          else { var ps = all(c, 'p').map(function (p) { return p.textContent; }); v = ps.length ? ps.join('\n') : null; }
          for (var k = 0; k < n; k++) r.push(v);
        });
        if (r.some(function (v) { return !isEmpty(v); })) for (var k2 = 0; k2 < rep; k2++) m.push(r);
      });
      var t = tableFromMatrix(tb.getAttribute('table:name') || 'Feuille', file, 'LibreOffice (ods)', m); if (t) out.push(t);
    });
    return out;
  }
  function readSpreadsheetML(file, doc) {
    var out = [];
    all(doc, 'Worksheet').forEach(function (ws) {
      var m = [];
      all(ws, 'Row').forEach(function (rw) {
        var r = [], idx = 0;
        kids(rw, 'Cell').forEach(function (c) {
          var ix = c.getAttribute('ss:Index') || c.getAttributeNS('urn:schemas-microsoft-com:office:spreadsheet', 'Index'); if (ix) idx = +ix - 1;
          var d = kids(c, 'Data')[0], v = d ? d.textContent : null, ty = d ? (d.getAttribute('ss:Type') || d.getAttributeNS('urn:schemas-microsoft-com:office:spreadsheet', 'Type')) : '';
          if (ty === 'Number') v = parseFloat(v); else if (ty === 'DateTime' && v) v = v.replace('T', ' ').replace(/ 00:00:00(\.000)?$/, '');
          r[idx++] = v;
        });
        m.push(r);
      });
      var t = tableFromMatrix(ws.getAttribute('ss:Name') || 'Feuille', file, 'Excel 2003 (XML)', m); if (t) out.push(t);
    });
    return out;
  }
  function readHTMLTables(file, text) {
    var doc = new DOMParser().parseFromString(text, 'text/html'), out = [];
    Array.prototype.forEach.call(doc.querySelectorAll('table'), function (tb, i) {
      var m = Array.prototype.map.call(tb.rows, function (r) { return Array.prototype.map.call(r.cells, function (c) { return c.innerText != null ? c.innerText : c.textContent; }); });
      var t = tableFromMatrix(stem(file) + (i ? ' (' + (i + 1) + ')' : ''), file, 'Tableau HTML', m); if (t && t.rows.length) out.push(t);
    });
    return out;
  }

  /* ───────────────────────── 8. JSON et XML génériques ───────────────────────── */
  function flatten(o, prefix, out) {
    out = out || {};
    Object.keys(o || {}).forEach(function (k) {
      var v = o[k], key = prefix ? prefix + '.' + k : k;
      if (v && typeof v === 'object' && !Array.isArray(v)) { if (Object.keys(v).length <= 30 && (prefix || '').split('.').length < 3) flatten(v, key, out); else out[key] = JSON.stringify(v); }
      else if (Array.isArray(v)) out[key] = v.every(function (x) { return x == null || typeof x !== 'object'; }) ? v.join(', ') : JSON.stringify(v);
      else out[key] = v;
    });
    return out;
  }
  function tableFromObjects(name, file, kind, arr) {
    var rows = arr.filter(function (x) { return x && typeof x === 'object'; }).map(function (x) { return flatten(x); }), names = [], seen = {};
    rows.slice(0, 5000).forEach(function (r) { Object.keys(r).forEach(function (k) { if (!seen[k]) { seen[k] = 1; names.push(k); } }); });
    return { name: name, file: file, kind: kind, columns: names.map(function (n) { return { name: n, type: 'auto' }; }), rows: rows, warnings: [] };
  }
  function readJSON(file, obj) {
    if (obj && typeof obj === 'object' && (obj.format === 'cabinet-export' || (obj.tables && Array.isArray(obj.tables.patients)))) {
      return [{ name: 'Export Cabinet', file: file, kind: 'Export Cabinet', cabinetExport: obj.tables || {}, columns: [], rows: [], warnings: [] }];
    }
    var out = [];
    (function walk(o, path, depth) {
      if (Array.isArray(o)) { if (o.length && o.some(function (x) { return x && typeof x === 'object' && !Array.isArray(x); })) out.push(tableFromObjects(path || stem(file), file, 'JSON', o)); return; }
      if (o && typeof o === 'object' && depth < 4) Object.keys(o).forEach(function (k) { walk(o[k], path ? path + '.' + k : k, depth + 1); });
    })(obj, '', 0);
    if (!out.length && obj && typeof obj === 'object' && !Array.isArray(obj)) {
      var vals = Object.keys(obj).map(function (k) { return obj[k]; });
      if (vals.length > 1 && vals.every(function (v) { return v && typeof v === 'object' && !Array.isArray(v); })) out.push(tableFromObjects(stem(file), file, 'JSON', vals));
    }
    return out;
  }
  function readXML(file, text) {
    var doc = xml(text);
    if (all(doc, 'Worksheet').length && all(doc, 'Row').length) return readSpreadsheetML(file, doc);
    var groups = {};
    Array.prototype.forEach.call(doc.getElementsByTagName('*'), function (el) {
      var cnt = {}; for (var c = el.firstElementChild; c; c = c.nextElementSibling) cnt[c.localName] = (cnt[c.localName] || 0) + 1;
      for (var c2 = el.firstElementChild; c2; c2 = c2.nextElementSibling) {
        if (cnt[c2.localName] < 2 && el !== doc.documentElement) continue;
        if (!c2.firstElementChild && !c2.attributes.length) continue;
        var rec = {};
        Array.prototype.forEach.call(c2.attributes, function (a) { rec[a.localName] = a.value; });
        (function leaf(e, pfx) {
          for (var g = e.firstElementChild; g; g = g.nextElementSibling) {
            var k = pfx ? pfx + '.' + g.localName : g.localName;
            Array.prototype.forEach.call(g.attributes, function (a) { rec[k + '@' + a.localName] = a.value; });
            if (g.firstElementChild && pfx.split('.').length < 2) leaf(g, k);
            else rec[k] = (rec[k] != null ? rec[k] + ', ' : '') + g.textContent.trim();
          }
        })(c2, '');
        (groups[c2.localName] = groups[c2.localName] || []).push(rec);
      }
    });
    return Object.keys(groups).filter(function (k) { return groups[k].length >= 2 && Object.keys(groups[k][0]).length >= 2; })
      .map(function (k) { return tableFromObjects(k, file, 'XML', groups[k]); });
  }

  /* ───────────────────────── 9. Bibliothèques facultatives ───────────────────────── */
  function scriptBase() { var s = document.currentScript; return s && s.src ? s.src.replace(/[^/]*$/, '') : ''; }
  var SELF_BASE = scriptBase();
  var LIBS = {
    xlsx: { test: function () { return window.XLSX; }, urls: ['vendor/xlsx.full.min.js', '/vendor/xlsx.full.min.js', 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js'] },
    sqljs: { test: function () { return window.initSqlJs; }, urls: ['vendor/sql-wasm.js', '/vendor/sql-wasm.js', 'https://cdn.jsdelivr.net/npm/sql.js@1.10.3/dist/sql-wasm.js'] }
  };
  function loadScript(url) {
    return new Promise(function (ok, ko) { var s = document.createElement('script'); s.src = url; s.onload = function () { ok(url); }; s.onerror = function () { s.remove(); ko(new Error(url)); }; document.head.appendChild(s); });
  }
  async function needLib(k) {
    var L = LIBS[k]; if (L.test()) return L;
    var urls = L.urls.map(function (u) { return /^https?:|^\//.test(u) ? u : SELF_BASE + u; });
    for (var i = 0; i < urls.length; i++) { try { await loadScript(urls[i]); if (L.test()) { L.loaded = urls[i]; return L; } } catch (e) { /* suivant */ } }
    throw new Error('LIB:' + k);
  }
  async function readWithSheetJS(file, u8) {
    await needLib('xlsx');
    var wb = window.XLSX.read(u8, { type: 'array', cellDates: true, dense: false });
    return wb.SheetNames.map(function (n) {
      var m = window.XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: null }).map(function (r) {
        return r.map(function (v) { return v instanceof Date ? v.getFullYear() + '-' + pad(v.getMonth() + 1) + '-' + pad(v.getDate()) : v; });
      });
      return tableFromMatrix(n, file, 'Excel', m);
    }).filter(Boolean);
  }
  async function readSQLite(file, u8) {
    var L = await needLib('sqljs');
    var b = (L.loaded || '').replace(/[^/]*$/, '');
    var SQL = await window.initSqlJs({ locateFile: function (f) { return b + f; } });
    var db = new SQL.Database(u8), out = [];
    var names = db.exec("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'");
    (names[0] ? names[0].values : []).forEach(function (r) {
      var res = db.exec('SELECT * FROM "' + String(r[0]).replace(/"/g, '""') + '" LIMIT 1000000');
      if (!res[0]) return;
      var m = [res[0].columns].concat(res[0].values.map(function (row) { return row.map(function (v) { return v instanceof Uint8Array ? null : v; }); }));
      var t = tableFromMatrix(String(r[0]), file, 'SQLite', m); if (t) out.push(t);
    });
    db.close();
    return out;
  }

  /* ───────────────────────── 10. Lecture d'un ensemble de fichiers ───────────────────────── */
  var IGNORE_EXT = /^(bak|tbk|cdx|idx|ndx|mdx|ntx|exe|dll|ocx|pdf|jpe?g|png|gif|bmp|ico|tiff?|webp|chm|hlp|ini|log|lnk|fxp|app|scx|sct|frx|frt|vcx|vct|mnx|mnt|prg|dct|dcx|dbc|mem|tmp|lck|ldb|laccdb|doc|docx|rtf|mp3|wav|mp4|avi|msi|cab|sys|ttf|otf|fon|lbx|lbt|qpr|qpx|mpr|mpx|err|fll|h)$/i;
  var MEMO_EXT = /^(fpt|dbt)$/i;

  async function lireFichiers(list, opts, progress) {
    // list : [{ path, u8 }]
    opts = opts || {};
    var expanded = [], notes = [];
    for (var i = 0; i < list.length; i++) {
      var f = list[i], e = ext(f.path);
      if (e === 'zip' || (f.u8[0] === 0x50 && f.u8[1] === 0x4B && !/^(xlsx|xlsm|ods|docx|numbers|xlsb)$/.test(e))) {
        try {
          progress && progress('Décompression de ' + base(f.path) + '…');
          var ents = zipEntries(f.u8);
          var isOffice = ents.some(function (x) { return /^xl\/workbook\.xml$|^content\.xml$/i.test(x.name); });
          if (!isOffice) {
            for (var k = 0; k < ents.length; k++) {
              if (ents[k].dir || IGNORE_EXT.test(ext(ents[k].name))) continue;
              expanded.push({ path: f.path + '/' + ents[k].name, u8: await zipRead(f.u8, ents[k]) });
            }
            continue;
          }
        } catch (err) { notes.push(base(f.path) + ' : ' + err.message); continue; }
      }
      if (IGNORE_EXT.test(e)) continue;
      expanded.push(f);
    }
    // Mémos FoxPro associés aux tables
    var memos = {};
    expanded.forEach(function (f) { if (MEMO_EXT.test(ext(f.path))) memos[dir(f.path) + '|' + stem(f.path).toLowerCase()] = { u8: f.u8, kind: ext(f.path).toLowerCase() }; });
    var tables = [], skipped = [];
    for (var j = 0; j < expanded.length; j++) {
      var g = expanded[j], ex = ext(g.path), u = g.u8;
      if (MEMO_EXT.test(ex)) continue;
      progress && progress('Lecture de ' + base(g.path) + '…');
      await pause();
      try {
        var got = await lireUn(g, u, ex, memos, opts);
        if (got && got.length) got.forEach(function (t) { t.id = 't' + tables.length; t.source = g; tables.push(t); });
        else skipped.push(base(g.path));
      } catch (err) {
        if (/^LIB:/.test(err.message)) notes.push(base(g.path) + ' : la bibliothèque de lecture n\'a pas pu être chargée (' + (err.message === 'LIB:xlsx' ? 'ancien Excel : réenregistrez le fichier en .xlsx ou .csv' : 'SQLite : connexion Internet nécessaire') + ').');
        else notes.push(base(g.path) + ' : ' + err.message);
      }
    }
    if (skipped.length) notes.push(skipped.length + ' fichier(s) sans données exploitables ignoré(s) : ' + skipped.slice(0, 12).join(', ') + (skipped.length > 12 ? '…' : ''));
    return { tables: tables, notes: notes, memos: memos };
  }
  async function lireUn(g, u, ex, memos, opts) {
    var name = g.path;
    if (looksLikeDBF(u)) {
      var memo = memos[dir(name) + '|' + stem(name).toLowerCase()] || null;
      var t = parseDBF(name, u, memo, opts.encodings && opts.encodings[name], opts.supprimes);
      t.reparse = function (enc) { return parseDBF(name, u, memo, enc, opts.supprimes); };
      return t.columns.length ? [t] : [];
    }
    if (u[0] === 0x50 && u[1] === 0x4B) {
      var files = await zipToMap(u, function (n) { return /^(xl\/|content\.xml|\[Content_Types\])/i.test(n); });
      if (Object.keys(files).some(function (k) { return /^xl\/workbook\.xml$/i.test(k); })) return readXLSX(name, files);
      if (files['content.xml']) return readODS(name, files);
      return readWithSheetJS(name, u);
    }
    if (u[0] === 0xD0 && u[1] === 0xCF && u[2] === 0x11 && u[3] === 0xE0) return readWithSheetJS(name, u);
    var head = ascii(u.subarray(0, 20));
    if (/^SQLite format 3/.test(head)) return readSQLite(name, u);
    if (/Standard (Jet|ACE) DB/.test(ascii(u.subarray(4, 20)))) throw new Error('base Microsoft Access : ouvrez-la dans Access (ou LibreOffice Base) et exportez chaque table en Excel ou CSV, puis importez ces fichiers.');
    // Texte
    var sample = u.subarray(0, 4096), bin = 0;
    for (var i = 0; i < sample.length; i++) { var b = sample[i]; if (b === 0 && !(u[0] === 0xFF || u[0] === 0xFE)) bin++; }
    if (bin > 8) return [];
    var dt = decodeText(u, opts.encodings && opts.encodings[name]), text = dt.text, s = text.replace(/^\s+/, '');
    var mk = function (arr) { arr.forEach(function (t) { t.encoding = dt.encoding; t.encodable = true; t.reparse = function (enc) { var r = decodeText(u, enc); return reparseText(name, r.text, r.encoding, ex)[0]; }; }); return arr; };
    return mk(reparseText(name, text, dt.encoding, ex));
  }
  function reparseText(name, text, enc, ex) {
    var s = text.replace(/^\s+/, '');
    if ((s[0] === '{' || s[0] === '[') && ex !== 'csv') { try { return readJSON(name, JSON.parse(s)); } catch (e) { /* pas du JSON */ } }
    if (s[0] === '<') {
      if (/<table[\s>]/i.test(s.slice(0, 200000)) && !/^<\?xml[^>]*>\s*<Workbook/i.test(s)) return readHTMLTables(name, s);
      try { return readXML(name, s); } catch (e) { return []; }
    }
    var d = detectDelim(s), m = parseDelimited(text, d);
    if (m.length < 2 || m[0].length < 2) return [];
    var t = tableFromMatrix(stem(name), name, 'Texte délimité (' + ({ ';': 'point-virgule', ',': 'virgule', '\t': 'tabulation', '|': 'barre' }[d]) + ')', m);
    return t ? [t] : [];
  }

  /* ───────────────────────── 11. Interprétation des valeurs ───────────────────────── */
  function parseDate(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') {
      if (v > 19000101 && v < 21001231 && Number.isInteger(v)) v = String(v);
      else if (v > 3000 && v < 80000) return serialToISO(v).slice(0, 10);
      else return null;
    }
    var s = String(v).trim(), m, y, mo, d;
    if ((m = /^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/.exec(s))) { y = +m[1]; mo = +m[2]; d = +m[3]; }
    else if ((m = /^(\d{1,2})[-\/. ](\d{1,2})[-\/. ](\d{2,4})\b/.exec(s))) { d = +m[1]; mo = +m[2]; y = +m[3]; if (mo > 12 && d <= 12) { var x = d; d = mo; mo = x; } }
    else if ((m = /^(\d{4})(\d{2})(\d{2})$/.exec(s))) { y = +m[1]; mo = +m[2]; d = +m[3]; }
    else if ((m = /^(\d{2})(\d{2})(\d{4})$/.exec(s))) { d = +m[1]; mo = +m[2]; y = +m[3]; }
    else {
      var MOIS = { janv: 1, jan: 1, fev: 2, feb: 2, mars: 3, mar: 3, avr: 4, apr: 4, mai: 5, may: 5, juin: 6, jun: 6, juil: 7, jul: 7, aout: 8, aug: 8, sept: 9, sep: 9, oct: 10, nov: 11, dec: 12 };
      var t = normTxt(s);
      if ((m = /^(\d{1,2}) ([a-z]+) (\d{2,4})/.exec(t))) { var k = Object.keys(MOIS).find(function (x) { return m[2].indexOf(x) === 0; }); if (k) { d = +m[1]; mo = MOIS[k]; y = +m[3]; } }
      if (!y) return null;
    }
    if (y < 100) { var cy = new Date().getFullYear() % 100; y += y > cy ? 1900 : 2000; }
    if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 1880 || y > new Date().getFullYear() + 2) return null;
    var dt = new Date(Date.UTC(y, mo - 1, d)); if (dt.getUTCDate() !== d) return null;
    return y + '-' + pad(mo) + '-' + pad(d);
  }
  function isoToFr(iso) { return iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : ''; }
  function parseSex(v) {
    if (v == null) return '';
    if (v === true) return 'M';
    var raw = String(v).trim();
    if (/^ذكر/.test(raw)) return 'M';
    if (/^(أنثى|انثى|انثي|أنثي|إمرأة|امرأة)/.test(raw)) return 'F';
    var s = normTxt(v);
    if (/^(m|h|1|masc|masculin|homme|male|garcon|mr|monsieur|ذكر)/.test(s) && !/^(mme|madame|mlle|melle|mademoiselle)/.test(s)) return 'M';
    if (/^(f|2|fem|feminin|femme|female|fille|mme|madame|mlle|melle|mademoiselle|انثى|أنثى)/.test(s)) return 'F';
    return '';
  }
  function sexFromCivilite(v) {
    var s = normTxt(v); if (!s) return '';
    if (/^(mme|madame|mlle|melle|mademoiselle|mlle|dame|fille|sid?a)/.test(s)) return 'F';
    if (/^(m|mr|monsieur|sieur|garcon|si)\b/.test(s)) return 'M';
    return '';
  }
  function phones(vals) {
    var out = [];
    vals.forEach(function (v) {
      if (isEmpty(v)) return;
      String(typeof v === 'number' ? Math.round(v) : v).split(/[\/;,]|\s{2,}| et | ou /i).forEach(function (part) {
        var d = part.replace(/[^\d+]/g, '').replace(/^\+/, '00');
        if (/^00216/.test(d)) d = d.slice(5); else if (/^216\d{8}$/.test(d)) d = d.slice(3);
        if (d.length >= 6 && out.indexOf(d) < 0) out.push(d);
      });
    });
    return out;
  }
  function decDot(v) { if (v == null) return ''; if (typeof v === 'number') return String(+v.toFixed(3)).replace(/\.0+$/, ''); return String(v).trim().replace(',', '.'); }
  function titleCase(s) {
    return String(s).toLowerCase().replace(/(^|[\s\-'’])([a-zà-ÿ])/g, function (a, p, c) { return p + c.toUpperCase(); });
  }
  function isUpperName(s) { return /[A-Z]/.test(s) && s === s.toUpperCase() && !/[؀-ۿ]/.test(s); }
  function nameKey(n) { return normTxt(n).split(' ').filter(Boolean).sort().join(' '); }

  /* ───────────────────────── 12. Reconnaissance des tables et des champs ───────────────────────── */
  var ROLES = {
    patients: { label: 'Patients (fiches)', fields: [
      ['cle', 'Identifiant du patient (lien)'], ['nom', 'Nom'], ['prenom', 'Prénom'], ['nomcomplet', 'Nom et prénom ensemble'],
      ['dob', 'Date de naissance'], ['age', 'Âge'], ['sexe', 'Sexe'], ['civilite', 'Civilité (M., Mme…)'], ['tel', 'Téléphone'],
      ['adresse', 'Adresse'], ['antec', 'Antécédents'], ['allergies', 'Allergies'], ['fdr', 'Facteurs de risque / habitudes'],
      ['traitement', 'Traitement chronique'], ['cnam_carnet', 'N° carnet / identifiant CNAM'], ['cnam_matricule', 'Matricule de l\'assuré'],
      ['cnam_type', 'Filière CNAM (APCI, AP…)'], ['cnam_caisse', 'Caisse (CNSS, CNRPS…)'], ['notes', 'Notes (autres informations)']] },
    consultations: { label: 'Consultations', fields: [
      ['lien', 'Lien vers le patient'], ['cle', 'Identifiant de la consultation (lien ordonnances)'], ['date', 'Date'], ['motif', 'Motif'],
      ['diag', 'Diagnostic'], ['notes', 'Observation / examen / notes'], ['traitement', 'Traitement / ordonnance'], ['ta', 'Tension (12/8)'],
      ['tas', 'Tension systolique'], ['tad', 'Tension diastolique'], ['pouls', 'Pouls'], ['poids', 'Poids'], ['taille', 'Taille'],
      ['temp', 'Température'], ['glyc', 'Glycémie'], ['sat_o2', 'Saturation O₂'], ['hba1c', 'HbA1c'], ['ldl', 'LDL'], ['hdl', 'HDL'],
      ['prix', 'Honoraires'], ['prochain_rdv', 'Prochain rendez-vous']] },
    ordonnances: { label: 'Ordonnances (lignes de médicaments)', fields: [
      ['lien_consult', 'Lien vers la consultation'], ['lien', 'Lien vers le patient'], ['date', 'Date'], ['medicament', 'Médicament'],
      ['posologie', 'Posologie / durée / quantité']] },
    antecedents: { label: 'Antécédents / allergies (lignes)', fields: [
      ['lien', 'Lien vers le patient'], ['texte', 'Texte'], ['categorie', 'Catégorie (médical, allergie…)'], ['date', 'Date']] },
    ignorer: { label: 'Ignorer cette table', fields: [] }
  };
  var RULES = {
    patients: [
      ['nomcomplet', /^(nomprenom|nomprenoms|nomcomplet|nometprenom|nometprenoms|fullname|identite|patient|malade|nomp)$/],
      ['prenom', /prenom|firstname|givenname|^pnom/],
      ['nom', /^(nom|name|lastname|surname|nomfamille|famille|nompat|nompatient|patnom|nommalade|nomdupatient)$/],
      ['dob', /nais|ddn|dob|birth|^nele$|^dn$/],
      ['age', /^age/],
      ['sexe', /^(sexe|sex|genre|gender|sx|sexpat)$/],
      ['civilite', /civil|^titre$|^qualite$/],
      ['tel', /tel|gsm|portable|mobile|phone|^cel|^port$|^num?portable/],
      ['adresse', /adr|address|^rue$|ville|^cp$|codepost|gouvern|localit|delegation|^region$|^cite$|quartier|^lieu/],
      ['allergies', /allerg/],
      ['antec', /antec|atcd|^atc|patholog|histoiremed|^antmed|^antchir|^antfam/],
      ['fdr', /^fdr|facteur|tabac|alcool|habitud|toxique/],
      ['traitement', /traitement|^ttt|ttfond|tttfond|medicchron|chronique/],
      ['cnam_carnet', /carnet|identifiantunique|numcnam|^cnam|cnam$|codecnam|numassur|immat|^idcnam/],
      ['cnam_matricule', /matricul|^mat$/],
      ['cnam_type', /filiere|regime|apci|typecnam|cnamtype|typeassur/],
      ['cnam_caisse', /caisse|cnss|cnrps|mutuel|assurance|organisme/],
      ['cle', /^(id|num|numero|no|n|code|cle|ref|reference|ident|identifiant|nfiche|numfiche|fiche|dossier|numdossier|nodossier|ndossier)(pat|patient|malade|client|dos|dossier|fiche)?$|^(numpat|codepat|idpat|nopat|patid|patientid|codepatient|idpatient|numeropatient|numpatient|codemalade|nummalade|idmalade)$/],
      ['notes', /obs|remarq|note|comment|divers|profession|metier|email|mail|^cin$|^cni$|numcin|groupe|sanguin|rhesus|medecin|adressepar|jeunefille|^nomjf|conjoint|pere|mere|situation|etatciv|nationalit/]
    ],
    consultations: [
      ['cle', /^(id|num|numero|no|n|code|ref)?(cons|consult|consultation|visite|vis|seance|acte|obs)(id|num|no)?$|^(numcons|idcons|codecons|numconsult|idconsult|numvisite|idvisite|consultid)$/],
      ['date', /^(date|dat|dt|jour|le|d)(cons|consult|consultation|visite|vis|acte|seance|obs)?$|^datecons|^dateconsult|^datevisite/],
      ['prochain_rdv', /rdv|prochain|revoir|datecontrol|controle/],
      ['motif', /motif|plainte|raison|^sf$|symptom|signesfonc|^signes?$/],
      ['diag', /diag|^dg$|conclusion|^cim|affection|maladie|^patho/],
      ['traitement', /traitement|^ttt|ordonnance|^ordo|prescri|conduite|^cat$/],
      ['tas', /^(tas|pas|systol|tasys|pasys|tamax|pamax)/],
      ['tad', /^(tad|pad|diastol|tadia|padia|tamin|pamin)/],
      ['ta', /^(ta|pa|tension|tensionarterielle|tart)$/],
      ['pouls', /pouls|^fc$|frequencecard|^pulse|^freq/],
      ['poids', /poids|weight|^pds$/],
      ['taille', /taille|height|^tail$/],
      ['temp', /^temp|^t$|^tc$/],
      ['glyc', /glyc|^gaj$|^gly/],
      ['sat_o2', /^sat|spo2|^so2/],
      ['hba1c', /hba1c|glyquee|^hba/],
      ['ldl', /^ldl/], ['hdl', /^hdl/],
      ['prix', /prix|honor|montant|tarif|somme|recette|^paye|^regle|^mt$|^mnt$|^net$/],
      ['notes', /obs|exam|clinique|interrog|histoire|^hdm$|comment|^notes?$|compterendu|^cr$|evolution|resume|bilan|paraclin|^texte$|^contenu$|^detail/]
    ],
    ordonnances: [
      ['medicament', /medic|produit|specialit|designation|libelle|^med$|^dci$|^article|^lib|^nommed|^nomprod|^nom$/],
      ['posologie', /poso|dose|^mode|^prise|^qte|quantit|duree|^nbr?|boite|forme|dosage|remarq|^unite|^freq/],
      ['date', /^(date|dat|dt|jour)(ord|ordonnance|presc)?$/]
    ],
    antecedents: [
      ['categorie', /type|categ|nature|^famille$|^genre|^classe/],
      ['date', /^(date|dat|dt|annee|depuis)/],
      ['texte', /lib|antec|atcd|desig|texte|^desc|detail|patho|valeur|^nom|allerg|^intitule/]
    ]
  };
  var TABLE_HINTS = {
    patients: /pat|malade|client|fiche|dossier|personne|^pers|identit/,
    consultations: /cons|visit|seance|^obs|examen|^acte|^passage/,
    ordonnances: /ord|prescr|ligne|^presc|traitement|^ttt/,
    antecedents: /antec|atcd|patholog|allerg|^atc/
  };
  function colStats(t) {
    var n = t.rows.length, sample = t.rows.length > 4000 ? t.rows.filter(function (_, i) { return i % Math.ceil(n / 4000) === 0; }) : t.rows;
    t.columns.forEach(function (c) {
      var filled = 0, uniq = new Set(), len = 0, dates = 0, nums = 0, ex = [];
      sample.forEach(function (r) {
        var v = r[c.name]; if (isEmpty(v)) return; filled++;
        var s = str(v); uniq.add(s); len += s.length;
        if (typeof v === 'number') nums++; else if (/^-?\d+([.,]\d+)?$/.test(s)) nums++;
        if (parseDate(v) && /[\/\-.]/.test(s) || c.type === 'date') dates++;
        if (ex.length < 4 && ex.indexOf(s) < 0) ex.push(s.length > 60 ? s.slice(0, 60) + '…' : s);
      });
      c.fill = sample.length ? filled / sample.length : 0;
      c.uniq = filled ? uniq.size / filled : 0;
      c.avgLen = filled ? len / filled : 0;
      c.isDate = filled ? dates / filled > 0.8 : false;
      c.isNum = filled ? nums / filled > 0.9 : false;
      c.examples = ex;
    });
  }
  function autoMap(t, role) {
    var map = {}, used = {};
    var rules = RULES[role] || [];
    t.columns.forEach(function (c) {
      var n = norm(c.name), hit = '';
      for (var i = 0; i < rules.length; i++) {
        var k = rules[i][0];
        if (!rules[i][1].test(n)) continue;
        if (k === 'nom' && /prenom|medecin|assure|conj|pere|mere|jf|jeune/.test(n)) continue;
        if (k === 'dob' && c.fill && !c.isDate && !c.isNum) continue;
        if ((k === 'date' || k === 'prochain_rdv') && c.fill && !c.isDate && !(c.type === 'date')) continue;
        if (/^(nom|prenom|nomcomplet|dob|sexe|date|cle|age|civilite)$/.test(k) && used[k]) continue;
        hit = k; break;
      }
      if (!hit && role === 'consultations' && c.isDate && !used.date) hit = 'date';
      if (!hit && role === 'patients' && c.isDate && !used.dob && /^d|nai/.test(n)) hit = 'dob';
      if (!hit && /crea|modif|^maj|maj$|saisi|^user|utilisat|login|^flag|^etat$|^ok$|^sel|^tag$|^tri$|^ordre$|synchro|^pc$|poste/.test(n)) return;
      if (!hit && (role === 'patients' || role === 'consultations') && c.fill > 0.02 && !c.isNum && c.type !== 'bool' && c.type !== 'binary' && c.avgLen > 2) hit = 'notes';
      if (!hit && role === 'ordonnances' && !used.medicament && c.avgLen > 4 && !c.isNum && !c.isDate) hit = 'medicament';
      if (!hit && role === 'antecedents' && !used.texte && c.avgLen > 3 && !c.isNum && !c.isDate) hit = 'texte';
      if (hit) { map[c.name] = hit; used[hit] = (used[hit] || 0) + 1; }
    });
    return map;
  }
  function scoreRole(t, role) {
    var m = autoMap(t, role), has = {}; Object.keys(m).forEach(function (k) { has[m[k]] = true; });
    var n = norm(t.name), s = 0;
    if (role === 'patients') s = ((has.nom || has.nomcomplet) ? 4 : 0) + (has.prenom ? 2 : 0) + (has.dob ? 2 : 0) + (has.tel ? 1 : 0) + (has.sexe ? 1 : 0) + (has.adresse ? 1 : 0) + (has.cnam_carnet ? 1 : 0);
    if (role === 'consultations') s = (has.date ? 2 : 0) + (has.motif ? 2 : 0) + (has.diag ? 2 : 0) + (has.traitement ? 1 : 0) + ((has.ta || has.tas || has.poids || has.pouls) ? 2 : 0) + (has.prix ? 1 : 0);
    if (role === 'ordonnances') s = (has.medicament ? 2 : 0) + (has.posologie ? 2 : 0);
    if (role === 'antecedents') s = has.texte ? 1 : 0;
    if (TABLE_HINTS[role] && TABLE_HINTS[role].test(n)) s += 3;
    if (role === 'antecedents' && t.columns.length > 8) s -= 3;
    if (role === 'patients' && !(has.nom || has.nomcomplet)) s = Math.min(s, 3);
    return s;
  }
  function keyNorm(v) { if (v == null) return ''; var s = typeof v === 'number' ? String(Math.round(v * 1000) / 1000) : String(v).trim().toUpperCase(); return /^\d+$/.test(s) ? s.replace(/^0+(?=\d)/, '') : s; }
  function keySet(t, col) { var s = new Set(); t.rows.forEach(function (r) { var k = keyNorm(r[col]); if (k) s.add(k); }); return s; }
  function overlap(t, col, set) {
    var tot = 0, hit = 0, step = Math.max(1, Math.floor(t.rows.length / 6000));
    for (var i = 0; i < t.rows.length; i += step) { var k = keyNorm(t.rows[i][col]); if (!k) continue; tot++; if (set.has(k)) hit++; }
    return tot ? hit / tot : 0;
  }
  // Meilleure colonne de t qui pointe vers les clés de parent (set) ; nameRef = nom de la colonne clé du parent
  function bestLink(t, set, nameRef, hint, exclude) {
    var best = null;
    t.columns.forEach(function (c) {
      if (c.name === exclude || c.isDate || c.avgLen > 40 || c.type === 'binary' || !c.fill) return;
      var ov = overlap(t, c.name, set); if (ov < 0.5) return;
      var nn = norm(c.name), sc = ov, generique = /^(id|code|num|numero|no|n|cle|ref|reference|rowid)$/.test(nn);
      var memeNom = nameRef && nn === norm(nameRef) && !generique;
      if (memeNom) sc += 1;
      if (hint.test(nn)) sc += 0.6;
      if (generique && c.uniq > 0.98) sc -= 0.5; // probablement l'identifiant propre de la table
      if (c.uniq > 0.98 && t.rows.length > 20) { if (!memeNom && !hint.test(nn)) return; sc -= 0.35; }
      if (!best || sc > best.score) best = { col: c.name, score: sc, overlap: ov };
    });
    return best;
  }
  function analyser(tables) {
    tables.forEach(colStats);
    var plan = { tables: {}, patientTable: null };
    var cab = tables.find(function (t) { return t.cabinetExport; });
    if (cab) { plan.cabinet = cab; return plan; }
    tables.forEach(function (t) {
      var sc = {}; ['patients', 'consultations', 'ordonnances', 'antecedents'].forEach(function (r) { sc[r] = scoreRole(t, r); });
      plan.tables[t.id] = { table: t, scores: sc, role: 'ignorer', map: {}, link: null, linkConsult: null, key: null };
    });
    // Table des patients : meilleur score, puis la plus grande
    var cands = tables.filter(function (t) { return plan.tables[t.id].scores.patients >= 5 && t.rows.length; })
      .sort(function (a, b) { return (plan.tables[b.id].scores.patients - plan.tables[a.id].scores.patients) || (b.rows.length - a.rows.length); });
    if (!cands.length) cands = tables.filter(function (t) { return plan.tables[t.id].scores.patients >= 4 && t.rows.length; });
    var P = cands[0];
    if (P) {
      var tp = plan.tables[P.id]; tp.role = 'patients'; tp.map = autoMap(P, 'patients'); plan.patientTable = P.id;
      choisirCle(plan, P);
    }
    // Autres tables
    var ordre = ['consultations', 'antecedents', 'ordonnances'];
    tables.filter(function (t) { return !P || t.id !== P.id; }).map(function (t) {
      var sc = plan.tables[t.id].scores;
      return { t: t, role: ['consultations', 'ordonnances', 'antecedents'].sort(function (a, b) { return sc[b] - sc[a]; })[0] };
    }).sort(function (a, b) { return ordre.indexOf(a.role) - ordre.indexOf(b.role); }).forEach(function (x) {
      var t = x.t, tp2 = plan.tables[t.id], sc = tp2.scores, role = x.role;
      if (sc[role] < 4 && !(role === 'antecedents' && sc[role] >= 3)) return;
      tp2.role = role; tp2.map = autoMap(t, role);
      lierTable(plan, t);
      if (!tp2.link && !tp2.linkConsult) { tp2.role = 'ignorer'; tp2.map = {}; }
    });
    return plan;
  }
  function choisirCle(plan, P) {
    var tp = plan.tables[P.id];
    var named = Object.keys(tp.map).filter(function (c) { return tp.map[c] === 'cle'; });
    var cands = P.columns.filter(function (c) { var m = tp.map[c.name]; return c.uniq > 0.95 && c.fill > 0.9 && c.avgLen < 30 && !c.isDate && (!m || m === 'cle' || m === 'notes' || m === 'cnam_carnet'); });
    var best = null;
    cands.forEach(function (c) {
      var set = keySet(P, c.name), score = named.indexOf(c.name) >= 0 ? 2 : 0;
      Object.keys(plan.tables).forEach(function (id) {
        var o = plan.tables[id]; if (o.table === P) return;
        var bl = bestLink(o.table, set, c.name, /pat|dos|fiche|malade|client/, null); if (bl) score += bl.overlap;
      });
      if (!best || score > best.score) best = { col: c.name, score: score };
    });
    Object.keys(tp.map).forEach(function (c) { if (tp.map[c] === 'cle') delete tp.map[c]; });
    if (best) { tp.map[best.col] = 'cle'; tp.key = best.col; }
  }
  function lierTable(plan, t) {
    var tp = plan.tables[t.id], P = plan.patientTable && plan.tables[plan.patientTable];
    Object.keys(tp.map).forEach(function (c) { if (tp.map[c] === 'lien' || tp.map[c] === 'lien_consult') delete tp.map[c]; });
    tp.link = null; tp.linkConsult = null;
    if (tp.role === 'ordonnances') {
      var C = Object.keys(plan.tables).map(function (id) { return plan.tables[id]; }).find(function (o) { return o.role === 'consultations' && o.key; });
      if (C) {
        var bc = bestLink(t, keySet(C.table, C.key), C.key, /cons|visit|ord|seance/, null);
        if (bc) { tp.linkConsult = bc.col; tp.map[bc.col] = 'lien_consult'; }
      }
    }
    if (P && P.key) {
      var bp = bestLink(t, keySet(P.table, P.key), P.key, /pat|dos|fiche|malade|client/, tp.linkConsult);
      if (bp) { tp.link = bp.col; tp.map[bp.col] = 'lien'; }
    }
    if (tp.role === 'consultations') {
      var ck = Object.keys(tp.map).find(function (c) { return tp.map[c] === 'cle'; });
      if (!ck) { var u = t.columns.find(function (c) { return c.uniq > 0.98 && c.fill > 0.95 && c.name !== tp.link && !c.isDate && c.avgLen < 20; }); if (u) { tp.map[u.name] = 'cle'; ck = u.name; } }
      tp.key = ck || null;
    }
  }

  /* ───────────────────────── 13. Construction des fiches Cabinet ───────────────────────── */
  var PALETTE = [["#1b6ca8", "#2490d4"], ["#0d4a78", "#1b6ca8"], ["#2a9d7f", "#3cc4a2"], ["#c9a96e", "#e8c98a"], ["#c0392b", "#e05c52"], ["#2490d4", "#60b8e8"]];
  function colsFor(map, target) { return Object.keys(map).filter(function (c) { return map[c] === target; }); }
  function joinCols(row, cols, labelled) {
    var parts = [];
    cols.forEach(function (c) { var v = row[c]; if (isEmpty(v)) return; var s = str(v); if (cols.length > 1 && labelled) parts.push(humanCol(c) + ' : ' + s); else parts.push(s); });
    return parts.join(labelled ? '\n' : ' ');
  }
  function cabinetPatients() { try { return typeof patients !== 'undefined' && Array.isArray(patients) ? patients : []; } catch (e) { return []; } } // eslint-disable-line no-undef
  function existingIndex() {
    var idx = {};
    cabinetPatients().forEach(function (p) {
      var k = nameKey(p.name); if (!k) return;
      (idx[k] = idx[k] || []).push({ dob: p.dob || '', phone: String(p.phone || '').replace(/\D/g, ''), age: p.age });
    });
    return idx;
  }
  function construire(plan, opts, sourceLabel) {
    if (plan.cabinet) return construireDepuisExport(plan.cabinet.cabinetExport, opts);
    var res = { patients: [], stats: { sansNom: 0, doublons: 0, consultDoublon: 0, consult: 0, consultSansPatient: 0, ordoLignes: 0, ordoSansLien: 0, consultSansDate: 0, dobInvalides: 0, antecLignes: 0 }, avertissements: [] };
    var P = plan.patientTable && plan.tables[plan.patientTable];
    if (!P) { res.avertissements.push('Aucune table de patients choisie.'); return res; }
    var map = P.map, T = P.table, today = new Date().toLocaleDateString('fr-FR');
    var cNom = colsFor(map, 'nom'), cPre = colsFor(map, 'prenom'), cFull = colsFor(map, 'nomcomplet');
    var maj = function (cols) { var u = 0, n = 0; T.rows.slice(0, 500).forEach(function (r) { var s = joinCols(r, cols); if (s) { n++; if (isUpperName(s)) u++; } }); return n && u / n > 0.7; };
    var fixNom = opts.casse === 'oui' || (opts.casse === 'auto' && maj(cNom)), fixPre = opts.casse === 'oui' || (opts.casse === 'auto' && maj(cPre)), fixFull = opts.casse === 'oui' || (opts.casse === 'auto' && maj(cFull));
    var exist = opts.doublons === 'importer' ? {} : existingIndex();
    var byKey = {}, dupKeys = {};
    T.rows.forEach(function (r, i) {
      var prenom = joinCols(r, cPre), nom = joinCols(r, cNom), full = joinCols(r, cFull);
      if (fixPre) prenom = titleCase(prenom);
      if (fixNom && !(opts.nomMaj && isUpperName(nom))) nom = titleCase(nom);
      if (fixFull) full = titleCase(full);
      var name = (full || [prenom, nom].filter(Boolean).join(' ')).replace(/\s+/g, ' ').trim();
      if (!name) { res.stats.sansNom++; return; }
      var dobRaw = colsFor(map, 'dob').map(function (c) { return r[c]; }).find(function (v) { return !isEmpty(v); });
      var dob = parseDate(dobRaw); if (dobRaw != null && !dob) res.stats.dobInvalides++;
      var age = 0;
      if (dob) age = Math.max(0, Math.floor((Date.now() - Date.parse(dob)) / (365.25 * 864e5)));
      else { var av = colsFor(map, 'age').map(function (c) { return parseFloat(String(r[c]).replace(',', '.')); }).find(function (v) { return v >= 0 && v < 130; }); if (av != null) age = Math.round(av); }
      var sex = colsFor(map, 'sexe').map(function (c) { return parseSex(r[c]); }).find(Boolean) || colsFor(map, 'civilite').map(function (c) { return sexFromCivilite(r[c]); }).find(Boolean) || '';
      var tel = phones(colsFor(map, 'tel').map(function (c) { return r[c]; }));
      var notes = [];
      var adr = colsFor(map, 'adresse').map(function (c) { return str(r[c]); }).filter(Boolean).join(', ');
      if (adr) notes.push('Adresse : ' + adr);
      if (tel.length > 1) notes.push('Autres téléphones : ' + tel.slice(1).join(' / '));
      colsFor(map, 'notes').forEach(function (c) { var v = r[c]; if (!isEmpty(v)) notes.push(humanCol(c) + ' : ' + (/^\d{4}-\d{2}-\d{2}$/.test(str(v)) ? isoToFr(str(v)) : str(v))); });
      colsFor(map, 'civilite').forEach(function (c) { if (!isEmpty(r[c]) && !sex) notes.push('Civilité : ' + str(r[c])); });
      var payload = {
        name: name, age: age, sex: sex, phone: tel[0] || '—',
        antec: joinCols(r, colsFor(map, 'antec'), true), allergies: joinCols(r, colsFor(map, 'allergies'), true),
        fdr: joinCols(r, colsFor(map, 'fdr'), true), dob: dob || null,
        colors: JSON.stringify(PALETTE[(cabinetPatients().length + res.patients.length) % PALETTE.length]),
        cnam_type: joinCols(r, colsFor(map, 'cnam_type')), cnam_carnet: joinCols(r, colsFor(map, 'cnam_carnet')),
        cnam_matricule: joinCols(r, colsFor(map, 'cnam_matricule')), cnam_caisse: joinCols(r, colsFor(map, 'cnam_caisse')),
        traitement_chronique: joinCols(r, colsFor(map, 'traitement'), true), notes: ''
      };
      // Doublon avec un dossier déjà présent dans Cabinet ?
      var ex = exist[nameKey(name)];
      var key = P.key ? keyNorm(r[P.key]) : '';
      if (ex && ex.some(function (e) { return (dob && e.dob === dob) || (tel[0] && e.phone.slice(-8) === tel[0].slice(-8)) || (!dob && !tel[0] && !e.dob && !e.phone) || (!e.dob && e.age && age && Math.abs(e.age - age) <= 1); })) { res.stats.doublons++; if (key) dupKeys[key] = 1; return; }
      var pat = { src: key || ('#' + i), payload: payload, notes: notes, consults: [], antecExtra: [], allergExtra: [] };
      if (key) byKey[key] = pat;
      res.patients.push(pat);
    });
    // Tables liées
    var others = Object.keys(plan.tables).map(function (id) { return plan.tables[id]; });
    var consultByKey = {};
    others.filter(function (o) { return o.role === 'consultations'; }).forEach(function (o) {
      var m = o.map, t = o.table;
      t.rows.forEach(function (r) {
        var lk = o.link ? keyNorm(r[o.link]) : '', p = lk ? byKey[lk] : null;
        if (!p) { if (dupKeys[lk]) res.stats.consultDoublon++; else res.stats.consultSansPatient++; return; }
        var iso = colsFor(m, 'date').map(function (c) { return parseDate(r[c]); }).find(Boolean) || '';
        if (!iso) res.stats.consultSansDate++;
        var tas = colsFor(m, 'tas').map(function (c) { return decDot(r[c]); }).find(Boolean), tad = colsFor(m, 'tad').map(function (c) { return decDot(r[c]); }).find(Boolean);
        var ta = joinCols(r, colsFor(m, 'ta')) || (tas ? tas + (tad ? '/' + tad : '') : '');
        var num = function (k) { return colsFor(m, k).map(function (c) { return decDot(r[c]); }).find(Boolean) || ''; };
        var rdv = colsFor(m, 'prochain_rdv').map(function (c) { return parseDate(r[c]); }).find(Boolean) || '';
        var c = {
          date: iso ? isoToFr(iso) : '', date_iso: iso, motif: joinCols(r, colsFor(m, 'motif'), true), diag: joinCols(r, colsFor(m, 'diag'), true) || '—',
          notes: joinCols(r, colsFor(m, 'notes'), true), traitement: joinCols(r, colsFor(m, 'traitement'), true),
          ta: ta, pouls: num('pouls'), poids: num('poids'), temp: num('temp'), prix: num('prix'), prochain_rdv: rdv,
          glyc: num('glyc'), taille: num('taille'), sat_o2: num('sat_o2'), hba1c: num('hba1c'), ldl: num('ldl'), hdl: num('hdl'),
          exam_checks: null, image: ''
        };
        p.consults.push(c); res.stats.consult++;
        if (o.key) { var ck = keyNorm(r[o.key]); if (ck) consultByKey[ck] = c; }
      });
    });
    others.filter(function (o) { return o.role === 'ordonnances'; }).forEach(function (o) {
      var m = o.map, groups = {};
      o.table.rows.forEach(function (r) {
        var line = [joinCols(r, colsFor(m, 'medicament')), joinCols(r, colsFor(m, 'posologie'))].filter(Boolean).join(' — ');
        if (!line) return;
        res.stats.ordoLignes++;
        var c = o.linkConsult ? consultByKey[keyNorm(r[o.linkConsult])] : null;
        if (c) { c.traitement = (c.traitement ? c.traitement + '\n' : '') + line; return; }
        var p = o.link ? byKey[keyNorm(r[o.link])] : null;
        if (!p) { res.stats.ordoSansLien++; return; }
        var iso = colsFor(m, 'date').map(function (cc) { return parseDate(r[cc]); }).find(Boolean) || '';
        var same = iso && p.consults.find(function (x) { return x.date_iso === iso; });
        if (same) { same.traitement = (same.traitement ? same.traitement + '\n' : '') + line; return; }
        var gk = p.src + '|' + iso;
        if (!groups[gk]) {
          groups[gk] = { date: iso ? isoToFr(iso) : '', date_iso: iso, motif: 'Ordonnance (reprise)', diag: '—', notes: '', traitement: '', ta: '', pouls: '', poids: '', temp: '', prix: '', prochain_rdv: '', glyc: '', taille: '', sat_o2: '', hba1c: '', ldl: '', hdl: '', exam_checks: null, image: '' };
          p.consults.push(groups[gk]); res.stats.consult++;
        }
        groups[gk].traitement = (groups[gk].traitement ? groups[gk].traitement + '\n' : '') + line;
      });
    });
    others.filter(function (o) { return o.role === 'antecedents'; }).forEach(function (o) {
      var m = o.map;
      o.table.rows.forEach(function (r) {
        var p = o.link ? byKey[keyNorm(r[o.link])] : null; if (!p) return;
        var txt = joinCols(r, colsFor(m, 'texte')); if (!txt) return;
        var cat = joinCols(r, colsFor(m, 'categorie')), d = colsFor(m, 'date').map(function (c) { return str(r[c]); }).find(Boolean);
        var line = (cat && !/allerg/i.test(cat) ? cat + ' : ' : '') + txt + (d ? ' (' + (parseDate(d) ? isoToFr(parseDate(d)) : d) + ')' : '');
        if (/allerg/i.test(cat) || /allerg/i.test(o.table.name)) p.allergExtra.push(line); else p.antecExtra.push(line);
        res.stats.antecLignes++;
      });
    });
    // Finitions
    var entete = 'Dossier repris de ' + sourceLabel + ' le ' + today + '.';
    res.patients.forEach(function (p) {
      if (p.antecExtra.length) p.payload.antec = [p.payload.antec].concat(p.antecExtra).filter(Boolean).join('\n');
      if (p.allergExtra.length) p.payload.allergies = [p.payload.allergies].concat(p.allergExtra).filter(Boolean).join('\n');
      p.payload.notes = [entete].concat(p.notes).join('\n');
      p.consults.sort(function (a, b) { return (a.date_iso || '').localeCompare(b.date_iso || ''); });
    });
    return res;
  }
  // Export JSON de Cabinet (version en ligne ou de bureau) → mêmes structures
  function construireDepuisExport(tables, opts) {
    var res = { patients: [], stats: { sansNom: 0, doublons: 0, consult: 0, consultSansPatient: 0, ordoLignes: 0, ordoSansLien: 0, consultSansDate: 0, dobInvalides: 0, antecLignes: 0, autres: 0 }, avertissements: [], cabinet: true };
    var exist = opts.doublons === 'importer' ? {} : existingIndex(), byId = {};
    (tables.patients || []).forEach(function (p) {
      if (!p || !p.name) { res.stats.sansNom++; return; }
      var ex = exist[nameKey(p.name)];
      if (ex && ex.some(function (e) { return (p.dob && e.dob === p.dob) || (String(p.phone || '').replace(/\D/g, '').slice(-8) && e.phone.slice(-8) === String(p.phone || '').replace(/\D/g, '').slice(-8)); })) { res.stats.doublons++; return; }
      var payload = {}; Object.keys(p).forEach(function (k) { if (k !== 'id' && k !== 'consultations' && k !== 'documents') payload[k] = p[k]; });
      if (payload.colors && typeof payload.colors !== 'string') payload.colors = JSON.stringify(payload.colors);
      var pat = { src: String(p.id), payload: payload, notes: null, consults: [], linked: {} };
      byId[String(p.id)] = pat; res.patients.push(pat);
    });
    (tables.consultations || []).forEach(function (c) {
      var p = byId[String(c.patient_id)]; if (!p) { res.stats.consultSansPatient++; return; }
      var o = {}; Object.keys(c).forEach(function (k) { if (k !== 'patient_id') o[k] = c[k]; });
      o._oldId = c.id; delete o.id; p.consults.push(o); res.stats.consult++;
    });
    Object.keys(tables).forEach(function (tn) {
      if (tn === 'patients' || tn === 'consultations' || !Array.isArray(tables[tn])) return;
      tables[tn].forEach(function (row) {
        if (!row || row.patient_id == null) return;
        var p = byId[String(row.patient_id)]; if (!p) return;
        (p.linked[tn] = p.linked[tn] || []).push(row); res.stats.autres++;
      });
    });
    return res;
  }

  /* ───────────────────────── 14. Écriture dans Cabinet ───────────────────────── */
  function client() { try { return typeof sb !== 'undefined' ? sb : (window.sb || null); } catch (e) { return window.sb || null; } } // eslint-disable-line no-undef
  function errMsg(e) { return e ? (e.message || e.details || e.hint || JSON.stringify(e)) : ''; }
  async function insertRows(table, rows, select, journal) {
    var c = client(); if (!c) throw new Error('Connexion à la base de données introuvable (variable sb).');
    for (var attempt = 0; attempt < 15; attempt++) {
      var q = c.from(table).insert(rows); if (select) q = q.select(select);
      var r = await q;
      if (!r.error) return r.data || [];
      var msg = errMsg(r.error), m = /'([a-zA-Z0-9_]+)' column|column "?([a-zA-Z0-9_]+)"? (of relation|does not exist)|column ([a-zA-Z0-9_]+) does not exist/.exec(msg);
      var col = m && (m[1] || m[2] || m[4]);
      if (col && rows[0] && Object.prototype.hasOwnProperty.call(rows[0], col)) {
        rows = rows.map(function (x) { var y = {}; for (var k in x) if (k !== col) y[k] = x[k]; return y; });
        journal && journal('Colonne « ' + col + ' » absente de la table ' + table + ' : ignorée.');
        continue;
      }
      var err = new Error(msg); err.code = r.error.code; throw err;
    }
    throw new Error('Trop de colonnes refusées par la table ' + table);
  }
  // Les identifiants créés sont gardés sous forme d'intervalles [début, fin] : quelques octets même pour 100 000 fiches
  function pack(ids) {
    var a = ids.filter(function (x) { return typeof x === 'number'; }).sort(function (x, y) { return x - y; }), out = [];
    a.forEach(function (x) { var l = out[out.length - 1]; if (l && x === l[1] + 1) l[1] = x; else if (!l || x !== l[1]) out.push([x, x]); });
    return { r: out, s: ids.filter(function (x) { return typeof x !== 'number'; }) };
  }
  function unpack(p) { if (Array.isArray(p)) return p; var out = []; (p.r || []).forEach(function (g) { for (var x = g[0]; x <= g[1]; x++) out.push(x); }); return out.concat(p.s || []); }
  function loadManifests() {
    try { return JSON.parse(localStorage.getItem(MANIFEST_KEY) || '[]').map(function (m) {
      var o = {}; for (var k in m) o[k] = m[k];
      o.patients = unpack(m.patients); o.consultations = unpack(m.consultations); o.autres = {};
      for (var t in (m.autres || {})) o.autres[t] = unpack(m.autres[t]);
      return o;
    }); } catch (e) { return []; }
  }
  function saveManifests(a) {
    try {
      localStorage.setItem(MANIFEST_KEY, JSON.stringify(a.map(packM)));
      return true;
    } catch (e) { console.warn('Migration : historique non enregistré', e); return false; }
  }
  function packM(m) { var o = {}; for (var k in m) o[k] = m[k]; o.patients = pack(m.patients); o.consultations = pack(m.consultations); o.autres = {}; for (var t in (m.autres || {})) o.autres[t] = pack(m.autres[t]); return o; }
  function saveManifest(m) {
    var raw; try { raw = JSON.parse(localStorage.getItem(MANIFEST_KEY) || '[]'); } catch (e) { raw = []; }
    raw = raw.filter(function (x) { return x.id !== m.id; }); raw.unshift(packM(m));
    try { localStorage.setItem(MANIFEST_KEY, JSON.stringify(raw.slice(0, 20))); } catch (e) { console.warn('Migration : historique non enregistré', e); }
  }

  async function importer(res, source, ui) {
    var man = { id: 'imp' + Date.now(), date: new Date().toISOString(), source: source, patients: [], consultations: [], autres: {}, termine: false };
    var journal = ui.journal, stop = ui.stop;
    var CH_P = 200, CH_C = 400;
    var all = res.patients, idMap = new Map(), done = 0;
    saveManifest(man);
    for (var i = 0; i < all.length; i += CH_P) {
      if (stop()) throw new Error('Import interrompu');
      var chunk = all.slice(i, i + CH_P);
      var data = await insertRows('patients', chunk.map(function (p) { return p.payload; }), 'id,name', journal);
      var queue = data.slice();
      chunk.forEach(function (p, k) {
        var d = data[k] && nameKey(data[k].name) === nameKey(p.payload.name) ? data[k] : null;
        if (!d) { var j = queue.findIndex(function (x) { return x && nameKey(x.name) === nameKey(p.payload.name); }); if (j >= 0) { d = queue[j]; queue[j] = null; } }
        if (d) { idMap.set(p, d.id); man.patients.push(d.id); }
      });
      done += chunk.length; saveManifest(man);
      ui.progres('Patients', done, all.length);
    }
    // Consultations
    var rows = [];
    all.forEach(function (p) { var pid = idMap.get(p); if (pid == null) return; p.consults.forEach(function (c) { rows.push({ p: p, pid: pid, c: c }); }); });
    var baseId = Date.now() - 4e11, oldToNew = {}, n = 0; // plage d'identifiants qui ne croise pas Date.now() des consultations normales
    for (var j2 = 0; j2 < rows.length; j2 += CH_C) {
      if (stop()) throw new Error('Import interrompu');
      var ch = rows.slice(j2, j2 + CH_C);
      for (var essai = 0; essai < 4; essai++) {
        var payloads = ch.map(function (x, k) {
          var o = { id: baseId + j2 + k, patient_id: x.pid };
          for (var key in x.c) if (key !== '_oldId') o[key] = x.c[key];
          return o;
        });
        try {
          await insertRows('consultations', payloads, null, journal);
          ch.forEach(function (x, k) { man.consultations.push(payloads[k].id); if (x.c._oldId != null) oldToNew[String(x.c._oldId)] = payloads[k].id; });
          break;
        } catch (e) {
          if (essai < 3 && /duplicate|unique|23505|existe/i.test(e.message + ' ' + (e.code || ''))) { baseId -= 1e9; continue; }
          throw e;
        }
      }
      n += ch.length; saveManifest(man);
      ui.progres('Consultations', n, rows.length);
    }
    // Autres tables liées (export Cabinet : documents, certificats…)
    var autres = {};
    all.forEach(function (p) { var pid = idMap.get(p); if (pid == null || !p.linked) return; Object.keys(p.linked).forEach(function (tn) { p.linked[tn].forEach(function (row) { (autres[tn] = autres[tn] || []).push({ pid: pid, row: row }); }); }); });
    for (var tn in autres) {
      var list = autres[tn], k2 = 0; man.autres[tn] = [];
      for (var a = 0; a < list.length; a += 200) {
        var part = list.slice(a, a + 200).map(function (x) {
          var o = {}; for (var kk in x.row) if (kk !== 'id') o[kk] = x.row[kk];
          o.patient_id = x.pid; if (o.consult_id != null && oldToNew[String(o.consult_id)]) o.consult_id = oldToNew[String(o.consult_id)];
          return o;
        });
        try { var got = await insertRows(tn, part, 'id', journal); got.forEach(function (g) { man.autres[tn].push(g.id); }); }
        catch (e) { journal('Table ' + tn + ' : ' + e.message); break; }
        k2 += part.length; ui.progres(tn, k2, list.length);
      }
      saveManifest(man);
    }
    man.termine = true; saveManifest(man);
    return man;
  }
  async function annulerImport(id, progres) {
    var m = loadManifests().find(function (x) { return x.id === id; }); if (!m) return;
    var c = client(), del = async function (table, ids) {
      for (var i = 0; i < ids.length; i += 200) {
        var r = await c.from(table).delete().in('id', ids.slice(i, i + 200));
        if (r.error) throw new Error(table + ' : ' + errMsg(r.error));
        progres && progres(table, Math.min(i + 200, ids.length), ids.length);
      }
    };
    for (var tn in (m.autres || {})) await del(tn, m.autres[tn]);
    await del('consultations', m.consultations || []);
    await del('patients', m.patients || []);
    saveManifests(loadManifests().filter(function (x) { return x.id !== id; }));
    await rafraichirCabinet();
  }
  async function rafraichirCabinet() {
    try { if (typeof window.chargerDepuisSupabase === 'function') await window.chargerDepuisSupabase(); } catch (e) { console.warn('Migration : rechargement', e); }
  }

  /* ───────────────────────── 15. Interface ───────────────────────── */
  var CSS = '\
.mig-ov{position:fixed;inset:0;z-index:2147483000;background:rgba(13,27,42,.45);display:flex;align-items:center;justify-content:center;font-family:inherit;color:#1a2a3a}\
.mig-box{background:#fff;width:min(1180px,96vw);height:min(860px,94vh);border-radius:18px;box-shadow:0 30px 90px rgba(0,0,0,.3);display:flex;flex-direction:column;overflow:hidden}\
.mig-hd{padding:18px 24px 12px;border-bottom:1px solid #e8edf2;display:flex;align-items:flex-start;gap:16px}\
.mig-hd h2{margin:0;font-size:20px;color:#0d1b2a}.mig-hd p{margin:4px 0 0;color:#4a6278;font-size:13px}\
.mig-x{margin-left:auto;border:0;background:#eef2f7;border-radius:10px;width:34px;height:34px;font-size:18px;cursor:pointer;color:#0d1b2a}\
.mig-steps{display:flex;gap:6px;padding:10px 24px;background:#f8f5f0;border-bottom:1px solid #e8edf2;flex-wrap:wrap}\
.mig-st{font-size:12.5px;padding:5px 12px;border-radius:20px;background:#fff;color:#8fa3b5;border:1px solid #e8edf2}\
.mig-st.on{background:#1b6ca8;color:#fff;border-color:#1b6ca8}.mig-st.ok{color:#2a9d7f;border-color:#bfe5d9}\
.mig-bd{flex:1;overflow:auto;padding:20px 24px}\
.mig-ft{padding:12px 24px;border-top:1px solid #e8edf2;display:flex;gap:10px;align-items:center;background:#fff}\
.mig-btn{border:0;border-radius:10px;padding:9px 18px;font:600 14px inherit;cursor:pointer;background:#eef2f7;color:#0d1b2a}\
.mig-btn.pri{background:#1b6ca8;color:#fff}.mig-btn.pri:disabled{background:#8fa3b5;cursor:default}.mig-btn.dan{background:#fdecea;color:#c0392b}\
.mig-drop{border:2px dashed #b9cfe0;border-radius:16px;padding:34px 20px;text-align:center;background:#f6fafd;transition:.15s}\
.mig-drop.hv{background:#e6f1fa;border-color:#1b6ca8}.mig-drop h3{margin:0 0 6px;font-size:17px}.mig-drop p{margin:0 0 16px;color:#4a6278;font-size:13.5px}\
.mig-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:14px;justify-content:center}.mig-chip{font-size:12px;background:#fff;border:1px solid #dbe5ee;border-radius:14px;padding:3px 10px;color:#4a6278}\
.mig-help{margin-top:18px;background:#fffaf0;border:1px solid #f1e2c2;border-radius:12px;padding:12px 16px;font-size:13px;color:#5a4a2a;line-height:1.55}\
.mig-card{border:1px solid #e3eaf1;border-radius:14px;padding:14px 16px;margin-bottom:12px;background:#fff}\
.mig-card.off{background:#fafbfc;opacity:.85}.mig-row{display:flex;gap:12px;align-items:center;flex-wrap:wrap}\
.mig-t{font-weight:700;font-size:15px;color:#0d1b2a}.mig-s{font-size:12.5px;color:#4a6278}\
.mig-sel{padding:6px 8px;border:1.5px solid #cbd8e4;border-radius:8px;font:inherit;font-size:13px;background:#fff;color:#1a2a3a;max-width:100%}\
.mig-tbl{width:100%;border-collapse:collapse;font-size:12.5px;margin-top:10px}.mig-tbl th,.mig-tbl td{border-bottom:1px solid #eef2f7;padding:6px 8px;text-align:left;vertical-align:top}\
.mig-tbl th{background:#f4f7fa;color:#4a6278;font-weight:600;position:sticky;top:0}.mig-ex{color:#4a6278;max-width:380px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\
.mig-wrap{overflow:auto;max-height:260px;border:1px solid #eef2f7;border-radius:10px}\
.mig-badge{display:inline-block;font-size:11.5px;padding:2px 8px;border-radius:10px;background:#e6f1fa;color:#1b6ca8;font-weight:600}\
.mig-badge.w{background:#fff1e6;color:#b45f1c}.mig-badge.g{background:#e3f6ef;color:#1f7a62}.mig-badge.r{background:#fdecea;color:#c0392b}\
.mig-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin-bottom:16px}\
.mig-kpi{background:#f6fafd;border:1px solid #e3eaf1;border-radius:12px;padding:12px}.mig-kpi b{display:block;font-size:22px;color:#0d1b2a}.mig-kpi span{font-size:12.5px;color:#4a6278}\
.mig-kpi.w{background:#fffaf0;border-color:#f1e2c2}\
.mig-pat{border:1px solid #e3eaf1;border-radius:12px;padding:10px 12px;margin-bottom:8px;font-size:13px}\
.mig-pat summary{cursor:pointer;display:flex;gap:10px;align-items:center;flex-wrap:wrap}.mig-pat pre{white-space:pre-wrap;font:inherit;margin:6px 0 0;color:#4a6278}\
.mig-bar{height:12px;background:#eef2f7;border-radius:8px;overflow:hidden;margin:8px 0}.mig-bar i{display:block;height:100%;background:linear-gradient(90deg,#1b6ca8,#2a9d7f);width:0;transition:width .2s}\
.mig-log{font-size:12.5px;color:#4a6278;max-height:200px;overflow:auto;background:#f8fafc;border-radius:10px;padding:10px;white-space:pre-wrap}\
.mig-note{font-size:12.5px;color:#b45f1c;margin:4px 0}.mig-opt{display:flex;gap:18px;flex-wrap:wrap;margin:6px 0 14px;font-size:13px}.mig-opt label{display:flex;gap:6px;align-items:center}\
.mig-nav-ico{width:18px;height:18px}\
body.secretaire .mig-nav{display:none!important}';

  var S = null; // état de l'assistant
  function h(tag, attrs, html) { var e = document.createElement(tag); if (attrs) for (var k in attrs) { if (k === 'class') e.className = attrs[k]; else if (k.slice(0, 2) === 'on') e[k] = attrs[k]; else e.setAttribute(k, attrs[k]); } if (html != null) e.innerHTML = html; return e; }
  function toast(m, t) { if (typeof window.showToast === 'function') window.showToast(m, t || 'success'); }
  function estSecretaire() { return window.__CABINET_ROLE__ === 'secretaire' || document.body.classList.contains('secretaire'); }

  function ouvrir() {
    if (estSecretaire()) { toast('Réservé au médecin', 'warning'); return; }
    if (!document.getElementById('mig-css')) { var st = h('style', { id: 'mig-css' }); st.textContent = CSS; document.head.appendChild(st); }
    fermer();
    S = { step: 1, files: [], tables: [], notes: [], plan: null, res: null, opts: { doublons: 'ignorer', casse: 'auto', nomMaj: false, supprimes: false, encodings: {} }, source: '', stop: false };
    var ov = h('div', { class: 'mig-ov', id: 'mig-ov' });
    ov.innerHTML = '<div class="mig-box" role="dialog" aria-modal="true"><div class="mig-hd"><div><h2>Importer des dossiers patients</h2><p>Reprise depuis MEDWIN ou tout autre logiciel — rien n\'est enregistré avant la dernière étape.</p></div><button class="mig-x" title="Fermer">✕</button></div>'
      + '<div class="mig-steps"></div><div class="mig-bd"></div><div class="mig-ft"></div></div>';
    document.body.appendChild(ov);
    ov.querySelector('.mig-x').onclick = function () { if (S && S.busy) { if (!window.confirm('Un import est en cours. Fermer quand même ? (Il continuera en arrière-plan jusqu\'au prochain lot.)')) return; } fermer(); };
    rendre();
  }
  function fermer() { var o = document.getElementById('mig-ov'); if (o) o.remove(); }
  function $(sel) { return document.querySelector('#mig-ov ' + sel); }
  var ETAPES = ['Fichiers', 'Tables', 'Correspondances', 'Vérification', 'Import'];
  function rendre() {
    var st = $('.mig-steps'); if (!st) return;
    st.innerHTML = ETAPES.map(function (e, i) { var n = i + 1; return '<span class="mig-st ' + (n === S.step ? 'on' : n < S.step ? 'ok' : '') + '">' + (n < S.step ? '✓ ' : n + '. ') + e + '</span>'; }).join('');
    var bd = $('.mig-bd'), ft = $('.mig-ft'); bd.innerHTML = ''; ft.innerHTML = '';
    [null, etape1, etape2, etape3, etape4, etape5][S.step](bd, ft);
    bd.scrollTop = 0;
  }
  function boutons(ft, back, nextLabel, next, disabled) {
    if (back) ft.appendChild(h('button', { class: 'mig-btn', onclick: back }, '← Retour'));
    ft.appendChild(h('span', { style: 'flex:1' }));
    if (next) { var b = h('button', { class: 'mig-btn pri', onclick: next }, nextLabel); if (disabled) b.disabled = true; ft.appendChild(b); return b; }
  }

  // Étape 1 — fichiers
  function etape1(bd, ft) {
    var formats = ['MEDWIN (.dbf + .fpt)', 'dBase / FoxPro', 'Excel .xlsx / .xls', 'LibreOffice .ods', 'CSV / TXT', 'JSON (export Cabinet)', 'XML', 'HTML', 'SQLite', 'Archive .zip', 'Dossier complet'];
    var drop = h('div', { class: 'mig-drop' },
      '<h3>Déposez ici le dossier de données ou les fichiers à reprendre</h3>'
      + '<p>Le plus simple : choisissez le <b>dossier entier</b> du logiciel ou de sa sauvegarde. Cabinet trouve seul les fichiers utiles.</p>'
      + '<div class="mig-row" style="justify-content:center"><button class="mig-btn pri" data-k="dir">📁 Choisir un dossier</button><button class="mig-btn" data-k="files">📄 Choisir des fichiers</button></div>'
      + '<div class="mig-chips">' + formats.map(function (f) { return '<span class="mig-chip">' + f + '</span>'; }).join('') + '</div>');
    var inDir = h('input', { type: 'file', style: 'display:none', multiple: '' }); inDir.webkitdirectory = true;
    var inFiles = h('input', { type: 'file', style: 'display:none', multiple: '' });
    drop.querySelector('[data-k=dir]').onclick = function () { inDir.click(); };
    drop.querySelector('[data-k=files]').onclick = function () { inFiles.click(); };
    inDir.onchange = inFiles.onchange = function (e) { charger(Array.prototype.slice.call(e.target.files)); };
    drop.ondragover = function (e) { e.preventDefault(); drop.classList.add('hv'); };
    drop.ondragleave = function () { drop.classList.remove('hv'); };
    drop.ondrop = async function (e) { e.preventDefault(); drop.classList.remove('hv'); charger(await filesFromDrop(e.dataTransfer)); };
    bd.appendChild(drop); bd.appendChild(inDir); bd.appendChild(inFiles);
    bd.appendChild(h('div', { class: 'mig-help' },
      '<b>Depuis MEDWIN :</b> MEDWIN garde ses données sur le PC du cabinet. Choisissez le dossier où MEDWIN est installé (ou une copie de ce dossier sur clé USB, ou sa sauvegarde). '
      + 'Les fiches sont normalement dans des fichiers <b>.DBF</b> accompagnés de fichiers <b>.FPT</b> (textes longs) : gardez-les ensemble. '
      + 'Si MEDWIN est ouvert, fermez-le d\'abord pour que les fichiers soient complets.<br><b>Depuis un autre logiciel :</b> utilisez son export (Excel, CSV, XML…) ou sa sauvegarde.<br>'
      + '<b>D\'un Cabinet à l\'autre</b> (en ligne ↔ ordinateur) : l\'export JSON de Cabinet est aussi accepté.'));
    var hist = loadManifests();
    if (hist.length) {
      var box = h('div', { class: 'mig-card', style: 'margin-top:18px' }, '<div class="mig-t">Imports précédents</div>');
      hist.forEach(function (m) {
        var r = h('div', { class: 'mig-row', style: 'margin-top:8px' }, '<span class="mig-s">' + new Date(m.date).toLocaleString('fr-FR') + ' — ' + esc(m.source) + ' — ' + fmtN(m.patients.length) + ' patients, ' + fmtN(m.consultations.length) + ' consultations' + (m.termine ? '' : ' <span class="mig-badge w">incomplet</span>') + '</span>');
        var b = h('button', { class: 'mig-btn dan', style: 'margin-left:auto;padding:5px 12px;font-size:12.5px' }, 'Annuler cet import');
        b.onclick = async function () {
          if (!window.confirm('Supprimer de Cabinet les ' + fmtN(m.patients.length) + ' dossiers créés par cet import (et leurs consultations) ?\n\nLes dossiers saisis ou modifiés depuis dans Cabinet sous ces patients seront aussi supprimés.')) return;
          b.disabled = true; b.textContent = 'Suppression…';
          try { await annulerImport(m.id, function (t, a, z) { b.textContent = t + ' ' + a + '/' + z; }); toast('Import annulé'); rendre(); }
          catch (e) { b.disabled = false; b.textContent = 'Annuler cet import'; window.alert('Échec : ' + e.message); }
        };
        r.appendChild(b); box.appendChild(r);
      });
      bd.appendChild(box);
    }
    var info = h('div', { class: 'mig-s', id: 'mig-load', style: 'margin-top:14px' }); bd.appendChild(info);
    boutons(ft, null, null, null);
  }
  async function filesFromDrop(dt) {
    var out = [], items = dt.items ? Array.prototype.slice.call(dt.items) : [];
    var entries = items.map(function (it) { return it.webkitGetAsEntry ? it.webkitGetAsEntry() : null; }).filter(Boolean);
    if (!entries.length) return Array.prototype.slice.call(dt.files);
    async function walk(en, path) {
      if (en.isFile) { await new Promise(function (ok) { en.file(function (f) { try { Object.defineProperty(f, 'migPath', { value: path + f.name }); } catch (e) { /* lecture seule */ } out.push(f); ok(); }, ok); }); return; }
      var rd = en.createReader(), batch;
      do { batch = await new Promise(function (ok) { rd.readEntries(ok, function () { ok([]); }); }); for (var i = 0; i < batch.length; i++) await walk(batch[i], path + en.name + '/'); } while (batch.length);
    }
    for (var i = 0; i < entries.length; i++) await walk(entries[i], '');
    return out;
  }
  async function charger(files) {
    if (!files || !files.length) return;
    var info = $('#mig-load'); var say = function (m) { if (info) info.textContent = m; };
    try {
      var list = [], total = 0;
      files = files.filter(function (f) { return !IGNORE_EXT.test(ext(f.name)); });
      if (files.reduce(function (a, f) { return a + f.size; }, 0) > 1.5e9) throw new Error('Plus de 1,5 Go de fichiers : choisissez seulement le dossier des données.');
      for (var i = 0; i < files.length; i++) {
        var f = files[i]; say('Ouverture de ' + f.name + '…'); total += f.size;
        list.push({ path: f.migPath || f.webkitRelativePath || f.name, u8: new Uint8Array(await f.arrayBuffer()) });
      }
      S.files = list;
      var top = /[\/]/.test(list[0].path) ? list[0].path.split(/[\/]/)[0] : '';
      S.source = /medwin/i.test(list.map(function (x) { return x.path; }).join(' ')) ? 'MEDWIN' : (list.length === 1 ? base(list[0].path) : (top || 'logiciel précédent'));
      var r = await lireFichiers(list, S.opts, say);
      S.tables = r.tables; S.notes = r.notes;
      if (!S.tables.length) { say(''); window.alert('Aucune donnée lisible dans ces fichiers.\n\n' + S.notes.join('\n')); return; }
      if (S.tables.some(function (t) { return t.cabinetExport; })) S.source = 'un export Cabinet';
      else if (S.tables.some(function (t) { return /^DBF/.test(t.kind); }) && S.source === 'logiciel précédent') S.source = 'l\'ancien logiciel (FoxPro)';
      say('Analyse…'); await pause();
      S.plan = analyser(S.tables);
      S.step = S.plan.cabinet ? 4 : 2; rendre();
    } catch (e) { say(''); window.alert('Lecture impossible : ' + e.message); console.error(e); }
  }

  // Étape 2 — tables
  function etape2(bd, ft) {
    var plan = S.plan, ids = Object.keys(plan.tables);
    if (S.notes.length) bd.appendChild(h('div', { class: 'mig-help', style: 'margin:0 0 14px' }, S.notes.map(esc).join('<br>')));
    bd.appendChild(h('p', { class: 'mig-s', style: 'margin:0 0 12px' }, fmtN(ids.length) + ' table(s) trouvée(s). Cabinet a proposé un rôle pour chacune : vérifiez la table des <b>patients</b>, puis les tables qui s\'y rattachent.'));
    var actives = ids.filter(function (id) { return plan.tables[id].role !== 'ignorer'; }), ignorees = ids.filter(function (id) { return plan.tables[id].role === 'ignorer'; });
    actives.sort(function (a, b) { var o = ['patients', 'consultations', 'ordonnances', 'antecedents']; return o.indexOf(plan.tables[a].role) - o.indexOf(plan.tables[b].role); });
    actives.forEach(function (id) { bd.appendChild(carteTable(plan.tables[id])); });
    if (ignorees.length) {
      var det = h('details', { style: 'margin-top:6px' }, '<summary class="mig-s" style="cursor:pointer;margin-bottom:10px">' + fmtN(ignorees.length) + ' autre(s) table(s) ignorée(s) (paramètres, médicaments, comptabilité…) — afficher</summary>');
      ignorees.sort(function (a, b) { return plan.tables[b].table.rows.length - plan.tables[a].table.rows.length; }).forEach(function (id) { det.appendChild(carteTable(plan.tables[id])); });
      bd.appendChild(det);
    }
    var ok = !!plan.patientTable;
    boutons(ft, function () { S.step = 1; rendre(); }, 'Continuer →', function () { S.step = 3; rendre(); }, !ok);
    if (!ok) ft.insertBefore(h('span', { class: 'mig-note' }, 'Choisissez la table qui contient les patients.'), ft.lastChild);
  }
  function carteTable(o) {
    var t = o.table, card = h('div', { class: 'mig-card' + (o.role === 'ignorer' ? ' off' : '') });
    var opts = Object.keys(ROLES).map(function (k) { return '<option value="' + k + '"' + (o.role === k ? ' selected' : '') + '>' + ROLES[k].label + '</option>'; }).join('');
    var encSel = t.encodable ? '<select class="mig-sel" data-k="enc" title="Encodage des caractères">' + ENCODAGES.map(function (e) { return '<option value="' + e[0] + '"' + ((S.opts.encodings[t.file] || 'auto') === e[0] ? ' selected' : '') + '>' + (e[0] === 'auto' ? 'Auto : ' + (ENCODAGES.find(function (x) { return x[0] === t.encoding; }) || [0, t.encoding])[1] : e[1]) + '</option>'; }).join('') + '</select>' : '';
    card.innerHTML = '<div class="mig-row"><div><div class="mig-t">' + esc(t.name) + '</div><div class="mig-s">' + esc(t.kind) + ' — ' + esc(base(t.file)) + ' — ' + fmtN(t.rows.length) + ' ligne(s), ' + t.columns.length + ' colonne(s)'
      + (t.deleted ? ' — ' + fmtN(t.deleted) + ' supprimée(s) dans l\'ancien logiciel, non reprises' : '') + (t.memo ? ' — mémos lus' : '') + '</div></div>'
      + '<div style="margin-left:auto" class="mig-row">' + encSel + '<select class="mig-sel" data-k="role">' + opts + '</select></div></div>'
      + (t.warnings || []).map(function (w) { return '<div class="mig-note">⚠ ' + esc(w) + '</div>'; }).join('')
      + (o.role !== 'ignorer' && o.role !== 'patients' && !o.link && !o.linkConsult ? '<div class="mig-note">⚠ Aucun lien trouvé avec la table des patients : réglez-le à l\'étape suivante.</div>' : '')
      + '<details style="margin-top:8px"><summary class="mig-s" style="cursor:pointer">Aperçu des données</summary>' + apercu(t, 6) + '</details>';
    card.querySelector('[data-k=role]').onchange = function (e) { changerRole(o, e.target.value); rendre(); };
    var es = card.querySelector('[data-k=enc]');
    if (es) es.onchange = function (e) {
      S.opts.encodings[t.file] = e.target.value;
      var nt = t.reparse && t.reparse(e.target.value === 'auto' ? null : e.target.value); if (!nt) return;
      nt.id = t.id; nt.reparse = t.reparse; nt.source = t.source;
      var i = S.tables.indexOf(t); S.tables[i] = nt; colStats(nt); o.table = nt; rendre();
    };
    return card;
  }
  function apercu(t, n) {
    var cols = t.columns.slice(0, 14);
    return '<div class="mig-wrap" style="margin-top:8px"><table class="mig-tbl"><tr>' + cols.map(function (c) { return '<th>' + esc(c.name) + '</th>'; }).join('') + '</tr>'
      + t.rows.slice(0, n).map(function (r) { return '<tr>' + cols.map(function (c) { var v = str(r[c.name]); return '<td class="mig-ex" dir="auto">' + esc(v.length > 50 ? v.slice(0, 50) + '…' : v) + '</td>'; }).join('') + '</tr>'; }).join('') + '</table></div>';
  }
  function changerRole(o, role) {
    var plan = S.plan;
    if (role === 'patients') {
      if (plan.patientTable && plan.patientTable !== o.table.id) { var old = plan.tables[plan.patientTable]; old.role = 'ignorer'; old.map = {}; }
      o.role = 'patients'; o.map = autoMap(o.table, 'patients'); plan.patientTable = o.table.id; choisirCle(plan, o.table);
      Object.keys(plan.tables).forEach(function (id) { var x = plan.tables[id]; if (x.role !== 'ignorer' && x.role !== 'patients') lierTable(plan, x.table); });
      return;
    }
    if (o.role === 'patients') plan.patientTable = null;
    o.role = role; o.map = role === 'ignorer' ? {} : autoMap(o.table, role);
    if (role !== 'ignorer') lierTable(plan, o.table);
    if (role === 'consultations') Object.keys(plan.tables).forEach(function (id) { var x = plan.tables[id]; if (x.role === 'ordonnances') lierTable(plan, x.table); });
  }

  // Étape 3 — correspondances
  function etape3(bd, ft) {
    var plan = S.plan, ids = Object.keys(plan.tables).filter(function (id) { return plan.tables[id].role !== 'ignorer'; });
    ids.sort(function (a, b) { var o = ['patients', 'consultations', 'ordonnances', 'antecedents']; return o.indexOf(plan.tables[a].role) - o.indexOf(plan.tables[b].role); });
    var opt = h('div', { class: 'mig-card' });
    opt.innerHTML = '<div class="mig-t">Options</div><div class="mig-opt">'
      + '<label>Patients déjà dans Cabinet : <select class="mig-sel" data-o="doublons"><option value="ignorer">ne pas les reprendre</option><option value="importer">les reprendre quand même</option></select></label>'
      + '<label>Mise en forme des noms : <select class="mig-sel" data-o="casse"><option value="auto">automatique</option><option value="oui">« Ahmed Ben Salah »</option><option value="non">garder tels quels</option></select></label>'
      + '<label><input type="checkbox" data-o="nomMaj"> garder le NOM en majuscules</label>'
      + '<label>Logiciel d\'origine : <input class="mig-sel" data-o="source" style="width:190px"></label></div>';
    opt.querySelector('[data-o=doublons]').value = S.opts.doublons; opt.querySelector('[data-o=casse]').value = S.opts.casse; opt.querySelector('[data-o=nomMaj]').checked = S.opts.nomMaj;
    opt.querySelector('[data-o=doublons]').onchange = function (e) { S.opts.doublons = e.target.value; };
    opt.querySelector('[data-o=casse]').onchange = function (e) { S.opts.casse = e.target.value; };
    opt.querySelector('[data-o=nomMaj]').onchange = function (e) { S.opts.nomMaj = e.target.checked; };
    var srcIn = opt.querySelector('[data-o=source]'); srcIn.value = S.source; srcIn.oninput = function () { S.source = srcIn.value.trim() || 'logiciel précédent'; };
    bd.appendChild(opt);
    ids.forEach(function (id) { bd.appendChild(carteCorrespondance(plan.tables[id])); });
    boutons(ft, function () { S.step = 2; rendre(); }, 'Vérifier le résultat →', function () {
      var P = plan.tables[plan.patientTable], has = {}; Object.keys(P.map).forEach(function (c) { has[P.map[c]] = 1; });
      if (!has.nom && !has.nomcomplet && !has.prenom) { window.alert('Indiquez au moins la colonne du nom du patient.'); return; }
      S.res = construire(plan, S.opts, S.source); S.step = 4; rendre();
    });
  }
  function carteCorrespondance(o) {
    var t = o.table, card = h('div', { class: 'mig-card' }), role = ROLES[o.role];
    var fields = role.fields.slice();
    var head = '<div class="mig-row"><div class="mig-t">' + esc(t.name) + '</div><span class="mig-badge">' + esc(role.label) + '</span><span class="mig-s">' + fmtN(t.rows.length) + ' lignes</span></div>';
    var lienInfo = '';
    if (o.role === 'patients') {
      lienInfo = o.key ? '<div class="mig-s" style="margin-top:6px">Identifiant des patients : <b>' + esc(o.key) + '</b> <span class="mig-badge g">sert à rattacher consultations et ordonnances</span></div>'
        : '<div class="mig-note">Aucun identifiant unique trouvé : les consultations ne pourront pas être rattachées. Choisissez « Identifiant du patient » sur la bonne colonne.</div>';
    } else {
      var P = S.plan.patientTable && S.plan.tables[S.plan.patientTable];
      var ov = o.link && P && P.key ? overlap(t, o.link, keySet(P.table, P.key)) : 0;
      lienInfo = o.link ? '<div class="mig-s" style="margin-top:6px">Rattachée aux patients par <b>' + esc(o.link) + '</b> <span class="mig-badge ' + (ov > 0.9 ? 'g' : 'w') + '">' + pct(ov) + ' des lignes retrouvent leur patient</span></div>' : '';
      if (o.linkConsult) lienInfo += '<div class="mig-s">Rattachée aux consultations par <b>' + esc(o.linkConsult) + '</b></div>';
      if (!o.link && !o.linkConsult) lienInfo += '<div class="mig-note">⚠ Choisissez ci-dessous la colonne « Lien vers le patient ».</div>';
    }
    var rows = t.columns.map(function (c) {
      var cur = o.map[c.name] || '';
      var sel = '<select class="mig-sel" data-c="' + esc(c.name) + '"><option value="">— Ignorer —</option>' + fields.map(function (f) { return '<option value="' + f[0] + '"' + (cur === f[0] ? ' selected' : '') + '>' + esc(f[1]) + '</option>'; }).join('') + '</select>';
      return '<tr><td><b>' + esc(c.name) + '</b></td><td class="mig-ex" dir="auto">' + esc((c.examples || []).join(' · ')) + '</td><td>' + (c.fill != null ? pct(c.fill) : '') + '</td><td>' + sel + '</td></tr>';
    }).join('');
    card.innerHTML = head + lienInfo + '<div class="mig-wrap" style="max-height:none"><table class="mig-tbl"><tr><th>Colonne</th><th>Exemples</th><th>Remplie</th><th>Va dans Cabinet</th></tr>' + rows + '</table></div>';
    Array.prototype.forEach.call(card.querySelectorAll('select[data-c]'), function (s) {
      s.onchange = function () {
        var c = s.getAttribute('data-c'), v = s.value;
        if (v) o.map[c] = v; else delete o.map[c];
        if (o.role === 'patients' && v === 'cle') { Object.keys(o.map).forEach(function (k) { if (k !== c && o.map[k] === 'cle') delete o.map[k]; }); o.key = c; Object.keys(S.plan.tables).forEach(function (id) { var x = S.plan.tables[id]; if (x.role !== 'ignorer' && x.role !== 'patients') lierTable(S.plan, x.table); }); rendre(); return; }
        if (o.role === 'patients' && o.key === c && v !== 'cle') o.key = null;
        if (v === 'lien') { Object.keys(o.map).forEach(function (k) { if (k !== c && o.map[k] === 'lien') delete o.map[k]; }); o.link = c; rendre(); return; }
        if (v === 'lien_consult') { Object.keys(o.map).forEach(function (k) { if (k !== c && o.map[k] === 'lien_consult') delete o.map[k]; }); o.linkConsult = c; rendre(); return; }
        if (o.link === c && v !== 'lien') { o.link = null; rendre(); return; }
        if (o.linkConsult === c && v !== 'lien_consult') { o.linkConsult = null; rendre(); return; }
        if (o.role === 'consultations' && v === 'cle') { o.key = c; Object.keys(S.plan.tables).forEach(function (id) { var x = S.plan.tables[id]; if (x.role === 'ordonnances') lierTable(S.plan, x.table); }); }
      };
    });
    return card;
  }

  // Étape 4 — vérification
  function etape4(bd, ft) {
    if (!S.res) S.res = construire(S.plan, S.opts, S.source);
    var r = S.res, st = r.stats, nP = r.patients.length, nC = r.patients.reduce(function (a, p) { return a + p.consults.length; }, 0);
    var k = function (v, l, w) { return '<div class="mig-kpi' + (w ? ' w' : '') + '"><b>' + fmtN(v) + '</b><span>' + l + '</span></div>'; };
    var html = '<div class="mig-kpis">' + k(nP, 'patients à créer') + k(nC, 'consultations') + (st.ordoLignes ? k(st.ordoLignes, 'lignes d\'ordonnance rattachées') : '') + (st.antecLignes ? k(st.antecLignes, 'antécédents / allergies') : '') + (st.autres ? k(st.autres, 'autres documents liés') : '')
      + (st.doublons ? k(st.doublons, 'déjà présents dans Cabinet (non repris)', 1) : '') + (st.consultDoublon ? k(st.consultDoublon, 'consultations de ces patients déjà présents (non reprises)', 1) : '') + (st.sansNom ? k(st.sansNom, 'fiches sans nom (non reprises)', 1) : '')
      + (st.consultSansPatient ? k(st.consultSansPatient, 'consultations sans patient retrouvé', 1) : '') + (st.ordoSansLien ? k(st.ordoSansLien, 'lignes d\'ordonnance sans lien', 1) : '')
      + (st.consultSansDate ? k(st.consultSansDate, 'consultations sans date', 1) : '') + (st.dobInvalides ? k(st.dobInvalides, 'dates de naissance illisibles (laissées vides)', 1) : '') + '</div>';
    if (r.cabinet && S.opts.doublons === 'ignorer' && st.doublons) html += '<div class="mig-help" style="margin:0 0 12px">Les patients déjà présents (même nom et même date de naissance ou téléphone) ne sont pas repris.</div>';
    html += '<div class="mig-t" style="margin:4px 0 10px">Aperçu des ' + Math.min(40, nP) + ' premières fiches telles qu\'elles apparaîtront dans Cabinet</div>';
    bd.innerHTML = html;
    r.patients.slice(0, 40).forEach(function (p) {
      var x = p.payload, d = h('details', { class: 'mig-pat' });
      var sx = x.sex === 'F' ? 'Femme' : x.sex === 'M' ? 'Homme' : '<span class="mig-badge w">sexe ?</span>';
      d.innerHTML = '<summary><b dir="auto">' + esc(x.name) + '</b><span class="mig-s">' + (x.dob ? isoToFr(x.dob) + ' · ' : '') + (x.age ? x.age + ' ans · ' : '') + sx + ' · ' + esc(x.phone) + '</span><span class="mig-badge">' + p.consults.length + ' consultation(s)</span></summary>'
        + ['antec:Antécédents', 'allergies:Allergies', 'fdr:Facteurs de risque', 'traitement_chronique:Traitement chronique', 'cnam_carnet:Carnet CNAM', 'notes:Notes'].map(function (f) { var a = f.split(':'); return x[a[0]] ? '<pre dir="auto"><b>' + a[1] + ' :</b> ' + esc(x[a[0]]) + '</pre>' : ''; }).join('')
        + p.consults.slice(-3).reverse().map(function (c) { return '<pre dir="auto" style="border-top:1px dashed #e3eaf1;padding-top:6px"><b>' + esc(c.date || 'sans date') + '</b>' + (c.motif ? ' — ' + esc(c.motif) : '') + (c.diag && c.diag !== '—' ? '\nDiagnostic : ' + esc(c.diag) : '') + (c.ta ? '\nTA ' + esc(c.ta) : '') + (c.poids ? ' · ' + esc(c.poids) + ' kg' : '') + (c.notes ? '\n' + esc(c.notes.slice(0, 400)) : '') + (c.traitement ? '\nTraitement : ' + esc(c.traitement.slice(0, 400)) : '') + '</pre>'; }).join('');
      bd.appendChild(d);
    });
    ft.appendChild(h('button', { class: 'mig-btn', onclick: function () { S.res = null; S.step = S.plan.cabinet ? 1 : 3; rendre(); } }, '← Retour'));
    ft.appendChild(h('button', { class: 'mig-btn', onclick: telecharger, title: 'Fichier JSON lisible par Cabinet (en ligne ou sur ordinateur)' }, '⬇ Télécharger la conversion'));
    ft.appendChild(h('span', { style: 'flex:1' }));
    var go = h('button', { class: 'mig-btn pri' }, 'Importer ' + fmtN(nP) + ' patients dans Cabinet');
    if (!nP) go.disabled = true;
    go.onclick = function () {
      if (!window.confirm('Créer ' + fmtN(nP) + ' dossiers patients et ' + fmtN(nC) + ' consultations dans Cabinet ?\n\nL\'import pourra être annulé ensuite (Importer › Imports précédents).')) return;
      S.step = 5; rendre();
    };
    ft.appendChild(go);
  }
  function telecharger() {
    var r = S.res, pts = [], cons = [], id = 1, cid = 1;
    r.patients.forEach(function (p) { var pid = id++; var o = { id: pid }; for (var k in p.payload) o[k] = p.payload[k]; pts.push(o); p.consults.forEach(function (c) { var x = { id: cid++, patient_id: pid }; for (var k2 in c) if (k2 !== '_oldId') x[k2] = c[k2]; cons.push(x); }); });
    var blob = new Blob([JSON.stringify({ format: 'cabinet-export', version: 'migration-' + VERSION, date: new Date().toISOString(), source: S.source, tables: { patients: pts, consultations: cons } }, null, 1)], { type: 'application/json' });
    var a = h('a', { href: URL.createObjectURL(blob), download: 'conversion-' + norm(S.source || 'import') + '-' + new Date().toISOString().slice(0, 10) + '.json' });
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }

  // Étape 5 — import
  function etape5(bd, ft) {
    bd.innerHTML = '<div class="mig-t" id="mig-ph">Import en cours…</div><div class="mig-bar"><i id="mig-bar"></i></div><div class="mig-s" id="mig-pc"></div><div class="mig-log" id="mig-log" style="margin-top:14px"></div>';
    var stopB = h('button', { class: 'mig-btn dan' }, 'Interrompre'); stopB.onclick = function () { S.stop = true; stopB.disabled = true; stopB.textContent = 'Arrêt après le lot en cours…'; };
    ft.appendChild(stopB);
    var log = function (m) { var l = $('#mig-log'); if (l) { l.textContent += m + '\n'; l.scrollTop = l.scrollHeight; } };
    S.busy = true; S.stop = false;
    var t0 = Date.now();
    importer(S.res, S.source, {
      journal: log, stop: function () { return S.stop; },
      progres: function (lbl, a, z) { var b = $('#mig-bar'), p = $('#mig-pc'); if (b) b.style.width = (z ? a / z * 100 : 100) + '%'; if (p) p.textContent = lbl + ' : ' + fmtN(a) + ' / ' + fmtN(z); }
    }).then(async function (man) {
      S.busy = false;
      log('Terminé en ' + Math.round((Date.now() - t0) / 1000) + ' s : ' + fmtN(man.patients.length) + ' patients, ' + fmtN(man.consultations.length) + ' consultations.');
      var ph = $('#mig-ph'); if (ph) ph.textContent = 'Rechargement des dossiers…';
      await rafraichirCabinet();
      if (ph) ph.innerHTML = '✅ Import terminé — ' + fmtN(man.patients.length) + ' patients et ' + fmtN(man.consultations.length) + ' consultations ajoutés';
      toast('Import terminé : ' + fmtN(man.patients.length) + ' patients');
      ft.innerHTML = '';
      var und = h('button', { class: 'mig-btn dan' }, 'Annuler cet import');
      und.onclick = async function () { if (!window.confirm('Supprimer les dossiers qui viennent d\'être importés ?')) return; und.disabled = true; try { await annulerImport(man.id, function (t, a, z) { und.textContent = t + ' ' + a + '/' + z; }); toast('Import annulé'); fermer(); } catch (e) { window.alert(e.message); und.disabled = false; } };
      ft.appendChild(und); ft.appendChild(h('span', { style: 'flex:1' }));
      ft.appendChild(h('button', { class: 'mig-btn pri', onclick: function () { fermer(); try { if (typeof window.showPage === 'function') window.showPage('patients', document.getElementById('navBtnPatients')); } catch (e) { /* rien */ } } }, 'Voir les patients'));
    }).catch(async function (e) {
      S.busy = false;
      var ro = /lecture seule|read.?only|licence|403|permission|denied|RLS|policy/i.test(e.message);
      log('❌ ' + e.message);
      var ph = $('#mig-ph'); if (ph) ph.innerHTML = '<span style="color:#c0392b">Import arrêté</span>' + (ro ? ' — la base refuse l\'écriture (licence en lecture seule ou droits insuffisants).' : '');
      await rafraichirCabinet();
      ft.innerHTML = '';
      ft.appendChild(h('span', { class: 'mig-s' }, 'Ce qui a déjà été importé peut être retiré depuis « Imports précédents ».'));
      ft.appendChild(h('span', { style: 'flex:1' }));
      ft.appendChild(h('button', { class: 'mig-btn', onclick: function () { S.step = 1; rendre(); } }, 'Revenir au début'));
    });
  }

  /* ───────────────────────── 16. Bouton dans la barre latérale ───────────────────────── */
  function installerBouton() {
    if (document.getElementById('navBtnMigration')) return;
    var nav = document.querySelector('.sidebar .nav'); if (!nav) return;
    var it = h('div', { class: 'nav-item mig-nav', id: 'navBtnMigration', title: 'Reprendre les dossiers d\'un autre logiciel (MEDWIN…)' },
      '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7,10 12,15 17,10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>Importer des dossiers');
    it.onclick = function () { ouvrir(); if (typeof window.closeSidebar === 'function') try { window.closeSidebar(); } catch (e) { /* rien */ } };
    nav.appendChild(it);
    if (!document.getElementById('mig-css-nav')) { var st = h('style', { id: 'mig-css-nav' }); st.textContent = 'body.secretaire .mig-nav{display:none!important}'; document.head.appendChild(st); }
    if (window.__CABINET_ROLE__ === 'secretaire') it.style.display = 'none';
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', installerBouton); else installerBouton();

  window.CabMigration = {
    version: VERSION, ouvrir: ouvrir,
    // Exposés pour les tests automatiques
    _interne: { lireFichiers: lireFichiers, analyser: analyser, construire: construire, importer: importer, annulerImport: annulerImport, parseDate: parseDate, parseSex: parseSex, phones: phones, guessEncoding: guessEncoding, rtfToText: rtfToText, loadManifests: loadManifests }
  };
})();
