import { NIGHT_MARKERS } from '../lib/constants'
import { CharToken } from './ui'
import type { Character, Script } from '../lib/types'

/** 某板某夜的行动顺序 id 列表:优先用每板自定义顺序(含爪/魔步骤),否则回退到角色全局夜晚序号。 */
export function nightOrderIds(script: Script, charMap: Map<string, Character>, key: 'firstNight' | 'otherNights'): string[] {
  const stored = key === 'firstNight' ? script.firstNightOrder : script.otherNightOrder
  if (stored && stored.length) return stored
  return (script.characterIds ?? [])
    .map((cid) => charMap.get(cid))
    .filter((c): c is Character => !!c && typeof c[key] === 'number' && (c[key] as number) > 0)
    .sort((a, b) => (a[key] as number) - (b[key] as number))
    .map((c) => c.id)
}

/** 夜晚行动顺序抽屉(只显示图标 + 序号;可折叠成竖条)。side 决定折叠箭头朝向与竖条位置。 */
export function NightDrawer({ side, title, ids, charMap, open, onToggle }: {
  side: 'left' | 'right'
  title: string
  ids: string[]
  charMap: Map<string, Character>
  open: boolean
  onToggle: () => void
}) {
  if (!open) {
    return (
      <button onClick={onToggle} title={`展开${title}`}
        className="shrink-0 w-9 self-stretch rounded-lg border border-[#2a2a3e] bg-[#161622] flex flex-col items-center justify-start py-2 gap-1 hover:bg-[#1f1f30]">
        <span className="text-indigo-300 text-xs">{side === 'left' ? '▶' : '◀'}</span>
        <span className="text-[11px] text-gray-400 [writing-mode:vertical-rl] tracking-widest mt-1">{title}</span>
        <span className="text-[10px] text-gray-600 [writing-mode:vertical-rl]">({ids.length})</span>
      </button>
    )
  }
  return (
    <div className="shrink-0 w-[68px] sm:w-20 rounded-lg border border-[#2a2a3e] bg-[#161622]">
      <button onClick={onToggle} className="w-full flex items-center justify-between px-2 py-1.5 border-b border-[#2a2a3e] hover:bg-[#1f1f30]" title={`折叠${title}`}>
        <span className="text-xs font-bold text-indigo-300">{title}</span>
        <span className="text-indigo-300 text-xs">{side === 'left' ? '◀' : '▶'}</span>
      </button>
      {ids.length === 0 ? (
        <p className="text-[11px] text-gray-600 text-center py-3 px-1">无</p>
      ) : (
        <ol className="flex flex-col items-center gap-2 py-2">
          {ids.map((id, i) => {
            const mk = NIGHT_MARKERS[id]
            const c = charMap.get(id)
            if (!mk && !c) return null
            return (
              <li key={id} className="relative" title={mk ? mk.name : `${c!.name}${c!.ability ? '\n' + c!.ability : ''}`}>
                {mk
                  ? <div className="char-token-sm flex items-center justify-center font-bold" style={{ color: mk.color, borderColor: mk.color }}>{mk.label}</div>
                  : <CharToken char={c!} sm />}
                <span className="absolute -top-1.5 -left-1.5 w-4 h-4 rounded-full bg-[#2a2a3e] text-[10px] flex items-center justify-center text-gray-300 border border-[#161622]">{i + 1}</span>
              </li>
            )
          })}
        </ol>
      )}
    </div>
  )
}
