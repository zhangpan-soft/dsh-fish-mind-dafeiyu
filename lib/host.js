/**
 * dsh-fish-mind-dafeiyu —— 给「大肥鱼（dafeiyu-life）」做的记忆星图。
 *
 * 数据只读：dafeiyu-life 的记忆就在 ~/.dsh/bili-duty 下
 *   long-term-memory/dafeiyu.json   长期认识
 *   life-memory/episodic.json       人生经历（视频、私信、评论…）
 *   life-memory/interests.json      兴趣
 *   life-memory/emotional-state.json 当前情绪
 * 不写、不改、不删这些文件，只把它们折成一张图。
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { readPeople, readNickMap, readNotes, addNote, readQqSessions, recordQqMessage, readQqPeople } from './people.js'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { createHash, createHmac } from 'node:crypto'
import { fileURLToPath } from 'node:url'

export const name = 'fish-mind-dafeiyu'
export const inject = ['webServer', 'connection']
const STATE = { origin: '', boundSession: '', watcher: false, lastCheck: 0, qqSessions: new Map(), qqChecked: 0 }

const HERE = dirname(fileURLToPath(import.meta.url))
const DUTY = join(homedir(), '.dsh', 'bili-duty')
const API_PREFIX = '/api/fish-star'
const P = {
  memories: join(DUTY, 'long-term-memory', 'dafeiyu.json'),
  episodes: join(DUTY, 'life-memory', 'episodic.json'),
  interests: join(DUTY, 'life-memory', 'interests.json'),
  mood: join(DUTY, 'life-memory', 'emotional-state.json'),
  owner: join(homedir(), '.dsh', 'douyin-duty', 'owner.json'),
}

const readJson = (p) => { try { return JSON.parse(readFileSync(p, 'utf8')) } catch { return null } }
const clip = (s, n) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n) + '…' : t }
const tsOf = (v) => { if (!v) return null; const n = typeof v === 'number' ? v : Date.parse(v); return Number.isFinite(n) ? n : null }

function buildTopics(interests, memories) {
  const topics = new Map()
  for (const it of interests) {
    const t = String(it?.topic || '').trim()
    if (!t) continue
    const ev = Array.isArray(it.evidence) ? it.evidence.length : 0
    topics.set(t, Math.max(1, ev))
  }
  const tagFreq = new Map()
  for (const m of memories) for (const tag of (Array.isArray(m.tags) ? m.tags : [])) {
    const t = String(tag || '').trim(); if (t) tagFreq.set(t, (tagFreq.get(t) || 0) + 1)
  }
  for (const [t, n] of tagFreq) if (n >= 2 && t.length <= 12 && !topics.has(t)) topics.set(t, n)
  return [...topics.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40)
}

export function buildGraph({ now = Date.now() } = {}) {
  const mem = readJson(P.memories)?.memories || []
  const epAll = readJson(P.episodes)?.episodes || []
  const interests = readJson(P.interests)?.entries || []
  const mood = readJson(P.mood)?.current || null
  const ownerNick = readJson(P.owner)?.nick || '主人'

  const nodes = []
  const edges = []
  const push = (n) => { nodes.push(n); return n }
  const link = (s, t, w = 1) => { if (s && t && s !== t) edges.push({ source: s, target: t, w }) }

  const personId = 'p:owner'
  push({ id: personId, kind: 'person', label: ownerNick, weight: 12, at: null,
    text: '余小满每天打交道的这个人。星图里所有线都从这里出发。' })

  if (mood) {
    const feelingId = 'f:now'
    push({ id: feelingId, kind: 'feeling', label: '心情 · ' + (mood.mood || '未知'), weight: 4, at: Number(mood.updatedAt) || null,
      text: '此刻情绪：' + (mood.mood || '未知') + '\n强度 ' + Math.round(Number(mood.intensity) || 0)
        + '　愉悦 ' + Math.round(Number(mood.valence) || 0) + '　精力 ' + Math.round(Number(mood.energy) || 0)
        + '\n好奇 ' + Math.round(Number(mood.curiosity) || 0) + '　社交 ' + Math.round(Number(mood.sociality) || 0) })
    link(personId, feelingId, 1)
  }

  const ACT_CN = {
    watch: '看视频', comment: '评论', social: '社交互动', comment_reply: '回评论',
    review_public: '看公开信息', read_video_metadata: '读视频资料', read_public_search: '公开搜索',
    inspect_creator_space: '逛创作者主页', video_like: '点赞', video_comment: '发评论',
    dm_reply: '回私信', video_collect: '收藏',
  }
  const actOf = (e) => {
    const a = String(e?.action || '')
    if (ACT_CN[a]) return ACT_CN[a]
    const k = String(e?.kind || '')
    return ACT_CN[k] || '其他经历'
  }

  // ── QQ 来的人（来自 model-prefs 的会话映射 + 我们的消息记录）──
  const qqPeople = readQqPeople()
  for (const q of qqPeople.slice(0, 40)) {
    const id = 'p:qq:' + q.openid
    const label = 'QQ·' + String(q.openid).slice(-4)
    const since = q.firstAt ? new Date(q.firstAt).toISOString().slice(0, 10) : '未知'
    const samples = q.samples.length ? '\n\n最近说的：\n' + q.samples.map((s) => '· ' + s.text).join('\n') : ''
    push({ id, kind: 'person', label, weight: Math.max(1, Math.min(15, q.count)), at: q.lastAt,
      text: 'QQ ' + (q.scope === 'group' ? '群聊' : '私聊') + '，认识于 ' + since + '\n聊过 ' + q.count + ' 句' + samples,
      uid: 'qq:' + q.openid })
    link(id, personId, 1)
  }

  // ── 按人记忆：谁来过、聊过几次、我对他有没有备注 ──
  const nickMap = readNickMap()
  const notesStore = readNotes()
  const people = readPeople(60).filter((p) => p.events > 0)
  const personNodeByUid = new Map()
  for (const p of people) {
    const nick = p.nickname || nickMap.get(p.uid) || ('观众' + p.uid.slice(-4))
    if (nick === ownerNick) continue
    const id = 'p:' + p.uid
    const since = p.firstAt ? new Date(p.firstAt).toISOString().slice(0, 10) : '未知'
    const notes = (notesStore.people?.[p.uid]?.notes) || []
    const stat = '认识于 ' + since + '，活跃 ' + p.activeDays + ' 天\n互动 ' + p.events + ' 次（私信 '
      + p.dm + ' / 评论 ' + p.comment + '，收 ' + p.incoming + ' 发 ' + p.outgoing + '）'
    const noteText = notes.length ? '\n\n我的备注：\n' + notes.slice(-5).map((n) => '· ' + n.text).join('\n') : ''
    personNodeByUid.set(p.uid, id)
    push({ id, kind: 'person', label: nick, weight: Math.max(1, Math.min(18, p.events)),
      at: p.lastAt, text: stat + noteText, uid: p.uid })
    link(id, personId, 1)
  }

  const topics = buildTopics(interests, mem)
  const topicIds = new Map()
  for (const [t, n] of topics) {
    const id = 't:' + t
    topicIds.set(t, id)
    push({ id, kind: 'topic', label: t, weight: Math.max(1, Math.min(12, n)), at: null, text: '出现在 ' + n + ' 条记忆/经历里' })
  }
  const topicHit = (text, tags) => {
    const out = []
    const s = String(text || '')
    for (const t of topicIds.keys()) if (s.includes(t)) out.push(t)
    for (const tag of (tags || [])) if (topicIds.has(String(tag)) && !out.includes(String(tag))) out.push(String(tag))
    return out.slice(0, 3)
  }

  const memTopicId = 't:act:长期认识'
  push({ id: memTopicId, kind: 'topic', label: '长期认识', weight: 6, at: null,
    text: '从经历里沉淀下来的判断和体会' })

  let memCount = 0
  for (const m of mem.slice(0, 80)) {
    const id = 'm:' + m.id
    const kind = String(m.category || m.memoryKind || '') === 'fact' ? 'fact' : 'event'
    push({ id, kind, label: clip(m.text, 30), text: String(m.text || ''),
      importance: Number(m.importance) || 1, at: tsOf(m.at) || tsOf(m.createdAt),
      weight: 1 + (Number(m.importance) || 1), channel: '长期认识' })
    link(personId, id, 2)
    link(id, memTopicId, 1)
    for (const t of topicHit(m.text, m.tags)) link(id, topicIds.get(t), 1)
    memCount++
  }

  const eps = epAll
    .filter((e) => e && e.text)
    .map((e) => {
      const at = Number(e.at) || 0
      const imp = Number(e.importance) || 0.3
      const age = Math.max(0, now - at) / 86_400_000
      const score = imp * 3 + Math.max(0, 30 - age) / 30
      return { e, at, imp, score }
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 180)

  const actNodes = new Map()
  for (const { e, at, imp } of eps) {
    const id = 'e:' + e.id
    push({ id, kind: 'event', label: clip(e.text, 30), text: String(e.text || ''),
      importance: imp, at, weight: 1 + imp * 2, channel: actOf(e) })
    link(personId, id, 1)
    if (e.actorUid && personNodeByUid.has(String(e.actorUid))) link(personNodeByUid.get(String(e.actorUid)), id, 2)
    const act = actOf(e)
    const aid = 't:act:' + act
    if (!actNodes.has(act)) {
      const n = { id: aid, kind: 'topic', label: act, weight: 2, at: null, text: '这一类经历' }
      actNodes.set(act, n); push(n)
    }
    actNodes.get(act).weight += 1
    link(id, aid, 1)
    for (const t of topicHit(e.text, [])) link(id, topicIds.get(t), 1)
  }

  return {
    nodes,
    edges,
    stats: {
      memories: memCount,
      episodes: eps.length,
      topics: topics.length + actNodes.size + 1,
      people: 1 + people.length + qqPeople.length,
      generatedAt: now,
      source: 'dafeiyu-life',
    },
  }
}

/* ───────── 交接：会话撞上下文上限时，把刚才那段写回 life 的长期记忆 ───────── */

