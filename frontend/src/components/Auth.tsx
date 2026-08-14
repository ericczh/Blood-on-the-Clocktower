import { createContext, useContext, useState, useCallback, useEffect, type ReactNode } from 'react'
import { api, setAuthToken } from '../api/client'
import type { User } from '../lib/types'

interface AuthApi {
  user: User | null
  login: (username: string, password: string) => Promise<void>
  register: (data: { username: string; password: string; nickname?: string; inviteCode: string }) => Promise<void>
  logout: () => void
  updateMe: (data: { nickname?: string; avatar?: string }) => Promise<void>
}

const Ctx = createContext<AuthApi | null>(null)
const UKEY = 'botc_user'  // 本地缓存用户资料,刷新即时显示(token 已在 client.ts 管理)

const loadUser = (): User | null => {
  try { return JSON.parse(localStorage.getItem(UKEY) || 'null') } catch { return null }
}
const saveUser = (u: User | null) => {
  if (u) localStorage.setItem(UKEY, JSON.stringify(u))
  else localStorage.removeItem(UKEY)
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(loadUser)

  // 启动时若有 token,后台校验一次(token 失效则登出)
  useEffect(() => {
    if (localStorage.getItem('botc_token')) {
      api.getMe().then((u) => { setUser(u); saveUser(u) }).catch(() => {
        setAuthToken(null); setUser(null); saveUser(null)
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const login = useCallback(async (username: string, password: string) => {
    const { token, user } = await api.login(username, password)
    setAuthToken(token); setUser(user); saveUser(user)
  }, [])

  const register = useCallback(async (data: { username: string; password: string; nickname?: string; inviteCode: string }) => {
    const { token, user } = await api.register(data)
    setAuthToken(token); setUser(user); saveUser(user)
  }, [])

  const logout = useCallback(() => { setAuthToken(null); setUser(null); saveUser(null) }, [])

  const updateMe = useCallback(async (data: { nickname?: string; avatar?: string }) => {
    const u = await api.updateMe(data)
    setUser(u); saveUser(u)
  }, [])

  return <Ctx.Provider value={{ user, login, register, logout, updateMe }}>{children}</Ctx.Provider>
}

export function useAuth() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAuth 必须在 AuthProvider 内使用')
  return v
}
