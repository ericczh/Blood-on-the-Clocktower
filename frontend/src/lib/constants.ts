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

// 图片地址:外链直接用,本地文件名走 /api/images/
export function imageUrl(image: string | null | undefined): string {
  if (!image) return ''
  return image.startsWith('http') ? image : `/api/images/${image}`
}
