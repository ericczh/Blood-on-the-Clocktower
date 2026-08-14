import { useEffect, useMemo, useState } from 'react'
import type { CSSProperties } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { api } from '../api/client'
import { ROUTES } from '../lib/constants'
import { useAuth } from '../components/Auth'
import { useConfirm } from '../components/Confirm'
import { Loading, ErrorMsg } from '../components/ui'
import { generateSetup, type SetupResult } from '../lib/setup'
import { Token } from './Token'
import { Player, type PendingAction } from './Player'
import { Modal, RoleModal, ReminderModal } from './Modals'
import { NightPanel, NightReference, RolesReference, VoteHistoryModal, GameStateModal, nightSteps } from './Reference'
import { ScriptModal } from './ScriptModal'
import { VotePanel, Timer, majorityOf, canChangeVote } from './VotePanel'
import { availableReminders, usePrefs, useGrimoire } from './useGrimoire'
import type { Nomination, Reminder, Seat } from '../lib/types'
import './grimoire.css'

type ModalKind =
  | { kind: 'role'; seatId: number }
  | { kind: 'bluff'; index: number }
  | { kind: 'fabled' }
  | { kind: 'reminder'; seatId: number }
  | { kind: 'script' }
  | { kind: 'roles' }
  | { kind: 'nightRef' }
  | { kind: 'voteHistory' }
  | { kind: 'state' }
  | { kind: 'notes' }
  | null

/** 短促提示音(没有音频素材,用 WebAudio 直接合成)。 */
function chime(muted: boolean, freq = 660) {
  if (muted) return
  try {
    const ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.frequency.value = freq
    osc.type = 'sine'
    gain.gain.setValueAtTime(0.18, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5)
    osc.connect(gain).connect(ctx.destination)
    osc.start()
    osc.stop(ctx.currentTime + 0.5)
  } catch { /* 浏览器不给放就算了 */ }
}

