
import "dotenv/config";
import express from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { state, save, AUDIO } from "./store.js";
import { startBot, botStatus } from "./bot.js";

const app = express();
app.use(express.json({ limit: "1mb" }));

app.get("/api/health", (_req, res) =>
  res.json({ ok: true, bot: botStatus() })
);

app.get("/api/bot/status", (_req, res) =>
  res.json(botStatus())
);

app.get("/api/state", (_req, res) => {
  const db = state();
  res.json({
    tracks: Object.values(db.tracks).sort((a, b) => b.date - a.date),
    playlists: db.playlists || [],
    liked: db.liked || [],
    bot: botStatus()
  });
});

app.put("/api/state", (req, res) => {
  const db = state();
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
  const track = state().tracks[req.params.id];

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
