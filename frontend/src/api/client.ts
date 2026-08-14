import type { Character, Script, Game, Seat, Day, User, GrimoireState } from '../lib/types'
import { guestId } from '../lib/guest'

// ── 登录态:token 存 localStorage,所有请求自动带上 ───────────────
const TOKEN_KEY = 'botc_token'
let authToken: string | null = localStorage.getItem(TOKEN_KEY)
export function setAuthToken(t: string | null) {
  authToken = t
  if (t) localStorage.setItem(TOKEN_KEY, t)
  else localStorage.removeItem(TOKEN_KEY)
}

async function req<T>(url: string, opts: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', 'X-Guest-Id': guestId(), ...(opts.headers as Record<string, string>) }
  if (authToken) headers['Authorization'] = `Bearer ${authToken}`
  const res = await fetch(url, { ...opts, headers })
  if (!res.ok) {
    let detail = `HTTP ${res.status}`
    try {
      const body = await res.json()
      detail = body.detail || detail
    } catch { /* ignore */ }
    throw new Error(detail)
  }
  if (res.status === 204) return undefined as T
  return res.json() as Promise<T>
}

const j = (body: unknown) => ({ body: JSON.stringify(body) })

export interface Meta {
  typeLabels: Record<string, string>
  distribution: Record<string, number[]>
}

/** 官方版本(剧本简介) */
export interface Edition {
  id: string
  name: string
  description?: string
  author?: string
  level?: string | number
  player_num?: string
  roles?: string[]
  additional?: string
  isOfficial?: boolean
}

/** 角色相克 */
export interface Jinx {
  id: string
  hatred: { id: string; reason: string }[]
}

export interface GrimoireMeta {
  editions: Edition[]
  jinxes: Jinx[]
  gameinfo: { townsfolk: number; outsider: number; minion: number; demon: number }[]
}

export interface ScriptImportResult {
  script?: Script
  matchedCount?: number
  createdRoles?: Character[]
  unknown?: string[]
  // preview=true 时返回的形状
  name?: string
  author?: string
  matched?: { id: string; name: string; type: string; image: string; sourceId: string }[]
  newRoles?: Partial<Character>[]
}

