import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { UserOutline, LockOutline, EditSOutline } from 'antd-mobile-icons'
import { NavBar, Button, Toast } from 'antd-mobile'
import useAuthStore from '../store/authStore'

export default function Register() {
  const navigate = useNavigate()
  const register = useAuthStore(s => s.register)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPwd, setConfirmPwd] = useState('')
  const [nickname, setNickname] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleRegister() {
    if (!username.trim() || !password) {
      Toast.show({ content: '请输入用户名和密码', icon: 'fail' })
      return
    }
    if (username.trim().length < 3) {
      Toast.show({ content: '用户名至少3个字符', icon: 'fail' })
      return
    }
    if (password.length < 6) {
      Toast.show({ content: '密码至少6个字符', icon: 'fail' })
      return
    }
    if (password !== confirmPwd) {
      Toast.show({ content: '两次密码不一致', icon: 'fail' })
      return
    }
    setLoading(true)
    const res = await register(username.trim(), password, nickname.trim())
    setLoading(false)
    if (res.success) {
      Toast.show({ content: '注册成功', icon: 'success' })
      navigate('/')
    } else {
      Toast.show({ content: res.error || '注册失败', icon: 'fail' })
    }
  }

  return (
    <div className="min-h-screen bg-white flex flex-col">
      <NavBar onBack={() => navigate(-1)} className="border-b" />

      <div className="flex-1 px-6 py-8">
        {/* Logo */}
        <div className="text-center mb-6">
          <div className="w-20 h-20 mx-auto rounded-2xl bg-gradient-to-br from-green-400 to-blue-500 flex items-center justify-center text-white text-4xl mb-3">
            🎉
          </div>
          <h1 className="text-2xl font-bold text-gray-800">注册账号</h1>
          <p className="text-gray-400 text-sm mt-1">加入茂名搭子大家庭</p>
        </div>

        {/* 表单 */}
        <div className="space-y-3">
          <div className="border border-gray-200 rounded-xl px-4 py-3 flex items-center gap-3">
            <UserOutline className="text-gray-400 text-lg" />
            <input
              className="flex-1 outline-none text-base"
              placeholder="用户名（至少3个字符）"
              value={username}
              onChange={e => setUsername(e.target.value)}
              autoComplete="username"
            />
          </div>

          <div className="border border-gray-200 rounded-xl px-4 py-3 flex items-center gap-3">
            <EditSOutline className="text-gray-400 text-lg" />
            <input
              className="flex-1 outline-none text-base"
              placeholder="昵称（可选）"
              value={nickname}
              onChange={e => setNickname(e.target.value)}
            />
          </div>

          <div className="border border-gray-200 rounded-xl px-4 py-3 flex items-center gap-3">
            <LockOutline className="text-gray-400 text-lg" />
            <input
              className="flex-1 outline-none text-base"
              placeholder="密码（至少6个字符）"
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              autoComplete="new-password"
            />
          </div>

          <div className="border border-gray-200 rounded-xl px-4 py-3 flex items-center gap-3">
            <LockOutline className="text-gray-400 text-lg" />
            <input
              className="flex-1 outline-none text-base"
              placeholder="确认密码"
              type="password"
              value={confirmPwd}
              onChange={e => setConfirmPwd(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleRegister()}
              autoComplete="new-password"
            />
          </div>

          <Button
            block
            color="primary"
            size="large"
            loading={loading}
            onClick={handleRegister}
            className="!rounded-xl !text-base !h-12 !mt-6"
          >
            注册
          </Button>
        </div>

        <div className="text-center mt-6">
          <span className="text-gray-400 text-sm">已有账号？</span>
          <button
            className="text-blue-500 text-sm ml-1 font-medium"
            onClick={() => navigate('/login')}
          >
            去登录
          </button>
        </div>
      </div>
    </div>
  )
}
