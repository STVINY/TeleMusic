export type Track = { stream?: string | null; id: string; title: string; artist: string; duration: number; size: number; date: number; chatTitle?: string; mime?: string };
export type Playlist = { id: string; name: string; trackIds: string[] };
export type BotStatus = { configured: boolean; running: boolean; username: string | null; ownerConnected: boolean; ownerName: string };
export type State = { tracks: Track[]; playlists: Playlist[]; liked: string[]; bot: BotStatus };

export class ApiError extends Error { constructor(public status: number, msg: string) { super(msg); } }
const initData = (window as any).Telegram?.WebApp?.initData as string | undefined;
const fromLink = location.hash.match(/^#key=([a-f0-9]+)/)?.[1];
if (fromLink) { localStorage.setItem("tm_key", fromLink); history.replaceState(null, "", location.pathname); }
const authHeader = () => (initData ? `tma ${initData}` : `key ${localStorage.getItem("tm_key") ?? ""}`);

async function req<T>(url: string, method = "GET", body?: unknown): Promise<T> {
  const r = await fetch(url, { method, headers: { "Content-Type": "application/json", Authorization: authHeader() }, body: body === undefined ? undefined : JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(r.status, d.error || `Ошибка запроса (${r.status})`);
  return d as T;
}
export const api = {
  state: () => req<State>("/api/state"),
  saveState: (s: { playlists: Playlist[]; liked: string[] }) => req<{ ok: boolean }>("/api/state", "PUT", s),
  deleteTrack: (id: string) => req<{ ok: boolean }>(`/api/tracks/${encodeURIComponent(id)}`, "DELETE"),
  importBackup: (data: unknown) => req<{ ok: boolean }>("/api/import", "POST", data),
  botStatus: () => req<BotStatus>("/api/bot/status"),
};
