import { useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api } from '../api/client'
import { Modal } from './Modals'
import type { Edition, GrimoireMeta, ScriptImportResult } from '../api/client'
import type { Script } from '../lib/types'

const LEVELS = ['', '初学者', '入门', '中等', '进阶', '专家']

/** 官方给的难度是 1~5,偶尔是字符串("4")或空。 */
function levelLabel(level: Edition['level']): string {
  const n = Number(level)
  return Number.isFinite(n) && n >= 1 && n <= 5 ? LEVELS[n] : ''
}

/** 官方剧本简介卡片(名字 / 难度 / 人数 / 背景故事 / 剧本简介)。 */
function EditionCard({ ed, script, onPick }: { ed: Edition; script?: Script; onPick: () => void }) {
  const [open, setOpen] = useState(false)
  return (
    <div style={{ border: '1px solid #2f2a22', borderRadius: 10, padding: 10, marginBottom: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <b style={{ color: '#e7c899', fontSize: 15 }}>{ed.name}</b>
        {ed.player_num && <span style={{ fontSize: 12, color: '#999' }}>{ed.player_num}</span>}
        {levelLabel(ed.level) && <span style={{ fontSize: 12, color: '#999' }}>难度：{levelLabel(ed.level)}</span>}
        <span style={{ flex: 1 }} />
        <button className="gr-btn" onClick={() => setOpen((v) => !v)}>剧本简介{open ? ' ▲' : ' ▼'}</button>
        <button className="gr-btn primary" disabled={!script} onClick={onPick} title={script ? '' : '角色库里还没有这个板子'}>
          {script ? '使用' : '未收录'}
        </button>
      </div>
      {open && (
        <div style={{ marginTop: 8, fontSize: 13, color: '#ccc', lineHeight: 1.6 }}>
          {ed.author && <div style={{ color: '#999', marginBottom: 4 }}>作者：{ed.author}</div>}
          {ed.description && <div dangerouslySetInnerHTML={{ __html: ed.description }} />}
          {(ed.additional ?? []).length > 0 && (ed.additional as unknown as { key: string; value: string }[]).map((a, i) => (
            <div key={i} style={{ marginTop: 8 }}>
              <b style={{ color: '#e7c899' }}>{a.key}</b>
              <div dangerouslySetInnerHTML={{ __html: a.value }} />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/**
 * 选择剧本 —— 官方剧本(带简介)、库里的全部板子、以及载入自定义剧本 JSON。
 *
 * 自定义 JSON 走后端解析:能对上的角色复用角色库,对不上的自定义角色顺手录入角色库。
 */
export function ScriptModal({ meta, currentId, onPick, onClose }: {
  meta?: GrimoireMeta
  currentId: string
  onPick: (scriptId: string) => void
  onClose: () => void
}) {
  const [tab, setTab] = useState<'official' | 'all' | 'custom'>('official')
  const [q, setQ] = useState('')
  const scriptsQ = useQuery({ queryKey: ['scripts'], queryFn: () => api.listScripts() })
  const scripts = scriptsQ.data ?? []

  // 官方版本 id(tb/bmr/snv…)与库里板子的对应:先按 id,再按名字里是否含官方名
  const byEdition = useMemo(() => {
    const m = new Map<string, Script>()
    for (const ed of meta?.editions ?? []) {
      const hit = scripts.find((s) => s.id === ed.id) ?? scripts.find((s) => s.name.includes(ed.name))
      if (hit) m.set(ed.id, hit)
    }
    return m
  }, [meta, scripts])

  const kw = q.trim().toLowerCase()
  const filtered = kw ? scripts.filter((s) => s.name.toLowerCase().includes(kw)) : scripts

  return (
    <Modal title="选择剧本" onClose={onClose} wide>
      <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
        <button className={`gr-btn ${tab === 'official' ? 'primary' : ''}`} onClick={() => setTab('official')}>官方剧本</button>
        <button className={`gr-btn ${tab === 'all' ? 'primary' : ''}`} onClick={() => setTab('all')}>全部板子（{scripts.length}）</button>
        <button className={`gr-btn ${tab === 'custom' ? 'primary' : ''}`} onClick={() => setTab('custom')}>载入自定义 剧本/角色</button>
      </div>

      {tab === 'official' && (meta?.editions ?? []).map((ed) => (
        <EditionCard key={ed.id} ed={ed} script={byEdition.get(ed.id)}
          onPick={() => { const s = byEdition.get(ed.id); if (s) onPick(s.id) }} />
      ))}

      {tab === 'all' && (
        <>
          <input className="gr-btn" style={{ width: '100%', marginBottom: 8, padding: '6px 10px' }}
            placeholder="搜索板子…" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
          <div style={{ maxHeight: '54vh', overflowY: 'auto' }}>
            {filtered.map((s) => (
              <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 4px', borderTop: '1px solid #221e1a' }}>
                <span style={{ flex: 1, color: s.id === currentId ? '#e7c899' : undefined }}>
                  {s.name} <span style={{ fontSize: 12, color: '#777' }}>（{s.characterIds.length} 角色）</span>
                </span>
                {s.id === currentId
                  ? <span style={{ fontSize: 12, color: '#e7c899' }}>当前</span>
                  : <button className="gr-btn" onClick={() => onPick(s.id)}>使用</button>}
              </div>
            ))}
            {filtered.length === 0 && <p style={{ textAlign: 'center', color: '#888', padding: 16 }}>没有匹配的板子</p>}
          </div>
        </>
      )}

      {tab === 'custom' && <CustomImport onDone={onPick} />}
    </Modal>
  )
}

function CustomImport({ onDone }: { onDone: (scriptId: string) => void }) {
  const [url, setUrl] = useState('')
  const [text, setText] = useState('')
  const [name, setName] = useState('')
  const [preview, setPreview] = useState<ScriptImportResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  const run = async (fn: () => Promise<ScriptImportResult>) => {
    setBusy(true)
    setErr('')
    try {
      return await fn()
    } catch (e) {
      setErr((e as Error).message)
      return null
    } finally {
      setBusy(false)
    }
  }

  const doPreview = async () => {
    const payload = url.trim() ? { url: url.trim() } : { text }
    const r = await run(() => api.importScript({ ...payload, name: name.trim() || undefined, preview: true }))
    if (r) setPreview(r)
  }

  const doImport = async () => {
    const payload = url.trim() ? { url: url.trim() } : { text }
    const r = await run(() => api.importScript({ ...payload, name: name.trim() || undefined }))
    if (r?.script) onDone(r.script.id)
  }

  return (
    <div style={{ fontSize: 14 }}>
      <p style={{ color: '#999', fontSize: 13, marginBottom: 8 }}>
        支持血染钟楼标准剧本 JSON（官方剧本工具导出的那种）。能对上的角色直接复用角色库，
        自带完整定义的自定义角色会一并录入角色库。
      </p>

      <label style={{ display: 'block', marginBottom: 6 }}>
        <span style={{ color: '#e7c899', fontSize: 12 }}>剧本名（留空则用 JSON 里的 _meta.name）</span>
        <input className="gr-btn" style={{ width: '100%', padding: '6px 10px', marginTop: 3 }}
          value={name} onChange={(e) => setName(e.target.value)} placeholder="自定义剧本名" />
      </label>

      <label style={{ display: 'block', marginBottom: 6 }}>
        <span style={{ color: '#e7c899', fontSize: 12 }}>输入 URL</span>
        <input className="gr-btn" style={{ width: '100%', padding: '6px 10px', marginTop: 3 }}
          value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…/script.json" />
      </label>

      <label style={{ display: 'block', marginBottom: 6 }}>
        <span style={{ color: '#e7c899', fontSize: 12 }}>或粘贴 JSON</span>
        <textarea className="gr-btn" style={{ width: '100%', height: 140, padding: '6px 10px', marginTop: 3, fontFamily: 'monospace', fontSize: 12, resize: 'vertical' }}
          value={text} onChange={(e) => setText(e.target.value)} placeholder='[{"id":"_meta","name":"我的剧本"},"washerwoman","imp"]' />
      </label>

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <button className="gr-btn" disabled={busy} onClick={() => fileRef.current?.click()}>上传 JSON 文件</button>
        <input ref={fileRef} type="file" accept=".json,application/json" style={{ display: 'none' }}
          onChange={async (e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (!f) return
            const r = await run(() => api.importScriptFile(f))
            if (r?.script) onDone(r.script.id)
          }} />
        <button className="gr-btn" disabled={busy || (!url.trim() && !text.trim())} onClick={doPreview}>先看看会导入什么</button>
        <button className="gr-btn primary" disabled={busy || (!url.trim() && !text.trim())} onClick={doImport}>导入并使用</button>
      </div>

      {err && <p style={{ color: '#f87171', marginTop: 8 }}>{err}</p>}

      {preview && (
        <div style={{ marginTop: 10, fontSize: 13, lineHeight: 1.7 }}>
          <div><b style={{ color: '#e7c899' }}>{preview.name}</b>{preview.author ? ` · 作者 ${preview.author}` : ''}</div>
          <div>匹配到角色库已有角色 <b>{preview.matched?.length ?? 0}</b> 个</div>
          <div>将新建自定义角色 <b>{preview.newRoles?.length ?? 0}</b> 个
            {(preview.newRoles?.length ?? 0) > 0 && <span style={{ color: '#999' }}>：{preview.newRoles!.map((r) => r.name).join('、')}</span>}
          </div>
          {(preview.unknown?.length ?? 0) > 0 && (
            <div style={{ color: '#fbbf24' }}>
              无法识别（JSON 里只给了 id、角色库里也没有）：{preview.unknown!.join('、')}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
