import type { Character, CharType } from './types'

// 人数 → [镇民, 外来者, 爪牙, 恶魔] 标准分布(官方 5-15 人;其余外推)
const TABLE: Record<number, number[]> = {
  5: [3, 0, 1, 1], 6: [3, 1, 1, 1], 7: [5, 0, 1, 1], 8: [5, 1, 1, 1],
  9: [5, 2, 1, 1], 10: [7, 0, 2, 1], 11: [7, 1, 2, 1], 12: [7, 2, 2, 1],
  13: [9, 0, 3, 1], 14: [9, 1, 3, 1], 15: [9, 2, 3, 1],
}

/** 某人数的基础配版 [镇民, 外来者, 爪牙, 恶魔]。表外人数用规律外推。 */
export function baseDistribution(n: number): number[] {
  if (TABLE[n]) return TABLE[n]
  const demon = 1
  const minions = n <= 6 ? 1 : Math.floor((n - 7) / 3) + 1
  const out = n <= 4 ? 0 : n === 5 ? 0 : n === 6 ? 1 : (((n - 7) % 3) + 3) % 3
  const tf = Math.max(0, n - out - minions - demon)
  return [tf, out, minions, demon]
}

// 影响外来者数量的角色(官方"装置"):slug → 外来者增减;可变的给候选数组,生成时随机取其一。
// 仅统计爪牙/恶魔里的装置(它们必入场);镇民装置(如气球驾驶员)是否入场不定,不参与配版换算。
export const SETUP_MODIFIERS: Record<string, number | number[]> = {
  baron: 2,            // 男爵 +2 外来者
  fanggu: 1,           // 方古 +1 外来者
  vigormortis: -1,     // 亡骨魔 -1 外来者
  godfather: [-1, 1],  // 教父 +1 或 -1 外来者
}

/** Fisher-Yates 取前 k 个(k 省略则全洗牌)。不改原数组。 */
function sample<T>(arr: T[], k?: number): T[] {
  const a = [...arr]
  const n = k === undefined ? a.length : Math.min(k, a.length)
  for (let i = 0; i < n; i++) {
    const j = i + Math.floor(Math.random() * (a.length - i))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a.slice(0, n)
}

export interface SetupResult {
  mapping: Record<number, string>  // seatId → characterId
  counts: number[]                 // 实际配版 [镇民, 外来者, 爪牙, 恶魔]
  notes: string[]                  // 装置说明,如 "方古 +1 外来者"
  short: number[]                  // 各阵营缺口数(板子角色不够时)
}

/**
 * 按人数分布从板子角色池随机生成一套配版,并随机落座。
 * 先定恶魔/爪牙 → 据其中"装置"调整外来者数量(镇民补足)→ 再抽外来者/镇民 → 洗牌落座。
 */
export function generateSetup(
  seatIds: number[],
  pool: Map<CharType, Character[]>,
): SetupResult {
  const base = baseDistribution(seatIds.length)
  const goodTotal = base[0] + base[1]
  const minc = base[2]
  const demonc = base[3]

  const demons = sample(pool.get('demon') ?? [], demonc)
  const minions = sample(pool.get('minion') ?? [], minc)

  let delta = 0
  const notes: string[] = []
  for (const c of [...demons, ...minions]) {
    const m = SETUP_MODIFIERS[c.id]
    if (m === undefined) continue
    const d = Array.isArray(m) ? m[Math.floor(Math.random() * m.length)] : m
    if (d !== 0) { delta += d; notes.push(`${c.name} ${d > 0 ? '+' : ''}${d} 外来者`) }
  }

  let out = Math.max(0, Math.min(goodTotal, base[1] + delta))
  let tf = goodTotal - out

  const outsiders = sample(pool.get('outsider') ?? [], out)
  const townsfolk = sample(pool.get('townsfolk') ?? [], tf)

  // 板子角色不够时记录缺口(各阵营实际抽到数 vs 需求)
  const short = [tf - townsfolk.length, out - outsiders.length, minc - minions.length, demonc - demons.length]

  const bag = sample([...townsfolk, ...outsiders, ...minions, ...demons])  // 洗牌
  const mapping: Record<number, string> = {}
  seatIds.forEach((sid, i) => { mapping[sid] = bag[i]?.id ?? '' })

  return { mapping, counts: [townsfolk.length, outsiders.length, minions.length, demons.length], notes, short }
}
