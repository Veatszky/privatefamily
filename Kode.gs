/**
 * ============================================================
 *  PRIVATE FAMILY - Manajemen Les Privat Matematika + CBT TKA
 *  Backend: Kode.gs  (Google Apps Script, runtime V8)
 * ============================================================
 *  - Database  : Supabase (PostgreSQL) lewat REST, diakses HANYA dari sini dengan service_role key (tabel dibuat oleh SETUP_SUPABASE.sql)
 *  - Berkas    : Google Drive (poster, gambar soal, bukti bayar)
 *  - API       : REST murni (tanpa HtmlService). Frontend statis memanggil doPost(text/plain)
 *                dengan { action, token, payload } atau { action:'batch', payload:{calls:[...]} }
 *  - Sesi      : token HMAC stateless (SESSION_SECRET di Script Properties), berlaku 12 jam, diperbarui otomatis
 *  - Kecepatan : cache tabel berversi (CacheService, dipecah 90 KB), data publik di-cache, batch baca
 */

const TZ = 'Asia/Jakarta';
const SESSION_TTL = 21600; // 6 jam (cache progres ujian)
const TOKEN_TTL_MS = 12 * 3600 * 1000; // masa berlaku token login
const APP_VERSION = '2.3.1';
const PUB_CACHE_KEY = 'pf_pub_v1';
const JENJANG = ['SD', 'SMP', 'SMA', 'SMK'];
const JENJANG_BANK = ['SD', 'SMP', 'SMA', 'SMK', '4 SD', '5 SD', '6 SD', '7 SMP', '8 SMP', '9 SMP', '10 SMA', '11 SMA', '12 SMA', '10 SMK', '11 SMK', '12 SMK'];
const PROGRAM = ['IPA', 'IPS', 'Bahasa'];
// Kelas yang valid untuk ujian TKA per jenjang
const KELAS_UJIAN = { SD: [4, 5, 6], SMP: [7, 8, 9], SMA: [10, 11, 12], SMK: [10, 11, 12] };

/** Apakah ujian sesuai dengan jenjang/kelas/program siswa? Data kosong (ujian lama) dianggap cocok untuk semua kelas pada jenjangnya. */
function examFits_(e, u) {
  if (!u || u.role === 'admin' || e.jenjang === 'Umum') return true;
  if (e.jenjang && u.jenjang && String(e.jenjang) !== String(u.jenjang)) return false;
  if (e.kelas && u.kelas && String(e.kelas) !== String(u.kelas)) return false;
  if (e.program && u.program && String(e.program) !== String(u.program)) return false;
  return true;
}

/** Skema semua sheet (urutan kolom = urutan header di Spreadsheet). */
const SCHEMA = {
  AppConfig: ['Key', 'Value', 'Description'],
  Users: ['id', 'nama', 'role', 'jenjang', 'kelas', 'wa', 'username', 'passHash', 'status', 'spp', 'createdAt', 'program'],
  Absensi: ['id', 'idSiswa', 'tanggal', 'status', 'catatan', 'createdAt'],
  Tagihan: ['id', 'idSiswa', 'bulan', 'nominal', 'status', 'tglBayar', 'linkBukti', 'catatan', 'createdAt', 'spp', 'biayaLain', 'rincian', 'diskon', 'diskonTipe', 'diskonNilai', 'tolak', 'buktiAt', 'trfNama', 'trfTgl', 'trfJam', 'trfMetode'],
  Ujian: ['id', 'judul', 'jenjang', 'durasi', 'akses', 'harga', 'status', 'deskripsi', 'tampilPembahasan', 'createdAt', 'kelas', 'program', 'acakSoal', 'acakOpsi', 'tglTerbit'],
  Soal: ['id', 'idUjian', 'urutan', 'tipe', 'teks', 'gambar', 'opsiA', 'opsiB', 'opsiC', 'opsiD', 'opsiE', 'kunci', 'bobot', 'pembahasan', 'createdAt', 'idBank', 'wacana', 'kesulitan', 'dayaBeda'],
  Bank: ['id', 'tipe', 'teks', 'gambar', 'opsiA', 'opsiB', 'opsiC', 'opsiD', 'opsiE', 'kunci', 'bobot', 'pembahasan', 'jenjang', 'kategori', 'sumber', 'createdAt', 'wacana', 'kesulitan', 'dayaBeda'],
  Hasil: ['id', 'peserta', 'idPeserta', 'namaPeserta', 'idUjian', 'jawaban', 'skor', 'benar', 'salah', 'kosong', 'mulai', 'selesai', 'status', 'kodeRedeem', 'wa'],
  Kode_Redeem: ['kode', 'idUjian', 'status', 'dipakaiOleh', 'tglPakai', 'idPembayaran', 'createdAt'],
  Pembayaran_Ujian: ['id', 'nama', 'wa', 'idUjian', 'nominal', 'buktiUrl', 'status', 'kode', 'catatan', 'createdAt', 'verifiedAt', 'voucher', 'potongan', 'trfNama', 'trfTgl', 'trfJam', 'trfMetode'],
  Paket: ['id', 'judul', 'deskripsi', 'harga', 'idUjian', 'status', 'urutan', 'createdAt'],
  Voucher: ['kode', 'nominal', 'status', 'idPembayaran', 'dipakaiOleh', 'tglPakai', 'createdAt'],
  Konten_Beranda: ['id', 'tipe', 'judul', 'isi', 'ekstra', 'gambar', 'urutan', 'aktif', 'createdAt', 'ukuran'],
  Testimoni: ['id', 'idSiswa', 'nama', 'kelas', 'isi', 'aktif', 'createdAt', 'bintang']
};

/** Kolom yang harus disimpan sebagai teks (agar "0812.." dan "2026-11" tidak diubah jadi angka/tanggal). */
const TEXT_COLS = ['wa', 'username', 'tanggal', 'bulan', 'createdAt', 'tglBayar', 'mulai', 'selesai', 'tglPakai', 'verifiedAt', 'kode', 'kodeRedeem', 'id', 'idSiswa', 'idUjian', 'idPeserta', 'idPembayaran', 'kelas', 'urutan', 'kunci'];

// ============================================================
//  ENTRY POINT
// ============================================================

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/** GET: ?ping (tes koneksi) · ?w=nama (hangatkan cache, dipanggil diam-diam saat frontend dibuka). */
function doGet(e) {
  const p = (e && e.parameter) || {};
  try {
    if (p.w) { ensureSetup_(); return json_({ success: true, data: hangatkan_(), message: '', v: APP_VERSION }); }
    return json_({ success: true, data: { app: 'Private Family API', v: APP_VERSION }, message: 'API aktif.', v: APP_VERSION });
  } catch (err) { return json_({ success: false, data: null, message: String(err && err.message || err) }); }
}

/**
 * POST (Content-Type text/plain agar tanpa preflight CORS):
 *   { action, token, payload }                       -> satu aksi
 *   { action:'batch', token, payload:{calls:[{action,payload}]} } -> maks. 10 aksi BACA dalam satu eksekusi
 * Respons selalu membawa ms (lama eksekusi) dan v (versi).
 */
function doPost(e) {
  const t0 = Date.now();
  let req, res;
  try { req = JSON.parse((e && e.postData && e.postData.contents) || ''); }
  catch (x) { return json_({ success: false, data: null, message: 'Format permintaan tidak valid.', code: 'BAD', v: APP_VERSION }); }
  try {
    ensureSetup_();
    if (req.action === 'batch') {
      const calls = ((req.payload && req.payload.calls) || []).slice(0, 10);
      const out = calls.map(function (c) {
        if (!READ_ACTIONS[c.action]) return { success: false, data: null, message: 'Batch hanya untuk aksi baca.', code: 'BAD' };
        return api(c.action, req.token, c.payload || {});
      });
      res = createResponse(true, out, '');
      for (let i = 0; i < out.length; i++) if (out[i].tokenBaru) { res.tokenBaru = out[i].tokenBaru; break; }
    } else {
      res = api(String(req.action || ''), req.token, req.payload || {});
    }
  } catch (err) {
    res = { success: false, data: null, message: String(err && err.message || err), code: err && err.code || '' };
  } finally {
    try { flushBump_(); } catch (e2) { Logger.log('flushBump: ' + e2); }
  }
  res.ms = Date.now() - t0; res.v = APP_VERSION;
  if (res.ms > 5000) Logger.log('LAMBAT ' + (req && req.action) + ' ' + res.ms + ' ms');
  return json_(res);
}

// ============================================================
//  SCRIPT PROPERTIES (satu pintu, dibaca sekali per eksekusi) + RAHASIA
// ============================================================

const PROPS = PropertiesService.getScriptProperties();
let _PROP_MEMO = null;
function prop_(key, def) {
  if (!_PROP_MEMO) _PROP_MEMO = PROPS.getProperties();
  const v = _PROP_MEMO[key];
  return v === undefined || v === null || v === '' ? (def === undefined ? '' : def) : v;
}
function setProp_(key, val) { PROPS.setProperty(key, String(val)); if (_PROP_MEMO) _PROP_MEMO[key] = String(val); }

function acak_(n) {
  const huruf = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  let s = '';
  while (s.length < n) {
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Math.random()).forEach(function (b) { if (s.length < n) s += huruf.charAt((b & 0xff) % huruf.length); });
  }
  return s;
}
function samaAman_(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

/** Rahasia penanda tangan token. Dibangkitkan otomatis sekali, tidak pernah dikirim ke browser. */
function secret_() {
  let s = prop_('SESSION_SECRET');
  if (!s) { s = acak_(64); setProp_('SESSION_SECRET', s); }
  return s;
}
function hmac_(s) { return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(s, secret_())).replace(/=+$/, ''); }
function signToken_(p) {
  const body = Utilities.base64EncodeWebSafe(JSON.stringify(p)).replace(/=+$/, '');
  return body + '.' + hmac_(body);
}
function verifyToken_(t) {
  try {
    const parts = String(t || '').split('.');
    if (parts.length !== 2 || !samaAman_(hmac_(parts[0]), parts[1])) return null;
    let b = parts[0]; while (b.length % 4) b += '=';
    const p = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(b)).getDataAsString());
    if (!p.x || p.x < Date.now()) return null;
    return p;
  } catch (e) { return null; }
}
function pv_(u) { return hmac_('pv:' + String(u.passHash || '')).slice(0, 8); }
function buatToken_(u) {
  const now = Date.now();
  return signToken_({ i: u.id, r: u.role, n: u.nama, a: now, x: now + TOKEN_TTL_MS, pv: pv_(u) });
}

// ============================================================
//  CACHE BESAR (dipecah 90 KB) + CACHE TABEL BERVERSI
// ============================================================

const CacheX = {
  SZ: 90000,
  getRaw: function (key) {
    try {
      const c = CacheService.getScriptCache(), head = c.get(key);
      if (head === null) return null;
      if (head.indexOf('__chunks:') !== 0) return head;
      const n = Number(head.slice(9)), keys = [];
      for (let i = 0; i < n; i++) keys.push(key + '#' + i);
      const parts = c.getAll(keys); let s = '';
      for (let j = 0; j < n; j++) { if (parts[keys[j]] == null) return null; s += parts[keys[j]]; }
      return s;
    } catch (e) { return null; }
  },
  putRaw: function (key, s, ttl) {
    try {
      const c = CacheService.getScriptCache();
      if (s.length <= this.SZ) { c.put(key, s, ttl); return true; }
      const n = Math.ceil(s.length / this.SZ);
      if (n > 30) return false; // > ±2,7 MB: tidak di-cache
      const m = {};
      for (let i = 0; i < n; i++) m[key + '#' + i] = s.substr(i * this.SZ, this.SZ);
      c.putAll(m, ttl); c.put(key, '__chunks:' + n, ttl); return true; // kepala ditulis terakhir
    } catch (e) { return false; }
  }
};

const _TVER = {};       // versi tabel yang sudah dibaca eksekusi ini
const _TMEMO = {};      // isi mentah tabel dari cache (per eksekusi)
const _NOCACHE = {};    // tabel yang terlalu besar untuk di-cache
const _DIRTY = {};      // tabel yang ditulis eksekusi ini (cache dilewati sampai selesai)

function tabVer_(name) {
  if (_TVER[name]) return _TVER[name];
  let v = cache_().get('tv_' + name);
  if (!v) { v = uuid_().slice(0, 8); cache_().put('tv_' + name, v, 21600); }
  _TVER[name] = v; return v;
}
function bumpData_(name) { _DIRTY[name] = true; delete _TMEMO[name]; }
/** Dipanggil di akhir setiap permintaan: naikkan versi tabel yang berubah → cache lama mati sendiri. */
function flushBump_() {
  flushWrites_();
  Object.keys(_DIRTY).forEach(function (n) {
    const v = uuid_().slice(0, 8);
    cache_().put('tv_' + n, v, 21600); _TVER[n] = v; delete _DIRTY[n]; delete _TMEMO[n]; delete _NOCACHE[n];
  });
}

function createResponse(success, data, message) {
  return { success: success, data: data === undefined ? null : data, message: message || '', timestamp: new Date().toISOString() };
}

// ============================================================
//  AUTO-SETUP
// ============================================================

function ensureSetup_() {
  if (!prop_('ROOT_FOLDER_ID')) setupAppEnvironment();
}

/**
 * Jalankan SEKALI dari editor Apps Script (atau otomatis saat web app pertama dibuka).
 * Menyiapkan folder Drive (poster, gambar soal, bukti bayar) dan rahasia sesi, lalu memeriksa koneksi Supabase.
 * Tabel dibuat lewat SETUP_SUPABASE.sql di Supabase (bukan dari sini). Data contoh hanya diisi bila tabel Users masih kosong.
 */
function setupAppEnvironment() {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const props = PropertiesService.getScriptProperties();
    let rootId = props.getProperty('ROOT_FOLDER_ID');
    let root;
    if (!rootId) {
      root = DriveApp.createFolder('PrivateFamily_Storage');
      rootId = root.getId();
      props.setProperty('ROOT_FOLDER_ID', rootId);
    } else { root = DriveApp.getFolderById(rootId); }

    ['UPLOAD_POSTER', 'UPLOAD_SOAL', 'UPLOAD_BUKTI'].forEach(function (k) {
      if (!props.getProperty(k)) {
        const name = { UPLOAD_POSTER: 'Poster', UPLOAD_SOAL: 'Gambar_Soal', UPLOAD_BUKTI: 'Bukti_Bayar' }[k];
        props.setProperty(k, root.createFolder(name).getId());
      }
    });

    if (!props.getProperty('PASS_SALT')) props.setProperty('PASS_SALT', Utilities.getUuid());
    if (!props.getProperty('SESSION_SECRET')) props.setProperty('SESSION_SECRET', acak_(64));
    _PROP_MEMO = null;

    let kosong = false;
    try {
      const r = SUPA.req('get', 'Users?select=id&limit=1');
      kosong = JSON.parse(r.getContentText() || '[]').length === 0;
    } catch (e) {
      throw new Error('Supabase belum siap: ' + e.message + ' (cek SUPABASE_URL, SUPABASE_SERVICE_KEY, dan sudah menjalankan SETUP_SUPABASE.sql).');
    }
    if (kosong) {
      seedData_(null);
      Logger.log('Tabel kosong -> data contoh diisi.');
      Logger.log('Login admin  -> username: admin  | password: admin123  (SEGERA GANTI)');
      Logger.log('Login siswa  -> username: amanda | password: siswa123');
    } else { Logger.log('Database Supabase berisi data. Tidak ada yang diubah.'); }
    CacheService.getScriptCache().remove(PUB_CACHE_KEY);
    Object.keys(SCHEMA).forEach(function (n) { bumpData_(n); }); flushBump_();
    Logger.log('SETUP SELESAI.');
    return createResponse(true, { database: 'supabase' }, 'Setup selesai.');
  } finally { lock.releaseLock(); }
}