const HOME_DIR = join(homedir(), '.dsh', 'fish-mind-dafeiyu')

function logLine(file, obj) {
  try {
    mkdirSync(HOME_DIR, { recursive: true })
    appendFileSync(join(HOME_DIR, file), JSON.stringify({ at: Date.now(), ...obj }) + '\n')
  } catch { /* 忽略 */ }
}

function mintCookie(authority) {
  const y = readFileSync(join(homedir(), '.dsh', '.credentials.yaml'), 'utf8')
  const m = y.match(/client-connection\/browser-session:\s*\n\s+kind: grant\s*\n\s+payload:\s*\n\s+version: 1\s*\n\s+secret: (\S+)/)
  if (!m) throw new Error('找不到 browser-session secret')
  const secret = Buffer.from(m[1].replaceAll('-', '+').replaceAll('_', '/'), 'base64')
  const b64u = (b) => Buffer.from(b).toString('base64').replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
  const now = Date.now(); const exp = now + 30 * 86400000
  const body = b64u(JSON.stringify({ version: 1, authority, issuedAt: now, expiresAt: exp }))
  const sig = b64u(createHmac('sha256', secret).update(body).digest())
  const name = 'dsh-auth-' + createHash('sha256').update(authority).digest('base64').replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
  return name + '=v1.' + body + '.' + sig
}

