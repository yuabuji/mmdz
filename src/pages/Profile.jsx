import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { NavBar, Button, Toast, Dialog } from 'antd-mobile'
import useAuthStore from '../store/authStore'
import { getCurrentUser, getActivities, hashPassword } from '../lib/supabase'
import { api } from '../lib/api'

export default function Profile() {
  const { id } = useParams()
  const navigate = useNavigate()
  const currentUser = useAuthStore(s => s.user)
  const logout = useAuthStore(s => s.logout)
  const updateUserStore = useAuthStore(s => s.updateUser)

  const isSelf = !id || id === currentUser?.id
  const [profileUser, setProfileUser] = useState(null)
  const [userActivities, setUserActivities] = useState([])
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState(false)
  const [editForm, setEditForm] = useState({ nickname: '', bio: '' })
  const [showPwdModal, setShowPwdModal] = useState(false)
  const [pwdForm, setPwdForm] = useState({ old: '', new: '', confirm: '' })

  const targetId = isSelf ? currentUser?.id : id

  useEffect(() => {
    if (!currentUser && isSelf) {
      navigate('/login')
      return
    }
    load()
  }, [targetId])

  async function load() {
    setLoading(true)
    const u = isSelf ? currentUser : await getCurrentUser(targetId)
    setProfileUser(u)
    setEditForm({ nickname: u?.nickname || '', bio: u?.bio || '' })

    if (u) {
      const { data } = await getActivities({ creator_id: u.id })
      setUserActivities(data || [])
    }
    setLoading(false)
  }

  async function handleSaveProfile() {
    await updateUserStore({
      nickname: editForm.nickname.trim(),
      bio: editForm.bio.trim(),
    })
    setEditing(false)
    Toast.show({ content: '保存成功', icon: 'success' })
    load()
  }

  async function handleChangePwd() {
    if (!pwdForm.new || pwdForm.new.length < 6) {
      Toast.show({ content: '新密码至少6位', icon: 'fail' })
      return
    }
    if (pwdForm.new !== pwdForm.confirm) {
      Toast.show({ content: '两次密码不一致', icon: 'fail' })
      return
    }
    // 调用后端 API 修改密码
    const res = await api('/api/user/change-password', {
      method: 'POST',
      body: JSON.stringify({
        userId: currentUser.id,
        oldPassword: hashPassword(pwdForm.old),
        newPassword: hashPassword(pwdForm.new),
      }),
    })

    if (res.success) {
      Toast.show({ content: '密码修改成功', icon: 'success' })
      setShowPwdModal(false)
      setPwdForm({ old: '', new: '', confirm: '' })
    } else {
      Toast.show({ content: res.error || '修改失败', icon: 'fail' })
    }
  }

  function handleLogout() {
    Dialog.confirm({
      title: '退出登录',
      content: '确定要退出登录吗？',
      onConfirm: () => {
        logout()
        navigate('/login')
      },
    })
  }

  if (loading || !profileUser) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="animate-spin text-2xl">⏳</div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50 pb-20">
      <NavBar onBack={() => navigate(-1)} className="bg-white border-b" />

      {/* 头部信息卡 */}
      <div className="bg-gradient-to-r from-blue-500 to-purple-600 px-4 pt-4 pb-12 relative">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-full bg-white/20 backdrop-blur flex items-center justify-center text-white text-3xl font-bold border-2 border-white/50">
            {(profileUser.nickname || profileUser.username)[0]}
          </div>
          <div className="text-white">
            <h2 className="text-xl font-bold">{profileUser.nickname || profileUser.username}</h2>
            <p className="text-sm text-white/70 mt-0.5">@{profileUser.username}</p>
          </div>
        </div>
      </div>

      {/* 数据统计 */}
      <div className="mx-4 -mt-6 bg-white rounded-2xl shadow-sm flex divide-x divide-gray-100 relative z-10">
        {[
          { label: '搭豆', value: profileUser.points || 0 },
          { label: '发布', value: userActivities.length },
          { label: '参与', value: 0 },
          { label: '状态', value: profileUser.status || '空闲' },
        ].map((item, i) => (
          <div key={i} className="flex-1 py-3 text-center">
            <div className="font-bold text-gray-800">{item.value}</div>
            <div className="text-xs text-gray-400 mt-0.5">{item.label}</div>
          </div>
        ))}
      </div>

      {/* 个人简介 */}
      <div className="mx-4 mt-3 bg-white rounded-2xl p-4">
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-sm font-medium text-gray-700">个人简介</h3>
          {isSelf && !editing && (
            <button className="text-xs text-blue-500" onClick={() => setEditing(true)}>编辑</button>
          )}
        </div>
        {editing ? (
          <div className="space-y-2">
            <input
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm"
              placeholder="昵称"
              value={editForm.nickname}
              onChange={e => setEditForm(prev => ({ ...prev, nickname: e.target.value }))}
            />
            <textarea
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm resize-none"
              placeholder="写一点关于你的介绍..."
              rows={2}
              value={editForm.bio}
              onChange={e => setEditForm(prev => ({ ...prev, bio: e.target.value }))}
            />
            <div className="flex gap-2">
              <Button size="small" onClick={() => setEditing(false)}>取消</Button>
              <Button size="small" color="primary" onClick={handleSaveProfile}>保存</Button>
            </div>
          </div>
        ) : (
          <p className="text-sm text-gray-500">
            {profileUser.bio || '这个人很懒，什么都没写～'}
          </p>
        )}
      </div>

      {/* 我发布的活动 */}
      <div className="mx-4 mt-3 bg-white rounded-2xl p-4">
        <h3 className="text-sm font-medium text-gray-700 mb-2">我发布的活动</h3>
        {userActivities.length === 0 ? (
          <p className="text-sm text-gray-400 text-center py-4">还没有发布过活动</p>
        ) : (
          <div className="space-y-2">
            {userActivities.slice(0, 5).map(a => (
              <div
                key={a.id}
                className="flex items-center justify-between py-2 border-b border-gray-50 last:border-0 cursor-pointer"
                onClick={() => navigate(`/activity/${a.id}`)}
              >
                <div>
                  <div className="text-sm font-medium">{a.title}</div>
                  <div className="text-xs text-gray-400">{a.current_participants}/{a.max_participants}人 · {a.status}</div>
                </div>
                <span className="text-xs text-gray-300">›</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 操作按钮（仅自己可见） */}
      {isSelf && (
        <div className="mx-4 mt-3 space-y-2">
          <Button
            block
            onClick={() => setShowPwdModal(true)}
            className="!rounded-xl !h-11 !bg-white !text-gray-700 !border-gray-200"
          >
            🔒 修改密码
          </Button>
          <Button
            block
            color="danger"
            onClick={handleLogout}
            className="!rounded-xl !h-11"
          >
            退出登录
          </Button>
        </div>
      )}

      {/* 修改密码弹窗 */}
      {showPwdModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-5 w-full max-w-sm">
            <h3 className="font-bold text-lg mb-4">修改密码</h3>
            <div className="space-y-3">
              <input
                type="password"
                className="w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm"
                placeholder="当前密码"
                value={pwdForm.old}
                onChange={e => setPwdForm(prev => ({ ...prev, old: e.target.value }))}
              />
              <input
                type="password"
                className="w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm"
                placeholder="新密码（至少6位）"
                value={pwdForm.new}
                onChange={e => setPwdForm(prev => ({ ...prev, new: e.target.value }))}
              />
              <input
                type="password"
                className="w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm"
                placeholder="确认新密码"
                value={pwdForm.confirm}
                onChange={e => setPwdForm(prev => ({ ...prev, confirm: e.target.value }))}
              />
            </div>
            <div className="flex gap-3 mt-5">
              <Button block onClick={() => setShowPwdModal(false)} className="!rounded-xl">取消</Button>
              <Button block color="primary" onClick={handleChangePwd} className="!rounded-xl">确认修改</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
