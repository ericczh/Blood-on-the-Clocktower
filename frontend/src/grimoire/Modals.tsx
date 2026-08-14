import { useMemo, useState } from 'react'
import { Token, ReminderToken } from './Token'
import { TYPE_LABELS, TYPE_ORDER } from '../lib/constants'
import type { Character, CharType, Reminder } from '../lib/types'

export function Modal({ title, onClose, children, wide }: {
  title: string
  onClose: () => void
  children: React.ReactNode
  wide?: boolean
}) {
  return (
    <div className="gr-backdrop" onClick={onClose}>
      <div className="gr-modal" data-testid="gr-modal" style={wide ? undefined : { maxWidth: 'min(720px, 94vw)' }} onClick={(e) => e.stopPropagation()}>
        <span className="gr-close" data-testid="gr-modal-close" onClick={onClose}>✕</span>
        <h3>{title}</h3>
        {children}
      </div>
    </div>
  )
}

/**
 * 选择角色 —— 官方魔典的「为玩家选择角色 / 恶魔的伪装 / 传奇角色」共用这一个网格。
 *
 * pool 决定候选范围:给玩家选角色时是本板子的角色,选伪装时还要带上不在场的角色。
 */
export function RoleModal({ title, pool, value, onPick, onClose, extra }: {
  title: string
  pool: Character[]
  value?: string
  onPick: (id: string) => void
  onClose: () => void
  extra?: React.ReactNode
}) {
  const [q, setQ] = useState('')
  const kw = q.trim().toLowerCase()
  const grouped = useMemo(() => {
    const m = new Map<CharType, Character[]>()
    for (const c of pool) {
      if (kw && !c.name.toLowerCase().includes(kw) && !(c.nameEn ?? '').toLowerCase().includes(kw)) continue
      const list = m.get(c.type) ?? []
      list.push(c)
      m.set(c.type, list)
    }
    return m
  }, [pool, kw])

  return (
    <Modal title={title} onClose={onClose} wide>
      <input
        autoFocus
        className="gr-btn"
        style={{ width: '100%', marginBottom: 8, padding: '6px 10px' }}
        placeholder="搜索角色…"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      {extra}
      <div style={{ textAlign: 'center', marginBottom: 8 }}>
        <button className={`gr-btn ${!value ? 'primary' : ''}`} onClick={() => onPick('')}>清空 / 未分配</button>
      </div>
      {TYPE_ORDER.filter((t) => grouped.has(t)).map((t) => (
        <div key={t} style={{ marginBottom: 10 }}>
          <div className={`type-${t}`} style={{ fontSize: 12, marginBottom: 4, fontWeight: 700 }}>
            {TYPE_LABELS[t]}（{grouped.get(t)!.length}）
          </div>
          <div className="gr-tokens">
            {grouped.get(t)!.map((c) => (
              <div key={c.id} className={`gr-slot ${c.type}`} data-testid="role-option" style={{ opacity: value === c.id ? 0.55 : 1 }}>
                <div className="gr-player">
                  <Token char={c} onClick={() => onPick(c.id)} />
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
      {grouped.size === 0 && <p style={{ textAlign: 'center', color: '#888', padding: '20px 0' }}>没有匹配的角色</p>}
    </Modal>
  )
}

/** 选择一个备忘标记。「自定义笔记」走弹窗输入。 */
export function ReminderModal({ reminders, onPick, onClose }: {
  reminders: Reminder[]
  onPick: (r: Reminder) => void
  onClose: () => void
}) {
  return (
    <Modal title="选择一个备忘标记:" onClose={onClose} wide>
      <div className="gr-rem-grid">
        {reminders.map((r, i) => (
          <ReminderToken
            key={`${r.role}-${r.name}-${i}`}
            reminder={r}
            onClick={() => {
              if (r.role === 'custom') {
                const text = window.prompt('添加自定义笔记')
                if (text) onPick({ role: 'custom', name: text })
                return
              }
              onPick(r)
            }}
          />
        ))}
      </div>
      {reminders.length === 0 && <p style={{ textAlign: 'center', color: '#888' }}>还没有可用的备忘标记 —— 先给玩家分配角色</p>}
    </Modal>
  )
}
