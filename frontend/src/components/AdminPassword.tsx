import { createContext, useContext, useState, useCallback, useRef, type ReactNode } from 'react'

type Resolver = (v: string | null) => void
interface AdminApi {
  /** 取管理员密码:已缓存则直接返回(不弹窗);否则弹窗,返回输入值或 null。 */
  ask: () => Promise<string | null>
  /** 清除已缓存的密码(密码错误时调用,下次会重新弹窗)。 */
  clear: () => void
}
const Ctx = createContext<AdminApi | null>(null)
const KEY = 'botc_admin_pw'  // 仅存于 sessionStorage:关掉标签页即失效

export function AdminPasswordProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const [pw, setPw] = useState('')
  const [remember, setRemember] = useState(true)
  const resolverRef = useRef<Resolver | null>(null)

  const ask = useCallback(() => {
    const cached = sessionStorage.getItem(KEY)
    if (cached) return Promise.resolve(cached)
    setPw(''); setRemember(true); setOpen(true)
    return new Promise<string | null>((resolve) => { resolverRef.current = resolve })
  }, [])

  const clear = useCallback(() => { sessionStorage.removeItem(KEY) }, [])

  const close = (val: string | null) => {
    setOpen(false)
    if (val && remember) sessionStorage.setItem(KEY, val)
    resolverRef.current?.(val)
    resolverRef.current = null
  }

  return (
    <Ctx.Provider value={{ ask, clear }}>
      {children}
      {open && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center px-4"
          style={{ background: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(2px)' }}
          onClick={() => close(null)}>
          <div className="card p-5 w-full max-w-xs" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-2 mb-1">
              <span className="text-lg">🔒</span>
              <h3 className="font-bold">管理员验证</h3>
            </div>
            <p className="text-xs text-gray-500 mb-3">此操作需要管理员密码</p>
            <input autoFocus type="password" className="input" placeholder="请输入管理员密码"
              value={pw} data-testid="admin-pw-input"
              onChange={(e) => setPw(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') close(pw); if (e.key === 'Escape') close(null) }} />
            <label className="flex items-center gap-2 text-xs text-gray-400 mt-2 cursor-pointer">
              <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
              本次会话记住密码(不再每次询问)
            </label>
            <div className="flex gap-2 mt-4">
              <button className="btn btn-ghost flex-1" onClick={() => close(null)}>取消</button>
              <button className="btn btn-primary flex-1" data-testid="admin-pw-ok" onClick={() => close(pw)}>确认</button>
            </div>
          </div>
        </div>
      )}
    </Ctx.Provider>
  )
}

export function useAdminPassword() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAdminPassword 必须在 AdminPasswordProvider 内使用')
  return v
}
