import { useEffect, useRef, useState } from 'react'

/** 长按拖拽重排:鼠标/触屏通用。长按 ~350ms 进入拖动,拖到别的卡上实时换位,松手提交。 */
export function useDragReorder(opts: {
  enabled: boolean
  getIds: () => string[]
  sameGroup?: (a: string, b: string) => boolean
  onReorder: (ids: string[]) => void   // 拖动中:实时应用新顺序
  onCommit: (ids: string[]) => void    // 松手:持久化
}) {
  const [activeId, setActiveId] = useState<string | null>(null)
  const timer = useRef<number | null>(null)
  const startPt = useRef<{ x: number; y: number } | null>(null)
  const moved = useRef(false)
  const optsRef = useRef(opts)
  optsRef.current = opts

  const clearTimer = () => { if (timer.current) { clearTimeout(timer.current); timer.current = null } }

  useEffect(() => {
    if (!activeId) return
    document.body.style.userSelect = 'none'
    const onMove = (e: PointerEvent) => {
      e.preventDefault()  // 拖动中阻止页面滚动
      const el = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest('[data-reorder-id]') as HTMLElement | null
      const overId = el?.dataset.reorderId
      if (!overId || overId === activeId) return
      if (optsRef.current.sameGroup && !optsRef.current.sameGroup(activeId, overId)) return
      const arr = [...optsRef.current.getIds()]
      const fi = arr.indexOf(activeId), ti = arr.indexOf(overId)
      if (fi < 0 || ti < 0) return
      arr.splice(fi, 1)
      arr.splice(ti, 0, activeId)
      moved.current = true
      optsRef.current.onReorder(arr)
    }
    const onUp = () => {
      if (moved.current) optsRef.current.onCommit(optsRef.current.getIds())
      moved.current = false
      setActiveId(null)
    }
    window.addEventListener('pointermove', onMove, { passive: false })
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    return () => {
      document.body.style.userSelect = ''
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
  }, [activeId])

  const handleProps = (id: string) => {
    if (!opts.enabled) return {}
    return {
      'data-reorder-id': id,
      // 管理员模式下禁掉原生长按:文字选择 + iOS 复制气泡 + 右键/长按菜单
      style: {
        cursor: 'grab',
        touchAction: 'pan-y' as const,
        userSelect: 'none' as const,
        WebkitUserSelect: 'none' as const,
        WebkitTouchCallout: 'none' as const,
      },
      onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
      onPointerDown: (e: React.PointerEvent) => {
        startPt.current = { x: e.clientX, y: e.clientY }
        moved.current = false
        clearTimer()
        timer.current = window.setTimeout(() => setActiveId(id), 350) as unknown as number
      },
      onPointerMove: (e: React.PointerEvent) => {
        // 长按触发前若明显移动(滚动),取消长按
        if (!activeId && startPt.current) {
          const dx = Math.abs(e.clientX - startPt.current.x), dy = Math.abs(e.clientY - startPt.current.y)
          if (dx > 10 || dy > 10) clearTimer()
        }
      },
      onPointerUp: clearTimer,
      onPointerLeave: clearTimer,
    }
  }

  return { handleProps, activeId }
}
