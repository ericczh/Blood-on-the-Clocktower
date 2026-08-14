import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { CharToken } from './ui'
import { NIGHT_MARKERS } from '../lib/constants'
import type { Character } from '../lib/types'

const itemName = (id: string, charMap: Map<string, Character>) =>
  NIGHT_MARKERS[id]?.name ?? charMap.get(id)?.name ?? id
const itemTypeClass = (id: string, charMap: Map<string, Character>) =>
  NIGHT_MARKERS[id] ? (NIGHT_MARKERS[id].label === '爪' ? 'type-minion' : 'type-demon') : `type-${charMap.get(id)?.type ?? 'none'}`

function ItemIcon({ id, charMap }: { id: string; charMap: Map<string, Character> }) {
  const mk = NIGHT_MARKERS[id]
  if (mk) return <div className="char-token-sm flex items-center justify-center font-bold shrink-0" style={{ color: mk.color, borderColor: mk.color }}>{mk.label}</div>
  const c = charMap.get(id)
  return c ? <CharToken char={c} sm /> : <span className="char-token-sm shrink-0" />
}

/**
 * 每板夜晚行动顺序编辑器:长按某行 → 拖影跟随指针拖动重排(offsetTop 做 FLIP/落点判定,不抖动)。
 * 可加入「爪牙信息(爪)」「恶魔信息(魔)」两个特殊步骤,以及板内已选角色。
 */
