import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useMutation } from '@tanstack/react-query'
import { api } from '../api/client'
import { ROUTES, imageUrl, fmtDate, dayStartEpoch, dayEndEpoch } from '../lib/constants'
import { CharToken, Loading, ErrorMsg } from '../components/ui'
import { useAuth } from '../components/Auth'
import { useAdminPassword } from '../components/AdminPassword'
import { DateField } from '../components/DateField'
import type { Character, Game } from '../lib/types'

// ───────────────────── 未登录:登录 / 注册 ─────────────────────
function AuthForms() {
  const auth = useAuth()
  const [tab, setTab] = useState<'login' | 'register'>('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [nickname, setNickname] = useState('')
  const [inviteCode, setInviteCode] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const hintQ = useQuery({ queryKey: ['inviteHint'], queryFn: () => api.inviteHint() })

  const submit = async () => {
    setErr(''); setBusy(true)
    try {
      if (tab === 'login') await auth.login(username.trim(), password)
      else await auth.register({ username: username.trim(), password, nickname: nickname.trim() || undefined, inviteCode: inviteCode.trim() })
    } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }

  return (
    <div className="max-w-sm mx-auto space-y-4">
      <h1 className="text-xl font-bold text-center">个人中心</h1>
      <div className="card p-5 space-y-3">
        <div className="flex gap-2 mb-1">
          <button className={`flex-1 py-2 rounded ${tab === 'login' ? 'btn btn-primary' : 'btn btn-ghost'}`} onClick={() => { setTab('login'); setErr('') }} data-testid="tab-login">登录</button>
          <button className={`flex-1 py-2 rounded ${tab === 'register' ? 'btn btn-primary' : 'btn btn-ghost'}`} onClick={() => { setTab('register'); setErr('') }} data-testid="tab-register">注册</button>
        </div>
        <input className="input" placeholder="用户名" value={username} autoCapitalize="none" data-testid="auth-username"
          onChange={(e) => setUsername(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') submit() }} />
        <input className="input" type="password" placeholder="密码" value={password} data-testid="auth-password"
          onChange={(e) => setPassword(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') submit() }} />
        {tab === 'register' && <>
          <input className="input" placeholder="昵称(选填,默认用用户名)" value={nickname} data-testid="auth-nickname" onChange={(e) => setNickname(e.target.value)} />
          <input className="input" placeholder="邀请码" value={inviteCode} data-testid="auth-invite"
            onChange={(e) => setInviteCode(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') submit() }} />
          {hintQ.data?.hint && <p className="text-xs text-indigo-300" data-testid="invite-hint">提示:{hintQ.data.hint}</p>}
        </>}
        {err && <p className="text-sm text-red-400" data-testid="auth-error">{err}</p>}
        <button className="btn btn-primary w-full" disabled={busy || !username || !password || (tab === 'register' && !inviteCode)} onClick={submit} data-testid="auth-submit">
          {busy ? '请稍候…' : (tab === 'login' ? '登录' : '注册')}
        </button>
        <p className="text-xs text-gray-500 text-center">
          {tab === 'login' ? '还没有账号?点上方「注册」(需邀请码)。' : '注册需要邀请码,找管理员获取。'}
        </p>
      </div>
    </div>
  )
}

// ───────────────────── 已登录:个人资料 + 记录 ─────────────────────
function Dashboard() {
  const auth = useAuth()
  const admin = useAdminPassword()
  const me = auth.user!
  const [nickname, setNickname] = useState(me.nickname)
  const [avatarUrl, setAvatarUrl] = useState(me.avatar?.startsWith('http') ? me.avatar : '')
  const [uploading, setUploading] = useState(false)
  const [sec, setSec] = useState('')
  const [newPw, setNewPw] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [page, setPage] = useState(1)

  // 我参与的对局(后端已按"勾过这是我"过滤)
  const gamesQ = useQuery({ queryKey: ['myParticipated'], queryFn: () => api.participatedGames() })
  const charsQ = useQuery({ queryKey: ['characters'], queryFn: () => api.listCharacters() })

  const charMap = useMemo(() => {
    const m = new Map<string, Character>()
    for (const c of charsQ.data ?? []) m.set(c.id, c)
    return m
  }, [charsQ.data])

  const myGames = useMemo(() => gamesQ.data ?? [], [gamesQ.data])

  // 我的对局:日期筛选 + 客户端分页(统计仍用全量 myGames)
  const filteredGames = useMemo(() => {
    let arr = myGames
    if (from) { const f = dayStartEpoch(from); arr = arr.filter((g) => g.createdAt >= f) }
    if (to) { const t = dayEndEpoch(to); arr = arr.filter((g) => g.createdAt <= t) }
    return arr
  }, [myGames, from, to])
  const PAGE = 10
  const pages = Math.max(1, Math.ceil(filteredGames.length / PAGE))
  const pageGames = filteredGames.slice((page - 1) * PAGE, page * PAGE)

  // 我的常用角色:只统计我认领座位上的角色
  const roleStats = useMemo(() => {
    const uid = String(me.id)
    const cnt = new Map<string, number>()
    for (const g of myGames) {
      for (const s of g.seats) {
        if (String(s.userId ?? '') === uid && s.characterId) cnt.set(s.characterId, (cnt.get(s.characterId) ?? 0) + 1)
      }
    }
    return [...cnt.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12)
  }, [myGames, me.id])

  // 胜率:按我认领座位的角色阵营(镇民/外来=善良,爪牙/恶魔=邪恶)与 winner 比对;旅行者/传奇阵营不定,排除
  const winStats = useMemo(() => {
    const uid = String(me.id)
    const good = { w: 0, n: 0 }, evil = { w: 0, n: 0 }
    for (const g of myGames) {
      if (g.status !== 'finished' || !g.winner) continue
      const seat = g.seats.find((s) => String(s.userId ?? '') === uid)
      const c = seat?.characterId ? charMap.get(seat.characterId) : undefined
      if (!c) continue
      const align = (c.type === 'townsfolk' || c.type === 'outsider') ? 'good'
        : (c.type === 'minion' || c.type === 'demon') ? 'evil' : null
      if (!align) continue
      const b = align === 'good' ? good : evil
      b.n++
      if (g.winner === align) b.w++
    }
    return { good, evil, totalN: good.n + evil.n, totalW: good.w + evil.w }
  }, [myGames, charMap, me.id])
  const pct = (w: number, n: number) => (n ? Math.round((w / n) * 100) : 0)

  // 我玩过的板子(按出现次数)
  const scriptStats = useMemo(() => {
    const cnt = new Map<string, number>()
    for (const g of myGames) { const n = g.scriptName || '(未命名)'; cnt.set(n, (cnt.get(n) ?? 0) + 1) }
    return [...cnt.entries()].sort((a, b) => b[1] - a[1])
  }, [myGames])

  const saveProfile = useMutation({
    mutationFn: () => auth.updateMe({ nickname: nickname.trim(), avatar: avatarUrl.trim() || me.avatar }),
    onSuccess: () => alert('已保存'),
    onError: (e) => alert((e as Error).message),
  })
  const onUpload = async (file: File) => {
    setUploading(true)
    try { const { filename } = await api.uploadFile(file); await auth.updateMe({ avatar: filename }); setAvatarUrl('') }
    catch (e) { alert((e as Error).message) } finally { setUploading(false) }
  }

  const changePw = useMutation({
    mutationFn: () => api.changeAdminPassword(sec, newPw),
    onSuccess: () => { admin.exit(); setSec(''); setNewPw(''); alert('管理员密码已修改。下次操作请用新密码。') },
    onError: (e) => alert((e as Error).message),
  })

  if (gamesQ.isLoading || charsQ.isLoading) return <Loading />
  if (gamesQ.error) return <ErrorMsg error={gamesQ.error} />

  const winText = (g: Game) => g.status === 'active' ? '进行中' : (g.winner === 'good' ? '善良胜' : '邪恶胜')

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="flex items-center gap-2">
        <h1 className="text-xl font-bold flex-1">个人中心</h1>
        <span className="text-sm text-gray-400">@{me.username}</span>
        <button className="btn btn-ghost text-sm" onClick={auth.logout} data-testid="logout">退出登录</button>
      </div>

      {/* 个人信息 */}
      <div className="card p-4">
        <h2 className="font-bold mb-3">个人信息</h2>
        <div className="flex items-center gap-4">
          {me.avatar
            ? <img src={imageUrl(me.avatar)} alt="" className="char-token" />
            : <div className="char-token flex items-center justify-center text-2xl text-gray-600">{(me.nickname || me.username)[0]}</div>}
          <div className="flex-1 space-y-2">
            <input className="input" placeholder="昵称" value={nickname} onChange={(e) => setNickname(e.target.value)} data-testid="me-nickname" />
            <div className="flex items-center gap-2">
              <input className="input flex-1" placeholder="头像 URL" value={avatarUrl} onChange={(e) => setAvatarUrl(e.target.value)} />
              <label className="btn btn-ghost cursor-pointer text-sm whitespace-nowrap">
                🖼️ 上传<input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && onUpload(e.target.files[0])} />
              </label>
            </div>
            {uploading && <span className="text-xs text-gray-400">上传中…</span>}
          </div>
        </div>
        <button className="btn btn-primary mt-3" disabled={saveProfile.isPending} onClick={() => saveProfile.mutate()}>保存</button>
      </div>

      {/* 胜率统计 */}
      <div className="card p-4">
        <h2 className="font-bold mb-1">胜率统计</h2>
        <p className="text-xs text-gray-500 mb-3">只统计已判定胜负、且你勾过「这是我」的对局(旅行者/传奇阵营不定,不计入)。</p>
        {winStats.totalN === 0 ? (
          <p className="text-sm text-gray-500" data-testid="winrate-empty">还没有已结束的对局 —— 标记自己的座位、判定胜负后即可统计。</p>
        ) : (
          <>
            <div className="flex items-end gap-2 mb-2">
              <span className="text-3xl font-bold text-amber-400" data-testid="winrate-total">{pct(winStats.totalW, winStats.totalN)}%</span>
              <span className="text-sm text-gray-400 mb-1">总胜率 · {winStats.totalW} 胜 / {winStats.totalN} 场</span>
            </div>
            <div className="h-2 rounded-full bg-[#2a2a3e] overflow-hidden mb-3">
              <div className="h-full bg-amber-400" style={{ width: `${pct(winStats.totalW, winStats.totalN)}%` }} />
            </div>
            <div className="grid grid-cols-2 gap-2 text-sm">
              <div className="flex items-center justify-between p-2 rounded" style={{ background: 'rgba(74,158,255,0.12)' }}>
                <span style={{ color: '#60a5fa' }}>善良阵营</span>
                <span className="text-gray-300">{winStats.good.w}/{winStats.good.n} · <b style={{ color: '#60a5fa' }}>{pct(winStats.good.w, winStats.good.n)}%</b></span>
              </div>
              <div className="flex items-center justify-between p-2 rounded" style={{ background: 'rgba(239,68,68,0.12)' }}>
                <span style={{ color: '#f87171' }}>邪恶阵营</span>
                <span className="text-gray-300">{winStats.evil.w}/{winStats.evil.n} · <b style={{ color: '#f87171' }}>{pct(winStats.evil.w, winStats.evil.n)}%</b></span>
              </div>
            </div>
          </>
        )}
      </div>

      {/* 我的常用角色 */}
      <div className="card p-4">
        <h2 className="font-bold mb-1">我的常用角色</h2>
        <p className="text-xs text-gray-500 mb-3">统计你在对局里勾选「这是我」的座位所用的角色。</p>
        {roleStats.length === 0 ? <p className="text-sm text-gray-500">还没有标记过自己的座位 —— 在对局里点你的座位、勾「这是我」即可。</p> : (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {roleStats.map(([cid, n]) => {
              const c = charMap.get(cid)
              return (
                <div key={cid} className="flex items-center gap-2">
                  {c ? <CharToken char={c} sm /> : <span className="char-token-sm" />}
                  <div className="min-w-0">
                    <div className={`text-sm truncate ${c ? `type-${c.type}` : ''}`}>{c?.name ?? cid}</div>
                    <div className="text-xs text-gray-500">{n} 次</div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* 我玩过的板子 */}
      <div className="card p-4">
        <h2 className="font-bold mb-3">我玩过的板子 <span className="text-xs text-gray-500">({scriptStats.length})</span></h2>
        {scriptStats.length === 0 ? <p className="text-sm text-gray-500">暂无</p> : (
          <div className="flex flex-wrap gap-2">
            {scriptStats.map(([name, n]) => (
              <span key={name} className="text-sm px-2 py-1 rounded bg-[#2a2a3e]">{name} <span className="text-xs text-gray-500">×{n}</span></span>
            ))}
          </div>
        )}
      </div>

      {/* 我的对局 */}
      <div className="card p-4">
        <div className="flex items-center gap-2 mb-3 flex-wrap">
          <h2 className="font-bold flex-1">我的对局 <span className="text-xs text-gray-500">({filteredGames.length})</span></h2>
          <DateField value={from} onChange={(v) => { setFrom(v); setPage(1) }} placeholder="开始日期" max={to || undefined} testId="me-date-from" />
          <span className="text-gray-600 text-xs">至</span>
          <DateField value={to} onChange={(v) => { setTo(v); setPage(1) }} placeholder="结束日期" min={from || undefined} testId="me-date-to" />
          {(from || to) && <button className="text-xs text-gray-400 underline" onClick={() => { setFrom(''); setTo(''); setPage(1) }}>清除</button>}
        </div>
        {filteredGames.length === 0 ? <p className="text-sm text-gray-500">{myGames.length === 0 ? '暂无 —— 在对局里勾「这是我」后会出现在这里。' : '该日期范围内没有对局。'}</p> : (
          <>
            <div className="space-y-2">
              {pageGames.map((g) => {
                const mySeat = g.seats.find((s) => String(s.userId ?? '') === String(me.id))
                const myChar = mySeat?.characterId ? charMap.get(mySeat.characterId) : undefined
                return (
                  <Link key={g.id} to={ROUTES.game(g.id)} className="flex justify-between items-center gap-2 p-2 rounded hover:bg-[#2a2a3e]">
                    <span className="text-sm min-w-0">
                      <span className="truncate">{g.scriptName}</span>
                      {myChar && <span className="text-xs text-gray-500"> · 我:<span className={`type-${myChar.type}`}>{myChar.name}</span></span>}
                      <span className="block text-xs text-gray-600">{fmtDate(g.createdAt)}</span>
                    </span>
                    <span className="text-xs text-gray-500 whitespace-nowrap">{g.seats.length}人 · {winText(g)}</span>
                  </Link>
                )
              })}
            </div>
            {pages > 1 && (
              <div className="flex items-center justify-center gap-3 mt-3">
                <button className="btn btn-ghost text-sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>上一页</button>
                <span className="text-xs text-gray-400">第 {page} / {pages} 页</span>
                <button className="btn btn-ghost text-sm" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>下一页</button>
              </div>
            )}
          </>
        )}
      </div>

      {/* 管理员区:改密 + 邀请码 */}
      <div className="card p-4">
        <h2 className="font-bold mb-1">管理员设置</h2>
        <p className="text-xs text-gray-500 mb-3">管理员密码用于角色/板子的锁定与排序;邀请码用于控制谁能注册。</p>
        <div className="space-y-2">
          <input className="input" type="password" placeholder="二级密码" value={sec} onChange={(e) => setSec(e.target.value)} />
          <input className="input" type="password" placeholder="新的管理员密码" value={newPw} onChange={(e) => setNewPw(e.target.value)} />
          <button className="btn btn-primary" disabled={!sec || !newPw || changePw.isPending} onClick={() => changePw.mutate()}>修改管理员密码</button>
        </div>
        <InviteCodeManager />
      </div>
    </div>
  )
}

// 邀请码 + 提示语管理:需先进入管理员模式
function InviteCodeManager() {
  const admin = useAdminPassword()
  const [code, setCode] = useState('')
  const [hint, setHint] = useState('')
  const [loaded, setLoaded] = useState(false)
  const fetchCfg = useMutation({
    mutationFn: () => api.manageInviteCode(admin.password || ''),
    onSuccess: (r) => { setCode(r.code); setHint(r.hint); setLoaded(true) },
    onError: (e) => alert((e as Error).message),
  })
  const saveCfg = useMutation({
    mutationFn: () => api.manageInviteCode(admin.password || '', code.trim(), hint),
    onSuccess: (r) => { setCode(r.code); setHint(r.hint); alert('邀请码与提示已更新') },
    onError: (e) => alert((e as Error).message),
  })
  if (!admin.isAdmin) return (
    <p className="text-xs text-gray-500 mt-4">进入管理员模式(在角色库/板子页顶部输入管理员密码)后,可在此查看 / 修改注册邀请码与提示语。</p>
  )
  return (
    <div className="mt-4 pt-3 border-t border-[#2a2a3e] space-y-2">
      <label className="text-sm font-medium">注册邀请码 & 提示语</label>
      {loaded ? (
        <>
          <div>
            <span className="text-xs text-gray-500">邀请码(私密,发给朋友)</span>
            <input className="input mt-1" value={code} onChange={(e) => setCode(e.target.value)} data-testid="cfg-code" />
          </div>
          <div>
            <span className="text-xs text-gray-500">提示语(注册页公开显示,如「血染谁最蓝?」)</span>
            <input className="input mt-1" value={hint} onChange={(e) => setHint(e.target.value)} data-testid="cfg-hint" />
          </div>
          <button className="btn btn-primary text-sm" disabled={saveCfg.isPending || !code.trim()} onClick={() => saveCfg.mutate()}>保存</button>
        </>
      ) : (
        <button className="btn btn-ghost text-sm" onClick={() => fetchCfg.mutate()}>查看 / 修改邀请码与提示</button>
      )}
    </div>
  )
}

export default function Me() {
  const auth = useAuth()
  return auth.user ? <Dashboard /> : <AuthForms />
}