function seedData_(ss) {
  const iso = new Date().toISOString();
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  const ym = Utilities.formatDate(new Date(), TZ, 'yyyy-MM');
  const uAdmin = Utilities.getUuid(), uA = Utilities.getUuid(), uR = Utilities.getUuid();
  const ex1 = Utilities.getUuid(), ex2 = Utilities.getUuid(), ex3 = Utilities.getUuid();

  appendTo_(ss, 'AppConfig', [
    { Key: 'APP_NAME', Value: 'Private Family', Description: 'Nama aplikasi' },
    { Key: 'TAGLINE', Value: 'Les privat matematika SD, SMP, SMA/SMK dengan latihan TKA berbasis CBT.', Description: 'Deskripsi singkat di footer' },
    { Key: 'WA_ADMIN', Value: '6281234567890', Description: 'Nomor WhatsApp admin (format 62...)' },
    { Key: 'EMAIL', Value: 'halo@privatefamily.id', Description: 'Email kontak' },
    { Key: 'JAM_LAYANAN', Value: 'Senin - Sabtu, 08.00 - 20.00 WIB', Description: 'Jam layanan' },
    { Key: 'BANK_INFO', Value: 'Transfer ke BCA 1234567890 a.n. Private Family. Unggah bukti transfer pada form pembelian.', Description: 'Petunjuk pembayaran' }
  ]);

  appendTo_(ss, 'Users', [
    { id: uAdmin, nama: 'Kak Hendra', role: 'admin', jenjang: '', kelas: '', wa: '6281234567890', username: 'admin', passHash: hashWith_(ss, 'admin123'), status: 'aktif', spp: '', createdAt: iso },
    { id: uA, nama: 'Amanda Clarissa', role: 'siswa', jenjang: 'SMA', kelas: '11', wa: '081211112222', username: 'amanda', passHash: hashWith_(ss, 'siswa123'), status: 'aktif', spp: 450000, createdAt: iso },
    { id: uR, nama: 'Rian Hidayat', role: 'siswa', jenjang: 'SMP', kelas: '9', wa: '081233334444', username: 'rian', passHash: hashWith_(ss, 'siswa123'), status: 'aktif', spp: 350000, createdAt: iso }
  ]);

  appendTo_(ss, 'Absensi', [
    { id: Utilities.getUuid(), idSiswa: uA, tanggal: today, status: 'hadir', catatan: '', createdAt: iso },
    { id: Utilities.getUuid(), idSiswa: uR, tanggal: today, status: 'izin', catatan: 'Acara keluarga', createdAt: iso }
  ]);

  appendTo_(ss, 'Tagihan', [
    { id: Utilities.getUuid(), idSiswa: uA, bulan: ym, nominal: 450000, status: 'belum', tglBayar: '', linkBukti: '', catatan: '', createdAt: iso },
    { id: Utilities.getUuid(), idSiswa: uR, bulan: ym, nominal: 350000, status: 'lunas', tglBayar: today, linkBukti: '', catatan: '', createdAt: iso }
  ]);

  appendTo_(ss, 'Ujian', [
    { id: ex1, judul: 'Try Out TKA Matematika (Trial Gratis)', jenjang: 'SMA', durasi: 30, akses: 'trial', harga: 0, status: 'aktif', deskripsi: 'Contoh paket TKA gratis untuk mencoba sistem CBT.', tampilPembahasan: 'ya', createdAt: iso },
    { id: ex2, judul: 'Latihan Aljabar Dasar (Siswa Les)', jenjang: 'SMP', durasi: 20, akses: 'les', harga: 0, status: 'aktif', deskripsi: 'Latihan khusus siswa les.', tampilPembahasan: 'ya', createdAt: iso },
    { id: ex3, judul: 'TKA Matematika SMA Paket 1 (Berbayar)', jenjang: 'SMA', durasi: 60, akses: 'berbayar', harga: 35000, status: 'aktif', deskripsi: 'Paket lengkap simulasi TKA. Akses dengan kode redeem.', tampilPembahasan: 'ya', createdAt: iso }
  ]);

  const q = function (ex, no, tipe, teks, opsi, kunci, pemb) {
    return { id: Utilities.getUuid(), idUjian: ex, urutan: no, tipe: tipe, teks: teks, gambar: '', opsiA: opsi[0] || '', opsiB: opsi[1] || '', opsiC: opsi[2] || '', opsiD: opsi[3] || '', opsiE: opsi[4] || '', kunci: kunci, bobot: 1, pembahasan: pemb, createdAt: iso };
  };
  appendTo_(ss, 'Soal', [
    q(ex1, 1, 'tunggal', 'Hasil dari $\\frac{3}{4} + \\frac{1}{2}$ adalah ...', ['$\\frac{4}{6}$', '$\\frac{5}{4}$', '$\\frac{4}{8}$', '$1$', '$\\frac{3}{8}$'], 'B', 'Samakan penyebut: $\\frac{3}{4} + \\frac{2}{4} = \\frac{5}{4}$.'),
    q(ex1, 2, 'ganda', 'Manakah yang merupakan akar dari $x^2 - 5x + 6 = 0$? (pilih semua yang benar)', ['$x = 1$', '$x = 2$', '$x = 3$', '$x = -2$'], 'B,C', 'Faktorkan: $(x-2)(x-3)=0$ sehingga $x=2$ atau $x=3$.'),
    q(ex1, 3, 'tunggal', 'Nilai dari $\\sqrt{144} + 2^3$ adalah ...', ['18', '20', '22', '24'], 'B', '$\\sqrt{144}=12$ dan $2^3=8$, jadi hasilnya $20$.'),
    q(ex2, 1, 'tunggal', 'Jika $2x + 5 = 17$, maka nilai $x$ adalah ...', ['4', '5', '6', '7'], 'C', '$2x = 12$ sehingga $x = 6$.'),
    q(ex2, 2, 'tunggal', 'Bentuk sederhana dari $3(a + 2) - 2a$ adalah ...', ['$a + 6$', '$5a + 6$', '$a + 2$', '$5a + 2$'], 'A', '$3a + 6 - 2a = a + 6$.'),
    q(ex3, 1, 'tunggal', 'Turunan dari $f(x) = x^3 + 2x$ adalah ...', ['$3x^2 + 2$', '$x^2 + 2$', '$3x + 2$', '$3x^2$'], 'A', 'Gunakan aturan pangkat: $f\'(x)=3x^2+2$.'),
    q(ex3, 2, 'tunggal', 'Nilai $\\log_2 8$ adalah ...', ['2', '3', '4', '8'], 'B', 'Karena $2^3 = 8$, maka $\\log_2 8 = 3$.')
  ]);

  const c = function (tipe, judul, isi, ekstra, gambar, urutan) {
    return { id: Utilities.getUuid(), tipe: tipe, judul: judul, isi: isi, ekstra: ekstra || '', gambar: gambar || '', urutan: urutan, aktif: 'ya', createdAt: iso };
  };
  appendTo_(ss, 'Konten_Beranda', [
    c('hero', 'Belajar Matematika Jadi Lebih Percaya Diri', 'Les privat matematika SD, SMP, SMA/SMK dengan tutor berpengalaman, materi terstruktur, dan latihan TKA berbasis CBT yang terasa seperti ujian sungguhan.', '4.9/5 dari 1.200+ siswa dan orang tua', '', 1),
    c('fitur', 'Tutor Berpengalaman', 'Pengajar lulusan matematika dan pembimbing olimpiade.', 'school', '', 1),
    c('fitur', 'Materi Terstruktur', 'Peta konsep, rumus, dan pembahasan langkah demi langkah.', 'account_tree', '', 2),
    c('fitur', 'Latihan TKA', 'Simulasi ujian komputer dengan skor langsung tampil.', 'timer', '', 3),
    c('fitur', 'Pantau Perkembangan', 'Absensi dan tagihan bulanan dapat dilihat kapan saja.', 'monitoring', '', 4),
    c('tentang', 'Membangun Kepercayaan Diri Lewat Matematika', 'Kami percaya matematika adalah bahasa pola dan logika, bukan hafalan. Setiap siswa belajar sesuai kecepatannya, lalu diuji lewat latihan TKA yang mengikuti format ujian sebenarnya.', '', '', 1),
    c('program', 'Matematika SD', 'Berhitung cepat dan pecahan|Soal cerita dan logika|Persiapan olimpiade dasar', 'SD (Kelas 1-6)', '', 1),
    c('program', 'Matematika SMP', 'Aljabar dan persamaan linear|Geometri dan teorema Pythagoras|Persiapan ujian sekolah', 'SMP (Kelas 7-9)', '', 2),
    c('program', 'Matematika SMA/SMK', 'Fungsi, turunan, dan integral|Peluang dan statistika|Persiapan TKA dan UTBK', 'SMA/SMK (Kelas 10-12)', '', 3),
    c('pengumuman', 'Pendaftaran Kelas Semester Baru Dibuka', 'Hubungi admin melalui WhatsApp untuk jadwal dan trial class.', 'Info', '', 1),
    c('pengumuman', 'Paket TKA Matematika Tersedia', 'Beli akses paket TKA lalu masukkan kode redeem untuk mulai mengerjakan.', 'TKA', '', 2)
  ]);
}

function appendTo_(ss, name, objs) { append_(name, objs); }

function hashWith_(ss, pw) {
  const salt = prop_('PASS_SALT') || '';
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + ':' + pw, Utilities.Charset.UTF_8));
}

// ============================================================
//  HELPER DATABASE (batch read/write, tidak ada API Sheets di dalam loop)
// ============================================================

// ============================================================
//  LAPISAN DATA SUPABASE (pengganti Google Sheets)
//  Kontrak yang SAMA dengan versi Sheets, sehingga logika bisnis tidak berubah:
//    readTable_(nama) -> { name, headers, rows:[{kolom..., _row}] }
//    append_(nama, [obj]) · updateRow_(tabel, row, {kolom:nilai}) · delRow_(tabel, row._row) · rewrite_(tabel, rows)
//  Catatan: row._row kini berisi KUNCI UTAMA baris (bukan nomor baris Sheets).
//  Hanya server ini (service_role key di Script Properties) yang mengakses Supabase.
// ============================================================

/** Kolom bertipe angka (numeric). Selain ini semua kolom bertipe teks, persis seperti di Sheets (TEXT_COLS). */
const NUM_COLS = ['spp', 'nominal', 'biayaLain', 'diskon', 'diskonNilai', 'durasi', 'harga', 'bobot', 'skor', 'benar', 'salah', 'kosong', 'potongan', 'ukuran', 'bintang', 'kesulitan', 'dayaBeda'];
/** Kunci utama tiap tabel (default 'id'). */
const PK_COLS = { AppConfig: 'Key', Kode_Redeem: 'kode', Voucher: 'kode' };
function pkOf_(name) { return PK_COLS[name] || 'id'; }

const SUPA = {
  cfg: function () {
    const url = prop_('SUPABASE_URL'), key = prop_('SUPABASE_SERVICE_KEY');
    if (!url || !key) throw new Error('SUPABASE_URL / SUPABASE_SERVICE_KEY belum diisi di Script Properties.');
    return { url: String(url).replace(/\/+$/, ''), key: String(key) };
  },
  /** method: get|post|patch|delete. extra: header tambahan. Mengulang otomatis untuk 429/5xx. */
  req: function (method, path, body, extra) {
    const c = this.cfg();
    const headers = { apikey: c.key, Authorization: 'Bearer ' + c.key };
    if (extra) Object.keys(extra).forEach(function (k) { headers[k] = extra[k]; });
    const opt = { method: method, headers: headers, muteHttpExceptions: true };
    if (body !== undefined) { opt.contentType = 'application/json'; opt.payload = JSON.stringify(body); }
    let res, code;
    for (let i = 0; i < 3; i++) {
      res = UrlFetchApp.fetch(c.url + '/rest/v1/' + path, opt);
      code = res.getResponseCode();
      if (code !== 429 && code < 500) break;
      Utilities.sleep(400 * (i + 1));
    }
    if (code >= 300) {
      let msg = res.getContentText();
      try { const j = JSON.parse(msg); msg = j.message || j.hint || msg; } catch (e) { /* teks biasa */ }
      throw new Error('Database: ' + String(msg).slice(0, 300));
    }
    return res;
  },
  rpc: function (fn, args) {
    const r = this.req('post', 'rpc/' + fn, args || {});
    const t = r.getContentText();
    return t ? JSON.parse(t) : null;
  }
};

