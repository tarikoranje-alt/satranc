#!/bin/bash
# motor/ klasöründe eksik olan satranç motorlarını kendi kaynaklarından derler.
# Gerekenler: git, make, g++, curl (Stockfish'in sinir ağını indirir)
set -e
D=$(cd "$(dirname "$0")" && pwd); mkdir -p "$D/motor"
[ -x "$D/motor/stockfish" ] && [ -x "$D/motor/fairy-stockfish" ] && exit 0
for k in git make g++ curl; do command -v $k >/dev/null || { echo "Satranç motorunu derlemek için '$k' gerekli." >&2; exit 1; }; done
G=$(mktemp -d "${TMPDIR:-/var/tmp}/satranc-motor.XXXXXX"); trap 'rm -rf "$G"' EXIT
# iş sayısı: çekirdek kadar, ama iş başına yaklaşık 700 MB boş bellek olsun
B=$(awk '/MemAvailable/{print int($2/700000)}' /proc/meminfo); J=$(nproc); [ "$B" -lt "$J" ] && J=$B; [ "$J" -lt 1 ] && J=1
derle() { # ad, adres, dal, make seçenekleri
  [ -x "$D/motor/$1" ] && return 0
  echo "» $5"
  git clone -q --depth 1 ${3:+-b "$3"} "$2" "$G/$1"
  nice make -C "$G/$1/src" -j"$J" build $4 >"$G/$1.log" 2>&1 || { tail -n 15 "$G/$1.log" >&2; exit 1; }
  strip "$G/$1/src/stockfish"
  install -m755 "$G/$1/src/stockfish" "$D/motor/$1"
}
case $(uname -m) in aarch64) FA=armv8;; x86_64) FA=x86-64-modern;; *) FA=general-64;; esac
derle stockfish https://github.com/official-stockfish/Stockfish sf_17.1 "ARCH=native" "Stockfish derleniyor, birkaç dakika sürebilir"
derle fairy-stockfish https://github.com/fairy-stockfish/Fairy-Stockfish "" "ARCH=$FA largeboards=yes" "Özel mod motoru derleniyor"
