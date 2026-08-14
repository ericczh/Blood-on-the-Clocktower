import { createContext, useContext, useState, useCallback, type ReactNode } from 'react'
import { api } from '../api/client'

interface AdminApi {
  /** 是否已进入管理员模式(本会话已验证过密码)。 */
  isAdmin: boolean
  /** 当前管理员密码(用于锁定/解锁/排序等管理操作)。 */
  password: string | null
  /** 校验并进入管理员模式;成功返回 true。 */
  verify: (pw: string) => Promise<boolean>
  /** 退出管理员模式 / 清除缓存(密码改动后调用)。 */
  exit: () => void
}
const Ctx = createContext<AdminApi | null>(null)
const KEY = 'botc_admin_pw'  // 仅 sessionStorage:关标签页即失效

export function AdminPasswordProvider({ children }: { children: ReactNode }) {
  const [password, setPassword] = useState<string | null>(() => sessionStorage.getItem(KEY))

  const verify = useCallback(async (pw: string) => {
    try {
      await api.verifyAdmin(pw)
      sessionStorage.setItem(KEY, pw)
      setPassword(pw)
      return true
    } catch {
      return false
    }
  }, [])

  const exit = useCallback(() => { sessionStorage.removeItem(KEY); setPassword(null) }, [])

  return (
    <Ctx.Provider value={{ isAdmin: password != null, password, verify, exit }}>
      {children}
    </Ctx.Provider>
  )
}

export function useAdminPassword() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAdminPassword 必须在 AdminPasswordProvider 内使用')
  return v
}

/** 顶部管理员入口:未进入时显示密码框;已进入显示状态 + 退出。 */
export function AdminBar() {
  const admin = useAdminPassword()
  const [pw, setPw] = useState('')
  const [err, setErr] = useState(false)
  if (admin.isAdmin) {
    return (
      <span className="flex items-center gap-1 text-xs text-green-400" data-testid="admin-on">
        🔓 管理员模式
        <button className="underline text-gray-400 hover:text-white ml-1" onClick={admin.exit}>退出</button>
      </span>
    )
  }
  const submit = async () => { const ok = await admin.verify(pw); setErr(!ok); if (ok) setPw('') }
  return (
    <span className="flex items-center gap-1">
      <input type="password" className="input" style={{ maxWidth: 130, minWidth: 90 }} placeholder="管理员密码"
        value={pw} data-testid="admin-bar-input"
        onChange={(e) => { setPw(e.target.value); setErr(false) }}
        onKeyDown={(e) => { if (e.key === 'Enter') submit() }} />
      <button className="btn btn-ghost" onClick={submit} data-testid="admin-bar-enter">进入</button>
      {err && <span className="text-xs text-red-400">密码错</span>}
    </span>
  )
}
