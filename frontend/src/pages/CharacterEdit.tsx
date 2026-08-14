import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, Link } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/client'
import { ROUTES, TAG_LABELS, TAG_ORDER, FACTION_OPTIONS, imageUrl } from '../lib/constants'
import { Loading, ErrorMsg } from '../components/ui'
import { Select } from '../components/Select'
import { inferTags, EMPTY_TAGS } from '../lib/tags'
import type { CharType, TagKey } from '../lib/types'

const EMPTY = {
  id: '', name: '', nameEn: '', type: 'townsfolk' as CharType, ability: '',
  image: '', firstNight: null as number | null, otherNights: null as number | null,
  causeDrunk: false, causePoison: false, causeMadness: false,
  tags: { ...EMPTY_TAGS }, customTags: [] as string[],
}

export default function CharacterEdit() {
  const { id } = useParams()
  const isEdit = !!id
  const nav = useNavigate()
  const qc = useQueryClient()
  const [form, setForm] = useState({ ...EMPTY })
  const [uploading, setUploading] = useState(false)

  const charQ = useQuery({ queryKey: ['character', id], queryFn: () => api.getCharacter(id!), enabled: isEdit })

  useEffect(() => {
    if (charQ.data) {
      const c = charQ.data
      setForm({
        id: c.id, name: c.name, nameEn: c.nameEn ?? '', type: c.type, ability: c.ability ?? '',
        image: c.image ?? '', firstNight: c.firstNight, otherNights: c.otherNights,
        causeDrunk: c.causeDrunk, causePoison: c.causePoison, causeMadness: c.causeMadness ?? false,
        tags: { ...EMPTY_TAGS, ...(c.tags ?? {}) }, customTags: c.customTags ?? [],
      })
    }
  }, [charQ.data])

  const save = useMutation({
    mutationFn: () => isEdit ? api.updateCharacter(id!, form) : api.createCharacter(form),
    onSuccess: (saved) => {
      // 同时刷新列表与该角色详情缓存,避免再次进入编辑看到旧值
      qc.invalidateQueries({ queryKey: ['characters'] })
      qc.setQueryData(['character', saved.id], saved)
      qc.invalidateQueries({ queryKey: ['character', saved.id] })
      nav(ROUTES.characters)
    },
    onError: (e) => alert((e as Error).message),
  })

  const onUpload = async (file: File) => {
    setUploading(true)
    try {
      const { filename } = await api.uploadFile(file)
      setForm((f) => ({ ...f, image: filename }))
    } catch (e) {
      alert((e as Error).message)
    } finally {
      setUploading(false)
    }
  }

  // 全页监听粘贴:贴入截图 → 直接当作角色图标上传(只处理图片,粘贴文字不受影响)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items
      if (!items) return
      for (const it of items) {
        if (it.type.startsWith('image/')) {
          const blob = it.getAsFile()
          if (blob) {
            e.preventDefault()
            const ext = (blob.type.split('/')[1] || 'png').replace('jpeg', 'jpg')
            onUpload(new File([blob], `paste-${blob.size}.${ext}`, { type: blob.type || 'image/png' }))
          }
          return
        }
      }
    }
    document.addEventListener('paste', onPaste)
    return () => document.removeEventListener('paste', onPaste)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const set = (k: keyof typeof form, v: unknown) => setForm((f) => ({ ...f, [k]: v }))

  // 标签:内置标签(9个布尔)与自定义标签统一为可点亮药丸
  const [tagInput, setTagInput] = useState('')
  const [customUniverse, setCustomUniverse] = useState<string[]>([])  // 所有可选自定义标签(全站已有 + 本角色 + 新加)
  const allCharsQ = useQuery({ queryKey: ['characters'], queryFn: () => api.listCharacters() })
  const allCustomTags = useMemo(
    () => Array.from(new Set((allCharsQ.data ?? []).flatMap((c) => c.customTags ?? []))).sort(),
    [allCharsQ.data],
  )
  // 全站已有自定义标签 + 当前角色已有 → 并入候选(去重),作为药丸列表
  useEffect(() => {
    setCustomUniverse((prev) => Array.from(new Set([...prev, ...allCustomTags, ...(charQ.data?.customTags ?? [])])))
  }, [allCustomTags, charQ.data])
  const toggleTag = (k: TagKey) => setForm((f) => ({ ...f, tags: { ...f.tags, [k]: !f.tags[k] } }))
  const applyInferred = () => setForm((f) => ({ ...f, tags: inferTags(f.ability) }))
  const toggleCustom = (t: string) => setForm((f) => ({ ...f, customTags: f.customTags.includes(t) ? f.customTags.filter((x) => x !== t) : [...f.customTags, t] }))
  const addCustom = (t: string) => {
    const v = t.trim()
    if (!v) return
    setCustomUniverse((u) => (u.includes(v) ? u : [...u, v]))
    setForm((f) => (f.customTags.includes(v) ? f : { ...f, customTags: [...f.customTags, v] }))
    setTagInput('')
  }

  if (isEdit && charQ.isLoading) return <Loading />
  if (isEdit && charQ.error) return <ErrorMsg error={charQ.error} />

  return (
    <div className="max-w-2xl mx-auto">
      <h1 className="text-xl font-bold mb-4">{isEdit ? '编辑角色' : '新增角色'}</h1>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate() }}>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-sm text-gray-400">ID</label>
            <input className="input mt-1" value={form.id} readOnly={isEdit} placeholder="留空自动生成"
              onChange={(e) => set('id', e.target.value)} />
          </div>
          <div>
            <label className="text-sm text-gray-400 block mb-1">阵营</label>
            <Select<CharType> value={form.type} options={FACTION_OPTIONS} onChange={(t) => set('type', t)} full />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-sm text-gray-400">中文名 *</label>
            <input className="input mt-1" required value={form.name} onChange={(e) => set('name', e.target.value)} data-testid="char-name-input" />
          </div>
          <div>
            <label className="text-sm text-gray-400">英文名</label>
            <input className="input mt-1" value={form.nameEn} onChange={(e) => set('nameEn', e.target.value)} />
          </div>
        </div>
        <div>
          <label className="text-sm text-gray-400">能力描述</label>
          <textarea className="input mt-1 h-24" value={form.ability} onChange={(e) => set('ability', e.target.value)} />
        </div>
        <div>
          <label className="text-sm text-gray-400">Token 图片</label>
          <div className="flex items-center gap-3 mt-1">
            {form.image
              ? <img className="char-token" src={imageUrl(form.image)} alt="" />
              : <div className="char-token flex items-center justify-center text-[10px] text-gray-500 text-center leading-tight border-dashed">粘贴<br/>截图</div>}
            <div className="flex-1 space-y-2">
              <input className="input" placeholder="粘贴图片 URL" value={form.image.startsWith('http') ? form.image : ''} onChange={(e) => set('image', e.target.value)} />
              <div className="flex items-center gap-2 flex-wrap">
                <label className="btn btn-ghost cursor-pointer text-sm">
                  <span>🖼️ 上传图片</span>
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && onUpload(e.target.files[0])} />
                </label>
                {form.image && <button type="button" className="btn btn-ghost text-sm" onClick={() => set('image', '')}>清除</button>}
                {uploading && <span className="text-xs text-gray-400">上传中…</span>}
                {!uploading && form.image && !form.image.startsWith('http') && <span className="text-xs text-green-400">✓ 已设置</span>}
              </div>
              <p className="text-xs text-gray-500">💡 直接截图后按 <kbd className="px-1 bg-[#2a2a3e] rounded">Ctrl/⌘ + V</kbd> 粘贴,即可设为图标。</p>
            </div>
          </div>
        </div>
        <div className="flex gap-4">
          <label className="text-sm flex items-center gap-2"><input type="checkbox" checked={form.causeDrunk} onChange={(e) => set('causeDrunk', e.target.checked)} /> 醉酒</label>
          <label className="text-sm flex items-center gap-2"><input type="checkbox" checked={form.causePoison} onChange={(e) => set('causePoison', e.target.checked)} /> 中毒</label>
          <label className="text-sm flex items-center gap-2"><input type="checkbox" checked={form.causeMadness} onChange={(e) => set('causeMadness', e.target.checked)} /> 疯狂</label>
        </div>

        {/* 能力标签:内置(蓝)+ 自定义(绿)统一为可点亮药丸 */}
        <div>
          <div className="flex items-center gap-2 mb-1 flex-wrap">
            <label className="text-sm text-gray-400">能力标签</label>
            <span className="text-xs text-gray-600">点亮 = 该角色具备;用于角色库筛选</span>
            <button type="button" className="btn btn-ghost text-xs ml-auto" onClick={applyInferred} title="按当前技能文字重新推断(只覆盖内置标签)">🔄 按技能自动推断</button>
          </div>
          <div className="flex flex-wrap gap-1">
            {TAG_ORDER.map((k) => (
              <button key={k} type="button" onClick={() => toggleTag(k)}
                className="text-xs px-2 py-1 rounded-full transition-colors"
                style={{ border: '1px solid #555', color: form.tags[k] ? '#fff' : '#999', background: form.tags[k] ? '#4f46e5' : 'transparent' }}>
                {TAG_LABELS[k]}
              </button>
            ))}
            {customUniverse.map((t) => {
              const active = form.customTags.includes(t)
              return (
                <button key={t} type="button" onClick={() => toggleCustom(t)} data-testid="custom-tag-pill"
                  className="text-xs px-2 py-1 rounded-full transition-colors"
                  style={{ border: '1px solid #10b981', color: active ? '#fff' : '#6ee7b7', background: active ? '#059669' : 'transparent' }}>
                  {t}
                </button>
              )
            })}
          </div>
          <div className="flex gap-2 mt-2">
            <input className="input flex-1" placeholder="自定义标签:输入后回车加入(如「很强」),会以绿色药丸出现" value={tagInput} data-testid="custom-tag-input"
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addCustom(tagInput) } }} />
            <button type="button" className="btn btn-ghost" onClick={() => addCustom(tagInput)}>添加标签</button>
          </div>
        </div>

        {save.error && <p className="flash-msg flash-error">{(save.error as Error).message}</p>}
        <div className="flex gap-3 pt-2">
          <button type="submit" className="btn btn-primary flex-1" disabled={save.isPending}>{save.isPending ? '保存中…' : '保存'}</button>
          <Link to={ROUTES.characters} className="btn btn-ghost flex-1">取消</Link>
        </div>
      </form>
    </div>
  )
}
