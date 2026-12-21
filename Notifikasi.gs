/**
 * Notifikasi WhatsApp (Fonnte) - Private Family
 * Kejadian yang diberi notifikasi:
 *  1. Pembelian paket/ujian (bukti bayar masuk, atau dikirim ulang)  -> admin + pembeli
 *  2. Siswa membayar tagihan (bukti bayar diunggah)                  -> admin + siswa/wali
 *  3. Verifikasi: pembelian disetujui (kode redeem) / ditolak        -> pembeli
 *     Verifikasi: tagihan lunas / bukti ditolak                      -> siswa/wali
 *
 * Bawaan: pesan ke ADMIN aktif; pesan ke pembeli/siswa mati (hidupkan di Pengaturan Beranda > Notifikasi WhatsApp).
 *
 * Cara kerja: pesan dikumpulkan di memori selama permintaan berjalan, lalu dikirim sekaligus
 * (satu putaran paralel ke Fonnte) tepat setelah respons siap di api(). Pesan yang gagal disimpan
 * di tabel AntrianNotif dan dicoba ulang oleh pemicu prosesAntrianNotif (maks. 3 kali).
 * Token Fonnte hanya di Script Properties (FONNTE_TOKEN), tidak pernah ke Spreadsheet/Supabase/frontend.
 */

const FONNTE_URL = 'https://api.fonnte.com/send';
const NOTIF_MAKS_COBA = 3;
var _NQ = [];

// ---------- pengaturan ----------

/** Jalankan SEKALI dari editor Apps Script: simpan token Fonnte (ganti teks di bawah, jalankan, lalu hapus tokennya dari kode). */
function aturTokenFonnte() {
  const TOKEN = 'ISI_TOKEN_FONNTE_DI_SINI';
  if (!TOKEN || TOKEN.indexOf('ISI_TOKEN') === 0) throw new Error('Ganti ISI_TOKEN_FONNTE_DI_SINI dengan token Fonnte Anda, lalu jalankan ulang.');
  PropertiesService.getScriptProperties().setProperty('FONNTE_TOKEN', TOKEN.trim());
  Logger.log('Token Fonnte tersimpan di Script Properties. Hapus token dari kode ini sekarang.');
}

/** Jalankan SEKALI: pemicu tiap 5 menit untuk mengulang pesan yang gagal. */
function aktifkanNotifikasi() {
  matikanNotifikasi();
  ScriptApp.newTrigger('prosesAntrianNotif').timeBased().everyMinutes(5).create();
  Logger.log('Pengulangan notifikasi aktif (tiap 5 menit).');
}
function matikanNotifikasi() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'prosesAntrianNotif') ScriptApp.deleteTrigger(t); });
}

/** Uji kirim: ubah nomor lalu jalankan dari editor. */
function ujiKirimWA() {
  const nomor = '08xxxxxxxxxx';
  const r = fonnteKirim_([{ target: hp62_(nomor), message: 'Tes notifikasi Private Family berhasil.' }]);
  Logger.log(JSON.stringify(r));
}

function notifToken_() { return PropertiesService.getScriptProperties().getProperty('FONNTE_TOKEN') || ''; }
function notifCfg_() {
  const o = {};
  try { readTable_('AppConfig').rows.forEach(function (r) { o[r.Key] = r.Value; }); } catch (e) { /* abaikan */ }
  return o;
}
/** Saklar di AppConfig: NOTIF_WA_AKTIF (bawaan ya), NOTIF_WA_ADMIN (bawaan ya), NOTIF_WA_PENGGUNA (bawaan TIDAK). */
function notifOn_(cfg, key, def) { return String(cfg[key] === undefined || cfg[key] === '' ? (def || 'ya') : cfg[key]).toLowerCase() !== 'tidak'; }

// ---------- utilitas ----------

