export type CharType =
  | 'townsfolk' | 'outsider' | 'minion' | 'demon' | 'traveller' | 'fabled' | 'fabled2'

export interface CharacterTags {
  firstNightInfo: boolean
  firstNightAct: boolean
  everyNight: boolean
  otherNights: boolean
  limited: boolean
  gainsAbility: boolean
  passive: boolean
  deathTrigger: boolean
  publicTrigger: boolean
}

export interface Character {
  id: string
  name: string
  nameEn: string | null
  type: CharType
  ability: string | null
  image: string | null
  firstNight: number | null
  otherNights: number | null
  causeDrunk: boolean
  causePoison: boolean
  causeMadness: boolean
  locked: boolean
  tags: CharacterTags
  customTags: string[]
  // ── 官方魔典字段 ──
  icon?: string | null            // 备忘标记用的小图标
  reminders?: string[]            // 本角色的备忘标记
  remindersGlobal?: string[]      // 全局备忘标记(角色不在场也能用)
  firstNightReminder?: string     // 首夜说书人提示词
  otherNightReminder?: string     // 其他夜说书人提示词
  setup?: boolean                 // 影响开局配置(token 上有橙叶子)
  flavor?: string
  edition?: string
  isOfficial?: boolean
}

export interface Script {
  id: string
  name: string
  characterIds: string[]
  description?: string
  firstNightOrder?: string[]
  otherNightOrder?: string[]
  locked: boolean
}

/** 贴在玩家身上的备忘标记。role 为 'custom' 时是自定义笔记。 */
export interface Reminder {
  role: string
  name: string
  icon?: string
}

export interface Seat {
  id: number
  playerName: string
  characterId: string
  alive: boolean
  hasVote: boolean
  drunkPoisoned: boolean
  notes: string
  claimedRole: string
  userId?: number | string  // 认领该座位的用户 id("" 表示无人认领)
  reminders?: Reminder[]
  pronouns?: string
}

/** 一次提名的进行状态。 */
export interface Nomination {
  nominator: number          // 提名者座位 id
  nominee: number            // 被提名者座位 id
  votes: number[]            // 已举手的座位 id
  lockedVote: number         // 已锁定的票数(转到第几个玩家了)
  isVoteInProgress: boolean  // 是否在自动转圈计票
}

export interface VoteRecord {
  timestamp: number
  nominator: string
  nominee: string
  type: string        // 放逐 / 处决
  votes: string[]
  majority: number
  accepted: boolean   // 票数是否过半
}

export interface GrimoireState {
  isNight: boolean
  bluffs: string[]
  fabled: string[]
  nomination: Nomination | null
  markedPlayer: number
  voteHistory: VoteRecord[]
  isVoteHistoryAllowed: boolean
  votingSpeed: number
  timerSeconds: number
}

export interface User {
  id: number
  username: string
  nickname: string
  avatar: string
  createdAt: number
}

export interface Day {
  dayNumber: number
  phase: string
  nightActions: unknown[]
  nominations: unknown[]
  deaths: unknown[]
  notes: string
}

export interface Game {
  id: string
  scriptId: string
  scriptName: string | null
  seats: Seat[]
  days: Day[]
  status: 'active' | 'finished'
  winner: string | null
  createdAt: number
  ownerUserId?: number | null
  saved?: boolean
  setupLocked?: boolean
  distribution?: number[] | null
  grimoire?: GrimoireState
}

export type TagKey = keyof CharacterTags

// 板子截图 OCR 草稿
export interface OcrRole {
  cn: string
  en: string
  faction: CharType
  ability: string
  matchId: string | null
  matchName: string | null
  isNew: boolean
}
export interface OcrDraft {
  titleGuess: string
  playerCount: number[] | null
  roles: OcrRole[]
}
