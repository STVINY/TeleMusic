import type React from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Home, Library, Search, ListMusic, Radio, Play, Pause, SkipForward, SkipBack, Heart, MoreHorizontal,
  Music2, Plus, Shuffle, Repeat, Repeat1, Disc3, Sparkles, AlertCircle, ChevronLeft, ChevronDown, Trash2, Check, UserRound,
} from "lucide-react";
import { api, type BotStatus, type Playlist, type Track } from "./api";

const tabs = [
  { name: "Главная", icon: Home }, { name: "Медиатека", icon: Library }, { name: "Поиск", icon: Search },
  { name: "Плейлисты", icon: ListMusic }, { name: "Источники", icon: Radio },
];
const FAV = "__fav";
const covers = ["cover-one", "cover-two", "cover-three", "cover-four", "cover-five", "cover-six"];
const cover = (id: string) => covers[[...id].reduce((a, c) => a + c.charCodeAt(0), 0) % covers.length];
const fmt = (s: number) => (!isFinite(s) || s <= 0 ? "0:00" : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const plural = (n: number) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? "трек" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? "трека" : "треков"}`;

/* ---------- список треков ---------- */
type ListProps = { tracks: Track[]; curId: string | null; liked: string[]; onPlay: (id: string) => void; onLike: (id: string) => void; onMenu: (t: Track) => void };
function TrackList({ tracks, curId, liked, onPlay, onLike, onMenu }: ListProps) {
  const [limit, setLimit] = useState(100);
  return <>
    <div className="track-list">{tracks.slice(0, limit).map(t => (
      <div className={`track-row ${t.id === curId ? "current" : ""}`} key={t.id}>
        <button className={`cover small ${cover(t.id)}`} onClick={() => onPlay(t.id)} aria-label={`Слушать ${t.title}`}><Play size={17} fill="currentColor" /></button>
        <button className="track-info" onClick={() => onPlay(t.id)}><strong>{t.title}</strong><span>{t.artist || t.chatTitle || "Неизвестный исполнитель"}</span></button>
        <span className="track-album">{t.chatTitle}</span>
        <button className={`icon-button ${liked.includes(t.id) ? "liked" : ""}`} onClick={() => onLike(t.id)} aria-label="В избранное"><Heart size={18} fill={liked.includes(t.id) ? "currentColor" : "none"} /></button>
        <span className="duration">{fmt(t.duration)}</span>
        <button className="icon-button" onClick={() => onMenu(t)} aria-label="В плейлист"><MoreHorizontal size={19} /></button>
      </div>
    ))}</div>
    {tracks.length > limit && <button className="text-button more" onClick={() => setLimit(limit + 100)}>Показать ещё ({tracks.length - limit})</button>}
  </>;
}

/* ---------- «добавить в плейлист» ---------- */
function Sheet({ track, playlists, onToggle, onCreate, onClose, onDelete }: { onDelete: () => void; track: Track; playlists: Playlist[]; onToggle: (pid: string) => void; onCreate: (name: string) => void; onClose: () => void }) {
  const [name, setName] = useState("");
  return <div className="sheet-backdrop" onClick={onClose}><div className="sheet" onClick={e => e.stopPropagation()}>
    <div className="sheet-title"><strong>{track.title}</strong><span>Добавить в плейлист</span></div>
    {playlists.map(p => <button key={p.id} className="sheet-row" onClick={() => onToggle(p.id)}><ListMusic size={17} />{p.name}{p.trackIds.includes(track.id) && <Check size={17} />}</button>)}
    <div className="auth-row"><input value={name} onChange={e => setName(e.target.value)} placeholder="Новый плейлист…" maxLength={60} />
      <button className="primary-button" disabled={!name.trim()} onClick={() => { onCreate(name); setName(""); }}><Plus size={16} /> Создать</button></div>
    <button className="sheet-row" onClick={onDelete}><Trash2 size={17} />Удалить трек навсегда</button>
  </div></div>;
}

/* ---------- источники: Telegram-бот ---------- */
function Sources({ bot, onRefresh, children }: { children?: React.ReactNode; bot: BotStatus | null; onRefresh: () => void }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [copied, setCopied] = useState(false);
  const botUrl = bot?.username ? `https://t.me/${bot.username}` : "";
  async function copy(text: string) {
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1800); }
    catch { setMsg("Не удалось скопировать ссылку. Скопируй её вручную."); }
  }
  async function refresh() {
    setBusy(true); setMsg("");
    try { onRefresh(); }
    catch (e: any) { setMsg(e.message || "Не удалось обновить статус"); }
    finally { setBusy(false); }
  }
  return <section className="page">
    <div className="eyebrow">ТВОЙ МУЗЫКАЛЬНЫЙ ИСТОЧНИК</div><h1>Telegram-бот</h1>
    <p className="muted">Отправляй боту музыкальные файлы — они автоматически появятся в медиатеке TeleMusic.</p>
    <div className="settings-card">
      <div className="settings-head"><div className="telegram-mark">✈</div><div><h2>Подключение бота</h2><p>{bot?.username ? `@${bot.username}` : "Ожидает настройки"}</p></div><span className={`status ${bot?.running ? "good" : ""}`}>{bot?.running ? "Работает" : "Не запущен"}</span></div>
      {!bot?.configured && <div className="notice"><AlertCircle size={17} /><span>Не найден BOT_TOKEN. Добавь токен от @BotFather в файл backend/.env и перезапусти TeleMusic.</span></div>}
      {bot?.configured && !bot.running && <div className="notice"><AlertCircle size={17} /><span>Токен задан, но бот не смог подключиться к Telegram. Проверь интернет, VPN и токен в backend/.env, затем перезапусти приложение.</span></div>}
      {bot?.running && <div className="notice"><Check size={17} /><span>Бот подключён к Telegram и готов принимать музыку.</span></div>}
      <div className="source-steps">
        <div><strong>1. Открой бота</strong><p>{botUrl ? <>Перейди в <a href={botUrl} target="_blank" rel="noreferrer">@{bot?.username ?? "бот"}</a> и нажми Start.</> : "Сначала настрой BOT_TOKEN в backend/.env."}</p></div>
        <div><strong>2. Отправь музыку</strong><p>Пришли MP3, M4A, AAC, OGG, FLAC или WAV как аудио либо документ.</p></div>
        <div><strong>3. Слушай в TeleMusic</strong><p>Новые треки автоматически сохраняются в медиатеке. Плейлисты создавай в приложении.</p></div>
      </div>
      {bot?.ownerConnected && <div className="job">Бот привязан к Telegram: {bot.ownerName || "владелец"}.</div>}
      {botUrl && <div className="actions"><button className="primary-button" onClick={() => window.open(botUrl, "_blank", "noopener,noreferrer")}>Открыть Telegram-бота ↗</button><button className="text-button" onClick={() => copy(botUrl)}>{copied ? "Ссылка скопирована" : "Скопировать ссылку"}</button></div>}
      <div className="actions"><button className="text-button" disabled={busy} onClick={refresh}>Обновить статус</button></div>
      {children}
      <p className="muted" style={{ fontSize: 12 }}>Версия 4.2 · личные библиотеки</p>
      {msg && <p className="telegram-message">{msg}</p>}
      <p className="muted" style={{ marginTop: 16, fontSize: 12 }}>Ограничение: через облачный Telegram Bot API можно скачивать файлы размером до 20 МБ. Для больших файлов понадобится отдельный локальный Bot API Server.</p>
    </div>
  </section>;
}

