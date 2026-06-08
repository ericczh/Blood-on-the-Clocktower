import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/client'
import { ROUTES, TYPE_ORDER } from '../lib/constants'
import { CharTokenHover, Loading, ErrorMsg } from '../components/ui'
import { useAdminPassword } from '../components/AdminPassword'
import { useConfirm } from '../components/Confirm'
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

  const scriptsQ = useQuery({ queryKey: ['scripts'], queryFn: () => api.listScripts() })
  const charsQ = useQuery({ queryKey: ['characters'], queryFn: () => api.listCharacters() })

  const charMap = useMemo(() => {
    const m = new Map<string, Character>()
    for (const c of charsQ.data ?? []) m.set(c.id, c)
    return m
  }, [charsQ.data])

  const del = useMutation({
    mutationFn: ({ id, pw }: { id: string; pw: string }) => api.deleteScript(id, pw),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['scripts'] }),
    onError: (e) => { const m = (e as Error).message; if (m.includes('密码')) admin.clear(); alert(m) },
  })

  const lock = useMutation({
    mutationFn: ({ id, locked, pw }: { id: string; locked: boolean; pw: string }) => api.setScriptLock(id, locked, pw),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['scripts'] }),
    onError: (e) => { const m = (e as Error).message; if (m.includes('密码')) admin.clear(); alert(m) },
  })

  const onToggleLock = async (s: Script) => {
    const pw = await admin.ask()
    if (pw) lock.mutate({ id: s.id, locked: !s.locked, pw })
  }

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

  const onDelete = async (s: Script) => {
    if (s.locked) {
      const pw = await admin.ask()
      if (pw) del.mutate({ id: s.id, pw })
    } else if (await confirmDialog(`删除板子「${s.name}」？`)) {
      del.mutate({ id: s.id, pw: '' })
    }
  }

  const scrollToScript = (id: string) => {
    document.getElementById(`script-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  if (scriptsQ.isLoading || charsQ.isLoading) return <Loading />
  if (scriptsQ.error) return <ErrorMsg error={scriptsQ.error} />

  return (
    <div className="max-w-[1600px] mx-auto">
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <h1 className="text-xl font-bold flex-1 min-w-[120px]">板子管理 <span className="text-sm text-gray-500">({filtered.length})</span></h1>
        <input className="input flex-1 sm:flex-none" style={{ maxWidth: 220, minWidth: 120 }} placeholder="搜索板子名…" value={nameSearch} onChange={(e) => setNameSearch(e.target.value)} data-testid="script-name-search" />
        <button className="btn btn-ghost" onClick={() => setShowFilter((v) => !v)}>按角色筛选</button>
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
                className="block w-full text-left text-sm font-medium text-gray-300 hover:text-white bg-[#1a1a2e] hover:bg-[#2a2a3e] border border-[#2a2a3e] rounded-md px-2 py-1.5 truncate"
                title={s.name}>
                {s.name.slice(0, 6)}
              </button>
            ))}
          </aside>
        )}

        {/* 板子卡片 */}
        <div className="flex-1 min-w-0 space-y-3">
          {filtered.map((s) => (
            <div key={s.id} id={`script-${s.id}`} className="card p-4 scroll-mt-16" data-testid="script-card">
              <div className="flex items-center gap-2 mb-2">
                {s.locked && <span title="管理员已锁定:仅管理员可改/删">🔒</span>}
                <Link to={ROUTES.scriptDetail(s.id)} className="font-bold flex-1 hover:text-indigo-400">{s.name}</Link>
                <span className="text-xs text-gray-500">{s.characterIds.length} 角色</span>
                <button className="text-xs text-gray-400 hover:text-white" onClick={() => onToggleLock(s)} title={s.locked ? '解锁(需管理员)' : '锁定(需管理员)'}>{s.locked ? '解锁' : '锁定'}</button>
                <Link to={ROUTES.scriptEdit(s.id)} className="text-xs text-indigo-400">编辑</Link>
                <button className="text-xs text-red-400" onClick={() => onDelete(s)}>删除</button>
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
    </div>
  )
}
