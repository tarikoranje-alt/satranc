# Satranç

[Türkçe](README.tr.md)

A desktop chess app for playing against the computer ("satranç" is Turkish for chess). Built for Linux with GTK 4 and WebKit, and works offline. The interface is in Turkish.

- Ten opponent levels, from 400 Elo up to full strength (Stockfish)
- Hints, takebacks, an evaluation bar and full game review
- **Custom chess:** design your own pieces, set up boards from 4×4 to 12×10, and play them against Fairy-Stockfish

## Installation

Requirements: Python 3, PyGObject, GTK 4, WebKitGTK 6.0.

The engines are not included in this repository. Build them from source and place them in the `motor/` folder under these names:

| File | Source | Note |
| --- | --- | --- |
| `motor/stockfish` | [Stockfish 17.1](https://github.com/official-stockfish/Stockfish) | |
| `motor/fairy-stockfish` | [Fairy-Stockfish](https://github.com/fairy-stockfish/Fairy-Stockfish) | must be built with `largeboards=yes` |

Then run:

```
./install.sh
```

The app appears in your application menu as "Satranç".

## Files

- `satranc.py`: the window and communication with the engines
- `web/kurallar.js`: chess rules
- `web/uygulama.js`: standard game
- `web/ozel.js`: piece and board editor
- `dev/perft.js`: correctness test for the rules engine

## Credits

- Piece artwork (`web/tas/`): Colin M.L. Burnett, [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/)
- Stockfish and Fairy-Stockfish: GPL-3.0, downloaded from their own repositories
