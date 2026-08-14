import { useState } from 'react'
import type { CharType, Character } from '../lib/types'
import { TYPE_LABELS, imageUrl } from '../lib/constants'

export function TypeBadge({ type }: { type: CharType }) {
  return (
    <span
      className={`text-xs px-2 py-0.5 rounded-full type-${type}`}
      style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid currentColor' }}
    >
      {TYPE_LABELS[type] ?? type}
    </span>
  )
}

export function CharToken({ char, sm }: { char: Pick<Character, 'image' | 'name'>; sm?: boolean }) {
  const url = imageUrl(char.image)
  const cls = sm ? 'char-token-sm' : 'char-token'
  // 记录加载失败的 src(url 变了会自动重判,列表复用不误判);bust 用于点击重试时绕过缓存
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const [bust, setBust] = useState(0)
  if (!url || failedSrc === url) {
    const canRetry = !!url  // 有图链但加载失败 → 点击可重试;压根没图链则纯占位
    return (
      <div className={cls}
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: sm ? 10 : 14, color: '#666', cursor: canRetry ? 'pointer' : undefined }}
        title={canRetry ? '图标加载失败 · 点击重新加载' : undefined}
        onClick={canRetry ? (e) => { e.stopPropagation(); setFailedSrc(null); setBust((b) => b + 1) } : undefined}>
        {char.name?.[0] ?? '?'}
      </div>
    )
  }
  const src = bust ? `${url}${url.includes('?') ? '&' : '?'}r=${bust}` : url
  return <img className={cls} src={src} alt={char.name} loading="lazy" onError={() => setFailedSrc(url)} />
}

/** 头像 + hover 时浮出"角色名 + 技能"提示(用于板子管理)。 */
export function CharTokenHover({ char }: { char: Character }) {
  return (
    <span className="relative group inline-block leading-none">
      <CharToken char={char} sm />
      <span
        className="pointer-events-none hidden group-hover:block absolute bottom-full left-1/2 -translate-x-1/2 mb-2 z-50 w-56 p-2.5 rounded-lg text-left shadow-xl"
        style={{ background: '#12121f', border: '1px solid #2a2a3e' }}
      >
        <span className={`block text-sm font-bold type-${char.type}`}>
          {char.name}{char.nameEn ? <span className="text-xs text-gray-500 font-normal"> · {char.nameEn}</span> : null}
        </span>
        <span className="block text-xs text-gray-300 mt-1 whitespace-normal leading-snug">{char.ability || '（无技能描述）'}</span>
      </span>
    </span>
  )
}

export function Loading({ text = '加载中…' }: { text?: string }) {
  return <p className="text-center text-gray-500 py-10">{text}</p>
}

export function ErrorMsg({ error }: { error: unknown }) {
  const msg = error instanceof Error ? error.message : String(error)
  return <div className="flash-msg flash-error my-4">出错了:{msg}</div>
}
