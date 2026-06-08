import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/client'
import { ROUTES, TYPE_LABELS, TYPE_ORDER, TAG_LABELS, TAG_ORDER } from '../lib/constants'
import { CharToken, Loading, ErrorMsg } from '../components/ui'
import { useAdminPassword } from '../components/AdminPassword'
import type { CharType, TagKey, Character } from '../lib/types'

export default function Characters() {
  const qc = useQueryClient()
  const admin = useAdminPassword()
  const [q, setQ] = useState('')
  const [types, setTypes] = useState<Set<CharType>>(new Set())
  const [tags, setTags] = useState<Set<TagKey>>(new Set())
  const [showFilter, setShowFilter] = useState(false)
  const [collapsed, setCollapsed] = useState<Set<CharType>>(new Set())

  const charsQ = useQuery({ queryKey: ['characters'], queryFn: () => api.listCharacters() })

  const del = useMutation({
    mutationFn: ({ id, pw }: { id: string; pw: string }) => api.deleteCharacter(id, pw),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['characters'] }),
    onError: (e) => { const m = (e as Error).message; if (m.includes('密码')) admin.clear(); alert(m) },
  })

  const toggle = <T,>(set: Set<T>, v: T): Set<T> => {
    const n = new Set(set)
    n.has(v) ? n.delete(v) : n.add(v)
    return n
  }

  const filtered = useMemo(() => {
    const all = charsQ.data ?? []
    const kw = q.trim().toLowerCase()
    return all.filter((c) => {
      const passSearch = !kw || c.name.toLowerCase().includes(kw) || (c.nameEn ?? '').toLowerCase().includes(kw)
      const passType = types.size === 0 || types.has(c.type)
      const passTags = [...tags].every((t) => c.tags[t])
      return passSearch && passType && passTags
    })
  }, [charsQ.data, q, types, tags])

  const grouped = useMemo(() => {
    const m = new Map<CharType, Character[]>()
    for (const c of filtered) {
      const arr = m.get(c.type) ?? []
      arr.push(c)
      m.set(c.type, arr)
    }
    return m
  }, [filtered])

  const onDelete = async (c: Character) => {
    const pw = await admin.ask()
    if (pw) del.mutate({ id: c.id, pw })
  }

  if (charsQ.isLoading) return <Loading />
  if (charsQ.error) return <ErrorMsg error={charsQ.error} />

  return (
    <div className="max-w-[1600px] mx-auto">
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <h1 className="text-xl font-bold flex-1 min-w-[120px]">角色库 <span className="text-sm text-gray-500">({filtered.length})</span></h1>
        <input className="input flex-1 sm:flex-none" style={{ maxWidth: 220, minWidth: 120 }} placeholder="搜索名称…" value={q} onChange={(e) => setQ(e.target.value)} data-testid="char-search" />
        <button className="btn btn-ghost" onClick={() => setShowFilter((v) => !v)}>筛选</button>
        <Link to={ROUTES.characterNew} className="btn btn-primary">+ 新增</Link>
      </div>

      {showFilter && (
        <div className="card p-3 mb-4 space-y-2">
          <div className="flex flex-wrap gap-1">
            {TYPE_ORDER.map((t) => (
              <button key={t} onClick={() => setTypes(toggle(types, t))}
                className={`text-xs px-2 py-1 rounded-full type-${t}`}
                style={{ border: '1px solid currentColor', background: types.has(t) ? 'rgba(255,255,255,0.15)' : 'transparent' }}>
                {TYPE_LABELS[t]}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1">
            {TAG_ORDER.map((t) => (
              <button key={t} onClick={() => setTags(toggle(tags, t))}
                className="text-xs px-2 py-1 rounded-full"
                style={{ border: '1px solid #555', color: tags.has(t) ? '#fff' : '#999', background: tags.has(t) ? '#4f46e5' : 'transparent' }}>
                {TAG_LABELS[t]}
              </button>
            ))}
          </div>
          {(types.size > 0 || tags.size > 0 || q) && (
            <button className="text-xs text-gray-400 underline" onClick={() => { setTypes(new Set()); setTags(new Set()); setQ('') }}>清除全部</button>
          )}
        </div>
      )}

      {filtered.length === 0 && <p className="text-center text-gray-600 py-8">没有匹配的角色</p>}

      {TYPE_ORDER.filter((t) => grouped.has(t)).map((t) => (
        <section key={t} className="mb-6">
          <button
            onClick={() => setCollapsed((s) => { const n = new Set(s); n.has(t) ? n.delete(t) : n.add(t); return n })}
            className={`flex items-center gap-1.5 text-sm font-bold mb-2 type-${t}`}
            data-testid={`type-header-${t}`}>
            <span className="text-xs w-3 inline-block">{collapsed.has(t) ? '▸' : '▾'}</span>
            {TYPE_LABELS[t]} ({grouped.get(t)!.length})
          </button>
          {!collapsed.has(t) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-2">
            {grouped.get(t)!.map((c) => (
              <div key={c.id} className="card p-3 flex gap-3 items-start" data-testid="char-card">
                <CharToken char={c} sm />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm">{c.name}</span>
                    {c.nameEn && <span className="text-xs text-gray-500">{c.nameEn}</span>}
                  </div>
                  <p className="text-xs text-gray-400 mt-0.5 line-clamp-2">{c.ability}</p>
                  <div className="flex gap-2 mt-1">
                    <Link to={ROUTES.characterEdit(c.id)} className="text-xs text-indigo-400">编辑</Link>
                    <button className="text-xs text-red-400" onClick={() => onDelete(c)}>删除</button>
                  </div>
                </div>
              </div>
            ))}
          </div>
          )}
        </section>
      ))}
    </div>
  )
}
