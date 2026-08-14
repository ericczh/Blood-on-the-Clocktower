import { useCallback, useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/client'
import type { Character, CharType, Game, GrimoireState, Reminder, Seat } from '../lib/types'

export const DEFAULT_GRIMOIRE: GrimoireState = {
  isNight: false,
  bluffs: ['', '', ''],
  fabled: [],
  nomination: null,
  markedPlayer: -1,
  voteHistory: [],
  isVoteHistoryAllowed: true,
  votingSpeed: 3000,
  timerSeconds: 0,
}

/** 界面偏好(缩放/背景/静音/侧栏)是本机口味,存 localStorage,不跟着对局走。 */
export interface Prefs {
  zoom: number
  background: string
  muted: boolean
  animations: boolean
  showNightOrder: boolean
  showOffScript: boolean   // 夜间顺序里是否显示不在场的角色
  publicView: boolean      // 隐藏角色(把屏幕转给玩家看时用)
}

const PREFS_KEY = 'botc_grimoire_prefs'
const DEFAULT_PREFS: Prefs = {
  zoom: 1, background: '', muted: false, animations: true,
  showNightOrder: true, showOffScript: false, publicView: false,
}

export function usePrefs() {
  const [prefs, setPrefs] = useState<Prefs>(() => {
    try {
      return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') }
    } catch {
      return DEFAULT_PREFS
    }
  })
  useEffect(() => {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs))
  }, [prefs])
  const set = useCallback(<K extends keyof Prefs>(key: K, value: Prefs[K]) => {
    setPrefs((p) => ({ ...p, [key]: value }))
  }, [])
  return { prefs, set }
}

/**
 * 一场对局的魔典视图所需的全部数据与写操作。
 *
 * 写操作一律「服务端返回完整 game → 直接塞进 query 缓存」,所以不用 invalidate,
 * 点一下标记不会整页闪。
 */
