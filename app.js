/* VIPO – trang quét hàng hoàn (iPhone). Thiết kế: 7 NHAP HANG TQ/THIET KE APP QUET HANG HOAN.md (09/12/2026).
   Đọc mã bằng ZXing (bản đã kiểm B27), gửi về Google Apps Script. Máy lưu: PIN, hàng chờ gửi, mã đã quét hôm nay,
   và (1.2) bảng đơn gọn – không tên khách, không số điện thoại – để tra ngay trên máy, báo Khớp không chờ Google. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var K_PIN = 'vipo_pin', K_CHO = 'vipo_cho', K_DA = 'vipo_da_quet', K_BANG = 'vipo_bang', NGAY_NHO = 30, PHUT_TAI_LAI = 10;
  var pin = '', ten = '', dangQuet = false, tamDung = false, maCuoi = '', lucCuoi = 0, reader = null, am = null;

  /* ---------- lưu trên máy ---------- */
  function docPin() {
    try { var o = JSON.parse(localStorage.getItem(K_PIN) || 'null'); if (o && o.het > Date.now()) return o; } catch (e) {}
    return null;
  }
  function luuPin(p, t) { localStorage.setItem(K_PIN, JSON.stringify({ pin: p, ten: t, het: Date.now() + NGAY_NHO * 864e5 })); }
  function hangCho() { try { return JSON.parse(localStorage.getItem(K_CHO) || '[]'); } catch (e) { return []; } }
  function luuCho(ds) { localStorage.setItem(K_CHO, JSON.stringify(ds)); $('soCho').textContent = ds.length; }
  /* 1.1: máy nhớ mã đã quét hôm nay → báo Trùng ngay, không chờ Google (Google vẫn kiểm lại) */
  function homNay() { var d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
  function daQuet() { try { var o = JSON.parse(localStorage.getItem(K_DA) || 'null'); if (o && o.ngay === homNay()) return o; } catch (x) {} return { ngay: homNay(), m: {} }; }
  /* 1.3: giờ cùng kiểu Google ghi Sheet: dd/MM/yyyy HH:mm:ss */
  function gioVN(d) {
    d = d || new Date(); var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
  }
  function suaGio(maLuot, luc) { // Google ghi xong → máy nhớ đúng giờ Google (thẻ TRÙNG khớp danh sách)
    var o = daQuet(), doi = false;
    Object.keys(o.m).forEach(function (k) { if (o.m[k].ma_luot === maLuot && o.m[k].luc !== luc) { o.m[k].luc = luc; doi = true; } });
    if (doi) localStorage.setItem(K_DA, JSON.stringify(o));
  }
  function nhoMa(cac, tt) { var o = daQuet(); cac.forEach(function (m) { if (m) o.m[m] = tt; }); localStorage.setItem(K_DA, JSON.stringify(o)); }
  function quenLuot(maLuot) {
    var o = daQuet(); Object.keys(o.m).forEach(function (k) { if (o.m[k].ma_luot === maLuot) delete o.m[k]; }); localStorage.setItem(K_DA, JSON.stringify(o));
    Object.keys(daGoogle).forEach(function (k) { if (daGoogle[k].ma_luot === maLuot) delete daGoogle[k]; });
  }
  /* ---------- 1.2: bảng đơn trên máy ---------- */
  var bang = null, chiSo = {}, maLa = {}, daGoogle = {}, dangTaiBang = false, dangCapNhat = false, theLuot = '', theSua = '';
  function cacMa(chu) { // giống cacMa_ trên máy chủ
    chu = String(chu || '').trim();
    var ra = [];
    (chu.match(/\d{10,20}/g) || []).forEach(function (x) { if (ra.indexOf(x) < 0) ra.push(x); });
    if (/^[A-Za-z0-9-]{6,30}$/.test(chu) && ra.indexOf(chu) < 0) ra.push(chu);
    return ra;
  }
  function dungBang(b) {
    var ci = {}, ml = {}, dg = {}, c = b.cot;
    var vt = { mvd: c.indexOf('ma_van_don'), md: c.indexOf('ma_don'), mk: c.indexOf('ma_kien') };
    b.dong.forEach(function (r, i) { [vt.mvd, vt.md, vt.mk].forEach(function (j) { if (j >= 0 && r[j] && !(r[j] in ci)) ci[r[j]] = i; }); });
    (b.ma_la || []).forEach(function (r) { ml[r[0]] = r[1]; });
    (b.da_quet || []).forEach(function (r) {
      var tt = { ma_luot: r[4], nguoi: r[2], luc: r[3], don: r[1] ? { ma_don: r[1], phan_loai: r[5], trang: r[6], den: r[7] } : null };
      if (r[0]) dg[r[0]] = tt; if (r[1]) dg[r[1]] = tt;
    });
    bang = b; chiSo = ci; maLa = ml; daGoogle = dg;
    veTrangThaiBang();
  }
  function veTrangThaiBang() {
    var t = bang ? 'Bảng đơn trên máy: ' + (bang.dong.length - (bang.so_thu || 0)).toLocaleString('vi-VN') + ' đơn · tải lúc ' + new Date(bang.luc_tai).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) +
      (bang.bang_tra ? ' · ' + bang.bang_tra : '') : (dangTaiBang ? 'Đang tải bảng đơn…' : 'Chưa có bảng – tra qua máy chủ, chậm hơn');
    $('ttBangTra').textContent = t; $('ttBang').textContent = t;
    // 1.3: chưa có bảng mà đang tải → khóa nút Bắt đầu (tải lỗi thì mở lại, tra qua máy chủ)
    var khoa = !bang && dangTaiBang, nut = $('nutBatDau');
    nut.disabled = khoa; nut.textContent = khoa ? 'Đang tải bảng đơn… chờ chút' : '▶ Bắt đầu quét';
    Array.prototype.forEach.call(document.querySelectorAll('.nutCN'), function (b) {
      b.disabled = dangTaiBang || dangCapNhat; b.textContent = dangCapNhat ? '⏳ Đang cập nhật' : '↻ Cập nhật';
    });
  }
  function baoCN(html) { Array.prototype.forEach.call(document.querySelectorAll('.ttCN'), function (x) { x.innerHTML = html; }); }
  /* 1.3: nút "↻ Cập nhật" – Google đọc ngay file bang-tra-don.csv mới nhất trên Drive rồi máy tải lại bảng */
  function capNhat() {
    if (dangCapNhat || dangTaiBang || !pin) return;
    dangCapNhat = true; veTrangThaiBang(); baoCN('Đang đọc file đơn mới nhất trên Drive… (5–10 giây)');
    var kq;
    goi({ hanh_dong: 'cap_nhat_bang' }).then(function (k) {
      if (!k.ok) throw new Error(k.loi);
      kq = k; dangCapNhat = false; return taiBang(true);
    }).then(function () {
      var so = Number(kq.so_don).toLocaleString('vi-VN');
      baoCN((kq.so_moi > 0 ? '✓ Bảng đơn: ' + so + ' đơn (+' + kq.so_moi + ' đơn mới) – file sửa lúc ' + e(kq.file_luc)
        : '✓ Bảng đã mới nhất – ' + so + ' đơn – file sửa lúc ' + e(kq.file_luc)) +
        (kq.file_cu ? '<div class="vangChu">⚠️ File cũ hơn 1 ngày – cần xuất đơn TikTok mới</div>' : ''));
    }).catch(function (x) {
      dangCapNhat = false; veTrangThaiBang();
      baoCN('<span class="vangChu">Chưa cập nhật được: ' + e(x.message) + ' – bấm lại</span>');
    });
  }
  function docBangLuu() {
    try { var b = JSON.parse(localStorage.getItem(K_BANG) || 'null'); if (b && b.dong) dungBang(b); } catch (x) {}
  }
  var hua = null; // lượt tải đang chạy (để nút Cập nhật chờ được)
  function taiBang(ep) {
    if (dangTaiBang) return hua;
    if (!pin) return Promise.resolve();
    if (!ep && bang && Date.now() - bang.luc_tai < PHUT_TAI_LAI * 6e4) return Promise.resolve();
    dangTaiBang = true; veTrangThaiBang();
    hua = goi({ hanh_dong: 'bang_don' }).then(function (b) {
      dangTaiBang = false;
      if (!b.ok || !b.dong) throw new Error(b.loi || 'máy chủ chưa có bảng đơn');
      b.luc_tai = Date.now(); dungBang(b);
      try { localStorage.setItem(K_BANG, JSON.stringify(b)); } catch (x) {} // đầy bộ nhớ thì chỉ giữ trong lúc mở app
    }).catch(function (x) { dangTaiBang = false; veTrangThaiBang(); throw x; });
    hua.catch(function () {});
    return hua;
  }
  function donTuDong(i, maQuet) {
    var r = bang.dong[i], d = {};
    bang.cot.forEach(function (t, j) { d[t] = r[j]; });
    d.phan_loai = bang.pl[r[bang.cot.indexOf('phan_loai')]] || '';
    d.ma_quet = maQuet;
    return d;
  }
  function timTrenMay(cac) {
    if (!bang) return null;
    for (var k = 0; k < cac.length; k++) {
      var m = maLa[cac[k]] || cac[k];
      if (m in chiSo) return donTuDong(chiSo[m], cac[k]);
    }
    return null;
  }
  function coDon(d) { // giống cờ trên máy chủ
    var co = [];
    if (d.la_2_soc !== '1') co.push('Không tính tồn tất 2 sọc');
    if (!(d.trang_thai === 'Đã hủy' || Number(d.so_hoan) > 0)) co.push('TikTok chưa báo hoàn');
    if (Number(d.chua_ro_mau) > 0) co.push('Tặng ' + d.chua_ro_mau + ' đôi chưa rõ màu');
    return co;
  }
  function timTrung(cac, don) {
    var nho = daQuet().m, khoa = cac.slice();
    if (don) khoa.push(don.ma_don, don.ma_van_don);
    for (var i = 0; i < khoa.length; i++) { var k = khoa[i]; if (k && (nho[k] || daGoogle[k])) return nho[k] || daGoogle[k]; }
    return null;
  }

  function uuid() { return (crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(16).slice(2)); }

  /* ---------- gọi máy chủ ---------- */
  function goi(o) {
    o.pin = pin;
    if (window.VIPO_GIA) return window.VIPO_GIA(o); // chỉ dùng khi chạy thử trên Mac
    if (!window.VIPO_API) return Promise.reject(new Error('Chưa điền link máy chủ (config.js)'));
    // text/plain để khỏi bị chặn CORS khi gửi sang Google
    return fetch(window.VIPO_API, { method: 'POST', body: JSON.stringify(o), headers: { 'Content-Type': 'text/plain;charset=utf-8' } })
      .catch(function () { throw new Error('Mất mạng'); }) // 1.3: thay chữ Anh "Load failed"
      .then(function (r) { if (!r.ok) throw new Error('Máy chủ trả ' + r.status); return r.json(); })
      .then(function (kq) { if (kq.sai_pin) { boPin(kq.loi); throw new Error(kq.loi); } return kq; });
  }

  /* ---------- tiếng ---------- */
  function moTieng() {
    try { am = am || new (window.AudioContext || window.webkitAudioContext)(); am.resume(); } catch (e) {}
    try { var u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } catch (e) {}
  }
  function tit(tan, dai) {
    if (!am) return;
    var o = am.createOscillator(), g = am.createGain();
    o.type = 'square'; o.frequency.value = tan || 1800; g.gain.value = 0.25;
    o.connect(g); g.connect(am.destination); o.start(); o.stop(am.currentTime + (dai || 0.12));
  }
  function noi(chu) {
    try {
      speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(chu); u.lang = 'vi-VN'; u.rate = 1.05;
      var g = speechSynthesis.getVoices().filter(function (v) { return /^vi/i.test(v.lang); })[0];
      if (g) u.voice = g;
      speechSynthesis.speak(u);
    } catch (e) { tit(400, 0.4); }
  }

  /* ---------- màn hình ---------- */
  function man(id) { ['manPin', 'manBatDau', 'manQuet'].forEach(function (m) { $(m).classList.toggle('hien', m === id); }); }
  function the(lop, html) { var t = $('the'); t.className = lop || ''; t.innerHTML = html; theLuot = ''; theSua = ''; }
  function e(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function moTa(d) {
    if (!d) return '';
    return '<div>' + e(d.phan_loai) + '</div><div><b>Trắng ' + e(d.trang || 0) + ' · Đen ' + e(d.den || 0) + '</b> đôi' +
      (Number(d.chua_ro_mau) > 0 ? ' · ' + e(d.chua_ro_mau) + ' đôi tặng chưa rõ màu' : '') + '</div>' +
      '<small>Đơn ' + e(d.ma_don) + (d.ngay_dat ? ' · đặt ' + e(d.ngay_dat) : '') + (d.trang_thai ? ' · ' + e(d.trang_thai) : '') +
      (d.nguoi_nhan ? ' · ' + e(d.nguoi_nhan) : '') + (d.tinh ? ' · ' + e(d.tinh) : '') + '</small>';
  }

  /* 1.3: gói "Không thấy đơn" không có tên SP → hiện mã để biết gói nào */
  function moTaHoacMa(d, ma) {
    if (d && d.ma_don) return moTa(d);
    return '<div><b>' + e(ma) + '</b></div><div>Không thấy đơn – đã chụp tem/đếm đôi ở lần quét trước (thùng CHỜ XỬ LÝ)</div>';
  }

  function boPin(loi) {
    localStorage.removeItem(K_PIN); localStorage.removeItem(K_BANG); bang = null; chiSo = {}; maLa = {}; daGoogle = {};
    pin = ''; dungQuet(); man('manPin'); $('loiPin').textContent = loi || '';
  }

  function vao() {
    var p = $('pin').value.trim();
    if (!/^\d{4,6}$/.test(p)) { $('loiPin').textContent = 'PIN là 4–6 số'; return; }
    pin = p; $('loiPin').textContent = 'Đang kiểm…';
    goi({ hanh_dong: 'dang_nhap' }).then(function (kq) {
      if (!kq.ok) throw new Error(kq.loi);
      ten = kq.ten; luuPin(pin, ten); $('pin').value = ''; $('loiPin').textContent = '';
      sangBatDau(kq.bang_tra);
    }).catch(function (x) { $('loiPin').textContent = x.message; });
  }

  function sangBatDau(bt) {
    $('tenNguoi').textContent = ten; $('ttNguoi').textContent = ten;
    veTrangThaiBang(); man('manBatDau'); taiBang();
  }

  /* ---------- camera ---------- */
  function batQuet() {
    moTieng(); man('manQuet'); luuCho(hangCho()); taiGanDay(); guiCho(); taiBang();
    if (dangQuet) return;
    if (!window.ZXing) { the('vang', 'Không tải được bộ đọc mã. Dùng ô gõ tay.'); return; }
    var goi_y = new Map();
    goi_y.set(ZXing.DecodeHintType.POSSIBLE_FORMATS, [ZXing.BarcodeFormat.CODE_128, ZXing.BarcodeFormat.QR_CODE, ZXing.BarcodeFormat.CODE_39]);
    reader = new ZXing.BrowserMultiFormatReader(goi_y, 120);
    dangQuet = true;
    reader.decodeFromConstraints({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } },
      $('video'), function (kq) { if (kq) docDuoc(kq.getText()); })
      .catch(function (x) {
        dangQuet = false;
        the('vang', 'Không mở được camera: ' + e(x.message || x.name) + '<br><small>Vào Cài đặt › Safari › Camera › Cho phép, rồi mở lại. Vẫn gõ tay được.</small>');
      });
  }
  function dungQuet() { try { if (reader) reader.reset(); } catch (x) {} dangQuet = false; }

  /* ---------- xử lý mã ---------- */
  /* 1.3: chỉ nhận cụm ĐÚNG 12 số (J&T), 18 hoặc 19 số (mã đơn) – cụm 16 số đọc nhầm → Quét lại */
  function hopLe(chu) {
    var cum = String(chu || '').replace(/\s+/g, '').match(/\d+/g) || [];
    for (var i = 0; i < cum.length; i++) if ([12, 18, 19].indexOf(cum[i].length) >= 0) return cum[i];
    return '';
  }

  var maTruoc = '', lucTruoc = 0;
  function docDuoc(chu) {
    if (tamDung) return;
    var bay = Date.now();
    if (chu === maCuoi && bay - lucCuoi < 4000) return; // cùng tem còn trong khung → bỏ qua
    // 1.3: camera phải đọc 2 lần liền ra cùng 1 mã mới nhận (chặn đọc nhầm lúc lia qua vật khác)
    if (chu !== maTruoc || bay - lucTruoc > 1500) { maTruoc = chu; lucTruoc = bay; return; }
    maTruoc = ''; maCuoi = chu; lucCuoi = bay;
    xuLy(chu);
  }

  function xuLy(chu) {
    var batDau = Date.now();
    var ma = hopLe(chu);
    if (!ma) { noi('Quét lại'); the('vang', '<div class="to">Quét lại</div><small>Mã không đúng dạng: ' + e(chu).slice(0, 60) + '</small>'); return; }
    var lan = { hanh_dong: 'quet', ma: ma, ma_luot: uuid(), luc_may: gioVN() };
    var cac = cacMa(ma), don = timTrenMay(cac), cu = timTrung(cac, don);
    if (don && !cu) { // 1.2: thấy đơn trên máy → báo Khớp NGAY, ghi Google chạy ngầm
      lan.bao = 'khop';
      var ds = hangCho(); ds.push(lan); luuCho(ds);
      hienKetQua({ ok: true, kq: 'khop', ma_luot: lan.ma_luot, don: don, co: coDon(don), tren_may: true }, ma, Date.now() - batDau);
      guiCho();
      return;
    }
    if (cu) { // máy đã thấy mã này → báo Trùng NGAY, Google kiểm lại
      hienKetQua({ ok: true, kq: 'trung', nguoi: cu.nguoi, luc: cu.luc, don: cu.don, nho_may: true }, ma, Date.now() - batDau);
    } else { tit(700, 0.03); the('cho', '<div class="to">Đang tra ' + e(ma) + '…</div>'); }
    var lucGui = Date.now();
    goi(lan).then(function (kq) {
      if (kq.gan_day) veGanDay(kq.gan_day);
      if (cu && kq.kq === 'trung') return; // đã báo rồi
      if (cu) quenLuot(cu.ma_luot);       // máy nhớ sai (lượt đã bị hủy) → theo Google
      hienKetQua(kq, ma, Date.now() - lucGui);
    })
      .catch(function (x) {
        if (/PIN/.test(x.message)) return;
        var ds = hangCho(); ds.push(lan); luuCho(ds);
        tit(900, 0.25);
        the('cho', '<div class="to">Đã giữ trên máy – chờ gửi</div><small>' + e(ma) + ' · ' + e(x.message) + '. Có mạng sẽ tự gửi.</small>');
        theLuot = lan.ma_luot; // 1.3: gửi bù xong thì thẻ này tự đổi
      });
  }

  /* Google trả kết quả khác điều máy đã báo (vd 2 máy quét cùng gói trong vài phút) → báo lại to */
  function baoLai(kq, lan) {
    quenLuot(lan.ma_luot);
    if (kq.kq === 'trung') {
      var tt = { ma_luot: kq.ma_luot, nguoi: kq.nguoi, luc: kq.luc, don: kq.don };
      cacMa(lan.ma).concat(kq.don ? [kq.don.ma_don, kq.don.ma_van_don] : []).forEach(function (k) { if (k) daGoogle[k] = tt; });
      noi('Trùng');
      the('trung', '<div class="to">⚠️ BÁO LẠI: gói ' + e(lan.ma) + ' TRÙNG</div><div>Gói này đã được ' + e(kq.nguoi) + ' quét lúc ' + e(kq.luc) +
        '. <b>Đừng cộng gói này.</b></div>' + moTaHoacMa(kq.don, lan.ma));
    } else if (kq.kq === 'khong_thay') {
      hienKetQua(kq, lan.ma);
    }
  }

  function ghiNho(kq, ma) {
    if (kq.ok && (kq.kq === 'khop' || kq.kq === 'khong_thay') && !kq.da_gui_truoc) {
      var d = kq.don || {};
      nhoMa([ma, d.ma_don, d.ma_van_don, d.ma_quet], { ma_luot: kq.ma_luot, nguoi: ten, luc: kq.luc || gioVN(), don: kq.don });
    }
  }

  function hienKetQua(kq, ma, ms, them) {
    var giay = ms != null ? '<small style="float:right">' + (ms / 1000).toFixed(1) + ' giây</small>' : '';
    var duoi = them ? '<div><small>⏱ ' + e(them) + '</small></div>' : '';
    ghiNho(kq, ma);
    if (!kq.ok) { noi('Quét lại'); the('vang', '<div class="to">Lỗi</div>' + e(kq.loi)); return; }
    if (kq.kq === 'quet_lai') { noi('Quét lại'); the('vang', '<div class="to">Quét lại</div>'); return; }
    if (kq.kq === 'trung') {
      noi('Trùng');
      the('trung', giay + '<div class="to">TRÙNG – đã quét rồi</div><div>Bởi ' + e(kq.nguoi) + ' lúc ' + e(kq.luc) + '</div>' + moTaHoacMa(kq.don, ma) + duoi);
      return;
    }
    if (kq.kq === 'khong_thay') {
      noi('Không thấy đơn');
      the('vang', giay + '<div class="to">KHÔNG THẤY ĐƠN</div><div>' + e(ma) + '</div><div>Để gói vào <b>thùng CHỜ XỬ LÝ</b>, chụp tem + đếm đôi:</div>' +
        '<button id="nutChup">📷 Chụp tem + đếm đôi</button>' + duoi);
      $('nutChup').onclick = function () { bangKhongThay(kq.ma_luot, ma); };
      if (!kq.da_gui_truoc) bangKhongThay(kq.ma_luot, ma);
      return;
    }
    tit();
    var co = (kq.co || []).length ? '<div>⚠️ ' + e(kq.co.join(' · ')) + '</div>' : '';
    the('khop', giay + '<div class="to">✓ ' + e(kq.don && kq.don.phan_loai ? 'Khớp' : 'Đã nhận') + '</div>' + moTa(kq.don) + co +
      '<div class="hang"><button class="phu" id="nutHong">Hỏng / Thiếu</button></div>' + duoi);
    $('nutHong').onclick = function () { bangTinhTrang(kq.ma_luot, kq.don); };
  }

  /* ---------- bảng nhập phụ ---------- */
  function moBang(html) { tamDung = true; $('bangHop').innerHTML = html; $('bang').classList.add('hien'); }
  function dongBang() { $('bang').classList.remove('hien'); tamDung = false; maCuoi = ''; }
  /* 1.4: chữ dưới bảng – đang làm thì xám, lỗi thì đỏ */
  function baoB(chu, dangLam) { var o = $('bLoi'); if (!o) return; o.textContent = chu; o.classList.toggle('xam', !!dangLam); }

  function bangTinhTrang(maLuot, don) {
    moBang('<h1>Hỏng / Thiếu</h1><div>' + e(don ? don.phan_loai : '') + '</div>' +
      '<div class="hang"><button class="phu" data-tt="Hỏng">Hỏng</button><button class="phu" data-tt="Thiếu">Thiếu</button></div>' +
      '<label>Số đôi TRẮNG thực nhận (dùng được)</label><input id="bTrang" inputmode="numeric" value="' + e(don ? don.trang : '') + '">' +
      '<label>Số đôi ĐEN thực nhận (dùng được)</label><input id="bDen" inputmode="numeric" value="' + e(don ? don.den : '') + '">' +
      '<label>Ghi chú</label><input id="bGhi" placeholder="vd: rách 1 đôi trắng">' +
      '<button id="bLuu">Lưu</button><button class="phu" id="bBo">Bỏ</button><div class="loi" id="bLoi"></div>');
    var tt = '';
    Array.prototype.forEach.call(document.querySelectorAll('[data-tt]'), function (b) {
      b.onclick = function () { tt = b.dataset.tt; document.querySelectorAll('[data-tt]').forEach(function (x) { x.className = x === b ? '' : 'phu'; }); };
    });
    $('bBo').onclick = dongBang;
    $('bLuu').onclick = function () {
      if (!tt) { baoB('Chọn Hỏng hoặc Thiếu'); return; }
      guiSua({ ma_luot: maLuot, tinh_trang: tt, trang: $('bTrang').value, den: $('bDen').value, ghi_chu: $('bGhi').value }, tt + ' · ' + (don ? don.phan_loai : ''));
    };
  }

  function bangKhongThay(maLuot, ma) {
    moBang('<h1>Gói không thấy đơn</h1><div>' + e(ma) + '</div>' +
      '<label>Ảnh tem (bấm để chụp)</label><input id="bAnh" type="file" accept="image/*" capture="environment">' +
      '<div class="hang"><div><label>Đôi TRẮNG</label><input id="bTrang" inputmode="numeric"></div><div><label>Đôi ĐEN</label><input id="bDen" inputmode="numeric"></div></div>' +
      '<label>Ghi chú (hàng shop khác? tên trên tem?)</label><input id="bGhi">' +
      '<button id="bLuu">Lưu + bỏ thùng CHỜ XỬ LÝ</button><button class="phu" id="bBo">Để sau</button><div class="loi" id="bLoi"></div>');
    $('bBo').onclick = dongBang;
    // 1.5b: ô nào đã đủ thì tắt viền đỏ; ảnh + 2 ô số đều đủ thì tắt luôn chữ đỏ (anh thử 17:04 09/12)
    function soDu(id) { return /^\d+$/.test($(id).value.trim()); }
    function xetLai() { if ($('bAnh').files[0] && soDu('bTrang') && soDu('bDen')) baoB(''); }
    $('bAnh').onchange = function () { if (this.files[0]) { this.classList.remove('thieu'); if ($('bLoi').textContent === 'Chụp ảnh tem trước') baoB(''); xetLai(); } }; // 1.4: chụp xong thì tắt chữ đỏ
    ['bTrang', 'bDen'].forEach(function (id) { $(id).oninput = function () { if (soDu(id)) { this.classList.remove('thieu'); xetLai(); } }; });
    $('bLuu').onclick = function () {
      var f = $('bAnh').files[0];
      if (!f) { $('bAnh').classList.add('thieu'); baoB('Chụp ảnh tem trước'); return; }
      // 1.5: viền đỏ đúng ô còn trống (anh thử 16:50 09/12 bấm Lưu ~10 lần không thấy chữ đỏ dưới cùng)
      var trong = ['bTrang', 'bDen'].filter(function (id) { var o = $(id), sai = !/^\d+$/.test(o.value.trim()); o.classList.toggle('thieu', sai); return sai; });
      if (trong.length) { $(trong[0]).focus(); baoB('Đếm số đôi trắng/đen trước (không có thì ghi 0)'); return; } // 1.4: anh chốt bắt buộc đếm
      baoB('Đang nén ảnh…', true);
      nenAnh(f).then(function (anh) {
        guiSua({ ma_luot: maLuot, ma: ma, tinh_trang: 'Chờ xử lý', trang: $('bTrang').value, den: $('bDen').value, ghi_chu: $('bGhi').value, anh: anh }, ma + ' · T' + $('bTrang').value + '/Đ' + $('bDen').value);
      }).catch(function (x) { baoB('Ảnh lỗi: ' + x.message); });
    };
  }

  /* 1.6: bấm Lưu → đóng bảng NGAY, gửi ngầm qua hàng chờ (đi sau lượt quét cùng gói; bận/mất mạng tự gửi lại).
     Trước đây chờ máy chủ lưu ảnh xong mới đóng – anh thử 17:09 09/12 đứng "Đang lưu…" 30–40 s. */
  function guiSua(o, nhan) {
    o.hanh_dong = 'sua'; o.id_cho = uuid(); o.nhan = nhan || '';
    var ds = hangCho(); ds.push(o);
    try { luuCho(ds); } catch (x) { baoB('Máy hết chỗ lưu tạm – thử lại sau ít phút'); return; }
    dongBang(); tit();
    the('khop', '<div class="to">Đã lưu</div><small>' + e(o.nhan) + ' · đang gửi lên Google…</small>');
    theSua = o.id_cho;
    [].forEach.call(document.querySelectorAll('#baoBu .bu'), function (d) { if (d.dataset.maLuot === o.ma_luot) d.remove(); }); // 1.4: lưu thì bỏ khung gửi bù của lượt đó
    guiCho();
  }

  /* 1.6: kết quả gửi ngầm của 1 lần Lưu */
  function xongSua(kq, lan) {
    if (kq.ok) {
      if (theSua === lan.id_cho) { the('khop', '<div class="to">✓ Đã lưu</div><small>' + e(lan.nhan) + ' · Google đã nhận</small>'); }
      return;
    }
    var dong = document.createElement('div'); dong.className = 'bu'; dong.dataset.maLuot = lan.ma_luot;
    dong.innerHTML = '<span class="doChu">CHƯA LƯU ĐƯỢC</span> ' + e(lan.nhan) + ' · ' + e(kq.loi || 'lỗi') +
      (lan.anh ? ' <button class="nho">📷 Nhập lại</button>' : ' – mở lại gói này nhập lại') + ' <button class="nho phu">✕</button>';
    var nut = dong.querySelectorAll('button');
    if (lan.anh) nut[0].onclick = function () { bangKhongThay(lan.ma_luot, lan.ma); };
    nut[nut.length - 1].onclick = function () { dong.remove(); };
    $('baoBu').insertBefore(dong, $('baoBu').firstChild);
    while ($('baoBu').children.length > 3) $('baoBu').lastChild.remove();
    tit(400, 0.3);
  }

  function nenAnh(f) {
    return new Promise(function (ok, hong) {
      var img = new Image(), url = URL.createObjectURL(f);
      img.onload = function () {
        var s = Math.min(1, 1280 / Math.max(img.width, img.height)), c = document.createElement('canvas');
        c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        ok(c.toDataURL('image/jpeg', 0.7));
      };
      img.onerror = function () { hong(new Error('không đọc được ảnh')); };
      img.src = url;
    });
  }

  /* ---------- hàng chờ + danh sách ---------- */
  var dangGui = false;
  function khoaCho(x) { return x.id_cho || x.ma_luot; } // 1.6: lần Lưu có mã riêng, khỏi bị xóa chung với lượt quét cùng gói
  function guiCho() {
    var ds = hangCho();
    if (!ds.length || dangGui || !pin) return;
    dangGui = true;
    var lan = ds[0];
    goi(lan).then(function (kq) {
      var laSua = lan.hanh_dong === 'sua'; // 1.6: hàng chờ có cả lần Lưu (ảnh tem, Hỏng/Thiếu)
      var thuLai = !kq.ok && (/bận|Lỗi máy chủ/i.test(kq.loi || '') || (laSua && /Không thấy lượt quét/.test(kq.loi || ''))) &&
        (lan.lan_gui = (lan.lan_gui || 0) + 1) < 20;
      var con = hangCho().filter(function (x) { return khoaCho(x) !== khoaCho(lan); });
      if (thuLai) con.splice(Math.min(1, con.length), 0, lan); // để lượt khác đi trước 1 bước
      luuCho(con);
      dangGui = false; if (kq.gan_day) veGanDay(kq.gan_day); else taiGanDay();
      if (laSua) { if (!thuLai) xongSua(kq, lan); }
      else if (kq.ok && kq.luc && kq.kq !== 'trung') suaGio(lan.ma_luot, kq.luc);
      if (!laSua && kq.ok && lan.bao === 'khop' && kq.kq !== 'khop') baoLai(kq, lan);
      else if (!laSua && kq.ok && !lan.bao) guiBu(kq, lan); // 1.3: lượt "chờ gửi" (mất mạng lúc quét) giờ mới có kết quả
      if (hangCho().length && !thuLai) guiCho(); else if (thuLai) setTimeout(guiCho, 2000);
    }).catch(function () { dangGui = false; });
  }

  /* 1.3: gửi bù xong → thẻ còn hiện đúng mã đó thì đổi thành kết quả Google; đã quét gói khác thì báo 1 dòng nhỏ */
  function guiBu(kq, lan) {
    var luc = gioVN().slice(11);
    if (theLuot === lan.ma_luot) { hienKetQua(kq, lan.ma, null, 'đã gửi bù lúc ' + luc); return; }
    ghiNho(kq, lan.ma);
    var chu = kq.kq === 'khop' ? '✓ Khớp' + (kq.don ? ' – ' + e(kq.don.phan_loai) : '')
      : kq.kq === 'trung' ? '<span class="doChu">TRÙNG – đừng cộng gói này</span>'
      : kq.kq === 'khong_thay' ? '<span class="vangChu">KHÔNG THẤY ĐƠN – cần chụp tem + đếm đôi</span>' : e(kq.kq);
    var dong = document.createElement('div'); dong.className = 'bu'; dong.dataset.maLuot = kq.ma_luot || lan.ma_luot;
    dong.innerHTML = 'Gửi bù xong <b>' + e(lan.ma) + '</b> lúc ' + luc + ': ' + chu +
      (kq.kq === 'khong_thay' ? ' <button class="nho">📷 Chụp tem</button>' : '') + ' <button class="nho phu">✕</button>';
    var nut = dong.querySelectorAll('button');
    if (kq.kq === 'khong_thay') nut[0].onclick = function () { bangKhongThay(dong.dataset.maLuot, lan.ma); };
    nut[nut.length - 1].onclick = function () { dong.remove(); };
    $('baoBu').insertBefore(dong, $('baoBu').firstChild);
    while ($('baoBu').children.length > 3) $('baoBu').lastChild.remove(); // giữ 3 dòng mới nhất
    tit(kq.kq === 'khop' ? 1800 : 900, 0.2);
  }

  function taiGanDay() {
    goi({ hanh_dong: 'gan_day' }).then(veGanDay).catch(function () {});
  }
  function veGanDay(kq) {
      if (!kq.ok) return;
      $('soHomNay').textContent = kq.hom_nay;
      $('dsGanDay').innerHTML = kq.ds.map(function (r) {
        // 1.3: ô trống thì không in "· ·" / "T/Đ"; "Chờ xử lý" trên app đọc là "Chờ người kiểm tay" (Sheet giữ nguyên)
        var phan = ['<b>' + e(r.kq) + '</b>', e(r.ma_tem)];
        if (r.phan_loai) phan.push(e(r.phan_loai));
        if (String(r.trang) !== '' || String(r.den) !== '') phan.push('T' + e(r.trang || 0) + '/Đ' + e(r.den || 0));
        if (r.tinh_trang && r.tinh_trang !== 'Nguyên vẹn') phan.push(e(r.tinh_trang === 'Chờ xử lý' ? 'Chờ người kiểm tay' : r.tinh_trang));
        return '<div class="muc' + (r.huy ? ' huy' : '') + '"><div class="chu">' + phan.join(' · ') +
          '<br><small>' + e(r.luc) + ' · ' + e(r.nguoi) + (r.co ? ' · ' + e(r.co) : '') + (r.huy ? ' · ' + e(r.huy) : '') + '</small></div>' +
          (r.huy ? '' : '<button class="nho do" data-huy="' + e(r.ma_luot) + '" data-ma="' + e(r.ma_tem) + '" data-thu="' + (/^THỬ/.test(r.kq) ? 1 : '') + '">Hủy</button>') + '</div>';
      }).join('') || '<small>Chưa có lượt nào</small>';
      Array.prototype.forEach.call(document.querySelectorAll('[data-huy]'), function (b) {
        b.onclick = function () { huyLuot(b); };
      });
  }

  /* 1.3: Hủy có phản hồi ngay – "⏳ Đang hủy…" → gạch dòng + báo xanh; lỗi → báo + trả dòng như cũ */
  var dangHuy = false;
  function huyLuot(b) {
    if (dangHuy) return;
    tamDung = true;
    var ly = prompt('Lý do hủy lượt quét ' + b.dataset.ma + '? (vd: quét nhầm gói)');
    tamDung = false;
    if (!ly || !ly.trim()) return;
    var muc = b.parentNode, chu = muc.querySelector('.chu'), cu = chu.innerHTML, maLuot = b.dataset.huy, ma = b.dataset.ma;
    dangHuy = true; b.disabled = true; b.textContent = '⏳';
    chu.insertAdjacentHTML('beforeend', '<div class="dangHuy">⏳ Đang hủy…</div>');
    goi({ hanh_dong: 'huy', ma_luot: maLuot, ly_do: ly.trim() }).then(function (kq) {
      if (!kq.ok) throw new Error(kq.loi || 'máy chủ không nhận');
      dangHuy = false; quenLuot(maLuot);
      muc.classList.add('huy'); b.remove();
      var dh = chu.querySelector('.dangHuy'); if (dh) dh.textContent = '✓ Đã hủy';
      var n = kq.gan_day ? kq.gan_day.hom_nay : null;
      if (n != null) $('soHomNay').textContent = n;
      tit();
      the('khop', '<div class="to">✓ Đã hủy</div><div>Mã ' + e(ma) + (n != null ? ' – Hôm nay còn ' + n + ' gói' : '') + '</div>' +
        (b.dataset.thu ? '<small>Mã THỬ không tính vào "Hôm nay"</small>' : ''));
      setTimeout(function () { if (kq.gan_day) veGanDay(kq.gan_day); else taiGanDay(); taiBang(true); }, 1500);
    }).catch(function (x) {
      dangHuy = false; chu.innerHTML = cu; b.disabled = false; b.textContent = 'Hủy';
      tit(400, 0.3);
      the('vang', '<div class="to">Chưa hủy được</div><div>' + e(ma) + ' · ' + (x.message === 'Mất mạng' ? '(mất mạng)' : e(x.message)) + ' – bấm Hủy lại</div>');
    });
  }

  /* ---------- khởi động ---------- */
  $('nutVao').onclick = vao;
  $('pin').addEventListener('keydown', function (ev) { if (ev.key === 'Enter') vao(); });
  $('nutBatDau').onclick = batQuet;
  $('nutThoat').onclick = function () { boPin(''); };
  Array.prototype.forEach.call(document.querySelectorAll('.nutCN'), function (b) { b.onclick = capNhat; });
  $('nutGoTay').onclick = function () {
    moTieng(); var v = $('goTay').value.trim(); $('goTay').value = '';
    if (!v) { the('', '<div class="to">Gõ mã vào ô trước rồi bấm Tra</div><small>Quét camera thì không cần bấm gì – đưa mã mới vào khung là tự đọc.</small>'); $('goTay').focus(); return; }
    maCuoi = ''; xuLy(v);
  };
  $('goTay').addEventListener('keydown', function (ev) { if (ev.key === 'Enter') $('nutGoTay').click(); });
  window.addEventListener('online', guiCho);
  setInterval(function () { guiCho(); if ($('manQuet').classList.contains('hien')) taiBang(); }, 30000);
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) dungQuet(); else if ($('manQuet').classList.contains('hien')) { man('manBatDau'); } // iPhone tắt camera khi ẩn → bấm Bắt đầu lại
  });
  luuCho(hangCho());
  var nho = docPin();
  if (nho) { pin = nho.pin; ten = nho.ten; docBangLuu(); sangBatDau(''); } else man('manPin');
  try { speechSynthesis.getVoices(); } catch (x) {}
})();