/** Nilai untuk filter PostgREST in.(...) / eq. */
function inList_(vals) {
  return '(' + vals.map(function (v) { return '"' + String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"'; }).join(',') + ')';
}

/** Objek aplikasi -> objek baris Supabase (hanya kolom yang ada di SCHEMA). */
function toDb_(name, o, onlyGiven) {
  const out = {};
  (onlyGiven ? Object.keys(o) : SCHEMA[name]).forEach(function (c) {
    if (SCHEMA[name].indexOf(c) < 0) return;
    let v = o[c];
    if (v instanceof Date) v = Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
    if (NUM_COLS.indexOf(c) > -1) {
      const n = (v === '' || v === null || v === undefined) ? NaN : Number(v);
      out[c] = isNaN(n) ? null : n;
    } else {
      out[c] = (v === undefined || v === null) ? '' : String(v);
    }
  });
  return out;
}

/** Baris Supabase -> objek aplikasi (null jadi '', seperti sel kosong di Sheets). */
function fromDb_(name, o) {
  const r = {};
  SCHEMA[name].forEach(function (c) { const v = o[c]; r[c] = (v === null || v === undefined) ? '' : v; });
  r._row = String(o[pkOf_(name)]);
  return r;
}

const _PEND = {};   // perubahan updateRow_ yang menunggu dikirim: { tabel: { kunci: {kolom:nilai} } }

/** Kirim semua updateRow_ yang tertunda (banyak baris -> 1 panggilan RPC). Dipanggil otomatis sebelum baca/tulis lain & di akhir permintaan. */
function flushWrites_() {
  Object.keys(_PEND).forEach(function (name) {
    const q = _PEND[name]; delete _PEND[name];
    const keys = Object.keys(q);
    if (!keys.length) return;
    const pk = pkOf_(name);
    if (keys.length === 1) {
      SUPA.req('patch', encodeURIComponent(name) + '?' + pk + '=eq.' + encodeURIComponent(keys[0]), toDb_(name, q[keys[0]], true), { Prefer: 'return=minimal' });
    } else {
      const rows = keys.map(function (k) { const o = toDb_(name, q[k], true); o[pk] = k; return o; });
      SUPA.rpc('gas_bulk_update', { p_table: name, p_key: pk, p_rows: rows });
    }
  });
}

function delRow_(table, key) {
  flushWrites_();
  SUPA.req('delete', encodeURIComponent(table.name) + '?' + pkOf_(table.name) + '=eq.' + encodeURIComponent(String(key)), undefined, { Prefer: 'return=minimal' });
  bumpData_(table.name);
}

function mkTable_(name, headers, rows) {
  return { name: name, headers: headers, rows: rows };
}

function readTable_(name) {
  if (!SCHEMA[name]) throw new Error('Tabel ' + name + ' tidak dikenal.');
  const key = 't_' + APP_VERSION + '_' + name + '_' + (_DIRTY[name] ? 'x' : tabVer_(name));
  if (!_DIRTY[name]) {
    let raw = _TMEMO[name];
    if (raw === undefined) { raw = CacheX.getRaw(key); if (raw !== null) _TMEMO[name] = raw; }
    if (raw) { const o = JSON.parse(raw); return mkTable_(name, o.headers, o.rows); }
  }
  flushWrites_();
  const headers = SCHEMA[name];
  const rows = [];
  const PAGE = 1000; // batas bawaan PostgREST per permintaan
  for (let off = 0; ; off += PAGE) {
    const res = SUPA.req('get', encodeURIComponent(name) + '?select=*&order=_seq.asc&limit=' + PAGE + '&offset=' + off);
    const part = JSON.parse(res.getContentText() || '[]');
    for (let i = 0; i < part.length; i++) rows.push(fromDb_(name, part[i]));
    if (part.length < PAGE) break;
  }
  if (!_DIRTY[name] && !_NOCACHE[name]) {
    const raw = JSON.stringify({ headers: headers, rows: rows });
    if (CacheX.putRaw(key, raw, 3600)) _TMEMO[name] = raw; else _NOCACHE[name] = true;
  }
  return mkTable_(name, headers, rows);
}

function append_(name, objs) {
  if (!objs.length) return;
  flushWrites_();
  const rows = objs.map(function (o) { return toDb_(name, o, false); });
  for (let i = 0; i < rows.length; i += 300) {
    SUPA.req('post', encodeURIComponent(name), rows.slice(i, i + 300), { Prefer: 'return=minimal' });
  }
  bumpData_(name);
}

/** Ubah sebagian kolom satu baris. Disimpan dulu lalu dikirim berkelompok (lihat flushWrites_). */
function updateRow_(table, row, fields) {
  const q = _PEND[table.name] || (_PEND[table.name] = {});
  const k = String(row._row);
  q[k] = Object.assign(q[k] || {}, fields);
  bumpData_(table.name);
}

/**
 * Samakan isi tabel dengan daftar `rows`: baris yang tidak ada di daftar dihapus.
 * Khusus tabel Soal, baris yang diubah di memori (urutan, idBank) ikut disimpan.
 */
function rewrite_(table, rows) {
  flushWrites_();
  const name = table.name, pk = pkOf_(name);
  if (!rows.length) {
    SUPA.req('delete', encodeURIComponent(name) + '?' + pk + '=not.is.null', undefined, { Prefer: 'return=minimal' });
  } else {
    const keep = {};
    rows.forEach(function (r) { keep[String(r._row)] = true; });
    const gone = table.rows.filter(function (r) { return !keep[String(r._row)]; }).map(function (r) { return String(r._row); });
    for (let i = 0; i < gone.length; i += 40) {
      SUPA.req('delete', encodeURIComponent(name) + '?' + pk + '=in.' + encodeURIComponent(inList_(gone.slice(i, i + 40))), undefined, { Prefer: 'return=minimal' });
    }
    if (name === 'Soal') {
      const objs = rows.map(function (r) { return toDb_(name, r, false); });
      for (let i = 0; i < objs.length; i += 300) {
        SUPA.req('post', encodeURIComponent(name) + '?on_conflict=' + pk, objs.slice(i, i + 300), { Prefer: 'resolution=merge-duplicates,return=minimal' });
      }
    }
  }
  bumpData_(name);
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  try { lock.waitLock(20000); }
  catch (e) { const er = new Error('Server sedang sibuk. Mencoba lagi...'); er.code = 'BUSY'; throw er; }
  try { const r = fn(); flushWrites_(); return r; } finally { lock.releaseLock(); }
}

function byId_(table, id, key) {
  key = key || 'id';
  const r = table.rows.find(function (x) { return String(x[key]) === String(id); });
  if (!r) throw new Error('Data tidak ditemukan.');
  return r;
}

// ---------- util umum ----------
function str_(v, max) { return String(v === undefined || v === null ? '' : v).trim().slice(0, max || 500); }
function num_(v) { const n = Number(v); return isNaN(n) ? 0 : n; }
function nowIso_() { return new Date().toISOString(); }
function dateStr_(v) {
  if (!v) return '';
  if (Object.prototype.toString.call(v) === '[object Date]') return Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
  const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? m[0] : '';
}
function postDate_(r) {
  if (r.tglTerbit) return dateStr_(r.tglTerbit);
  if (!r.createdAt) return '';
  const d = new Date(r.createdAt);
  return isNaN(d.getTime()) ? dateStr_(r.createdAt) : Utilities.formatDate(d, TZ, 'yyyy-MM-dd');
}
function todayStr_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'); }
function uuid_() { return Utilities.getUuid(); }
function shortCode_(len) {
  const c = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < len; i++) s += c.charAt(Math.floor(Math.random() * c.length));
  return s;
}
function cache_() { return CacheService.getScriptCache(); }
function cacheGet_(k) { const v = cache_().get(k); return v ? JSON.parse(v) : null; }
function cachePut_(k, obj, ttl) {
  try { const s = JSON.stringify(obj); if (s.length < 95000) cache_().put(k, s, ttl || 300); } catch (e) { /* abaikan */ }
}
function clearPub_() { cache_().remove(PUB_CACHE_KEY); }

// ============================================================
//  AUTENTIKASI
// ============================================================

/** Hash sandi v2: HMAC iteratif + salt (disimpan di Script Properties). Sandi lama (v1) tetap diterima lalu dinaikkan otomatis saat login. */
function hash_(pw) {
  const salt = prop_('PASS_SALT') || '';
  let h = String(pw);
  for (let i = 0; i < 150; i++) h = Utilities.base64Encode(Utilities.computeHmacSha256Signature(h + ':' + i, salt));
  return 'v2$' + h;
}
function passOk_(pw, stored) {
  stored = String(stored || '');
  if (stored.indexOf('v2$') === 0) return samaAman_(hash_(pw), stored);
  return samaAman_(hashWith_(null, pw), stored);
}

/** Tanpa penyimpanan: tanda tangan HMAC + cek akun (masih ada, aktif, sandi belum diganti). */
function getSession_(token) {
  const p = verifyToken_(token);
  if (!p) return null;
  const u = readTable_('Users').rows.find(function (r) { return r.id === p.i; });
  if (!u || u.status === 'nonaktif' || p.pv !== pv_(u)) return null;
  const sess = { id: u.id, role: u.role, nama: u.nama };
  if (Date.now() - p.a > TOKEN_TTL_MS / 2) sess.tokenBaru = buatToken_(u); // perpanjang diam-diam
  return sess;
}

function pubUser_(u) {
  return { id: u.id, nama: u.nama, role: u.role, jenjang: u.jenjang, kelas: u.kelas, program: u.program || '', wa: u.wa, username: u.username };
}

function login_(p) {
  const uname = str_(p.username, 60).toLowerCase();
  const pw = String(p.password || '');
  if (!uname || !pw) throw new Error('Isi username dan password.');
  const failKey = 'lf_' + uname;
  const fails = Number(cache_().get(failKey) || 0);
  if (fails >= 5) throw new Error('Terlalu banyak percobaan. Coba lagi 10 menit lagi.');
  const t = readTable_('Users');
  const u = t.rows.find(function (r) { return String(r.username).toLowerCase() === uname; });
  if (!u || !passOk_(pw, u.passHash)) {
    cache_().put(failKey, String(fails + 1), 600);
    throw new Error('Username atau password salah.');
  }
  if (u.status === 'nonaktif') throw new Error('Akun dinonaktifkan. Hubungi admin.');
  if (p.portal === 'admin' && u.role !== 'admin') throw new Error('Akun ini bukan akun admin.');
  if (p.portal === 'siswa' && u.role === 'admin') throw new Error('Akun admin masuk lewat tab Admin.');
  cache_().remove(failKey);
  if (String(u.passHash).indexOf('v2$') !== 0) { withLock_(function () { const t2 = readTable_('Users'); const u2 = byId_(t2, u.id); updateRow_(t2, u2, { passHash: hash_(pw) }); u.passHash = hash_(pw); }); }
  const out = { token: buatToken_(u), user: pubUser_(u), pre: {} };
  try {
    if (u.role === 'admin') out.pre = adminBootstrap_();
    else out.pre = { sdash: studentDash_({}, { id: u.id, role: u.role, nama: u.nama }) };
  } catch (e) { out.pre = {}; }
  return out;
}

let _TOKEN_BARU = '';
function logout_(p, sess) { return true; }

// ============================================================
//  PEMBERSIHAN GAMBAR DI DRIVE (agar penyimpanan tidak penuh)
// ============================================================

function driveIdsIn_(list) {
  const out = [];
  list.forEach(function (str) {
    String(str || '').replace(/drive\.google\.com\/thumbnail\?id=([\w-]+)/g, function (m, id) { out.push(id); return m; });
  });
  return out;
}
function soalIds_(s) { return driveIdsIn_([s.wacana, s.teks, s.gambar, s.opsiA, s.opsiB, s.opsiC, s.opsiD, s.opsiE, s.pembahasan]); }
function kontenIds_(r) { return driveIdsIn_([r.gambar, r.isi]); }

/** Buang ke tong sampah Drive hanya berkas di folder upload aplikasi yang tidak lagi dipakai data mana pun. */
function trashUnreferenced_(candidates) {
  const cand = {};
  candidates.forEach(function (id) { cand[id] = true; });
  if (!Object.keys(cand).length) return 0;
  const used = {};
  readTable_('Soal').rows.forEach(function (r) { soalIds_(r).forEach(function (id) { used[id] = true; }); });
  readTable_('Bank').rows.forEach(function (r) { soalIds_(r).forEach(function (id) { used[id] = true; }); });
  readTable_('Konten_Beranda').rows.forEach(function (r) { kontenIds_(r).forEach(function (id) { used[id] = true; }); });
  readTable_('Pembayaran_Ujian').rows.forEach(function (r) { driveIdsIn_([r.buktiUrl]).forEach(function (id) { used[id] = true; }); });
  readTable_('Tagihan').rows.forEach(function (r) { driveIdsIn_([r.linkBukti]).forEach(function (id) { used[id] = true; }); });
  readTable_('AppConfig').rows.forEach(function (r) { driveIdsIn_([r.Value]).forEach(function (id) { used[id] = true; }); });
  const props = PropertiesService.getScriptProperties();
  const folders = ['UPLOAD_POSTER', 'UPLOAD_SOAL', 'UPLOAD_BUKTI'].map(function (k) { return props.getProperty(k); }).filter(Boolean);
  let n = 0;
  Object.keys(cand).forEach(function (id) {
    if (used[id]) return;
    try {
      const f = DriveApp.getFileById(id);
      const it = f.getParents();
      let ok = false;
      while (it.hasNext()) { if (folders.indexOf(it.next().getId()) > -1) ok = true; }
      if (ok) { f.setTrashed(true); n++; }
    } catch (e) { /* berkas sudah hilang: abaikan */ }
  });
  return n;
}

function paymentDelete_(p) {
  return withLock_(function () {
    const t = readTable_('Pembayaran_Ujian');
    const x = byId_(t, p.id);
    if (x.kode) {
      const kt = readTable_('Kode_Redeem');
      const k = kt.rows.find(function (r) { return String(r.kode) === String(x.kode) && r.status === 'tersedia'; });
      if (k) delRow_(kt, k._row);
    }
    delRow_(t, x._row);
    if (x.voucher && x.status !== 'disetujui') {
      const vt = readTable_('Voucher');
      const v = vt.rows.find(function (r) { return String(r.kode) === String(x.voucher) && String(r.idPembayaran) === String(x.id); });
      if (v) updateRow_(vt, v, { status: 'tersedia', idPembayaran: '', dipakaiOleh: '', tglPakai: '' });
    }
    trashUnreferenced_(driveIdsIn_([x.buktiUrl]));
    return true;
  });
}

function profileSave_(p, sess) {
  const nama = str_(p.nama, 80);
  const username = str_(p.username, 40).toLowerCase();
  if (nama.length < 2) throw new Error('Nama minimal 2 karakter.');
  if (!/^[a-z0-9._-]{3,}$/.test(username)) throw new Error('Username minimal 3 karakter (huruf kecil, angka, titik, strip).');
  return withLock_(function () {
    const t = readTable_('Users');
    const u = byId_(t, sess.id);
    const dup = t.rows.find(function (r) { return String(r.username).toLowerCase() === username && String(r.id) !== String(u.id); });
    if (dup) throw new Error('Username sudah dipakai.');
    updateRow_(t, u, { nama: nama, username: username });
    return { user: pubUser_(byId_(readTable_('Users'), u.id)) };
  });
}


function me_(p, sess) {
  const u = byId_(readTable_('Users'), sess.id);
  return { user: pubUser_(u) };
}

function changePassword_(p, sess) {
  const np = String(p.newPassword || '');
  if (np.length < 6) throw new Error('Password baru minimal 6 karakter.');
  return withLock_(function () {
    const t = readTable_('Users');
    const u = byId_(t, sess.id);
    if (!passOk_(String(p.oldPassword || ''), u.passHash)) throw new Error('Password lama salah.');
    const nh = hash_(np);
    updateRow_(t, u, { passHash: nh });
    u.passHash = nh; _TOKEN_BARU = buatToken_(u); // token lama (sandi lama) tidak berlaku lagi
    return true;
  });
}

// ============================================================
//  DATA PUBLIK (beranda + daftar ujian) - di-cache
// ============================================================

function publicData_() {
  const hit = cacheGet_(PUB_CACHE_KEY);
  if (hit) return hit;
  const cfgRows = readTable_('AppConfig').rows;
  const cfg = {};
  cfgRows.forEach(function (r) { cfg[r.Key] = r.Value; });
  const content = readTable_('Konten_Beranda').rows
    .filter(function (r) { return r.aktif !== 'tidak'; })
    .sort(function (a, b) { return num_(a.urutan) - num_(b.urutan); })
    .map(function (r) { return { id: r.id, tipe: r.tipe, judul: r.judul, isi: r.isi, ekstra: r.ekstra, gambar: r.gambar, ukuran: ukuran_(r.ukuran), createdAt: r.createdAt }; });
  const soal = readTable_('Soal').rows;
  const count = {};
  soal.forEach(function (s) { count[s.idUjian] = (count[s.idUjian] || 0) + 1; });
  const exams = readTable_('Ujian').rows
    .filter(function (r) { return r.status === 'aktif' && r.akses !== 'les'; })
    .map(function (r) { return examPub_(r, count[r.id] || 0); });
  const testimoni = readTable_('Testimoni').rows
    .filter(function (r) { return testiStatus_(r) === 'tampil'; })
    .sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); })
    .slice(0, 12).map(function (r) { return { nama: r.nama, kelas: r.kelas, isi: r.isi, bintang: num_(r.bintang) }; });
  const data = { cfg: cfg, content: content, exams: exams, testimoni: testimoni, paket: paketPub_(exams) };
  cachePut_(PUB_CACHE_KEY, data, 300);
  return data;
}

/** Paket bundling: id berawalan PK-, berisi beberapa ujian berbayar (disimpan sebagai daftar id dipisah koma). */
function isPaket_(id) { return /^PK-/.test(String(id || '')); }
function paketIds_(r) { return String(r.idUjian || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean); }
function paketPub_(pubExams) {
  const map = {};
  pubExams.forEach(function (e) { map[e.id] = e; });
  return readTable_('Paket').rows
    .filter(function (r) { return r.status === 'aktif'; })
    .sort(function (a, b) { return num_(a.urutan) - num_(b.urutan); })
    .map(function (r) {
      const exs = paketIds_(r).map(function (i) { return map[i]; }).filter(function (e) { return e && e.akses === 'berbayar'; });
      let normal = 0; exs.forEach(function (e) { normal += num_(e.harga); });
      return { id: r.id, judul: r.judul, deskripsi: r.deskripsi, harga: num_(r.harga), normal: normal, exams: exs.map(function (e) { return { id: e.id, judul: e.judul, durasi: e.durasi, jumlahSoal: e.jumlahSoal, jenjang: e.jenjang }; }) };
    }).filter(function (p) { return p.exams.length > 0; });
}

/** Barang yang dibeli: satu ujian berbayar atau satu paket bundling. */
function itemOf_(id) {
  if (isPaket_(id)) {
    const pk = byId_(readTable_('Paket'), id);
    if (pk.status !== 'aktif') throw new Error('Paket ini tidak tersedia.');
    const ut = readTable_('Ujian').rows;
    const ok = paketIds_(pk).filter(function (i) { return ut.some(function (u) { return u.id === i && u.status === 'aktif' && u.akses === 'berbayar'; }); });
    if (!ok.length) throw new Error('Paket ini belum berisi ujian aktif.');
    return { id: pk.id, judul: pk.judul, harga: num_(pk.harga) };
  }
  const ex = byId_(readTable_('Ujian'), id);
  if (ex.akses !== 'berbayar' || ex.status !== 'aktif') throw new Error('Ujian ini tidak memerlukan pembayaran.');
  return { id: ex.id, judul: ex.judul, harga: num_(ex.harga) };
}

function examPub_(r, jumlahSoal) {
  return { id: r.id, judul: r.judul, jenjang: r.jenjang, kelas: r.kelas ? String(r.kelas) : '', program: r.program || '', durasi: num_(r.durasi), akses: r.akses, harga: num_(r.harga), deskripsi: r.deskripsi, jumlahSoal: jumlahSoal, skala: skalaOf_(r), tglTerbit: dateStr_(r.tglTerbit), tglPosting: postDate_(r) };
}

// ============================================================
//  UPLOAD BERKAS KE DRIVE
// ============================================================

function saveImage_(base64, name, mime, folderKey) {
  if (!/^image\/(png|jpe?g|gif|webp)$/i.test(mime || '')) throw new Error('Hanya gambar PNG, JPG, GIF, atau WEBP.');
  const raw = String(base64 || '');
  const body = raw.indexOf(',') > -1 ? raw.split(',')[1] : raw;
  if (!body) throw new Error('Berkas kosong.');
  if (body.length > 3000000) throw new Error('Ukuran gambar maksimal sekitar 2 MB.');
  const folder = DriveApp.getFolderById(prop_(folderKey));
  const safe = str_(name, 80).replace(/[^\w.\-]+/g, '_') || 'gambar';
  const blob = Utilities.newBlob(Utilities.base64Decode(body), mime, shortCode_(6) + '_' + safe);
  const file = folder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return { fileId: file.getId(), url: 'https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w1200' };
}

function uploadImage_(p) {
  const key = { poster: 'UPLOAD_POSTER', soal: 'UPLOAD_SOAL', bukti: 'UPLOAD_BUKTI' }[p.kind] || 'UPLOAD_SOAL';
  return saveImage_(p.data, p.name, p.mime, key);
}

// ============================================================
//  PEMBAYARAN UJIAN (peserta umum)
// ============================================================

/** Voucher: format KD-XXXX, satu kali pakai. Mengembalikan baris voucher yang masih tersedia atau melempar error. */
function voucherFind_(kode) {
  const k = str_(kode, 20).toUpperCase().replace(/\s+/g, '');
  if (!/^KD-[A-Z0-9]{4}$/.test(k)) throw new Error('Format voucher: KD-XXXX.');
  const t = readTable_('Voucher');
  const v = t.rows.find(function (r) { return String(r.kode).toUpperCase() === k; });
  if (!v) throw new Error('Kode voucher tidak ditemukan.');
  if (v.status !== 'tersedia') throw new Error('Kode voucher sudah dipakai.');
  return { t: t, v: v, kode: k, nominal: num_(v.nominal) };
}

function voucherCheck_(p) {
  const ex = itemOf_(p.idUjian);
  const f = voucherFind_(p.kode);
  const harga = ex.harga;
  const potongan = Math.min(f.nominal, harga);
  return { kode: f.kode, nominal: f.nominal, potongan: potongan, total: harga - potongan };
}

/** Detail transfer yang diketik pengirim: atas nama siapa, tanggal, dan jam transfer (bukti pendukung selain gambar). */
function trfFields_(p, wajib) {
  const nama = str_(p.trfNama, 80), tgl = str_(p.trfTgl, 10), jam = str_(p.trfJam, 5);
  if (wajib) {
    if (nama.length < 2) throw new Error(p.trfMetode === 'qris' ? 'Isi ID transaksi QRIS.' : 'Isi nama pengirim (atas nama rekening yang mentransfer).');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tgl)) throw new Error('Isi tanggal transfer.');
    if (!/^\d{2}:\d{2}$/.test(jam)) throw new Error('Isi jam transfer.');
  }
  return { trfMetode: p.trfMetode === 'qris' ? 'qris' : 'bca', trfNama: nama, trfTgl: /^\d{4}-\d{2}-\d{2}$/.test(tgl) ? tgl : '', trfJam: /^\d{2}:\d{2}$/.test(jam) ? jam : '' };
}
function trfText_(r) {
  if (!r.trfNama && !r.trfTgl) return '';
  return (r.trfMetode === 'qris' ? 'QRIS, ID transaksi ' : 'a.n. ') + (r.trfNama || '-') + ' \u2022 ' + (r.trfTgl || '-') + ' \u2022 ' + (r.trfJam || '-');
}

function submitPayment_(p) {
  const nama = str_(p.nama, 80);
  const wa = str_(p.wa, 20).replace(/\D/g, '');
  if (nama.length < 2) throw new Error('Isi nama lengkap.');
  if (wa.length < 9) throw new Error('Isi nomor WhatsApp yang valid.');
  const ex = itemOf_(p.idUjian);
  const harga = ex.harga;
  let total = harga;
  if (p.voucher) { const f0 = voucherFind_(p.voucher); total = harga - Math.min(f0.nominal, harga); }
  if (total > 0 && !p.data) throw new Error('Unggah bukti transfer.');
  const trf = trfFields_(p, total > 0);
  const up = p.data ? saveImage_(p.data, p.name, p.mime, 'UPLOAD_BUKTI') : { url: '' };
  const id = 'PAY-' + shortCode_(6);
  withLock_(function () {
    let kodeV = '', pot = 0;
    if (p.voucher) {
      const f = voucherFind_(p.voucher);
      pot = Math.min(f.nominal, harga); kodeV = f.kode;
      updateRow_(f.t, f.v, { status: 'terpakai', idPembayaran: id, dipakaiOleh: nama, tglPakai: nowIso_() });
    }
    append_('Pembayaran_Ujian', [{ id: id, nama: nama, wa: wa, idUjian: ex.id, nominal: harga - pot, buktiUrl: up.url, status: 'menunggu', kode: '', catatan: '', createdAt: nowIso_(), verifiedAt: '', voucher: kodeV, potongan: pot , trfMetode: trf.trfMetode, trfNama: trf.trfNama, trfTgl: trf.trfTgl, trfJam: trf.trfJam }]);
  });
  return { id: id };
}

