import fs from "node:fs";
import path from "node:path";
import { AUDIO, state, save } from "./store.js";

const API = "https://api.telegram.org/bot";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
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
  const db = state();
  const chatId = String(message.chat?.id ?? "");
  if (!chatId) return;
  const text = (message.text || "").trim();
  if (text.startsWith("/start")) {
    if (!db.ownerChatId) {
      db.ownerChatId = chatId;
      db.ownerName = [message.from?.first_name, message.from?.last_name].filter(Boolean).join(" ") || "Пользователь";
      save();
      await call(token, "sendMessage", { chat_id: chatId, text: "🎵 TeleMusic подключён! Теперь отправляй мне аудиофайлы или музыкальные документы — они появятся в твоей медиатеке." });
    } else if (db.ownerChatId === chatId) {
      await call(token, "sendMessage", { chat_id: chatId, text: "Снова привет! Отправляй музыку сюда — я добавлю её в TeleMusic. Команда /help покажет подсказку." });
    } else {
      await call(token, "sendMessage", { chat_id: chatId, text: "Этот бот уже настроен владельцем TeleMusic и не принимает файлы от других аккаунтов." });
    }
    return;
  }
  if (text === "/help") {
    await call(token, "sendMessage", { chat_id: chatId, text: "Отправь аудио как обычный музыкальный файл или как документ. Поддерживаются MP3, M4A, AAC, OGG, FLAC и WAV. Треки появятся в медиатеке TeleMusic автоматически." });
    return;
  }
  if (db.ownerChatId !== chatId) {
    await call(token, "sendMessage", { chat_id: chatId, text: "Сначала открой бота по команде /start. Если бот уже настроен другим пользователем, он не сможет принимать твои файлы." });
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
  if (db.tracks[id]) {
    await call(token, "sendMessage", { chat_id: chatId, text: `Этот трек уже есть в медиатеке: ${db.tracks[id].title}` });
    return;
  }
  await call(token, "sendMessage", { chat_id: chatId, text: `⏳ Добавляю «${info.title}» в медиатеку…` });
  try {
    const fileMeta = await call(token, "getFile", { file_id: info.file.file_id });
    if (info.file.file_size && info.file.file_size > 20 * 1024 * 1024) {
      await call(token, "sendMessage", { chat_id: chatId, text: "Файл больше 20 МБ. Облачный Telegram Bot API не позволяет скачать его этим способом. Попробуй отправить файл меньшего размера." });
      return;
    }
    const url = `https://api.telegram.org/file/bot${token}/${fileMeta.file_path}`;
    const response = await fetch(url, { signal: AbortSignal.timeout(120000) });
    if (!response.ok) throw new Error(`Не удалось скачать файл (${response.status})`);
    const ext = path.extname(info.file.file_name || fileMeta.file_path || "") || ".audio";
    const filename = `${id}${ext.replace(/[^.a-z0-9]/gi, "")}`;
    const target = path.join(AUDIO, filename);
    const bytes = Buffer.from(await response.arrayBuffer());
    fs.writeFileSync(target, bytes);
    db.tracks[id] = {
      id, title: info.title, artist: info.artist, duration: info.duration,
      size: bytes.length, date: Math.floor(Date.now() / 1000), chatTitle: "Telegram",
      fileName: filename, mime: info.file.mime_type || "audio/mpeg",
    };
    db.playlists ??= [];
    let inbox = db.playlists.find(p => p.id === "inbox");
    if (!inbox) { inbox = { id: "inbox", name: "Входящие", trackIds: [] }; db.playlists.unshift(inbox); }
    if (!inbox.trackIds.includes(id)) inbox.trackIds.unshift(id);
    save();
    await call(token, "sendMessage", { chat_id: chatId, text: `✅ Добавлено в TeleMusic: ${info.title}` });
  } catch (e) {
    console.error("[bot] file error:", e.message);
    await call(token, "sendMessage", { chat_id: chatId, text: `Не получилось сохранить файл: ${e.message}` }).catch(() => {});
  }
}

export function botStatus() {
  const db = state();
  return { configured: Boolean(process.env.BOT_TOKEN), running, username: botInfo?.username || null, ownerConnected: Boolean(db.ownerChatId), ownerName: db.ownerName || "" };
}

export async function startBot() {
  const token = process.env.BOT_TOKEN?.trim();
  if (!token || running) return;
  running = true;
  try {
    botInfo = await call(token, "getMe", {});
    await call(token, "deleteWebhook", { drop_pending_updates: false }).catch(() => {});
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
        state().botOffset = update.update_id + 1;
        save();
        if (update.message) await handleMessage(token, update.message);
      }
    } catch (e) {
      console.error("[bot] Ошибка получения обновлений:", e.message);
      await sleep(3000);
    }
  }
}