/* ---------- приложение ---------- */
export default function App() {
  const [boot, setBoot] = useState<"loading" | "ready" | "error">("loading");
  const [bootErr, setBootErr] = useState("");
  const [tab, setTab] = useState("Главная");
  const [tracks, setTracks] = useState<Track[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [liked, setLiked] = useState<string[]>([]);
  const [bot, setBot] = useState<BotStatus | null>(null);
  const [openPl, setOpenPl] = useState<string | null>(null);
  const [newName, setNewName] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("Все");
  const [sheet, setSheet] = useState<Track | null>(null);
  const [toast, setToast] = useState("");
  const dirty = useRef(0); // счётчик несохранённых правок


  const audioRef = useRef<HTMLAudioElement>(null);
  const [queue, setQueue] = useState<string[]>([]);
  const [curId, setCurId] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState(0); // 0 — нет, 1 — все, 2 — один
  const [time, setTime] = useState(0);
  const [dur, setDur] = useState(0);
  const [volume, setVolume] = useState(1);
  const [expanded, setExpanded] = useState(false);

  const byId = useMemo(() => new Map(tracks.map(t => [t.id, t])), [tracks]);
  const cur = curId ? byId.get(curId) : undefined;
  const sorted = useMemo(() => [...tracks].sort((a, b) => b.date - a.date), [tracks]);
  const pick = (ids: string[]) => ids.map(i => byId.get(i)).filter(Boolean) as Track[];
  const flash = (m: string) => { setToast(m); setTimeout(() => setToast(""), 3000); };

  async function reload() {
    const s = await api.state();
    setTracks(s.tracks); setBot(s.bot);
    if (!dirty.current) { setPlaylists(s.playlists); setLiked(s.liked); }
  }
  useEffect(() => {
    (async () => {
      try { await reload(); setBoot("ready"); }
      catch (e: any) { setBootErr(e.message); setBoot("error"); }
    })();
  }, []);
  useEffect(() => {
    const version = dirty.current;
    if (!version) return;
    const t = setTimeout(() => api.saveState({ playlists, liked })
      .then(() => { if (dirty.current === version) dirty.current = 0; })
      .catch(() => flash("Не удалось сохранить изменения")), 500);
    return () => clearTimeout(t);
  }, [playlists, liked]);
  useEffect(() => {
    const timer = window.setInterval(() => { if (!document.hidden) reload().catch(() => {}); }, 15000);
    return () => window.clearInterval(timer);
  }, []);

  async function removeTrack(id: string) {
    if (!confirm("Удалить трек навсегда?")) return;
    try {
      await api.deleteTrack(id);
      if (id === curId) { audioRef.current?.pause(); audioRef.current?.removeAttribute("src"); setCurId(null); }
      setQueue(q => q.filter(x => x !== id));
      setLiked(v => v.filter(x => x !== id));
      setPlaylists(v => v.map(p => ({ ...p, trackIds: p.trackIds.filter(x => x !== id) })));
      setTracks(v => v.filter(t => t.id !== id));
      setSheet(null);
    } catch (e: any) { flash(e.message); }
  }

  /* --- плеер --- */
  function load(id: string) {
    const a = audioRef.current; if (!a) return;
    setCurId(id); setTime(0); setDur(0); setBuffering(true);
    const stream = tracks.find(t => t.id === id)?.stream;
    if (!stream) { a.pause(); flash("Отправьте этот трек боту ещё раз"); return; }
    a.src = stream;
    a.play().catch(() => {});
  }
  function play(id: string, list: Track[]) { setQueue(list.map(t => t.id)); load(id); }
  function step(d: 1 | -1, auto = false) {
    const a = audioRef.current;
    if (!queue.length) return;
    if (d === -1 && a && a.currentTime > 3) { a.currentTime = 0; return; }
    let i = queue.indexOf(curId ?? "") + d;
    if (shuffle && queue.length > 1) { do { i = Math.floor(Math.random() * queue.length); } while (queue[i] === curId); }
    if (i >= queue.length) { if (auto && repeat === 0) { setPlaying(false); return; } i = 0; }
    if (i < 0) i = queue.length - 1;
    load(queue[i]);
  }
  const stepRef = useRef(step); stepRef.current = step;
  function toggle() { const a = audioRef.current; if (!a || !cur) return; a.paused ? a.play().catch(() => {}) : a.pause(); }
  function seek(e: React.MouseEvent<HTMLDivElement>) {
    const a = audioRef.current; const d = a?.duration || cur?.duration || 0;
    if (!a || !d) return;
    const r = e.currentTarget.getBoundingClientRect();
    a.currentTime = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * d;
  }
  useEffect(() => { if (audioRef.current) audioRef.current.volume = volume; }, [volume]);
  useEffect(() => { if (audioRef.current) audioRef.current.loop = repeat === 2; }, [repeat]);
  useEffect(() => {
    if (!cur || !("mediaSession" in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({ title: cur.title, artist: cur.artist || cur.chatTitle || "" });
    navigator.mediaSession.setActionHandler("nexttrack", () => stepRef.current(1));
    navigator.mediaSession.setActionHandler("previoustrack", () => stepRef.current(-1));
    navigator.mediaSession.setActionHandler("play", () => audioRef.current?.play());
    navigator.mediaSession.setActionHandler("pause", () => audioRef.current?.pause());
  }, [cur]);

  /* --- избранное и плейлисты --- */
  const toggleLike = (id: string) => { dirty.current++; setLiked(v => v.includes(id) ? v.filter(x => x !== id) : [...v, id]); };
  const createPlaylist = (name: string, trackId?: string) => {
    if (!name.trim()) return;
    dirty.current++;
    setPlaylists(v => [...v, { id: uid(), name: name.trim().slice(0, 60), trackIds: trackId ? [trackId] : [] }]);
  };
  const toggleIn = (pid: string, tid: string) => { dirty.current++; setPlaylists(v => v.map(p => p.id !== pid ? p : { ...p, trackIds: p.trackIds.includes(tid) ? p.trackIds.filter(x => x !== tid) : [...p.trackIds, tid] })); };
  const deletePlaylist = (pid: string) => { dirty.current++; setPlaylists(v => v.filter(p => p.id !== pid)); setOpenPl(null); };
  const playAll = (list: Track[], rnd = false) => {
    if (!list.length) return;
    setShuffle(rnd);
    play(list[rnd ? Math.floor(Math.random() * list.length) : 0].id, list);
  };
  const goTab = (n: string) => { setTab(n); setOpenPl(null); };

  const listProps = (list: Track[]) => ({ tracks: list, curId, liked, onPlay: (id: string) => play(id, list), onLike: toggleLike, onMenu: setSheet });
  const emptyLib = <div className="empty"><Music2 size={30} /><p>В библиотеке пока нет музыки.</p><button className="primary-button" onClick={() => goTab("Источники")}>Подключить бота</button></div>;

  const libTracks = filter === "Избранное" ? pick(liked) : sorted;
  const found = query.trim() ? sorted.filter(t => `${t.title} ${t.artist} ${t.chatTitle}`.toLowerCase().includes(query.toLowerCase())) : [];
  const plTracks = openPl === FAV ? pick(liked) : pick(playlists.find(p => p.id === openPl)?.trackIds ?? []);
  const plName = openPl === FAV ? "Избранное" : playlists.find(p => p.id === openPl)?.name ?? "";

  if (boot !== "ready") return <div className="center"><Disc3 size={46} color="#c99aff" /><h2>TeleMusic</h2><p>{boot === "loading" ? "Загрузка…" : bootErr}</p></div>;

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-icon"><Music2 size={23} /></div><span>Tele<span>Music</span></span></div>
      <div className="side-label">МЕНЮ</div>
      <nav>{tabs.map(({ name, icon: Icon }) => <button key={name} className={`nav-item ${tab === name ? "selected" : ""}`} onClick={() => goTab(name)}><Icon size={19} />{name}</button>)}</nav>
      <div className="sidebar-bottom"><div className="mini-note"><Sparkles size={17} /><span>Твоя музыка.<br />Твои правила.</span></div><span className="version">TELEMUSIC · BOT EDITION</span></div>
    </aside>

    <main className="main-area">
      <header className="topbar"><div className="mobile-brand">♫ TeleMusic</div><div className="top-spacer" /><span className="online-dot" /> <span className="top-caption">ТВОЁ МУЗЫКАЛЬНОЕ ПРОСТРАНСТВО</span><button className="avatar" onClick={() => goTab("Источники")} aria-label="Источники"><UserRound size={18} /></button></header>

      {tab === "Главная" && <section className="page">
        <div className="welcome"><div><div className="eyebrow"><Sparkles size={14} /> ТВОЯ МУЗЫКА</div><h1>Твоя музыка.<br /><em>Твои правила.</em></h1><p>Музыка, которую ты отправляешь Telegram-боту, — в одном плеере.</p>
          <button className="primary-button" onClick={() => goTab(tracks.length ? "Медиатека" : "Источники")}>{tracks.length ? "Открыть медиатеку" : "Настроить бота"} <span>↗</span></button></div>
          <div className="hero-orb"><div className="orb-ring" /><Disc3 size={112} strokeWidth={0.8} /></div></div>
        {tracks.length > 0 ? <>
          <div className="section-heading"><div><div className="eyebrow">ТВОЯ КОЛЛЕКЦИЯ</div><h2>Недавно добавлено</h2></div><button className="text-button" onClick={() => goTab("Медиатека")}>Все треки <span>→</span></button></div>
          <div className="recent-grid">{sorted.slice(0, 4).map(t => <button className="album-card" key={t.id} onClick={() => play(t.id, sorted)}><div className={`cover large ${cover(t.id)}`}><Play size={25} fill="currentColor" /></div><strong>{t.title}</strong><span>{t.artist || t.chatTitle}</span></button>)}</div>
          <div className="section-heading compact"><div><div className="eyebrow">ПОДБОРКА</div><h2>Перемешать всё</h2></div></div>
          <div className="mood-card"><Radio size={25} /><div><strong>Вся медиатека вперемешку</strong><span>{plural(tracks.length)}</span></div><button className="round-button" onClick={() => playAll(sorted, true)} aria-label="Играть"><Play size={17} fill="currentColor" /></button></div>
        </> : emptyLib}
      </section>}

      {tab === "Медиатека" && <section className="page">
        <div className="page-title"><div><div className="eyebrow">ВСЁ СОБРАНО ЗДЕСЬ</div><h1>Медиатека</h1><p>Все треки, отправленные твоему Telegram-боту.</p></div><div className="stat-pill"><Music2 size={18} /><strong>{tracks.length}</strong><span>треков</span></div></div>
        <div className="filter-row">{["Все", "Избранное"].map(f => <button key={f} className={`filter-chip ${filter === f ? "active" : ""}`} onClick={() => setFilter(f)}>{f}</button>)}
          {libTracks.length > 0 && <button className="filter-chip" onClick={() => playAll(libTracks)}>▶ Играть всё</button>}</div>
        {libTracks.length ? <TrackList key={filter} {...listProps(libTracks)} /> : tracks.length ? <div className="empty"><Heart size={30} /><p>В избранном пока пусто</p></div> : emptyLib}
      </section>}

      {tab === "Поиск" && <section className="page">
        <div className="eyebrow">НАЙДИ СВОЙ ЗВУК</div><h1>Поиск</h1><p className="muted">По названию, исполнителю и названию чата.</p>
        <div className="search-box"><Search size={20} /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Название трека или исполнитель…" />{query && <button onClick={() => setQuery("")}>Очистить</button>}</div>
        {query.trim() && (found.length ? <TrackList key={query} {...listProps(found)} /> : <div className="empty"><Search size={30} /><p>Ничего не найдено</p></div>)}
      </section>}

      {tab === "Плейлисты" && !openPl && <section className="page">
        <div className="page-title"><div><div className="eyebrow">ТВОИ ПОДБОРКИ</div><h1>Плейлисты</h1><p>Собирай музыку под любое настроение.</p></div><button className="primary-button" onClick={() => setNewName(newName === null ? "" : null)}><Plus size={17} /> Создать</button></div>
        {newName !== null && <div className="auth-row" style={{ marginTop: 18 }}><input autoFocus value={newName} onChange={e => setNewName(e.target.value)} placeholder="Название плейлиста" maxLength={60} onKeyDown={e => { if (e.key === "Enter") { createPlaylist(newName); setNewName(null); } }} /><button className="primary-button" disabled={!newName.trim()} onClick={() => { createPlaylist(newName); setNewName(null); }}>Сохранить</button></div>}
        <div className="playlist-grid">
          <button className="playlist-card" onClick={() => setOpenPl(FAV)}><div className="playlist-art art-purple"><Heart size={54} /></div><strong>Избранное</strong><span>{plural(pick(liked).length)}</span></button>
          {playlists.map((p, i) => <button className="playlist-card" key={p.id} onClick={() => setOpenPl(p.id)}><div className={`playlist-art ${["art-blue", "art-pink", "art-purple"][i % 3]}`}><Disc3 size={54} /></div><strong>{p.name}</strong><span>{plural(pick(p.trackIds).length)}</span></button>)}
        </div>
      </section>}

      {tab === "Плейлисты" && openPl && <section className="page">
        <button className="back" onClick={() => setOpenPl(null)}><ChevronLeft size={16} /> Все плейлисты</button>
        <h1>{plName}</h1><p className="muted">{plural(plTracks.length)}</p>
        <div className="pl-head">
          <button className="primary-button" disabled={!plTracks.length} onClick={() => playAll(plTracks)}><Play size={16} fill="currentColor" /> Слушать</button>
          <button className="filter-chip" disabled={!plTracks.length} onClick={() => playAll(plTracks, true)}><Shuffle size={13} /> Вперемешку</button>
          {openPl !== FAV && openPl !== "inbox" && <button className="text-button" onClick={() => confirm("Удалить плейлист?") && deletePlaylist(openPl)}><Trash2 size={13} /> Удалить</button>}
        </div>
        {plTracks.length ? <TrackList {...listProps(plTracks)} /> : <div className="empty"><ListMusic size={30} /><p>Здесь пока пусто. Добавляй треки через «⋯» в списке.</p></div>}
      </section>}

      {tab === "Источники" && <Sources bot={bot} onRefresh={() => reload()}>
      <button className="sheet-row" onClick={() => {
        const link = document.createElement("a");
        link.href = URL.createObjectURL(new Blob([JSON.stringify({ tracks: tracks.map(({ stream, ...t }) => t), playlists, liked })], { type: "application/json" }));
        link.download = "telemusic-backup.json"; link.click();
      }}>Скачать резервную копию</button>
      <label className="sheet-row">Восстановить из копии<input type="file" accept=".json" hidden onChange={async e => {
        const file = e.target.files?.[0]; if (!file) return;
        try { await api.importBackup(JSON.parse(await file.text())); await reload(); flash("Медиатека восстановлена"); }
        catch (err: any) { flash(err.message); }
      }} /></label>
      </Sources>}
    </main>

    <div className="player-bar" onClick={e => { if (cur && !(e.target as HTMLElement).closest("button,input,.progress-line")) setExpanded(true); }}>
      <div className="now-playing"><div className={`cover player-cover ${cur ? cover(cur.id) : "cover-one"}`} /><div><strong>{cur?.title ?? "Ничего не играет"}</strong><span>{buffering ? "Загружаю трек…" : cur ? cur.artist || cur.chatTitle : "Выбери трек"}</span></div>
        {cur && <button className={`icon-button ${liked.includes(cur.id) ? "liked" : ""}`} onClick={() => toggleLike(cur.id)} aria-label="В избранное"><Heart size={17} fill={liked.includes(cur.id) ? "currentColor" : "none"} /></button>}</div>
      <div className="player-controls"><div className="control-buttons">
        <button className={`icon-button ${shuffle ? "liked" : ""}`} onClick={() => setShuffle(!shuffle)} aria-label="Перемешать"><Shuffle size={16} /></button>
        <button className="icon-button" onClick={() => step(-1)} aria-label="Предыдущий"><SkipBack size={19} fill="currentColor" /></button>
        <button className="play-button" onClick={toggle} disabled={!cur} aria-label="Пуск/пауза">{playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}</button>
        <button className="icon-button" onClick={() => step(1)} aria-label="Следующий"><SkipForward size={19} fill="currentColor" /></button>
        <button className={`icon-button ${repeat ? "liked" : ""}`} onClick={() => setRepeat((repeat + 1) % 3)} aria-label="Повтор">{repeat === 2 ? <Repeat1 size={16} /> : <Repeat size={16} />}</button>
      </div><div className="progress-line" onClick={seek}><span style={{ width: `${Math.min(100, (time / (dur || cur?.duration || 1)) * 100)}%` }} /></div></div>
      <div className="player-extra"><span>{fmt(time)} / {fmt(dur || cur?.duration || 0)}</span><input className="volume" type="range" min={0} max={1} step={0.05} value={volume} onChange={e => setVolume(Number(e.target.value))} aria-label="Громкость" /></div>
    </div>
    <audio ref={audioRef} preload="auto"
      onTimeUpdate={e => setTime(e.currentTarget.currentTime)} onLoadedMetadata={e => setDur(e.currentTarget.duration)}
      onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onWaiting={() => setBuffering(true)} onPlaying={() => setBuffering(false)} onCanPlay={() => setBuffering(false)}
      onEnded={() => step(1, true)} onError={() => { setBuffering(false); setPlaying(false); flash("Не удалось загрузить трек"); }} />

    {expanded && cur && <div className="full-player" role="dialog" aria-label="Плеер">
      <button className="back" onClick={() => setExpanded(false)}><ChevronDown size={20} /> Свернуть</button>
      <div className={`cover full-cover ${cover(cur.id)}`}><Disc3 size={96} strokeWidth={1} /></div>
      <div className="full-title"><strong>{cur.title}</strong><span>{buffering ? "Загружаю трек…" : cur.artist || cur.chatTitle}</span></div>
      <div className="progress-line" onClick={seek}><span style={{ width: `${Math.min(100, (time / (dur || cur.duration || 1)) * 100)}%` }} /></div>
      <div className="full-time"><span>{fmt(time)}</span><span>{fmt(dur || cur.duration || 0)}</span></div>
      <div className="full-buttons">
        <button className={`icon-button ${shuffle ? "liked" : ""}`} onClick={() => setShuffle(!shuffle)} aria-label="Перемешать"><Shuffle size={21} /></button>
        <button className="icon-button" onClick={() => step(-1)} aria-label="Предыдущий"><SkipBack size={30} fill="currentColor" /></button>
        <button className="play-button" onClick={toggle} aria-label="Пуск/пауза">{playing ? <Pause size={26} fill="currentColor" /> : <Play size={26} fill="currentColor" />}</button>
        <button className="icon-button" onClick={() => step(1)} aria-label="Следующий"><SkipForward size={30} fill="currentColor" /></button>
        <button className={`icon-button ${repeat ? "liked" : ""}`} onClick={() => setRepeat((repeat + 1) % 3)} aria-label="Повтор">{repeat === 2 ? <Repeat1 size={21} /> : <Repeat size={21} />}</button>
      </div>
      <div className="full-buttons">
        <button className={`icon-button ${liked.includes(cur.id) ? "liked" : ""}`} onClick={() => toggleLike(cur.id)} aria-label="В избранное"><Heart size={24} fill={liked.includes(cur.id) ? "currentColor" : "none"} /></button>
        <button className="icon-button" onClick={() => setSheet(cur)} aria-label="В плейлист"><ListMusic size={24} /></button>
      </div>
    </div>}

    <nav className="mobile-nav">{tabs.map(({ name, icon: Icon }) => <button key={name} className={tab === name ? "selected" : ""} onClick={() => goTab(name)}><Icon size={19} /><span>{name}</span></button>)}</nav>
    {sheet && <Sheet track={sheet} playlists={playlists} onToggle={pid => toggleIn(pid, sheet.id)} onCreate={n => createPlaylist(n, sheet.id)} onClose={() => setSheet(null)} onDelete={() => removeTrack(sheet.id)} />}
    {toast && <div className="toast">{toast}</div>}
  </div>;
}
