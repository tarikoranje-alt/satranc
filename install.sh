#!/bin/bash
# Satranç uygulamasını uygulama menüsüne ekler.
set -e
D=$(cd "$(dirname "$0")" && pwd)
APPS=~/.local/share/applications
ICONS=~/.local/share/icons/hicolor/scalable/apps
mkdir -p "$APPS" "$ICONS" ~/.local/bin
"$D/motor-derle.sh"   # motorlar yoksa derler
chmod +x "$D/satranc.py"
cp "$D/icon.svg" "$ICONS/dev.tarik.Satranc.svg"
ln -sf "$D/satranc.py" ~/.local/bin/satranc
cat > "$APPS/dev.tarik.Satranc.desktop" <<E
[Desktop Entry]
Type=Application
Name=Satranç
GenericName=Satranç oyunu
Comment=Stockfish botuna karşı satranç oyna
Exec=python3 $D/satranc.py
Icon=dev.tarik.Satranc
Terminal=false
Categories=Game;BoardGame;
Keywords=satranç;satranc;chess;stockfish;bot;
StartupNotify=true
StartupWMClass=dev.tarik.Satranc
E
update-desktop-database "$APPS" 2>/dev/null || true
# simge önbelleği tutma: eskiyince yeni simgeleri gizliyor
rm -f ~/.local/share/icons/hicolor/icon-theme.cache; touch ~/.local/share/icons/hicolor
echo "kuruldu: uygulama menüsünde 'Satranç'"