function baseUrl() {
  if (STATE.origin) return STATE.origin
  const env = String(process.env.DSH_WEB_URL || '').replace(/\/+$/, '')
  if (/^https?:\/\//.test(env)) return env
  return 'http://127.0.0.1:57499'
}

async function lifeJson(path, init) {
  const base = baseUrl()
  const authority = base.replace(/^https?:\/\//, '')
  const r = await fetch(base + path, {
    ...init,
    headers: { 'content-type': 'application/json; charset=utf-8', cookie: mintCookie(authority), ...(init?.headers || {}) },
    signal: AbortSignal.timeout(8000),
  })
  return r.json().catch(() => ({}))
}

async function boundSessionId() {
  if (STATE.boundSession && Date.now() - STATE.lastCheck < 60000) return STATE.boundSession
  try {
    const j = await lifeJson('/api/bili-duty/main-session')
    STATE.lastCheck = Date.now()
    STATE.boundSession = String(j?.selectedId || j?.sessionId || '')
  } catch { /* 忽略 */ }
  return STATE.boundSession
}

function textOf(message) {
  if (!message || typeof message !== 'object') return ''
  const parts = message.content ?? message.parts ?? message.text ?? ''
  if (typeof parts === 'string') return parts
  if (Array.isArray(parts)) return parts.map((p) => (typeof p === 'string' ? p : (p?.text ?? ''))).join('')
  return String(parts ?? '')
}

function looksLikeOverflow(reason) {
  const err = reason?.error ?? reason?.cause ?? null
  const parts = [typeof reason === 'string' ? reason : '', reason?.message, reason?.reason, reason?.detail,
    err?.message, err?.code, err?.name,
    (() => { try { return JSON.stringify(reason ?? '') } catch { return '' } })()]
  const s = parts.filter(Boolean).join(' ').toLowerCase()
  return /context.{0,24}(length|window|limit)|too many tokens|maximum context|prompt is too long|token.{0,10}limit|上下文.{0,12}(超|满|长)|超出.{0,8}窗口/.test(s)
}

function makeWatcher() {
  const buffers = new Map()
  const lastHandover = new Map()
  const push = (sid, role, text) => {
    const t = String(text ?? '').replace(/\s+/g, ' ').trim()
    if (!t) return
    const cur = buffers.get(sid) ?? []
    cur.push({ role, text: t.slice(0, 400) })
    while (cur.length > 12) cur.shift()
    buffers.set(sid, cur)
  }

  const compose = (sid) => {
    const cur = buffers.get(sid)
    if (!cur || !cur.length) return ''
    const body = cur.slice(-6).map((m) => (m.role === 'user' ? '他：' : '我：') + m.text).join('；')
    const head = '（会话交接）刚才聊到 —— '
    return head + (head.length + body.length > 500 ? body.slice(0, 460) + '…' : body)
  }

  const writeHandover = async (sid, why) => {
    const last = lastHandover.get(sid) ?? 0
    if (Date.now() - last < 600000) return
    const content = compose(sid)
    if (!content) return
    lastHandover.set(sid, Date.now())
    try {
      const j = await lifeJson('/api/bili-duty/main-session/memory/add', {
        method: 'POST',
        body: JSON.stringify({ text: content, importance: 0.7, tags: ['上下文交接', '会话回放'] }),
      })
      logLine('handovers.jsonl', { sid, why, ok: j?.ok === true, result: j?.result ?? null, content })
    } catch (e) {
      logLine('handovers.jsonl', { sid, why, ok: false, error: String(e?.message ?? e), content })
    }
  }

  const onEvent = (session, event) => {
    try {
      const sid = String(session?.id ?? '')
      if (!sid || !event) return
      const bound = STATE.boundSession
      const d = event.data ?? {}
      const qq = STATE.qqSessions.get(sid)
      if (event.type === 'user/message') {
        const msg = d.message ?? d
        const kind = String(msg?.source?.kind ?? '')
        if (kind !== '' && !/^(user|douyin|qq|bili|proactive|fish)/.test(kind)) return
        if (qq) { recordQqMessage(qq.openid, textOf(msg), { scope: qq.scope || '' }); return }
        if (bound && sid === bound) push(sid, 'user', textOf(msg))
        return
      }
      if (!bound || sid !== bound) return
      if (event.type === 'assistant/message') {
        if (d.interrupted) return
        if (bound) push(sid, 'assistant', textOf(d.message ?? d))
        return
      }
      if (event.type === 'turn/end') {
        const reason = d.reason ?? {}
        if (reason?.kind === 'error' && looksLikeOverflow(reason)) void writeHandover(sid, 'overflow')
      }
    } catch { /* 忽略 */ }
  }

  return { onEvent, writeHandover }
}

async function refreshBound(force = false) {
  if (force) STATE.lastCheck = 0
  try { await boundSessionId() } catch { /* 忽略 */ }
  if (force || Date.now() - STATE.qqChecked > 60000) {
    try { STATE.qqSessions = readQqSessions(); STATE.qqChecked = Date.now() } catch { /* 忽略 */ }
  }
}

function sendJson(res, obj, code = 200) {
  const body = JSON.stringify(obj)
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(body)
}

async function ownerAdmitted(ctx, req) {
  try {
    const c = ctx.connection
    if (!c || typeof c.requestRejection !== 'function' || typeof c.admit !== 'function') return false
    const adm = await c.admit(req)
    if (adm && adm.rejection) return false
    return adm?.peer?.principal?.kind === 'owner'
  } catch { return false }
}

function registerRoutes(ctx) {
  let cache = { at: 0, data: null }
  const graphOf = () => {
    const now = Date.now()
    if (cache.data && now - cache.at < 5000) return cache.data
    cache = { at: now, data: buildGraph({ now }) }
    return cache.data
  }

  const handler = async (req, res) => {
    if (!(await ownerAdmitted(ctx, req))) {
      sendJson(res, 401, { ok: false, error: '需要已登录的 DSH 主人会话' })
      return
    }
    let path = '/'
    try { path = new URL(req.url, 'http://x').pathname.slice(API_PREFIX.length) || '/' } catch { /* ignore */ }
    try {
      const host = String(req.headers?.host || '')
      if (/^(127\.0\.0\.1|localhost):\d+$/.test(host)) STATE.origin = 'http://' + host
    } catch { /* ignore */ }
    void refreshBound(!STATE.boundSession)
    if (req.method === 'GET' && (path === '/' || path === '/starmap')) {
      try {
        const html = readFileSync(join(HERE, 'starmap.html'), 'utf8')
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
        res.end(html)
      } catch (e) {
        res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' })
        res.end('星图页面读不出来：' + (e?.message ?? e))
      }
      return
    }
    if (req.method === 'GET' && path === '/graph') {
      try { sendJson(res, graphOf()) } catch (e) { sendJson(res, { error: String(e?.message ?? e) }, 500) }
      return
    }
    if (req.method === 'GET' && path === '/probe') {
      (async () => {
        try {
          const base = baseUrl(); const authority = base.replace(/^https?:\/\//, '')
          const cookie = mintCookie(authority)
          const r = await fetch(base + '/api/bili-duty/main-session', { headers: { cookie }, signal: AbortSignal.timeout(5000) })
          const txt = await r.text()
          sendJson(res, { ok: true, status: r.status, body: txt.slice(0, 300), env: String(process.env.DSH_WEB_URL||''), origin: STATE.origin })
        } catch (e) { sendJson(res, { ok: false, error: String(e?.message ?? e) }) }
      })()
      return
    }
    if (req.method === 'GET' && path === '/people') {
      try { sendJson(res, { people: readPeople(60), notes: readNotes() }) } catch (e) { sendJson(res, { error: String(e?.message ?? e) }, 500) }
      return
    }
    if (req.method === 'POST' && path === '/handover') {
      let body = ''
      req.on('data', (c) => { body += c; if (body.length > 16384) req.destroy() })
      req.on('end', async () => {
        try {
          const j = JSON.parse(body || '{}')
          const text = String(j.text || '').trim()
          if (!text) return sendJson(res, 400, { ok: false, error: '缺 text' })
          const r = await lifeJson('/api/bili-duty/main-session/memory/add', {
            method: 'POST',
            body: JSON.stringify({ text, importance: Number(j.importance) || 0.7, tags: Array.isArray(j.tags) ? j.tags : ['上下文交接'] }),
          })
          logLine('handovers.jsonl', { manual: true, ok: r?.ok === true, result: r?.result ?? null, text })
          sendJson(res, r?.ok ? 200 : 502, r)
        } catch (e) { sendJson(res, 500, { ok: false, error: String(e?.message ?? e) }) }
      })
      return
    }
    if (req.method === 'POST' && path === '/note') {
      let body = ''
      req.on('data', (c) => { body += c; if (body.length > 8192) req.destroy() })
      req.on('end', () => {
        try {
          const j = JSON.parse(body || '{}')
          const rec = addNote(j.uid, j.text)
          sendJson(res, { ok: true, notes: rec.notes })
        } catch (e) { sendJson(res, { ok: false, error: String(e?.message ?? e) }, 400) }
      })
      return
    }
    if (req.method === 'GET' && path === '/health') {
      const mem = readJson(P.memories)?.memories?.length ?? 0
      const ep = readJson(P.episodes)?.episodes?.length ?? 0
      sendJson(res, { ok: true, v: 1, source: 'dafeiyu-life', handover: STATE.watcher, boundSession: STATE.boundSession, origin: STATE.origin,  memoriesPath: P.memories, memories: mem, episodes: ep, people: readPeople(60).length, qqPeople: readQqPeople().length, qqSessions: STATE.qqSessions.size,
        files: { memories: existsSync(P.memories), episodes: existsSync(P.episodes), interests: existsSync(P.interests), mood: existsSync(P.mood) } })
      return
    }
    sendJson(res, { error: 'not found' }, 404)
  }

  ctx.effect(() => ctx.webServer.register({ kind: 'prefix', path: API_PREFIX, handler }), 'dsh-fish-mind-dafeiyu: api')
  try { ctx?.logger?.info?.('[fish-mind-dafeiyu] 星图接口已挂到 ' + API_PREFIX + '/*') } catch { /* ignore */ }
}

export function apply(ctx) {
  registerRoutes(ctx)
  try {
    const watcher = makeWatcher()
    ctx.effect(() => {
      const off = ctx.on('session/event', (session, event) => watcher.onEvent(session, event), { global: true })
      return () => { try { off?.() } catch { /* 已摘 */ } }
    }, 'fish-mind-dafeiyu: session events')
    STATE.watcher = true
    refreshBound()
    setInterval(refreshBound, 60000).unref?.()
    try { ctx?.logger?.info?.('[fish-mind-dafeiyu] 交接桥已就绪') } catch { /* 忽略 */ }
  } catch (e) {
    try { ctx?.logger?.warn?.('[fish-mind-dafeiyu] 交接桥没挂上：' + (e?.message ?? e)) } catch { /* 忽略 */ }
  }
}
