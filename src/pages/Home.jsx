import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import useAuthStore from '../store/authStore'
import { getActivities, getNotifications, formatTime, getCategoryEmoji } from '../lib/supabase'
import { SearchOutline, AddOutline } from 'antd-mobile-icons'
import { TabBar, Badge } from 'antd-mobile'

const CATEGORIES = ['全部', '电影', 'KTV', '运动', '美食', '桌游', '喝酒', '旅行', '其他']

export default function Home() {
  const { user } = useAuthStore()
  const navigate = useNavigate()
  const [activities, setActivities] = useState([])
  const [loading, setLoading] = useState(true)
  const [activeCategory, setActiveCategory] = useState('全部')
  const [searchText, setSearchText] = useState('')
  const [notifCount, setNotifCount] = useState(0)
  const [activeTab, setActiveTab] = useState('home')

  useEffect(() => { loadActivities() }, [activeCategory])
  useEffect(() => {
    if (user) {
      getNotifications(user.id).then(({ data }) => {
        setNotifCount((data || []).filter(n => !n.is_read).length)
      })
    }
  }, [user])

  async function loadActivities() {
    setLoading(true)
    const { data } = await getActivities({ category: activeCategory })
    setActivities(data || [])
    setLoading(false)
  }

  const filtered = searchText
    ? activities.filter(a =>
        a.title.includes(searchText) || a.location.includes(searchText))
    : activities

  return (
    <div className="min-h-screen bg-gray-50 pb-20">
      {/* 顶部渐变区 */}
      <div className="bg-gradient-to-r from-blue-500 to-purple-600 px-4 pt-3 pb-4">
        <div className="flex items-center gap-2">
          <div className="flex-1 bg-white/90 rounded-full px-4 py-2 flex items-center gap-2">
            <SearchOutline className="text-gray-400" />
            <input
              className="flex-1 outline-none text-sm bg-transparent"
              placeholder="搜索活动、地点..."
              value={searchText}
              onChange={e => setSearchText(e.target.value)}
            />
          </div>
        </div>
      </div>

      {/* 分类标签 */}
      <div className="bg-white px-2 py-2 overflow-x-auto whitespace-nowrap border-b flex gap-1">
        {CATEGORIES.map(cat => (
          <button
            key={cat}
            className={`inline-block px-3 py-1 rounded-full text-sm shrink-0 ${
              activeCategory === cat
                ? 'bg-blue-500 text-white'
                : 'bg-gray-100 text-gray-600'
            }`}
            onClick={() => setActiveCategory(cat)}
          >
            {cat === '全部' ? '📋 全部' : `${getCategoryEmoji(cat)} ${cat}`}
          </button>
        ))}
      </div>

      {/* 活动列表 */}
      <div className="p-3 space-y-3">
        {loading ? (
          <div className="text-center py-12 text-gray-400">加载中...</div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-12 text-gray-400">
            <div className="text-4xl mb-2">📭</div>
            <p>暂无活动，快来发布一个吧！</p>
          </div>
        ) : (
          filtered.map(activity => (
            <ActivityCard
              key={activity.id}
              activity={activity}
              onClick={() => navigate(`/activity/${activity.id}`)}
            />
          ))
        )}
      </div>

      {/* 发布悬浮按钮 */}
      <button
        className="fixed right-4 bottom-20 w-14 h-14 rounded-full bg-blue-500 text-white text-3xl shadow-lg flex items-center justify-center z-10 active:scale-95"
        onClick={() => navigate('/publish')}
      >+</button>

      {/* 底部 Tab 栏 */}
      <TabBar
        className="fixed bottom-0 left-0 right-0 z-20 border-t bg-white"
        activeKey={activeTab}
        onChange={key => {
          setActiveTab(key)
          if (key === 'profile') navigate('/profile')
        }}
        items={[
          { key: 'home', title: '首页', icon: <span>🏠</span> },
          { key: 'clubs', title: '搭子圈', icon: <span>👥</span> },
          { key: 'publish', title: '发布', icon: <span>➕</span> },
          { key: 'messages', title: '消息', icon: <span>💬</span> },
          { key: 'profile', title: '我的', icon: <span>👤</span> },
        ]}
      />
    </div>
  )
}

function ActivityCard({ activity, onClick }) {
  const max = activity.max_participants || 1
  const curr = activity.current_participants || 0
  const pct = Math.min(100, Math.round((curr / max) * 100))

  return (
    <div
      className="bg-white rounded-2xl p-4 shadow-sm active:scale-[0.98] transition cursor-pointer"
      onClick={onClick}
    >
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs bg-blue-50 text-blue-600 px-2 py-0.5 rounded-full">
          {getCategoryEmoji(activity.category)} {activity.category}
        </span>
        <span className={`text-xs px-2 py-0.5 rounded-full ${
          activity.status === '招募中'
            ? 'bg-green-50 text-green-600'
            : 'bg-gray-100 text-gray-500'
        }`}>
          {activity.status}
        </span>
      </div>

      <h3 className="font-semibold text-base mb-1 line-clamp-1">{activity.title}</h3>

      {activity.description && (
        <p className="text-sm text-gray-500 mb-2 line-clamp-2">{activity.description}</p>
      )}

      <div className="flex items-center gap-3 text-xs text-gray-400 mb-2">
        <span>📍 {activity.location}</span>
        <span>🕐 {formatTime(activity.activity_time)}</span>
      </div>

      <div className="flex items-center gap-2">
        <div className="flex-1 bg-gray-100 rounded-full h-2 overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-blue-400 to-blue-600 rounded-full"
            style={{ width: `${pct}%` }}
          />
        </div>
        <span className="text-xs text-gray-500">{curr}/{max}</span>
      </div>

      {activity.creator && (
        <div className="flex items-center gap-2 mt-2 pt-2 border-t border-gray-50">
          <div className="w-6 h-6 rounded-full bg-gradient-to-br from-blue-400 to-purple-500 flex items-center justify-center text-white text-xs">
            {(activity.creator.nickname || activity.creator.username)[0]}
          </div>
          <span className="text-xs text-gray-500">
            {activity.creator.nickname || activity.creator.username}
          </span>
        </div>
      )}
    </div>
  )
}
