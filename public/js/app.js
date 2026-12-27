/* =====================================================================
   PRIVATE FAMILY - JavaScript.html
   SPA murni (aman di dalam iframe): tidak ada pindah URL, semua halaman
   dirender di sisi klien. Backend dipanggil lewat satu pintu: api(action, token, payload).
   ===================================================================== */
(function () {
'use strict';

/* ---------- util dasar ---------- */
const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ESC[c]);
/** Teks berformat sederhana: **tebal**, *miring*, baris baru. Aman (di-escape dulu). */
const rich = v => esc(v).replace(/\*\*([^*\n]+?)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*\n]+?)\*(?!\*)/g, '$1<i>$2</i>').replace(/\r?\n/g, '<br>');
const num = v => { const n = Number(v); return isNaN(n) ? 0 : n; };
const rp = n => 'Rp ' + new Intl.NumberFormat('id-ID').format(num(n));
const BLN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const BLN_S = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const pad2 = n => (n < 10 ? '0' : '') + n;

function monthLabel(ym) {
  const m = /^(\d{4})-(\d{2})/.exec(ym || '');
  return m ? BLN[+m[2] - 1] + ' ' + m[1] : (ym || '-');
}
function toDate(s) {
  if (!s) return null;
  const t = String(s);
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(t) ? t + 'T00:00:00' : t);
  return isNaN(d) ? null : d;
}
function fmtDate(s) {
  const d = toDate(s);
  return d ? d.getDate() + ' ' + BLN_S[d.getMonth()] + ' ' + d.getFullYear() : (s ? String(s) : '-');
}
function fmtDateLong(s) {
  const d = toDate(s);
  return d ? HARI[d.getDay()] + ', ' + d.getDate() + ' ' + BLN[d.getMonth()] + ' ' + d.getFullYear() : '-';
}
function fmtDateTime(s) {
  const d = toDate(s);
  return d ? fmtDate(s) + ', ' + pad2(d.getHours()) + '.' + pad2(d.getMinutes()) : '-';
}
function todayStr() { const d = new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
function initials(n) { return String(n || '?').trim().split(/\s+/).slice(0, 2).map(w => w.charAt(0).toUpperCase()).join('') || '?'; }
function debounce(fn, ms) { let t; return function () { const a = arguments, c = this; clearTimeout(t); t = setTimeout(() => fn.apply(c, a), ms); }; }
function waNumber(n) {
  let d = String(n || '').replace(/\D/g, '');
  if (!d) return '';
  if (d.charAt(0) === '0') d = '62' + d.slice(1);
  else if (d.charAt(0) === '8') d = '62' + d;
  return d;
}
function waLink(n, msg) {
  const d = waNumber(n);
  return d ? 'https://wa.me/' + d + (msg ? '?text=' + encodeURIComponent(msg) : '') : '';
}
function copyText(t) {
  const done = () => toast('Disalin ke papan klip.', 'success');
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(t).then(done, fallback);
  } else fallback();
  function fallback() {
    const a = document.createElement('textarea');
    a.value = t; a.style.position = 'fixed'; a.style.opacity = '0';
    document.body.appendChild(a); a.select();
    try { document.execCommand('copy'); done(); } catch (e) { toast('Gagal menyalin.', 'error'); }
    a.remove();
  }
}

/* penyimpanan lokal (aman bila diblokir) */
const tok = {
  get() { let v = null; try { v = localStorage.getItem('pf_token') || sessionStorage.getItem('pf_token'); } catch (e) { /* abaikan */ } return v || ''; },
  set(v, keep) { this.clear(); try { (keep ? localStorage : sessionStorage).setItem('pf_token', v); } catch (e) { /* abaikan */ } },
  clear() { try { localStorage.removeItem('pf_token'); sessionStorage.removeItem('pf_token'); } catch (e) { /* abaikan */ } },
  /* token diperbarui server (sesi bergulir): tulis ke tempat yang sama dengan sebelumnya */
  renew(v) { try { if (localStorage.getItem('pf_token')) localStorage.setItem('pf_token', v); else sessionStorage.setItem('pf_token', v); } catch (e) { /* abaikan */ } }
};
const ls = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* abaikan */ } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { /* abaikan */ } },
  getJ(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
  setJ(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* abaikan */ } }
};

/* ---------- state ---------- */
const S = {
  token: tok.get(),
  user: null,
  route: 'home',
  params: {},
  rid: 0,
  pub: ls.getJ('pf_pub'),
  result: null,
  f: { q: '', j: 'all', mp: '', sort: 'free', ak: '', tab: 'ujian', n: 9 },
  st: { tab: 'overview' },
  pending: 0,
  adminOpen: false
};
const cache = {};
try { const _p = JSON.parse(localStorage.getItem('pf_pub') || 'null'); if (_p) cache.pub = { data: _p }; } catch (e) { /* abaikan */ }
let pending = 0;
let CF = null;

/* ---------- komponen kecil ---------- */
const chip = (t, k) => '<span class="chip chip-' + (k || 'gray') + '">' + esc(t) + '</span>';
const STAT = {
  hadir: ['Hadir', 'green'], izin: ['Izin', 'blue'], sakit: ['Sakit', 'amber'], alfa: ['Alfa', 'red'],
  lunas: ['Lunas', 'green'], belum: ['Belum Bayar', 'red'],
  menunggu: ['Menunggu', 'amber'], disetujui: ['Disetujui', 'green'], ditolak: ['Ditolak', 'red'],
  aktif: ['Aktif', 'green'], draft: ['Draft', 'gray'], nonaktif: ['Nonaktif', 'gray'],
  tersedia: ['Tersedia', 'green'], terpakai: ['Terpakai', 'gray'],
  les: ['Siswa Les', 'blue'], trial: ['Free Trial', 'green'], berbayar: ['Berbayar', 'amber']
};
const sChip = s => { const m = STAT[s]; return m ? chip(m[0], m[1]) : chip(s || '-', 'gray'); };
const ico = (n, c) => '<span class="ms' + (c ? ' ' + c : '') + '" aria-hidden="true">' + n + '</span>';
const tile = (icon, color) => '<span class="tile ' + (color || 'blue') + '">' + ico(icon) + '</span>';
const skel = (n, h) => Array.from({ length: n || 3 }).map(() => '<div class="sk" style="height:' + (h || 64) + 'px;margin-bottom:12px"></div>').join('');
const empty = (icon, title, text, btn) => '<div class="empty">' + tile(icon, 'blue') + '<b style="color:var(--text);font-size:16px">' + esc(title) + '</b><span class="sm">' + esc(text || '') + '</span>' + (btn || '') + '</div>';
const errBox = (msg, act) => '<div class="wrap"><div class="glass pad mt-l">' + empty('cloud_off', 'Gagal memuat data', msg, act ? '<button class="btn btn-pri s" data-act="' + act + '">Coba lagi</button>' : '') + '</div></div>';
const KELAS_SISWA = { SD: [1, 2, 3, 4, 5, 6], SMP: [7, 8, 9], SMA: [10, 11, 12], SMK: [10, 11, 12] };
const PROGRAM_SMA = ['IPA', 'IPS', 'Bahasa'];
/** Tingkat ujian TKA: 4-6 SD, 7-9 SMP, 10-12 SMA, 10-12 SMK */
const TINGKAT = [['SD', 4], ['SD', 5], ['SD', 6], ['SMP', 7], ['SMP', 8], ['SMP', 9], ['SMA', 10], ['SMK', 10], ['SMA', 11], ['SMK', 11], ['SMA', 12], ['SMK', 12]];
const stars = n => '<span class="stars" aria-label="' + n + ' dari 5 bintang">' + [1, 2, 3, 4, 5].map(i => '<i class="' + (i <= n ? 'on' : '') + '">&#9733;</i>').join('') + '</span>';
/** Mata pelajaran ujian: isian admin (kolom mapel), atau dibaca dari judulnya supaya ujian lama langsung bisa disaring. */
const MAPEL = [['Matematika', /matematika|\bmtk\b|numerasi/i], ['Bahasa Indonesia', /bahasa indonesia|\bb\.? ?indo(nesia)?\b|\bbindo\b/i], ['Bahasa Inggris', /bahasa inggris|\bb\.? ?ing(gris)?\b|\benglish\b/i], ['Fisika', /fisika/i], ['Kimia', /kimia/i], ['Biologi', /biologi/i], ['Ekonomi', /ekonomi/i], ['Geografi', /geografi/i], ['Sosiologi', /sosiologi/i], ['Sejarah', /sejarah/i], ['PPKn', /ppkn|\bpkn\b|pancasila/i], ['Pendidikan Agama', /\bagama\b|\bpai\b/i], ['Informatika', /informatika|\btik\b/i], ['TWK', /\btwk\b|wawasan kebangsaan/i], ['TIU', /\btiu\b|intel[ie]gensia umum/i], ['TKP', /\btkp\b|karakteristik pribadi/i], ['IPA', /\bipa\b|pengetahuan alam/i], ['IPS', /\bips\b|pengetahuan sosial/i]];
const mapelJudul = t => (MAPEL.find(m => m[1].test(String(t || ''))) || [''])[0];
const mapelOf = e => String(e.mapel || '').trim() || mapelJudul(e.judul);
/** Rapikan ketikan admin: "mtk" menjadi "Matematika", dan huruf besar kecil mengikuti nama yang sudah dipakai. */
function mapelRapi(v) {
  v = String(v || '').trim().replace(/\s+/g, ' '); if (!v) return '';
  const ada = MAPEL.map(m => m[0]).concat(((cache.xlist && cache.xlist.data) || []).map(mapelOf)).find(x => x && x.toLowerCase() === v.toLowerCase());
  return ada || (MAPEL.find(m => { const k = v.match(m[1]); return k && k[0].length === v.length; }) || [v])[0];
}
const levelLabel = e => (e.kelas ? 'Kelas ' + e.kelas + ' ' : '') + e.jenjang + (e.program ? ' ' + e.program : '');
const JENJANG_LABEL = { SD: 'SD (Kelas 1-6)', SMP: 'SMP (Kelas 7-9)', SMA: 'SMA (Kelas 10-12)', SMK: 'SMK (Kelas 10-12)' };

/* ---------- format teks soal: rumus LaTeX + gambar (URL) ---------- */
function isImgUrl(u) {
  return /^https?:\/\/\S+$/i.test(u) && (/\.(png|jpe?g|gif|webp|svg)(\?\S*)?$/i.test(u) || /drive\.google\.com\/(thumbnail|uc)|googleusercontent\.com/i.test(u));
}
/** Satu baris/sel -> HTML aman: URL gambar murni menjadi <img>. */
const PENDING = {}; /* gambar yang sudah dipilih tetapi belum diunggah ke Drive (hanya di memori) */
function imgSrc(u) { const m = /^\[\[img:(\w+)\]\]$/.exec(String(u || '').trim()); return m ? (PENDING[m[1]] ? PENDING[m[1]].data : '') : u; }
document.addEventListener('error', ev => {
  const im = ev.target;
  if (!im || im.tagName !== 'IMG' || !im.classList.contains('qtry')) return;
  const u = im.getAttribute('data-u') || im.src, a = document.createElement('a');
  a.href = u; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.className = 'qlink'; a.textContent = u;
  im.replaceWith(a);
}, true);
function fmtLine(line) {
  const t = line.trim();
  const pm = /^\[\[img:(\w+)\]\]$/.exec(t);
  if (pm) return PENDING[pm[1]] ? '<img class="qimg" src="' + esc(PENDING[pm[1]].data) + '" alt="gambar soal (belum disimpan)">' : '<span class="muted">[gambar belum tersedia]</span>';
  if (isImgUrl(t)) return '<img class="qimg" loading="lazy" src="' + esc(t) + '" alt="gambar soal">';
  /* tautan polos tanpa ekstensi (mis. layanan hosting gambar): coba tampilkan sebagai gambar, bila gagal jadi tautan biasa */
  if (/^https?:\/\/[^\s<>"']+$/i.test(t)) return '<img class="qimg qtry" loading="lazy" src="' + esc(t) + '" alt="gambar" data-u="' + esc(t) + '">';
  return esc(line);
}
/** Pecah baris tabel pada tanda | (abaikan | di dalam $...$ atau yang diberi \| ). */
function splitRow(line) {
  let t = line.trim();
  if (t.charAt(0) === '|') t = t.slice(1);
  if (t.charAt(t.length - 1) === '|' && t.charAt(t.length - 2) !== '\\') t = t.slice(0, -1);
  const cells = []; let cur = '', m = false;
  for (let i = 0; i < t.length; i++) {
    const c = t.charAt(i);
    if (c === '\\' && t.charAt(i + 1) === '|') { cur += '|'; i++; continue; }
    if (c === '\\' && t.charAt(i + 1) === '$') { cur += '\\$'; i++; continue; }
    if (c === '$') m = !m;
    if (c === '|' && !m) { cells.push(cur.trim()); cur = ''; } else cur += c;
  }
  cells.push(cur.trim());
  return cells;
}
function tableHtml(rows) {
  const isSep = r => r.length && r.every(c => /^:?-{2,}:?$/.test(c));
  let head = null, body = rows, al = [];
  if (rows.length > 1 && isSep(rows[1])) {
    head = rows[0]; body = rows.slice(2);
    al = rows[1].map(c => (c.charAt(0) === ':' && c.slice(-1) === ':') ? 'center' : (c.slice(-1) === ':' ? 'right' : ''));
  }
  const td = (tag, r) => '<tr>' + r.map((c, i) => '<' + tag + (al[i] ? ' style="text-align:' + al[i] + '"' : '') + '>' + fmtLine(c) + '</' + tag + '>').join('') + '</tr>';
  return '<div class="tbl-q"><table>' + (head ? '<thead>' + td('th', head) + '</thead>' : '') + '<tbody>' + body.map(r => td('td', r)).join('') + '</tbody></table></div>';
}
/** Teks soal -> HTML aman: rumus LaTeX (boleh lintas baris), gambar (URL), dan tabel (| a | b |). */
function fmt(text) {
  let src = String(text == null ? '' : text).replace(/\r\n?/g, '\n');
  /* rumus yang ditulis lintas baris dijadikan satu baris agar tidak disisipi <br> */
  src = src.replace(/\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$(?!\$)[^$]{1,800}?\$/g, m => m.replace(/\s*\n\s*/g, ' '));
  const out = []; let buf = [], tbl = [];
  const flushT = () => { if (buf.length) { out.push(buf.join('<br>')); buf = []; } };
  const flushTbl = () => { if (tbl.length) { flushT(); out.push(tableHtml(tbl)); tbl = []; } };
  src.split('\n').forEach(line => {
    if (/^\s*\|.*\|\s*$/.test(line) && line.trim().length > 2) { tbl.push(splitRow(line)); return; }
    flushTbl(); buf.push(fmtLine(line));
  });
  flushTbl(); flushT();
  return out.join('');
}
/** Rumus tampilan ($$...$$) yang lebih lebar dari layar (mis. di HP) diperkecil agar muat, tidak terpotong. */
function fitMath(root) {
  (root || document).querySelectorAll('.katex-display').forEach(d => {
    const k = d.firstElementChild; if (!k) return;
    k.style.fontSize = '';
    const w = d.clientWidth, sw = k.scrollWidth;
    if (w > 0 && sw > w) k.style.fontSize = Math.max(0.5, Math.floor((w / sw) * 100) / 100) + 'em';
  });
  /* rumus sebaris yang satu bagiannya lebih lebar dari kotaknya, dan tabel lebar: bisa digeser, tidak terpotong */
  (root || document).querySelectorAll('.katex').forEach(k => {
    if (k.closest('.katex-display')) return;
    k.classList.remove('geser');
    const p = k.closest('.t,.q-text,.sol,.imp-o,td,.bk-tx,.wc-card-b') || k.parentElement, w = p.clientWidth;
    if (w > 0 && Array.from(k.querySelectorAll('.base')).some(b => b.offsetWidth > w)) k.classList.add('geser');
  });
  (root || document).querySelectorAll('.tbl-q').forEach(t => { t.classList.remove('geser'); if (t.clientWidth > 0 && t.scrollWidth > t.clientWidth + 2) t.classList.add('geser'); });
}
let fitMathT = 0;
window.addEventListener('resize', () => { clearTimeout(fitMathT); fitMathT = setTimeout(() => fitMath(document), 200); });
/** Render rumus KaTeX di dalam elemen (menunggu pustaka bila belum termuat). */
function math(root) {
  const el = root || document.body;
  const go = () => {
    try {
      window.renderMathInElement(el, {
        delimiters: [
          { left: '$$', right: '$$', display: true }, { left: '\\[', right: '\\]', display: true },
          { left: '\\(', right: '\\)', display: false }, { left: '$', right: '$', display: false }
        ], ignoredClasses: ['nomath'], throwOnError: false
      });
    } catch (e) { /* abaikan */ }
    fitMath(el);
  };
  if (window.renderMathInElement) { go(); return; }
  let n = 0;
  const t = setInterval(() => { if (window.renderMathInElement) { clearInterval(t); go(); } else if (++n > 80) clearInterval(t); }, 250);
}

/* ---------- toast + loading ---------- */
function toast(msg, type) {
  const box = $('#toasts'); if (!box) return;
  const t = document.createElement('div');
  t.className = 'toast ' + (type || 'info');
  t.setAttribute('role', 'status');
  t.innerHTML = ico({ success: 'check_circle', error: 'error', warn: 'warning', info: 'info' }[type || 'info']) + '<span>' + esc(msg) + '</span>';
  box.appendChild(t);
  setTimeout(() => { t.style.transition = 'opacity .3s'; t.style.opacity = '0'; setTimeout(() => t.remove(), 320); }, type === 'error' ? 5200 : 3200);
}
function busy(d) { pending = Math.max(0, pending + d); const b = $('#loadbar'); if (b) b.classList.toggle('on', pending > 0); }

/* ---------- API (satu pintu, REST ke Google Apps Script) ---------- */
const CFG = window.CONFIG || {};
/* aksi baca: digabung dalam satu 'batch' per tik & diulang otomatis bila jaringan putus */
const READ = { publicData: 1, me: 1, studentDash: 1, adminDash: 1, studentList: 1, attendanceGet: 1, attendanceRecap: 1, billingList: 1, testiList: 1, voucherList: 1, examList: 1, paketList: 1, questionList: 1, bankList: 1, examPreview: 1, resultsList: 1, paymentsList: 1, codesList: 1, contentList: 1, configGet: 1, adminBootstrap: 1 };
const sleep = ms => new Promise(r => setTimeout(r, ms));
function gasOk() { return !!CFG.GAS_URL && CFG.GAS_URL.indexOf('ISI_') < 0; }

/** Satu POST text/plain (tanpa preflight CORS). Ulang otomatis: aksi baca saat jaringan putus, dan BUSY (tulis belum terjadi). */
function post(body, retryNet, n) {
  n = n || 0;
  if (!gasOk()) return Promise.reject(new Error('Alamat server belum diisi. Buka js/config.js dan isi GAS_URL.'));
  const ctrl = window.AbortController ? new AbortController() : null;
  const t = setTimeout(() => { if (ctrl) ctrl.abort(); }, 45000);
  return fetch(CFG.GAS_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body), redirect: 'follow', signal: ctrl ? ctrl.signal : undefined })
    .then(r => { clearTimeout(t); if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
    .then(txt => { try { return JSON.parse(txt); } catch (e) { throw new Error('Respons server tidak valid. Periksa URL /exec dan pengaturan akses "Siapa saja".'); } })
    .then(res => {
      if (res && res.code === 'BUSY' && n < 2) return sleep(700 * (n + 1)).then(() => post(body, retryNet, n + 1));
      return res;
    }, err => {
      clearTimeout(t);
      if (retryNet && n < 2) return sleep(600 * (n + 1)).then(() => post(body, retryNet, n + 1));
      throw new Error(err && err.name === 'AbortError' ? 'Server tidak merespons. Coba lagi.' : 'Tidak dapat terhubung ke server. Periksa koneksi internet.');
    });
}
let _bq = null;
/** Antrean baca: semua aksi baca pada tik yang sama dikirim sebagai satu 'batch' (maks. 10). */
function sendRead(action, payload, token) {
  return new Promise((ok, no) => {
    if (!_bq) { _bq = []; setTimeout(flushReads, 0); }
    _bq.push({ action, payload, token, ok, no });
  });
}
function flushReads() {
  const q = _bq; _bq = null; if (!q) return;
  const groups = {};
  q.forEach(j => { (groups[j.token] = groups[j.token] || []).push(j); });
  Object.keys(groups).forEach(tk => {
    const list = groups[tk];
    while (list.length) {
      const pk = list.splice(0, 10);
      if (pk.length === 1) { const j = pk[0]; post({ action: j.action, token: tk, payload: j.payload }, true).then(j.ok, j.no); continue; }
      post({ action: 'batch', token: tk, payload: { calls: pk.map(j => ({ action: j.action, payload: j.payload })) } }, true).then(res => {
        if (!res || !res.success) { pk.forEach(j => j.ok(res || { success: false, message: 'Terjadi kesalahan.' })); return; }
        pk.forEach((j, i) => j.ok(Object.assign({ tokenBaru: i === 0 ? res.tokenBaru : undefined }, res.data[i])));
      }, err => pk.forEach(j => j.no(err)));
    }
  });
}
function api(action, payload, o) {
  o = o || {};
  if (!o.silent) busy(1);
  const done = () => { if (!o.silent) busy(-1); };
  const token = o.anon ? '' : (S.token || '');
  const req = READ[action] ? sendRead(action, payload || {}, token) : post({ action, token, payload: payload || {} }, false);
  return req.then(res => {
    done();
    if (res && res.tokenBaru && !o.anon) { S.token = res.tokenBaru; tok.renew(res.tokenBaru); }
    if (res && res.ms != null) { S.ms = res.ms; }
    if (res && res.success) { if (!READ[action]) Object.keys(cache).forEach(k => { cache[k].t = 0; }); /* setelah tulis: semua data wajib disegarkan */ return res.data; }
    if (res && res.code === 'AUTH' && !o.anon) { authLost(); throw new Error(res.message || 'Sesi berakhir.'); }
    throw new Error((res && res.message) || 'Terjadi kesalahan.');
  }, err => { done(); throw err; });
}
/** Bangunkan mesin Apps Script selagi halaman tampil (maks. sekali per 4 menit). */
function warmServer() {
  try {
    if (!gasOk()) return;
    const t = +sessionStorage.getItem('pf_warm') || 0; if (Date.now() - t < 240000) return;
    sessionStorage.setItem('pf_warm', Date.now()); fetch(CFG.GAS_URL + '?w=1', { mode: 'no-cors' }).catch(() => { });
  } catch (e) { /* abaikan */ }
}

/* ---------- cache tahan F5: sessionStorage per tab (hilang saat tab ditutup) ---------- */
const PERSIST_MAX = 1500000;
function persistCache() {
  try {
    if (!S.user) return;
    const o = {}; let size = 0;
    Object.keys(cache).forEach(k => { const s = JSON.stringify(cache[k]); if (s.length < 200000 && size + s.length < PERSIST_MAX) { o[k] = cache[k]; size += s.length; } });
    sessionStorage.setItem('pf_swr', JSON.stringify({ u: S.user.id, c: o }));
  } catch (e) { /* abaikan */ }
}
const persistCacheD = debounce(persistCache, 1200);
window.addEventListener('pagehide', persistCache);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') persistCache(); });
function restoreCache(uid) {
  try {
    const raw = JSON.parse(sessionStorage.getItem('pf_swr') || 'null');
    if (raw && raw.u === uid) Object.keys(raw.c).forEach(k => { if (!cache[k]) cache[k] = raw.c[k]; });
  } catch (e) { /* abaikan */ }
}
function persistClear() { try { sessionStorage.removeItem('pf_swr'); sessionStorage.removeItem('pf_me'); } catch (e) { /* abaikan */ } }
/** Jalankan aksi dari tombol: nonaktifkan tombol, tampilkan spinner, tampilkan error sebagai toast. */
async function run(btn, fn) {
  if (btn) { if (btn.disabled) return; btn.disabled = true; btn.classList.add('loading'); }
  try { return await fn(); }
  catch (e) { toast(e.message || 'Terjadi kesalahan.', 'error'); }
  finally { if (btn) { btn.disabled = false; btn.classList.remove('loading'); } }
}
/** Stale-while-revalidate: tampilkan cache dulu (0 ms), lalu segarkan di latar belakang. */
function swr(key, action, payload, cb) {
  const rid = S.rid, hit = cache[key];
  if (hit) cb(hit.data, true);
  if (hit && hit.t && Date.now() - hit.t < 10000) return Promise.resolve(hit.data); /* data masih segar: tidak perlu ke server */
  return api(action, payload, { silent: !!hit }).then(d => {
    const changed = !hit || JSON.stringify(hit.data) !== JSON.stringify(d);
    cache[key] = { data: d, t: Date.now() };
    if (key === 'pub') ls.setJ('pf_pub', d); else persistCacheD();
    if (changed && rid === S.rid) cb(d, false);
    return d;
  });
}
const bust = prefix => Object.keys(cache).forEach(k => { if (k.indexOf(prefix) === 0) delete cache[k]; });

/* ---------- modal ---------- */
function openModal(o) {
  const m = $('#modal');
  m.innerHTML = '<div class="modal-back" data-act="modal-back"><div class="modal glass' + (o.wide ? ' wide' : '') + '" role="dialog" aria-modal="true" aria-label="' + esc(o.title) + '">' +
    '<div class="m-head"><h3>' + esc(o.title) + '</h3><button class="icon-btn" data-act="modal-close" aria-label="Tutup">' + ico('close') + '</button></div>' +
    '<div class="m-body">' + o.body + '</div>' + (o.foot ? '<div class="m-foot">' + o.foot + '</div>' : '') + '</div></div>';
  $$('input,textarea', m).forEach(i => { if (['password', 'hidden', 'file', 'checkbox', 'radio'].indexOf(i.type) < 0 && !i.dataset.keep) { i.setAttribute('autocomplete', 'off'); i.name = 'f' + Math.random().toString(36).slice(2, 8); } });
  m.classList.add('open'); document.body.classList.add('noscroll');
  math(m);
  if (o.onOpen) o.onOpen(m);
  const f = $('.m-body input:not([type=hidden]):not([type=file]),.m-body select,.m-body textarea', m);
  if (f && !o.noFocus) setTimeout(() => { try { f.focus(); } catch (e) { /* abaikan */ } }, 60);
}
function closeModal() {
  const m = $('#modal');
  m.classList.remove('open'); m.innerHTML = '';
  document.body.classList.remove('noscroll');
  if (CF) { const f = CF; CF = null; f(false); }
}
function confirmBox(msg, label, danger, title) {
  return new Promise(res => {
    openModal({
      title: title || 'Konfirmasi', noFocus: true, body: '<p>' + msg + '</p>',
      foot: '<button class="btn btn-ghost" data-act="cf-no">Batal</button><button class="btn ' + (danger ? 'btn-danger' : 'btn-pri') + '" data-act="cf-yes">' + esc(label || 'Ya, lanjutkan') + '</button>'
    });
    CF = res;
  });
}
const val = id => { const e = document.getElementById(id); return e ? e.value : ''; };
function mark(id, bad) { const e = document.getElementById(id); if (e) e.classList.toggle('err', !!bad); return !bad; }
function need(id, min) { const v = val(id).trim(); return mark(id, v.length < (min || 1)); }

/* ---------- tema ---------- */
function applyTheme(t) { document.documentElement.setAttribute('data-theme', t); ls.set('pf_theme', t); }
function toggleTheme() { applyTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark'); refreshThemeIcons(); }
function refreshThemeIcons() { const d = document.documentElement.getAttribute('data-theme') === 'dark'; $$('[data-act="theme"] .ms').forEach(e => { e.textContent = d ? 'light_mode' : 'dark_mode'; }); }

/* =====================================================================
   SITUS PUBLIK: navigasi, footer, beranda, katalog ujian, beli akses, login
   ===================================================================== */
/* Slideshow poster beranda: ganti otomatis tiap POSTER_DETIK (2-10 detik, diatur admin), bisa dijeda/dilanjutkan. */
const CAR = { paused: false, t: Date.now() };
const carSec = () => Math.min(10, Math.max(2, parseInt(cfgv('POSTER_DETIK'), 10) || 5));
function carIdx(c) { return Math.round(c.scrollLeft / Math.max(1, c.clientWidth + 12)); }
function carGo(i) {
  const c = document.getElementById('car'); if (!c) return;
  const n = c.children.length; if (n < 2) return;
  i = (i + n) % n; CAR.t = Date.now();
  c.scrollTo({ left: c.children[i].offsetLeft - c.offsetLeft, behavior: 'smooth' });
}
function carDots() {
  const c = document.getElementById('car'), d = document.getElementById('car-dots'); if (!c || !d) return;
  const i = carIdx(c); [...d.children].forEach((b, j) => b.classList.toggle('on', j === i));
}
function carPaint() {
  const b = document.getElementById('car-pp'); if (!b) return;
  b.innerHTML = ico(CAR.paused ? 'play_arrow' : 'pause', 'sm') + '<span>' + (CAR.paused ? 'Lanjutkan' : 'Jeda') + '</span>';
  b.setAttribute('aria-label', CAR.paused ? 'Lanjutkan slideshow' : 'Jeda slideshow');
}
setInterval(() => {
  const c = document.getElementById('car');
  if (!c || CAR.paused || document.hidden || c.children.length < 2) { CAR.t = Math.max(CAR.t, Date.now() - carSec() * 1000 + 500); return; }
  if (Date.now() - CAR.t >= carSec() * 1000) carGo(carIdx(c) + 1);
}, 250);
document.addEventListener('scroll', e => { if (e.target && e.target.id === 'car') carDots(); }, true);
const cfgv = k => (S.pub && S.pub.cfg && S.pub.cfg[k]) || '';
/* Slideshow testimoni: aktif otomatis bila ada 7 testimoni atau lebih. Ganti halaman tiap TESTI_DETIK (2-10 detik), bisa dijeda. */
const TC = { paused: false, t: Date.now() };
const tcSec = () => Math.min(10, Math.max(2, parseInt(cfgv('TESTI_DETIK'), 10) || 5));
const tcPer = () => window.innerWidth >= 900 ? 3 : (window.innerWidth >= 600 ? 2 : 1);
const tcPages = c => Math.max(1, Math.ceil(c.children.length / tcPer()));
const tcStride = c => c.clientWidth + 16;
function tcIdx(c) { const n = tcPages(c); if (c.scrollLeft >= c.scrollWidth - c.clientWidth - 2) return n - 1; return Math.min(n - 1, Math.round(c.scrollLeft / Math.max(1, tcStride(c)))); }
function tcGo(i) {
  const c = document.getElementById('tcar'); if (!c) return;
  const n = tcPages(c); if (n < 2) return;
  i = (i + n) % n; TC.t = Date.now();
  c.scrollTo({ left: i === n - 1 ? c.scrollWidth - c.clientWidth : i * tcStride(c), behavior: 'smooth' });
}
function tcSync() {
  const c = document.getElementById('tcar'), d = document.getElementById('tcar-dots'), k = document.getElementById('tcar-cnt'); if (!c || !d) return;
  const n = tcPages(c), i = tcIdx(c);
  if (d.dataset.n !== String(n)) { d.dataset.n = String(n); d.innerHTML = n <= 12 ? Array.from({ length: n }, (_, j) => '<button type="button" data-act="tcar-go" data-i="' + j + '" aria-label="Halaman ' + (j + 1) + '"></button>').join('') : ''; }
  [...d.children].forEach((b, j) => b.classList.toggle('on', j === i));
  if (k) k.textContent = (i + 1) + ' / ' + n;
}
function tcPaint() {
  const b = document.getElementById('tcar-pp'); if (!b) return;
  b.innerHTML = ico(TC.paused ? 'play_arrow' : 'pause', 'sm') + '<span>' + (TC.paused ? 'Lanjutkan' : 'Jeda') + '</span>';
  b.setAttribute('aria-label', TC.paused ? 'Lanjutkan slideshow' : 'Jeda slideshow');
}
setInterval(() => {
  const c = document.getElementById('tcar'); if (!c) return;
  tcSync();
  const w = document.getElementById('tcar-wrap');
  if (TC.paused || document.hidden || tcPages(c) < 2 || (w && w.matches(':hover'))) { TC.t = Math.max(TC.t, Date.now() - tcSec() * 1000 + 500); return; }
  if (Date.now() - TC.t >= tcSec() * 1000) tcGo(tcIdx(c) + 1);
}, 250);
document.addEventListener('scroll', e => { if (e.target && e.target.id === 'tcar') tcSync(); }, true);
const appName = () => cfgv('APP_NAME') || 'Private Family';
const isDark = () => document.documentElement.getAttribute('data-theme') === 'dark';
const logoTile = () => cfgv('LOGO_URL') ? '<img src="' + esc(cfgv('LOGO_URL')) + '" alt="">' : ico('functions');
const logoHtml = () => '<button class="logo" data-act="nav" data-to="home" aria-label="Ke beranda"><span class="tile' + (cfgv('LOGO_URL') ? ' has-img' : '') + '">' + logoTile() + '</span><span>' + esc(appName()) + '</span></button>';
const NAV = [['home', 'Beranda'], ['programs', 'Program'], ['exams', 'Simulasi Tes'], ['notice', 'Pengumuman'], ['contact', 'Kontak']];
const FEAT_COLORS = ['blue', 'teal', 'amber', 'purple'];

function navHtml() {
  const u = S.user;
  if (S.route === 'dash' && u && u.role === 'siswa') return '<div class="nav-wrap"><div class="nav glass">' + logoHtml() + '<div class="grow"></div><div class="nav-r nav-user"><span class="avatar sm-av">' + esc(initials(u.nama)) + '</span><div class="nu-info"><div class="row gap-s"><b>' + esc(u.nama) + '</b>' + chip('Siswa', 'blue') + '</div><div class="xs muted">' + esc(u.jenjang) + (u.kelas ? ' Kelas ' + esc(u.kelas) : '') + (u.program ? ' ' + esc(u.program) : '') + ' &bull; @' + esc(u.username) + '</div></div><button class="btn btn-sec s" data-act="pw-modal">' + ico('manage_accounts', 'sm') + '<span class="hide-m">Akun</span></button><button class="btn btn-ghost s" style="color:var(--r-tx)" data-act="logout">' + ico('logout', 'sm') + '<span class="hide-m">Keluar</span></button><button class="icon-btn" data-act="theme" aria-label="Ganti tema">' + ico(isDark() ? 'light_mode' : 'dark_mode') + '</button></div></div></div>';
  const active = S.route === 'exams' ? 'exams' : (S.route === 'home' ? 'home' : '');
  const links = NAV.map(l => '<button data-act="nav" data-to="' + l[0] + '" class="' + (active === l[0] ? 'on' : '') + '">' + l[1] + '</button>').join('') + '<button data-act="pb-modal" class="nav-pb">Buka Pembahasan</button>';
  const mlinks = NAV.map(l => '<button data-act="nav" data-to="' + l[0] + '">' + l[1] + '</button>').join('') + '<button data-act="pb-modal">Buka Pembahasan</button>';
  const right = '<button class="icon-btn" data-act="theme" aria-label="Ganti tema">' + ico(isDark() ? 'light_mode' : 'dark_mode') + '</button>' +
    (u ? '<button class="btn btn-pri s" data-act="goto-dash">' + ico('dashboard', 'sm') + '<span class="hide-m">' + (u.role === 'admin' ? 'Panel Admin' : 'Dashboard') + '</span></button>'
      : '<button class="btn btn-pri s nav-login" data-act="goto-login">Masuk <span class="hide-xs">' + ico('arrow_forward', 'sm') + '</span></button>') +
    '<button class="icon-btn burger" data-act="burger" aria-label="Buka menu">' + ico('menu') + '</button>';
  return '<div class="nav-wrap"><div class="nav glass">' + logoHtml() + '<div class="nav-links">' + links + '</div><div class="nav-r">' + right + '</div></div><div class="mmenu glass" id="mmenu">' + mlinks + '</div></div>';
}

/** Peta lokasi les: terima kode embed, link Google Maps, koordinat, atau cukup alamat. */
function mapInfo() {
  const raw = (cfgv('MAP_URL') || '').trim(), alamat = (cfgv('ALAMAT') || '').trim();
  const emb = u => 'https://www.google.com/maps?q=' + encodeURIComponent(u) + '&z=16&output=embed';
  let embed = '', open = '', q = '';
  if (/^https:\/\/www\.google\.com\/maps\/embed/.test(raw)) { embed = raw; const pb = raw.match(/!2d(-?\d+(?:\.\d+)?)!3d(-?\d+(?:\.\d+)?)/); if (pb) q = pb[2] + ',' + pb[1]; }
  else if (/^-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?$/.test(raw)) q = raw.replace(/\s/g, '');
  else if (/^https?:\/\//i.test(raw)) { open = raw; const at = raw.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/); if (at) q = at[1] + ',' + at[2]; }
  if (!embed) q = q || alamat;
  if (embed && !q) q = alamat;
  if (!embed && q) embed = emb(q);
  if (!open && (q || alamat)) open = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q || alamat);
  return embed ? { embed: embed, open: open, alamat: alamat } : null;
}
function footHtml() {
  const mp = mapInfo();
  const wa = cfgv('WA_ADMIN'), mail = cfgv('EMAIL'), jam = cfgv('JAM_LAYANAN');
  return '<div class="foot" id="sec-contact"><div class="wrap"><div class="foot-g">' +
    '<div>' + logoHtml() + '<p style="margin-top:14px;max-width:320px">' + rich(cfgv('TAGLINE') || 'Les privat matematika dengan latihan TKA berbasis CBT.') + '</p></div>' +
    '<div><h5>Tautan Cepat</h5><ul><li><a href="javascript:void(0)" data-act="nav" data-to="home">Beranda</a></li><li><a href="javascript:void(0)" data-act="nav" data-to="programs">Program Les</a></li><li><a href="javascript:void(0)" data-act="nav" data-to="exams">Simulasi Tes</a></li><li><a href="javascript:void(0)" data-act="nav" data-to="notice">Pengumuman</a></li></ul></div>' +
    '<div><h5>Program</h5><ul>' + ((S.pub && S.pub.content || []).filter(c => c.tipe === 'program').map(c => '<li>' + esc(c.judul) + '</li>').join('') || '<li>Latihan TKA</li>') + '<li>Latihan TKA</li></ul></div>' +
    '<div><h5>Hubungi Kami</h5><ul>' +
    (wa ? '<li>' + ico('support_agent', 'sm') + ' <a target="_blank" rel="noopener" href="' + esc(waLink(wa)) + '">WhatsApp: +' + esc(waNumber(wa)) + '</a></li>' : '') +
    (mail ? '<li>' + ico('mail', 'sm') + ' ' + esc(mail) + '</li>' : '') +
    (jam ? '<li>' + ico('schedule', 'sm') + ' ' + esc(jam) + '</li>' : '') + '</ul></div></div>' +
    (mp ? '<div class="foot-map"><div><h5>Lokasi Les</h5>' + (mp.alamat ? '<p>' + ico('location_on', 'sm') + ' ' + esc(mp.alamat) + '</p>' : '') + (mp.open ? '<a class="btn btn-sec s" target="_blank" rel="noopener" href="' + esc(mp.open) + '">' + ico('directions', 'sm') + 'Buka di Google Maps</a>' : '') + '</div><div class="map-fr"><iframe title="Peta lokasi ' + esc(appName()) + '" src="' + esc(mp.embed) + '" loading="lazy" referrerpolicy="no-referrer-when-downgrade" allowfullscreen></iframe></div></div>' : '') +
    '<div class="foot-b"><span>&copy; ' + new Date().getFullYear() + ' ' + esc(appName()) + '. Semua hak dilindungi.</span></div></div></div>';
}

/* ---------- pembantu halaman ---------- */
function setApp(html) { const a = $('#app'); a.innerHTML = html; math(a); }
function loadPub(cb, retryAct) {
  if (S.pub) cb();
  return swr('pub', 'publicData', {}, d => {
    const changed = JSON.stringify(d) !== JSON.stringify(S.pub);
    S.pub = d; ls.setJ('pf_pub', d);
    if (changed) cb(true);
  }).catch(e => { if (!S.pub) setApp(errBox(e.message, retryAct || 'retry')); });
}
function repaintShell() { const n = $('#nav'), f = $('#foot'); if (n && n.innerHTML) n.innerHTML = navHtml(); if (f && f.innerHTML) f.innerHTML = footHtml(); }

function hlTitle(t) {
  const w = String(t || '').trim().split(/\s+/);
  if (w.length < 3) return esc(t);
  const k = Math.min(3, Math.ceil(w.length / 3));
  return esc(w.slice(0, -k).join(' ')) + ' <span class="hl">' + esc(w.slice(-k).join(' ')) + '</span>';
}

/* ---------- kartu ujian ---------- */
const todayLocal = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); };
const examSoon = e => !!(e.tglTerbit && e.tglTerbit > todayLocal());
/** Ujian yang belum punya soal tampil sebagai "Coming Soon": tombol tidak bisa ditekan. */
const noSoal = e => !num(e && e.jumlahSoal);
const soonBtn = (cls, label) => '<button type="button" class="btn btn-soon ' + (cls || 's') + '" disabled aria-disabled="true" title="Soal sedang disiapkan">' + ico('hourglass_top', 'sm') + (label || 'Coming Soon') + '</button>';
function examCard(e, mode) {
  const paid = e.akses === 'berbayar';
  const soon = examSoon(e);
  let btn;
  if (soon) btn = '<button class="btn btn-sec s" disabled>' + ico('schedule', 'sm') + 'Segera hadir</button>';
  else if (noSoal(e)) btn = soonBtn('s');
  else if (mode === 'siswa') btn = '<button class="btn btn-pri s" data-act="start" data-id="' + esc(e.id) + '">' + ico(e.attempts ? 'replay' : 'play_circle', 'sm') + (e.attempts ? 'Ulangi' : 'Mulai Latihan') + '</button>';
  else if (paid) btn = '<button class="btn btn-sec s" data-act="buy" data-id="' + esc(e.id) + '">' + ico('shopping_bag', 'sm') + 'Beli Akses</button>';
  else btn = '<button class="btn btn-pri s" data-act="start" data-id="' + esc(e.id) + '">' + ico('play_circle', 'sm') + 'Mulai Trial Gratis</button>';
  const jual = e.akses !== 'les' && e.tampilPembahasan === 'beli' && num(e.hargaPembahasan) > 0;
  const pemb = jual ? '<span>Pembahasan <span class="nw">+ ' + rp(e.hargaPembahasan) + '</span></span>' : (e.tampilPembahasan === 'tidak' ? '' : '<span>Termasuk pembahasan</span>');
  const price = '<div class="ex-p">' + (mode === 'siswa' ? '<b class="sk">' + (e.lastScore != null ? 'Skor ' + e.lastScore : (e.attempts ? 'Sudah dikerjakan' : 'Belum dikerjakan')) + '</b>' : '<b>' + (paid ? rp(e.harga) : 'Gratis') + '</b>' + pemb) + '</div>';
  return '<div class="glass card-h ex-card"><div class="ex-hd">' + lvBadge(e) + '<div><h4>' + esc(e.judul) + '</h4><div class="ux-m"><span>' + (noSoal(e) ? 'Soal disiapkan' : num(e.jumlahSoal) + ' soal') + '</span><span>' + num(e.durasi) + ' menit</span>' + (e.program ? '<span>' + esc(e.program) + '</span>' : '') + '</div></div></div>' +
    (e.deskripsi ? '<p class="sm muted ex-desc">' + esc(e.deskripsi) + '</p>' : '') +
    '<div class="row gap-s wrapf ex-tg">' + sChip(e.akses) + (e.tglPosting ? '<span class="xs muted">Diposting ' + esc(fmtDate(e.tglPosting)) + '</span>' : '') + '</div>' +
    '<div class="ex-ft">' + price + btn + '</div></div>';
}
const trialFirst = (a, b) => (a.akses === 'berbayar') - (b.akses === 'berbayar') || num(a.harga) - num(b.harga);

/* ---------- BERANDA ---------- */
function pageHome() {
  setApp(S.pub ? homeHtml(S.pub) : homeSkeleton());
  loadPub(changed => {
    if (S.route !== 'home') return;
    if (changed === true) { const y = window.scrollY; setApp(homeHtml(S.pub)); repaintShell(); window.scrollTo(0, y); }
  }, 'retry-home');
}
function homeSkeleton() {
  return '<div class="wrap"><div class="hero"><div>' + skel(1, 24) + skel(1, 110) + skel(1, 60) + '</div><div class="sk" style="height:340px;border-radius:28px"></div></div>' +
    '<div class="grid g4">' + skel(4, 150).replace(/<\/div><div/g, '</div><div') + '</div></div>';
}
function homeHtml(p) {
  const by = t => (p.content || []).filter(c => c.tipe === t);
  const hero = by('hero')[0] || { judul: 'Belajar Matematika Jadi Lebih Percaya Diri', isi: 'Les privat matematika dengan latihan TKA berbasis CBT.', ekstra: '' };
  const wa = (p.cfg || {}).WA_ADMIN;
  const heroVis = hero.gambar
    ? '<img class="hero-img" style="width:' + (hero.ukuran || 100) + '%;margin-inline:auto" src="' + esc(hero.gambar) + '" alt="' + esc(hero.judul) + '" loading="eager">'
    : '<div class="demo glass"><span class="tm">00:29:48</span><div class="row between"><span class="chip chip-blue">Soal 3 / 20</span><span class="chip chip-green">Contoh tampilan CBT</span></div>' +
    '<p class="q">Hasil dari $\\frac{3}{4} + \\frac{1}{2}$ adalah ...</p>' +
    '<div class="opt-demo"><i>A</i><span>$\\frac{4}{6}$</span></div><div class="opt-demo on"><i>B</i><span>$\\frac{5}{4}$</span></div><div class="opt-demo"><i>C</i><span>$\\frac{4}{8}$</span></div><div class="opt-demo"><i>D</i><span>$1$</span></div></div>';
  const feats = by('fitur').map((f, i) => '<div class="glass feat card-h">' + tile(f.ekstra || 'school', FEAT_COLORS[i % 4]) + '<h4>' + esc(f.judul) + '</h4><p>' + esc(f.isi) + '</p></div>').join('');
  const about = by('tentang')[0];
  const testiArr = (p.testimoni || []), testiCar = testiArr.length > 6;
  const testi = testiArr.map(t => '<div class="glass testi"><div class="q">&ldquo;</div>' + (t.bintang ? stars(t.bintang) : '') + '<p>' + esc(t.isi) + '</p><div class="who"><span class="av">' + esc(String(t.nama || '?').trim().charAt(0).toUpperCase()) + '</span><div><b>' + esc(t.nama) + '</b><div class="xs muted">' + esc(t.kelas) + '</div></div></div></div>').join('');
  const progIcons = ['calculate', 'square_foot', 'functions'];
  const progs = by('program').map((g, i) => '<div class="glass prog card-h"><div class="row between">' + chip(g.ekstra || 'Program', i === 1 ? 'teal' : (i === 2 ? 'purple' : 'blue')) + ico(progIcons[i % 3], 'lg') + '</div>' +
    '<h3 style="margin-top:14px;font-size:20px">' + esc(g.judul) + '</h3><ul>' + String(g.isi || '').split('|').filter(Boolean).map(x => '<li>' + ico('check_circle') + esc(x.trim()) + '</li>').join('') + '</ul>' +
    (wa ? '<a class="btn btn-sec s block" style="margin-top:14px" target="_blank" rel="noopener" href="' + esc(waLink(wa, 'Halo, saya ingin bertanya tentang ' + g.judul)) + '">Tanya via WhatsApp ' + ico('arrow_forward', 'sm') + '</a>' : '') + '</div>').join('');
  const posters = by('poster');
  const car = posters.length
    ? '<div class="car-wrap"><div class="carousel" id="car">' + posters.map(x => '<div><img src="' + esc(x.gambar) + '" alt="' + esc(x.judul) + '" loading="lazy">' + (x.judul ? '<div class="cap">' + esc(x.judul) + '</div>' : '') + '</div>').join('') + '</div>' +
    (posters.length > 1 ? '<button class="car-btn l" data-act="car" data-d="-1" aria-label="Sebelumnya">' + ico('chevron_left') + '</button><button class="car-btn r" data-act="car" data-d="1" aria-label="Berikutnya">' + ico('chevron_right') + '</button>' +
      '<div class="car-ctl"><div class="car-dots" id="car-dots">' + posters.map((x, i) => '<button type="button" class="' + (i ? '' : 'on') + '" data-act="car-go" data-i="' + i + '" aria-label="Poster ' + (i + 1) + '"></button>').join('') + '</div>' +
      '<button type="button" class="car-pp" id="car-pp" data-act="car-pp" aria-label="' + (CAR.paused ? 'Lanjutkan slideshow' : 'Jeda slideshow') + '">' + ico(CAR.paused ? 'play_arrow' : 'pause', 'sm') + '<span>' + (CAR.paused ? 'Lanjutkan' : 'Jeda') + '</span></button></div>' : '') + '</div>'
    : empty('image', 'Belum ada poster', 'Poster dan info terbaru akan tampil di sini.');
  const notices = by('pengumuman').map(n => '<div class="notice"><div class="row between">' + chip(n.ekstra || 'Info', 'blue') + '<span class="xs muted">' + esc(fmtDate(n.createdAt)) + '</span></div><h5>' + esc(n.judul) + '</h5><p class="sm muted">' + esc(n.isi) + '</p></div>').join('');
  const exams = (p.exams || []).slice().sort(trialFirst).slice(0, 3).map(e => examCard(e)).join('');
  return '<div class="wrap">' +
    '<section class="hero"><div>' + (hero.ekstra ? '<span class="badge-top">' + ico('star', 'sm') + esc(hero.ekstra) + '</span>' : '') +
    '<h1>' + hlTitle(hero.judul) + '</h1><p class="lead">' + esc(hero.isi) + '</p>' +
    '<div class="hero-cta"><button class="btn btn-pri" data-act="nav" data-to="programs">Lihat Program ' + ico('arrow_forward', 'sm') + '</button><button class="btn btn-sec" data-act="nav" data-to="exams">' + ico('quiz', 'sm') + 'Coba Simulasi Gratis</button></div></div>' +
    '<div>' + heroVis + '</div></section>' +
    (feats ? '<div class="grid g4" style="margin-top:8px">' + feats + '</div>' : '') +
    (about ? '<section class="sec"><div class="about"><div class="about-vis' + (about.gambar ? ' has-img' : '') + '">' + (about.gambar ? '<img src="' + esc(about.gambar) + '" alt="" loading="lazy">' : '<span class="sym" style="top:10%;left:12%;font-size:56px">&sum;</span><span class="sym" style="top:62%;left:8%;font-size:48px">&pi;</span><span class="sym" style="top:14%;right:14%;font-size:60px">&radic;</span><span class="sym" style="bottom:12%;right:12%;font-size:52px">&int;</span>f(x)') + '</div>' +
      '<div><div class="eyebrow">Tentang Kami</div><h2>' + hlTitle(about.judul) + '</h2><p class="muted" style="margin:14px 0 20px">' + esc(about.isi) + '</p><button class="btn btn-sec s" data-act="nav" data-to="programs">Pelajari program ' + ico('arrow_forward', 'sm') + '</button></div></div>' + '</section>' : '') +
    (progs ? '<section class="sec" id="sec-programs"><div class="eyebrow">Program Belajar</div><h2>Program untuk <span class="hl">Setiap Jenjang</span></h2><div class="grid g3 mt">' + progs + '</div></section>' : '') +
    (testi ? '<section class="sec" id="sec-testi"><div class="eyebrow">Testimoni</div><h2>Kata <span class="hl">Siswa Kami</span></h2>' + (testiCar
      ? '<div class="tcar-wrap mt" id="tcar-wrap"><div class="tcar" id="tcar">' + testi + '</div><button class="car-btn l" data-act="tcar" data-d="-1" aria-label="Testimoni sebelumnya">' + ico('chevron_left') + '</button><button class="car-btn r" data-act="tcar" data-d="1" aria-label="Testimoni berikutnya">' + ico('chevron_right') + '</button>' +
        '<div class="car-ctl"><div class="car-dots" id="tcar-dots"></div><span class="xs muted" id="tcar-cnt"></span><button type="button" class="car-pp" id="tcar-pp" data-act="tcar-pp" aria-label="' + (TC.paused ? 'Lanjutkan slideshow' : 'Jeda slideshow') + '">' + ico(TC.paused ? 'play_arrow' : 'pause', 'sm') + '<span>' + (TC.paused ? 'Lanjutkan' : 'Jeda') + '</span></button></div></div>'
      : '<div class="grid g3 mt">' + testi + '</div>') + '</section>' : '') +
    '<section class="sec" id="sec-notice"><div class="split"><div class="glass pad"><h3 class="row gap-s" style="font-size:18px;margin-bottom:14px">' + ico('campaign') + 'Poster &amp; Info</h3>' + car + '</div>' +
    '<div class="glass pad"><h3 class="row gap-s" style="font-size:18px;margin-bottom:6px">' + ico('notifications') + 'Pengumuman Terbaru</h3>' + (notices || empty('notifications_off', 'Belum ada pengumuman', 'Pengumuman terbaru akan tampil di sini.')) + '</div></div></section>' +
    '<section class="sec" id="sec-exams"><div class="row between wrapf gap"><div><div class="eyebrow">Latihan TKA Berbasis CBT</div><h2><span class="hl">Platform Simulasi &amp; Ujian Digital</span>: CPNS, UTBK, TKA, STS, dan SAS</h2></div><button class="btn btn-sec s" data-act="nav" data-to="exams">Lihat Semua Simulasi ' + ico('arrow_forward', 'sm') + '</button></div>' +
    '<div class="grid g3 mt">' + (exams || '<div class="glass pad" style="grid-column:1/-1">' + empty('quiz', 'Belum ada ujian aktif', 'Ujian TKA akan segera tersedia.') + '</div>') + '</div>' + paketSection() + redeemBar() + '</section></div>';
}
function paketCard(p) {
  const nilai = num(p.normal) + num(p.pembahasan), hemat = nilai > p.harga ? Math.round((1 - p.harga / nilai) * 100) : 0;
  const li = e => '<li>' + ico(noSoal(e) ? 'hourglass_top' : 'check_circle', 'sm') + '<span>' + esc(e.judul) + (noSoal(e) ? ' <i class="xs muted">(coming soon)</i>' : '') + '</span></li>';
  return '<div class="glass card-h ex-card pk-card"><div class="row between wrapf gap-s">' + chip('Paket Bundling', 'amber') + (hemat > 0 ? chip('Hemat ' + hemat + '%', 'green') : '') + '</div>' +
    '<h4>' + esc(p.judul) + '</h4>' + (p.deskripsi ? '<p class="sm muted ex-desc">' + esc(p.deskripsi) + '</p>' : '') +
    '<ul class="pk-list">' + p.exams.slice(0, 5).map(li).join('') + '</ul>' + (p.exams.length > 5 ? '<details class="pk-more"><summary>Lihat ' + (p.exams.length - 5) + ' ujian lainnya</summary><ul class="pk-list">' + p.exams.slice(5).map(li).join('') + '</ul></details>' : '') +
    (num(p.pembahasanN) > 0 ? '<div class="pk-pemb">' + ico('lightbulb', 'sm') + '<span><b>Pembahasan soal sudah termasuk</b>' + (num(p.pembahasan) > 0 ? ' (senilai ' + rp(p.pembahasan) + ' bila dibeli terpisah)' : '') + '</span></div>' : '') +
    '<div class="row between gap"><div><span class="xs muted">' + p.exams.length + ' ujian dalam paket</span><b class="tnum" style="display:block;font-size:20px">' + rp(p.harga) + (hemat > 0 ? ' <s class="muted" style="font-size:13px;font-weight:600">' + rp(nilai) + '</s>' : '') + '</b></div>' +
    (p.exams.every(noSoal) ? soonBtn('s') : '<button class="btn btn-sec s" data-act="buy" data-id="' + esc(p.id) + '">' + ico('shopping_bag', 'sm') + 'Beli Paket</button>') + '</div></div>';
}
/** Cuplikan paket di beranda; selengkapnya di katalog. */
function paketSection() {
  const semua = (S.pub && S.pub.paket) || [], l = semua.slice(0, 3);
  if (!l.length) return '';
  return '<div class="mt-l"><h3 style="font-size:20px;font-weight:800">Paket Bundling</h3><p class="sm muted">Beli beberapa simulasi sekaligus dengan harga lebih hemat. Satu kode akses membuka semua ujian di dalam paket, dan <b>pembahasan soal sudah termasuk</b> tanpa bayar lagi.</p></div><div class="grid g3 mt">' + l.map(paketCard).join('') + '</div>' + (semua.length > 3 ? '<div class="tc mt"><button class="btn btn-sec s" data-act="cat-tab" data-t="paket">Lihat semua ' + semua.length + ' paket ' + ico('arrow_forward', 'sm') + '</button></div>' : '');
}
function redeemBar() {
  return '<div class="glass redeem mt">' + tile('confirmation_number', 'blue') + '<div class="grow" style="min-width:220px"><b style="font-size:16px">Punya kode redeem?</b><p class="sm muted">Masukkan kode untuk <b>mulai ujian berbayar</b>. Kode yang sudah dipakai, <b>kode pembahasan</b>, dan kode paket juga bisa dimasukkan di sini untuk membuka kembali hasil dan pembahasan.</p></div>' +
    '<div class="f"><input class="inp" id="redeem-code" name="kode-akses" placeholder="PF-XXXX-XXXX" maxlength="30" autocomplete="off" data-enter="redeem" style="flex:1;min-width:160px;text-transform:uppercase"><button class="btn btn-pri" data-act="redeem">Gunakan kode ' + ico('arrow_forward', 'sm') + '</button></div></div>';
}

/* ---------- KATALOG UJIAN ---------- */
const CAT_N = 9;
function pageExams() {
  const draw = () => jagaFokus(['ex-q'], () => setApp(examsHtml()));
  if (S.pub) draw(); else setApp('<div class="wrap">' + skel(3, 140) + '</div>');
  loadPub(ch => { if (S.route === 'exams' && (ch === true || !$('#ex-grid'))) { draw(); repaintShell(); } }, 'retry-exams');
}
function examsHtml() {
  return '<div class="wrap"><div class="tc cat-top"><span class="badge-top">' + ico('verified', 'sm') + 'Computer-Based Test (TKA)</span><h1>Katalog Ujian &amp; Kode Redeem</h1>' +
    '<p class="muted">Coba simulasi TKA gratis atau beli akses paket lengkap. Setelah pembayaran terverifikasi, Anda mendapat kode redeem untuk mulai mengerjakan.</p></div>' +
    redeemBar() +
    '<div class="row between wrapf gap mt-l"><div><h2 style="font-size:24px;font-weight:800">Platform Simulasi &amp; Ujian Digital: CPNS, UTBK, TKA, STS, dan SAS</h2><p class="sm muted">Penilaian otomatis dan skor langsung tampil.</p></div><button class="btn btn-ghost s" data-act="check-pay">' + ico('receipt_long', 'sm') + 'Cek status pembayaran</button></div>' +
    '<div class="mt" id="ex-cat">' + exCat() + '</div></div>';
}
function exCat() {
  const f = S.f, ex = (S.pub && S.pub.exams) || [], pk = (S.pub && S.pub.paket) || [];
  if (!pk.length) f.tab = 'ujian';
  const o = (v, t, s) => '<option value="' + v + '"' + (s === v ? ' selected' : '') + '>' + t + '</option>';
  const t = (k, ic, lb, n) => '<button role="tab" aria-selected="' + (f.tab === k) + '" class="' + (f.tab === k ? 'on' : '') + '" data-act="cat-tab" data-t="' + k + '">' + ico(ic, 'sm') + lb + ' <span class="cnt">' + n + '</span></button>';
  return (pk.length ? '<div class="tabs" role="tablist" style="margin-bottom:14px">' + t('ujian', 'quiz', 'Ujian', ex.length) + t('paket', 'inventory_2', 'Paket hemat', pk.length) + '</div>' : '') +
    (f.tab === 'paket' ? '<p class="sm muted">Satu kode akses membuka semua ujian di dalam paket, dan <b>pembahasan soal sudah termasuk</b> tanpa bayar lagi.</p>'
      : '<div id="ex-chips">' + exChips() + '</div><div class="cat-tools"><div class="search">' + ico('search') + '<input class="inp" id="ex-q" placeholder="Cari ujian..." value="' + esc(f.q) + '" autocomplete="off"></div>' +
      '<select class="inp" id="ex-ak" aria-label="Jenis akses">' + o('', 'Gratis & berbayar', f.ak) + o('trial', 'Gratis saja', f.ak) + o('berbayar', 'Berbayar saja', f.ak) + '</select>' +
      '<select class="inp" id="ex-sort" aria-label="Urutan">' + o('free', 'Gratis dulu', f.sort) + o('baru', 'Terbaru', f.sort) + o('judul', 'Judul A-Z', f.sort) + o('price', 'Harga termurah', f.sort) + '</select></div>') +
    '<div class="grid g3 mt" id="ex-grid">' + exGrid() + '</div>';
}
const exChips = () => { const l = (S.pub && S.pub.exams) || []; if (S.f.j !== 'all' && !l.some(e => levelLabel(e) === S.f.j)) S.f.j = 'all'; const k = S.f.j === 'all' ? l : l.filter(e => levelLabel(e) === S.f.j); if (S.f.mp && !k.some(e => mpKey(e) === S.f.mp)) S.f.mp = ''; return lvPills(l, S.f.j === 'all' ? '' : S.f.j, 'ex-j') + mpPills(k, S.f.mp, 'ex-mp', 'Lainnya'); };
const catMore = (sisa, act) => sisa > 0 ? '<div class="tc" style="grid-column:1/-1"><button type="button" class="btn btn-sec" data-act="' + act + '">Tampilkan ' + Math.min(sisa, CAT_N) + ' lagi <span class="muted">(' + sisa + ' tersisa)</span></button></div>' : '';
function exGrid() {
  const f = S.f, q = f.q.trim().toLowerCase();
  if (f.tab === 'paket') { const p = (S.pub && S.pub.paket) || []; return p.slice(0, f.n).map(paketCard).join('') + catMore(p.length - f.n, 'cat-more'); }
  const list = ((S.pub && S.pub.exams) || []).filter(e => (f.j === 'all' || levelLabel(e) === f.j) && (!f.mp || mpKey(e) === f.mp) && (!f.ak || (f.ak === 'berbayar') === (e.akses === 'berbayar')) && (!q || (e.judul + ' ' + mapelOf(e) + ' ' + levelLabel(e) + ' ' + (e.deskripsi || '')).toLowerCase().indexOf(q) > -1));
  const dasar = (a, b) => lvCmp(a, b) || judulCmp(a, b);
  list.sort(f.sort === 'price' ? (a, b) => num(a.harga) - num(b.harga) || dasar(a, b) : f.sort === 'judul' ? judulCmp : f.sort === 'baru' ? (a, b) => String(b.tglPosting || '').localeCompare(String(a.tglPosting || '')) || dasar(a, b) : (a, b) => (a.akses === 'berbayar') - (b.akses === 'berbayar') || dasar(a, b));
  return list.length ? list.slice(0, f.n).map(e => examCard(e)).join('') + catMore(list.length - f.n, 'cat-more') : '<div class="glass pad" style="grid-column:1/-1">' + empty('search_off', 'Ujian tidak ditemukan', 'Coba kata kunci, kelas, mapel, atau jenis akses lain.') + '</div>';
}
function refreshExGrid() { const c = $('#ex-chips'); if (c) isiPills(c, exChips()); const g = $('#ex-grid'); if (g) g.innerHTML = exGrid(); }
/** Daftar latihan di dashboard siswa: cari, saring sudah/belum dikerjakan, tampil bertahap. */
function sxTab(d) {
  const st = S.st, o = (v, t) => '<option value="' + v + '"' + ((st.xs || '') === v ? ' selected' : '') + '>' + t + '</option>';
  if (!d.exams.length) return '<div class="glass pad">' + empty('quiz', 'Belum ada latihan', 'Latihan soal akan tampil setelah admin menerbitkannya.') + '</div>';
  return (d.exams.length > 3 ? '<div class="cat-tools two"><div class="search">' + ico('search') + '<input class="inp" id="sx-q" placeholder="Cari latihan..." value="' + esc(st.xq || '') + '" autocomplete="off"></div><select class="inp" id="sx-s" aria-label="Status pengerjaan">' + o('', 'Semua latihan') + o('belum', 'Belum dikerjakan') + o('sudah', 'Sudah dikerjakan') + '</select></div>' : '') +
    '<div class="grid g3" id="sx-grid">' + sxGrid(d) + '</div>';
}
function sxGrid(d) {
  const st = S.st, q = (st.xq || '').trim().toLowerCase(), n = st.xn || CAT_N;
  const l = d.exams.filter(e => (!q || e.judul.toLowerCase().indexOf(q) > -1) && (!st.xs || (st.xs === 'sudah') === !!e.attempts)).sort((a, b) => !!a.attempts - !!b.attempts || judulCmp(a, b));
  return l.length ? l.slice(0, n).map(e => examCard(e, 'siswa')).join('') + catMore(l.length - n, 'sx-more') : '<div class="glass pad" style="grid-column:1/-1">' + empty('search_off', 'Latihan tidak ditemukan', 'Coba kata kunci atau status lain.') + '</div>';
}
function sxPaint() { const g = $('#sx-grid'); if (g && cache.sdash) g.innerHTML = sxGrid(cache.sdash.data); }

/* ---------- mulai ujian / kode redeem ---------- */
let NAME_CB = null;
function askName(title, cb, needWa) {
  NAME_CB = cb;
  openModal({
    title: title, body: '<div class="field"><label class="lbl" for="pn">Nama peserta</label><input class="inp" id="pn" maxlength="80" autocomplete="off" placeholder="Nama lengkap" value="" data-enter="name-ok"></div>' + (needWa ? '<div class="field"><label class="lbl" for="pw">No. WhatsApp</label><input class="inp" id="pw" inputmode="tel" maxlength="20" autocomplete="off" placeholder="08xxxxxxxxxx" value="" data-enter="name-ok"></div>' : '') + '<p class="sm muted">Nama dipakai pada hasil ujian Anda. Jawaban tersimpan otomatis selama ujian berlangsung.</p>',
    foot: '<button class="btn btn-ghost" data-act="modal-close">Batal</button><button class="btn btn-pri" data-act="name-ok">' + ico('play_arrow', 'sm') + 'Mulai</button>'
  });
}
async function beginExam(payload, anon) {
  const d = await api('startExam', payload, { anon: !!anon });
  ls.setJ('pf_active', { sid: d.sid, anon: !!anon });
  initCbt(d, !!anon);
  go('exam');
}
function startExamById(id, btn) {
  const all = (S.pub && S.pub.exams || []).concat((cache.sdash && cache.sdash.data && cache.sdash.data.exams) || []);
  const ex = all.find(e => e.id === id);
  if (S.user) { run(btn, () => beginExam({ idUjian: id }, false)); return; }
  askName('Mulai: ' + (ex ? ex.judul : 'Ujian'), (nama, wa) => run(null, () => beginExam({ idUjian: id, nama: nama, wa: wa }, true)), true);
}
function redeemFlow(code) {
  code = String(code || '').trim().toUpperCase();
  if (!code) { toast('Masukkan kode redeem.', 'error'); return; }
  run(null, async () => {
    const info = await api('redeemInfo', { kode: code }, { anon: true });
    if (info.pembahasan) { await pembOpen(code); return; }
    /* kode akses yang sudah dipakai (ujian selesai) tidak bisa dipakai lagi untuk ujian: arahkan ke hasil & pembahasan */
    if (!info.paket && info.status !== 'tersedia' && !info.berjalan) { await pembOpen(code); return; }
    if (info.paket) bundleModal(code, info);
    else askName('Mulai dengan kode ' + code, nama => run(null, () => beginExam({ kode: code, nama: nama }, true)));
  });
}
/** Jalan pintas di menu atas: masukkan kode pembahasan lalu buka hasil ujian. */
function pbModal() {
  openModal({
    title: 'Buka hasil ujian & pembahasan',
    body: '<p class="sm muted" style="margin-bottom:12px">Masukkan kode redeem Anda. Ujian tidak perlu diulang.</p>' +
      '<div class="field"><label class="lbl" for="pbm-kode">Kode redeem</label><input class="inp" id="pbm-kode" placeholder="PF-XXXX-XXXX" maxlength="30" autocomplete="off" data-enter="pbm-go" style="text-transform:uppercase"></div>' +
      '<div class="pb-how"><div class="pb-how-t">Kode apa saja yang bisa dipakai di sini?</div><ul>' +
      '<li>' + ico('lock_open', 'sm') + '<span><b>Kode pembahasan</b> (dari pembelian pembahasan): membuka hasil dan pembahasan.</span></li>' +
      '<li>' + ico('confirmation_number', 'sm') + '<span><b>Kode akses ujian</b> yang sudah dipakai: membuka hasil. Jika pembahasan belum dibeli, Anda bisa membelinya langsung.</span></li>' +
      '<li>' + ico('inventory_2', 'sm') + '<span><b>Kode paket bundling</b>: pembahasan sudah termasuk di paket, tanpa bayar lagi.</span></li></ul></div>' +
      '<p class="xs muted" style="margin-top:10px">Sudah membeli pembahasan tetapi belum punya kodenya? Ambil di <a href="javascript:void(0)" data-act="check-pay-x" style="color:var(--pri);font-weight:700">Cek status pembayaran</a>.</p>',
    foot: '<button class="btn btn-ghost" data-act="modal-close">Tutup</button><button class="btn btn-pri" data-act="pbm-go">' + ico('lock_open', 'sm') + 'Buka</button>'
  });
}
let PBX = null;
const hasilRow = (h, showJudul) => '<div class="glass pad row between gap" style="padding:12px 14px;margin-bottom:8px"><div><b>' + esc(showJudul ? h.judul : h.nama) + '</b><div class="xs muted">' + (showJudul ? esc(h.nama) + ' &bull; ' : '') + esc(fmtDateTime(h.selesai)) + ' &bull; Skor ' + h.skor + '</div></div>' +
  '<button class="btn ' + (h.terbuka ? 'btn-pri' : 'btn-sec') + ' s" data-act="pb-open" data-sid="' + esc(h.sid) + '">' + ico(h.terbuka ? 'visibility' : 'bar_chart', 'sm') + (h.terbuka ? 'Buka pembahasan' : 'Lihat skor') + '</button></div>';
/** Kode redeem -> hasil ujian & pembahasan. Tiga kondisi: terbuka, pembahasan belum dibeli, atau paket bundling. */
async function pembOpen(code) {
  const d = await api('pembahasanOpen', { kode: code }, { anon: true });
  PBX = d;
  if (d.status === 'belum_beli') {
    const h = d.hasil[0], b = d.beli;
    openModal({
      title: 'Ujian ini sudah dikerjakan',
      body: '<div class="empty" style="padding:6px 0 0">' + tile('lightbulb', 'amber') + '<b style="color:var(--text);font-size:17px">' + esc(d.judul) + '</b>' +
        '<span class="sm">Kode <b>' + esc(d.kode) + '</b> sudah dipakai mengerjakan ujian ini (skor <b>' + h.skor + '</b>), tetapi <b>pembahasan soal belum dibeli</b>.</span></div>' +
        (b ? '<div class="glass pad" style="padding:14px 16px;margin-top:14px"><div class="row between gap"><span>Pembahasan soal<div class="xs muted">Kunci jawaban dan langkah penyelesaian</div></span><b class="tnum" style="font-size:20px">' + rp(b.harga) + '</b></div></div>' +
          '<div class="note" style="margin-top:12px">' + ico('info') + '<span>Mau beli pembahasan soalnya? Setelah dibayar dan diverifikasi admin, Anda mendapat <b>kode pembahasan</b>. Masukkan kode itu di menu <b>Buka Pembahasan</b> kapan saja.</span></div>'
          : '<div class="note" style="margin-top:12px">' + ico('info') + '<span>Pembahasan untuk ujian ini belum dijual. Hubungi admin bila Anda membutuhkannya.</span></div>'),
      foot: '<button class="btn btn-ghost" data-act="modal-close">Nanti saja</button><button class="btn btn-sec" data-act="pb-open" data-sid="' + esc(h.sid) + '">' + ico('bar_chart', 'sm') + 'Lihat skor</button>' + (b ? '<button class="btn btn-pri" data-act="pbx-buy">' + ico('shopping_bag', 'sm') + 'Beli pembahasan ' + rp(b.harga) + '</button>' : '')
    });
    return;
  }
  if (d.jenis !== 'paket' && d.hasil.length === 1) { await openResultSid(d.hasil[0].sid); return; }
  const paket = d.jenis === 'paket';
  openModal({
    title: paket ? 'Paket: ' + d.judul : 'Pilih hasil ujian',
    body: (paket ? '<div class="note" style="margin-bottom:12px">' + ico('verified') + '<span><b>Paket bundling lebih hemat.</b> Pembahasan soal sudah termasuk di dalam paket: setelah menyelesaikan ujian, pembahasannya langsung bisa dibuka dengan kode ini, tanpa membeli lagi.</span></div>' :
      '<p class="sm muted" style="margin-bottom:12px">Kode ini cocok dengan ' + d.hasil.length + ' hasil ujian <b>' + esc(d.judul) + '</b>. Pilih yang ingin dibuka.</p>') +
      d.hasil.map(h => hasilRow(h, paket)).join('') +
      (paket && d.sisa > 0 ? '<p class="xs muted" style="margin-top:6px">' + d.sisa + ' ujian lain di paket ini belum dikerjakan. Mulai lewat kolom <b>Gunakan kode</b> di Katalog Ujian.</p>' : ''),
    foot: '<button class="btn btn-ghost" data-act="modal-close">Tutup</button>'
  });
}
async function openResultSid(sid) {
  const r = await api('getResult', { sid: sid }, { anon: true });
  S.result = r; S.backTo = S.user ? dashRoute() : 'home'; closeModal(); go('result');
  if (r.pembahasan === 'ada') toast('Hasil ujian dan pembahasan dibuka.', 'success');
}
/** Setelah ujian selesai: tanyakan apakah peserta mau membeli pembahasan (hanya bila dijual dan belum dimiliki). */
function pbPrompt(r) {
  if (!r || r.preview || r.pembahasan !== 'beli') return;
  openModal({
    title: 'Ujian selesai. Beli pembahasan?',
    body: '<div class="empty" style="padding:6px 0 0">' + tile('lightbulb', 'amber') + '<b style="color:var(--text);font-size:17px">Skor Anda ' + r.skor + '</b><span class="sm">Pembahasan soal (kunci jawaban dan langkah penyelesaian) dijual terpisah seharga <b>' + rp(r.hargaPembahasan) + '</b>.</span></div>' +
      '<div class="note" style="margin-top:14px">' + ico('info') + '<span>Tidak harus sekarang. Setelah membeli dan pembayaran diverifikasi, Anda mendapat <b>kode pembahasan</b>. Masukkan kode itu di beranda (kolom Kode redeem) untuk membuka hasil dan pembahasan kapan saja.</span></div>',
    foot: '<button class="btn btn-ghost" data-act="modal-close">Nanti saja</button><button class="btn btn-pri" data-act="pb-buy">' + ico('shopping_bag', 'sm') + 'Beli pembahasan ' + rp(r.hargaPembahasan) + '</button>'
  });
}
function bundleModal(code, info) {
  openModal({
    title: 'Paket: ' + info.judul,
    body: '<div class="field"><label class="lbl" for="pn">Nama peserta</label><input class="inp" id="pn" maxlength="80" autocomplete="off" placeholder="Nama lengkap" value=""></div>' +
      '<p class="sm muted" style="margin-bottom:10px">Kode <b>' + esc(code) + '</b> membuka ' + info.exams.length + ' ujian berikut. Tiap ujian dapat dikerjakan satu kali.</p>' +
      '<div class="note" style="margin-bottom:10px">' + ico('verified') + '<span><b>Pembahasan sudah termasuk di paket.</b> Selesai mengerjakan, pembahasan soal langsung terbuka' + (info.selesai ? '. Sudah ada ujian yang selesai: ' : '. Kelak bisa dibuka lagi lewat menu <b>Buka Pembahasan</b> dengan kode ini.') + (info.selesai ? '<a href="javascript:void(0)" data-act="bundle-pb" data-code="' + esc(code) + '" style="color:var(--pri);font-weight:700">buka hasil &amp; pembahasan</a>.' : '') + '</span></div>' +
      '<div class="pk-exams">' + info.exams.map(e => '<div class="glass pad row between gap" style="padding:12px 14px;margin-bottom:8px"><div><b>' + esc(e.judul) + '</b><div class="xs muted">' + num(e.durasi) + ' menit &bull; ' + num(e.jumlahSoal) + ' soal</div></div>' +
        (e.status === 'selesai' ? chip('Selesai', 'green') : noSoal(e) ? soonBtn('s') : '<button class="btn btn-pri s" data-act="bundle-start" data-id="' + esc(e.id) + '" data-code="' + esc(code) + '">' + ico('play_arrow', 'sm') + (e.status === 'berjalan' ? 'Lanjutkan' : 'Mulai') + '</button>') + '</div>').join('') + '</div>',
    foot: '<button class="btn btn-ghost" data-act="modal-close">Tutup</button>'
  });
}

/* ---------- beli akses (peserta umum) ---------- */
let PAYIMG = null;
function readImage(file, maxW) {
  return new Promise((resolve, reject) => {
    if (!file) { reject(new Error('Pilih berkas gambar.')); return; }
    if (!/^image\/(png|jpe?g|gif|webp)$/i.test(file.type)) { reject(new Error('Hanya gambar PNG, JPG, GIF, atau WEBP.')); return; }
    const fr = new FileReader();
    fr.onerror = () => reject(new Error('Gagal membaca berkas.'));
    fr.onload = () => {
      if (file.type === 'image/gif' || file.size < 350000) { resolve({ data: fr.result, name: file.name, mime: file.type }); return; }
      const img = new Image();
      img.onerror = () => reject(new Error('Gambar tidak dapat dibaca.'));
      img.onload = () => {
        const s = Math.min(1, (maxW || 1200) / img.width), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.width * s)); c.height = Math.max(1, Math.round(img.height * s));
        const x = c.getContext('2d'), png = file.type === 'image/png';
        if (!png) { x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); }
        x.drawImage(img, 0, 0, c.width, c.height);
        const mime = png ? 'image/png' : 'image/jpeg';
        resolve({ data: c.toDataURL(mime, 0.85), name: file.name, mime: mime });
      };
      img.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}
/** Kotak unggah bukti: setelah gambar dipilih, kotak unggah disembunyikan dan muncul pratinjau dengan tombol hapus. */
function proofBox(p, teks) {
  return '<label class="drop" id="' + p + '-drop">' + ico('upload_file', 'lg') + '<span>' + esc(teks) + '</span><input type="file" id="' + p + '-f" accept="image/*" hidden></label>' +
    '<div id="' + p + '-wrap" class="hide proof-wrap"><img id="' + p + '-pv" class="rimg" alt="Pratinjau bukti"><button type="button" class="btn btn-sec s" style="color:var(--r-tx)" data-act="proof-clear" data-p="' + p + '">' + ico('delete', 'sm') + 'Hapus &amp; ganti gambar</button></div>';
}
function proofShow(p, img) {
  PAYIMG = img; const pv = $('#' + p + '-pv'); if (pv) pv.src = img.data;
  $('#' + p + '-drop').classList.add('hide'); $('#' + p + '-wrap').classList.remove('hide');
}
function proofClear(p) {
  PAYIMG = null; const f = $('#' + p + '-f'); if (f) f.value = '';
  $('#' + p + '-wrap').classList.add('hide'); $('#' + p + '-drop').classList.remove('hide');
}
let BUYV = null, BUYX = null, BUYU = null;
/** Tagihan sebelum voucher: akses (+ add-on pembahasan bila dicentang), atau pembahasan saja (upgrade). */
function buyBase() {
  if (!BUYX) return 0;
  if (BUYU) return BUYX.hargaPembahasan || 0;
  const cb = $('#by-pb');
  return (BUYX.harga || 0) + (cb && cb.checked ? (BUYX.hargaPembahasan || 0) : 0);
}
function buyRefresh() {
  BUYV = null; const vr = $('#by-vr'); if (vr) vr.textContent = '';
  const el = $('#by-price'); if (el) el.textContent = rp(buyBase()); pmSync();
}
function buyExtra() { return { upgrade: BUYU ? 'pembahasan' : '', pembahasan: !BUYU && $('#by-pb') && $('#by-pb').checked ? 1 : 0, kode: BUYU ? BUYU.kode : '' }; }
/** Cek voucher lalu tampilkan harga setelah potongan. */
async function checkVoucher() {
  const k = val('by-v').trim().toUpperCase(), box = $('#by-vr');
  if (!k) { toast('Isi kode voucher.', 'error'); return; }
  try {
    const d = await api('voucherCheck', Object.assign({ idUjian: BUYX.id, kode: k }, buyExtra()), { anon: true });
    BUYV = { kode: d.kode, total: d.total };
    $('#by-price').innerHTML = '<s class="muted" style="font-size:13px;font-weight:600">' + rp(buyBase()) + '</s> ' + rp(d.total); pmSync();
    box.style.color = 'var(--g-tx)'; box.textContent = 'Voucher ' + d.kode + ' dipakai: potongan ' + rp(d.potongan) + '.' + (d.total <= 0 ? ' Tidak perlu bukti transfer.' : '');
  } catch (e) { BUYV = null; $('#by-price').textContent = rp(buyBase()); pmSync(); box.style.color = 'var(--r-tx)'; box.textContent = e.message; }
}
/* =====================================================================
   QRIS DINAMIS TANPA PAYMENT GATEWAY
   Teks QRIS statis milik merchant (disimpan admin) diubah di browser:
   tag 01 menjadi 12 (dinamis), tag 54 diisi nominal, lalu CRC (tag 63) dihitung ulang.
   Hasilnya: saat di-scan, nominal langsung tertera. Verifikasi pembayaran tetap oleh admin.
   ===================================================================== */
const QRIS = {
  crc(s) {
    let c = 0xFFFF;
    for (let i = 0; i < s.length; i++) {
      c ^= s.charCodeAt(i) << 8;
      for (let j = 0; j < 8; j++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xFFFF : (c << 1) & 0xFFFF;
    }
    return ('000' + c.toString(16).toUpperCase()).slice(-4);
  },
  tlv(s) {
    const out = []; let i = 0;
    while (i < s.length) {
      const t = s.substr(i, 2), n = Number(s.substr(i + 2, 2));
      if (!/^\d{2}$/.test(t) || !/^\d{2}$/.test(s.substr(i + 2, 2)) || i + 4 + n > s.length) return null;
      out.push([t, s.substr(i + 4, n)]); i += 4 + n;
    }
    return out;
  },
  seal(a) { const s = a.filter(x => x[0] !== '63').map(x => x[0] + ('0' + x[1].length).slice(-2) + x[1]).join('') + '6304'; return s + QRIS.crc(s); },
  /** Periksa teks QRIS; kembalikan identitas merchant dan versi statis yang bersih (tanpa nominal). */
  info(raw) {
    const s = String(raw == null ? '' : raw).replace(/[\r\n]+/g, '').trim();
    if (!/^000201/.test(s)) return { ok: false, err: 'Ini bukan kode QRIS (harus diawali 000201).' };
    const t = QRIS.tlv(s);
    if (!t || !t.length || t[t.length - 1][0] !== '63') return { ok: false, err: 'Struktur kode QRIS tidak lengkap.' };
    if (QRIS.crc(s.slice(0, -4)) !== s.slice(-4).toUpperCase()) return { ok: false, err: 'Kode QRIS rusak (CRC tidak cocok). Gunakan gambar yang lebih jelas.' };
    const g = k => (t.find(x => x[0] === k) || [])[1] || '';
    if (g('58') !== 'ID' || g('53') !== '360') return { ok: false, err: 'Bukan QRIS rupiah Indonesia.' };
    if (!g('59')) return { ok: false, err: 'Nama merchant tidak ditemukan di kode QRIS.' };
    const nm = (QRIS.tlv(g('51')) || []).find(x => x[0] === '02');
    const base = t.filter(x => ['54', '55', '56', '57'].indexOf(x[0]) < 0).map(x => x[0] === '01' ? ['01', '11'] : x);
    return { ok: true, nama: g('59'), kota: g('60'), nmid: nm ? nm[1] : '', dinamis: g('01') === '12', payload: QRIS.seal(base) };
  },
  /** QRIS statis + nominal -> QRIS dinamis bernominal. */
  make(payload, nominal) {
    const n = Math.round(Number(nominal)), t = QRIS.tlv(String(payload || ''));
    if (!t || !(n > 0)) return '';
    const a = t.filter(x => ['54', '55', '56', '57', '63'].indexOf(x[0]) < 0).map(x => x[0] === '01' ? ['01', '12'] : x);
    if (!a.some(x => x[0] === '01')) a.splice(1, 0, ['01', '12']);
    let at = a.findIndex(x => x[0] > '54'); if (at < 0) at = a.length;
    a.splice(at, 0, ['54', String(n)]);
    return QRIS.seal(a);
  }
};
/** Muat skrip pustaka sekali saja, hanya saat dibutuhkan. */
const _JS = {};
function loadJs(src) {
  if (!_JS[src]) _JS[src] = new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = src; s.async = true;
    s.onload = () => ok(); s.onerror = () => { delete _JS[src]; no(new Error('Pustaka QR gagal dimuat. Periksa koneksi lalu coba lagi.')); };
    document.head.appendChild(s);
  });
  return _JS[src];
}
const LIB_QR = 'js/vendor/qrcode.min.js?v=202612271400', LIB_JSQR = 'js/vendor/jsQR.min.js?v=202612271400';
const QIMG = {}; /* gambar QR terakhir per form: { data, nominal, nama } */
const QSEQ = {};
const QPEND = {}; /* nominal + teks QRIS per form yang QR-nya digambar saat dibuka */
/** Gambar QRIS dinamis sebagai PNG: nama merchant, nominal, QR, NMID. Dipakai untuk tampilan dan tombol Simpan QR. */
function qrisPng(str, nama, nominal, nmid) {
  const qr = window.qrcode(0, 'M'); qr.addData(str); qr.make();
  const N = qr.getModuleCount(), cell = Math.max(5, Math.floor(520 / (N + 8))), qs = (N + 8) * cell;
  const W = qs + 40, top = 124, H = top + qs + (nmid ? 58 : 36);
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'), font = '"Plus Jakarta Sans",Arial,sans-serif';
  x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.textAlign = 'center'; x.textBaseline = 'alphabetic';
  x.fillStyle = '#0F172A'; x.font = '700 28px ' + font; x.fillText(String(nama || 'QRIS').slice(0, 30), W / 2, 48, W - 32);
  x.fillStyle = '#1D4ED8'; x.font = '800 46px ' + font; x.fillText(rp(nominal), W / 2, 106, W - 32);
  const ox = Math.round((W - qs) / 2) + 4 * cell, oy = top + 4 * cell;
  x.fillStyle = '#000';
  for (let r = 0; r < N; r++) for (let k = 0; k < N; k++) if (qr.isDark(r, k)) x.fillRect(ox + k * cell, oy + r * cell, cell, cell);
  x.fillStyle = '#475569'; x.font = '600 18px ' + font;
  x.fillText('QRIS \u2022 nominal terisi otomatis', W / 2, top + qs + 14, W - 32);
  if (nmid) { x.fillStyle = '#94A3B8'; x.font = '500 15px ' + font; x.fillText('NMID ' + nmid, W / 2, top + qs + 40, W - 32); }
  return c.toDataURL('image/png');
}
/** Tampilkan QRIS dinamis di kotak #{p}-qimg. Nominal 0 = tidak perlu membayar. */
async function qrisPaint(p, nominal, payload) {
  const box = $('#' + p + '-qimg'); if (!box) return;
  const seq = (QSEQ[p] = (QSEQ[p] || 0) + 1), n = Math.round(num(nominal));
  const inf = QRIS.info(payload);
  const sv = $('[data-act="qris-dl"][data-p="' + p + '"]');
  if (!inf.ok) { box.innerHTML = '<span class="xs" style="color:var(--r-tx)">' + esc(inf.err) + '</span>'; return; }
  if (n <= 0) { QIMG[p] = null; if (sv) sv.disabled = true; box.innerHTML = '<div class="qd-free">' + ico('check_circle') + '<b>Tidak perlu membayar</b><span class="xs">Total sudah tertutup voucher.</span></div>'; return; }
  if (QIMG[p] && QIMG[p].nominal === n && QIMG[p].payload === inf.payload && $('img', box)) return;
  if (!$('img', box)) box.innerHTML = '<div class="sk" style="width:100%;aspect-ratio:1/1.12;border-radius:12px"></div>';
  try {
    await loadJs(LIB_QR);
    if (seq !== QSEQ[p] || !document.body.contains(box)) return; /* nominal sudah berubah lagi */
    const data = qrisPng(QRIS.make(inf.payload, n), inf.nama, n, inf.nmid);
    QIMG[p] = { data: data, nominal: n, payload: inf.payload, nama: inf.nama };
    box.innerHTML = '<img src="' + data + '" alt="QRIS ' + esc(inf.nama) + ' sebesar ' + esc(rp(n)) + '">';
    if (sv) sv.disabled = false;
  } catch (e) { box.innerHTML = '<span class="xs" style="color:var(--r-tx)">' + esc(e.message) + '</span>'; }
}
/** Unduh gambar QR (di HP: simpan ke galeri lalu scan dari aplikasi pembayaran). */
function qrisDownload(p) {
  const q = QIMG[p]; if (!q) { toast('QR belum siap.', 'error'); return; }
  const a = document.createElement('a'); a.href = q.data;
  a.download = 'QRIS-' + String(q.nama || 'bayar').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + q.nominal + '.png';
  document.body.appendChild(a); a.click(); a.remove();
  toast('Gambar QR disimpan. Buka aplikasi pembayaran, pilih Scan, lalu ambil dari galeri.', 'success');
}
/** Kartu QRIS untuk pembeli: dinamis bila teks QRIS tersedia, selain itu gambar statis lama. */
function qrisCard(p, payload, staticUrl, nominal) {
  if (payload) return '<div class="qris-card qd"><div class="qd-img" id="' + p + '-qimg"></div>' +
    '<ol class="qd-steps"><li>Scan QR dengan m-banking atau e-wallet. Nominal <b id="' + p + '-qnom">' + rp(nominal) + '</b> sudah terisi, tinggal konfirmasi.</li><li>Membuka dari HP? Tekan <b>Simpan QR</b>, lalu di aplikasi pembayaran pilih Scan dan ambil gambar dari galeri.</li><li>Setelah berhasil, isi ID transaksi dan unggah bukti di bawah.</li></ol>' +
    '<button type="button" class="btn btn-sec s" data-act="qris-dl" data-p="' + p + '" disabled>' + ico('download', 'sm') + 'Simpan QR</button>' +
    '<p class="xs qd-note">QR ikut berubah bila nominal berubah. Bila aplikasi Anda tetap meminta nominal, ketik persis sesuai angka di atas.</p></div>';
  return '<div class="qris-card"><img src="' + esc(staticUrl) + '" alt="Barcode QRIS pembayaran"><p class="sm muted">Scan dengan m-banking atau e-wallet apa pun, bayar sesuai nominal <b id="' + p + '-qnom">' + rp(nominal) + '</b>, lalu unggah bukti pembayaran.</p><a class="btn btn-sec s" href="' + esc(staticUrl) + '" target="_blank" rel="noopener" download>' + ico('download', 'sm') + 'Buka / simpan gambar</a></div>';
}
/** Baca isi QR dari berkas gambar (admin mengunggah QRIS). Dicoba di beberapa ukuran agar foto besar tetap terbaca. */
async function qrisDecodeFile(file) {
  await loadJs(LIB_JSQR);
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('Gambar tidak dapat dibaca.')); i.src = url; });
    const big = Math.max(img.naturalWidth, img.naturalHeight) || 1;
    for (const mx of [1000, 1600, 700, big]) {
      const s = Math.min(1, mx / big), c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * s)); c.height = Math.max(1, Math.round(img.naturalHeight * s));
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
      const r = window.jsQR(x.getImageData(0, 0, c.width, c.height).data, c.width, c.height, { inversionAttempts: 'attemptBoth' });
      if (r && r.data) return r.data;
    }
    throw new Error('Kode QR pada gambar tidak terbaca. Gunakan gambar QRIS asli yang tajam dan tidak terpotong, atau tempel teks QRIS secara manual.');
  } finally { URL.revokeObjectURL(url); }
}

/** Pilihan metode bayar: BCA (teks rekening) atau QRIS. Bila QRIS dinamis aktif, QRIS tampil pertama dan terpilih. */
function payInfo(bank, qris, p, payload, nominal) {
  const dyn = !!(payload && QRIS.info(payload).ok);
  const bankBox = '<div class="note pm-pane' + (dyn ? ' hide' : '') + '" data-pm="bca">' + ico('account_balance') + '<span>' + rich(bank || 'Hubungi admin untuk instruksi pembayaran.') + '</span></div>';
  if (!qris && !dyn) return '<div style="margin-bottom:16px">' + bankBox + '</div>';
  const bBca = '<button type="button" class="' + (dyn ? '' : 'on') + '" data-act="pm" data-m="bca" role="tab">' + ico('account_balance', 'sm') + 'Transfer BCA</button>';
  const bQr = '<button type="button" class="' + (dyn ? 'on' : '') + '" data-act="pm" data-m="qris" role="tab">' + ico('qr_code_2', 'sm') + 'QRIS' + (dyn ? '<span class="pm-tag">nominal otomatis</span>' : '') + '</button>';
  return '<div class="field"><label class="lbl">Metode pembayaran</label><div class="pm-tabs" role="tablist">' + (dyn ? bQr + bBca : bBca + bQr) + '</div></div>' +
    '<div class="pm-box" style="margin-bottom:16px">' + bankBox + '<div class="pm-pane' + (dyn ? '' : ' hide') + '" data-pm="qris">' + qrisCard(p, dyn ? payload : '', qris, nominal) + '</div></div>';
}
/** Metode yang dipilih pengirim: 'qris' atau 'bca'. Menentukan isian "atas nama" atau "ID transaksi". */
function trfMetode(p) { const sel = $('#' + p + '-tm'); if (sel) return sel.value; const on = $('.pm-tabs button.on'); return on && on.dataset.m === 'qris' ? 'qris' : 'bca'; }
function trfSync() {
  ['by', 'bp', 'rs'].forEach(p => {
    const i = $('#' + p + '-tn'); if (!i) return;
    const q = trfMetode(p) === 'qris', l = document.querySelector('label[for="' + p + '-tn"]');
    if (l) l.textContent = q ? 'ID transaksi QRIS' : 'Transfer atas nama (pengirim)';
    i.placeholder = q ? 'ID / No. referensi transaksi di bukti pembayaran' : 'Nama pemilik rekening pengirim';
  });
}
function pmPick(m) {
  $$('.pm-tabs button').forEach(b => b.classList.toggle('on', b.dataset.m === m));
  $$('.pm-pane').forEach(p => p.classList.toggle('hide', p.dataset.pm !== m));
  pmSync(); trfSync();
}
function pmSync() {
  if (!BUYX) return;
  const n = BUYV ? BUYV.total : buyBase(), nm = $('#by-qnom');
  if (nm) nm.textContent = rp(n);
  if ($('#by-qimg')) qrisPaint('by', n, cfgv('QRIS_PAYLOAD'));
}
function buyModal(id, up, res) {
  let ex = (S.pub && S.pub.exams || []).find(e => e.id === id) || (S.pub && S.pub.paket || []).find(e => e.id === id);
  if (up && res) ex = Object.assign({}, ex || {}, { id: res.idUjian, judul: res.judul, hargaPembahasan: res.hargaPembahasan, tampilPembahasan: 'beli' });
  if (!ex) { toast('Ujian tidak ditemukan.', 'error'); return; }
  const pk = !!ex.exams;
  PAYIMG = null; BUYV = null; BUYX = ex; BUYU = up || null;
  const addon = !pk && !up && ex.tampilPembahasan === 'beli' && ex.hargaPembahasan > 0;
  openModal({
    title: pk ? 'Beli paket bundling' : (up ? 'Beli pembahasan soal' : 'Beli akses ujian'), body: '<div class="glass pad" style="padding:14px 16px;margin-bottom:16px"><div class="row between gap"><div><b>' + esc(ex.judul) + '</b><div class="xs muted">' + (pk ? ex.exams.length + ' ujian dalam paket &bull; satu kode akses untuk semuanya' : (up ? 'Kunci jawaban dan pembahasan semua soal' : num(ex.durasi) + ' menit &bull; ' + num(ex.jumlahSoal) + ' soal')) + '</div></div><div style="text-align:right"><b class="tnum" id="by-price" style="font-size:20px;color:var(--pri)">' + rp(up ? ex.hargaPembahasan : ex.harga) + '</b></div></div></div>' +
      (addon ? '<label class="glass pad row gap-s" style="padding:12px 16px;margin-bottom:16px;cursor:pointer;align-items:flex-start"><input type="checkbox" id="by-pb" class="chk" style="margin-top:3px"><span><b>Tambah pembahasan soal</b> <span class="chip chip-blue">+ ' + rp(ex.hargaPembahasan) + '</span><span class="xs muted" style="display:block;margin-top:2px">Kunci jawaban dan penjelasan tiap soal setelah ujian selesai. Tanpa centang, Anda hanya membayar akses ujian (' + rp(ex.harga) + ').</span></span></label>' : '') +
      '<div class="field"><label class="lbl" for="by-v">Kode voucher (opsional)</label><div class="row gap-s"><input class="inp grow" id="by-v" maxlength="7" placeholder="KD-XXXX" autocomplete="off" style="text-transform:uppercase"><button type="button" class="btn btn-sec" data-act="vc-check">Pakai</button></div><div id="by-vr" class="xs" style="margin-top:6px"></div></div>' +
      payInfo(cfgv('BANK_INFO'), cfgv('QRIS_URL'), 'by', cfgv('QRIS_PAYLOAD'), up ? ex.hargaPembahasan : ex.harga) +
      '<input type="hidden" id="by-id" value="' + esc(ex.id) + '">' +
      '<div class="fg2"><div class="field"><label class="lbl" for="by-n">Nama lengkap</label><input class="inp" id="by-n" maxlength="80" value="' + esc(up ? up.nama || '' : '') + '" autocomplete="off"></div><div class="field"><label class="lbl" for="by-w">No. WhatsApp</label><input class="inp" id="by-w" inputmode="tel" maxlength="20" placeholder="08xxxxxxxxxx" value="' + esc(up ? up.wa || '' : '') + '" autocomplete="off"></div></div>' +
      '<div class="field"><label class="lbl" for="by-tn">Transfer atas nama (pengirim)</label><input class="inp" id="by-tn" maxlength="80" placeholder="Nama pemilik rekening pengirim" autocomplete="off"></div><div class="fg2"><div class="field"><label class="lbl" for="by-td">Tanggal transfer</label><input class="inp" id="by-td" type="date" value="' + todayLocal() + '"></div><div class="field"><label class="lbl" for="by-tj">Jam transfer</label><input class="inp" id="by-tj" type="time"></div></div><div class="field"><label class="lbl">Bukti transfer</label>' + proofBox('by', 'Klik untuk memilih gambar bukti transfer (PNG/JPG)') + '</div>',
    foot: '<button class="btn btn-ghost" data-act="modal-close">Batal</button><button class="btn btn-pri" data-act="buy-send">' + ico('send', 'sm') + 'Kirim pembayaran</button>',
    onOpen: () => { pmSync(); trfSync(); }
  });
}
async function sendPayment(btn) {
  const ok = need('by-n', 2) & need('by-w', 9);
  if (!ok) { toast('Lengkapi nama dan nomor WhatsApp.', 'error'); return; }
  const needT = !(BUYV && BUYV.total <= 0);
  if (needT && !(need('by-tn', 2) & need('by-td') & need('by-tj'))) { toast('Isi nama pengirim, tanggal, dan jam transfer.', 'error'); return; }
  if (val('by-v').trim() && (!BUYV || BUYV.kode !== val('by-v').trim().toUpperCase())) { toast('Klik "Pakai" untuk memeriksa kode voucher, atau kosongkan kolomnya.', 'error'); return; }
  const gratis = BUYV && BUYV.total <= 0;
  if (!PAYIMG && !gratis) { toast('Unggah bukti transfer.', 'error'); return; }
  const d = await api('submitPayment', { idUjian: val('by-id'), nama: val('by-n').trim(), wa: val('by-w').trim(), voucher: BUYV ? BUYV.kode : '', upgrade: buyExtra().upgrade, pembahasan: buyExtra().pembahasan, kode: buyExtra().kode, trfMetode: trfMetode('by'), trfNama: val('by-tn').trim(), trfTgl: val('by-td'), trfJam: val('by-tj'), data: PAYIMG ? PAYIMG.data : '', name: PAYIMG ? PAYIMG.name : '', mime: PAYIMG ? PAYIMG.mime : '' }, { anon: true });
  const wa = cfgv('WA_ADMIN');
  $('.m-body').innerHTML = '<div class="empty">' + tile('check_circle', 'green') + '<b style="color:var(--text);font-size:18px">Pembayaran terkirim</b><span class="sm">' + (BUYU ? 'Simpan ID berikut. Setelah admin memverifikasi, buka menu Cek status pembayaran untuk mengambil <b>kode pembahasan</b>. Kode itu membuka hasil ujian dan pembahasan kapan saja.' : 'Simpan ID berikut. Admin akan memverifikasi, lalu kode akses tersedia di menu Cek status pembayaran.') + '</span>' +
    '<div class="row gap-s" style="margin-top:6px"><code style="font-size:20px;font-weight:800;background:var(--tint2);padding:8px 16px;border-radius:12px">' + esc(d.id) + '</code><button class="icon-btn" data-act="copy" data-t="' + esc(d.id) + '" aria-label="Salin ID">' + ico('content_copy') + '</button></div></div>';
  $('.m-foot').innerHTML = (wa ? '<a class="btn btn-sec" target="_blank" rel="noopener" href="' + esc(waLink(wa, 'Halo admin, saya sudah mengirim pembayaran ujian. ID: ' + d.id)) + '">' + ico('chat', 'sm') + 'Konfirmasi via WhatsApp</a>' : '') + '<button class="btn btn-pri" data-act="modal-close">Selesai</button>';
}
function checkPayModal() {
  const last = {};
  openModal({
    title: 'Cek status pembayaran', body: '<div class="fg2"><div class="field"><label class="lbl" for="cp-i">ID pembayaran</label><input class="inp" id="cp-i" placeholder="PAY-XXXXXX" maxlength="20" value="' + esc(last.id || '') + '" style="text-transform:uppercase"></div><div class="field"><label class="lbl" for="cp-w">No. WhatsApp</label><input class="inp" id="cp-w" inputmode="tel" value="' + esc(last.wa || '') + '" data-enter="cp-do"></div></div><div id="cp-res"></div>',
    foot: '<button class="btn btn-ghost" data-act="modal-close">Tutup</button><button class="btn btn-pri" data-act="cp-do">Cek status</button>'
  });
}
async function checkPay() {
  if (!(need('cp-i', 4) & need('cp-w', 9))) { toast('Isi ID pembayaran dan nomor WhatsApp.', 'error'); return; }
  const d = await api('checkPayment', { id: val('cp-i'), wa: val('cp-w') }, { anon: true });
  let h = '<div class="note" style="margin-top:6px">' + ico('info') + '<span>Status: ' + sChip(d.status) + '</span></div>';
  if (d.status === 'disetujui' && d.upgrade) h = '<div class="empty" style="padding:18px">' + tile('verified', 'green') + '<b style="color:var(--text)">Pembayaran pembahasan disetujui</b><span class="sm">Ini <b>kode pembahasan</b> Anda. Masukkan di kolom Kode redeem beranda kapan saja untuk membuka hasil ujian dan pembahasannya.</span><div class="row gap-s"><code style="font-size:20px;font-weight:800;background:var(--tint2);padding:8px 16px;border-radius:12px">' + esc(d.kode) + '</code><button class="icon-btn" data-act="copy" data-t="' + esc(d.kode) + '" aria-label="Salin kode">' + ico('content_copy') + '</button></div><button class="btn btn-pri" data-act="use-code" data-code="' + esc(d.kode) + '">' + ico('visibility', 'sm') + 'Buka hasil &amp; pembahasan sekarang</button></div>';
  else if (d.status === 'disetujui' && d.kode) h = '<div class="empty" style="padding:18px">' + tile('verified', 'green') + '<b style="color:var(--text)">Pembayaran disetujui</b><div class="row gap-s"><code style="font-size:20px;font-weight:800;background:var(--tint2);padding:8px 16px;border-radius:12px">' + esc(d.kode) + '</code><button class="icon-btn" data-act="copy" data-t="' + esc(d.kode) + '" aria-label="Salin kode">' + ico('content_copy') + '</button></div><button class="btn btn-pri" data-act="use-code" data-code="' + esc(d.kode) + '">' + ico('play_arrow', 'sm') + 'Mulai ujian sekarang</button></div>';
  else if (d.status === 'ditolak') {
    PAYIMG = null;
    h += '<div class="note" style="margin-top:10px;background:var(--r-bg);color:var(--r-tx)">' + ico('error') + '<span><b>Pembayaran ditolak.</b> ' + esc(d.catatan || 'Bukti tidak sesuai.') + '</span></div>' +
      '<div style="margin-top:14px"><div class="field"><label class="lbl" for="rs-tm">Metode pembayaran</label><select class="inp" id="rs-tm"><option value="bca">Transfer BCA</option><option value="qris">QRIS</option></select></div><div class="field"><label class="lbl" for="rs-tn">Transfer atas nama (pengirim)</label><input class="inp" id="rs-tn" maxlength="80" placeholder="Nama pemilik rekening pengirim" autocomplete="off"></div><div class="fg2"><div class="field"><label class="lbl" for="rs-td">Tanggal transfer</label><input class="inp" id="rs-td" type="date" value="' + todayLocal() + '"></div><div class="field"><label class="lbl" for="rs-tj">Jam transfer</label><input class="inp" id="rs-tj" type="time"></div></div></div><div class="field"><label class="lbl">Kirim ulang bukti transfer</label>' + proofBox('rs', 'Klik untuk memilih gambar bukti transfer yang benar') + '</div><button class="btn btn-pri" data-act="rs-send">' + ico('send', 'sm') + 'Kirim ulang bukti</button>';
  }
  else h += '<p class="sm muted" style="margin-top:10px">Admin belum memverifikasi pembayaran. Coba cek lagi beberapa saat lagi.</p>';
  $('#cp-res').innerHTML = h;
}

async function resendProof() {
  if (!PAYIMG) { toast('Pilih gambar bukti transfer yang baru.', 'error'); return; }
  if (!(need('rs-tn', 2) & need('rs-td') & need('rs-tj'))) { toast('Isi nama pengirim/ID transaksi, tanggal, dan jam transfer.', 'error'); return; }
  await api('resubmitPayment', { id: val('cp-i'), wa: val('cp-w'), trfMetode: trfMetode('rs'), trfNama: val('rs-tn').trim(), trfTgl: val('rs-td'), trfJam: val('rs-tj'), data: PAYIMG.data, name: PAYIMG.name, mime: PAYIMG.mime }, { anon: true });
  PAYIMG = null;
  $('#cp-res').innerHTML = '<div class="empty" style="padding:18px">' + tile('check_circle', 'green') + '<b style="color:var(--text)">Bukti terkirim ulang</b><span class="sm">Admin akan memverifikasi lagi. Cek status secara berkala dengan ID yang sama untuk mengambil kode redeem.</span></div>';
  toast('Bukti dikirim ulang.', 'success');
}

/* ---------- LOGIN ---------- */
function pageLogin() {
  if (S.user) { go(S.user.role === 'admin' ? 'a-dash' : 'dash'); return; }
  pageHome();
  loginModal();
}
/** Login tampil sebagai popup: tab Portal Siswa / Admin di dalam satu jendela. */
function loginModal() {
  if (S.user) { go(S.user.role === 'admin' ? 'a-dash' : 'dash'); return; }
  const portal = S.params.portal === 'admin' ? 'admin' : 'siswa';
  openModal({
    title: 'Masuk ke ' + appName(), noFocus: true,
    body: '<div class="tc"><div class="seg" role="tablist" style="margin-bottom:16px"><button class="' + (portal === 'siswa' ? 'on' : '') + '" data-act="portal" data-p="siswa" role="tab">' + ico('school', 'sm') + 'Portal Siswa</button><button class="' + (portal === 'admin' ? 'on' : '') + '" data-act="portal" data-p="admin" role="tab">' + ico('admin_panel_settings', 'sm') + 'Admin</button></div>' +
      '<p class="muted sm" style="margin:0 0 16px">' + (portal === 'admin' ? 'Masuk untuk mengelola siswa, absensi, tagihan, dan ujian.' : 'Masuk untuk melihat absensi, tagihan, dan latihan soal TKA.') + '</p></div>' +
      '<form data-submit="login" autocomplete="on">' +
      '<div class="field"><label class="lbl" for="lg-u">Username</label><input class="inp" id="lg-u" name="username" data-keep="1" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="username"></div>' +
      '<div class="field"><label class="lbl" for="lg-p">Password</label><div class="pw"><input class="inp" id="lg-p" name="password" type="password" autocomplete="current-password" placeholder="Password" style="padding-right:48px"><button type="button" class="icon-btn tg" data-act="pw-toggle" aria-label="Tampilkan password">' + ico('visibility') + '</button></div></div>' +
      '<label class="row gap-s sm" style="margin:4px 0 18px;cursor:pointer"><input type="checkbox" id="lg-r"> Ingat saya di perangkat ini</label>' +
      '<button class="btn btn-pri block" type="submit" id="lg-btn">Masuk ke Portal ' + ico('arrow_forward', 'sm') + '</button></form>' +
      '<div class="note" style="margin-top:16px">' + ico('verified_user') + '<span>Akses khusus siswa terdaftar dan admin. Peserta umum tidak perlu login: cukup coba trial atau masukkan kode redeem di halaman Simulasi Tes.</span></div>',
    onOpen: () => { if (!(window.matchMedia && matchMedia('(pointer:coarse)').matches)) setTimeout(() => { const u = $('#lg-u'); if (u) u.focus(); }, 80); }
  });
}
async function doLogin(btn) {
  const u = val('lg-u').trim(), p = val('lg-p');
  const ok = mark('lg-u', !u) & mark('lg-p', !p);
  if (!ok) { toast('Isi username dan password.', 'error'); return; }
  const d = await api('login', { username: u, password: p, portal: S.params.portal === 'admin' ? 'admin' : 'siswa' }, { anon: true });
  S.token = d.token; S.user = d.user; try { sessionStorage.setItem('pf_me', JSON.stringify(d.user)); } catch (e) { /* abaikan */ }
  tok.set(d.token, !!($('#lg-r') && $('#lg-r').checked));
  Object.keys(d.pre || {}).forEach(k => { if (d.pre[k] !== null) cache[k] = { data: d.pre[k], t: Date.now() }; }); /* login sekaligus membawa data halaman awal */
  closeModal();
  toast('Selamat datang, ' + d.user.nama + '!', 'success');
  go(d.user.role === 'admin' ? 'a-dash' : 'dash');
}

/* =====================================================================
   SISWA: dashboard, CBT (ujian), hasil + pembahasan
   ===================================================================== */
function greet() { const h = new Date().getHours(); return h < 11 ? 'Selamat pagi' : (h < 15 ? 'Selamat siang' : (h < 18 ? 'Selamat sore' : 'Selamat malam')); }

/* ---------- INVOICE TAGIHAN ---------- */
/** Blok tanda tangan invoice lunas: tanda tangan + stempel bila diunggah admin; bila belum ada, kolom dibiarkan kosong untuk tanda tangan manual. */
function invSign(r, d) {
  const tgl = fmtDate(r.tglBayar || new Date().toISOString()), nm = d.admin || d.adminNama || 'Admin ' + appName();
  if (!d.ttd && !d.stempel) return '';
  return '<div class="inv-sign"><div>Hormat kami,</div><div class="inv-sigbox">' + (d.stempel ? '<img class="inv-stamp" src="' + esc(d.stempel) + '" alt="Stempel">' : '') + (d.ttd ? '<img class="inv-ttd" src="' + esc(d.ttd) + '" alt="Tanda tangan">' : '') + '</div><div class="inv-line"></div><b>' + esc(nm) + '</b><span class="xs">' + esc(tgl) + '</span></div>';
}
/** Catatan pembayaran di invoice: metode, ID transaksi QRIS atau nama pengirim, tanggal dan jam transfer. */
function invPayRec(r) {
  if (!r.trfNama && !r.trfTgl) return '';
  const q = r.trfMetode === 'qris';
  return '<div class="inv-pay" style="margin-top:10px"><b>Catatan pembayaran</b><div>Metode: <b>' + (q ? 'QRIS' : 'Transfer BCA') + '</b></div>' +
    (r.trfNama ? '<div>' + (q ? 'ID transaksi QRIS' : 'Atas nama pengirim') + ': <b>' + esc(r.trfNama) + '</b></div>' : '') +
    (r.trfTgl ? '<div>Waktu transfer: <b>' + esc(fmtDate(r.trfTgl)) + (r.trfJam ? ', ' + esc(r.trfJam) : '') + '</b></div>' : '') + '</div>';
}
function invoiceHtml(r, d) {
  const p = d.profile, no = 'INV-' + String(r.bulan).replace('-', '') + '-' + String(r.id).replace(/[^A-Za-z0-9]/g, '').slice(-4).toUpperCase();
  const lunas = r.status === 'lunas';
  const lines = [['SPP ' + monthLabel(r.bulan), r.spp]].concat((r.rincian || []).map(x => [x.k, x.n])).filter(x => x[1] > 0 || r.rincian.length === 0);
  if (r.diskon > 0) lines.push(['Diskon' + (r.diskonTipe === 'persen' ? ' (' + r.diskonNilai + '%)' : ''), -r.diskon]);
  return '<div class="inv' + (lunas ? ' paid' : '') + '"><div class="inv-top"><div><div class="inv-brand">' + esc(appName()) + '</div><div class="inv-sub">Les Privat Matematika</div></div><div class="inv-r"><div class="inv-t">INVOICE</div><div class="inv-sub">' + esc(no) + '</div></div></div>' +
    '<div class="inv-meta"><div><span>Ditagihkan kepada</span><b>' + esc(p.nama) + '</b><em>' + esc(p.jenjang) + (p.kelas ? ' Kelas ' + esc(p.kelas) : '') + '</em></div><div><span>Tanggal terbit</span><b>' + esc(fmtDate(r.createdAt || new Date().toISOString())) + '</b><span style="margin-top:8px">Periode</span><b>' + esc(monthLabel(r.bulan)) + '</b></div><div><span>Status</span><b class="inv-st">' + (lunas ? 'LUNAS' : 'BELUM DIBAYAR') + '</b>' + (lunas && r.tglBayar ? '<em>Dibayar ' + esc(fmtDate(r.tglBayar)) + '</em>' : '') + '</div></div>' +
    '<table class="inv-tb"><thead><tr><th>Keterangan</th><th style="text-align:right">Jumlah</th></tr></thead><tbody>' + lines.map(x => '<tr><td>' + esc(x[0]) + '</td><td style="text-align:right">' + (x[1] < 0 ? '- ' + rp(-x[1]) : rp(x[1])) + '</td></tr>').join('') + '</tbody><tfoot><tr><td>Total</td><td style="text-align:right">' + rp(r.nominal) + '</td></tr></tfoot></table>' +
    (r.catatan ? '<p class="inv-note">Catatan: ' + esc(r.catatan) + '</p>' : '') +
    (lunas ? '<p class="inv-note">Terima kasih, tagihan ini sudah lunas.</p>' + invPayRec(r) + invSign(r, d) : '<div class="inv-pay"><b>Cara pembayaran</b>' + (r.trfMetode === 'qris' ? '<div>Pembayaran melalui <b>QRIS</b> (scan kode QRIS).</div>' : '<div>' + rich(d.bankInfo || 'Hubungi admin untuk instruksi pembayaran.') + '</div>') + '</div>' + invPayRec(r)) + '</div>';
}
/** Ambil data invoice: dari dashboard siswa, atau dari daftar tagihan bila admin yang membuka. */
function cfgAdm(k) { return (cache.cfg && cache.cfg.data && cache.cfg.data[k]) || ''; }
function imgsReady(root, ms) {
  const im = Array.from(root.querySelectorAll('img')).filter(i => !(i.complete && i.naturalWidth));
  if (!im.length) return Promise.resolve();
  return Promise.race([Promise.all(im.map(i => new Promise(r => { i.addEventListener('load', r, { once: true }); i.addEventListener('error', r, { once: true }); }))), new Promise(r => setTimeout(r, ms || 8000))]);
}
function invData(id) {
  if (S.user && S.user.role === 'admin') {
    const r = cache.blist && cache.blist.data.find(x => x.id === id); if (!r) return null;
    return { r: r, d: { profile: { nama: r.nama, jenjang: r.jenjang, kelas: r.kelas }, bankInfo: '', admin: S.user.nama, ttd: cfgAdm('TTD_URL'), stempel: cfgAdm('STEMPEL_URL') } };
  }
  const d = cache.sdash && cache.sdash.data, r = d && d.bills.rows.find(x => x.id === id);
  return r ? { r: r, d: d } : null;
}
async function needCfg() { if (S.user && S.user.role === 'admin' && !cache.cfg) { try { cache.cfg = { data: await api('configGet', {}) }; } catch (e) {} } }
async function invoiceOpen(id) {
  await needCfg();
  const x = invData(id); if (!x) return; const r = x.r, d = x.d;
  openModal({ title: 'Invoice tagihan', wide: true, body: invoiceHtml(r, d), foot: '<button class="btn btn-ghost" data-act="modal-close">Tutup</button><button class="btn btn-pri" data-act="inv-print" data-id="' + esc(id) + '">' + ico('print', 'sm') + 'Cetak / Simpan PDF</button>' });
}
async function invoicePrint(id) {
  await needCfg();
  const x = invData(id); if (!x) return; const r = x.r, d = x.d;
  const box = document.createElement('div'); box.id = 'inv-print'; box.innerHTML = invoiceHtml(r, d); document.body.appendChild(box);
  document.body.classList.add('print-inv');
  const done = () => { document.body.classList.remove('print-inv'); box.remove(); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done); await imgsReady(box); window.print(); setTimeout(() => { if ($('#inv-print')) done(); }, 60000);
}
function proofModal(id) {
  const d = cache.sdash && cache.sdash.data, r = d && d.bills.rows.find(x => x.id === id); if (!r) return;
  PAYIMG = null;
  const dyn = !!(d.qrisPayload && QRIS.info(d.qrisPayload).ok), adaQ = dyn || !!d.qris;
  QPEND.bp = dyn ? { n: num(r.nominal), payload: d.qrisPayload } : null;
  openModal({
    title: 'Upload bukti pembayaran', noFocus: dyn, body: '<input type="hidden" id="bp-id" value="' + esc(id) + '"><div class="glass pad" style="padding:14px 16px;margin-bottom:14px"><div class="row between gap"><div><b>Tagihan ' + esc(monthLabel(r.bulan)) + '</b><div class="xs muted">' + (d.bankInfo ? rich(d.bankInfo) : 'Transfer sesuai instruksi admin.') + '</div></div><b class="tnum" style="font-size:20px;color:var(--pri)">' + rp(r.nominal) + '</b></div></div>' + (adaQ ? '<details class="qris-det"' + (dyn ? ' open' : '') + '><summary data-act="qris-open" data-p="bp">' + ico('qr_code_2', 'sm') + (dyn ? ' Bayar dengan QRIS (nominal ' + rp(r.nominal) + ' terisi otomatis)' : ' Bayar dengan QRIS') + '</summary>' + qrisCard('bp', dyn ? d.qrisPayload : '', d.qris, r.nominal) + '</details>' : '') +
      (r.status === 'menunggu' ? '<p class="sm muted" style="margin-bottom:10px">Bukti sebelumnya masih menunggu verifikasi. Mengunggah bukti baru akan menggantikannya.</p>' : '') +
      (adaQ ? '<div class="field"><label class="lbl" for="bp-tm">Metode pembayaran yang Anda gunakan</label><select class="inp" id="bp-tm"><option value="bca">Transfer BCA</option><option value="qris"' + (dyn ? ' selected' : '') + '>Scan QRIS</option></select></div>' : '') +
      '<div class="field"><label class="lbl" for="bp-tn">Transfer atas nama (pengirim)</label><input class="inp" id="bp-tn" maxlength="80" placeholder="Nama pemilik rekening pengirim" autocomplete="off"></div><div class="fg2"><div class="field"><label class="lbl" for="bp-td">Tanggal transfer</label><input class="inp" id="bp-td" type="date" value="' + todayLocal() + '"></div><div class="field"><label class="lbl" for="bp-tj">Jam transfer</label><input class="inp" id="bp-tj" type="time"></div></div>' + '<div class="field"><label class="lbl">Bukti transfer</label>' + proofBox('bp', 'Klik untuk memilih gambar bukti transfer (PNG/JPG)') + '</div>',
    foot: '<button class="btn btn-ghost" data-act="modal-close">Batal</button><button class="btn btn-pri" data-act="bp-send">' + ico('send', 'sm') + 'Kirim bukti</button>',
    onOpen: () => { if (QPEND.bp) qrisPaint('bp', QPEND.bp.n, QPEND.bp.payload); trfSync(); }
  });
}
async function sendProof() {
  if (!PAYIMG) { toast('Pilih gambar bukti transfer.', 'error'); return; }
  const okT = need('bp-tn', 2) & need('bp-td') & need('bp-tj');
  if (!okT) { toast('Isi nama pengirim, tanggal, dan jam transfer.', 'error'); return; }
  await api('billingProof', { id: val('bp-id'), trfMetode: trfMetode('bp'), trfNama: val('bp-tn').trim(), trfTgl: val('bp-td'), trfJam: val('bp-tj'), data: PAYIMG.data, name: PAYIMG.name, mime: PAYIMG.mime });
  PAYIMG = null; bust('sdash'); closeModal(); toast('Bukti terkirim. Menunggu verifikasi admin.', 'success');
  if (S.route === 'dash') pageDash();
}
function pageDash() {
  if (!S.user) { go('login'); return; }
  if (S.user.role !== 'siswa') { go('a-dash'); return; }
  if (!cache.sdash) setApp('<div class="wrap page">' + skel(1, 110) + skel(1, 40) + '<div class="grid g3">' + skel(3, 150) + '</div></div>');
  swr('sdash', 'studentDash', {}, d => { if (S.route === 'dash') jagaFokus(['sx-q'], () => setApp(dashHtml(d))); })
    .catch(e => { if (!cache.sdash && S.route === 'dash') setApp(errBox(e.message, 'retry-dash')); });
}
function dashHtml(d) {
  const p = d.profile, a = d.attendance, b = d.bills, tab = S.st.tab;
  const tabs = [['overview', 'dashboard', 'Ringkasan', ''], ['attendance', 'event_available', 'Absensi', '<span class="cnt">' + a.rate + '%</span>'], ['bills', 'receipt_long', 'Tagihan', b.unpaidCount ? '<span class="dot"></span>' : ''], ['testi', 'rate_review', 'Testimoni', (!d.testi || d.testi.status !== 'tampil') ? (d.testi && d.testi.status === 'menunggu' ? '<span class="cnt" style="background:var(--a-bg);color:var(--a-tx)">Menunggu</span>' : '<span class="dot"></span>') : ''], ['exams', 'quiz', 'Latihan', '<span class="cnt">' + d.exams.length + '</span>']]
    .map(t => '<button class="' + (tab === t[0] ? 'on' : '') + '" data-act="dtab" data-t="' + t[0] + '" role="tab">' + ico(t[1], 'sm') + t[2] + ' ' + t[3] + '</button>').join('');
  const wa = d.waAdmin ? waLink(d.waAdmin, 'Halo admin, saya ' + p.nama + ' (' + p.jenjang + ' kelas ' + p.kelas + ').') : '';
  return '<div class="wrap page">' +
    '<div class="row between wrapf gap" style="margin:8px 0 18px"><div><h1 style="font-size:28px;font-weight:800;letter-spacing:-.02em">' + greet() + ', <span class="hl">' + esc(String(p.nama).split(' ')[0]) + '</span></h1><p class="muted">Ringkasan absensi, tagihan, dan latihan soal TKA Anda.</p></div>' +
    '<div class="row gap-s wrapf">' + (wa ? '<a class="btn btn-pri s" target="_blank" rel="noopener" href="' + esc(wa) + '">' + ico('chat', 'sm') + 'Hubungi Admin</a>' : '') + '</div></div>' +
    '<div class="dash-lay"><div class="tabs v" role="tablist">' + tabs + '</div><div class="dash-main">' + dashTab(d, tab) + '</div></div></div>';
}
function dashTab(d, tab) {
  const a = d.attendance, b = d.bills;
  if (tab === 'attendance') {
    return '<div class="grid g4" style="margin-bottom:20px">' + [['Hadir', a.hadir, 'green', 'check_circle'], ['Izin', a.izin, 'blue', 'event_note'], ['Sakit', a.sakit, 'amber', 'medical_services'], ['Alfa', a.alfa, 'red', 'person_off']].map(x => '<div class="glass stat-card"><div class="row between"><span class="k">' + x[0] + '</span>' + tile(x[3], x[2]) + '</div><div class="v">' + x[1] + '</div></div>').join('') + '</div>' +
      '<div class="glass pad"><div class="row between wrapf gap" style="margin-bottom:12px"><h3 style="font-size:18px">Riwayat Kehadiran</h3>' + chip('Kehadiran ' + a.rate + '%', a.rate >= 80 ? 'green' : 'amber') + '</div>' +
      (a.rows.length ? '<div class="tw"><table class="tbl"><thead><tr><th>Tanggal</th><th>Status</th><th>Catatan</th></tr></thead><tbody>' + a.rows.map(r => '<tr><td>' + esc(fmtDateLong(r.tanggal)) + '</td><td>' + sChip(r.status) + '</td><td class="muted">' + esc(r.catatan || '-') + '</td></tr>').join('') + '</tbody></table></div>' : empty('event_busy', 'Belum ada data absensi', 'Absensi akan tampil setelah admin mencatatnya.')) + '</div>';
  }
  if (tab === 'bills') {
    const wa = d.waAdmin ? waLink(d.waAdmin, 'Halo admin, saya ' + d.profile.nama + ' ingin konfirmasi pembayaran tagihan les.') : '';
    return '<div class="glass banner"><span class="tile ' + (b.unpaidCount ? 'amber' : 'green') + '">' + ico(b.unpaidCount ? 'pending_actions' : 'task_alt') + '</span><div class="grow"><b>' + (b.unpaidCount ? rp(b.unpaidTotal) + ' belum dibayar' : 'Semua tagihan sudah lunas') + '</b><div class="sm muted">' + (b.unpaidCount ? b.unpaidCount + ' tagihan menunggu pembayaran. ' + rich(d.bankInfo || '') : 'Terima kasih sudah membayar tepat waktu.') + '</div></div>' + (b.unpaidCount && wa ? '<a class="btn btn-pri s" target="_blank" rel="noopener" href="' + esc(wa) + '">' + ico('chat', 'sm') + 'Konfirmasi pembayaran</a>' : '') + '</div>' +
      '<div class="glass pad"><h3 style="font-size:18px;margin-bottom:12px">Tagihan Bulanan</h3>' + (b.rows.length ? '<div class="tw"><table class="tbl"><thead><tr><th>Bulan</th><th>Nominal</th><th>Status</th><th>Tgl. bayar</th><th>Atas nama / ID transaksi</th><th>Tgl. transfer</th><th>Jam transfer</th><th></th></tr></thead><tbody>' + b.rows.map(r => '<tr><td><b>' + esc(monthLabel(r.bulan)) + '</b></td><td class="tnum"><b>' + rp(r.nominal) + '</b>' + billDetail(r) + '</td><td>' + sChip(r.status) + (r.tolak && r.status === 'belum' ? '<div class="xs" style="color:var(--r-tx);margin-top:4px">Bukti ditolak: ' + esc(r.tolak) + '</div>' : '') + '</td><td class="muted">' + (r.tglBayar ? esc(fmtDate(r.tglBayar)) : '-') + '</td>' + '<td class="sm">' + (r.trfNama ? esc((r.trfMetode === 'qris' ? 'ID: ' : '') + r.trfNama) : '<span class="muted">-</span>') + '</td><td class="sm tnum">' + (r.trfTgl ? esc(fmtDate(r.trfTgl)) : '<span class="muted">-</span>') + '</td><td class="sm tnum">' + (r.trfJam ? esc(r.trfJam) : '<span class="muted">-</span>') + '</td>' + '<td><div class="acts">' + (r.status !== 'lunas' ? '<button class="btn btn-pri s" data-act="bp-open" data-id="' + esc(r.id) + '">' + ico('upload', 'sm') + (r.status === 'menunggu' ? 'Ganti bukti' : 'Upload bukti') + '</button>' : '') + (r.buktiUrl ? '<button class="icon-btn" data-act="view-proof" data-url="' + esc(r.buktiUrl) + '" aria-label="Lihat bukti" title="Lihat bukti">' + ico('image') + '</button>' : '') + '<button class="btn btn-sec s" data-act="inv-open" data-id="' + esc(r.id) + '">' + ico('receipt_long', 'sm') + 'Invoice</button></div></td></tr>').join('') + '</tbody></table></div>' : empty('receipt_long', 'Belum ada tagihan', 'Tagihan bulanan akan tampil di sini.')) + '</div>';
  }
  if (tab === 'testi') {
    const t = d.testi, p = d.profile;
    const hid = t && t.status === 'tidak', wait = t && t.status === 'menunggu';
    const stat = !t ? '' : wait ? '<div class="note" style="margin-bottom:14px;background:var(--a-bg);color:var(--a-tx);font-size:14px">' + ico('hourglass_top') + '<span><b>Status: Menunggu persetujuan admin.</b> Testimoni Anda sudah terkirim, tetapi belum tampil di beranda sampai admin menyetujuinya.</span></div>' : hid ? '<div class="note" style="margin-bottom:14px;background:var(--r-bg);color:var(--r-tx);font-size:14px">' + ico('visibility_off') + '<span><b>Status: Tidak ditampilkan.</b> Admin belum menyetujui atau menyembunyikan testimoni ini. Ubah isinya lalu kirim ulang untuk ditinjau lagi.</span></div>' : '<div class="note" style="margin-bottom:14px;background:var(--g-bg);color:var(--g-tx);font-size:14px">' + ico('check_circle') + '<span><b>Status: Disetujui.</b> Testimoni Anda tampil di beranda.</span></div>';
    const form = '<div class="glass pad">' + stat + '<h3 class="row gap-s" style="font-size:18px;margin-bottom:6px">' + ico('rate_review') + 'Testimoni Anda</h3><p class="sm muted" style="margin-bottom:14px">Ceritakan alasan Anda les di ' + esc(appName()) + '. Testimoni tampil di halaman beranda dengan nama dan kelas Anda.</p>' +
      '<div class="note" style="margin-bottom:14px">' + ico('badge') + '<span>Akan tampil sebagai <b>' + esc(p.nama) + '</b> &bull; ' + esc(p.jenjang) + (p.kelas ? ' Kelas ' + esc(p.kelas) : '') + (p.program ? ' ' + esc(p.program) : '') + '</span></div>' +
      '<div class="field"><label class="lbl">Penilaian Anda</label><div class="star-pick" id="ts-st" data-n="' + (t ? t.bintang : 0) + '" role="radiogroup" aria-label="Pilih bintang">' + [1, 2, 3, 4, 5].map(i => '<button type="button" class="' + (t && i <= t.bintang ? 'on' : '') + '" data-act="star" data-n="' + i + '" role="radio" aria-label="' + i + ' bintang">&#9733;</button>').join('') + '</div></div><div class="field"><label class="lbl" for="ts-i">Alasan les di ' + esc(appName()) + '</label><textarea class="inp" id="ts-i" rows="6" maxlength="400" placeholder="mis. Penjelasannya sabar dan mudah dipahami, nilai matematika saya naik...">' + esc(t ? t.isi : '') + '</textarea><div class="xs muted" style="text-align:right;margin-top:4px"><span id="ts-n">' + (t ? t.isi.length : 0) + '</span>/400</div></div>' +
      '<div class="row gap-s wrapf"><button class="btn btn-pri" data-act="testi-save">' + ico('send', 'sm') + (t ? 'Perbarui testimoni' : 'Kirim testimoni') + '</button>' + (t ? '<button class="btn btn-sec" style="color:var(--r-tx)" data-act="testi-del">' + ico('delete', 'sm') + 'Hapus</button>' : '') + '</div></div>';
    const prev = '<div class="glass pad"><h3 class="row gap-s" style="font-size:18px;margin-bottom:6px">' + ico('visibility') + 'Tampilan di beranda</h3>' +
      (wait ? '<div class="note" style="margin-bottom:12px;background:var(--a-bg);color:var(--a-tx)">' + ico('hourglass_top') + '<span><b>Menunggu persetujuan admin.</b> Testimoni belum tampil di beranda sampai admin menyetujuinya.</span></div>' : '') +
      (hid ? '<div class="note" style="margin-bottom:12px;background:var(--a-bg);color:var(--a-tx)">' + ico('visibility_off') + '<span><b>Testimoni Anda tidak disetujui/disembunyikan admin</b> sehingga tidak tampil di beranda. Ubah isinya lalu kirim ulang untuk ditinjau lagi.</span></div>' : '') +
      (t ? '<div class="glass testi' + (hid || wait ? ' is-hid' : '') + '" style="box-shadow:none;border:1px solid var(--border)"><div class="q">&ldquo;</div>' + (t.bintang ? stars(t.bintang) : '') + '<p>' + esc(t.isi) + '</p><div class="who"><span class="av">' + esc(String(p.nama).trim().charAt(0).toUpperCase()) + '</span><div><b>' + esc(p.nama) + '</b><div class="xs muted">' + esc(t.kelas || '') + '</div></div></div></div>' +
        (wait ? '<span class="hid-badge">' + ico('hourglass_top', 'sm') + 'Menunggu persetujuan admin</span>' : hid ? '<span class="hid-badge">' + ico('visibility_off', 'sm') + 'Disembunyikan admin</span>' : '<div style="margin-top:10px">' + chip('Tampil di beranda', 'green') + '</div>')
        : '<p class="sm muted">Belum ada testimoni. Setelah Anda mengirim, tampilannya muncul di sini.</p>') + '</div>';
    return '<div class="tg"><div>' + form + '</div><div class="tg-r">' + prev + '</div></div>';
  }
  if (tab === 'exams') {
    return sxTab(d) + historyCard(d, true);
  }
  /* ringkasan */
  const avg = d.history.length ? Math.round(d.history.reduce((s, h) => s + h.skor, 0) / d.history.length * 10) / 10 : null;
  const feat = d.exams.find(e => !e.attempts && !noSoal(e)) || d.exams.find(e => !noSoal(e)) || d.exams[0];
  return '<div class="grid g3">' +
    '<div class="glass stat-card"><div class="row between"><span class="k">Tingkat Kehadiran</span>' + tile('event_available', 'blue') + '</div><div class="v">' + a.rate + '%</div><div class="bar"><i style="width:' + Math.min(100, a.rate) + '%"></i></div><p class="sm muted" style="margin-top:10px">' + a.hadir + ' dari ' + a.total + ' pertemuan hadir &bull; ' + a.izin + ' izin</p></div>' +
    '<div class="glass stat-card"><div class="row between"><span class="k">Tagihan Belum Dibayar</span>' + (b.unpaidCount ? chip('Perlu dibayar', 'red') : chip('Lunas', 'green')) + '</div><div class="v" style="color:' + (b.unpaidCount ? 'var(--r-tx)' : 'var(--g-tx)') + '">' + rp(b.unpaidTotal) + '</div><div class="row between"><span class="sm muted">' + b.unpaidCount + ' tagihan</span><button class="btn btn-ghost s" data-act="dtab" data-t="bills">Lihat tagihan ' + ico('arrow_forward', 'sm') + '</button></div></div>' +
    '<div class="glass stat-card"><div class="row between"><span class="k">Latihan Tersedia</span>' + tile('quiz', 'teal') + '</div><div class="v">' + d.exams.length + ' <span style="font-size:16px" class="muted">paket</span></div><div class="row between"><span class="sm muted">' + (avg != null ? 'Rata-rata skor ' + avg : 'Belum ada nilai') + '</span><button class="btn btn-ghost s" data-act="dtab" data-t="exams">Lihat semua ' + ico('arrow_forward', 'sm') + '</button></div></div></div>' +
    '<div class="split mt"><div class="glass pad"><div class="row between" style="margin-bottom:10px"><h3 style="font-size:18px" class="row gap-s">' + ico('event_note') + 'Kehadiran Terbaru</h3><button class="btn btn-ghost s" data-act="dtab" data-t="attendance">Semua ' + ico('arrow_forward', 'sm') + '</button></div>' +
    (a.rows.length ? a.rows.slice(0, 5).map(r => '<div class="notice row between gap"><div><b>' + esc(fmtDateLong(r.tanggal)) + '</b><div class="xs muted">' + esc(r.catatan || 'Les privat matematika') + '</div></div>' + sChip(r.status) + '</div>').join('') : empty('event_busy', 'Belum ada absensi', 'Absensi akan tampil setelah admin mencatatnya.')) + '</div>' +
    '<div>' + (feat ? '<div class="glass pad" style="background:linear-gradient(160deg,var(--tint2),var(--card))"><div class="row between">' + chip(feat.attempts ? 'Ulangi latihan' : 'Latihan berikutnya', 'blue') + ico('timer') + '</div><h3 style="font-size:20px;margin:12px 0 6px">' + esc(feat.judul) + '</h3><p class="sm muted">' + esc(feat.deskripsi || 'Simulasi TKA dengan penilaian otomatis.') + '</p><div class="meta3"><div><span>Durasi</span><b>' + feat.durasi + ' mnt</b></div><div><span>Soal</span><b>' + feat.jumlahSoal + '</b></div><div><span>Skor terakhir</span><b>' + (feat.lastScore != null ? feat.lastScore : '-') + '</b></div></div>' + (noSoal(feat) ? soonBtn('block') : '<button class="btn btn-pri block" data-act="start" data-id="' + esc(feat.id) + '">' + ico('play_arrow', 'sm') + (feat.attempts ? 'Ulangi sekarang' : 'Mulai latihan') + '</button>') + '<p class="xs muted tc" style="margin-top:8px">Jawaban tersimpan otomatis selama ujian</p></div>' : '<div class="glass pad">' + empty('quiz', 'Belum ada latihan', 'Latihan soal akan tampil di sini.') + '</div>') +
    historyCard(d, false) + '</div></div>';
}
function historyCard(d, wide) {
  const rows = d.history.slice(0, wide ? 30 : 4);
  return '<div class="glass pad' + (wide ? ' mt' : '') + '" style="' + (wide ? '' : 'margin-top:24px') + '"><div class="row between wrapf gap" style="margin-bottom:8px"><h3 style="font-size:18px" class="row gap-s">' + ico('history') + 'Riwayat Latihan</h3>' + (d.history.length ? '<button class="btn btn-ghost s" style="color:var(--r-tx)" data-act="hist-del-all">' + ico('delete_sweep', 'sm') + 'Hapus semua</button>' : '') + '</div>' +
    (rows.length ? rows.map(h => '<div class="notice row between gap"><div><b>' + esc(h.judul) + '</b><div class="xs muted">' + esc(fmtDateTime(h.selesai)) + '</div></div><div class="row gap-s"><b class="tnum" style="color:var(--pri);font-size:18px">' + h.skor + '</b><button class="btn btn-sec s" data-act="open-result" data-sid="' + esc(h.sid) + '">Pembahasan</button><button class="icon-btn danger" data-act="hist-del" data-sid="' + esc(h.sid) + '" aria-label="Hapus riwayat">' + ico('delete') + '</button></div></div>').join('') : '<p class="sm muted" style="padding:10px 0">Belum ada riwayat. Mulai latihan pertama Anda.</p>') + '</div>';
}
async function delHistory(all, sid) {
  const ok = await confirmBox(all ? 'Hapus <b>semua</b> riwayat latihan Anda? Tindakan ini tidak dapat dibatalkan.' : 'Hapus riwayat latihan ini? Tindakan ini tidak dapat dibatalkan.', all ? 'Hapus semua' : 'Hapus', true, 'Hapus riwayat');
  if (!ok) return;
  await api('studentResultDelete', all ? { all: true } : { sids: [sid] });
  bust('sdash'); toast('Riwayat dihapus.', 'success');
  pageDash();
}
function pwModal() {
  openModal({
    title: 'Ganti password', body: '<div class="field"><label class="lbl" for="pw-o">Password lama</label><input class="inp" id="pw-o" type="password" autocomplete="current-password"></div><div class="field"><label class="lbl" for="pw-n">Password baru (min. 6 karakter)</label><input class="inp" id="pw-n" type="password" autocomplete="new-password"></div><div class="field"><label class="lbl" for="pw-c">Ulangi password baru</label><input class="inp" id="pw-c" type="password" autocomplete="new-password" data-enter="pw-save"></div>',
    foot: '<button class="btn btn-ghost" data-act="modal-close">Batal</button><button class="btn btn-pri" data-act="pw-save">Simpan</button>'
  });
}
async function savePw() {
  const ok = need('pw-o') & need('pw-n', 6) & mark('pw-c', val('pw-c') !== val('pw-n'));
  if (!ok) { toast('Periksa isian. Password baru minimal 6 karakter dan harus sama.', 'error'); return; }
  await api('changePassword', { oldPassword: val('pw-o'), newPassword: val('pw-n') });
  closeModal(); toast('Password berhasil diganti.', 'success');
}
async function doLogout() {
  try { await api('logout', {}, { silent: true }); } catch (e) { /* abaikan */ }
  S.token = ''; S.user = null; tok.clear(); ls.del('pf_route'); persistClear(); Object.keys(cache).forEach(k => { if (k !== 'pub') delete cache[k]; });
  go('home'); toast('Anda telah keluar.', 'info');
}
function authLost() {
  if (!S.user && !S.token) return;
  S.token = ''; S.user = null; tok.clear(); ls.del('pf_route'); persistClear(); C = null;
  toast('Sesi berakhir, silakan login kembali.', 'warn'); go('login');
}

/* ---------- CBT ---------- */
let C = null;
const FS = [0.9, 1, 1.15, 1.3];
function fullAnswered(q) { const a = String(C.ans[q.id] || ''); if (q.tipe === 'bs') return (q.pernyataan || []).length > 0 && bsAns(q).every(x => x !== '-'); return !!a.length; }
function answered(q) { const a = String(C.ans[q.id] || ''); return q.tipe === 'bs' ? /[BS]/.test(a) : !!a.length; }
function bsAns(q) { const a = String(C.ans[q.id] || '').split(','); return (q.pernyataan || []).map((_, i) => a[i] === 'B' || a[i] === 'S' ? a[i] : '-'); }
function bsPick(i, v) {
  const q = C && C.qs[C.cur]; if (!q || q.tipe !== 'bs') return;
  const a = bsAns(q); a[i] = a[i] === v ? '-' : v;
  C.ans[q.id] = a.some(x => x !== '-') ? a.join(',') : '';
  C.dirty = true; if (!C.preview) ls.setJ('pf_ans_' + C.sid, C.ans); queueSave();
  $$('#cbt-main .bs-c[data-i="' + i + '"]').forEach(b => { const on = b.dataset.v === a[i]; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
  $('#cbt-map').innerHTML = cbtMap();
}
function bsTable(q, ans, key) {
  return '<div class="bs-wrap"><table class="bs-tbl"><thead><tr><th>Pernyataan</th><th>Benar</th><th>Salah</th></tr></thead><tbody>' + q.pernyataan.map((p, i) => '<tr><td><b class="bs-no">' + String.fromCharCode(65 + i) + '</b>' + fmt(p) + '</td>' + ['B', 'S'].map(v => {
    const on = ans[i] === v, isKey = key && key[i] === v;
    const cls = 'bs-c' + (on ? ' on' : '') + (key ? (isKey ? ' key' : (on ? ' bad' : '')) : '');
    return '<td>' + (key ? '<span class="' + cls + '" aria-label="' + (v === 'B' ? 'Benar' : 'Salah') + '"></span>' : '<button type="button" class="' + cls + '" data-act="bs" data-i="' + i + '" data-v="' + v + '" role="radio" aria-checked="' + on + '" aria-label="Pernyataan ' + String.fromCharCode(65 + i) + ' ' + (v === 'B' ? 'Benar' : 'Salah') + '"></button>') + '</td>';
  }).join('') + '</tr>').join('') + '</tbody></table></div>';
}
function initCbt(d, anon) {
  const local = ls.getJ('pf_ans_' + d.sid) || {};
  C = {
    sid: d.sid, anon: !!anon, nama: d.nama, exam: d.exam, qs: d.questions, ans: Object.assign({}, d.answers || {}, local),
    mk: ls.getJ('pf_mk_' + d.sid) || {}, cur: 0, endsAt: d.endsAt, skew: d.serverNow - Date.now(), dirty: false, finishing: false,
    fs: Math.min(3, Math.max(0, num(ls.get('pf_fs') || 1))), timer: null, autoT: null, saveT: null, away: 0
  };
}
function pageExam() {
  if (C) { renderCbt(); return; }
  const a = ls.getJ('pf_active');
  if (!a) { go('home'); return; }
  setApp('<div class="wrap page">' + skel(1, 80) + skel(1, 380) + '</div>');
  api('resumeExam', { sid: a.sid }, { anon: a.anon }).then(d => {
    if (d.selesai) { ls.del('pf_active'); toast('Ujian tersebut sudah selesai.', 'info'); go(S.user ? 'dash' : 'home'); return; }
    initCbt(d, a.anon); if (S.route === 'exam') renderCbt();
  }).catch(e => { ls.del('pf_active'); toast(e.message, 'error'); go('home'); });
}
document.addEventListener('keydown', ev => { if (ev.key === 'Escape') { const m = document.getElementById('cbt-map'); if (m) m.classList.remove('open'); } });
function renderCbt() {
  setApp('<div class="cbt-top"><div class="row gap-s"><span class="tile" style="width:38px;height:38px;border-radius:12px;background:var(--pri);color:#fff">' + ico('functions') + '</span><div><b style="display:block;line-height:1.2">' + esc(C.exam.judul) + '</b><span class="xs muted">Peserta: ' + esc(C.nama) + '</span></div></div>' +
    '<div class="row gap-s wrapf"><span class="save-ind" id="sv"><i></i><span>Tersimpan</span></span><span class="timer" id="timer">' + ico('timer') + '<span id="tm">--:--</span></span><button class="btn btn-sec s" data-act="map-open" aria-haspopup="dialog" aria-controls="cbt-map">' + ico('grid_view', 'sm') + '<span class="hide-xs">Daftar </span>Soal</button><button class="btn btn-danger s" data-act="finish">' + ico('flag', 'sm') + 'Selesai</button><button class="icon-btn" data-act="theme" aria-label="Ganti tema">' + ico(isDark() ? 'light_mode' : 'dark_mode') + '</button></div></div>' +
    '<div class="cbt-g"><div id="cbt-main"></div><aside class="map-card glass sheet" id="cbt-map" aria-label="Daftar soal"></aside><div class="map-bk" data-act="map-close"></div></div>');
  paintCbt();
  clearInterval(C.timer); clearInterval(C.autoT);
  tick(); C.timer = setInterval(tick, 1000);
  C.autoT = setInterval(() => { if (C && C.dirty) flushSave(); }, 15000);
}
function paintCbt() {
  const m = $('#cbt-main'), q = C.qs[C.cur], old = $('.q-pass', m);
  /* pindah soal dalam wacana yang sama: posisi gulir wacana dipertahankan agar siswa tidak membaca ulang dari atas */
  const keep = old && q.wid && q.wid === C.lastWid ? old.scrollTop : 0;
  m.innerHTML = cbtMain(); $('#cbt-map').innerHTML = cbtMap(); math(m);
  C.lastWid = q.wid || '';
  if (keep) { const p = $('.q-pass', m); if (p) p.scrollTop = keep; }
  passMore(m);
}
/** Tanda "gulir untuk membaca selengkapnya" hanya muncul bila wacana lebih panjang dari kotaknya. */
function passMore(root) {
  (root || document).querySelectorAll('.q-pass').forEach(p => {
    const upd = () => p.classList.toggle('has-more', p.scrollHeight - p.clientHeight - p.scrollTop > 24);
    upd(); setTimeout(upd, 400); if (!p.dataset.mw) { p.dataset.mw = 1; p.addEventListener('scroll', upd, { passive: true }); }
  });
}
/** Nomor soal -> rentang ringkas: [1,2,3,5] -> "1–3 dan 5". */
function numRanges(ns) {
  const r = []; let a = null, b = null;
  ns.forEach(n => { if (a === null) { a = b = n; } else if (n === b + 1) b = n; else { r.push(a === b ? '' + a : a + (b === a + 1 ? ' dan ' : ' s.d. ') + b); a = b = n; } });
  if (a !== null) r.push(a === b ? '' + a : a + (b === a + 1 ? ' dan ' : ' s.d. ') + b);
  return r.length > 1 ? r.slice(0, -1).join(', ') + ' dan ' + r[r.length - 1] : (r[0] || '');
}
/** Judul kotak wacana: "Wacana untuk soal nomor 1 s.d. 5" bila satu wacana dipakai beberapa soal. */
function wcHead(list, i) {
  const q = list && list[i]; if (!q || !q.wid) return '';
  const ns = []; list.forEach((x, j) => { if (x.wid === q.wid) ns.push(j + 1); });
  return 'Wacana untuk soal nomor ' + numRanges(ns);
}
/** Soal dengan wacana: dua kolom (kiri wacana/gambar/tabel, kanan pertanyaan + pilihan jawaban). Tanpa wacana: satu kolom biasa. */
function qSplit(wacana, ask, small, head) {
  if (!String(wacana || '').trim()) return ask;
  return '<div class="q-split' + (small ? ' sm' : '') + '"><div class="q-pass" tabindex="0" aria-label="' + esc(head || 'Wacana soal') + '"><div class="q-passh">' + ico('menu_book', 'sm') + '<span>' + esc(head || 'Wacana') + '</span></div><div class="q-text">' + fmt(wacana) + '</div><div class="q-more" aria-hidden="true">' + ico('expand_more', 'sm') + 'Gulir untuk membaca selengkapnya</div></div><div class="q-ask">' + ask + '</div></div>';
}
function cbtMain() {
  const q = C.qs[C.cur], isBs = q.tipe === 'bs', multi = q.tipe === 'ganda', sel = String(C.ans[q.id] || '').split(',').filter(Boolean), last = C.cur === C.qs.length - 1;
  const opts = q.opsi.map((o, oi) => { const on = sel.indexOf(o.k) > -1; return '<button class="opt' + (multi ? ' cb' : '') + (on ? ' on' : '') + '" data-act="pick" data-k="' + o.k + '" role="' + (multi ? 'checkbox' : 'radio') + '" aria-checked="' + on + '"><span class="l">' + 'ABCDE'[oi] + '</span><span class="t">' + fmt(o.t) + '</span><span class="ms ck' + (on ? '' : ' hide') + '" style="color:var(--pri)">check_circle</span></button>'; }).join('');
  return '<div class="glass q-card" style="--qs:' + FS[C.fs] + '"><div class="row between wrapf gap"><div class="row gap-s wrapf"><span class="chip chip-blue" style="font-size:14px;padding:5px 14px"><b>Soal ' + (C.cur + 1) + '</b> / ' + C.qs.length + '</span>' + chip(isBs ? 'Benar / Salah' : multi ? 'Pilih semua yang benar' : 'Satu jawaban', isBs ? 'amber' : multi ? 'purple' : 'teal') + chip(q.bobot + ' poin', 'gray') + '</div>' +
    '<div class="seg-s" role="group" aria-label="Ukuran huruf"><button data-act="fs" data-d="-1" aria-label="Perkecil huruf">A-</button><button data-act="fs" data-d="1" aria-label="Perbesar huruf">A+</button></div></div>' +
    qSplit(q.wacana, '<div class="q-text">' + fmt(q.teks) + '</div>' + (q.gambar ? '<img class="qimg" src="' + esc(q.gambar) + '" alt="Gambar soal">' : '') +
    (isBs ? '<p class="sm muted" style="margin-bottom:10px">' + ico('info', 'sm') + ' Tentukan setiap pernyataan Benar atau Salah.</p>' + bsTable(q, bsAns(q), null) : (multi ? '<p class="sm muted" style="margin-bottom:10px">' + ico('info', 'sm') + ' Jawaban benar lebih dari satu. Pilih semuanya.</p>' : '') + '<div role="' + (multi ? 'group' : 'radiogroup') + '">' + opts + '</div>'), false, wcHead(C.qs, C.cur)) +
    '<div class="cbt-nav"><button class="btn btn-sec" data-act="prev"' + (C.cur === 0 ? ' disabled' : '') + '>' + ico('arrow_back', 'sm') + 'Sebelumnya</button>' +
    '<button class="btn btn-amber" data-act="flag">' + ico('flag', 'sm') + (C.mk[q.id] ? 'Batal ragu' : 'Tandai ragu') + '</button>' +
    (last ? '<button class="btn btn-pri" data-act="finish">Selesai ' + ico('flag', 'sm') + '</button>' : '<button class="btn btn-pri" data-act="next">Selanjutnya ' + ico('arrow_forward', 'sm') + '</button>') + '</div></div>';
}
function cbtMap() {
  const n = C.qs.length; let a = 0, m = 0;
  C.qs.forEach(q => { if (answered(q)) a++; if (C.mk[q.id]) m++; });
  const anyWc = C.qs.some(q => String(q.wacana || '').trim());
  return '<div class="row between"><h3 class="row gap-s" style="font-size:18px">' + ico('grid_view') + 'Daftar Soal</h3><div class="row gap-s">' + chip(n + ' soal', 'blue') + '<button class="icon-btn map-x" data-act="map-close" aria-label="Tutup daftar soal">' + ico('close') + '</button></div></div>' +
    '<div class="cnt3"><div><b>' + a + '</b><span>Terjawab</span></div><div><b>' + (n - a) + '</b><span>Belum</span></div><div class="am"><b>' + m + '</b><span>Ragu</span></div></div>' +
    '<div class="qmap">' + C.qs.map((q, i) => '<button class="' + (answered(q) ? 'ans ' : '') + (C.mk[q.id] ? 'mk ' : '') + (String(q.wacana || '').trim() ? 'wc ' : '') + (i === C.cur ? 'cur' : '') + '" data-act="goq" data-i="' + i + '" aria-label="Soal ' + (i + 1) + (String(q.wacana || '').trim() ? ', ada wacana' : '') + '">' + (i + 1) + '</button>').join('') + '</div>' +
    '<div class="row gap wrapf xs muted" style="margin-top:14px"><span class="row gap-s"><i class="dot" style="background:var(--pri)"></i>Terjawab</span><span class="row gap-s"><i class="dot" style="background:var(--tint)"></i>Belum</span><span class="row gap-s"><i class="dot" style="background:var(--amber)"></i>Ragu</span>' + (anyWc ? '<span class="row gap-s"><i class="dot wcl"></i>Ada wacana</span>' : '') + '</div>' +
    '<button class="btn btn-danger block" style="margin-top:16px" data-act="finish">' + ico('flag', 'sm') + 'Selesaikan Ujian</button>';
}
function goQ(i) {
  if (!C || i < 0 || i >= C.qs.length) return;
  C.cur = i; paintCbt(); $('#cbt-map').classList.remove('open'); window.scrollTo(0, 0);
}
function pick(k) {
  const q = C && C.qs[C.cur]; if (!q) return;
  let cur = String(C.ans[q.id] || '').split(',').filter(Boolean);
  if (q.tipe === 'ganda') cur = cur.indexOf(k) > -1 ? cur.filter(x => x !== k) : cur.concat(k);
  else cur = (cur.length === 1 && cur[0] === k) ? [] : [k];
  C.ans[q.id] = cur.sort().join(',');
  C.dirty = true; if (!C.preview) ls.setJ('pf_ans_' + C.sid, C.ans); queueSave();
  $$('#cbt-main .opt').forEach(b => { const on = cur.indexOf(b.dataset.k) > -1; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); const c = $('.ck', b); if (c) c.classList.toggle('hide', !on); });
  $('#cbt-map').innerHTML = cbtMap();
}
function flagQ() {
  const q = C.qs[C.cur]; C.mk[q.id] = !C.mk[q.id]; if (!C.mk[q.id]) delete C.mk[q.id];
  if (!C.preview) ls.setJ('pf_mk_' + C.sid, C.mk); paintCbt();
}
function setSave(s) {
  const e = $('#sv'); if (!e) return;
  e.className = 'save-ind' + (s === 'w' ? ' w' : (s === 'e' ? ' e' : ''));
  $('span', e).textContent = { ok: 'Tersimpan', w: 'Menyimpan...', e: 'Tersimpan di perangkat' }[s];
}
function queueSave() { if (C.preview) { C.dirty = false; setSave('ok'); return; } setSave('w'); clearTimeout(C.saveT); C.saveT = setTimeout(flushSave, 1200); }
async function flushSave() {
  if (!C || !C.dirty || C.finishing || C.preview) return;
  clearTimeout(C.saveT); C.dirty = false;
  try { await api('saveProgress', { sid: C.sid, answers: C.ans }, { silent: true, anon: C.anon }); setSave('ok'); }
  catch (e) { if (C) C.dirty = true; setSave('e'); }
}
function tick() {
  if (!C) return;
  const rem = Math.max(0, C.endsAt - (Date.now() + C.skew)), s = Math.ceil(rem / 1000);
  const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
  const el = $('#tm'); if (el) el.textContent = (h ? pad2(h) + ':' : '') + pad2(m) + ':' + pad2(x);
  const t = $('#timer'); if (t) { t.classList.toggle('warn', s <= 600 && s > 120); t.classList.toggle('crit', s <= 120); }
  if (rem <= 0 && !C.finishing) { toast('Waktu habis. Jawaban dikirim otomatis.', 'warn'); finishExam(true); }
}
async function finishExam(auto) {
  if (!C || C.finishing) return;
  if (!auto) {
    const miss = C.qs.findIndex(q => !fullAnswered(q));
    if (miss > -1 && C.preview) {
      /* pratinjau admin: jelaskan perilaku untuk siswa, lalu tetap boleh melihat halaman hasil */
      const go2 = await confirmBox('Soal nomor <b>' + (miss + 1) + '</b> belum dijawab lengkap. Pada ujian sungguhan, siswa diarahkan ke soal itu dan belum bisa menyelesaikan ujian sebelum semua soal terjawab.<br><br>Lihat halaman hasil pratinjau sekarang?', 'Lihat hasil pratinjau', false, 'Mode pratinjau');
      if (!go2 || !C) return;
    } else if (miss > -1) {
      const bsPart = C.qs[miss].tipe === 'bs' && answered(C.qs[miss]);
      goQ(miss); toast('Soal nomor ' + (miss + 1) + (bsPart ? ' belum lengkap (pilih Benar/Salah di setiap pernyataan).' : ' belum dijawab.') + ' Jawab semua soal sebelum menyelesaikan ujian.', 'warn'); return;
    }
    const a = C.qs.filter(answered).length, left = C.qs.length - a;
    const ok = miss > -1 ? true : await confirmBox('Anda menjawab <b>' + a + '</b> dari <b>' + C.qs.length + '</b> soal.' + (left ? ' <b>' + left + '</b> soal masih kosong.' : '') + ' Setelah diselesaikan, jawaban tidak dapat diubah.', 'Selesaikan ujian', false, 'Selesaikan ujian?');
    if (!ok || !C) return;
  }
  C.finishing = true; clearInterval(C.timer); clearInterval(C.autoT); clearTimeout(C.saveT);
  if (C.preview) { S.result = previewResult(); S.backTo = null; C = null; closeModal(); go('result'); return; }
  try {
    const res = await api('finishExam', { sid: C.sid, answers: C.ans}, { anon: C.anon });
    ls.del('pf_active'); ls.del('pf_ans_' + C.sid); ls.del('pf_mk_' + C.sid);
    S.result = res; S.backTo = null; C = null; closeModal(); go('result');
    setTimeout(() => pbPrompt(res), 450);
  } catch (e) {
    C.finishing = false; toast(e.message, 'error');
    C.timer = setInterval(tick, 1000); C.autoT = setInterval(() => { if (C && C.dirty) flushSave(); }, 15000);
  }
}
function leaveCbtTimers() { if (C) { clearInterval(C.timer); clearInterval(C.autoT); clearTimeout(C.saveT); } }

/* ---------- HASIL + PEMBAHASAN ---------- */
function pageResult() {
  const r = S.result;
  if (!r) { go(S.user ? (S.user.role === 'admin' ? 'a-dash' : 'dash') : 'home'); return; }
  const first = r.review ? Math.max(0, r.review.findIndex(x => x.benar === false)) : 0;
  S.rv = { f: 'all', i: first };
  setApp(resultHtml(r));
  paintReview();
}
function durasiPakai(r) {
  const a = toDate(r.mulai), b = toDate(r.selesai);
  if (!a || !b) return '-';
  const m = Math.max(0, Math.round((b - a) / 60000));
  return m < 1 ? '< 1 menit' : m + ' menit';
}
function resultHtml(r) {
  const acc = (r.benar + r.salah) ? Math.round(r.benar / (r.benar + r.salah) * 1000) / 10 : 0;
  const verdict = r.skor >= 75 ? ['Sangat baik', 'green', 'Pertahankan! Penguasaan materi Anda sudah kuat.'] : (r.skor >= 50 ? ['Cukup baik', 'amber', 'Tinggal sedikit lagi. Pelajari pembahasan soal yang salah.'] : ['Perlu latihan', 'red', 'Jangan menyerah. Pelajari pembahasan dan coba lagi.']);
  const back = S.backTo || (S.user ? (S.user.role === 'admin' ? 'a-dash' : 'dash') : 'home');
  return '<div class="wrap page">' +
    '<div class="row between wrapf gap" style="margin-bottom:18px"><div><div class="xs muted">Hasil Ujian</div><h1 style="font-size:28px;font-weight:800;letter-spacing:-.02em">' + esc(r.judul) + '</h1><div class="row gap-s wrapf" style="margin-top:8px">' + chip(r.nama, 'blue') + chip(fmtDateTime(r.selesai), 'gray') + chip('Waktu ' + durasiPakai(r), 'gray') + '</div></div></div>' +
    '<div class="glass pad res-top"><div class="tc"><div class="ring" style="background:conic-gradient(var(--pri) ' + (Math.min(100, r.skor) * 3.6) + 'deg,var(--tint) 0)"><div><b class="tnum">' + r.skor + '</b><span class="xs muted">dari 100</span></div></div><div style="margin-top:14px">' + chip(verdict[0], verdict[1]) + '</div><p class="sm muted" style="margin-top:8px">' + verdict[2] + '</p></div>' +
    '<div><h3 style="font-size:18px;margin-bottom:14px">Ringkasan Pengerjaan <span class="muted sm">(' + r.total + ' soal)</span></h3><div class="grid g4" style="gap:12px">' +
    [['Benar', r.benar, 'check_circle', 'green'], ['Salah', r.salah, 'cancel', 'red'], ['Kosong', r.kosong, 'remove_circle', 'purple'], ['Akurasi', acc + '%', 'percent', 'blue']].map(x => '<div class="glass stat-card" style="padding:16px"><div class="row between"><span class="k">' + x[0] + '</span>' + tile(x[2], x[3]) + '</div><div class="v" style="font-size:26px;margin:6px 0 0">' + x[1] + '</div></div>').join('') + '</div>' +
    '<div class="row gap-s wrapf" style="margin-top:18px">' + (r.review ? '<button class="btn btn-pri" data-act="to-review">' + ico('visibility', 'sm') + 'Lihat Pembahasan</button>' : '') + '<button class="btn btn-sec" data-act="print">' + ico('download', 'sm') + 'Cetak / PDF</button><button class="btn btn-ghost" data-act="res-back" data-to="' + back + '">' + (r.preview ? ico('restart_alt', 'sm') + 'Ulangi pratinjau' : ico('arrow_back', 'sm') + 'Kembali') + '</button></div></div></div>' +
    '<section id="rv" class="mt-l">' + (r.review ? '<div class="glass pad"><div class="row between wrapf gap" style="margin-bottom:6px"><div><h2 style="font-size:22px">Matriks Soal &amp; Pembahasan</h2><p class="sm muted">Klik nomor soal untuk melihat jawaban, kunci, dan pembahasan.</p></div><div class="row gap-s wrapf" id="rv-chips"></div></div><div class="qmap" id="rv-map" style="margin:14px 0"></div><div id="rv-card"></div></div>' : (r.pembahasan === 'beli' ? '<div class="glass pad">' + empty('lock', 'Pembahasan belum dibuka', 'Pembahasan soal tersedia sebagai add-on seharga ' + rp(r.hargaPembahasan) + '. Skor Anda tetap tersimpan.') + '<div class="row gap-s wrapf" style="justify-content:center;margin-top:6px"><button class="btn btn-pri" data-act="pb-buy">' + ico('shopping_bag', 'sm') + 'Beli pembahasan ' + rp(r.hargaPembahasan) + '</button><button class="btn btn-sec" data-act="pb-refresh">' + ico('refresh', 'sm') + 'Cek ulang pembahasan</button></div><div class="pb-code"><span class="sm muted">Sudah beli? Masukkan kode pembahasan Anda:</span><div class="row gap-s wrapf"><input class="inp" id="pb-kode" placeholder="PF-XXXX-XXXX" maxlength="30" autocomplete="off" data-enter="pb-kode-go" style="text-transform:uppercase;max-width:220px"><button class="btn btn-sec" data-act="pb-kode-go">' + ico('lock_open', 'sm') + 'Buka pembahasan</button></div></div></div>' : '<div class="glass pad">' + empty('lock', 'Pembahasan tidak ditampilkan', 'Admin menonaktifkan pembahasan untuk ujian ini. Skor Anda tetap tersimpan.') + '</div>')) + '</section></div>';
}
function rvList() { return S.result.review.map((x, i) => ({ x: x, i: i })).filter(o => S.rv.f === 'all' || (S.rv.f === 'benar' && o.x.benar === true) || (S.rv.f === 'salah' && o.x.benar === false) || (S.rv.f === 'kosong' && o.x.benar === null)); }
async function printResult() {
  const r = S.result; if (!r) return;
  const sv = { f: S.rv.f, i: S.rv.i };
  let qs = '';
  if (r.review && $('#rv-card')) {
    S.rv.f = 'all';
    r.review.forEach((x, i) => { S.rv.i = i; paintReview(); const c = $('#rv-card .rv').cloneNode(true); const nav = c.lastElementChild; if (nav) nav.remove(); qs += '<div class="rv-pr">' + c.outerHTML + '</div>'; });
    S.rv.f = sv.f; S.rv.i = sv.i; paintReview();
  }
  const acc = (r.benar + r.salah) ? Math.round(r.benar / (r.benar + r.salah) * 1000) / 10 : 0;
  const box = document.createElement('div'); box.id = 'res-print';
  box.innerHTML = '<h1>Hasil Ujian: ' + esc(r.judul) + '</h1><p class="sm">Peserta: <b>' + esc(r.nama) + '</b> &middot; ' + esc(fmtDateTime(r.selesai)) + ' &middot; Waktu ' + esc(durasiPakai(r)) + '</p>' +
    '<p style="font-size:18px;margin:10px 0 18px"><b>Skor: ' + r.skor + '</b> / 100 &nbsp; Benar ' + r.benar + ' &middot; Salah ' + r.salah + ' &middot; Kosong ' + r.kosong + ' &middot; Akurasi ' + acc + '%</p>' + (qs ? '<h2 style="font-size:18px;margin-bottom:10px">Soal &amp; Pembahasan</h2>' + qs : '') +
    '<div class="inv-sign res-sign"><div class="res-kota">' + esc((r.kota ? r.kota + ', ' : '') + new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })) + '</div><div>Mengetahui,</div><div class="inv-sigbox">' + (r.stempel ? '<img class="inv-stamp" src="' + esc(r.stempel) + '" alt="Stempel">' : '') + (r.ttd ? '<img class="inv-ttd" src="' + esc(r.ttd) + '" alt="Tanda tangan">' : '') + '</div><div class="inv-line"></div><b>' + esc(r.adminNama || (S.user && S.user.role === 'admin' ? S.user.nama : '') || 'Admin') + '</b></div>' +
    '<div class="res-wm" aria-hidden="true">PRIVATE FAMILY</div>';
  document.body.appendChild(box); document.body.classList.add('print-res'); math(box);
  const done = () => { document.body.classList.remove('print-res'); box.remove(); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  await imgsReady(box);
  setTimeout(() => { try { window.print(); } catch (e) { done(); toast('Cetak tidak tersedia di browser ini.', 'error'); } }, 50);
  setTimeout(() => { if ($('#res-print')) done(); }, 60000);
}
function paintReview() {
  const r = S.result; if (!r || !r.review || !$('#rv-card')) return;
  const list = rvList();
  if (list.length && !list.some(o => o.i === S.rv.i)) S.rv.i = list[0].i;
  const cnt = { all: r.review.length, benar: r.benar, salah: r.salah, kosong: r.kosong };
  $('#rv-chips').innerHTML = [['all', 'Semua'], ['benar', 'Benar'], ['salah', 'Salah'], ['kosong', 'Kosong']].map(c => '<button class="btn s ' + (S.rv.f === c[0] ? 'btn-pri' : 'btn-sec') + '" data-act="rv-f" data-f="' + c[0] + '">' + c[1] + ' (' + cnt[c[0]] + ')</button>').join('');
  $('#rv-map').innerHTML = r.review.map((x, i) => '<button class="' + (x.benar === true ? 'ok' : (x.benar === false ? 'no' : '')) + (i === S.rv.i ? ' cur' : '') + (list.some(o => o.i === i) ? '' : ' dim') + '" data-act="rv-q" data-i="' + i + '">' + (i + 1) + '</button>').join('');
  if (!list.length) { $('#rv-card').innerHTML = empty('filter_alt_off', 'Tidak ada soal', 'Tidak ada soal pada filter ini.'); return; }
  const x = r.review[S.rv.i], isBs = x.tipe === 'bs', key = String(x.kunci || '').split(','), mine = String(x.jawaban || '').split(',').filter(Boolean);
  const st = x.benar === true ? chip('Jawaban Anda benar', 'green') : (x.benar === false ? chip('Jawaban Anda salah', 'red') : chip('Tidak dijawab', 'purple'));
  const pos = list.findIndex(o => o.i === S.rv.i);
  $('#rv-card').innerHTML = '<div class="glass rv" style="box-shadow:none"><div class="row between wrapf gap"><div class="row gap-s wrapf"><span class="chip chip-blue" style="font-size:14px"><b>Soal ' + (S.rv.i + 1) + '</b></span>' + chip(isBs ? 'Benar / Salah' : x.tipe === 'ganda' ? 'Jawaban ganda' : 'Satu jawaban', 'gray') + '</div>' + st + '</div>' +
    qSplit(x.wacana, '<div class="q-text">' + fmt(x.teks) + '</div>' + (x.gambar ? '<img class="qimg" src="' + esc(x.gambar) + '" alt="Gambar soal">' : '') +
    (isBs ? bsTable(x, String(x.jawaban || '').split(','), key) + '<p class="xs muted" style="margin-top:6px">Lingkaran hijau = kunci, merah = jawaban Anda yang salah.</p>' : '') + x.opsi.map((o, oi) => { const isKey = key.indexOf(o.k) > -1, isMine = mine.indexOf(o.k) > -1; return '<div class="opt' + (isKey ? ' ok' : (isMine ? ' bad' : '')) + '" style="cursor:default"><span class="l">' + 'ABCDE'[oi] + '</span><span class="t">' + fmt(o.t) + '</span>' + (isKey || isMine ? '<span class="opt-tags">' + (isKey ? chip('Kunci', 'green') : '') + (isMine ? chip('Jawaban Anda', isKey ? 'green' : 'red') : '') + '</span>' : '') + '</div>'; }).join(''), false, wcHead(r.review, S.rv.i)) +
    (x.pembahasan ? '<div class="sol"><div class="row gap-s" style="color:var(--teal-d);font-weight:800;margin-bottom:8px">' + ico('lightbulb') + 'Pembahasan</div><div>' + fmt(x.pembahasan) + '</div></div>' : '<p class="sm muted" style="margin-top:12px">Pembahasan belum tersedia untuk soal ini.</p>') +
    '<div class="row between gap-s rv-navb" style="margin-top:16px"><button class="btn btn-sec s" data-act="rv-nav" data-d="-1"' + (pos <= 0 ? ' disabled' : '') + '>' + ico('arrow_back', 'sm') + 'Sebelumnya</button><button class="btn btn-sec s" data-act="rv-nav" data-d="1"' + (pos >= list.length - 1 ? ' disabled' : '') + '>Selanjutnya ' + ico('arrow_forward', 'sm') + '</button></div></div>';
  math($('#rv-card')); passMore($('#rv-card'));
}

/* =====================================================================
   ADMIN: dashboard, siswa, absensi, tagihan, ujian, editor soal,
   pembayaran & kode redeem, pengaturan beranda
   ===================================================================== */
const BILLROUTE = 'a-billing';
const ADM = [['a-dash', 'dashboard', 'Dashboard'], ['a-students', 'groups', 'Siswa'], ['a-attendance', 'event_available', 'Absensi'], ['a-billing', 'receipt_long', 'Tagihan'], ['a-card', 'credit_card', 'Kartu Pembayaran'], ['a-bank', 'inventory_2', 'Bank Soal'], ['a-exams', 'quiz', 'Ujian & Soal'], ['a-pay', 'payments', 'Pembayaran & Kode'], ['a-voucher', 'sell', 'Voucher'], ['a-home', 'web', 'Pengaturan Beranda'], ['a-acc', 'manage_accounts', 'Pengaturan Akun']];

function adminFrame(active, title) {
  if (!$('#adm-body')) {
    setApp('<div class="adm"><aside class="side" id="side"><div class="logo-row">' + logoHtml() + '<span class="xs muted" style="padding:0 10px 10px;display:block;margin-top:-12px">Admin Portal</span></div><div class="mn">MENU</div><nav id="side-nav"></nav>' +
      '</aside><div class="scrim" id="scrim" data-act="side-close"></div>' +
      '<div class="adm-main"><div class="topbar"><div class="row gap-s"><button class="icon-btn burger" data-act="side-open" aria-label="Buka menu">' + ico('menu') + '</button><b id="adm-title" style="font-size:16px"></b></div>' +
      '<div class="row gap-s"><button class="icon-btn" data-act="theme" aria-label="Ganti tema">' + ico(isDark() ? 'light_mode' : 'dark_mode') + '</button><button class="icon-btn" data-act="goto" data-to="a-pay" aria-label="Pembayaran menunggu" style="position:relative">' + ico('notifications') + '<span class="dot" id="bell-dot" style="position:absolute;top:8px;right:8px;display:none"></span></button><span class="row gap-s" data-act="goto" data-to="a-acc" role="button" tabindex="0" title="Pengaturan akun" style="cursor:pointer"><span class="avatar" style="width:36px;height:36px">' + esc(initials(S.user.nama)) + '</span><span class="hide-m" style="line-height:1.2"><b class="sm" style="display:block">' + esc(S.user.nama) + '</b><span class="xs muted">Admin</span></span></span><button class="icon-btn" style="color:var(--r-tx)" data-act="logout" aria-label="Keluar" title="Keluar">' + ico('logout') + '</button></div></div>' +
      '<div class="adm-body" id="adm-body"></div></div></div>');
  }
  $('#side-nav').innerHTML = ADM.map(a => '<button data-act="goto" data-to="' + a[0] + '" class="' + (a[0] === active ? 'on' : '') + '">' + ico(a[1]) + a[2] + (a[0] === 'a-pay' && S.pending > 0 ? '<span class="badge">' + S.pending + '</span>' : '') + (a[0] === BILLROUTE && S.pendingBill > 0 ? '<span class="badge">' + S.pendingBill + '</span>' : '') + '</button>').join('');
  $('#adm-title').textContent = title;
  const bd = $('#bell-dot'); if (bd) bd.style.display = (S.pending > 0 || S.pendingBill > 0) ? 'block' : 'none';
  $('#side').classList.remove('open'); const sc = $('#scrim'); if (sc) sc.classList.remove('on');
}
/** HP: tabel ditampilkan sebagai kartu. Setiap sel diberi label kolomnya (dibaca dari judul tabel) agar tidak ada data yang tersembunyi di luar layar. */
function tableLabels(root) {
  (root || document).querySelectorAll('table.tbl').forEach(t => {
    const hs = [...t.querySelectorAll('thead th')].map(th => th.textContent.trim());
    if (!hs.length) return;
    t.classList.add('tbl-m');
    t.querySelectorAll('tbody tr').forEach(tr => {
      if (tr.dataset.lb) return; tr.dataset.lb = 1;
      let c = 0;
      [...tr.children].forEach(td => { const span = td.colSpan || 1; if (span === 1 && hs[c] && !td.hasAttribute('data-label')) td.setAttribute('data-label', hs[c]); if (!td.textContent.trim() && !td.querySelector('input,button,img,select,a')) td.classList.add('td-empty'); c += span; });
    });
  });
}
let tblT = 0;
new MutationObserver(() => { if (tblT) return; tblT = requestAnimationFrame(() => { tblT = 0; tableLabels(document); }); }).observe(document.documentElement, { childList: true, subtree: true });
function adminBody(html) { const b = $('#adm-body'); if (b) { b.innerHTML = html; math(b); } }
function setPending(n, nb) {
  S.pending = n; S.pendingBill = nb || 0;
  const nav = $('#side-nav');
  if (nav) [['a-pay', n], [BILLROUTE, S.pendingBill]].forEach(p => { const b = $('[data-to="' + p[0] + '"]', nav); if (!b) return; const old = $('.badge', b); if (old) old.remove(); if (p[1] > 0) b.insertAdjacentHTML('beforeend', '<span class="badge">' + p[1] + '</span>'); });
  const d = $('#bell-dot'); if (d) d.style.display = (n > 0 || S.pendingBill > 0) ? 'block' : 'none';
}
const pageHead = (title, sub, actions) => '<div class="page-h"><div><h1>' + title + '</h1>' + (sub ? '<p class="muted" style="margin-top:4px">' + sub + '</p>' : '') + '</div><div class="row gap-s wrapf">' + (actions || '') + '</div></div>';
const loadErr = (act) => e => { if (S.route.indexOf('a-') === 0) adminBody(errBox(e.message, act)); };

/* ---------- DASHBOARD ---------- */
function aDash() {
  adminFrame('a-dash', 'Dashboard');
  if (!cache.adash) adminBody('<div class="grid g4">' + skel(4, 130) + '</div>' + skel(1, 260));
  swr('adash', 'adminDash', {}, d => { setPending(d.pembayaran.count, d.tagihanVerif && d.tagihanVerif.count); if (S.route === 'a-dash') adminBody(adminDashHtml(d)); }).catch(loadErr('retry-adash'));
}
function paketRekapHtml(r) {
  r = r || { items: [], totalTerjual: 0, totalOmzet: 0, pembeli: [] };
  return '<div class="glass pad mt"><div class="row between wrapf gap" style="margin-bottom:12px"><div><h3 style="font-size:18px">Rekap Paket Soal Ujian Dibeli</h3><p class="sm muted">Pembelian paket oleh pelanggan yang sudah diverifikasi.</p></div><button class="btn btn-ghost s" data-act="goto" data-to="a-pay">Semua ' + ico('arrow_forward', 'sm') + '</button></div>' +
    '<div class="grid g3" style="margin-bottom:16px">' + [['Total pendapatan paket ujian', rp(r.totalOmzet), 'payments', 'teal'], ['Total pembelian', r.totalTerjual + ' pembelian', 'shopping_cart', 'blue'], ['Paket terjual', (r.jumlahPaket || 0) + ' paket', 'quiz', 'purple']].map(x => '<div class="glass stat-card"><div class="row between"><span class="k">' + x[0] + '</span>' + tile(x[2], x[3]) + '</div><div class="v" style="font-size:24px">' + x[1] + '</div></div>').join('') + '</div>' +
    (r.items.length ? '<div class="tw"><table class="tbl"><thead><tr><th>Paket / ujian</th><th style="text-align:right">Terjual</th><th style="text-align:right">Pendapatan</th><th style="text-align:right">Menunggu</th><th>Terakhir dibeli</th></tr></thead><tbody>' + r.items.map(g => '<tr><td class="sm"><b>' + esc(g.judul) + '</b></td><td class="tnum" style="text-align:right">' + g.terjual + '</td><td class="tnum" style="text-align:right">' + rp(g.omzet) + '</td><td style="text-align:right">' + (g.menunggu ? chip(g.menunggu + ' menunggu', 'amber') : '<span class="muted">-</span>') + '</td><td class="sm">' + (g.terakhir ? esc(fmtDate(g.terakhir)) : '<span class="muted">-</span>') + '</td></tr>').join('') + '</tbody></table></div>' +
      (r.pembeli && r.pembeli.length ? '<p class="xs muted" style="margin:14px 0 6px">Pembeli terbaru</p>' + r.pembeli.map(p => '<div class="row between gap sm" style="padding:6px 0;border-top:1px solid var(--line)"><span><b>' + esc(p.nama) + '</b> &bull; ' + esc(p.judul) + '</span><span class="tnum muted">' + rp(p.nominal) + (p.tgl ? ' &bull; ' + esc(fmtDate(p.tgl)) : '') + '</span></div>').join('') : '')
      : empty('shopping_cart', 'Belum ada pembelian paket', 'Pembelian paket ujian oleh pelanggan akan direkap di sini.')) + '</div>';
}
function adminDashHtml(d) {
  const pr = d.presensi, tot = pr.total || 1;
  const seg = (n, c) => n ? '<i style="display:block;width:' + (n / tot * 100) + '%;background:' + c + '"></i>' : '';
  const tv = d.tagihanVerif || { count: 0, total: 0, names: [] };
  return (tv.count ? '<div class="glass banner" style="margin-bottom:14px">' + tile('receipt_long', 'amber') + '<div class="grow"><b>Tagihan butuh verifikasi</b><div class="sm muted">' + tv.count + ' tagihan les sudah dibayar siswa dan menunggu verifikasi (' + rp(tv.total) + ')' + (tv.names.length ? ': ' + tv.names.map(esc).join(', ') + (tv.count > tv.names.length ? ', dll.' : '') : '') + '.</div></div><button class="btn btn-pri s" data-act="goto" data-to="' + BILLROUTE + '">Verifikasi</button></div>' : '') +
    (d.pembayaran.count ? '<div class="glass banner">' + tile('notifications', 'teal') + '<div class="grow"><b>Pemberitahuan sistem</b><div class="sm muted">' + d.pembayaran.count + ' pembayaran ujian menunggu verifikasi (' + rp(d.pembayaran.total) + ').</div></div><button class="btn btn-pri s" data-act="goto" data-to="a-pay">Tinjau</button></div>' : '') +
    pageHead('Selamat datang, <span class="hl">' + esc(String(S.user.nama).split(' ').slice(0, 2).join(' ')) + '</span>', 'Ringkasan siswa, tagihan, verifikasi pembayaran, dan ujian hari ini.', '<button class="btn btn-pri" data-act="goto" data-to="a-billing" data-open="create">' + ico('add_circle', 'sm') + 'Buat Tagihan</button>') +
    '<div class="grid g4" style="margin-bottom:24px">' +
    [['Siswa aktif', d.siswaAktif + ' siswa', 'groups', 'blue', 'Terdaftar di sistem'], ['Tagihan tertunda', rp(d.tagihan.total), 'receipt_long', 'amber', d.tagihan.count + ' tagihan belum lunas'], ['Menunggu verifikasi', d.pembayaran.count + ' bukti', 'payments', 'purple', rp(d.pembayaran.total) + ' dalam antrean'], ['Ujian aktif', d.ujian.aktif + ' paket', 'quiz', 'teal', d.ujian.sesiSelesai + ' sesi selesai']]
      .map(x => '<div class="glass stat-card card-h"><div class="row between"><span class="k">' + x[0] + '</span>' + tile(x[2], x[3]) + '</div><div class="v" style="font-size:26px">' + x[1] + '</div><p class="sm muted">' + x[4] + '</p></div>').join('') + '</div>' +
    '<div class="split"><div class="glass pad"><div class="row between wrapf gap" style="margin-bottom:12px"><div><h3 style="font-size:18px">Pembayaran Masuk (Menunggu)</h3><p class="sm muted">Verifikasi manual pembelian akses ujian.</p></div><button class="btn btn-ghost s" data-act="goto" data-to="a-pay">Semua ' + ico('arrow_forward', 'sm') + '</button></div>' +
    (d.pembayaran.rows.length ? '<div class="tw"><table class="tbl"><thead><tr><th>Peserta</th><th>Ujian</th><th>Jumlah</th><th></th></tr></thead><tbody>' + d.pembayaran.rows.map(r => '<tr><td><div class="cell-u"><span class="avatar">' + esc(initials(r.nama)) + '</span><div><b>' + esc(r.nama) + '</b><span>' + esc(r.wa) + '</span></div></div></td><td class="sm">' + esc(r.judul) + '</td><td class="tnum">' + rp(r.nominal) + '</td><td><div class="acts"><button class="icon-btn" data-act="view-proof" data-url="' + esc(r.buktiUrl) + '" data-info="' + esc(r.trf || '') + '" aria-label="Lihat bukti">' + ico('image') + '</button><button class="btn btn-teal s" data-act="pay-approve" data-id="' + esc(r.id) + '">Verifikasi</button></div></td></tr>').join('') + '</tbody></table></div>' : empty('task_alt', 'Tidak ada antrean', 'Semua pembayaran sudah diverifikasi.')) + '</div>' +
    '<div class="glass pad"><div class="row between wrapf gap" style="margin-bottom:8px"><div><h3 style="font-size:18px">Tagihan Belum Lunas</h3><p class="sm muted">Siswa les periode berjalan.</p></div>' + (d.tagihan.count ? chip(d.tagihan.count + ' tertunda', 'red') : '') + '</div>' +
    (d.unpaidRows.length ? d.unpaidRows.map(r => '<div class="notice row between gap"><div class="cell-u"><span class="avatar">' + esc(initials(r.nama)) + '</span><div><b>' + esc(r.nama) + '</b><span>' + esc(r.info) + ' &bull; ' + esc(monthLabel(r.bulan)) + '</span><b class="tnum" style="display:block;font-size:13px">' + rp(r.nominal) + '</b></div></div>' + (r.wa ? '<a class="btn btn-teal s" target="_blank" rel="noopener" href="' + esc(waLink(r.wa, 'Halo ' + r.nama + ', mengingatkan tagihan les bulan ' + monthLabel(r.bulan) + ' sebesar ' + rp(r.nominal) + '. Terima kasih.')) + '">' + ico('chat', 'sm') + 'Ingatkan</a>' : '<button class="btn btn-teal s" data-act="no-wa">' + ico('chat', 'sm') + 'Ingatkan</button>') + '</div>').join('') + '<button class="btn btn-ghost s block" style="margin-top:8px" data-act="goto" data-to="a-billing">Kelola semua tagihan ' + ico('arrow_forward', 'sm') + '</button>' : empty('task_alt', 'Semua lunas', 'Tidak ada tagihan tertunda.')) + '</div></div>' +
    paketRekapHtml(d.paketRekap) +
    '<div class="glass pad mt"><div class="row between wrapf gap"><div class="row gap"><span class="tile teal">' + ico('event_available') + '</span><div><b style="font-size:17px">Presensi hari ini: ' + (pr.total ? pr.rate + '% hadir' : 'belum ada data') + '</b><div class="sm muted">' + esc(fmtDateLong(pr.hari)) + ' &bull; ' + pr.hadir + ' hadir, ' + pr.izin + ' izin, ' + pr.sakit + ' sakit, ' + pr.alfa + ' alfa</div></div></div><button class="btn btn-pri s" data-act="goto" data-to="a-attendance">Buka absensi ' + ico('arrow_forward', 'sm') + '</button></div>' +
    '<div style="display:flex;height:10px;border-radius:99px;overflow:hidden;background:var(--tint);margin-top:16px">' + seg(pr.hadir, 'var(--teal)') + seg(pr.izin, 'var(--pri)') + seg(pr.sakit, 'var(--amber)') + seg(pr.alfa, 'var(--red)') + '</div></div>';
}
function viewProof(url, info) {
  openModal({ wide: true, title: 'Bukti pembayaran', body: (info ? '<div class="note" style="margin-bottom:12px">' + ico('receipt_long') + '<span><b>Detail transfer (diisi pengirim):</b> ' + esc(info) + '</span></div>' : '') + (url ? '<div class="tc"><img class="rimg" style="max-height:70vh;margin:0 auto" src="' + esc(url) + '" alt="Bukti transfer"></div>' : empty('image_not_supported', 'Tidak ada bukti', '')), foot: (url ? '<a class="btn btn-sec" target="_blank" rel="noopener" href="' + esc(url) + '">' + ico('open_in_new', 'sm') + 'Buka ukuran penuh</a>' : '') + '<button class="btn btn-pri" data-act="modal-close">Tutup</button>' });
}

/* ---------- SISWA ---------- */
const SF = { q: '', j: '', st: '' };
function aStudents() {
  adminFrame('a-students', 'Siswa');
  if (!cache.slist) adminBody(skel(1, 60) + skel(5, 64));
  swr('slist', 'studentList', {}, d => { if (S.route === 'a-students') { adminBody(studentsShell(d)); paintStudents(); } }).catch(loadErr('retry-students'));
}
function stuList() {
  const q = SF.q.trim().toLowerCase();
  return cache.slist.data.filter(s => (!SF.j || s.jenjang === SF.j) && (!SF.st || s.status === SF.st) && (!q || (s.nama + ' ' + s.username + ' ' + s.wa).toLowerCase().indexOf(q) > -1));
}
function studentsShell(d) {
  SEL.st.forEach(id => { if (!d.some(s => s.id === id)) SEL.st.delete(id); });
  const nsel = SEL.st.size;
  return pageHead('Data Siswa', d.length + ' siswa terdaftar', (nsel ? '<button class="btn btn-danger" data-act="stu-del-sel">' + ico('delete', 'sm') + 'Hapus terpilih (' + nsel + ')</button>' : '') + (d.length ? '<button class="btn btn-sec" style="color:var(--r-tx)" data-act="stu-del-all">' + ico('delete_sweep', 'sm') + 'Hapus semua siswa</button>' : '') + '<button class="btn btn-pri" data-act="stu-edit" data-id="">' + ico('person_add', 'sm') + 'Tambah Siswa</button>') +
    '<div class="glass pad"><div class="row gap wrapf" style="margin-bottom:14px"><div class="search">' + ico('search') + '<input class="inp" id="sf-q" placeholder="Cari nama, username, atau WhatsApp..." value="' + esc(SF.q) + '" autocomplete="off"></div>' +
    '<select class="inp" id="sf-j" style="width:auto"><option value="">Semua jenjang</option>' + JENJ.map(j => '<option' + (SF.j === j ? ' selected' : '') + '>' + j + '</option>').join('') + '</select>' +
    '<select class="inp" id="sf-s" style="width:auto"><option value="">Semua status</option><option value="aktif"' + (SF.st === 'aktif' ? ' selected' : '') + '>Aktif</option><option value="nonaktif"' + (SF.st === 'nonaktif' ? ' selected' : '') + '>Nonaktif</option></select></div><div class="tw" id="stu-tbl"></div></div>';
}
const JENJ = ['SD', 'SMP', 'SMA', 'SMK'];
function paintStudents() {
  const t = $('#stu-tbl'); if (!t || !cache.slist) return;
  const list = stuList();
  t.innerHTML = list.length ? '<table class="tbl"><thead><tr><th style="width:34px"><input type="checkbox" class="chk" data-act="sel-all" data-g="st"' + (list.every(s => SEL.st.has(s.id)) ? ' checked' : '') + ' aria-label="Pilih semua"></th><th>Siswa</th><th>Jenjang</th><th>WhatsApp</th><th>SPP / bulan</th><th>Status</th><th></th></tr></thead><tbody>' + list.map(s => '<tr' + (SEL.st.has(s.id) ? ' class="row-sel"' : '') + '><td>' + chk('st', s.id, SEL.st.has(s.id)) + '</td><td><div class="cell-u"><span class="avatar">' + esc(initials(s.nama)) + '</span><div><b>' + esc(s.nama) + '</b><span>@' + esc(s.username) + '</span></div></div></td><td>' + esc(s.jenjang) + (s.kelas ? ' &bull; Kelas ' + esc(s.kelas) : '') + '</td><td>' + (s.wa ? '<a target="_blank" rel="noopener" href="' + esc(waLink(s.wa)) + '">' + esc(s.wa) + '</a>' : '-') + '</td><td class="tnum">' + (s.spp ? rp(s.spp) : '-') + '</td><td>' + sChip(s.status) + '</td>' +
    '<td><div class="acts"><button class="icon-btn" data-act="stu-edit" data-id="' + esc(s.id) + '" aria-label="Ubah">' + ico('edit') + '</button><button class="icon-btn danger" data-act="stu-del" data-id="' + esc(s.id) + '" aria-label="Hapus">' + ico('delete') + '</button></div></td></tr>').join('') + '</tbody></table>' : empty('person_search', 'Siswa tidak ditemukan', 'Ubah kata kunci atau filter, atau tambah siswa baru.');
}
const kelasOpts = (j, cur) => '<option value=>Pilih kelas</option>' + (KELAS_SISWA[j] || []).map(k => '<option' + (String(cur) === String(k) ? ' selected' : '') + '>' + k + '</option>').join('');
function studentModal(id) {
  const s = id ? cache.slist.data.find(x => x.id === id) : null;
  openModal({
    title: s ? 'Ubah data siswa' : 'Tambah siswa', body: '<input type="hidden" id="st-id" value="' + esc(id || '') + '">' +
      '<div class="field"><label class="lbl" for="st-n">Nama lengkap</label><input class="inp" id="st-n" maxlength="80" value="' + esc(s ? s.nama : '') + '"></div>' +
      '<div class="fg2"><div class="field"><label class="lbl" for="st-j">Jenjang</label><select class="inp" id="st-j">' + JENJ.map(j => '<option' + (s && s.jenjang === j ? ' selected' : '') + '>' + j + '</option>').join('') + '</select></div><div class="field"><label class="lbl" for="st-k">Kelas</label><select class="inp" id="st-k">' + kelasOpts(s ? s.jenjang : 'SD', s ? s.kelas : '') + '</select></div></div>' +
      '<div class="field' + (s && s.jenjang === 'SMA' ? '' : ' hide') + '" id="st-pw"><label class="lbl" for="st-pr">Program (SMA)</label><select class="inp" id="st-pr"><option value="">Belum ditentukan</option>' + PROGRAM_SMA.map(x => '<option' + (s && s.program === x ? ' selected' : '') + '>' + x + '</option>').join('') + '</select></div>' +
      '<div class="fg2"><div class="field"><label class="lbl" for="st-w">No. WhatsApp</label><input class="inp" id="st-w" inputmode="tel" maxlength="20" placeholder="08xxxxxxxxxx" value="' + esc(s ? s.wa : '') + '"></div><div class="field"><label class="lbl" for="st-s">SPP per bulan (Rp)</label><input class="inp" id="st-s" type="number" min="0" step="1000" value="' + esc(s ? s.spp : '') + '"></div></div>' +
      '<div class="fg2"><div class="field"><label class="lbl" for="st-u">Username</label><input class="inp" id="st-u" maxlength="40" autocapitalize="none" value="' + esc(s ? s.username : '') + '"></div><div class="field"><label class="lbl" for="st-p">' + (s ? 'Password baru (opsional)' : 'Password awal') + '</label><input class="inp" id="st-p" type="text" maxlength="60" autocomplete="off" placeholder="min. 6 karakter"></div></div>' +
      '<div class="field"><label class="lbl" for="st-t">Status</label><select class="inp" id="st-t"><option value="aktif">Aktif</option><option value="nonaktif"' + (s && s.status === 'nonaktif' ? ' selected' : '') + '>Nonaktif</option></select></div>',
    foot: '<button class="btn btn-ghost" data-act="modal-close">Batal</button><button class="btn btn-pri" data-act="stu-save">Simpan</button>'
  });
}
async function saveStudent() {
  const id = val('st-id');
  const ok = need('st-n', 2) & mark('st-u', !/^[a-z0-9._-]{3,}$/.test(val('st-u').trim().toLowerCase())) & mark('st-p', (!id && val('st-p').length < 6) || (id && val('st-p') && val('st-p').length < 6));
  if (!ok) { toast('Periksa isian: nama, username (min. 3 karakter huruf kecil/angka), dan password (min. 6).', 'error'); return; }
  await api('studentSave', { id: id || undefined, nama: val('st-n').trim(), jenjang: val('st-j'), kelas: val('st-k'), program: val('st-pr'), wa: val('st-w').trim(), spp: val('st-s'), username: val('st-u').trim(), password: val('st-p'), status: val('st-t') });
  bust('slist'); bust('adash'); bust('att:'); bust('blist'); closeModal(); toast('Data siswa disimpan.', 'success'); aStudents();
}

/* ---------- ABSENSI ---------- */
const AT = { tab: 'harian', tanggal: todayStr(), j: '', k: '', rows: [], loaded: false, bulan: todayStr().slice(0, 7) };
function aAttendance() {
  adminFrame('a-attendance', 'Absensi');
  adminBody(attShell());
  AT.tab === 'harian' ? loadAtt() : loadRecap();
}
function attShell() {
  return pageHead('Absensi Siswa', 'Catat kehadiran harian dan lihat rekap bulanan.', '') +
    '<div class="tabs" style="margin-bottom:20px"><button class="' + (AT.tab === 'harian' ? 'on' : '') + '" data-act="at-tab" data-t="harian">' + ico('edit_calendar', 'sm') + 'Absensi Harian</button><button class="' + (AT.tab === 'rekap' ? 'on' : '') + '" data-act="at-tab" data-t="rekap">' + ico('table_chart', 'sm') + 'Rekap Bulanan</button></div><div id="at-body">' + skel(4, 64) + '</div>';
}
function loadAtt() {
  const key = 'att:' + AT.tanggal + '|' + AT.j + '|' + AT.k;
  swr(key, 'attendanceGet', { tanggal: AT.tanggal, jenjang: AT.j, kelas: AT.k }, d => {
    if (S.route !== 'a-attendance' || AT.tab !== 'harian') return;
    AT.rows = d.rows.map(r => Object.assign({}, r)); AT.loaded = true; paintAtt();
  }).catch(e => { const b = $('#at-body'); if (b) b.innerHTML = errBox(e.message, 'retry-att'); });
}
function paintAtt() {
  const b = $('#at-body'); if (!b) return;
  const c = { hadir: 0, izin: 0, sakit: 0, alfa: 0, kosong: 0 };
  AT.rows.forEach(r => { if (c[r.status] !== undefined) c[r.status]++; else c.kosong++; });
  b.innerHTML = '<div class="glass pad" style="margin-bottom:20px"><div class="row gap wrapf"><div class="field" style="margin:0"><label class="lbl" for="at-d">Tanggal</label><input class="inp" id="at-d" type="date" value="' + esc(AT.tanggal) + '" style="width:auto"></div>' +
    '<div class="field" style="margin:0"><label class="lbl" for="at-j">Jenjang</label><select class="inp" id="at-j" style="width:auto"><option value="">Semua</option>' + JENJ.map(j => '<option' + (AT.j === j ? ' selected' : '') + '>' + j + '</option>').join('') + '</select></div>' +
    '<div class="field" style="margin:0"><label class="lbl" for="at-k">Kelas</label><input class="inp" id="at-k" style="width:90px" placeholder="Semua" value="' + esc(AT.k) + '"></div><div class="grow"></div><button class="btn btn-sec s" data-act="at-all">' + ico('done_all', 'sm') + 'Tandai semua hadir</button></div></div>' +
    '<div class="grid g4" style="grid-template-columns:repeat(5,1fr);gap:12px;margin-bottom:20px">' + [['Terdaftar', AT.rows.length, 'groups', 'blue'], ['Hadir', c.hadir, 'check_circle', 'green'], ['Izin', c.izin, 'event_note', 'blue'], ['Sakit', c.sakit, 'medical_services', 'amber'], ['Alfa', c.alfa, 'person_off', 'red']].map(x => '<div class="glass stat-card" style="padding:16px"><div class="row gap-s">' + tile(x[2], x[3]) + '<div><div class="v" style="font-size:24px;margin:0">' + x[1] + '</div><span class="k">' + x[0] + '</span></div></div></div>').join('') + '</div>' +
    '<div class="glass pad">' + (AT.rows.length ? '<div class="tw"><table class="tbl"><thead><tr><th>No</th><th>Siswa</th><th>Status kehadiran</th><th>Catatan</th></tr></thead><tbody>' + AT.rows.map((r, i) => '<tr><td class="muted">' + (i + 1) + '</td><td><div class="cell-u"><span class="avatar">' + esc(initials(r.nama)) + '</span><div><b>' + esc(r.nama) + '</b><span>' + esc(r.jenjang) + (r.kelas ? ' &bull; Kelas ' + esc(r.kelas) : '') + '</span></div></div></td>' +
      '<td><div class="seg-s">' + [['hadir', 'h', 'Hadir'], ['izin', 'i', 'Izin'], ['sakit', 's', 'Sakit'], ['alfa', 'a', 'Alfa']].map(s => '<button class="' + s[1] + (r.status === s[0] ? ' on' : '') + '" data-act="at-set" data-i="' + i + '" data-s="' + s[0] + '">' + s[2] + '</button>').join('') + '</div></td>' +
      '<td><input class="inp" style="height:38px" data-bind="at-note" data-i="' + i + '" maxlength="200" placeholder="Catatan (opsional)" value="' + esc(r.catatan || '') + '"></td></tr>').join('') + '</tbody></table></div>' : empty('group_off', 'Tidak ada siswa', 'Tambahkan siswa aktif atau ubah filter jenjang/kelas.')) + '</div>' +
    (AT.rows.length ? '<div class="glass sticky-bar"><div class="sm"><b>' + (AT.rows.length - c.kosong) + '</b> dari ' + AT.rows.length + ' siswa sudah diisi' + (c.kosong ? ' <span class="muted">(' + c.kosong + ' belum)</span>' : '') + '</div><button class="btn btn-pri" data-act="at-save">' + ico('check', 'sm') + 'Simpan Absensi</button></div>' : '');
}
async function saveAtt() {
  const items = AT.rows.filter(r => r.status).map(r => ({ idSiswa: r.idSiswa, status: r.status, catatan: r.catatan || '' }));
  if (!items.length) { toast('Pilih status kehadiran minimal satu siswa.', 'error'); return; }
  const d = await api('attendanceSave', { tanggal: AT.tanggal, items: items });
  bust('att:'); bust('adash'); toast('Absensi tersimpan (' + d.disimpan + ' siswa).', 'success');
}
function loadRecap() {
  swr('recap:' + AT.bulan, 'attendanceRecap', { bulan: AT.bulan }, d => {
    if (S.route !== 'a-attendance' || AT.tab !== 'rekap') return;
    $('#at-body').innerHTML = '<div class="glass pad" style="margin-bottom:20px"><div class="field" style="margin:0"><label class="lbl" for="rc-b">Bulan</label><input class="inp" id="rc-b" type="month" value="' + esc(AT.bulan) + '" style="width:auto"></div></div>' +
      '<div class="glass pad"><h3 style="font-size:18px;margin-bottom:12px">Rekap ' + esc(monthLabel(d.bulan)) + '</h3>' + (d.rows.length ? '<div class="tw"><table class="tbl"><thead><tr><th>Siswa</th><th>Hadir</th><th>Izin</th><th>Sakit</th><th>Alfa</th><th>Kehadiran</th></tr></thead><tbody>' + d.rows.map(r => '<tr><td><b>' + esc(r.nama) + '</b><div class="xs muted">' + esc(r.jenjang) + (r.kelas ? ' &bull; Kelas ' + esc(r.kelas) : '') + '</div></td><td class="tnum">' + r.hadir + '</td><td class="tnum">' + r.izin + '</td><td class="tnum">' + r.sakit + '</td><td class="tnum">' + r.alfa + '</td><td style="min-width:150px"><div class="row gap-s"><div class="bar grow ' + (r.rate >= 80 ? 'teal' : 'amber') + '"><i style="width:' + r.rate + '%"></i></div><b class="tnum sm">' + r.rate + '%</b></div></td></tr>').join('') + '</tbody></table></div>' : empty('table_chart', 'Belum ada data', 'Belum ada siswa atau absensi pada bulan ini.')) + '</div>';
  }).catch(e => { const b = $('#at-body'); if (b) b.innerHTML = errBox(e.message, 'retry-att'); });
}

/* ---------- TAGIHAN ---------- */
const BF = { bulan: '', st: '', q: '' };
function aBilling() {
  adminFrame('a-billing', 'Tagihan');
  if (!cache.blist) adminBody(skel(1, 60) + skel(5, 64));
  swr('blist', 'billingList', {}, d => { if (S.route === 'a-billing') { adminBody(billingShell(d)); paintBilling(); } }).catch(loadErr('retry-billing'));
  if (S.params.open === 'create') { S.params.open = ''; setTimeout(billCreateModal, 50); }
}
function billingShell(d) {
  const months = Array.from(new Set(d.map(b => b.bulan))).sort().reverse();
  return pageHead('Tagihan Bulanan', 'Terbitkan tagihan per siswa (SPP otomatis + biaya tambahan), tandai lunas, dan ingatkan via WhatsApp.', (d.length ? '<button class="btn btn-danger" data-act="bill-del-all">' + ico('delete', 'sm') + 'Hapus semua tagihan</button>' : '') + '<button class="btn btn-pri" data-act="bill-create">' + ico('add_circle', 'sm') + 'Terbitkan Tagihan</button>') +
    '<div id="bill-sum" class="grid g3" style="margin-bottom:20px"></div>' +
    '<div class="glass pad"><div class="row gap wrapf" style="margin-bottom:14px"><div class="search">' + ico('search') + '<input class="inp" id="bf-q" placeholder="Cari nama siswa..." value="' + esc(BF.q) + '" autocomplete="off"></div>' +
    '<select class="inp" id="bf-b" style="width:auto"><option value="">Semua bulan</option>' + months.map(m => '<option value="' + m + '"' + (BF.bulan === m ? ' selected' : '') + '>' + esc(monthLabel(m)) + '</option>').join('') + '</select>' +
    '<select class="inp" id="bf-s" style="width:auto"><option value="">Semua status</option><option value="belum"' + (BF.st === 'belum' ? ' selected' : '') + '>Belum bayar</option><option value="menunggu"' + (BF.st === 'menunggu' ? ' selected' : '') + '>Menunggu verifikasi</option><option value="lunas"' + (BF.st === 'lunas' ? ' selected' : '') + '>Lunas</option></select></div><div class="tw" id="bill-tbl"></div></div>';
}
function paintBilling() {
  const t = $('#bill-tbl'); if (!t || !cache.blist) return;
  const q = BF.q.trim().toLowerCase();
  const list = cache.blist.data.filter(b => (!BF.bulan || b.bulan === BF.bulan) && (!BF.st || b.status === BF.st) && (!q || String(b.nama).toLowerCase().indexOf(q) > -1));
  const unpaid = list.filter(b => b.status !== 'lunas'), paid = list.filter(b => b.status === 'lunas'), sum = a => a.reduce((s, b) => s + b.nominal, 0);
  $('#bill-sum').innerHTML = [['Belum dibayar', rp(sum(unpaid)), unpaid.length + ' tagihan', 'pending_actions', 'amber'], ['Sudah lunas', rp(sum(paid)), paid.length + ' tagihan', 'task_alt', 'green'], ['Total tagihan', rp(sum(list)), list.length + ' tagihan', 'receipt_long', 'blue']].map(x => '<div class="glass stat-card"><div class="row between"><span class="k">' + x[0] + '</span>' + tile(x[3], x[4]) + '</div><div class="v" style="font-size:26px">' + x[1] + '</div><p class="sm muted">' + x[2] + '</p></div>').join('');
  t.innerHTML = list.length ? '<table class="tbl"><thead><tr><th>Siswa</th><th>Bulan</th><th>Nominal</th><th>Status</th><th>Tgl. bayar</th><th>Atas nama / ID transaksi</th><th>Tgl. transfer</th><th>Jam transfer</th><th></th></tr></thead><tbody>' + list.map(b => '<tr><td><div class="cell-u"><span class="avatar">' + esc(initials(b.nama)) + '</span><div><b>' + esc(b.nama) + '</b><span>' + esc(b.jenjang) + (b.kelas ? ' &bull; Kelas ' + esc(b.kelas) : '') + '</span></div></div></td><td>' + esc(monthLabel(b.bulan)) + '</td><td class="tnum"><b>' + rp(b.nominal) + '</b>' + billDetail(b) + '</td><td>' + sChip(b.status) + (b.status === 'belum' && b.tolak ? '<div class="xs" style="color:var(--r-tx);margin-top:4px">Bukti ditolak: ' + esc(b.tolak) + '</div>' : '') + '</td><td class="muted">' + (b.tglBayar ? esc(fmtDate(b.tglBayar)) : '-') + '</td>' + '<td class="sm">' + (b.trfNama ? esc((b.trfMetode === 'qris' ? 'ID: ' : '') + b.trfNama) : '<span class="muted">-</span>') + '</td><td class="sm tnum">' + (b.trfTgl ? esc(fmtDate(b.trfTgl)) : '<span class="muted">-</span>') + '</td><td class="sm tnum">' + (b.trfJam ? esc(b.trfJam) : '<span class="muted">-</span>') + '</td>' +
    '<td><div class="acts">' + (b.buktiUrl ? '<button class="btn btn-sec s" data-act="view-proof" data-url="' + esc(b.buktiUrl) + '" data-info="' + esc(b.trf || '') + '">' + ico('image', 'sm') + 'Bukti</button>' : '') + (b.status === 'menunggu' ? '<button class="btn btn-sec s" style="color:var(--r-tx)" data-act="bill-reject" data-id="' + esc(b.id) + '">Tolak</button>' : '') + (b.status === 'lunas' ? '<button class="btn btn-pri s" data-act="inv-open" data-id="' + esc(b.id) + '">' + ico('print', 'sm') + 'Cetak invoice</button><button class="btn btn-sec s" data-act="bill-mark" data-id="' + esc(b.id) + '" data-s="belum">Batalkan lunas</button>' : '<button class="btn btn-teal s" data-act="bill-mark" data-id="' + esc(b.id) + '" data-s="lunas">' + ico('check', 'sm') + 'Lunas</button>' + (b.wa ? '<a class="icon-btn" target="_blank" rel="noopener" aria-label="Ingatkan via WhatsApp" href="' + esc(waLink(b.wa, 'Halo ' + b.nama + ', mengingatkan tagihan les bulan ' + monthLabel(b.bulan) + ' sebesar ' + rp(b.nominal) + (b.biayaLain > 0 ? ' (' + billText(b) + ')' : '') + '. Terima kasih.')) + '">' + ico('chat') + '</a>' : '<button class="icon-btn" data-act="no-wa" aria-label="Ingatkan via WhatsApp">' + ico('chat') + '</button>')) +
    '<button class="icon-btn" data-act="bill-edit" data-id="' + esc(b.id) + '" aria-label="Ubah">' + ico('edit') + '</button><button class="icon-btn danger" data-act="bill-del" data-id="' + esc(b.id) + '" aria-label="Hapus">' + ico('delete') + '</button></div></td></tr>').join('') + '</tbody></table>' : empty('receipt_long', 'Belum ada tagihan', 'Klik "Terbitkan Tagihan" untuk membuat tagihan per siswa.');
}
const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
/** Pemilih bulan (dua kotak pilihan) agar format selalu benar: hasilnya YYYY-MM. Aman di semua browser. */
function monthPick(id, v) {
  const y0 = new Date().getFullYear(), cur = v || todayStr().slice(0, 7), cy = num(cur.slice(0, 4)), cm = cur.slice(5, 7);
  let yrs = []; for (let y = Math.min(y0 - 2, cy); y <= Math.max(y0 + 2, cy); y++) yrs.push(y);
  return '<div class="row between gap-s" id="' + id + '-auto"><b id="' + id + '-lbl" style="font-size:17px">' + esc(monthLabel(cur)) + '</b><span class="xs muted grow">otomatis bulan ini</span><button type="button" class="btn btn-ghost s" data-act="mp-edit" data-t="' + id + '">Ganti bulan</button></div>' +
    '<div class="fg2 hide" id="' + id + '-sel" style="gap:8px"><select class="inp" id="' + id + '-m" aria-label="Bulan">' + MONTHS.map((m, i) => { const k = String(i + 1).padStart(2, '0'); return '<option value="' + k + '"' + (k === cm ? ' selected' : '') + '>' + m + '</option>'; }).join('') + '</select><select class="inp" id="' + id + '-y" aria-label="Tahun">' + yrs.map(y => '<option' + (y === cy ? ' selected' : '') + '>' + y + '</option>').join('') + '</select></div>';
}
const getMonth = id => val(id + '-y') + '-' + val(id + '-m');
/* biaya tambahan: baris keterangan + nominal */
function bxRow(k, n) {
  return '<div class="row gap-s bx-row" style="margin-bottom:8px"><input class="inp grow bx-k" placeholder="Keterangan (mis. Buku, Seragam)" maxlength="60" autocomplete="off" value="' + esc(k || '') + '"><input class="inp bx-n" type="number" min="0" step="1000" placeholder="Rp" style="width:130px" autocomplete="off" value="' + (n || '') + '"><button type="button" class="icon-btn" data-act="bx-del" aria-label="Hapus baris" title="Hapus baris">' + ico('close') + '</button></div>';
}
const bxBlock = (id, list) => '<div class="field"><label class="lbl">Biaya tambahan (opsional)</label><div id="' + id + '">' + (list || []).map(x => bxRow(x.k, x.n)).join('') + '</div><button type="button" class="btn btn-sec s" data-act="bx-add" data-t="' + id + '">' + ico('add', 'sm') + 'Tambah biaya</button></div>';
const bxCollect = id => Array.from(document.querySelectorAll('#' + id + ' .bx-row')).map(r => ({ k: $('.bx-k', r).value.trim(), n: num($('.bx-n', r).value) })).filter(x => x.n > 0);
const dkBlock = (id, tipe, nilai) => '<div class="field"><label class="lbl">Diskon (opsional)</label><div class="row gap-s"><select class="inp" id="' + id + '-t" style="width:130px" aria-label="Jenis diskon"><option value="rp"' + (tipe !== 'persen' ? ' selected' : '') + '>Rupiah (Rp)</option><option value="persen"' + (tipe === 'persen' ? ' selected' : '') + '>Persen (%)</option></select><input class="inp grow" id="' + id + '-n" type="number" min="0" step="any" placeholder="0" autocomplete="off" value="' + (nilai || '') + '"></div></div>';
const dkGet = id => ({ tipe: val(id + '-t'), nilai: num(val(id + '-n')) });
const dkRp = (gross, d) => { const n = Math.max(0, d.nilai); if (!n) return 0; return d.tipe === 'persen' ? Math.round(gross * Math.min(n, 100) / 100) : Math.min(Math.round(n), gross); };
const dkLabel = b => b.diskonTipe === 'persen' ? ' (' + b.diskonNilai + '%)' : '';
const billDetail = b => (b.biayaLain > 0 || b.diskon > 0 ? '<div class="xs muted">SPP ' + rp(b.spp) + (b.rincian || []).map(x => ' + ' + esc(x.k) + ' ' + rp(x.n)).join('') + (b.diskon > 0 ? ' - Diskon' + dkLabel(b) + ' ' + rp(b.diskon) : '') + '</div>' : '');
const billText = b => 'SPP ' + rp(b.spp) + (b.rincian || []).map(x => ' + ' + x.k + ' ' + rp(x.n)).join('') + (b.diskon > 0 ? ' - Diskon ' + rp(b.diskon) : '');
const BC = { mode: 'one', students: [] };
function bcTotal() {
  const el = $('#bc-tot'); if (!el) return;
  const ex = bxCollect('bc-bx').reduce((a, x) => a + x.n, 0), dk = dkGet('bc-dk');
  if (BC.mode === 'one') {
    const gross = num(val('bc-spp')) + ex, d = dkRp(gross, dk);
    el.innerHTML = (d ? 'Subtotal ' + rp(gross) + ' &minus; diskon ' + rp(d) + '<br>' : '') + 'Total tagihan: <b>' + rp(gross - d) + '</b>';
  } else el.innerHTML = 'Total per siswa: <b>SPP masing-masing' + (ex ? ' + ' + rp(ex) : '') + (dk.nilai ? ' &minus; diskon ' + (dk.tipe === 'persen' ? dk.nilai + '%' : rp(dk.nilai)) : '') + '</b>';
}
async function billCreateModal() {
  const all = (cache.slist && cache.slist.data) || await api('studentList', {});
  BC.students = all.filter(u => u.status !== 'nonaktif').sort((a, b) => String(a.nama).localeCompare(String(b.nama)));
  if (!BC.students.length) { toast('Belum ada siswa aktif. Tambahkan siswa dulu di menu Siswa.', 'warn'); return; }
  BC.mode = 'one';
  const first = BC.students[0];
  openModal({
    title: 'Terbitkan tagihan', wide: true, body: '<div class="field"><label class="lbl">Bulan tagihan</label>' + monthPick('bc-b') + '</div>' +
      '<div class="seg" style="margin-bottom:14px"><button type="button" class="on" data-act="bc-mode" data-m="one">Satu siswa</button><button type="button" data-act="bc-mode" data-m="many">Beberapa siswa</button></div>' +
      '<div id="bc-one"><div class="field"><label class="lbl" for="bc-s">Siswa</label><select class="inp" id="bc-s">' + BC.students.map(u => '<option value="' + esc(u.id) + '" data-spp="' + u.spp + '">' + esc(u.nama) + ' - ' + esc(u.jenjang) + (u.kelas ? ' kelas ' + esc(u.kelas) : '') + '</option>').join('') + '</select></div>' +
      '<div class="field"><label class="lbl" for="bc-spp">SPP bulan ini (Rp)</label><input class="inp" id="bc-spp" type="number" min="0" step="1000" autocomplete="off" value="' + first.spp + '"><p class="xs muted" style="margin-top:6px">Terisi otomatis dari SPP siswa. Boleh diubah khusus untuk tagihan ini.</p></div></div>' +
      '<div id="bc-many" class="hide"><div class="row between" style="margin-bottom:8px"><span class="sm muted">SPP mengikuti data masing-masing siswa.</span><button type="button" class="btn btn-ghost s" data-act="bc-all">Pilih semua</button></div><div class="bc-list">' + BC.students.map(u => '<label class="bc-item"><input type="checkbox" class="bc-chk" value="' + esc(u.id) + '"' + (u.spp > 0 ? '' : ' disabled') + '><span class="grow"><b>' + esc(u.nama) + '</b> <span class="xs muted">' + esc(u.jenjang) + (u.kelas ? ' ' + esc(u.kelas) : '') + '</span></span><span class="tnum sm">' + (u.spp > 0 ? rp(u.spp) : 'SPP belum diisi') + '</span></label>').join('') + '</div></div>' +
      bxBlock('bc-bx', []) + dkBlock('bc-dk', 'rp', '') +
      '<div class="field"><label class="lbl" for="bc-c">Catatan (opsional)</label><input class="inp" id="bc-c" maxlength="200" autocomplete="off"></div><div class="note" id="bc-tot" style="font-size:15px"></div>',
    foot: '<button class="btn btn-ghost" data-act="modal-close">Batal</button><button class="btn btn-pri" data-act="bill-create-do">Terbitkan</button>',
    onOpen: bcTotal
  });
}
async function createBills() {
  const bulan = getMonth('bc-b'), biaya = bxCollect('bc-bx'), catatan = val('bc-c').trim(), diskon = dkGet('bc-dk');
  let rows;
  if (BC.mode === 'one') {
    if (num(val('bc-spp')) + biaya.reduce((a, x) => a + x.n, 0) <= 0) { mark('bc-spp', true); toast('Isi SPP atau biaya tambahan.', 'error'); return; }
    rows = [{ idSiswa: val('bc-s'), spp: val('bc-spp') === '' ? 0 : val('bc-spp'), biaya: biaya, diskon: diskon, catatan: catatan }];
  } else {
    rows = Array.from(document.querySelectorAll('.bc-chk:checked')).map(c => ({ idSiswa: c.value, biaya: biaya, diskon: diskon, catatan: catatan }));
    if (!rows.length) { toast('Centang minimal satu siswa.', 'error'); return; }
  }
  const d = await api('billingCreate', { bulan: bulan, rows: rows });
  bust('blist'); bust('adash'); closeModal();
  toast(d.dibuat + ' tagihan diterbitkan' + (d.dilewati ? '. ' + d.dilewati + ' dilewati (SPP bulan itu sudah ada).' : '.'), d.dibuat ? 'success' : 'warn'); aBilling();
}
function beTotal() {
  const el = $('#be-tot'); if (!el) return;
  const gross = num(val('be-spp')) + bxCollect('be-bx').reduce((a, x) => a + x.n, 0), d = dkRp(gross, dkGet('be-dk'));
  el.innerHTML = (d ? 'Subtotal ' + rp(gross) + ' &minus; diskon ' + rp(d) + '<br>' : '') + 'Total tagihan: <b>' + rp(gross - d) + '</b>';
}
function billRejectModal(id) {
  const b = cache.blist.data.find(x => x.id === id); if (!b) return;
  openModal({
    title: 'Tolak bukti pembayaran', body: '<input type="hidden" id="br-id" value="' + esc(id) + '"><p class="sm muted" style="margin-bottom:14px"><b>' + esc(b.nama) + '</b> &bull; ' + esc(monthLabel(b.bulan)) + ' &bull; ' + rp(b.nominal) + '</p><div class="field"><label class="lbl" for="br-c">Alasan penolakan</label><input class="inp" id="br-c" maxlength="200" placeholder="mis. Nominal tidak sesuai" autocomplete="off"></div><p class="xs muted">Tagihan kembali ke Belum bayar. Siswa melihat alasan ini dan bisa mengunggah bukti baru.</p>',
    foot: '<button class="btn btn-ghost" data-act="modal-close">Batal</button><button class="btn btn-pri" data-act="bill-reject-do">Tolak bukti</button>'
  });
}
function billEditModal(id) {
  const b = cache.blist.data.find(x => x.id === id); if (!b) return;
  openModal({
    title: 'Ubah tagihan', body: '<input type="hidden" id="be-id" value="' + esc(id) + '"><p class="sm muted" style="margin-bottom:14px"><b>' + esc(b.nama) + '</b> &bull; ' + esc(monthLabel(b.bulan)) + '</p><div class="field"><label class="lbl" for="be-spp">SPP (Rp)</label><input class="inp" id="be-spp" type="number" min="0" step="1000" autocomplete="off" value="' + b.spp + '"></div>' + bxBlock('be-bx', b.rincian) + dkBlock('be-dk', b.diskonTipe, b.diskonNilai) + '<div class="field"><label class="lbl" for="be-c">Catatan</label><input class="inp" id="be-c" maxlength="200" autocomplete="off" value="' + esc(b.catatan || '') + '"></div><div class="note" id="be-tot" style="font-size:15px"></div>',
    foot: '<button class="btn btn-ghost" data-act="modal-close">Batal</button><button class="btn btn-pri" data-act="bill-edit-do">Simpan</button>', onOpen: beTotal
  });
}

/* ---------- UJIAN ---------- */
/* Ujian & Soal: tab Ujian (per kelas, bisa dicari dan disaring) dan tab Paket Bundling, supaya tetap ringkas walau isinya ratusan. */
const XF = { tab: 'ujian', q: '', pq: '', lv: '', mp: '', ak: '', st: '', s: '', page: 1, pp: 15 };
const LV_URUT = ['SD', 'SMP', 'SMA', 'SMK', 'Umum'];
/** Urutan tingkat: SD dulu, lalu kelas kecil ke besar, lalu program. */
const lvCmp = (a, b) => LV_URUT.indexOf(a.jenjang) - LV_URUT.indexOf(b.jenjang) || num(a.kelas) - num(b.kelas) || String(a.program || '').localeCompare(String(b.program || ''));
const judulCmp = (a, b) => String(a.judul).localeCompare(String(b.judul), 'id', { numeric: true, sensitivity: 'base' });
/** Daftar tingkat yang ada isinya: [{ k, n }]. */
function lvList(list) {
  const m = {}; list.slice().sort(lvCmp).forEach(e => { const k = levelLabel(e); (m[k] = m[k] || { k: k, n: 0 }).n++; });
  return Object.keys(m).map(k => m[k]);
}
function lvPills(list, cur, act) {
  const l = lvList(list); if (l.length < 2) return '';
  const b = (v, t, n) => '<button type="button" class="bk-jj' + (cur === v ? ' on' : '') + '" data-act="' + act + '" data-v="' + esc(v) + '" aria-pressed="' + (cur === v) + '">' + esc(t) + '<span>' + n + '</span></button>';
  return '<div class="bk-jjs" role="group" aria-label="Kelas">' + b('', 'Semua kelas', list.length) + l.map(o => b(o.k, o.k, o.n)).join('') + '</div>';
}
/** Tombol saring mata pelajaran. '-' = mapel tidak terbaca dari judul dan belum diisi. */
const mpKey = e => mapelOf(e) || '-';
function mpPills(list, cur, act, kosong) {
  const m = {}; list.forEach(e => { const k = mpKey(e); m[k] = (m[k] || 0) + 1; }); const ks = Object.keys(m).sort(urutAlami); if (ks.length < 2) return '';
  const b = (v, t, n) => '<button type="button" class="bk-jj' + (cur === v ? ' on' : '') + '" data-act="' + act + '" data-v="' + esc(v) + '" aria-pressed="' + (cur === v) + '">' + esc(t) + '<span>' + n + '</span></button>';
  return '<div class="bk-jjs mp" role="group" aria-label="Mata pelajaran">' + b('', 'Semua mapel', list.length) + ks.map(k => b(k, k === '-' ? kosong : k, m[k])).join('') + '</div>';
}
/** Dua baris saring (kelas, lalu mapel di kelas itu). Posisi geser tiap baris dijaga saat digambar ulang. */
function isiPills(el, html) {
  const x = $$('.bk-jjs', el).map(r => [r.className, r.scrollLeft]); el.innerHTML = html;
  $$('.bk-jjs', el).forEach(r => { const o = x.find(i => i[0] === r.className); if (o) r.scrollLeft = o[1]; });
}
/** Isi <select> ujian, dikelompokkan per tingkat. ket(e) = keterangan di belakang judul. */
function ujianOpts(list, sel, ket) {
  const l = list.slice().sort((a, b) => lvCmp(a, b) || judulCmp(a, b));
  return lvList(l).map(o => '<optgroup label="' + esc(o.k) + '">' + l.filter(e => levelLabel(e) === o.k).map(e => '<option value="' + esc(e.id) + '"' + (sel === e.id ? ' selected' : '') + '>' + esc(e.judul) + (ket ? ' ' + esc(ket(e)) : '') + '</option>').join('') + '</optgroup>').join('');
}
/** Gambar ulang tanpa membuat kolom pencarian yang sedang diketik kehilangan kursor. */
function jagaFokus(ids, fn) {
  const a = document.activeElement, id = a && ids.indexOf(a.id) > -1 ? a.id : '', p = id ? a.selectionStart : 0, y = window.scrollY;
  fn(); window.scrollTo(0, y);
  const i = id && document.getElementById(id); if (i) { i.focus({ preventScroll: true }); i.setSelectionRange(p, p); }
}
const lvBadge = e => '<span class="ux-lv j-' + esc(String(e.jenjang).toLowerCase()) + '" aria-hidden="true">' + (e.kelas ? '<b>' + esc(e.kelas) + '</b><small>' + esc(e.jenjang) + '</small>' : '<small class="solo">' + esc(e.jenjang) + '</small>') + '</span>';
const paketAll = () => (cache.pklist && cache.pklist.data) || [];
const pembJual = e => e.akses !== 'les' && e.tampilPembahasan === 'beli' && num(e.hargaPembahasan) > 0;

function aExams() {
  adminFrame('a-exams', 'Ujian & Soal');
  if (!cache.xlist) adminBody(skel(1, 60) + skel(4, 70));
  const draw = () => { if (S.route === 'a-exams' && cache.xlist) jagaFokus(['ux-q', 'px-q'], () => { adminBody(examsAdminHtml(cache.xlist.data)); uxPaint(); }); };
  swr('xlist', 'examList', {}, d => { if (!cache.xlist) cache.xlist = { data: d }; draw(); }).then(draw).catch(loadErr('retry-exams-a'));
  swr('pklist', 'paketList', {}, () => draw()).then(draw).catch(() => {});
}
const SEL = { ex: new Set(), cd: new Set(), st: new Set(), py: new Set() };
const chk = (g, id, on) => '<input type="checkbox" class="chk" data-act="sel" data-g="' + g + '" data-id="' + esc(id) + '"' + (on ? ' checked' : '') + ' aria-label="Pilih">';
/** Rincian harga satu ujian untuk admin: akses soal, pembahasan, dan total bila pembeli mengambil keduanya. */
function hargaUjianHtml(e) {
  const paid = e.akses === 'berbayar', jual = pembJual(e), hp = num(e.hargaPembahasan);
  const r = (a, b, c) => '<div' + (c ? ' class="' + c + '"' : '') + '><span>' + a + '</span><b>' + b + '</b></div>';
  return '<div class="hrg">' + r('Soal', paid ? rp(e.harga) : 'Gratis') + r('Pembahasan', jual ? rp(hp) : (e.tampilPembahasan === 'tidak' ? 'Tidak ada' : (paid ? 'Termasuk' : 'Gratis'))) + (paid && jual ? r('Total', rp(num(e.harga) + hp), 'tot') : '') + '</div>';
}
function uxFilter() {
  const q = XF.q.trim().toLowerCase();
  const l = cache.xlist.data.filter(e => (!XF.lv || levelLabel(e) === XF.lv) && (!XF.mp || mpKey(e) === XF.mp) && (!XF.ak || e.akses === XF.ak) &&
    (!XF.st || (XF.st === 'kosong' ? noSoal(e) : XF.st === 'jadwal' ? examSoon(e) : e.status === XF.st)) &&
    (!q || (e.judul + ' ' + mapelOf(e) + ' ' + levelLabel(e) + ' ' + (e.deskripsi || '')).toLowerCase().indexOf(q) > -1));
  const bawaan = (a, b) => lvCmp(a, b) || judulCmp(a, b);
  return l.sort(XF.s === 'baru' ? (a, b) => String(b.tglPosting || '').localeCompare(String(a.tglPosting || '')) || bawaan(a, b)
    : XF.s === 'ramai' ? (a, b) => num(b.peserta) - num(a.peserta) || bawaan(a, b)
    : XF.s === 'judul' ? judulCmp : bawaan);
}
function uxPage() {
  const list = uxFilter(), pages = Math.max(1, Math.ceil(list.length / XF.pp)); XF.page = Math.min(Math.max(1, XF.page), pages);
  const st = (XF.page - 1) * XF.pp; return { list: list, pages: pages, st: st, shown: list.slice(st, st + XF.pp) };
}
function examsAdminHtml(all) {
  const pk = paketAll(), tab = XF.tab, kosong = all.filter(noSoal).length, aktif = all.filter(e => e.status === 'aktif').length;
  const t = (k, ic, lb, n) => '<button role="tab" aria-selected="' + (tab === k) + '" class="' + (tab === k ? 'on' : '') + '" data-act="ux-tab" data-t="' + k + '">' + ico(ic, 'sm') + lb + ' <span class="cnt">' + n + '</span></button>';
  return pageHead('Ujian &amp; Soal', '<b>' + aktif + '</b> ujian aktif' + (all.length > aktif ? ', <b>' + (all.length - aktif) + '</b> draft' : '') + (kosong ? ', <b>' + kosong + '</b> belum punya soal' : '') + '.',
    tab === 'paket' ? '<button class="btn btn-pri" data-act="pk-new">' + ico('add_circle', 'sm') + 'Buat Paket</button>' : '<button class="btn btn-pri" data-act="ex-edit" data-id="">' + ico('add_circle', 'sm') + 'Buat Ujian</button>') +
    '<div class="tabs" style="margin-bottom:14px" role="tablist">' + t('ujian', 'quiz', 'Ujian', all.length) + t('paket', 'inventory_2', 'Paket Bundling', pk.length) + '</div>' +
    (tab === 'paket' ? paketAdminHtml() : (all.length ? '<div id="ux-lv"></div><div class="glass pad ux-main">' + uxTools() + '<div id="ux-tbl"></div></div><div id="ux-bar"></div>' : '<div class="glass pad">' + empty('quiz', 'Belum ada ujian', 'Klik Buat Ujian, lalu ambil soalnya dari Bank Soal.') + '</div>') +
    '<div style="margin-top:16px">' + guide('ujian', 'Cara menyiapkan ujian', [
      'Siapkan soal di menu <b>Bank Soal</b>. Soal yang memakai bacaan yang sama cukup ditautkan ke satu <b>wacana</b> (contoh: Wacana A untuk soal 1 s.d. 5).',
      'Klik <b>Buat Ujian</b>, lalu isi judul, kelas, durasi, dan jenis akses (Trial gratis, Siswa les, atau Berbayar).',
      'Klik <b>Atur soal</b> pada ujian itu, lalu <b>Ambil dari Bank Soal</b>. Urutan soal bisa diatur dengan tombol panah.',
      'Saring daftar menurut kelas dan <b>mata pelajaran</b>. Mapel dibaca dari judul. Bila tidak terbaca, isi lewat Lainnya > Ubah pengaturan.',
      'Tombol <b>Lainnya</b> berisi Pratinjau (layar ujian persis seperti siswa), Hasil peserta, Ubah pengaturan, Jadikan draft, dan Hapus.',
      'Centang beberapa ujian untuk mengaktifkan, menjadikan draft, menggabungkan ke paket, atau menghapusnya sekaligus.'
    ]) + '</div>');
}
function uxTools() {
  const o = (v, t, s) => '<option value="' + v + '"' + (s === v ? ' selected' : '') + '>' + t + '</option>';
  return '<div class="ux-tools"><div class="search">' + ico('search') + '<input class="inp" id="ux-q" placeholder="Cari judul ujian..." value="' + esc(XF.q) + '" autocomplete="off"></div>' +
    '<select class="inp" id="ux-ak" aria-label="Jenis akses">' + o('', 'Akses', XF.ak) + o('berbayar', 'Berbayar', XF.ak) + o('trial', 'Free Trial', XF.ak) + o('les', 'Siswa Les', XF.ak) + '</select>' +
    '<select class="inp" id="ux-st" aria-label="Status">' + o('', 'Status', XF.st) + o('aktif', 'Aktif', XF.st) + o('draft', 'Draft', XF.st) + o('jadwal', 'Terjadwal', XF.st) + o('kosong', 'Belum ada soal', XF.st) + '</select>' +
    '<select class="inp" id="ux-s" aria-label="Urutan">' + o('', 'Urutan', XF.s) + o('baru', 'Terbaru dulu', XF.s) + o('judul', 'Judul A-Z', XF.s) + o('ramai', 'Peserta terbanyak', XF.s) + '</select></div>';
}
function uxRow(e) {
  const on = SEL.ex.has(e.id), id = ' data-id="' + esc(e.id) + '"', np = paketAll().filter(p => p.ids.indexOf(e.id) > -1).length;
  const m = (act, ic, t, x) => '<button type="button" role="menuitem" data-act="' + act + '"' + id + (x || '') + '>' + ico(ic, 'sm') + t + '</button>';
  return '<article class="ux-r' + (on ? ' sel' : '') + '"' + id + '><label class="bk-ck">' + chk('ex', e.id, on) + '</label>' + lvBadge(e) +
    '<div class="ux-i"><button type="button" class="ux-t" data-act="goto" data-to="a-q"' + id + ' title="Atur soal ujian ini">' + esc(e.judul) + '</button>' +
    '<div class="ux-m">' + [noSoal(e) ? '' : num(e.jumlahSoal) + ' soal', num(e.durasi) + ' menit', num(e.peserta) + ' peserta', np ? 'ada di ' + np + ' paket' : '', e.tglTerbit ? (examSoon(e) ? 'terjadwal ' : 'terbit ') + esc(fmtDate(e.tglTerbit)) : ''].filter(Boolean).map(x => '<span>' + x + '</span>').join('') + '</div>' +
    '<div class="ux-c">' + (e.mapel && mapelJudul(e.judul) !== e.mapel ? chip(e.mapel, 'blue') : '') + (e.program ? chip(e.program, 'purple') : '') + sChip(e.akses) + sChip(e.status) + (noSoal(e) ? '<span title="Selama belum ada soal, peserta melihat tombol Coming Soon yang tidak bisa ditekan">' + chip('Belum ada soal', 'red') + '</span>' : '') + '</div></div>' +
    hargaUjianHtml(e) +
    '<div class="ux-a"><button class="btn btn-sec s" data-act="goto" data-to="a-q"' + id + '>' + ico('edit_note', 'sm') + 'Atur soal</button><div class="ux-dd"><button type="button" class="btn btn-ghost s" data-act="ux-menu" aria-haspopup="menu" aria-expanded="false" aria-label="Menu lainnya untuk ' + esc(e.judul) + '">Lainnya' + ico('expand_more', 'sm') + '</button><div class="ux-mn" role="menu" hidden>' +
    m('ex-preview', 'visibility', 'Pratinjau') + m('ex-results', 'leaderboard', 'Hasil peserta') + m('ex-edit', 'edit', 'Ubah pengaturan') + (e.status === 'aktif' ? m('ux-status', 'visibility_off', 'Jadikan draft', ' data-st="draft"') : m('ux-status', 'check_circle', 'Aktifkan', ' data-st="aktif"')) + m('ex-del', 'delete', 'Hapus ujian', ' class="danger-t"') + '</div></div></div></article>';
}
function uxPaint() {
  const t = $('#ux-tbl'); if (!t || !cache.xlist) return;
  const all = cache.xlist.data;
  Array.from(SEL.ex).forEach(id => { if (!all.some(e => e.id === id)) SEL.ex.delete(id); });
  if (XF.lv && !all.some(e => levelLabel(e) === XF.lv)) XF.lv = '';
  const sk = all.filter(e => !XF.lv || levelLabel(e) === XF.lv); if (XF.mp && !sk.some(e => mpKey(e) === XF.mp)) XF.mp = '';
  isiPills($('#ux-lv'), lvPills(all, XF.lv, 'ux-lv') + mpPills(sk, XF.mp, 'ux-mp', 'Mapel belum diisi'));
  const pg = uxPage(), list = pg.list, shown = pg.shown, grup = !XF.lv && !XF.s; let last = '';
  t.innerHTML = list.length ? '<div class="bk-info"><label class="row gap-s sm"><input type="checkbox" class="chk" data-act="sel-all" data-g="ex"' + (shown.every(e => SEL.ex.has(e.id)) ? ' checked' : '') + '> Pilih halaman ini</label>' + (list.length > shown.length ? '<button type="button" class="bk-link" data-act="ux-semua">Pilih semua ' + list.length + ' ujian</button>' : '') + (XF.q || XF.ak || XF.st ? '<button type="button" class="bk-link" data-act="ux-reset">Hapus filter</button>' : '') + '<span class="xs muted ux-n">' + list.length + ' ujian</span></div>' +
    '<div class="ux-list">' + shown.map(e => { const k = levelLabel(e); let h = ''; if (grup && k !== last) { last = k; h = '<h2 class="ux-g">' + esc(k) + '<span>' + list.filter(x => levelLabel(x) === k).length + ' ujian</span></h2>'; } return h + uxRow(e); }).join('') + '</div>' +
    (pg.pages > 1 ? '<div class="pager-wrap ux-pg"><span class="xs muted">' + (pg.st + 1) + '&ndash;' + (pg.st + shown.length) + ' dari ' + list.length + '</span>' + pagerHtml(XF.page, pg.pages, 'ux-page') + '</div>' : '')
    : empty('search_off', 'Ujian tidak ditemukan', 'Tidak ada ujian yang cocok dengan pencarian atau filter ini.', '<button class="btn btn-sec s" style="margin-top:10px" data-act="ux-reset">Hapus filter</button>');
  const n = SEL.ex.size;
  $('#ux-bar').innerHTML = n ? '<div class="bk-bar" role="toolbar" aria-label="Aksi ujian terpilih"><div class="row gap-s"><button class="icon-btn" data-act="ux-batal" aria-label="Batalkan pilihan" title="Batalkan pilihan">' + ico('close') + '</button><b>' + n + ' ujian dipilih</b></div><div class="row gap-s wrapf ux-bb"><button class="btn btn-sec s" data-act="ux-status" data-st="aktif">' + ico('check_circle', 'sm') + 'Aktifkan</button><button class="btn btn-sec s" data-act="ux-status" data-st="draft">' + ico('visibility_off', 'sm') + 'Jadikan draft</button><button class="btn btn-sec s" data-act="ux-paket">' + ico('inventory_2', 'sm') + 'Buat paket</button><button class="btn btn-sec s danger-t" data-act="ex-del-sel">' + ico('delete', 'sm') + 'Hapus</button></div></div>' : '';
}
function uxTutupMenu(kecuali) {
  $$('.ux-mn:not([hidden])').forEach(m => { if (m === kecuali) return; m.hidden = true; m.classList.remove('up'); const b = m.previousElementSibling; if (b) b.setAttribute('aria-expanded', 'false'); const r = m.closest('.ux-r'); if (r) r.classList.remove('buka'); });
}
document.addEventListener('click', ev => { if (!ev.target.closest('[data-act="ux-menu"]')) uxTutupMenu(); });
document.addEventListener('keydown', ev => { if (ev.key === 'Escape') { const m = $('.ux-mn:not([hidden])'); if (m) { const b = m.previousElementSibling; uxTutupMenu(); b.focus(); } } });
/** Ganti status satu atau banyak ujian. Pengaturan lain dikirim ulang apa adanya. */
async function uxStatus(ids, st) {
  const l = cache.xlist.data.filter(e => ids.indexOf(e.id) > -1 && e.status !== st);
  if (!l.length) { toast('Ujian sudah berstatus ' + (st === 'aktif' ? 'aktif' : 'draft') + '.', 'info'); return; }
  if (l.length > 1 && !(await confirmBox((st === 'aktif' ? 'Aktifkan' : 'Jadikan draft') + ' <b>' + l.length + '</b> ujian terpilih?' + (st === 'aktif' ? ' Ujian akan tampil untuk peserta.' : ' Ujian tidak tampil untuk peserta sampai diaktifkan lagi.'), st === 'aktif' ? 'Aktifkan' : 'Jadikan draft', false, 'Ubah status ujian'))) return;
  let n = 0;
  try {
    for (const e of l) {
      await api('examSave', { id: e.id, judul: e.judul, mapel: e.mapel, jenjang: e.jenjang, kelas: e.kelas, program: e.program, durasi: e.durasi, akses: e.akses, harga: e.harga, status: st, deskripsi: e.deskripsi, tampilPembahasan: e.tampilPembahasan, hargaPembahasan: e.hargaPembahasan, acakSoal: e.acakSoal, acakOpsi: e.acakOpsi, tglTerbit: e.tglTerbit });
      e.status = st; n++;
    }
    SEL.ex.clear(); toast(n + ' ujian ' + (st === 'aktif' ? 'diaktifkan' : 'dijadikan draft') + '.', 'success');
  } finally { bust('xlist'); bust('pub'); bust('sdash'); bust('adash'); S.pub = null; ls.del('pf_pub'); if (S.route === 'a-exams') aExams(); }
}

/* ---------- PAKET BUNDLING ---------- */
/** Harga normal bila isi paket dibeli satu per satu, termasuk pembahasannya. */
const paketNormal = ids => ((cache.xlist && cache.xlist.data) || []).filter(e => ids.indexOf(e.id) > -1).reduce((a, e) => a + num(e.harga) + (pembJual(e) ? num(e.hargaPembahasan) : 0), 0);
function paketAdminHtml() {
  const l = paketAll();
  return '<p class="sm muted" style="margin-bottom:14px">Satu paket berisi beberapa ujian berbayar. Pembeli mendapat satu kode akses untuk semua ujian di dalamnya, dan pembahasannya sudah termasuk.</p>' +
    (l.length > 4 ? '<div class="search" style="margin-bottom:14px">' + ico('search') + '<input class="inp" id="px-q" placeholder="Cari nama paket atau ujian di dalamnya..." value="' + esc(XF.pq) + '" autocomplete="off"></div>' : '') +
    '<div class="px-grid" id="px-grid">' + paketGrid() + '</div>';
}
function paketGrid() {
  const q = XF.pq.trim().toLowerCase(), l = paketAll().filter(p => !q || (p.judul + ' ' + p.titles.join(' ')).toLowerCase().indexOf(q) > -1);
  if (!l.length) return '<div class="glass pad" style="grid-column:1/-1">' + (q ? empty('search_off', 'Paket tidak ditemukan', 'Coba kata kunci lain.') : empty('inventory_2', 'Belum ada paket bundling', 'Buat paket dari minimal 2 ujian berbayar.')) + '</div>';
  return l.map(p => {
    const normal = paketNormal(p.ids), hemat = normal > p.harga ? Math.round((1 - p.harga / normal) * 100) : 0, li = x => '<li>' + ico('check_circle', 'sm') + '<span>' + esc(x) + '</span></li>';
    return '<article class="glass px"><div class="row between gap-s"><span class="row gap-s wrapf">' + sChip(p.status) + (hemat ? chip('Hemat ' + hemat + '%', 'amber') : '') + '</span><span class="row"><button class="icon-btn" data-act="pk-edit" data-id="' + esc(p.id) + '" aria-label="Ubah paket ' + esc(p.judul) + '" title="Ubah">' + ico('edit') + '</button><button class="icon-btn danger" data-act="pk-del" data-id="' + esc(p.id) + '" aria-label="Hapus paket ' + esc(p.judul) + '" title="Hapus">' + ico('delete') + '</button></span></div>' +
      '<h3>' + esc(p.judul) + '</h3><div class="px-h"><b>' + rp(p.harga) + '</b>' + (hemat ? '<s>' + rp(normal) + '</s>' : '') + '<span>' + p.ids.length + ' ujian</span></div>' +
      '<ul class="pk-list">' + p.titles.slice(0, 4).map(li).join('') + '</ul>' + (p.titles.length > 4 ? '<details class="pk-more"><summary>Lihat ' + (p.titles.length - 4) + ' ujian lainnya</summary><ul class="pk-list">' + p.titles.slice(4).map(li).join('') + '</ul></details>' : '') + '</article>';
  }).join('');
}
function paketModal(id, awal) {
  const p = id ? paketAll().find(x => x.id === id) : null, pilih = p ? p.ids : (awal || []);
  const paid = ((cache.xlist && cache.xlist.data) || []).filter(e => e.akses === 'berbayar').sort((a, b) => lvCmp(a, b) || judulCmp(a, b));
  if (paid.length < 2) { toast('Buat minimal 2 ujian berjenis "Berbayar" dulu.', 'warn'); return; }
  openModal({
    title: p ? 'Ubah paket' : 'Buat paket bundling', body: '<input type="hidden" id="pk-id" value="' + esc(id || '') + '"><div class="field"><label class="lbl" for="pk-j">Nama paket</label><input class="inp" id="pk-j" maxlength="120" value="' + esc(p ? p.judul : '') + '"></div>' +
      '<div class="field"><label class="lbl">Ujian dalam paket (pilih minimal 2)</label>' + (paid.length > 6 ? '<div class="search" style="margin-bottom:8px">' + ico('search') + '<input class="inp" id="pk-q" data-keep="1" placeholder="Cari ujian..." autocomplete="off"></div>' : '') + '<div class="pk-pick">' + lvList(paid).map(o => '<div class="pk-g"><b class="xs muted">' + esc(o.k) + '</b>' + paid.filter(e => levelLabel(e) === o.k).map(e => '<label class="row gap-s" data-cari="' + esc((e.judul + ' ' + o.k).toLowerCase()) + '"><input type="checkbox" class="chk pk-ex" value="' + esc(e.id) + '"' + (pilih.indexOf(e.id) > -1 ? ' checked' : '') + '><span>' + esc(e.judul) + ' <span class="xs muted">' + rp(e.harga) + (pembJual(e) ? ' + pembahasan ' + rp(e.hargaPembahasan) : '') + '</span></span></label>').join('') + '</div>').join('') + '</div><p class="sm" id="pk-sum" style="margin-top:8px"></p></div>' +
      '<div class="fg2"><div class="field"><label class="lbl" for="pk-h">Harga paket (Rp)</label><input class="inp" id="pk-h" type="number" min="1" value="' + (p ? p.harga : '') + '"></div><div class="field"><label class="lbl" for="pk-s">Status</label><select class="inp" id="pk-s"><option value="aktif">Aktif</option><option value="nonaktif"' + (p && p.status === 'nonaktif' ? ' selected' : '') + '>Nonaktif (disembunyikan)</option></select></div></div>' +
      '<div class="field"><label class="lbl" for="pk-x">Deskripsi singkat</label><textarea class="inp" id="pk-x" rows="2" maxlength="600">' + esc(p ? p.deskripsi : '') + '</textarea></div>',
    foot: '<button class="btn btn-ghost" data-act="modal-close">Batal</button><button class="btn btn-pri" data-act="pk-save">Simpan</button>', onOpen: paketSum
  });
}
function paketSum() {
  const el = $('#pk-sum'); if (!el) return; const ids = $$('.pk-ex:checked').map(x => x.value);
  el.innerHTML = ids.length ? '<b>' + ids.length + ' ujian dipilih.</b> Harga normal dengan pembahasan ' + rp(paketNormal(ids)) + '.' : '<span class="muted">Belum ada ujian dipilih.</span>';
}
function paketCari(q) {
  q = q.trim().toLowerCase(); $$('.pk-g').forEach(g => { let n = 0; $$('label', g).forEach(l => { const ok = !q || l.dataset.cari.indexOf(q) > -1; l.classList.toggle('hide', !ok); if (ok) n++; }); g.classList.toggle('hide', !n); });
}
const UX_ACT = {
  'ux-tab': el => { XF.tab = el.dataset.t; aExams(); },
  'ux-lv': el => { XF.lv = el.dataset.v; XF.page = 1; uxPaint(); },
  'ux-mp': el => { XF.mp = el.dataset.v; XF.page = 1; uxPaint(); },
  'ux-page': el => { XF.page = num(el.dataset.p); uxPaint(); const t = $('.ux-main'); if (t) t.scrollIntoView({ block: 'start' }); },
  'ux-reset': () => { Object.assign(XF, { q: '', ak: '', st: '', page: 1 }); aExams(); },
  'ux-semua': () => { uxPage().list.forEach(e => SEL.ex.add(e.id)); uxPaint(); },
  'ux-batal': () => { SEL.ex.clear(); uxPaint(); },
  'ux-menu': el => {
    const m = el.nextElementSibling, buka = m.hidden; uxTutupMenu(m); m.hidden = !buka; m.classList.remove('up'); el.setAttribute('aria-expanded', String(buka)); el.closest('.ux-r').classList.toggle('buka', buka);
    if (buka) { if (m.getBoundingClientRect().bottom > window.innerHeight - 8 && el.getBoundingClientRect().top > m.offsetHeight + 80) m.classList.add('up'); $('button', m).focus({ preventScroll: true }); }
  },
  'ux-status': el => run(el, () => uxStatus(el.dataset.id ? [el.dataset.id] : Array.from(SEL.ex), el.dataset.st)),
  'ux-paket': () => { const ids = cache.xlist.data.filter(e => SEL.ex.has(e.id) && e.akses === 'berbayar').map(e => e.id); if (ids.length < 2) { toast('Pilih minimal 2 ujian berbayar untuk dijadikan paket.', 'warn'); return; } if (ids.length < SEL.ex.size) toast('Hanya ujian berbayar yang dimasukkan ke paket.', 'info'); paketModal('', ids); }
};
async function savePaket() {
  const ids = Array.prototype.slice.call(document.querySelectorAll('.pk-ex:checked')).map(x => x.value);
  const ok = need('pk-j', 3) & mark('pk-h', num(val('pk-h')) <= 0);
  if (!ok || ids.length < 2) { toast('Isi nama, harga, dan pilih minimal 2 ujian.', 'error'); return; }
  await api('paketSave', { id: val('pk-id') || undefined, judul: val('pk-j').trim(), harga: val('pk-h'), status: val('pk-s'), deskripsi: val('pk-x').trim(), ids: ids });
  bust('pklist'); bust('pub'); bust('plist'); bust('clist'); S.pub = null; ls.del('pf_pub'); closeModal(); toast('Paket disimpan.', 'success'); aExams();
}
function tingkatOpts(e) {
  const cur = e ? (e.kelas || '') + '|' + e.jenjang : '12|SMA';
  const opt = (v, t) => '<option value="' + v + '"' + (v === cur ? ' selected' : '') + '>' + t + '</option>';
  return '<optgroup label="Per kelas">' + TINGKAT.map(t => opt(t[1] + '|' + t[0], 'Kelas ' + t[1] + ' ' + t[0])).join('') + '</optgroup>' +
    '<optgroup label="Semua kelas dalam satu jenjang">' + ['SD', 'SMP', 'SMA', 'SMK'].map(j => opt('|' + j, 'Semua jenjang ' + j)).join('') + '</optgroup>' +
    '<optgroup label="Tanpa batas">' + opt('|Umum', 'Umum (semua jenjang)') + '</optgroup>';
}
const AKSES_HINT = {
  les: 'Hanya siswa les yang login dan kelasnya sesuai yang bisa mengerjakan.',
  trial: 'Siapa saja bisa mencoba gratis dengan mengisi nama dan nomor WhatsApp.',
  berbayar: 'Peserta membeli akses, lalu memakai kode redeem yang Anda kirim setelah pembayaran diverifikasi.'
};
function examModal(id) {
  const e = id ? cache.xlist.data.find(x => x.id === id) : null;
  const akses = e ? e.akses : 'trial';
  openModal({
    title: e ? 'Ubah ujian' : 'Buat ujian', body: '<input type="hidden" id="ex-id" value="' + esc(id || '') + '"><div class="field"><label class="lbl" for="ex-j">Judul ujian</label><input class="inp" id="ex-j" maxlength="150" value="' + esc(e ? e.judul : '') + '"></div>' +
      '<div class="field"><label class="lbl" for="ex-m">Mata pelajaran</label><input class="inp" id="ex-m" maxlength="40" list="ex-mdl" autocomplete="off" value="' + esc((e && e.mapel) || '') + '"' + (mapelSiap() ? '' : ' disabled') + '><datalist id="ex-mdl">' + Array.from(new Set(MAPEL.map(m => m[0]).concat(cache.xlist.data.map(mapelOf)))).filter(Boolean).sort(urutAlami).map(k => '<option value="' + esc(k) + '">').join('') + '</datalist><p class="xs muted" style="margin-top:6px" id="ex-mh"></p></div>' +
      '<div class="fg2"><div class="field"><label class="lbl" for="ex-t">Tingkat</label><select class="inp" id="ex-t">' + tingkatOpts(e) + '</select></div><div class="field"><label class="lbl" for="ex-d">Durasi (menit)</label><input class="inp" id="ex-d" type="number" min="1" max="300" value="' + (e ? e.durasi : 60) + '"></div></div>' +
      '<div class="field' + (e && e.jenjang === 'SMA' || (!e) ? '' : ' hide') + '" id="ex-prw"><label class="lbl" for="ex-pr">Program (khusus SMA)</label><select class="inp" id="ex-pr"><option value="">Semua program</option>' + PROGRAM_SMA.map(x => '<option' + (e && e.program === x ? ' selected' : '') + '>' + x + '</option>').join('') + '</select></div>' +
      '<div class="fg2"><div class="field"><label class="lbl" for="ex-a">Jenis akses</label><select class="inp" id="ex-a" data-bind="ex-akses"><option value="les"' + (akses === 'les' ? ' selected' : '') + '>Siswa les (login)</option><option value="trial"' + (akses === 'trial' ? ' selected' : '') + '>Trial gratis (umum)</option><option value="berbayar"' + (akses === 'berbayar' ? ' selected' : '') + '>Berbayar (kode redeem)</option></select><p class="xs muted" style="margin-top:6px" id="ex-ah">' + AKSES_HINT[akses] + '</p></div><div class="field" id="ex-hw"' + (akses === 'berbayar' ? '' : ' style="display:none"') + '><label class="lbl" for="ex-h">Harga (Rp)</label><input class="inp" id="ex-h" type="number" min="1000" step="1000" value="' + (e ? e.harga || '' : '') + '"></div></div>' +
      '<div class="fg2"><div class="field"><label class="lbl" for="ex-s">Status</label><select class="inp" id="ex-s"><option value="aktif">Aktif</option><option value="draft"' + (e && e.status === 'draft' ? ' selected' : '') + '>Draft (disembunyikan)</option></select>' + fh('Draft tidak terlihat siswa. Cek dulu lewat tombol Pratinjau.') + '</div><div class="field"><label class="lbl" for="ex-p">Pembahasan setelah ujian</label><select class="inp" id="ex-p"><option value="ya">Tampilkan</option><option value="tidak"' + (e && e.tampilPembahasan === 'tidak' ? ' selected' : '') + '>Sembunyikan</option><option value="beli"' + (e && e.tampilPembahasan === 'beli' ? ' selected' : '') + '>Beli akses untuk pembahasan soal</option></select>' + fh('Tampilkan: gratis. Sembunyikan: tidak ada pembahasan. Beli: pembahasan dijual sebagai add-on (tidak berlaku untuk siswa les).') + '</div></div>' +
      '<div class="field" id="ex-hpw"' + (e && e.tampilPembahasan === 'beli' ? '' : ' style="display:none"') + '><label class="lbl" for="ex-hp">Harga pembahasan / add-on (Rp)</label><input class="inp" id="ex-hp" type="number" min="1000" step="500" value="' + (e ? e.hargaPembahasan || '' : '') + '">' + fh('Contoh: akses ujian Rp7.000, pembahasan Rp5.000. Peserta yang menambah pembahasan membayar Rp12.000.') + '</div>' +
      '<div class="fg2"><div class="field"><label class="lbl" for="ex-as">Acak urutan soal</label><select class="inp" id="ex-as"><option value="tidak">Tidak diacak</option><option value="ya"' + (e && e.acakSoal === 'ya' ? ' selected' : '') + '>Acak untuk tiap peserta</option></select>' + fh('Soal dalam satu wacana tetap berurutan.') + '</div><div class="field"><label class="lbl" for="ex-ao">Acak pilihan jawaban</label><select class="inp" id="ex-ao"><option value="tidak">Tidak diacak</option><option value="ya"' + (e && e.acakOpsi === 'ya' ? ' selected' : '') + '>Acak untuk tiap peserta</option></select>' + fh('Urutan A–E berbeda tiap peserta. Penilaian tetap benar.') + '</div></div>' +
      '<div class="field"><label class="lbl" for="ex-tt">Tanggal terbit (opsional)</label><input class="inp" id="ex-tt" type="date" value="' + esc(e && e.tglTerbit ? e.tglTerbit : '') + '"><p class="xs muted" style="margin-top:6px">Sebelum tanggal ini ujian tampil sebagai "Segera hadir" dan belum bisa dikerjakan. Kosongkan jika ujian langsung tersedia.</p></div>' +
      '<div class="field"><label class="lbl" for="ex-x">Deskripsi singkat</label><textarea class="inp" id="ex-x" rows="2" maxlength="400">' + esc((e && e.deskripsi) || 'Simulasi ujian TKA dengan penilaian otomatis.') + '</textarea></div>',
    foot: '<button class="btn btn-ghost" data-act="modal-close">Batal</button><button class="btn btn-pri" data-act="ex-save">Simpan</button>', onOpen: mapelHint
  });
}
/** Kode.gs sebelum 2.14.0 belum punya kolom mapel, jadi isiannya dikunci supaya tidak hilang diam-diam. */
const mapelSiap = () => { const l = (cache.xlist && cache.xlist.data) || []; return !l.length || l[0].mapel !== undefined; };
function mapelHint() {
  const h = $('#ex-mh'), i = $('#ex-m'); if (!h || !i) return; const t = mapelJudul(val('ex-j')); i.placeholder = t || 'Contoh: Matematika';
  h.textContent = !mapelSiap() ? 'Bisa diisi setelah Kode.gs versi 2.14.0 dipasang.' : t ? 'Boleh dikosongkan. Terbaca dari judul: ' + t + '.' : 'Tidak terbaca dari judul. Pilih atau ketik supaya ujian ini mudah disaring.';
}
async function saveExam() {
  const ak = val('ex-a');
  const ok = need('ex-j', 3) & mark('ex-d', num(val('ex-d')) < 1 || num(val('ex-d')) > 300) & mark('ex-h', ak === 'berbayar' && num(val('ex-h')) <= 0) & mark('ex-hp', val('ex-p') === 'beli' && ak !== 'les' && num(val('ex-hp')) <= 0);
  if (!ok) { toast('Periksa isian: judul, durasi (1-300), dan harga untuk ujian berbayar.', 'error'); return; }
  await api('examSave', { id: val('ex-id') || undefined, judul: val('ex-j').trim(), mapel: mapelSiap() ? mapelRapi(val('ex-m')) : undefined, jenjang: val('ex-t').split('|')[1], kelas: val('ex-t').split('|')[0], program: val('ex-t').split('|')[1] === 'SMA' ? val('ex-pr') : '', durasi: val('ex-d'), akses: ak, harga: val('ex-h'), status: val('ex-s'), tampilPembahasan: val('ex-p'), hargaPembahasan: val('ex-hp'), acakSoal: val('ex-as'), acakOpsi: val('ex-ao'), tglTerbit: val('ex-tt'), deskripsi: val('ex-x').trim() });
  bust('xlist'); bust('pub'); bust('sdash'); bust('adash'); S.pub = S.pub && null; closeModal(); toast('Ujian disimpan.', 'success'); aExams();
}
const RS = { id: '', judul: '', data: [], sel: new Set() };
function resultsBody() {
  const d = RS.data, n = RS.sel.size;
  if (!d.length) return empty('leaderboard', 'Belum ada peserta', 'Hasil akan tampil setelah peserta menyelesaikan ujian.');
  return '<div class="tw"><table class="tbl"><thead><tr><th style="width:34px"><input type="checkbox" class="chk" data-act="rs-all"' + (n && n === d.length ? ' checked' : '') + ' aria-label="Pilih semua"></th><th>Peserta</th><th>Jenis</th><th>Skor</th><th>Benar</th><th>Salah</th><th>Kosong</th><th>Selesai</th><th></th></tr></thead><tbody>' + d.map(r => '<tr' + (RS.sel.has(r.sid) ? ' class="row-sel"' : '') + '><td><input type="checkbox" class="chk" data-act="rs-sel" data-id="' + esc(r.sid) + '"' + (RS.sel.has(r.sid) ? ' checked' : '') + ' aria-label="Pilih"></td><td><b>' + esc(r.nama) + '</b>' + (r.wa ? '<div class="xs"><a target="_blank" rel="noopener" href="' + esc(waLink(r.wa)) + '">' + ico('chat', 'sm') + ' ' + esc(r.wa) + '</a></div>' : '') + '</td><td>' + chip(r.peserta, r.peserta === 'siswa' ? 'blue' : (r.peserta === 'umum' ? 'amber' : 'gray')) + '</td><td class="tnum"><b style="color:var(--pri)">' + r.skor + '</b></td><td class="tnum">' + r.benar + '</td><td class="tnum">' + r.salah + '</td><td class="tnum">' + r.kosong + '</td><td class="sm muted">' + esc(fmtDateTime(r.selesai)) + '</td><td><button class="btn btn-sec s" data-act="admin-result" data-sid="' + esc(r.sid) + '">Lihat</button></td></tr>').join('') + '</tbody></table></div>';
}
function resultsFoot() {
  const n = RS.sel.size;
  return (n ? '<button class="btn btn-danger" data-act="rs-del-sel">' + ico('delete', 'sm') + 'Hapus terpilih (' + n + ')</button>' : '') + (RS.data.length ? '<button class="btn btn-sec" style="color:var(--r-tx)" data-act="rs-del-all">' + ico('delete_sweep', 'sm') + 'Hapus semua</button>' : '') + '<button class="btn btn-pri" data-act="modal-close">Tutup</button>';
}
function resultsOpen() { openModal({ wide: true, noFocus: true, title: 'Hasil peserta: ' + RS.judul, body: resultsBody(), foot: resultsFoot() }); }
function resultsPaint() {
  const b = $('#modal .m-body'), f = $('#modal .m-foot');
  if (!b || !f) return resultsOpen();
  b.innerHTML = resultsBody(); f.innerHTML = resultsFoot();
}
async function showResults(id, btn) {
  const ex = cache.xlist.data.find(x => x.id === id);
  RS.id = id; RS.judul = ex ? ex.judul : ''; RS.sel.clear();
  RS.data = await api('resultsList', { idUjian: id });
  resultsOpen();
}
async function resultsAfterDelete(n) {
  RS.sel.clear(); RS.data = await api('resultsList', { idUjian: RS.id });
  bust('xlist'); bust('sdash'); bust('adash'); bust('res');
  resultsOpen(); toast(n + ' hasil peserta dihapus.', 'success');
}

/* ---------- EDITOR SOAL ---------- */
const QE = { bank: false, pk: null, exam: null, qs: [], cur: -1, tipe: 'tunggal', keys: [], st: [], dirty: false, focus: 'qe-teks', wl: [], wid: '', wed: null, stickyWid: '', autoWc: false, wcFromList: false };
const BS_MAX = 10;
function bsParse(q) { try { const a = JSON.parse(q.opsiA); return Array.isArray(a) ? a.map(String) : []; } catch (e) { return []; } }
function bsRows() {
  const m = $('#qe-bs-list'); if (!m) return;
  m.innerHTML = QE.st.map((s, i) => '<div class="bs-row"><span class="bs-n">' + (i + 1) + '</span><textarea class="inp qe-f grow" rows="2" id="qe-s-' + i + '" placeholder="Tulis pernyataan ' + (i + 1) + ' (boleh rumus $...$)" maxlength="1000">' + esc(s.t) + '</textarea><div class="bs-k" role="radiogroup" aria-label="Kunci pernyataan ' + (i + 1) + '"><button type="button" class="' + (s.k === 'B' ? 'on-b' : '') + '" data-act="qe-bs-key" data-i="' + i + '" data-v="B">Benar</button><button type="button" class="' + (s.k === 'S' ? 'on-s' : '') + '" data-act="qe-bs-key" data-i="' + i + '" data-v="S">Salah</button></div><button type="button" class="icon-btn" data-act="qe-bs-del" data-i="' + i + '" aria-label="Hapus pernyataan ' + (i + 1) + '"' + (QE.st.length <= 2 ? ' disabled' : '') + '>' + ico('delete') + '</button></div>').join('');
  const a = $('#qe-bs-add'); if (a) a.disabled = QE.st.length >= BS_MAX;
  const c = $('#qe-bs-cnt'); if (c) c.textContent = QE.st.length + ' pernyataan';
}
const TEX = [['Pecahan', '\\frac{a}{b}'], ['Akar', '\\sqrt{x}'], ['Pangkat', 'x^{2}'], ['Indeks', 'x_{n}'], ['Logaritma', '\\log_{a} b'], ['Integral', '\\int_{a}^{b} f(x)\\,dx'], ['Matriks ( )', '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}'], ['Matriks [ ]', '\\begin{bmatrix} a & b \\\\ c & d \\end{bmatrix}'], ['Kurung [ ]', '\\left[ x \\right]'], ['Sistem', '\\begin{cases} x+y=1 \\\\ x-y=3 \\end{cases}'], ['Nilai mutlak', '\\left| x \\right|'], ['Sigma', '\\sum_{i=1}^{n} i'], ['π', '\\pi'], ['≤', '\\leq'], ['≥', '\\geq'], ['±', '\\pm'], ['×', '\\times'], ['°', '^{\\circ}']];
function aQuestions() {
  adminFrame('a-exams', 'Editor Soal');
  const id = S.params.id; if (!id) { go('a-exams'); return; }
  if (!cache['ql:' + id]) adminBody(skel(1, 60) + skel(1, 400));
  swr('ql:' + id, 'questionList', { idUjian: id }, d => {
    if (S.route !== 'a-q') return;
    const first = !QE.exam || QE.exam.id !== d.exam.id;
    if (QE.dirty && QE.exam && QE.exam.id === d.exam.id) return; /* urutan baru sedang disimpan */
    if (first) QE.sel = {};
    QE.bank = false; QE.exam = d.exam; QE.qs = d.questions; QE.wl = d.wacana || [];
    adminBody(examQShell());
  }).catch(loadErr('retry-qe'));
}
function examQShell() {
  const ex = QE.exam, n = QE.qs.length, nw = qBlocks(QE.qs).filter(b => b.wid).length;
  return '<div class="row gap-s wrapf" style="margin-bottom:12px"><button class="btn btn-sec s" data-act="goto" data-to="a-exams">' + ico('arrow_back', 'sm') + 'Kembali ke daftar ujian</button></div>' +
    pageHead(esc(ex.judul), n + ' soal' + (nw ? ', ' + nw + ' kelompok wacana' : '') + '. Isi soal dibuat dan diubah di menu Bank Soal.', (n ? '<button class="btn btn-sec" data-act="eq-pv" title="Lihat layar ujian seperti siswa">' + ico('visibility', 'sm') + 'Pratinjau ujian</button>' : '') + '<button class="btn btn-sec" data-act="imp-open">' + ico('upload_file', 'sm') + 'Impor Excel</button>' + '<button class="btn btn-sec" data-act="goto" data-to="a-bq" data-id="">' + ico('add', 'sm') + 'Buat soal di Bank Soal</button><button class="btn btn-pri" data-act="bank-pick">' + ico('inventory_2', 'sm') + 'Ambil dari Bank Soal</button>') +
    '<div class="glass pad">' + (n ? (ex.acakSoal === 'ya' ? '<div style="margin-bottom:10px">' + chip('Urutan soal diacak per peserta', 'amber') + '</div>' : '') +
      '<div class="note" style="margin-bottom:12px">' + ico('info', 'sm') + '<span>Nomor di sini adalah nomor yang dilihat siswa. Gunakan tombol panah untuk mengatur urutan. Soal yang memakai wacana yang sama selalu berurutan dan dipindah sebagai satu kelompok.' + (ex.acakSoal === 'ya' ? ' Karena acak soal aktif, kelompok wacana diacak sebagai satu blok sehingga wacana tidak pernah terpecah.' : '') + '</span></div>' +
      wcMapHtml() + eqBarHtml() + eqListHtml() : empty('inventory_2', 'Ujian ini belum punya soal', 'Klik Ambil dari Bank Soal untuk memilih soal. Soal dengan wacana yang sama otomatis diletakkan berurutan.')) + '</div>';
}
async function examQDelete(id, n) {
  if (!(await confirmBox('Keluarkan soal nomor ' + n + ' dari ujian ini? Soal tetap tersimpan di Bank Soal.', 'Keluarkan', true))) return;
  await api('questionDelete', { id: id });
  bust('ql:' + QE.exam.id); bust('xlist'); bust('pub'); bust('bk');
  const fresh = await api('questionList', { idUjian: QE.exam.id }); cache['ql:' + QE.exam.id] = { data: fresh };
  QE.qs = fresh.questions; adminBody(examQShell()); toast('Soal dikeluarkan dari ujian.', 'success');
}
function qeShell() {
  return '<div class="row gap-s wrapf" style="margin-bottom:12px"><button class="btn btn-sec s" data-act="goto" data-to="' + (QE.bank ? 'a-bank' : 'a-exams') + '">' + ico('arrow_back', 'sm') + (QE.bank ? 'Kembali ke Bank Soal' : 'Kembali ke daftar ujian') + '</button>' + chip(QE.exam.judul, 'blue') + '</div>' +
    pageHead(QE.bank ? 'Editor Bank Soal' : 'Editor Soal &amp; Rumus', QE.bank ? 'Soal di bank tersimpan permanen dan bisa diambil ke paket ujian mana pun. Mengubah soal di bank tidak mengubah soal yang sudah ada di paket ujian, kecuali isi wacana bersama yang selalu sama di semua tempat.' : 'Mendukung rumus LaTeX ($...$), gambar unggahan, dan URL gambar. Soal yang dibuat di sini otomatis juga tersimpan di Bank Soal.', (QE.bank ? '<button class="btn btn-sec" data-act="imp-open">' + ico('upload_file', 'sm') + 'Impor Excel</button>' : '<button class="btn btn-sec" data-act="bank-pick">' + ico('inventory_2', 'sm') + 'Ambil dari Bank Soal</button>') + (QE.cur >= 0 ? '<button class="btn btn-sec" style="color:var(--r-tx)" data-act="qe-del">' + ico('delete', 'sm') + 'Hapus</button>' : '')) +
    '<div class="edit-g"><div><div class="glass pad" style="margin-bottom:20px"><div class="fg2"><div class="field"><label class="lbl" for="qe-tipe">Tipe soal</label><select class="inp" id="qe-tipe" data-bind="qe-tipe"><option value="tunggal">Pilihan ganda (1 jawaban benar)</option><option value="ganda">Pilihan ganda (lebih dari 1 benar)</option><option value="bs">Pernyataan Benar / Salah (tabel)</option></select></div><div class="field"><label class="lbl" for="qe-bobot">Bobot (poin)</label><input class="inp" id="qe-bobot" type="number" min="1" max="100" step="1" value="1"></div></div>' + (QE.bank ? '<div class="fg2" style="margin-top:14px"><div class="field"><label class="lbl" for="qe-kat">Kategori / topik (opsional)</label><input class="inp" id="qe-kat" maxlength="60" list="qe-kat-dl" placeholder="Contoh: Pecahan, Geometri"><datalist id="qe-kat-dl">' + bankKats(QE.qs).map(k => '<option value="' + esc(k) + '">').join('') + '</datalist></div><div class="field"><label class="lbl" for="qe-jen">Jenjang</label><select class="inp" id="qe-jen">' + jjOpts('Umum', false) + '</select></div></div>' : '') + '</div>' +
    '<div class="glass pad" id="qe-wcbox" style="margin-bottom:20px"></div>' +
    '<div class="glass pad" style="margin-bottom:20px"><h3 class="row gap-s" style="font-size:17px;margin-bottom:12px">' + ico('functions') + 'Teks soal &amp; rumus</h3><div class="tb" id="qe-tb">' + TEX.map(t => '<button type="button" data-act="tex" data-s="' + esc(t[1]) + '" title="' + esc(t[1]) + '">' + esc(t[0]) + '</button>').join('') + '<button type="button" class="tbl-btn" data-act="tbl-open" data-target="qe-teks">' + ico('table_chart', 'sm') + 'Tabel</button></div>' +
    '<textarea class="inp qe-f" id="qe-teks" rows="5" placeholder="Contoh: Hasil dari $\\frac{3}{4} + \\frac{1}{2}$ adalah ..."></textarea><p class="xs muted nomath" style="margin:6px 0 14px">Gunakan <code>$...$</code> untuk rumus sebaris dan <code>$$...$$</code> untuk rumus baris sendiri (boleh beberapa baris). Baris berisi URL gambar tampil sebagai gambar. Tabel: tulis baris berawalan <code>|</code> atau klik tombol Tabel.</p>' +
    '<label class="lbl" for="qe-gambar">Gambar ilustrasi (opsional)</label><div class="row gap-s"><input class="inp grow" id="qe-gambar" placeholder="https://... (URL gambar) atau unggah" maxlength="500"><button class="btn btn-sec" type="button" data-act="upload" data-target="qe-gambar" data-kind="soal" data-mode="set">' + ico('upload', 'sm') + 'Unggah</button></div></div>' +
    '<div class="glass pad hide" id="qe-bsbox" style="margin-bottom:20px"><div class="row between wrapf gap" style="margin-bottom:6px"><h3 class="row gap-s" style="font-size:17px">' + ico('fact_check') + 'Pernyataan Benar / Salah</h3><span class="xs muted" id="qe-bs-cnt"></span></div><p class="sm muted" style="margin-bottom:12px">Siswa menilai tiap pernyataan Benar atau Salah lewat tabel centang. Tambah pernyataan sebanyak yang diperlukan (2 sampai ' + BS_MAX + '), lalu pilih kunci tiap baris. Soal dianggap benar bila semua baris benar.</p><div id="qe-bs-list"></div><button type="button" class="btn btn-sec s" id="qe-bs-add" data-act="qe-bs-add">' + ico('add', 'sm') + 'Tambah pernyataan</button></div>' +
    '<div class="glass pad" id="qe-optbox" style="margin-bottom:20px"><div class="row between wrapf gap" style="margin-bottom:6px"><h3 class="row gap-s" style="font-size:17px">' + ico('checklist') + 'Pilihan jawaban &amp; kunci</h3><span class="xs muted" id="qe-keyhint"></span></div><p class="sm muted" style="margin-bottom:12px">Opsi A dan B wajib. Opsi C-E opsional. Klik huruf untuk memilih kunci. Opsi boleh berupa rumus, gambar, atau tabel.</p><div id="qe-opts">' + ['A', 'B', 'C', 'D', 'E'].map(k => '<div class="opt-row" id="qr-' + k + '"><button type="button" class="ltr" data-act="qe-key" data-k="' + k + '" aria-label="Jadikan kunci ' + k + '" title="Klik untuk menjadikan kunci">' + k + '</button><textarea class="inp qe-f grow" rows="1" id="qe-o' + k + '" placeholder="Opsi ' + k + (k === 'E' ? ' (opsional)' : '') + ' - boleh rumus atau tabel" maxlength="3000"></textarea><button type="button" class="icon-btn" data-act="tbl-open" data-target="qe-o' + k + '" aria-label="Sisipkan tabel pada opsi ' + k + '" title="Sisipkan tabel">' + ico('table_chart') + '</button><button type="button" class="icon-btn" data-act="upload" data-target="qe-o' + k + '" data-kind="soal" data-mode="append" aria-label="Unggah gambar opsi ' + k + '" title="Sisipkan gambar">' + ico('image') + '</button></div>').join('') + '</div></div>' +
    '<div class="glass pad"><h3 class="row gap-s" style="font-size:17px;margin-bottom:10px">' + ico('lightbulb') + 'Pembahasan (tampil setelah ujian)</h3><div class="fmt-bar"><button type="button" class="btn btn-sec s" data-act="tbl-open" data-target="qe-pemb">' + ico('table_chart', 'sm') + 'Tabel</button><button type="button" class="btn btn-sec s" data-act="upload" data-target="qe-pemb" data-kind="soal" data-mode="append">' + ico('image', 'sm') + 'Sisipkan gambar</button></div><textarea class="inp qe-f" id="qe-pemb" rows="5" maxlength="3000" placeholder="Uraikan langkah penyelesaian. Boleh memakai LaTeX."></textarea><p class="xs muted" style="margin-top:6px">Gambar bisa diunggah dengan tombol di atas, atau tempel <b>URL gambar</b> pada barisnya sendiri (satu URL per baris). Tautan tanpa ekstensi .jpg/.png juga dicoba ditampilkan sebagai gambar; bila gagal, tampil sebagai tautan.</p></div>' +
    '<div class="qe-savebar"><span class="sm muted" id="qe-savehint">' + (QE.cur >= 0 ? 'Mengedit soal nomor ' + (QE.cur + 1) : 'Soal baru') + '</span><div class="row gap-s"><button class="btn btn-sec" data-act="qe-save-new">' + ico('library_add', 'sm') + 'Simpan &amp; soal baru</button><button class="btn btn-pri" data-act="qe-save">' + ico('save', 'sm') + 'Simpan soal</button></div></div></div>' +
    '<div style="position:sticky;top:84px"><div class="glass pad" style="margin-bottom:20px"><div class="row between gap-s" style="margin-bottom:10px"><h3 style="font-size:17px" class="row gap-s">' + ico('visibility') + 'Pratinjau tampilan siswa</h3><button class="btn btn-sec s" data-act="qe-pv-full" title="Buka layar ujian sungguhan (laptop, tablet, HP) untuk soal ini">' + ico('fullscreen', 'sm') + 'Layar penuh</button></div><div id="qe-pv"></div></div>' +
    '<div class="glass pad"><div class="row between" style="margin-bottom:10px"><h3 style="font-size:17px" class="row gap-s">' + ico('grid_view') + 'Navigasi soal</h3><span class="xs muted">' + QE.qs.length + ' soal</span></div>' + (QE.bank ? '<select class="inp" id="qe-nk" style="margin-bottom:10px" aria-label="Tampilkan nomor soal per kategori"></select>' : '') + '<div class="qe-nav"><div class="qmap" id="qe-map"></div></div><button class="btn btn-sec block" style="margin-top:14px" data-act="qe-new">' + ico('add', 'sm') + 'Tambah soal ke-' + (QE.qs.length + 1) + '</button></div></div></div>';
}
function qCur() { return QE.cur >= 0 ? QE.qs[QE.cur] : null; }
function loadQForm() {
  const q = qCur() || { tipe: 'tunggal', wacana: '', teks: '', gambar: '', kunci: '', bobot: 1, pembahasan: '', opsiA: '', opsiB: '', opsiC: '', opsiD: '', opsiE: '' };
  QE.tipe = q.tipe === 'bs' ? 'bs' : (q.tipe === 'ganda' ? 'ganda' : 'tunggal');
  QE.keys = QE.tipe === 'bs' ? [] : String(q.kunci || '').split(',').filter(Boolean);
  if (QE.tipe === 'bs') { const ps = bsParse(q), ks = String(q.kunci || '').split(','); QE.st = ps.map((t, i) => ({ t: t, k: ks[i] === 'B' || ks[i] === 'S' ? ks[i] : '' })); } else QE.st = [];
  if (!QE.st.length) QE.st = [{ t: '', k: '' }, { t: '', k: '' }, { t: '', k: '' }];
  QE.wed = null; QE.autoWc = false;
  if (qCur()) QE.wid = q.idWacana || ''; else { QE.wid = wcFind(QE.wl, QE.stickyWid) ? QE.stickyWid : ''; QE.autoWc = !!QE.wid && !QE.wcFromList; }
  QE.wcFromList = false;
  $('#qe-tipe').value = QE.tipe; $('#qe-bobot').value = q.bobot || 1; $('#qe-teks').value = q.teks || ''; $('#qe-gambar').value = q.gambar || ''; $('#qe-pemb').value = q.pembahasan || '';
  ['A', 'B', 'C', 'D', 'E'].forEach(k => { $('#qe-o' + k).value = q['opsi' + k] || ''; });
  if (QE.bank) { const kt = $('#qe-kat'), jn = $('#qe-jen'); const P = !qCur() && S.params || {}; if (kt) kt.value = q.kategori || P.kat || ''; if (jn) jn.value = q.jenjang || P.jen || 'Umum'; if (jn && !jn.value) jn.value = 'Umum'; }
  if (qCur() && QE.bank && QE.navK && katKey(q) !== QE.navK) QE.navK = katKey(q);
  QE.dirty = false; paintWc(); paintQE();
}
function readQForm() {
  const r = readQForm0(); if (QE.bank) { r.kategori = val('qe-kat').trim(); r.jenjang = val('qe-jen') === 'Umum' ? '' : val('qe-jen'); } return r;
}
function readQForm0() {
  const o = {};
  ['A', 'B', 'C', 'D', 'E'].forEach(k => { o['opsi' + k] = val('qe-o' + k); });
  if (QE.tipe === 'bs') return { tipe: 'bs', idWacana: QE.wid || '', wacana: '', teks: val('qe-teks'), gambar: val('qe-gambar').trim(), pernyataan: JSON.stringify(QE.st.map(s => s.t.trim())), kunci: QE.st.map(s => s.k || '-').join(','), bobot: num(val('qe-bobot')) || 1, pembahasan: val('qe-pemb'), opsiA: '', opsiB: '', opsiC: '', opsiD: '', opsiE: '' };
  return Object.assign({ tipe: QE.tipe, idWacana: QE.wid || '', wacana: '', teks: val('qe-teks'), gambar: val('qe-gambar').trim(), kunci: QE.keys.slice().sort().join(','), bobot: num(val('qe-bobot')) || 1, pembahasan: val('qe-pemb') }, o);
}
function paintQE() {
  const bs = QE.tipe === 'bs'; const bb = $('#qe-bsbox'), ob = $('#qe-optbox'); if (bb) bb.classList.toggle('hide', !bs); if (ob) ob.classList.toggle('hide', bs); if (bs) bsRows();
  ['A', 'B', 'C', 'D', 'E'].forEach(k => { const r = $('#qr-' + k); if (r) r.classList.toggle('key', QE.keys.indexOf(k) > -1); });
  const h = $('#qe-keyhint'); if (h && !bs) h.textContent = QE.tipe === 'ganda' ? 'Pilih 2 atau lebih kunci' : 'Pilih tepat 1 kunci';
  const m = $('#qe-map'); if (m) m.innerHTML = QE.qs.map((q, i) => { if (QE.bank && QE.navK && katKey(q) !== QE.navK) return ''; const w = q.idWacana ? wcFind(QE.wl, q.idWacana) : null; return '<button class="' + (i === QE.cur ? 'cur ans ' : '') + (w ? 'wc' : '') + '" data-act="qe-go" data-i="' + i + '"' + (w ? ' title="Soal ' + (i + 1) + ' · ' + esc(w.judul) + '"' : '') + '>' + (i + 1) + '</button>'; }).join('') + (QE.cur < 0 ? '<button class="cur ans">+</button>' : '');
  const nk = $('#qe-nk'); if (nk) { const ks = Array.from(new Set(QE.qs.map(katKey))).sort(urutAlami); if (QE.navK && ks.indexOf(QE.navK) < 0) QE.navK = ''; nk.innerHTML = '<option value="">Semua kategori (' + QE.qs.length + ')</option>' + ks.map(k => '<option value="' + esc(k) + '"' + (QE.navK === k ? ' selected' : '') + '>' + esc(katNama(k)) + ' (' + QE.qs.filter(q => katKey(q) === k).length + ')</option>').join(''); }
  const sh = $('#qe-savehint'); if (sh) sh.textContent = QE.cur >= 0 ? 'Mengedit soal nomor ' + (QE.cur + 1) : 'Soal baru (belum disimpan)';
  paintPreview();
}
const paintPreview = debounce(function () {
  const pv = $('#qe-pv'); if (!pv) return;
  const f = readQForm();
  const bsPv = f.tipe === 'bs' ? '<div class="bs-wrap"><table class="bs-tbl"><thead><tr><th>Pernyataan</th><th>Benar</th><th>Salah</th></tr></thead><tbody>' + QE.st.map(s => '<tr><td>' + (fmt(s.t) || '<span class="muted">...</span>') + '</td><td><span class="bs-c' + (s.k === 'B' ? ' key' : '') + '"></span></td><td><span class="bs-c' + (s.k === 'S' ? ' key' : '') + '"></span></td></tr>').join('') + '</tbody></table></div>' : '';
  const opts = f.tipe === 'bs' ? bsPv : ['A', 'B', 'C', 'D', 'E'].filter(k => f['opsi' + k].trim()).map(k => '<div class="opt' + (QE.keys.indexOf(k) > -1 ? ' ok' : '') + '" style="cursor:default;padding:10px 12px"><span class="l" style="width:30px;height:30px">' + k + '</span><span class="t">' + fmt(f['opsi' + k]) + '</span>' + (QE.keys.indexOf(k) > -1 ? chip('Kunci', 'green') : '') + '</div>').join('');
  const wtx = wcText(), wn = QE.wed ? null : wcFind(QE.wl, QE.wid);
  pv.innerHTML = '<div class="row gap-s wrapf" style="margin-bottom:8px">' + chip('Soal ' + (QE.cur < 0 ? QE.qs.length + 1 : QE.cur + 1), 'blue') + chip(f.tipe === 'bs' ? 'Benar / Salah' : f.tipe === 'ganda' ? 'Jawaban ganda' : 'Satu jawaban', 'gray') + chip(f.bobot + ' poin', 'gray') + '</div>' + qSplit(wtx, '<div class="q-text" style="font-size:15px;margin:8px 0">' + (fmt(f.teks) || '<span class="muted">Teks soal akan tampil di sini.</span>') + '</div>' + (f.gambar ? '<img class="qimg" src="' + esc(imgSrc(f.gambar)) + '" alt="Gambar soal" onerror="this.style.display=\'none\'">' : '') + (opts || '<p class="sm muted">Opsi jawaban akan tampil di sini.</p>'), true, wn ? wn.judul : 'Wacana') +
    (f.pembahasan.trim() ? '<div class="sol" style="margin-top:12px"><b class="sm">Pembahasan</b><div class="sm">' + fmt(f.pembahasan) + '</div></div>' : '');
  math(pv); passMore(pv);
}, 220);
async function goQE(i) {
  if (QE.dirty && !(await confirmBox('Perubahan pada soal ini belum disimpan. Tinggalkan tanpa menyimpan?', 'Tinggalkan', true, 'Perubahan belum disimpan'))) return;
  QE.cur = i; loadQForm();
}
async function saveQuestion(again) {
  let f = readQForm(); const cur = qCur();
  if (!f.teks.trim() && !f.gambar) { mark('qe-teks', true); toast('Isi teks soal atau gambar.', 'error'); return; }
  if (QE.tipe === 'bs') {
    if (QE.st.length < 2) { toast('Minimal 2 pernyataan.', 'error'); return; }
    const bad = QE.st.findIndex(s => !s.t.trim()); if (bad > -1) { mark('qe-s-' + bad, true); toast('Pernyataan ' + (bad + 1) + ' belum diisi.', 'error'); return; }
    const nk = QE.st.findIndex(s => !s.k); if (nk > -1) { toast('Pilih kunci Benar/Salah untuk pernyataan ' + (nk + 1) + '.', 'error'); return; }
  } else {
  if (!f.opsiA.trim() || !f.opsiB.trim()) { toast('Opsi A dan B wajib diisi.', 'error'); return; }
  if (!QE.keys.length) { toast('Pilih kunci jawaban (klik huruf pada opsi).', 'error'); return; }
  if (QE.tipe === 'tunggal' && QE.keys.length !== 1) { toast('Tipe satu jawaban harus tepat 1 kunci.', 'error'); return; }
  if (QE.tipe === 'ganda' && QE.keys.length < 2) { toast('Tipe jawaban ganda memerlukan minimal 2 kunci.', 'error'); return; }
  }
  if (QE.wed) { await wcSaveInline(true); f = readQForm(); }
  const d = await api(QE.bank ? 'bankSave' : 'questionSave', await flushImages(Object.assign({ id: cur ? cur.id : undefined }, QE.bank ? {} : { idUjian: QE.exam.id }, f)));
  const qk = QE.bank ? 'bk' : 'ql:' + QE.exam.id;
  bust(qk); if (QE.bank) bust('ql:'); else { bust('xlist'); bust('bk'); } bust('pub'); QE.dirty = false;
  const before = QE.qs.length;
  const fresh = await api(QE.bank ? 'bankList' : 'questionList', QE.bank ? {} : { idUjian: QE.exam.id }); cache[qk] = { data: fresh };
  QE.qs = fresh.questions; if (fresh.wacana) QE.wl = fresh.wacana; QE.cur = Math.max(0, fresh.questions.findIndex(q => q.id === d.id));
  if (again === true) {
    QE.stickyWid = f.idWacana || ''; QE.cur = -1; adminBody(qeShell()); loadQForm();
    if (QE.bank) { const kt = $('#qe-kat'), jn = $('#qe-jen'); if (kt) kt.value = f.kategori || ''; if (jn) jn.value = f.jenjang || 'Umum'; }
    const tx = $('#qe-teks'); if (tx) tx.focus();
    const sw = wcFind(QE.wl, QE.stickyWid);
    toast('Soal tersimpan. Silakan isi soal baru' + (sw ? ' (masih memakai ' + sw.judul + ')' : '') + '.', 'success'); return;
  }
  adminBody(qeShell()); loadQForm(); toast(cur ? 'Soal diperbarui.' : 'Soal ke-' + (before + 1) + ' ditambahkan.', 'success');
}
async function deleteQuestion() {
  const cur = qCur(); if (!cur) return;
  if (!(await confirmBox(QE.bank ? 'Hapus soal nomor ' + (QE.cur + 1) + ' dari Bank Soal? Salinan soal ini di paket ujian tidak ikut terhapus.' : 'Hapus soal nomor ' + (QE.cur + 1) + ' dari ujian ini? Soal tetap tersimpan di Bank Soal.', 'Hapus soal', true))) return;
  await api(QE.bank ? 'bankDelete' : 'questionDelete', { id: cur.id });
  const qk = QE.bank ? 'bk' : 'ql:' + QE.exam.id;
  bust(qk); if (QE.bank) bust('ql:'); else { bust('xlist'); bust('bk'); } bust('pub');
  const fresh = await api(QE.bank ? 'bankList' : 'questionList', QE.bank ? {} : { idUjian: QE.exam.id }); cache[qk] = { data: fresh };
  QE.qs = fresh.questions; if (fresh.wacana) QE.wl = fresh.wacana; QE.cur = fresh.questions.length ? Math.min(QE.cur, fresh.questions.length - 1) : -1;
  adminBody(qeShell()); loadQForm(); toast('Soal dihapus.', 'success');
}

/* ---------- PENGATURAN AKUN ADMIN ---------- */
function sigBox(k, title, hint) {
  const u = cfgAdm({ ttd: 'TTD_URL', stempel: 'STEMPEL_URL', qris: 'QRIS_URL', ttdh: 'TTDH_URL', stph: 'STEMPELH_URL', logo: 'LOGO_URL' }[k]);
  return '<div class="sig-card"><div class="sig-pv">' + (u ? '<img src="' + esc(u) + '" alt="' + esc(title) + '">' : '<span class="muted xs">Belum ada</span>') + '</div><div class="grow"><b>' + esc(title) + '</b><p class="xs muted" style="margin:2px 0 8px">' + esc(hint) + '</p><div class="row gap-s wrapf"><button class="btn btn-sec s" data-act="sig-pick" data-k="' + k + '">' + ico('upload', 'sm') + (u ? 'Ganti' : 'Unggah') + '</button>' + (u ? '<button class="btn btn-ghost s" style="color:var(--r-tx)" data-act="sig-del" data-k="' + k + '">' + ico('delete', 'sm') + 'Hapus</button>' : '') + '</div></div></div>';
}
async function sigRefresh() {
  cache.cfg = { data: await api('configGet', {}) };
  if (S.pub && S.pub.cfg) { S.pub.cfg.LOGO_URL = cache.cfg.data.LOGO_URL || ''; document.querySelectorAll('.logo .tile').forEach(t => { t.classList.toggle('has-img', !!S.pub.cfg.LOGO_URL); t.innerHTML = logoTile(); }); } if (S.route === 'a-acc') { const y = window.scrollY; aAcc(); window.scrollTo(0, y); } }
function sigPick(k) {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
  inp.onchange = () => { const f = inp.files && inp.files[0]; if (!f) return;
    run(null, async () => { const img = await readImage(f, k === 'qris' ? 1100 : k === 'logo' ? 400 : 700); await api('signatureSave', { kind: k, data: img.data, name: img.name, mime: img.mime }); await sigRefresh(); toast(k === 'logo' ? 'Logo tersimpan dan sudah dipakai di seluruh aplikasi.' : k === 'qris' ? 'QRIS tersimpan. Tampil di form pembayaran.' : (k === 'ttdh' || k === 'stph' ? 'Gambar tersimpan. Akan tampil di cetak hasil ujian.' : 'Gambar tersimpan. Akan tampil di invoice lunas.'), 'success'); }); };
  inp.click();
}
function aAcc() {
  adminFrame('a-acc', 'Pengaturan Akun');
  if (!cache.cfg) swr('cfg', 'configGet', {}, () => { if (S.route === 'a-acc') aAcc(); }).catch(() => {});
  const u = S.user || {};
  adminBody(pageHead('Pengaturan Akun', 'Ubah nama tampilan, username login, dan password admin.') +
    '<div class="grid g2" style="align-items:start;gap:20px"><div class="glass pad"><h3 class="row gap-s" style="font-size:17px;margin-bottom:14px">' + ico('badge') + 'Profil admin</h3>' +
    '<div class="field"><label class="lbl" for="ac-n">Nama</label><input class="inp" id="ac-n" maxlength="80" autocomplete="off" value="' + esc(u.nama || '') + '"></div>' +
    '<div class="field"><label class="lbl" for="ac-u">Username login</label><input class="inp" id="ac-u" maxlength="40" autocomplete="off" value="' + esc(u.username || '') + '"><p class="xs muted" style="margin-top:6px">Huruf kecil, angka, titik, atau strip. Minimal 3 karakter.</p></div>' +
    '<button class="btn btn-pri" data-act="acc-save">' + ico('save', 'sm') + 'Simpan profil</button></div>' +
    '<div class="glass pad"><h3 class="row gap-s" style="font-size:17px;margin-bottom:14px">' + ico('lock') + 'Ganti password</h3>' +
    '<div class="field"><label class="lbl" for="ac-o">Password lama</label><input class="inp" id="ac-o" type="password" autocomplete="current-password"></div>' +
    '<div class="field"><label class="lbl" for="ac-p">Password baru (min. 6 karakter)</label><input class="inp" id="ac-p" type="password" autocomplete="new-password"></div>' +
    '<div class="field"><label class="lbl" for="ac-c">Ulangi password baru</label><input class="inp" id="ac-c" type="password" autocomplete="new-password"></div>' +
    '<button class="btn btn-pri" data-act="acc-pw">' + ico('key', 'sm') + 'Ganti password</button></div>' +
    '<div class="glass pad" style="grid-column:1/-1"><h3 class="row gap-s" style="font-size:17px;margin-bottom:4px">' + ico('image') + 'Logo aplikasi</h3><p class="sm muted" style="margin-bottom:14px">Menggantikan ikon Sigma di pojok kiri atas (sidebar admin, beranda, login) dan di kartu pembayaran les. Gunakan gambar persegi, sebaiknya PNG berlatar transparan. Jika dihapus, ikon Sigma dipakai kembali.</p><div class="grid g2" style="gap:16px">' + sigBox('logo', 'Logo ' + appName(), 'PNG/JPG persegi, ukuran sekitar 300 px atau lebih.') + '</div></div>' +
    '<div class="glass pad" style="grid-column:1/-1"><h3 class="row gap-s" style="font-size:17px;margin-bottom:4px">' + ico('location_on') + 'Kota tanda tangan</h3><p class="sm muted" style="margin-bottom:12px">Tampil di atas tulisan "Mengetahui," pada hasil ujian yang dicetak, diikuti tanggal hari cetak (contoh: Tangerang, 27 November 2026).</p><div class="row gap-s wrapf"><input class="inp" id="ac-kota" maxlength="60" placeholder="Contoh: Tangerang" style="max-width:320px;flex:1 1 220px" value="' + esc(cfgAdm('KOTA')) + '"><button class="btn btn-pri" data-act="kota-save">' + ico('save', 'sm') + 'Simpan kota</button></div></div>' +
    '<div class="glass pad" style="grid-column:1/-1"><h3 class="row gap-s" style="font-size:17px;margin-bottom:4px">' + ico('draw') + 'Tanda tangan &amp; stempel invoice tagihan</h3><p class="sm muted" style="margin-bottom:14px">Dipakai di invoice tagihan yang sudah lunas. Jika belum ada, kolom tanda tangan di invoice dibiarkan kosong untuk ditandatangani manual. Gunakan PNG berlatar transparan agar hasil cetak rapi.</p><div class="grid g2" style="gap:16px">' + sigBox('ttd', 'Tanda tangan admin', 'PNG/JPG, rasio melebar, latar putih atau transparan.') + sigBox('stempel', 'Gambar stempel', 'PNG berlatar transparan, bentuk bulat atau persegi.') + '</div></div>' +
    '<div class="glass pad" style="grid-column:1/-1"><h3 class="row gap-s" style="font-size:17px;margin-bottom:4px">' + ico('draw') + 'Tanda tangan &amp; stempel hasil ujian (Cetak / PDF)</h3><p class="sm muted" style="margin-bottom:14px">Dipakai di lembar hasil ujian yang dicetak peserta atau admin, terpisah dari invoice. Jika belum ada, kolom tanda tangan dibiarkan kosong untuk ditandatangani manual.</p><div class="grid g2" style="gap:16px">' + sigBox('ttdh', 'Tanda tangan admin (hasil ujian)', 'PNG/JPG, rasio melebar, latar putih atau transparan.') + sigBox('stph', 'Gambar stempel (hasil ujian)', 'PNG berlatar transparan, bentuk bulat atau persegi.') + '</div></div>' +
    '<div class="glass pad" style="grid-column:1/-1"><h3 class="row gap-s" style="font-size:17px;margin-bottom:4px">' + ico('qr_code_2') + 'QRIS pembayaran</h3><p class="sm muted" style="margin-bottom:12px">Pengaturan QRIS sekarang ada di menu <b>Pembayaran &amp; Kode &rsaquo; Metode Pembayaran</b>, satu tempat dengan rekening transfer dan alat uji QR. Di sana QRIS diubah menjadi QRIS dinamis: nominal langsung terisi saat pembeli scan.</p><button class="btn btn-sec s" data-act="pm-settings">' + ico('arrow_forward', 'sm') + 'Buka Metode Pembayaran</button></div></div>');
}
async function saveProfile() {
  const ok = need('ac-n', 2) & need('ac-u', 3);
  if (!ok) { toast('Nama minimal 2 karakter dan username minimal 3 karakter.', 'error'); return; }
  const d = await api('profileSave', { nama: val('ac-n').trim(), username: val('ac-u').trim() });
  S.user = d.user; $('#app').innerHTML = ''; aAcc(); toast('Profil admin disimpan.', 'success');
}
async function saveAdminPw() {
  const ok = need('ac-o') & need('ac-p', 6) & mark('ac-c', val('ac-c') !== val('ac-p'));
  if (!ok) { toast('Periksa isian. Password baru minimal 6 karakter dan harus sama.', 'error'); return; }
  await api('changePassword', { oldPassword: val('ac-o'), newPassword: val('ac-p') });
  ['ac-o', 'ac-p', 'ac-c'].forEach(i => { $('#' + i).value = ''; });
  toast('Password berhasil diganti.', 'success');
}

/* ---------- penyisip tabel ---------- */
function tableModal(target) {
  openModal({
    title: 'Sisipkan tabel', body: '<input type="hidden" id="tb-t" value="' + esc(target) + '"><div class="fg2"><div class="field"><label class="lbl" for="tb-r">Jumlah baris</label><input class="inp" id="tb-r" type="number" min="1" max="15" value="3"></div><div class="field"><label class="lbl" for="tb-c">Jumlah kolom</label><input class="inp" id="tb-c" type="number" min="1" max="8" value="3"></div></div>' +
      '<label class="row gap-s sm" style="cursor:pointer;margin-bottom:12px"><input type="checkbox" id="tb-h" checked> Baris pertama sebagai judul kolom</label>' +
      '<p class="xs muted nomath">Tabel disisipkan di posisi kursor sebagai teks dengan pemisah <code>|</code>. Isi sel boleh rumus, misalnya <code>$x^2$</code>. Ganti tanda <code>|</code> di dalam sel dengan <code>\\|</code>.</p>',
    foot: '<button class="btn btn-ghost" data-act="modal-close">Batal</button><button class="btn btn-pri" data-act="tbl-insert">Sisipkan</button>'
  });
}
function insertTable() {
  const r = Math.min(15, Math.max(1, num(val('tb-r')))), c = Math.min(8, Math.max(1, num(val('tb-c')))), head = $('#tb-h').checked;
  const id = val('tb-t'); closeModal();
  const t = document.getElementById(id); if (!t) return;
  const row = fn => '| ' + Array.from({ length: c }, (_, j) => fn(j)).join(' | ') + ' |';
  const lines = [];
  for (let i = 0; i < r; i++) {
    lines.push(row(j => (i === 0 && head) ? 'Judul ' + (j + 1) : (id === 'qe-teks' ? '...' : 'isi')));
    if (i === 0 && head) lines.push(row(() => '---'));
  }
  const s = t.selectionStart == null ? t.value.length : t.selectionStart, e = t.selectionEnd == null ? s : t.selectionEnd;
  const pre = t.value.slice(0, s), nl1 = pre && !/\n$/.test(pre) ? '\n' : '', post = t.value.slice(e), nl2 = post && !/^\n/.test(post) ? '\n' : '';
  const ins = nl1 + lines.join('\n') + nl2;
  t.value = pre + ins + post; t.focus();
  try { t.setSelectionRange(pre.length + ins.length, pre.length + ins.length); } catch (x) { /* abaikan */ }
  t.dispatchEvent(new Event('input', { bubbles: true }));
  QE.dirty = true; paintPreview();
}

/* ---------- PEMBAYARAN & KODE ---------- */
const PY = { tab: 'pay', f: 'all', q: '', u: '', s: '', ppage: 1, cf: 'all', cq: '', cu: '', page: 1, size: 15 };
/* ---------- VOUCHER ---------- */
const VC = { f: 'all', n: 30 };
function aVoucher() {
  adminFrame('a-voucher', 'Voucher');
  if (!cache.vlist) adminBody(skel(1, 60) + skel(4, 64));
  const draw = () => { if (S.route === 'a-voucher') { adminBody(voucherShell()); paintVoucher(); } };
  swr('vlist', 'voucherList', {}, draw).catch(loadErr('retry-voucher'));
}
function voucherShell() {
  return pageHead('Voucher Diskon', 'Kode KD-XXXX untuk mengurangi biaya ujian berbayar. Setiap kode hanya bisa dipakai satu kali.', '<button class="btn btn-pri" data-act="vc-new">' + ico('add', 'sm') + 'Buat Voucher</button>') + '<div id="vc-body"></div>';
}
function paintVoucher() {
  const b = $('#vc-body'); if (!b) return;
  const all = (cache.vlist && cache.vlist.data) || [], cnt = s => all.filter(v => s === 'all' || v.status === s).length;
  const list = all.filter(v => VC.f === 'all' || v.status === VC.f), rows = list.slice(0, VC.n), used = cnt('terpakai');
  b.innerHTML = '<div class="row between wrapf" style="margin-bottom:14px;gap:10px"><div class="row gap-s wrapf">' + [['all', 'Semua'], ['tersedia', 'Tersedia'], ['terpakai', 'Terpakai']].map(c => '<button class="btn s ' + (VC.f === c[0] ? 'btn-pri' : 'btn-sec') + '" data-act="vc-f" data-f="' + c[0] + '">' + c[1] + ' (' + cnt(c[0]) + ')</button>').join('') + '</div>' +
    (used ? '<button class="btn btn-sec s" style="color:var(--r-tx)" data-act="vc-del-used">' + ico('delete_sweep', 'sm') + 'Hapus semua terpakai (' + used + ')</button>' : '') + '</div>' +
    '<div class="glass pad">' + (rows.length ? '<div class="tw"><table class="tbl"><thead><tr><th>Kode</th><th>Nominal</th><th>Status</th><th>Dipakai oleh</th><th>Tgl. pakai</th><th></th></tr></thead><tbody>' + rows.map(v => '<tr><td><div class="row gap-s"><code style="font-weight:800;font-size:14px">' + esc(v.kode) + '</code><button class="icon-btn" style="width:32px;height:32px" data-act="copy" data-t="' + esc(v.kode) + '" aria-label="Salin kode">' + ico('content_copy', 'sm') + '</button></div></td><td class="tnum"><b>' + rp(v.nominal) + '</b></td><td>' + sChip(v.status) + '</td><td>' + esc(v.dipakaiOleh || '-') + (v.idPembayaran ? '<div class="xs muted">' + esc(v.idPembayaran) + '</div>' : '') + '</td><td class="muted">' + (v.tglPakai ? esc(fmtDateTime(v.tglPakai)) : '-') + '</td><td><div class="acts"><button class="icon-btn danger" data-act="vc-del" data-k="' + esc(v.kode) + '" aria-label="Hapus voucher ' + esc(v.kode) + '">' + ico('delete') + '</button></div></td></tr>').join('') + '</tbody></table></div>' +
      (list.length > rows.length ? '<div style="text-align:center;margin-top:14px"><button class="btn btn-sec s" data-act="vc-more">Tampilkan lebih banyak (' + (list.length - rows.length) + ')</button></div>' : '') : empty('sell', 'Belum ada voucher', 'Klik "Buat Voucher" untuk membuat kode diskon KD-XXXX.')) + '</div>';
}
function voucherModal() {
  openModal({
    title: 'Buat voucher', body: '<div class="field"><label class="lbl" for="vc-nom">Nominal diskon (Rp)</label><input class="inp" id="vc-nom" type="number" min="1000" step="1000" placeholder="mis. 10000" autocomplete="off"></div>' +
      '<div class="fg2"><div class="field"><label class="lbl" for="vc-jml">Jumlah kode</label><input class="inp" id="vc-jml" type="number" min="1" max="50" value="1" autocomplete="off"></div><div class="field"><label class="lbl" for="vc-kode">Kode khusus (opsional)</label><input class="inp" id="vc-kode" maxlength="7" placeholder="KD-ABCD" autocomplete="off" style="text-transform:uppercase"></div></div>' +
      '<p class="xs muted">Kosongkan kode khusus agar dibuat acak dengan format KD-XXXX. Kode khusus hanya membuat satu voucher.</p>',
    foot: '<button class="btn btn-ghost" data-act="modal-close">Batal</button><button class="btn btn-pri" data-act="vc-new-do">Buat voucher</button>'
  });
}
async function voucherCreate() {
  if (!mark('vc-nom', num(val('vc-nom')) < 1000)) { toast('Nominal minimal Rp 1.000.', 'error'); return; }
  const kode = val('vc-kode').trim().toUpperCase(), nom = num(val('vc-nom'));
  const d = await api('voucherCreate', { nominal: val('vc-nom'), jumlah: val('vc-jml'), kode: kode });
  bust('vlist'); closeModal(); VC.f = 'all';
  const txt = d.kode.join('\n');
  openModal({ title: d.kode.length + ' voucher dibuat', body: '<div class="note" style="margin-bottom:12px">' + ico('sell') + '<span>Nominal ' + rp(nom) + ' per kode. Salin dan bagikan ke peserta.</span></div><pre style="background:var(--tint2);padding:14px;border-radius:12px;font-weight:800;max-height:240px;overflow:auto">' + esc(txt) + '</pre>', foot: '<button class="btn btn-sec" data-act="copy" data-t="' + esc(txt) + '">' + ico('content_copy', 'sm') + 'Salin semua</button><button class="btn btn-pri" data-act="modal-close">Selesai</button>' });
  aVoucher();
}
/* Pembayaran & Kode: daftar pembayaran dan kode memakai pola yang sama (saring, cari, centang, hapus sekaligus). */
const PY_ST = [['all', 'Semua'], ['menunggu', 'Menunggu'], ['disetujui', 'Disetujui'], ['ditolak', 'Ditolak']];
const CD_ST = [['all', 'Semua'], ['tersedia', 'Tersedia'], ['terpakai', 'Terpakai']];
function aPay() {
  adminFrame('a-pay', 'Pembayaran & Kode');
  if (!cache.plist) adminBody(skel(1, 60) + skel(4, 64));
  const draw = () => { if (S.route === 'a-pay' && !(PY.tab === 'metode' && $('#pm-set'))) jagaFokus(['py-q', 'cd-q'], () => { adminBody(payShell()); paintPay(); }); };
  Promise.all([swr('plist', 'paymentsList', {}, draw), swr('clist', 'codesList', {}, draw)]).then(() => { draw(); const n = cache.plist.data.filter(p => p.status === 'menunggu').length; setPending(n); }).catch(loadErr('retry-pay'));
}
const pyAll = () => (cache.plist && cache.plist.data) || [];
const cdAll = () => (cache.clist && cache.clist.data) || [];
const pyJudul = x => String(x.judul || '-').replace(/^-/, 'Ujian sudah dihapus');
function payShell() {
  const all = pyAll(), kd = cdAll(), pend = all.filter(p => p.status === 'menunggu').length, ok = all.filter(p => p.status === 'disetujui'), siap = kd.filter(c => c.status === 'tersedia').length;
  const t = (k, ic, lb, n) => '<button role="tab" aria-selected="' + (PY.tab === k) + '" class="' + (PY.tab === k ? 'on' : '') + '" data-act="py-tab" data-t="' + k + '">' + ico(ic, 'sm') + lb + n + '</button>';
  const o = (v, l, s) => '<option value="' + esc(v) + '"' + (s === v ? ' selected' : '') + '>' + esc(l) + '</option>';
  const uj = (l, s) => { const j = Array.from(new Set(l.map(pyJudul))).sort((a, b) => a.localeCompare(b, 'id', { numeric: true })); return o('', 'Semua ujian', s) + j.map(x => o(x, x, s)).join(''); };
  const cari = (id, ph, v) => '<div class="search">' + ico('search') + '<input class="inp" id="' + id + '" placeholder="' + ph + '" value="' + esc(v) + '" autocomplete="off"></div>';
  const isi = PY.tab === 'metode' ? '<div id="py-body"></div>'
    : '<div id="py-st"></div><div class="glass pad ux-main">' + (PY.tab === 'code'
      ? '<div class="cat-tools two">' + cari('cd-q', 'Cari kode, ujian, atau nama pemakai...', PY.cq) + '<select class="inp" id="cd-u" aria-label="Ujian">' + uj(kd, PY.cu) + '</select></div>'
      : '<div class="cat-tools py-tools">' + cari('py-q', 'Cari nama, nomor WA, ID, atau kode...', PY.q) + '<select class="inp" id="py-u" aria-label="Ujian">' + uj(all, PY.u) + '</select><select class="inp" id="py-s" aria-label="Urutan">' + o('', 'Menunggu dulu', PY.s) + o('baru', 'Terbaru dulu', PY.s) + o('lama', 'Terlama dulu', PY.s) + o('besar', 'Nominal terbesar', PY.s) + '</select></div>') +
      '<div id="py-body"></div></div><div id="py-bar"></div>';
  return pageHead('Pembayaran &amp; Kode', (pend ? '<b>' + pend + '</b> pembayaran menunggu diperiksa' : 'Tidak ada pembayaran yang menunggu') + (ok.length ? ', <b>' + ok.length + '</b> disetujui senilai <b>' + rp(ok.reduce((a, p) => a + num(p.nominal), 0)) + '</b>' : '') + (siap ? ', <b>' + siap + '</b> kode siap dipakai' : '') + '.', PY.tab === 'metode' ? '' : '<button class="btn btn-pri" data-act="code-gen">' + ico('vpn_key', 'sm') + 'Buat Kode</button>') +
    '<div class="tabs" style="margin-bottom:14px" role="tablist">' + t('pay', 'payments', 'Verifikasi Pembayaran', ' <span class="cnt">' + all.length + '</span>') + t('code', 'confirmation_number', 'Kode Redeem', ' <span class="cnt">' + kd.length + '</span>') + t('metode', 'qr_code_2', 'Metode Pembayaran', qrisSiap() ? '' : ' <span class="cnt" title="QRIS dinamis belum aktif">!</span>') + '</div>' + isi;
}
function pyFilter() {
  const q = PY.q.trim().toLowerCase(), wa = q.replace(/[\s+-]/g, '').replace(/^(62|0)(?=8)/, '');
  const l = pyAll().filter(p => (PY.f === 'all' || p.status === PY.f) && (!PY.u || pyJudul(p) === PY.u) &&
    (!q || [p.nama, p.id, p.kode, p.trfNama, pyJudul(p)].join(' ').toLowerCase().indexOf(q) > -1 || (/^\d{4,}$/.test(wa) && String(p.wa).indexOf(wa) > -1)));
  const baru = (a, b) => String(b.createdAt).localeCompare(String(a.createdAt));
  return l.sort(PY.s === 'baru' ? baru : PY.s === 'lama' ? (a, b) => baru(b, a) : PY.s === 'besar' ? (a, b) => num(b.nominal) - num(a.nominal) || baru(a, b) : (a, b) => (b.status === 'menunggu') - (a.status === 'menunggu') || baru(a, b));
}
function cdFilter() {
  const q = PY.cq.trim().toLowerCase();
  return cdAll().filter(c => (PY.cf === 'all' || c.status === PY.cf) && (!PY.cu || pyJudul(c) === PY.cu) && (!q || [c.kode, c.dipakaiOleh, c.idPembayaran, pyJudul(c)].join(' ').toLowerCase().indexOf(q) > -1));
}
function pyPage() {
  const code = PY.tab === 'code', list = code ? cdFilter() : pyFilter(), k = code ? 'page' : 'ppage', pages = Math.max(1, Math.ceil(list.length / PY.size));
  PY[k] = Math.min(Math.max(1, PY[k]), pages);
  const st = (PY[k] - 1) * PY.size; return { list: list, st: st, pages: pages, page: PY[k], shown: list.slice(st, st + PY.size) };
}
const salinBtn = (k, t) => '<button type="button" class="py-kd" data-act="copy" data-t="' + esc(k) + '" title="Klik untuk menyalin ' + t + '" aria-label="Salin ' + t + ' ' + esc(k) + '"><code>' + esc(k) + '</code>' + ico('content_copy', 'sm') + '</button>';
function payRow(p) {
  const on = SEL.py.has(p.id), id = ' data-id="' + esc(p.id) + '"', r = (a, b) => '<div><span>' + a + '</span><b>' + b + '</b></div>';
  const wa = (t, msg) => '<a class="btn btn-sec s" target="_blank" rel="noopener" href="' + esc(waLink(p.wa, msg)) + '">' + ico('chat', 'sm') + t + '</a>';
  return '<article class="ux-r py-r' + (on ? ' sel' : '') + '"' + id + '><label class="bk-ck">' + chk('py', p.id, on) + '</label>' +
    (p.buktiUrl ? '<button type="button" class="ux-lv py-bk" data-act="view-proof" data-url="' + esc(p.buktiUrl) + '" data-info="' + esc(p.trf || '') + '" aria-label="Lihat bukti transfer ' + esc(p.nama) + '" title="Lihat bukti transfer">' + ico('image') + '<small>Bukti</small></button>' : '<span class="ux-lv" title="Dibayar penuh dengan voucher, tidak ada bukti transfer">' + ico('sell') + '<small>Voucher</small></span>') +
    '<div class="ux-i"><b class="py-n">' + esc(p.nama) + '</b><div class="sm">' + esc(pyJudul(p)) + '</div><div class="ux-m"><span><a target="_blank" rel="noopener" href="' + esc(waLink(p.wa)) + '">' + esc(p.wa) + '</a></span><span>' + esc(p.id) + '</span><span>masuk ' + esc(fmtDateTime(p.createdAt)) + '</span></div>' +
    '<div class="ux-c">' + sChip(p.status) + (p.status === 'disetujui' && p.kode ? salinBtn(p.kode, 'kode') : '') + (p.voucher ? chip('Voucher ' + p.voucher + ' −' + rp(p.potongan), 'purple') : '') + '</div>' + (p.status === 'ditolak' && p.catatan ? '<div class="xs muted">Alasan: ' + esc(p.catatan) + '</div>' : '') + '</div>' +
    '<div class="hrg">' + r('Jumlah', rp(p.nominal)) + r(p.trfMetode === 'qris' ? 'ID transaksi' : 'Atas nama', esc(p.trfNama || '-')) + r('Transfer', p.trfTgl ? esc(fmtDate(p.trfTgl)) + (p.trfJam ? ', ' + esc(p.trfJam) : '') : '-') + '</div>' +
    '<div class="ux-a">' + (p.status === 'menunggu' ? '<button class="btn btn-teal s" data-act="pay-approve"' + id + '>' + ico('check', 'sm') + 'Setujui</button><button class="btn btn-sec s danger-t" data-act="pay-reject"' + id + '>Tolak</button>' : p.status === 'ditolak' ? wa('Beritahu via WA', rejectMsg(p.nama, p.judul, p.id, p.catatan)) : p.kode ? wa('Kirim kode', codeMsg(p.nama, p.judul, p.kode)) : '') +
    '<button class="icon-btn danger" data-act="pay-del"' + id + ' aria-label="Hapus pembayaran ' + esc(p.nama) + '" title="Hapus pembayaran">' + ico('delete') + '</button></div></article>';
}
function codeRow(c) {
  const on = SEL.cd.has(c.kode);
  return '<article class="ux-r cd-r' + (on ? ' sel' : '') + '"><label class="bk-ck">' + chk('cd', c.kode, on) + '</label><div class="ux-i">' + salinBtn(c.kode, 'kode') + '<div class="sm">' + esc(pyJudul(c)) + '</div><div class="ux-m">' + [c.dipakaiOleh ? 'dipakai ' + esc(c.dipakaiOleh) : '', c.tglPakai ? esc(fmtDateTime(c.tglPakai)) : '', c.idPembayaran ? 'dari ' + esc(c.idPembayaran) : 'dibuat manual'].filter(Boolean).map(x => '<span>' + x + '</span>').join('') + '</div></div>' +
    sChip(c.status) + '<button class="icon-btn danger" data-act="code-del" data-k="' + esc(c.kode) + '" aria-label="Hapus kode ' + esc(c.kode) + '" title="Hapus kode">' + ico('delete') + '</button></article>';
}
function paintPay() {
  const b = $('#py-body'); if (!b) return;
  if (PY.tab === 'metode') {
    if (!cache.cfg) swr('cfg', 'configGet', {}, () => { if (S.route === 'a-pay' && PY.tab === 'metode') paintPay(); }).catch(loadErr('retry-pay'));
    b.innerHTML = metodeHtml(); return;
  }
  const code = PY.tab === 'code', all = code ? cdAll() : pyAll(), g = code ? 'cd' : 'py', set = SEL[g], key = x => code ? x.kode : x.id, nm = code ? 'kode' : 'pembayaran', f = code ? PY.cf : PY.f;
  Array.from(set).forEach(k => { if (!all.some(x => key(x) === k)) set.delete(k); });
  $('#py-st').innerHTML = '<div class="bk-jjs" role="group" aria-label="Status">' + (code ? CD_ST : PY_ST).map(s => '<button type="button" class="bk-jj' + (f === s[0] ? ' on' : '') + '" data-act="' + (code ? 'cd-f' : 'py-f') + '" data-f="' + s[0] + '" aria-pressed="' + (f === s[0]) + '">' + s[1] + '<span>' + all.filter(x => s[0] === 'all' || x.status === s[0]).length + '</span></button>').join('') + '</div>';
  const pg = pyPage(), list = pg.list, shown = pg.shown, n = set.size, used = code ? all.filter(c => c.status === 'terpakai').length : 0, saring = code ? PY.cq || PY.cu : PY.q || PY.u;
  b.innerHTML = list.length ? '<div class="bk-info py-info"><label class="row gap-s sm"><input type="checkbox" class="chk" data-act="sel-all" data-g="' + g + '"' + (shown.every(x => set.has(key(x))) ? ' checked' : '') + '> ' + (pg.pages > 1 ? 'Pilih halaman ini' : 'Pilih semua') + '</label>' + (pg.pages > 1 ? '<button type="button" class="bk-link" data-act="py-semua">Pilih semua ' + list.length + ' ' + nm + '</button>' : '') + (used ? '<button type="button" class="bk-link" data-act="code-del-used">Hapus kode terpakai (' + used + ')</button>' : '') + (saring ? '<button type="button" class="bk-link" data-act="py-reset">Hapus filter</button>' : '') +
    (n ? '' : '<button class="btn btn-sec s danger-t" disabled title="Centang dulu yang mau dihapus">' + ico('delete', 'sm') + 'Hapus yang dicentang</button>') + '</div>' +
    '<div class="ux-list">' + shown.map(code ? codeRow : payRow).join('') + '</div>' +
    (list.length > 10 ? '<div class="pager-wrap ux-pg"><label class="row gap-s xs muted">Tampil <select class="inp" id="cd-size" style="width:auto;height:34px;padding:0 8px" aria-label="Jumlah per halaman">' + [10, 15, 20, 30, 50, 100].map(x => '<option value="' + x + '"' + (x === PY.size ? ' selected' : '') + '>' + x + '</option>').join('') + '</select> ' + (pg.st + 1) + '&ndash;' + (pg.st + shown.length) + ' dari ' + list.length + '</label>' + pagerHtml(pg.page, pg.pages, 'py-page') + '</div>' : '')
    : all.length ? empty('search_off', 'Tidak ada ' + nm + ' yang cocok', 'Coba status, ujian, atau kata kunci lain.', '<button class="btn btn-sec s" style="margin-top:10px" data-act="py-reset">Tampilkan semua</button>')
    : code ? empty('confirmation_number', 'Belum ada kode', 'Klik "Buat Kode" untuk membuat kode redeem.') : empty('payments', 'Belum ada pembayaran', 'Pembayaran peserta umum akan tampil di sini.');
  $('#py-bar').innerHTML = n ? '<div class="bk-bar" role="toolbar" aria-label="Aksi ' + nm + ' terpilih"><div class="row gap-s"><button class="icon-btn" data-act="py-batal" aria-label="Batalkan pilihan" title="Batalkan pilihan">' + ico('close') + '</button><b>' + n + ' ' + nm + ' dipilih</b></div><div class="row gap-s ux-bb">' + (code ? '<button class="btn btn-sec s" data-act="copy" data-t="' + esc(Array.from(set).join('\n')) + '">' + ico('content_copy', 'sm') + 'Salin kode</button>' : '') + '<button class="btn btn-danger s" data-act="' + (code ? 'code-del-sel' : 'pay-del-sel') + '">' + ico('delete', 'sm') + 'Hapus ' + n + ' ' + nm + '</button></div></div>' : '';
}
/** Pembelian pembahasan yang sudah disetujui: kodenya dipakai berulang kali, jadi statusnya tetap "tersedia". */
const pyPemb = p => p.status === 'disetujui' && / \(pembahasan saja\)$/.test(p.judul);
/** Hapus pembayaran yang dicentang. Server lama (sebelum 2.13.0) menghapus satu per satu. */
async function payDelSel() {
  const l = pyAll().filter(p => SEL.py.has(p.id)); if (!l.length) return;
  const tg = l.filter(p => p.status === 'menunggu').length, pb = l.filter(pyPemb).length, bebas = l.filter(p => !pyPemb(p) && p.kode && cdAll().some(c => c.kode === p.kode && c.status === 'tersedia')).length;
  if (!(await confirmBox('Hapus <b>' + l.length + '</b> data pembayaran beserta foto buktinya?' + (tg ? '<br><br><b>' + tg + ' di antaranya masih menunggu</b> dan belum Anda periksa.' : '') + (bebas ? '<br><br><b>' + bebas + ' kode yang belum dipakai ikut terhapus</b>, jadi pembelinya tidak bisa lagi memakai kode itu.' : '') + (pb ? '<br><br><b>' + pb + ' pembelian pembahasan ikut terhapus beserta kodenya</b>. Pembelinya bisa kehilangan akses ke pembahasan yang sudah dibayar.' : '') + '<br><br>Tindakan ini tidak dapat dibatalkan.', 'Hapus ' + l.length + ' pembayaran', true, 'Hapus pembayaran terpilih?'))) return;
  const ids = l.map(p => p.id); let n = 0;
  try {
    while (ids.length) {
      const part = ids.slice(0, 40), d = await api('paymentDelete', { ids: part, id: part[0] }), k = d === true ? 1 : part.length;
      n += d === true ? 1 : num(d && d.deleted); ids.splice(0, k).forEach(i => SEL.py.delete(i));
    }
    toast(n + ' pembayaran dihapus.', 'success');
  } finally { bust('plist'); bust('clist'); bust('adash'); bust('vlist'); if (S.route === 'a-pay') aPay(); }
}
const PAY_ACT = {
  'pay-del-sel': el => run(el, payDelSel),
  'py-semua': () => { const code = PY.tab === 'code'; pyPage().list.forEach(x => SEL[code ? 'cd' : 'py'].add(code ? x.kode : x.id)); paintPay(); },
  'py-batal': () => { SEL[PY.tab === 'code' ? 'cd' : 'py'].clear(); paintPay(); },
  'py-page': el => { PY[PY.tab === 'code' ? 'page' : 'ppage'] = num(el.dataset.p); paintPay(); const t = $('.ux-main'); if (t) t.scrollIntoView({ block: 'start' }); },
  'py-reset': () => { Object.assign(PY, PY.tab === 'code' ? { cq: '', cu: '', cf: 'all', page: 1 } : { q: '', u: '', f: 'all', ppage: 1 }); adminBody(payShell()); paintPay(); }
};
const rejectMsg = (nama, judul, id, alasan) => 'Halo ' + nama + ', pembayaran ujian "' + judul + '" belum dapat kami verifikasi' + (alasan ? ' (' + alasan + ')' : '') + '. Mohon kirim ulang bukti transfer yang benar: buka halaman Simulasi Tes > Cek status pembayaran, masukkan ID pembayaran ' + id + ' dan nomor WhatsApp ini, lalu unggah bukti transfer yang baru. Setelah disetujui, kode redeem akan muncul di halaman tersebut. Terima kasih.';
const codeMsg = (nama, judul, kode) => 'Halo ' + nama + ', pembayaran ujian "' + judul + '" sudah diverifikasi. Kode redeem Anda: ' + kode + '. Masukkan kode di halaman Simulasi Tes untuk mulai mengerjakan. Terima kasih!';
async function approvePay(id, btn) {
  const p = (cache.plist && cache.plist.data.find(x => x.id === id)) || null;
  const d = await api('paymentApprove', { id: id });
  bust('plist'); bust('clist'); bust('adash');
  const nama = p ? p.nama : 'peserta', judul = p ? p.judul : 'ujian', wa = p ? p.wa : '';
  openModal({
    title: 'Pembayaran disetujui', body: '<div class="empty">' + tile('verified', 'green') + '<b style="color:var(--text);font-size:17px">Kode redeem dibuat</b><div class="row gap-s"><code style="font-size:22px;font-weight:800;background:var(--tint2);padding:10px 18px;border-radius:12px">' + esc(d.kode) + '</code><button class="icon-btn" data-act="copy" data-t="' + esc(d.kode) + '" aria-label="Salin">' + ico('content_copy') + '</button></div><span class="sm">Kirim kode ini ke peserta. Satu kode berlaku untuk satu ujian dan satu peserta.</span></div>',
    foot: (wa ? '<a class="btn btn-teal" target="_blank" rel="noopener" href="' + esc(waLink(wa, codeMsg(nama, judul, d.kode))) + '">' + ico('chat', 'sm') + 'Kirim via WhatsApp</a>' : '') + '<button class="btn btn-pri" data-act="modal-close">Selesai</button>'
  });
  if (S.route === 'a-pay') aPay(); else if (S.route === 'a-dash') aDash();
}
function rejectModal(id) {
  openModal({ title: 'Tolak pembayaran', body: '<input type="hidden" id="rj-id" value="' + esc(id) + '"><div class="field"><label class="lbl" for="rj-c">Alasan penolakan</label><textarea class="inp" id="rj-c" rows="3" maxlength="200" placeholder="mis. Bukti transfer tidak terbaca / nominal tidak sesuai"></textarea></div>', foot: '<button class="btn btn-ghost" data-act="modal-close">Batal</button><button class="btn btn-danger" data-act="pay-reject-do">Tolak pembayaran</button>' });
}
async function codeGenModal() {
  const ex = await api('examList', {}); const pks = await api('paketList', {}); const paid = ex.filter(e => e.akses === 'berbayar').concat(pks.filter(p => p.status === 'aktif').map(p => ({ id: p.id, judul: 'Paket: ' + p.judul })));
  if (!paid.length) { toast('Belum ada ujian berbayar. Buat ujian berjenis "Berbayar" dulu.', 'warn'); return; }
  openModal({
    title: 'Buat kode redeem', body: '<div class="field"><label class="lbl" for="cg-e">Ujian berbayar</label><select class="inp" id="cg-e">' + ujianOpts(paid) + '</select></div><div class="field"><label class="lbl" for="cg-n">Jumlah kode (1-50)</label><input class="inp" id="cg-n" type="number" min="1" max="50" value="1"></div><div id="cg-res"></div>',
    foot: '<button class="btn btn-ghost" data-act="modal-close">Tutup</button><button class="btn btn-pri" data-act="code-gen-do">Buat kode</button>'
  });
}
async function genCodes() {
  const d = await api('codeGenerate', { idUjian: val('cg-e'), jumlah: val('cg-n') });
  bust('clist'); closeModal();
  toast(d.kode.length + ' kode redeem berhasil dibuat.', 'success');
  PY.tab = 'code'; PY.cf = 'all'; PY.page = 1;
  if (S.route === 'a-pay') { const c = await api('codesList', {}, { silent: true }); cache.clist = { data: c }; adminBody(payShell()); paintPay(); }
}

/* ---------- PENGATURAN BERANDA ---------- */
const CT = [['hero', 'Hero (judul utama)', 'campaign'], ['fitur', 'Kartu keunggulan', 'star'], ['tentang', 'Tentang kami', 'info'], ['program', 'Program belajar', 'school'], ['pengumuman', 'Pengumuman', 'notifications'], ['poster', 'Poster', 'image']];
const CT_HINT = {
  hero: { e: 'Teks badge (mis. 4.9/5 dari 1.200+ siswa)', i: 'Deskripsi singkat di bawah judul', g: 0 },
  fitur: { e: 'Nama ikon Material Symbols (mis. school, timer, monitoring)', i: 'Deskripsi singkat', g: 0 },
  tentang: { e: '', i: 'Paragraf tentang lembaga', g: 0 },
  statistik: { e: 'Angka (mis. 12+ atau 96%)', i: '', g: 0, j: 'Label (mis. Tahun Pengalaman)' },
  program: { e: 'Label jenjang (mis. SD (Kelas 4-6))', i: 'Poin materi (satu poin per baris)', g: 0, j: 'Nama program (mis. Matematika SD)' },
  pengumuman: { e: 'Kategori (mis. Info, TKA)', i: 'Isi pengumuman', g: 0 },
  poster: { e: '', i: '', g: 1, j: 'Keterangan poster (opsional)' }
};
function aHome() {
  adminFrame('a-home', 'Pengaturan Beranda');
  if (!cache.ctlist) adminBody(skel(1, 300) + skel(3, 120));
  Promise.all([swr('ctlist', 'contentList', {}, draw), swr('cfg', 'configGet', {}, draw), swr('tlist', 'testiList', {}, draw)]).catch(loadErr('retry-home-a'));
  function draw() { if (S.route === 'a-home' && cache.ctlist && cache.cfg && cache.tlist) adminBody(homeAdminHtml()); }
}
function notifCardHtml(c) {
  const sel = (id, l, v, def) => { const on = (v === undefined || v === '' ? def : v) !== 'tidak'; return '<div class="field"><label class="lbl" for="' + id + '">' + l + '</label><select class="inp" id="' + id + '"><option value="ya"' + (on ? ' selected' : '') + '>Aktif</option><option value="tidak"' + (!on ? ' selected' : '') + '>Mati</option></select></div>'; };
  const gagal = num(c.NOTIF_GAGAL);
  return '<div class="glass pad" style="margin-bottom:24px"><h3 class="row gap-s" style="font-size:18px;margin-bottom:4px">' + ico('notifications') + 'Notifikasi WhatsApp (Fonnte) ' + (c.NOTIF_TOKEN_ADA === 'ya' ? chip('Token tersimpan', 'green') : chip('Token belum diisi', 'amber')) + '</h3>' +
    '<p class="sm muted" style="margin-bottom:12px">Setiap ada pembayaran yang perlu diverifikasi (pembelian ujian, paket bundling, pembahasan, dan tagihan les), WhatsApp admin langsung menerima pesan. Pesan dikirim ke nomor <b>WhatsApp admin</b> di Identitas &amp; Kontak di atas.</p>' +
    '<div class="field"><label class="lbl" for="nt-token">Token Fonnte</label><div class="row gap-s"><input class="inp grow" id="nt-token" type="password" autocomplete="off" placeholder="' + (c.NOTIF_TOKEN_ADA === 'ya' ? 'Tersimpan (isi untuk mengganti)' : 'Tempel token perangkat dari fonnte.com') + '" maxlength="200"><button class="btn btn-sec" data-act="nt-token">Simpan token</button></div><p class="xs muted" style="margin-top:6px">Token disimpan aman di server dan tidak pernah ditampilkan kembali.</p></div>' +
    '<div class="fg2">' + sel('nt-on', 'Semua notifikasi WA', c.NOTIF_WA_AKTIF, 'ya') + sel('nt-adm', 'Pesan ke admin (bukti bayar masuk)', c.NOTIF_WA_ADMIN, 'ya') + '</div>' + sel('nt-usr', 'Pesan ke pembeli / siswa (diterima, disetujui beserta kode, ditolak, lunas)', c.NOTIF_WA_PENGGUNA, 'tidak') +
    (gagal > 0 ? '<div class="note" style="margin-bottom:12px">' + ico('warning') + '<span>' + gagal + ' pesan gagal terkirim dan akan dicoba ulang otomatis (maks. 3 kali) bila pemicu pengulangan sudah diaktifkan.</span></div>' : '') +
    '<div class="row gap-s wrapf"><button class="btn btn-pri" data-act="nt-save">Simpan pengaturan</button><button class="btn btn-sec" data-act="nt-test">' + ico('send', 'sm') + 'Kirim pesan uji ke admin</button></div></div>';
}
function homeAdminHtml() {
  const c = cache.cfg.data, items = cache.ctlist.data;
  const f = (k, l, t) => '<div class="field"><label class="lbl" for="cf-' + k + '">' + l + '</label>' + (t === 'ta' ? '<div class="fmt-bar"><button type="button" class="btn btn-sec s" data-act="fmt" data-t="cf-' + k + '" data-m="**" title="Cetak tebal"><b>B</b></button><button type="button" class="btn btn-sec s" data-act="fmt" data-t="cf-' + k + '" data-m="*" title="Cetak miring"><i>I</i></button><span class="xs muted">Blok teks lalu klik B (tebal) atau I (miring).</span></div>' : '') + (t === 'ta' ? '<textarea class="inp" id="cf-' + k + '" rows="2" maxlength="500">' + esc(c[k] || '') + '</textarea>' : '<input class="inp" id="cf-' + k + '" maxlength="500" value="' + esc(c[k] || '') + '">') + '</div>';
  return pageHead('Pengaturan Beranda', 'Atur identitas, kontak, konten, dan poster yang tampil di halaman depan.', '') +
    '<div class="glass pad" style="margin-bottom:24px"><h3 class="row gap-s" style="font-size:18px;margin-bottom:14px">' + ico('badge') + 'Identitas &amp; Kontak</h3><div class="fg2">' + f('APP_NAME', 'Nama aplikasi') + f('WA_ADMIN', 'WhatsApp admin (format 62...)') + '</div>' + f('TAGLINE', 'Deskripsi singkat (footer)', 'ta') + '<div class="fg2">' + f('EMAIL', 'Email kontak') + f('JAM_LAYANAN', 'Jam layanan') + '</div>' + f('ALAMAT', 'Alamat les (tampil di kartu pembayaran dan peta)') + f('MAP_URL', 'Peta lokasi (Google Maps)') + '<p class="xs muted" style="margin:-8px 0 14px">Cara termudah: buka Google Maps, cari lokasi les, klik Bagikan, tab <b>Sematkan peta</b>, salin HTML-nya, lalu tempel di sini. Boleh juga menempel link Google Maps atau koordinat (contoh: -6.2088,106.8456). Jika dikosongkan, peta dicari dari alamat di atas. Peta tampil di bagian Kontak beranda.</p>' + f('BANK_INFO', 'Petunjuk pembayaran (rekening)', 'ta') + '<div style="text-align:right"><button class="btn btn-pri" data-act="cfg-save">' + ico('save', 'sm') + 'Simpan identitas</button></div></div>' +
    notifCardHtml(c) +
    '<div class="glass pad" style="margin-bottom:24px"><h3 class="row gap-s" style="font-size:18px;margin-bottom:4px">' + ico('rate_review') + 'Testimoni Siswa <span class="chip chip-gray">' + cache.tlist.data.length + '</span>' + (cache.tlist.data.some(t => t.status === 'menunggu') ? chip(cache.tlist.data.filter(t => t.status === 'menunggu').length + ' menunggu', 'amber') : '') + '</h3><p class="sm muted" style="margin-bottom:12px">Siswa menulis testimoni dari dashboard mereka. Testimoni baru atau yang diubah <b>menunggu persetujuan Anda</b> dan baru tampil di beranda setelah disetujui.</p>' +
    '<div class="pst-set"><span class="row gap-s">' + ico('slideshow', 'sm') + '<b>Slideshow testimoni:</b> ganti setiap</span><select class="inp" id="tst-sec" aria-label="Durasi tiap halaman testimoni">' + [2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => '<option value="' + n + '"' + (n === (Math.min(10, Math.max(2, parseInt((cache.cfg && cache.cfg.data && cache.cfg.data.TESTI_DETIK) || '', 10) || 5))) ? ' selected' : '') + '>' + n + ' detik</option>').join('') + '</select><span class="xs muted">Aktif otomatis di beranda bila testimoni yang tampil 7 atau lebih. Tersimpan otomatis; pengunjung bisa menjeda dan melanjutkan.</span></div>' +
    (cache.tlist.data.length ? cache.tlist.data.slice().sort((x, y) => (y.status === 'menunggu') - (x.status === 'menunggu')).map(t => '<div class="notice row between gap wrapf"><div style="min-width:0;flex:1 1 240px"><div class="row gap-s wrapf"><b>' + esc(t.nama) + '</b>' + chip(t.kelas, 'blue') + (t.bintang ? stars(t.bintang) : '') + (t.status === 'menunggu' ? chip('Menunggu persetujuan', 'amber') : t.status === 'tidak' ? chip('Disembunyikan', 'gray') : chip('Tampil di beranda', 'green')) + '</div><div class="sm muted">' + esc(t.isi) + '</div></div><div class="acts">' + (t.status === 'menunggu' ? '<button class="btn btn-teal s" data-act="testi-vis" data-id="' + esc(t.id) + '" data-v="1">' + ico('check', 'sm') + 'Setujui</button><button class="btn btn-sec s" style="color:var(--r-tx)" data-act="testi-vis" data-id="' + esc(t.id) + '" data-v="0">Tolak</button>' : '<button class="icon-btn" data-act="testi-vis" data-id="' + esc(t.id) + '" data-v="' + (t.status === 'tampil' ? '0' : '1') + '" aria-label="' + (t.status === 'tampil' ? 'Sembunyikan' : 'Tampilkan') + '" title="' + (t.status === 'tampil' ? 'Sembunyikan' : 'Tampilkan') + '">' + ico(t.status === 'tampil' ? 'visibility_off' : 'visibility') + '</button>') + '<button class="icon-btn danger" data-act="testi-rm" data-id="' + esc(t.id) + '" aria-label="Hapus">' + ico('delete') + '</button></div></div>').join('') : '<p class="sm muted">Belum ada testimoni dari siswa.</p>') + '</div>' +
    CT.map(t => { const list = items.filter(i => i.tipe === t[0]); return '<div class="glass pad" style="margin-bottom:20px"><div class="row between wrapf gap" style="margin-bottom:10px"><h3 class="row gap-s" style="font-size:18px">' + ico(t[2]) + t[1] + ' <span class="chip chip-gray">' + list.length + '</span></h3><button class="btn btn-sec s" data-act="ct-edit" data-t="' + t[0] + '" data-id="">' + ico('add', 'sm') + 'Tambah</button></div>' +
      (t[0] === 'poster' ? '<div class="pst-set"><span class="row gap-s">' + ico('slideshow', 'sm') + '<b>Slideshow di beranda:</b> ganti poster setiap</span><select class="inp" id="pst-sec" aria-label="Durasi tiap poster">' + [2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => '<option value="' + n + '"' + (n === (Math.min(10, Math.max(2, parseInt(c.POSTER_DETIK, 10) || 5))) ? ' selected' : '') + '>' + n + ' detik</option>').join('') + '</select><span class="xs muted">Tersimpan otomatis. Pengunjung bisa menjeda dan melanjutkan slideshow.</span></div>' : '') +
      (list.length ? (t[0] === 'poster' ? '<div class="grid g4" style="gap:14px">' + list.map(i => '<div class="glass" style="padding:10px;box-shadow:none"><img class="rimg" style="width:100%;aspect-ratio:4/5;object-fit:contain;background:var(--tint);margin:0 0 8px" src="' + esc(i.gambar) + '" alt="' + esc(i.judul) + '" loading="lazy"><div class="row between gap-s"><span class="sm" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(i.judul || 'Poster') + '</span><div class="row"><button class="icon-btn" data-act="ct-edit" data-t="poster" data-id="' + esc(i.id) + '" aria-label="Ubah">' + ico('edit') + '</button><button class="icon-btn danger" data-act="ct-del" data-id="' + esc(i.id) + '" aria-label="Hapus">' + ico('delete') + '</button></div></div></div>').join('') + '</div>'
        : list.map(i => '<div class="notice row between gap"><div style="min-width:0"><div class="row gap-s wrapf"><b>' + esc(i.judul) + '</b>' + (i.aktif === 'tidak' ? chip('Disembunyikan', 'gray') : '') + (i.ekstra ? chip(i.ekstra, 'blue') : '') + '</div><div class="sm muted" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:640px">' + esc(i.isi || '') + '</div></div><div class="acts"><button class="icon-btn" data-act="ct-edit" data-t="' + t[0] + '" data-id="' + esc(i.id) + '" aria-label="Ubah">' + ico('edit') + '</button><button class="icon-btn danger" data-act="ct-del" data-id="' + esc(i.id) + '" aria-label="Hapus">' + ico('delete') + '</button></div></div>').join('')) : '<p class="sm muted">Belum ada item.</p>') + '</div>'; }).join('');
}
function contentModal(tipe, id) {
  const it = id ? cache.ctlist.data.find(x => x.id === id) : null, h = CT_HINT[tipe] || {};
  const label = (CT.find(c => c[0] === tipe) || [])[1] || tipe;
  openModal({
    title: (it ? 'Ubah ' : 'Tambah ') + label.toLowerCase(), body: '<input type="hidden" id="ct-id" value="' + esc(id || '') + '"><input type="hidden" id="ct-t" value="' + esc(tipe) + '">' +
      '<div class="field"><label class="lbl" for="ct-j">' + esc(h.j || 'Judul') + '</label><input class="inp" id="ct-j" maxlength="200" value="' + esc(it ? it.judul : '') + '"></div>' +
      (tipe === 'statistik' || tipe === 'poster' ? '' : '<div class="field"><label class="lbl" for="ct-i">' + esc(h.i || 'Isi') + '</label><textarea class="inp" id="ct-i" rows="4" maxlength="1500">' + esc(it ? (tipe === 'program' ? String(it.isi || '').split('|').join('\n') : it.isi) : '') + '</textarea></div>') +
      (h.e ? '<div class="field"><label class="lbl" for="ct-e">' + esc(h.e) + '</label><input class="inp" id="ct-e" maxlength="200" value="' + esc(it ? it.ekstra : '') + '"></div>' : '') +
      (['hero', 'tentang', 'poster'].indexOf(tipe) > -1 ? '<div class="field"><label class="lbl" for="ct-g">Gambar' + (tipe === 'poster' ? '' : ' (opsional)') + '</label><div class="row gap-s"><input class="inp grow" id="ct-g" placeholder="https://... atau unggah" maxlength="500" value="' + esc(it ? it.gambar : '') + '"><button class="btn btn-sec" type="button" data-act="upload" data-target="ct-g" data-kind="poster" data-mode="set">' + ico('upload', 'sm') + 'Unggah</button><button class="btn btn-sec" type="button" style="color:var(--r-tx)" data-act="ct-img-clear">' + ico('delete', 'sm') + 'Hapus</button></div>' + (tipe === 'hero' ? '<div style="margin-top:12px"><label class="lbl" for="ct-uk">Ukuran gambar di beranda: <b id="ct-ukv">' + (it && it.ukuran ? it.ukuran : 100) + '%</b></label><input type="range" id="ct-uk" min="30" max="100" step="5" value="' + (it && it.ukuran ? it.ukuran : 100) + '" style="width:100%"><p class="xs muted" style="margin-top:4px">Geser untuk memperkecil gambar (30%-100% dari lebar kolom).</p></div>' : '') + (tipe === 'poster' ? '<div class="note" style="margin-top:10px">' + ico('aspect_ratio') + '<span><b>Ukuran bingkai poster: 1080 &times; 1350 px</b> (rasio 4:5, tegak). Gambar dengan ukuran ini memenuhi bingkai tepat tanpa terpotong. Ukuran lain tetap tampil utuh dengan ruang kosong di sisinya. Format JPG/PNG, maksimal sekitar 2 MB.</span></div>' : '') + (tipe === 'tentang' ? '<div class="note" style="margin-top:10px">' + ico('aspect_ratio') + '<span><b>Panduan gambar &quot;Tentang kami&quot;:</b> gambar tampil <b>utuh tanpa terpotong</b>; bingkai mengikuti bentuk fotonya (tinggi maksimal 540 px). Foto tegak (rasio 4:5) atau lanskap (4:3) sama-sama pas. Format JPG/PNG, maksimal sekitar 2 MB.</span></div>' : '') + '</div>' : '') +
      '<div class="fg2"><div class="field"><label class="lbl" for="ct-u">Urutan</label><input class="inp" id="ct-u" type="number" min="1" value="' + (it ? it.urutan : 99) + '"></div><div class="field"><label class="lbl" for="ct-a">Tampilkan di beranda</label><select class="inp" id="ct-a"><option value="ya">Ya</option><option value="tidak"' + (it && it.aktif === 'tidak' ? ' selected' : '') + '>Tidak</option></select></div></div>',
    foot: '<button class="btn btn-ghost" data-act="modal-close">Batal</button><button class="btn btn-pri" data-act="ct-save">Simpan</button>'
  });
}
async function saveContent() {
  const t = val('ct-t');
  if (t !== 'poster' && !val('ct-j').trim()) { mark('ct-j', true); toast('Judul wajib diisi.', 'error'); return; }
  if (t === 'poster' && !val('ct-g').trim()) { mark('ct-g', true); toast('Poster memerlukan gambar.', 'error'); return; }
  await api('contentSave', await flushImages({ id: val('ct-id') || undefined, tipe: t, judul: val('ct-j').trim(), isi: $('#ct-i') ? (t === 'program' ? val('ct-i').split(/\n/).map(x => x.replace(/\|/g, '/').trim()).filter(Boolean).join('|') : val('ct-i')) : '', ekstra: $('#ct-e') ? val('ct-e').trim() : '', gambar: $('#ct-g') ? val('ct-g').trim() : '', ukuran: $('#ct-uk') ? val('ct-uk') : undefined, urutan: val('ct-u'), aktif: val('ct-a') }));
  bust('ctlist'); bust('pub'); S.pub = null; ls.del('pf_pub'); closeModal(); toast('Konten disimpan.', 'success'); aHome();
}
async function saveConfig() {
  const values = {}; ['APP_NAME', 'TAGLINE', 'WA_ADMIN', 'EMAIL', 'JAM_LAYANAN', 'BANK_INFO', 'ALAMAT', 'MAP_URL'].forEach(k => { values[k] = val('cf-' + k); });
  const mm = String(values.MAP_URL || '').match(/src\s*=\s*["']([^"']+)["']/i); if (mm) values.MAP_URL = mm[1].replace(/&amp;/g, '&');
  await api('configSave', { values: values });
  bust('cfg'); bust('pub'); S.pub = null; ls.del('pf_pub'); toast('Identitas tersimpan.', 'success');
  const d = await api('publicData', {}, { silent: true }); S.pub = d; ls.setJ('pf_pub', d); aHome();
}

/* ---------- unggah gambar (soal / poster) ---------- */
function pickUpload(target, kind, mode, btn) {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
  inp.onchange = () => {
    const f = inp.files && inp.files[0]; if (!f) return;
    run(btn, async () => {
      const img = await readImage(f, 1400);
      const id = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
      PENDING[id] = { data: img.data, name: img.name, mime: img.mime, kind: kind };
      const tok = '[[img:' + id + ']]';
      const t = document.getElementById(target); if (!t) return;
      t.value = mode === 'append' ? (t.value ? t.value.replace(/\s+$/, '') + '\n' : '') + tok : tok;
      t.dispatchEvent(new Event('input', { bubbles: true }));
      toast('Gambar dipilih. Baru diunggah ke Drive saat Anda menekan Simpan.', 'info');
    });
  };
  inp.click();
}
/** Unggah gambar yang tertunda lalu ganti penandanya dengan URL asli. Dipanggil hanya saat Simpan. */
async function flushImages(obj) {
  const ids = {};
  Object.keys(obj).forEach(k => { if (typeof obj[k] === 'string') obj[k].replace(/\[\[img:(\w+)\]\]/g, (m, id) => { ids[id] = true; return m; }); });
  const done = {};
  for (const id of Object.keys(ids)) {
    const it = PENDING[id]; if (!it) throw new Error('Gambar yang dipilih hilang. Pilih ulang gambarnya.');
    const d = await api('uploadImage', { kind: it.kind, data: it.data, name: it.name, mime: it.mime });
    done[id] = d.url;
  }
  Object.keys(obj).forEach(k => { if (typeof obj[k] === 'string') obj[k] = obj[k].replace(/\[\[img:(\w+)\]\]/g, (m, id) => done[id] || m); });
  Object.keys(done).forEach(id => { delete PENDING[id]; });
  return obj;
}

/* ---------- KARTU PEMBAYARAN LES ---------- */
const KP = { q: '', y: String(new Date().getFullYear()) };
SEL.kp = new Set();
const BLN12 = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
function aCard() {
  adminFrame('a-card', 'Kartu Pembayaran');
  if (!(cache.slist && cache.blist && cache.cfg)) adminBody(skel(1, 120) + skel(4, 64));
  const draw = () => { if (S.route === 'a-card' && cache.slist && cache.blist && cache.cfg) { adminBody(cardShell()); paintCards(); } };
  Promise.all([swr('slist', 'studentList', {}, draw), swr('blist', 'billingList', {}, draw), swr('cfg', 'configGet', {}, draw)]).catch(loadErr('retry-card'));
}
function kpYears() {
  const set = new Set([String(new Date().getFullYear() - 1), String(new Date().getFullYear()), String(new Date().getFullYear() + 1), KP.y]);
  ((cache.blist && cache.blist.data) || []).forEach(b => { const y = String(b.bulan).slice(0, 4); if (/^\d{4}$/.test(y)) set.add(y); });
  return Array.from(set).sort();
}
function cardShell() {
  const nsel = SEL.kp.size;
  return pageHead('Kartu Pembayaran Les', 'Versi 1: kartu kosong untuk dibagikan ke siswa. Versi 2: cetak rincian bulan yang sudah dibayar di atas kartu kosong tersebut.', '<button class="btn btn-pri" data-act="kp-print-sel"' + (nsel ? '' : ' disabled') + '>' + ico('print', 'sm') + 'Cetak kartu kosong' + (nsel ? ' (' + nsel + ')' : '') + '</button>') +
    '<div class="glass pad" style="margin-bottom:20px"><h3 class="row gap-s" style="font-size:17px;margin-bottom:4px">' + ico('location_on') + 'Alamat les</h3><p class="sm muted" style="margin-bottom:12px">Tampil di kartu bersama nama les dan nomor WhatsApp admin (' + esc(waShow(cfgAdm('WA_ADMIN')) || 'belum diisi') + '). Nomor WA diubah di Pengaturan Beranda.</p><div class="row gap-s wrapf"><input class="inp" id="kp-addr" maxlength="200" placeholder="Contoh: Jl. Melati No. 12, Tangerang" style="flex:1 1 280px" value="' + esc(cfgAdm('ALAMAT')) + '"><button class="btn btn-pri" data-act="kp-addr-save">' + ico('save', 'sm') + 'Simpan alamat</button></div></div>' +
    '<div class="glass pad"><div class="row gap wrapf" style="margin-bottom:14px"><div class="search">' + ico('search') + '<input class="inp" id="kp-q" placeholder="Cari nama siswa..." value="' + esc(KP.q) + '" autocomplete="off"></div>' +
    '<select class="inp" id="kp-y" style="width:auto" aria-label="Tahun kartu">' + kpYears().map(y => '<option' + (y === KP.y ? ' selected' : '') + '>' + y + '</option>').join('') + '</select></div><div class="tw" id="kp-tbl"></div></div>';
}
function kpList() {
  const q = KP.q.trim().toLowerCase();
  return cache.slist.data.filter(s => !q || (s.nama + ' ' + s.username).toLowerCase().indexOf(q) > -1);
}
function paintCards() {
  const t = $('#kp-tbl'); if (!t || !cache.slist) return;
  const list = kpList();
  t.innerHTML = list.length ? '<table class="tbl"><thead><tr><th style="width:34px"><input type="checkbox" class="chk" data-act="sel-all" data-g="kp"' + (list.every(s => SEL.kp.has(s.id)) ? ' checked' : '') + ' aria-label="Pilih semua"></th><th>Siswa</th><th>Jenjang</th><th>SPP / bulan</th><th>Status</th><th></th></tr></thead><tbody>' + list.map(s => '<tr' + (SEL.kp.has(s.id) ? ' class="row-sel"' : '') + '><td>' + chk('kp', s.id, SEL.kp.has(s.id)) + '</td><td><div class="cell-u"><span class="avatar">' + esc(initials(s.nama)) + '</span><div><b>' + esc(s.nama) + '</b><span>@' + esc(s.username) + '</span></div></div></td><td>' + esc(s.jenjang) + (s.kelas ? ' &bull; Kelas ' + esc(s.kelas) : '') + '</td><td class="tnum">' + (s.spp ? rp(s.spp) : '-') + '</td><td>' + sChip(s.status) + '</td>' +
    '<td><div class="acts"><button class="btn btn-ghost s" data-act="kp-view" data-id="' + esc(s.id) + '">' + ico('visibility', 'sm') + 'Lihat</button><button class="btn btn-sec s" data-act="kp-print" data-id="' + esc(s.id) + '">' + ico('print', 'sm') + 'Kartu kosong</button><button class="btn btn-pri s" data-act="kp-pay" data-id="' + esc(s.id) + '">' + ico('receipt_long', 'sm') + 'Cetak pembayaran</button></div></td></tr>').join('') + '</tbody></table>' : empty('person_search', 'Siswa tidak ditemukan', 'Ubah kata kunci pencarian.');
}
function waShow(n) { const d = String(n || '').replace(/\D/g, ''); if (!d) return ''; return d.indexOf('62') === 0 ? '0' + d.slice(2) : d; }
/** Ringkas tagihan siswa per bulan untuk satu tahun (12 baris). */
function kpMonths(id, yr) {
  const bills = (cache.blist ? cache.blist.data : []).filter(b => b.idSiswa === id && String(b.bulan).slice(0, 4) === yr);
  return BLN12.map((nm, i) => {
    const ym = yr + '-' + String(i + 1).padStart(2, '0'), l = bills.filter(b => b.bulan === ym);
    if (!l.length) return { nm: nm, nominal: 0, st: '' };
    const total = l.reduce((a, b) => a + num(b.nominal), 0), lunas = l.every(b => b.status === 'lunas');
    const tgl = lunas ? l.map(b => String(b.tglBayar || '')).sort().pop() : '';
    return { nm: nm, nominal: total, st: lunas ? 'lunas' : l.some(b => b.status === 'menunggu') ? 'menunggu' : 'belum', tgl: tgl };
  });
}
function kpHtml(s, yr, fill) {
  /* fill = undefined -> kartu kosong (versi 1); fill = array nomor bulan (1-12) -> hanya baris itu yang terisi (versi 2, dicetak di atas kartu kosong) */
  const real = kpMonths(s.id, yr), rows = fill ? real : real.map(r => ({ nm: r.nm, nominal: 0, st: '' })), live = fill || [];
  const cls = fill ? ' kp-fill' : '';
  const wa = waShow(cfgAdm('WA_ADMIN')), alamat = cfgAdm('ALAMAT');
  const stTx = { lunas: '<b class="kp-ok">LUNAS</b>', menunggu: 'Menunggu verifikasi', belum: 'Belum bayar', '': '' };
  return '<div class="kp' + cls + '"><div class="kp-top"><div class="kp-lg' + (cfgv('LOGO_URL') ? ' has-img' : '') + '">' + (cfgv('LOGO_URL') ? '<img src="' + esc(cfgv('LOGO_URL')) + '" alt="">' : '&Sigma;') + '</div><div class="kp-id"><div class="kp-brand">' + esc(appName().toUpperCase()) + '</div><div class="kp-sub">Les Privat Matematika</div><div class="kp-ct">' + (alamat ? esc(alamat) : '<span class="kp-blank"></span>') + '<br>WhatsApp: ' + (wa ? esc(wa) : '<span class="kp-blank sm"></span>') + '</div></div><div class="kp-t">KARTU<br>PEMBAYARAN LES</div></div>' +
    '<div class="kp-meta"><div><span>Nama siswa</span><b>' + esc(s.nama) + '</b></div><div><span>Kelas</span><b>' + esc(s.jenjang || '-') + (s.kelas ? ' Kelas ' + esc(s.kelas) : '') + '</b></div><div><span>Tahun</span><b>' + esc(yr) + '</b></div><div><span>SPP / bulan</span><b>' + (s.spp ? rp(s.spp) : '-') + '</b></div></div>' +
    '<table class="kp-tb"><colgroup><col style=\"width:5%\"><col style=\"width:14%\"><col style=\"width:15%\"><col style=\"width:15%\"><col style=\"width:19%\"><col style=\"width:16%\"><col style=\"width:16%\"></colgroup><thead><tr><th style="text-align:center">No</th><th>Bulan</th><th style="text-align:right">Jumlah</th><th>Tgl. bayar</th><th>Keterangan</th><th colspan="2" style="text-align:center">Paraf</th></tr></thead><tbody>' + rows.map((r, i) => '<tr' + (fill && live.indexOf(i + 1) > -1 ? ' class="on"' : '') + '><td style="text-align:center">' + (i + 1) + '</td><td>' + r.nm + '</td><td style="text-align:right">' + (r.nominal ? rp(r.nominal) : '') + '</td><td>' + (r.tgl ? esc(fmtDate(r.tgl)) : '') + '</td><td>' + stTx[r.st] + '</td>' + (i % 2 === 0 ? '<td class="kp-pf" rowspan="2">' + (i + 1) + '.</td><td class="kp-pf" rowspan="2">' + (i + 2) + '.</td>' : '') + '</tr>').join('') + '</tbody></table>' +
    '<div class="kp-bot"><div class="kp-notes"><p class="kp-due">Pembayaran dilakukan paling lambat tanggal 10 setiap bulannya.</p><p class="kp-note">Simpan kartu ini sebagai bukti pembayaran les. Pembayaran sah bila diparaf admin.</p></div><div class="kp-sign"><div>Hormat kami,</div><div class="kp-sigbox"></div><b>' + esc((S.user && S.user.nama) || 'Admin') + '</b><span>Admin ' + esc(appName()) + '</span></div></div></div>';
}
async function kpPrint(ids, fill) {
  await needCfg();
  const list = ids.map(id => cache.slist.data.find(s => s.id === id)).filter(Boolean);
  if (!list.length) { toast('Pilih siswa dulu.', 'error'); return; }
  const box = document.createElement('div'); box.id = 'card-print'; box.innerHTML = list.map(s => kpHtml(s, KP.y, fill)).join(''); document.body.appendChild(box);
  document.body.classList.add('print-card');
  const done = () => { document.body.classList.remove('print-card'); box.remove(); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done); window.print(); setTimeout(() => { if ($('#card-print')) done(); }, 60000);
}

/** Versi 2: pilih bulan lunas yang rinciannya dicetak di atas kartu kosong. */
function kpPayModal(id) {
  const st = cache.slist.data.find(x => x.id === id); if (!st) return;
  const rows = kpMonths(id, KP.y), paid = rows.map((r, i) => ({ r: r, n: i + 1 })).filter(x => x.r.st === 'lunas');
  const last = paid.length ? paid[paid.length - 1].n : 0;
  openModal({
    title: 'Cetak pembayaran: ' + st.nama, body: '<input type="hidden" id="kpm-id" value="' + esc(id) + '"><p class="sm muted" style="margin-bottom:10px">Pilih bulan yang sudah dibayar (tahun ' + esc(KP.y) + '). Hanya baris bulan itu yang tercetak, sehingga bisa dicetak di atas kartu kosong yang sudah dibagikan.</p>' +
      (paid.length ? paid.map(x => '<label class="row gap-s" style="padding:8px 0;border-bottom:1px solid var(--line);cursor:pointer"><input type="checkbox" class="chk kpm" data-n="' + x.n + '"' + (x.n === last ? ' checked' : '') + '><span style="flex:1"><b>' + x.r.nm + '</b></span><span class="tnum">' + rp(x.r.nominal) + '</span><span class="sm muted">' + (x.r.tgl ? esc(fmtDate(x.r.tgl)) : '') + '</span></label>').join('') + '<p class="sm muted" style="margin-top:10px">Tips cetak: masukkan kartu kosong ke printer, atur Skala 100% dan matikan "Header dan footer". Hasil dicetak di posisi kartu paling atas halaman.</p>' : empty('receipt_long', 'Belum ada pembayaran lunas', 'Belum ada tagihan lunas pada tahun ' + KP.y + ' untuk siswa ini.')),
    foot: '<button class="btn btn-ghost" data-act="modal-close">Tutup</button>' + (paid.length ? '<button class="btn btn-pri" data-act="kp-pay-print">' + ico('print', 'sm') + 'Cetak rincian</button>' : '')
  });
}


/* ---------- BANK SOAL ---------- */
const KB = { q: '', j: '', t: '', k: '', w: '', u: '', s: '', buka: '', pp: [10, 15, 20, 30].indexOf(parseInt(ls.get('pf_kb_pp'), 10)) > -1 ? parseInt(ls.get('pf_kb_pp'), 10) : 10, page: 1, tab: 'soal' };
/** Bank Soal per halaman: daftar terfilter, baris halaman ini, dan jumlah halaman. */
function bankPage() {
  const list = bankFilter(cache.bk.data.questions, KB), pp = KB.pp; if (KB.s === 'baru') list.reverse();
  const pages = Math.max(1, Math.ceil(list.length / pp));
  KB.page = Math.min(pages, Math.max(1, KB.page));
  const st = (KB.page - 1) * pp;
  return { list: list, shown: list.slice(st, st + pp), st: st, pp: pp, pages: pages };
}
function pagerHtml(page, pages, act) {
  if (pages < 2) return '';
  const set = {}; [1, pages, page - 1, page, page + 1].forEach(n => { if (n >= 1 && n <= pages) set[n] = 1; });
  const nums = Object.keys(set).map(Number).sort((a, b) => a - b); let out = '', last = 0;
  nums.forEach(n => { if (n - last > 1) out += '<span class="pg-gap">&hellip;</span>'; out += '<button type="button" class="pg-b' + (n === page ? ' on' : '') + '" data-act="' + act + '" data-p="' + n + '"' + (n === page ? ' aria-current="page"' : '') + ' aria-label="Halaman ' + n + '">' + n + '</button>'; last = n; });
  return '<nav class="pager" aria-label="Halaman"><button type="button" class="pg-b" data-act="' + act + '" data-p="' + (page - 1) + '"' + (page <= 1 ? ' disabled' : '') + ' aria-label="Halaman sebelumnya">' + ico('chevron_left', 'sm') + '</button>' + out + '<button type="button" class="pg-b" data-act="' + act + '" data-p="' + (page + 1) + '"' + (page >= pages ? ' disabled' : '') + ' aria-label="Halaman berikutnya">' + ico('chevron_right', 'sm') + '</button></nav>';
}
const BP = { q: '', j: '', t: '', k: '', w: '', n: 40, sel: new Set(), all: [], wl: [] };
SEL.bk = new Set();
const TIPE_LB = { tunggal: '1 jawaban', ganda: 'Jawaban ganda', bs: 'Benar/Salah' };
const bankKats = list => Array.from(new Set(list.map(x => x.kategori).filter(Boolean))).sort();
const bankPlain = x => {
  let t = String(x.teks || '').replace(/^\s*\|.*$/gm, ' [tabel] ').replace(/^\s*https?:\/\/\S+\s*$/gm, ' ').replace(/\s+/g, ' ').trim() || (x.gambar ? '(soal bergambar)' : '-');
  if (t.length > 160) { t = t.slice(0, 160); const dl = (t.match(/\$/g) || []).length; if (dl % 2) t = t.slice(0, t.lastIndexOf('$')); t = t.replace(/\s+\S*$/, '') + ' …'; }
  return t;
};
function bankFilter(list, F) {
  const q = F.q.trim().toLowerCase();
  return list.filter(x => jjMatch(x, F.j) && (!F.t || x.tipe === F.t) && (!F.k || (F.k === '-' ? !String(x.kategori || '').trim() : String(x.kategori || '').trim() === F.k)) && (!F.u || (F.u === '1' ? !!x.dipakai : !x.dipakai)) && (!F.w || (F.w === '-' ? !x.idWacana : x.idWacana === F.w)) && (!q || (x.teks + ' ' + x.kategori + ' ' + x.sumber).toLowerCase().indexOf(q) > -1));
}
function bankBar(pre, F, list, wl) {
  return '<div class="bp-tools"><div class="search">' + ico('search') + '<input class="inp" id="' + pre + '-q" placeholder="Cari teks soal, kategori, atau asal..." value="' + esc(F.q) + '" autocomplete="off"></div>' +
    '<select class="inp" id="' + pre + '-j" style="width:auto" aria-label="Jenjang">' + jjOpts(F.j, true) + '</select>' +
    '<select class="inp" id="' + pre + '-t" style="width:auto" aria-label="Tipe soal"><option value="">Semua tipe</option>' + Object.keys(TIPE_LB).map(k => '<option value="' + k + '"' + (F.t === k ? ' selected' : '') + '>' + TIPE_LB[k] + '</option>').join('') + '</select>' +
    '<select class="inp" id="' + pre + '-k" style="width:auto" aria-label="Kategori"><option value="">Semua kategori</option>' + bankKats(list).map(k => '<option' + (F.k === k ? ' selected' : '') + '>' + esc(k) + '</option>').join('') + '</select>' +
    (wl && wl.length ? '<select class="inp" id="' + pre + '-w" style="width:auto" aria-label="Wacana"><option value="">Semua wacana</option><option value="-"' + (F.w === '-' ? ' selected' : '') + '>Tanpa wacana</option>' + wl.map(w => '<option value="' + esc(w.id) + '"' + (F.w === w.id ? ' selected' : '') + '>' + esc(w.judul) + '</option>').join('') + '</select>' : '') + '</div>';
}
const JJ_KELAS = ['4 SD', '5 SD', '6 SD', '7 SMP', '8 SMP', '9 SMP', '10 SMA', '11 SMA', '12 SMA', '10 SMK', '11 SMK', '12 SMK'];
const JJ_ALL = ['SD', 'SMP', 'SMA', 'SMK'];
const jjLabel = j => !j ? 'Umum' : /^\d/.test(j) ? 'Kelas ' + j : j;
function jjOpts(sel, any) {
  const o = (v, t) => '<option value="' + v + '"' + (sel === v ? ' selected' : '') + '>' + t + '</option>';
  return (any ? '<option value="">Semua jenjang</option>' : '') + '<optgroup label="Per kelas">' + JJ_KELAS.map(j => o(j, 'Kelas ' + j)).join('') + '</optgroup><optgroup label="Semua jenjang">' + JJ_ALL.map(j => o(j, 'Semua ' + j)).join('') + o('Umum', 'Umum (semua jenjang)') + '</optgroup>';
}
function jjMatch(x, f) {
  if (!f) return true;
  const j = x.jenjang || '';
  if (f === 'Umum') return !j;
  return j === f || (JJ_ALL.indexOf(f) > -1 && j.slice(-f.length - 1) === ' ' + f);
}
function aBank() {
  adminFrame('a-bank', 'Bank Soal');
  if (!cache.bk) adminBody(skel(1, 100) + skel(5, 60));
  if (S.params.open === 'wacana') { KB.tab = 'wacana'; S.params.open = ''; }
  swr('bk', 'bankList', {}, d => { if (S.route === 'a-bank') { const y = $('#bk-tbl') ? window.scrollY : 0, fk = document.activeElement && document.activeElement.id === 'bk-q'; adminBody(bankShell(d.questions)); paintBank(); window.scrollTo(0, y); if (fk && $('#bk-q')) { const i = $('#bk-q'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); } } }).catch(loadErr('retry-bank'));
}
/** Bank Soal: kelompok jenjang > kategori, supaya tetap mudah dicari walau soal sudah ratusan. */
const katKey = x => String(x.kategori || '').trim() || '-';
const katNama = k => k === '-' ? 'Tanpa kategori' : k;
const urutAlami = (a, b) => (a === '-') - (b === '-') || a.localeCompare(b, 'id', { numeric: true, sensitivity: 'base' });
function bankKatList(list) {
  const m = {}; list.filter(x => jjMatch(x, KB.j)).forEach(x => { const k = katKey(x), o = m[k] = m[k] || { k: k, n: 0, bebas: 0 }; o.n++; if (!x.dipakai) o.bebas++; });
  return Object.keys(m).sort(urutAlami).map(k => m[k]);
}
function bankShell(list) {
  if (KB.k && !bankKatList(list).some(o => o.k === KB.k)) KB.k = '';
  const bebas = list.filter(x => !x.dipakai).length, nk = new Set(list.map(katKey).filter(k => k !== '-')).size;
  return pageHead('Bank Soal', '<b>' + list.length + '</b> soal, <b>' + nk + '</b> kategori, <b>' + bebas + '</b> belum dipakai di ujian mana pun.',
    '<button class="btn btn-sec" data-act="imp-open">' + ico('upload_file', 'sm') + 'Impor Excel</button><button class="btn btn-pri" data-act="bk-new">' + ico('add_circle', 'sm') + 'Tambah Soal</button>') +
    '<div class="tabs" style="margin-bottom:14px" role="tablist"><button role="tab" aria-selected="' + (KB.tab !== 'wacana') + '" class="' + (KB.tab !== 'wacana' ? 'on' : '') + '" data-act="bk-tab" data-t="soal">' + ico('quiz', 'sm') + 'Soal <span class="cnt">' + list.length + '</span></button><button role="tab" aria-selected="' + (KB.tab === 'wacana') + '" class="' + (KB.tab === 'wacana' ? 'on' : '') + '" data-act="bk-tab" data-t="wacana">' + ico('menu_book', 'sm') + 'Wacana <span class="cnt">' + bankWl().length + '</span></button></div>' +
    (KB.tab === 'wacana' ? wcPanelHtml() : (list.length ? '<div id="bk-jj"></div><div class="bk-lay"><aside class="glass bk-side" id="bk-side"></aside><div class="glass pad bk-main"><div id="bk-head"></div>' + bankTools() + '<div id="bk-tbl"></div></div></div><div id="bk-bar"></div>'
      : '<div class="glass pad">' + empty('inventory_2', 'Bank Soal masih kosong', 'Klik Tambah Soal untuk membuat soal pertama, atau Impor Excel untuk memasukkan banyak soal sekaligus.') + '</div>')) +
    '<div style="margin-top:16px">' + guide('bank', 'Cara memakai Bank Soal', [
      'Pilih jenjang di atas, lalu <b>kategori</b> di sebelah kiri. Di HP, tekan tombol Kategori.',
      'Klik soal untuk melihat pilihan jawaban, kunci, dan pembahasannya tanpa membuka editor.',
      'Centang beberapa soal untuk <b>memasukkannya ke ujian</b>, memindahkan kategori atau jenjang, atau menghapusnya sekaligus.',
      'Pilih satu kategori untuk memunculkan tombol <b>Ganti nama</b> dan <b>Hapus kategori</b>. Soal yang sudah masuk ke ujian tetap ada di ujian itu.',
      'Punya banyak soal? Klik <b>Impor Excel</b>. Satu bacaan untuk beberapa soal dibuat di tab <b>Wacana</b>.'
    ]) + '</div>';
}
function bankTools() {
  const wl = bankWl(), o = (v, t, s) => '<option value="' + esc(v) + '"' + (s === v ? ' selected' : '') + '>' + esc(t) + '</option>';
  return '<div class="bk-tools"><div class="search">' + ico('search') + '<input class="inp" id="bk-q" placeholder="Cari isi soal, kategori, atau asal..." value="' + esc(KB.q) + '" autocomplete="off"></div>' +
    '<select class="inp" id="bk-t" aria-label="Tipe soal">' + o('', 'Semua tipe', KB.t) + Object.keys(TIPE_LB).map(k => o(k, TIPE_LB[k], KB.t)).join('') + '</select>' +
    '<select class="inp" id="bk-u" aria-label="Pemakaian soal">' + o('', 'Dipakai atau belum', KB.u) + o('0', 'Belum dipakai', KB.u) + o('1', 'Sudah dipakai', KB.u) + '</select>' +
    (wl.length ? '<select class="inp" id="bk-w" aria-label="Wacana">' + o('', 'Semua wacana', KB.w) + o('-', 'Tanpa wacana', KB.w) + wl.map(w => o(w.id, w.judul, KB.w)).join('') + '</select>' : '') +
    '<select class="inp" id="bk-s" aria-label="Urutan">' + o('', 'Urut nomor', KB.s) + o('baru', 'Terbaru dulu', KB.s) + '</select></div>';
}
function bankJjHtml() {
  const all = cache.bk.data.questions, ada = JJ_KELAS.concat(JJ_ALL).filter(j => all.some(x => x.jenjang === j));
  if (all.some(x => !x.jenjang)) ada.push('Umum');
  if (KB.j && ada.indexOf(KB.j) < 0) KB.j = '';
  if (ada.length < 2) return '';
  const b = (v, t, n) => '<button type="button" class="bk-jj' + (KB.j === v ? ' on' : '') + '" data-act="bk-jj" data-v="' + v + '" aria-pressed="' + (KB.j === v) + '">' + t + '<span>' + n + '</span></button>';
  return '<div class="bk-jjs" role="group" aria-label="Jenjang">' + b('', 'Semua jenjang', all.length) + ada.map(j => b(j, j === 'Umum' ? 'Umum' : jjLabel(j), all.filter(x => jjMatch(x, j)).length)).join('') + '</div>';
}
function bankKatHtml() {
  const ks = bankKatList(cache.bk.data.questions), tot = ks.reduce((a, o) => a + o.n, 0);
  const b = (v, t, n, bebas) => '<button type="button" class="bk-kat' + (KB.k === v ? ' on' : '') + '" data-act="bk-kat" data-v="' + esc(v) + '" data-cari="' + esc(t.toLowerCase()) + '">' + ico(v === '' ? 'apps' : (v === '-' ? 'folder_off' : 'folder'), 'sm') + '<span class="nm">' + esc(t) + (bebas ? '<small>' + bebas + ' belum dipakai</small>' : '') + '</span><span class="n">' + n + '</span></button>';
  return (ks.length > 8 ? '<div class="search bk-kcari">' + ico('search', 'sm') + '<input class="inp" data-keep="1" id="bk-kq" placeholder="Cari kategori..." autocomplete="off"></div>' : '') +
    '<div class="bk-kats">' + b('', 'Semua kategori', tot, 0) + ks.map(o => b(o.k, katNama(o.k), o.n, o.bebas)).join('') + '</div>';
}
const bankAktif = () => !!(KB.q || KB.t || KB.u || KB.w);
function bankCard(x) {
  const on = SEL.bk.has(x.id), buka = KB.buka === x.id, w = wcFind(bankWl(), x.idWacana);
  return '<article class="bk-q' + (on ? ' sel' : '') + (buka ? ' open' : '') + '" data-id="' + esc(x.id) + '"><label class="bk-ck">' + chk('bk', x.id, on) + '</label>' +
    '<div class="bk-b"><div class="bk-t" data-act="bk-lihat" data-id="' + esc(x.id) + '" role="button" tabindex="0" aria-expanded="' + buka + '"><span class="bk-no">' + x.urutan + '</span><div class="bk-tx">' + (buka ? '<b class="sm">Isi lengkap soal</b>' : (x.gambar ? ico('image', 'sm') + ' ' : '') + fmt(bankPlain(x))) + '</div>' + ico('expand_more', 'bk-ar') + '</div>' + '<span class="bk-act"><button class="icon-btn" data-act="goto" data-to="a-bq" data-id="' + esc(x.id) + '" aria-label="Ubah soal ' + x.urutan + '" title="Ubah">' + ico('edit') + '</button><button class="icon-btn danger" data-act="bk-del" data-id="' + esc(x.id) + '" aria-label="Hapus soal ' + x.urutan + '" title="Hapus">' + ico('delete') + '</button></span>' +
    (buka ? '<div class="bk-isi sm">' + impIsi(Object.assign({}, x, { st: x.tipe === 'bs' ? bsParse(x) : [], wc: null })) + '</div>' : '') +
    '<div class="bk-m">' + chip(TIPE_LB[x.tipe] || x.tipe, 'gray') + (KB.j && KB.j === x.jenjang ? '' : chip(jjLabel(x.jenjang), 'blue')) + (KB.k ? '' : '<button type="button" class="chip chip-purple bk-kc" data-act="bk-kat" data-v="' + esc(katKey(x)) + '" title="Tampilkan kategori ini">' + esc(katNama(katKey(x))) + '</button>') + (w ? wcChip(bankWl(), w.id) : '') +
    (x.dipakai ? '<span title="' + esc(x.paket.join(', ')) + '">' + chip(x.dipakai === 1 ? 'Dipakai: ' + x.paket[0] : 'Dipakai di ' + x.dipakai + ' ujian', 'green') + '</span>' : chip('Belum dipakai', 'amber')) +
    '</div></div></article>';
}
function paintBank() {
  const t = $('#bk-tbl'); if (!t || !cache.bk) return;
  const all = cache.bk.data.questions;
  Array.from(SEL.bk).forEach(id => { if (!all.some(x => x.id === id)) SEL.bk.delete(id); });
  $('#bk-jj').innerHTML = bankJjHtml();
  if (KB.k && !bankKatList(all).some(o => o.k === KB.k)) KB.k = '';
  const side = $('#bk-side'), sc = $('.bk-kats', side), y = sc ? sc.scrollTop : 0, kq = val('bk-kq');
  side.innerHTML = '<h3 class="bk-sh">' + ico('folder_open', 'sm') + 'Kategori</h3>' + bankKatHtml();
  if (kq && $('#bk-kq', side)) { $('#bk-kq', side).value = kq; bankKatCari($('#bk-kq', side)); }
  if ($('.bk-kats', side)) $('.bk-kats', side).scrollTop = y;
  const pg = bankPage(), list = pg.list, shown = pg.shown;
  $('#bk-head').innerHTML = '<div class="bk-h"><div class="bk-ht"><h2>' + esc(KB.k ? katNama(KB.k) : 'Semua soal') + '</h2><span class="sm muted">' + list.length + ' soal' + (KB.j ? ', ' + esc(KB.j === 'Umum' ? 'Umum' : jjLabel(KB.j)) : '') + '</span></div><div class="row gap-s"><button type="button" class="btn btn-sec s bk-kbtn" data-act="bk-katm">' + ico('folder_open', 'sm') + 'Kategori</button>' + (KB.k && KB.k !== '-' ? '<button type="button" class="btn btn-ghost s" data-act="bk-nama">' + ico('edit', 'sm') + 'Ganti nama</button>' : '') + (KB.k ? '<button type="button" class="btn btn-ghost s danger-t" data-act="bk-kdel" aria-label="Hapus kategori">' + ico('delete', 'sm') + '<span>Hapus<span class="bk-kl"> kategori</span></span></button>' : '') + '</div></div>';
  t.innerHTML = list.length ? '<div class="bk-info"><label class="row gap-s sm"><input type="checkbox" class="chk" data-act="sel-all" data-g="bk"' + (shown.every(x => SEL.bk.has(x.id)) ? ' checked' : '') + '> Pilih halaman ini</label>' + (list.length > shown.length ? '<button type="button" class="bk-link" data-act="bk-sel-all">Pilih semua ' + list.length + ' soal</button>' : '') + (bankAktif() ? '<button type="button" class="bk-link" data-act="bk-reset">Hapus filter</button>' : '') + '<label class="row gap-s xs muted bk-pp">Tampil <select class="inp" id="bk-pp" aria-label="Soal per halaman">' + [10, 15, 20, 30].map(n => '<option value="' + n + '"' + (n === KB.pp ? ' selected' : '') + '>' + n + '</option>').join('') + '</select></label></div>' +
    '<div class="bk-list">' + shown.map(bankCard).join('') + '</div><div class="pager-wrap"><span class="xs muted">' + (pg.st + 1) + '&ndash;' + (pg.st + shown.length) + ' dari ' + list.length + '</span>' + pagerHtml(KB.page, pg.pages, 'bk-page') + '</div>'
    : empty('search_off', 'Soal tidak ditemukan', 'Tidak ada soal yang cocok dengan pencarian atau filter ini.', '<button class="btn btn-sec s" style="margin-top:10px" data-act="bk-reset">Hapus filter</button>');
  const n = SEL.bk.size, bar = $('#bk-bar');
  bar.innerHTML = n ? '<div class="bk-bar" role="toolbar" aria-label="Aksi soal terpilih"><div class="row gap-s"><button class="icon-btn" data-act="bk-batal" aria-label="Batalkan pilihan" title="Batalkan pilihan">' + ico('close') + '</button><b>' + n + ' soal dipilih</b></div><div class="row gap-s bk-bb"><button class="btn btn-pri s" data-act="bk-keujian">' + ico('playlist_add', 'sm') + 'Masukkan ke ujian</button><button class="btn btn-sec s" data-act="bk-pindah">' + ico('drive_file_move', 'sm') + 'Pindahkan</button><button class="btn btn-sec s danger-t" data-act="bk-del-sel">' + ico('delete', 'sm') + 'Hapus</button></div></div>' : '';
  math(t);
}
function bankKatCari(el) {
  const q = el.value.trim().toLowerCase(); $$('.bk-kat', el.closest('#bk-side,.m-body')).forEach(b => b.classList.toggle('hide', !!q && !!b.dataset.v && b.dataset.cari.indexOf(q) < 0));
}
const katDatalist = id => '<datalist id="' + id + '">' + bankKats(cache.bk.data.questions).sort(urutAlami).map(k => '<option value="' + esc(k) + '">').join('') + '</datalist>';
async function bankAtur(payload, pesan) {
  await api('bankAtur', payload).catch(e => { throw new Error(/Aksi tidak dikenal/i.test(e.message) ? 'Kode.gs di server belum versi terbaru. Perbarui lalu Deploy > New version.' : e.message); });
  const d = await api('bankList', {}); cache.bk = { data: d, t: Date.now() }; closeModal(); toast(pesan, 'success');
  if (S.route === 'a-bank') { adminBody(bankShell(d.questions)); paintBank(); }
}
/** Hapus satu kategori. Mengikuti jenjang yang dipilih di atas, tetapi tidak mengikuti pencarian atau filter lain. */
const KD = { all: [], bebas: [] };
const kdPilih = () => { const r = $('input[name="kd-m"]:checked'); return r && r.value === 'bebas' ? KD.bebas : KD.all; };
/** Wacana yang tidak dipakai soal mana pun lagi setelah soal terpilih dihapus. */
function kdWacana(l) {
  const id = new Set(l.map(x => x.id)), w = new Set(l.map(x => x.idWacana).filter(Boolean));
  cache.bk.data.questions.forEach(x => { if (!id.has(x.id)) w.delete(x.idWacana); });
  return bankWl().filter(x => w.has(x.id) && !num(x.ujian)).length;
}
function kdSync() {
  const l = kdPilih(), n = kdWacana(l), w = $('#kd-ww'), b = $('#kd-ok'); if (!b) return;
  w.classList.toggle('hide', !n); $('#kd-wn').textContent = n; b.textContent = 'Hapus ' + l.length + ' soal';
}
function katHapus() {
  const semua = cache.bk.data.questions.filter(x => katKey(x) === KB.k); KD.all = semua.filter(x => jjMatch(x, KB.j)); KD.bebas = KD.all.filter(x => !x.dipakai);
  const n = KD.all.length, pakai = n - KD.bebas.length, lain = semua.length - n, jj = KB.j ? (KB.j === 'Umum' ? 'jenjang Umum' : jjLabel(KB.j)) : ''; if (!n) return;
  const r = (v, on, t, k) => '<label class="kd-o"><input type="radio" name="kd-m" value="' + v + '"' + (on ? ' checked' : '') + '><span><b>' + t + '</b><small>' + k + '</small></span></label>';
  openModal({ title: KB.k === '-' ? 'Hapus soal tanpa kategori?' : 'Hapus kategori "' + KB.k + '"?', noFocus: true,
    body: (lain ? '<p class="sm" style="margin-bottom:12px">Hanya soal <b>' + esc(jj) + '</b>. ' + lain + ' soal di jenjang lain tidak ikut terhapus.</p>' : '') +
      (pakai && KD.bebas.length ? r('all', true, 'Semua ' + n + ' soal', pakai + ' di antaranya sudah dipakai di ujian') + r('bebas', false, 'Hanya ' + KD.bebas.length + ' soal yang belum dipakai', 'Soal yang sudah dipakai di ujian tetap ada di Bank Soal')
        : '<p><b>' + n + ' soal</b> akan dihapus dari Bank Soal' + (bankAktif() ? ', termasuk yang tidak tampil karena filter' : '') + '.</p>') +
      '<label class="kd-o" id="kd-ww"><input type="checkbox" class="chk" id="kd-w"><span><b>Hapus juga <span id="kd-wn"></span> wacana</b><small>Bacaan yang tidak dipakai soal lain setelah ini</small></span></label>' +
      '<p class="sm muted" style="margin-top:14px">' + (pakai ? 'Ujian yang memakai soal ini tetap utuh karena menyimpan salinannya sendiri. ' : '') + 'Soal yang dihapus tidak bisa dikembalikan.</p>',
    foot: '<button class="btn btn-ghost" data-act="modal-close">Batal</button><button class="btn btn-danger" id="kd-ok" data-act="bk-kdel-ok"></button>', onOpen: kdSync });
}
const BANK_ACT = {
  'bk-kdel': () => katHapus(),
  'bk-kdel-ok': el => run(el, async () => {
    const ids = kdPilih().map(x => x.id), w = $('#kd-w'), wac = !!(w && w.checked && !w.closest('.hide')); let a = 0, b = 0;
    try { for (let i = 0; i < ids.length; i += 1000) { const d = await api('bankDelete', { ids: ids.slice(i, i + 1000), wacana: wac }); a += num(d.deleted); b += num(d.wacana); if (wac && d.wacana === undefined) toast('Wacana belum ikut terhapus karena Kode.gs di server belum versi 2.14.0.', 'warn'); } }
    finally { bust('bk'); bust('ql:'); bust('pub'); }
    SEL.bk.clear(); KB.page = 1; closeModal(); toast(a + ' soal' + (b ? ' dan ' + b + ' wacana' : '') + ' dihapus dari Bank Soal.', 'success');
    const d = await api('bankList', {}); cache.bk = { data: d, t: Date.now() }; if (S.route === 'a-bank') { adminBody(bankShell(d.questions)); paintBank(); }
  }),
  'bk-new': () => go('a-bq', { id: '', kat: KB.k === '-' ? '' : KB.k, jen: KB.j }),
  'bk-jj': el => { KB.j = el.dataset.v; KB.page = 1; paintBank(); },
  'bk-kat': el => { KB.k = el.dataset.v; KB.page = 1; KB.buka = ''; if ($('#modal.open')) closeModal(); paintBank(); const h = $('#bk-head'); if (h && h.getBoundingClientRect().top < 0) h.scrollIntoView({ block: 'start' }); },
  'bk-katm': () => openModal({ title: 'Pilih kategori', noFocus: true, body: bankKatHtml() }),
  'bk-lihat': (el, ev) => { if (ev && ev.target.closest('a')) return; KB.buka = KB.buka === el.dataset.id ? '' : el.dataset.id; paintBank(); },
  'bk-reset': () => { Object.assign(KB, { q: '', t: '', u: '', w: '', page: 1 }); adminBody(bankShell(cache.bk.data.questions)); paintBank(); },
  'bk-batal': () => { SEL.bk.clear(); paintBank(); },
  'bk-nama': () => openModal({ title: 'Ganti nama kategori', body: '<label class="lbl" for="bn-n">Nama baru untuk "' + esc(KB.k) + '"</label><input class="inp" id="bn-n" maxlength="60" list="bn-dl" value="' + esc(KB.k) + '" data-enter="bk-nama-ok">' + katDatalist('bn-dl') + '<p class="xs muted" style="margin-top:8px">Berlaku untuk semua soal di kategori ini, di semua jenjang. Bila namanya sama dengan kategori lain, keduanya digabung.</p>', foot: '<button class="btn btn-ghost" data-act="modal-close">Batal</button><button class="btn btn-pri" data-act="bk-nama-ok">Simpan</button>' }),
  'bk-nama-ok': el => run(el, async () => {
    const b = val('bn-n').trim().replace(/\s+/g, ' '), a = KB.k; if (!need('bn-n')) { toast('Isi nama kategori.', 'error'); return; }
    if (a === b) { closeModal(); return; }
    KB.k = b; try { await bankAtur({ dari: a, kategori: b }, 'Kategori diganti menjadi "' + b + '".'); } catch (e) { KB.k = a; throw e; }
  }),
  'bk-pindah': () => openModal({ title: 'Pindahkan ' + SEL.bk.size + ' soal', body: '<div class="field"><label class="lbl" for="bp2-k">Kategori</label><input class="inp" id="bp2-k" maxlength="60" list="bp2-dl" placeholder="Kosongkan bila tidak diubah">' + katDatalist('bp2-dl') + '<p class="xs muted" style="margin-top:6px">Pilih yang sudah ada atau ketik nama baru.</p></div><div class="field" style="margin-top:14px"><label class="lbl" for="bp2-j">Jenjang</label><select class="inp" id="bp2-j"><option value="*">Tidak diubah</option>' + jjOpts('*', false) + '</select></div>', foot: '<button class="btn btn-ghost" data-act="modal-close">Batal</button><button class="btn btn-pri" data-act="bk-pindah-ok">Pindahkan</button>' }),
  'bk-pindah-ok': el => run(el, async () => {
    const k = val('bp2-k').trim().replace(/\s+/g, ' '), j = val('bp2-j'), p = { ids: Array.from(SEL.bk) }; if (!k && j === '*') { toast('Pilih kategori atau jenjang tujuan.', 'error'); return; }
    if (k) p.kategori = k; if (j !== '*') p.jenjang = j === 'Umum' ? '' : j;
    await bankAtur(p, p.ids.length + ' soal dipindahkan.'); SEL.bk.clear(); if (S.route === 'a-bank') paintBank();
  }),
  'bk-keujian': el => run(el, async () => {
    const d = await api('examList', {}); cache.xlist = { data: d, t: Date.now() };
    if (!d.length) { toast('Belum ada ujian. Buat dulu di menu Ujian & Soal.', 'warn'); return; }
    openModal({ title: 'Masukkan ' + SEL.bk.size + ' soal ke ujian', body: '<label class="lbl" for="bu-x">Pilih ujian</label><select class="inp" id="bu-x">' + ujianOpts(d, '', e => '(' + num(e.jumlahSoal) + ' soal)') + '</select><p class="xs muted" style="margin-top:8px">Soal ditambahkan di urutan akhir. Soal yang sudah ada di ujian itu dilewati.</p>', foot: '<button class="btn btn-ghost" data-act="modal-close">Batal</button><button class="btn btn-pri" data-act="bk-keujian-ok">Masukkan</button>' });
  }),
  'bk-keujian-ok': el => run(el, async () => {
    const urut = cache.bk.data.questions.filter(x => SEL.bk.has(x.id)).map(x => x.id), id = val('bu-x'); let a = 0, s = 0;
    for (let i = 0; i < urut.length; i += 500) { const d = await api('bankPick', { idUjian: id, ids: urut.slice(i, i + 500) }); a += d.added; s += d.skipped; }
    bust('ql:'); bust('xlist'); bust('pub'); SEL.bk.clear();
    const d = await api('bankList', {}); cache.bk = { data: d, t: Date.now() }; closeModal(); if (S.route === 'a-bank') paintBank();
    toast(a + ' soal dimasukkan ke ujian.' + (s ? ' ' + s + ' dilewati karena sudah ada.' : ''), 'success');
  })
};
function aBankQ() {
  adminFrame('a-bank', 'Editor Bank Soal');
  if (!cache.bk) adminBody(skel(1, 60) + skel(1, 400));
  const rid0 = S.rid; let drawn = false;
  swr('bk', 'bankList', {}, d => {
    if (S.route !== 'a-bq') return;
    if (drawn && S.rid === rid0) return; /* data susulan dari server tidak boleh menimpa soal yang sedang diketik */
    drawn = true;
    const first = QE.pk !== S.params; QE.pk = S.params;
    QE.bank = true; QE.exam = { id: '__bank', judul: 'Bank Soal' }; QE.qs = d.questions; QE.wl = d.wacana || [];
    let wcAct = '';
    if (first) {
      QE.cur = S.params.id ? Math.max(0, QE.qs.findIndex(q => q.id === S.params.id)) : -1; QE.dirty = false; QE.navK = QE.cur >= 0 ? katKey(QE.qs[QE.cur]) : (S.params.kat || '');
      QE.stickyWid = S.params.wc || ''; QE.wcFromList = !!S.params.wc; wcAct = S.params.wcEdit ? 'edit' : (S.params.wcNew ? 'new' : '');
    }
    if (QE.cur >= QE.qs.length) QE.cur = QE.qs.length - 1;
    adminBody(qeShell()); loadQForm();
    if (wcAct === 'new') ACT['wc-new']();
    else if (wcAct === 'edit') { if (!QE.wid && S.params.wc) { QE.wid = S.params.wc; } if (wcFind(QE.wl, QE.wid)) ACT['wc-edit'](); }
  }).catch(loadErr('retry-bq'));
}
/* ambil soal dari bank ke ujian */
async function bankPickOpen() {
  const d = await api('bankList', {}); cache.bk = { data: d };
  Object.assign(BP, { q: '', j: '', t: '', k: '', w: '', n: 40, all: d.questions, wl: d.wacana || [] }); BP.sel.clear();
  openModal({ wide: true, noFocus: true, title: 'Ambil soal dari Bank Soal', body: '<div id="bp-bar">' + bankBar('bp', BP, BP.all, BP.wl) + '</div>' + (BP.wl.length ? '<p class="xs muted" style="margin:-4px 0 10px">' + ico('menu_book', 'sm') + ' Soal yang memakai wacana yang sama otomatis diletakkan berurutan di ujian. Pilih wacana di filter, lalu centang "Pilih semua" untuk mengambil satu kelompok sekaligus.</p>' : '') + '<div id="bp-list"></div>', foot: bankPickFoot() });
  paintPick();
}
const bpHave = () => new Set(QE.qs.map(q => q.idBank).filter(Boolean));
function bankPickFoot() { const n = BP.sel.size; return '<button class="btn btn-ghost" data-act="modal-close">Batal</button><button class="btn btn-pri" data-act="bp-add"' + (n ? '' : ' disabled') + '>' + ico('add', 'sm') + 'Tambahkan' + (n ? ' ' + n + ' soal' : '') + ' ke ujian</button>'; }
function paintPick() {
  const box = $('#bp-list'); if (!box) return;
  const have = bpHave(), list = bankFilter(BP.all, BP), shown = list.slice(0, BP.n), free = list.filter(x => !have.has(x.id));
  box.innerHTML = list.length ? '<div class="row between wrapf gap" style="margin-bottom:8px"><label class="row gap-s sm" style="cursor:pointer"><input type="checkbox" class="chk" data-act="bp-all"' + (free.length && free.every(x => BP.sel.has(x.id)) ? ' checked' : '') + '> Pilih semua hasil filter (' + free.length + ')</label><span class="xs muted">' + list.length + ' soal</span></div>' +
    shown.map(x => { const dup = have.has(x.id); return '<label class="row gap-s" style="padding:10px 4px;border-bottom:1px solid var(--line);align-items:flex-start;' + (dup ? 'opacity:.55' : 'cursor:pointer') + '"><input type="checkbox" class="chk" data-act="bp-sel" data-id="' + esc(x.id) + '"' + (BP.sel.has(x.id) ? ' checked' : '') + (dup ? ' disabled' : '') + '><span style="flex:1;min-width:0"><span class="sm" style="display:block">' + (x.gambar ? ico('image', 'sm') + ' ' : '') + fmt(bankPlain(x)) + '</span><span class="row gap-s wrapf" style="margin-top:4px">' + chip(TIPE_LB[x.tipe] || x.tipe, 'gray') + (x.jenjang ? chip(jjLabel(x.jenjang), 'blue') : '') + (x.kategori ? chip(x.kategori, 'gray') : '') + (x.idWacana ? wcChip(BP.wl, x.idWacana) : '') + (dup ? chip('Sudah ada di ujian ini', 'amber') : '') + '</span></span></label>'; }).join('') +
    (list.length > shown.length ? '<div style="text-align:center;margin-top:12px"><button class="btn btn-sec s" data-act="bp-more">Tampilkan lebih banyak (' + (list.length - shown.length) + ' lagi)</button></div>' : '') : empty('inventory_2', BP.all.length ? 'Soal tidak ditemukan' : 'Bank Soal masih kosong', BP.all.length ? 'Ubah kata kunci atau filter.' : 'Buat soal terlebih dulu di menu Bank Soal.');
  math(box); const f = $('#modal .m-foot'); if (f) f.innerHTML = bankPickFoot();
}
async function bankPickAdd() {
  const ids = Array.from(BP.sel); if (!ids.length) return;
  const d = await api('bankPick', { idUjian: QE.exam.id, ids: ids });
  bust('ql:' + QE.exam.id); bust('xlist'); bust('pub'); bust('bk');
  const fresh = await api('questionList', { idUjian: QE.exam.id }); cache['ql:' + QE.exam.id] = { data: fresh };
  const before = QE.qs.length; QE.qs = fresh.questions; QE.wl = fresh.wacana || QE.wl; QE.cur = Math.min(before, QE.qs.length - 1); QE.dirty = false;
  closeModal(); adminBody(examQShell());
  toast(d.added + ' soal ditambahkan dari Bank Soal.' + (d.skipped ? ' ' + d.skipped + ' dilewati karena sudah ada.' : ''), 'success');
}
async function bankDelete(payload, msg, label) {
  if (!(await confirmBox(msg, label, true, 'Hapus dari Bank Soal?'))) return;
  const d = await api('bankDelete', payload); SEL.bk.clear(); bust('bk'); bust('ql:'); bust('pub');
  toast(d.deleted + ' soal dihapus dari Bank Soal.', 'success'); aBank();
}

/* =====================================================================
   PANDUAN SINGKAT, WACANA BERSAMA, PRATINJAU UJIAN (ADMIN)
   ===================================================================== */
/** Kotak panduan yang bisa dilipat. Status buka/tutup diingat per perangkat. */
function guide(key, title, steps) {
  const v = ls.get('pf_gd_' + key), open = v ? v !== '0' : window.innerWidth > 700;
  return '<details class="guide glass" data-gd="' + key + '"' + (open ? ' open' : '') + '><summary>' + ico('help', 'gd-i') + '<b>' + esc(title) + '</b><span class="xs muted gd-h">' + (open ? 'Klik untuk menyembunyikan' : 'Klik untuk membuka panduan') + '</span>' + ico('expand_more', 'gd-c') + '</summary><ol class="gd-steps">' + steps.map(x => '<li>' + x + '</li>').join('') + '</ol></details>';
}
document.addEventListener('toggle', ev => {
  const d = ev.target; if (!d || !d.dataset || !d.dataset.gd) return;
  ls.set('pf_gd_' + d.dataset.gd, d.open ? '1' : '0');
  const h = $('.gd-h', d); if (h) h.textContent = d.open ? 'Klik untuk menyembunyikan' : 'Klik untuk membuka panduan';
}, true);
const fh = t => '<p class="xs muted" style="margin-top:6px">' + t + '</p>';

/* ---------- wacana: data bersama ---------- */
const wcFind = (list, id) => (list || []).find(w => w.id === id) || null;
/** Cuplikan wacana satu baris: tabel, gambar, dan rumus blok diringkas; rumus sebaris tetap utuh (dirender lewat fmt). */
const wcPlain = t => {
  let x = String(t || '').replace(/^\s*\|.*$/gm, '\u0001').replace(/(\u0001\s*)+/g, ' [tabel] ').replace(/^\s*(https?:\/\/\S+|\[\[img:\w+\]\])\s*$/gm, ' [gambar] ').replace(/\$\$[\s\S]*?\$\$/g, ' [rumus] ').replace(/\s+/g, ' ').trim();
  if (x.length > 140) { x = x.slice(0, 140); if ((x.match(/\$/g) || []).length % 2) x = x.slice(0, x.lastIndexOf('$')); x = x.replace(/\s+\S*$/, '') + ' …'; }
  return x;
};
const wcChip = (list, id) => { const w = wcFind(list, id); return w ? '<span class="chip chip-teal wc-chip" title="Soal ini memakai wacana bersama">' + ico('menu_book', 'sm') + esc(w.judul) + '</span>' : ''; };
function wcSuggest(list) {
  const used = new Set((list || []).map(w => String(w.judul || '').trim().toLowerCase()));
  for (let i = 0; i < 300; i++) { const n = 'Wacana ' + (i < 26 ? String.fromCharCode(65 + i) : i + 1); if (!used.has(n.toLowerCase())) return n; }
  return 'Wacana baru';
}
const bankWl = () => (cache.bk && cache.bk.data && cache.bk.data.wacana) || [];
const wcUse = w => w ? (w.bank + ' soal di Bank Soal' + (w.ujian ? ', ' + w.ujian + ' soal di ujian' : '')) : '';

/* ---------- wacana di editor Bank Soal ---------- */
function syncWed() { if (!QE.wed) return; const n = $('#qe-wc-nama'), i = $('#qe-wc-isi'); if (n) QE.wed.judul = n.value; if (i) QE.wed.isi = i.value; }
function wcText() { if (QE.wed) return QE.wed.isi; const w = wcFind(QE.wl, QE.wid); return w ? w.isi : ''; }
function paintWc() {
  const box = $('#qe-wcbox'); if (!box) return;
  const wl = QE.wl || [], w = wcFind(wl, QE.wid), ed = QE.wed, cur = qCur();
  const others = QE.wid ? QE.qs.filter(q => q.idWacana === QE.wid && !(cur && q.id === cur.id)).length : 0;
  let h = '<div class="row between wrapf gap" style="margin-bottom:6px"><h3 class="row gap-s" style="font-size:17px">' + ico('menu_book') + 'Wacana / bacaan (opsional)</h3>' + (wl.length ? '<button type="button" class="btn btn-ghost s" data-act="goto" data-to="a-bank" data-open="wacana">' + ico('list', 'sm') + 'Daftar wacana</button>' : '') + '</div>' +
    '<p class="sm muted" style="margin-bottom:12px">Satu wacana bisa dipakai beberapa soal, misalnya <b>Wacana A untuk soal 1 s.d. 5</b> dan <b>Wacana B untuk soal 20 s.d. 23</b>. Buat wacananya sekali, lalu pilih wacana yang sama di setiap soalnya. Siswa melihat wacana di kiri dan soal di kanan. Kosongkan bila soal tidak memerlukan bacaan.</p>';
  if (!ed) {
    h += '<div class="row gap-s wrapf"><select class="inp" id="qe-wc" style="flex:1 1 240px;width:auto" aria-label="Pilih wacana untuk soal ini"><option value="">Tanpa wacana</option>' + wl.map(x => '<option value="' + esc(x.id) + '"' + (x.id === QE.wid ? ' selected' : '') + '>' + esc(x.judul) + ' (dipakai ' + x.bank + ' soal)</option>').join('') + '</select><button type="button" class="btn btn-sec" data-act="wc-new">' + ico('add', 'sm') + 'Buat wacana baru</button></div>';
    if (QE.autoWc && w) h += '<p class="xs" style="margin-top:8px;color:var(--t-tx)">' + ico('auto_awesome', 'sm') + ' ' + esc(w.judul) + ' dipilih otomatis, sama dengan soal sebelumnya. Ganti bila soal ini memakai wacana lain.</p>';
    if (w) h += '<div class="wc-view"><div class="row between wrapf gap-s" style="margin-bottom:6px"><span class="xs muted">' + (others ? 'Wacana ini juga dipakai ' + others + ' soal lain di Bank Soal' : 'Baru dipakai soal ini') + '</span><button type="button" class="btn btn-ghost s" data-act="wc-edit">' + ico('edit', 'sm') + 'Ubah isi wacana</button></div><div class="wc-body">' + fmt(w.isi) + '</div></div>';
    else if (QE.wid) h += '<p class="sm" style="margin-top:8px;color:var(--r-tx)">Wacana yang tertaut sudah dihapus. Pilih wacana lain atau Tanpa wacana.</p>';
  } else {
    const ow = ed.id ? wcFind(wl, ed.id) : null, nUse = ow ? ow.bank + ow.ujian : 0;
    h += '<div class="wc-ed"><div class="row between wrapf gap-s" style="margin-bottom:10px"><b>' + (ed.id ? 'Ubah wacana' : 'Wacana baru') + '</b>' + (nUse ? chip('Dipakai ' + wcUse(ow), 'amber') : '') + '</div>' +
      '<div class="field"><label class="lbl" for="qe-wc-nama">Nama wacana (hanya terlihat admin)</label><input class="inp" id="qe-wc-nama" maxlength="80" value="' + esc(ed.judul) + '" placeholder="Contoh: Wacana A - Tabel penjualan"></div>' +
      '<div class="row between wrapf gap-s" style="margin-bottom:6px"><label class="lbl" for="qe-wc-isi" style="margin:0">Isi wacana</label><div class="row gap-s"><button type="button" class="tbl-btn" data-act="tbl-open" data-target="qe-wc-isi">' + ico('table_chart', 'sm') + 'Tabel</button><button class="btn btn-sec s" type="button" data-act="upload" data-target="qe-wc-isi" data-kind="soal" data-mode="append">' + ico('upload', 'sm') + 'Sisipkan gambar</button></div></div>' +
      '<textarea class="inp qe-f" id="qe-wc-isi" rows="8" maxlength="20000" placeholder="Tempel teks bacaan di sini. Boleh memakai rumus LaTeX ($...$), URL gambar (satu baris), atau tabel.">' + esc(ed.isi) + '</textarea>' +
      (nUse > 1 ? '<p class="xs" style="color:var(--a-tx);margin-top:6px">' + ico('info', 'sm') + ' Perubahan isi berlaku untuk semua soal yang memakai wacana ini, termasuk soal yang sudah ada di ujian.</p>' : '<p class="xs muted" style="margin-top:6px">Wacana ikut tersimpan otomatis saat Anda menekan Simpan soal.</p>') +
      '<div class="row gap-s wrapf" style="justify-content:flex-end;margin-top:10px"><button type="button" class="btn btn-ghost" data-act="wc-cancel">Batal</button><button type="button" class="btn btn-pri" data-act="wc-save">' + ico('save', 'sm') + 'Simpan wacana</button></div></div>';
  }
  box.innerHTML = h; math(box);
}
async function wcSaveInline(quiet) {
  syncWed(); const ed = QE.wed; if (!ed) return QE.wid;
  if (!String(ed.isi || '').trim()) { mark('qe-wc-isi', true); throw new Error('Isi wacana masih kosong. Tulis bacaannya atau klik Batal.'); }
  const o = await flushImages({ isi: ed.isi });
  const d = await api('wacanaSave', { id: ed.id || undefined, judul: String(ed.judul || '').trim(), isi: o.isi });
  QE.wl = d.list; if (cache.bk && cache.bk.data) cache.bk.data.wacana = d.list;
  QE.wid = d.id; QE.wed = null; QE.autoWc = false; paintWc(); paintPreview();
  const cur = qCur();
  if (!quiet) toast('Wacana "' + d.judul + '" disimpan.' + (!cur || cur.idWacana !== d.id ? ' Klik Simpan soal agar soal ini memakainya.' : ''), 'success');
  return d.id;
}

/* ---------- daftar wacana (tab di Bank Soal) ---------- */
function wcPanelHtml() {
  const wl = bankWl(), qs = (cache.bk && cache.bk.data.questions) || [];
  return '<div class="glass pad"><div class="row between wrapf gap" style="margin-bottom:12px"><p class="sm muted" style="max-width:660px">Wacana adalah bacaan, tabel, atau gambar yang dipakai bersama oleh beberapa soal. Di layar ujian, wacana tampil di kiri dengan keterangan <b>"Wacana untuk soal nomor 1 s.d. 5"</b>, dan soal-soalnya selalu berurutan.</p><button class="btn btn-pri" data-act="wc-add">' + ico('add_circle', 'sm') + 'Buat Wacana</button></div>' +
    (wl.length ? '<div class="wc-cards">' + wl.map(w => {
      const first = qs.find(q => q.idWacana === w.id);
      return '<div class="wc-card"><div class="wc-card-h"><span class="tile teal">' + ico('menu_book', 'sm') + '</span><div style="flex:1;min-width:0"><b>' + esc(w.judul) + '</b><div class="row gap-s wrapf" style="margin-top:4px">' + (w.bank ? chip(w.bank + ' soal di bank', 'teal') : chip('Belum ada soal', 'gray')) + (w.ujian ? chip(w.ujian + ' soal di ujian', 'blue') : '') + '</div></div></div>' +
        '<div class="wc-card-b sm">' + fmt(wcPlain(w.isi)) + '</div>' +
        '<div class="wc-card-f"><button class="btn btn-pri s" data-act="wc-addq" data-id="' + esc(w.id) + '" title="Tulis soal baru yang memakai wacana ini">' + ico('add', 'sm') + 'Tambah soal</button>' + (w.bank ? '<button class="btn btn-sec s" data-act="wc-show" data-id="' + esc(w.id) + '" title="Tampilkan soal-soal yang memakai wacana ini">' + ico('filter_list', 'sm') + 'Lihat soal</button>' : '') + '<button class="btn btn-ghost s" data-act="wc-open" data-id="' + esc(w.id) + '" data-q="' + esc(first ? first.id : '') + '" title="Ubah nama atau isi wacana">' + ico('edit', 'sm') + 'Ubah</button><button class="btn btn-ghost s danger-t" data-act="wc-del" data-id="' + esc(w.id) + '" title="Hapus wacana">' + ico('delete', 'sm') + 'Hapus</button></div></div>';
    }).join('') + '</div>' : empty('menu_book', 'Belum ada wacana', 'Klik Buat Wacana untuk membuat bacaan pertama, lalu tulis soal-soal yang memakainya.')) + '</div>';
}
async function wcDelete(id) {
  const w = wcFind(bankWl(), id); if (!w) return;
  const n = w.bank + w.ujian;
  const msg = 'Hapus <b>' + esc(w.judul) + '</b>?' + (n
    ? '<br><br>Semua soal yang memakai wacana ini <b>ikut terhapus permanen</b>: ' + esc(wcUse(w)) + '. Nomor soal di ujian yang terkena akan diurutkan ulang.<br><br>Bila soalnya masih ingin dipakai, batalkan lalu ganti dulu wacananya di editor soal.'
    : ' Wacana ini belum dipakai soal mana pun.');
  if (!(await confirmBox(msg, n ? 'Hapus wacana & ' + n + ' soal' : 'Hapus wacana', true, 'Hapus wacana?'))) return;
  const d = await api('wacanaDelete', { id: id });
  bust('bk'); bust('ql:'); bust('pub'); bust('xlist');
  const k = (d.bank || 0) + (d.ujian || 0);
  toast('Wacana dihapus' + (k ? ' beserta ' + (d.bank ? d.bank + ' soal di Bank Soal' : '') + (d.bank && d.ujian ? ' dan ' : '') + (d.ujian ? d.ujian + ' soal di ' + d.exams + ' ujian' : '') : '') + '.', 'success'); aBank();
}

/* ---------- soal ujian: kelompok wacana + atur urutan ---------- */
function qBlocks(qs) {
  const b = [];
  qs.forEach((q, i) => { const last = b[b.length - 1]; if (q.idWacana && last && last.wid === q.idWacana) last.items.push({ q: q, i: i }); else b.push({ wid: q.idWacana || '', items: [{ q: q, i: i }] }); });
  return b;
}
const mvBtns = (k, i, upOff, downOff, what) => '<span class="mv"><button class="icon-btn sm" data-act="eq-mv" data-k="' + k + '" data-i="' + i + '" data-d="-1" aria-label="Naikkan ' + what + '" title="Naikkan ' + what + '"' + (upOff ? ' disabled' : '') + '>' + ico('arrow_upward') + '</button><button class="icon-btn sm" data-act="eq-mv" data-k="' + k + '" data-i="' + i + '" data-d="1" aria-label="Turunkan ' + what + '" title="Turunkan ' + what + '"' + (downOff ? ' disabled' : '') + '>' + ico('arrow_downward') + '</button></span>';
const eqSel = id => !!(QE.sel && QE.sel[id]);
function eqBarHtml() {
  const n = QE.qs.length, k = QE.qs.filter(q => eqSel(q.id)).length;
  return '<div class="eq-bar' + (k ? ' on' : '') + '"><label class="row gap-s sm"><input type="checkbox" data-act="eq-all"' + (k && k === n ? ' checked' : '') + '> <b>Pilih semua</b></label><span class="sm muted">' + (k ? k + ' soal dicentang' : 'Centang soal yang mau dihapus dari ujian') + '</span><span style="flex:1"></span>' +
    (k ? '<button class="btn btn-sec s" data-act="eq-clr">Batal pilih</button>' : '') + '<button class="btn btn-danger s" data-act="eq-delm"' + (k ? '' : ' disabled') + '>' + ico('delete', 'sm') + 'Hapus yang dicentang' + (k ? ' (' + k + ')' : '') + '</button></div>';
}
function eqRepaint() { const y = window.scrollY; adminBody(examQShell()); window.scrollTo(0, y); }
async function examQDeleteMany() {
  const ids = QE.qs.filter(q => eqSel(q.id)).map(q => q.id); if (!ids.length) return;
  if (!(await confirmBox('Keluarkan ' + ids.length + ' soal yang dicentang dari ujian ini? Soal tetap tersimpan di Bank Soal.', 'Hapus ' + ids.length + ' soal', true))) return;
  await api('questionDeleteMany', { idUjian: QE.exam.id, ids: ids });
  QE.sel = {};
  bust('ql:' + QE.exam.id); bust('xlist'); bust('pub'); bust('bk');
  const fresh = await api('questionList', { idUjian: QE.exam.id }); cache['ql:' + QE.exam.id] = { data: fresh };
  QE.qs = fresh.questions; adminBody(examQShell()); toast(ids.length + ' soal dikeluarkan dari ujian.', 'success');
}
function eqRow(x, mv) {
  const q = x.q, i = x.i;
  return '<div class="eq-row' + (eqSel(q.id) ? ' sel' : '') + '"><label class="eq-ck" title="Centang untuk dihapus dari ujian"><input type="checkbox" data-act="eq-ck" data-id="' + esc(q.id) + '"' + (eqSel(q.id) ? ' checked' : '') + ' aria-label="Pilih soal ' + (i + 1) + '"></label><span class="chip chip-gray tnum eq-no">' + (i + 1) + '</span><div style="flex:1;min-width:0"><div class="sm">' + (q.gambar ? ico('image', 'sm') + ' ' : '') + fmt(bankPlain(q)) + '</div><div class="row gap-s wrapf" style="margin-top:4px">' + chip(TIPE_LB[q.tipe] || q.tipe, 'gray') + chip(q.bobot + ' poin', 'gray') + '</div></div>' + mv +
    '<button class="icon-btn danger" data-act="eq-del" data-id="' + esc(q.id) + '" data-n="' + (i + 1) + '" aria-label="Keluarkan soal ' + (i + 1) + ' dari ujian" title="Keluarkan dari ujian (soal tetap ada di Bank Soal)">' + ico('remove_circle_outline') + '</button></div>';
}
/** Ringkasan di atas daftar soal ujian: "Wacana A: soal nomor 1 s.d. 5", "Wacana B: soal nomor 20 s.d. 23". */
function wcMapHtml() {
  const bl = qBlocks(QE.qs).filter(b => b.wid);
  if (!bl.length) return '<div class="wc-map empty">' + ico('menu_book', 'sm') + '<span>Belum ada soal berwacana di ujian ini. Wacana dibuat di <b>Bank Soal &gt; tab Wacana</b>, lalu soalnya diambil ke ujian.</span></div>';
  return '<div class="wc-map"><div class="wc-map-h">' + ico('menu_book', 'sm') + '<b>Peta wacana</b><span class="xs muted">Klik untuk melompat ke kelompoknya</span></div><div class="wc-map-l">' + bl.map(b => {
    const w = wcFind(QE.wl, b.wid), ns = b.items.map(x => x.i + 1);
    return '<button type="button" class="wc-map-i" data-act="wc-jump" data-id="' + esc(b.wid) + '"><b>' + esc(w ? w.judul : 'Wacana') + '</b><span>soal nomor ' + numRanges(ns) + '</span></button>';
  }).join('') + '</div></div>';
}
function eqListHtml() {
  const bl = qBlocks(QE.qs), nb = bl.length;
  return bl.map((b, bi) => {
    if (!b.wid) return eqRow(b.items[0], mvBtns('b', bi, bi === 0, bi === nb - 1, 'soal'));
    const w = wcFind(QE.wl, b.wid), ns = b.items.map(x => x.i + 1), n = b.items.length;
    return '<div class="wc-grp" id="wcg-' + esc(b.wid) + '"><div class="wc-grp-h"><span class="tile teal" style="width:36px;height:36px;border-radius:12px">' + ico('menu_book', 'sm') + '</span><div style="flex:1;min-width:0"><b>' + esc(w ? w.judul : 'Wacana') + '</b> <span class="sm" style="color:var(--t-tx);font-weight:700">· untuk soal nomor ' + numRanges(ns) + '</span><div class="xs muted wc-snip">' + fmt(wcPlain(w ? w.isi : (b.items[0].q.wacana || ''))) + '</div></div>' + mvBtns('b', bi, bi === 0, bi === nb - 1, 'seluruh kelompok wacana') + '</div>' +
      b.items.map((x, k) => eqRow(x, n > 1 ? mvBtns('q', x.i, k === 0, k === n - 1, 'soal di dalam wacana') : '')).join('') + '</div>';
  }).join('');
}
function eqMove(kind, i, d) {
  if (kind === 'b') {
    const bl = qBlocks(QE.qs), j = i + d; if (j < 0 || j >= bl.length) return;
    const t = bl[i]; bl[i] = bl[j]; bl[j] = t;
    QE.qs = [].concat.apply([], bl.map(b => b.items.map(x => x.q)));
  } else {
    const q = QE.qs[i], j = i + d, o = QE.qs[j];
    if (!q || !o || !q.idWacana || o.idWacana !== q.idWacana) return;
    QE.qs[i] = o; QE.qs[j] = q;
  }
  const y = window.scrollY; adminBody(examQShell()); window.scrollTo(0, y);
  QE.dirty = true; eqSaveOrder();
}
const eqSaveOrder = debounce(async () => {
  const id = QE.exam && QE.exam.id; if (!id) return;
  try {
    await api('questionReorder', { idUjian: id, ids: QE.qs.map(q => q.id) }, { silent: true });
    bust('ql:' + id); bust('pub'); QE.dirty = false; toast('Urutan soal disimpan.', 'success');
  } catch (e) { QE.dirty = false; toast(e.message, 'error'); bust('ql:' + id); if (S.route === 'a-q') aQuestions(); }
}, 700);

/* ---------- PRATINJAU UJIAN (admin melihat layar siswa) ---------- */
const PVM = /[?&]pv=1(&|$)/.test(location.search); /* true = halaman ini berjalan di dalam bingkai pratinjau */
let PVD = null;
const PV = { id: '', title: '', dev: ls.get('pf_pvdev') || 'laptop', data: null, draft: null };
const PV_DEV = [['laptop', 'laptop_windows', 'Laptop'], ['tablet', 'tablet_mac', 'Tablet'], ['hp', 'smartphone', 'HP']];
/** Bingkai pratinjau: menunggu data dari halaman admin lewat postMessage (asal yang sama saja). */
function bootPreview() {
  setApp('<div class="wrap page">' + skel(1, 80) + skel(1, 380) + '</div>');
  if (window.parent === window) { setApp(errBox('Halaman ini hanya dipakai untuk pratinjau ujian dari menu admin.')); return; }
  window.addEventListener('message', ev => {
    if (ev.origin !== location.origin || ev.source !== window.parent || !ev.data || ev.data.pf !== 'pv-data') return;
    startPreview(ev.data.payload);
  });
  window.parent.postMessage({ pf: 'pv-ready' }, location.origin);
}
function startPreview(d) {
  leaveCbtTimers(); closeModal();
  Object.assign(PENDING, d.pending || {});
  PVD = d; S.result = null;
  initCbt(d, true); C.preview = true; C.startIso = new Date().toISOString(); C.mk = {};
  if (d.start) C.cur = Math.min(d.start, C.qs.length - 1);
  if (S.route === 'exam') renderCbt(); else go('exam');
}
/** Nilai pratinjau dihitung di browser memakai kunci dari server. Tidak ada yang disimpan. */
function previewResult() {
  const keys = (PVD && PVD.keys) || {}; let benar = 0, salah = 0, kosong = 0, got = 0, tot = 0;
  const review = C.qs.map(q => {
    const k = keys[q.id] || {}, w = num(q.bobot) || 1; tot += w;
    let ans, ok = null;
    if (q.tipe === 'bs') { const a = bsAns(q); ans = a.some(x => x !== '-') ? a.join(',') : ''; }
    else ans = String(C.ans[q.id] || '').split(',').filter(Boolean).sort().join(',');
    if (ans) ok = ans === String(k.kunci || '');
    if (!ans) kosong++; else if (ok) { benar++; got += w; } else salah++;
    return { id: q.id, tipe: q.tipe, wid: q.wid, wacana: q.wacana, teks: q.teks, gambar: q.gambar, opsi: q.opsi, pernyataan: q.pernyataan, kunci: k.kunci || '', jawaban: ans, benar: ok, pembahasan: k.pembahasan || '' };
  });
  return { sid: C.sid, judul: C.exam.judul, nama: C.nama, skor: tot ? Math.round(got / tot * 1000) / 10 : 0, benar: benar, salah: salah, kosong: kosong, total: C.qs.length, mulai: C.startIso, selesai: new Date().toISOString(), review: PVD && PVD.exam && PVD.exam.tampilPembahasan === 'tidak' ? null : review, preview: true };
}
/** Soal bank (format editor) -> format yang diterima layar ujian siswa (sama dengan clientQuestion_ di server). */
function toClientQ(q, wtext) {
  const base = { id: q.id || 'draft', no: 0, tipe: q.tipe === 'bs' ? 'bs' : (q.tipe === 'ganda' ? 'ganda' : 'tunggal'), wid: q.idWacana || '', wacana: wtext != null ? wtext : (q.wacana || ''), teks: q.teks || '', gambar: imgSrc(q.gambar || ''), bobot: num(q.bobot) || 1 };
  if (base.tipe === 'bs') return Object.assign(base, { opsi: [], pernyataan: bsParse(q) });
  return Object.assign(base, { opsi: ['A', 'B', 'C', 'D', 'E'].filter(k => q['opsi' + k] !== '' && q['opsi' + k] != null).map(k => ({ k: k, t: String(q['opsi' + k]) })) });
}
/** Pratinjau soal yang sedang diketik di editor Bank Soal (belum disimpan), bersama soal lain yang memakai wacana yang sama. */
function draftPreviewData() {
  syncWed();
  const f = readQForm(), cur = qCur(), wtx = wcText();
  const dq = Object.assign({}, f, { id: cur ? cur.id : 'draft' });
  if (f.tipe === 'bs') dq.opsiA = f.pernyataan;
  const gid = QE.wed ? (QE.wed.id || '__new') : QE.wid;
  dq.idWacana = String(wtx || '').trim() ? gid : '';
  let list = [dq];
  if (dq.idWacana && dq.idWacana !== '__new') {
    const sib = QE.qs.filter(q => q.idWacana === dq.idWacana), at = sib.findIndex(q => cur && q.id === cur.id);
    list = sib.slice(); if (at > -1) list[at] = dq; else list.push(dq);
  }
  const keys = {};
  list.forEach(q => { keys[q.id] = { kunci: q.tipe === 'bs' ? String(q.kunci || '') : String(q.kunci || '').split(',').filter(Boolean).sort().join(','), pembahasan: q.pembahasan || '' }; });
  const pending = {}; Object.keys(PENDING).forEach(k => { pending[k] = PENDING[k]; });
  return { sid: 'PV-draft-' + Date.now(), nama: (S.user && S.user.nama) || 'Admin', exam: { id: 'draft', judul: 'Pratinjau soal (belum disimpan)', durasi: 60, tampilPembahasan: 'ya' }, questions: list.map(q => toClientQ(q, q.idWacana ? wtx : '')), answers: {}, endsAt: Date.now() + 3600000, serverNow: Date.now(), preview: true, keys: keys, pending: pending, start: Math.max(0, list.indexOf(dq)) };
}
async function openPreview(o) {
  PV.id = o.id || ''; PV.title = o.title || ''; PV.draft = !!o.draft;
  PV.data = o.draft ? o.draft : await api('examPreview', { idUjian: PV.id });
  pvShow();
}
function pvShow() {
  let x = $('#pvx');
  if (!x) { x = document.createElement('div'); x.id = 'pvx'; x.setAttribute('role', 'dialog'); x.setAttribute('aria-modal', 'true'); x.setAttribute('aria-label', 'Pratinjau ujian'); document.body.appendChild(x); }
  const ex = PV.data.exam || {};
  const notes = [];
  if (!PV.draft && ex.acakSoal === 'ya') notes.push('urutan soal diacak per peserta (kelompok wacana tetap utuh)');
  if (!PV.draft && ex.acakOpsi === 'ya') notes.push('pilihan jawaban diacak per peserta');
  if (!PV.draft && ex.status === 'draft') notes.push('ujian masih <b>Draft</b>, belum terlihat oleh siswa');
  x.innerHTML = '<div class="pvx-bar"><div class="pvx-t"><span class="chip chip-amber">' + ico('visibility', 'sm') + 'Mode pratinjau</span><b title="' + esc(PV.title) + '">' + esc(PV.title) + '</b></div>' +
    '<div class="seg-s pvx-dev" role="group" aria-label="Ukuran layar">' + PV_DEV.map(d => '<button data-act="pv-dev" data-d="' + d[0] + '" class="' + (PV.dev === d[0] ? 'on' : '') + '" aria-pressed="' + (PV.dev === d[0]) + '">' + ico(d[1], 'sm') + d[2] + '</button>').join('') + '</div>' +
    '<div class="row gap-s"><button class="btn btn-sec s" data-act="pv-restart" title="Mulai dari awal dengan jawaban kosong">' + ico('restart_alt', 'sm') + 'Mulai ulang</button><button class="btn btn-pri s" data-act="pv-close">' + ico('close', 'sm') + 'Tutup</button></div></div>' +
    '<div class="pvx-note">' + ico('info', 'sm') + '<span>Ini layar yang dilihat siswa saat ujian berlangsung. Silakan coba menjawab, pindah soal, dan menekan Selesai untuk melihat halaman hasil. <b>Jawaban tidak disimpan</b> dan tidak masuk ke hasil peserta.' + (notes.length ? ' Catatan: ' + notes.join('; ') + '.' : '') + '</span></div>' +
    '<div class="pvx-stage"><div class="pvx-frame ' + PV.dev + '" id="pvx-fr"><iframe id="pvx-if" title="Layar ujian siswa (pratinjau)" src="index.html?pv=1&r=' + Date.now() + '"></iframe></div></div>';
  x.classList.add('open'); document.body.classList.add('noscroll');
}
function pvSend() {
  const f = $('#pvx-if'); if (!f || !f.contentWindow || !PV.data) return;
  f.contentWindow.postMessage({ pf: 'pv-data', payload: PV.data }, location.origin);
}
async function pvRestart() {
  if (PV.draft) PV.data = Object.assign({}, PV.data, { sid: 'PV-draft-' + Date.now(), endsAt: Date.now() + 3600000, serverNow: Date.now() });
  else PV.data = await api('examPreview', { idUjian: PV.id });
  pvSend();
}
function pvClose() { const x = $('#pvx'); if (x) { x.classList.remove('open'); x.innerHTML = ''; } document.body.classList.remove('noscroll'); }
window.addEventListener('message', ev => {
  if (PVM || ev.origin !== location.origin || !ev.data) return;
  const f = $('#pvx-if'); if (!f || ev.source !== f.contentWindow) return;
  if (ev.data.pf === 'pv-ready') pvSend();
  else if (ev.data.pf === 'pv-restart') run($('[data-act="pv-restart"]'), pvRestart);
});

/* =====================================================================
   ROUTER, EVENT DELEGATION, BOOT
   ===================================================================== */
const ADMIN_ROUTES = ['a-dash', 'a-students', 'a-attendance', 'a-billing', 'a-card', 'a-exams', 'a-q', 'a-bank', 'a-bq', 'a-pay', 'a-voucher', 'a-home', 'a-acc'];
const PAGES = {
  home: pageHome, exams: pageExams, login: pageLogin, dash: pageDash, exam: pageExam, result: pageResult,
  'a-dash': aDash, 'a-students': aStudents, 'a-attendance': aAttendance, 'a-billing': aBilling, 'a-card': aCard,
  'a-exams': aExams, 'a-q': aQuestions, 'a-bank': aBank, 'a-bq': aBankQ, 'a-pay': aPay, 'a-voucher': aVoucher, 'a-home': aHome, 'a-acc': aAcc
};
const SCROLL_TO = { programs: 'sec-programs', notice: 'sec-notice', contact: 'sec-contact' };

function homeUrlGuard(route) {
  /* rute yang butuh login */
  if (route === 'dash' && !S.user) return 'login';
  if (route.indexOf('a-') === 0) { if (!S.user) return 'login'; if (S.user.role !== 'admin') return 'dash'; }
  return route;
}
function paintChrome() {
  const bare = S.route === 'exam' || S.route.indexOf('a-') === 0;
  const n = $('#nav'), f = $('#foot');
  if (n) { n.style.display = bare ? 'none' : ''; n.innerHTML = bare ? '' : navHtml(); }
  if (f) { f.style.display = (S.route === 'home' || S.route === 'exams') ? '' : 'none'; f.innerHTML = (S.route === 'home' || S.route === 'exams') ? footHtml() : ''; }
  document.body.classList.toggle('is-admin', S.route.indexOf('a-') === 0);
  document.body.classList.toggle('is-exam', S.route === 'exam');
}
const KEEP_ROUTES = ['home', 'exams', 'dash', 'a-dash', 'a-students', 'a-attendance', 'a-billing', 'a-card', 'a-exams', 'a-q', 'a-bank', 'a-bq', 'a-pay', 'a-voucher', 'a-home', 'a-acc'];
function saveRoute() {
  if (KEEP_ROUTES.indexOf(S.route) < 0) return;
  ls.setJ('pf_route', { r: S.route, p: S.params || {}, t: S.st.tab || '' });
}
/** Animasi memuat: tampil sebentar sebelum pindah halaman agar terasa data diperbarui. */
let NAVT = 0, NAVH = 0;
function navLoad(show) {
  let el = $('#navload');
  if (show) {
    if (!el) { el = document.createElement('div'); el.id = 'navload'; el.innerHTML = '<div class="nl-bar"></div><div class="nl-box glass"><span class="nl-spin"></span><span>Memuat…</span></div>'; document.body.appendChild(el); }
    clearTimeout(NAVH); void el.offsetWidth; el.classList.add('on');
  } else if (el) { el.classList.remove('on'); }
}
/* Perpindahan menu seketika (tanpa jeda buatan): halaman digambar dari cache, data disegarkan di latar. */
function go(route, params) {
  if (PVM && route !== 'exam' && route !== 'result') { toast('Mode pratinjau: halaman lain tidak dibuka di sini. Tutup pratinjau untuk kembali.', 'info'); return; }
  clearTimeout(NAVT); navLoad(false); S.navReady = true; goNow(route, params);
}
function goNow(route, params) {
  if (SCROLL_TO[route]) { scrollSection(SCROLL_TO[route]); return; }
  route = homeUrlGuard(route);
  if (!PAGES[route]) route = 'home';
  if (S.route === 'exam' && route !== 'exam') leaveCbtTimers();
  if ($('#modal').classList.contains('open')) closeModal();
  S.rid++; S.route = route; S.params = params || {};
  saveRoute();
  paintChrome();
  window.scrollTo(0, 0);
  { const a = $('#app'); if (a) { a.classList.remove('pg-in'); void a.offsetWidth; a.classList.add('pg-in'); } }
  if (S.user && !S.prefetched) { S.prefetched = true; prefetch(); }
  try { PAGES[route](); } catch (e) { setApp(errBox('Terjadi kesalahan tampilan: ' + e.message)); if (window.console) console.error(e); }
  window.scrollTo(0, 0); /* sekali lagi setelah isi berganti, karena tinggi halaman berubah */
}
function scrollSection(id) {
  const m = $('#mmenu'); if (m) m.classList.remove('open');
  if (S.route !== 'home') { clearTimeout(NAVT); navLoad(false); goNow('home'); setTimeout(() => scrollSection(id), 150); return; }
  const el = document.getElementById(id);
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); else window.scrollTo({ top: 0, behavior: 'smooth' });
}
const dashRoute = () => (S.user && S.user.role === 'admin') ? 'a-dash' : 'dash';
const del = async (msg, label, action, id, after) => {
  if (!(await confirmBox(msg, label, true))) return;
  await api(action, { id: id });
  after(); toast('Data dihapus.', 'success');
};

/* ---------- aksi klik (data-act) ---------- */
const ACT = {
  /* umum */
  'modal-close': () => closeModal(),
  'pm': el => pmPick(el.dataset.m),
  'qris-dl': el => qrisDownload(el.dataset.p),
  'qris-open': el => {
    const p = el.dataset.p, q = QPEND[p], sel = $('#' + p + '-tm');
    if (!el.parentElement.open && sel && q) { sel.value = 'qris'; trfSync(); }
    if (q) setTimeout(() => qrisPaint(p, q.n, q.payload), 0);
  },
  'modal-back': (el, ev) => { if (ev.target === el) closeModal(); },
  'cf-yes': () => { const f = CF; CF = null; closeModal(); if (f) f(true); },
  'cf-no': () => closeModal(),
  theme: () => toggleTheme(),
  copy: el => copyText(el.dataset.t),
  nav: el => { const m = $('#mmenu'); if (m) m.classList.remove('open'); go(el.dataset.to); },
  goto: el => go(el.dataset.to, { id: el.dataset.id || '', open: el.dataset.open || '' }),
  'goto-login': () => loginModal(),
  'goto-dash': () => go(dashRoute()),
  burger: () => { const m = $('#mmenu'); if (m) m.classList.toggle('open'); },
  'side-open': () => { $('#side').classList.add('open'); $('#scrim').classList.add('on'); },
  'side-close': () => { $('#side').classList.remove('open'); $('#scrim').classList.remove('on'); },
  logout: el => run(el, async () => {
    if (!(await confirmBox('Anda yakin ingin keluar dari akun ini?', 'Ya, keluar', false, 'Keluar dari akun?'))) return;
    await doLogout();
  }),
  fmt: el => {
    const t = $('#' + el.dataset.t); if (!t) return; const m = el.dataset.m;
    const s = t.selectionStart, e = t.selectionEnd, v = t.value, sel = v.slice(s, e) || 'teks';
    t.value = v.slice(0, s) + m + sel + m + v.slice(e);
    t.focus(); t.setSelectionRange(s + m.length, s + m.length + sel.length);
  },
  'bp-open': el => proofModal(el.dataset.id),
  'bp-send': el => run(el, sendProof),
  'inv-open': el => run(el, async () => { if (S.user && S.user.role === 'admin' && !cache.cfg) cache.cfg = { data: await api('configGet', {}) }; invoiceOpen(el.dataset.id); }),
  'inv-print': el => invoicePrint(el.dataset.id),
  car: el => { const c = $('#car'); if (c) carGo(carIdx(c) + num(el.dataset.d)); },
  'car-go': el => carGo(num(el.dataset.i)),
  'car-pp': () => { CAR.paused = !CAR.paused; CAR.t = Date.now(); carPaint(); },
  tcar: el => { const c = $('#tcar'); if (c) tcGo(tcIdx(c) + num(el.dataset.d)); },
  'tcar-go': el => tcGo(num(el.dataset.i)),
  'tcar-pp': () => { TC.paused = !TC.paused; TC.t = Date.now(); tcPaint(); },
  'pw-toggle': el => { const i = $('input', el.parentNode); if (!i) return; const show = i.type === 'password'; i.type = show ? 'text' : 'password'; el.innerHTML = ico(show ? 'visibility_off' : 'visibility'); },
  /* beranda & katalog */
  'ex-mp': el => { S.f.mp = el.dataset.v; S.f.n = CAT_N; refreshExGrid(); },
  'ex-j': el => { S.f.j = el.dataset.v || 'all'; S.f.n = CAT_N; refreshExGrid(); },
  'cat-tab': el => { S.f.tab = el.dataset.t; S.f.n = CAT_N; if (S.route !== 'exams') { go('exams'); return; } const c = $('#ex-cat'); if (c) c.innerHTML = exCat(); },
  'cat-more': () => { S.f.n += CAT_N; refreshExGrid(); },
  'sx-more': () => { S.st.xn = (S.st.xn || CAT_N) + CAT_N; sxPaint(); },
  start: el => startExamById(el.dataset.id, el),
  buy: el => buyModal(el.dataset.id),
  'buy-send': el => run(el, () => sendPayment(el)),
  'check-pay': () => checkPayModal(),
  'cp-do': el => run(el, checkPay),
  redeem: () => redeemFlow(val('redeem-code')),
  'bundle-start': el => { const nama = val('pn').trim(); if (nama.length < 2) { toast('Isi nama peserta.', 'error'); return; } run(el, () => beginExam({ kode: el.dataset.code, idUjian: el.dataset.id, nama: nama }, true)); },
  'pk-new': () => paketModal(''),
  'pk-edit': el => paketModal(el.dataset.id),
  'pk-save': el => run(el, savePaket),
  'ct-img-clear': () => { const g = $('#ct-g'); if (g) { g.value = ''; g.dispatchEvent(new Event('input', { bubbles: true })); } toast('Gambar dihapus. Klik Simpan untuk menerapkan.', 'info'); },
  'pk-del': el => run(null, () => del('Hapus paket bundling ini? Ujian di dalamnya tidak ikut terhapus.', 'Hapus paket', 'paketDelete', el.dataset.id, () => { bust('pklist'); bust('pub'); bust('plist'); bust('clist'); S.pub = null; ls.del('pf_pub'); aExams(); })),
  'use-code': el => { closeModal(); redeemFlow(el.dataset.code); },
  'name-ok': () => {
    const n = val('pn').trim();
    if (n.length < 2) { mark('pn', true); toast('Isi nama peserta.', 'error'); return; }
    let w = '';
    if ($('#pw')) { w = val('pw').trim(); if (w.replace(/\D/g, '').length < 9) { mark('pw', true); toast('Isi nomor WhatsApp yang valid.', 'error'); return; } }
    const cb = NAME_CB; NAME_CB = null; closeModal(); if (cb) cb(n, w);
  },
  portal: el => { S.params.portal = el.dataset.p; loginModal(); },
  /* siswa */
  dtab: el => { navLoad(true); clearTimeout(NAVT); NAVT = setTimeout(() => { S.st.tab = el.dataset.t; saveRoute(); if (cache.sdash) { const y = window.scrollY; setApp(dashHtml(cache.sdash.data)); window.scrollTo(0, y); pageDash(); } NAVH = setTimeout(() => navLoad(false), 280); }, 260); },
  'no-wa': () => toast('Nomor WhatsApp siswa belum diisi. Isi dulu di menu Siswa (ubah data siswa).', 'warn'),
  'pw-modal': () => pwModal(),
  'hist-del': el => run(el, () => delHistory(false, el.dataset.sid)),
  'hist-del-all': el => run(el, () => delHistory(true)),
  'pw-save': el => run(el, savePw),
  'open-result': el => run(el, async () => { const r = await api('getResult', { sid: el.dataset.sid }, { anon: true }); S.result = r; S.backTo = dashRoute(); go('result'); }),
  print: el => run(el, printResult),
  'res-back': el => {
    if (PVM) { window.parent.postMessage({ pf: 'pv-restart' }, location.origin); return; }
    const to = el.dataset.to || dashRoute();
    go(to);
    if (to === 'a-exams' && RS.id) run(null, async () => { RS.sel.clear(); RS.data = await api('resultsList', { idUjian: RS.id }); resultsOpen(); });
  },
  'pb-buy': () => { const r = S.result; if (!r) return; buyModal(r.idUjian, { kode: r.kodeRedeem, wa: r.wa, nama: r.nama }, r); },
  'pb-modal': () => { closeModal(); pbModal(); },
  'pbm-go': el => run(el, () => { const k = val('pbm-kode').trim().toUpperCase(); if (!k) { toast('Masukkan kode redeem.', 'error'); return Promise.resolve(); } return pembOpen(k); }),
  'check-pay-x': () => { closeModal(); checkPayModal(); },
  'pb-open': el => run(el, () => openResultSid(el.dataset.sid)),
  'pbx-buy': () => { const d = PBX; if (!d || !d.beli) return; const b = d.beli; closeModal(); buyModal(b.idUjian, { kode: b.kode, wa: b.wa, nama: b.nama }, { idUjian: b.idUjian, judul: b.judul, hargaPembahasan: b.harga }); },
  'bundle-pb': el => run(el, () => pembOpen(el.dataset.code)),
  'pb-kode-go': el => run(el, () => { const k = val('pb-kode').trim().toUpperCase(); if (!k) { toast('Masukkan kode redeem.', 'error'); return Promise.resolve(); } return pembOpen(k); }),
  'pb-refresh': el => run(el, async () => { const r = await api('getResult', { sid: S.result.sid }, { anon: true }); S.result = r; go('result'); toast(r.pembahasan === 'ada' ? 'Pembahasan terbuka.' : 'Pembayaran belum diverifikasi admin.', r.pembahasan === 'ada' ? 'success' : 'info'); }),
  'to-review': () => { const r = $('#rv'); if (r) r.scrollIntoView({ behavior: 'smooth', block: 'start' }); },
  'rv-f': el => { S.rv.f = el.dataset.f; paintReview(); },
  'rv-q': el => { S.rv.i = num(el.dataset.i); paintReview(); },
  'rv-nav': el => { const l = rvList(), p = l.findIndex(o => o.i === S.rv.i), n = l[p + num(el.dataset.d)]; if (n) { S.rv.i = n.i; paintReview(); } },
  /* CBT */
  pick: el => pick(el.dataset.k),
  goq: el => goQ(num(el.dataset.i)),
  prev: () => goQ(C.cur - 1),
  next: () => goQ(C.cur + 1),
  flag: () => flagQ(),
  finish: () => finishExam(false),
  'map-open': () => { const m = $('#cbt-map'); if (m) m.classList.add('open'); },
  'map-close': () => { const m = $('#cbt-map'); if (m) m.classList.remove('open'); },
  fs: el => { if (!C) return; C.fs = Math.min(FS.length - 1, Math.max(0, C.fs + num(el.dataset.d))); ls.set('pf_fs', C.fs); paintCbt(); },
  /* admin: umum */
  'view-proof': el => viewProof(el.dataset.url, el.dataset.info),
  upload: el => pickUpload(el.dataset.target, el.dataset.kind, el.dataset.mode, el),
  /* admin: siswa */
  'stu-edit': el => studentModal(el.dataset.id),
  'stu-save': el => run(el, saveStudent),
  'stu-del': el => run(null, () => del('Hapus siswa ini beserta data absensi dan tagihannya?', 'Hapus siswa', 'studentDelete', el.dataset.id, () => { bust('slist'); bust('adash'); bust('att:'); bust('blist'); aStudents(); })),
  /* admin: absensi */
  'at-tab': el => { AT.tab = el.dataset.t; aAttendance(); },
  'at-set': el => { const r = AT.rows[num(el.dataset.i)]; if (r) { r.status = r.status === el.dataset.s ? '' : el.dataset.s; paintAtt(); } },
  'at-all': () => { AT.rows.forEach(r => { r.status = 'hadir'; }); paintAtt(); },
  'at-save': el => run(el, saveAtt),
  /* admin: tagihan */
  'bill-create': el => run(el, billCreateModal),
  'bc-mode': el => {
    BC.mode = el.dataset.m === 'many' ? 'many' : 'one';
    document.querySelectorAll('[data-act="bc-mode"]').forEach(b => b.classList.toggle('on', b === el));
    $('#bc-one').classList.toggle('hide', BC.mode !== 'one'); $('#bc-many').classList.toggle('hide', BC.mode !== 'many'); bcTotal();
  },
  'bc-all': el => {
    const boxes = Array.from(document.querySelectorAll('.bc-chk:not(:disabled)')), all = boxes.every(b => b.checked);
    boxes.forEach(b => { b.checked = !all; }); el.textContent = all ? 'Pilih semua' : 'Hapus pilihan';
  },
  'proof-clear': el => proofClear(el.dataset.p),
  'mp-edit': el => { $('#' + el.dataset.t + '-auto').classList.add('hide'); $('#' + el.dataset.t + '-sel').classList.remove('hide'); },
  'bx-add': el => { const box = $('#' + el.dataset.t); box.insertAdjacentHTML('beforeend', bxRow('', '')); const k = box.lastElementChild.querySelector('.bx-k'); if (k) k.focus(); },
  'bx-del': el => { el.closest('.bx-row').remove(); bcTotal(); beTotal(); },
  'rs-send': el => run(el, resendProof),
  'bill-create-do': el => run(el, createBills),
  'bill-mark': el => run(el, async () => { await api('billingMark', { id: el.dataset.id, status: el.dataset.s }); bust('blist'); bust('adash'); bust('sdash'); toast(el.dataset.s === 'lunas' ? 'Ditandai lunas.' : 'Status dikembalikan.', 'success'); aBilling(); }),
  'bill-edit': el => billEditModal(el.dataset.id),
  'bill-edit-do': el => run(el, async () => {
    const biaya = bxCollect('be-bx');
    if (num(val('be-spp')) + biaya.reduce((x, y) => x + y.n, 0) <= 0) { mark('be-spp', true); toast('Isi SPP atau biaya tambahan.', 'error'); return; }
    await api('billingUpdate', { id: val('be-id'), spp: val('be-spp') === '' ? 0 : val('be-spp'), biaya: biaya, diskon: dkGet('be-dk'), catatan: val('be-c') });
    bust('blist'); bust('adash'); closeModal(); toast('Tagihan diperbarui.', 'success'); aBilling();
  }),
  'bill-del-all': el => run(el, async () => {
    const n = (cache.blist && cache.blist.data ? cache.blist.data.length : 0);
    if (!(await confirmBox('Hapus <b>SELURUH ' + n + ' tagihan</b> semua siswa, termasuk yang sudah lunas, beserta bukti pembayarannya? Riwayat tagihan dan invoice siswa ikut hilang. Tindakan ini tidak dapat dibatalkan.', 'Hapus semua tagihan', true, 'Hapus seluruh tagihan?'))) return;
    const d = await api('billingDelete', { all: true }); bust('blist'); bust('adash'); bust('sdash'); toast(d.deleted + ' tagihan dihapus.', 'success'); aBilling();
  }),
  'bill-del': el => run(null, () => del('Hapus tagihan ini?', 'Hapus tagihan', 'billingDelete', el.dataset.id, () => { bust('blist'); bust('adash'); aBilling(); })),
  /* admin: ujian & soal */
  'ex-edit': el => examModal(el.dataset.id),
  'ex-save': el => run(el, saveExam),
  'ex-del': el => run(null, () => del('Hapus ujian ini beserta seluruh soalnya?', 'Hapus ujian', 'examDelete', el.dataset.id, () => { bust('xlist'); bust('ql:'); bust('pub'); bust('adash'); S.pub = null; ls.del('pf_pub'); aExams(); })),
  'rs-sel': el => { const id = el.dataset.id; if (RS.sel.has(id)) RS.sel.delete(id); else RS.sel.add(id); resultsPaint(); },
  'rs-all': () => { if (RS.data.length && RS.data.every(r => RS.sel.has(r.sid))) RS.sel.clear(); else RS.data.forEach(r => RS.sel.add(r.sid)); resultsPaint(); },
  'rs-del-sel': el => run(el, async () => {
    const ids = Array.from(RS.sel); if (!ids.length) return;
    if (!(await confirmBox('Hapus <b>' + ids.length + '</b> hasil peserta terpilih? Skor dan riwayat jawabannya ikut terhapus dan tidak dapat dikembalikan.', 'Hapus terpilih', true, 'Hapus hasil terpilih?'))) { resultsOpen(); return; }
    const d = await api('resultDelete', { sids: ids }); await resultsAfterDelete(d.deleted);
  }),
  'rs-del-all': el => run(el, async () => {
    if (!(await confirmBox('Hapus <b>SELURUH</b> hasil peserta pada ujian <b>' + esc(RS.judul) + '</b>? Skor dan riwayat jawaban ikut terhapus dan tidak dapat dikembalikan.', 'Hapus semua hasil', true, 'Hapus seluruh hasil?'))) { resultsOpen(); return; }
    const d = await api('resultDelete', { idUjian: RS.id, all: true }); await resultsAfterDelete(d.deleted);
  }),
  'ex-results': el => run(el, () => showResults(el.dataset.id, el)),
  'admin-result': el => run(el, async () => { const r = await api('getResult', { sid: el.dataset.sid }, { anon: true }); S.result = r; S.backTo = 'a-exams'; closeModal(); go('result'); }),
  'bank-pick': el => run(el, bankPickOpen),
  'bp-sel': el => { if (el.checked) BP.sel.add(el.dataset.id); else BP.sel.delete(el.dataset.id); const f = $('#modal .m-foot'); if (f) f.innerHTML = bankPickFoot(); },
  'bp-all': el => { const have = bpHave(); bankFilter(BP.all, BP).filter(x => !have.has(x.id)).forEach(x => { if (el.checked) BP.sel.add(x.id); else BP.sel.delete(x.id); }); paintPick(); },
  'bp-more': () => { BP.n += 40; paintPick(); },
  'bp-add': el => run(el, bankPickAdd),
  'bk-page': el => { const p = num(el.dataset.p); if (p < 1) return; KB.page = p; paintBank(); const t = $('#bk-tbl'); if (t) t.scrollIntoView({ block: 'start', behavior: 'smooth' }); },
  'bk-sel-all': () => { bankPage().list.forEach(x => SEL.bk.add(x.id)); paintBank(); },
  'bk-del': el => { const x = cache.bk.data.questions.find(q => q.id === el.dataset.id); return bankDelete({ id: el.dataset.id }, 'Hapus soal ini dari Bank Soal? Salinannya di paket ujian tidak ikut terhapus.' + (x && x.dipakai ? ' Soal ini dipakai di ' + x.dipakai + ' paket.' : ''), 'Hapus soal'); },
  'bk-del-sel': () => bankDelete({ ids: Array.from(SEL.bk) }, 'Hapus ' + SEL.bk.size + ' soal terpilih dari Bank Soal? Salinannya di paket ujian tidak ikut terhapus.', 'Hapus terpilih'),
  'bk-del-all': () => bankDelete({ all: true }, 'Hapus SELURUH soal di Bank Soal (' + cache.bk.data.questions.length + ' soal)? Soal yang sudah ada di paket ujian tidak ikut terhapus.', 'Hapus semua'),
  'qe-new': async () => { if (QE.dirty && !(await confirmBox('Perubahan pada soal ini belum disimpan. Lanjut membuat soal baru?', 'Lanjutkan', true, 'Perubahan belum disimpan'))) return; QE.cur = -1; loadQForm(); },
  'qe-save': el => run(el, () => saveQuestion()),
  'qe-save-new': el => run(el, () => saveQuestion(true)),
  'eq-del': el => run(el, () => examQDelete(el.dataset.id, el.dataset.n)),
  'eq-ck': el => { (QE.sel || (QE.sel = {}))[el.dataset.id] = el.checked; eqRepaint(); },
  'eq-all': el => { QE.sel = {}; if (el.checked) QE.qs.forEach(q => { QE.sel[q.id] = true; }); eqRepaint(); },
  'eq-clr': () => { QE.sel = {}; eqRepaint(); },
  'eq-delm': el => run(el, examQDeleteMany),
  'qe-del': el => run(el, deleteQuestion),
  'qe-go': el => goQE(num(el.dataset.i)),
  'qe-bs-add': () => { if (QE.st.length >= BS_MAX) return; QE.st.push({ t: '', k: '' }); QE.dirty = true; paintQE(); const l = $('#qe-s-' + (QE.st.length - 1)); if (l) l.focus(); },
  'qe-bs-del': el => { if (QE.st.length <= 2) return; QE.st.splice(num(el.dataset.i), 1); QE.dirty = true; paintQE(); },
  'qe-bs-key': el => { const s = QE.st[num(el.dataset.i)]; if (s) { s.k = s.k === el.dataset.v ? '' : el.dataset.v; QE.dirty = true; paintQE(); } },
  'bs': el => bsPick(num(el.dataset.i), el.dataset.v),
  'qe-key': el => {
    const k = el.dataset.k, i = QE.keys.indexOf(k);
    if (QE.tipe === 'ganda') { if (i > -1) QE.keys.splice(i, 1); else QE.keys.push(k); }
    else QE.keys = i > -1 ? [] : [k];
    QE.dirty = true; paintQE();
  },
  tex: el => {
    const t = document.getElementById(QE.focus && document.getElementById(QE.focus) ? QE.focus : 'qe-teks'); if (!t) return;
    const s = t.selectionStart == null ? t.value.length : t.selectionStart, e = t.selectionEnd == null ? s : t.selectionEnd;
    const ins = '$' + el.dataset.s + '$';
    t.value = t.value.slice(0, s) + ins + t.value.slice(e); t.focus();
    const c = s + ins.length; try { t.setSelectionRange(c, c); } catch (x) { /* abaikan */ }
    QE.dirty = true; paintPreview();
  },
  'tbl-open': el => tableModal(el.dataset.target),
  'tbl-insert': () => insertTable(),
  /* admin: pembayaran & kode */
  'py-tab': el => { PY.tab = el.dataset.t; adminBody(payShell()); paintPay(); },
  'pm-settings': () => { PY.tab = 'metode'; go('a-pay'); },
  'qr-pick': el => qrPick(el),
  'qr-paste': el => run(el, qrPaste),
  'qr-del': el => run(el, qrDel),
  'qr-test': () => qrTest(),
  'pm-bank-save': el => run(el, pmBankSave),
  'py-f': el => { PY.f = el.dataset.f; PY.ppage = 1; SEL.py.clear(); paintPay(); },
  'pay-approve': el => run(el, async () => { if (await confirmBox('Setujui pembayaran ini dan buat kode redeem?', 'Setujui', false, 'Verifikasi pembayaran')) await approvePay(el.dataset.id, el); }),
  'pay-reject': el => rejectModal(el.dataset.id),
  'pay-del': el => run(null, () => del('Hapus data pembayaran ini? Foto bukti transfer di Google Drive ikut terhapus. Kode redeem yang belum dipakai dari pembayaran ini juga dihapus.' + (pyAll().some(p => p.id === el.dataset.id && pyPemb(p)) ? ' <b>Ini pembelian pembahasan:</b> kodenya ikut terhapus dan pembelinya bisa kehilangan akses ke pembahasan yang sudah dibayar.' : ''), 'Hapus pembayaran', 'paymentDelete', el.dataset.id, () => { bust('plist'); bust('clist'); bust('adash'); aPay(); })),
  'kota-save': el => run(el, async () => { const v = val('ac-kota').trim(); await api('configSave', { values: { KOTA: v } }); if (cache.cfg && cache.cfg.data) cache.cfg.data.KOTA = v; toast('Kota tersimpan.', 'success'); }),
  'sig-pick': el => sigPick(el.dataset.k),
  'sig-del': el => run(el, async () => { await api('signatureSave', { kind: el.dataset.k, hapus: true }); await sigRefresh(); toast('Gambar dihapus.', 'success'); }),
  'acc-save': el => run(el, saveProfile),
  'acc-pw': el => run(el, saveAdminPw),
  'pay-reject-do': el => run(el, async () => {
    const id = val('rj-id'), alasan = val('rj-c').trim();
    const p = (cache.plist && cache.plist.data.find(x => x.id === id)) || null;
    await api('paymentReject', { id: id, catatan: alasan });
    bust('plist'); bust('adash'); closeModal(); aPay();
    if (p && p.wa) openModal({
      title: 'Pembayaran ditolak', body: '<div class="empty">' + tile('mark_email_unread', 'amber') + '<b style="color:var(--text);font-size:17px">Beritahu peserta via WhatsApp</b><span class="sm">Pesan berisi alasan penolakan dan cara mengirim ulang bukti dengan ID ' + esc(id) + '.</span></div>',
      foot: '<a class="btn btn-teal" target="_blank" rel="noopener" href="' + esc(waLink(p.wa, rejectMsg(p.nama, p.judul, id, alasan))) + '">' + ico('chat', 'sm') + 'Kirim via WhatsApp</a><button class="btn btn-pri" data-act="modal-close">Selesai</button>'
    }); else toast('Pembayaran ditolak.', 'info');
  }),
  'cd-f': el => { PY.cf = el.dataset.f; PY.page = 1; SEL.cd.clear(); paintPay(); },
  'code-del': el => run(null, async () => {
    if (!(await confirmBox('Hapus kode ' + el.dataset.k + '?', 'Hapus kode', true))) return;
    await api('codeDelete', { kode: el.dataset.k }); await refreshCodes(); toast('Kode dihapus.', 'success');
  }),
  sel: el => { const set = SEL[el.dataset.g], id = el.dataset.id; if (set.has(id)) set.delete(id); else set.add(id); if (el.dataset.g === 'ex') uxPaint(); else if (el.dataset.g === 'st') { adminBody(studentsShell(cache.slist.data)); paintStudents(); } else if (el.dataset.g === 'kp') { adminBody(cardShell()); paintCards(); } else if (el.dataset.g === 'bk') paintBank(); else paintPay(); },
  'kp-view': el => run(el, async () => { await needCfg(); const st = cache.slist.data.find(x => x.id === el.dataset.id); if (!st) return; openModal({ title: 'Kartu pembayaran les (kosong)', wide: true, body: kpHtml(st, KP.y), foot: '<button class="btn btn-ghost" data-act="modal-close">Tutup</button><button class="btn btn-pri" data-act="kp-print" data-id="' + esc(st.id) + '">' + ico('print', 'sm') + 'Cetak / Simpan PDF</button>' }); }),
  'kp-pay': el => run(el, async () => { await needCfg(); kpPayModal(el.dataset.id); }),
  'kp-pay-print': () => { const ns = $$('#modal .kpm:checked').map(x => num(x.dataset.n)); if (!ns.length) { toast('Pilih minimal satu bulan.', 'error'); return; } kpPrint([val('kpm-id')], ns); },
  'kp-print': el => kpPrint([el.dataset.id]),
  'kp-print-sel': () => kpPrint(Array.from(SEL.kp)),
  'kp-addr-save': el => run(el, async () => { const v = val('kp-addr').trim(); await api('configSave', { values: { ALAMAT: v } }); if (cache.cfg && cache.cfg.data) cache.cfg.data.ALAMAT = v; bust('cfg'); toast('Alamat tersimpan.', 'success'); }),
  'sel-all': el => {
    const g = el.dataset.g, set = SEL[g];
    if (g === 'ex') { const ids = uxPage().shown.map(e => e.id); if (ids.every(i => set.has(i))) ids.forEach(i => set.delete(i)); else ids.forEach(i => set.add(i)); uxPaint(); }
    else if (g === 'bk') { const ids = bankPage().shown.map(x => x.id); if (ids.every(i => set.has(i))) ids.forEach(i => set.delete(i)); else ids.forEach(i => set.add(i)); paintBank(); }
    else if (g === 'kp') { const ids = kpList().map(x => x.id); if (ids.every(i => set.has(i))) ids.forEach(i => set.delete(i)); else ids.forEach(i => set.add(i)); adminBody(cardShell()); paintCards(); }
    else if (g === 'st') { const ids = stuList().map(s => s.id); if (ids.every(i => set.has(i))) ids.forEach(i => set.delete(i)); else ids.forEach(i => set.add(i)); adminBody(studentsShell(cache.slist.data)); paintStudents(); }
    else { const ids = $$('[data-act="sel"][data-g="' + g + '"]').map(x => x.dataset.id); if (ids.every(i => set.has(i))) ids.forEach(i => set.delete(i)); else ids.forEach(i => set.add(i)); paintPay(); }
  },
  'stu-del-sel': el => run(el, async () => {
    const ids = Array.from(SEL.st); if (!ids.length) return;
    if (!(await confirmBox('Hapus <b>' + ids.length + '</b> siswa terpilih beserta data absensi, tagihan, dan testimoninya? Tindakan ini tidak dapat dibatalkan.', 'Hapus terpilih', true, 'Hapus siswa terpilih?'))) return;
    const d = await api('studentDelete', { ids: ids }); SEL.st.clear(); bust('slist'); bust('adash'); bust('att:'); bust('blist'); bust('pub'); toast(d.deleted + ' siswa dihapus.', 'success'); aStudents();
  }),
  'stu-del-all': el => run(el, async () => {
    if (!(await confirmBox('Hapus <b>SELURUH</b> data siswa beserta absensi, tagihan, dan testimoninya? Akun admin tidak terhapus. Tindakan ini tidak dapat dibatalkan.', 'Hapus semua siswa', true, 'Hapus seluruh siswa?'))) return;
    const d = await api('studentDelete', { all: true }); SEL.st.clear(); bust('slist'); bust('adash'); bust('att:'); bust('blist'); bust('pub'); toast(d.deleted + ' siswa dihapus.', 'success'); aStudents();
  }),
  'ex-del-sel': el => run(el, async () => {
    const ids = Array.from(SEL.ex); if (!ids.length) return;
    if (!(await confirmBox('Hapus <b>' + ids.length + '</b> ujian terpilih beserta seluruh soalnya? Tindakan ini tidak dapat dibatalkan.', 'Hapus terpilih', true, 'Hapus ujian terpilih?'))) return;
    const d = await api('examDelete', { ids: ids }); SEL.ex.clear(); bust('xlist'); bust('ql:'); bust('pub'); bust('sdash'); toast(d.deleted + ' ujian dihapus.', 'success'); go('a-exams');
  }),
  'code-del-sel': el => run(el, async () => {
    const ks = Array.from(SEL.cd); if (!ks.length) return;
    if (!(await confirmBox('Hapus <b>' + ks.length + '</b> kode redeem terpilih?', 'Hapus terpilih', true, 'Hapus kode terpilih?'))) return;
    let n = 0; for (let i = 0; i < ks.length; i += 150) { const d = await api('codeDelete', { kode: ks.slice(i, i + 150) }); n += d.deleted; }
    SEL.cd.clear(); await refreshCodes(); toast(n + ' kode dihapus.', 'success');
  }),
  'code-del-used': el => run(el, async () => {
    if (!(await confirmBox('Hapus semua kode yang sudah terpakai? Riwayat pemakaian kode ikut terhapus.', 'Hapus semua', true))) return;
    const d = await api('codeDelete', { mode: 'used' }); await refreshCodes(); toast(d.deleted + ' kode terpakai dihapus.', 'success');
  }),
  'vc-new': () => voucherModal(),
  'vc-new-do': el => run(el, voucherCreate),
  'vc-f': el => { VC.f = el.dataset.f; VC.n = 30; paintVoucher(); },
  'vc-more': () => { VC.n += 30; paintVoucher(); },
  'vc-del': el => run(null, async () => {
    if (!(await confirmBox('Hapus voucher ' + el.dataset.k + '?', 'Hapus voucher', true))) return;
    await api('voucherDelete', { kode: el.dataset.k }); bust('vlist'); aVoucher(); toast('Voucher dihapus.', 'success');
  }),
  'vc-del-used': el => run(el, async () => {
    if (!(await confirmBox('Hapus semua voucher yang sudah terpakai?', 'Hapus semua', true))) return;
    const d = await api('voucherDelete', { mode: 'used' }); bust('vlist'); aVoucher(); toast(d.deleted + ' voucher terpakai dihapus.', 'success');
  }),
  'bill-reject': el => billRejectModal(el.dataset.id),
  'bill-reject-do': el => run(el, async () => {
    await api('billingReject', { id: val('br-id'), catatan: val('br-c').trim() });
    bust('blist'); bust('adash'); closeModal(); toast('Bukti ditolak. Siswa dapat mengunggah ulang.', 'info'); aBilling();
  }),
  'vc-check': el => run(el, checkVoucher),
  'code-gen': el => run(el, codeGenModal),
  'code-gen-do': el => run(el, genCodes),
  /* admin: beranda */
  'star': el => { const b = el.closest('.star-pick'), n = num(el.dataset.n); b.dataset.n = n; b.querySelectorAll('button').forEach(x => x.classList.toggle('on', num(x.dataset.n) <= n)); },
  'testi-save': el => run(el, async () => {
    if (val('ts-i').trim().length < 10) { mark('ts-i', true); toast('Tulis minimal 10 karakter.', 'error'); return; }
    const n = num($('#ts-st').dataset.n); if (n < 1) { toast('Pilih jumlah bintang 1 sampai 5.', 'error'); return; }
    await api('testiSave', { isi: val('ts-i'), bintang: n }); bust('sdash'); S.pub = null; ls.del('pf_pub'); toast('Terima kasih! Testimoni terkirim dan menunggu persetujuan admin.', 'success'); window.scrollTo({ top: 0, behavior: 'smooth' }); pageDash();
  }),
  'testi-del': el => run(el, async () => {
    if (!(await confirmBox('Hapus testimoni Anda dari beranda?', 'Hapus', true))) return;
    await api('testiDelete', {}); bust('sdash'); S.pub = null; ls.del('pf_pub'); toast('Testimoni dihapus.', 'success'); pageDash();
  }),
  'testi-vis': el => run(el, async () => { await api('testiAdmin', { id: el.dataset.id, aktif: el.dataset.v === '1' }); bust('tlist'); aHome(); toast(el.dataset.v === '1' ? 'Testimoni disetujui dan tampil di beranda.' : 'Testimoni disembunyikan.', 'success'); }),
  'testi-rm': el => run(el, async () => {
    if (!(await confirmBox('Hapus testimoni ini?', 'Hapus', true))) return;
    await api('testiAdmin', { id: el.dataset.id, hapus: true }); bust('tlist'); aHome(); toast('Testimoni dihapus.', 'success');
  }),
  'ct-edit': el => contentModal(el.dataset.t, el.dataset.id),
  'ct-save': el => run(el, saveContent),
  'ct-del': el => run(null, () => del('Hapus item ini dari beranda?', 'Hapus', 'contentDelete', el.dataset.id, () => { bust('ctlist'); bust('pub'); S.pub = null; ls.del('pf_pub'); aHome(); })),
  'cfg-save': el => run(el, saveConfig),
  'nt-save': el => run(el, async () => {
    const t = (document.getElementById('nt-token') || {}).value || '';
    if (t.trim()) await api('notifTokenSave', { token: t.trim() });
    await api('configSave', { values: { NOTIF_WA_AKTIF: val('nt-on'), NOTIF_WA_ADMIN: val('nt-adm'), NOTIF_WA_PENGGUNA: val('nt-usr') } });
    bust('cfg'); bust('pub'); S.pub = null; ls.del('pf_pub'); cache.cfg = { data: await api('configGet', {}) }; toast('Pengaturan notifikasi tersimpan.', 'success'); aHome();
  }),
  'nt-test': el => run(el, async () => { await api('notifTest', {}); toast('Pesan uji dikirim ke WhatsApp admin. Cek HP Anda.', 'success'); }),
  /* pratinjau ujian */
  'ex-preview': el => {
    const e = cache.xlist && cache.xlist.data.find(x => x.id === el.dataset.id);
    if (e && !e.jumlahSoal) { toast('Ujian ini belum punya soal. Klik Soal untuk mengambil dari Bank Soal.', 'warn'); return; }
    return run(el, () => openPreview({ id: el.dataset.id, title: e ? e.judul : 'Pratinjau ujian' }));
  },
  'eq-pv': el => run(el, () => openPreview({ id: QE.exam.id, title: QE.exam.judul })),
  'qe-pv-full': () => openPreview({ draft: draftPreviewData(), title: 'Pratinjau soal (belum disimpan)' }),
  'pv-dev': el => { PV.dev = el.dataset.d; ls.set('pf_pvdev', PV.dev); const f = $('#pvx-fr'); if (f) f.className = 'pvx-frame ' + PV.dev; $$('[data-act="pv-dev"]').forEach(b => { const on = b.dataset.d === PV.dev; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); },
  'pv-restart': el => run(el, pvRestart),
  'pv-close': () => pvClose(),
  /* soal ujian: urutan */
  'wc-jump': el => { const g = document.getElementById('wcg-' + el.dataset.id); if (g) { g.scrollIntoView({ behavior: 'smooth', block: 'start' }); g.classList.add('flash'); setTimeout(() => g.classList.remove('flash'), 1400); } },
  'eq-mv': el => eqMove(el.dataset.k, num(el.dataset.i), num(el.dataset.d)),
  /* wacana */
  'bk-tab': el => { KB.tab = el.dataset.t; if (cache.bk) { adminBody(bankShell(cache.bk.data.questions)); paintBank(); } },
  'wc-show': el => { Object.assign(KB, { tab: 'soal', q: '', j: '', t: '', k: '', u: '', w: el.dataset.id, page: 1 }); adminBody(bankShell(cache.bk.data.questions)); paintBank(); },
  'wc-add': () => go('a-bq', { id: '', wcNew: '1' }),
  'wc-addq': el => go('a-bq', { id: '', wc: el.dataset.id }),
  'wc-open': el => go('a-bq', { id: el.dataset.q || '', wc: el.dataset.id, wcEdit: '1' }),
  'wc-del': el => run(el, () => wcDelete(el.dataset.id)),
  'wc-new': () => { syncWed(); QE.wed = { id: '', judul: wcSuggest(QE.wl), isi: '' }; QE.autoWc = false; QE.dirty = true; paintWc(); paintPreview(); const t = $('#qe-wc-isi'); if (t) t.focus(); },
  'wc-edit': () => { const w = wcFind(QE.wl, QE.wid); if (!w) return; QE.wed = { id: w.id, judul: w.judul, isi: w.isi }; QE.autoWc = false; paintWc(); paintPreview(); const t = $('#qe-wc-isi'); if (t) t.focus(); },
  'wc-cancel': () => { QE.wed = null; paintWc(); paintPreview(); },
  'wc-save': el => run(el, () => wcSaveInline(false))
};

/* ---------- METODE PEMBAYARAN: QRIS dinamis + rekening transfer ---------- */
function qrisSiap() { const c = (cache.cfg && cache.cfg.data) || (S.pub && S.pub.cfg) || {}; return !!(c.QRIS_PAYLOAD && QRIS.info(c.QRIS_PAYLOAD).ok); }
function metodeHtml() {
  const c = cache.cfg && cache.cfg.data;
  if (!c) return skel(2, 140);
  const pl = c.QRIS_PAYLOAD || '', url = c.QRIS_URL || '', inf = pl ? QRIS.info(pl) : null, on = !!(inf && inf.ok);
  const h3 = (icon, t, extra) => '<h3 class="row gap-s wrapf" style="font-size:17px;margin-bottom:4px">' + ico(icon) + t + (extra || '') + '</h3>';
  const st = on ? chip('Dinamis aktif', 'green') : (url ? chip('Masih statis', 'amber') : chip('Belum diatur', 'gray'));
  let qr = h3('qr_code_2', 'QRIS pembayaran', st);
  if (on) {
    qr += '<p class="sm muted" style="margin-bottom:14px">Setiap pembeli mendapat QR yang nominalnya sudah terisi sesuai total: akses ujian, tambahan pembahasan, paket bundling, potongan voucher, dan tagihan les siswa.</p>' +
      '<div class="sig-card"><div class="sig-pv">' + (url ? '<img src="' + esc(url) + '" alt="QRIS">' : ico('qr_code_2', 'lg')) + '</div><div class="grow"><b>' + esc(inf.nama) + '</b><div class="xs muted">' + esc(inf.kota || '-') + (inf.nmid ? ' &bull; NMID ' + esc(inf.nmid) : '') + '</div>' +
      '<div class="row gap-s wrapf" style="margin-top:10px"><button class="btn btn-sec s" data-act="qr-pick">' + ico('upload', 'sm') + 'Ganti QRIS</button><button class="btn btn-ghost s" style="color:var(--r-tx)" data-act="qr-del">' + ico('delete', 'sm') + 'Hapus</button></div></div></div>';
  } else {
    qr += (url ? '<div class="note" style="margin:10px 0 14px;background:var(--a-bg);color:var(--a-tx)">' + ico('warning') + '<span>QRIS lama tersimpan sebagai gambar saja, jadi pembeli masih mengetik nominal sendiri. Unggah ulang <b>gambar QRIS asli</b> agar nominal terisi otomatis.</span></div>'
      : '<p class="sm muted" style="margin-bottom:14px">Unggah gambar QRIS statis dari aplikasi merchant Anda (GoBiz, DANA Bisnis, ShopeePay, m-banking, dan lainnya). Sistem membaca isi QR-nya, lalu membuatkan QR bernominal untuk setiap pembeli.</p>') +
      '<div class="row gap-s wrapf"><button class="btn btn-pri" data-act="qr-pick">' + ico('upload', 'sm') + 'Unggah gambar QRIS</button>' + (url ? '<button class="btn btn-ghost s" style="color:var(--r-tx)" data-act="qr-del">' + ico('delete', 'sm') + 'Hapus QRIS lama</button>' : '') + '</div>';
  }
  qr += '<details class="qr-alt"><summary class="sm">Gambar tidak terbaca? Tempel teks QRIS</summary><p class="xs muted" style="margin:8px 0">Scan QRIS Anda memakai aplikasi pembaca QR biasa (bukan aplikasi pembayaran), salin teks yang diawali <code>000201</code>, lalu tempel di sini. Gambar QRIS yang sudah tersimpan tidak berubah.</p><textarea class="inp" id="qr-txt" rows="3" spellcheck="false" placeholder="00020101021126..."></textarea><button class="btn btn-sec s" style="margin-top:8px" data-act="qr-paste">' + ico('check', 'sm') + 'Periksa &amp; simpan teks</button></details>';
  const uji = h3('qr_code_scanner', 'Uji sebelum dipakai') + '<p class="sm muted" style="margin-bottom:12px">Buat QR bernominal kecil, scan dengan HP, pastikan nominalnya muncul sendiri, lalu batalkan di aplikasi (tidak perlu membayar). Coba di dua atau tiga aplikasi berbeda.</p>' +
    (on ? '<div class="row gap-s wrapf" style="margin-bottom:12px"><input class="inp" id="qt-n" type="number" min="1" step="1" value="1000" style="max-width:170px" data-enter="qr-test" aria-label="Nominal uji"><button class="btn btn-sec" data-act="qr-test">' + ico('qr_code_2', 'sm') + 'Buat QR uji</button></div>' +
      '<div class="qris-card qd" style="max-width:340px"><div class="qd-img" id="qt-qimg"><span class="xs" style="color:#64748B">QR uji tampil di sini.</span></div><button type="button" class="btn btn-sec s" data-act="qris-dl" data-p="qt" disabled>' + ico('download', 'sm') + 'Simpan QR</button></div>'
      : '<div class="note">' + ico('info') + '<span>Aktifkan QRIS dinamis dulu di kartu sebelah.</span></div>');
  const bank = h3('account_balance', 'Transfer bank') + '<p class="sm muted" style="margin-bottom:10px">Petunjuk yang tampil di tab Transfer BCA (form beli dan tagihan). Tulis <code>**teks**</code> untuk huruf tebal. Sama dengan isian di Pengaturan Beranda.</p>' +
    '<textarea class="inp" id="pm-bank" rows="3" maxlength="500">' + esc(c.BANK_INFO || '') + '</textarea><button class="btn btn-pri" style="margin-top:10px" data-act="pm-bank-save">' + ico('save', 'sm') + 'Simpan rekening</button>';
  const cara = h3('fact_check', 'Cara verifikasi pembayaran QRIS') + '<ol class="sm pm-steps"><li>Buka tab <b>Verifikasi Pembayaran</b>. Lihat nominal, ID transaksi, tanggal, dan jam yang diisi pembeli.</li><li>Cocokkan dengan riwayat transaksi di aplikasi merchant QRIS Anda. Nominal harus sama persis.</li><li>Bila cocok, klik <b>Setujui</b>. Kode akses dibuat dan dikirim otomatis.</li></ol>' +
    '<p class="xs muted">Tanpa payment gateway tidak ada konfirmasi otomatis dari bank. QR dinamis memastikan pembeli membayar nominal yang benar, sedangkan keputusan menyetujui tetap di tangan admin.</p>';
  const col = (x, y) => '<div style="display:grid;gap:20px;min-width:0"><div class="glass pad">' + x + '</div><div class="glass pad">' + y + '</div></div>';
  return '<div id="pm-set" class="grid g2" style="align-items:start;gap:20px">' + col(qr, bank) + col(uji, cara) + '</div>';
}
async function pmCfgRefresh() {
  cache.cfg = { data: await api('configGet', {}), t: Date.now() };
  const c = cache.cfg.data;
  if (S.pub && S.pub.cfg) { ['QRIS_PAYLOAD', 'QRIS_URL', 'BANK_INFO'].forEach(k => { S.pub.cfg[k] = c[k] || ''; }); ls.setJ('pf_pub', S.pub); }
  bust('pub'); bust('sdash');
  if (S.route === 'a-pay' && PY.tab === 'metode') { adminBody(payShell()); paintPay(); }
}
function qrConfirm(inf, extra) {
  return confirmBox('QRIS terbaca atas nama <b>' + esc(inf.nama) + '</b>' + (inf.kota ? ', ' + esc(inf.kota) : '') + (inf.nmid ? '<br><span class="xs muted">NMID ' + esc(inf.nmid) + '</span>' : '') +
    (inf.dinamis ? '<br><br><span class="xs muted">QR ini sudah bernominal. Sistem menyimpan versi tanpa nominal agar bisa dipakai untuk semua harga.</span>' : '') +
    '<br><br>Pastikan nama merchant ini milik Anda, karena uang pembeli masuk ke merchant tersebut.' + (extra || ''), 'Ya, gunakan QRIS ini', false, 'Konfirmasi QRIS');
}
function qrPick(btn) {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/png,image/jpeg,image/webp';
  inp.onchange = () => {
    const f = inp.files && inp.files[0]; if (!f) return;
    run(btn, async () => {
      const inf = QRIS.info(await qrisDecodeFile(f));
      if (!inf.ok) throw new Error(inf.err);
      const img = await readImage(f, 1100);
      if (!(await qrConfirm(inf))) return;
      await api('qrisSave', { payload: inf.payload, data: img.data, name: img.name, mime: img.mime });
      await pmCfgRefresh(); toast('QRIS dinamis aktif. Buat QR uji untuk memastikan.', 'success');
    });
  };
  inp.click();
}
async function qrPaste() {
  const inf = QRIS.info(val('qr-txt'));
  if (!inf.ok) { mark('qr-txt', true); throw new Error(inf.err); }
  if (!(await qrConfirm(inf))) return;
  await api('qrisSave', { payload: inf.payload });
  await pmCfgRefresh(); toast('Teks QRIS tersimpan. QRIS dinamis aktif.', 'success');
}
async function qrDel() {
  if (!(await confirmBox('Hapus QRIS? Pembeli hanya akan melihat opsi Transfer BCA sampai QRIS diunggah lagi.', 'Hapus QRIS', true))) return;
  await api('qrisSave', { hapus: true });
  await pmCfgRefresh(); toast('QRIS dihapus.', 'success');
}
function qrTest() {
  const n = Math.round(num(val('qt-n')));
  if (!mark('qt-n', n < 1)) { toast('Isi nominal minimal Rp 1.', 'error'); return; }
  qrisPaint('qt', n, cache.cfg && cache.cfg.data && cache.cfg.data.QRIS_PAYLOAD);
}
async function pmBankSave() {
  await api('configSave', { values: { BANK_INFO: val('pm-bank') } });
  await pmCfgRefresh(); toast('Petunjuk transfer bank tersimpan.', 'success');
}

async function refreshCodes() {
  bust('clist'); bust('adash');
  const c = await api('codesList', {}, { silent: true }); cache.clist = { data: c };
  if (S.route === 'a-pay') { adminBody(payShell()); paintPay(); }
}

document.addEventListener('click', ev => {
  const el = ev.target.closest('[data-act]'); if (!el) return;
  const a = el.dataset.act;
  let fn = ACT[a];
  if (!fn && a.indexOf('retry') === 0) fn = () => { bust(''); go(S.route, S.params); };
  if (!fn) return;
  if (el.tagName === 'A' && !el.getAttribute('href')) ev.preventDefault();
  if (el.tagName === 'A' && el.getAttribute('href') === 'javascript:void(0)') ev.preventDefault();
  try { const r = fn(el, ev); if (r && r.catch) r.catch(e => toast(e.message || 'Terjadi kesalahan.', 'error')); }
  catch (e) { toast(e.message || 'Terjadi kesalahan.', 'error'); if (window.console) console.error(e); }
});
/* Enter pada input bertanda data-enter */
document.addEventListener('keydown', ev => {
  if (ev.key === 'Escape' && $('#modal').classList.contains('open')) { closeModal(); return; }
  if (ev.key === 'Escape' && $('#pvx.open')) { pvClose(); return; }
  if (ev.key !== 'Enter' || ev.isComposing) return;
  const el = ev.target.closest && ev.target.closest('[data-enter]');
  if (el && ACT[el.dataset.enter]) { ev.preventDefault(); ACT[el.dataset.enter]($('[data-act="' + el.dataset.enter + '"]') || el, ev); }
});
/* form login */
document.addEventListener('submit', ev => {
  const f = ev.target.closest('[data-submit]'); if (!f) return;
  ev.preventDefault();
  if (f.dataset.submit === 'login') run($('#lg-btn'), () => doLogin());
});

/* ---------- input & filter ---------- */
const exSearch = debounce(() => refreshExGrid(), 150);
const payPaintD = debounce(() => paintPay(), 120);
const uxPaintD = debounce(() => uxPaint(), 120);
const stuPaint = debounce(() => paintStudents(), 120);
const billPaint = debounce(() => paintBilling(), 120);
/** URL halaman hosting gambar (bukan berkas gambar) di kolom editor: minta server mengunduhnya ke Drive, lalu ganti barisnya. */
function resolveImgField(t) {
  const need = String(t.value || '').split('\n').some(l => { const x = l.trim(); return /^https?:\/\/[^\s<>"']+$/i.test(x) && !isImgUrl(x); });
  if (!need) return;
  const orig = t.value;
  api('imageResolve', { text: orig }).then(d => {
    if (!d || !d.berubah || t.value !== orig) { if (d && !d.berubah) toast('Tautan tidak berisi gambar yang bisa diambil. Gunakan tautan langsung ke berkas gambar (.jpg/.png) atau tombol Sisipkan gambar.', 'info'); return; }
    t.value = d.text; QE.dirty = true; paintPreview(); toast('Gambar dari tautan sudah disimpan dan tampil di pratinjau.', 'success');
  }).catch(e => toast(e.message || 'Gagal memproses tautan gambar.', 'error'));
}
const kpPaintD = debounce(() => paintCards(), 120);
const bkPaintD = debounce(() => paintBank(), 120);
const bpPaintD = debounce(() => paintPick(), 120);
document.addEventListener('input', ev => {
  const t = ev.target, id = t.id || '';
  if (id === 'ex-q') { S.f.q = t.value; S.f.n = CAT_N; exSearch(); }
  else if (id === 'ex-j') mapelHint();
  else if (id === 'ux-q') { XF.q = t.value; XF.page = 1; uxPaintD(); }
  else if (id === 'py-q') { PY.q = t.value; PY.ppage = 1; payPaintD(); }
  else if (id === 'cd-q') { PY.cq = t.value; PY.page = 1; payPaintD(); }
  else if (id === 'px-q') { XF.pq = t.value; const g = $('#px-grid'); if (g) g.innerHTML = paketGrid(); }
  else if (id === 'pk-q') paketCari(t.value);
  else if (id === 'sx-q') { S.st.xq = t.value; S.st.xn = CAT_N; sxPaint(); }
  else if (id === 'sf-q') { SF.q = t.value; stuPaint(); }
  else if (id === 'bf-q') { BF.q = t.value; billPaint(); }
  else if (id === 'kp-q') { KP.q = t.value; kpPaintD(); }
  else if (id === 'bk-kq') bankKatCari(t);
  else if (id === 'bk-q') { KB.q = t.value; KB.page = 1; bkPaintD(); }
  else if (id === 'bp-q') { BP.q = t.value; BP.n = 40; bpPaintD(); }
  else if (id === 'redeem-code') { const p = t.selectionStart; t.value = t.value.toUpperCase(); try { t.setSelectionRange(p, p); } catch (e) { /* abaikan */ } }
  else if (id === 'ts-i') { const n = $('#ts-n'); if (n) n.textContent = t.value.length; }
  else if (id === 'cp-i') t.value = t.value.toUpperCase();
  else if (id === 'ct-uk') { const o = $('#ct-ukv'); if (o) o.textContent = t.value + '%'; }
  else if (id === 'by-v') { t.value = t.value.toUpperCase(); if (BUYV && BUYV.kode !== t.value.trim()) { BUYV = null; $('#by-price').textContent = rp(buyBase()); pmSync(); $('#by-vr').textContent = ''; } }
  else if (id === 'bc-dk-n' || id === 'be-dk-n') { bcTotal(); beTotal(); }
  else if (id === 'bc-spp' || (t.classList && t.classList.contains('bx-n'))) { bcTotal(); beTotal(); }
  else if (t.dataset && t.dataset.bind === 'at-note') { const r = AT.rows[num(t.dataset.i)]; if (r) r.catatan = t.value; }
  else if (/^qe-s-\d+$/.test(id) && QE.st[num(id.slice(5))]) { QE.st[num(id.slice(5))].t = t.value; QE.dirty = true; paintPreview(); }
  else if (id === 'qe-wc-isi' || id === 'qe-wc-nama') { syncWed(); QE.dirty = true; paintPreview(); }
  else if (id.indexOf('qe-') === 0 && $('#qe-teks')) { QE.dirty = true; paintPreview(); }
  if (t.classList && t.classList.contains('err')) t.classList.remove('err');
});
document.addEventListener('focusin', ev => { const id = ev.target.id || ''; if (/^qe-(wc-isi|teks|pemb|o[A-E])$/.test(id)) QE.focus = id; });
document.addEventListener('change', ev => {
  const t = ev.target, id = t.id || '';
  if (id === 'cd-size') { PY.size = num(t.value) || 15; PY.page = PY.ppage = 1; paintPay(); }
  else if (id === 'pst-sec') {
    const v = String(Math.min(10, Math.max(2, num(t.value) || 5)));
    api('configSave', { values: { POSTER_DETIK: v } }).then(() => { if (cache.cfg && cache.cfg.data) cache.cfg.data.POSTER_DETIK = v; if (S.pub && S.pub.cfg) S.pub.cfg.POSTER_DETIK = v; bust('pub'); ls.del('pf_pub'); toast('Slideshow poster: ganti setiap ' + v + ' detik.', 'success'); }).catch(e => toast(e.message, 'error'));
  }
  else if (id === 'tst-sec') {
    const v = String(Math.min(10, Math.max(2, num(t.value) || 5)));
    api('configSave', { values: { TESTI_DETIK: v } }).then(() => { if (cache.cfg && cache.cfg.data) cache.cfg.data.TESTI_DETIK = v; if (S.pub && S.pub.cfg) S.pub.cfg.TESTI_DETIK = v; bust('pub'); ls.del('pf_pub'); toast('Slideshow testimoni: ganti setiap ' + v + ' detik.', 'success'); }).catch(e => toast(e.message, 'error'));
  }
  else if (id === 'rs-tm' || id === 'bp-tm') trfSync();
  else if (/^qe-(teks|pemb|o[A-E]|wc-isi)$/.test(id)) resolveImgField(t);
  else if (id === 'kp-y') { KP.y = t.value; }
  else if (/^bk-[tuws]$/.test(id)) { KB[id.slice(3)] = t.value; KB.page = 1; paintBank(); }
  else if (id === 'qe-nk') { QE.navK = t.value; paintQE(); }
  else if (id === 'bk-pp') { KB.pp = [10, 15, 20, 30].indexOf(num(t.value)) > -1 ? num(t.value) : 10; KB.page = 1; ls.set('pf_kb_pp', String(KB.pp)); paintBank(); }
  else if (/^bp-[jtkw]$/.test(id)) { BP[id.slice(3)] = t.value; BP.n = 40; paintPick(); }
  else if (id === 'py-u' || id === 'py-s') { PY[id.slice(3)] = t.value; PY.ppage = 1; paintPay(); }
  else if (id === 'cd-u') { PY.cu = t.value; PY.page = 1; paintPay(); }
  else if (/^ux-(ak|st|s)$/.test(id)) { XF[id.slice(3)] = t.value; XF.page = 1; uxPaint(); }
  else if (t.name === 'kd-m') kdSync();
  else if (t.classList.contains('pk-ex')) paketSum();
  else if (id === 'ex-ak') { S.f.ak = t.value; S.f.n = CAT_N; refreshExGrid(); }
  else if (id === 'sx-s') { S.st.xs = t.value; S.st.xn = CAT_N; sxPaint(); }
  else if (id === 'ex-sort') { S.f.sort = t.value; refreshExGrid(); }
  else if (id === 'sf-j') { SF.j = t.value; paintStudents(); }
  else if (id === 'sf-s') { SF.st = t.value; paintStudents(); }
  else if (id === 'bf-b') { BF.bulan = t.value; paintBilling(); }
  else if (id === 'bf-s') { BF.st = t.value; paintBilling(); }
  else if (id === 'at-d') { if (t.value) { AT.tanggal = t.value; loadAtt(); } }
  else if (id === 'at-j') { AT.j = t.value; loadAtt(); }
  else if (id === 'at-k') { AT.k = t.value.trim(); loadAtt(); }
  else if (id === 'rc-b') { if (t.value) { AT.bulan = t.value; loadRecap(); } }
  else if (id === 'st-j') { $('#st-k').innerHTML = kelasOpts(t.value, ''); $('#st-pw').classList.toggle('hide', t.value !== 'SMA'); if (t.value !== 'SMA') $('#st-pr').value = ''; }
  else if (id === 'ex-t') { $('#ex-prw').classList.toggle('hide', t.value.split('|')[1] !== 'SMA'); }
  else if (id === 'ex-p') { const w = $('#ex-hpw'); if (w) w.style.display = t.value === 'beli' ? '' : 'none'; }
  else if (id === 'by-pb') { buyRefresh(); }
  else if (id === 'ex-a') { const w = $('#ex-hw'); if (w) w.style.display = t.value === 'berbayar' ? '' : 'none'; const h = $('#ex-ah'); if (h) h.textContent = AKSES_HINT[t.value] || ''; }
  else if (id === 'qe-wc') { QE.wid = t.value; QE.autoWc = false; QE.dirty = true; paintWc(); paintPreview(); }
  else if (id === 'qe-tipe') { QE.tipe = t.value === 'bs' ? 'bs' : (t.value === 'ganda' ? 'ganda' : 'tunggal'); if (QE.tipe === 'bs' && !QE.st.length) QE.st = [{ t: '', k: '' }, { t: '', k: '' }, { t: '', k: '' }]; if (QE.tipe === 'tunggal' && QE.keys.length > 1) QE.keys = [QE.keys[0]]; QE.dirty = true; paintQE(); }
  else if (id === 'bc-dk-t' || id === 'be-dk-t') { bcTotal(); beTotal(); }
  else if (id === 'bc-b-m' || id === 'bc-b-y') { const l = $('#bc-b-lbl'); if (l) l.textContent = monthLabel(getMonth('bc-b')); }
  else if (id === 'bc-s') { const o = t.options[t.selectedIndex]; $('#bc-spp').value = o ? o.dataset.spp : ''; bcTotal(); }
  else if (id === 'rs-f' || id === 'by-f' || id === 'bp-f') {
    const f = t.files && t.files[0]; if (!f) return; const pf = id.slice(0, 2);
    readImage(f, 1200).then(img => proofShow(pf, img)).catch(e => { proofClear(pf); toast(e.message, 'error'); });
  }
});
/* peringatan bila menutup tab saat ujian berlangsung */
window.addEventListener('beforeunload', ev => { if ((C && !C.finishing && !C.preview && S.route === 'exam') || (QE.dirty && S.route === 'a-bq')) { ev.preventDefault(); ev.returnValue = ''; } });
window.addEventListener('online', () => { if (C && C.dirty) flushSave(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && C && C.dirty) flushSave(); else resync(false); });

/* ---------- sinkronisasi otomatis dengan database ---------- */
let lastSync = Date.now();
/** Muat ulang data halaman yang sedang dibuka (tampilan lama tetap tampil, diganti hanya bila data berubah). */
function resync(force) {
  if (PVM || document.hidden || !S.route) return;
  const now = Date.now(); if (!force && now - lastSync < 3000) return; lastSync = now;
  if (['exam', 'login', 'a-acc', 'a-bq', 'a-home'].indexOf(S.route) > -1 || $('#modal').classList.contains('open')) return; /* halaman editor tidak pernah digambar ulang otomatis */
  if (QE.dirty && S.route === 'a-q') return;
  if (S.route === 'a-pay' && PY.tab === 'metode') return;
  const ae = document.activeElement;
  if (ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName) && !ae.closest('#modal')) return;
  if (S.user && S.user.role === 'admin') swr('adash', 'adminDash', {}, d => setPending(d.pembayaran.count, d.tagihanVerif && d.tagihanVerif.count)).catch(() => {});
  try { PAGES[S.route](); } catch (e) { /* abaikan */ }
}
window.addEventListener('focus', () => resync(false));
window.addEventListener('online', () => resync(true));
setInterval(() => resync(true), 60000);

/** Siapkan data halaman lain di latar belakang agar perpindahan menu terasa instan. */
function prefetch() {
  if (!S.user) return;
  if (S.user.role !== 'admin') { if (!cache.pub) setTimeout(() => api('publicData', {}, { silent: true }).then(d => { if (!cache.pub) cache.pub = { data: d, t: Date.now() }; }).catch(() => {}), 600); return; }
  /* satu panggilan server mengisi cache semua menu admin → perpindahan menu instan */
  setTimeout(() => {
    if (!S.user) return;
    const ambilBank = () => { if (!cache.bk) api('bankList', {}, { silent: true }).then(d => { if (!cache.bk) cache.bk = { data: d, t: Date.now() }; }).catch(() => {}); };
    if (cache.slist && cache.blist) { ambilBank(); return; }
    api('adminBootstrap', {}, { silent: true }).then(d => {
      Object.keys(d || {}).forEach(k => { if (d[k] !== null && !cache[k]) cache[k] = { data: d[k], t: Date.now() }; });
      ambilBank();
    }).catch(() => {});
  }, 300);
}

/* ---------- boot ---------- */
async function boot() {
  if (PVM) { const t = ls.get('pf_theme'); applyTheme(t || 'light'); $('#loadbar').classList.remove('on'); bootPreview(); return; }
  warmServer();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { /* abaikan */ });
  ['pf_nama', 'pf_wa', 'pf_pay', 'pf_last_res'].forEach(k => ls.del(k)); /* hapus riwayat isian lama */
  const saved = ls.get('pf_theme');
  applyTheme(saved || (window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
  $('#loadbar').classList.remove('on');
  /* lanjutkan ujian yang sedang berjalan (peserta umum maupun siswa) */
  if (ls.getJ('pf_active')) {
    if (S.token) { try { const m = await api('me', {}, { silent: true }); S.user = m.user; } catch (e) { S.token = ''; tok.clear(); } }
    go('exam'); return;
  }
  /* pulihkan sesi + halaman terakhir agar F5 tidak kembali ke awal */
  const last = ls.getJ('pf_route') || {};
  if (S.token) {
    let meC = null; try { meC = JSON.parse(sessionStorage.getItem('pf_me') || 'null'); } catch (e) { /* abaikan */ }
    if (meC) {
      /* F5 tanpa menunggu: pakai data tersimpan, validasi sesi diam-diam di latar */
      S.user = meC; restoreCache(meC.id);
      api('me', {}, { silent: true }).then(m => { S.user = m.user; try { sessionStorage.setItem('pf_me', JSON.stringify(m.user)); } catch (e) { /* abaikan */ } }).catch(() => { /* sesi berakhir ditangani api() */ });
    } else {
      $('#loadbar').classList.add('on');
      try { const m = await api('me', {}, { silent: true }); S.user = m.user; try { sessionStorage.setItem('pf_me', JSON.stringify(m.user)); } catch (e) { /* abaikan */ } }
      catch (e) { S.token = ''; S.user = null; tok.clear(); }
      $('#loadbar').classList.remove('on');
    }
  }
  if (last.t) S.st.tab = last.t;
  go(last.r && PAGES[last.r] ? last.r : 'home', last.p || {});
}
/* =====================================================================
   IMPOR SOAL DARI EXCEL (ADMIN)
   Berkas .xlsx dibaca di browser: teks, rumus LaTeX, pangkat/indeks, dan gambar yang ditempel di sel.
   Tidak ada yang tersimpan sebelum admin menekan tombol Impor di layar pemeriksaan.
   ===================================================================== */
const IMP_TPL = 'template/Template-Bank-Soal.xlsx?v=202612271400';
const IMP_LIB = 'js/vendor/fflate.min.js?v=0.8.4';
const IMP_MAX = 300, IMP_KIRIM = 20;
const IMP = { rows: [], wacana: {}, warn: [], file: '', ujian: '', dup: false, busy: false, selesai: 0 };

/* ---------- pembaca .xlsx ---------- */
const XL = {
  tag: (n, t) => Array.from(n.getElementsByTagNameNS('*', t)),
  attrR: (n, nm) => { const a = Array.from(n.attributes).find(x => x.localName === nm && x.prefix); return a ? a.value : ''; },
  path(base, target) {
    if (target.charAt(0) === '/') return target.slice(1);
    const p = base.split('/').slice(0, -1);
    target.split('/').forEach(s => { if (s === '..') p.pop(); else if (s !== '.') p.push(s); });
    return p.join('/');
  },
  col(ref) { let n = 0; const s = String(ref).replace(/[^A-Z]/gi, '').toUpperCase(); for (let i = 0; i < s.length; i++) n = n * 26 + s.charCodeAt(i) - 64; return n - 1; },
  /** Teks satu sel/shared string. Format pangkat dan indeks Excel diubah ke LaTeX supaya x² tidak berubah menjadi x2. */
  rich(node) {
    const runs = Array.from(node.childNodes).filter(x => x.localName === 'r' || x.localName === 't');
    let out = '';
    runs.forEach(r => {
      if (r.localName === 't') { out += r.textContent; return; }
      const s = XL.tag(r, 't').map(t => t.textContent).join('');
      const va = XL.tag(r, 'vertAlign')[0], k = va ? va.getAttribute('val') : '';
      if ((k === 'superscript' || k === 'subscript') && s.trim()) {
        const m = (k === 'superscript' ? '^' : '_') + '{' + s.trim() + '}';
        const dalam = (out.match(/\$/g) || []).length % 2 === 1;
        out += (dalam ? m : '$' + m + '$') + (/\s$/.test(s) ? ' ' : '');
      } else out += s;
    });
    return out.replace(/_x000D_/g, '').replace(/\r\n?/g, '\n');
  },
  angka(v) { const n = Number(v); if (!isFinite(n)) return String(v); return String(Number(n.toPrecision(14))).replace('.', ','); }
};
function xlBuka(bytes) {
  const f = window.fflate.unzipSync(bytes), dec = new TextDecoder('utf-8');
  const xml = p => {
    if (!f[p]) return null;
    const d = new DOMParser().parseFromString(dec.decode(f[p]), 'application/xml');
    return d.getElementsByTagName('parsererror').length ? null : d;
  };
  const rels = p => {
    const i = p.lastIndexOf('/'), d = xml(p.slice(0, i) + '/_rels' + p.slice(i) + '.rels'), o = {};
    if (d) XL.tag(d, 'Relationship').forEach(r => { o[r.getAttribute('Id')] = { path: XL.path(p, r.getAttribute('Target') || ''), type: r.getAttribute('Type') || '', luar: r.getAttribute('TargetMode') === 'External' }; });
    return o;
  };
  const wb = xml('xl/workbook.xml');
  if (!wb) throw new Error('Isi berkas Excel tidak terbaca. Simpan ulang sebagai Excel Workbook (.xlsx).');
  const wr = rels('xl/workbook.xml');
  const ssRel = Object.keys(wr).map(k => wr[k]).find(r => /\/sharedStrings$/.test(r.type));
  const ssX = xml(ssRel ? ssRel.path : 'xl/sharedStrings.xml'), ss = ssX ? XL.tag(ssX, 'si').map(XL.rich) : [];
  /* gaya sel: hanya perlu tahu mana tanggal dan mana persen */
  const stRel = Object.keys(wr).map(k => wr[k]).find(r => /\/styles$/.test(r.type));
  const stX = xml(stRel ? stRel.path : 'xl/styles.xml'), gaya = [];
  if (stX) {
    const kode = {}; XL.tag(stX, 'numFmt').forEach(n => { kode[n.getAttribute('numFmtId')] = n.getAttribute('formatCode') || ''; });
    const xfs = XL.tag(stX, 'cellXfs')[0];
    if (xfs) XL.tag(xfs, 'xf').forEach(x => {
      const id = Number(x.getAttribute('numFmtId') || 0), c = (kode[id] || '').replace(/"[^"]*"|\[[^\]]*\]|\\./g, '');
      gaya.push((id >= 14 && id <= 22) || (id >= 45 && id <= 47) || /[dmyh]/i.test(c) ? 'tgl' : (id === 9 || id === 10 || /%/.test(c) ? 'persen' : ''));
    });
  }
  const sheets = XL.tag(wb, 'sheet').map(s => ({ nama: s.getAttribute('name') || '', rel: wr[XL.attrR(s, 'id')] })).filter(s => s.rel && /\/worksheet$/.test(s.rel.type));
  const baca = s => {
    const d = xml(s.rel.path), rows = {}, gbr = []; if (!d) return { nama: s.nama, rows: rows, gbr: gbr };
    let rn = -1;
    XL.tag(d, 'row').forEach(r => {
      rn = r.getAttribute('r') ? Number(r.getAttribute('r')) - 1 : rn + 1;
      let cn = -1; const o = rows[rn] = rows[rn] || {};
      XL.tag(r, 'c').forEach(c => {
        cn = c.getAttribute('r') ? XL.col(c.getAttribute('r')) : cn + 1;
        const t = c.getAttribute('t') || 'n', vn = XL.tag(c, 'v')[0], v = vn ? vn.textContent : '';
        if (t === 's') o[cn] = { v: ss[Number(v)] || '' };
        else if (t === 'inlineStr') { const is = XL.tag(c, 'is')[0]; o[cn] = { v: is ? XL.rich(is) : '' }; }
        else if (t === 'str') o[cn] = { v: v.replace(/\r\n?/g, '\n') };
        else if (t === 'b') o[cn] = { v: v === '1' ? 'Benar' : 'Salah' };
        else if (t === 'e') o[cn] = { v: '', err: v === '#VALUE!' ? 'berisi gambar "di dalam sel" atau rumus Excel yang gagal. Klik kanan gambarnya, pilih Place over Cells (Letakkan di atas sel)' : 'berisi error Excel ' + v };
        else if (v !== '') {
          const g = gaya[Number(c.getAttribute('s') || 0)];
          if (g === 'tgl') o[cn] = { v: XL.angka(v), err: 'terbaca sebagai tanggal oleh Excel. Ubah format sel ke Text, lalu ketik ulang isinya' };
          else o[cn] = { v: g === 'persen' ? XL.angka(Number(v) * 100) + '%' : XL.angka(v) };
        }
      });
    });
    const sr = rels(s.rel.path);
    Object.keys(sr).filter(k => /\/drawing$/.test(sr[k].type)).forEach(k => {
      const dp = sr[k].path, dx = xml(dp), dr = rels(dp); if (!dx) return;
      Array.from(dx.documentElement.childNodes).filter(a => a.localName === 'twoCellAnchor' || a.localName === 'oneCellAnchor').forEach(a => {
        const fr = XL.tag(a, 'from')[0]; if (!fr) return;
        const at = { r: Number(XL.tag(fr, 'row')[0].textContent), c: Number(XL.tag(fr, 'col')[0].textContent) };
        const bl = XL.tag(a, 'blip')[0], rel = bl && dr[XL.attrR(bl, 'embed')];
        if (!rel || rel.luar || !f[rel.path]) return;
        const ext = rel.path.split('.').pop().toLowerCase(), mime = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' }[ext];
        gbr.push({ r: at.r, c: at.c, ext: ext, mime: mime || '', bytes: f[rel.path] });
      });
    });
    return { nama: s.nama, rows: rows, gbr: gbr };
  };
  return { sheets: sheets, baca: baca };
}

/* ---------- mengenali kolom dan isi ---------- */
const impNorm = v => String(v || '').toLowerCase().replace(/\*/g, '').replace(/\s+/g, ' ').trim();
function impKolom(h) {
  const t = impNorm(h); let m;
  if ((m = /^opsi ([a-e])\b/.exec(t))) return 'o' + m[1].toUpperCase();
  if ((m = /^pernyataan (\d+)/.exec(t))) return +m[1] <= 5 ? 'o' + 'ABCDE'[+m[1] - 1] : (+m[1] <= 10 ? 'p' + m[1] : '');
  if (/^tipe/.test(t)) return 'tipe'; if (/^(jenjang|kelas)/.test(t)) return 'jenjang'; if (/^(kategori|topik)/.test(t)) return 'kategori';
  if (/^wacana/.test(t)) return 'wacana'; if (/^(teks soal|soal|pertanyaan)/.test(t)) return 'teks'; if (/^gambar/.test(t)) return 'gambar';
  if (/^kunci/.test(t)) return 'kunci'; if (/^bobot/.test(t)) return 'bobot'; if (/^pembahasan/.test(t)) return 'pembahasan';
  return '';
}
function impHeader(sh) {
  for (let r = 0; r < 20; r++) {
    const row = sh.rows[r]; if (!row) continue;
    const k = {}; Object.keys(row).forEach(c => { const n = impKolom(row[c].v); if (n && k[n] === undefined) k[n] = +c; });
    if (k.teks !== undefined && k.kunci !== undefined && k.oA !== undefined) return { r: r, k: k };
  }
  return null;
}
function impTipe(v, kunci) {
  const t = impNorm(v);
  if (!t) return /s/i.test(kunci) ? 'bs' : (kunci.replace(/[^A-E]/gi, '').length > 1 ? 'ganda' : 'tunggal');
  if (/benar\s*\/?\s*(atau )?salah|^bs$|^b\/s$|pernyataan/.test(t)) return 'bs';
  if (/lebih dari|kompleks|jawaban ganda|^ganda$/.test(t)) return 'ganda';
  if (/^1|satu|tunggal|pilihan ganda|^pg$/.test(t)) return 'tunggal';
  return '';
}
function impJenjang(v) {
  const t = String(v || '').toUpperCase().replace(/KELAS|SEMUA(?! JENJANG)/g, '').replace(/\s+/g, ' ').trim();
  if (!t || /^UMUM/.test(t)) return '';
  if (JJ_ALL.indexOf(t) > -1 || JJ_KELAS.indexOf(t) > -1) return t;
  const n = /^\d+$/.test(t) ? JJ_KELAS.filter(j => j.split(' ')[0] === t) : [];
  return n.length === 1 ? n[0] : null;
}
function impKunci(v, tipe) {
  const t = String(v || '').toUpperCase().replace(/\bBENAR\b|\bTRUE\b/g, 'B').replace(/\bSALAH\b|\bFALSE\b/g, 'S').replace(/\bDAN\b/g, ',');
  let a = t.split(/[^A-Z0-9]+/).filter(Boolean);
  if (a.length === 1 && a[0].length > 1) a = a[0].split('');
  return tipe === 'bs' ? a : Array.from(new Set(a)).sort();
}
const impUid = () => (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'im' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
const impGbrMark = /^\s*\[\[img:\w+\]\]\s*$/gm;
/** Sidik isi soal untuk mengenali soal yang sama. Gambar tempelan tidak ikut dihitung karena URL-nya baru ada setelah diunggah. */
function impSidik(q, tanpaGbr) {
  const n = s => { let x = String(s || '').replace(impGbrMark, ''); if (tanpaGbr) x = x.replace(/^\s*https?:\/\/\S+\s*$/gm, ''); return x.replace(/\s+/g, ' ').trim().toLowerCase(); };
  const isi = [n(q.teks)].concat(['A', 'B', 'C', 'D', 'E'].map(k => n(q['opsi' + k]))), g = /^\[\[img:/.test(q.gambar || '') || tanpaGbr ? '' : String(q.gambar || '').trim();
  return isi[0] || g ? [q.tipe, g].concat(isi, String(q.kunci || '')).join('\u0001') : '';
}

async function impBaca(file) {
  if (!file) return;
  if (/\.xls$/i.test(file.name)) throw new Error('Format .xls lama belum didukung. Buka di Excel, pilih Save As, lalu simpan sebagai .xlsx.');
  if (!/\.xlsx$/i.test(file.name)) throw new Error('Pilih berkas Excel berformat .xlsx.');
  if (file.size > 30 * 1048576) throw new Error('Berkas lebih dari 30 MB. Kecilkan gambarnya atau bagi menjadi beberapa berkas.');
  if (!window.fflate) { try { await loadJsImp(IMP_LIB); } catch (e) { throw new Error('Pembaca Excel gagal dimuat. Periksa koneksi lalu coba lagi.'); } }
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes[0] === 0xD0 && bytes[1] === 0xCF) throw new Error('Berkas ini berpassword atau berformat .xls lama. Simpan ulang sebagai .xlsx tanpa password.');
  let wb; try { wb = xlBuka(bytes); } catch (e) { throw new Error(/Isi berkas/.test(e.message) ? e.message : 'Berkas Excel rusak atau tidak bisa dibuka.'); }
  const bank = await api('bankList', {}); cache.bk = { data: bank, t: Date.now() };

  /* sheet soal: utamakan yang bernama "Soal"; sheet contoh tidak pernah diimpor */
  const cari = wb.sheets.filter(s => !/^(contoh|petunjuk)/i.test(s.nama)).sort((a, b) => (impNorm(b.nama) === 'soal') - (impNorm(a.nama) === 'soal'));
  let sh = null, hd = null;
  for (const s of cari) { const x = wb.baca(s), h = impHeader(x); if (h) { sh = x; hd = h; break; } }
  if (!sh) throw new Error('Kolom soal tidak ditemukan. Pakai template dari tombol Unduh template, dan jangan mengubah judul kolomnya.');

  const warn = [], W = {}, k = hd.k;
  const pasangGbr = async g => {
    const img = await readImage(new File([g.bytes], 'excel.' + g.ext, { type: g.mime }), 1400), id = 'x' + Math.random().toString(36).slice(2, 11);
    PENDING[id] = { data: img.data, name: img.name, mime: img.mime, kind: 'soal' }; return '[[img:' + id + ']]';
  };
  const tambah = (a, b) => (a ? a.replace(/\s+$/, '') + '\n' : '') + b;

  /* sheet Wacana: kolom nama + isi */
  const ws = wb.sheets.find(s => impNorm(s.nama) === 'wacana');
  if (ws) {
    const w = wb.baca(ws); let hr = -1, kn = 0, ki = 1;
    for (let r = 0; r < 20 && hr < 0; r++) { const row = w.rows[r] || {}; const n = Object.keys(row).find(c => /^nama wacana/.test(impNorm(row[c].v))), i = Object.keys(row).find(c => /^isi wacana/.test(impNorm(row[c].v))); if (n !== undefined && i !== undefined) { hr = r; kn = +n; ki = +i; } }
    if (hr > -1) {
      const nr = new Set(Object.keys(w.rows).map(Number).concat(w.gbr.map(g => g.r)).filter(r => r > hr));
      for (const r of Array.from(nr).sort((a, b) => a - b)) {
        const row = w.rows[r] || {}, nm = ((row[kn] || {}).v || '').trim(); let isi = ((row[ki] || {}).v || '').trim(), salah = (row[ki] || {}).err || '';
        const gs = w.gbr.filter(g => g.r === r);
        if (!nm && !isi && !gs.length) continue;
        if (!nm) { warn.push('Sheet Wacana baris ' + (r + 1) + ': nama wacana kosong, jadi tidak bisa dipakai soal mana pun.'); continue; }
        const key = nm.toLowerCase(); if (W[key]) { W[key].err = 'nama "' + nm + '" dipakai lebih dari satu baris di sheet Wacana'; continue; }
        for (const g of gs) { if (g.mime) isi = tambah(isi, await pasangGbr(g)); else salah = 'gambar .' + g.ext + ' tidak didukung. Simpan sebagai PNG atau JPG'; }
        if (isi.length > 20000) salah = 'isi wacana lebih dari 20.000 karakter';
        W[key] = { id: impUid(), judul: nm.slice(0, 80), isi: isi, err: salah };
      }
    }
  }
  const wApp = {}; (bank.wacana || []).forEach(w => { wApp[w.judul.trim().toLowerCase()] = w; });
  Object.keys(W).forEach(key => {
    const w = W[key], ada = wApp[key];
    if (!w.isi && !w.err) { if (ada) { w.id = ada.id; w.ada = true; } else w.err = 'isi wacana "' + w.judul + '" di sheet Wacana masih kosong'; return; }
    const sama = (bank.wacana || []).find(x => x.isi.trim() === w.isi);
    if (sama) { w.id = sama.id; w.ada = true; }
    else if (ada && w.isi) { w.bentrok = true; }
  });

  /* baris soal */
  const punya = {}, punyaG = {}; bank.questions.forEach(q => { const a = impSidik(q), b = impSidik(q, true); if (a) punya[a] = 1; if (b) punyaG[b] = 1; });
  const out = [], lihat = {};
  const nr = new Set(Object.keys(sh.rows).map(Number).concat(sh.gbr.map(g => g.r)).filter(r => r > hd.r));
  for (const r of Array.from(nr).sort((a, b) => a - b)) {
    const row = sh.rows[r] || {}, sel = n => (k[n] === undefined ? '' : ((row[k[n]] || {}).v || '').trim());
    const gs = sh.gbr.filter(g => g.r === r), isiCol = ['teks', 'gambar', 'oA', 'oB', 'oC', 'oD', 'oE', 'kunci', 'pembahasan'];
    if (!gs.length && !isiCol.some(n => sel(n) || (row[k[n]] || {}).err)) continue;
    if (out.length >= IMP_MAX) { warn.push('Hanya ' + IMP_MAX + ' soal pertama yang dibaca. Pindahkan sisanya ke berkas lain.'); break; }
    const e = [], tipe = impTipe(sel('tipe'), sel('kunci'));
    if (!tipe) e.push('Tipe soal "' + sel('tipe') + '" tidak dikenal. Pilih dari daftar di kolom Tipe soal');
    Object.keys(k).forEach(n => { const c = row[k[n]]; if (c && c.err) e.push('Kolom ' + impNama(n) + ' ' + c.err); });
    const q = { id: impUid(), baris: r + 1, tipe: tipe || 'tunggal', teks: sel('teks'), gambar: sel('gambar'), kategori: sel('kategori').replace(/\s+/g, ' ').slice(0, 60), pembahasan: sel('pembahasan') };
    const ops = {}; ['A', 'B', 'C', 'D', 'E'].forEach(x => { ops['o' + x] = sel('o' + x); }); [6, 7, 8, 9, 10].forEach(x => { ops['p' + x] = sel('p' + x); });
    if (q.gambar && !/^https?:\/\//i.test(q.gambar)) { e.push('Kolom Gambar harus berisi URL yang diawali https://, atau tempel gambarnya di sel itu'); q.gambar = ''; }
    let adaGbr = false;
    for (const g of gs) {
      if (!g.mime) { e.push('Gambar .' + g.ext + ' tidak didukung. Simpan sebagai PNG atau JPG lalu tempel lagi'); continue; }
      const m = await pasangGbr(g), n = Object.keys(k).find(x => k[x] === g.c); adaGbr = true;
      if (/^(o[A-E]|p\d+)$/.test(n || '')) ops[n] = tambah(ops[n], m); else if (n === 'pembahasan') q.pembahasan = tambah(q.pembahasan, m); else if (!q.gambar) q.gambar = m; else q.teks = tambah(q.teks, m);
    }
    const jj = impJenjang(sel('jenjang')); if (jj === null) e.push('Jenjang "' + sel('jenjang') + '" tidak dikenal. Pilih dari daftar'); q.jenjang = jj || '';
    const bb = sel('bobot') ? Number(sel('bobot').replace(',', '.')) : 1; if (!(bb >= 1 && bb <= 100)) e.push('Bobot harus angka 1 sampai 100'); q.bobot = bb >= 1 && bb <= 100 ? bb : 1;
    if (!q.teks && !q.gambar) e.push('Teks soal masih kosong');
    if (q.teks.length > 4000) e.push('Teks soal lebih dari 4.000 karakter');
    if (q.pembahasan.length > 3000) e.push('Pembahasan lebih dari 3.000 karakter');
    ['A', 'B', 'C', 'D', 'E'].forEach(x => { q['opsi' + x] = ''; });
    const kk = impKunci(sel('kunci'), tipe);
    if (tipe === 'bs') {
      const st = ['oA', 'oB', 'oC', 'oD', 'oE', 'p6', 'p7', 'p8', 'p9', 'p10'].map(n => ops[n]); while (st.length && !st[st.length - 1]) st.pop();
      if (st.length < 2) e.push('Soal Benar/Salah memerlukan minimal 2 pernyataan (mulai dari kolom Opsi A)');
      else if (st.some(x => !x)) e.push('Ada pernyataan kosong di tengah. Isi berurutan tanpa melompat');
      if (st.some(x => x.length > 1000)) e.push('Ada pernyataan lebih dari 1.000 karakter');
      if (!kk.length) e.push('Kunci masih kosong. Contoh untuk ' + (st.length || 3) + ' pernyataan: ' + Array.from({ length: st.length || 3 }, (x, i) => (i % 2 ? 'S' : 'B')).join(','));
      else if (kk.some(x => x !== 'B' && x !== 'S')) e.push('Kunci Benar/Salah hanya boleh berisi B dan S');
      else if (st.length > 1 && kk.length !== st.length) e.push('Ada ' + st.length + ' pernyataan, tetapi kuncinya ' + kk.length);
      q.st = st; q.pernyataan = JSON.stringify(st); q.kunci = kk.join(','); q.opsiA = q.pernyataan;
    } else {
      ['A', 'B', 'C', 'D', 'E'].forEach(x => { q['opsi' + x] = ops['o' + x]; if (ops['o' + x].length > 3000) e.push('Opsi ' + x + ' lebih dari 3.000 karakter'); });
      if ([6, 7, 8, 9, 10].some(x => ops['p' + x])) e.push('Kolom Pernyataan 6-10 hanya untuk tipe Benar/Salah');
      if (!q.opsiA || !q.opsiB) e.push('Opsi A dan B wajib diisi');
      const aneh = kk.filter(x => !/^[A-E]$/.test(x));
      if (!kk.length) e.push('Kunci masih kosong');
      else if (aneh.length) e.push('Kunci "' + sel('kunci') + '" tidak valid. Isi huruf A sampai E');
      else {
        kk.forEach(x => { if (!q['opsi' + x]) e.push('Kunci ' + x + ' mengarah ke opsi yang kosong'); });
        if (tipe === 'tunggal' && kk.length > 1) e.push('Tipe "1 jawaban" hanya boleh punya 1 kunci. Ganti tipenya ke "Jawaban ganda" bila memang lebih dari satu');
        if (tipe === 'ganda' && kk.length < 2) e.push('Tipe "Jawaban ganda" memerlukan minimal 2 kunci, contoh: A,C');
      }
      q.kunci = kk.join(',');
    }
    const wn = sel('wacana'); q.wc = null;
    if (wn) {
      const w = W[wn.toLowerCase()], a = wApp[wn.toLowerCase()];
      if (w) { if (w.err) e.push('Wacana: ' + w.err); else { q.wc = w; } }
      else if (a) q.wc = { id: a.id, judul: a.judul, isi: a.isi, ada: true };
      else e.push('Wacana "' + wn + '" tidak ada di sheet Wacana maupun di aplikasi');
    }
    const sd = impSidik(q), sg = impSidik(q, true);
    q.dup = sd && punya[sd] ? 'Sudah ada di Bank Soal' : (adaGbr && sg && punyaG[sg] ? 'Sudah ada di Bank Soal' : '');
    if (!q.dup && sd) { if (lihat[sd] && !adaGbr) q.dup = 'Sama dengan baris ' + lihat[sd]; else lihat[sd] = q.baris; }
    q.err = e; out.push(q);
  }
  if (!out.length) throw new Error('Sheet "' + sh.nama + '" belum berisi soal. Isi mulai baris ' + (hd.r + 2) + ', simpan, lalu unggah lagi.');
  Object.keys(W).forEach(key => { const w = W[key]; if (w.bentrok && out.some(q => q.wc === w)) warn.push('Nama "' + w.judul + '" sudah dipakai wacana lain di aplikasi. Wacana dari Excel akan disimpan sebagai "' + w.judul + ' (2)" atau nomor berikutnya, dan wacana lama tidak berubah.'); });
  Object.assign(IMP, { rows: out, warn: warn, file: file.name, dup: false, selesai: 0, ids: [] });
  impPeriksa();
}
const impNama = n => ({ teks: 'Soal', tipe: 'Tipe soal', kunci: 'Kunci', bobot: 'Bobot' })[n] || (/^o[A-E]$/.test(n) ? 'Opsi ' + n[1] : /^p\d/.test(n) ? 'Pernyataan ' + n.slice(1) : n.charAt(0).toUpperCase() + n.slice(1));
function loadJsImp(src) { return new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => { s.remove(); no(new Error('gagal')); }; document.head.appendChild(s); }); }

/* ---------- layar ---------- */
function impBuka() {
  if (IMP.busy) { toast('Impor sebelumnya masih berjalan. Tunggu sebentar.', 'warn'); return; }
  if (S.route === 'a-bq' && QE.dirty) { toast('Simpan dulu soal yang sedang diketik, lalu buka Impor Excel.', 'warn'); return; }
  IMP.ujian = S.route === 'a-q' && QE.exam ? QE.exam.id : '';
  impAwal();
  if (!cache.xlist) api('examList', {}, { silent: true }).then(d => { cache.xlist = { data: d, t: Date.now() }; const s = $('#imp-uj'); if (s) s.outerHTML = impUjianSel(); }).catch(() => {});
}
function impUjianSel() {
  return '<select class="inp" id="imp-uj"><option value="">Bank Soal saja</option>' + ujianOpts((cache.xlist && cache.xlist.data) || [], IMP.ujian).replace(/<option([^>]*)>/g, '<option$1>Bank Soal + ujian: ') + '</select>';
}
function impAwal() {
  openModal({
    wide: true, noFocus: true, title: 'Impor soal dari Excel',
    body: '<div class="imp-step"><span class="imp-no">1</span><div class="grow"><b>Unduh template, lalu isi sheet "Soal"</b><p class="sm muted">Kolom bertanda * wajib diisi. Contoh pengisian ada di sheet "Contoh".</p></div><a class="btn btn-sec s" href="' + IMP_TPL + '" download="Template Bank Soal.xlsx">' + ico('download', 'sm') + 'Unduh template</a></div>' +
      '<div class="imp-step"><span class="imp-no">2</span><div class="grow"><label class="lbl" for="imp-uj">Simpan soal ke</label>' + impUjianSel() + '</div></div>' +
      '<div class="imp-step"><span class="imp-no">3</span><div class="grow"><b>Unggah Excel yang sudah diisi</b><button type="button" class="imp-drop" id="imp-drop" data-act="imp-pilih">' + ico('upload_file') + '<span><b>Pilih berkas .xlsx</b> atau seret ke sini</span><span class="xs muted">Soal diperiksa dulu. Belum ada yang tersimpan sampai Anda menekan Impor.</span></button></div></div>',
    foot: '<button class="btn btn-ghost" data-act="modal-close">Tutup</button>'
  });
}
const impSiap = () => IMP.rows.filter(q => !q.err.length && !q.ok && (IMP.dup || !q.dup));
function impIsi(q) {
  const o = q.tipe === 'bs' ? (q.st || []).map((s, i) => { const kk = q.kunci.split(',')[i]; return '<div class="imp-o"><b>' + (kk === 'B' ? 'Benar' : kk === 'S' ? 'Salah' : '?') + '</b><span>' + fmt(s) + '</span></div>'; })
    : ['A', 'B', 'C', 'D', 'E'].filter(x => q['opsi' + x]).map(x => '<div class="imp-o' + (q.kunci.split(',').indexOf(x) > -1 ? ' key' : '') + '"><b>' + x + '</b><span>' + fmt(q['opsi' + x]) + '</span></div>');
  return (q.wc ? '<div style="margin-bottom:6px">' + chip(q.wc.judul, 'teal') + '</div>' : '') + '<div>' + (fmt(q.teks) || '<span class="muted">(tanpa teks)</span>') + '</div>' + (q.gambar ? '<img class="qimg" src="' + esc(imgSrc(q.gambar)) + '" alt="Gambar soal">' : '') + '<div class="imp-os">' + o.join('') + '</div>' + (q.pembahasan ? '<details class="xs"><summary class="muted">Pembahasan</summary><div class="sm">' + fmt(q.pembahasan) + '</div></details>' : '');
}
function impPeriksa() {
  const R = IMP.rows, bad = R.filter(q => q.err.length), dup = R.filter(q => !q.err.length && q.dup), siap = impSiap();
  const uj = ((cache.xlist && cache.xlist.data) || []).find(e => e.id === IMP.ujian);
  const urut = bad.concat(R.filter(q => !q.err.length));
  openModal({
    wide: true, noFocus: true, title: 'Periksa sebelum diimpor',
    body: '<div class="row gap-s wrapf" style="margin-bottom:12px">' + chip(siap.length + ' siap diimpor', 'green') + (bad.length ? chip(bad.length + ' perlu diperbaiki', 'red') : '') + (dup.length ? chip(dup.length + ' sudah ada', 'amber') : '') + '<span class="xs muted">' + esc(IMP.file) + (uj ? ' ke Bank Soal + ' + esc(uj.judul) : ' ke Bank Soal') + '</span></div>' +
      (bad.length ? '<div class="note" style="margin-bottom:10px">' + ico('info', 'sm') + '<span>Soal yang siap bisa langsung diimpor. Perbaiki baris merah di Excel, lalu unggah berkas yang sama lagi. Soal yang sudah masuk otomatis dilewati.</span></div>' : '') +
      IMP.warn.map(w => '<div class="note" style="margin-bottom:10px">' + ico('warning', 'sm') + '<span>' + esc(w) + '</span></div>').join('') +
      (dup.length ? '<label class="row gap-s sm" style="cursor:pointer;margin-bottom:10px"><input type="checkbox" class="chk" id="imp-dup"' + (IMP.dup ? ' checked' : '') + '> Tetap impor ' + dup.length + ' soal yang sudah ada</label>' : '') +
      '<div class="imp-list">' + urut.map(q => '<div class="imp-q' + (q.err.length ? ' bad' : (q.dup && !IMP.dup ? ' skip' : '')) + '"><div class="row gap-s wrapf" style="margin-bottom:6px"><b class="sm">Baris ' + q.baris + '</b>' + chip(TIPE_LB[q.tipe], 'gray') + chip(jjLabel(q.jenjang), 'blue') + (q.kategori ? chip(q.kategori, 'gray') : '') + (q.bobot !== 1 ? chip(q.bobot + ' poin', 'gray') : '') + (q.dup ? chip(q.dup, 'amber') : '') + '</div>' + (q.err.length ? '<ul class="imp-err">' + q.err.map(x => '<li>' + esc(x) + '.</li>').join('') + '</ul>' : '') + '<div class="sm">' + impIsi(q) + '</div></div>').join('') + '</div>',
    foot: '<button class="btn btn-ghost" data-act="imp-ulang">Pilih berkas lain</button><button class="btn btn-pri" id="imp-go" data-act="imp-go"' + (siap.length ? '' : ' disabled') + '>' + ico('library_add', 'sm') + (siap.length ? 'Impor ' + siap.length + ' soal' : 'Tidak ada yang bisa diimpor') + '</button>'
  });
}
async function impJalan() {
  const list = impSiap(); if (!list.length || IMP.busy) return;
  IMP.busy = true; const total = list.length; let n = 0;
  const ujian = IMP.ujian, tulis = t => { const b = $('#imp-go'); if (b) b.textContent = t; };
  try {
    for (let i = 0; i < list.length; i += IMP_KIRIM) {
      const bag = list.slice(i, i + IMP_KIRIM), wc = {};
      tulis('Menyimpan ' + n + ' dari ' + total + '...');
      for (const q of bag) { await flushImages(q); if (q.wc && !q.wc.ada && !wc[q.wc.id]) { await flushImages(q.wc); wc[q.wc.id] = { id: q.wc.id, judul: q.wc.judul, isi: q.wc.isi }; } }
      await api('bankImport', {
        wacana: Object.keys(wc).map(x => wc[x]),
        soal: bag.map(q => ({ id: q.id, baris: q.baris, tipe: q.tipe, teks: q.teks, gambar: q.gambar, opsiA: q.opsiA, opsiB: q.opsiB, opsiC: q.opsiC, opsiD: q.opsiD, opsiE: q.opsiE, pernyataan: q.pernyataan, kunci: q.kunci, bobot: q.bobot, pembahasan: q.pembahasan, jenjang: q.jenjang, kategori: q.kategori, idWacana: q.wc ? q.wc.id : '' }))
      });
      bag.forEach(q => { q.ok = true; IMP.ids.push(q.id); }); n += bag.length;
    }
    if (ujian) { tulis('Memasukkan ke ujian...'); await api('bankPick', { idUjian: ujian, ids: IMP.ids }); }
  } catch (e) {
    bust('bk');
    /* id soal tetap sama, jadi menekan Impor lagi melanjutkan sisanya tanpa membuat soal ganda */
    const pesan = /Aksi tidak dikenal/i.test(e.message) ? 'Kode.gs di server belum versi terbaru. Perbarui lalu Deploy > New version.' : e.message;
    const b = $('#imp-go'); if (b) b.innerHTML = ico('refresh', 'sm') + (n < total ? 'Lanjutkan (' + (total - n) + ' soal lagi)' : 'Coba masukkan ke ujian lagi');
    IMP.busy = false;
    if (n >= total && ujian) IMP.sisaUjian = ujian;
    throw new Error((n ? n + ' soal sudah tersimpan di Bank Soal. ' : '') + pesan);
  }
  await impSelesai(total, ujian);
}
async function impSelesai(total, ujian) {
  IMP.busy = false; IMP.sisaUjian = '';
  bust('bk'); bust('ql:'); bust('xlist'); bust('pub');
  if ($('#imp-go')) closeModal();
  toast(total + ' soal berhasil diimpor ke Bank Soal' + (ujian ? ' dan ujian' : '') + '.', 'success');
  if (S.route === 'a-q' && ujian && QE.exam && QE.exam.id === ujian) {
    const d = await api('questionList', { idUjian: ujian }); cache['ql:' + ujian] = { data: d };
    QE.qs = d.questions; QE.wl = d.wacana || []; QE.dirty = false; adminBody(examQShell()); return;
  }
  if (S.route === 'a-bank' || S.route === 'a-bq') { Object.assign(KB, { q: '', j: '', t: '', k: '', w: '', u: '', s: '', tab: 'soal', page: 99999 }); go('a-bank'); }
}
Object.assign(ACT, BANK_ACT, UX_ACT, PAY_ACT, {
  'imp-open': () => impBuka(),
  'imp-ulang': () => { if (!IMP.busy) impAwal(); },
  'imp-pilih': el => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'; i.onchange = () => run(el, () => impBaca(i.files[0])); i.click(); },
  'imp-go': el => run(el, async () => {
    if (IMP.sisaUjian) { await api('bankPick', { idUjian: IMP.sisaUjian, ids: IMP.ids }); return impSelesai(IMP.ids.length, IMP.sisaUjian); }
    return impJalan();
  })
});
document.addEventListener('change', ev => {
  if (ev.target.id === 'imp-uj') IMP.ujian = ev.target.value;
  else if (ev.target.id === 'imp-dup' && !IMP.busy) { IMP.dup = ev.target.checked; impPeriksa(); }
});
['dragover', 'dragleave', 'drop'].forEach(n => document.addEventListener(n, ev => {
  const d = $('#imp-drop'); if (!d) return;
  ev.preventDefault(); d.classList.toggle('on', n === 'dragover');
  if (n === 'drop' && ev.dataTransfer && ev.dataTransfer.files[0]) run(d, () => impBaca(ev.dataTransfer.files[0]));
}));

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();

})();
