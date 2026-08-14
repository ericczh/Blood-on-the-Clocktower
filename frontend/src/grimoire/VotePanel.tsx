import { useEffect, useRef, useState } from 'react'
import type { Character, Nomination, Seat } from '../lib/types'

/** 过半所需票数:存活人数的一半向上取整(与官方一致,旅行者放逐同规则)。 */
export function majorityOf(seats: Seat[]): number {
  return Math.ceil(seats.filter((s) => s.alive).length / 2)
}

/** 计票顺序:从被提名者的下一位开始绕一圈。 */
export function voteOrder(seats: Seat[], nomineeId: number): Seat[] {
  const i = seats.findIndex((s) => s.id === nomineeId)
  if (i < 0) return seats
  return [...seats.slice(i + 1), ...seats.slice(0, i + 1)]
}

/** 座位是否还能改票 —— 计票转过去之后就锁住了。 */
export function canChangeVote(seats: Seat[], nom: Nomination, seatId: number): boolean {
  const order = voteOrder(seats, nom.nominee)
  const idx = order.findIndex((s) => s.id === seatId)
  return idx >= nom.lockedVote
}

export function VotePanel({ seats, nomination, charMap, votingSpeed, onPatch, onFinish, onCancel }: {
  seats: Seat[]
  nomination: Nomination
  charMap: Map<string, Character>
  votingSpeed: number
  onPatch: (n: Nomination) => void
  onFinish: (accepted: boolean) => void
  onCancel: () => void
}) {
  const order = voteOrder(seats, nomination.nominee)
  const majority = majorityOf(seats)
  const count = nomination.votes.length
  const nameOf = (id: number) => {
    const s = seats.find((x) => x.id === id)
    if (!s) return `${id}号`
    const c = s.characterId ? charMap.get(s.characterId) : undefined
    return s.playerName || c?.name || `${id}号`
  }
  const isTraveller = (() => {
    const s = seats.find((x) => x.id === nomination.nominee)
    const c = s?.characterId ? charMap.get(s.characterId) : undefined
    return c?.type === 'traveller'
  })()

  // 自动转圈计票:每 votingSpeed 毫秒锁定下一位
  const patchRef = useRef(onPatch)
  patchRef.current = onPatch
  useEffect(() => {
    if (!nomination.isVoteInProgress) return
    if (nomination.lockedVote >= order.length) {
      patchRef.current({ ...nomination, isVoteInProgress: false })
      return
    }
    const t = setTimeout(() => {
      patchRef.current({ ...nomination, lockedVote: nomination.lockedVote + 1 })
    }, Math.max(300, votingSpeed))
    return () => clearTimeout(t)
  }, [nomination, order.length, votingSpeed])

  const currentVoter = nomination.lockedVote < order.length ? order[nomination.lockedVote] : null

  return (
    <div className="gr-vote">
      <div style={{ fontSize: 13, color: '#bbb' }}>
        <b style={{ color: '#60a5fa' }}>{nameOf(nomination.nominator)}</b> 提名了{' '}
        <b style={{ color: '#f87171' }}>{nameOf(nomination.nominee)}</b>
        <span style={{ color: '#e7c899' }}>（{isTraveller ? '放逐' : '处决'}）</span>
      </div>
      <div className="gr-count">{count} 票</div>
      <div className="gr-major">
        多数是 {majority} 票 · {count >= majority ? '已过半' : `还差 ${majority - count}`}
      </div>
      <div style={{ fontSize: 13, margin: '6px 0', minHeight: 20 }}>
        {currentVoter
          ? <>轮到 <b style={{ color: '#e7c899' }}>{nameOf(currentVoter.id)}</b>（{nomination.lockedVote + 1}/{order.length}）</>
          : '计票已走完一圈'}
      </div>

      <div style={{ display: 'flex', gap: 6, justifyContent: 'center', flexWrap: 'wrap' }}>
        {currentVoter && (
          <>
            <button className="gr-btn primary" onClick={() => onPatch({
              ...nomination,
              votes: nomination.votes.includes(currentVoter.id) ? nomination.votes : [...nomination.votes, currentVoter.id],
              lockedVote: nomination.lockedVote + 1,
            })}>投票</button>
            <button className="gr-btn" onClick={() => onPatch({
              ...nomination,
              votes: nomination.votes.filter((v) => v !== currentVoter.id),
              lockedVote: nomination.lockedVote + 1,
            })}>不投票</button>
          </>
        )}
        <button className="gr-btn" onClick={() => onPatch({ ...nomination, isVoteInProgress: !nomination.isVoteInProgress })}>
          {nomination.isVoteInProgress ? '暂停' : '自动转圈'}
        </button>
        <button className="gr-btn" onClick={() => onPatch({ ...nomination, votes: [], lockedVote: 0, isVoteInProgress: false })}>重置</button>
      </div>

      <div style={{ display: 'flex', gap: 6, justifyContent: 'center', marginTop: 8 }}>
        <button className="gr-btn primary" onClick={() => onFinish(count >= majority)}>结束并记录</button>
        <button className="gr-btn danger" onClick={onCancel}>取消提名</button>
      </div>
      <p style={{ fontSize: 11, color: '#888', marginTop: 6 }}>也可以直接点圆桌上的玩家手动加/减票</p>
    </div>
  )
}

/** 倒计时:每位玩家 N 秒,常用于白天发言。 */
export function Timer({ seconds, onClose }: { seconds: number; onClose: () => void }) {
  const [left, setLeft] = useState(seconds)
  const [running, setRunning] = useState(true)
  useEffect(() => setLeft(seconds), [seconds])
  useEffect(() => {
    if (!running || left <= 0) return
    const t = setTimeout(() => setLeft((v) => v - 1), 1000)
    return () => clearTimeout(t)
  }, [running, left])
  const mm = String(Math.floor(Math.max(0, left) / 60)).padStart(2, '0')
  const ss = String(Math.max(0, left) % 60).padStart(2, '0')
  return (
    <div className="gr-timer">
      <span className="gr-clock-txt" style={{ color: left <= 0 ? '#f87171' : undefined }}>{mm}:{ss}</span>
      <button className="gr-btn" onClick={() => setRunning((v) => !v)}>{running ? '暂停' : '恢复'}</button>
      <button className="gr-btn" onClick={() => { setLeft(seconds); setRunning(true) }}>重新开始</button>
      <button className="gr-btn danger" onClick={onClose}>关闭</button>
    </div>
  )
}
