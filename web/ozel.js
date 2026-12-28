// Özel satranç: kendi taşların + kendi dizilimlerin, rakip Fairy-Stockfish.
// Kurallar (yasal hamleler, şah) motorun kendisine sorulur: tahta ile bot hep aynı kuralı bilir.
(function () {
  'use strict';
  const $ = (s, k) => (k || document).querySelector(s);
  const $$ = (s, k) => Array.from((k || document).querySelectorAll(s));
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const masaustu = !!(window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.sat);
  const gonder = (m) => { if (masaustu) window.webkit.messageHandlers.sat.postMessage(JSON.stringify(m)); };
  const yeniId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const FILES = 'abcdefghijkl';

  // ---------------------------------------------------------------- hazır taşlar
  const STD = {
    K: { ad: 'Şah', aciklama: 'Her yöne 1 kare. Mat edilirse oyun biter.' },
    Q: { ad: 'Vezir', aciklama: 'Düz ve çapraz, istediği kadar kayar.' },
    R: { ad: 'Kale', aciklama: 'Düz, istediği kadar kayar.' },
    B: { ad: 'Fil', aciklama: 'Çapraz, istediği kadar kayar.' },
    N: { ad: 'At', aciklama: 'L şeklinde zıplar.' },
    P: { ad: 'Piyon', aciklama: 'İleri gider, çapraz alır, terfi eder.' },
  };
  const DIK = [[1, 0], [-1, 0], [0, 1], [0, -1]], CAP = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  const AT = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
  const isaret = (tur, dx, dy, ek) => Object.assign({ tur, dx, dy, mod: 'ikisi', menzil: 0, ilk: false, top: false }, ek || {});
  const SABLONLAR = {
    bos: { ad: 'Boş', isaretler: () => [] },
    N: { ad: 'At gibi', isaretler: () => AT.map(([x, y]) => isaret('zipla', x, y)) },
    B: { ad: 'Fil gibi', isaretler: () => CAP.map(([x, y]) => isaret('kay', x, y)) },
    R: { ad: 'Kale gibi', isaretler: () => DIK.map(([x, y]) => isaret('kay', x, y)) },
    Q: { ad: 'Vezir gibi', isaretler: () => [...DIK, ...CAP].map(([x, y]) => isaret('kay', x, y)) },
    K: { ad: 'Şah gibi', isaretler: () => [...DIK, ...CAP].map(([x, y]) => isaret('zipla', x, y)) },
    P: { ad: 'Piyon gibi', isaretler: () => [isaret('zipla', 0, 1, { mod: 'gider' }), isaret('kay', 0, 1, { mod: 'gider', menzil: 2, ilk: true }), isaret('zipla', 1, 1, { mod: 'alir' }), isaret('zipla', -1, 1, { mod: 'alir' })] },
    top: { ad: 'Top (Çin satrancı)', isaretler: () => DIK.flatMap(([x, y]) => [isaret('kay', x, y, { mod: 'gider' }), isaret('kay', x, y, { mod: 'alir', top: true })]) },
  };

  // ---------------------------------------------------------------- veri
  const O = {
    mod: 'normal', taslar: [], dizilimler: [], oyun: null, istatistik: {}, sonDizilim: null,
  };
  function ilkKurulum() {
    // ilk açılışta örnek olsun diye bir taş ve bir dizilim
    const ej = {
      id: 'ornek-ejderha', ad: 'Ejderha', simge: '🐉', renk: '#c0392b', terfi: true,
      isaretler: [...DIK.map(([x, y]) => isaret('kay', x, y)), ...AT.map(([x, y]) => isaret('zipla', x, y))],
    };
    O.taslar.push(ej);
    const t = standartDizilim(8, 8);
    t['3,0'] = { r: 'w', k: ej.id }; t['3,7'] = { r: 'b', k: ej.id };
    O.dizilimler.push({ id: 'ornek-dizilim', ad: 'Ejderha satrancı', gen: 8, yuk: 8, taslar: t, sira: 'w', rok: true, ciftAdim: true, zaman: Date.now() });
  }
  function yukleO(v) {
    if (v && v.surum) Object.assign(O, v);
    else ilkKurulum();
    for (const t of O.taslar) for (const m of t.isaretler || []) if (m.ilk) { m.mod = 'gider'; m.top = false; }
  }
  function kaydetO() {
    const veri = { surum: 1, mod: O.mod, taslar: O.taslar, dizilimler: O.dizilimler, oyun: O.oyun, istatistik: O.istatistik, sonDizilim: O.sonDizilim };
    if (masaustu) gonder({ op: 'ozelKaydet', veri });
    else try { localStorage.setItem('satranc-ozel', JSON.stringify(veri)); } catch (e) { /* yok */ }
  }
  const tasBul = (id) => O.taslar.find((t) => t.id === id);

  // ---------------------------------------------------------------- taş görünümü
  function tasHTML(k, r) {
    if (STD[k]) return `<img class="gtas" src="tas/${r}${k}.svg" draggable="false">`;
    const t = tasBul(k);
    if (!t) return '<div class="jeton bilinmez">?</div>';
    return `<div class="jeton ${r === 'w' ? 'beyaz' : 'siyah'}" style="--r:${t.renk || '#888'}"><span>${esc(t.simge || '?')}</span></div>`;
  }
  const tasAdi = (k) => (STD[k] ? STD[k].ad : (tasBul(k) || {}).ad || '?');

  // ---------------------------------------------------------------- Betza (Fairy-Stockfish'in taş dili)
  const ATOM = { '1,0': 'W', '1,1': 'F', '2,0': 'D', '2,1': 'N', '2,2': 'A', '3,0': 'H', '3,1': 'L', '3,2': 'J', '3,3': 'G' };
  const gcd = (a, b) => (b ? gcd(b, a % b) : Math.abs(a));
  function atomVeYon(dx, dy) {
    const a = Math.abs(dx), b = Math.abs(dy), buyuk = Math.max(a, b), kucuk = Math.min(a, b);
    const atom = ATOM[buyuk + ',' + kucuk];
    if (!atom) return null;
    let yon;
    if (kucuk === 0) yon = dy > 0 ? 'f' : dy < 0 ? 'b' : dx > 0 ? 'r' : 'l';
    else if (a === b) yon = (dy > 0 ? 'f' : 'b') + (dx > 0 ? 'r' : 'l');
    else if (b > a) yon = (dx > 0 ? 'r' : 'l') + (dy > 0 ? 'f' : 'b');
    else yon = (dy > 0 ? 'f' : 'b') + (dx > 0 ? 'r' : 'l');
    return { atom, yon };
  }
  function betza(t) {
    if (t.betzaElle) return t.betzaElle;
    let s = '';
    for (const m of t.isaretler || []) {
      const ay = atomVeYon(m.dx, m.dy);
      if (!ay) continue;
      const mod = m.ilk ? 'gider' : m.mod;  // motor "ilk hamlede alma"yı desteklemiyor
      const on = (m.ilk ? 'i' : '') + (mod === 'gider' ? 'm' : mod === 'alir' ? 'c' : '') + (m.tur === 'kay' && m.top && !m.ilk ? 'p' : '');
      let son = '';
      if (m.tur === 'kay') son = m.menzil ? String(Math.min(9, m.menzil)) : ay.atom;
      s += on + ay.yon + ay.atom + son;
    }
    return s;
  }
  // izgaradaki her kare için: hangi işaretler oraya ulaşıyor
  function erisim(t, R) {
    const h = new Map();
    const ekle = (x, y, m, uc) => {
      if (Math.abs(x) > R || Math.abs(y) > R) return;
      const k = x + ',' + y;
      if (!h.has(k)) h.set(k, []);
      h.get(k).push({ m, uc });
    };
    for (const m of t.isaretler || []) {
      if (m.tur === 'zipla') ekle(m.dx, m.dy, m, true);
      else {
        const lim = m.menzil || 99;
        for (let i = 1; i <= lim; i++) {
          const x = m.dx * i, y = m.dy * i;
          if (Math.abs(x) > R || Math.abs(y) > R) break;
          ekle(x, y, m, i === lim || Math.abs(x + m.dx) > R || Math.abs(y + m.dy) > R);
        }
      }
    }
    return h;
  }
  function ozet(t) {
    if (t.betzaElle) return 'Uzman kodu: ' + t.betzaElle;
    const ms = t.isaretler || [];
    if (!ms.length) return 'Hiç hareket etmez';
    const z = ms.filter((m) => m.tur === 'zipla').length, k = ms.filter((m) => m.tur === 'kay').length;
    const p = [];
    if (k) p.push(`${k} yönde kayar`);
    if (z) p.push(`${z} kareye zıplar`);
    if (ms.some((m) => m.mod !== 'ikisi')) p.push('gitme/alma farklı');
    if (ms.some((m) => m.top)) p.push('top gibi alır');
    if (ms.some((m) => m.ilk)) p.push('ilk hamlede ekstra hareket');
    return p.join(' · ');
  }

  // ---------------------------------------------------------------- dizilim -> FEN + varyant
  function standartDizilim(W, H) {
    const SIRA = { 4: 'RQKR', 5: 'RNQKR', 6: 'RNQKNR', 7: 'RNBQKNR', 8: 'RNBQKBNR', 9: 'RNBQKBBNR', 10: 'RNBBQKBNNR', 11: 'RNBBQKQBNNR', 12: 'RRNBBQKBBNNR' };
    const t = {}, s = SIRA[W] || SIRA[8];
    for (let f = 0; f < W; f++) {
      t[f + ',0'] = { r: 'w', k: s[f] }; t[f + ',' + (H - 1)] = { r: 'b', k: s[f] };
      if (H >= 5) { t[f + ',1'] = { r: 'w', k: 'P' }; t[f + ',' + (H - 2)] = { r: 'b', k: 'P' }; }
    }
    return t;
  }
  const HARFLER = 'acdefghijlmostuvwxyz'; // p n b r q k dışındaki harfler

  function rokHakki(dz) {
    if (!dz.rok || dz.gen !== 8) return '';
    const t = dz.taslar, H = dz.yuk, at = (f, r) => t[f + ',' + r];
    const is = (x, r, k) => x && x.r === r && x.k === k;
    let s = '';
    if (is(at(4, 0), 'w', 'K')) { if (is(at(7, 0), 'w', 'R')) s += 'K'; if (is(at(0, 0), 'w', 'R')) s += 'Q'; }
    if (is(at(4, H - 1), 'b', 'K')) { if (is(at(7, H - 1), 'b', 'R')) s += 'k'; if (is(at(0, H - 1), 'b', 'R')) s += 'q'; }
    return s;
  }

  function varyantYap(dz) {
    const W = dz.gen, H = dz.yuk, t = dz.taslar;
    const kullanilan = new Set();
    let piyonVar = false;
    for (const v of Object.values(t)) { if (!STD[v.k]) kullanilan.add(v.k); if (v.k === 'P') piyonVar = true; }
    if (piyonVar) for (const x of O.taslar) if (x.terfi) kullanilan.add(x.id);
    const ozelList = [...kullanilan].filter((id) => tasBul(id));
    if (ozelList.length > HARFLER.length) return { hata: `En fazla ${HARFLER.length} çeşit özel taş kullanılabilir.` };
    const harf = {}, kimden = {};
    ozelList.forEach((id, i) => { harf[id] = HARFLER[i]; kimden[HARFLER[i]] = id; });
    const kod = (v) => { const c = STD[v.k] ? v.k : harf[v.k]; return v.r === 'w' ? c.toUpperCase() : c.toLowerCase(); };
    const sat = [];
    for (let r = H - 1; r >= 0; r--) {
      let s = '', bos = 0;
      for (let f = 0; f < W; f++) {
        const v = t[f + ',' + r];
        if (!v || (!STD[v.k] && !harf[v.k])) bos++;
        else { if (bos) { s += bos; bos = 0; } s += kod(v); }
      }
      if (bos) s += bos;
      sat.push(s);
    }
    const rok = rokHakki(dz);
    const fen = `${sat.join('/')} ${dz.sira || 'w'} ${rok || '-'} - 0 1`;
    const sat2 = [`maxFile = ${W}`, `maxRank = ${H}`];
    ozelList.forEach((id, i) => { sat2.push(`customPiece${i + 1} = ${harf[id]}:${betza(tasBul(id))}`); });
    const terfi = 'qrbn' + ozelList.filter((id) => tasBul(id).terfi).map((id) => harf[id]).join('');
    sat2.push(`promotionPieceTypes = ${terfi}`, `promotionRegionWhite = *${H}`, `promotionRegionBlack = *1`);
    // Fairy-Stockfish "ilk hamle" hareketlerini (i) sadece doubleStepRegion içindeki karelerde verir.
    // Bölge = piyonların başlangıç sırası (açıksa) + ilk hamle hareketi olan taşların başlangıç kareleri.
    const bolge = { w: [], b: [] };
    // Sıranın tamamı değil, sadece taşların BAŞLADIĞI kareler: böylece başka bir kareye
    // geçen taş (ya da o sıraya sonradan gelen taş) ilk hamle hakkını tekrar kazanmaz.
    for (const [k, v] of Object.entries(t)) {
      const [f0, r0] = k.split(',').map(Number);
      if (v.k === 'P' && dz.ciftAdim !== false && H >= 6 && f0 < W && r0 < H) { bolge[v.r].push(FILES[f0] + (r0 + 1)); continue; }
      const x = tasBul(v.k);
      if (!x) continue;
      const ilkVar = x.betzaElle ? /i/.test(x.betzaElle) : (x.isaretler || []).some((m) => m.ilk);
      if (!ilkVar) continue;
      const [f, r] = k.split(',').map(Number);
      if (f < W && r < H) bolge[v.r].push(FILES[f] + (r + 1));
    }
    const ciftAdim = bolge.w.length + bolge.b.length > 0;
    sat2.push(`doubleStep = ${ciftAdim}`);
    if (ciftAdim) sat2.push(`doubleStepRegionWhite = ${bolge.w.join(' ') || '-'}`, `doubleStepRegionBlack = ${bolge.b.join(' ') || '-'}`);
    sat2.push(`castling = ${!!rok}`, `startFen = ${fen}`);
    const govde = sat2.join('\n');
    let hs = 0;
    for (let i = 0; i < govde.length; i++) hs = (hs * 31 + govde.charCodeAt(i)) | 0;
    const ad = 'ozel' + (hs >>> 0).toString(36);
    return { ad, ini: `[${ad}:chess]\n${govde}\n`, fen, kimden, harf, gen: W, yuk: H };
  }

  // basit kontroller (motora sormadan)
  function dizilimHatasi(dz) {
    let wk = 0, bk = 0;
    for (const [k, v] of Object.entries(dz.taslar)) {
      const [f, r] = k.split(',').map(Number);
      if (f >= dz.gen || r >= dz.yuk) continue;
      if (v.k === 'K') { if (v.r === 'w') wk++; else bk++; }
      if (v.k === 'P' && ((v.r === 'w' && r === dz.yuk - 1) || (v.r === 'b' && r === 0))) return 'Piyon son sırada duramaz (terfi etmesi gerekir).';
    }
    if (wk !== 1 || bk !== 1) return 'Her iki tarafın da tam olarak 1 şahı olmalı.';
    return null;
  }

  // ---------------------------------------------------------------- FEN çözümleme (özel oyun için)
  function fenCoz(fen, W, H, kimden) {
    const tahta = new Array(W * H).fill(null);
    const satirlar = fen.split(' ')[0].replace(/\[.*\]/, '').split('/');
    for (let i = 0; i < H && i < satirlar.length; i++) {
      const r = H - 1 - i;
      let f = 0;
      const s = satirlar[i];
      for (let j = 0; j < s.length; j++) {
        const c = s[j];
        if (/\d/.test(c)) { let n = c; while (/\d/.test(s[j + 1] || '')) n += s[++j]; f += +n; }
        else if (/[a-zA-Z]/.test(c)) {
          const kucuk = c.toLowerCase(), renk = c === kucuk ? 'b' : 'w';
          const k = 'pnbrqk'.includes(kucuk) ? kucuk.toUpperCase() : (kimden[kucuk] || '?');
          if (f < W) tahta[r * W + f] = { r: renk, k, c };
          f++;
        }
      }
    }
    return tahta;
  }
  const kareAd = (s, W) => FILES[s % W] + (Math.floor(s / W) + 1);
  function uciCoz(u, W) {
    const m = /^([a-l])(\d+)([a-l])(\d+)(.*)$/.exec(u);
    if (!m) return null;
    return { from: (+m[2] - 1) * W + FILES.indexOf(m[1]), to: (+m[4] - 1) * W + FILES.indexOf(m[3]), promo: m[5] || '' };
  }

  // ---------------------------------------------------------------- genel tahta bileşeni (W x H)
  class GTahta {
    constructor(kap, ops) {
      this.kap = kap; this.ops = ops || {};
      kap.classList.add('gtahta');
      kap.innerHTML = '<div class="gkareler"></div><svg class="goklar" preserveAspectRatio="none"></svg><div class="gtaslar"></div>';
      this.karelerEl = $('.gkareler', kap); this.taslarEl = $('.gtaslar', kap); this.oklarEl = $('.goklar', kap);
      this.W = 0; this.H = 0; this.yon = 'w'; this.taslar = [];
      this.surukle = null;
      kap.addEventListener('pointerdown', (e) => this._bas(e));
      kap.addEventListener('pointermove', (e) => this._oynat(e));
      kap.addEventListener('pointerup', (e) => this._birak(e, false));
      kap.addEventListener('pointercancel', (e) => this._birak(e, true));
      kap.addEventListener('contextmenu', (e) => { e.preventDefault(); const s = this.noktadan(e); if (this.ops.sagTik) this.ops.sagTik(s); });
    }
    boyut(W, H) {
      if (W === this.W && H === this.H) return;
      this.W = W; this.H = H;
      this.karelerEl.style.gridTemplate = `repeat(${H}, 1fr) / repeat(${W}, 1fr)`;
      this.karelerEl.innerHTML = '';
      this.kareEl = [];
      for (let i = 0; i < W * H; i++) { const k = document.createElement('div'); this.karelerEl.appendChild(k); this.kareEl.push(k); }
      this.oklarEl.setAttribute('viewBox', `0 0 ${W} ${H}`);
      this.olcekle();
    }
    olcekle() {
      const alan = this.ops.alan ? this.ops.alan() : { w: 600, h: 600 };
      const b = Math.floor(Math.min(alan.w / this.W, alan.h / this.H));
      this.kap.style.width = b * this.W + 'px'; this.kap.style.height = b * this.H + 'px';
      this.kap.style.setProperty('--kare', b + 'px');
    }
    ekran(s) { const f = s % this.W, r = Math.floor(s / this.W); return this.yon === 'w' ? [f, this.H - 1 - r] : [this.W - 1 - f, r]; }
    ekrandan(c, r) { return this.yon === 'w' ? (this.H - 1 - r) * this.W + c : r * this.W + (this.W - 1 - c); }
    noktadan(e) {
      const rc = this.kap.getBoundingClientRect();
      const c = Math.floor((e.clientX - rc.left) / (rc.width / this.W)), r = Math.floor((e.clientY - rc.top) / (rc.height / this.H));
      if (c < 0 || c >= this.W || r < 0 || r >= this.H) return -1;
      return this.ekrandan(c, r);
    }
    konum(s) { const [c, r] = this.ekran(s); return `translate(${c * 100}%, ${r * 100}%)`; }
    // taslar: dizi [{r,k}|null]; v: {son:[a,b], secili, hedef:Set, sah, ipucu:[a,b]}; anim: {from,to,rokFrom,rokTo}
    ciz(taslar, v, anim) {
      v = v || {}; this.taslar = taslar;
      const W = this.W, H = this.H;
      for (let ec = 0; ec < W * H; ec++) {
        const c = ec % W, r = Math.floor(ec / W), s = this.ekrandan(c, r), k = this.kareEl[ec];
        const f = s % W, rr = Math.floor(s / W);
        let cls = 'gkare' + (((f + rr) & 1) ? '' : ' k');
        if (v.son && v.son.includes(s)) cls += ' son';
        if (s === v.secili) cls += ' secili';
        if (v.ipucu && v.ipucu.includes(s)) cls += ' ipucu';
        if (s === v.sah) cls += ' sah';
        if (v.hedef && v.hedef.has(s)) cls += ' hedef' + (taslar[s] ? ' dolu' : '');
        if (v.isaret && v.isaret.has(s)) cls += ' ' + v.isaret.get(s);
        k.className = cls;
        let h = '';
        if (c === 0) h += `<span class="ks">${rr + 1}</span>`;
        if (r === H - 1) h += `<span class="ky">${FILES[f]}</span>`;
        if (k._h !== h) { k.innerHTML = h; k._h = h; }
      }
      this.taslarEl.innerHTML = '';
      this.taslarEl.style.setProperty('--w', 100 / W + '%'); this.taslarEl.style.setProperty('--h', 100 / H + '%');
      for (let s = 0; s < W * H; s++) {
        const p = taslar[s];
        if (!p) continue;
        const d = document.createElement('div');
        d.className = 'gt'; d.dataset.s = s; d.innerHTML = tasHTML(p.k, p.r);
        let gel = null;
        if (anim) { if (s === anim.to) gel = anim.from; if (s === anim.rokTo) gel = anim.rokFrom; }
        if (gel != null && !anim.surukle) {
          d.style.transform = this.konum(gel);
          requestAnimationFrame(() => requestAnimationFrame(() => { d.classList.add('kayar'); d.style.transform = this.konum(s); }));
          setTimeout(() => d.classList.remove('kayar'), 260);
        } else d.style.transform = this.konum(s);
        this.taslarEl.appendChild(d);
      }
      this.ok(v.ipucu);
    }
    ok(ab) {
      if (!ab) { this.oklarEl.innerHTML = ''; return; }
      const [x1, y1] = this.ekran(ab[0]), [x2, y2] = this.ekran(ab[1]);
      const ax = x1 + 0.5, ay = y1 + 0.5, bx = x2 + 0.5, by = y2 + 0.5;
      const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L;
      const ex = bx - ux * 0.38, ey = by - uy * 0.38, h = 0.36;
      this.oklarEl.innerHTML =
        `<line x1="${ax + ux * 0.2}" y1="${ay + uy * 0.2}" x2="${ex}" y2="${ey}" stroke="rgba(40,110,210,.8)" stroke-width=".15" stroke-linecap="round"/>` +
        `<polygon points="${bx - ux * 0.08},${by - uy * 0.08} ${ex - uy * h},${ey + ux * h} ${ex + uy * h},${ey - ux * h}" fill="rgba(40,110,210,.8)"/>`;
    }
    tasEl(s) { return $(`.gt[data-s="${s}"]`, this.taslarEl); }
    _bas(e) {
      if (e.button !== 0) return;
      const s = this.noktadan(e);
      if (s < 0) return;
      const tutulabilir = this.ops.tut ? this.ops.tut(s) : false;
      if (this.ops.bas && this.ops.bas(s, e) === 'dur') return;
      if (!tutulabilir) return;
      this.surukle = { s, el: this.tasEl(s), x0: e.clientX, y0: e.clientY, hareket: false };
      try { this.kap.setPointerCapture(e.pointerId); } catch (_) { /* sentetik */ }
    }
    _oynat(e) {
      const d = this.surukle;
      if (!d) return;
      if (!d.hareket && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 4) return;
      d.hareket = true;
      const rc = this.kap.getBoundingClientRect(), bw = rc.width / this.W, bh = rc.height / this.H;
      if (d.el) { d.el.classList.add('surukle'); d.el.style.transform = `translate(${e.clientX - rc.left - bw / 2}px, ${e.clientY - rc.top - bh / 2}px) scale(1.08)`; }
      const s = this.noktadan(e);
      $$('.ustunde', this.karelerEl).forEach((k) => k.classList.remove('ustunde'));
      if (s >= 0) { const [c, r] = this.ekran(s); this.kareEl[r * this.W + c].classList.add('ustunde'); }
    }
    _birak(e, iptal) {
      const d = this.surukle;
      if (!d) return;
      this.surukle = null;
      $$('.ustunde', this.karelerEl).forEach((k) => k.classList.remove('ustunde'));
      if (d.el) d.el.classList.remove('surukle');
      if (!d.hareket) { if (this.ops.tik) this.ops.tik(d.s); return; }
      const s = iptal ? -1 : this.noktadan(e);
      const ok = this.ops.birak ? this.ops.birak(d.s, s) : false;
      if (!ok && d.el) d.el.style.transform = this.konum(d.s);
    }
  }

  // ---------------------------------------------------------------- ekran iskeleti
  const kok = document.getElementById('ozel');
  kok.innerHTML = `
    <section id="oAtolye" class="oEkran"></section>
    <section id="oDizilim" class="oEkran" hidden></section>
    <section id="oOyun" class="oEkran" hidden></section>
    <div id="oModal" hidden><div id="oModalKutu"></div></div>`;
  let ekranAd = 'oAtolye';
  function ekranGoster(id) {
    ekranAd = id;
    $$('.oEkran', kok).forEach((x) => { x.hidden = x.id !== id; });
    if (id === 'oDizilim' && D.tahta) setTimeout(() => { D.tahta.olcekle(); }, 0);
    if (id === 'oOyun' && G.tahta) setTimeout(() => { G.tahta.olcekle(); }, 0);
  }
  function modGec(mod) {
    O.mod = mod;
    document.body.classList.toggle('ozelMod', mod === 'ozel');
    kok.hidden = mod !== 'ozel';
    kaydetO();
    if (mod === 'ozel') {
      if (O.oyun && !O.oyun.bitti && ekranAd === 'oOyun') ekranGoster('oOyun');
      else { atolyeCiz(); ekranGoster('oAtolye'); }
    }
  }
  function oModal(html, cls) {
    const k = $('#oModalKutu');
    k.className = cls || ''; k.innerHTML = html;
    $('#oModal').hidden = false;
    return k;
  }
  const oModalKapat = () => { $('#oModal').hidden = true; };
  $('#oModal').addEventListener('pointerdown', (e) => { if (e.target.id === 'oModal' && !$('#oModalKutu').classList.contains('kilit')) oModalKapat(); });
  function onay(baslik, metin, evet, f) {
    const k = oModal(`<h2>${baslik}</h2><p class="aciklama">${metin}</p><div class="altButonlar"><button data-x="h">Vazgeç</button><button class="ana" data-x="e">${evet}</button></div>`, 'kucuk');
    $('[data-x=h]', k).onclick = oModalKapat;
    $('[data-x=e]', k).onclick = () => { oModalKapat(); f(); };
  }
  function bildir(metin) {
    const b = document.createElement('div');
    b.className = 'oBildirim'; b.textContent = metin;
    document.body.appendChild(b);
    setTimeout(() => b.classList.add('git'), 2200);
    setTimeout(() => b.remove(), 2700);
  }

  // ---------------------------------------------------------------- mini tahta (kart önizlemesi)
  function miniHTML(dz) {
    let h = `<div class="mini" style="grid-template:repeat(${dz.yuk},1fr)/repeat(${dz.gen},1fr);aspect-ratio:${dz.gen}/${dz.yuk}">`;
    for (let r = dz.yuk - 1; r >= 0; r--) for (let f = 0; f < dz.gen; f++) {
      const v = dz.taslar[f + ',' + r];
      h += `<div class="${(f + r) & 1 ? '' : 'k'}">${v ? tasHTML(v.k, v.r) : ''}</div>`;
    }
    return h + '</div>';
  }

  // ================================================================ ATÖLYE
  function atolyeCiz() {
    const A = $('#oAtolye');
    const devam = O.oyun && !O.oyun.bitti && O.oyun.hamleler.length;
    const dz = O.dizilimler.slice().sort((a, b) => (b.zaman || 0) - (a.zaman || 0));
    A.innerHTML = `
      <header class="oUst">
        <button class="geri" data-x="normal">◂ Normal satranç</button>
        <div><h1>Özel Satranç Atölyesi</h1><p>Kendi taşlarını tasarla, tahtayı kendine göre diz, Fairy-Stockfish'e karşı oyna.</p></div>
        ${devam ? '<button class="ana" data-x="devam">▶ Oyuna devam et</button>' : ''}
      </header>
      <div class="oIki">
        <div class="oSutun">
          <div class="oBaslik"><h2>Dizilimlerim</h2><button class="ana" data-x="yeniDz">＋ Yeni dizilim</button></div>
          <div class="kartlar">${dz.map((d) => `
            <div class="dkart" data-id="${d.id}">
              ${miniHTML(d)}
              <div class="dbilgi"><b>${esc(d.ad)}</b><span>${d.gen}×${d.yuk} · ${new Set(Object.values(d.taslar).filter((v) => !STD[v.k]).map((v) => v.k)).size} özel taş çeşidi</span></div>
              <div class="dbut"><button class="ana" data-x="oyna">Oyna</button><button data-x="duzenle">Düzenle</button><button data-x="kopya" title="Kopyala">⧉</button><button data-x="sil" title="Sil">🗑</button></div>
            </div>`).join('') || '<p class="bosYazi">Henüz dizilim yok. “Yeni dizilim” ile başla.</p>'}
          </div>
        </div>
        <div class="oSutun dar">
          <div class="oBaslik"><h2>Taşlarım</h2><button class="ana" data-x="yeniTas">＋ Yeni taş</button></div>
          <div class="taslarListe">${O.taslar.map((t) => `
            <div class="tsatir" data-id="${t.id}">
              <div class="tikon">${tasHTML(t.id, 'w')}${tasHTML(t.id, 'b')}</div>
              <div class="tbilgi"><b>${esc(t.ad)}</b><span>${esc(ozet(t))}${t.terfi ? ' · piyon terfi edebilir' : ''}</span></div>
              <button data-x="tduzenle">Düzenle</button><button data-x="tsil" title="Sil">🗑</button>
            </div>`).join('') || '<p class="bosYazi">Henüz kendi taşın yok.</p>'}
          </div>
          <h3 class="altBaslik">Hazır taşlar <small>(kopyalayıp değiştirebilirsin)</small></h3>
          <div class="taslarListe">${Object.entries(STD).map(([k, v]) => `
            <div class="tsatir" data-std="${k}">
              <div class="tikon">${tasHTML(k, 'w')}${tasHTML(k, 'b')}</div>
              <div class="tbilgi"><b>${v.ad}</b><span>${v.aciklama}</span></div>
              ${k === 'K' ? '' : '<button data-x="tkopya">Kopyala</button>'}
            </div>`).join('')}
          </div>
        </div>
      </div>`;
    A.onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const x = b.dataset.x, kart = b.closest('[data-id]'), id = kart && kart.dataset.id;
      if (x === 'normal') modGec('normal');
      else if (x === 'devam') { oyunCiz(); ekranGoster('oOyun'); oyunDevam(); }
      else if (x === 'yeniDz') dizilimAc(null);
      else if (x === 'oyna') oyunBaslatPenceresi(O.dizilimler.find((d) => d.id === id));
      else if (x === 'duzenle') dizilimAc(O.dizilimler.find((d) => d.id === id));
      else if (x === 'kopya') {
        const d = JSON.parse(JSON.stringify(O.dizilimler.find((v) => v.id === id)));
        d.id = yeniId(); d.ad += ' (kopya)'; d.zaman = Date.now();
        O.dizilimler.push(d); kaydetO(); atolyeCiz();
      } else if (x === 'sil') {
        const d = O.dizilimler.find((v) => v.id === id);
        onay('Dizilim silinsin mi?', `“${esc(d.ad)}” kalıcı olarak silinecek.`, 'Sil', () => { O.dizilimler = O.dizilimler.filter((v) => v.id !== id); kaydetO(); atolyeCiz(); });
      } else if (x === 'yeniTas') tasEditor(null);
      else if (x === 'tduzenle') tasEditor(tasBul(id));
      else if (x === 'tsil') tasSil(id);
      else if (x === 'tkopya') {
        const k = b.closest('[data-std]').dataset.std;
        tasEditor(null, { ad: STD[k].ad + ' (benim)', isaretler: SABLONLAR[k].isaretler() });
      }
    };
  }

  function tasSil(id) {
    const t = tasBul(id);
    const kullanan = O.dizilimler.filter((d) => Object.values(d.taslar).some((v) => v.k === id));
    const ek = kullanan.length ? ` Bu taş ${kullanan.length} dizilimde kullanılıyor (${kullanan.map((d) => esc(d.ad)).join(', ')}); oradan da kaldırılacak.` : '';
    onay('Taş silinsin mi?', `“${esc(t.ad)}” silinecek.${ek}`, 'Sil', () => {
      O.taslar = O.taslar.filter((x) => x.id !== id);
      for (const d of kullanan) for (const [k, v] of Object.entries(d.taslar)) if (v.k === id) delete d.taslar[k];
      kaydetO(); atolyeCiz();
    });
  }

  // ================================================================ TAŞ DÜZENLEYİCİ
  const SIMGELER = ['🐉', '🦄', '🦅', '🐺', '🦁', '🐍', '🦂', '🐘', '🐎', '🐸', '👑', '⭐', '⚡', '🔥', '💎', '🗡️', '🏹', '🛡️', '🔮', '👻', '🤖', '🧙', '🥷', '🚀', '🌙', '☀️', '❄️', '🍄', '💣', '🎯'];
  const RENKLER = ['#c0392b', '#d35400', '#d4a017', '#27ae60', '#16a085', '#2980b9', '#8e44ad', '#c2185b', '#6d4c41', '#546e7a'];
  const R = 4; // ızgara yarıçapı: 9x9

  function tasEditor(t, sablon) {
    const yeni = !t;
    const T = t ? JSON.parse(JSON.stringify(t)) : Object.assign({
      id: yeniId(), ad: 'Yeni taş', simge: SIMGELER[Math.floor(Math.random() * 12)], renk: RENKLER[Math.floor(Math.random() * RENKLER.length)],
      terfi: false, isaretler: [],
    }, sablon || {});
    const A = { arac: 'zipla', mod: 'ikisi', ilk: false, top: false };
    const k = oModal(`
      <div class="teBas">
        <h2>${yeni ? 'Yeni taş' : 'Taşı düzenle'}</h2>
        <div class="teOnizle"></div>
      </div>
      <div class="teIki">
        <div class="teSol">
          <label class="alan">Adı<input id="teAd" maxlength="24" value="${esc(T.ad)}"></label>
          <div class="alan">Simgesi
            <div class="simgeler">${SIMGELER.map((s) => `<button data-simge="${s}">${s}</button>`).join('')}</div>
            <label class="kucukAlan">ya da kendin yaz (emoji ya da 1-2 harf) <input id="teSimge" maxlength="4" value="${esc(T.simge)}"></label>
          </div>
          <div class="alan">Halka rengi<div class="renkSec">${RENKLER.map((r) => `<button data-renk="${r}" style="background:${r}"></button>`).join('')}</div></div>
          <label class="kutu"><input type="checkbox" id="teTerfi" ${T.terfi ? 'checked' : ''}> Piyon son sıraya varınca bu taşa da terfi edebilsin</label>
          <div class="alan">Şablondan başla
            <div class="sablonlar">${Object.entries(SABLONLAR).map(([k2, s]) => `<button data-sablon="${k2}">${s.ad}</button>`).join('')}</div>
          </div>
        </div>
        <div class="teSag">
          <div class="araclar">
            <button data-arac="zipla" title="Tam o kareye zıplar, aradaki taşlar engel olmaz">⤴ Zıpla</button>
            <button data-arac="kay" title="O yönde kayar; arada taş varsa durur">➝ Kay</button>
            <button data-arac="sil" title="İşareti kaldır">✕ Sil</button>
          </div>
          <div class="modlar">
            <button data-mod="ikisi"><i class="m ikisi"></i>Gider ve alır</button>
            <button data-mod="gider"><i class="m gider"></i>Sadece gider</button>
            <button data-mod="alir"><i class="m alir"></i>Sadece alır</button>
          </div>
          <div class="ekler">
            <label class="kutu"><input type="checkbox" id="teIlk"> Sadece ilk hamlesinde</label>
            <label class="kutu" id="teTopL"><input type="checkbox" id="teTop"> Top gibi: arada tam 1 taş olmalı, onun üstünden atlar</label>
          </div>
          <p class="ipucuYazi ilkNot" id="teIlkNot" hidden>İlk hamle hareketleri sadece <b>gider</b>, taş alamaz. Taş başlangıç karesindeyken geçerlidir (kesik çizgili kareler).</p>
          <div class="izgara" id="teIzgara"></div>
          <p class="ipucuYazi" id="teIpucu"></p>
          <details class="uzman"><summary>Uzman: Betza kodu</summary>
            <p>Fairy-Stockfish taşları bu kodla anlar. Elle yazarsan ızgara devre dışı kalır (boş bırakırsan ızgara geçerli).</p>
            <input id="teBetza" placeholder="ör. NWW, mRcpR, fmWfcF">
            <code id="teKod"></code>
          </details>
        </div>
      </div>
      <div class="altButonlar"><button data-x="iptal">Vazgeç</button><button class="ana" data-x="kaydet">${yeni ? 'Taşı oluştur' : 'Kaydet'}</button></div>`, 'genis kilit');

    const izgara = $('#teIzgara', k);
    for (let y = R; y >= -R; y--) for (let x = -R; x <= R; x++) {
      const c = document.createElement('div');
      c.className = 'ic' + (((x + y) & 1) ? '' : ' k') + (x === 0 && y === 0 ? ' merkez' : '');
      c.dataset.x = x; c.dataset.y = y;
      izgara.appendChild(c);
    }
    if (T.betzaElle) $('#teBetza', k).value = T.betzaElle;

    function ciz() {
      $('.teOnizle', k).innerHTML = tasHTML.call(null, '__onizle', 'w') + tasHTML('__onizle', 'b');
      $$('[data-simge]', k).forEach((b) => b.classList.toggle('secili', b.dataset.simge === T.simge));
      $$('[data-renk]', k).forEach((b) => b.classList.toggle('secili', b.dataset.renk === T.renk));
      $$('[data-arac]', k).forEach((b) => b.classList.toggle('secili', b.dataset.arac === A.arac));
      $$('[data-mod]', k).forEach((b) => b.classList.toggle('secili', b.dataset.mod === A.mod));
      $('#teTopL', k).classList.toggle('pasif', A.arac !== 'kay');
      const elle = !!T.betzaElle;
      izgara.classList.toggle('pasif', elle);
      const h = erisim(T, R);
      for (const c of izgara.children) {
        const x = +c.dataset.x, y = +c.dataset.y;
        if (x === 0 && y === 0) { c.innerHTML = `<div class="icTas">${tasHTML('__onizle', 'w')}</div>`; continue; }
        const l = h.get(x + ',' + y) || [];
        let html = '';
        for (const { m, uc } of l) {
          const cl = `${m.tur} ${m.mod}${m.ilk ? ' ilk' : ''}${m.top ? ' top' : ''}`;
          if (m.tur === 'zipla') html += `<i class="iz ${cl}"></i>`;
          else html += `<i class="iz ${cl}">${uc && !m.menzil ? '<b>∞</b>' : ''}</i>`;
        }
        c.innerHTML = html;
        const yasak = A.arac === 'zipla' && (Math.abs(x) > 3 || Math.abs(y) > 3);
        c.classList.toggle('yasak', yasak);
      }
      $('#teKod', k).textContent = 'Kod: ' + (betza(T) || '(hareketsiz)');
      $('#teIlkNot', k).hidden = !A.ilk;
      $('#teIpucu', k).innerHTML = A.arac === 'zipla' ? 'Kareye tıkla: taş oraya <b>zıplar</b> (en fazla 3 kare uzağa). Tekrar tıklarsan kalkar.'
        : A.arac === 'kay' ? 'Bir yöndeki kareye tıkla: taş o yönde <b>o kareye kadar</b> kayar. En uçtaki kareye tıklarsan <b>sınırsız</b> (∞) kayar.'
          : 'İşaretli kareye tıklayınca o işaret silinir.';
    }

    function tikla(x, y) {
      if (T.betzaElle) return;
      const ms = T.isaretler;
      if (A.arac === 'zipla') {
        if (Math.abs(x) > 3 || Math.abs(y) > 3) return;
        const i = ms.findIndex((m) => m.tur === 'zipla' && m.dx === x && m.dy === y && m.ilk === A.ilk);
        if (i >= 0 && ms[i].mod === A.mod) ms.splice(i, 1);
        else if (i >= 0) ms[i].mod = A.mod;
        else ms.push(isaret('zipla', x, y, { mod: A.ilk ? 'gider' : A.mod, ilk: A.ilk }));
      } else if (A.arac === 'kay') {
        const g = gcd(Math.abs(x), Math.abs(y)), sx = x / g, sy = y / g;
        if (!atomVeYon(sx, sy)) { bildir('Bu yön çok uzun bir adım; daha yakın bir kare seç.'); return; }
        const uc = Math.abs(x + sx) > R || Math.abs(y + sy) > R;
        const menzil = uc ? 0 : g;
        const i = ms.findIndex((m) => m.tur === 'kay' && m.dx === sx && m.dy === sy && m.mod === A.mod && !!m.top === A.top && m.ilk === A.ilk);
        if (i >= 0 && ms[i].menzil === menzil) ms.splice(i, 1);
        else if (i >= 0) ms[i].menzil = menzil;
        else ms.push(isaret('kay', sx, sy, { mod: A.ilk ? 'gider' : A.mod, menzil, ilk: A.ilk, top: A.ilk ? false : A.top }));
      } else {
        // bu kareye ulaşan işaretlerden sonuncusunu sil
        const l = erisim(T, R).get(x + ',' + y) || [];
        if (l.length) { const m = l[l.length - 1].m; T.isaretler = ms.filter((v) => v !== m); }
      }
      ciz();
    }

    // önizleme için geçici taş kaydı
    const gecici = () => { O.taslar = O.taslar.filter((x) => x.id !== '__onizle'); O.taslar.push(Object.assign({}, T, { id: '__onizle' })); };
    const geciciSil = () => { O.taslar = O.taslar.filter((x) => x.id !== '__onizle'); };
    gecici();

    izgara.onclick = (e) => { const c = e.target.closest('.ic'); if (c) tikla(+c.dataset.x, +c.dataset.y); };
    $('#teAd', k).oninput = (e) => { T.ad = e.target.value; };
    $('#teSimge', k).oninput = (e) => { T.simge = e.target.value.trim() || '?'; gecici(); ciz(); };
    $$('[data-simge]', k).forEach((b) => { b.onclick = () => { T.simge = b.dataset.simge; $('#teSimge', k).value = T.simge; gecici(); ciz(); }; });
    $$('[data-renk]', k).forEach((b) => { b.onclick = () => { T.renk = b.dataset.renk; gecici(); ciz(); }; });
    $$('[data-arac]', k).forEach((b) => { b.onclick = () => { A.arac = b.dataset.arac; ciz(); }; });
    $$('[data-mod]', k).forEach((b) => { b.onclick = () => { A.mod = b.dataset.mod; if (A.mod !== 'gider' && A.ilk) { A.ilk = false; $('#teIlk', k).checked = false; } ciz(); }; });
    $$('[data-sablon]', k).forEach((b) => { b.onclick = () => { T.isaretler = SABLONLAR[b.dataset.sablon].isaretler(); T.betzaElle = null; $('#teBetza', k).value = ''; ciz(); }; });
    $('#teIlk', k).onchange = (e) => { A.ilk = e.target.checked; if (A.ilk) { A.mod = 'gider'; A.top = false; $('#teTop', k).checked = false; } ciz(); };
    $('#teTop', k).onchange = (e) => { A.top = e.target.checked; if (A.top && A.ilk) { A.ilk = false; $('#teIlk', k).checked = false; } ciz(); };
    $('#teTerfi', k).onchange = (e) => { T.terfi = e.target.checked; };
    $('#teBetza', k).oninput = (e) => { const v = e.target.value.replace(/[^a-zA-Z0-9]/g, ''); T.betzaElle = v || null; ciz(); };
    $('[data-x=iptal]', k).onclick = () => { geciciSil(); oModalKapat(); };
    $('[data-x=kaydet]', k).onclick = () => {
      geciciSil();
      T.ad = (T.ad || '').trim() || 'İsimsiz taş';
      const i = O.taslar.findIndex((x) => x.id === T.id);
      if (i >= 0) O.taslar[i] = T; else O.taslar.push(T);
      kaydetO(); oModalKapat();
      bildir(`“${T.ad}” kaydedildi`);
      if (ekranAd === 'oDizilim') dizilimCiz(); else atolyeCiz();
    };
    ciz();
  }

  // ================================================================ DİZİLİM DÜZENLEYİCİ
  const D = { dz: null, tahta: null, renk: 'w', sec: 'P', silgi: false, degisti: false };

  function dizilimAc(dz) {
    D.dz = dz ? JSON.parse(JSON.stringify(dz)) : { id: yeniId(), ad: 'Yeni dizilim', gen: 8, yuk: 8, taslar: standartDizilim(8, 8), sira: 'w', rok: true, ciftAdim: true };
    D.yeni = !dz; D.degisti = false;
    ekranGoster('oDizilim');
    dizilimCiz();
  }

  function dizilimCiz() {
    const E = $('#oDizilim'), dz = D.dz;
    if (!$('#dTahta', E)) {
      E.innerHTML = `
        <header class="oUst">
          <button class="geri" data-x="geri">◂ Atölye</button>
          <input id="dAd" class="adGir" maxlength="40">
          <div class="sag"><button data-x="kaydet">Kaydet</button><button class="ana" data-x="oyna">Kaydet ve oyna ▶</button></div>
        </header>
        <div class="dGovde">
          <div class="dSol" id="dAlan"><div id="dTahta"></div></div>
          <aside class="dPanel" id="dPanel"></aside>
        </div>`;
      D.tahta = new GTahta($('#dTahta', E), {
        alan: () => { const a = $('#dAlan'); return { w: a.clientWidth - 10, h: a.clientHeight - 10 }; },
        tut: (s) => !!dzTas(s) && !D.silgi,
        tik: (s) => koy(s),
        bas: (s) => { if (!dzTas(s) || D.silgi) { koy(s); return 'dur'; } return null; },
        birak: (a, b) => {
          const v = dzTas(a);
          dzKoy(a, null);
          if (b >= 0) dzKoy(b, v);          // tahta dışına sürüklersen silinir
          dizilimTahta(); return true;
        },
        sagTik: (s) => { if (s >= 0) { dzKoy(s, null); dizilimTahta(); } },
      });
      $('#dAd', E).oninput = (e) => { D.dz.ad = e.target.value; D.degisti = true; };
      E.querySelector('header').onclick = (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.x === 'geri') {
          if (D.degisti) onay('Kaydetmeden çıkılsın mı?', 'Yaptığın değişiklikler kaybolacak.', 'Çık', () => { atolyeCiz(); ekranGoster('oAtolye'); });
          else { atolyeCiz(); ekranGoster('oAtolye'); }
        } else if (b.dataset.x === 'kaydet') dizilimKaydet(false);
        else if (b.dataset.x === 'oyna') dizilimKaydet(true);
      };
    }
    $('#dAd', E).value = dz.ad;
    const palet = ['K', 'Q', 'R', 'B', 'N', 'P', ...O.taslar.map((t) => t.id)];
    if (!palet.includes(D.sec)) D.sec = 'P';
    const rokOlur = dz.gen === 8;
    $('#dPanel', E).innerHTML = `
      <div class="pBolum"><h3>Tahta boyutu</h3>
        <div class="boyutlar">
          <div>Genişlik<span class="adim"><button data-b="gen,-1">−</button><b>${dz.gen}</b><button data-b="gen,1">+</button></span></div>
          <div>Yükseklik<span class="adim"><button data-b="yuk,-1">−</button><b>${dz.yuk}</b><button data-b="yuk,1">+</button></span></div>
        </div>
      </div>
      <div class="pBolum"><h3>Taş koy</h3>
        <div class="renkSecim"><button data-r="w" class="${D.renk === 'w' ? 'secili' : ''}">Beyaz</button><button data-r="b" class="${D.renk === 'b' ? 'secili' : ''}">Siyah</button></div>
        <div class="palet">${palet.map((p) => `<button data-p="${p}" class="${!D.silgi && D.sec === p ? 'secili' : ''}" title="${esc(tasAdi(p))}">${tasHTML(p, D.renk)}</button>`).join('')}
          <button data-x="silgi" class="silgi ${D.silgi ? 'secili' : ''}" title="Silgi (ya da sağ tık)">✕</button>
          <button data-x="yeniTas" class="yeniTasB" title="Yeni taş tasarla">＋</button>
        </div>
        <p class="ipucuYazi">Boş kareye tıkla: seçili taşı koyar. Taşı sürükle: taşır (tahtanın dışına bırakırsan siler). Sağ tık: siler.</p>
      </div>
      <div class="pBolum"><h3>Hızlı</h3>
        <div class="hizli"><button data-x="std">Standart diziliş</button><button data-x="temizle">Temizle</button><button data-x="yansit" title="Beyaz taşları siyah tarafa ayna gibi kopyalar">Beyazı siyaha yansıt</button></div>
      </div>
      <div class="pBolum"><h3>Kurallar</h3>
        <div class="renkSecim kucuk">İlk hamle: <button data-sira="w" class="${dz.sira === 'w' ? 'secili' : ''}">Beyaz</button><button data-sira="b" class="${dz.sira === 'b' ? 'secili' : ''}">Siyah</button></div>
        <label class="kutu ${rokOlur ? '' : 'pasif'}"><input type="checkbox" data-k="rok" ${dz.rok && rokOlur ? 'checked' : ''} ${rokOlur ? '' : 'disabled'}> Rok yapılabilsin ${rokOlur ? '(şah ve kaleler yerindeyse)' : '(sadece 8 sütunlu tahtada)'}</label>
        <label class="kutu"><input type="checkbox" data-k="ciftAdim" ${dz.ciftAdim !== false ? 'checked' : ''}> Piyonlar ilk hamlede 2 kare gidebilsin</label>
      </div>
      <div class="pBolum" id="dDurum"></div>`;
    $('#dPanel', E).onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.b) { const [a, d] = b.dataset.b.split(','); boyutDegis(a, +d); return; }
      if (b.dataset.r) { D.renk = b.dataset.r; dizilimCiz(); return; }
      if (b.dataset.p) { D.sec = b.dataset.p; D.silgi = false; dizilimCiz(); return; }
      if (b.dataset.sira) { dz.sira = b.dataset.sira; D.degisti = true; dizilimCiz(); return; }
      const x = b.dataset.x;
      if (x === 'silgi') { D.silgi = !D.silgi; dizilimCiz(); }
      else if (x === 'yeniTas') tasEditor(null);
      else if (x === 'std') { dz.taslar = standartDizilim(dz.gen, dz.yuk); D.degisti = true; dizilimTahta(); }
      else if (x === 'temizle') { dz.taslar = {}; D.degisti = true; dizilimTahta(); }
      else if (x === 'yansit') {
        const yeniT = {};
        for (const [k2, v] of Object.entries(dz.taslar)) if (v.r === 'w') yeniT[k2] = v;
        for (const [k2, v] of Object.entries(yeniT)) { const [f, r] = k2.split(',').map(Number); yeniT[f + ',' + (dz.yuk - 1 - r)] = { r: 'b', k: v.k }; }
        dz.taslar = yeniT; D.degisti = true; dizilimTahta();
      }
    };
    $$('[data-k]', $('#dPanel', E)).forEach((c) => { c.onchange = () => { dz[c.dataset.k] = c.checked; D.degisti = true; dizilimTahta(); }; });
    dizilimTahta();
  }

  const dzTas = (s) => { const W = D.dz.gen; return D.dz.taslar[(s % W) + ',' + Math.floor(s / W)] || null; };
  const dzKoy = (s, v) => { const W = D.dz.gen, k = (s % W) + ',' + Math.floor(s / W); if (v) D.dz.taslar[k] = v; else delete D.dz.taslar[k]; D.degisti = true; };
  function koy(s) {
    if (s < 0) return;
    const v = dzTas(s);
    if (D.silgi) { dzKoy(s, null); }
    else if (v && v.k === D.sec && v.r === D.renk) dzKoy(s, null);   // aynı taşa tıklamak kaldırır
    else {
      if (D.sec === 'K') { // tek şah: eskisini kaldır
        for (const [k2, x] of Object.entries(D.dz.taslar)) if (x.k === 'K' && x.r === D.renk) delete D.dz.taslar[k2];
      }
      dzKoy(s, { r: D.renk, k: D.sec });
    }
    dizilimTahta();
  }

  function boyutDegis(a, d) {
    const dz = D.dz, eski = dz[a], yeni = Math.max(4, Math.min(a === 'gen' ? 12 : 10, eski + d));
    if (yeni === eski) return;
    const t = {};
    for (const [k, v] of Object.entries(dz.taslar)) {
      let [f, r] = k.split(',').map(Number);
      if (a === 'yuk' && r >= eski / 2) r += yeni - eski;  // üst yarı (siyah) üst kenarla birlikte kayar
      if (f < (a === 'gen' ? yeni : dz.gen) && r >= 0 && r < (a === 'yuk' ? yeni : dz.yuk)) t[f + ',' + r] = v;
    }
    dz[a] = yeni; dz.taslar = t; D.degisti = true;
    if (dz.gen !== 8) dz.rok = false;
    dizilimCiz();
  }

  let dogrulaNo = 0;
  function dizilimTahta() {
    const dz = D.dz, W = dz.gen, H = dz.yuk;
    D.tahta.yon = 'w';
    D.tahta.boyut(W, H);
    D.tahta.olcekle();
    const arr = new Array(W * H).fill(null);
    for (const [k, v] of Object.entries(dz.taslar)) { const [f, r] = k.split(',').map(Number); if (f < W && r < H) arr[r * W + f] = v; }
    D.tahta.ciz(arr, {});
    // doğrulama
    const el = $('#dDurum');
    const h = dizilimHatasi(dz);
    if (h) { el.innerHTML = `<div class="durumK hata">⚠ ${h}</div>`; return; }
    const v = varyantYap(dz);
    if (v.hata) { el.innerHTML = `<div class="durumK hata">⚠ ${v.hata}</div>`; return; }
    if (!masaustu) { el.innerHTML = '<div class="durumK iyi">✓ Oynamaya hazır</div>'; return; }
    el.innerHTML = '<div class="durumK">Kontrol ediliyor…</div>';
    const no = ++dogrulaNo;
    motorIste({ op: 'ozel_dogrula', varyant: { ad: v.ad, ini: v.ini }, fen: v.fen }, (c) => {
      if (no !== dogrulaNo) return;
      D.son = c;
      if (c.hata) el.innerHTML = `<div class="durumK hata">⚠ Motor bu dizilimi okuyamadı.</div>`;
      else if (c.rakipSah) el.innerHTML = `<div class="durumK hata">⚠ İlk hamleyi yapmayacak tarafın şahı tehdit altında; böyle başlanamaz.</div>`;
      else if (!c.yasal.length) el.innerHTML = `<div class="durumK hata">⚠ İlk hamleyi yapacak tarafın hiç yasal hamlesi yok.</div>`;
      else el.innerHTML = `<div class="durumK iyi">✓ Oynamaya hazır · ${dz.sira === 'w' ? 'Beyaz' : 'Siyah'}ın ${c.yasal.length} yasal ilk hamlesi var${c.sah ? ' (şahta başlıyor!)' : ''}</div>`;
    });
  }

  function dizilimKaydet(oyna) {
    const dz = D.dz;
    dz.ad = (dz.ad || '').trim() || 'İsimsiz dizilim';
    const h = dizilimHatasi(dz);
    if (oyna && h) { bildir(h); return; }
    if (oyna && (!D.son || D.son.rakipSah || !D.son.yasal || !D.son.yasal.length) && masaustu) { bildir('Bu dizilimle oyun başlamaz; sağdaki uyarıya bak.'); return; }
    dz.zaman = Date.now();
    const i = O.dizilimler.findIndex((x) => x.id === dz.id);
    if (i >= 0) O.dizilimler[i] = JSON.parse(JSON.stringify(dz)); else O.dizilimler.push(JSON.parse(JSON.stringify(dz)));
    D.degisti = false;
    kaydetO();
    bildir(`“${dz.ad}” kaydedildi`);
    if (oyna) oyunBaslatPenceresi(O.dizilimler.find((x) => x.id === dz.id));
  }

  // ================================================================ ÖZEL OYUN
  const SEV = [
    { ad: 'Tıfıl', elo: 500, rastgele: 0.35, ms: 100, renk: '#c98b4e' },
    { ad: 'Çaylak', elo: 800, rastgele: 0.1, ms: 150, renk: '#b8873a' },
    { ad: 'Meraklı', elo: 1100, ms: 250, renk: '#6f9a45' },
    { ad: 'Kulüpçü', elo: 1400, ms: 350, renk: '#4f8a6a' },
    { ad: 'Turnuvacı', elo: 1700, ms: 500, renk: '#3f7f9a' },
    { ad: 'Usta', elo: 2000, ms: 700, renk: '#6a52a8' },
    { ad: 'Büyük Usta', elo: 2400, ms: 1000, renk: '#a8445e' },
    { ad: 'Fairy-Stockfish', ms: 2000, renk: '#b83a32' },
  ];
  const G = { tahta: null, durum: null, secili: -1, ipucu: null, botNo: 0, kuralNo: 0, cevir: false, bekle: false };

  // motor istekleri: cevap gelince geri çağır
  const bekleyen = {};
  let istekNo = 1e6;
  function motorIste(m, f) { const id = ++istekNo; bekleyen[id] = f; m.id = id; gonder(m); return id; }
  const eskiCevap = window.SAT && window.SAT.motorCevap;
  function motorCevap(c) {
    const f = bekleyen[c.id];
    if (f) { delete bekleyen[c.id]; f(c); return; }
    if (eskiCevap) eskiCevap(c);
  }

  function oyunBaslatPenceresi(dz) {
    if (!dz) return;
    const h = dizilimHatasi(dz);
    if (h) { bildir(h); return; }
    let sev = (O.oyun && O.oyun.seviye) || 3, rs = (O.oyun && O.oyun.renkSecim) || 'w';
    const st = (i) => { const s = (O.istatistik[dz.id] || {})[i]; return s ? `${s.g}G ${s.b}B ${s.m}M` : ''; };
    const k = oModal(`<h2>${esc(dz.ad)}</h2><p class="aciklama">${dz.gen}×${dz.yuk} tahta · Rakip: Fairy-Stockfish</p>
      <div class="ongoster">${miniHTML(dz)}</div>
      <div class="bolumBaslik">Rakip seviyesi</div>
      <div class="oSeviyeler">${SEV.map((L, i) => `<button data-sev="${i + 1}"><span class="sno" style="background:${L.renk}">${i + 1}</span><b>${L.ad}</b><small>${L.elo ? '≈ ' + L.elo : 'tam güç'}</small><small class="skor">${st(i + 1)}</small></button>`).join('')}</div>
      <div class="bolumBaslik">Senin rengin</div>
      <div class="renkler"><button data-r="w"><img src="tas/wK.svg">Beyaz</button><button data-r="r"><span class="ikiRenk"><img src="tas/wK.svg"><img src="tas/bK.svg"></span>Rastgele</button><button data-r="b"><img src="tas/bK.svg">Siyah</button></div>
      <div class="altButonlar"><button data-x="v">Vazgeç</button><button class="ana" data-x="b">Başla</button></div>`, 'orta');
    const isaretle = () => {
      $$('[data-sev]', k).forEach((b) => b.classList.toggle('secili', +b.dataset.sev === sev));
      $$('[data-r]', k).forEach((b) => b.classList.toggle('secili', b.dataset.r === rs));
    };
    $$('[data-sev]', k).forEach((b) => { b.onclick = () => { sev = +b.dataset.sev; isaretle(); }; });
    $$('[data-r]', k).forEach((b) => { b.onclick = () => { rs = b.dataset.r; isaretle(); }; });
    $('[data-x=v]', k).onclick = oModalKapat;
    $('[data-x=b]', k).onclick = () => { oModalKapat(); oyunBaslat(dz, sev, rs); };
    isaretle();
  }

  function oyunBaslat(dz, seviye, renkSecim) {
    const v = varyantYap(dz);
    if (v.hata) { bildir(v.hata); return; }
    O.oyun = {
      dizilim: JSON.parse(JSON.stringify(dz)), taslar: JSON.parse(JSON.stringify(O.taslar.filter((t) => v.harf[t.id]))),
      varyant: { ad: v.ad, ini: v.ini }, kimden: v.kimden, gen: v.gen, yuk: v.yuk, ilkFen: v.fen,
      seviye, renkSecim, oyuncu: renkSecim === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : renkSecim,
      hamleler: [], kayit: [], fenler: [v.fen], bitti: null, sayildi: false,
    };
    O.sonDizilim = dz.id;
    G.durum = null; G.secili = -1; G.ipucu = null; G.cevir = false; G.botNo++;
    gonder({ op: 'ozel_yeni', id: ++istekNo, varyant: O.oyun.varyant });
    kaydetO();
    oyunCiz();
    ekranGoster('oOyun');
    kuralIste();
  }

  // oyundaki taşlar, kaydedildiği andaki halleriyle (sonradan düzenlense de oyun bozulmasın)
  function oyunTaslariniKullan(f) {
    const asil = O.taslar;
    O.taslar = O.oyun ? O.oyun.taslar.concat(asil.filter((t) => !O.oyun.taslar.some((x) => x.id === t.id))) : asil;
    try { return f(); } finally { O.taslar = asil; }
  }

  function kuralIste(anim) {
    const oy = O.oyun;
    if (!oy) return;
    const no = ++G.kuralNo, n = oy.hamleler.length;
    G.bekle = true;
    if (!masaustu) return;
    motorIste({ op: 'ozel_kural', varyant: oy.varyant, fen: oy.ilkFen, hamleler: oy.hamleler }, (c) => {
      if (no !== G.kuralNo || O.oyun !== oy || oy.hamleler.length !== n) return;
      G.bekle = false;
      if (c.hata || !c.fen) { bildir('Motor hatası: ' + (c.hata || 'konum okunamadı')); return; }
      G.durum = c;
      oy.fenler[n] = c.fen;
      // son hamleye şah işareti
      const son = oy.kayit[n - 1];
      if (son && c.sah && !/[+#]$/.test(son.san)) son.san += c.yasal.length ? '+' : '#';
      if (!oy.bitti) {
        const d = bitisKontrol(c);
        if (d) oyunBitir(d);
      }
      oyunCiz(anim);
      kaydetO();
      if (!oy.bitti && sira() !== oy.oyuncu) botOyna();
      if (oy.bitti && anim) setTimeout(sonucPenceresi, 650);
    });
  }

  const sira = () => { const f = G.durum ? G.durum.fen : O.oyun.fenler[O.oyun.hamleler.length] || O.oyun.ilkFen; return f.split(' ')[1]; };

  function bitisKontrol(c) {
    const oy = O.oyun, s = c.fen.split(' ')[1];
    if (!c.yasal.length) return c.sah ? { sonuc: s === 'w' ? '0-1' : '1-0', neden: 'mat' } : { sonuc: '1/2-1/2', neden: 'pat' };
    const yarim = +(c.fen.split(' ')[4] || 0);
    if (yarim >= 100) return { sonuc: '1/2-1/2', neden: 'elli' };
    const anahtar = (f) => f.split(' ').slice(0, 3).join(' ');
    const a = anahtar(c.fen);
    if (oy.fenler.filter((f) => f && anahtar(f) === a).length >= 3) return { sonuc: '1/2-1/2', neden: 'tekrar' };
    const tahta = fenCoz(c.fen, oy.gen, oy.yuk, oy.kimden).filter(Boolean);
    if (tahta.every((p) => p.k === 'K')) return { sonuc: '1/2-1/2', neden: 'yetersiz' };
    return null;
  }

  function oyunBitir(d) {
    const oy = O.oyun;
    oy.bitti = d; G.botNo++;
    if (!oy.sayildi) {
      oy.sayildi = true;
      const id = oy.dizilim.id, ist = O.istatistik[id] || (O.istatistik[id] = {});
      const s = ist[oy.seviye] || (ist[oy.seviye] = { g: 0, b: 0, m: 0 });
      const k = kazanan();
      if (k === null) s.b++; else if (k === oy.oyuncu) s.g++; else s.m++;
    }
  }
  const kazanan = () => { const b = O.oyun.bitti; return !b || b.sonuc === '1/2-1/2' ? null : b.sonuc === '1-0' ? 'w' : 'b'; };

  function sanYap(oy, tahta, m, uci) {
    const W = oy.gen, p = tahta[m.from];
    if (!p) return uci;
    const hedef = tahta[m.to], k = p.k;
    // rok
    if (k === 'K' && Math.abs((m.from % W) - (m.to % W)) === 2 && Math.floor(m.from / W) === Math.floor(m.to / W)) return (m.to % W) > (m.from % W) ? 'O-O' : 'O-O-O';
    const alma = !!hedef || (k === 'P' && (m.from % W) !== (m.to % W));
    let s = '';
    if (k === 'P') s = (alma ? FILES[m.from % W] + 'x' : '') + kareAd(m.to, W);
    else {
      s = `{${k}}`;
      const digerleri = (G.durum ? G.durum.yasal : []).map((u) => uciCoz(u, W)).filter((o) => o && o.to === m.to && o.from !== m.from && tahta[o.from] && tahta[o.from].k === k && tahta[o.from].r === p.r);
      if (digerleri.length) {
        const sutun = digerleri.some((o) => o.from % W === m.from % W), satir = digerleri.some((o) => Math.floor(o.from / W) === Math.floor(m.from / W));
        s += !sutun ? FILES[m.from % W] : !satir ? String(Math.floor(m.from / W) + 1) : kareAd(m.from, W);
      }
      s += (alma ? 'x' : '') + kareAd(m.to, W);
    }
    if (m.promo) { const c = m.promo.toLowerCase(); s += '={' + ('pnbrqk'.includes(c) ? c.toUpperCase() : (oy.kimden[c] || '?')) + '}'; }
    return s;
  }

  function hamleYap(uci, kaynak) {
    const oy = O.oyun;
    if (!oy || oy.bitti || !G.durum || !G.durum.yasal.includes(uci)) return false;
    const m = uciCoz(uci, oy.gen);
    const tahta = fenCoz(G.durum.fen, oy.gen, oy.yuk, oy.kimden);
    const renk = sira();
    const san = sanYap(oy, tahta, m, uci);
    const alinan = tahta[m.to] || (tahta[m.from] && tahta[m.from].k === 'P' && (m.from % oy.gen) !== (m.to % oy.gen));
    oy.hamleler.push(uci);
    oy.kayit.push({ uci, san, renk, from: m.from, to: m.to });
    oy.fenler.length = oy.hamleler.length;
    G.durum = null; G.secili = -1; G.ipucu = null;
    if (window.SAT && window.SAT.ses) window.SAT.ses(alinan ? 'alma' : 'hamle');
    const anim = { from: m.from, to: m.to, surukle: kaynak === 'surukle' };
    if (san.startsWith('O-O')) {
      const r = Math.floor(m.from / oy.gen) * oy.gen;
      if (san === 'O-O') { anim.rokFrom = r + oy.gen - 1; anim.rokTo = m.to - 1; } else { anim.rokFrom = r; anim.rokTo = m.to + 1; }
    }
    // FEN bekleyene kadar taşı yeni yerine elle koy (akıcı görünsün)
    tahta[m.to] = tahta[m.from]; tahta[m.from] = null;
    G.gecici = { tahta, anim };
    oyunCiz(anim);
    G.gecici = null;
    kuralIste(anim);
    return true;
  }

  function botOyna() {
    const oy = O.oyun, L = SEV[oy.seviye - 1];
    const no = ++G.botNo, n = oy.hamleler.length, t0 = Date.now();
    const bekle = oy.seviye <= 3 ? 450 + Math.random() * 600 : 300;
    const oyna = (uci) => setTimeout(() => {
      if (no !== G.botNo || O.oyun !== oy || oy.hamleler.length !== n || oy.bitti || !G.durum) return;
      if (!uci || !G.durum.yasal.includes(uci)) uci = G.durum.yasal[Math.floor(Math.random() * G.durum.yasal.length)];
      hamleYap(uci, 'bot');
    }, Math.max(0, bekle - (Date.now() - t0)));
    oyunCiz();
    if (L.rastgele && Math.random() < L.rastgele) { oyna(null); return; }
    motorIste({ op: 'ozel_hamle', varyant: oy.varyant, fen: oy.ilkFen, hamleler: oy.hamleler, elo: L.elo, skill: 20, ms: L.ms },
      (c) => { if (no === G.botNo) oyna(c.en_iyi); });
  }

  function oyunDevam() {
    if (!O.oyun) return;
    G.durum = null;
    kuralIste();
  }

  function ipucu() {
    const oy = O.oyun;
    if (!oy || oy.bitti || !G.durum || sira() !== oy.oyuncu) return;
    const n = oy.hamleler.length;
    $('#gDurum').innerHTML = 'En iyi hamle aranıyor… <span class="dusunuyor"><i></i><i></i><i></i></span>';
    motorIste({ op: 'ozel_analiz', varyant: oy.varyant, fen: oy.ilkFen, hamleler: oy.hamleler, ms: 1000 }, (c) => {
      if (O.oyun !== oy || oy.hamleler.length !== n || !c.en_iyi) return;
      const m = uciCoz(c.en_iyi, oy.gen);
      G.ipucu = [m.from, m.to];
      oyunCiz();
      $('#gDurum').innerHTML = 'İpucu: <b>' + sanHTML(sanYap(oy, fenCoz(G.durum.fen, oy.gen, oy.yuk, oy.kimden), m, c.en_iyi), oy.oyuncu) + '</b>';
    });
  }

  function geriAl() {
    const oy = O.oyun;
    if (!oy || !oy.kayit.some((k) => k.renk === oy.oyuncu)) return;
    G.botNo++;
    let k;
    do { k = oy.kayit.pop(); oy.hamleler.pop(); } while (k && k.renk !== oy.oyuncu);
    oy.fenler.length = oy.hamleler.length + 1;
    oy.bitti = null; G.durum = null; G.secili = -1; G.ipucu = null;
    oModalKapat();
    oyunCiz();
    kuralIste();
  }

  function teslim() {
    const oy = O.oyun;
    if (!oy || oy.bitti || !oy.hamleler.length) return;
    onay('Teslim olmak istiyor musun?', 'Bu oyun kayıp sayılır.', 'Teslim ol', () => {
      oyunBitir({ sonuc: oy.oyuncu === 'w' ? '0-1' : '1-0', neden: 'teslim' });
      kaydetO(); oyunCiz(); sonucPenceresi();
    });
  }

  const sanHTML = (san, renk) => esc(san).replace(/\{([^}]+)\}/g, (_, k) => `<span class="sanTas">${tasHTML(k, renk)}</span>`);

  function oyunCiz(anim) {
    const E = $('#oOyun'), oy = O.oyun;
    if (!oy) return;
    if (!$('#gTahta', E)) {
      E.innerHTML = `
        <div class="gDuzen">
          <main class="gSol" id="gSol">
            <div class="oyuncu" id="gUst"></div>
            <div id="gAlan"><div id="gTahta"></div></div>
            <div class="oyuncu" id="gAlt"></div>
          </main>
          <aside id="gPanel">
            <header><button class="geri" data-x="atolye">◂ Atölye</button><h1 id="gBaslik"></h1></header>
            <div id="gDurum"></div>
            <div id="gListe"></div>
            <div class="gButonlar">
              <button data-x="geri"><b>↶</b>Geri al</button><button data-x="ipucu"><b>💡</b>İpucu</button>
              <button data-x="cevir"><b>⇅</b>Çevir</button><button data-x="teslim"><b>⚑</b>Teslim ol</button>
              <button data-x="rovans" class="ana"><b>↻</b>Yeni oyun (aynı dizilim)</button>
            </div>
            <div class="gTaslar" id="gTaslar"></div>
            <footer>Rakip: <b>Fairy-Stockfish</b> · özel taşları da hesaplayabilen açık kaynak motor</footer>
          </aside>
        </div>`;
      G.tahta = new GTahta($('#gTahta', E), {
        alan: () => { const a = $('#gAlan'); return { w: a.clientWidth, h: a.clientHeight }; },
        tut: (s) => oynayabilir() && benim(s),
        bas: (s) => {
          if (!oynayabilir()) return 'dur';
          if (G.secili >= 0 && G.secili !== s && !benim(s)) { if (!dene(G.secili, s, 'tik')) { G.secili = -1; oyunCiz(); } return 'dur'; }
          if (!benim(s)) { if (G.secili >= 0) { G.secili = -1; oyunCiz(); } return 'dur'; }
          G.onceki = G.secili; G.secili = s; oyunCiz(); return null;
        },
        tik: (s) => { if (G.onceki === s) { G.secili = -1; oyunCiz(); } },
        birak: (a, b) => (b >= 0 && b !== a ? dene(a, b, 'surukle') : false),
        sagTik: () => { G.secili = -1; oyunCiz(); },
      });
      E.addEventListener('click', (e) => {
        const b = e.target.closest('#gPanel button');
        if (!b) return;
        const x = b.dataset.x;
        if (x === 'atolye') { atolyeCiz(); ekranGoster('oAtolye'); }
        else if (x === 'geri') geriAl();
        else if (x === 'ipucu') ipucu();
        else if (x === 'cevir') { G.cevir = !G.cevir; oyunCiz(); }
        else if (x === 'teslim') teslim();
        else if (x === 'rovans' && O.oyun) {
          const su = O.oyun;   // o anki oyun (ilk açılıştaki değil)
          oyunBaslatPenceresi(O.dizilimler.find((d) => d.id === su.dizilim.id) || su.dizilim);
        }
      });
    }
    oyunTaslariniKullan(() => oyunCizIc(anim));
  }

  function oyunCizIc(anim) {
    const oy = O.oyun, W = oy.gen, H = oy.yuk, L = SEV[oy.seviye - 1];
    const tahta = G.gecici ? G.gecici.tahta : fenCoz(G.durum ? G.durum.fen : (oy.fenler[oy.hamleler.length] || oy.ilkFen), W, H, oy.kimden);
    G.tahta.yon = (oy.oyuncu === 'w') !== G.cevir ? 'w' : 'b';
    G.tahta.boyut(W, H);
    G.tahta.olcekle();
    const son = oy.kayit[oy.kayit.length - 1];
    const hedef = new Set();
    if (G.secili >= 0 && G.durum) for (const u of G.durum.yasal) { const m = uciCoz(u, W); if (m && m.from === G.secili) hedef.add(m.to); }
    let sah = -1;
    if (G.durum && G.durum.sah) { const s = sira(); sah = tahta.findIndex((p) => p && p.k === 'K' && p.r === s); }
    G.tahta.ciz(tahta, { son: son ? [son.from, son.to] : null, secili: G.secili, hedef, sah, ipucu: G.ipucu }, anim);

    // oyuncu kartları
    const s = G.durum ? sira() : null;
    const botRenk = oy.oyuncu === 'w' ? 'b' : 'w';
    const kart = (renk) => {
      const benimK = renk === oy.oyuncu, aktif = !oy.bitti && s === renk;
      const dus = !benimK && aktif;
      return `<div class="avatar" style="background:${benimK ? '#5d574d' : L.renk}">${benimK ? `<img src="tas/${renk}K.svg">` : `<span class="sevNo">${oy.seviye}</span>`}</div>
        <div class="bilgi"><span class="ad">${benimK ? 'Sen' : L.ad}</span><span class="alt">${benimK ? (renk === 'w' ? 'Beyaz' : 'Siyah') : `Seviye ${oy.seviye} · ${L.elo ? '≈ ' + L.elo : 'tam güç'}`}</span></div>
        <div class="bosluk"></div><span class="sira">${benimK ? 'Sıra sende' : (dus ? 'Düşünüyor <span class="dusunuyor"><i></i><i></i><i></i></span>' : 'Sırası')}</span>`;
    };
    const alt = G.tahta.yon, ust = alt === 'w' ? 'b' : 'w';
    $('#gAlt').className = 'oyuncu' + (!oy.bitti && s === alt ? ' aktif' : ''); $('#gAlt').innerHTML = kart(alt);
    $('#gUst').className = 'oyuncu' + (!oy.bitti && s === ust ? ' aktif' : ''); $('#gUst').innerHTML = kart(ust);
    void botRenk;

    $('#gBaslik').textContent = oy.dizilim.ad;
    let d;
    if (oy.bitti) { const m = sonucMetni(); d = `<b>${m.baslik}</b> — ${m.alt}`; }
    else if (!G.durum) d = 'Hazırlanıyor…';
    else if (s === oy.oyuncu) d = G.durum.sah ? '<b>Şah!</b> Şahını kurtar.' : '<b>Sıra sende.</b>';
    else d = `${L.ad} düşünüyor…`;
    if (!G.ipucu || oy.bitti) $('#gDurum').innerHTML = d;

    // hamle listesi
    let h = '';
    const k = oy.kayit, siyahBasladi = oy.ilkFen.split(' ')[1] === 'b';
    let i = 0, no = 1;
    if (!k.length) h = `<div class="bos">${oy.oyuncu === s ? 'İlk hamle senin.' : 'Bot ilk hamlesini düşünüyor…'}</div>`;
    if (siyahBasladi && k.length) { h += `<div class="satir"><span class="no">1.</span><span class="h">…</span><span class="h">${sanHTML(k[0].san, k[0].renk)}</span></div>`; i = 1; no = 2; }
    for (; i < k.length; i += 2, no++) {
      h += `<div class="satir"><span class="no">${no}.</span><span class="h">${sanHTML(k[i].san, k[i].renk)}</span>${k[i + 1] ? `<span class="h">${sanHTML(k[i + 1].san, k[i + 1].renk)}</span>` : '<span></span>'}</div>`;
    }
    if (oy.bitti) h += `<div class="sonuc">${oy.bitti.sonuc.replace('1/2-1/2', '½-½')}</div>`;
    const Lst = $('#gListe');
    if (Lst._h !== h) { Lst.innerHTML = h; Lst._h = h; Lst.scrollTop = Lst.scrollHeight; }

    // bu oyundaki özel taşlar (hatırlatma)
    $('#gTaslar').innerHTML = oy.taslar.length ? '<h3>Bu oyundaki özel taşlar</h3>' + oy.taslar.map((t) => `<div class="gts" data-t="${t.id}">${tasHTML(t.id, 'w')}<span><b>${esc(t.ad)}</b><small>${esc(ozet(t))}</small></span></div>`).join('') : '';
    $$('.gts', $('#gTaslar')).forEach((x) => { x.onclick = () => hareketGoster(x.dataset.t); });

    const by = (x) => $(`#gPanel [data-x=${x}]`);
    by('geri').disabled = !oy.kayit.some((z) => z.renk === oy.oyuncu);
    by('ipucu').disabled = !!oy.bitti || !G.durum || s !== oy.oyuncu;
    by('teslim').disabled = !!oy.bitti || !oy.hamleler.length;
  }

  // oyun sırasında bir özel taşın nasıl gittiğini göster
  function hareketGoster(id) {
    const t = O.oyun.taslar.find((x) => x.id === id);
    if (!t) return;
    const k = oModal(`<h2>${tasHTML(id, 'w')} ${esc(t.ad)}</h2><p class="aciklama">${esc(ozet(t))} · beyaz açısından (yukarı = ileri)</p><div class="izgara salt" id="hgIzgara"></div>
      <div class="lejant"><span><i class="m ikisi"></i>Gider ve alır</span><span><i class="m gider"></i>Sadece gider</span><span><i class="m alir"></i>Sadece alır</span><span>∞ sınırsız kayar</span></div>
      <div class="altButonlar"><button class="ana" data-x="t">Tamam</button></div>`, 'orta');
    oyunTaslariniKullan(() => {
      const iz = $('#hgIzgara', k), h = erisim(t, R);
      for (let y = R; y >= -R; y--) for (let x = -R; x <= R; x++) {
        const c = document.createElement('div');
        c.className = 'ic' + (((x + y) & 1) ? '' : ' k');
        if (x === 0 && y === 0) c.innerHTML = `<div class="icTas">${tasHTML(id, 'w')}</div>`;
        else c.innerHTML = (h.get(x + ',' + y) || []).map(({ m, uc }) => `<i class="iz ${m.tur} ${m.mod}${m.ilk ? ' ilk' : ''}${m.top ? ' top' : ''}">${m.tur === 'kay' && uc && !m.menzil ? '<b>∞</b>' : ''}</i>`).join('');
        iz.appendChild(c);
      }
    });
    $('[data-x=t]', k).onclick = oModalKapat;
  }

  const oynayabilir = () => { const oy = O.oyun; return oy && !oy.bitti && G.durum && !G.bekle && sira() === oy.oyuncu && $('#oModal').hidden; };
  const benim = (s) => { const oy = O.oyun; if (!G.durum) return false; const p = fenCoz(G.durum.fen, oy.gen, oy.yuk, oy.kimden)[s]; return p && p.r === oy.oyuncu; };

  function dene(from, to, kaynak) {
    const oy = O.oyun, W = oy.gen;
    const ms = G.durum.yasal.filter((u) => { const m = uciCoz(u, W); return m && m.from === from && m.to === to; });
    if (!ms.length) return false;
    if (ms.length === 1) return hamleYap(ms[0], kaynak);
    // terfi seçimi
    const k = oModal(`<h2>Terfi</h2><p class="aciklama">Piyonun neye dönüşsün?</p><div class="terfiSec">${ms.map((u) => {
      const c = uciCoz(u, W).promo.toLowerCase(), kod = 'pnbrqk'.includes(c) ? c.toUpperCase() : oy.kimden[c];
      return `<button data-u="${u}">${oyunTaslariniKullan(() => tasHTML(kod, oy.oyuncu))}<span>${esc(oyunTaslariniKullan(() => tasAdi(kod)))}</span></button>`;
    }).join('')}</div>`, 'orta');
    $$('[data-u]', k).forEach((b) => { b.onclick = () => { oModalKapat(); hamleYap(b.dataset.u, 'tik'); }; });
    return true;
  }

  function sonucMetni() {
    const oy = O.oyun, k = kazanan(), d = oy.bitti, L = SEV[oy.seviye - 1];
    if (k === null) return { tur: 'berabere', rozet: '½', baslik: 'Berabere', alt: { pat: 'Pat: hamle yapacak yer kalmadı.', yetersiz: 'Sadece şahlar kaldı.', elli: '50 hamledir taş alınmadı, piyon oynanmadı.', tekrar: 'Aynı pozisyon üç kez tekrarlandı.' }[d.neden] || '' };
    if (k === oy.oyuncu) return { tur: 'kazandi', rozet: '♔', baslik: 'Kazandın!', alt: `${L.ad} botunu mat ettin.` };
    return { tur: 'kaybetti', rozet: '♚', baslik: d.neden === 'teslim' ? 'Teslim oldun' : 'Kaybettin', alt: d.neden === 'teslim' ? `${L.ad} kazandı.` : `${L.ad} seni mat etti.` };
  }

  function sonucPenceresi() {
    const oy = O.oyun;
    if (!oy || !oy.bitti) return;
    const m = sonucMetni();
    const k = oModal(`<div class="rozet ${m.tur}">${m.rozet}</div><h2>${m.baslik}</h2><p class="aciklama">${m.alt}</p>
      <div class="altButonlar"><button data-x="bak">Tahtaya bak</button>${m.tur === 'kaybetti' && oy.bitti.neden !== 'teslim' ? '<button data-x="geri">Son hamleyi geri al</button>' : ''}<button data-x="atolye">Atölye</button><button class="ana" data-x="rovans">Rövanş</button></div>`, 'kucuk sonucKutu');
    $('[data-x=bak]', k).onclick = oModalKapat;
    $('[data-x=atolye]', k).onclick = () => { oModalKapat(); atolyeCiz(); ekranGoster('oAtolye'); };
    $('[data-x=rovans]', k).onclick = () => { oModalKapat(); oyunBaslat(O.dizilimler.find((d) => d.id === oy.dizilim.id) || oy.dizilim, oy.seviye, oy.renkSecim); };
    const g = $('[data-x=geri]', k); if (g) g.onclick = geriAl;
  }

  // ---------------------------------------------------------------- klavye, pencere boyutu
  document.addEventListener('keydown', (e) => {
    if (O.mod !== 'ozel') return;
    if (e.target.matches('input, textarea')) return;
    if (!$('#oModal').hidden) { if (e.key === 'Escape' && !$('#oModalKutu').classList.contains('kilit')) oModalKapat(); return; }
    if (ekranAd !== 'oOyun') return;
    if (e.ctrlKey && e.key.toLowerCase() === 'z') { e.preventDefault(); geriAl(); return; }
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const t = e.key.toLowerCase();
    if (t === 'f') { G.cevir = !G.cevir; oyunCiz(); } else if (t === 'h') ipucu();
    else if (e.key === 'Escape') { G.secili = -1; oyunCiz(); }
  }, true);
  window.addEventListener('resize', () => {
    if (ekranAd === 'oDizilim' && D.tahta && D.dz) dizilimTahta();
    if (ekranAd === 'oOyun' && G.tahta && O.oyun) oyunCiz();
  });

  // ---------------------------------------------------------------- başlat
  let kayitliO = window.SAT_OZEL;
  if (!kayitliO && !masaustu) try { kayitliO = JSON.parse(localStorage.getItem('satranc-ozel') || 'null'); } catch (e) { /* yok */ }
  yukleO(kayitliO);
  if (!kayitliO) kaydetO();
  window.OZEL = { O, G, D, modGec, oyunBaslat, dizilimAc, tasEditor, hamleYap, varyantYap, betza, ekranGoster, atolyeCiz, oyunBaslatPenceresi, dene };
  if (window.SAT) window.SAT.motorCevap = motorCevap;
  if (O.mod === 'ozel') {
    modGec('ozel');
    if (O.oyun && !O.oyun.bitti && O.oyun.hamleler.length) { oyunCiz(); ekranGoster('oOyun'); oyunDevam(); }
  }
})();
