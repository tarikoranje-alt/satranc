// Satranç kuralları: yasal hamleler, rok, geçerken alma, terfi, şah/mat/pat,
// 50 hamle, üç tekrar, yetersiz materyal, SAN gösterimi ve FEN.
// Kare numarası: a1=0, b1=1 ... h8=63. Taşlar: büyük harf beyaz, küçük harf siyah.
(function (G) {
  'use strict';
  const FILES = 'abcdefgh';
  const BASLANGIC = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const N = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
  const K8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  const DUZ = K8.slice(0, 4), CAP = K8.slice(4);
  const ROK_HAKKI = { 0: 'Q', 7: 'K', 56: 'q', 63: 'k' };

  const kare = (n) => FILES[n & 7] + ((n >> 3) + 1);
  const no = (s) => FILES.indexOf(s[0]) + 8 * (+s[1] - 1);
  const at = (f, r) => (f >= 0 && f < 8 && r >= 0 && r < 8 ? r * 8 + f : -1);
  const renk = (p) => (p === p.toUpperCase() ? 'w' : 'b');
  const tas = (c, ch) => (c === 'w' ? ch.toUpperCase() : ch);

  class Oyun {
    constructor(fen) { this.yukle(fen || BASLANGIC); }

    yukle(fen) {
      const [yer, sira, rok, ep, yarim, tam] = fen.trim().split(/\s+/);
      this.b = new Array(64).fill(null);
      const satirlar = yer.split('/');
      for (let i = 0; i < 8; i++) {
        let f = 0;
        for (const ch of satirlar[i]) {
          if (/\d/.test(ch)) f += +ch;
          else { this.b[(7 - i) * 8 + f] = ch; f++; }
        }
      }
      this.sira = sira || 'w';
      this.rok = rok && rok !== '-' ? rok : '';
      this.ep = ep && ep !== '-' ? no(ep) : -1;
      this.yarim = +(yarim || 0);
      this.tam = +(tam || 1);
      this.ilkFen = this.fen();
      this.gecmis = [];   // geri almak için
      this.kayit = [];    // {uci, san, from, to, renk, alinan}
      this.anahtarlar = [this.anahtar()];
      this._yasal = null;
    }

    fen() {
      let s = '';
      for (let r = 7; r >= 0; r--) {
        let bos = 0;
        for (let f = 0; f < 8; f++) {
          const p = this.b[r * 8 + f];
          if (!p) bos++;
          else { if (bos) { s += bos; bos = 0; } s += p; }
        }
        if (bos) s += bos;
        if (r) s += '/';
      }
      return `${s} ${this.sira} ${this.rok || '-'} ${this.ep >= 0 ? kare(this.ep) : '-'} ${this.yarim} ${this.tam}`;
    }

    // tekrar kontrolü için: taşlar + sıra + rok + (gerçekten alınabiliyorsa) geçerken alma
    anahtar() {
      let ep = '-';
      if (this.ep >= 0) {
        const f = this.ep & 7, r = this.ep >> 3, d = this.sira === 'w' ? -1 : 1, P = tas(this.sira, 'p');
        for (const df of [-1, 1]) { const t = at(f + df, r + d); if (t >= 0 && this.b[t] === P) ep = kare(this.ep); }
      }
      return this.b.map((p) => p || '.').join('') + this.sira + this.rok + ep;
    }

    // s karesi "by" rengi tarafından tehdit ediliyor mu?
    tehdit(s, by) {
      const b = this.b, f = s & 7, r = s >> 3;
      const ileri = by === 'w' ? 1 : -1;
      const P = tas(by, 'p'), Nn = tas(by, 'n'), Kk = tas(by, 'k');
      const R = tas(by, 'r'), B = tas(by, 'b'), Q = tas(by, 'q');
      for (const df of [-1, 1]) { const t = at(f + df, r - ileri); if (t >= 0 && b[t] === P) return true; }
      for (const [df, dr] of N) { const t = at(f + df, r + dr); if (t >= 0 && b[t] === Nn) return true; }
      for (const [df, dr] of K8) { const t = at(f + df, r + dr); if (t >= 0 && b[t] === Kk) return true; }
      for (const [yon, a, c] of [[DUZ, R, Q], [CAP, B, Q]]) {
        for (const [df, dr] of yon) {
          let ff = f + df, rr = r + dr;
          while (ff >= 0 && ff < 8 && rr >= 0 && rr < 8) {
            const p = b[rr * 8 + ff];
            if (p) { if (p === a || p === c) return true; break; }
            ff += df; rr += dr;
          }
        }
      }
      return false;
    }

    sah(c) { return this.b.indexOf(tas(c || this.sira, 'k')); }
    sahta() { const k = this.sah(); return k >= 0 && this.tehdit(k, this.sira === 'w' ? 'b' : 'w'); }

    _ham() {
      const out = [], b = this.b, us = this.sira, them = us === 'w' ? 'b' : 'w';
      const ekle = (from, to, flag) => {
        const p = b[from];
        if ((p === 'P' && to >= 56) || (p === 'p' && to < 8)) {
          for (const pr of 'qrbn') out.push({ from, to, promo: pr, flag });
        } else out.push({ from, to, flag });
      };
      for (let s = 0; s < 64; s++) {
        const p = b[s];
        if (!p || renk(p) !== us) continue;
        const t = p.toLowerCase(), f = s & 7, r = s >> 3;
        if (t === 'p') {
          const d = us === 'w' ? 1 : -1, bas = us === 'w' ? 1 : 6;
          const bir = at(f, r + d);
          if (bir >= 0 && !b[bir]) {
            ekle(s, bir);
            if (r === bas) { const iki = at(f, r + 2 * d); if (!b[iki]) out.push({ from: s, to: iki, flag: 'b' }); }
          }
          for (const df of [-1, 1]) {
            const c = at(f + df, r + d);
            if (c < 0) continue;
            if (b[c] && renk(b[c]) === them) ekle(s, c);
            else if (c === this.ep && !b[c]) out.push({ from: s, to: c, flag: 'e' });
          }
        } else if (t === 'n' || t === 'k') {
          for (const [df, dr] of t === 'n' ? N : K8) {
            const c = at(f + df, r + dr);
            if (c >= 0 && (!b[c] || renk(b[c]) === them)) out.push({ from: s, to: c });
          }
          if (t === 'k') {
            const k0 = us === 'w' ? 0 : 56, R = tas(us, 'r');
            if (s === k0 + 4) {
              if (this.rok.includes(tas(us, 'k')) && !b[k0 + 5] && !b[k0 + 6] && b[k0 + 7] === R &&
                !this.tehdit(k0 + 4, them) && !this.tehdit(k0 + 5, them) && !this.tehdit(k0 + 6, them))
                out.push({ from: s, to: k0 + 6, flag: 'k' });
              if (this.rok.includes(tas(us, 'q')) && !b[k0 + 3] && !b[k0 + 2] && !b[k0 + 1] && b[k0] === R &&
                !this.tehdit(k0 + 4, them) && !this.tehdit(k0 + 3, them) && !this.tehdit(k0 + 2, them))
                out.push({ from: s, to: k0 + 2, flag: 'q' });
            }
          }
        } else {
          const yon = t === 'r' ? DUZ : t === 'b' ? CAP : K8;
          for (const [df, dr] of yon) {
            let ff = f + df, rr = r + dr;
            while (ff >= 0 && ff < 8 && rr >= 0 && rr < 8) {
              const c = rr * 8 + ff;
              if (b[c]) { if (renk(b[c]) === them) out.push({ from: s, to: c }); break; }
              out.push({ from: s, to: c });
              ff += df; rr += dr;
            }
          }
        }
      }
      return out;
    }

    _yap(m) {
      const b = this.b, us = this.sira;
      const u = { m, rok: this.rok, ep: this.ep, yarim: this.yarim, tam: this.tam };
      const p = b[m.from];
      let capSq = m.to;
      if (m.flag === 'e') capSq = m.to + (us === 'w' ? -8 : 8);
      u.alinan = b[capSq]; u.capSq = capSq; u.tas = p;
      b[capSq] = null;
      b[m.to] = m.promo ? tas(us, m.promo) : p;
      b[m.from] = null;
      if (m.flag === 'k') { b[m.from + 1] = b[m.from + 3]; b[m.from + 3] = null; }
      if (m.flag === 'q') { b[m.from - 1] = b[m.from - 4]; b[m.from - 4] = null; }
      if (p === 'K') this.rok = this.rok.replace(/[KQ]/g, '');
      if (p === 'k') this.rok = this.rok.replace(/[kq]/g, '');
      for (const s of [m.from, m.to]) if (ROK_HAKKI[s]) this.rok = this.rok.replace(ROK_HAKKI[s], '');
      this.ep = m.flag === 'b' ? (m.from + m.to) >> 1 : -1;
      this.yarim = p.toLowerCase() === 'p' || u.alinan ? 0 : this.yarim + 1;
      if (us === 'b') this.tam++;
      this.sira = us === 'w' ? 'b' : 'w';
      this.gecmis.push(u);
      this.anahtarlar.push(this.anahtar());
      this._yasal = null;
    }

    _geri() {
      const u = this.gecmis.pop();
      if (!u) return null;
      const b = this.b, m = u.m;
      this.anahtarlar.pop();
      this.sira = this.sira === 'w' ? 'b' : 'w';
      b[m.from] = u.tas;
      b[m.to] = null;
      if (u.alinan) b[u.capSq] = u.alinan;
      if (m.flag === 'k') { b[m.from + 3] = b[m.from + 1]; b[m.from + 1] = null; }
      if (m.flag === 'q') { b[m.from - 4] = b[m.from - 1]; b[m.from - 1] = null; }
      this.rok = u.rok; this.ep = u.ep; this.yarim = u.yarim; this.tam = u.tam;
      this._yasal = null;
      return u;
    }

    hamleler() {
      if (this._yasal) return this._yasal;
      const us = this.sira, them = us === 'w' ? 'b' : 'w', out = [];
      for (const m of this._ham()) {
        this._yap(m);
        const k = this.sah(us);
        if (!this.tehdit(k, them)) out.push(m);
        this._geri();
      }
      return (this._yasal = out);
    }

    san(m) {
      const b = this.b, yasal = this.hamleler();
      let s;
      if (m.flag === 'k') s = 'O-O';
      else if (m.flag === 'q') s = 'O-O-O';
      else {
        const p = b[m.from], t = p.toLowerCase(), alma = !!b[m.to] || m.flag === 'e';
        if (t === 'p') {
          s = (alma ? FILES[m.from & 7] + 'x' : '') + kare(m.to) + (m.promo ? '=' + m.promo.toUpperCase() : '');
        } else {
          s = t.toUpperCase();
          const ayni = yasal.filter((o) => o.to === m.to && o.from !== m.from && b[o.from] === p);
          if (ayni.length) {
            const sutun = ayni.some((o) => (o.from & 7) === (m.from & 7));
            const satir = ayni.some((o) => o.from >> 3 === m.from >> 3);
            if (!sutun) s += FILES[m.from & 7];
            else if (!satir) s += (m.from >> 3) + 1;
            else s += kare(m.from);
          }
          s += (alma ? 'x' : '') + kare(m.to);
        }
      }
      this._yap(m);
      if (this.sahta()) s += this.hamleler().length ? '+' : '#';
      this._geri();
      return s;
    }

    bul(uci) {
      const from = no(uci.slice(0, 2)), to = no(uci.slice(2, 4)), pr = uci[4] || undefined;
      return this.hamleler().find((m) => m.from === from && m.to === to && m.promo === pr) || null;
    }

    // UCI ("e2e4", "e7e8q") ile hamle oyna; başarılıysa kayıt döner
    oyna(uci) {
      const m = this.bul(uci);
      if (!m) return null;
      const san = this.san(m), c = this.sira;
      this._yap(m);
      const u = this.gecmis[this.gecmis.length - 1];
      const k = { uci, san, from: m.from, to: m.to, flag: m.flag, promo: m.promo, renk: c, alinan: u.alinan };
      this.kayit.push(k);
      return k;
    }

    geriAl() {
      if (!this.kayit.length) return null;
      this._geri();
      return this.kayit.pop();
    }

    yetersiz() {
      const kalan = [];
      for (let s = 0; s < 64; s++) {
        const p = this.b[s];
        if (p && p.toLowerCase() !== 'k') kalan.push([p.toLowerCase(), s]);
      }
      if (!kalan.length) return true;
      if (kalan.length === 1 && 'nb'.includes(kalan[0][0])) return true;
      if (kalan.every(([t]) => t === 'b')) {
        const renkler = new Set(kalan.map(([, s]) => ((s & 7) + (s >> 3)) & 1));
        return renkler.size === 1;
      }
      return false;
    }

    tekrar() {
      const a = this.anahtarlar[this.anahtarlar.length - 1];
      return this.anahtarlar.filter((x) => x === a).length >= 3;
    }

    // null = oyun sürüyor; yoksa {sonuc:'1-0'|'0-1'|'1/2-1/2', neden}
    durum() {
      if (!this.hamleler().length) {
        if (this.sahta()) return { sonuc: this.sira === 'w' ? '0-1' : '1-0', neden: 'mat' };
        return { sonuc: '1/2-1/2', neden: 'pat' };
      }
      if (this.yetersiz()) return { sonuc: '1/2-1/2', neden: 'yetersiz' };
      if (this.yarim >= 100) return { sonuc: '1/2-1/2', neden: 'elli' };
      if (this.tekrar()) return { sonuc: '1/2-1/2', neden: 'tekrar' };
      return null;
    }

    perft(d) {
      if (d === 0) return 1;
      let n = 0;
      for (const m of this.hamleler()) { this._yap(m); n += this.perft(d - 1); this._geri(); }
      return n;
    }
  }

  G.Satranc = { Oyun, BASLANGIC, kare, no, renk };
})(typeof window !== 'undefined' ? window : globalThis);
