import { update, getUser, getOffset, setOffset } from "./store.js";

const API = "https://api.telegram.org/bot";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let running = false;
let botInfo = null;

export async function call(token, method, body) {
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
  const user = await update(chatId, (u) => {
    u.name = name;
    if (text === "/reset") u.key = crypto.randomBytes(24).toString("hex");
    return u;
  });
  const say = (t, extra) => call(token, "sendMessage", { chat_id: chatId, text: t, ...extra }).catch((e) => console.error("[bot]", e.message));

  if (text.startsWith("/start") || text === "/help" || text === "/reset") {
    const url = (process.env.PUBLIC_URL || `http://127.0.0.1:${process.env.PORT || 3001}`).replace(/\/$/, "");
    const button = url.startsWith("https://") ? { reply_markup: { inline_keyboard: [[{ text: "🎵 Открыть TeleMusic", web_app: { url } }]] } } : {};
    await say(`🎵 Отправляй мне аудиофайлы (до 20 МБ), и они появятся в твоей личной медиатеке.\n\nЛичная ссылка для браузера (никому не передавай):\n${url}/#key=${user.key}\n\n/reset — заменить ссылку.`, button);
    return;
  }
  const info = audioInfo(message);
  if (!info) {
    if (message.document || message.voice || message.video) await say("Это не поддерживаемый аудиофайл. Отправь MP3, M4A, AAC, OGG, FLAC или WAV.");
    return;
  }
  if (info.file.file_size > 20 * 1024 * 1024) return say("Файл больше 20 МБ, Telegram Bot API не даст его воспроизвести.");

  const id = `tg_${info.file.file_unique_id}`;
  // Файл остаётся в Telegram — сохраняем только идентификаторы и метаданные
  const status = await update(chatId, (u) => {
    const old = u.tracks[id];
    u.tracks[id] = {
      title: info.title, artist: info.artist, duration: info.duration, date: Math.floor(Date.now() / 1000), chatTitle: "Telegram",
      ...old, id, size: info.file.file_size || 0, mime: info.file.mime_type || "audio/mpeg",
      fileId: info.file.file_id, fileUniqueId: info.file.file_unique_id, thumbId: info.file.thumbnail?.file_id,
    };
    if (old) return old.fileId ? "уже есть" : "восстановлен";
    u.playlists.find((p) => p.id === "inbox")?.trackIds.unshift(id);
    return "добавлен";
  });
  await say(`✅ «${info.title}»: ${status}`);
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
      const offset = await getOffset();
      const updates = await call(token, "getUpdates", { offset, timeout: 25, allowed_updates: ["message"] });
      for (const update of updates) {
        // offset двигаем только после успешной записи в базу
        if (update.message) await handleMessage(token, update.message);
        await setOffset(update.update_id + 1);
      }
    } catch (e) {
      console.error("[bot] Ошибка получения обновлений:", e.message);
      await sleep(3000);
    }
  }
}
