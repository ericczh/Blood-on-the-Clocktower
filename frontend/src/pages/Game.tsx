import { useMemo, useState, useEffect } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/client'
import { ROUTES, TYPE_LABELS, TYPE_ORDER, imageUrl } from '../lib/constants'
import { CharToken, Loading, ErrorMsg } from '../components/ui'
import { useConfirm } from '../components/Confirm'
import type { Character, CharType, Game, Seat } from '../lib/types'

/** 角色网格选择(整窗大网格,所有角色按阵营分组 + 搜索)。 */
function RoleGrid({ grouped, value, onPick }: {
  grouped: Map<CharType, Character[]>
  value: string
  onPick: (id: string) => void
}) {
  const [q, setQ] = useState('')
  const kw = q.trim().toLowerCase()
  return (
    <>
      <input autoFocus className="input mb-2" placeholder="搜索角色…" value={q} onChange={(e) => setQ(e.target.value)} />
      <button type="button"
        className={`text-sm px-3 py-1.5 rounded mb-2 ${!value ? 'btn btn-primary' : 'btn btn-ghost'}`}
        onClick={() => onPick('')}>未分配 / 清除</button>
      <div className="overflow-y-auto" style={{ maxHeight: '60vh' }}>
        {TYPE_ORDER.filter((t) => grouped.has(t)).map((t) => {
          const list = grouped.get(t)!.filter((c) => !kw || c.name.toLowerCase().includes(kw) || (c.nameEn ?? '').toLowerCase().includes(kw))
          if (!list.length) return null
          return (
            <div key={t} className="mb-2">
              <div className={`text-xs mb-1 font-bold type-${t}`}>{TYPE_LABELS[t]}</div>
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
                {list.map((c) => (
                  <button key={c.id} type="button" data-testid="role-option"
                    className="flex flex-col items-center gap-1 p-2 rounded text-center hover:bg-[#2a2a3e]"
                    style={{ border: '1px solid', borderColor: value === c.id ? '#4f46e5' : 'transparent', background: value === c.id ? 'rgba(79,70,229,0.2)' : undefined }}
                    onClick={() => onPick(c.id)}>
                    <CharToken char={c} sm />
                    <span className="text-xs truncate w-full">{c.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )
        })}
      </div>
    </>
  )
}

export default function GamePage() {
  const { id } = useParams()
  const gid = id!
  const nav = useNavigate()
  const qc = useQueryClient()
  const confirmDialog = useConfirm()
  const key = ['game', gid]

  const gameQ = useQuery({ queryKey: key, queryFn: () => api.getGame(gid) })
  const charsQ = useQuery({ queryKey: ['characters'], queryFn: () => api.listCharacters() })

  const [editSeat, setEditSeat] = useState<{ id: number; mode: 'role' | 'info' } | null>(null)
  const [dayIdx, setDayIdx] = useState(0)
  const [dayNotes, setDayNotes] = useState('')

  const game = gameQ.data
  const charMap = useMemo(() => {
    const m = new Map<string, Character>()
    for (const c of charsQ.data ?? []) m.set(c.id, c)
    return m
  }, [charsQ.data])

  // 该剧本的角色按阵营分组(角色网格用)
  const scriptQ = useQuery({
    queryKey: ['script', game?.scriptId],
    queryFn: () => api.getScript(game!.scriptId),
    enabled: !!game?.scriptId,
  })
  const grouped = useMemo(() => {
    const m = new Map<CharType, Character[]>()
    for (const cid of scriptQ.data?.characterIds ?? []) {
      const c = charMap.get(cid)
      if (c) { const a = m.get(c.type) ?? []; a.push(c); m.set(c.type, a) }
    }
    return m
  }, [scriptQ.data, charMap])

  useEffect(() => {
    if (game && game.days[dayIdx]) setDayNotes(game.days[dayIdx].notes ?? '')
  }, [game, dayIdx])

  // —— 乐观更新:服务端返回完整 game,直接写入缓存,无整页刷新 ——
  const onGame = (g: Game) => qc.setQueryData(key, g)
  const seatMut = useMutation({ mutationFn: (v: { seatId: number; data: Partial<Seat> }) => api.updateSeat(gid, v.seatId, v.data), onSuccess: onGame })
  const dayMut = useMutation({ mutationFn: (v: { idx: number; notes: string }) => api.updateDay(gid, v.idx, { notes: v.notes }), onSuccess: onGame })
  const addDayMut = useMutation({ mutationFn: () => api.addDay(gid), onSuccess: (g) => { onGame(g); setDayIdx(g.days.length - 1) } })
  const finishMut = useMutation({ mutationFn: (winner: string) => api.finishGame(gid, winner), onSuccess: onGame })

  if (gameQ.isLoading || charsQ.isLoading) return <Loading />
  if (gameQ.error) return <ErrorMsg error={gameQ.error} />
  if (!game) return <ErrorMsg error="对局不存在" />

  const n = game.seats.length
  const seatType = (s: Seat): string => (s.characterId && charMap.get(s.characterId)?.type) || 'none'
  const seatLabel = (s: Seat): string => {
    const c = s.characterId ? charMap.get(s.characterId) : undefined
    return s.playerName || c?.name || '空'
  }
  const sel = editSeat ? game.seats.find((s) => s.id === editSeat.id) : undefined
  const updSeat = (data: Partial<Seat>) => editSeat && seatMut.mutate({ seatId: editSeat.id, data })
  const patchLocal = (data: Partial<Seat>) => sel && onGame({ ...game, seats: game.seats.map((s) => s.id === sel.id ? { ...s, ...data } : s) })

  return (
    <div className="max-w-3xl mx-auto">
      <div className="flex items-center gap-2 mb-3">
        <Link to={ROUTES.home} className="text-gray-500 hover:text-white">← 返回</Link>
        <h1 className="text-lg font-bold flex-1">{game.scriptName}</h1>
        {game.status === 'active'
          ? <span className="text-xs px-2 py-1 rounded-full" style={{ background: 'rgba(34,197,94,0.15)', color: '#4ade80' }}>进行中</span>
          : <span className="text-xs px-2 py-1 rounded-full" style={{ background: game.winner === 'good' ? 'rgba(74,158,255,0.15)' : 'rgba(239,68,68,0.15)', color: game.winner === 'good' ? '#60a5fa' : '#f87171' }}>{game.winner === 'good' ? '善良胜利' : '邪恶胜利'}</span>}
      </div>

      {game.distribution && (
        <p className="text-center text-xs text-gray-500 mb-2">
          {n}人 推荐配置 — 镇民 {game.distribution[0]} · 外来者 {game.distribution[1]} · 爪牙 {game.distribution[2]} · 恶魔 {game.distribution[3]}
        </p>
      )}

      {/* 座位环(整页大圆桌)。点圆圈选角色;点名字改玩家名。 */}
      <div className="seat-ring">
        {game.seats.map((s, i) => {
          const angle = -Math.PI / 2 + (i * 2 * Math.PI) / n
          const xp = 50 + 44 * Math.cos(angle)
          const yp = 50 + 44 * Math.sin(angle)
          const c = s.characterId ? charMap.get(s.characterId) : undefined
          const img = imageUrl(c?.image)
          return (
            <div key={s.id} className="seat-wrap" style={{ left: `${xp}%`, top: `${yp}%` }}>
              <div
                className={`seat-dot seat-type-${seatType(s)} ${s.alive ? '' : 'dead'} ${s.drunkPoisoned ? 'drunk-poison' : ''}`}
                onClick={() => setEditSeat({ id: s.id, mode: 'role' })}
                data-testid={`seat-${s.id}`}>
                {img
                  ? <><img className="seat-fill" src={img} alt="" /><span className="seat-num-badge">{s.id}</span></>
                  : <span className="seat-num-center">{s.id}</span>}
              </div>
              <button type="button" className="seat-label hover:text-white" data-testid={`seat-${s.id}-name`}
                onClick={() => setEditSeat({ id: s.id, mode: 'info' })}>
                {seatLabel(s)}
              </button>
            </div>
          )
        })}
      </div>

      {/* 点圆圈:角色网格大窗 */}
      {sel && editSeat?.mode === 'role' && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center px-4" style={{ background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(2px)' }} onClick={() => setEditSeat(null)}>
          <div className="card p-4 w-full max-w-lg max-h-[88vh] overflow-y-auto" data-testid="role-modal" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center mb-3">
              <h3 className="font-bold flex-1">座位 {sel.id} · 选择角色</h3>
              <button className="text-gray-500 hover:text-white" onClick={() => setEditSeat(null)} data-testid="role-close">✕</button>
            </div>
            <RoleGrid grouped={grouped} value={sel.characterId} onPick={(cid) => { updSeat({ characterId: cid }); setEditSeat(null) }} />
          </div>
        </div>
      )}

      {/* 点名字:玩家信息弹窗 */}
      {sel && editSeat?.mode === 'info' && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center px-4" style={{ background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(2px)' }} onClick={() => setEditSeat(null)}>
          <div className="card p-4 w-full max-w-sm" data-testid="seat-info" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center mb-3">
              <h3 className="font-bold flex-1">座位 {sel.id}</h3>
              <button className="text-gray-500 hover:text-white" onClick={() => setEditSeat(null)} data-testid="seat-info-close">✕</button>
            </div>
            <label className="text-xs text-gray-400">玩家昵称</label>
            <input className="input mt-1" value={sel.playerName} data-testid="seat-name-input" autoFocus
              onChange={(e) => patchLocal({ playerName: e.target.value })}
              onBlur={(e) => updSeat({ playerName: e.target.value })} />
            <div className="flex gap-4 mt-3">
              <label className="text-sm flex items-center gap-1"><input type="checkbox" checked={sel.alive} onChange={(e) => updSeat({ alive: e.target.checked })} data-testid="seat-alive" /> 存活</label>
              <label className="text-sm flex items-center gap-1"><input type="checkbox" checked={sel.hasVote} onChange={(e) => updSeat({ hasVote: e.target.checked })} /> 有票</label>
              <label className="text-sm flex items-center gap-1"><input type="checkbox" checked={sel.drunkPoisoned} onChange={(e) => updSeat({ drunkPoisoned: e.target.checked })} /> 醉/毒</label>
            </div>
            <div className="mt-3">
              <label className="text-xs text-gray-400">备注</label>
              <textarea className="input mt-1 h-20" value={sel.notes}
                onChange={(e) => patchLocal({ notes: e.target.value })}
                onBlur={(e) => updSeat({ notes: e.target.value })} />
            </div>
          </div>
        </div>
      )}

      {/* 时间线 */}
      <div className="flex items-center gap-2 mb-2 flex-wrap">
        {game.days.map((d, i) => (
          <button key={i} onClick={() => setDayIdx(i)}
            className="text-xs px-3 py-1 rounded-full"
            style={{ background: i === dayIdx ? '#4f46e5' : '#2a2a3e', color: i === dayIdx ? '#fff' : '#aaa' }}>
            {d.dayNumber === 0 ? '首夜' : `第${d.dayNumber}天`}
          </button>
        ))}
        {game.status === 'active' && <button className="text-xs px-3 py-1 rounded-full btn-ghost" onClick={() => addDayMut.mutate()} data-testid="add-day">+ 新一天</button>}
      </div>

      <div className="card p-3 mb-4">
        <label className="text-xs text-gray-400">本轮记录</label>
        <textarea className="input mt-1 h-28" value={dayNotes} data-testid="day-notes"
          onChange={(e) => setDayNotes(e.target.value)}
          onBlur={() => dayMut.mutate({ idx: dayIdx, notes: dayNotes })} />
      </div>

      {game.status === 'active' && (
        <div className="flex gap-3">
          <button className="btn flex-1" style={{ background: '#2563eb', color: '#fff' }} onClick={async () => { if (await confirmDialog('确认善良阵营胜利？', { danger: false, okText: '善良胜利' })) finishMut.mutate('good') }} data-testid="win-good">善良胜利</button>
          <button className="btn btn-danger flex-1" onClick={async () => { if (await confirmDialog('确认邪恶阵营胜利？', { okText: '邪恶胜利' })) finishMut.mutate('evil') }} data-testid="win-evil">邪恶胜利</button>
        </div>
      )}

      <div className="flex gap-3 mt-4">
        <button className="btn btn-ghost" onClick={async () => { if (await confirmDialog('删除该对局？')) { await api.deleteGame(gid); nav(ROUTES.home) } }}>删除对局</button>
      </div>
    </div>
  )
}
