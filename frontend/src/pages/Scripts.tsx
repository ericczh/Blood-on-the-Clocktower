import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/client'
import { ROUTES, TYPE_ORDER } from '../lib/constants'
import { CharTokenHover, Loading, ErrorMsg } from '../components/ui'
import { useAdminPassword, AdminBar } from '../components/AdminPassword'
import { useConfirm } from '../components/Confirm'
import { ReorderPanel } from '../components/ReorderPanel'
import { useDragReorder } from '../lib/useDragReorder'
import { useFlip } from '../lib/useFlip'
import type { Character, Script } from '../lib/types'

export default function Scripts() {
  const qc = useQueryClient()
  const admin = useAdminPassword()
  const confirmDialog = useConfirm()
  const [showFilter, setShowFilter] = useState(false)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [match, setMatch] = useState<'all' | 'any'>('all')
  const [pickSearch, setPickSearch] = useState('')
  const [nameSearch, setNameSearch] = useState('')
  const [sortMode, setSortMode] = useState(false)

  const scriptsQ = useQuery({ queryKey: ['scripts'], queryFn: () => api.listScripts() })
  const charsQ = useQuery({ queryKey: ['characters'], queryFn: () => api.listCharacters() })
  const onAdminErr = (e: unknown) => { const m = (e as Error).message; if (m.includes('密码')) admin.exit(); alert(m) }

  const charMap = useMemo(() => {
    const m = new Map<string, Character>()
    for (const c of charsQ.data ?? []) m.set(c.id, c)
    return m
  }, [charsQ.data])

  const del = useMutation({
    mutationFn: (id: string) => api.deleteScript(id, ''),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['scripts'] }),
    onError: (e) => alert((e as Error).message),
  })
  const onDelete = async (s: Script) => { if (await confirmDialog(`删除板子「${s.name}」？`)) del.mutate(s.id) }

  const lock = useMutation({
    mutationFn: ({ id, locked }: { id: string; locked: boolean }) => api.setScriptLock(id, locked, admin.password || ''),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['scripts'] }),
    onError: onAdminErr,
  })
  const onToggleLock = (s: Script) => lock.mutate({ id: s.id, locked: !s.locked })
  const bulkLock = useMutation({
    mutationFn: ({ ids, locked }: { ids: string[]; locked: boolean }) => api.lockBulkScripts(ids, locked, admin.password || ''),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['scripts'] }),
    onError: onAdminErr,
  })
  const onBulkLock = (locked: boolean) => { const ids = filtered.map((s) => s.id); if (ids.length) bulkLock.mutate({ ids, locked }) }
  const reorder = useMutation({
    mutationFn: (ids: string[]) => api.reorderScripts(ids, admin.password || ''),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['scripts'] }); setSortMode(false) },
    onError: onAdminErr,
  })
  const drag = useDragReorder({
    enabled: admin.isAdmin,
    getIds: () => (scriptsQ.data ?? []).map((s) => s.id),
    onReorder: (ids) => { const m = new Map((scriptsQ.data ?? []).map((s) => [s.id, s])); qc.setQueryData(['scripts'], ids.map((id) => m.get(id)).filter(Boolean)) },
    onCommit: (ids) => reorder.mutate(ids),
  })

  const filtered = useMemo(() => {
    let arr = scriptsQ.data ?? []
    const kw = nameSearch.trim().toLowerCase()
    if (kw) arr = arr.filter((s) => s.name.toLowerCase().includes(kw))
    if (picked.size > 0) {
      arr = arr.filter((s) => {
        const ids = new Set(s.characterIds)
        return match === 'any' ? [...picked].some((c) => ids.has(c)) : [...picked].every((c) => ids.has(c))
      })
    }
    return arr
  }, [scriptsQ.data, picked, match, nameSearch])

  const pickList = useMemo(() => {
    const kw = pickSearch.trim().toLowerCase()
    const rank = (t: string) => { const i = TYPE_ORDER.indexOf(t as never); return i < 0 ? 99 : i }
    const arr = (charsQ.data ?? []).filter((c) => !kw || c.name.toLowerCase().includes(kw) || (c.nameEn ?? '').toLowerCase().includes(kw))
    // 按阵营(镇民→外来者→爪牙→恶魔→旅行者→传奇)再按名称排序,方便查找
    return [...arr].sort((a, b) => rank(a.type) - rank(b.type) || a.name.localeCompare(b.name, 'zh'))
  }, [charsQ.data, pickSearch])

  const scrollToScript = (id: string) => {
    document.getElementById(`script-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  // 顺序变化时卡片平滑滑动(拖动重排的舒缓手感)
  useFlip(filtered.map((s) => s.id).join(','))

  if (scriptsQ.isLoading || charsQ.isLoading) return <Loading />
  if (scriptsQ.error) return <ErrorMsg error={scriptsQ.error} />

  return (
    <div className="max-w-[1600px] mx-auto">
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <h1 className="text-xl font-bold flex-1 min-w-[120px]">板子管理 <span className="text-sm text-gray-500">({filtered.length})</span></h1>
        <input className="input flex-1 sm:flex-none" style={{ maxWidth: 220, minWidth: 120 }} placeholder="搜索板子名…" value={nameSearch} onChange={(e) => setNameSearch(e.target.value)} data-testid="script-name-search" />
        <button className="btn btn-ghost" onClick={() => setShowFilter((v) => !v)}>按角色筛选</button>
        <AdminBar />
        {admin.isAdmin && <>
          <button className="btn btn-ghost" onClick={() => onBulkLock(true)} title="锁定当前列表全部板子">🔒 全锁</button>
          <button className="btn btn-ghost" onClick={() => onBulkLock(false)} title="解锁当前列表全部板子">🔓 全解</button>
          <button className="btn btn-ghost" onClick={() => setSortMode(true)} title="拖动重排板子顺序">↕ 排序</button>
        </>}
        <Link to={ROUTES.scriptNew} className="btn btn-primary">+ 新建板子</Link>
      </div>

      {showFilter && (
        <div className="card p-3 mb-4 space-y-2">
          <div className="flex items-center gap-3 text-sm">
            <label className="flex items-center gap-1"><input type="radio" checked={match === 'all'} onChange={() => setMatch('all')} /> 同时包含</label>
            <label className="flex items-center gap-1"><input type="radio" checked={match === 'any'} onChange={() => setMatch('any')} /> 任一包含</label>
            <input className="input flex-1" placeholder="搜索角色加入筛选…" value={pickSearch} onChange={(e) => setPickSearch(e.target.value)} />
            {picked.size > 0 && <button className="text-xs text-gray-400 underline" onClick={() => setPicked(new Set())}>清空({picked.size})</button>}
          </div>
          <div className="flex flex-wrap gap-1 max-h-60 overflow-y-auto">
            {pickList.map((c) => (
              <button key={c.id} onClick={() => setPicked((p) => { const n = new Set(p); n.has(c.id) ? n.delete(c.id) : n.add(c.id); return n })}
                className={`text-xs px-2 py-1 rounded type-${c.type}`}
                style={{ border: '1px solid currentColor', background: picked.has(c.id) ? 'rgba(255,255,255,0.15)' : 'transparent' }}>
                {c.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {filtered.length === 0 && <p className="text-center text-gray-600 py-8">没有匹配的板子</p>}

      <div className="flex gap-4 items-start">
        {/* 左侧索引:点击跳到对应板子 */}
        {filtered.length > 0 && (
          <aside className="hidden md:block w-24 shrink-0 sticky top-16 self-start max-h-[80vh] overflow-y-auto space-y-1.5">
            {filtered.map((s) => (
              <button key={s.id} onClick={() => scrollToScript(s.id)}
                className="block w-full text-center text-sm font-medium text-gray-300 hover:text-white bg-[#1a1a2e] hover:bg-[#2a2a3e] border border-[#2a2a3e] rounded-md px-1.5 py-1.5 whitespace-nowrap"
                title={s.name}>
                {s.name.slice(0, 4)}
              </button>
            ))}
          </aside>
        )}

        {/* 板子卡片 */}
        <div className="flex-1 min-w-0 space-y-3">
          {filtered.map((s) => (
            <div key={s.id} id={`script-${s.id}`} {...drag.handleProps(s.id)}
              className={`card p-4 scroll-mt-16 transition-shadow duration-200 ${drag.activeId === s.id ? 'ring-2 ring-indigo-500 shadow-xl shadow-indigo-500/25 opacity-90' : ''}`} data-testid="script-card">
              <div className="flex items-center gap-2 mb-2">
                <Link to={ROUTES.scriptDetail(s.id)} className="font-bold hover:text-indigo-400">{s.name}</Link>
                {s.description && <span title={s.description}>📜</span>}
                <span className="text-xs text-gray-500 flex-1">{s.characterIds.length} 角色</span>
                {s.locked ? (
                  admin.isAdmin && <button className="text-sm" title="已锁定 · 点击解锁" onClick={() => onToggleLock(s)}>🔒 解锁</button>
                ) : (
                  <>
                    <Link to={ROUTES.scriptEdit(s.id)} className="text-xs text-indigo-400">编辑</Link>
                    <button className="text-xs text-red-400" onClick={() => onDelete(s)}>删除</button>
                    {admin.isAdmin && <button className="text-sm opacity-60 hover:opacity-100" title="点击锁定" onClick={() => onToggleLock(s)}>🔓</button>}
                  </>
                )}
              </div>
              <div className="flex flex-wrap gap-1">
                {s.characterIds.map((cid) => {
                  const c = charMap.get(cid)
                  return c ? <CharTokenHover key={cid} char={c} /> : null
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      {sortMode && (
        <ReorderPanel title="板子排序" saving={reorder.isPending}
          items={filtered.map((s) => ({ id: s.id, label: s.name }))}
          onSave={(ids) => reorder.mutate(ids)}
          onCancel={() => setSortMode(false)} />
      )}
    </div>
  )
}
