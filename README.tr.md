# Satranç

[English](README.md)

Bilgisayara karşı oynanan masaüstü satranç uygulaması. GTK 4 ve WebKit ile Linux için yazıldı, internetsiz çalışır.

- 400 Elo'dan tam güce kadar on seviye rakip (Stockfish)
- İpucu, hamle geri alma, değerlendirme çubuğu ve oyunu baştan inceleme
- **Özel satranç:** kendi taşlarını tasarla, 4×4'ten 12×10'a kadar tahta diz, Fairy-Stockfish'e karşı oyna

## Kurulum

Gerekenler: Python 3, PyGObject, GTK 4, WebKitGTK 6.0.

Motorlar bu depoda yok. Kaynaklarından derleyip `motor/` klasörüne şu adlarla koy:

| Dosya | Kaynak | Not |
| --- | --- | --- |
| `motor/stockfish` | [Stockfish 17.1](https://github.com/official-stockfish/Stockfish) | |
| `motor/fairy-stockfish` | [Fairy-Stockfish](https://github.com/fairy-stockfish/Fairy-Stockfish) | `largeboards=yes` ile derlenmeli |

Sonra:

```
./install.sh
```

Uygulama menüsünde "Satranç" olarak görünür.

## Dosyalar

- `satranc.py`: pencere ve motorlarla konuşan bölüm
- `web/kurallar.js`: satranç kuralları
- `web/uygulama.js`: normal oyun
- `web/ozel.js`: taş ve tahta atölyesi
- `dev/perft.js`: kural motorunun doğruluk testi

## Başkalarının emeği

- Taş çizimleri (`web/tas/`): Colin M.L. Burnett, [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/)
- Stockfish ve Fairy-Stockfish: GPL-3.0, kendi depolarından indirilir
