import { useMemo } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { api } from '../api/client'
import { ROUTES, TYPE_LABELS, TYPE_ORDER } from '../lib/constants'
import { CharToken, TypeBadge, Loading, ErrorMsg } from '../components/ui'
import type { Character, CharType } from '../lib/types'

export default function ScriptDetail() {
  const { id } = useParams()
  const scriptQ = useQuery({ queryKey: ['script', id], queryFn: () => api.getScript(id!) })
  const charsQ = useQuery({ queryKey: ['characters'], queryFn: () => api.listCharacters() })

  const charMap = useMemo(() => {
    const m = new Map<string, Character>()
    for (const c of charsQ.data ?? []) m.set(c.id, c)
    return m
  }, [charsQ.data])

  const grouped = useMemo(() => {
    const m = new Map<CharType, Character[]>()
    for (const cid of scriptQ.data?.characterIds ?? []) {
      const c = charMap.get(cid)
      if (c) { const a = m.get(c.type) ?? []; a.push(c); m.set(c.type, a) }
    }
    return m
  }, [scriptQ.data, charMap])

  if (scriptQ.isLoading || charsQ.isLoading) return <Loading />
  if (scriptQ.error) return <ErrorMsg error={scriptQ.error} />
  const script = scriptQ.data!

  return (
    <div className="max-w-[1600px] mx-auto">
      <div className="flex items-center gap-2 mb-4">
        <Link to={ROUTES.scripts} className="text-gray-500 hover:text-white">← 返回</Link>
        <h1 className="text-xl font-bold flex-1">{script.name}</h1>
        <Link to={ROUTES.scriptEdit(script.id)} className="btn btn-ghost">编辑</Link>
      </div>

      <div className="flex flex-wrap gap-2 mb-6">
        <span className="text-xs px-3 py-1 rounded-full text-gray-300" style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid #444' }}>共 {script.characterIds.length} 个角色</span>
        {TYPE_ORDER.filter((t) => grouped.has(t)).map((t) => (
          <span key={t} className={`text-xs px-3 py-1 rounded-full type-${t}`} style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid currentColor' }}>
            {TYPE_LABELS[t]} {grouped.get(t)!.length}
          </span>
        ))}
      </div>

      {TYPE_ORDER.filter((t) => grouped.has(t)).map((t) => (
        <section key={t} className="mb-6">
          <h2 className={`text-sm font-bold mb-2 type-${t}`}>{TYPE_LABELS[t]}</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6 gap-3">
            {grouped.get(t)!.map((c) => (
              <div key={c.id} className="card p-3 flex gap-2 items-start">
                <CharToken char={c} sm />
                <div className="min-w-0">
                  <div className="font-bold text-sm flex items-center gap-1">{c.name} <TypeBadge type={c.type} /></div>
                  {c.nameEn && <div className="text-xs text-gray-500">{c.nameEn}</div>}
                  <p className="text-xs text-gray-400 mt-0.5 line-clamp-3">{c.ability}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}