/** Info sebuah kode redeem: ujian tunggal atau paket (beserta status tiap ujian di dalamnya). */
function redeemInfo_(p) {
  const kode = str_(p.kode, 30).toUpperCase();
  const kr = readTable_('Kode_Redeem').rows.find(function (r) { return String(r.kode).toUpperCase() === kode; });
  if (!kr) throw new Error('Kode redeem tidak valid.');
  if (!isPaket_(kr.idUjian)) {
    const ex = byId_(readTable_('Ujian'), kr.idUjian);
    return { paket: false, idUjian: ex.id, judul: ex.judul, status: kr.status };
  }
  const pk = byId_(readTable_('Paket'), kr.idUjian);
  const ut = readTable_('Ujian').rows, soal = readTable_('Soal').rows;
  const hs = readTable_('Hasil').rows.filter(function (h) { return String(h.kodeRedeem).toUpperCase() === kode; });
  const exams = paketIds_(pk).map(function (i) { return ut.filter(function (u) { return u.id === i && u.status === 'aktif'; })[0]; }).filter(Boolean).map(function (u) {
    const h = hs.filter(function (x) { return x.idUjian === u.id; })[0];
    return { id: u.id, judul: u.judul, durasi: num_(u.durasi), jumlahSoal: soal.filter(function (s) { return s.idUjian === u.id; }).length, status: h ? (h.status === 'selesai' ? 'selesai' : 'berjalan') : 'tersedia' };
  });
  return { paket: true, judul: pk.judul, exams: exams };
}

function resubmitPayment_(p) {
  const id = str_(p.id, 20).toUpperCase();
  const wa = str_(p.wa, 20).replace(/\D/g, '');
  if (!p.data) throw new Error('Unggah bukti transfer yang baru.');
  const t = readTable_('Pembayaran_Ujian');
  const r = t.rows.find(function (x) { return String(x.id).toUpperCase() === id && String(x.wa).replace(/\D/g, '') === wa; });
  if (!r) throw new Error('Pembayaran tidak ditemukan. Periksa ID dan nomor WhatsApp.');
  if (r.status !== 'ditolak') throw new Error('Bukti hanya bisa dikirim ulang untuk pembayaran yang ditolak.');
  const trf = trfFields_(p, true);
  const up = saveImage_(p.data, p.name, p.mime, 'UPLOAD_BUKTI');
  return withLock_(function () {
    const t2 = readTable_('Pembayaran_Ujian');
    const r2 = byId_(t2, r.id);
    const old = driveIdsIn_([r2.buktiUrl]);
    updateRow_(t2, r2, { buktiUrl: up.url, status: 'menunggu', catatan: '', verifiedAt: '', trfMetode: trf.trfMetode, trfNama: trf.trfNama, trfTgl: trf.trfTgl, trfJam: trf.trfJam });
    trashUnreferenced_(old);
    return { id: r2.id };
  });
}

function checkPayment_(p) {
  const id = str_(p.id, 20).toUpperCase();
  const wa = str_(p.wa, 20).replace(/\D/g, '');
  const r = readTable_('Pembayaran_Ujian').rows.find(function (x) { return String(x.id).toUpperCase() === id && String(x.wa).replace(/\D/g, '') === wa; });
  if (!r) throw new Error('Pembayaran tidak ditemukan. Periksa ID dan nomor WhatsApp.');
  let judul = '';
  try { judul = isPaket_(r.idUjian) ? byId_(readTable_('Paket'), r.idUjian).judul : byId_(readTable_('Ujian'), r.idUjian).judul; } catch (e) { judul = ''; }
  return { status: r.status, kode: r.status === 'disetujui' ? r.kode : '', catatan: r.catatan, paket: isPaket_(r.idUjian), judul: judul };
}

// ============================================================
//  CBT - MEMULAI, MENYIMPAN, MENYELESAIKAN UJIAN
// ============================================================

function questionsOf_(idUjian) {
  const key = 'pf_q2_' + idUjian;
  const hit = cacheGet_(key);
  if (hit) return hit;
  const list = readTable_('Soal').rows
    .filter(function (s) { return String(s.idUjian) === String(idUjian); })
    .sort(function (a, b) { return num_(a.urutan) - num_(b.urutan); });
  cachePut_(key, list, 600);
  return list;
}

/** Soal tipe 'bs' (pernyataan Benar/Salah): daftar pernyataan disimpan sebagai JSON di kolom opsiA; kunci berupa 'B,S,B' sesuai urutan pernyataan. */
function bsParse_(s) {
  try { const a = JSON.parse(s.opsiA); return Array.isArray(a) ? a.map(String) : []; } catch (e) { return []; }
}
function normBS_(v, n) {
  const arr = Array.isArray(v) ? v : String(v || '').split(',');
  const out = [];
  for (let i = 0; i < n; i++) { const x = String(arr[i] === undefined ? '' : arr[i]).trim().toUpperCase(); out.push(x === 'B' || x === 'S' ? x : '-'); }
  return out;
}

