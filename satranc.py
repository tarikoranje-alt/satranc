#!/usr/bin/env python3
"""Satranç: Stockfish'e karşı oyna (GTK4 + WebKit penceresi).

Tahta, kurallar ve arayüz web/ klasöründe (HTML/JS). Bu dosya pencereyi açar,
Stockfish motorunu (motor/stockfish, açık kaynak) arka planda çalıştırır ve
JS ile motor arasında köprü kurar. Oyun durumu ~/.local/share/satranc/ içinde saklanır.

Test için ortam değişkenleri:
  SAT_DATA=klasör   kayıt klasörü (gerçek kaydı bozmamak için)
  SAT_SHOT=x.png    SAT_SHOT_DELAY sn sonra ekran görüntüsü alıp çıkar
  SAT_JS='...'      görüntüden önce çalıştırılacak JS (sonucu yazdırılır)
  SAT_JS_DELAY=sn   SAT_JS ile görüntü arasındaki bekleme
"""
import json
import os
import queue
import subprocess
import sys
import threading

import gi

gi.require_version("Gdk", "4.0")
gi.require_version("Gtk", "4.0")
gi.require_version("WebKit", "6.0")
from gi.repository import Gdk, Gio, GLib, Gtk, WebKit  # noqa: E402

APP_ID = "dev.tarik.Satranc"
D = os.path.dirname(os.path.realpath(__file__))
WEB = os.path.join(D, "web")
MOTOR = os.path.join(D, "motor", "stockfish")
FAIRY = os.path.join(D, "motor", "fairy-stockfish")
DATA = os.environ.get("SAT_DATA") or os.path.join(GLib.get_user_data_dir(), "satranc")
DURUM = os.path.join(DATA, "durum.json")
OZEL = os.path.join(DATA, "ozel.json")  # özel taşlar, dizilimler, özel oyun
TEST = bool(os.environ.get("SAT_SHOT"))
BG = "#262421"


