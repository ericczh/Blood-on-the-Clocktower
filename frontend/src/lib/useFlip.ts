import { useLayoutEffect, useRef } from 'react'

/**
 * FLIP 动画:当 orderKey 变化(列表顺序变了)时,让带 [data-reorder-id] 的元素
 * 从旧位置平滑滑到新位置,而不是瞬间跳变。用于拖动重排的"舒缓"手感。
 */
export function useFlip(orderKey: string) {
  const prev = useRef<Map<string, DOMRect>>(new Map())

  useLayoutEffect(() => {
    const nodes = Array.from(document.querySelectorAll<HTMLElement>('[data-reorder-id]'))
    for (const node of nodes) {
      const id = node.dataset.reorderId
      if (!id) continue
      const rect = node.getBoundingClientRect()
      const old = prev.current.get(id)
      if (old) {
        const dx = old.left - rect.left
        const dy = old.top - rect.top
        if (dx || dy) {
          node.animate(
            [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0, 0)' }],
            { duration: 240, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
          )
        }
      }
    }
    prev.current = new Map(nodes.map((n) => [n.dataset.reorderId || '', n.getBoundingClientRect()]))
  }, [orderKey])
}
