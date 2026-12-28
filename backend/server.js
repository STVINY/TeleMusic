
import "dotenv/config";
import express from "express";
import fs from "node:fs";
import { Readable } from "node:stream";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { initStore, getUser, userByKey, update } from "./store.js";
import { startBot, botStatus, call } from "./bot.js";

const app = express();
app.use(express.json({ limit: "5mb" }));

app.get("/api/health", (_req, res) =>
  res.json({ ok: true, version: "4.2", bot: botStatus() })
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
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const auth = wrap(async (req, res, next) => {
  const [type, ...rest] = (req.headers.authorization || "").split(" ");
  const value = rest.join(" ");
  if (type === "tma") {
    const tg = telegramUser(value);
    if (tg?.id) { req.userId = String(tg.id); req.user = await getUser(req.userId); }
  } else if (type === "key") {
    const row = await userByKey(value);
    if (row) { req.userId = row.id; req.user = row.data; }
  }
  if (!req.user) return res.status(401).json({ error: "Открой TeleMusic через бота: отправь ему /start" });
  next();
});

// <audio> не умеет слать заголовки, поэтому в URL идёт временная подпись на один трек, а не ключ
const sign = (user, uid, id, exp) => crypto.createHmac("sha256", `${process.env.BOT_TOKEN}:${user.key}`).update(`${uid}:${id}:${exp}`).digest("hex");

app.get("/api/state", auth, (req, res) => {
  const u = req.user;
  const exp = (Math.floor(Date.now() / 43200000) + 2) * 43200;
  res.json({
    tracks: Object.values(u.tracks).sort((a, b) => b.date - a.date).map(({ fileName, ...t }) => ({
      ...t,
      stream: t.fileId ? `/api/stream/${encodeURIComponent(t.id)}?u=${req.userId}&exp=${exp}&sig=${sign(u, req.userId, t.id, exp)}` : null,
    })),
    playlists: u.playlists,
    liked: u.liked,
    bot: { ...botStatus(), ownerConnected: true, ownerName: u.name || "" },
  });
});

const cleanPlaylists = (list) => list.slice(0, 200).map((p) => ({
  id: String(p.id).slice(0, 50), name: String(p.name).slice(0, 60), trackIds: (p.trackIds || []).slice(0, 20000).map(String),
}));

app.put("/api/state", auth, wrap(async (req, res) => {
  const { playlists, liked } = req.body || {};
  await update(req.userId, (u) => {
    if (Array.isArray(playlists)) u.playlists = cleanPlaylists(playlists);
    if (Array.isArray(liked)) u.liked = liked.slice(0, 20000).map(String);
  });
  res.json({ ok: true });
}));

// Перенос резервной копии: только добавляет, ничего не удаляет
app.post("/api/import", auth, wrap(async (req, res) => {
  const { tracks, playlists, liked } = req.body || {};
  if (!Array.isArray(tracks) || !Array.isArray(playlists) || !Array.isArray(liked)) return res.status(400).json({ error: "Это не резервная копия TeleMusic" });
  await update(req.userId, (u) => {
    for (const t of tracks.slice(0, 20000)) {
      const id = String(t.id);
      if (!/^tg_[\w-]+$/.test(id)) continue;
      u.tracks[id] ??= { id, title: String(t.title), artist: String(t.artist), duration: Number(t.duration) || 0, size: Number(t.size) || 0, date: Number(t.date) || 0, chatTitle: "Telegram", mime: String(t.mime || "audio/mpeg"), fileId: t.fileId ? String(t.fileId) : undefined };
    }
    for (const p of cleanPlaylists(playlists)) {
      const own = u.playlists.find((x) => x.id === p.id);
      if (own) own.trackIds = [...new Set([...p.trackIds, ...own.trackIds])];
      else u.playlists.push(p);
    }
    u.liked = [...new Set([...u.liked, ...liked.map(String)])];
  });
  res.json({ ok: true });
}));

app.delete("/api/tracks/:id", auth, wrap(async (req, res) => {
  const { id } = req.params;
  const found = await update(req.userId, (u) => {
    if (!Object.hasOwn(u.tracks, id)) return false;
    delete u.tracks[id];
    u.liked = u.liked.filter((x) => x !== id);
    u.playlists.forEach((p) => { p.trackIds = p.trackIds.filter((x) => x !== id); });
    return true;
  });
  res.status(found ? 200 : 404).json(found ? { ok: true } : { error: "Трек не найден" });
}));

const paths = new Map(); // ссылки Telegram живут около часа; кеш только в памяти
async function filePath(fileId) {
  const hit = paths.get(fileId);
  if (hit && hit.until > Date.now()) return hit.path;
  const { file_path } = await call(process.env.BOT_TOKEN.trim(), "getFile", { file_id: fileId });
  paths.set(fileId, { path: file_path, until: Date.now() + 50 * 60000 });
  return file_path;
}
async function* slice(stream, start, end) {
  let pos = 0;
  for await (const chunk of stream) {
    const from = Math.max(start - pos, 0), to = Math.min(end + 1 - pos, chunk.length);
    pos += chunk.length;
    if (to > from) yield chunk.subarray(from, to);
    if (pos > end) return;
  }
}

app.get("/api/stream/:id", wrap(async (req, res) => {
  const { u: uid, exp, sig } = req.query;
  const { id } = req.params;
  if (!/^\d+$/.test(uid) || !(Number(exp) > Date.now() / 1000)) return res.status(403).end();
  const user = await getUser(uid);
  if (sig !== sign(user, uid, id, exp)) return res.status(403).end();
  const track = Object.hasOwn(user.tracks, id) ? user.tracks[id] : null;
  if (!track?.fileId) return res.status(404).json({ error: "Отправь этот трек боту ещё раз" });

  const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || "");
  const abort = new AbortController();
  res.on("close", () => abort.abort());
  const file = await fetch(`https://api.telegram.org/file/bot${process.env.BOT_TOKEN.trim()}/${await filePath(track.fileId)}`, {
    headers: range ? { Range: range[0] } : {}, signal: abort.signal,
  });
  if (!file.ok) { paths.delete(track.fileId); return res.status(502).json({ error: "Telegram не отдал файл" }); }

  res.set({ "Content-Type": track.mime, "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=3600" });
  let body = Readable.fromWeb(file.body);
  if (file.status === 206) {
    res.status(206).set({ "Content-Range": file.headers.get("content-range"), "Content-Length": file.headers.get("content-length") });
  } else if (range && track.size) {
    // Если Telegram проигнорировал Range, вырезаем нужный кусок из потока
    const start = Number(range[1]), end = Math.min(range[2] ? Number(range[2]) : track.size - 1, track.size - 1);
    if (start > end) return res.status(416).end();
    res.status(206).set({ "Content-Range": `bytes ${start}-${end}/${track.size}`, "Content-Length": end - start + 1 });
    body = Readable.from(slice(body, start, end), { objectMode: false });
  }
  body.on("error", () => res.destroy()).pipe(res);
}));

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

app.use((err, _req, res, _next) => {
  console.error("[api]", err.message);
  if (!res.headersSent) res.status(503).json({ error: "Сервис временно недоступен, попробуй ещё раз" });
});

await initStore();
const PORT = Number(process.env.PORT || 3001);

app.listen(PORT, "0.0.0.0", () => {
  console.log(`TeleMusic открыт на порту ${PORT}`);
  startBot();
});
