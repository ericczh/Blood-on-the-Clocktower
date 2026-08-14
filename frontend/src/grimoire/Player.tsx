import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { Token, ReminderToken } from './Token'
import type { Character, Nomination, Reminder, Seat } from '../lib/types'

/** 圆桌上正在进行的多步操作 —— 选了「移动」「换座」「提名」后,下一次点人是目标。 */
export type PendingAction = { kind: 'move' | 'swap' | 'nominate'; from: number } | null

export interface PlayerProps {
  seat: Seat
  char?: Character
  style: CSSProperties
  rightHalf: boolean          // 在圆桌右半边 → 菜单往左弹,不然会顶出屏幕
  isMine: boolean
  pending: PendingAction
  nomination: Nomination | null
  marked: boolean
  /** 该角色在本板首夜 / 非首夜顺序里排第几(0 = 不行动),关掉「显示夜晚顺序」时为 0 */
  firstNightNo: number
  otherNightNo: number
  onToggleAlive: () => void
  onToggleVote: () => void
  onPickRole: () => void
  onOpenReminders: () => void
  onRemoveReminder: (index: number) => void
  onRename: (name: string) => void
  onPronouns: (value: string) => void
  onStartAction: (kind: 'move' | 'swap' | 'nominate') => void
  onTargetAction: () => void
  onCancelAction: () => void
  onRemoveSeat: () => void
  onClearSeat: () => void
  onToggleMarked: () => void
  onClaim?: (claim: boolean) => void
  canClaim: boolean
}

export function Player(props: PlayerProps) {
  const { seat, char, style, rightHalf, isMine, pending, nomination, marked } = props
  const [menuOpen, setMenuOpen] = useState(false)
  const [editingName, setEditingName] = useState(false)
  const [draft, setDraft] = useState(seat.playerName)
  const wrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => setDraft(seat.playerName), [seat.playerName])

  // 点空白处收起菜单
  useEffect(() => {
    if (!menuOpen) return
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setMenuOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [menuOpen])

  const isTarget = pending != null && pending.from !== seat.id
  const isSource = pending != null && pending.from === seat.id
  const reminders: Reminder[] = seat.reminders ?? []

  const cls = [
    'gr-seat',
    rightHalf ? 'right-half' : '',
    seat.alive ? '' : 'dead',
    isMine ? 'mine' : '',
    nomination?.nominator === seat.id ? 'nominator' : '',
    nomination?.nominee === seat.id ? 'nominee' : '',
    nomination?.votes.includes(seat.id) ? 'voted-yes' : '',
  ].filter(Boolean).join(' ')

  const commitName = () => {
    setEditingName(false)
    if (draft !== seat.playerName) props.onRename(draft)
  }

  return (
    <div className={cls} style={style} ref={wrapRef} data-testid={`seat-${seat.id}`}>
      <div className={`gr-player ${seat.alive ? '' : 'dead'}`} data-testid={`seat-${seat.id}-token`}>
        <Token
          char={char}
          title={isTarget ? '点击选定此玩家' : char ? `${char.name} · 点击换角色` : '点击选择角色'}
          onClick={() => (isTarget ? props.onTargetAction() : isSource ? props.onCancelAction() : props.onPickRole())}
        />
        {/* 裹尸布:点一下切换生死 */}
        <div className="gr-shroud" title={seat.alive ? '标记死亡' : '复活'} onClick={props.onToggleAlive} />
        {/* 生命/死亡标记:死亡后再点切换幽灵票 */}
        <div
          className={`gr-life ${seat.hasVote ? 'has-vote' : ''}`}
          title={seat.alive ? '存活' : seat.hasVote ? '幽灵票未用 · 点击用掉' : '幽灵票已用 · 点击恢复'}
          onClick={() => (seat.alive ? props.onToggleAlive() : props.onToggleVote())}
        />
        {marked && <div className="gr-marked" title="待处决">☠</div>}
        {props.firstNightNo > 0 && (
          <div className="gr-no first">
            <em>{props.firstNightNo}</em>
            <span>{char?.firstNightReminder || char?.ability || '首夜行动'}</span>
          </div>
        )}
        {props.otherNightNo > 0 && (
          <div className="gr-no other">
            <em>{props.otherNightNo}</em>
            <span>{char?.otherNightReminder || char?.ability || '非首夜行动'}</span>
          </div>
        )}
        <div className="gr-seat-no">{seat.id}</div>
      </div>

      {/* 玩家名条:双击直接改名,单击开菜单 */}
      {editingName ? (
        <input
          className="gr-playername"
          style={{ outline: 'none' }}
          data-testid={`seat-${seat.id}-name-input`}
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commitName}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commitName()
            if (e.key === 'Escape') { setDraft(seat.playerName); setEditingName(false) }
          }}
        />
      ) : (
        <div
          className="gr-playername"
          data-testid={`seat-${seat.id}-name`}
          title={seat.pronouns ? `称谓:${seat.pronouns}` : undefined}
          onClick={() => setMenuOpen((v) => !v)}
          onDoubleClick={() => setEditingName(true)}
        >
          <span className="gr-pn">{seat.playerName || '空座位'}</span>
        </div>
      )}

      {menuOpen && (
        <ul className="gr-menu" data-testid={`seat-${seat.id}-menu`}>
          <li onClick={() => { setMenuOpen(false); setEditingName(true) }}>改名</li>
          <li onClick={() => {
            setMenuOpen(false)
            const v = window.prompt('改变称谓(他 / 她 / TA …)', seat.pronouns ?? '')
            if (v !== null) props.onPronouns(v)
          }}>改变称谓</li>
          <hr />
          <li onClick={() => { setMenuOpen(false); props.onStartAction('move') }}>移动玩家到…</li>
          <li onClick={() => { setMenuOpen(false); props.onStartAction('swap') }}>与…交换座位</li>
          <li onClick={() => { setMenuOpen(false); props.onStartAction('nominate') }}>提名该玩家</li>
          <hr />
          <li onClick={() => { setMenuOpen(false); props.onToggleVote() }}>
            {seat.hasVote ? '取消投票权' : '恢复投票权'}
          </li>
          <li onClick={() => { setMenuOpen(false); props.onToggleMarked() }}>
            {marked ? '清除待处决标记' : '标记待处决'}
          </li>
          {props.canClaim && (
            <li data-testid={`seat-${seat.id}-claim`} onClick={() => { setMenuOpen(false); props.onClaim?.(!isMine) }}>
              {isMine ? '取消「这是我」' : '标记为「这是我」'}
            </li>
          )}
          <hr />
          <li onClick={() => { setMenuOpen(false); props.onClearSeat() }}>清空位置</li>
          <li onClick={() => { setMenuOpen(false); props.onRemoveSeat() }}>移除座位</li>
        </ul>
      )}

      {/* 备忘标记:点已有的移除,点「+」加新的 */}
      <div className="gr-reminders">
        {reminders.map((r, i) => (
          <ReminderToken key={`${r.role}-${r.name}-${i}`} reminder={r} onClick={() => props.onRemoveReminder(i)} />
        ))}
        <div className="gr-reminder add" title="添加备忘标记" onClick={props.onOpenReminders}>
          <span className="gr-icon" />
        </div>
      </div>
    </div>
  )
}
