import type { CharacterTags } from './types'

export const EMPTY_TAGS: CharacterTags = {
  firstNightInfo: false, firstNightAct: false, everyNight: false, otherNights: false,
  limited: false, gainsAbility: false, passive: false, deathTrigger: false, publicTrigger: false,
}

/**
 * 按技能文字推断内置标签 —— 与后端 services._infer_tags 的正则保持一致。
 * 用于编辑页「按技能自动推断」按钮(可在此基础上手动改)。
 */
export function inferTags(ability: string | null | undefined): CharacterTags {
  const a = ability || ''
  if (!a) return { ...EMPTY_TAGS }

  // '每个夜晚' → 每夜;'每个夜晚*'(带星号)→ 非首夜
  let every = false, other = false
  const re = /每(?:个|天|晚)(?:夜晚|的夜晚|夜)([*＊]?)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(a)) !== null) {
    if (m[1]) other = true
    else every = true
  }
  if (/非首夜|每个非首夜|每个(?:你的)?非首夜夜晚|第二夜起|从第二夜/.test(a)) other = true

  const anyAction = /夜晚|每晚|白天|公开|你要选择|你可以选择|你可以猜|你可以询问|你可以发起|你可以让|你可以杀|你死|你被处决/.test(a)

  return {
    firstNightInfo: /首(个)?夜晚.{0,40}(得知|知道|获悉|告知|了解|看到|看见)/.test(a),
    firstNightAct: /首个夜晚|首夜/.test(a),
    everyNight: every,
    otherNights: other,
    limited: /一次|仅限一次|限制.{0,5}次|只能(.{0,5})一次|每局只/.test(a),
    gainsAbility: /获得.{0,20}(能力|角色|作为)|变成.{0,20}(镇民|外来者|爪牙|恶魔|传奇)|成为.{0,20}角色/.test(a),
    passive: !anyAction,
    deathTrigger: /你死|你被处决/.test(a),
    publicTrigger: /公开/.test(a),
  }
}
