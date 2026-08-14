import { useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/client'
import { TYPE_LABELS, TYPE_ORDER, FACTION_OPTIONS } from '../lib/constants'
import { CharToken } from './ui'
import { Select } from './Select'
import type { Character, CharType, OcrDraft } from '../lib/types'

interface Row {
  include: boolean
  cn: string
  en: string
  faction: CharType
  ability: string
  matchId: string | null
  matchName: string | null
  mode: 'new' | 'reuse'
}

/** 上传板子截图 → OCR 草稿 → 校对 → 确认生成(建新角色 + 返回角色 id 列表给板子编辑器)。 */
export function OcrImportModal({ onClose, onConfirm }: {
  onClose: () => void
  onConfirm: (boardName: string, characterIds: string[]) => void
}) {
  const qc = useQueryClient()
  const fileRef = useRef<HTMLInputElement>(null)
  const [phase, setPhase] = useState<'pick' | 'loading' | 'review' | 'creating'>('pick')
  const [err, setErr] = useState('')
  const [boardName, setBoardName] = useState('')
  const [rows, setRows] = useState<Row[]>([])
  const [progress, setProgress] = useState('')
  const [pickFor, setPickFor] = useState<number | null>(null)  // 正在为哪一行挑选已有角色
  const [pickQ, setPickQ] = useState('')

  // 已有角色:复用时展示其图标
  const charsQ = useQuery({ queryKey: ['characters'], queryFn: () => api.listCharacters() })
  const charMap = useMemo(() => {
    const m = new Map<string, Character>()
    for (const c of charsQ.data ?? []) m.set(c.id, c)
    return m
  }, [charsQ.data])

  const onFile = async (f: File) => {
    setErr(''); setPhase('loading')
    try {
      const draft: OcrDraft = await api.ocrDraft(f)
      setBoardName(draft.titleGuess || '')
      setRows(draft.roles.map((r) => ({
        include: true, cn: r.cn, en: r.en, faction: r.faction, ability: r.ability,
        matchId: r.matchId, matchName: r.matchName, mode: r.isNew ? 'new' : 'reuse',
      })))
      setPhase('review')
    } catch (e) {
      setErr((e as Error).message); setPhase('pick')
    }
  }

  const patch = (i: number, p: Partial<Row>) => setRows((rs) => rs.map((r, k) => k === i ? { ...r, ...p } : r))

  const confirm = async () => {
    setPhase('creating')
    try {
      const ids: string[] = []
      const todo = rows.filter((r) => r.include)
      for (let i = 0; i < todo.length; i++) {
        const r = todo[i]
        setProgress(`处理中 ${i + 1}/${todo.length}:${r.cn}`)
        if (r.mode === 'reuse' && r.matchId) {
          if (!ids.includes(r.matchId)) ids.push(r.matchId)
        } else {
          const c = await api.createCharacter({ name: r.cn, nameEn: r.en, type: r.faction, ability: r.ability, image: '' })
          ids.push(c.id)
        }
      }
      await qc.invalidateQueries({ queryKey: ['characters'] })
      onConfirm(boardName.trim(), ids)
    } catch (e) {
      setErr((e as Error).message); setPhase('review')
    }
  }

  const stat = rows.reduce((a, r) => {
    if (!r.include) return a
    r.mode === 'reuse' ? a.reuse++ : a.create++
    return a
  }, { reuse: 0, create: 0 })
  const facCount = rows.reduce((m, r) => {
    if (r.include) m[r.faction] = (m[r.faction] ?? 0) + 1
    return m
  }, {} as Record<string, number>)

  const pickChars = useMemo(() => {
    const kw = pickQ.trim().toLowerCase()
    const all = charsQ.data ?? []
    return (kw ? all.filter((c) => c.name.toLowerCase().includes(kw) || (c.nameEn ?? '').toLowerCase().includes(kw)) : all).slice(0, 300)
  }, [charsQ.data, pickQ])
  const choose = (c: Character) => { if (pickFor != null) patch(pickFor, { mode: 'reuse', matchId: c.id, matchName: c.name }); setPickFor(null); setPickQ('') }

  return (
    <div className="fixed inset-0 z-[95] flex items-center justify-center px-2 py-6" style={{ background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(2px)' }} onClick={onClose}>
      <div className="card p-4 w-full max-w-3xl max-h-[92vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 mb-3">
          <h3 className="font-bold flex-1">📷 上传板子截图自动识别</h3>
          <button className="text-gray-500 hover:text-white" onClick={onClose}>✕</button>
        </div>

        {err && <p className="flash-msg flash-error mb-2">{err}</p>}

        {phase === 'pick' && (
          <div className="text-center py-10">
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden"
              onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
            <button className="btn btn-primary" onClick={() => fileRef.current?.click()}>选择板子图片</button>
            <p className="text-xs text-gray-500 mt-3">支持 PNG/JPG/WEBP。清晰的官方风格板子图识别效果最好。<br />识别后可逐项校对(改错字、选复用/新建)再生成。新角色图标留空,生成后可在角色库补。</p>
          </div>
        )}

        {phase === 'loading' && <div className="text-center py-12 text-gray-400">识别中…(首次稍慢,约几秒)</div>}

        {(phase === 'review' || phase === 'creating') && (
          <>
            <input className="input mb-2" placeholder="板子名称(识别可能不准,请确认)" value={boardName} onChange={(e) => setBoardName(e.target.value)} />
            {/* 识别结果配置统计:各阵营数量 */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mb-2 text-xs px-2 py-1.5 rounded bg-[#161622] border border-[#2a2a3e]" data-testid="ocr-fac-counts">
              {TYPE_ORDER.filter((t) => facCount[t]).map((t) => (
                <span key={t} className={`type-${t} font-bold`}>{TYPE_LABELS[t]} <span className="text-sm">{facCount[t]}</span></span>
              ))}
              <span className="text-gray-500 ml-auto">共 {rows.filter((r) => r.include).length} 个 · 复用 {stat.reuse} · 新建 {stat.create}</span>
            </div>

            <div className="overflow-y-auto flex-1 -mx-1 px-1 space-y-1.5 scroll-thin">
              {TYPE_ORDER.filter((t) => rows.some((r) => r.faction === t)).map((t) => (
                <div key={t}>
                  <div className={`text-xs font-bold mb-1 type-${t}`}>{TYPE_LABELS[t]}</div>
                  {rows.map((r, i) => r.faction === t && (
                    <div key={i} className={`card p-2 mb-1.5 flex gap-2 items-start ${r.include ? '' : 'opacity-40'}`}>
                      <input type="checkbox" className="mt-2" checked={r.include} onChange={(e) => patch(i, { include: e.target.checked })} title="是否纳入板子" />
                      {/* 图标:复用已有角色时展示其图标;新角色留空 */}
                      {r.mode === 'reuse' && r.matchId && charMap.get(r.matchId)
                        ? <span className="shrink-0 mt-0.5"><CharToken char={charMap.get(r.matchId)!} sm /></span>
                        : <div className="w-10 h-10 rounded-full bg-[#2a2a3e] shrink-0 mt-0.5 text-[9px] text-gray-500 flex items-center justify-center text-center">新<br />角色</div>}
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex gap-1 flex-wrap">
                          <input className="input flex-1 py-1 text-sm" style={{ minWidth: 80 }} value={r.cn} onChange={(e) => patch(i, { cn: e.target.value })} placeholder="中文名" />
                          <input className="input py-1 text-sm" style={{ width: 104 }} value={r.en} onChange={(e) => patch(i, { en: e.target.value })} placeholder="英文名" />
                          <Select<CharType> value={r.faction} options={FACTION_OPTIONS} onChange={(ft) => patch(i, { faction: ft })} width={96} />
                        </div>
                        {/* 复用时展示库内已有技能(只读);新建时展示可编辑的 OCR 技能 */}
                        {r.mode === 'reuse' && r.matchId && charMap.get(r.matchId)
                          ? <textarea className="input w-full py-1 text-xs h-12 opacity-70" readOnly value={charMap.get(r.matchId)!.ability ?? ''} title="复用已有角色,展示库内技能(不可改)" />
                          : <textarea className="input w-full py-1 text-xs h-12" value={r.ability} onChange={(e) => patch(i, { ability: e.target.value })} placeholder="技能描述" />}
                        {r.matchId ? (
                          <div className="flex items-center gap-1 text-xs flex-wrap">
                            <span className="text-gray-500">{r.mode === 'reuse' ? '复用' : '可复用'}「{r.matchName}」:</span>
                            <button type="button" className={`px-2 py-0.5 rounded ${r.mode === 'reuse' ? 'bg-indigo-600 text-white' : 'bg-[#2a2a3e] text-gray-400'}`} onClick={() => patch(i, { mode: 'reuse' })}>复用</button>
                            <button type="button" className={`px-2 py-0.5 rounded ${r.mode === 'new' ? 'bg-emerald-600 text-white' : 'bg-[#2a2a3e] text-gray-400'}`} onClick={() => patch(i, { mode: 'new' })}>新建</button>
                            <button type="button" className="px-2 py-0.5 rounded bg-[#2a2a3e] text-gray-400 hover:text-white" onClick={() => { setPickFor(i); setPickQ('') }}>换其它已有</button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2 text-xs">
                            <span className="text-emerald-400">新角色(将建档)</span>
                            <button type="button" className="px-2 py-0.5 rounded bg-[#2a2a3e] text-gray-300 hover:bg-[#3a3a52]" onClick={() => { setPickFor(i); setPickQ('') }}>选择已有角色</button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ))}
            </div>

            <div className="flex gap-2 mt-3 pt-2 border-t border-[#2a2a3e]">
              {phase === 'creating'
                ? <div className="flex-1 text-center text-sm text-gray-400">{progress || '生成中…'}</div>
                : <>
                    <button className="btn btn-primary flex-1" disabled={rows.filter((r) => r.include).length === 0} onClick={confirm}>确认生成({stat.reuse + stat.create} 个角色)</button>
                    <button className="btn btn-ghost" onClick={onClose}>取消</button>
                  </>}
            </div>
          </>
        )}
      </div>

      {/* 为某一行挑选已有角色(映射为复用) */}
      {pickFor != null && (
        <div className="fixed inset-0 z-[130] flex items-center justify-center px-3" style={{ background: 'rgba(0,0,0,0.6)' }} onClick={() => setPickFor(null)}>
          <div className="card p-3 w-full max-w-md max-h-[80vh] flex flex-col" data-testid="pick-overlay" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-2 mb-2">
              <h4 className="font-bold flex-1 text-sm">选择已有角色{rows[pickFor] ? `(替换「${rows[pickFor].cn}」)` : ''}</h4>
              <button className="text-gray-500 hover:text-white" onClick={() => setPickFor(null)}>✕</button>
            </div>
            <input autoFocus className="input mb-2" placeholder="搜索角色名…" value={pickQ} onChange={(e) => setPickQ(e.target.value)} />
            <div className="overflow-y-auto scroll-thin flex-1 grid grid-cols-2 gap-1">
              {pickChars.map((c) => (
                <button key={c.id} type="button" className="flex items-center gap-2 p-1.5 rounded hover:bg-[#2a2a3e] text-left" onClick={() => choose(c)}>
                  <CharToken char={c} sm />
                  <span className="min-w-0">
                    <span className={`text-sm truncate block type-${c.type}`}>{c.name}</span>
                    {c.nameEn && <span className="text-xs text-gray-500 truncate block">{c.nameEn}</span>}
                  </span>
                </button>
              ))}
              {pickChars.length === 0 && <span className="text-xs text-gray-500 col-span-2 text-center py-4">没有匹配的角色</span>}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
