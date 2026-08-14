import { useMemo, useState } from 'react'
import { Modal } from './Modals'
import { imageUrl, TYPE_LABELS, TYPE_ORDER } from '../lib/constants'
import type { GrimoireMeta } from '../api/client'
import type { Character, CharType, Script, Seat, VoteRecord } from '../lib/types'

/**
 * 夜晚顺序里的两个非角色步骤。权重与提示词照抄官方魔典:
 * 爪牙信息排 2000、恶魔信息排 3000,且只在 7 人及以上时才有这两步。
 */
const MARKERS = [
  {
    id: '__minion__', name: '爪牙信息', weight: 2000, icon: '/grimoire/ui/minion-info.png',
    hint: '如果有七名或更多玩家，唤醒所有爪牙：展示“他是恶魔”信息标记。指向恶魔。',
  },
  {
    id: '__demon__', name: '恶魔信息', weight: 3000, icon: '/grimoire/ui/demon-info.png',
    hint: '如果有七名或更多玩家，唤醒恶魔：展示“他们是你的爪牙”信息标记。指向所有爪牙。展示“这些角色不在场”信息标记。展示三个不在场的善良角色。',
  },
] as const

export interface NightStep {
  id: string
  no: number
  name: string
  icon: string
  hint: string
  absent: boolean          // 该角色不在场(没人拿这个身份)
  players: string[]        // 拿着这个身份的玩家(「3. 张三」)
}

/**
 * 排出某一夜的行动顺序。
 *
 * 优先用板子自定义顺序(板子详情页里排的,可能含爪牙/恶魔信息步骤),
 * 没排过就按角色的夜晚权重排 —— 权重来自官方魔典。
 */
export function nightSteps(
  script: Script | undefined,
  charMap: Map<string, Character>,
  seats: Seat[],
  which: 'firstNight' | 'otherNights',
  fabledIds: string[],
  showAbsent: boolean,
): NightStep[] {
  if (!script) return []
  const holders = new Map<string, string[]>()
  seats.forEach((s, i) => {
    if (!s.characterId) return
    const c = charMap.get(s.characterId)
    const list = holders.get(s.characterId) ?? []
    list.push(`${i + 1}. ${s.playerName || c?.name || '?'}${s.alive ? '' : '（死）'}`)
    holders.set(s.characterId, list)
  })

  const stored = which === 'firstNight' ? script.firstNightOrder : script.otherNightOrder
  const weightOf = (c: Character) => (which === 'firstNight' ? c.firstNight : c.otherNights) ?? 0

  // 板子里排过顺序就照排的来,否则按官方夜晚权重排
  let ordered: { id: string; weight: number }[]
  if (stored && stored.length) {
    ordered = stored.map((id, i) => ({ id, weight: i }))
  } else {
    ordered = [...(script.characterIds ?? []), ...fabledIds]
      .map((cid) => charMap.get(cid))
      .filter((c): c is Character => !!c && weightOf(c) > 0)
      .map((c) => ({ id: c.id, weight: weightOf(c) }))
    if (which === 'firstNight' && seats.length > 6) {
      ordered.push(...MARKERS.map((m) => ({ id: m.id, weight: m.weight })))
    }
    ordered.sort((a, b) => a.weight - b.weight)
  }

  const steps: NightStep[] = []
  for (const { id } of ordered) {
    const marker = MARKERS.find((m) => m.id === id)
    if (marker) {
      const evil = seats
        .map((s, i) => ({ s, i, c: s.characterId ? charMap.get(s.characterId) : undefined }))
        .filter(({ c }) => c && (marker.id === '__minion__' ? c.type === 'minion' : c.type === 'demon'))
        .map(({ s, i, c }) => `${i + 1}. ${s.playerName || c!.name}`)
      steps.push({ id, no: 0, name: marker.name, icon: marker.icon, hint: marker.hint, absent: false, players: evil })
      continue
    }
    const c = charMap.get(id)
    if (!c) continue
    const players = holders.get(c.id) ?? []
    const absent = players.length === 0 && !fabledIds.includes(c.id)
    // 旅行者没人玩就不占位置(官方规则),其余角色由「显示不在场角色」控制
    if (absent && (c.type === 'traveller' || !showAbsent)) continue
    steps.push({
      id: c.id,
      no: 0,
      name: c.name,
      icon: imageUrl(c.icon || c.image),
      hint: (which === 'firstNight' ? c.firstNightReminder : c.otherNightReminder) || c.ability || '',
      absent,
      players,
    })
  }
  return steps.map((s, i) => ({ ...s, no: i + 1 }))
}

