import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
export const DATA = path.resolve(ROOT, process.env.DATA_DIR || "data");
export const AUDIO = path.join(DATA, "audio");
fs.mkdirSync(AUDIO, { recursive: true });
const file = path.join(DATA, "db.json");

let db = { users: {}, botOffset: 0 };
try {
  db = JSON.parse(fs.readFileSync(file, "utf8"));
} catch (e) {
  // Нет файла — первый запуск. Повреждённую базу нельзя молча заменять пустой.
  if (e.code !== "ENOENT") throw new Error(`База ${file} повреждена, восстанови её из ${file}.bak: ${e.message}`);
}
// Резервная копия при каждом запуске
if (fs.existsSync(file)) fs.copyFileSync(file, file + ".bak");

export const state = () => db;
export function save() {
  fs.writeFileSync(file + ".tmp", JSON.stringify(db, null, 2));
  fs.renameSync(file + ".tmp", file);
}

export function getUser(id, name) {
  const u = (db.users[id] ??= { tracks: {}, playlists: [], liked: [], key: crypto.randomBytes(24).toString("hex") });
  if (name) u.name = name;
  if (!u.playlists.some((p) => p.id === "inbox")) u.playlists.unshift({ id: "inbox", name: "Входящие", trackIds: [] });
  return u;
}

// Перенос старой базы с одним владельцем
if (!db.users) {
  if (fs.existsSync(file)) fs.copyFileSync(file, path.join(DATA, "db.v1.json"));
  const old = db;
  db = { users: {}, botOffset: old.botOffset || 0 };
  if (old.ownerChatId) {
    Object.assign(getUser(old.ownerChatId, old.ownerName), { tracks: old.tracks || {}, playlists: old.playlists || [], liked: old.liked || [] });
    getUser(old.ownerChatId);
  } else if (Object.keys(old.tracks || {}).length) db.orphan = old;
  save();
}
