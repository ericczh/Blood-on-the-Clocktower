import { useState, useRef, useEffect } from 'react'

const WD = ['日', '一', '二', '三', '四', '五', '六']
const p2 = (n: number) => String(n).padStart(2, '0')
const ymd = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`

/** 暗色主题、只到"日"的日期选择器。占位可自定义(开始日期/结束日期)。 */
export function DateField({ value, onChange, placeholder = '选择日期', min, max, testId }: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
  min?: string
  max?: string
  testId?: string
}) {
  const [open, setOpen] = useState(false)
  const [view, setView] = useState(() => (value ? new Date(value + 'T00:00:00') : new Date()))
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    if (value) setView(new Date(value + 'T00:00:00'))
    const onDoc = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [open])  // eslint-disable-line react-hooks/exhaustive-deps

  const y = view.getFullYear(), m = view.getMonth()
  const startDow = new Date(y, m, 1).getDay()
  const days = new Date(y, m + 1, 0).getDate()
  const cells: (Date | null)[] = []
  for (let i = 0; i < startDow; i++) cells.push(null)
  for (let d = 1; d <= days; d++) cells.push(new Date(y, m, d))
  const today = ymd(new Date())

  return (
    <div className="relative" ref={ref}>
      <button type="button" data-testid={testId} onClick={() => setOpen((o) => !o)}
        className="input text-left flex items-center justify-between gap-2" style={{ minWidth: 132 }}>
        <span className={value ? '' : 'text-gray-500'}>{value || placeholder}</span>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-gray-500 shrink-0">
          <rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" />
        </svg>
      </button>
      {open && (
        <div className="absolute z-[60] mt-1 card p-3 shadow-2xl" style={{ width: 264 }}>
          <div className="flex items-center justify-between mb-2">
            <button type="button" className="w-7 h-7 rounded hover:bg-[#2a2a3e] text-gray-400 hover:text-white" onClick={() => setView(new Date(y, m - 1, 1))}>‹</button>
            <span className="text-sm font-bold">{y} 年 {m + 1} 月</span>
            <button type="button" className="w-7 h-7 rounded hover:bg-[#2a2a3e] text-gray-400 hover:text-white" onClick={() => setView(new Date(y, m + 1, 1))}>›</button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-xs text-gray-500 mb-1">
            {WD.map((w) => <div key={w} className="h-6 leading-6">{w}</div>)}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {cells.map((d, i) => {
              if (!d) return <div key={i} />
              const s = ymd(d)
              const disabled = (min && s < min) || (max && s > max)
              const selected = s === value
              return (
                <button key={i} type="button" disabled={!!disabled}
                  onClick={() => { onChange(s); setOpen(false) }}
                  className={`h-8 rounded text-sm transition-colors
                    ${selected ? 'bg-indigo-600 text-white font-bold'
                      : disabled ? 'text-gray-700 cursor-not-allowed'
                      : s === today ? 'text-indigo-400 hover:bg-[#2a2a3e]'
                      : 'hover:bg-[#2a2a3e]'}`}>
                  {d.getDate()}
                </button>
              )
            })}
          </div>
          <div className="flex justify-between mt-2 pt-2 border-t border-[#2a2a3e] text-xs">
            <button type="button" className="text-gray-400 hover:text-white" onClick={() => { onChange(''); setOpen(false) }}>清除</button>
            <button type="button" className="text-indigo-400 hover:text-indigo-300" onClick={() => { onChange(today); setOpen(false) }}>今天</button>
          </div>
        </div>
      )}
    </div>
  )
}