export const api = {
  meta: () => req<Meta>('/api/meta'),

  // 角色
  listCharacters: (params?: { types?: string[]; tags?: string[] }) => {
    const q = new URLSearchParams()
    if (params?.types?.length) q.set('types', params.types.join(','))
    if (params?.tags?.length) q.set('tags', params.tags.join(','))
    const qs = q.toString()
    return req<Character[]>(`/api/characters${qs ? '?' + qs : ''}`)
  },
  getCharacter: (id: string) => req<Character>(`/api/characters/${id}`),
  createCharacter: (data: Partial<Character>) => req<Character>('/api/characters', { method: 'POST', ...j(data) }),
  updateCharacter: (id: string, data: Partial<Character>) => req<Character>(`/api/characters/${id}`, { method: 'PUT', ...j(data) }),
  deleteCharacter: (id: string, adminPassword: string) => req<{ ok: boolean }>(`/api/characters/${id}`, { method: 'DELETE', ...j({ adminPassword }) }),
  setCharacterLock: (id: string, locked: boolean, adminPassword: string) => req<Character>(`/api/characters/${id}/lock`, { method: 'POST', ...j({ locked, adminPassword }) }),
  lockBulkCharacters: (ids: string[], locked: boolean, adminPassword: string) => req<{ ok: boolean; count: number }>('/api/characters/lock-bulk', { method: 'POST', ...j({ ids, locked, adminPassword }) }),
  reorderCharacters: (ids: string[], adminPassword: string) => req<{ ok: boolean; count: number }>('/api/characters/reorder', { method: 'POST', ...j({ ids, adminPassword }) }),
  setCharacterTagBulk: (tag: string, addIds: string[], removeIds: string[], adminPassword: string) => req<{ ok: boolean; count: number }>('/api/characters/tag-bulk', { method: 'POST', ...j({ tag, addIds, removeIds, adminPassword }) }),
  autoTag: () => req<{ ok: boolean; processed: number }>('/api/characters/auto-tag', { method: 'POST' }),

  // 剧本
  listScripts: (params?: { characters?: string[]; match?: 'all' | 'any' }) => {
    const q = new URLSearchParams()
    if (params?.characters?.length) q.set('characters', params.characters.join(','))
    if (params?.match) q.set('match', params.match)
    const qs = q.toString()
    return req<Script[]>(`/api/scripts${qs ? '?' + qs : ''}`)
  },
  getScript: (id: string) => req<Script>(`/api/scripts/${id}`),
  createScript: (data: { name: string; characterIds: string[]; description?: string; firstNightOrder?: string[]; otherNightOrder?: string[] }) => req<Script>('/api/scripts', { method: 'POST', ...j(data) }),
  updateScript: (id: string, data: { name: string; characterIds: string[]; description?: string; firstNightOrder?: string[]; otherNightOrder?: string[]; adminPassword?: string }) => req<Script>(`/api/scripts/${id}`, { method: 'PUT', ...j(data) }),
  deleteScript: (id: string, adminPassword: string) => req<{ ok: boolean }>(`/api/scripts/${id}`, { method: 'DELETE', ...j({ adminPassword }) }),
  setScriptLock: (id: string, locked: boolean, adminPassword: string) => req<Script>(`/api/scripts/${id}/lock`, { method: 'POST', ...j({ locked, adminPassword }) }),
  lockBulkScripts: (ids: string[], locked: boolean, adminPassword: string) => req<{ ok: boolean; count: number }>('/api/scripts/lock-bulk', { method: 'POST', ...j({ ids, locked, adminPassword }) }),
  reorderScripts: (ids: string[], adminPassword: string) => req<{ ok: boolean; count: number }>('/api/scripts/reorder', { method: 'POST', ...j({ ids, adminPassword }) }),

  // 对局
  listMyGames: (params?: { status?: string; page?: number; pageSize?: number; dateFrom?: number; dateTo?: number }) => {
    const q = new URLSearchParams()
    if (params?.status) q.set('status', params.status)
    if (params?.page) q.set('page', String(params.page))
    if (params?.pageSize) q.set('pageSize', String(params.pageSize))
    if (params?.dateFrom) q.set('dateFrom', String(params.dateFrom))
    if (params?.dateTo) q.set('dateTo', String(params.dateTo))
    const qs = q.toString()
    return req<{ items: Game[]; total: number; page: number; pageSize: number }>(`/api/games${qs ? '?' + qs : ''}`)
  },
  participatedGames: () => req<Game[]>('/api/games/mine'),
  saveGame: (gid: string) => req<Game>(`/api/games/${gid}/save`, { method: 'POST' }),
  claimOwnerless: (guestId: string) => req<{ ok: boolean; count: number }>('/api/games/claim-ownerless', { method: 'POST', ...j({ guestId }) }),
  getGame: (id: string) => req<Game>(`/api/games/${id}`),
  createGame: (scriptId: string, playerCount: number) => req<Game>('/api/games', { method: 'POST', ...j({ scriptId, playerCount }) }),
  updateSeat: (gid: string, seatId: number, data: Partial<Seat>) => req<Game>(`/api/games/${gid}/seats/${seatId}`, { method: 'PATCH', ...j(data) }),
  addSeat: (gid: string) => req<Game>(`/api/games/${gid}/seats`, { method: 'POST' }),
  removeSeat: (gid: string) => req<Game>(`/api/games/${gid}/seats/remove`, { method: 'POST' }),
  claimSeat: (gid: string, seatId: number, claim: boolean) => req<Game>(`/api/games/${gid}/seats/${seatId}/claim`, { method: 'POST', ...j({ claim }) }),
  assignSetup: (gid: string, mapping: Record<number, string>, lock = false) =>
    req<Game>(`/api/games/${gid}/assign`, { method: 'POST', ...j({ assignments: Object.entries(mapping).map(([seatId, characterId]) => ({ seatId: Number(seatId), characterId })), lock }) }),
  setSetupLock: (gid: string, locked: boolean) => req<Game>(`/api/games/${gid}/setup-lock`, { method: 'POST', ...j({ locked }) }),
  addDay: (gid: string) => req<Game>(`/api/games/${gid}/days`, { method: 'POST' }),
  updateDay: (gid: string, idx: number, data: Partial<Day>) => req<Game>(`/api/games/${gid}/days/${idx}`, { method: 'PATCH', ...j(data) }),
  finishGame: (gid: string, winner: string) => req<Game>(`/api/games/${gid}/finish`, { method: 'POST', ...j({ winner }) }),
  deleteGame: (gid: string) => req<{ ok: boolean }>(`/api/games/${gid}`, { method: 'DELETE' }),

  // 魔典
  replaceSeats: (gid: string, seats: Partial<Seat>[]) => req<Game>(`/api/games/${gid}/seats`, { method: 'PUT', ...j({ seats }) }),
  setGameScript: (gid: string, scriptId: string) => req<Game>(`/api/games/${gid}/script`, { method: 'POST', ...j({ scriptId }) }),
  patchGrimoire: (gid: string, patch: Partial<GrimoireState>) => req<Game>(`/api/games/${gid}/grimoire`, { method: 'PATCH', ...j({ patch }) }),
  grimoireMeta: () => req<GrimoireMeta>('/api/grimoire/meta'),
  importScript: (payload: { data?: unknown; url?: string; text?: string; name?: string; preview?: boolean; createNewRoles?: boolean }) =>
    req<ScriptImportResult>('/api/scripts/import', { method: 'POST', ...j(payload) }),
  importScriptFile: async (file: File) => {
    const fd = new FormData()
    fd.append('file', file)
    const res = await fetch('/api/scripts/import-file', { method: 'POST', body: fd, headers: authToken ? { Authorization: `Bearer ${authToken}` } : {} })
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail || '导入失败')
    return res.json() as Promise<ScriptImportResult>
  },

  // 文件
  uploadFile: async (file: File) => {
    const fd = new FormData()
    fd.append('file', file)
    const res = await fetch('/api/files', { method: 'POST', body: fd, headers: authToken ? { Authorization: `Bearer ${authToken}` } : {} })
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail || '上传失败')
    return res.json() as Promise<{ filename: string; url: string }>
  },

  // 板子截图 OCR 草稿
  ocrDraft: async (file: File) => {
    const fd = new FormData()
    fd.append('file', file)
    const res = await fetch('/api/scripts/ocr-draft', { method: 'POST', body: fd, headers: authToken ? { Authorization: `Bearer ${authToken}` } : {} })
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail || '识别失败')
    return res.json() as Promise<import('../lib/types').OcrDraft>
  },

  syncWiki: () => req<{ ok: boolean; message?: string }>('/api/sync/wiki', { method: 'POST' }),

  changeAdminPassword: (secondaryPassword: string, newPassword: string) =>
    req<{ ok: boolean }>('/api/admin/change-password', { method: 'POST', ...j({ secondaryPassword, newPassword }) }),
  verifyAdmin: (adminPassword: string) =>
    req<{ ok: boolean }>('/api/admin/verify', { method: 'POST', ...j({ adminPassword }) }),
  manageInviteCode: (adminPassword: string, code?: string, hint?: string) =>
    req<{ code: string; hint: string }>('/api/admin/invite-code', { method: 'POST', ...j({ adminPassword, code, hint }) }),
  inviteHint: () => req<{ hint: string }>('/api/auth/invite-hint'),

  // 账号
  register: (data: { username: string; password: string; nickname?: string; inviteCode: string }) =>
    req<{ token: string; user: User }>('/api/auth/register', { method: 'POST', ...j(data) }),
  login: (username: string, password: string) =>
    req<{ token: string; user: User }>('/api/auth/login', { method: 'POST', ...j({ username, password }) }),
  getMe: () => req<User>('/api/auth/me'),
  updateMe: (data: { nickname?: string; avatar?: string }) => req<User>('/api/auth/me', { method: 'PUT', ...j(data) }),
}
