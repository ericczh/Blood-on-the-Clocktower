import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/client'
import { ROUTES, TYPE_LABELS, TYPE_ORDER, fmtDate, dayStartEpoch, dayEndEpoch } from '../lib/constants'
import { Loading, ErrorMsg } from '../components/ui'
import { useConfirm } from '../components/Confirm'
import { useAuth } from '../components/Auth'
import { DateField } from '../components/DateField'
import { guestId } from '../lib/guest'
import type { CharType, Game, Script } from '../lib/types'

/** 可搜索的板子下拉(自定义,支持输入筛选)。 */
function ScriptSelect({ scripts, value, onChange }: { scripts: Script[]; value: string; onChange: (id: string) => void }) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const selected = scripts.find((s) => s.id === value)
  const kw = q.trim().toLowerCase()
  const filtered = kw ? scripts.filter((s) => s.name.toLowerCase().includes(kw)) : scripts
  return (
    <div className="relative">
      <button type="button" className="input text-left flex justify-between items-center" onClick={() => setOpen((o) => !o)} data-testid="script-select">
        <span className={selected ? '' : 'text-gray-500'}>{selected ? `${selected.name}（${selected.characterIds.length}角色）` : '-- 请选择 --'}</span>
        <span className="text-gray-500">▾</span>
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute z-50 mt-1 w-full card p-2 max-h-64 overflow-y-auto">
            <input autoFocus className="input mb-1" placeholder="搜索板子…" value={q} onChange={(e) => setQ(e.target.value)} data-testid="script-search" />
            {filtered.map((s) => (
              <button key={s.id} type="button" data-testid="script-option"
                className="block w-full text-left text-sm px-2 py-1.5 rounded hover:bg-[#2a2a3e]"
                onClick={() => { onChange(s.id); setOpen(false); setQ('') }}>
                {s.name} <span className="text-xs text-gray-500">（{s.characterIds.length}角色）</span>
              </button>
            ))}
            {filtered.length === 0 && <p className="text-xs text-gray-500 px-2 py-1">无匹配板子</p>}
          </div>
        </>
      )}
    </div>
  )
}

const PAGE = 10

