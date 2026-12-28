
import "dotenv/config";
import express from "express";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { state, save, AUDIO, getUser } from "./store.js";
import { startBot, botStatus } from "./bot.js";

const app = express();
app.use(express.json({ limit: "1mb" }));

app.get("/api/health", (_req, res) =>
  res.json({ ok: true, version: "4.1", bot: botStatus() })
);

app.get("/api/bot/status", (_req, res) =>
  res.json(botStatus())
);

// Проверка подписи Telegram Mini App
function telegramUser(initData) {
  const p = new URLSearchParams(initData);
  const hash = p.get("hash") || "";
  p.delete("hash");
  const check = [...p].map(([k, v]) => `${k}=${v}`).sort().join("\n");
  const secret = crypto.createHmac("sha256", "WebAppData").update(process.env.BOT_TOKEN?.trim() || "").digest();
  const sign = crypto.createHmac("sha256", secret).update(check).digest("hex");
  if (!process.env.BOT_TOKEN || hash.length !== sign.length || !crypto.timingSafeEqual(Buffer.from(hash), Buffer.from(sign))) return null;
  if (Date.now() / 1000 - Number(p.get("auth_date")) > 7 * 86400) return null;
  try { return JSON.parse(p.get("user")); } catch { return null; }
}
const byKey = (key) => key && Object.values(state().users).find((u) => u.key === key);

function auth(req, res, next) {
  const [type, ...rest] = (req.headers.authorization || "").split(" ");
  const value = rest.join(" ");
  if (type === "tma") {
    const tg = telegramUser(value);
    if (tg?.id) { req.user = getUser(String(tg.id), [tg.first_name, tg.last_name].filter(Boolean).join(" ")); save(); }
  } else if (type === "key") req.user = byKey(value);
  if (!req.user) return res.status(401).json({ error: "Открой TeleMusic через бота: отправь ему /start" });
  next();
}

app.get("/api/state", auth, (req, res) => {
  const u = req.user;
  res.json({
    tracks: Object.values(u.tracks).sort((a, b) => b.date - a.date),
    playlists: u.playlists,
    liked: u.liked,
    streamKey: u.key,
    bot: { ...botStatus(), ownerConnected: true, ownerName: u.name || "" }
  });
});

app.delete("/api/tracks/:id", auth, (req, res) => {
  const u = req.user;
  const { id } = req.params;
  if (!Object.hasOwn(u.tracks, id)) return res.status(404).json({ error: "Трек не найден" });
  const { fileName } = u.tracks[id];
  delete u.tracks[id];
  u.liked = u.liked.filter((x) => x !== id);
  u.playlists.forEach((p) => { p.trackIds = p.trackIds.filter((x) => x !== id); });
  save();
  // Файл стираем, только если его нет ни у кого из пользователей
  const used = Object.values(state().users).some((x) => Object.values(x.tracks).some((t) => t.fileName === fileName));
  if (!used) fs.rmSync(path.join(AUDIO, path.basename(fileName)), { force: true });
  res.json({ ok: true });
});

app.put("/api/state", auth, (req, res) => {
  const db = req.user;
  const { playlists, liked } = req.body || {};

  if (Array.isArray(playlists)) {
    db.playlists = playlists.slice(0, 200).map(p => ({
      id: String(p.id).slice(0, 50),
      name: String(p.name).slice(0, 60),
      trackIds: (p.trackIds || []).slice(0, 20000).map(String)
    }));
  }

  if (Array.isArray(liked)) {
    db.liked = liked.slice(0, 20000).map(String);
  }

  save();
  res.json({ ok: true });
});

app.get("/api/stream/:id", (req, res) => {
  const user = byKey(String(req.query.key || ""));
  const track = user && Object.hasOwn(user.tracks, req.params.id) ? user.tracks[req.params.id] : null;

  if (!track?.fileName) {
    return res.status(404).json({ error: "Аудиофайл не найден" });
  }

  const file = path.join(AUDIO, path.basename(track.fileName));

  if (!fs.existsSync(file)) {
    return res.status(404).json({ error: "Файл отсутствует на диске" });
  }

  res.setHeader("Content-Type", track.mime || "audio/mpeg");
  res.setHeader("Accept-Ranges", "bytes");

  const stat = fs.statSync(file);
  const range = req.headers.range;

  if (range) {
    const [startText, endText] = range.replace(/bytes=/, "").split("-");
    const start = Number(startText);
    const end = endText
      ? Math.min(Number(endText), stat.size - 1)
      : stat.size - 1;

    if (
      !Number.isInteger(start) ||
      start < 0 ||
      start >= stat.size ||
      end < start
    ) {
      return res.status(416).end();
    }

    res.status(206).setHeader(
      "Content-Range",
      `bytes ${start}-${end}/${stat.size}`
    );

    res.setHeader("Content-Length", end - start + 1);

    fs.createReadStream(file, { start, end }).pipe(res);
  } else {
    res.setHeader("Content-Length", stat.size);
    fs.createReadStream(file).pipe(res);
  }
});

const dist = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "dist"
);

if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get("*", (_req, res) =>
    res.sendFile(path.join(dist, "index.html"))
  );
}

const PORT = Number(process.env.PORT || 3001);

app.listen(PORT, "0.0.0.0", () => {
  console.log(`TeleMusic открыт на порту ${PORT}`);
  startBot();
});