/** Pengacak deterministik (seed = id sesi) agar urutan tetap sama saat peserta memuat ulang atau melihat pembahasan. */
function seedRand_(seed) {
  let h = 2166136261;
  String(seed).split('').forEach(function (c) { h = Math.imul(h ^ c.charCodeAt(0), 16777619); });
  return function () { h += 0x6D2B79F5; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function shuffleSeed_(arr, seed) {
  const a = arr.slice(), r = seedRand_(seed);
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; }
  return a;
}
/** Terapkan acak soal/pilihan sesuai pengaturan ujian. Kunci jawaban tetap memakai huruf asli. */
function applyShuffle_(ex, sid, cqs) {
  let out = cqs;
  if (ex.acakSoal === 'ya') out = shuffleSeed_(out, sid + ':q');
  if (ex.acakOpsi === 'ya') out = out.map(function (q) { return q.tipe === 'bs' ? q : Object.assign({}, q, { opsi: shuffleSeed_(q.opsi, sid + ':o:' + q.id) }); });
  return out;
}

function clientQuestion_(s) {
  if (s.tipe === 'bs') return { id: s.id, no: num_(s.urutan), tipe: 'bs', wacana: s.wacana || '', teks: s.teks, gambar: s.gambar, opsi: [], pernyataan: bsParse_(s), bobot: num_(s.bobot) || 1 };
  const opsi = [];
  ['A', 'B', 'C', 'D', 'E'].forEach(function (k) {
    const t = s['opsi' + k];
    if (t !== '' && t !== undefined && t !== null) opsi.push({ k: k, t: String(t) });
  });
  return { id: s.id, no: num_(s.urutan), tipe: s.tipe, wacana: s.wacana || '', teks: s.teks, gambar: s.gambar, opsi: opsi, bobot: num_(s.bobot) || 1 };
}

function sessionPayload_(h, ex, soalList, answers) {
  const mulai = new Date(h.mulai).getTime();
  return {
    sid: h.id,
    nama: h.namaPeserta,
    exam: { id: ex.id, judul: ex.judul, jenjang: ex.jenjang, durasi: num_(ex.durasi) },
    questions: applyShuffle_(ex, h.id, soalList.map(clientQuestion_)),
    answers: answers || {},
    endsAt: mulai + num_(ex.durasi) * 60000,
    serverNow: Date.now()
  };
}

function startExam_(p, sess) {
  let idUjian = p.idUjian;
  if (!idUjian && p.kode) {
    const kr = readTable_('Kode_Redeem').rows.find(function (r) { return String(r.kode).toUpperCase() === str_(p.kode, 30).toUpperCase(); });
    if (!kr) throw new Error('Kode redeem tidak valid.');
    if (isPaket_(kr.idUjian)) throw new Error('Pilih ujian dari paket Anda.');
    idUjian = kr.idUjian;
  }
  const ex = byId_(readTable_('Ujian'), idUjian);
  if (ex.status !== 'aktif') throw new Error('Ujian belum aktif.');
  if ((!sess || sess.role !== 'admin') && dateStr_(ex.tglTerbit) > todayStr_()) throw new Error('Ujian ini baru terbit pada ' + dateStr_(ex.tglTerbit).split('-').reverse().join('-') + '.');
  const soalList = questionsOf_(ex.id);
  if (!soalList.length) throw new Error('Ujian ini belum memiliki soal.');

  let peserta, idPeserta, nama, kode = '', wa = '';
  if (sess) {
    peserta = sess.role === 'admin' ? 'admin' : 'siswa';
    idPeserta = sess.id; nama = sess.nama;
    if (sess.role === 'siswa' && ex.akses === 'berbayar') throw new Error('Paket berbayar diakses dengan kode redeem oleh peserta umum.');
    if (sess.role === 'siswa') { const me = readTable_('Users').rows.find(function (x) { return x.id === sess.id; }); if (!examFits_(ex, me)) throw new Error('Ujian ini untuk jenjang/kelas yang berbeda dari kelas Anda.'); }
  } else {
    if (ex.akses === 'les') throw new Error('Ujian ini khusus siswa les. Silakan login.');
    nama = str_(p.nama, 80);
    if (nama.length < 2) throw new Error('Isi nama peserta.');
    peserta = 'umum';
    idPeserta = 'U-' + shortCode_(6);
    if (ex.akses !== 'berbayar') {
      wa = String(p.wa || '').replace(/[^0-9+]/g, '');
      if (wa.replace(/\D/g, '').length < 9 || wa.replace(/\D/g, '').length > 15) throw new Error('Isi nomor WhatsApp yang valid (9-15 angka).');
    }
  }

  return withLock_(function () {
    const hasil = readTable_('Hasil');
    if (ex.akses === 'berbayar' && !sess) {
      kode = str_(p.kode, 30).toUpperCase();
      if (!kode) throw new Error('Masukkan kode redeem.');
      const kt = readTable_('Kode_Redeem');
      const kr0 = kt.rows.find(function (r) { return String(r.kode).toUpperCase() === kode; });
      if (kr0 && isPaket_(kr0.idUjian)) {
        const pk = byId_(readTable_('Paket'), kr0.idUjian);
        const ids = paketIds_(pk);
        if (ids.indexOf(String(ex.id)) < 0) throw new Error('Kode redeem tidak valid untuk ujian ini.');
        const mine = hasil.rows.filter(function (h) { return String(h.kodeRedeem).toUpperCase() === kode; });
        const run0 = mine.find(function (h) { return h.idUjian === ex.id && h.status === 'berjalan'; });
        if (run0) return resumeFromRow_(run0, ex, soalList);
        if (mine.some(function (h) { return h.idUjian === ex.id; })) throw new Error('Ujian ini sudah dikerjakan dengan kode paket Anda.');
        const h2 = { id: uuid_(), peserta: peserta, idPeserta: idPeserta, namaPeserta: nama, idUjian: ex.id, jawaban: '{}', skor: '', benar: '', salah: '', kosong: '', mulai: nowIso_(), selesai: '', status: 'berjalan', kodeRedeem: kode, wa: wa };
        append_('Hasil', [h2]);
        const done = {}; mine.forEach(function (h) { done[h.idUjian] = true; }); done[ex.id] = true;
        const upd = { dipakaiOleh: kr0.dipakaiOleh || nama, tglPakai: kr0.tglPakai || nowIso_() };
        if (ids.every(function (i) { return done[i]; })) upd.status = 'terpakai';
        updateRow_(kt, kr0, upd);
        return sessionPayload_(h2, ex, soalList, {});
      }
      const kr = kt.rows.find(function (r) { return String(r.kode).toUpperCase() === kode && String(r.idUjian) === String(ex.id); });
      if (!kr) throw new Error('Kode redeem tidak valid untuk ujian ini.');
      const running = hasil.rows.find(function (h) { return h.kodeRedeem === kode && h.status === 'berjalan'; });
      if (running) return resumeFromRow_(running, ex, soalList);
      if (kr.status !== 'tersedia') throw new Error('Kode redeem sudah digunakan.');
      updateRow_(kt, kr, { status: 'terpakai', dipakaiOleh: nama, tglPakai: nowIso_() });
    } else if (sess) {
      const running = hasil.rows.find(function (h) { return h.idPeserta === idPeserta && h.idUjian === ex.id && h.status === 'berjalan'; });
      if (running) return resumeFromRow_(running, ex, soalList);
    }
    const h = { id: uuid_(), peserta: peserta, idPeserta: idPeserta, namaPeserta: nama, idUjian: ex.id, jawaban: '{}', skor: '', benar: '', salah: '', kosong: '', mulai: nowIso_(), selesai: '', status: 'berjalan', kodeRedeem: kode, wa: wa };
    append_('Hasil', [h]);
    return sessionPayload_(h, ex, soalList, {});
  });
}

function resumeFromRow_(h, ex, soalList) {
  const prog = cacheGet_('pf_pg_' + h.id);
  let ans = {};
  try { ans = prog || JSON.parse(h.jawaban || '{}'); } catch (e) { ans = {}; }
  return sessionPayload_(h, ex, soalList, ans);
}

function resumeExam_(p) {
  const t = readTable_('Hasil');
  const h = t.rows.find(function (r) { return r.id === p.sid; });
  if (!h) throw new Error('Sesi ujian tidak ditemukan.');
  if (h.status === 'selesai') return { selesai: true };
  const ex = byId_(readTable_('Ujian'), h.idUjian);
  return resumeFromRow_(h, ex, questionsOf_(ex.id));
}

function saveProgress_(p) {
  const sid = str_(p.sid, 60);
  if (!sid || typeof p.answers !== 'object') return false;
  cachePut_('pf_pg_' + sid, p.answers, SESSION_TTL);
  return true;
}

function normKey_(v) {
  const arr = Array.isArray(v) ? v : String(v || '').split(',');
  return arr.map(function (x) { return String(x).trim().toUpperCase(); }).filter(Boolean).sort().join(',');
}

// ============================================================
//  PENILAIAN
//  - Semua ujian selain di bawah : skala 0-100 (persentase berbobot), seperti sebelumnya.
//  - SMA/SMK KELAS 12            : skala IRT 200-800 (model logistik 2 parameter).
//      P(benar | theta) = 1 / (1 + exp(-a * (theta - b)))
//      b = tingkat kesulitan soal (-3 sangat mudah ... +3 sangat sulit), a = daya pembeda (0.1 ... 3, normal = 1)
//      theta ditaksir dengan Maximum Likelihood pada rentang [-3, 3] (soal kosong dihitung salah),
//      lalu skor = 500 + 100 * theta, dibatasi 200-800. Skor 500 = titik acuan instrumen (theta 0).
//      Skor di atas 725 = kategori Istimewa. Soal tanpa parameter memakai b = 0 dan a = 1.
// ============================================================
const IRT_JENJANG = ['SMA', 'SMK'];
const IRT_MIN = 200, IRT_MAX = 800, IRT_ANCHOR = 500, IRT_SCALE = 100, IRT_ISTIMEWA = 725;
const THETA_MIN = -3, THETA_MAX = 3, THETA_STEP = 0.005;

/** IRT 200-800 hanya untuk ujian SMA/SMK KELAS 12. Semua yang lain (SD, SMP, SMA/SMK kelas 10-11, Umum, atau kelas belum diisi) memakai 0-100. */
function skalaOf_(ex) { return ex && IRT_JENJANG.indexOf(String(ex.jenjang)) > -1 && String(ex.kelas).trim() === '12' ? 'irt' : 'persen'; }
function paramNum_(v) { return (v === '' || v === null || v === undefined) ? NaN : Number(v); }
/** Tingkat kesulitan b (default 0). */
function irtB_(s) { const n = paramNum_(s.kesulitan); return isNaN(n) ? 0 : Math.max(THETA_MIN, Math.min(THETA_MAX, n)); }
/** Daya pembeda a (default 1; harus > 0). */
function irtA_(s) { const n = paramNum_(s.dayaBeda); return (isNaN(n) || n <= 0) ? 1 : Math.min(3, Math.max(0.1, n)); }
function softplus_(x) { return x > 0 ? x + Math.log1p(Math.exp(-x)) : Math.log1p(Math.exp(x)); }

/** Taksiran kemampuan theta (MLE, kurva log-likelihood cekung sehingga hanya ada satu puncak). items: [{a,b,u}] u=1 benar, 0 salah/kosong. */
function irtTheta_(items) {
  if (!items.length) return 0;
  let best = THETA_MIN, bestLL = -Infinity;
  const n = Math.round((THETA_MAX - THETA_MIN) / THETA_STEP);
  for (let k = 0; k <= n; k++) {
    const th = THETA_MIN + k * THETA_STEP;
    let ll = 0;
    for (let i = 0; i < items.length; i++) {
      const z = items[i].a * (th - items[i].b);
      ll -= items[i].u ? softplus_(-z) : softplus_(z);
    }
    if (ll > bestLL) { bestLL = ll; best = th; }
  }
  return best;
}
function irtSkor_(theta) { return Math.max(IRT_MIN, Math.min(IRT_MAX, Math.round(IRT_ANCHOR + IRT_SCALE * theta))); }
function kategoriIrt_(skor) { return skor > IRT_ISTIMEWA ? 'Istimewa' : (skor >= IRT_ANCHOR ? 'Di atas acuan' : 'Di bawah acuan'); }

/** Menilai jawaban. Pilihan ganda tunggal: harus sama. Jawaban ganda & Benar/Salah: himpunan harus sama persis. ex menentukan skala skor. */
function grade_(soalList, answers, ex) {
  let benar = 0, salah = 0, kosong = 0, got = 0, total = 0;
  const detail = soalList.map(function (s) {
    const w = num_(s.bobot) || 1;
    total += w;
    let ans, ok = null;
    if (s.tipe === 'bs') {
      const n = bsParse_(s).length, a = normBS_(answers[s.id], n);
      ans = a.some(function (x) { return x !== '-'; }) ? a.join(',') : '';
      if (!ans) kosong++;
      else if (a.join(',') === normBS_(s.kunci, n).join(',')) { ok = true; benar++; got += w; }
      else { ok = false; salah++; }
      return { s: s, ans: ans, ok: ok };
    }
    ans = normKey_(answers[s.id]);
    if (!ans) kosong++;
    else if (ans === normKey_(s.kunci)) { ok = true; benar++; got += w; }
    else { ok = false; salah++; }
    return { s: s, ans: ans, ok: ok };
  });
  const skala = skalaOf_(ex);
  if (skala === 'irt') {
    const theta = irtTheta_(detail.map(function (d) { return { a: irtA_(d.s), b: irtB_(d.s), u: d.ok === true ? 1 : 0 }; }));
    const skor = detail.length ? irtSkor_(theta) : IRT_MIN;
    return { benar: benar, salah: salah, kosong: kosong, skor: skor, skala: 'irt', theta: Math.round(theta * 1000) / 1000, kategori: kategoriIrt_(skor), detail: detail };
  }
  return { benar: benar, salah: salah, kosong: kosong, skor: total ? Math.round(got / total * 1000) / 10 : 0, skala: 'persen', theta: null, kategori: '', detail: detail };
}

function resultPayload_(h, ex, soalList, answers) {
  const g = grade_(soalList, answers, ex);
  const out = {
    sid: h.id, judul: ex.judul, nama: h.namaPeserta, skor: g.skor, skala: g.skala, theta: g.theta, kategori: g.kategori, skorMin: g.skala === 'irt' ? IRT_MIN : 0, skorMax: g.skala === 'irt' ? IRT_MAX : 100, benar: g.benar, salah: g.salah, kosong: g.kosong,
    total: soalList.length, mulai: h.mulai, selesai: h.selesai, review: null
  };
  const cfg = {};
  readTable_('AppConfig').rows.forEach(function (r) { cfg[r.Key] = r.Value; });
  out.kota = cfg.KOTA || ''; out.ttd = cfg.TTDH_URL || ''; out.stempel = cfg.STEMPELH_URL || '';
  out.adminNama = (readTable_('Users').rows.find(function (r) { return r.role === 'admin'; }) || {}).nama || '';
  if (ex.tampilPembahasan === 'ya') {
    out.review = applyShuffle_(ex, h.id, g.detail.map(function (d) {
      const cq = clientQuestion_(d.s);
      return { id: cq.id, no: cq.no, tipe: cq.tipe, wacana: cq.wacana || '', teks: cq.teks, gambar: cq.gambar, opsi: cq.opsi, pernyataan: cq.pernyataan, kunci: d.s.tipe === 'bs' ? normBS_(d.s.kunci, bsParse_(d.s).length).join(',') : normKey_(d.s.kunci), jawaban: d.ans, benar: d.ok, pembahasan: d.s.pembahasan };
    }));
  }
  return out;
}

function finishExam_(p) {
  return withLock_(function () {
    const t = readTable_('Hasil');
    const h = t.rows.find(function (r) { return r.id === p.sid; });
    if (!h) throw new Error('Sesi ujian tidak ditemukan.');
    const ex = byId_(readTable_('Ujian'), h.idUjian);
    const soalList = questionsOf_(ex.id);
    if (h.status === 'selesai') {
      let saved = {};
      try { saved = JSON.parse(h.jawaban || '{}'); } catch (e) { saved = {}; }
      return resultPayload_(h, ex, soalList, saved);
    }
    let answers = (p.answers && typeof p.answers === 'object') ? p.answers : (cacheGet_('pf_pg_' + h.id) || {});
    const g = grade_(soalList, answers, ex);
    const fin = nowIso_();
    updateRow_(t, h, { jawaban: JSON.stringify(answers), skor: g.skor, benar: g.benar, salah: g.salah, kosong: g.kosong, selesai: fin, status: 'selesai' });
    cache_().remove('pf_pg_' + h.id);
    h.selesai = fin;
    return resultPayload_(h, ex, soalList, answers);
  });
}

function getResult_(p) {
  const h = readTable_('Hasil').rows.find(function (r) { return r.id === p.sid; });
  if (!h || h.status !== 'selesai') throw new Error('Hasil belum tersedia.');
  const ex = byId_(readTable_('Ujian'), h.idUjian);
  let saved = {};
  try { saved = JSON.parse(h.jawaban || '{}'); } catch (e) { saved = {}; }
  return resultPayload_(h, ex, questionsOf_(ex.id), saved);
}

// ============================================================
//  SISWA
// ============================================================

function studentDash_(p, sess) {
  const u = byId_(readTable_('Users'), sess.id);
  const att = readTable_('Absensi').rows.filter(function (r) { return r.idSiswa === u.id; })
    .sort(function (a, b) { return String(b.tanggal).localeCompare(String(a.tanggal)); });
  const cnt = { hadir: 0, izin: 0, sakit: 0, alfa: 0 };
  att.forEach(function (r) { if (cnt[r.status] !== undefined) cnt[r.status]++; });
  const bills = readTable_('Tagihan').rows.filter(function (r) { return r.idSiswa === u.id; })
    .sort(function (a, b) { return String(b.bulan).localeCompare(String(a.bulan)); });
  const unpaid = bills.filter(function (b) { return b.status !== 'lunas'; });
  const hasil = readTable_('Hasil').rows.filter(function (h) { return h.idPeserta === u.id && h.status === 'selesai'; });
  const soalCount = {};
  readTable_('Soal').rows.forEach(function (s) { soalCount[s.idUjian] = (soalCount[s.idUjian] || 0) + 1; });
  const titles = {};
  const skl = {};
  readTable_('Ujian').rows.forEach(function (e) { titles[e.id] = e.judul; skl[e.id] = skalaOf_(e); });
  const exams = readTable_('Ujian').rows.filter(function (e) { return e.status === 'aktif' && (e.akses === 'les' || e.akses === 'trial') && examFits_(e, u); })
    .map(function (e) {
      titles[e.id] = e.judul;
      const mine = hasil.filter(function (h) { return h.idUjian === e.id; }).sort(function (a, b) { return String(b.selesai).localeCompare(String(a.selesai)); });
      const o = examPub_(e, soalCount[e.id] || 0);
      o.lastScore = mine.length ? num_(mine[0].skor) : null;
      o.attempts = mine.length;
      return o;
    });
  const cfg = {};
  readTable_('AppConfig').rows.forEach(function (r) { cfg[r.Key] = r.Value; });
  return {
    profile: pubUser_(u),
    testi: (function () { const t = readTable_('Testimoni').rows.find(function (r) { return r.idSiswa === u.id; }); return t ? { isi: t.isi, status: testiStatus_(t), aktif: testiStatus_(t) === 'tampil', bintang: num_(t.bintang), kelas: t.kelas } : null; })(),
    attendance: { total: att.length, hadir: cnt.hadir, izin: cnt.izin, sakit: cnt.sakit, alfa: cnt.alfa, rate: att.length ? Math.round(cnt.hadir / att.length * 1000) / 10 : 0, rows: att.slice(0, 60).map(function (r) { return { tanggal: r.tanggal, status: r.status, catatan: r.catatan }; }) },
    bills: { unpaidCount: unpaid.length, unpaidTotal: unpaid.reduce(function (a, b) { return a + num_(b.nominal); }, 0), rows: bills.map(function (b) { const pt = billParts_(b); return { id: b.id, bulan: b.bulan, nominal: num_(b.nominal), spp: pt.spp, biayaLain: pt.biayaLain, rincian: pt.rincian, diskon: pt.diskon, diskonTipe: pt.diskonTipe, diskonNilai: pt.diskonNilai, status: b.status, tglBayar: b.tglBayar, createdAt: b.createdAt, catatan: b.catatan, buktiUrl: b.linkBukti || '', trf: trfText_(b), trfMetode: b.trfMetode || '', trfNama: b.trfNama || '', trfTgl: b.trfTgl || '', trfJam: b.trfJam || '', tolak: b.tolak || '' }; }) },
    exams: exams,
    history: hasil.filter(function (h) { return titles[h.idUjian] !== undefined; }).sort(function (a, b) { return String(b.selesai).localeCompare(String(a.selesai)); }).slice(0, 30).map(function (h) { return { sid: h.id, judul: titles[h.idUjian] || 'Ujian', skor: num_(h.skor), skala: skl[h.idUjian] || 'persen', selesai: h.selesai }; }),
    bankInfo: cfg.BANK_INFO || '', waAdmin: cfg.WA_ADMIN || '',
    ttd: cfg.TTD_URL || '', stempel: cfg.STEMPEL_URL || '', qris: cfg.QRIS_URL || '', adminNama: (readTable_('Users').rows.find(function (r) { return r.role === 'admin'; }) || {}).nama || ''
  };
}

// ============================================================
//  ADMIN: DASHBOARD
// ============================================================

function adminDash_() {
  const users = readTable_('Users').rows.filter(function (u) { return u.role === 'siswa'; });
  const active = users.filter(function (u) { return u.status !== 'nonaktif'; });
  const nameOf = {};
  users.forEach(function (u) { nameOf[u.id] = u; });
  const bills = readTable_('Tagihan').rows.filter(function (b) { return b.status !== 'lunas'; });
  const pay = readTable_('Pembayaran_Ujian').rows;
  const pending = pay.filter(function (x) { return x.status === 'menunggu'; });
  const exTable = readTable_('Ujian').rows;
  const titles = {};
  exTable.forEach(function (e) { titles[e.id] = e.judul; });
  const allTitles = titlesAll_();
  const sold = {};
  pay.forEach(function (x) {
    const g = sold[x.idUjian] || (sold[x.idUjian] = { id: x.idUjian, judul: allTitles[x.idUjian] || '(paket dihapus)', terjual: 0, omzet: 0, menunggu: 0, terakhir: '' });
    if (x.status === 'disetujui') { g.terjual++; g.omzet += num_(x.nominal); const d = String(x.verifiedAt || x.createdAt || ''); if (d > g.terakhir) g.terakhir = d; }
    else if (x.status === 'menunggu') g.menunggu++;
  });
  const pembeli = pay.filter(function (x) { return x.status === 'disetujui'; }).slice(-6).reverse().map(function (x) { return { nama: x.nama, judul: allTitles[x.idUjian] || '-', nominal: num_(x.nominal), tgl: String(x.verifiedAt || x.createdAt || '') }; });
  const paketRekap = Object.keys(sold).map(function (i) { return sold[i]; }).filter(function (g) { return g.terjual || g.menunggu; }).sort(function (a, b) { return b.terjual - a.terjual || b.omzet - a.omzet; });
  const hasil = readTable_('Hasil').rows.filter(function (h) { return h.status === 'selesai'; });
  const today = todayStr_();
  const att = readTable_('Absensi').rows.filter(function (a) { return a.tanggal === today; });
  const cnt = { hadir: 0, izin: 0, sakit: 0, alfa: 0 };
  att.forEach(function (a) { if (cnt[a.status] !== undefined) cnt[a.status]++; });
  return {
    siswaAktif: active.length,
    tagihan: { count: bills.length, total: bills.reduce(function (a, b) { return a + num_(b.nominal); }, 0) },
    tagihanVerif: (function () { const w = bills.filter(function (b) { return b.status === 'menunggu'; }); return { count: w.length, total: w.reduce(function (a, b) { return a + num_(b.nominal); }, 0), names: w.slice(0, 3).map(function (b) { return (nameOf[b.idSiswa] || {}).nama || '-'; }) }; })(),
    pembayaran: { count: pending.length, total: pending.reduce(function (a, b) { return a + num_(b.nominal); }, 0), rows: pending.slice(-5).reverse().map(function (x) { return { id: x.id, nama: x.nama, wa: x.wa, judul: titles[x.idUjian] || '-', nominal: num_(x.nominal), buktiUrl: x.buktiUrl, trf: trfText_(x), trfMetode: x.trfMetode || '', trfNama: x.trfNama || '', trfTgl: x.trfTgl || '', trfJam: x.trfJam || '' }; }) },
    paketRekap: { items: paketRekap.slice(0, 15), totalTerjual: paketRekap.reduce(function (a, g) { return a + g.terjual; }, 0), totalOmzet: paketRekap.reduce(function (a, g) { return a + g.omzet; }, 0), jumlahPaket: paketRekap.length, pembeli: pembeli },
    ujian: { aktif: exTable.filter(function (e) { return e.status === 'aktif'; }).length, sesiSelesai: hasil.length },
    unpaidRows: bills.slice(0, 5).map(function (b) { const u = nameOf[b.idSiswa] || {}; return { id: b.id, nama: u.nama || '-', wa: u.wa || '', info: (u.jenjang || '') + ' ' + (u.kelas || ''), bulan: b.bulan, nominal: num_(b.nominal) }; }),
    presensi: { hari: today, total: att.length, hadir: cnt.hadir, izin: cnt.izin, sakit: cnt.sakit, alfa: cnt.alfa, rate: att.length ? Math.round(cnt.hadir / att.length * 100) : 0 }
  };
}

// ============================================================
//  ADMIN: SISWA
// ============================================================

function studentList_() {
  return readTable_('Users').rows.filter(function (u) { return u.role === 'siswa'; }).map(function (u) {
    const o = pubUser_(u); o.status = u.status; o.spp = num_(u.spp); return o;
  });
}

function studentSave_(p) {
  const nama = str_(p.nama, 80);
  const username = str_(p.username, 40).toLowerCase();
  if (nama.length < 2) throw new Error('Nama wajib diisi.');
  if (JENJANG.indexOf(p.jenjang) < 0) throw new Error('Pilih jenjang SD, SMP, SMA, atau SMK.');
  if (!/^[a-z0-9._-]{3,}$/.test(username)) throw new Error('Username minimal 3 karakter (huruf kecil, angka, titik, strip).');
  return withLock_(function () {
    const t = readTable_('Users');
    const dup = t.rows.find(function (u) { return String(u.username).toLowerCase() === username && String(u.id) !== String(p.id || ''); });
    if (dup) throw new Error('Username sudah dipakai.');
    const fields = { nama: nama, jenjang: p.jenjang, kelas: str_(p.kelas, 10), program: (p.jenjang === 'SMA' && PROGRAM.indexOf(p.program) > -1) ? p.program : '', wa: str_(p.wa, 20).replace(/\D/g, ''), username: username, status: p.status === 'nonaktif' ? 'nonaktif' : 'aktif', spp: num_(p.spp) };
    if (p.id) {
      const u = byId_(t, p.id);
      if (p.password) { if (String(p.password).length < 6) throw new Error('Password minimal 6 karakter.'); fields.passHash = hash_(String(p.password)); }
      updateRow_(t, u, fields);
    } else {
      if (String(p.password || '').length < 6) throw new Error('Password awal minimal 6 karakter.');
      fields.id = uuid_(); fields.role = 'siswa'; fields.passHash = hash_(String(p.password)); fields.createdAt = nowIso_();
      append_('Users', [fields]);
    }
    return true;
  });
}

function studentDelete_(p) {
  return withLock_(function () {
    const t = readTable_('Users');
    let hit;
    if (p.all) hit = t.rows.filter(function (u) { return u.role === 'siswa'; });
    else {
      const want = {};
      (Array.isArray(p.ids) ? p.ids : [p.id]).slice(0, 500).forEach(function (x) { want[String(x)] = true; });
      hit = t.rows.filter(function (u) { return u.role === 'siswa' && want[String(u.id)]; });
      if (!hit.length && !Array.isArray(p.ids)) throw new Error('Hanya akun siswa yang dapat dihapus.');
    }
    if (!hit.length) return { deleted: 0 };
    const gone = {}; hit.forEach(function (u) { gone[String(u.id)] = true; });
    const at = readTable_('Absensi');
    rewrite_(at, at.rows.filter(function (a) { return !gone[String(a.idSiswa)]; }));
    const tg = readTable_('Tagihan');
    const bukti = [];
    tg.rows.forEach(function (r) { if (gone[String(r.idSiswa)]) driveIdsIn_([r.linkBukti]).forEach(function (id) { bukti.push(id); }); });
    rewrite_(tg, tg.rows.filter(function (r) { return !gone[String(r.idSiswa)]; }));
    /* Testimoni sengaja tidak ikut dihapus: tetap tersimpan walau akun siswa dihapus. */
    hit.map(function (u) { return u._row; }).sort(function (a, b) { return b - a; }).forEach(function (n) { delRow_(t, n); });
    trashUnreferenced_(bukti);
    clearPub_();
    return { deleted: hit.length };
  });
}

// ============================================================
//  ADMIN: ABSENSI
// ============================================================

function attendanceGet_(p) {
  const tanggal = str_(p.tanggal, 10) || todayStr_();
  const siswa = readTable_('Users').rows.filter(function (u) {
    return u.role === 'siswa' && u.status !== 'nonaktif' && (!p.jenjang || u.jenjang === p.jenjang) && (!p.kelas || String(u.kelas) === String(p.kelas));
  });
  const map = {};
  readTable_('Absensi').rows.forEach(function (a) { if (a.tanggal === tanggal) map[a.idSiswa] = a; });
  return {
    tanggal: tanggal,
    rows: siswa.map(function (u) {
      const a = map[u.id];
      return { idSiswa: u.id, nama: u.nama, jenjang: u.jenjang, kelas: u.kelas, status: a ? a.status : '', catatan: a ? a.catatan : '' };
    })
  };
}

function attendanceSave_(p) {
  const tanggal = str_(p.tanggal, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) throw new Error('Tanggal tidak valid.');
  const valid = ['hadir', 'izin', 'sakit', 'alfa'];
  const items = (p.items || []).filter(function (i) { return valid.indexOf(i.status) > -1; });
  return withLock_(function () {
    const t = readTable_('Absensi');
    const existing = {};
    t.rows.forEach(function (a) { if (a.tanggal === tanggal) existing[a.idSiswa] = a; });
    const fresh = [];
    items.forEach(function (i) {
      const ex = existing[i.idSiswa];
      if (ex) {
        if (ex.status !== i.status || String(ex.catatan) !== String(i.catatan || '')) updateRow_(t, ex, { status: i.status, catatan: str_(i.catatan, 200) });
      } else {
        fresh.push({ id: uuid_(), idSiswa: i.idSiswa, tanggal: tanggal, status: i.status, catatan: str_(i.catatan, 200), createdAt: nowIso_() });
      }
    });
    append_('Absensi', fresh);
    return { disimpan: items.length };
  });
}

function attendanceRecap_(p) {
  const bulan = str_(p.bulan, 7) || todayStr_().slice(0, 7);
  const siswa = readTable_('Users').rows.filter(function (u) { return u.role === 'siswa'; });
  const agg = {};
  readTable_('Absensi').rows.forEach(function (a) {
    if (String(a.tanggal).slice(0, 7) !== bulan) return;
    const o = agg[a.idSiswa] = agg[a.idSiswa] || { hadir: 0, izin: 0, sakit: 0, alfa: 0 };
    if (o[a.status] !== undefined) o[a.status]++;
  });
  return {
    bulan: bulan,
    rows: siswa.map(function (u) {
      const o = agg[u.id] || { hadir: 0, izin: 0, sakit: 0, alfa: 0 };
      const total = o.hadir + o.izin + o.sakit + o.alfa;
      return { nama: u.nama, jenjang: u.jenjang, kelas: u.kelas, hadir: o.hadir, izin: o.izin, sakit: o.sakit, alfa: o.alfa, rate: total ? Math.round(o.hadir / total * 100) : 0 };
    })
  };
}

// ============================================================
//  ADMIN: TAGIHAN
// ============================================================

function billParts_(b) {
  let rincian = [];
  try { rincian = b.rincian ? JSON.parse(b.rincian) : []; } catch (e) { rincian = []; }
  const lain = b.biayaLain === '' || b.biayaLain === undefined ? rincian.reduce(function (a, x) { return a + num_(x.n); }, 0) : num_(b.biayaLain);
  const spp = b.spp === '' || b.spp === undefined ? Math.max(0, num_(b.nominal) - lain) : num_(b.spp);
  return { spp: spp, biayaLain: lain, rincian: rincian, diskon: num_(b.diskon), diskonTipe: b.diskonTipe || '', diskonNilai: num_(b.diskonNilai) };
}

/** Hitung diskon dalam rupiah. tipe: 'persen' atau 'rp'. */
function diskonOf_(gross, d) {
  const tipe = d && d.tipe === 'persen' ? 'persen' : (d && d.tipe === 'rp' ? 'rp' : '');
  const nilai = Math.max(0, num_(d && d.nilai));
  if (!tipe || !nilai) return { rp: 0, tipe: '', nilai: 0 };
  const rp = tipe === 'persen' ? Math.round(gross * Math.min(nilai, 100) / 100) : Math.min(Math.round(nilai), gross);
  return { rp: rp, tipe: tipe, nilai: tipe === 'persen' ? Math.min(nilai, 100) : Math.round(nilai) };
}

function cleanBiaya_(list) {
  return (Array.isArray(list) ? list : []).slice(0, 10).map(function (x) {
    return { k: str_(x && x.k, 60), n: Math.round(num_(x && x.n)) };
  }).filter(function (x) { return x.n > 0; }).map(function (x) { return { k: x.k || 'Biaya lain', n: x.n }; });
}

function billingList_() {
  const users = {};
  readTable_('Users').rows.forEach(function (u) { users[u.id] = u; });
  return readTable_('Tagihan').rows.map(function (b) {
    const u = users[b.idSiswa] || {};
    const pt = billParts_(b);
    return { id: b.id, idSiswa: b.idSiswa, nama: u.nama || '(dihapus)', wa: u.wa || '', jenjang: u.jenjang || '', kelas: u.kelas || '', bulan: b.bulan, nominal: num_(b.nominal), spp: pt.spp, biayaLain: pt.biayaLain, rincian: pt.rincian, diskon: pt.diskon, diskonTipe: pt.diskonTipe, diskonNilai: pt.diskonNilai, status: b.status, tglBayar: b.tglBayar, catatan: b.catatan, createdAt: b.createdAt, buktiUrl: b.linkBukti || '', trf: trfText_(b), trfMetode: b.trfMetode || '', trfNama: b.trfNama || '', trfTgl: b.trfTgl || '', trfJam: b.trfJam || '', tolak: b.tolak || '' };
  }).sort(function (a, b) { return String(b.bulan).localeCompare(String(a.bulan)) || String(a.nama).localeCompare(String(b.nama)); });
}

/** Terbitkan tagihan per siswa. p.rows = [{ idSiswa, spp (kosong = SPP siswa), biaya: [{k, n}], catatan }] */
function billingCreate_(p) {
  const bulan = str_(p.bulan, 7);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(bulan)) throw new Error('Pilih bulan tagihan.');
  const rows = (Array.isArray(p.rows) ? p.rows : []).slice(0, 300);
  if (!rows.length) throw new Error('Pilih minimal satu siswa.');
  return withLock_(function () {
    const users = {};
    readTable_('Users').rows.forEach(function (u) { if (u.role === 'siswa') users[u.id] = u; });
    const have = {};
    readTable_('Tagihan').rows.forEach(function (b) { if (billParts_(b).spp > 0) have[b.idSiswa + '|' + b.bulan] = true; });
    const fresh = []; let skip = 0;
    rows.forEach(function (r) {
      const u = users[r.idSiswa];
      if (!u) { skip++; return; }
      const spp = (r.spp === '' || r.spp === undefined || r.spp === null) ? num_(u.spp) : Math.max(0, Math.round(num_(r.spp)));
      const biaya = cleanBiaya_(r.biaya);
      const lain = biaya.reduce(function (a, x) { return a + x.n; }, 0);
      if (spp + lain <= 0) { skip++; return; }
      if (spp > 0 && have[u.id + '|' + bulan]) { skip++; return; }
      if (spp > 0) have[u.id + '|' + bulan] = true;
      const dk = diskonOf_(spp + lain, r.diskon || p.diskon);
      const total = spp + lain - dk.rp;
      fresh.push({ id: uuid_(), idSiswa: u.id, bulan: bulan, nominal: total, diskon: dk.rp, diskonTipe: dk.tipe, diskonNilai: dk.nilai, status: total <= 0 ? 'lunas' : 'belum', tglBayar: total <= 0 ? todayStr_() : '', linkBukti: '', catatan: str_(r.catatan || p.catatan, 200), createdAt: nowIso_(), spp: spp, biayaLain: lain, rincian: biaya.length ? JSON.stringify(biaya) : '' });
    });
    append_('Tagihan', fresh);
    return { dibuat: fresh.length, dilewati: skip };
  });
}

