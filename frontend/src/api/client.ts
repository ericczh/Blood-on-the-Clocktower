import type { Character, Script, Game, Seat, Day } from '../lib/types'

async function req<T>(url: string, opts: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...opts,
  })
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
  createCharacter: (data: Partial<Character> & { adminPassword: string }) => req<Character>('/api/characters', { method: 'POST', ...j(data) }),
  updateCharacter: (id: string, data: Partial<Character> & { adminPassword: string }) => req<Character>(`/api/characters/${id}`, { method: 'PUT', ...j(data) }),
  deleteCharacter: (id: string, adminPassword: string) => req<{ ok: boolean }>(`/api/characters/${id}`, { method: 'DELETE', ...j({ adminPassword }) }),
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
  createScript: (data: { name: string; characterIds: string[] }) => req<Script>('/api/scripts', { method: 'POST', ...j(data) }),
  updateScript: (id: string, data: { name: string; characterIds: string[]; adminPassword?: string }) => req<Script>(`/api/scripts/${id}`, { method: 'PUT', ...j(data) }),
  deleteScript: (id: string, adminPassword: string) => req<{ ok: boolean }>(`/api/scripts/${id}`, { method: 'DELETE', ...j({ adminPassword }) }),
  setScriptLock: (id: string, locked: boolean, adminPassword: string) => req<Script>(`/api/scripts/${id}/lock`, { method: 'POST', ...j({ locked, adminPassword }) }),

  // 对局
  listGames: () => req<Game[]>('/api/games'),
  getGame: (id: string) => req<Game>(`/api/games/${id}`),
  createGame: (scriptId: string, playerCount: number) => req<Game>('/api/games', { method: 'POST', ...j({ scriptId, playerCount }) }),
  updateSeat: (gid: string, seatId: number, data: Partial<Seat>) => req<Game>(`/api/games/${gid}/seats/${seatId}`, { method: 'PATCH', ...j(data) }),
  addDay: (gid: string) => req<Game>(`/api/games/${gid}/days`, { method: 'POST' }),
  updateDay: (gid: string, idx: number, data: Partial<Day>) => req<Game>(`/api/games/${gid}/days/${idx}`, { method: 'PATCH', ...j(data) }),
  finishGame: (gid: string, winner: string) => req<Game>(`/api/games/${gid}/finish`, { method: 'POST', ...j({ winner }) }),
  deleteGame: (gid: string) => req<{ ok: boolean }>(`/api/games/${gid}`, { method: 'DELETE' }),

  // 文件
  uploadFile: async (file: File) => {
    const fd = new FormData()
    fd.append('file', file)
    const res = await fetch('/api/files', { method: 'POST', body: fd })
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail || '上传失败')
    return res.json() as Promise<{ filename: string; url: string }>
  },

  syncWiki: () => req<{ ok: boolean; message?: string }>('/api/sync/wiki', { method: 'POST' }),
}