export function NightOrderEditor({ title, charMap, ids, pool, onChange }: {
  title: string
  charMap: Map<string, Character>
  ids: string[]
  pool: Character[]
  onChange: (ids: string[]) => void
}) {
  const contRef = useRef<HTMLDivElement>(null)
  const topRef = useRef<Map<string, number>>(new Map())
  const idsRef = useRef(ids); idsRef.current = ids
  const onChangeRef = useRef(onChange); onChangeRef.current = onChange
  const [dragId, setDragId] = useState<string | null>(null)
  const meta = useRef<{ offY: number; left: number; w: number; y: number } | null>(null)
  const ghostRef = useRef<HTMLDivElement>(null)
  const lp = useRef<number | null>(null)
  const start = useRef<{ x: number; y: number } | null>(null)
  const [adding, setAdding] = useState(false)

  // FLIP:用 offsetTop(布局位置,不受进行中 transform 影响)→ 平滑不抖
  useLayoutEffect(() => {
    const cont = contRef.current; if (!cont) return
    const rows = Array.from(cont.querySelectorAll<HTMLElement>('[data-nrow]'))
    for (const r of rows) {
      const id = r.dataset.nrow!
      const nt = r.offsetTop
      const old = topRef.current.get(id)
      if (old != null && old !== nt) {
        r.animate([{ transform: `translateY(${old - nt}px)` }, { transform: 'none' }],
          { duration: 200, easing: 'cubic-bezier(0.2,0.8,0.2,1)' })
      }
    }
    topRef.current = new Map(rows.map((r) => [r.dataset.nrow!, r.offsetTop]))
  }, [ids])

  // 拖影初始定位
  useLayoutEffect(() => {
    const g = ghostRef.current, m = meta.current
    if (dragId && g && m) g.style.transform = `translate(${m.left}px, ${m.y - m.offY}px)`
  }, [dragId])

  // 拖动:指针移动直接改拖影 DOM(不 setState),仅越过边界才换位
  useEffect(() => {
    if (!dragId) return
    document.body.style.userSelect = 'none'
    const onMove = (e: PointerEvent) => {
      e.preventDefault()
      const g = ghostRef.current, m = meta.current
      if (g && m) g.style.transform = `translate(${m.left}px, ${e.clientY - m.offY}px)`
      const cont = contRef.current; if (!cont) return
      const yIn = e.clientY - cont.getBoundingClientRect().top
      const rows = Array.from(cont.querySelectorAll<HTMLElement>('[data-nrow]'))
      let target = rows.length - 1
      for (let i = 0; i < rows.length; i++) {
        if (yIn < rows[i].offsetTop + rows[i].offsetHeight / 2) { target = i; break }
      }
      const arr = [...idsRef.current]
      const from = arr.indexOf(dragId)
      if (from < 0) return
      arr.splice(from, 1)
      arr.splice(target, 0, dragId)
      if (arr.join('|') !== idsRef.current.join('|')) onChangeRef.current(arr)
    }
    const onUp = () => setDragId(null)
    window.addEventListener('pointermove', onMove, { passive: false })
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    return () => {
      document.body.style.userSelect = ''
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
  }, [dragId])

  const clearLp = () => { if (lp.current) { clearTimeout(lp.current); lp.current = null } }
  const handleProps = (id: string) => ({
    onPointerDown: (e: React.PointerEvent) => {
      const row = (e.currentTarget as HTMLElement).closest('[data-nrow]') as HTMLElement
      const rect = row.getBoundingClientRect()
      start.current = { x: e.clientX, y: e.clientY }
      clearLp()
      lp.current = window.setTimeout(() => {
        meta.current = { offY: start.current!.y - rect.top, left: rect.left, w: rect.width, y: start.current!.y }
        setDragId(id)
      }, 180) as unknown as number
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (!dragId && start.current && (Math.abs(e.clientY - start.current.y) > 8 || Math.abs(e.clientX - start.current.x) > 8)) clearLp()
    },
    onPointerUp: clearLp,
    onPointerLeave: clearLp,
  })

  const remove = (id: string) => onChange(ids.filter((x) => x !== id))
  const add = (id: string) => onChange([...ids, id])  // 不关弹窗,可连续添加;再点「+ 添加」才收起
  const markerPool = Object.keys(NIGHT_MARKERS).filter((mid) => !ids.includes(mid))

  return (
    <div className="card p-3">
      <div className="flex items-center mb-2">
        <h3 className="text-sm font-bold flex-1">{title} <span className="text-xs text-gray-500">({ids.length})</span></h3>
        <button type="button" className="btn btn-ghost text-xs" onClick={() => setAdding((v) => !v)}>+ 添加</button>
      </div>
      {adding && (
        <div className="mb-2 p-1 bg-[#12121f] rounded space-y-1">
          {markerPool.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {markerPool.map((mid) => (
                <button key={mid} type="button" onClick={() => add(mid)}
                  className="text-xs px-2 py-1 rounded border" style={{ color: NIGHT_MARKERS[mid].color, borderColor: NIGHT_MARKERS[mid].color }}>
                  {NIGHT_MARKERS[mid].label} {NIGHT_MARKERS[mid].name}
                </button>
              ))}
            </div>
          )}
          <div className="flex flex-wrap gap-1 max-h-40 overflow-y-auto">
            {pool.length === 0 ? <span className="text-xs text-gray-500 p-1">板内角色已全部加入</span> :
              pool.map((c) => (
                <button key={c.id} type="button" onClick={() => add(c.id)}
                  className={`text-xs px-2 py-1 rounded border border-[#2a2a3e] hover:bg-[#2a2a3e] type-${c.type}`}>{c.name}</button>
              ))}
          </div>
        </div>
      )}
      <div ref={contRef} className="relative space-y-1.5">
        {ids.length === 0 ? <p className="text-xs text-gray-600 py-2">空 —— 点「+ 添加」把该夜行动的角色/步骤加进来。</p> :
          ids.map((id, i) => (
            <div key={id} data-nrow={id}
              className={`flex items-center gap-2 bg-[#1a1a2e] border border-[#2a2a3e] rounded-md px-2 py-1.5 ${dragId === id ? 'opacity-30' : ''}`}>
              <span {...handleProps(id)} className="cursor-grab text-gray-500 px-1 select-none touch-none" title="长按拖动">⠿</span>
              <span className="w-5 h-5 shrink-0 rounded-full bg-[#2a2a3e] text-[11px] flex items-center justify-center text-gray-300">{i + 1}</span>
              <ItemIcon id={id} charMap={charMap} />
              <span className={`text-sm flex-1 truncate ${itemTypeClass(id, charMap)}`}>{itemName(id, charMap)}</span>
              <button type="button" className="text-gray-500 hover:text-red-400 px-1" onClick={() => remove(id)} title="移出本列表">✕</button>
            </div>
          ))}
      </div>

      {/* 拖影:position fixed,transform 由 DOM 直接更新 */}
      {dragId && (
        <div ref={ghostRef} style={{ position: 'fixed', left: 0, top: 0, width: meta.current?.w, zIndex: 100, pointerEvents: 'none', willChange: 'transform' }}>
          <div className="flex items-center gap-2 bg-[#23233a] border border-indigo-500 rounded-md px-2 py-1.5"
            style={{ boxShadow: '0 10px 30px rgba(0,0,0,0.55), 0 0 0 1px rgba(99,102,241,0.4)', opacity: 0.96 }}>
            <span className="text-gray-400 px-1">⠿</span>
            <ItemIcon id={dragId} charMap={charMap} />
            <span className={`text-sm flex-1 truncate ${itemTypeClass(dragId, charMap)}`}>{itemName(dragId, charMap)}</span>
          </div>
        </div>
      )}
    </div>
  )
}