/** 圆桌两侧的夜晚顺序表(紧凑版:序号 + 图标 + 角色名 + 持有者,提示词走 hover)。 */
export function NightPanel({ side, title, steps, open, onToggle }: {
  side: 'left' | 'right'
  title: string
  steps: NightStep[]
  open: boolean
  onToggle: () => void
}) {
  return (
    <div className={`gr-night ${side} ${open ? 'open' : ''}`}>
      <h4 onClick={onToggle} style={{ cursor: 'pointer' }} title="点击收起">
        {title}（{steps.length}）
      </h4>
      {open && (
        <ol>
          {steps.map((s) => (
            <li key={s.id} className={s.absent ? 'absent' : ''} title={s.hint}>
              <span className="gr-n">{s.no}</span>
              {s.icon && <img src={s.icon} alt="" />}
              <span style={{ minWidth: 0 }}>
                <span className="gr-nm">{s.name}</span>
                {s.players.length > 0 && <span className="gr-hint"><br />{s.players.join('、')}</span>}
              </span>
            </li>
          ))}
          {steps.length === 0 && <li style={{ opacity: 0.6 }}>本夜无人行动</li>}
        </ol>
      )}
    </div>
  )
}

/** 完整的夜晚顺序表(带说书人提示词)—— 官方菜单里的「夜晚顺序表」。 */
export function NightReference({ first, other, onClose }: {
  first: NightStep[]
  other: NightStep[]
  onClose: () => void
}) {
  const column = (title: string, steps: NightStep[], color: string) => (
    <div style={{ flex: '1 1 320px', minWidth: 0 }}>
      <h3 style={{ color }}>{title}</h3>
      {steps.map((s) => (
        <div key={s.id} style={{ display: 'flex', gap: 7, padding: '5px 0', borderTop: '1px solid #221e1a', opacity: s.absent ? 0.5 : 1 }}>
          <span className="gr-n" style={{ flex: '0 0 auto' }}>{s.no}</span>
          {s.icon && <img src={s.icon} alt="" style={{ width: 30, height: 30, flex: '0 0 auto' }} />}
          <div style={{ minWidth: 0, fontSize: 13, lineHeight: 1.45 }}>
            <b style={{ color: '#e7c899' }}>{s.name}</b>
            {s.players.length > 0 && <span style={{ color: '#9ca3af' }}> — {s.players.join('、')}</span>}
            {s.absent && <span style={{ color: '#777' }}>（不在场）</span>}
            {s.hint && <div style={{ color: '#ccc' }}>{s.hint}</div>}
          </div>
        </div>
      ))}
      {steps.length === 0 && <p style={{ color: '#888' }}>本夜无人行动</p>}
    </div>
  )
  return (
    <Modal title="夜晚顺序表" onClose={onClose} wide>
      <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap' }}>
        {column('首个夜晚', first, '#60a5fa')}
        {column('其他夜晚', other, '#f87171')}
      </div>
    </Modal>
  )
}

