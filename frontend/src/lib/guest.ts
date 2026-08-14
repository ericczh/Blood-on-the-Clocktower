// 未登录访客标识:首次访问生成,存本机。用于按浏览器区分"我创建的对局"。
const GKEY = 'botc_guest'

export function guestId(): string {
  let g = localStorage.getItem(GKEY)
  if (!g) {
    g = 'g_' + Math.random().toString(36).slice(2, 12) + Date.now().toString(36)
    localStorage.setItem(GKEY, g)
  }
  return g
}
