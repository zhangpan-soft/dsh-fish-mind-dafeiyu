/**
 * people.js —— 按人记忆：读 dafeiyu-life 的社交关系库（只读），
 * 外加一份我们自己的「人物备注」小本子（可写）。
 *
 * 关系库：~/.dsh/bili-duty/social-relationships/relationships.sqlite3
 *   people(uid, nickname, events, incoming, outgoing, active_days, first_at, last_at)
 *   daily(uid, day, n, dm, comment)
 * 备注本：~/.dsh/fish-mind-dafeiyu/people-notes.json
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const DUTY = join(homedir(), '.dsh', 'bili-duty')
export const DB_PATH = join(DUTY, 'social-relationships', 'relationships.sqlite3')
const NOTES_DIR = join(homedir(), '.dsh', 'fish-mind-dafeiyu')
export const NOTES_PATH = join(NOTES_DIR, 'people-notes.json')

function openDb() {
  if (!existsSync(DB_PATH)) return null
  try { return new DatabaseSync(DB_PATH, { readOnly: true }) }
  catch { try { return new DatabaseSync(DB_PATH) } catch { return null } }
}

/** 评论区/私信里出现过的昵称，用于补 people.nickname 的空。 */
export function readNickMap() {
  const map = new Map()
  try {
    const base = join(DUTY, 'accounts')
    for (const acct of readdirSync(base)) {
      const p = join(base, acct, 'runtime', 'confirmed-comment-recipients.json')
      if (!existsSync(p)) continue
      const j = JSON.parse(readFileSync(p, 'utf8'))
      for (const it of Object.values(j?.entries || {})) {
        const uid = String(it?.uid || ''); const name = String(it?.name || '').trim()
        if (uid && name && !map.has(uid)) map.set(uid, name)
      }
    }
  } catch { /* 忽略 */ }
  return map
}

export function readPeople(limit = 60) {
  const db = openDb()
  if (!db) return []
  try {
    const rows = db.prepare(`
      SELECT uid, nickname, events, incoming, outgoing, active_days, first_at, last_at
      FROM people ORDER BY events DESC, last_at DESC LIMIT ?
    `).all(limit)
    const daily = new Map()
    for (const r of db.prepare('SELECT uid, SUM(n) AS n, SUM(dm) AS dm, SUM(comment) AS c FROM daily GROUP BY uid').all()) {
      daily.set(String(r.uid), { n: Number(r.n) || 0, dm: Number(r.dm) || 0, comment: Number(r.c) || 0 })
    }
    return rows.map((r) => ({
      uid: String(r.uid),
      nickname: String(r.nickname || ''),
      events: Number(r.events) || 0,
      incoming: Number(r.incoming) || 0,
      outgoing: Number(r.outgoing) || 0,
      activeDays: Number(r.active_days) || 0,
      firstAt: Number(r.first_at) || null,
      lastAt: Number(r.last_at) || null,
      total: daily.get(String(r.uid))?.n || 0,
      dm: daily.get(String(r.uid))?.dm || 0,
      comment: daily.get(String(r.uid))?.comment || 0,
    }))
  } catch { return [] } finally { try { db.close?.() } catch { /* 忽略 */ } }
}

export function readNotes() {
  try {
    const j = JSON.parse(readFileSync(NOTES_PATH, 'utf8'))
    return (j && typeof j === 'object' && j.people) ? j : { version: 1, people: {} }
  } catch { return { version: 1, people: {} } }
}

/** QQ 机器人：sessionId → { scope, openid, appId } */
export function readQqSessions() {
  const map = new Map()
  try {
    const j = JSON.parse(readFileSync(join(homedir(), '.dsh-qqbot', 'model-prefs.json'), 'utf8'))
    for (const [key, sid] of Object.entries(j?.sessionIds || {})) {
      const m = /^qqbot:([^:]+):(c2c|group):(.+)$/.exec(String(key))
      if (!m) continue
      map.set(String(sid), { appId: m[1], scope: m[2], openid: m[3] })
    }
  } catch { /* 忽略 */ }
  return map
}

/** 记一条 QQ 消息到对应的人（openid）。 */
export function recordQqMessage(openid, text, meta = {}) {
  const key = String(openid || '').trim(); const t = String(text || '').replace(/\s+/g, ' ').trim()
  if (!key || !t) return
  const store = readNotes()
  store.qq = store.qq && typeof store.qq === 'object' ? store.qq : {}
  const rec = store.qq[key] || { firstAt: Date.now(), samples: [] }
  rec.lastAt = Date.now()
  rec.count = (Number(rec.count) || 0) + 1
  rec.samples = Array.isArray(rec.samples) ? rec.samples : []
  rec.samples.push({ at: rec.lastAt, text: t.slice(0, 300) })
  if (rec.samples.length > 30) rec.samples = rec.samples.slice(-30)
  if (meta?.scope) rec.scope = meta.scope
  store.qq[key] = rec
  try { mkdirSync(NOTES_DIR, { recursive: true }) } catch { /* 忽略 */ }
  writeFileSync(NOTES_PATH, JSON.stringify(store, null, 1))
}

export function readQqPeople() {
  const store = readNotes()
  const qq = (store.qq && typeof store.qq === 'object') ? store.qq : {}
  return Object.entries(qq).map(([openid, rec]) => ({
    openid,
    count: Number(rec?.count) || 0,
    firstAt: Number(rec?.firstAt) || null,
    lastAt: Number(rec?.lastAt) || null,
    scope: String(rec?.scope || ''),
    samples: Array.isArray(rec?.samples) ? rec.samples.slice(-6) : [],
  })).sort((a, b) => b.count - a.count)
}

export function addNote(uid, text) {
  const u = String(uid || '').trim(); const t = String(text || '').trim()
  if (!u || !t) throw new Error('uid 和 text 都要有')
  const store = readNotes()
  const rec = store.people[u] || { notes: [] }
  rec.notes = Array.isArray(rec.notes) ? rec.notes : []
  rec.notes.push({ at: Date.now(), text: t.slice(0, 500) })
  if (rec.notes.length > 200) rec.notes = rec.notes.slice(-200)
  store.people[u] = rec
  try { mkdirSync(NOTES_DIR, { recursive: true }) } catch { /* 忽略 */ }
  writeFileSync(NOTES_PATH, JSON.stringify(store, null, 1))
  return rec
}
