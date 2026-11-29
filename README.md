# RUNTUH — Bangun, Uji, Runtuhkan

[![RUNTUH](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/competitions/best-physics-sandbox-game-20261129-0300)
[![Rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/kitulaja7/runtuh/rank.svg)](https://make.fun/competitions/best-physics-sandbox-game-20261129-0300)
[![Reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/kitulaja7/runtuh/reward.svg)](https://make.fun/competitions/best-physics-sandbox-game-20261129-0300)

Game sandbox fisika 2D berbahasa Indonesia, dimainkan di browser desktop
dengan keyboard + mouse. Pemain membangun struktur dari balok, batang,
tali, roda, balon, dan pemberat — lalu mengujinya sampai runtuh: gempa,
bola penghancur, angin, truk beban, dan bom. Lalu perbaiki dan coba lagi.

## Cara main

- **Bangun:** pilih material (Kayu / Baja / Beton / Tali), seret di kanvas
  untuk memasang batang; klik untuk kotak, roda, balon, pemberat.
  Snap grid 20px, zoom dengan scroll, geser kamera dengan seret kanan.
- **Uji:** tekan **UJI** (Spasi). Simulasi berjalan; alat uji di toolbar
  kiri bisa dipakai kapan pun. Ctrl+Z undo, Ctrl+Y redo.
- **Misi (6):** Menara Tahan Gempa, Jembatan Tahan Truk, Ketapel Tepat
  Sasaran, Menara Tertinggi (20 batang), Runtuhkan Menara Musuh,
  Gantung Beban 500 kg. Plus mode Sandbox Bebas.
- **Room (3):** Lapangan, Jembatan (jurang 9 m), Menara (menara musuh).

## Mesin fisika — ditulis dari nol, tanpa library luar

Verlet points + constraints (batang, tali), lingkaran + kotak, gravitasi,
tabrakan tanah dan antar lingkaran, gesekan, massa per material, dan
batang yang **putus** saat tegangannya melewati kekuatan materialnya.
Batang yang hampir putus berubah warna kuning → merah, jadi pemain
bisa membaca struktur sebelum runtuh.

## Struktur source

- `game/src/physics.js` — mesin verlet (titik, constraint, tabrakan, ledakan)
- `game/src/parts.js` — material + bagian (balok, kotak, tali, roda, balon, pemberat)
- `game/src/rooms.js` — data 3 room/arena
- `game/src/missions.js` — logika 6 misi (target, lulus/gagal, skor, bintang)
- `game/src/tools.js` — alat uji (gempa, bola penghancur, angin, truk, bom)
- `game/src/render.js` — gambar canvas (tekstur material, tegangan, partikel)
- `game/src/input.js` — mouse + keyboard (seret, snap, zoom/pan, undo/redo)
- `game/src/audio.js` — suara WebAudio disintesis (tanpa file audio)
- `game/src/main.js` — loop + state + wiring
- `game/src/shots.js` — adegan screenshot deterministik (`?shot=`)

## Jalankan

```sh
node serve.ts
# buka http://localhost:8080
```

Serahkan entry (di luar grader, `MAKEFUN_OUTPUT_DIR` menggantikan `/output`):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Lisensi: MIT (lihat `LICENSE`).
