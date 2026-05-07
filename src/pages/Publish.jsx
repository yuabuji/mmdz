import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { NavBar, Button, Toast, Input, TextArea } from 'antd-mobile'
import useAuthStore from '../store/authStore'
import { createActivity } from '../lib/supabase'

const CATEGORIES = ['电影', 'KTV', '运动', '美食', '桌游', '喝酒', '旅行', '其他']
const FEE_TYPES = ['AA制', '自费', '我请客', '男士请客', '女士免费']

export default function Publish() {
  const navigate = useNavigate()
  const user = useAuthStore(s => s.user)
  const [loading, setLoading] = useState(false)
  const [form, setForm] = useState({
    title: '',
    category: '电影',
    description: '',
    location: '',
    activity_time: '',
    max_participants: 10,
    fee_type: 'AA制',
  })

  function update(key, value) {
    setForm(prev => ({ ...prev, [key]: value }))
  }

  async function handlePublish() {
    if (!user) { navigate('/login'); return }
    if (!form.title.trim()) {
      Toast.show({ content: '请输入活动标题', icon: 'fail' })
      return
    }
    if (!form.location.trim()) {
      Toast.show({ content: '请输入活动地点', icon: 'fail' })
      return
    }
    if (!form.activity_time) {
      Toast.show({ content: '请选择活动时间', icon: 'fail' })
      return
    }

    setLoading(true)
    const { data, error } = await createActivity({
      ...form,
      title: form.title.trim(),
      location: form.location.trim(),
      creator_id: user.id,
      status: '招募中',
    })
    setLoading(false)

    if (error) {
      Toast.show({ content: '发布失败：' + error.message, icon: 'fail' })
      return
    }
    Toast.show({ content: '发布成功！', icon: 'success' })
    navigate(`/activity/${data.id}`)
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <NavBar onBack={() => navigate(-1)} className="bg-white border-b">
        发布活动
      </NavBar>

      <div className="p-4 space-y-4">
        {/* 标题 */}
        <div className="bg-white rounded-2xl p-4">
          <label className="text-sm text-gray-500 mb-1 block">活动标题 *</label>
          <input
            className="w-full outline-none text-lg font-medium"
            placeholder="给你的活动起个名字"
            value={form.title}
            onChange={e => update('title', e.target.value)}
            maxLength={50}
          />
        </div>

        {/* 分类选择 */}
        <div className="bg-white rounded-2xl p-4">
          <label className="text-sm text-gray-500 mb-2 block">活动分类 *</label>
          <div className="flex flex-wrap gap-2">
            {CATEGORIES.map(cat => (
              <button
                key={cat}
                className={`px-3 py-1.5 rounded-full text-sm ${
                  form.category === cat
                    ? 'bg-blue-500 text-white'
                    : 'bg-gray-100 text-gray-600'
                }`}
                onClick={() => update('category', cat)}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* 地点 & 时间 */}
        <div className="bg-white rounded-2xl p-4 space-y-3">
          <div>
            <label className="text-sm text-gray-500 mb-1 block">活动地点 *</label>
            <input
              className="w-full outline-none"
              placeholder="输入具体地点"
              value={form.location}
              onChange={e => update('location', e.target.value)}
            />
          </div>
          <div className="border-t pt-3">
            <label className="text-sm text-gray-500 mb-1 block">活动时间 *</label>
            <input
              type="datetime-local"
              className="w-full outline-none"
              value={form.activity_time}
              onChange={e => update('activity_time', e.target.value)}
            />
          </div>
        </div>

        {/* 人数 & 费用 */}
        <div className="bg-white rounded-2xl p-4">
          <label className="text-sm text-gray-500 mb-2 block">最大人数</label>
          <div className="flex items-center gap-4">
            <button
              className="w-10 h-10 rounded-full bg-gray-100 flex items-center justify-center text-lg font-bold"
              onClick={() => update('max_participants', Math.max(2, form.max_participants - 1))}
            >
              -
            </button>
            <span className="text-xl font-bold w-8 text-center">{form.max_participants}</span>
            <button
              className="w-10 h-10 rounded-full bg-gray-100 flex items-center justify-center text-lg font-bold"
              onClick={() => update('max_participants', Math.min(99, form.max_participants + 1))}
            >
              +
            </button>
            <span className="text-sm text-gray-400 ml-2">人</span>
          </div>

          <div className="mt-3 pt-3 border-t">
            <label className="text-sm text-gray-500 mb-2 block">费用方式</label>
            <div className="flex flex-wrap gap-2">
              {FEE_TYPES.map(fee => (
                <button
                  key={fee}
                  className={`px-3 py-1.5 rounded-full text-sm ${
                    form.fee_type === fee
                      ? 'bg-orange-500 text-white'
                      : 'bg-gray-100 text-gray-600'
                  }`}
                  onClick={() => update('fee_type', fee)}
                >
                  {fee}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* 描述 */}
        <div className="bg-white rounded-2xl p-4">
          <label className="text-sm text-gray-500 mb-1 block">活动详情（可选）</label>
          <textarea
            className="w-full outline-none resize-none text-sm"
            placeholder="详细描述一下你的活动吧..."
            rows={4}
            value={form.description}
            onChange={e => update('description', e.target.value)}
            maxLength={500}
          />
          <div className="text-right text-xs text-gray-300">{form.description.length}/500</div>
        </div>

        {/* 提交按钮 */}
        <Button
          block
          color="primary"
          size="large"
          loading={loading}
          onClick={handlePublish}
          className="!rounded-xl !text-base !h-12 !mb-8"
        >
          发布活动
        </Button>
      </div>
    </div>
  )
}
