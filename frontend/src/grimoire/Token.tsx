import type { CSSProperties } from 'react'
import { imageUrl } from '../lib/constants'
import type { Character, Reminder } from '../lib/types'

/** 角色名沿 token 下沿的那条弧线 —— 与官方魔典同一条贝塞尔曲线。 */
const CURVE = 'M 13 75 C 13 160, 138 160, 138 75'

/** 名字超过 10 个字就缩一号,否则会顶出弧线外(官方 nameToFontSize)。 */
const nameFontSize = (name: string) => (name.length > 10 ? '90%' : '110%')

/** 弧形描边的角色名。id 要唯一,否则同页多个 token 会共用同一条 path。 */
function CurvedName({ name, pathId }: { name: string; pathId: string }) {
  return (
    <svg className="gr-name" viewBox="0 0 150 150">
      <path id={pathId} d={CURVE} fill="transparent" />
      <text className="gr-label" x="66.6%" textAnchor="middle" fontSize={nameFontSize(name)}>
        <textPath href={`#${pathId}`}> {name} </textPath>
      </text>
    </svg>
  )
}

/**
 * 角色 token —— 官方魔典那枚圆形木牌。
 *
 * 四种叶子的含义和官方一致:
 *   左叶  首夜有行动      右叶  其他夜有行动
 *   顶叶  备忘标记的数量(1~5)   橙叶  该角色影响开局配置
 */
export function Token({ char, onClick, style, title }: {
  char?: Character | null
  onClick?: () => void
  style?: CSSProperties
  title?: string
}) {
  if (!char) {
    return <div className="gr-token" onClick={onClick} style={style} title={title} />
  }
  const icon = imageUrl(char.image || char.icon)
  const leaves = (char.reminders?.length ?? 0) + (char.remindersGlobal?.length ?? 0)
  return (
    <div className="gr-token" onClick={onClick} style={style} title={title}>
      {icon && <span className="gr-icon" style={{ backgroundImage: `url(${icon})` }} />}
      {(char.firstNight || char.firstNightReminder) && <span className="gr-leaf left" />}
      {(char.otherNights || char.otherNightReminder) && <span className="gr-leaf right" />}
      {leaves > 0 && <span className={`gr-leaf top${Math.min(leaves, 5)}`} />}
      {char.setup && <span className="gr-leaf orange" />}
      <CurvedName name={char.name} pathId={`curve-${char.id}`} />
      {char.ability && <div className="gr-ability">{char.ability}</div>}
    </div>
  )
}

/** 备忘标记(小圆牌)。custom 是自定义笔记,只显示文字不显示图标。 */
export function ReminderToken({ reminder, onClick, className = '' }: {
  reminder: Reminder
  onClick?: () => void
  className?: string
}) {
  const icon = imageUrl(reminder.icon)
  const isCustom = reminder.role === 'custom'
  return (
    <div className={`gr-reminder ${isCustom ? 'custom' : ''} ${className}`} onClick={onClick} title={reminder.name}>
      {!isCustom && icon && <span className="gr-icon" style={{ backgroundImage: `url(${icon})` }} />}
      <span className="gr-rtext">{reminder.name}</span>
    </div>
  )
}
