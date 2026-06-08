import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/client'
import { ROUTES, TYPE_LABELS, TYPE_ORDER } from '../lib/constants'
import { CharToken, Loading, ErrorMsg } from '../components/ui'
import { useAdminPassword } from '../components/AdminPassword'
import type { Character, CharType } from '../lib/types'

const COUNT_TYPES: CharType[] = ['townsfolk', 'outsider', 'minion', 'demon']

export default function ScriptEdit() {
  const { id } = useParams()
  const isEdit = !!id
  const nav = useNavigate()
  const qc = useQueryClient()
  const admin = useAdminPassword()
  const [name, setName] = useState('')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [search, setSearch] = useState('')

  const charsQ = useQuery({ queryKey: ['characters'], queryFn: () => api.listCharacters() })
  const scriptQ = useQuery({ queryKey: ['script', id], queryFn: () => api.getScript(id!), enabled: isEdit })

  useEffect(() => {
    if (scriptQ.data) {
      setName(scriptQ.data.name)
      setSelected(new Set(scriptQ.data.characterIds))
    }
  }, [scriptQ.data])

  const grouped = useMemo(() => {
    const m = new Map<CharType, Character[]>()
    for (const c of charsQ.data ?? []) { const a = m.get(c.type) ?? []; a.push(c); m.set(c.type, a) }
    return m
  }, [charsQ.data])

  const counts = useMemo(() => {
    const m: Record<string, number> = {}
    for (const c of charsQ.data ?? []) if (selected.has(c.id)) m[c.type] = (m[c.type] ?? 0) + 1
    return m
  }, [charsQ.data, selected])

  const visible = (c: Character) => {
    const kw = search.trim().toLowerCase()
    return !kw || c.name.toLowerCase().includes(kw) || (c.nameEn ?? '').toLowerCase().includes(kw)
  }

  const toggle = (cid: string) => setSelected((s) => { const n = new Set(s); n.has(cid) ? n.delete(cid) : n.add(cid); return n })
  const setAllVisible = (on: boolean) => setSelected((s) => {
    const n = new Set(s)
    for (const c of charsQ.data ?? []) if (visible(c)) { on ? n.add(c.id) : n.delete(c.id) }
    return n
  })

  const save = useMutation({
    mutationFn: (adminPassword?: string) => {
      if (isEdit) return api.updateScript(id!, { name, characterIds: [...selected], ...(adminPassword ? { adminPassword } : {}) })
      return api.createScript({ name, characterIds: [...selected] })
    },
    onSuccess: (saved) => {
      qc.invalidateQueries({ queryKey: ['scripts'] })
      qc.setQueryData(['script', saved.id], saved)
      qc.invalidateQueries({ queryKey: ['script', saved.id] })
      nav(ROUTES.scripts)
    },
    onError: (e) => { if ((e as Error).message.includes('密码')) admin.clear() },
  })

  // 锁定板子保存需管理员密码;普通板子直接存
  const onSave = async () => {
    if (isEdit && scriptQ.data?.locked) {
      const pw = await admin.ask()
      if (!pw) return
      save.mutate(pw)
    } else {
      save.mutate(undefined)
    }
  }

  if (charsQ.isLoading || (isEdit && scriptQ.isLoading)) return <Loading />
  if (charsQ.error) return <ErrorMsg error={charsQ.error} />

  return (
    <div className="max-w-5xl mx-auto pb-24">
      <h1 className="text-xl font-bold mb-3">{isEdit ? '编辑板子' : '新建板子'}</h1>

      <input className="input mb-3" placeholder="板子名称" value={name} onChange={(e) => setName(e.target.value)} data-testid="script-name" />

      <div className="card p-3 mb-3 flex flex-wrap items-center gap-3 text-sm sticky top-14 z-10">
        {COUNT_TYPES.map((t) => (
          <span key={t} className={`type-${t}`}>{TYPE_LABELS[t]} {counts[t] ?? 0}</span>
        ))}
        <span className="text-gray-400">共 {selected.size}</span>
        <input className="input flex-1" style={{ minWidth: 140 }} placeholder="搜索角色…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <button className="btn btn-ghost" type="button" onClick={() => setAllVisible(true)}>全选</button>
        <button className="btn btn-ghost" type="button" onClick={() => setAllVisible(false)}>全不选</button>
      </div>

      {TYPE_ORDER.filter((t) => grouped.has(t)).map((t) => {
        const list = grouped.get(t)!.filter(visible)
        if (list.length === 0) return null
        return (
          <section key={t} className="mb-4">
            <h2 className={`text-sm font-bold mb-2 type-${t}`}>{TYPE_LABELS[t]}</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {list.map((c) => (
                <button key={c.id} type="button" onClick={() => toggle(c.id)}
                  className="card p-2 flex gap-2 items-center text-left"
                  style={{ borderColor: selected.has(c.id) ? '#4f46e5' : undefined, background: selected.has(c.id) ? 'rgba(79,70,229,0.15)' : undefined }}
                  data-testid="pick-char">
                  <CharToken char={c} sm />
                  <div className="min-w-0">
                    <div className="text-sm truncate">{c.name}</div>
                    {c.nameEn && <div className="text-xs text-gray-500 truncate">{c.nameEn}</div>}
                  </div>
                </button>
              ))}
            </div>
          </section>
        )
      })}

      {save.error && <p className="flash-msg flash-error my-2">{(save.error as Error).message}</p>}
      <div className="flex gap-3 fixed bottom-0 left-0 right-0 p-4 bg-gradient-to-t from-[#0f0f1a] max-w-5xl mx-auto">
        <button className="btn btn-primary flex-1" disabled={save.isPending || !name} onClick={onSave}>{save.isPending ? '保存中…' : (scriptQ.data?.locked ? '🔒 保存(需管理员)' : '保存板子')}</button>
        <Link to={ROUTES.scripts} className="btn btn-ghost flex-1">取消</Link>
      </div>
    </div>
  )
}
