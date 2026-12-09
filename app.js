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
  function nhoMa(cac, tt) { var o = daQuet(); cac.forEach(function (m) { if (m) o.m[m] = tt; }); localStorage.setItem(K_DA, JSON.stringify(o)); }
  function quenLuot(maLuot) {
    var o = daQuet(); Object.keys(o.m).forEach(function (k) { if (o.m[k].ma_luot === maLuot) delete o.m[k]; }); localStorage.setItem(K_DA, JSON.stringify(o));
    Object.keys(daGoogle).forEach(function (k) { if (daGoogle[k].ma_luot === maLuot) delete daGoogle[k]; });
  }
  /* ---------- 1.2: bảng đơn trên máy ---------- */
  var bang = null, chiSo = {}, maLa = {}, daGoogle = {}, dangTaiBang = false;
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
    var t = bang ? 'Bảng đơn trên máy: ' + (bang.dong.length).toLocaleString('vi-VN') + ' đơn · tải lúc ' + new Date(bang.luc_tai).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) +
      (bang.bang_tra ? ' · ' + bang.bang_tra : '') : (dangTaiBang ? 'Đang tải bảng đơn…' : 'Chưa có bảng đơn – tra qua Google (chậm hơn)');
    $('ttBangTra').textContent = t; $('ttBang').textContent = t;
  }
  function docBangLuu() {
    try { var b = JSON.parse(localStorage.getItem(K_BANG) || 'null'); if (b && b.dong) dungBang(b); } catch (x) {}
  }
  function taiBang(ep) {
    if (dangTaiBang || !pin) return;
    if (!ep && bang && Date.now() - bang.luc_tai < PHUT_TAI_LAI * 6e4) return;
    dangTaiBang = true; if (!bang) veTrangThaiBang();
    goi({ hanh_dong: 'bang_don' }).then(function (b) {
      dangTaiBang = false;
      if (!b.ok || !b.dong) throw new Error(b.loi || 'máy chủ chưa có bảng đơn');
      b.luc_tai = Date.now(); dungBang(b);
      try { localStorage.setItem(K_BANG, JSON.stringify(b)); } catch (x) {} // đầy bộ nhớ thì chỉ giữ trong lúc mở app
    }).catch(function () { dangTaiBang = false; veTrangThaiBang(); });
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
  function the(lop, html) { var t = $('the'); t.className = lop || ''; t.innerHTML = html; }
  function e(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function moTa(d) {
    if (!d) return '';
    return '<div>' + e(d.phan_loai) + '</div><div><b>Trắng ' + e(d.trang || 0) + ' · Đen ' + e(d.den || 0) + '</b> đôi' +
      (Number(d.chua_ro_mau) > 0 ? ' · ' + e(d.chua_ro_mau) + ' đôi tặng chưa rõ màu' : '') + '</div>' +
      '<small>Đơn ' + e(d.ma_don) + (d.ngay_dat ? ' · đặt ' + e(d.ngay_dat) : '') + (d.trang_thai ? ' · ' + e(d.trang_thai) : '') +
      (d.nguoi_nhan ? ' · ' + e(d.nguoi_nhan) : '') + (d.tinh ? ' · ' + e(d.tinh) : '') + '</small>';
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
  function hopLe(chu) {
    var s = String(chu || '').replace(/\s+/g, '');
    return /\d{12}|\d{18}|\d{19}/.test(s) ? s : '';
  }

  function docDuoc(chu) {
    if (tamDung) return;
    var bay = Date.now();
    if (chu === maCuoi && bay - lucCuoi < 4000) return; // cùng tem còn trong khung → bỏ qua
    maCuoi = chu; lucCuoi = bay;
    xuLy(chu);
  }

  function xuLy(chu) {
    var batDau = Date.now();
    var ma = hopLe(chu);
    if (!ma) { noi('Quét lại'); the('vang', '<div class="to">Quét lại</div><small>Mã không đúng dạng: ' + e(chu).slice(0, 60) + '</small>'); return; }
    var lan = { hanh_dong: 'quet', ma: ma, ma_luot: uuid(), luc_may: new Date().toLocaleString('vi-VN') };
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
        '. <b>Đừng cộng gói này.</b></div>' + moTa(kq.don));
    } else if (kq.kq === 'khong_thay') {
      hienKetQua(kq, lan.ma);
    }
  }

  function hienKetQua(kq, ma, ms) {
    var giay = ms != null ? '<small style="float:right">' + (ms / 1000).toFixed(1) + ' giây</small>' : '';
    if (kq.ok && (kq.kq === 'khop' || kq.kq === 'khong_thay') && !kq.da_gui_truoc) {
      var d = kq.don || {};
      nhoMa([ma, d.ma_don, d.ma_van_don, d.ma_quet], { ma_luot: kq.ma_luot, nguoi: ten, luc: new Date().toLocaleString('vi-VN'), don: kq.don });
    }
    if (!kq.ok) { noi('Quét lại'); the('vang', '<div class="to">Lỗi</div>' + e(kq.loi)); return; }
    if (kq.kq === 'quet_lai') { noi('Quét lại'); the('vang', '<div class="to">Quét lại</div>'); return; }
    if (kq.kq === 'trung') {
      noi('Trùng');
      the('trung', giay + '<div class="to">TRÙNG – đã quét rồi</div><div>Bởi ' + e(kq.nguoi) + ' lúc ' + e(kq.luc) + '</div>' + moTa(kq.don));
      return;
    }
    if (kq.kq === 'khong_thay') {
      noi('Không thấy đơn');
      the('vang', giay + '<div class="to">KHÔNG THẤY ĐƠN</div><div>' + e(ma) + '</div><div>Để gói vào <b>thùng CHỜ XỬ LÝ</b>, chụp tem + đếm đôi:</div>' +
        '<button id="nutChup">📷 Chụp tem + đếm đôi</button>');
      $('nutChup').onclick = function () { bangKhongThay(kq.ma_luot, ma); };
      if (!kq.da_gui_truoc) bangKhongThay(kq.ma_luot, ma);
      return;
    }
    tit();
    var co = (kq.co || []).length ? '<div>⚠️ ' + e(kq.co.join(' · ')) + '</div>' : '';
    the('khop', giay + '<div class="to">✓ ' + e(kq.don && kq.don.phan_loai ? 'Khớp' : 'Đã nhận') + '</div>' + moTa(kq.don) + co +
      '<div class="hang"><button class="phu" id="nutHong">Hỏng / Thiếu</button></div>');
    $('nutHong').onclick = function () { bangTinhTrang(kq.ma_luot, kq.don); };
  }

  /* ---------- bảng nhập phụ ---------- */
  function moBang(html) { tamDung = true; $('bangHop').innerHTML = html; $('bang').classList.add('hien'); }
  function dongBang() { $('bang').classList.remove('hien'); tamDung = false; maCuoi = ''; }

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
      if (!tt) { $('bLoi').textContent = 'Chọn Hỏng hoặc Thiếu'; return; }
      guiSua({ ma_luot: maLuot, tinh_trang: tt, trang: $('bTrang').value, den: $('bDen').value, ghi_chu: $('bGhi').value });
    };
  }

  function bangKhongThay(maLuot, ma) {
    moBang('<h1>Gói không thấy đơn</h1><div>' + e(ma) + '</div>' +
      '<label>Ảnh tem (bấm để chụp)</label><input id="bAnh" type="file" accept="image/*" capture="environment">' +
      '<div class="hang"><div><label>Đôi TRẮNG</label><input id="bTrang" inputmode="numeric"></div><div><label>Đôi ĐEN</label><input id="bDen" inputmode="numeric"></div></div>' +
      '<label>Ghi chú (hàng shop khác? tên trên tem?)</label><input id="bGhi">' +
      '<button id="bLuu">Lưu + bỏ thùng CHỜ XỬ LÝ</button><button class="phu" id="bBo">Để sau</button><div class="loi" id="bLoi"></div>');
    $('bBo').onclick = dongBang;
    $('bLuu').onclick = function () {
      var f = $('bAnh').files[0];
      if (!f) { $('bLoi').textContent = 'Chụp ảnh tem trước'; return; }
      $('bLoi').textContent = 'Đang nén ảnh…';
      nenAnh(f).then(function (anh) {
        guiSua({ ma_luot: maLuot, tinh_trang: 'Chờ xử lý', trang: $('bTrang').value, den: $('bDen').value, ghi_chu: $('bGhi').value, anh: anh });
      }).catch(function (x) { $('bLoi').textContent = 'Ảnh lỗi: ' + x.message; });
    };
  }

  function guiSua(o) {
    o.hanh_dong = 'sua'; $('bLoi').textContent = 'Đang lưu…';
    choGuiXong(o.ma_luot, 30000).then(function () { return goi(o); }).then(function (kq) {
      if (!kq.ok) throw new Error(kq.loi);
      dongBang(); tit(); the('khop', '<div class="to">Đã lưu</div>'); taiGanDay();
    }).catch(function (x) { $('bLoi').textContent = x.message + ' – thử lại khi có mạng'; });
  }

  /* Lượt quét còn trong hàng chờ thì Google chưa có dòng để sửa → gửi lượt quét trước */
  function choGuiXong(maLuot, toiDa) {
    var het = Date.now() + toiDa;
    return new Promise(function (ok, hong) {
      (function xem() {
        if (!hangCho().some(function (x) { return x.ma_luot === maLuot; })) return ok();
        if (Date.now() > het) return hong(new Error('Chưa gửi được lượt quét'));
        guiCho(); setTimeout(xem, 500);
      })();
    });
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
  function guiCho() {
    var ds = hangCho();
    if (!ds.length || dangGui || !pin) return;
    dangGui = true;
    var lan = ds[0];
    goi(lan).then(function (kq) {
      var thuLai = !kq.ok && /bận|Lỗi máy chủ/i.test(kq.loi || '') && (lan.lan_gui = (lan.lan_gui || 0) + 1) < 20;
      var con = hangCho().filter(function (x) { return x.ma_luot !== lan.ma_luot; });
      if (thuLai) con.splice(Math.min(1, con.length), 0, lan); // để lượt khác đi trước 1 bước
      luuCho(con);
      dangGui = false; if (kq.gan_day) veGanDay(kq.gan_day); else taiGanDay();
      if (kq.ok && lan.bao === 'khop' && kq.kq !== 'khop') baoLai(kq, lan);
      if (hangCho().length && !thuLai) guiCho(); else if (thuLai) setTimeout(guiCho, 2000);
    }).catch(function () { dangGui = false; });
  }

  function taiGanDay() {
    goi({ hanh_dong: 'gan_day' }).then(veGanDay).catch(function () {});
  }
  function veGanDay(kq) {
      if (!kq.ok) return;
      $('soHomNay').textContent = kq.hom_nay;
      $('dsGanDay').innerHTML = kq.ds.map(function (r) {
        return '<div class="muc' + (r.huy ? ' huy' : '') + '"><div class="chu"><b>' + e(r.kq) + '</b> · ' + e(r.ma_tem) + ' · ' + e(r.phan_loai || '') +
          ' · T' + e(r.trang) + '/Đ' + e(r.den) + (r.tinh_trang && r.tinh_trang !== 'Nguyên vẹn' ? ' · ' + e(r.tinh_trang) : '') +
          '<br><small>' + e(r.luc) + ' · ' + e(r.nguoi) + (r.co ? ' · ' + e(r.co) : '') + (r.huy ? ' · ' + e(r.huy) : '') + '</small></div>' +
          (r.huy ? '' : '<button class="nho do" data-huy="' + e(r.ma_luot) + '">Hủy</button>') + '</div>';
      }).join('') || '<small>Chưa có lượt nào</small>';
      Array.prototype.forEach.call(document.querySelectorAll('[data-huy]'), function (b) {
        b.onclick = function () {
          tamDung = true;
          var ly = prompt('Lý do hủy lượt quét này? (vd: quét nhầm gói)');
          tamDung = false;
          if (!ly) return;
          goi({ hanh_dong: 'huy', ma_luot: b.dataset.huy, ly_do: ly }).then(function (kq) {
            if (!kq.ok) alert(kq.loi); else { quenLuot(b.dataset.huy); taiBang(true); }
            taiGanDay();
          }).catch(function (x) { alert(x.message); });
        };
      });
  }

  /* ---------- khởi động ---------- */
  $('nutVao').onclick = vao;
  $('pin').addEventListener('keydown', function (ev) { if (ev.key === 'Enter') vao(); });
  $('nutBatDau').onclick = batQuet;
  $('nutThoat').onclick = function () { boPin(''); };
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
