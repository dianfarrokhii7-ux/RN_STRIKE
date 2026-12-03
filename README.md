# RN STRIKE

A browser FPS prototype built around your supplied GLB assets. Three.js and GLTFLoader are served locally from the installed npm dependency (no runtime jsDelivr import). Includes:
- Dust2 map and low-poly soldier model
- M4 first-person weapon pack with Draw / Reload / Fire / Holster clips
- Offline mode with bot opponents
- Online rooms using Socket.IO (server-authoritative player positions and hit events)
- RN GROUP (blue) vs STRIKE GROUP (red)
- Keyboard + mouse controls, touch controls, scoreboard, kill feed, responsive HUD

## Run locally
Requires Node.js 20+. Run `npm install` to install Express, Socket.IO and Three.js. The browser loads Three.js locally from the same server.

```bash
npm install
npm start
```
Open http://localhost:3000

## Deploy to Render
1. Push this folder to a GitHub repository.
2. In Render choose **New + → Blueprint**, connect the repo and deploy `render.yaml`.
3. Render will install dependencies and start the Socket.IO server.

## Controls
- WASD: move | Mouse: look | Left click: fire | R: reload | 1 / 2: switch M4A1 / HK G3 | Shift: sprint
- Esc: release mouse
- Mobile: left joystick to move, drag right side to look, FIRE / RELOAD buttons
- `F` toggles fullscreen

## Notes
This is a playable foundation, not a finished competitive production game. Online play requires a deployed Node service (static-only hosting cannot run Socket.IO). For public competitive matchmaking, add persistent accounts, anti-cheat validation, server-side physics and authoritative hit detection. The current online mode supports room-based real-time sessions with lightweight server validation. Use the supplied assets only where you have the rights to publish them.