function billingMark_(p) {
  return withLock_(function () {
    const t = readTable_('Tagihan');
    const b = byId_(t, p.id);
    const lunas = p.status === 'lunas';
    updateRow_(t, b, { status: lunas ? 'lunas' : 'belum', tglBayar: lunas ? (str_(p.tglBayar, 10) || todayStr_()) : '', linkBukti: str_(p.linkBukti, 300) || b.linkBukti });
    return true;
  });
}

function billingUpdate_(p) {
  return withLock_(function () {
    const t = readTable_('Tagihan');
    const b = byId_(t, p.id);
    const spp = Math.max(0, Math.round(num_(p.spp)));
    const biaya = cleanBiaya_(p.biaya);
    const lain = biaya.reduce(function (a, x) { return a + x.n; }, 0);
    if (spp + lain <= 0) throw new Error('Total tagihan harus lebih dari 0.');
    const dk = diskonOf_(spp + lain, p.diskon);
    const total = spp + lain - dk.rp;
    updateRow_(t, b, { nominal: total, diskon: dk.rp, diskonTipe: dk.tipe, diskonNilai: dk.nilai, spp: spp, biayaLain: lain, rincian: biaya.length ? JSON.stringify(biaya) : '', catatan: str_(p.catatan, 200) });
    return true;
  });
}

/** Siswa mengunggah bukti bayar untuk tagihannya sendiri; status menjadi 'menunggu' sampai admin memverifikasi. */
function billingProof_(p, sess) {
  if (!p.data) throw new Error('Pilih gambar bukti pembayaran.');
  const t0 = readTable_('Tagihan');
  const b0 = byId_(t0, p.id);
  if (String(b0.idSiswa) !== String(sess.id)) throw new Error('Tagihan tidak ditemukan.');
  if (b0.status === 'lunas') throw new Error('Tagihan ini sudah lunas.');
  const trf = trfFields_(p, true);
  const up = saveImage_(p.data, p.name, p.mime, 'UPLOAD_BUKTI');
  return withLock_(function () {
    const t = readTable_('Tagihan');
    const b = byId_(t, p.id);
    const old = driveIdsIn_([b.linkBukti]);
    updateRow_(t, b, { linkBukti: up.url, status: 'menunggu', tolak: '', buktiAt: nowIso_(), trfMetode: trf.trfMetode, trfNama: trf.trfNama, trfTgl: trf.trfTgl, trfJam: trf.trfJam });
    trashUnreferenced_(old);
    return true;
  });
}

/** Admin menolak bukti: tagihan kembali 'belum', siswa bisa mengunggah ulang. */
function billingReject_(p) {
  return withLock_(function () {
    const t = readTable_('Tagihan');
    const b = byId_(t, p.id);
    const old = driveIdsIn_([b.linkBukti]);
    updateRow_(t, b, { status: 'belum', linkBukti: '', tolak: str_(p.catatan, 200) || 'Bukti tidak sesuai.', buktiAt: '' });
    trashUnreferenced_(old);
    return true;
  });
}

function billingDelete_(p) {
  return withLock_(function () {
    const t = readTable_('Tagihan');
    if (p.all) {
      const n = t.rows.length, bukti = [];
      t.rows.forEach(function (r) { driveIdsIn_([r.linkBukti]).forEach(function (id) { bukti.push(id); }); });
      rewrite_(t, []);
      trashUnreferenced_(bukti);
      clearPub_();
      return { deleted: n };
    }
    const b = byId_(t, p.id);
    delRow_(t, b._row);
    trashUnreferenced_(driveIdsIn_([b.linkBukti]));
    return true;
  });
}

// ============================================================
//  ADMIN: UJIAN & SOAL
// ============================================================

function examList_() {
  const soal = {};
  readTable_('Soal').rows.forEach(function (s) { soal[s.idUjian] = (soal[s.idUjian] || 0) + 1; });
  const peserta = {};
  readTable_('Hasil').rows.forEach(function (h) { if (h.status === 'selesai') peserta[h.idUjian] = (peserta[h.idUjian] || 0) + 1; });
  return readTable_('Ujian').rows.map(function (e) {
    const o = examPub_(e, soal[e.id] || 0);
    o.status = e.status; o.tampilPembahasan = e.tampilPembahasan; o.acakSoal = e.acakSoal || 'tidak'; o.acakOpsi = e.acakOpsi || 'tidak'; o.peserta = peserta[e.id] || 0;
    return o;
  });
}

function examSave_(p) {
  const judul = str_(p.judul, 150);
  if (judul.length < 3) throw new Error('Judul ujian wajib diisi.');
  if (['les', 'trial', 'berbayar'].indexOf(p.akses) < 0) throw new Error('Pilih jenis akses ujian.');
  const durasi = Math.round(num_(p.durasi));
  if (durasi < 1 || durasi > 300) throw new Error('Durasi 1 sampai 300 menit.');
  const harga = p.akses === 'berbayar' ? num_(p.harga) : 0;
  if (p.akses === 'berbayar' && harga <= 0) throw new Error('Isi harga untuk ujian berbayar.');
  return withLock_(function () {
    const t = readTable_('Ujian');
    const jj = (JENJANG.indexOf(p.jenjang) > -1 || p.jenjang === 'Umum') ? p.jenjang : 'SMA';
    const kk = (KELAS_UJIAN[jj] || []).indexOf(Math.round(num_(p.kelas))) > -1 ? String(Math.round(num_(p.kelas))) : '';
    const fields = { judul: judul, jenjang: jj, kelas: kk, program: (jj === 'SMA' && PROGRAM.indexOf(p.program) > -1) ? p.program : '', durasi: durasi, akses: p.akses, harga: harga, status: p.status === 'draft' ? 'draft' : 'aktif', deskripsi: str_(p.deskripsi, 400), tampilPembahasan: p.tampilPembahasan === 'tidak' ? 'tidak' : 'ya', acakSoal: p.acakSoal === 'ya' ? 'ya' : 'tidak', acakOpsi: p.acakOpsi === 'ya' ? 'ya' : 'tidak', tglTerbit: /^\d{4}-\d{2}-\d{2}$/.test(String(p.tglTerbit || '')) ? String(p.tglTerbit) : '' };
    let id = p.id;
    if (id) updateRow_(t, byId_(t, id), fields);
    else { id = uuid_(); fields.id = id; fields.createdAt = nowIso_(); append_('Ujian', [fields]); }
    clearPub_();
    return { id: id };
  });
}

/** Hapus semua riwayat hasil (Hasil) milik ujian yang dihapus, termasuk yang tampil di dashboard siswa. */
function purgeHasilByExam_(want) {
  const t = readTable_('Hasil');
  const keep = t.rows.filter(function (h) { return !want[String(h.idUjian)]; });
  if (keep.length === t.rows.length) return;
  t.rows.forEach(function (h) { if (want[String(h.idUjian)]) cache_().remove('pf_pg_' + h.id); });
  rewrite_(t, keep);
}

/** Siswa menghapus riwayat latihannya sendiri (satu per satu atau semua). */
function studentResultDelete_(p, sess) {
  return withLock_(function () {
    const t = readTable_('Hasil');
    let hit;
    if (p.all) {
      hit = t.rows.filter(function (h) { return h.idPeserta === sess.id && h.status === 'selesai'; });
    } else {
      const want = {};
      (Array.isArray(p.sids) ? p.sids : []).slice(0, 200).forEach(function (s) { want[String(s)] = true; });
      hit = t.rows.filter(function (h) { return want[String(h.id)] && h.idPeserta === sess.id && h.status === 'selesai'; });
    }
    hit.forEach(function (h) { cache_().remove('pf_pg_' + h.id); });
    hit.map(function (r) { return r._row; }).sort(function (a, b) { return b - a; }).forEach(function (n) { delRow_(t, n); });
    return { deleted: hit.length };
  });
}

function examDelete_(p) {
  return withLock_(function () {
    if (p.all) {
      const ut = readTable_('Ujian'), sa = readTable_('Soal');
      let ids = [];
      sa.rows.forEach(function (s) { ids = ids.concat(soalIds_(s)); });
      const n = ut.rows.length;
      ut.rows.forEach(function (u) { cache_().remove('pf_q2_' + u.id); });
      const allIds = {}; ut.rows.forEach(function (u) { allIds[String(u.id)] = true; });
      purgeHasilByExam_(allIds);
      rewrite_(ut, []);
      rewrite_(sa, []);
      trashUnreferenced_(ids);
      clearPub_();
      return { deleted: n };
    }
    if (Array.isArray(p.ids)) {
      const want = {}; p.ids.slice(0, 300).forEach(function (i) { want[String(i)] = true; });
      const ut = readTable_('Ujian'), sa = readTable_('Soal');
      const hitU = ut.rows.filter(function (u) { return want[String(u.id)]; });
      let ids = [];
      sa.rows.forEach(function (s) { if (want[String(s.idUjian)]) ids = ids.concat(soalIds_(s)); });
      hitU.forEach(function (u) { cache_().remove('pf_q2_' + u.id); });
      purgeHasilByExam_(want);
      rewrite_(ut, ut.rows.filter(function (u) { return !want[String(u.id)]; }));
      rewrite_(sa, sa.rows.filter(function (s) { return !want[String(s.idUjian)]; }));
      trashUnreferenced_(ids);
      clearPub_();
      return { deleted: hitU.length };
    }
    const t = readTable_('Ujian');
    delRow_(t, byId_(t, p.id)._row);
    const st = readTable_('Soal');
    let cand = [];
    st.rows.forEach(function (s) { if (String(s.idUjian) === String(p.id)) cand = cand.concat(soalIds_(s)); });
    rewrite_(st, st.rows.filter(function (s) { return String(s.idUjian) !== String(p.id); }));
    trashUnreferenced_(cand);
    cache_().remove('pf_q2_' + p.id);
    const one = {}; one[String(p.id)] = true; purgeHasilByExam_(one);
    clearPub_();
    return true;
  });
}

function questionList_(p) {
  const ex = byId_(readTable_('Ujian'), p.idUjian);
  return { exam: examPub_(ex, 0), questions: questionsOf_(ex.id).map(function (s) {
    return { id: s.id, urutan: num_(s.urutan), tipe: s.tipe, wacana: s.wacana || '', teks: s.teks, gambar: s.gambar, opsiA: s.opsiA, opsiB: s.opsiB, opsiC: s.opsiC, opsiD: s.opsiD, opsiE: s.opsiE, kunci: s.kunci, bobot: num_(s.bobot) || 1, kesulitan: s.kesulitan, dayaBeda: s.dayaBeda, pembahasan: s.pembahasan, idBank: s.idBank || '' };
  }) };
}

/** Parameter IRT opsional: kosong = belum dikalibrasi (pakai b=0, a=1). */
function irtField_(v, min, max, label) {
  if (v === '' || v === null || v === undefined) return '';
  const n = Number(String(v).replace(',', '.'));
  if (isNaN(n)) throw new Error(label + ' harus berupa angka.');
  if (n < min || n > max) throw new Error(label + ' harus antara ' + min + ' dan ' + max + '.');
  return Math.round(n * 100) / 100;
}

