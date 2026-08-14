import type { CharType, TagKey } from './types'

// 路由集中定义 —— 杜绝手写路径(根除单复数 bug)
export const ROUTES = {
  home: '/',
  characters: '/characters',
  characterNew: '/characters/new',
  characterEdit: (id: string) => `/characters/${id}/edit`,
  scripts: '/scripts',
  scriptNew: '/scripts/new',
  scriptDetail: (id: string) => `/scripts/${id}`,
  scriptEdit: (id: string) => `/scripts/${id}/edit`,
  game: (id: string) => `/games/${id}`,
  me: '/me',
} as const

export const TYPE_LABELS: Record<CharType, string> = {
  townsfolk: '镇民',
  outsider: '外来者',
  minion: '爪牙',
  demon: '恶魔',
  traveller: '旅行者',
  fabled: '传奇',
  fabled2: '奇遇角色',
}

// 阵营展示顺序
export const TYPE_ORDER: CharType[] = ['townsfolk', 'outsider', 'minion', 'demon', 'traveller', 'fabled', 'fabled2']

// 阵营下拉选项(配合通用 Select:按阵营色着色 + 圆点)
export const FACTION_OPTIONS = TYPE_ORDER.map((t) => ({ value: t, label: TYPE_LABELS[t], className: `type-${t}`, dot: true }))

export const TAG_LABELS: Record<TagKey, string> = {
  firstNightInfo: '首夜得知',
  firstNightAct: '首夜行动',
  everyNight: '每夜行动',
  otherNights: '非首夜',
  limited: '限次',
  gainsAbility: '获得能力',
  passive: '被动',
  deathTrigger: '死亡触发',
  publicTrigger: '公开触发',
}

export const TAG_ORDER: TagKey[] = [
  'firstNightInfo', 'firstNightAct', 'everyNight', 'otherNights',
  'limited', 'gainsAbility', 'passive', 'deathTrigger', 'publicTrigger',
]

// 夜晚行动顺序里的特殊步骤(非角色):爪牙信息 / 恶魔信息,可加入顺序
export const NIGHT_MARKERS: Record<string, { label: string; name: string; color: string }> = {
  __minion__: { label: '爪', name: '爪牙信息', color: '#f97316' },
  __demon__: { label: '魔', name: '恶魔信息', color: '#ef4444' },
}

// 图片地址:外链和绝对路径(官方魔典素材 /grimoire/…)直接用,裸文件名走 /api/images/
export function imageUrl(image: string | null | undefined): string {
  if (!image) return ''
  return image.startsWith('http') || image.startsWith('/') ? image : `/api/images/${image}`
}

// 纪元秒 → 本地"YYYY-MM-DD HH:mm"(withTime=false 只到日)
export function fmtDate(epoch: number | undefined | null, withTime = true): string {
  if (!epoch) return ''
  const d = new Date(epoch * 1000)
  const p = (n: number) => String(n).padStart(2, '0')
  const base = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
  return withTime ? `${base} ${p(d.getHours())}:${p(d.getMinutes())}` : base
}

// 本地日期字符串(YYYY-MM-DD)→ 当天 00:00 / 次日 00:00 的纪元秒(用于日期区间过滤)
export function dayStartEpoch(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number)
  return Math.floor(new Date(y, m - 1, d, 0, 0, 0).getTime() / 1000)
}
export function dayEndEpoch(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number)
  return Math.floor(new Date(y, m - 1, d, 23, 59, 59).getTime() / 1000)
}