class Motor:
    """Tek bir UCI motor süreci (Stockfish ya da Fairy-Stockfish); istekler sırayla işlenir,
    cevaplar geri çağrıyla ana döngüye döner. Fairy için özel varyant (ini) yüklenebilir."""

    def __init__(self, yol, cevap):
        self.yol = yol
        self.cevap = cevap  # (dict) -> None, ana döngüde çağrılır
        self.q = queue.Queue()
        self.p = None
        self.ayar = {}
        self.varyant = None
        threading.Thread(target=self._calis, daemon=True).start()

    def _yaz(self, s):
        self.p.stdin.write(s + "\n")
        self.p.stdin.flush()

    def _satir(self):
        line = self.p.stdout.readline()
        if not line:
            raise RuntimeError("motor kapandı")
        return line.strip()

    def _bekle(self, bas):
        while True:
            line = self._satir()
            if line.startswith(bas):
                return line

    def _hazir(self):
        self._yaz("isready")
        self._bekle("readyok")

    def _ac(self):
        self.p = subprocess.Popen([self.yol], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                  stderr=subprocess.DEVNULL, text=True, bufsize=1)
        self._yaz("uci")
        self._bekle("uciok")
        self._yaz("setoption name Threads value 2")
        self._yaz("setoption name Hash value 64")
        self._hazir()
        self.ayar = {}
        self.varyant = None

    def _set(self, ad, deger):
        if self.ayar.get(ad) != deger:
            self._yaz(f"setoption name {ad} value {deger}")
            self.ayar[ad] = deger

    def _calis(self):
        while True:
            is_ = self.q.get()
            try:
                if not self.p or self.p.poll() is not None:
                    self._ac()
                sonuc = self._isle(is_)
            except Exception as e:  # motor çöktüyse bir sonraki istekte yeniden açılır
                print("motor hatası:", e, file=sys.stderr)
                try:
                    self.p.kill()
                except Exception:
                    pass
                self.p = None
                sonuc = {"hata": str(e)}
            sonuc["id"] = is_.get("id")
            sonuc.setdefault("op", is_.get("op"))
            GLib.idle_add(self.cevap, sonuc)

    def _varyant_yukle(self, v):
        if not v or v.get("ad") == self.varyant:
            return
        ad = "".join(ch for ch in v["ad"] if ch.isalnum())
        klasor = os.path.join(DATA, "varyantlar")
        os.makedirs(klasor, exist_ok=True)
        yol = os.path.join(klasor, ad + ".ini")
        with open(yol, "w", encoding="utf-8") as f:
            f.write(v["ini"])
        # eski varyant dosyalarını temizle (son 10 kalsın)
        dosyalar = sorted((os.path.join(klasor, x) for x in os.listdir(klasor)), key=os.path.getmtime)
        for x in dosyalar[:-10]:
            try:
                os.remove(x)
            except OSError:
                pass
        self._yaz(f"setoption name VariantPath value {yol}")
        self._yaz(f"setoption name UCI_Variant value {ad}")
        self._hazir()
        self._yaz("ucinewgame")
        self._hazir()
        self.varyant = v["ad"]

    def _konum(self, is_):
        hamleler = " ".join(is_.get("hamleler") or [])
        self._yaz(f"position fen {is_['fen']}" + (f" moves {hamleler}" if hamleler else ""))

    def _kural(self, is_):
        """Yasal hamleler (go perft 1) + şah durumu ve güncel FEN (d komutu)."""
        self._konum(is_)
        self._yaz("go perft 1")
        yasal = []
        while True:
            line = self._satir()
            if line.startswith("Nodes searched"):
                break
            if ": " in line:
                m, n = line.split(": ", 1)
                if n.strip().isdigit() and " " not in m:
                    yasal.append(m)
        self._yaz("d")
        fen, sah = None, False
        while True:
            line = self._satir()
            if line.startswith("Fen:"):
                fen = line[4:].strip()
            elif line.startswith("Checkers:"):
                sah = bool(line[9:].strip())
                break
        return {"fen": fen, "yasal": yasal, "sah": sah}

    def _isle(self, is_):
        op = is_.get("op", "")
        self._varyant_yukle(is_.get("varyant"))
        if op in ("yeni", "ozel_yeni"):
            self._yaz("ucinewgame")
            self._hazir()
            return {}
        if op == "ozel_kural":
            return self._kural(is_)
        if op == "ozel_dogrula":
            # başlangıç dizilimi: sırası gelen tarafın hamlesi var mı, rakip şahta mı?
            r = self._kural(is_)
            p = is_["fen"].split()
            p[1] = "b" if p[1] == "w" else "w"
            if len(p) > 3:
                p[3] = "-"
            ters = self._kural({"fen": " ".join(p)})
            r["rakipSah"] = ters["sah"]
            return r
        # hamle (bot oynar) | analiz (tam güç: ipucu + değerlendirme)
        hamle = op in ("hamle", "ozel_hamle")
        if hamle and is_.get("elo"):
            self._set("Skill Level", 20)
            self._set("UCI_LimitStrength", "true")
            self._set("UCI_Elo", int(is_["elo"]))
        elif hamle:
            self._set("UCI_LimitStrength", "false")
            self._set("Skill Level", int(is_.get("skill", 20)))
        else:
            self._set("UCI_LimitStrength", "false")
            self._set("Skill Level", 20)
        self._set("MultiPV", 1)
        self._hazir()
        self._konum(is_)
        git = "go"
        if is_.get("derinlik"):
            git += f" depth {int(is_['derinlik'])}"
        git += f" movetime {int(is_.get('ms', 500))}"
        self._yaz(git)
        puan = None
        while True:
            parts = self._satir().split()
            if parts and parts[0] == "info" and "score" in parts:
                i = parts.index("score")
                if parts[i + 1] == "cp":
                    puan = {"cp": int(parts[i + 2])}
                elif parts[i + 1] == "mate":
                    puan = {"mat": int(parts[i + 2])}
            elif parts and parts[0] == "bestmove":
                en_iyi = parts[1] if len(parts) > 1 and parts[1] != "(none)" else None
                return {"en_iyi": en_iyi, "puan": puan}

    def iste(self, is_):
        self.q.put(is_)

    def kapat(self):
        if self.p and self.p.poll() is None:
            try:
                self._yaz("quit")
                self.p.wait(timeout=1)
            except Exception:
                self.p.kill()