export default function Home() {
  const nav = useNavigate()
  const qc = useQueryClient()
  const confirmDialog = useConfirm()
  const auth = useAuth()
  const [scriptId, setScriptId] = useState('')
  const [players, setPlayers] = useState(7)
  const [page, setPage] = useState(1)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')

  const charsQ = useQuery({ queryKey: ['characters'], queryFn: () => api.listCharacters() })
  const scriptsQ = useQuery({ queryKey: ['scripts'], queryFn: () => api.listScripts() })
  const activeQ = useQuery({ queryKey: ['myGames', 'active'], queryFn: () => api.listMyGames({ status: 'active', pageSize: 100 }) })
  const histQ = useQuery({
    queryKey: ['myGames', 'finished', page, from, to],
    queryFn: () => api.listMyGames({
      status: 'finished', page, pageSize: PAGE,
      dateFrom: from ? dayStartEpoch(from) : undefined,
      dateTo: to ? dayEndEpoch(to) : undefined,
    }),
  })

  const counts = useMemo(() => {
    const m: Record<string, number> = {}
    for (const c of charsQ.data ?? []) m[c.type] = (m[c.type] ?? 0) + 1
    return m
  }, [charsQ.data])

  const invalidate = () => qc.invalidateQueries({ queryKey: ['myGames'] })
  const createGame = useMutation({ mutationFn: () => api.createGame(scriptId, players), onSuccess: (g) => { invalidate(); nav(ROUTES.game(g.id)) } })
  const delGame = useMutation({ mutationFn: (id: string) => api.deleteGame(id), onSuccess: invalidate })
  const saveGame = useMutation({ mutationFn: (id: string) => api.saveGame(id), onSuccess: invalidate, onError: (e) => alert((e as Error).message) })
  const claim = useMutation({
    mutationFn: () => api.claimOwnerless(guestId()),
    onSuccess: (r) => { invalidate(); alert(r.count ? `已归入 ${r.count} 场对局到你的账号` : '没有可归入的对局') },
    onError: (e) => alert((e as Error).message),
  })

  if (charsQ.isLoading || scriptsQ.isLoading) return <Loading />
  if (charsQ.error) return <ErrorMsg error={charsQ.error} />

  const total = charsQ.data?.length ?? 0
  const active = activeQ.data?.items ?? []
  const finished = histQ.data?.items ?? []
  const histTotal = histQ.data?.total ?? 0
  const pages = Math.max(1, Math.ceil(histTotal / PAGE))

  const Row = ({ g }: { g: Game }) => (
    <div className="card p-4 mb-2 flex justify-between items-center gap-2">
      <Link to={ROUTES.game(g.id)} className="flex-1 min-w-0">
        <div className="font-bold text-sm flex items-center gap-2">
          <span className="truncate">{g.scriptName}</span>
          {g.saved && <span className="text-[10px] text-amber-400 border border-amber-500/40 rounded px-1">已保存</span>}
        </div>
        <div className="text-xs text-gray-500">
          {fmtDate(g.createdAt)} · {g.seats.length}人 · {g.status === 'active' ? `${g.days.length}轮` : (g.winner === 'good' ? '善良胜' : '邪恶胜')}
        </div>
      </Link>
      {auth.user && !g.saved && (
        <button className="text-xs text-amber-400 hover:text-amber-300 whitespace-nowrap" onClick={() => saveGame.mutate(g.id)} data-testid="save-game">保存</button>
      )}
      <button className="text-red-400 text-xs hover:text-red-300 whitespace-nowrap" onClick={async () => { if (await confirmDialog('删除这局记录？')) delGame.mutate(g.id) }}>删除</button>
    </div>
  )

  return (
    <div className="max-w-2xl mx-auto">
      <h1 className="text-2xl font-bold text-center mb-1">血染钟楼</h1>
      <p className="text-center text-gray-500 text-sm mb-4">说书人助手</p>

      <div className="flex flex-wrap justify-center gap-2 mb-6">
        {TYPE_ORDER.filter((t) => counts[t]).map((t) => (
          <Link key={t} to={`${ROUTES.characters}?type=${t}`} className={`text-xs px-3 py-1 rounded-full type-${t}`} style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid currentColor' }}>
            {TYPE_LABELS[t as CharType]} {counts[t]}
          </Link>
        ))}
        <span className="text-xs px-3 py-1 rounded-full text-gray-400" style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid #444' }}>共 {total} 个角色</span>
      </div>

      {/* 新建对局 */}
      <div className="card p-5 mb-4">
        <h2 className="font-bold mb-3">新建对局</h2>
        <div className="space-y-3">
          <div>
            <label className="text-sm text-gray-400">选择板子</label>
            <div className="mt-1"><ScriptSelect scripts={scriptsQ.data ?? []} value={scriptId} onChange={setScriptId} /></div>
          </div>
          <div>
            <label className="text-sm text-gray-400">人数</label>
            <div className="flex items-center gap-3 mt-1">
              <input type="range" min={5} max={20} value={players} onChange={(e) => setPlayers(Number(e.target.value))} className="flex-1" />
              <span className="text-xl font-bold w-8 text-center">{players}</span>
            </div>
          </div>
          <button className="btn btn-primary w-full" disabled={!scriptId || createGame.isPending} onClick={() => createGame.mutate()} data-testid="start-game">
            {createGame.isPending ? '创建中…' : '开始对局'}
          </button>
          {createGame.error && <p className="flash-msg flash-error">{(createGame.error as Error).message}</p>}
        </div>
      </div>

      {/* 归属说明 / 归入历史 */}
      <p className="text-xs text-gray-500 mb-4 text-center">
        {auth.user
          ? <>对局已归到你的账号(<b className="text-gray-300">{auth.user.nickname}</b>)。<button className="text-indigo-400 underline" onClick={() => claim.mutate()} data-testid="claim-ownerless">归入历史/本机对局</button></>
          : <>未登录:对局按本机浏览器保存,仅保留最近 5 场未保存对局。<Link to={ROUTES.me} className="text-indigo-400 underline">登录</Link>后可永久保存。</>}
      </p>

      {active.length > 0 && (
        <>
          <h3 className="text-sm text-gray-400 mb-2">进行中</h3>
          {active.map((g) => <Row key={g.id} g={g} />)}
        </>
      )}

      <div className="flex items-center gap-2 mb-2 mt-6 flex-wrap">
        <h3 className="text-sm text-gray-400 flex-1">历史记录 <span className="text-xs">({histTotal})</span></h3>
        <DateField value={from} onChange={(v) => { setFrom(v); setPage(1) }} placeholder="开始日期" max={to || undefined} testId="date-from" />
        <span className="text-gray-600 text-xs">至</span>
        <DateField value={to} onChange={(v) => { setTo(v); setPage(1) }} placeholder="结束日期" min={from || undefined} testId="date-to" />
        {(from || to) && <button className="text-xs text-gray-400 underline" onClick={() => { setFrom(''); setTo(''); setPage(1) }}>清除</button>}
      </div>

      {finished.map((g) => <Row key={g.id} g={g} />)}
      {finished.length === 0 && <p className="text-center text-gray-600 py-6 text-sm">{histTotal === 0 ? '暂无历史对局' : '本页无数据'}</p>}

      {pages > 1 && (
        <div className="flex items-center justify-center gap-3 mt-3">
          <button className="btn btn-ghost text-sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} data-testid="page-prev">上一页</button>
          <span className="text-xs text-gray-400">第 {page} / {pages} 页</span>
          <button className="btn btn-ghost text-sm" disabled={page >= pages} onClick={() => setPage((p) => p + 1)} data-testid="page-next">下一页</button>
        </div>
      )}
    </div>
  )
}
