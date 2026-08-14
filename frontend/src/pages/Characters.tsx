import { useMemo, useState, useEffect } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/client'
import { ROUTES, TYPE_LABELS, TYPE_ORDER, TAG_LABELS, TAG_ORDER, imageUrl } from '../lib/constants'
import { CharToken, Loading, ErrorMsg } from '../components/ui'
import { useAdminPassword, AdminBar } from '../components/AdminPassword'
import { useConfirm } from '../components/Confirm'
import { ReorderPanel } from '../components/ReorderPanel'
import { useDragReorder } from '../lib/useDragReorder'
import { useFlip } from '../lib/useFlip'
import type { CharType, TagKey, Character } from '../lib/types'

export default function Characters() {
  const qc = useQueryClient()
  const admin = useAdminPassword()
  const confirmDialog = useConfirm()
  const [q, setQ] = useState('')
  const [types, setTypes] = useState<Set<CharType>>(new Set())
  const [tags, setTags] = useState<Set<TagKey>>(new Set())
  const [customTagSel, setCustomTagSel] = useState<Set<string>>(new Set())
  const [showFilter, setShowFilter] = useState(false)
  const [collapsed, setCollapsed] = useState<Set<CharType>>(new Set())
  const [sortMode, setSortMode] = useState(false)
  const [abilitySort, setAbilitySort] = useState(false)  // 仅视图:按能力标签排序(不改手动顺序)
  const [expanded, setExpanded] = useState<Set<string>>(new Set())  // 展开完整技能的角色

  const charsQ = useQuery({ queryKey: ['characters'], queryFn: () => api.listCharacters() })
  const onAdminErr = (e: unknown) => { const m = (e as Error).message; if (m.includes('密码')) admin.exit(); alert(m) }

  // 未锁内容人人可删(免密)
  const del = useMutation({
    mutationFn: (id: string) => api.deleteCharacter(id, ''),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['characters'] }),
    onError: (e) => alert((e as Error).message),
  })
  const onDelete = async (c: Character) => { if (await confirmDialog(`删除角色「${c.name}」？`)) del.mutate(c.id) }

  // 锁定/解锁/批量/排序:用管理员模式的密码
  const lock = useMutation({
    mutationFn: ({ id, locked }: { id: string; locked: boolean }) => api.setCharacterLock(id, locked, admin.password || ''),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['characters'] }),
    onError: onAdminErr,
  })
  const onToggleLock = (c: Character) => lock.mutate({ id: c.id, locked: !c.locked })
  const bulkLock = useMutation({
    mutationFn: ({ ids, locked }: { ids: string[]; locked: boolean }) => api.lockBulkCharacters(ids, locked, admin.password || ''),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['characters'] }),
    onError: onAdminErr,
  })
  const onBulkLock = (locked: boolean) => { const ids = filtered.map((c) => c.id); if (ids.length) bulkLock.mutate({ ids, locked }) }
  const reorder = useMutation({
    mutationFn: (ids: string[]) => api.reorderCharacters(ids, admin.password || ''),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['characters'] }); setSortMode(false) },
    onError: onAdminErr,
  })
  // 按能力排序视图下:管理员批量编辑"某阵营某能力"的归属角色
  const [tagEdit, setTagEdit] = useState<{ type: CharType; tag: TagKey } | null>(null)
  const tagBulk = useMutation({
    mutationFn: ({ tag, addIds, removeIds }: { tag: TagKey; addIds: string[]; removeIds: string[] }) =>
      api.setCharacterTagBulk(tag, addIds, removeIds, admin.password || ''),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['characters'] }); setTagEdit(null) },
    onError: onAdminErr,
  })
  const cMap = useMemo(() => new Map((charsQ.data ?? []).map((c) => [c.id, c])), [charsQ.data])
  const drag = useDragReorder({
    enabled: admin.isAdmin && !abilitySort,
    getIds: () => (charsQ.data ?? []).map((c) => c.id),
    sameGroup: (a, b) => cMap.get(a)?.type === cMap.get(b)?.type,
    onReorder: (ids) => { const m = new Map((charsQ.data ?? []).map((c) => [c.id, c])); qc.setQueryData(['characters'], ids.map((id) => m.get(id)).filter(Boolean)) },
    onCommit: (ids) => reorder.mutate(ids),
  })

  const toggle = <T,>(set: Set<T>, v: T): Set<T> => {
    const n = new Set(set)
    n.has(v) ? n.delete(v) : n.add(v)
    return n
  }

  // 所有出现过的自定义标签(并集),作为筛选选项
  const allCustomTags = useMemo(
    () => Array.from(new Set((charsQ.data ?? []).flatMap((c) => c.customTags ?? []))).sort(),
    [charsQ.data],
  )

  const filtered = useMemo(() => {
    const all = charsQ.data ?? []
    const kw = q.trim().toLowerCase()
    return all.filter((c) => {
      const passSearch = !kw || c.name.toLowerCase().includes(kw) || (c.nameEn ?? '').toLowerCase().includes(kw) || (c.customTags ?? []).some((t) => t.toLowerCase().includes(kw))
      const passType = types.size === 0 || types.has(c.type)
      const passTags = [...tags].every((t) => c.tags[t])
      const passCustom = [...customTagSel].every((t) => (c.customTags ?? []).includes(t))
      return passSearch && passType && passTags && passCustom
    })
  }, [charsQ.data, q, types, tags, customTagSel])

  const grouped = useMemo(() => {
    const m = new Map<CharType, Character[]>()
    for (const c of filtered) {
      const arr = m.get(c.type) ?? []
      arr.push(c)
      m.set(c.type, arr)
    }
    return m
  }, [filtered])

  // 按能力排序视图:阵营(一级)→ 能力标签组(二级),角色按主标签(TAG_ORDER 最靠前者)归组
  const TAG_GROUPS: (TagKey | 'none')[] = [...TAG_ORDER, 'none']
  const abilityGrouped = useMemo(() => {
    if (!abilitySort) return null
    const primary = (c: Character): TagKey | 'none' => {
      for (const k of TAG_ORDER) if (c.tags[k]) return k
      return 'none'
    }
    const m = new Map<CharType, Map<TagKey | 'none', Character[]>>()
    for (const c of filtered) {
      const tg = m.get(c.type) ?? new Map<TagKey | 'none', Character[]>()
      const g = primary(c)
      const arr = tg.get(g) ?? []
      arr.push(c); tg.set(g, arr); m.set(c.type, tg)
    }
    // 不再按名字二次排序:filtered 已是手动 sort_order 顺序,组内保持原顺序即可
    return m
  }, [filtered, abilitySort])
  const [collapsedTag, setCollapsedTag] = useState<Set<string>>(new Set())  // 二级折叠,key=`${type}:${group}`

  // 顺序变化时卡片平滑滑动(拖动重排 / 切换按能力排序)
  useFlip(`${abilitySort}|${filtered.map((c) => c.id).join(',')}`)

  // 从首页徽章带 ?type=xxx 进来:滚到对应阵营分区
  const [sp] = useSearchParams()
  useEffect(() => {
    const t = sp.get('type')
    if (t && charsQ.data) {
      const el = document.getElementById(`sec-${t}`)
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [sp, charsQ.data])

  if (charsQ.isLoading) return <Loading />
  if (charsQ.error) return <ErrorMsg error={charsQ.error} />

  const renderCard = (c: Character) => (
    <div key={c.id} {...drag.handleProps(c.id)}
      className={`card p-3 flex gap-3 items-start transition-shadow duration-200 ${drag.activeId === c.id ? 'ring-2 ring-indigo-500 shadow-xl shadow-indigo-500/25 opacity-90' : ''}`} data-testid="char-card">
      <CharToken char={c} sm />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <span className="font-bold text-sm">{c.name}</span>
          {c.nameEn && <span className="text-xs text-gray-500">{c.nameEn}</span>}
        </div>
        <p className={`text-xs text-gray-400 mt-0.5 ${admin.isAdmin ? 'select-none' : 'cursor-pointer'} ${expanded.has(c.id) ? '' : 'line-clamp-2'}`}
          title={admin.isAdmin ? '管理员模式:长按此处可拖动排序' : (c.ability ?? '')}
          onClick={admin.isAdmin ? undefined : () => setExpanded((s) => { const n = new Set(s); n.has(c.id) ? n.delete(c.id) : n.add(c.id); return n })}>
          {c.ability}
        </p>
        <div className="flex gap-2 mt-1 items-center">
          {c.locked ? (
            admin.isAdmin && <button className="text-sm" title="已锁定 · 点击解锁" onClick={() => onToggleLock(c)}>🔒 解锁</button>
          ) : (
            <>
              <Link to={ROUTES.characterEdit(c.id)} className="text-xs text-indigo-400">编辑</Link>
              <button className="text-xs text-red-400" onClick={() => onDelete(c)}>删除</button>
              {admin.isAdmin && <button className="text-sm opacity-60 hover:opacity-100" title="点击锁定" onClick={() => onToggleLock(c)}>🔓</button>}
            </>
          )}
        </div>
      </div>
    </div>
  )

  return (
    <div className="max-w-[1600px] mx-auto">
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <h1 className="text-xl font-bold flex-1 min-w-[120px]">角色库 <span className="text-sm text-gray-500">({filtered.length})</span></h1>
        <input className="input flex-1 sm:flex-none" style={{ maxWidth: 220, minWidth: 120 }} placeholder="搜索名称…" value={q} onChange={(e) => setQ(e.target.value)} data-testid="char-search" />
        <button className="btn btn-ghost" onClick={() => setShowFilter((v) => !v)}>筛选</button>
        <button className={`btn ${abilitySort ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setAbilitySort((v) => !v)} data-testid="ability-sort"
          title="按能力标签分组查看(阵营一级、能力二级可折叠;不改已保存的顺序,再点关闭)">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" />
            <circle cx="7" cy="7" r="1.4" fill="currentColor" stroke="none" />
          </svg>
          <span>按能力{abilitySort ? ' ✓' : ''}</span>
        </button>
        <AdminBar />
        {admin.isAdmin && <>
          <button className="btn btn-ghost" onClick={() => onBulkLock(true)} title="锁定当前列表全部角色">🔒 全锁</button>
          <button className="btn btn-ghost" onClick={() => onBulkLock(false)} title="解锁当前列表全部角色">🔓 全解</button>
          <button className="btn btn-ghost" onClick={() => setSortMode(true)} title="拖动重排角色顺序(同阵营内)">↕ 排序</button>
        </>}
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
          {allCustomTags.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-1 border-t border-[#2a2a3e]">
              <span className="text-xs text-gray-500 self-center mr-1">自定义:</span>
              {allCustomTags.map((t) => (
                <button key={t} onClick={() => setCustomTagSel(toggle(customTagSel, t))}
                  className="text-xs px-2 py-1 rounded-full"
                  style={{ border: '1px solid #10b981', color: customTagSel.has(t) ? '#fff' : '#6ee7b7', background: customTagSel.has(t) ? '#059669' : 'transparent' }}>
                  {t}
                </button>
              ))}
            </div>
          )}
          {(types.size > 0 || tags.size > 0 || customTagSel.size > 0 || q) && (
            <button className="text-xs text-gray-400 underline" onClick={() => { setTypes(new Set()); setTags(new Set()); setCustomTagSel(new Set()); setQ('') }}>清除全部</button>
          )}
        </div>
      )}

      {filtered.length === 0 && <p className="text-center text-gray-600 py-8">没有匹配的角色</p>}

      {abilitySort ? (
        /* 按能力排序:阵营(一级)→ 能力标签组(二级,可折叠) */
        TYPE_ORDER.filter((t) => abilityGrouped!.has(t)).map((t) => {
          const tg = abilityGrouped!.get(t)!
          const total = [...tg.values()].reduce((s, a) => s + a.length, 0)
          return (
            <section key={t} id={`sec-${t}`} className="mb-6 scroll-mt-16">
              <button onClick={() => setCollapsed((s) => { const n = new Set(s); n.has(t) ? n.delete(t) : n.add(t); return n })}
                className={`flex items-center gap-1.5 text-sm font-bold mb-2 type-${t}`} data-testid={`type-header-${t}`}>
                <span className="text-xs w-3 inline-block">{collapsed.has(t) ? '▸' : '▾'}</span>
                {TYPE_LABELS[t]} ({total})
              </button>
              {!collapsed.has(t) && (
                <div className="space-y-3 pl-2 border-l border-[#2a2a3e]">
                  {TAG_GROUPS.filter((g) => tg.has(g)).map((g) => {
                    const arr = tg.get(g)!
                    const key = `${t}:${g}`
                    const openTag = !collapsedTag.has(key)
                    return (
                      <div key={key}>
                        <div className="flex items-center gap-1.5 text-xs mb-1.5">
                          <button onClick={() => setCollapsedTag((s) => { const n = new Set(s); n.has(key) ? n.delete(key) : n.add(key); return n })}
                            className="flex items-center gap-1.5">
                            <span className="text-[10px] w-3 inline-block text-gray-400">{openTag ? '▾' : '▸'}</span>
                            <span className="px-2 py-0.5 rounded-full font-medium" style={{ border: '1px solid #4f46e5', color: '#a5b4fc' }}>{g === 'none' ? '无能力标签' : TAG_LABELS[g]}</span>
                            <span className="text-gray-500">({arr.length})</span>
                          </button>
                          {admin.isAdmin && g !== 'none' && (
                            <button className="text-indigo-400 hover:text-indigo-300 ml-1" data-testid="tag-edit"
                              title={`批量编辑「${TYPE_LABELS[t]} · ${TAG_LABELS[g as TagKey]}」的角色`}
                              onClick={() => setTagEdit({ type: t, tag: g as TagKey })}>✏️ 编辑</button>
                          )}
                        </div>
                        {openTag && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-2">
                            {arr.map(renderCard)}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </section>
          )
        })
      ) : (
        TYPE_ORDER.filter((t) => grouped.has(t)).map((t) => (
          <section key={t} id={`sec-${t}`} className="mb-6 scroll-mt-16">
            <button onClick={() => setCollapsed((s) => { const n = new Set(s); n.has(t) ? n.delete(t) : n.add(t); return n })}
              className={`flex items-center gap-1.5 text-sm font-bold mb-2 type-${t}`} data-testid={`type-header-${t}`}>
              <span className="text-xs w-3 inline-block">{collapsed.has(t) ? '▸' : '▾'}</span>
              {TYPE_LABELS[t]} ({grouped.get(t)!.length})
            </button>
            {!collapsed.has(t) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-2">
                {grouped.get(t)!.map(renderCard)}
              </div>
            )}
          </section>
        ))
      )}

      {sortMode && (
        <ReorderPanel title="角色排序(同阵营内拖动)" saving={reorder.isPending}
          items={TYPE_ORDER.filter((t) => grouped.has(t)).flatMap((t) => grouped.get(t)!.map((c) => ({ id: c.id, label: c.name, img: imageUrl(c.image) || undefined, group: t, groupLabel: TYPE_LABELS[t] })))}
          onSave={(ids) => reorder.mutate(ids)}
          onCancel={() => setSortMode(false)} />
      )}

      {tagEdit && (
        <TagEditPanel
          type={tagEdit.type} tag={tagEdit.tag}
          chars={(charsQ.data ?? []).filter((c) => c.type === tagEdit.type)}
          saving={tagBulk.isPending}
          onSave={(addIds, removeIds) => tagBulk.mutate({ tag: tagEdit.tag, addIds, removeIds })}
          onCancel={() => setTagEdit(null)} />
      )}
    </div>
  )
}

/** 批量编辑某阵营下"具备某能力标签"的角色:勾选 = 具备,保存按差异写回。 */
function TagEditPanel({ type, tag, chars, saving, onSave, onCancel }: {
  type: CharType; tag: TagKey; chars: Character[]; saving: boolean
  onSave: (addIds: string[], removeIds: string[]) => void; onCancel: () => void
}) {
  const initial = useMemo(() => new Set(chars.filter((c) => c.tags[tag]).map((c) => c.id)), [chars, tag])
  const [sel, setSel] = useState<Set<string>>(() => new Set(initial))
  const [kw, setKw] = useState('')
  const sorted = useMemo(() => [...chars].sort((a, b) => a.name.localeCompare(b.name, 'zh')), [chars])
  const shown = useMemo(() => {
    const k = kw.trim().toLowerCase()
    return k ? sorted.filter((c) => c.name.toLowerCase().includes(k) || (c.nameEn ?? '').toLowerCase().includes(k)) : sorted
  }, [sorted, kw])
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })
  const addIds = [...sel].filter((id) => !initial.has(id))
  const removeIds = [...initial].filter((id) => !sel.has(id))
  const changed = addIds.length + removeIds.length

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.6)' }} onClick={onCancel}>
      <div className="card w-full max-w-lg max-h-[85vh] flex flex-col" onClick={(e) => e.stopPropagation()} data-testid="tag-edit-panel">
        <div className="p-4 border-b border-[#2a2a3e]">
          <h2 className="font-bold">批量编辑能力归属</h2>
          <p className="text-xs text-gray-400 mt-1">
            <span className={`type-${type}`}>{TYPE_LABELS[type]}</span> · <span style={{ color: '#a5b4fc' }}>{TAG_LABELS[tag]}</span>
            <span className="text-gray-500"> —— 勾选的角色将被标记为具备此能力</span>
          </p>
          <input className="input mt-2" placeholder="搜索角色…" value={kw} onChange={(e) => setKw(e.target.value)} autoFocus />
        </div>
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {shown.map((c) => {
            const on = sel.has(c.id)
            return (
              <label key={c.id} className="flex items-center gap-2 p-1.5 rounded-lg cursor-pointer hover:bg-[#22223a]" data-testid="tag-edit-row">
                <input type="checkbox" checked={on} onChange={() => toggle(c.id)} />
                <CharToken char={c} sm />
                <span className="text-sm flex-1 min-w-0 truncate">{c.name}{c.nameEn && <span className="text-xs text-gray-500"> {c.nameEn}</span>}</span>
                {on && !initial.has(c.id) && <span className="text-[10px] text-green-400">+ 新增</span>}
                {!on && initial.has(c.id) && <span className="text-[10px] text-red-400">− 移除</span>}
              </label>
            )
          })}
          {shown.length === 0 && <p className="text-center text-gray-600 py-6 text-sm">无匹配角色</p>}
        </div>
        <div className="p-3 border-t border-[#2a2a3e] flex items-center gap-3">
          <span className="text-xs text-gray-500 flex-1">已选 {sel.size} 个{changed > 0 ? ` · 变更 ${changed}` : ''}</span>
          <button className="btn btn-ghost" onClick={onCancel}>取消</button>
          <button className="btn btn-primary" disabled={saving || changed === 0} onClick={() => onSave(addIds, removeIds)}>{saving ? '保存中…' : '保存'}</button>
        </div>
      </div>
    </div>
  )
}
