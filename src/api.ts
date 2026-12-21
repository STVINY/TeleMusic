export type Track = { id: string; title: string; artist: string; duration: number; size: number; date: number; chatTitle?: string; mime?: string };
export type Playlist = { id: string; name: string; trackIds: string[] };
export type BotStatus = { configured: boolean; running: boolean; username: string | null; ownerConnected: boolean; ownerName: string };
export type State = { tracks: Track[]; playlists: Playlist[]; liked: string[]; bot: BotStatus };

export class ApiError extends Error { constructor(public status: number, msg: string) { super(msg); } }
async function req<T>(url: string, method = "GET", body?: unknown): Promise<T> {
  const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(r.status, d.error || `Ошибка запроса (${r.status})`);
  return d as T;
}
export const api = {
  state: () => req<State>("/api/state"),
  saveState: (s: { playlists: Playlist[]; liked: string[] }) => req<{ ok: boolean }>("/api/state", "PUT", s),
  botStatus: () => req<BotStatus>("/api/bot/status"),
};
