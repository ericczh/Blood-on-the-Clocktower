import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { api } from '../api/client'
import { ROUTES, TYPE_LABELS, TYPE_ORDER } from '../lib/constants'
import { CharToken, TypeBadge, Loading, ErrorMsg } from '../components/ui'
import { NightDrawer, nightOrderIds } from '../components/NightDrawer'
import type { Character, CharType } from '../lib/types'

export default function ScriptDetail() {
  const { id } = useParams()
  const scriptQ = useQuery({ queryKey: ['script', id], queryFn: () => api.getScript(id!) })
  const charsQ = useQuery({ queryKey: ['characters'], queryFn: () => api.listCharacters() })

  const [collapsed, setCollapsed] = useState<Set<CharType>>(new Set())  // 中间角色分区折叠
  const [expanded, setExpanded] = useState<Set<string>>(new Set())      // 展开完整技能的角色
  const [leftOpen, setLeftOpen] = useState(true)
  const [rightOpen, setRightOpen] = useState(true)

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
  const firstNightList = nightOrderIds(script, charMap, 'firstNight')
  const otherNightList = nightOrderIds(script, charMap, 'otherNights')

  return (
    <div className="max-w-[1600px] mx-auto">
      <div className="flex items-center gap-2 mb-4">
        <Link to={ROUTES.scripts} className="text-gray-500 hover:text-white">← 返回</Link>
        <h1 className="text-xl font-bold flex-1">{script.name}</h1>
        <Link to={ROUTES.scriptEdit(script.id)} className="btn btn-ghost">编辑</Link>
      </div>

      {script.description && (
        <div className="card p-3 mb-4 border-l-2 border-amber-500/60" style={{ background: 'rgba(234,179,8,0.06)' }}>
          <div className="text-xs font-bold text-amber-400 mb-1">📜 板子介绍 / 特殊规则</div>
          <p className="text-sm text-gray-200 whitespace-pre-wrap">{script.description}</p>
        </div>
      )}

      <div className="flex flex-wrap gap-2 mb-4">
        <span className="text-xs px-3 py-1 rounded-full text-gray-300" style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid #444' }}>共 {script.characterIds.length} 个角色</span>
        {TYPE_ORDER.filter((t) => grouped.has(t)).map((t) => (
          <span key={t} className={`text-xs px-3 py-1 rounded-full type-${t}`} style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid currentColor' }}>
            {TYPE_LABELS[t]} {grouped.get(t)!.length}
          </span>
        ))}
      </div>

      {/* 左:首夜行动顺序 | 中:角色分区 | 右:每夜行动顺序 */}
      <div className="flex gap-2 sm:gap-3 items-start">
        <NightDrawer side="left" title="首夜" ids={firstNightList} charMap={charMap} open={leftOpen} onToggle={() => setLeftOpen((v) => !v)} />

        <div className="flex-1 min-w-0">
          {TYPE_ORDER.filter((t) => grouped.has(t)).map((t) => (
            <section key={t} className="mb-5">
              <button
                onClick={() => setCollapsed((s) => { const n = new Set(s); n.has(t) ? n.delete(t) : n.add(t); return n })}
                className={`flex items-center gap-1.5 text-sm font-bold mb-2 type-${t}`}>
                <span className="text-xs w-3 inline-block">{collapsed.has(t) ? '▸' : '▾'}</span>
                {TYPE_LABELS[t]} ({grouped.get(t)!.length})
              </button>
              {!collapsed.has(t) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-2">
                  {grouped.get(t)!.map((c) => (
                    <div key={c.id} className="card p-3 flex gap-2 items-start">
                      <CharToken char={c} sm />
                      <div className="min-w-0">
                        <div className="font-bold text-sm flex items-center gap-1">{c.name} <TypeBadge type={c.type} /></div>
                        {c.nameEn && <div className="text-xs text-gray-500">{c.nameEn}</div>}
                        <p className={`text-xs text-gray-400 mt-0.5 cursor-pointer ${expanded.has(c.id) ? '' : 'line-clamp-3'}`}
                          title={expanded.has(c.id) ? '点击收起' : '点击展开完整技能'}
                          onClick={() => setExpanded((s) => { const n = new Set(s); n.has(c.id) ? n.delete(c.id) : n.add(c.id); return n })}>
                          {c.ability}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          ))}
        </div>

        <NightDrawer side="right" title="每夜" ids={otherNightList} charMap={charMap} open={rightOpen} onToggle={() => setRightOpen((v) => !v)} />
      </div>
    </div>
  )
}
