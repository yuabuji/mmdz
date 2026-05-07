import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { AddOutline, MinusOutline, RightOutline } from 'antd-mobile-icons'
import { NavBar, Button, Toast, Dialog } from 'antd-mobile'
import useAuthStore from '../store/authStore'
import { getActivity, joinActivity, leaveActivity, formatTime, getCategoryEmoji } from '../lib/supabase'

export default function ActivityDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const user = useAuthStore(s => s.user)
  const [activity, setActivity] = useState(null)
  const [loading, setLoading] = useState(true)
  const [actionLoading, setActionLoading] = useState(false)

  const isCreator = user && activity && user.id === activity.creator_id
  const isParticipant = user && activity && activity.activity_participants?.some(p => p.user_id === user.id)

  useEffect(() => { load() }, [id])

  async function load() {
    setLoading(true)
    const { data, error } = await getActivity(id)
    if (error || !data) {
      Toast.show({ content: '活动不存在', icon: 'fail' })
      navigate('/')
      return
    }
    setActivity(data)
    setLoading(false)
  }

  async function handleJoin() {
    if (!user) { navigate('/login'); return }
    setActionLoading(true)
    const { error } = await joinActivity(id, user.id)
    setActionLoading(false)
    if (error) Toast.show({ content: error, icon: 'fail' })
    else { Toast.show({ content: '加入成功！', icon: 'success' }); load() }
  }

  async function handleLeave() {
    if (!user) return
    const result = await Dialog.confirm({
      title: '退出活动',
      content: '确定要退出这个活动吗？',
    })
    if (!result) return
    setActionLoading(true)
    const { error } = await leaveActivity(id, user.id)
    setActionLoading(false)
    if (error) Toast.show({ content: error, icon: 'fail' })
    else { Toast.show({ content: '已退出活动', icon: 'success' }); load() }
  }

  if (loading || !activity) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="animate-spin text-3xl">⏳</div>
      </div>
    )
  }

  const pct = activity.max_participants > 0
    ? Math.min(100, Math.round(activity.current_participants / activity.max_participants * 100))
    : 0

  return (
    <div className="min-h-screen bg-gray-50 pb-20">
      <NavBar onBack={() => navigate(-1)} className="bg-white" />

      {/* 封面图区域 */}
      <div className="h-48 bg-gradient-to-br from-blue-400 via-purple-400 to-pink-400 flex items-center justify-center text-6xl">
        {activity.image_url ? (
          <img src={activity.image_url} alt="" className="w-full h-full object-cover" />
        ) : (
          <span>{getCategoryEmoji(activity.category)}</span>
        )}
      </div>

      <div className="px-4 -mt-6 relative z-10">
        <div className="bg-white rounded-2xl p-4 shadow-sm">
          {/* 标题与分类 */}
          <div className="flex items-start gap-2 mb-2">
            <span className="text-xs bg-blue-50 text-blue-600 px-2 py-0.5 rounded-full whitespace-nowrap mt-0.5">
              {getCategoryEmoji(activity.category)} {activity.category}
            </span>
            <h1 className="text-lg font-bold text-gray-800 leading-snug">{activity.title}</h1>
          </div>

          {/* 信息网格 */}
          <div className="grid grid-cols-2 gap-2 my-3 text-sm">
            <div className="flex items-center gap-1 text-gray-500">
              <span>📍</span>
              <span className="truncate">{activity.location}</span>
            </div>
            <div className="flex items-center gap-1 text-gray-500">
              <span>🕐</span>
              <span>{formatTime(activity.activity_time)}</span>
            </div>
            <div className="flex items-center gap-1 text-gray-500">
              <span>💰</span>
              <span>{activity.fee_type || '自费'}</span>
            </div>
            <div className="flex items-center gap-1 text-gray-500">
              <span>👥</span>
              <span>{activity.current_participants}/{activity.max_participants}</span>
            </div>
          </div>

          {/* 参与进度条 */}
          <div className="flex items-center gap-2 mb-3">
            <div className="flex-1 bg-gray-100 rounded-full h-2 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-blue-400 to-blue-600 rounded-full"
                style={{ width: `${pct}%` }}
              />
            </div>
            <span className="text-xs text-gray-400">{pct}%</span>
          </div>

          {/* 描述 */}
          {activity.description && (
            <div className="border-t pt-3 mt-2">
              <h3 className="text-sm font-medium text-gray-700 mb-1">活动详情</h3>
              <p className="text-sm text-gray-500 whitespace-pre-wrap leading-relaxed">
                {activity.description}
              </p>
            </div>
          )}
        </div>

        {/* 发起人卡片 */}
        {activity.creator && (
          <div className="bg-white rounded-2xl p-4 shadow-sm mt-3 flex items-center gap-3">
            <div className="w-12 h-12 rounded-full bg-gradient-to-br from-blue-400 to-purple-500 flex items-center justify-center text-white font-bold text-lg">
              {(activity.creator.nickname || activity.creator.username)[0]}
            </div>
            <div className="flex-1">
              <div className="font-medium text-gray-800">
                {activity.creator.nickname || activity.creator.username}
              </div>
              <div className="text-xs text-gray-400 mt-0.5">
                搭豆：{activity.creator.points || 0}
              </div>
            </div>
            <RightOutline className="text-gray-300" />
          </div>
        )}

        {/* 参与者列表 */}
        {activity.activity_participants && activity.activity_participants.length > 0 && (
          <div className="bg-white rounded-2xl p-4 shadow-sm mt-3">
            <h3 className="text-sm font-medium text-gray-700 mb-3">
              参与者（{activity.activity_participants.length}）
            </h3>
            <div className="flex flex-wrap gap-2">
              {activity.activity_participants.map(p => (
                <div
                  key={p.id}
                  className="flex items-center gap-1.5 bg-gray-50 rounded-full px-3 py-1"
                >
                  <div className="w-5 h-5 rounded-full bg-gradient-to-br from-blue-300 to-purple-400 flex items-center justify-center text-white text-xs">
                    {p.user ? (p.user.nickname || p.user.username)[0] : '?'}
                  </div>
                  <span className="text-xs text-gray-600">
                    {p.user ? (p.user.nickname || p.user.username) : '未知'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 底部操作栏 */}
      {!isCreator && (
        <div className="fixed bottom-0 left-0 right-0 bg-white border-t px-4 py-3 flex gap-3 z-20">
          {isParticipant ? (
            <Button
              block
              color="danger"
              size="large"
              loading={actionLoading}
              onClick={handleLeave}
              className="!rounded-xl !h-12"
            >
              退出活动
            </Button>
          ) : (
            <Button
              block
              color="primary"
              size="large"
              loading={actionLoading}
              onClick={handleJoin}
              disabled={activity.current_participants >= activity.max_participants}
              className="!rounded-xl !h-12"
            >
              {activity.current_participants >= activity.max_participants ? '已满员' : '立即报名'}
            </Button>
          )}
        </div>
      )}

      {isCreator && (
        <div className="fixed bottom-0 left-0 right-0 bg-white border-t px-4 py-3 z-20">
          <Button
            block
            color="default"
            size="large"
            className="!rounded-xl !h-12 !text-gray-500"
            disabled
          >
            你是发起人
          </Button>
        </div>
      )}
    </div>
  )
}
