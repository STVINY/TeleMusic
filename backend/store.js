// Медиатека хранится в PostgreSQL: по одной JSONB-записи на пользователя.
import crypto from "node:crypto";
import pg from "pg";

if (!process.env.DATABASE_URL) throw new Error("Не задана переменная DATABASE_URL");
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 5, connectionTimeoutMillis: 15000 });
pool.on("error", (e) => console.error("[db]", e.message));

export async function initStore() {
  await pool.query(`CREATE TABLE IF NOT EXISTS users (id text PRIMARY KEY, data jsonb NOT NULL);
    CREATE TABLE IF NOT EXISTS meta (name text PRIMARY KEY, value bigint NOT NULL)`);
}
const fresh = () => ({ key: crypto.randomBytes(24).toString("hex"), name: "", tracks: {}, liked: [], playlists: [{ id: "inbox", name: "Входящие", trackIds: [] }] });
const insert = (db, id) => db.query("INSERT INTO users VALUES ($1,$2) ON CONFLICT DO NOTHING", [id, fresh()]);

export async function getUser(id) {
  await insert(pool, id);
  return (await pool.query("SELECT data FROM users WHERE id=$1", [id])).rows[0].data;
}
export async function userByKey(key) {
  if (!key) return null;
  return (await pool.query("SELECT id, data FROM users WHERE data->>'key'=$1", [key])).rows[0] ?? null;
}
// Изменение под блокировкой строки: бот и приложение не затирают правки друг друга
export async function update(id, change) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await insert(client, id);
    const { data } = (await client.query("SELECT data FROM users WHERE id=$1 FOR UPDATE", [id])).rows[0];
    const result = change(data);
    await client.query("UPDATE users SET data=$2 WHERE id=$1", [id, data]);
    await client.query("COMMIT");
    return result;
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}
export const getOffset = async () => Number((await pool.query("SELECT value FROM meta WHERE name='offset'")).rows[0]?.value ?? 0);
export const setOffset = (v) => pool.query("INSERT INTO meta VALUES ('offset',$1) ON CONFLICT (name) DO UPDATE SET value=$1", [v]);