export function useGrimoire(gid: string) {
  const qc = useQueryClient()
  const key = ['game', gid]

  const gameQ = useQuery({ queryKey: key, queryFn: () => api.getGame(gid) })
  const charsQ = useQuery({ queryKey: ['characters'], queryFn: () => api.listCharacters() })
  const metaQ = useQuery({ queryKey: ['grimoireMeta'], queryFn: () => api.grimoireMeta(), staleTime: Infinity })

  const game = gameQ.data
  const scriptQ = useQuery({
    queryKey: ['script', game?.scriptId],
    queryFn: () => api.getScript(game!.scriptId),
    enabled: !!game?.scriptId,
  })

  const charMap = useMemo(() => {
    const m = new Map<string, Character>()
    for (const c of charsQ.data ?? []) m.set(c.id, c)
    return m
  }, [charsQ.data])

  /** 本板子的角色(按阵营分组,顺序沿用角色库排序)。 */
  const grouped = useMemo(() => {
    const m = new Map<CharType, Character[]>()
    for (const cid of scriptQ.data?.characterIds ?? []) {
      const c = charMap.get(cid)
      if (!c) continue
      const list = m.get(c.type) ?? []
      list.push(c)
      m.set(c.type, list)
    }
    return m
  }, [scriptQ.data, charMap])

  const scriptChars = useMemo(
    () => (scriptQ.data?.characterIds ?? []).map((id) => charMap.get(id)).filter(Boolean) as Character[],
    [scriptQ.data, charMap],
  )

  const gr: GrimoireState = { ...DEFAULT_GRIMOIRE, ...(game?.grimoire ?? {}) }

  const onGame = (g: Game) => qc.setQueryData(key, g)
  const refreshLists = () => {
    qc.invalidateQueries({ queryKey: ['myParticipated'] })
    qc.invalidateQueries({ queryKey: ['myGames'] })
  }

  const patchMut = useMutation({ mutationFn: (p: Partial<GrimoireState>) => api.patchGrimoire(gid, p), onSuccess: onGame })
  const seatMut = useMutation({ mutationFn: (v: { seatId: number; data: Partial<Seat> }) => api.updateSeat(gid, v.seatId, v.data), onSuccess: onGame })
  const seatsMut = useMutation({ mutationFn: (seats: Partial<Seat>[]) => api.replaceSeats(gid, seats), onSuccess: onGame })
  const addSeatMut = useMutation({ mutationFn: () => api.addSeat(gid), onSuccess: onGame })
  const removeSeatMut = useMutation({ mutationFn: () => api.removeSeat(gid), onSuccess: onGame })
  const assignMut = useMutation({ mutationFn: (v: { mapping: Record<number, string>; lock?: boolean }) => api.assignSetup(gid, v.mapping, v.lock), onSuccess: onGame })
  const lockMut = useMutation({ mutationFn: (locked: boolean) => api.setSetupLock(gid, locked), onSuccess: onGame })
  const finishMut = useMutation({ mutationFn: (winner: string) => api.finishGame(gid, winner), onSuccess: (g) => { onGame(g); refreshLists() } })
  const addDayMut = useMutation({ mutationFn: () => api.addDay(gid), onSuccess: onGame })
  const dayMut = useMutation({ mutationFn: (v: { idx: number; notes: string }) => api.updateDay(gid, v.idx, { notes: v.notes }), onSuccess: onGame })
  const claimMut = useMutation({
    mutationFn: (v: { seatId: number; claim: boolean }) => api.claimSeat(gid, v.seatId, v.claim),
    onSuccess: (g) => { onGame(g); refreshLists() },
    onError: (e) => alert((e as Error).message),
  })

  /** 本地先改、请求随后 —— 拖标记、改名这类高频操作不能等一个往返。 */
  const patchLocal = (p: Partial<GrimoireState>) => {
    if (game) onGame({ ...game, grimoire: { ...gr, ...p } })
  }
  const patch = (p: Partial<GrimoireState>) => {
    patchLocal(p)
    patchMut.mutate(p)
  }
  const patchSeatLocal = (seatId: number, data: Partial<Seat>) => {
    if (game) onGame({ ...game, seats: game.seats.map((s) => (s.id === seatId ? { ...s, ...data } : s)) })
  }
  const updateSeat = (seatId: number, data: Partial<Seat>) => {
    patchSeatLocal(seatId, data)
    seatMut.mutate({ seatId, data })
  }

  return {
    game, gr, charMap, grouped, scriptChars, script: scriptQ.data,
    meta: metaQ.data,
    isLoading: gameQ.isLoading || charsQ.isLoading,
    error: gameQ.error,
    patch, patchLocal, updateSeat, patchSeatLocal,
    replaceSeats: (seats: Partial<Seat>[]) => seatsMut.mutate(seats),
    addSeat: () => addSeatMut.mutate(),
    removeSeat: () => removeSeatMut.mutate(),
    assign: (mapping: Record<number, string>, lock?: boolean) => assignMut.mutate({ mapping, lock }),
    setLock: (locked: boolean) => lockMut.mutate(locked),
    finish: (winner: string) => finishMut.mutate(winner),
    addDay: () => addDayMut.mutate(),
    saveDayNotes: (idx: number, notes: string) => dayMut.mutate({ idx, notes }),
    claimSeat: (seatId: number, claim: boolean) => claimMut.mutate({ seatId, claim }),
    busy: assignMut.isPending || seatsMut.isPending,
  }
}

/**
 * 当前可用的备忘标记。规则与官方一致:
 *   - 在场角色的 reminders
 *   - 板子内所有角色的 remindersGlobal(角色没上场也能用,比如「是酒鬼」)
 *   - 在场传奇/奇遇角色的 reminders
 *   - 通用的「善良 / 邪恶 / 自定义笔记」
 */
export function availableReminders(
  seats: Seat[],
  charMap: Map<string, Character>,
  scriptChars: Character[],
  fabledIds: string[],
): Reminder[] {
  const out: Reminder[] = []
  const seen = new Set<string>()
  const push = (c: Character, name: string) => {
    const k = `${c.id}|${name}`
    if (seen.has(k)) return
    seen.add(k)
    out.push({ role: c.id, name, icon: c.icon || c.image || '' })
  }

  for (const seat of seats) {
    const c = seat.characterId ? charMap.get(seat.characterId) : undefined
    if (c) for (const r of c.reminders ?? []) push(c, r)
  }
  for (const c of scriptChars) for (const r of c.remindersGlobal ?? []) push(c, r)
  for (const id of fabledIds) {
    const c = charMap.get(id)
    if (c) for (const r of [...(c.reminders ?? []), ...(c.remindersGlobal ?? [])]) push(c, r)
  }
  out.push({ role: 'good', name: '善良', icon: '/grimoire/ui/good.png' })
  out.push({ role: 'evil', name: '邪恶', icon: '/grimoire/ui/evil.png' })
  out.push({ role: 'custom', name: '自定义笔记', icon: '' })
  return out
}
