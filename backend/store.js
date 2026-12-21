import fs from "node:fs";
import path from "node:path";

export const DATA = path.resolve(process.env.DATA_DIR || "data");
export const AUDIO = path.join(DATA, "audio");
fs.mkdirSync(AUDIO, { recursive: true });
const file = path.join(DATA, "db.json");
let db = { tracks: {}, playlists: [{ id: "inbox", name: "Входящие", trackIds: [] }], liked: [], ownerChatId: null, ownerName: "", botOffset: 0 };
try { db = { ...db, ...JSON.parse(fs.readFileSync(file, "utf8")) }; } catch {}
if (!Array.isArray(db.playlists)) db.playlists = [];
if (!db.playlists.some(p => p.id === "inbox")) db.playlists.unshift({ id: "inbox", name: "Входящие", trackIds: [] });
if (!db.tracks || Array.isArray(db.tracks)) db.tracks = {};
if (!Array.isArray(db.liked)) db.liked = [];
export const state = () => db;
export function save() {
  const tmp = file + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, file);
}
