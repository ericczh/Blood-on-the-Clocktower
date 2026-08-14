import { useMemo, useRef, useState } from 'react'

export interface ReorderItem {
  id: string
  label: string
  img?: string
  group?: string       // 分组键(如阵营);拖动仅在同组内生效
  groupLabel?: string  // 分组显示名
}

/** 拖动排序弹层。保存返回按新顺序排列的全部 id(跨组按传入顺序拼接)。 */
export function ReorderPanel({ title, items, onSave, onCancel, saving }: {
  title: string
  items: ReorderItem[]
  onSave: (ids: string[]) => void
  onCancel: () => void
  saving?: boolean
}) {
  const [order, setOrder] = useState<string[]>(() => items.map((i) => i.id))
  const map = useMemo(() => new Map(items.map((i) => [i.id, i])), [items])
  const dragId = useRef<string | null>(null)

  const groupOf = (id: string) => map.get(id)?.group ?? ''
  const move = (from: string, to: string) => {
    if (groupOf(from) !== groupOf(to)) return  // 只允许同组内移动
    setOrder((o) => {
      const a = [...o]
      const fi = a.indexOf(from), ti = a.indexOf(to)
      if (fi < 0 || ti < 0) return o
      a.splice(fi, 1); a.splice(ti, 0, from)
      return a
    })
  }

  return (
    <div className="fixed inset-0 z-[95] flex items-center justify-center px-4" style={{ background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(2px)' }}>
      <div className="card p-4 w-full max-w-md flex flex-col" style={{ maxHeight: '88vh' }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center mb-2">
          <h3 className="font-bold flex-1">{title}</h3>
          <span className="text-xs text-gray-500">拖动 ⠿ 排序</span>
        </div>
        <div className="overflow-y-auto flex-1 space-y-1 pr-1">
          {order.map((id, idx) => {
            const it = map.get(id)
            if (!it) return null
            const prev = idx > 0 ? map.get(order[idx - 1]) : undefined
            const showHeader = it.group && it.group !== prev?.group
            return (
              <div key={id}>
                {showHeader && <div className="text-xs text-gray-400 font-bold pt-2 pb-1">{it.groupLabel ?? it.group}</div>}
                <div draggable
                  onDragStart={() => { dragId.current = id }}
                  onDragOver={(e) => e.preventDefault()}
                  onDragEnter={() => { const f = dragId.current; if (f && f !== id) move(f, id) }}
                  onDragEnd={() => { dragId.current = null }}
                  className="flex items-center gap-2 p-2 rounded bg-[#1a1a2e] border border-[#2a2a3e] cursor-move hover:border-[#4f46e5]">
                  <span className="text-gray-500 select-none">⠿</span>
                  {it.img && <img src={it.img} alt="" className="rounded-full object-cover" style={{ width: 28, height: 28, border: '1px solid #444' }} />}
                  <span className="text-sm truncate">{it.label}</span>
                </div>
              </div>
            )
          })}
        </div>
        <div className="flex gap-2 mt-3">
          <button className="btn btn-ghost flex-1" onClick={onCancel} disabled={saving}>取消</button>
          <button className="btn btn-primary flex-1" onClick={() => onSave(order)} disabled={saving}>{saving ? '保存中…' : '保存顺序'}</button>
        </div>
      </div>
    </div>
  )
}
