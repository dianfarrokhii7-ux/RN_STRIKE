import express from "express";
import http from "http";
import { Server } from "socket.io";
import path from "path";
import { fileURLToPath } from "url";
import crypto from "crypto";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" }, pingInterval: 10000, pingTimeout: 20000 });
// Serve Three.js and its GLTFLoader from the installed npm package.
app.use("/vendor", express.static(path.join(__dirname, "node_modules/three/build"), { maxAge: "1d" }));
app.get("/vendor/GLTFLoader.js", (_req, res) => {
  res.sendFile(path.join(__dirname, "node_modules/three/examples/jsm/loaders/GLTFLoader.js"));
});
app.use(express.static(path.join(__dirname, "public"), { maxAge: "1h" }));
app.get("/health", (_req, res) => res.json({ ok: true, game: "RN STRIKE" }));
app.get("/api/status", (_req, res) => res.json({ online: true, players: io.engine.clientsCount }));

const rooms = new Map();
const cleanName = (s) => String(s || "PLAYER").replace(/[<>]/g, "").trim().slice(0, 16) || "PLAYER";
const spawn = (team) => ({ x: team === "RN GROUP" ? -8 : 8, y: 1.7, z: (Math.random() - .5) * 8, ry: team === "RN GROUP" ? Math.PI/2 : -Math.PI/2 });

io.on("connection", socket => {
  socket.on("join", ({ room = "PUBLIC", name, team } = {}) => {
    room = String(room).toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 16) || "PUBLIC";
    socket.data.room = room;
    socket.data.name = cleanName(name);
    socket.data.team = team === "STRIKE GROUP" ? "STRIKE GROUP" : "RN GROUP";
    socket.data.hp = 100;
    socket.join(room);
    if (!rooms.has(room)) rooms.set(room, new Map());
    const members = rooms.get(room);
    const player = { id: socket.id, name: socket.data.name, team: socket.data.team, ...spawn(socket.data.team), hp: 100, kills: 0, deaths: 0 };
    members.set(socket.id, player);
    socket.emit("joined", { id: socket.id, players: [...members.values()] });
    socket.to(room).emit("playerJoined", player);
    io.to(room).emit("roomCount", members.size);
  });

  socket.on("move", p => {
    const room = socket.data.room, members = rooms.get(room), me = members?.get(socket.id);
    if (!me || !p || ![p.x,p.y,p.z,p.ry].every(Number.isFinite)) return;
    me.x = Math.max(-28, Math.min(28, p.x));
    me.y = Math.max(0, Math.min(4, p.y));
    me.z = Math.max(-32, Math.min(32, p.z));
    me.ry = p.ry;
    socket.to(room).emit("playerMoved", { id: socket.id, x: me.x, y: me.y, z: me.z, ry: me.ry });
  });

  socket.on("shot", ({ targetId } = {}) => {
    const room = socket.data.room, members = rooms.get(room), me = members?.get(socket.id), target = members?.get(targetId);
    if (!me || !target || target.team === me.team) return;
    target.hp = Math.max(0, target.hp - 34);
    io.to(room).emit("playerHit", { id: targetId, hp: target.hp, by: socket.id });
    if (target.hp <= 0) {
      me.kills++;
      target.deaths++;
      target.hp = 100;
      Object.assign(target, spawn(target.team));
      io.to(room).emit("playerKilled", { killer: me.id, victim: target.id, killerName: me.name, victimName: target.name, players: [...members.values()] });
    }
  });

  socket.on("disconnect", () => {
    const room = socket.data.room, members = rooms.get(room);
    if (members) {
      members.delete(socket.id);
      socket.to(room).emit("playerLeft", socket.id);
      io.to(room).emit("roomCount", members.size);
      if (!members.size) rooms.delete(room);
    }
  });
});

const port = process.env.PORT || 3000;
server.listen(port, "0.0.0.0", () => console.log(`RN STRIKE running on ${port}`));