/** Validasi & normalisasi satu soal (dipakai editor ujian maupun editor bank soal). */
function qFields_(p) {
  const tipe = p.tipe === 'bs' ? 'bs' : (p.tipe === 'ganda' ? 'ganda' : 'tunggal');
  const teks = String(p.teks || '').trim().slice(0, 4000);
  const gambar = str_(p.gambar, 500);
  if (!teks && !gambar) throw new Error('Isi teks soal atau gambar.');
  if (gambar && !/^https?:\/\//i.test(gambar)) throw new Error('URL gambar harus diawali http:// atau https://');
  const opsi = {};
  let keys;
  if (tipe === 'bs') {
    let st = [];
    try { st = JSON.parse(p.pernyataan); } catch (e) { st = []; }
    if (!Array.isArray(st)) st = [];
    st = st.map(function (x) { return String(x || '').trim().slice(0, 1000); });
    if (st.length < 2 || st.length > 10) throw new Error('Soal Benar/Salah memerlukan 2 sampai 10 pernyataan.');
    if (st.some(function (x) { return !x; })) throw new Error('Semua pernyataan harus diisi.');
    keys = normBS_(p.kunci, st.length);
    if (keys.some(function (x) { return x === '-'; })) throw new Error('Tentukan kunci Benar atau Salah untuk setiap pernyataan.');
    opsi.A = JSON.stringify(st); opsi.B = ''; opsi.C = ''; opsi.D = ''; opsi.E = '';
  } else {
    ['A', 'B', 'C', 'D', 'E'].forEach(function (k) { opsi[k] = String(p['opsi' + k] || '').trim().slice(0, 3000); });
    if (!opsi.A || !opsi.B) throw new Error('Opsi A dan B wajib diisi.');
    keys = normKey_(p.kunci).split(',').filter(Boolean);
    if (!keys.length) throw new Error('Pilih kunci jawaban.');
    keys.forEach(function (k) { if (!opsi[k]) throw new Error('Kunci ' + k + ' mengarah ke opsi kosong.'); });
    if (tipe === 'tunggal' && keys.length !== 1) throw new Error('Tipe satu jawaban harus tepat 1 kunci.');
    if (tipe === 'ganda' && keys.length < 2) throw new Error('Tipe jawaban ganda memerlukan minimal 2 kunci.');
  }
  const bobot = num_(p.bobot) > 0 ? num_(p.bobot) : 1;
  const kesulitan = irtField_(p.kesulitan, THETA_MIN, THETA_MAX, 'Tingkat kesulitan (b)');
  const dayaBeda = irtField_(p.dayaBeda, 0.1, 3, 'Daya pembeda (a)');
  return { tipe: tipe, wacana: String(p.wacana || '').trim().slice(0, 20000), teks: teks, gambar: gambar, opsiA: opsi.A, opsiB: opsi.B, opsiC: opsi.C, opsiD: opsi.D, opsiE: opsi.E, kunci: keys.join(','), bobot: bobot, kesulitan: kesulitan, dayaBeda: dayaBeda, pembahasan: String(p.pembahasan || '').trim().slice(0, 3000) };
}

function questionSave_(p) {
  const f = qFields_(p);
  return withLock_(function () {
    const ex = byId_(readTable_('Ujian'), p.idUjian);
    const t = readTable_('Soal');
    const bt = readTable_('Bank');
    const fields = Object.assign({ idUjian: ex.id }, f);
    let id = p.id, old = null;
    if (id) { old = byId_(t, id); fields.idBank = old.idBank || ''; }
    /* sinkron ke Bank Soal: soal baru otomatis tersimpan juga di bank; edit memperbarui salinan bank-nya */
    const brow = old && old.idBank ? bt.rows.find(function (r) { return r.id === old.idBank; }) : null;
    if (brow) { const bc = soalIds_(brow); updateRow_(bt, brow, f); trashUnreferenced_(bc); }
    else if (!old || !old.idBank) {
      const bid = uuid_();
      append_('Bank', [Object.assign({ id: bid, jenjang: ex.jenjang || '', kategori: '', sumber: ex.judul || '', createdAt: nowIso_() }, f)]);
      fields.idBank = bid;
    }
    if (old) { const cand = soalIds_(old); updateRow_(t, old, fields); trashUnreferenced_(cand); }
    else {
      const mine = t.rows.filter(function (s) { return String(s.idUjian) === String(ex.id); });
      id = uuid_(); fields.id = id; fields.urutan = mine.reduce(function (m, s) { return Math.max(m, num_(s.urutan)); }, 0) + 1; fields.createdAt = nowIso_();
      append_('Soal', [fields]);
    }
    cache_().remove('pf_q2_' + ex.id);
    clearPub_();
    return { id: id };
  });
}

// ============================================================
//  BANK SOAL (kumpulan semua soal; paket ujian mengambil salinan dari sini)
// ============================================================

/** Salin soal ujian yang belum punya padanan di bank (data lama sebelum fitur bank soal ada). */
function bankSync_() {
  const sa = readTable_('Soal');
  const miss = sa.rows.filter(function (s) { return !s.idBank; });
  if (!miss.length) return;
  const ex = {}; readTable_('Ujian').rows.forEach(function (u) { ex[u.id] = u; });
  const out = [];
  miss.forEach(function (s) {
    const u = ex[s.idUjian] || {}, bid = uuid_();
    s.idBank = bid;
    out.push({ id: bid, tipe: s.tipe, wacana: s.wacana || '', teks: s.teks, gambar: s.gambar, opsiA: s.opsiA, opsiB: s.opsiB, opsiC: s.opsiC, opsiD: s.opsiD, opsiE: s.opsiE, kunci: s.kunci, bobot: s.bobot, kesulitan: s.kesulitan, dayaBeda: s.dayaBeda, pembahasan: s.pembahasan, jenjang: u.jenjang || '', kategori: '', sumber: u.judul || '', createdAt: s.createdAt || nowIso_() });
  });
  append_('Bank', out);
  rewrite_(sa, sa.rows);
}

function bankList_() {
  if (readTable_('Soal').rows.some(function (s) { return !s.idBank; })) withLock_(bankSync_);
  const ex = {}; readTable_('Ujian').rows.forEach(function (u) { ex[u.id] = u.judul; });
  const uses = {};
  readTable_('Soal').rows.forEach(function (s) {
    if (!s.idBank || !ex[s.idUjian]) return;
    (uses[s.idBank] = uses[s.idBank] || []);
    if (uses[s.idBank].indexOf(ex[s.idUjian]) < 0) uses[s.idBank].push(ex[s.idUjian]);
  });
  const rows = readTable_('Bank').rows.sort(function (a, b) { return String(a.createdAt).localeCompare(String(b.createdAt)); });
  return { questions: rows.map(function (b, i) {
    const u = uses[b.id] || [];
    return { id: b.id, urutan: i + 1, tipe: b.tipe, wacana: b.wacana || '', teks: b.teks, gambar: b.gambar, opsiA: b.opsiA, opsiB: b.opsiB, opsiC: b.opsiC, opsiD: b.opsiD, opsiE: b.opsiE, kunci: b.kunci, bobot: num_(b.bobot) || 1, kesulitan: b.kesulitan, dayaBeda: b.dayaBeda, pembahasan: b.pembahasan, jenjang: b.jenjang || '', kategori: b.kategori || '', sumber: b.sumber || '', dipakai: u.length, paket: u.slice(0, 6) };
  }) };
}

function bankSave_(p) {
  const f = qFields_(p);
  f.jenjang = JENJANG_BANK.indexOf(p.jenjang) > -1 ? p.jenjang : '';
  f.kategori = str_(p.kategori, 60);
  return withLock_(function () {
    const t = readTable_('Bank');
    let id = p.id;
    if (id) { const old = byId_(t, id); const cand = soalIds_(old); updateRow_(t, old, f); trashUnreferenced_(cand); }
    else { id = uuid_(); f.id = id; f.sumber = 'Bank Soal'; f.createdAt = nowIso_(); append_('Bank', [f]); }
    return { id: id };
  });
}

function bankDelete_(p) {
  return withLock_(function () {
    const t = readTable_('Bank');
    const want = {};
    if (p.all) t.rows.forEach(function (r) { want[r.id] = true; });
    else (Array.isArray(p.ids) ? p.ids : [p.id]).slice(0, 1000).forEach(function (i) { want[String(i)] = true; });
    const hit = t.rows.filter(function (r) { return want[r.id]; });
    let cand = []; hit.forEach(function (r) { cand = cand.concat(soalIds_(r)); });
    rewrite_(t, t.rows.filter(function (r) { return !want[r.id]; }));
    trashUnreferenced_(cand);
    return { deleted: hit.length };
  });
}

/** Ambil soal dari bank ke sebuah ujian (disalin; soal di ujian tidak ikut berubah bila bank diedit). */
function bankPick_(p) {
  return withLock_(function () {
    const ex = byId_(readTable_('Ujian'), p.idUjian);
    const bt = readTable_('Bank'), st = readTable_('Soal');
    const byB = {}; bt.rows.forEach(function (b) { byB[b.id] = b; });
    const have = {}; let max = 0;
    st.rows.forEach(function (s) { if (String(s.idUjian) === String(ex.id)) { max = Math.max(max, num_(s.urutan)); if (s.idBank) have[s.idBank] = true; } });
    const out = []; let skipped = 0;
    (Array.isArray(p.ids) ? p.ids : []).slice(0, 500).forEach(function (bid) {
      const b = byB[String(bid)];
      if (!b) return;
      if (have[b.id]) { skipped++; return; }
      have[b.id] = true;
      out.push({ id: uuid_(), idUjian: ex.id, urutan: ++max, tipe: b.tipe, wacana: b.wacana || '', teks: b.teks, gambar: b.gambar, opsiA: b.opsiA, opsiB: b.opsiB, opsiC: b.opsiC, opsiD: b.opsiD, opsiE: b.opsiE, kunci: b.kunci, bobot: b.bobot, kesulitan: b.kesulitan, dayaBeda: b.dayaBeda, pembahasan: b.pembahasan, createdAt: nowIso_(), idBank: b.id });
    });
    append_('Soal', out);
    cache_().remove('pf_q2_' + ex.id);
    clearPub_();
    return { added: out.length, skipped: skipped };
  });
}

function questionDelete_(p) {
  return withLock_(function () {
    const t = readTable_('Soal');
    const s = byId_(t, p.id);
    const rest = t.rows.filter(function (x) { return x.id !== s.id; });
    let n = 0;
    rest.filter(function (x) { return String(x.idUjian) === String(s.idUjian); })
      .sort(function (a, b) { return num_(a.urutan) - num_(b.urutan); })
      .forEach(function (x) { x.urutan = ++n; });
    rewrite_(t, rest);
    trashUnreferenced_(soalIds_(s));
    cache_().remove('pf_q2_' + s.idUjian);
    clearPub_();
    return true;
  });
}

function resultsList_(p) {
  const exr = readTable_('Ujian').rows.find(function (u) { return u.id === p.idUjian; });
  const skala = skalaOf_(exr);
  return readTable_('Hasil').rows.filter(function (h) { return h.idUjian === p.idUjian && h.status === 'selesai'; })
    .sort(function (a, b) { return String(b.selesai).localeCompare(String(a.selesai)); })
    .map(function (h) { return { sid: h.id, nama: h.namaPeserta, peserta: h.peserta, skala: skala, kat: skala === 'irt' ? kategoriIrt_(num_(h.skor)) : '', skor: num_(h.skor), benar: num_(h.benar), salah: num_(h.salah), kosong: num_(h.kosong), selesai: h.selesai, wa: h.wa || '' }; });
}

/**
 * Hitung ulang skor semua hasil selesai pada satu ujian dari jawaban yang tersimpan.
 * Dipakai setelah parameter IRT (b, a) soal diubah, atau setelah skala ujian berganti (mis. data lama 0-100 -> IRT 200-800).
 */
function rescoreExam_(p) {
  return withLock_(function () {
    const ex = byId_(readTable_('Ujian'), p.idUjian);
    cache_().remove('pf_q2_' + ex.id);
    const soalList = questionsOf_(ex.id);
    const t = readTable_('Hasil');
    let total = 0, diubah = 0;
    t.rows.forEach(function (h) {
      if (h.idUjian !== ex.id || h.status !== 'selesai') return;
      let a = {};
      try { a = JSON.parse(h.jawaban || '{}'); } catch (e) { a = {}; }
      const g = grade_(soalList, a, ex);
      total++;
      if (num_(h.skor) !== g.skor || num_(h.benar) !== g.benar || num_(h.salah) !== g.salah || num_(h.kosong) !== g.kosong || h.skor === '') {
        updateRow_(t, h, { skor: g.skor, benar: g.benar, salah: g.salah, kosong: g.kosong });
        diubah++;
      }
    });
    clearPub_();
    return { total: total, diubah: diubah, skala: skalaOf_(ex) };
  });
}

function resultDelete_(p) {
  return withLock_(function () {
    const t = readTable_('Hasil');
    let hit;
    if (p.all) {
      const idu = String(p.idUjian || '');
      if (!idu) throw new Error('Ujian tidak valid.');
      hit = t.rows.filter(function (h) { return String(h.idUjian) === idu && h.status === 'selesai'; });
    } else {
      const want = {};
      (Array.isArray(p.sids) ? p.sids : [p.sid]).slice(0, 500).forEach(function (s) { want[String(s)] = true; });
      hit = t.rows.filter(function (h) { return want[String(h.id)] && h.status === 'selesai'; });
    }
    hit.forEach(function (h) { cache_().remove('pf_pg_' + h.id); });
    hit.map(function (r) { return r._row; }).sort(function (a, b) { return b - a; }).forEach(function (n) { delRow_(t, n); });
    return { deleted: hit.length };
  });
}

// ============================================================
//  ADMIN: PEMBAYARAN & KODE REDEEM
// ============================================================

function titlesAll_() {
  const titles = {};
  readTable_('Ujian').rows.forEach(function (e) { titles[e.id] = e.judul; });
  readTable_('Paket').rows.forEach(function (e) { titles[e.id] = 'Paket: ' + e.judul; });
  return titles;
}

function paymentsList_() {
  const titles = titlesAll_();
  return readTable_('Pembayaran_Ujian').rows.map(function (x) {
    return { id: x.id, nama: x.nama, wa: x.wa, idUjian: x.idUjian, judul: titles[x.idUjian] || '-', nominal: num_(x.nominal), buktiUrl: x.buktiUrl, trf: trfText_(x), trfMetode: x.trfMetode || '', trfNama: x.trfNama || '', trfTgl: x.trfTgl || '', trfJam: x.trfJam || '', status: x.status, kode: x.kode, catatan: x.catatan, createdAt: x.createdAt, voucher: x.voucher || '', potongan: num_(x.potongan) };
  }).reverse();
}

function newCode_(existing) {
  let k;
  do { k = 'PF-' + shortCode_(4) + '-' + shortCode_(4); } while (existing[k]);
  existing[k] = true;
  return k;
}

function paymentApprove_(p) {
  return withLock_(function () {
    const t = readTable_('Pembayaran_Ujian');
    const x = byId_(t, p.id);
    if (x.status === 'disetujui') return { kode: x.kode };
    const kt = readTable_('Kode_Redeem');
    const have = {};
    kt.rows.forEach(function (r) { have[String(r.kode)] = true; });
    const kode = newCode_(have);
    append_('Kode_Redeem', [{ kode: kode, idUjian: x.idUjian, status: 'tersedia', dipakaiOleh: '', tglPakai: '', idPembayaran: x.id, createdAt: nowIso_() }]);
    updateRow_(t, x, { status: 'disetujui', kode: kode, verifiedAt: nowIso_() });
    return { kode: kode };
  });
}

function paymentReject_(p) {
  return withLock_(function () {
    const t = readTable_('Pembayaran_Ujian');
    const x = byId_(t, p.id);
    updateRow_(t, x, { status: 'ditolak', catatan: str_(p.catatan, 200) || 'Bukti tidak sesuai.', verifiedAt: nowIso_() });
    return true;
  });
}

function codesList_() {
  const titles = titlesAll_();
  return readTable_('Kode_Redeem').rows.map(function (r) {
    return { kode: r.kode, idUjian: r.idUjian, judul: titles[r.idUjian] || '-', status: r.status, dipakaiOleh: r.dipakaiOleh, tglPakai: r.tglPakai, idPembayaran: r.idPembayaran };
  }).reverse();
}

function codeDelete_(p) {
  return withLock_(function () {
    const t = readTable_('Kode_Redeem');
    let hit;
    if (p.mode === 'used') hit = t.rows.filter(function (r) { return r.status === 'terpakai'; });
    else if (p.mode === 'all') hit = t.rows.slice();
    else {
      const want = {};
      (Array.isArray(p.kode) ? p.kode : [p.kode]).slice(0, 200).forEach(function (k) { want[String(k).toUpperCase()] = true; });
      hit = t.rows.filter(function (r) { return want[String(r.kode).toUpperCase()]; });
    }
    hit.map(function (r) { return r._row; }).sort(function (a, b) { return b - a; }).forEach(function (n) { delRow_(t, n); });
    return { deleted: hit.length };
  });
}

function voucherList_() {
  return readTable_('Voucher').rows.map(function (r) {
    return { kode: r.kode, nominal: num_(r.nominal), status: r.status, idPembayaran: r.idPembayaran, dipakaiOleh: r.dipakaiOleh, tglPakai: r.tglPakai, createdAt: r.createdAt };
  }).reverse();
}

function voucherCreate_(p) {
  const nominal = Math.round(num_(p.nominal));
  if (nominal < 1000) throw new Error('Nominal voucher minimal Rp 1.000.');
  const custom = str_(p.kode, 20).toUpperCase().replace(/\s+/g, '');
  const n = custom ? 1 : Math.max(1, Math.min(50, Math.round(num_(p.jumlah) || 1)));
  if (custom && !/^KD-[A-Z0-9]{4}$/.test(custom)) throw new Error('Format kode voucher: KD-XXXX (4 huruf/angka).');
  return withLock_(function () {
    const have = {};
    readTable_('Voucher').rows.forEach(function (r) { have[String(r.kode).toUpperCase()] = true; });
    if (custom && have[custom]) throw new Error('Kode voucher sudah ada.');
    const rows = [];
    for (let i = 0; i < n; i++) {
      let k = custom;
      if (!k) { do { k = 'KD-' + shortCode_(4); } while (have[k]); }
      have[k] = true;
      rows.push({ kode: k, nominal: nominal, status: 'tersedia', idPembayaran: '', dipakaiOleh: '', tglPakai: '', createdAt: nowIso_() });
    }
    append_('Voucher', rows);
    return { kode: rows.map(function (r) { return r.kode; }) };
  });
}

function voucherDelete_(p) {
  return withLock_(function () {
    const t = readTable_('Voucher');
    let hit;
    if (p.mode === 'used') hit = t.rows.filter(function (r) { return r.status === 'terpakai'; });
    else hit = t.rows.filter(function (r) { return String(r.kode).toUpperCase() === String(p.kode).toUpperCase(); });
    hit.map(function (r) { return r._row; }).sort(function (a, b) { return b - a; }).forEach(function (n) { delRow_(t, n); });
    return { deleted: hit.length };
  });
}

function paketList_() {
  const ut = {};
  readTable_('Ujian').rows.forEach(function (u) { ut[u.id] = u; });
  return readTable_('Paket').rows.sort(function (a, b) { return num_(a.urutan) - num_(b.urutan); }).map(function (r) {
    const ids = paketIds_(r).filter(function (i) { return ut[i]; });
    return { id: r.id, judul: r.judul, deskripsi: r.deskripsi, harga: num_(r.harga), status: r.status, ids: ids, titles: ids.map(function (i) { return ut[i].judul; }) };
  });
}

function paketSave_(p) {
  const judul = str_(p.judul, 120);
  if (judul.length < 3) throw new Error('Nama paket wajib diisi.');
  const harga = num_(p.harga);
  if (harga <= 0) throw new Error('Isi harga paket.');
  const ut = readTable_('Ujian').rows;
  const ids = (Array.isArray(p.ids) ? p.ids : []).filter(function (i) { return ut.some(function (u) { return u.id === i && u.akses === 'berbayar'; }); });
  if (ids.length < 2) throw new Error('Pilih minimal 2 ujian berbayar untuk paket.');
  return withLock_(function () {
    const t = readTable_('Paket');
    const f = { judul: judul, deskripsi: str_(p.deskripsi, 600), harga: harga, idUjian: ids.join(','), status: p.status === 'nonaktif' ? 'nonaktif' : 'aktif' };
    let id = p.id;
    if (id) updateRow_(t, byId_(t, id), f);
    else { id = 'PK-' + shortCode_(6); f.id = id; f.urutan = t.rows.length + 1; f.createdAt = nowIso_(); append_('Paket', [f]); }
    clearPub_();
    return { id: id };
  });
}

function paketDelete_(p) {
  return withLock_(function () {
    const t = readTable_('Paket');
    const x = byId_(t, p.id);
    delRow_(t, x._row);
    clearPub_();
    return true;
  });
}

function codeGenerate_(p) {
  const n = Math.max(1, Math.min(50, Math.round(num_(p.jumlah) || 1)));
  return withLock_(function () {
    const ex = isPaket_(p.idUjian) ? byId_(readTable_('Paket'), p.idUjian) : byId_(readTable_('Ujian'), p.idUjian);
    if (!isPaket_(p.idUjian) && ex.akses !== 'berbayar') throw new Error('Kode redeem hanya untuk ujian berbayar.');
    const have = {};
    readTable_('Kode_Redeem').rows.forEach(function (r) { have[String(r.kode)] = true; });
    const rows = [];
    for (let i = 0; i < n; i++) rows.push({ kode: newCode_(have), idUjian: ex.id, status: 'tersedia', dipakaiOleh: '', tglPakai: '', idPembayaran: '', createdAt: nowIso_() });
    append_('Kode_Redeem', rows);
    return { kode: rows.map(function (r) { return r.kode; }) };
  });
}

// ============================================================
//  ADMIN: KONTEN BERANDA & PENGATURAN
// ============================================================

const CONTENT_TYPES = ['hero', 'fitur', 'tentang', 'statistik', 'program', 'pengumuman', 'poster'];
const CONFIG_KEYS = ['APP_NAME', 'TAGLINE', 'WA_ADMIN', 'EMAIL', 'JAM_LAYANAN', 'BANK_INFO', 'KOTA', 'ALAMAT', 'MAP_URL'];

function contentList_() {
  return readTable_('Konten_Beranda').rows.map(function (r) { return { id: r.id, tipe: r.tipe, judul: r.judul, isi: r.isi, ekstra: r.ekstra, gambar: r.gambar, ukuran: ukuran_(r.ukuran), urutan: num_(r.urutan), aktif: r.aktif }; })
    .sort(function (a, b) { return CONTENT_TYPES.indexOf(a.tipe) - CONTENT_TYPES.indexOf(b.tipe) || a.urutan - b.urutan; });
}

/** Ukuran tampil gambar beranda dalam persen lebar (30-100). */
function ukuran_(v) { const n = Math.round(num_(v)); return n >= 30 && n <= 100 ? n : 100; }

function contentSave_(p) {
  if (CONTENT_TYPES.indexOf(p.tipe) < 0) throw new Error('Jenis konten tidak dikenal.');
  const gambar = str_(p.gambar, 500);
  if (gambar && !/^https?:\/\//i.test(gambar)) throw new Error('URL gambar harus diawali http:// atau https://');
  if (!str_(p.judul, 200) && p.tipe !== 'poster') throw new Error('Judul wajib diisi.');
  if (p.tipe === 'poster' && !gambar) throw new Error('Poster memerlukan gambar.');
  return withLock_(function () {
    const t = readTable_('Konten_Beranda');
    const fields = { tipe: p.tipe, judul: str_(p.judul, 200), isi: String(p.isi || '').slice(0, 1500), ekstra: str_(p.ekstra, 200), gambar: gambar, urutan: Math.round(num_(p.urutan)) || 99, aktif: p.aktif === 'tidak' ? 'tidak' : 'ya', ukuran: ukuran_(p.ukuran) };
    if (p.id) { const old = byId_(t, p.id); const cand = kontenIds_(old); updateRow_(t, old, fields); trashUnreferenced_(cand); }
    else { fields.id = uuid_(); fields.createdAt = nowIso_(); append_('Konten_Beranda', [fields]); }
    clearPub_();
    return true;
  });
}

// ============================================================
//  TESTIMONI SISWA
// ============================================================

/** Siswa menulis/mengubah testimoninya (satu per siswa). Nama dan kelas diambil dari akun. */
/** Status testimoni: menunggu (belum disetujui admin), tampil, atau tidak (disembunyikan/ditolak). Data lama tanpa status dianggap tampil. */
function testiStatus_(r) { return r.aktif === 'menunggu' ? 'menunggu' : (r.aktif === 'tidak' ? 'tidak' : 'tampil'); }

function testiSave_(p, sess) {
  const isi = String(p.isi || '').replace(/\s+/g, ' ').trim();
  if (isi.length < 10) throw new Error('Tulis alasan Anda les di sini minimal 10 karakter.');
  if (isi.length > 400) throw new Error('Maksimal 400 karakter.');
  const bintang = Math.round(num_(p.bintang));
  if (bintang < 1 || bintang > 5) throw new Error('Pilih jumlah bintang 1 sampai 5.');
  return withLock_(function () {
    const u = byId_(readTable_('Users'), sess.id);
    const kelas = u.jenjang + (u.kelas ? ' Kelas ' + u.kelas : '') + (u.program ? ' ' + u.program : '');
    const t = readTable_('Testimoni');
    const old = t.rows.find(function (r) { return r.idSiswa === u.id; });
    if (old) updateRow_(t, old, { nama: u.nama, kelas: kelas, isi: isi, bintang: bintang, aktif: 'menunggu' });
    else append_('Testimoni', [{ id: uuid_(), idSiswa: u.id, nama: u.nama, kelas: kelas, isi: isi, aktif: 'menunggu', createdAt: nowIso_(), bintang: bintang }]);
    clearPub_();
    return true;
  });
}

function testiDelete_(p, sess) {
  return withLock_(function () {
    const t = readTable_('Testimoni');
    const old = t.rows.find(function (r) { return r.idSiswa === sess.id; });
    if (old) delRow_(t, old._row);
    clearPub_();
    return true;
  });
}

function testiList_() {
  return readTable_('Testimoni').rows.map(function (r) { return { id: r.id, nama: r.nama, kelas: r.kelas, isi: r.isi, bintang: num_(r.bintang), status: testiStatus_(r), aktif: testiStatus_(r) === 'tampil', createdAt: r.createdAt }; })
    .sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); });
}