/** 08xx / 8xx / +62xx / 62xx -> 62xx. Kosong bila tidak valid. */
function hp62_(v) {
  let d = String(v || '').replace(/\D/g, '');
  if (!d) return '';
  if (d.indexOf('62') === 0) d = d;
  else if (d.charAt(0) === '0') d = '62' + d.slice(1);
  else if (d.charAt(0) === '8') d = '62' + d;
  return /^62\d{8,13}$/.test(d) ? d : '';
}
function rpNotif_(n) { return 'Rp' + String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
function bulanNotif_(b) {
  const m = /^(\d{4})-(\d{2})/.exec(String(b || ''));
  const N = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  return m ? N[Number(m[2]) - 1] + ' ' + m[1] : String(b || '-');
}
function isiNotif_(tpl, v) { return String(tpl).replace(/\{(\w+)\}/g, function (_, k) { return v[k] === undefined || v[k] === null ? '' : String(v[k]); }); }

// ---------- templat pesan ----------

const NOTIF_TPL = {
  PEMBELIAN_ADMIN: { grup: 'admin', pesan: '*{judulPesan}*\nID: {id}\nPembeli: {nama} ({wa})\nPembelian: {judul}\nJenis: {jenis}\nNominal: {nominal}{ket}\n\nBuka Admin > Pembayaran & Kode untuk memverifikasi.\n- {app}' },
  PEMBELIAN_PEMBELI: { grup: 'pengguna', pesan: 'Halo {nama},\nPembayaran *{judul}* sebesar *{nominal}* sudah kami terima dengan ID *{id}* dan sedang diverifikasi admin.\nCek status kapan saja lewat menu Cek status pembayaran.\n- {app}' },
  PEMBELIAN_SETUJU: { grup: 'pengguna', pesan: 'Halo {nama},\nPembayaran *{judul}* (ID {id}) sudah *diverifikasi*.\nKode akses Anda: *{kode}*\nMasukkan kode ini di kolom Gunakan kode pada Katalog Ujian.\n- {app}' },
  PEMBELIAN_SETUJU_PEMB: { grup: 'pengguna', pesan: 'Halo {nama},\nPembayaran pembahasan *{judul}* (ID {id}) sudah *diverifikasi*.\nKode pembahasan Anda: *{kode}*\nMasukkan kode ini di menu *Buka Pembahasan* kapan saja.\n- {app}' },
  PEMBELIAN_TOLAK: { grup: 'pengguna', pesan: 'Halo {nama},\nPembayaran *{judul}* (ID {id}) *belum dapat diverifikasi*.\nAlasan: {catatan}\nSilakan kirim ulang bukti transfer yang benar lewat menu Cek status pembayaran.\n- {app}' },
  TAGIHAN_BAYAR_ADMIN: { grup: 'admin', pesan: '*Bukti pembayaran tagihan masuk*\nSiswa: {nama}\nTagihan: {bulan}\nNominal: {nominal}\n\nBuka Admin > Tagihan untuk memverifikasi.\n- {app}' },
  TAGIHAN_BAYAR_SISWA: { grup: 'pengguna', pesan: 'Halo {nama},\nBukti pembayaran tagihan les *{bulan}* ({nominal}) sudah kami terima dan sedang diverifikasi admin. Terima kasih.\n- {app}' },
  TAGIHAN_LUNAS: { grup: 'pengguna', pesan: 'Halo {nama},\nPembayaran tagihan les *{bulan}* sebesar *{nominal}* sudah *diverifikasi: LUNAS*. Terima kasih.\n- {app}' },
  TAGIHAN_TOLAK: { grup: 'pengguna', pesan: 'Halo {nama},\nBukti pembayaran tagihan les *{bulan}* *belum dapat diverifikasi*.\nAlasan: {catatan}\nSilakan unggah ulang bukti yang benar di portal siswa.\n- {app}' }
};

// ---------- antre & kirim ----------

/** Tambah pesan ke antrean memori (tidak pernah melempar error, tidak menunda respons). */
function notif_(event, tujuan, vars, refId) {
  try {
    const t = NOTIF_TPL[event];
    if (!t || !notifToken_()) return;
    const cfg = notifCfg_();
    if (!notifOn_(cfg, 'NOTIF_WA_AKTIF') || !(t.grup === 'admin' ? notifOn_(cfg, 'NOTIF_WA_ADMIN', 'ya') : notifOn_(cfg, 'NOTIF_WA_PENGGUNA', 'tidak'))) return;
    const hp = hp62_(tujuan === 'ADMIN' ? cfg.WA_ADMIN : tujuan);
    if (!hp) return;
    const v = Object.assign({ app: cfg.APP_NAME || 'Private Family' }, vars || {});
    _NQ.push({ target: hp, message: isiNotif_(t.pesan, v), event: event, refId: refId || '', nama: v.nama || '' });
  } catch (e) { Logger.log('notif_ ' + event + ': ' + e); }
}

/** Panggil 1x di akhir api(): kirim semua pesan paralel; yang gagal masuk AntrianNotif. */
function flushNotif_() {
  if (!_NQ.length) return;
  const q = _NQ; _NQ = [];
  try {
    const hasil = fonnteKirim_(q.map(function (m) { return { target: m.target, message: m.message }; }));
    const gagal = [];
    q.forEach(function (m, i) { if (!hasil[i] || !hasil[i].ok) gagal.push({ id: 'NTF-' + Utilities.getUuid().slice(0, 8), tujuan: m.target, nama: m.nama, pesan: m.message, event: m.event, refId: m.refId, status: 'gagal', percobaan: '1', respon: String((hasil[i] && hasil[i].msg) || '').slice(0, 300), createdAt: nowIso_(), sentAt: '' }); });
    if (gagal.length) { append_('AntrianNotif', gagal); }
  } catch (e) { Logger.log('flushNotif_: ' + e); }
}

/** Kirim ke Fonnte (paralel). Mengembalikan [{ok, msg}] sesuai urutan. */
function fonnteKirim_(arr) {
  const token = notifToken_();
  if (!token) return arr.map(function () { return { ok: false, msg: 'Token Fonnte belum diatur.' }; });
  const reqs = arr.map(function (m) {
    return { url: FONNTE_URL, method: 'post', headers: { Authorization: token }, payload: { target: m.target, message: m.message, countryCode: '62' }, muteHttpExceptions: true };
  });
  const res = UrlFetchApp.fetchAll(reqs);
  return res.map(function (r) {
    let j = {};
    try { j = JSON.parse(r.getContentText()); } catch (e) { j = {}; }
    const ok = r.getResponseCode() === 200 && j.status === true;
    return { ok: ok, msg: ok ? 'ok' : (j.reason || j.message || ('HTTP ' + r.getResponseCode())) };
  });
}

/** Pemicu (tiap 5 menit): ulangi pesan gagal, maks. 3 percobaan. */
function prosesAntrianNotif() {
  if (!notifToken_()) return;
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(8000)) return;
  try {
    const t = readTable_('AntrianNotif');
    const todo = t.rows.filter(function (r) { return r.status === 'gagal' && Number(r.percobaan || 0) < NOTIF_MAKS_COBA; }).slice(0, 20);
    if (!todo.length) return;
    const hasil = fonnteKirim_(todo.map(function (r) { return { target: r.tujuan, message: r.pesan }; }));
    todo.forEach(function (r, i) {
      const n = Number(r.percobaan || 0) + 1;
      updateRow_(t, r, hasil[i].ok ? { status: 'terkirim', percobaan: String(n), respon: 'ok', sentAt: nowIso_() } : { percobaan: String(n), respon: String(hasil[i].msg).slice(0, 300), status: n >= NOTIF_MAKS_COBA ? 'batal' : 'gagal' });
    });
  } finally { lock.releaseLock(); }
}

