// Satranç arayüzü: tahta, sürükle-bırak, bot (Stockfish) akışı, hamle listesi, kayıt.
(function () {
  'use strict';
  const { Oyun, BASLANGIC, kare } = window.Satranc;
  const $ = (s) => document.querySelector(s);
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const resim = (p) => `tas/${p === p.toUpperCase() ? 'w' : 'b'}${p.toUpperCase()}.svg`;

  // ---------------------------------------------------------------- seviyeler
  // 1-4: Stockfish zayıflatılmış + bazen rastgele hamle; 5-9: Stockfish'in kendi Elo sınırı; 10: tam güç
  const SEVIYELER = [
    { ad: 'Tıfıl', elo: '≈ 400', rastgele: 0.55, skill: 0, derinlik: 1, ms: 60, tas: 'P', renk: '#c98b4e' },
    { ad: 'Çaylak', elo: '≈ 700', rastgele: 0.3, skill: 0, derinlik: 2, ms: 80, tas: 'P', renk: '#b8873a' },
    { ad: 'Meraklı', elo: '≈ 1000', rastgele: 0.12, skill: 0, derinlik: 4, ms: 150, tas: 'N', renk: '#6f9a45' },
    { ad: 'Kulüpçü', elo: '≈ 1200', rastgele: 0.04, skill: 3, derinlik: 6, ms: 250, tas: 'N', renk: '#4f8a6a' },
    { ad: 'Turnuvacı', elo: '≈ 1400', uciElo: 1400, ms: 400, tas: 'B', renk: '#3f7f9a' },
    { ad: 'Usta Adayı', elo: '≈ 1650', uciElo: 1650, ms: 500, tas: 'B', renk: '#4a64a8' },
    { ad: 'Usta', elo: '≈ 1900', uciElo: 1900, ms: 600, tas: 'R', renk: '#6a52a8' },
    { ad: 'Büyük Usta Adayı', elo: '≈ 2200', uciElo: 2200, ms: 800, tas: 'Q', renk: '#8e4b9c' },
    { ad: 'Büyük Usta', elo: '≈ 2600', uciElo: 2600, ms: 1000, tas: 'Q', renk: '#a8445e' },
    { ad: 'Stockfish', elo: '3500+', ms: 2000, tas: 'K', renk: '#b83a32' },
  ];
  const NEDEN = {
    mat: 'Şah mat', pat: 'Pat', yetersiz: 'Yetersiz materyal', elli: '50 hamle kuralı',
    tekrar: 'Üç kez tekrar', teslim: 'Teslim',
  };

  // ---------------------------------------------------------------- durum
  const kayitli = window.SAT_DURUM || (() => { try { return JSON.parse(localStorage.getItem('satranc') || 'null'); } catch (e) { return null; } })();
  const S = {
    oyun: new Oyun(),
    seviye: 3,             // 1..10
    oyuncu: 'w',           // oyuncunun rengi
    renkSecim: 'w',        // w | r (rastgele) | b
    cevir: false,
    ses: true, cubuk: false, nokta: true,
    istatistik: {},        // seviye -> {g, b, m}
    bitti: null,           // {sonuc, neden}
    sayildi: false,
    bakis: null,           // eski pozisyona bakarken hamle sayısı
    secili: -1,
    ipucu: null,
    puan: null,            // beyaz açısından {cp}|{mat}
    botId: 0, analizId: 0, ipucuId: 0, istekNo: 0,
    oyunNo: 0,
  };
  const masaustu = !!(window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.sat);
  const gonder = (m) => { if (masaustu) window.webkit.messageHandlers.sat.postMessage(JSON.stringify(m)); };

  function kaydet() {
    const veri = {
      surum: 1, seviye: S.seviye, oyuncu: S.oyuncu, renkSecim: S.renkSecim, cevir: S.cevir,
      ses: S.ses, cubuk: S.cubuk, nokta: S.nokta, istatistik: S.istatistik,
      ilkFen: S.oyun.ilkFen, hamleler: S.oyun.kayit.map((k) => k.uci), bitti: S.bitti, sayildi: S.sayildi,
    };
    if (masaustu) gonder({ op: 'kaydet', veri });
    else try { localStorage.setItem('satranc', JSON.stringify(veri)); } catch (e) { /* yok */ }
  }

  function yukle(v) {
    if (!v) return false;
    Object.assign(S, {
      seviye: v.seviye || 3, oyuncu: v.oyuncu || 'w', renkSecim: v.renkSecim || 'w', cevir: !!v.cevir,
      ses: v.ses !== false, cubuk: !!v.cubuk, nokta: v.nokta !== false, istatistik: v.istatistik || {},
      bitti: v.bitti || null, sayildi: !!v.sayildi,
    });
    S.oyun = new Oyun(v.ilkFen || BASLANGIC);
    for (const u of v.hamleler || []) if (!S.oyun.oyna(u)) break;
    return true;
  }

  // ---------------------------------------------------------------- ses (WebAudio ile sentez)
  let ac = null;
  function ses(tur) {
    if (!S.ses || window.SAT_SESSIZ) return;
    try {
      ac = ac || new AudioContext();
      const t = ac.currentTime;
      const tik = (zaman, guc, frek) => {
        const uz = 0.06, buf = ac.createBuffer(1, ac.sampleRate * uz, ac.sampleRate), d = buf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 6);
        const src = ac.createBufferSource(); src.buffer = buf;
        const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = frek; f.Q.value = 1.2;
        const g = ac.createGain(); g.gain.value = guc;
        src.connect(f).connect(g).connect(ac.destination); src.start(zaman);
      };
      const ton = (zaman, frek, uz, guc) => {
        const o = ac.createOscillator(), g = ac.createGain();
        o.type = 'sine'; o.frequency.value = frek;
        g.gain.setValueAtTime(0, zaman); g.gain.linearRampToValueAtTime(guc, zaman + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, zaman + uz);
        o.connect(g).connect(ac.destination); o.start(zaman); o.stop(zaman + uz + 0.05);
      };
      if (tur === 'hamle') tik(t, 0.9, 1800);
      else if (tur === 'alma') { tik(t, 1.1, 1300); tik(t + 0.045, 0.8, 2200); }
      else if (tur === 'sah') { tik(t, 0.9, 1800); ton(t + 0.03, 880, 0.25, 0.12); }
      else if (tur === 'bitis') { [523, 659, 784].forEach((f, i) => ton(t + i * 0.09, f, 0.7, 0.1)); }
      else if (tur === 'hata') ton(t, 220, 0.15, 0.08);
    } catch (e) { /* ses yoksa sorun değil */ }
  }

  // ---------------------------------------------------------------- tahta çizimi
  const tahta = $('#tahta'), karelerEl = $('#kareler'), taslarEl = $('#taslar'), oklarEl = $('#oklar');
  const kareEl = [];
  for (let i = 0; i < 64; i++) { const k = el('div', 'kare'); karelerEl.appendChild(k); kareEl.push(k); }

  const yon = () => (S.oyuncu === 'w') !== S.cevir ? 'w' : 'b'; // alttaki renk
  // tahta karesi -> ekrandaki (sütun, satır)
  const ekran = (s) => { const f = s & 7, r = s >> 3; return yon() === 'w' ? [f, 7 - r] : [7 - f, r]; };
  const ekrandan = (c, r) => (yon() === 'w' ? (7 - r) * 8 + c : r * 8 + (7 - c));

  function gorunenOyun() {
    if (S.bakis == null) return S.oyun;
    const g = new Oyun(S.oyun.ilkFen);
    for (let i = 0; i < S.bakis; i++) g.oyna(S.oyun.kayit[i].uci);
    return g;
  }

  function kareleriCiz(g) {
    const son = g.kayit[g.kayit.length - 1];
    const sahK = g.sahta() ? g.sah() : -1;
    const hedefler = new Set();
    if (S.secili >= 0 && S.nokta) for (const m of g.hamleler()) if (m.from === S.secili) hedefler.add(m.to);
    for (let ec = 0; ec < 64; ec++) {
      const c = ec & 7, r = ec >> 3, s = ekrandan(c, r), k = kareEl[ec];
      let cls = 'kare' + ((((s & 7) + (s >> 3)) & 1) ? '' : ' k');
      if (son && (s === son.from || s === son.to)) cls += ' son';
      if (s === S.secili) cls += ' secili';
      if (S.ipucu && (s === S.ipucu.from || s === S.ipucu.to)) cls += ' ipucu';
      if (s === sahK) cls += ' sah';
      if (hedefler.has(s)) cls += ' hedef' + (g.b[s] || (s === g.ep && g.b[S.secili] && g.b[S.secili].toLowerCase() === 'p') ? ' dolu' : '');
      k.className = cls;
      let h = '';
      if (c === 0) h += `<span class="ks">${(s >> 3) + 1}</span>`;
      if (r === 7) h += `<span class="ky">${'abcdefgh'[s & 7]}</span>`;
      if (k._h !== h) { k.innerHTML = h; k._h = h; }
    }
  }

  const konum = (s) => { const [c, r] = ekran(s); return `translate(${c * 100}%, ${r * 100}%)`; };

  // taşları çiz; anim = {from, to, flag} verilirse taş kayarak gelir
  function taslariCiz(g, anim) {
    taslarEl.textContent = '';
    for (let s = 0; s < 64; s++) {
      const p = g.b[s];
      if (!p) continue;
      const im = el('img');
      im.src = resim(p); im.draggable = false; im.dataset.s = s;
      let gel = null;
      if (anim) {
        if (s === anim.to) gel = anim.from;
        if (anim.flag === 'k' && s === anim.from + 1) gel = anim.from + 3;
        if (anim.flag === 'q' && s === anim.from - 1) gel = anim.from - 4;
      }
      if (gel != null && !anim.surukle) {
        im.style.transform = konum(gel);
        requestAnimationFrame(() => requestAnimationFrame(() => { im.classList.add('kayar'); im.style.transform = konum(s); }));
        setTimeout(() => im.classList.remove('kayar'), 260);
      } else im.style.transform = konum(s);
      taslarEl.appendChild(im);
    }
  }

  function okCiz() {
    oklarEl.innerHTML = '';
    if (!S.ipucu) return;
    const [x1, y1] = ekran(S.ipucu.from), [x2, y2] = ekran(S.ipucu.to);
    const ax = x1 + 0.5, ay = y1 + 0.5, bx = x2 + 0.5, by = y2 + 0.5;
    const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L;
    const ex = bx - ux * 0.38, ey = by - uy * 0.38;
    const w = 0.15, h = 0.36;
    oklarEl.innerHTML =
      `<line x1="${ax + ux * 0.2}" y1="${ay + uy * 0.2}" x2="${ex}" y2="${ey}" stroke="rgba(40,110,210,.8)" stroke-width="${w}" stroke-linecap="round"/>` +
      `<polygon points="${bx - ux * 0.08},${by - uy * 0.08} ${ex - uy * h},${ey + ux * h} ${ex + uy * h},${ey - ux * h}" fill="rgba(40,110,210,.8)"/>`;
  }

  // ---------------------------------------------------------------- oyuncu kartları, liste, durum
  function avatarHTML(sev, renk) {
    const L = SEVIYELER[sev - 1];
    return `<div class="avatar" style="background:${L.renk}"><img src="${resim(renk === 'w' ? L.tas : L.tas.toLowerCase())}"></div>`;
  }

  const DEGER = { p: 1, n: 3, b: 3, r: 5, q: 9 };
  function alinanlar(g) {
    // tahtadaki taşları başlangıçla karşılaştır: eksik olan = alınmış
    const say = { w: { p: 0, n: 0, b: 0, r: 0, q: 0 }, b: { p: 0, n: 0, b: 0, r: 0, q: 0 } };
    for (const p of g.b) if (p && p.toLowerCase() !== 'k') say[p === p.toUpperCase() ? 'w' : 'b'][p.toLowerCase()]++;
    const bas = { p: 8, n: 2, b: 2, r: 2, q: 1 };
    const out = { w: [], b: [] }; // out.w = beyazın aldığı (siyah) taşlar
    let malzeme = 0;
    for (const t of 'qrbnp') {
      for (let i = say.b[t]; i < bas[t]; i++) out.w.push(t);
      for (let i = say.w[t]; i < bas[t]; i++) out.b.push(t.toUpperCase());
      malzeme += (say.w[t] - say.b[t]) * DEGER[t];
    }
    return { out, malzeme };
  }

  function alinanHTML(list, arti) {
    let h = '', onceki = null, grup = '';
    for (const p of list) {
      if (p.toLowerCase() !== onceki && grup) { h += `<span class="grup">${grup}</span>`; grup = ''; }
      grup += `<img src="${resim(p)}">`; onceki = p.toLowerCase();
    }
    if (grup) h += `<span class="grup">${grup}</span>`;
    if (arti > 0) h += `<span class="arti">+${arti}</span>`;
    return h;
  }

  function kartlariCiz(g) {
    const L = SEVIYELER[S.seviye - 1], bot = S.oyuncu === 'w' ? 'b' : 'w';
    const { out, malzeme } = alinanlar(g);
    const botDus = S.botId && !S.bitti && S.oyun.sira === bot;
    const kart = (renk) => {
      const benim = renk === S.oyuncu;
      const arti = renk === 'w' ? malzeme : -malzeme;
      const aktif = !S.bitti && S.bakis == null && S.oyun.sira === renk;
      return {
        cls: 'oyuncu' + (aktif ? ' aktif' : ''),
        html: (benim
          ? `<div class="avatar" style="background:#5d574d"><img src="${resim(renk === 'w' ? 'K' : 'k')}"></div><div class="bilgi"><span class="ad">Sen</span><span class="alt">${renk === 'w' ? 'Beyaz' : 'Siyah'}</span></div>`
          : `${avatarHTML(S.seviye, renk)}<div class="bilgi"><span class="ad">${L.ad}</span><span class="alt">Seviye ${S.seviye} · ${L.elo}</span></div>`) +
          `<div class="alinan">${alinanHTML(out[renk], arti)}</div><div class="bosluk"></div>` +
          `<span class="sira">${benim ? 'Sıra sende' : (botDus ? 'Düşünüyor <span class="dusunuyor"><i></i><i></i><i></i></span>' : 'Sırası')}</span>`,
      };
    };
    const alt = kart(yon()), ust = kart(yon() === 'w' ? 'b' : 'w');
    const a = $('#altKart'), u = $('#ustKart');
    a.className = alt.cls; if (a._h !== alt.html) { a.innerHTML = alt.html; a._h = alt.html; }
    u.className = ust.cls; if (u._h !== ust.html) { u.innerHTML = ust.html; u._h = ust.html; }
  }

  // SAN'daki taş harfini küçük taş resmine çevir (dil bağımsız)
  const figur = (san, renk) => {
    const ic = (c) => `<img class="fig" src="${resim(renk === 'b' ? c.toLowerCase() : c)}">`;
    return san.replace(/^[KQRBN]/, ic).replace(/=([QRBN])/, (_, c) => '=' + ic(c));
  };

  function listeCiz() {
    const L = $('#hamleListesi'), k = S.oyun.kayit;
    let h = '';
    if (!k.length) h = `<div class="bos">${S.oyuncu === 'w' ? 'İlk hamle senin. Bir taşı sürükle ya da tıkla.' : 'Bot ilk hamlesini düşünüyor…'}</div>`;
    const siyahBasladi = S.oyun.ilkFen.split(' ')[1] === 'b';
    const ilkNo = +S.oyun.ilkFen.split(' ')[5] || 1;
    const su = S.bakis == null ? k.length : S.bakis;
    let i = 0, no = ilkNo;
    if (siyahBasladi && k.length) {
      h += `<div class="satir"><span class="no">${no}.</span><span class="h">…</span><span class="h${su === 1 ? ' su' : ''}" data-i="1">${figur(k[0].san, k[0].renk)}</span></div>`;
      i = 1; no++;
    }
    for (; i < k.length; i += 2, no++) {
      h += `<div class="satir"><span class="no">${no}.</span><span class="h${su === i + 1 ? ' su' : ''}" data-i="${i + 1}">${figur(k[i].san, k[i].renk)}</span>`;
      h += k[i + 1] ? `<span class="h${su === i + 2 ? ' su' : ''}" data-i="${i + 2}">${figur(k[i + 1].san, k[i + 1].renk)}</span></div>` : '<span></span></div>';
    }
    if (S.bitti) h += `<div class="sonuc">${S.bitti.sonuc.replace('1/2-1/2', '½-½')} · ${NEDEN[S.bitti.neden] || ''}</div>`;
    if (L._h !== h) {
      L.innerHTML = h; L._h = h;
      const suEl = L.querySelector('.su');
      if (S.bakis == null || !suEl) L.scrollTop = L.scrollHeight;
      else suEl.scrollIntoView({ block: 'nearest' });
    }
  }

  function durumYaz() {
    const L = SEVIYELER[S.seviye - 1];
    $('#seviyeEtiket').textContent = `Seviye ${S.seviye} · ${L.ad}`;
    let t;
    if (S.bitti) t = `<b>${sonucMetni().baslik}</b> — ${sonucMetni().alt}`;
    else if (S.bakis != null) t = `${S.bakis}. yarım hamleye bakıyorsun`;
    else if (S.oyun.sira === S.oyuncu) t = S.oyun.sahta() ? '<b>Şah!</b> Şahını kurtar.' : '<b>Sıra sende.</b>';
    else t = `${L.ad} düşünüyor…`;
    $('#durumSatiri').innerHTML = t;
    const k = S.oyun.kayit, botOynuyor = S.botId && !S.bitti;
    $('#bGeri').disabled = !geriAlinabilir() || S.bakis != null;
    $('#bIpucu').disabled = !!S.bitti || S.oyun.sira !== S.oyuncu || S.bakis != null || !!botOynuyor;
    $('#bTeslim').disabled = !!S.bitti || k.length < 1;
    $('#bakisUyari').hidden = S.bakis == null;
    gonder({ op: 'baslik', metin: S.bitti ? 'Satranç — oyun bitti' : S.oyun.sira === S.oyuncu ? 'Satranç — sıra sende' : 'Satranç' });
  }

  function cubukCiz() {
    const c = $('#cubuk');
    c.hidden = !S.cubuk;
    if (!S.cubuk) return;
    c.classList.toggle('ters', yon() === 'b');
    const p = S.puan;
    let oran = 50, yazi = '';
    if (p && p.mat != null) { oran = p.mat > 0 ? 100 : 0; yazi = 'M' + Math.abs(p.mat); }
    else if (p && p.cp != null) {
      oran = 50 + 50 * (2 / (1 + Math.exp(-0.0045 * p.cp)) - 1);
      yazi = (Math.abs(p.cp) / 100).toFixed(1);
    }
    if (S.bitti) { oran = S.bitti.sonuc === '1-0' ? 100 : S.bitti.sonuc === '0-1' ? 0 : 50; yazi = S.bitti.sonuc.replace('1/2-1/2', '½'); }
    $('#cubukBeyaz').style.height = oran + '%';
    c.classList.toggle('siyahOnde', oran < 50);
    $('#cubukYazi').textContent = yazi;
  }

  function ciz(anim) {
    const g = gorunenOyun();
    kareleriCiz(g);
    taslariCiz(g, anim);
    okCiz();
    kartlariCiz(g);
    listeCiz();
    durumYaz();
    cubukCiz();
  }

  // ---------------------------------------------------------------- hamle akışı
  function hamleOyna(uci, kaynak) {
    const k = S.oyun.oyna(uci);
    if (!k) return false;
    S.secili = -1; S.ipucu = null; S.bakis = null;
    const d = S.oyun.durum();
    if (d) bitir(d);
    ses(d ? 'bitis' : S.oyun.sahta() ? 'sah' : k.alinan ? 'alma' : 'hamle');
    ciz({ from: k.from, to: k.to, flag: k.flag, surukle: kaynak === 'surukle' });
    kaydet();
    analizIste();
    if (!S.bitti && S.oyun.sira !== S.oyuncu) botOyna();
    else if (S.bitti) setTimeout(sonucGoster, 650);
    return true;
  }

  function botOyna() {
    const L = SEVIYELER[S.seviye - 1];
    const id = ++S.istekNo, oyunNo = S.oyunNo, plyBas = S.oyun.kayit.length;
    S.botId = id;
    const bekle = S.seviye <= 4 ? 500 + Math.random() * 700 : 350;
    const t0 = Date.now();
    const oyna = (uci) => {
      if (S.botId !== id || S.oyunNo !== oyunNo || S.oyun.kayit.length !== plyBas || S.bitti) return;
      setTimeout(() => {
        if (S.botId !== id || S.oyunNo !== oyunNo || S.oyun.kayit.length !== plyBas || S.bitti) return;
        S.botId = 0;
        if (!uci || !S.oyun.bul(uci)) uci = rastgeleHamle();
        hamleOyna(uci, 'bot');
      }, Math.max(0, bekle - (Date.now() - t0)));
    };
    ciz();
    if (L.rastgele && Math.random() < L.rastgele) { oyna(rastgeleHamle()); return; }
    if (!masaustu) { oyna(rastgeleHamle()); return; }
    bekleyen[id] = oyna;
    gonder({
      op: 'hamle', id, fen: S.oyun.ilkFen, hamleler: S.oyun.kayit.map((k) => k.uci),
      elo: L.uciElo, skill: L.skill != null ? L.skill : 20, derinlik: L.derinlik, ms: L.ms,
    });
  }

  function rastgeleHamle() {
    const ms = S.oyun.hamleler();
    const alma = ms.filter((m) => S.oyun.b[m.to]);
    const havuz = alma.length && Math.random() < 0.5 ? alma : ms;
    const m = havuz[Math.floor(Math.random() * havuz.length)];
    return kare(m.from) + kare(m.to) + (m.promo ? 'q' : '');
  }

  function analizIste() {
    if (!S.cubuk || !masaustu) return;
    if (S.bitti) { cubukCiz(); return; }
    const id = ++S.istekNo, ply = S.oyun.kayit.length, oyunNo = S.oyunNo, sira = S.oyun.sira;
    S.analizId = id;
    bekleyen[id] = (_, puan) => {
      if (S.analizId !== id || S.oyunNo !== oyunNo || S.oyun.kayit.length !== ply || !puan) return;
      S.puan = sira === 'w' ? puan : (puan.cp != null ? { cp: -puan.cp } : { mat: -puan.mat });
      cubukCiz();
    };
    gonder({ op: 'analiz', id, fen: S.oyun.ilkFen, hamleler: S.oyun.kayit.map((k) => k.uci), ms: 300 });
  }

  function ipucuIste() {
    if (S.bitti || S.oyun.sira !== S.oyuncu || S.bakis != null) return;
    if (!masaustu) return;
    const id = ++S.istekNo, ply = S.oyun.kayit.length, oyunNo = S.oyunNo;
    S.ipucuId = id;
    $('#durumSatiri').innerHTML = 'En iyi hamle aranıyor… <span class="dusunuyor"><i></i><i></i><i></i></span>';
    bekleyen[id] = (uci) => {
      if (S.ipucuId !== id || S.oyunNo !== oyunNo || S.oyun.kayit.length !== ply || !uci) return;
      const m = S.oyun.bul(uci);
      if (!m) return;
      S.ipucu = { from: m.from, to: m.to };
      ciz();
      $('#durumSatiri').innerHTML = `İpucu: <b>${figur(S.oyun.san(m), S.oyuncu)}</b>`;
    };
    gonder({ op: 'analiz', id, fen: S.oyun.ilkFen, hamleler: S.oyun.kayit.map((k) => k.uci), ms: 900 });
  }

  const bekleyen = {};
  // Python'dan gelen motor cevabı
  function motorCevap(c) {
    const f = bekleyen[c.id];
    delete bekleyen[c.id];
    if (c.hata) console.warn('motor:', c.hata);
    if (f) f(c.en_iyi, c.puan);
  }

  function bitir(d) {
    S.bitti = d;
    S.botId = 0;
    if (!S.sayildi) {
      S.sayildi = true;
      const st = S.istatistik[S.seviye] || (S.istatistik[S.seviye] = { g: 0, b: 0, m: 0 });
      const k = kazanan();
      if (k === null) st.b++; else if (k === S.oyuncu) st.g++; else st.m++;
    }
  }

  const kazanan = () => (!S.bitti || S.bitti.sonuc === '1/2-1/2' ? null : S.bitti.sonuc === '1-0' ? 'w' : 'b');

  function sonucMetni() {
    const k = kazanan(), d = S.bitti, L = SEVIYELER[S.seviye - 1];
    if (k === null) return { tur: 'berabere', rozet: '½', baslik: 'Berabere', alt: { pat: 'Pat: hamle yapacak yer kalmadı.', yetersiz: 'Mat edecek kadar taş kalmadı.', elli: '50 hamledir taş alınmadı, piyon oynanmadı.', tekrar: 'Aynı pozisyon üç kez tekrarlandı.' }[d.neden] || '' };
    if (k === S.oyuncu) return { tur: 'kazandi', rozet: '♔', baslik: 'Kazandın!', alt: `${L.ad} botunu mat ettin.` };
    return { tur: 'kaybetti', rozet: '♚', baslik: d.neden === 'teslim' ? 'Teslim oldun' : 'Kaybettin', alt: d.neden === 'teslim' ? `${L.ad} kazandı.` : `${L.ad} seni mat etti.` };
  }

  // ---------------------------------------------------------------- oyun yönetimi
  function yeniOyun(seviye, renkSecim) {
    S.seviye = seviye; S.renkSecim = renkSecim;
    S.oyuncu = renkSecim === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : renkSecim;
    S.oyun = new Oyun();
    S.bitti = null; S.sayildi = false; S.bakis = null; S.secili = -1; S.ipucu = null; S.puan = null;
    S.botId = 0; S.cevir = false; S.oyunNo++;
    gonder({ op: 'yeni', id: ++S.istekNo });
    modalKapat();
    ciz();
    kaydet();
    analizIste();
    if (S.oyuncu !== 'w') botOyna();
  }

  function geriAlinabilir() {
    const k = S.oyun.kayit;
    let n = 0;
    for (let i = k.length - 1; i >= 0; i--) { if (k[i].renk === S.oyuncu) return true; n++; if (n > 2) break; }
    return false;
  }

  function geriAl() {
    if (!geriAlinabilir() || S.bakis != null) return;
    S.botId = 0; S.ipucuId = 0;
    // oyuncunun son hamlesine kadar (dahil) geri al
    let k;
    do { k = S.oyun.geriAl(); } while (k && k.renk !== S.oyuncu);
    S.bitti = null; S.secili = -1; S.ipucu = null;
    modalKapat();
    ciz();
    kaydet();
    analizIste();
  }

  function teslim() {
    if (S.bitti || !S.oyun.kayit.length) return;
    onayla('Teslim olmak istiyor musun?', 'Bu oyun kayıp sayılır.', 'Teslim ol', () => {
      bitir({ sonuc: S.oyuncu === 'w' ? '0-1' : '1-0', neden: 'teslim' });
      ses('bitis');
      ciz(); kaydet(); sonucGoster();
    });
  }

  function git(nereye) {
    const n = S.oyun.kayit.length;
    let b = S.bakis == null ? n : S.bakis;
    if (nereye === 'bas') b = 0; else if (nereye === 'son') b = n;
    else if (nereye === 'geri') b = Math.max(0, b - 1); else if (nereye === 'ileri') b = Math.min(n, b + 1);
    else b = nereye;
    S.bakis = b >= n ? null : b;
    S.secili = -1;
    ciz();
  }

  // ---------------------------------------------------------------- fare / dokunma
  let surukle = null; // {s, im, x0, y0, hareket}
  const noktadan = (e) => {
    const r = tahta.getBoundingClientRect(), b = r.width / 8;
    const c = Math.floor((e.clientX - r.left) / b), rr = Math.floor((e.clientY - r.top) / b);
    if (c < 0 || c > 7 || rr < 0 || rr > 7) return -1;
    return ekrandan(c, rr);
  };
  const oynayabilir = () => !S.bitti && S.bakis == null && S.oyun.sira === S.oyuncu && $('#terfi').hidden;
  const benimTas = (s) => { const p = S.oyun.b[s]; return p && (p === p.toUpperCase() ? 'w' : 'b') === S.oyuncu; };

  function dene(from, to, kaynak) {
    const ms = S.oyun.hamleler().filter((m) => m.from === from && m.to === to);
    if (!ms.length) return false;
    if (ms.length > 1) { terfiSor(from, to, kaynak); return true; }
    return hamleOyna(kare(from) + kare(to), kaynak);
  }

  tahta.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    if (S.bakis != null) { git('son'); return; }
    if (!oynayabilir()) return;
    const s = noktadan(e);
    if (s < 0) return;
    if (S.secili >= 0 && S.secili !== s && !benimTas(s)) {
      if (!dene(S.secili, s, 'tik')) { S.secili = -1; ciz(); }
      return;
    }
    if (!benimTas(s)) { if (S.secili >= 0) { S.secili = -1; ciz(); } return; }
    const ayniKare = S.secili === s;
    S.secili = s;
    kareleriCiz(S.oyun);
    const im = taslarEl.querySelector(`img[data-s="${s}"]`);
    surukle = { s, im, x0: e.clientX, y0: e.clientY, hareket: false, ayniKare };
    try { tahta.setPointerCapture(e.pointerId); } catch (_) { /* sentetik olay */ }
  });

  let ustunde = null;
  tahta.addEventListener('pointermove', (e) => {
    if (!surukle) return;
    if (!surukle.hareket && Math.hypot(e.clientX - surukle.x0, e.clientY - surukle.y0) < 4) return;
    surukle.hareket = true;
    const r = tahta.getBoundingClientRect(), b = r.width / 8;
    if (surukle.im) {
      surukle.im.classList.add('surukle');
      surukle.im.style.transform = `translate(${e.clientX - r.left - b / 2}px, ${e.clientY - r.top - b / 2}px) scale(1.08)`;
    }
    const s = noktadan(e);
    const yeni = s >= 0 ? kareEl.find((k, i) => ekrandan(i & 7, i >> 3) === s) : null;
    if (ustunde !== yeni) { if (ustunde) ustunde.classList.remove('ustunde'); if (yeni) yeni.classList.add('ustunde'); ustunde = yeni; }
  });

  function birak(e, iptal) {
    if (!surukle) return;
    const d = surukle; surukle = null;
    if (ustunde) { ustunde.classList.remove('ustunde'); ustunde = null; }
    if (d.im) d.im.classList.remove('surukle');
    if (!d.hareket) {
      if (d.ayniKare) { S.secili = -1; ciz(); }  // aynı taşa ikinci tık: seçimi kaldır
      return;
    }
    const s = iptal ? -1 : noktadan(e);
    if (s >= 0 && s !== d.s && dene(d.s, s, 'surukle')) return;
    if (d.im) d.im.style.transform = konum(d.s);
    if (s >= 0 && s !== d.s) ses('hata');
  }
  tahta.addEventListener('pointerup', (e) => birak(e, false));
  tahta.addEventListener('pointercancel', (e) => birak(e, true));
  tahta.addEventListener('contextmenu', (e) => { e.preventDefault(); if (S.secili >= 0) { S.secili = -1; ciz(); } });

  function terfiSor(from, to, kaynak) {
    const T = $('#terfi'), [c, r] = ekran(to), renk = S.oyuncu;
    const kutu = el('div', 'secenekler');
    kutu.style.left = c * 12.5 + '%';
    if (r === 0) kutu.style.top = '0'; else { kutu.style.bottom = '0'; kutu.style.flexDirection = 'column-reverse'; }
    for (const t of 'qnrb') {
      const b = el('button', null, `<img src="${resim(renk === 'w' ? t.toUpperCase() : t)}">`);
      b.onclick = (e) => { e.stopPropagation(); T.hidden = true; hamleOyna(kare(from) + kare(to) + t, 'tik'); };
      kutu.appendChild(b);
    }
    T.innerHTML = ''; T.appendChild(kutu); T.hidden = false;
    T.onpointerdown = (e) => { if (e.target === T) { e.stopPropagation(); T.hidden = true; S.secili = -1; ciz(); } };
    // sürüklenen piyonu hedef karede göster
    const im = taslarEl.querySelector(`img[data-s="${from}"]`);
    if (im) im.style.transform = konum(to);
  }

  // ---------------------------------------------------------------- pencereler
  function modalAc(html, cls) {
    const k = $('#modalKutu');
    k.className = cls || ''; k.innerHTML = html;
    $('#modal').hidden = false;
    return k;
  }
  function modalKapat() { $('#modal').hidden = true; }
  $('#modal').addEventListener('pointerdown', (e) => { if (e.target.id === 'modal' && S.oyun.kayit.length + (S.bitti ? 1 : 0) > 0) modalKapat(); });

  function onayla(baslik, aciklama, evet, f) {
    const k = modalAc(`<h2>${baslik}</h2><p class="aciklama">${aciklama}</p><div class="altButonlar"><button data-x="hayir">Vazgeç</button><button class="ana" data-x="evet">${evet}</button></div>`, 'sonucKutu');
    k.querySelector('[data-x=hayir]').onclick = modalKapat;
    k.querySelector('[data-x=evet]').onclick = () => { modalKapat(); f(); };
  }

  function yeniOyunPenceresi() {
    let sev = S.seviye, rs = S.renkSecim;
    const skor = (i) => { const s = S.istatistik[i]; return s && (s.g + s.b + s.m) ? `${s.g}G ${s.b}B ${s.m}M` : ''; };
    const html = `<h2>Yeni oyun</h2><p class="aciklama">Rakibinin seviyesini ve rengini seç.</p>
      <div class="bolumBaslik">Rakip</div>
      <div class="seviyeler">${SEVIYELER.map((L, i) => `<button class="seviye" data-sev="${i + 1}">${avatarHTML(i + 1, 'w')}<span class="sad">${L.ad}</span><span class="selo">Seviye ${i + 1} · ${L.elo}</span><span class="skor">${skor(i + 1)}</span></button>`).join('')}</div>
      <div class="bolumBaslik">Senin rengin</div>
      <div class="renkler">
        <button data-r="w"><img src="tas/wK.svg">Beyaz</button>
        <button data-r="r"><span class="ikiRenk"><img src="tas/wK.svg"><img src="tas/bK.svg"></span>Rastgele</button>
        <button data-r="b"><img src="tas/bK.svg">Siyah</button>
      </div>
      <div class="altButonlar">${S.oyun.kayit.length && !S.bitti ? '<button data-x="vazgec">Oyuna dön</button>' : ''}<button class="ana" data-x="basla">Başla</button></div>`;
    const k = modalAc(html);
    const isaretle = () => {
      k.querySelectorAll('.seviye').forEach((b) => b.classList.toggle('secili', +b.dataset.sev === sev));
      k.querySelectorAll('.renkler button').forEach((b) => b.classList.toggle('secili', b.dataset.r === rs));
    };
    k.querySelectorAll('.seviye').forEach((b) => { b.onclick = () => { sev = +b.dataset.sev; isaretle(); }; b.ondblclick = () => yeniOyun(+b.dataset.sev, rs); });
    k.querySelectorAll('.renkler button').forEach((b) => { b.onclick = () => { rs = b.dataset.r; isaretle(); }; });
    k.querySelector('[data-x=basla]').onclick = () => yeniOyun(sev, rs);
    const v = k.querySelector('[data-x=vazgec]'); if (v) v.onclick = modalKapat;
    isaretle();
  }

  function sonucGoster() {
    if (!S.bitti) return;
    const m = sonucMetni(), st = S.istatistik[S.seviye] || { g: 0, b: 0, m: 0 };
    const ust = S.seviye < 10 && m.tur === 'kazandi'
      ? `<div class="oneri">Hazır mısın? <button data-x="ust">Seviye ${S.seviye + 1}: ${SEVIYELER[S.seviye].ad}</button> ile dene.</div>` : '';
    const k = modalAc(`<div class="rozet ${m.tur}">${m.rozet}</div><h2>${m.baslik}</h2><p class="aciklama">${m.alt}</p>
      <p class="aciklama" style="font-size:13px">Bu seviyede: ${st.g} galibiyet · ${st.b} beraberlik · ${st.m} mağlubiyet</p>
      <div class="altButonlar"><button data-x="bak">Tahtaya bak</button>${m.tur === 'kaybetti' && S.bitti.neden !== 'teslim' ? '<button data-x="geri">Son hamleyi geri al</button>' : ''}<button data-x="yeni">Yeni oyun…</button><button class="ana" data-x="rovans">Rövanş</button></div>${ust}`, 'sonucKutu');
    k.querySelector('[data-x=bak]').onclick = modalKapat;
    k.querySelector('[data-x=yeni]').onclick = yeniOyunPenceresi;
    k.querySelector('[data-x=rovans]').onclick = () => yeniOyun(S.seviye, S.renkSecim);
    const g = k.querySelector('[data-x=geri]'); if (g) g.onclick = geriAl;
    const u = k.querySelector('[data-x=ust]'); if (u) u.onclick = () => yeniOyun(S.seviye + 1, S.renkSecim);
  }

  // ---------------------------------------------------------------- düğmeler, klavye
  $('#bYeni').onclick = yeniOyunPenceresi;
  $('#bGeri').onclick = geriAl;
  $('#bIpucu').onclick = ipucuIste;
  $('#bCevir').onclick = () => { S.cevir = !S.cevir; kaydet(); ciz(); };
  $('#bTeslim').onclick = teslim;
  $('#simdiyeDon').onclick = (e) => { e.stopPropagation(); git('son'); };
  $('#simdiyeDon').onpointerdown = (e) => e.stopPropagation();
  document.querySelectorAll('#gezinme button').forEach((b) => { b.onclick = () => git(b.dataset.git); });
  $('#hamleListesi').addEventListener('click', (e) => { const h = e.target.closest('.h[data-i]'); if (h) git(+h.dataset.i); });
  const ayar = (id, ad, sonra) => { const c = $(id); c.checked = S[ad]; c.onchange = () => { S[ad] = c.checked; kaydet(); if (sonra) sonra(); ciz(); }; };

  $('#ozelGec').onclick = () => window.OZEL && window.OZEL.modGec('ozel');
  document.addEventListener('keydown', (e) => {
    if (document.body.classList.contains('ozelMod')) return;
    if (!$('#modal').hidden) { if (e.key === 'Escape' && S.oyun.kayit.length) modalKapat(); return; }
    if (e.ctrlKey && e.key.toLowerCase() === 'z') { e.preventDefault(); geriAl(); return; }
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.key === 'ArrowLeft') git('geri');
    else if (e.key === 'ArrowRight') git('ileri');
    else if (e.key === 'Home') git('bas');
    else if (e.key === 'End') git('son');
    else if (e.key === 'Escape') { S.secili = -1; ciz(); }
    else if (e.key.toLowerCase() === 'f') $('#bCevir').click();
    else if (e.key.toLowerCase() === 'h') ipucuIste();
    else if (e.key.toLowerCase() === 'n') yeniOyunPenceresi();
    else return;
    e.preventDefault();
  });

  // ---------------------------------------------------------------- başlangıç
  const vardi = yukle(kayitli);
  ayar('#aSes', 'ses', () => ses('hamle'));
  ayar('#aCubuk', 'cubuk', () => analizIste());
  ayar('#aNokta', 'nokta');
  ciz();
  const ozelde = window.SAT_OZEL && window.SAT_OZEL.mod === 'ozel';
  if (ozelde) { /* özel moddan açılıyor */ }
  else if (!vardi || (!S.oyun.kayit.length && !S.bitti && S.oyuncu === 'w' && !kayitli.hamleler)) yeniOyunPenceresi();
  else if (!S.bitti && S.oyun.sira !== S.oyuncu) botOyna();
  analizIste();

  window.SAT = { ses, dene, motorCevap, S, yeniOyun, hamleOyna, git, geriAl, ipucuIste, yeniOyunPenceresi, sonucGoster, ciz, SEVIYELER };
})();
