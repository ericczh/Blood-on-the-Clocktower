import { createContext, useContext, useState, useRef, useCallback, type ReactNode } from 'react'

type Resolver = (v: boolean) => void
interface ConfirmOpts { danger?: boolean; okText?: string }
type ConfirmFn = (message: string, opts?: ConfirmOpts) => Promise<boolean>
const Ctx = createContext<ConfirmFn | null>(null)

/** 站内确认弹窗(替代原生 confirm)。useConfirm()(msg) 返回 Promise<boolean>。 */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ msg: string; danger: boolean; okText: string } | null>(null)
  const ref = useRef<Resolver | null>(null)

  const confirm = useCallback<ConfirmFn>((message, opts = {}) => {
    setState({ msg: message, danger: opts.danger ?? true, okText: opts.okText ?? '确认' })
    return new Promise<boolean>((resolve) => { ref.current = resolve })
  }, [])

  const close = (v: boolean) => { setState(null); ref.current?.(v); ref.current = null }

  return (
    <Ctx.Provider value={confirm}>
      {children}
      {state && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center px-4"
          style={{ background: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(2px)' }}
          onClick={() => close(false)}>
          <div className="card p-5 w-full max-w-xs" onClick={(e) => e.stopPropagation()}>
            <p className="text-sm mb-4 whitespace-pre-line">{state.msg}</p>
            <div className="flex gap-2">
              <button className="btn btn-ghost flex-1" data-testid="confirm-cancel" onClick={() => close(false)}>取消</button>
              <button className={`btn flex-1 ${state.danger ? 'btn-danger' : 'btn-primary'}`} data-testid="confirm-ok" onClick={() => close(true)}>{state.okText}</button>
            </div>
          </div>
        </div>
      )}
    </Ctx.Provider>
  )
}

export function useConfirm() {
  const c = useContext(Ctx)
  if (!c) throw new Error('useConfirm 必须在 ConfirmProvider 内使用')
  return c
}
