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
  tags: CharacterTags
}

export interface Script {
  id: string
  name: string
  characterIds: string[]
  locked: boolean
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
  distribution?: number[] | null
}

export type TagKey = keyof CharacterTags
