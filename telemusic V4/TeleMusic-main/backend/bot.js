import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { AUDIO, state, save, getUser } from "./store.js";

const API = "https://api.telegram.org/bot";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const QUOTA = Number(process.env.USER_QUOTA_MB || 1000) * 1024 * 1024;
let running = false;
let botInfo = null;

async function call(token, method, body) {
  const r = await fetch(`${API}${token}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body ?? {}),
    signal: AbortSignal.timeout(40000),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok || !data.ok) throw new Error(data.description || `Telegram API: ${r.status}`);
  return data.result;
}

function audioInfo(message) {
  const audio = message.audio;
  if (audio) return { file: audio, title: audio.title || audio.file_name || "Без названия", artist: audio.performer || "Неизвестный исполнитель", duration: audio.duration || 0 };
  const doc = message.document;
  if (doc && (/audio\//i.test(doc.mime_type || "") || /\.(mp3|m4a|aac|ogg|opus|flac|wav|wma)$/i.test(doc.file_name || ""))) {
    return { file: doc, title: (doc.file_name || "Без названия").replace(/\.[^.]+$/, ""), artist: "Неизвестный исполнитель", duration: 0 };
  }
  return null;
}

async function handleMessage(token, message) {
  if (message.chat?.type !== "private") return;
  const chatId = String(message.chat.id);
  const text = (message.text || "").trim();
  const name = [message.from?.first_name, message.from?.last_name].filter(Boolean).join(" ") || "Пользователь";
  const user = getUser(chatId, name);
  save();
  const say = (t, extra) => call(token, "sendMessage", { chat_id: chatId, text: t, ...extra });

  if (text.startsWith("/start") || text === "/help" || text === "/reset") {
    if (text === "/reset") { user.key = crypto.randomBytes(24).toString("hex"); save(); }
    const url = (process.env.PUBLIC_URL || `http://127.0.0.1:${process.env.PORT || 3001}`).replace(/\/$/, "");
    const button = url.startsWith("https://") ? { reply_markup: { inline_keyboard: [[{ text: "🎵 Открыть TeleMusic", web_app: { url } }]] } } : {};
    await say(`🎵 Отправляй мне аудиофайлы (до 20 МБ), и они появятся в твоей личной медиатеке.\n\nЛичная ссылка для браузера (никому не передавай):\n${url}/#key=${user.key}\n\n/reset — заменить ссылку, если она попала к другим.`, button);
    return;
  }
  const info = audioInfo(message);
  if (!info) {
    if (message.document || message.audio || message.voice || message.video) {
      await call(token, "sendMessage", { chat_id: chatId, text: "Похоже, это не поддерживаемый аудиофайл. Отправь музыку как аудио или документ (MP3, M4A, AAC, OGG, FLAC, WAV)." });
    }
    return;
  }
  const unique = info.file.file_unique_id || info.file.file_id;
  const id = `tg_${unique}`;
  if (user.tracks[id]) {
    await call(token, "sendMessage", { chat_id: chatId, text: `Этот трек уже есть в медиатеке: ${user.tracks[id].title}` });
    return;
  }
  await call(token, "sendMessage", { chat_id: chatId, text: `⏳ Добавляю «${info.title}» в медиатеку…` });
  try {
    const used = Object.values(user.tracks).reduce((sum, t) => sum + (t.size || 0), 0);
    if (used + (info.file.file_size || 0) > QUOTA) { await say("Твоё хранилище заполнено. Удали лишние треки в приложении."); return; }
    if (info.file.file_size && info.file.file_size > 20 * 1024 * 1024) {
      await call(token, "sendMessage", { chat_id: chatId, text: "Файл больше 20 МБ. Облачный Telegram Bot API не позволяет скачать его этим способом. Попробуй отправить файл меньшего размера." });
      return;
    }
    const fileMeta = await call(token, "getFile", { file_id: info.file.file_id });
    const url = `https://api.telegram.org/file/bot${token}/${fileMeta.file_path}`;
    const response = await fetch(url, { signal: AbortSignal.timeout(120000) });
    if (!response.ok) throw new Error(`Не удалось скачать файл (${response.status})`);
    const ext = path.extname(info.file.file_name || fileMeta.file_path || "") || ".audio";
    const filename = `${id}${ext.replace(/[^.a-z0-9]/gi, "")}`;
    const target = path.join(AUDIO, filename);
    const bytes = Buffer.from(await response.arrayBuffer());
    fs.writeFileSync(target + ".tmp", bytes);
    fs.renameSync(target + ".tmp", target);
    user.tracks[id] = {
      id, title: info.title, artist: info.artist, duration: info.duration,
      size: bytes.length, date: Math.floor(Date.now() / 1000), chatTitle: "Telegram",
      fileName: filename, mime: info.file.mime_type || "audio/mpeg",
    };
    const inbox = getUser(chatId).playlists.find((p) => p.id === "inbox");
    if (!inbox.trackIds.includes(id)) inbox.trackIds.unshift(id);
    save();
    await call(token, "sendMessage", { chat_id: chatId, text: `✅ Добавлено в TeleMusic: ${info.title}` });
  } catch (e) {
    console.error("[bot] file error:", e.message);
    await call(token, "sendMessage", { chat_id: chatId, text: `Не получилось сохранить файл: ${e.message}` }).catch(() => {});
  }
}

export function botStatus() {
  return { configured: Boolean(process.env.BOT_TOKEN), running, username: botInfo?.username || null };
}

export async function startBot() {
  const token = process.env.BOT_TOKEN?.trim();
  if (!token || running) return;
  running = true;
  try {
    botInfo = await call(token, "getMe", {});
    await call(token, "deleteWebhook", { drop_pending_updates: false }).catch(() => {});
    const url = process.env.PUBLIC_URL;
    if (url?.startsWith("https://")) await call(token, "setChatMenuButton", { menu_button: { type: "web_app", text: "TeleMusic", web_app: { url } } }).catch(() => {});
    console.log(`[bot] @${botInfo.username} готов принимать музыку`);
  } catch (e) {
    console.error("[bot] Не удалось запустить бота:", e.message);
    running = false;
    return;
  }
  while (running) {
    try {
      const updates = await call(token, "getUpdates", { offset: state().botOffset || 0, timeout: 25, allowed_updates: ["message"] });
      for (const update of updates) {
        // offset сохраняем после обработки, чтобы файл не потерялся при сбое
        if (update.message) await handleMessage(token, update.message).catch((e) => console.error("[bot]", e.message));
        state().botOffset = update.update_id + 1;
        save();
      }
    } catch (e) {
      console.error("[bot] Ошибка получения обновлений:", e.message);
      await sleep(3000);
    }
  }
}