/** 角色能力表:本板全部角色 + 相克(jinxes)。 */
export function RolesReference({ chars, meta, onClose }: {
  chars: Character[]
  meta?: GrimoireMeta
  onClose: () => void
}) {
  const grouped = useMemo(() => {
    const m = new Map<CharType, Character[]>()
    for (const c of chars) {
      const list = m.get(c.type) ?? []
      list.push(c)
      m.set(c.type, list)
    }
    return m
  }, [chars])

  // 相克表用英文 id 索引(官方 jinxes.json 是 "Al-Hadikhia" 这种驼峰名),按英文名或 id 归一化匹配
  const norm = (s: string) => s.toLowerCase().replace(/[-_\s]/g, '')
  const inPlay = useMemo(() => {
    const m = new Map<string, Character>()
    for (const c of chars) {
      m.set(norm(c.id), c)
      if (c.nameEn) m.set(norm(c.nameEn), c)
    }
    return m
  }, [chars])

  const jinxes = useMemo(() => {
    const out: { a: Character; b: Character; reason: string }[] = []
    for (const j of meta?.jinxes ?? []) {
      const a = inPlay.get(norm(j.id))
      if (!a) continue
      for (const h of j.hatred) {
        const b = inPlay.get(norm(h.id))
        if (b) out.push({ a, b, reason: h.reason })
      }
    }
    return out
  }, [meta, inPlay])

  return (
    <Modal title="角色能力表" onClose={onClose} wide>
      {TYPE_ORDER.filter((t) => grouped.has(t)).map((t) => (
        <div key={t} style={{ marginBottom: 12 }}>
          <div className={`type-${t}`} style={{ fontWeight: 700, fontSize: 13, marginBottom: 4 }}>{TYPE_LABELS[t]}</div>
          {grouped.get(t)!.map((c) => (
            <div key={c.id} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', padding: '4px 0', borderTop: '1px solid #221e1a' }}>
              {imageUrl(c.icon || c.image) && <img src={imageUrl(c.icon || c.image)} alt="" style={{ width: 34, height: 34, flex: '0 0 auto' }} />}
              <div style={{ minWidth: 0 }}>
                <b style={{ color: '#e7c899' }}>{c.name}</b>
                {c.nameEn && <span style={{ color: '#777', fontSize: 12 }}> · {c.nameEn}</span>}
                {c.setup && <span style={{ color: '#fb923c', fontSize: 11 }}>（影响开局配置）</span>}
                <div style={{ fontSize: 13, color: '#ccc', lineHeight: 1.45 }}>{c.ability}</div>
              </div>
            </div>
          ))}
        </div>
      ))}

      {jinxes.length > 0 && (
        <>
          <h3 style={{ marginTop: 14 }}>相克</h3>
          {jinxes.map((j, i) => (
            <div key={i} style={{ fontSize: 13, padding: '4px 0', borderTop: '1px solid #221e1a', lineHeight: 1.45 }}>
              <b style={{ color: '#e7c899' }}>{j.a.name} × {j.b.name}</b>
              <div style={{ color: '#ccc' }}>{j.reason}</div>
            </div>
          ))}
        </>
      )}
    </Modal>
  )
}

export function VoteHistoryModal({ history, allowed, onToggleAllowed, onClear, onClose }: {
  history: VoteRecord[]
  allowed: boolean
  onToggleAllowed: () => void
  onClear: () => void
  onClose: () => void
}) {
  return (
    <Modal title="投票记录" onClose={onClose} wide>
      <div style={{ display: 'flex', gap: 8, marginBottom: 8, alignItems: 'center' }}>
        <label style={{ fontSize: 13, display: 'flex', gap: 4, alignItems: 'center' }}>
          <input type="checkbox" checked={allowed} onChange={onToggleAllowed} /> 玩家可见
        </label>
        <button className="gr-btn danger" onClick={onClear}>清除记录</button>
      </div>
      <table className="gr-table">
        <thead>
          <tr><th>时间</th><th>提名者</th><th>被提名者</th><th>类型</th><th>票数</th><th>是否多数</th><th>投票人</th></tr>
        </thead>
        <tbody>
          {history.map((v, i) => (
            <tr key={i}>
              <td>{new Date(v.timestamp).toLocaleTimeString('zh-CN', { hour12: false })}</td>
              <td>{v.nominator}</td>
              <td>{v.nominee}</td>
              <td>{v.type}</td>
              <td>{v.votes.length}</td>
              <td style={{ color: v.accepted ? '#4ade80' : '#f87171' }}>{v.accepted ? `是（需 ${v.majority}）` : `否（需 ${v.majority}）`}</td>
              <td style={{ fontSize: 12 }}>{v.votes.join('、') || '—'}</td>
            </tr>
          ))}
          {history.length === 0 && <tr><td colSpan={7} style={{ textAlign: 'center', color: '#888' }}>还没有投票记录</td></tr>}
        </tbody>
      </table>
    </Modal>
  )
}

/** 当前游戏状态:复制 JSON / 粘贴加载。 */
export function GameStateModal({ state, onLoad, onClose }: {
  state: unknown
  onLoad: (parsed: unknown) => void
  onClose: () => void
}) {
  const [text, setText] = useState(() => JSON.stringify(state, null, 2))
  const [err, setErr] = useState('')
  return (
    <Modal title="当前游戏状态" onClose={onClose} wide>
      <textarea
        className="gr-btn"
        style={{ width: '100%', height: '46vh', fontFamily: 'monospace', fontSize: 12, resize: 'vertical' }}
        value={text}
        onChange={(e) => { setText(e.target.value); setErr('') }}
      />
      {err && <p style={{ color: '#f87171', fontSize: 13 }}>{err}</p>}
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        <button className="gr-btn" onClick={() => navigator.clipboard.writeText(text)}>复制 JSON</button>
        <button className="gr-btn primary" onClick={() => {
          try {
            onLoad(JSON.parse(text))
          } catch {
            setErr('解析 JSON 失败')
          }
        }}>加载状态</button>
      </div>
    </Modal>
  )
}
