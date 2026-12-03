# RN STRIKE — Early Access Demo v0.1
CS-style tactical FPS in the browser (Three.js). **RN GROUP** vs **STRIKE GROUP**, map: de_dust2.

## Modes
- **Offline** – 5v5 with bots (auto-generated navigation grid from the map).
- **Online** – peer-to-peer via WebRTC (PeerJS). One player clicks *HOST* and shares the room code; others click *JOIN*. Teams auto-balance.

## Deploy on GitHub Pages
1. Create a repo, upload everything in this folder (keep `assets/`).
2. Settings → Pages → Deploy from branch → `main` / root.
3. Open `https://<user>.github.io/<repo>/`

Local test: `python3 -m http.server` then open http://localhost:8000

## Controls
WASD move · Shift walk · Space jump · Mouse aim/fire · R reload · Tab scoreboard

## Tuning (top of game.js)
`SOLDIER_YAW_FIX` (rotate bot models), `VM_YAW_FIX` / `VM_OFFSET` (first-person M4 alignment), `MAP_SCALE`, `TARGET` (kills to win).

## Roadmap
Bomb plant/defuse, round economy, weapon switching (HK G3 model already included), crouch, dedicated server, voice/chat.
