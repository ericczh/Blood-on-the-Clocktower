import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/client'
import { ROUTES, TYPE_LABELS, TYPE_ORDER, NIGHT_MARKERS } from '../lib/constants'
import { CharToken, Loading, ErrorMsg } from '../components/ui'
import { NightOrderEditor } from '../components/NightOrderEditor'
import { OcrImportModal } from '../components/OcrImportModal'
import type { Character, CharType } from '../lib/types'

const COUNT_TYPES: CharType[] = ['townsfolk', 'outsider', 'minion', 'demon']

export default function ScriptEdit() {
  const { id } = useParams()
  const isEdit = !!id
  const nav = useNavigate()
  const qc = useQueryClient()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [firstOrder, setFirstOrder] = useState<string[]>([])
  const [otherOrder, setOtherOrder] = useState<string[]>([])
  const [search, setSearch] = useState('')
  const [collapsed, setCollapsed] = useState<Set<CharType>>(new Set())
  const [armed, setArmed] = useState<string | null>(null)  // 已长按、等待粘贴图标的角色 id
  const [showOcr, setShowOcr] = useState(false)
  const inited = useRef(false)
  const armRef = useRef<string | null>(null)
  const suppressClick = useRef(false)
  const lpTimer = useRef<number | null>(null)

  const charsQ = useQuery({ queryKey: ['characters'], queryFn: () => api.listCharacters() })
  const scriptQ = useQuery({ queryKey: ['script', id], queryFn: () => api.getScript(id!), enabled: isEdit })

  const charMap = useMemo(() => {
    const m = new Map<string, Character>()
    for (const c of charsQ.data ?? []) m.set(c.id, c)
    return m
  }, [charsQ.data])

  // 初始化(只一次):板内有夜晚顺序就用,否则按角色全局夜晚序生成默认
  useEffect(() => {
    if (inited.current || !charsQ.data) return
    if (isEdit && !scriptQ.data) return
    const sel = new Set(scriptQ.data?.characterIds ?? [])
    setName(scriptQ.data?.name ?? '')
    setDescription(scriptQ.data?.description ?? '')
    setSelected(sel)
    const deriv = (key: 'firstNight' | 'otherNights') =>
      [...sel].map((cid) => charMap.get(cid))
        .filter((c): c is Character => !!c && typeof c[key] === 'number' && (c[key] as number) > 0)
        .sort((a, b) => (a[key] as number) - (b[key] as number)).map((c) => c.id)
    const keep = (cid: string) => sel.has(cid) || !!NIGHT_MARKERS[cid]
    setFirstOrder(scriptQ.data?.firstNightOrder?.length ? scriptQ.data.firstNightOrder.filter(keep) : deriv('firstNight'))
    setOtherOrder(scriptQ.data?.otherNightOrder?.length ? scriptQ.data.otherNightOrder.filter(keep) : deriv('otherNights'))
    inited.current = true
  }, [charsQ.data, scriptQ.data, isEdit, charMap])

  // 已选角色变化时,夜晚顺序列表移除不再选中的
  useEffect(() => {
    const keep = (cid: string) => selected.has(cid) || !!NIGHT_MARKERS[cid]
    setFirstOrder((o) => o.filter(keep))
    setOtherOrder((o) => o.filter(keep))
  }, [selected])

  const grouped = useMemo(() => {
    const m = new Map<CharType, Character[]>()
    for (const c of charsQ.data ?? []) { const a = m.get(c.type) ?? []; a.push(c); m.set(c.type, a) }
    return m
  }, [charsQ.data])

  const sortPool = (idsIn: string[]) => [...selected].map((cid) => charMap.get(cid))
    .filter((c): c is Character => !!c && !idsIn.includes(c.id))
    .sort((a, b) => TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type) || a.name.localeCompare(b.name, 'zh'))
  const firstPool = useMemo(() => sortPool(firstOrder), [selected, firstOrder, charMap])  // eslint-disable-line react-hooks/exhaustive-deps
  const otherPool = useMemo(() => sortPool(otherOrder), [selected, otherOrder, charMap])  // eslint-disable-line react-hooks/exhaustive-deps

  // 长按角色图标后,粘贴截图 → 直接替换并保存该角色图标(仅未锁定角色)
  useEffect(() => {
    const onPaste = async (e: ClipboardEvent) => {
      const id = armRef.current
      if (!id) return
      const items = e.clipboardData?.items
      if (!items) return
      for (const it of items) {
        if (it.type.startsWith('image/')) {
          const blob = it.getAsFile()
          if (!blob) return
          e.preventDefault()
          const c = charMap.get(id)
          armRef.current = null; setArmed(null)
          if (!c) return
          try {
            const ext = (blob.type.split('/')[1] || 'png').replace('jpeg', 'jpg')
            const { filename } = await api.uploadFile(new File([blob], `paste.${ext}`, { type: blob.type || 'image/png' }))
            await api.updateCharacter(id, {
              name: c.name, nameEn: c.nameEn ?? '', type: c.type, ability: c.ability ?? '', image: filename,
              firstNight: c.firstNight, otherNights: c.otherNights,
              causeDrunk: c.causeDrunk, causePoison: c.causePoison, causeMadness: c.causeMadness,
            })
            qc.invalidateQueries({ queryKey: ['characters'] })
          } catch (err) { alert((err as Error).message) }
          return
        }
      }
    }
    const onEsc = (e: KeyboardEvent) => { if (e.key === 'Escape') { armRef.current = null; setArmed(null) } }
    document.addEventListener('paste', onPaste)
    document.addEventListener('keydown', onEsc)
    return () => { document.removeEventListener('paste', onPaste); document.removeEventListener('keydown', onEsc) }
  }, [charMap, qc])

  const clearLp = () => { if (lpTimer.current) { clearTimeout(lpTimer.current); lpTimer.current = null } }
  const iconHandlers = (c: Character) => ({
    onPointerDown: () => {
      clearLp()
      lpTimer.current = window.setTimeout(() => {
        if (c.locked) { alert(`「${c.name}」已锁定,无法替换图标(需先在角色库解锁)`); return }
        armRef.current = c.id; setArmed(c.id); suppressClick.current = true
      }, 400) as unknown as number
    },
    onPointerUp: clearLp,
    onPointerLeave: clearLp,
  })
  const onCardClick = (cid: string) => { if (suppressClick.current) { suppressClick.current = false; return } toggle(cid) }
  const toggleCollapse = (t: CharType) => setCollapsed((s) => { const n = new Set(s); n.has(t) ? n.delete(t) : n.add(t); return n })

  const counts = useMemo(() => {
    const m: Record<string, number> = {}
    for (const c of charsQ.data ?? []) if (selected.has(c.id)) m[c.type] = (m[c.type] ?? 0) + 1
    return m
  }, [charsQ.data, selected])

  const visible = (c: Character) => {
    const kw = search.trim().toLowerCase()
    return !kw || c.name.toLowerCase().includes(kw) || (c.nameEn ?? '').toLowerCase().includes(kw)
  }

  const toggle = (cid: string) => setSelected((s) => { const n = new Set(s); n.has(cid) ? n.delete(cid) : n.add(cid); return n })
  const setAllVisible = (on: boolean) => setSelected((s) => {
    const n = new Set(s)
    for (const c of charsQ.data ?? []) if (visible(c)) { on ? n.add(c.id) : n.delete(c.id) }
    return n
  })

  const save = useMutation({
    mutationFn: () => {
      const payload = { name, characterIds: [...selected], description, firstNightOrder: firstOrder, otherNightOrder: otherOrder }
      if (isEdit) return api.updateScript(id!, payload)
      return api.createScript(payload)
    },
    onSuccess: (saved) => {
      qc.invalidateQueries({ queryKey: ['scripts'] })
      qc.setQueryData(['script', saved.id], saved)
      qc.invalidateQueries({ queryKey: ['script', saved.id] })
      nav(ROUTES.scripts)
    },
  })

  if (charsQ.isLoading || (isEdit && scriptQ.isLoading)) return <Loading />
  if (charsQ.error) return <ErrorMsg error={charsQ.error} />

  return (
    <div className="max-w-5xl mx-auto pb-24">
      <div className="flex items-center gap-2 mb-3">
        <h1 className="text-xl font-bold flex-1">{isEdit ? '编辑板子' : '新建板子'}</h1>
        <button type="button" className="btn btn-ghost text-sm" onClick={() => setShowOcr(true)} data-testid="ocr-import">📷 上传板子图识别</button>
      </div>

      {showOcr && (
        <OcrImportModal
          onClose={() => setShowOcr(false)}
          onConfirm={(boardName, ids) => {
            if (boardName && !name) setName(boardName)
            setSelected((s) => new Set([...s, ...ids]))
            setShowOcr(false)
          }}
        />
      )}

      <input className="input mb-2" placeholder="板子名称" value={name} onChange={(e) => setName(e.target.value)} data-testid="script-name" />
      <textarea className="input mb-3 h-20" placeholder="板子介绍 / 特殊规则(选填,如「双子星:本板含双恶魔」)" value={description} onChange={(e) => setDescription(e.target.value)} data-testid="script-desc" />

      <div className="card p-3 mb-3 flex flex-wrap items-center gap-3 text-sm sticky top-14 z-10">
        {COUNT_TYPES.map((t) => (
          <span key={t} className={`type-${t}`}>{TYPE_LABELS[t]} {counts[t] ?? 0}</span>
        ))}
        <span className="text-gray-400">共 {selected.size}</span>
        <input className="input flex-1" style={{ minWidth: 140 }} placeholder="搜索角色…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <button className="btn btn-ghost" type="button" onClick={() => setAllVisible(true)}>全选</button>
        <button className="btn btn-ghost" type="button" onClick={() => setAllVisible(false)}>全不选</button>
      </div>

      {TYPE_ORDER.filter((t) => grouped.has(t)).map((t) => {
        const list = grouped.get(t)!.filter(visible)
        if (list.length === 0) return null
        const sel = list.filter((c) => selected.has(c.id)).length
        return (
          <section key={t} className="mb-4">
            <button type="button" onClick={() => toggleCollapse(t)}
              className={`flex items-center gap-1.5 text-sm font-bold mb-2 type-${t}`}>
              <span className="text-xs w-3 inline-block">{collapsed.has(t) ? '▸' : '▾'}</span>
              {TYPE_LABELS[t]} <span className="text-xs text-gray-500 font-normal">({sel}/{list.length})</span>
            </button>
            {!collapsed.has(t) && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {list.map((c) => (
                <button key={c.id} type="button" onClick={() => onCardClick(c.id)}
                  className={`card p-2 flex gap-2 items-center text-left ${armed === c.id ? 'ring-2 ring-amber-400' : ''}`}
                  style={{ borderColor: selected.has(c.id) ? '#4f46e5' : undefined, background: selected.has(c.id) ? 'rgba(79,70,229,0.15)' : undefined }}
                  data-testid="pick-char">
                  <span {...iconHandlers(c)} className="shrink-0 touch-none" title="长按图标可粘贴替换(Ctrl/⌘+V)">
                    <CharToken char={c} sm />
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm truncate flex items-center gap-1">{c.name}{c.locked && <span className="text-[10px] text-gray-500" title="已锁定">🔒</span>}</div>
                    {armed === c.id ? <div className="text-[11px] text-amber-400">按 Ctrl/⌘+V 粘贴图标</div>
                      : c.nameEn && <div className="text-xs text-gray-500 truncate">{c.nameEn}</div>}
                  </div>
                </button>
              ))}
            </div>
            )}
          </section>
        )
      })}

      {/* 夜晚行动顺序(每板独立) */}
      <div className="mt-6 mb-2">
        <h2 className="text-sm font-bold mb-1 text-indigo-300">🌙 夜晚行动顺序
          <span className="text-xs text-gray-500 font-normal ml-2">长按某行带拖影拖动调整 · 「+ 添加」从已选角色加入 · ✕ 移出</span>
        </h2>
        <div className="grid sm:grid-cols-2 gap-3">
          <NightOrderEditor title="首夜" charMap={charMap} ids={firstOrder} pool={firstPool} onChange={setFirstOrder} />
          <NightOrderEditor title="每夜(非首夜)" charMap={charMap} ids={otherOrder} pool={otherPool} onChange={setOtherOrder} />
        </div>
      </div>

      {save.error && <p className="flash-msg flash-error my-2">{(save.error as Error).message}</p>}
      <div className="flex gap-3 fixed bottom-0 left-0 right-0 p-4 bg-gradient-to-t from-[#0f0f1a] max-w-5xl mx-auto">
        <button className="btn btn-primary flex-1" disabled={save.isPending || !name} onClick={() => save.mutate()}>{save.isPending ? '保存中…' : '保存板子'}</button>
        <Link to={ROUTES.scripts} className="btn btn-ghost flex-1">取消</Link>
      </div>
    </div>
  )
}