/** Dipakai hook: data siswa (nama + WA wali/siswa) dari id. */
function notifSiswa_(idSiswa) {
  const u = readTable_('Users').rows.find(function (r) { return String(r.id) === String(idSiswa); }) || {};
  return { nama: u.nama || 'Siswa', wa: u.wa || '' };
}
function notifJudul_(idUjian) {
  try { return isPaket_(idUjian) ? byId_(readTable_('Paket'), idUjian).judul : byId_(readTable_('Ujian'), idUjian).judul; } catch (e) { return String(idUjian || '-'); }
}

/** Admin menyimpan/menghapus token Fonnte (disimpan di Script Properties, tidak pernah dikirim balik ke browser). */
function notifTokenSave_(p) {
  const t = str_(p.token, 200);
  const pr = PropertiesService.getScriptProperties();
  if (t) pr.setProperty('FONNTE_TOKEN', t); else pr.deleteProperty('FONNTE_TOKEN');
  return { ada: !!t };
}

/** Admin mengirim pesan uji ke WA_ADMIN untuk memastikan token dan nomor benar. */
function notifTest_() {
  const cfg = notifCfg_();
  const hp = hp62_(cfg.WA_ADMIN);
  if (!hp) throw new Error('Isi dulu nomor WhatsApp admin (format 62...) di Identitas & Kontak, lalu simpan.');
  if (!notifToken_()) throw new Error('Token Fonnte belum disimpan.');
  const r = fonnteKirim_([{ target: hp, message: 'Tes notifikasi ' + (cfg.APP_NAME || 'Private Family') + ': WhatsApp terhubung dengan baik. Pesan seperti ini akan masuk setiap ada pembayaran yang perlu diverifikasi.' }])[0];
  if (!r.ok) throw new Error('Fonnte menolak: ' + r.msg);
  return true;
}

/** Ringkasan antrean untuk kartu pengaturan. */
function notifStatus_() {
  let gagal = 0, terkirim = 0;
  try { readTable_('AntrianNotif').rows.forEach(function (r) { if (r.status === 'gagal') gagal++; else if (r.status === 'terkirim') terkirim++; }); } catch (e) { /* abaikan */ }
  return { tokenAda: notifToken_() ? 'ya' : 'tidak', gagal: gagal, terkirim: terkirim };
}

/** Variabel pesan admin dari satu baris Pembayaran_Ujian (pembelian ujian, paket, atau pembahasan). */
function payVarsRow_(r, resend) {
  const upg = r.tipe === 'upgrade';
  const jenis = upg ? 'Pembahasan saja' : (isPaket_(r.idUjian) ? 'Paket bundling' : (r.pembahasan === 'ya' ? 'Akses ujian + pembahasan' : 'Akses ujian'));
  const ket = [];
  if (upg && r.kodeRef) ket.push('Kode akses ujian: ' + r.kodeRef);
  if (r.voucher) ket.push('Voucher: ' + String(r.voucher).toUpperCase());
  if (r.trfNama) ket.push('Transfer a.n. ' + r.trfNama + (r.trfMetode ? ' via ' + r.trfMetode : '') + (r.trfTgl ? ' (' + r.trfTgl + (r.trfJam ? ' ' + r.trfJam : '') + ')' : ''));
  if (!num_(r.nominal)) ket.push('Gratis (tertutup voucher)');
  return {
    id: r.id, nama: r.nama, wa: '+' + (hp62_(r.wa) || r.wa), judul: notifJudul_(r.idUjian), jenis: jenis, nominal: rpNotif_(r.nominal),
    ket: ket.length ? '\n' + ket.join('\n') : '', judulPesan: resend ? 'Bukti pembayaran dikirim ulang' : 'Pembelian baru menunggu verifikasi'
  };
}
