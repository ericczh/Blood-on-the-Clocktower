import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/client'
import { ROUTES, TYPE_LABELS, TYPE_ORDER } from '../lib/constants'
import { Loading, ErrorMsg } from '../components/ui'
import { useConfirm } from '../components/Confirm'
import type { CharType, Script } from '../lib/types'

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

export default function Home() {
  const nav = useNavigate()
  const qc = useQueryClient()
  const confirmDialog = useConfirm()
  const [scriptId, setScriptId] = useState('')
  const [players, setPlayers] = useState(7)

  const charsQ = useQuery({ queryKey: ['characters'], queryFn: () => api.listCharacters() })
  const scriptsQ = useQuery({ queryKey: ['scripts'], queryFn: () => api.listScripts() })
  const gamesQ = useQuery({ queryKey: ['games'], queryFn: () => api.listGames() })

  const counts = useMemo(() => {
    const m: Record<string, number> = {}
    for (const c of charsQ.data ?? []) m[c.type] = (m[c.type] ?? 0) + 1
    return m
  }, [charsQ.data])

  const createGame = useMutation({
    mutationFn: () => api.createGame(scriptId, players),
    onSuccess: (g) => nav(ROUTES.game(g.id)),
  })
  const delGame = useMutation({
    mutationFn: (id: string) => api.deleteGame(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['games'] }),
  })

  if (charsQ.isLoading || scriptsQ.isLoading || gamesQ.isLoading) return <Loading />
  if (charsQ.error) return <ErrorMsg error={charsQ.error} />

  const games = gamesQ.data ?? []
  const active = games.filter((g) => g.status === 'active')
  const finished = games.filter((g) => g.status === 'finished')
  const total = charsQ.data?.length ?? 0

  return (
    <div className="max-w-2xl mx-auto">
      <h1 className="text-2xl font-bold text-center mb-1">血染钟楼</h1>
      <p className="text-center text-gray-500 text-sm mb-4">说书人助手</p>

      <div className="flex flex-wrap justify-center gap-2 mb-6">
        {TYPE_ORDER.filter((t) => counts[t]).map((t) => (
          <Link key={t} to={ROUTES.characters} className={`text-xs px-3 py-1 rounded-full type-${t}`} style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid currentColor' }}>
            {TYPE_LABELS[t as CharType]} {counts[t]}
          </Link>
        ))}
        <span className="text-xs px-3 py-1 rounded-full text-gray-400" style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid #444' }}>共 {total} 个角色</span>
      </div>

      {/* 新建对局 */}
      <div className="card p-5 mb-6">
        <h2 className="font-bold mb-3">新建对局</h2>
        <div className="space-y-3">
          <div>
            <label className="text-sm text-gray-400">选择板子</label>
            <div className="mt-1">
              <ScriptSelect scripts={scriptsQ.data ?? []} value={scriptId} onChange={setScriptId} />
            </div>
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

      {active.length > 0 && (
        <>
          <h3 className="text-sm text-gray-400 mb-2">进行中</h3>
          {active.map((g) => (
            <div key={g.id} className="card p-4 mb-2 flex justify-between items-center">
              <Link to={ROUTES.game(g.id)} className="flex-1">
                <div className="font-bold text-sm">{g.scriptName}</div>
                <div className="text-xs text-gray-500">{g.seats.length}人 · {g.days.length}轮</div>
              </Link>
              <button className="text-red-400 text-xs hover:text-red-300" onClick={async () => { if (await confirmDialog('删除这局记录？')) delGame.mutate(g.id) }}>删除</button>
            </div>
          ))}
        </>
      )}

      {finished.length > 0 && (
        <>
          <h3 className="text-sm text-gray-400 mb-2 mt-6">历史记录</h3>
          {finished.map((g) => (
            <div key={g.id} className="card p-4 mb-2 flex justify-between items-center">
              <Link to={ROUTES.game(g.id)} className="flex-1">
                <div className="font-bold text-sm">{g.scriptName}</div>
                <div className="text-xs text-gray-500">{g.seats.length}人 · {g.winner === 'good' ? '善良胜' : '邪恶胜'}</div>
              </Link>
              <button className="text-red-400 text-xs hover:text-red-300" onClick={async () => { if (await confirmDialog('删除这局记录？')) delGame.mutate(g.id) }}>删除</button>
            </div>
          ))}
        </>
      )}

      {active.length === 0 && finished.length === 0 && (
        <p className="text-center text-gray-600 mt-10">暂无对局，先去 <Link to={ROUTES.scripts} className="text-indigo-400">板子管理</Link> 创建板子</p>
      )}
    </div>
  )
}