class App(Gtk.Application):
    def __init__(self):
        super().__init__(application_id=APP_ID, flags=Gio.ApplicationFlags.NON_UNIQUE if TEST else Gio.ApplicationFlags.DEFAULT_FLAGS)
        self.win = None
        self.view = None
        self.motor = None
        self.fairy = None   # özel modda bot
        self.kural = None   # özel modda kurallar (yasal hamleler), bot düşünürken beklemesin

    def do_activate(self):
        if self.win:
            self.win.present()
            return
        os.makedirs(DATA, exist_ok=True)
        self.motor = Motor(MOTOR, self._motor_cevap)
        self.fairy = Motor(FAIRY, self._motor_cevap)
        self.kural = Motor(FAIRY, self._motor_cevap)

        self.win = Gtk.ApplicationWindow(application=self, title="Satranç")
        self.win.set_default_size(1240, 820)
        self.win.set_icon_name(APP_ID)

        ucm = WebKit.UserContentManager()
        ucm.register_script_message_handler("sat", None)
        ucm.connect("script-message-received::sat", self._mesaj)
        try:
            with open(DURUM, encoding="utf-8") as f:
                durum = f.read()
            json.loads(durum)
        except (OSError, ValueError):
            durum = "null"
        bas = f"window.SAT_DURUM = {durum}; window.SAT_OZEL = {self._oku(OZEL)}; window.SAT_MASAUSTU = true;"
        if TEST or os.environ.get("SAT_SESSIZ"):
            bas += " window.SAT_SESSIZ = true;"
        ucm.add_script(WebKit.UserScript.new(bas, WebKit.UserContentInjectedFrames.TOP_FRAME,
                                             WebKit.UserScriptInjectionTime.START, None, None))

        self.view = WebKit.WebView(user_content_manager=ucm)
        s = self.view.get_settings()
        s.set_allow_file_access_from_file_urls(True)
        s.set_enable_developer_extras(bool(os.environ.get("SAT_DEBUG")))
        s.set_enable_back_forward_navigation_gestures(False)
        bg = Gdk.RGBA()
        bg.parse(BG)
        self.view.set_background_color(bg)
        self.view.connect("context-menu", lambda *a: not os.environ.get("SAT_DEBUG"))
        self.view.load_uri("file://" + os.path.join(WEB, "index.html") + os.environ.get("SAT_Q", ""))
        self.win.set_child(self.view)
        self.win.connect("close-request", self._kapaniyor)

        if TEST:
            if os.environ.get("SAT_JS"):
                GLib.timeout_add(int(float(os.environ.get("SAT_SHOT_DELAY", "3")) * 1000), self._test_js)
            else:
                GLib.timeout_add(int(float(os.environ.get("SAT_SHOT_DELAY", "3")) * 1000), self._test_shot)
        self.win.present()

    # ---------- JS -> Python
    def _mesaj(self, _ucm, value):
        try:
            m = json.loads(value.to_json(0))
            if isinstance(m, str):  # JS tarafı JSON metni gönderiyor
                m = json.loads(m)
        except Exception:
            return
        op = m.get("op")
        if op in ("hamle", "analiz", "yeni"):
            self.motor.iste(m)
        elif op in ("ozel_hamle", "ozel_analiz", "ozel_yeni"):
            self.fairy.iste(m)
        elif op in ("ozel_kural", "ozel_dogrula"):
            self.kural.iste(m)
        elif op == "kaydet":
            self._kaydet(DURUM, m.get("veri"))
        elif op == "ozelKaydet":
            self._kaydet(OZEL, m.get("veri"))
        elif op == "baslik":
            self.win.set_title(m.get("metin") or "Satranç")
        elif op == "log":
            print("JS:", m.get("metin"), flush=True)

    @staticmethod
    def _oku(yol):
        try:
            with open(yol, encoding="utf-8") as f:
                metin = f.read()
            json.loads(metin)
            return metin
        except (OSError, ValueError):
            return "null"

    def _kaydet(self, yol, veri):
        tmp = yol + ".tmp"
        try:
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump(veri, f, ensure_ascii=False)
            os.replace(tmp, yol)
        except OSError as e:
            print("kaydedilemedi:", e, file=sys.stderr)

    # ---------- Python -> JS
    def _motor_cevap(self, sonuc):
        if self.view:
            self.view.evaluate_javascript(f"window.SAT && SAT.motorCevap({json.dumps(sonuc)})",
                                          -1, None, None, None, None, None)
        return False

    def _kapaniyor(self, *_):
        for m in (self.motor, self.fairy, self.kural):
            if m:
                m.kapat()
        return False

    def do_shutdown(self):
        for m in (self.motor, self.fairy, self.kural):
            if m:
                m.kapat()
        Gtk.Application.do_shutdown(self)

    # ---------- test
    def _test_js(self):
        def bitti(view, res):
            try:
                print("JS", view.evaluate_javascript_finish(res).to_string(), flush=True)
            except GLib.Error as e:
                print("JS HATA", e.message, flush=True)
            GLib.timeout_add(int(float(os.environ.get("SAT_JS_DELAY", "2")) * 1000), self._test_shot)
        self.view.evaluate_javascript(os.environ["SAT_JS"], -1, None, None, None, bitti)
        return False

    def _test_shot(self):
        def bitti(view, res):
            view.get_snapshot_finish(res).save_to_png(os.environ["SAT_SHOT"])
            print("SHOT", os.environ["SAT_SHOT"], flush=True)
            self.quit()
        self.view.get_snapshot(WebKit.SnapshotRegion.VISIBLE, WebKit.SnapshotOptions.NONE, None, bitti)
        return False


if __name__ == "__main__":
    sys.exit(App().run(sys.argv[:1]))