export default function Grimoire({ gid }: { gid: string }) {
  const nav = useNavigate()
  const qc = useQueryClient()
  const auth = useAuth()
  const confirmDialog = useConfirm()
  const { prefs, set: setPref } = usePrefs()
  const g = useGrimoire(gid)

  const [modal, setModal] = useState<ModalKind>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [pending, setPending] = useState<PendingAction>(null)
  const [setupInfo, setSetupInfo] = useState<SetupResult | null>(null)
  const [timerOn, setTimerOn] = useState(false)
  const [dayIdx, setDayIdx] = useState(0)
  const [dayNotes, setDayNotes] = useState('')

  const { game, gr, charMap, grouped, scriptChars, script, meta } = g

  useEffect(() => {
    if (game && game.days[dayIdx]) setDayNotes(game.days[dayIdx].notes ?? '')
  }, [game, dayIdx])

  // 快捷键:与官方一致的几个高频操作
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Esc 任何时候都能关掉弹窗(弹窗里的搜索框是自动聚焦的,不能被输入框判断挡掉)
      if (e.key === 'Escape') { setModal(null); setMenuOpen(false); setPending(null); return }
      const el = e.target as HTMLElement
      if (el && /^(INPUT|TEXTAREA)$/.test(el.tagName)) return
      if (e.key === 's' || e.key === 'S') toggleNight()
      if (e.key === 'h' || e.key === 'H') setPref('publicView', !prefs.publicView)
      if (e.key === 'a' || e.key === 'A') g.addSeat()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const seats: Seat[] = game?.seats ?? []
  const n = seats.length

  /** 夜晚顺序:侧栏和 token 上的序号共用一份计算结果。 */
  const firstSteps = useMemo(
    () => nightSteps(script, charMap, seats, 'firstNight', gr.fabled, prefs.showOffScript),
    [script, charMap, seats, gr.fabled, prefs.showOffScript],
  )
  const otherSteps = useMemo(
    () => nightSteps(script, charMap, seats, 'otherNights', gr.fabled, prefs.showOffScript),
    [script, charMap, seats, gr.fabled, prefs.showOffScript],
  )
  // 角色 id → 序号(给 token 上的小圆牌用;侧栏关掉时不显示)
  const noMaps = useMemo(() => {
    const f = new Map<string, number>()
    const o = new Map<string, number>()
    firstSteps.forEach((s) => f.set(s.id, s.no))
    otherSteps.forEach((s) => o.set(s.id, s.no))
    return { first: f, other: o }
  }, [firstSteps, otherSteps])

  const reminders = useMemo(
    () => availableReminders(seats, charMap, scriptChars, gr.fabled),
    [seats, charMap, scriptChars, gr.fabled],
  )

  /** 恶魔伪装候选:板子里的角色 + 不在场的角色都能选(官方允许拿不在场角色当伪装)。 */
  const bluffPool = useMemo(
    () => scriptChars.filter((c) => c.type === 'townsfolk' || c.type === 'outsider'),
    [scriptChars],
  )
  const allChars = useMemo(() => [...charMap.values()], [charMap])
  const fabledPool = useMemo(() => allChars.filter((c) => c.type === 'fabled' || c.type === 'fabled2'), [allChars])

  if (g.isLoading) return <Loading />
  if (g.error) return <ErrorMsg error={g.error} />
  if (!game) return <ErrorMsg error="对局不存在" />

  const isMine = (s: Seat) => auth.user != null && String(s.userId ?? '') === String(auth.user.id)
  const charOf = (s: Seat) => (s.characterId ? charMap.get(s.characterId) : undefined)
  const nameOf = (id: number) => {
    const s = seats.find((x) => x.id === id)
    return s ? s.playerName || charOf(s)?.name || `${id}号` : `${id}号`
  }

  const toggleNight = () => {
    chime(prefs.muted, gr.isNight ? 880 : 440)
    g.patch({ isNight: !gr.isNight })
  }

  // ── 多步操作:移动 / 交换 / 提名 ─────────────────────────
  const applyPending = (targetId: number) => {
    if (!pending) return
    const from = seats.findIndex((s) => s.id === pending.from)
    const to = seats.findIndex((s) => s.id === targetId)
    if (from < 0 || to < 0) { setPending(null); return }

    if (pending.kind === 'nominate') {
      chime(prefs.muted, 520)
      g.patch({ nomination: { nominator: pending.from, nominee: targetId, votes: [], lockedVote: 0, isVoteInProgress: false } })
    } else if (pending.kind === 'swap') {
      const next = [...seats]
      ;[next[from], next[to]] = [next[to], next[from]]
      g.replaceSeats(next)
    } else if (pending.kind === 'move') {
      const next = [...seats]
      const [moved] = next.splice(from, 1)
      next.splice(to, 0, moved)
      g.replaceSeats(next)
    }
    setPending(null)
  }

  const setSeatRole = (seatId: number, characterId: string) => {
    g.updateSeat(seatId, { characterId })
    setModal(null)
  }

  const addReminder = (seatId: number, r: Reminder) => {
    const seat = seats.find((s) => s.id === seatId)
    if (!seat) return
    g.updateSeat(seatId, { reminders: [...(seat.reminders ?? []), r] })
    setModal(null)
  }

  const removeReminder = (seatId: number, index: number) => {
    const seat = seats.find((s) => s.id === seatId)
    if (!seat) return
    g.updateSeat(seatId, { reminders: (seat.reminders ?? []).filter((_, i) => i !== index) })
  }

  /** 点圆桌上的玩家:提名进行中就是加/减票,否则走 pending 动作。 */
  const onPlayerToken = (seat: Seat) => {
    if (gr.nomination && !pending) {
      if (!canChangeVote(seats, gr.nomination, seat.id)) return
      const votes = gr.nomination.votes.includes(seat.id)
        ? gr.nomination.votes.filter((v) => v !== seat.id)
        : [...gr.nomination.votes, seat.id]
      g.patch({ nomination: { ...gr.nomination, votes } })
      return
    }
    setModal({ kind: 'role', seatId: seat.id })
  }

  const finishVote = (accepted: boolean) => {
    if (!gr.nomination) return
    const nom = gr.nomination
    const nomineeSeat = seats.find((s) => s.id === nom.nominee)
    const isTraveller = nomineeSeat?.characterId ? charMap.get(nomineeSeat.characterId)?.type === 'traveller' : false
    g.patch({
      nomination: null,
      voteHistory: [...gr.voteHistory, {
        timestamp: Date.now(),
        nominator: nameOf(nom.nominator),
        nominee: nameOf(nom.nominee),
        type: isTraveller ? '放逐' : '处决',
        votes: nom.votes.map(nameOf),
        majority: majorityOf(seats),
        accepted,
      }],
      markedPlayer: accepted ? nom.nominee : gr.markedPlayer,
    })
  }

  const onGenerate = () => {
    const res = generateSetup(seats.map((s) => s.id), grouped)
    setSetupInfo(res)
    g.assign(res.mapping)
    // 配版提示是一次性的,压着底部的伪装/传奇托盘,几秒后自己退场
    window.setTimeout(() => setSetupInfo(null), 8000)
  }

  const randomizeSeats = async () => {
    if (!(await confirmDialog('你确定要随机打乱座位吗？'))) return
    const next = [...seats]
    for (let i = next.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[next[i], next[j]] = [next[j], next[i]]
    }
    g.replaceSeats(next)
  }

  const resetRoles = async () => {
    if (!(await confirmDialog('清空所有座位的角色与备忘标记？玩家名字保留。'))) return
    g.replaceSeats(seats.map((s) => ({ ...s, characterId: '', reminders: [] })))
    g.patch({ bluffs: ['', '', ''], markedPlayer: -1, nomination: null })
  }

  const switchScript = async (scriptId: string) => {
    await api.setGameScript(gid, scriptId)
    qc.invalidateQueries({ queryKey: ['game', gid] })
    qc.invalidateQueries({ queryKey: ['scripts'] })
    setModal(null)
  }

  // ── 圆桌几何 ───────────────────────────────────────────
  const seatSize = Math.max(8, Math.min(16, 108 / Math.max(n, 5)))  // 百分比
  const radius = 40

  const stageClass = [
    'gr-stage',
    gr.isNight ? '' : 'day',
    prefs.background ? 'custom-bg' : '',
    prefs.animations ? '' : 'no-anim',
    prefs.publicView ? 'public' : '',
  ].filter(Boolean).join(' ')

  const stageStyle = {
    ...(prefs.background ? { '--gr-bg': `url(${prefs.background})` } : {}),
  } as CSSProperties

  const dist = game.distribution

  return (
    <div className={stageClass} style={stageStyle}>
      <div className="gr-clouds" />

      {/* ── 顶栏 ── */}
      <div className="gr-topbar">
        <button className="gr-btn" data-testid="gr-back" onClick={() => nav(ROUTES.home)}>← 返回</button>
        <span className="gr-title" data-testid="gr-title">{game.scriptName}</span>
        <button className="gr-btn" onClick={toggleNight}>{gr.isNight ? '☀ 进入白天' : '🌙 进入夜晚'}</button>
        {game.status !== 'active' && (
          <span className="gr-btn" style={{ cursor: 'default' }}>
            {game.winner === 'good' ? '善良胜利' : '邪恶胜利'}
          </span>
        )}
        {pending && (
          <span className="gr-btn" style={{ background: '#7c2d12' }} onClick={() => setPending(null)}>
            {pending.kind === 'move' ? '选择要移动到的位置' : pending.kind === 'swap' ? '选择要交换的玩家' : '选择被提名者'} · 点此取消
          </span>
        )}
        <span style={{ flex: 1 }} />
        <button className="gr-btn" data-testid="gr-menu-btn" onClick={() => setMenuOpen((v) => !v)}>☰ 菜单</button>
      </div>

      {/* ── 夜晚顺序侧栏 ── */}
      {prefs.showNightOrder && (
        <>
          <NightPanel side="left" title="首个夜晚" steps={firstSteps} open onToggle={() => setPref('showNightOrder', false)} />
          <NightPanel side="right" title="其他夜晚" steps={otherSteps} open onToggle={() => setPref('showNightOrder', false)} />
        </>
      )}

      {/* ── 圆桌 ── */}
      <div className="gr-circle" style={{ '--gr-zoom': prefs.zoom } as CSSProperties}>
        <div className="gr-center">
          <div className="gr-clock" />
          <div className="gr-dist">
            <span data-testid="seat-count">{n}</span> 人局
            {dist && <><br />镇民 {dist[0]} · 外来者 {dist[1]} · 爪牙 {dist[2]} · 恶魔 {dist[3]}</>}
          </div>
        </div>

        {seats.map((seat, i) => {
          const angle = -Math.PI / 2 + (i * 2 * Math.PI) / n
          const x = 50 + radius * Math.cos(angle)
          const y = 50 + radius * Math.sin(angle)
          const char = charOf(seat)
          const style: CSSProperties = { left: `${x}%`, top: `${y}%`, width: `${seatSize}%` }
          return (
            <Player
              key={seat.id}
              seat={seat}
              char={char}
              style={style}
              rightHalf={x > 50}
              isMine={isMine(seat)}
              pending={pending}
              nomination={gr.nomination}
              marked={gr.markedPlayer === seat.id}
              firstNightNo={prefs.showNightOrder && char ? (noMaps.first.get(char.id) ?? 0) : 0}
              otherNightNo={prefs.showNightOrder && char ? (noMaps.other.get(char.id) ?? 0) : 0}
              canClaim={auth.user != null}
              onToggleAlive={() => g.updateSeat(seat.id, { alive: !seat.alive, hasVote: !seat.alive ? true : seat.hasVote })}
              onToggleVote={() => g.updateSeat(seat.id, { hasVote: !seat.hasVote })}
              onPickRole={() => onPlayerToken(seat)}
              onOpenReminders={() => setModal({ kind: 'reminder', seatId: seat.id })}
              onRemoveReminder={(idx) => removeReminder(seat.id, idx)}
              onRename={(name) => g.updateSeat(seat.id, { playerName: name })}
              onPronouns={(v) => g.updateSeat(seat.id, { pronouns: v })}
              onStartAction={(kind) => setPending({ kind, from: seat.id })}
              onTargetAction={() => applyPending(seat.id)}
              onCancelAction={() => setPending(null)}
              onRemoveSeat={() => g.removeSeat()}
              onClearSeat={() => g.updateSeat(seat.id, { playerName: '', characterId: '', reminders: [], alive: true, hasVote: true })}
              onToggleMarked={() => g.patch({ markedPlayer: gr.markedPlayer === seat.id ? -1 : seat.id })}
              onClaim={(claim) => g.claimSeat(seat.id, claim)}
            />
          )
        })}
      </div>

      {/* ── 恶魔的伪装 ── */}
      <div className="gr-tray bluffs">
        <h4>恶魔的伪装</h4>
        <div className="gr-row">
          {gr.bluffs.map((id, i) => (
            <div key={i} className="gr-slot">
              <div className="gr-player">
                <Token char={charMap.get(id)} title="点击设置伪装角色" onClick={() => setModal({ kind: 'bluff', index: i })} />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ── 传奇 / 奇遇角色 ── */}
      <div className="gr-tray fabled">
        <h4>传奇/奇遇角色</h4>
        <div className="gr-row">
          {gr.fabled.map((id) => (
            <div key={id} className="gr-slot">
              <div className="gr-player">
                <Token char={charMap.get(id)} title="点击移除" onClick={() => g.patch({ fabled: gr.fabled.filter((f) => f !== id) })} />
              </div>
            </div>
          ))}
          <button className="gr-btn" onClick={() => setModal({ kind: 'fabled' })}>+ 添加</button>
        </div>
      </div>

      {/* ── 投票 / 倒计时 ── */}
      {gr.nomination && (
        <VotePanel
          seats={seats}
          nomination={gr.nomination}
          charMap={charMap}
          votingSpeed={gr.votingSpeed}
          onPatch={(nom: Nomination) => g.patch({ nomination: nom })}
          onFinish={finishVote}
          onCancel={() => g.patch({ nomination: null })}
        />
      )}
      {timerOn && <Timer seconds={gr.timerSeconds || 60} onClose={() => setTimerOn(false)} />}

      {/* ── 主菜单 ── */}
      {menuOpen && (
        <div className="gr-drawer" onMouseLeave={() => undefined}>
          <h4>游戏</h4>
          <li onClick={toggleNight}>{gr.isNight ? '☀ 进入白天' : '🌙 进入夜晚'}</li>
          <li onClick={() => { setModal({ kind: 'roles' }); setMenuOpen(false) }}>角色能力表</li>
          <li onClick={() => { setModal({ kind: 'nightRef' }); setMenuOpen(false) }}>夜晚顺序表</li>
          <li onClick={() => setPref('showNightOrder', !prefs.showNightOrder)}>
            {prefs.showNightOrder ? '✓ ' : ''}圆桌两侧显示夜晚顺序
          </li>
          <li onClick={() => { setModal({ kind: 'voteHistory' }); setMenuOpen(false) }}>投票记录（{gr.voteHistory.length}）</li>
          <li onClick={() => setPref('publicView', !prefs.publicView)}>{prefs.publicView ? '显示角色' : '隐藏角色'}</li>
          <li onClick={() => { setTimerOn(true); setMenuOpen(false) }}>倒计时</li>
          <li data-testid="open-notes" onClick={() => { setModal({ kind: 'notes' }); setMenuOpen(false) }}>逐日记录（{game.days.length} 轮）</li>
          <li onClick={() => { setModal({ kind: 'state' }); setMenuOpen(false) }}>当前游戏状态</li>

          <h4>玩家</h4>
          <li data-testid="seat-plus" onClick={() => g.addSeat()}>添加座位</li>
          <li className={n <= 1 ? 'disabled' : ''} data-testid="seat-minus" onClick={() => n > 1 && g.removeSeat()}>移除座位</li>
          <li onClick={randomizeSeats}>随机座位</li>

          <h4>角色</h4>
          <li onClick={() => { setModal({ kind: 'script' }); setMenuOpen(false) }}>选择剧本</li>
          <li className={game.setupLocked ? 'disabled' : ''}
              onClick={() => { if (!game.setupLocked) { onGenerate(); setMenuOpen(false) } }}>
            🎲 分配角色（一键配版）
          </li>
          <li onClick={() => g.setLock(!game.setupLocked)}>
            {game.setupLocked ? '🔓 解锁配版' : '🔒 锁定配版'}
          </li>
          <li onClick={() => { setModal({ kind: 'fabled' }); setMenuOpen(false) }}>传奇/奇遇角色</li>
          <li onClick={resetRoles}>重置角色</li>

          <h4>设置</h4>
          <li>
            缩放
            <input type="range" min={0.6} max={1.6} step={0.05} value={prefs.zoom}
              onChange={(e) => setPref('zoom', Number(e.target.value))} />
            <span style={{ width: 34, textAlign: 'right' }}>{prefs.zoom.toFixed(2)}</span>
          </li>
          <li>
            每票秒数
            <input type="range" min={1} max={8} step={1} value={Math.round(gr.votingSpeed / 1000)}
              onChange={(e) => g.patch({ votingSpeed: Number(e.target.value) * 1000 })} />
            <span style={{ width: 34, textAlign: 'right' }}>{Math.round(gr.votingSpeed / 1000)}s</span>
          </li>
          <li>
            每人时间
            <input type="range" min={0} max={300} step={15} value={gr.timerSeconds}
              onChange={(e) => g.patch({ timerSeconds: Number(e.target.value) })} />
            <span style={{ width: 44, textAlign: 'right' }}>{gr.timerSeconds}s</span>
          </li>
          <li onClick={() => setPref('showOffScript', !prefs.showOffScript)}>
            {prefs.showOffScript ? '✓ ' : ''}显示不在场角色
          </li>
          <li onClick={() => setPref('animations', !prefs.animations)}>
            {prefs.animations ? '' : '✓ '}关闭动画
          </li>
          <li onClick={() => setPref('muted', !prefs.muted)}>{prefs.muted ? '✓ ' : ''}静音</li>
          <li onClick={() => {
            const url = window.prompt('输入自定义背景图片 URL（留空恢复默认）', prefs.background)
            if (url !== null) setPref('background', url.trim())
          }}>设置背景</li>

          <h4>对局</h4>
          {game.status === 'active' ? (
            <>
              <li data-testid="win-good" onClick={async () => { if (await confirmDialog('确认善良阵营胜利？', { danger: false, okText: '善良胜利' })) g.finish('good') }}>善良胜利</li>
              <li data-testid="win-evil" onClick={async () => { if (await confirmDialog('确认邪恶阵营胜利？', { okText: '邪恶胜利' })) g.finish('evil') }}>邪恶胜利</li>
            </>
          ) : (
            <li style={{ opacity: 0.6 }}>已结束 · {game.winner === 'good' ? '善良胜' : '邪恶胜'}</li>
          )}
          <li onClick={async () => { if (await confirmDialog('删除该对局？')) { await api.deleteGame(gid); nav(ROUTES.home) } }}>删除对局</li>
        </div>
      )}

      {/* 配版结果提示 */}
      {setupInfo && (
        <div style={{ position: 'absolute', left: '50%', top: 44, transform: 'translateX(-50%)', zIndex: 15, fontSize: 12, maxWidth: '86vw', textAlign: 'center', background: 'rgba(0,0,0,.78)', padding: '5px 12px', borderRadius: 10, fontFamily: 'system-ui, sans-serif', cursor: 'pointer' }}
             title="点击关闭" onClick={() => setSetupInfo(null)}>
          本次配版 — 镇民 {setupInfo.counts[0]} · 外来者 {setupInfo.counts[1]} · 爪牙 {setupInfo.counts[2]} · 恶魔 {setupInfo.counts[3]}
          {setupInfo.notes.length > 0 && <span style={{ color: '#fbbf24' }}>（{setupInfo.notes.join('，')}）</span>}
          {setupInfo.short.some((x) => x > 0) && (
            <span style={{ color: '#f87171' }}>
              {' '}⚠ 板子角色不足（{['镇民', '外来者', '爪牙', '恶魔'].map((l, i) => setupInfo.short[i] > 0 ? `${l}缺${setupInfo.short[i]}` : '').filter(Boolean).join('、')}）
            </span>
          )}
        </div>
      )}

      {/* ── 弹窗 ── */}
      {modal?.kind === 'role' && (
        <RoleModal
          title={`座位 ${modal.seatId} · 选择角色`}
          pool={scriptChars}
          value={seats.find((s) => s.id === modal.seatId)?.characterId}
          onPick={(id) => setSeatRole(modal.seatId, id)}
          onClose={() => setModal(null)}
        />
      )}
      {modal?.kind === 'bluff' && (
        <RoleModal
          title="恶魔的伪装"
          pool={bluffPool}
          value={gr.bluffs[modal.index]}
          onPick={(id) => {
            const next = [...gr.bluffs]
            next[modal.index] = id
            g.patch({ bluffs: next })
            setModal(null)
          }}
          onClose={() => setModal(null)}
        />
      )}
      {modal?.kind === 'fabled' && (
        <RoleModal
          title="传奇 / 奇遇角色"
          pool={fabledPool}
          onPick={(id) => {
            if (id) g.patch({ fabled: [...new Set([...gr.fabled, id])] })
            setModal(null)
          }}
          onClose={() => setModal(null)}
          extra={gr.fabled.length > 0 ? (
            <p style={{ fontSize: 13, color: '#999', marginBottom: 6 }}>
              已在场：{gr.fabled.map((id) => charMap.get(id)?.name ?? id).join('、')}（点圆桌左下角的 token 可移除）
            </p>
          ) : undefined}
        />
      )}
      {modal?.kind === 'reminder' && (
        <ReminderModal reminders={reminders} onPick={(r) => addReminder(modal.seatId, r)} onClose={() => setModal(null)} />
      )}
      {modal?.kind === 'script' && (
        <ScriptModal meta={meta} currentId={game.scriptId} onPick={switchScript} onClose={() => setModal(null)} />
      )}
      {modal?.kind === 'roles' && (
        <RolesReference chars={scriptChars} meta={meta} onClose={() => setModal(null)} />
      )}
      {modal?.kind === 'nightRef' && (
        <NightReference first={firstSteps} other={otherSteps} onClose={() => setModal(null)} />
      )}
      {modal?.kind === 'voteHistory' && (
        <VoteHistoryModal
          history={gr.voteHistory}
          allowed={gr.isVoteHistoryAllowed}
          onToggleAllowed={() => g.patch({ isVoteHistoryAllowed: !gr.isVoteHistoryAllowed })}
          onClear={() => g.patch({ voteHistory: [] })}
          onClose={() => setModal(null)}
        />
      )}
      {modal?.kind === 'state' && (
        <GameStateModal
          state={{ scriptName: game.scriptName, seats, grimoire: gr }}
          onLoad={(parsed) => {
            const p = parsed as { seats?: Seat[]; grimoire?: typeof gr }
            if (p.seats) g.replaceSeats(p.seats)
            if (p.grimoire) g.patch(p.grimoire)
            setModal(null)
          }}
          onClose={() => setModal(null)}
        />
      )}
      {modal?.kind === 'notes' && (
        <Modal title="逐日记录" onClose={() => setModal(null)}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
            {game.days.map((d, i) => (
              <button key={i} data-testid={`day-tab-${i}`} className={`gr-btn ${i === dayIdx ? 'primary' : ''}`} onClick={() => setDayIdx(i)}>
                {d.dayNumber === 0 ? '首夜' : `第${d.dayNumber}天`}
              </button>
            ))}
            {game.status === 'active' && <button className="gr-btn" data-testid="add-day" onClick={() => g.addDay()}>+ 新一天</button>}
          </div>
          <textarea
            className="gr-btn"
            data-testid="day-notes"
            style={{ width: '100%', height: '32vh', padding: 8, resize: 'vertical', fontFamily: 'system-ui, sans-serif' }}
            value={dayNotes}
            onChange={(e) => setDayNotes(e.target.value)}
            onBlur={() => g.saveDayNotes(dayIdx, dayNotes)}
          />
        </Modal>
      )}
    </div>
  )
}
