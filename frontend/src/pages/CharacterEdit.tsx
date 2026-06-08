import { useEffect, useState } from 'react'
import { useNavigate, useParams, Link } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/client'
import { ROUTES, TYPE_LABELS, TYPE_ORDER, imageUrl } from '../lib/constants'
import { Loading, ErrorMsg } from '../components/ui'
import { useAdminPassword } from '../components/AdminPassword'
import type { CharType } from '../lib/types'

const EMPTY = {
  id: '', name: '', nameEn: '', type: 'townsfolk' as CharType, ability: '',
  image: '', firstNight: null as number | null, otherNights: null as number | null,
  causeDrunk: false, causePoison: false, causeMadness: false,
}

export default function CharacterEdit() {
  const { id } = useParams()
  const isEdit = !!id
  const nav = useNavigate()
  const qc = useQueryClient()
  const admin = useAdminPassword()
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
      })
    }
  }, [charQ.data])

  const save = useMutation({
    mutationFn: (adminPassword: string) =>
      isEdit ? api.updateCharacter(id!, { ...form, adminPassword }) : api.createCharacter({ ...form, adminPassword }),
    onSuccess: (saved) => {
      // 同时刷新列表与该角色详情缓存,避免再次进入编辑看到旧值
      qc.invalidateQueries({ queryKey: ['characters'] })
      qc.setQueryData(['character', saved.id], saved)
      qc.invalidateQueries({ queryKey: ['character', saved.id] })
      nav(ROUTES.characters)
    },
    onError: (e) => { if ((e as Error).message.includes('密码')) admin.clear() },
  })

  const onSave = async () => {
    const pw = await admin.ask()
    if (pw) save.mutate(pw)
  }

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

  const set = (k: keyof typeof form, v: unknown) => setForm((f) => ({ ...f, [k]: v }))

  if (isEdit && charQ.isLoading) return <Loading />
  if (isEdit && charQ.error) return <ErrorMsg error={charQ.error} />

  return (
    <div className="max-w-2xl mx-auto">
      <h1 className="text-xl font-bold mb-4">{isEdit ? '编辑角色' : '新增角色'}</h1>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); onSave() }}>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-sm text-gray-400">ID</label>
            <input className="input mt-1" value={form.id} readOnly={isEdit} placeholder="留空自动生成"
              onChange={(e) => set('id', e.target.value)} />
          </div>
          <div>
            <label className="text-sm text-gray-400">阵营</label>
            <select className="input mt-1" value={form.type} onChange={(e) => set('type', e.target.value)}>
              {TYPE_ORDER.map((t) => <option key={t} value={t}>{TYPE_LABELS[t]}</option>)}
            </select>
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
            {form.image && <img className="char-token" src={imageUrl(form.image)} alt="" />}
            <div className="flex-1 space-y-2">
              <input className="input" placeholder="粘贴图片 URL" value={form.image.startsWith('http') ? form.image : ''} onChange={(e) => set('image', e.target.value)} />
              <div className="flex items-center gap-2">
                <label className="btn btn-ghost cursor-pointer text-sm">
                  <span>🖼️ 上传图片</span>
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && onUpload(e.target.files[0])} />
                </label>
                {uploading && <span className="text-xs text-gray-400">上传中…</span>}
                {!uploading && form.image && !form.image.startsWith('http') && <span className="text-xs text-green-400">✓ 已上传</span>}
              </div>
            </div>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-sm text-gray-400">首夜顺序</label>
            <input className="input mt-1" type="number" value={form.firstNight ?? ''} onChange={(e) => set('firstNight', e.target.value ? Number(e.target.value) : null)} />
          </div>
          <div>
            <label className="text-sm text-gray-400">其他夜晚顺序</label>
            <input className="input mt-1" type="number" value={form.otherNights ?? ''} onChange={(e) => set('otherNights', e.target.value ? Number(e.target.value) : null)} />
          </div>
        </div>
        <div className="flex gap-4">
          <label className="text-sm flex items-center gap-2"><input type="checkbox" checked={form.causeDrunk} onChange={(e) => set('causeDrunk', e.target.checked)} /> 醉酒</label>
          <label className="text-sm flex items-center gap-2"><input type="checkbox" checked={form.causePoison} onChange={(e) => set('causePoison', e.target.checked)} /> 中毒</label>
          <label className="text-sm flex items-center gap-2"><input type="checkbox" checked={form.causeMadness} onChange={(e) => set('causeMadness', e.target.checked)} /> 疯狂</label>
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