function testiAdmin_(p) {
  return withLock_(function () {
    const t = readTable_('Testimoni');
    const r = byId_(t, p.id);
    if (p.hapus) delRow_(t, r._row); else updateRow_(t, r, { aktif: p.aktif ? 'ya' : 'tidak' });
    clearPub_();
    return true;
  });
}

function contentDelete_(p) {
  return withLock_(function () {
    const t = readTable_('Konten_Beranda');
    const old = byId_(t, p.id);
    delRow_(t, old._row);
    trashUnreferenced_(kontenIds_(old));
    clearPub_();
    return true;
  });
}

/** Admin mengunggah / menghapus gambar tanda tangan atau stempel yang dipakai di invoice lunas. */
function signatureSave_(p) {
  const key = { ttd: 'TTD_URL', stempel: 'STEMPEL_URL', qris: 'QRIS_URL', ttdh: 'TTDH_URL', stph: 'STEMPELH_URL', logo: 'LOGO_URL' }[p.kind];
  if (!key) throw new Error('Jenis berkas tidak dikenal.');
  return withLock_(function () {
    const t = readTable_('AppConfig');
    const r = t.rows.find(function (x) { return x.Key === key; });
    const oldIds = driveIdsIn_([r ? r.Value : '']);
    let url = '';
    if (!p.hapus) url = saveImage_(p.data, p.name, p.mime, 'UPLOAD_POSTER').url;
    if (r) updateRow_(t, r, { Value: url }); else append_('AppConfig', [{ Key: key, Value: url, Description: p.kind === 'logo' ? 'Logo aplikasi' : p.kind === 'ttdh' ? 'Gambar tanda tangan admin (hasil ujian)' : p.kind === 'stph' ? 'Gambar stempel (hasil ujian)' : p.kind === 'ttd' ? 'Gambar tanda tangan admin (invoice)' : (p.kind === 'qris' ? 'Gambar barcode QRIS pembayaran' : 'Gambar stempel (invoice)') }]);
    trashUnreferenced_(oldIds);
    clearPub_();
    return { url: url };
  });
}

function configGet_() {
  const o = {};
  readTable_('AppConfig').rows.forEach(function (r) { o[r.Key] = r.Value; });
  return o;
}

function configSave_(p) {
  return withLock_(function () {
    const t = readTable_('AppConfig');
    const vals = p.values || {};
    CONFIG_KEYS.forEach(function (k) {
      if (vals[k] === undefined) return;
      const v = str_(vals[k], 500);
      const r = t.rows.find(function (x) { return x.Key === k; });
      if (r) updateRow_(t, r, { Value: v });
      else append_('AppConfig', [{ Key: k, Value: v, Description: '' }]);
    });
    clearPub_();
    return true;
  });
}

// ============================================================
//  PINTU API TUNGGAL
// ============================================================

/** [peran, fungsi]  peran: public | user | siswa | admin */
const ROUTES = {
  publicData: ['public', publicData_],
  login: ['public', login_],
  submitPayment: ['public', submitPayment_],
  checkPayment: ['public', checkPayment_],
  resubmitPayment: ['public', resubmitPayment_],
  startExam: ['public', startExam_],
  resumeExam: ['public', resumeExam_],
  saveProgress: ['public', saveProgress_],
  finishExam: ['public', finishExam_],
  getResult: ['public', getResult_],
  me: ['user', me_],
  logout: ['user', logout_],
  changePassword: ['user', changePassword_],
  studentDash: ['siswa', studentDash_],
  studentResultDelete: ['siswa', studentResultDelete_],
  adminDash: ['admin', adminDash_],
  studentList: ['admin', studentList_],
  studentSave: ['admin', studentSave_],
  studentDelete: ['admin', studentDelete_],
  attendanceGet: ['admin', attendanceGet_],
  attendanceSave: ['admin', attendanceSave_],
  attendanceRecap: ['admin', attendanceRecap_],
  billingList: ['admin', billingList_],
  billingCreate: ['admin', billingCreate_],
  billingMark: ['admin', billingMark_],
  billingReject: ['admin', billingReject_],
  billingProof: ['siswa', billingProof_],
  voucherCheck: ['public', voucherCheck_],
  testiSave: ['siswa', testiSave_],
  testiDelete: ['siswa', testiDelete_],
  testiList: ['admin', testiList_],
  testiAdmin: ['admin', testiAdmin_],
  voucherList: ['admin', voucherList_],
  voucherCreate: ['admin', voucherCreate_],
  voucherDelete: ['admin', voucherDelete_],
  billingUpdate: ['admin', billingUpdate_],
  billingDelete: ['admin', billingDelete_],
  examList: ['admin', examList_],
  paketList: ['admin', paketList_],
  paketSave: ['admin', paketSave_],
  paketDelete: ['admin', paketDelete_],
  redeemInfo: ['public', redeemInfo_],
  examSave: ['admin', examSave_],
  examDelete: ['admin', examDelete_],
  questionList: ['admin', questionList_],
  questionSave: ['admin', questionSave_],
  questionDelete: ['admin', questionDelete_],
  bankList: ['admin', bankList_],
  bankSave: ['admin', bankSave_],
  bankDelete: ['admin', bankDelete_],
  bankPick: ['admin', bankPick_],
  resultsList: ['admin', resultsList_],
  resultDelete: ['admin', resultDelete_],
  rescore: ['admin', rescoreExam_],
  uploadImage: ['admin', uploadImage_],
  paymentsList: ['admin', paymentsList_],
  paymentApprove: ['admin', paymentApprove_],
  paymentReject: ['admin', paymentReject_],
  paymentDelete: ['admin', paymentDelete_],
  profileSave: ['admin', profileSave_],
  codesList: ['admin', codesList_],
  codeGenerate: ['admin', codeGenerate_],
  codeDelete: ['admin', codeDelete_],
  contentList: ['admin', contentList_],
  contentSave: ['admin', contentSave_],
  contentDelete: ['admin', contentDelete_],
  configGet: ['admin', configGet_],
  adminBootstrap: ['admin', adminBootstrap_],
  signatureSave: ['admin', signatureSave_],
  configSave: ['admin', configSave_]
};

/**
 * Satu-satunya fungsi yang dipanggil browser (google.script.run.api).
 * @return {{success:boolean,data:*,message:string,code?:string}}
 */
/** Satu panggilan untuk mengisi cache semua menu admin di sisi klien (hemat putaran jaringan). */
function adminBootstrap_() {
  const o = {};
  [['adash', adminDash_], ['slist', studentList_], ['blist', billingList_], ['plist', paymentsList_], ['clist', codesList_], ['xlist', examList_], ['pklist', paketList_], ['vlist', voucherList_], ['cfg', configGet_], ['ctlist', contentList_], ['tlist', testiList_]].forEach(function (x) {
    try { o[x[0]] = x[1]({}); } catch (e) { o[x[0]] = null; }
  });
  return o;
}

/** Aksi yang hanya membaca (boleh digabung dalam batch & diulang otomatis oleh klien). */
const READ_ACTIONS = { publicData: 1, me: 1, studentDash: 1, adminDash: 1, studentList: 1, attendanceGet: 1, attendanceRecap: 1, billingList: 1, testiList: 1, voucherList: 1, examList: 1, paketList: 1, questionList: 1, bankList: 1, resultsList: 1, paymentsList: 1, codesList: 1, contentList: 1, configGet: 1, adminBootstrap: 1, checkPayment: 1, redeemInfo: 1, voucherCheck: 1, getResult: 1 };

function api(action, token, payload) {
  try {
    const r = ROUTES[action];
    if (!r) throw new Error('Aksi tidak dikenal.');
    const sess = token ? getSession_(token) : null;
    if (r[0] !== 'public') {
      if (!sess) { const res = createResponse(false, null, 'Sesi berakhir, silakan login kembali.'); res.code = 'AUTH'; return res; }
      if (r[0] === 'admin' && sess.role !== 'admin') throw new Error('Akses ditolak.');
      if (r[0] === 'siswa' && sess.role !== 'siswa') throw new Error('Akses ditolak.');
    }
    _TOKEN_BARU = '';
    const data = r[1](payload || {}, sess);
    flushWrites_();
    const out = createResponse(true, data, '');
    const tb = _TOKEN_BARU || (sess && sess.tokenBaru) || '';
    if (tb) out.tokenBaru = tb;
    return out;
  } catch (err) {
    Logger.log('api(' + action + ') error: ' + err);
    const res = createResponse(false, null, err && err.message ? err.message : String(err));
    if (err && err.code) res.code = err.code;
    return res;
  }
}

// ============================================================
//  PEMELIHARAAN (jalankan manual dari editor Apps Script)
// ============================================================

/** Pemanasan cache: isi cache tabel yang paling sering dibaca + data beranda. */
function hangatkan_() {
  const c = cache_();
  if (c.get('warm_flag')) return 'lewati';
  c.put('warm_flag', '1', 50);
  ['Users', 'Ujian', 'Paket', 'Konten_Beranda', 'AppConfig', 'Testimoni'].forEach(function (n) { try { readTable_(n); } catch (e) { /* abaikan */ } });
  try { publicData_({}); } catch (e) { /* abaikan */ }
  return 'ok';
}
function pemicuHangat_() { hangatkan_(); }
/** Opsional: pemicu tiap 5 menit supaya cache tetap hangat (hapus dengan matikanPemanasan). */
function aktifkanPemanasan() {
  matikanPemanasan();
  ScriptApp.newTrigger('pemicuHangat_').timeBased().everyMinutes(5).create();
  Logger.log('Pemanasan aktif (tiap 5 menit).');
}
function matikanPemanasan() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'pemicuHangat_') ScriptApp.deleteTrigger(t); });
}
/** Salinan cadangan spreadsheet database ke folder Drive aplikasi. Jalankan sebelum memasang versi baru. */
function backupDatabase() {
  const f = DriveApp.getFileById(prop_('SPREADSHEET_ID'));
  const stamp = Utilities.formatDate(new Date(), TZ, 'yyyyMMdd_HHmm');
  const copy = f.makeCopy('Backup_PrivateFamily_' + stamp, DriveApp.getFolderById(prop_('ROOT_FOLDER_ID')));
  Logger.log('Cadangan dibuat: ' + copy.getUrl());
}
/** Hitung ulang skor SEMUA ujian (jalankan sekali setelah memasang sistem IRT agar hasil lama SMA/SMK kelas 12 ikut memakai skala 200-800). */
function hitungUlangSemuaSkor() {
  readTable_('Ujian').rows.forEach(function (ex) {
    const r = rescoreExam_({ idUjian: ex.id });
    Logger.log(ex.judul + ' [' + r.skala + ']: ' + r.total + ' hasil, ' + r.diubah + ' diperbarui');
  });
  flushBump_();
}
/** Lupa sandi admin? Jalankan dari editor; sandi baru tampil sekali di Log eksekusi. */
function resetAdminPassword() {
  const t = readTable_('Users');
  const u = t.rows.find(function (r) { return r.role === 'admin'; });
  if (!u) throw new Error('Akun admin tidak ditemukan.');
  const pw = acak_(12);
  updateRow_(t, u, { passHash: hash_(pw) }); flushBump_();
  Logger.log('Sandi admin direset. Username: ' + u.username + ' | Password baru: ' + pw + ' (segera ganti di Pengaturan Akun)');
}
/** Ganti SESSION_SECRET: semua orang harus login ulang. */
function rotasiSecretSesi() { setProp_('SESSION_SECRET', acak_(64)); Logger.log('SESSION_SECRET dirotasi. Semua sesi berakhir.'); }