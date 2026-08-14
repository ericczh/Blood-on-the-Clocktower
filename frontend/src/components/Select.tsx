import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'

export interface SelectOption<T extends string = string> {
  value: T
  label: string
  className?: string  // 如 type-townsfolk,用于按阵营色着色(配合 dot)
  dot?: boolean       // 是否在前面显示一个 currentColor 的小圆点
}

/**
 * 通用自定义下拉框(全站统一样式)。
 * 自绘菜单走 portal,不被父级 overflow 裁切;点菜单外或选中即关闭。
 */
export function Select<T extends string = string>({ value, options, onChange, width = 110, full = false, placeholder = '请选择', testId }: {
  value: T
  options: SelectOption<T>[]
  onChange: (v: T) => void
  width?: number
  full?: boolean
  placeholder?: string
  testId?: string
}) {
  const btnRef = useRef<HTMLButtonElement>(null)
  const [menu, setMenu] = useState<{ top: number; left: number; width: number } | null>(null)
  const cur = options.find((o) => o.value === value)
  const open = () => {
    const r = btnRef.current!.getBoundingClientRect()
    setMenu({ top: r.bottom + 4, left: r.left, width: Math.max(r.width, 104) })
  }
  return (
    <>
      <button ref={btnRef} type="button" onClick={open} data-testid={testId}
        className={`input py-1 text-sm font-medium flex items-center justify-between gap-1 ${cur?.className ?? ''} ${full ? 'w-full' : ''}`}
        style={full ? undefined : { width }}>
        <span className="flex items-center gap-1.5 truncate">
          {cur?.dot && <span className="w-2 h-2 rounded-full shrink-0" style={{ background: 'currentColor' }} />}
          {cur?.label ?? placeholder}
        </span>
        <span className="text-gray-500 text-[10px] shrink-0">▾</span>
      </button>
      {menu && createPortal(
        <>
          <div className="fixed inset-0 z-[115]" onMouseDown={() => setMenu(null)} />
          <div className="fixed z-[120] rounded-lg border border-[#2a2a3e] bg-[#1a1a2e] shadow-2xl py-1 max-h-[60vh] overflow-y-auto scroll-thin"
            style={{ top: menu.top, left: menu.left, minWidth: menu.width }} onMouseDown={(e) => e.stopPropagation()}>
            {options.map((o) => (
              <button key={o.value} type="button"
                className={`w-full text-left px-3 py-1.5 text-sm flex items-center gap-2 hover:bg-[#2a2a3e] ${o.className ?? ''}`}
                onClick={() => { onChange(o.value); setMenu(null) }}>
                {o.dot && <span className="w-2 h-2 rounded-full shrink-0" style={{ background: 'currentColor' }} />}
                <span className="font-medium">{o.label}</span>
                {o.value === value && <span className="ml-auto text-indigo-400">✓</span>}
              </button>
            ))}
          </div>
        </>, document.body)}
    </>
  )
}
