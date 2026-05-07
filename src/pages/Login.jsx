import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { EyeInvisibleOutline, EyeOutline, UserOutline, LockOutline } from 'antd-mobile-icons'
import { NavBar, Button, Toast } from 'antd-mobile'
import useAuthStore from '../store/authStore'

export default function Login() {
  const navigate = useNavigate()
  const login = useAuthStore(s => s.login)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPwd, setShowPwd] = useState(false)
  const [loading, setLoading] = useState(false)

  async function handleLogin() {
    if (!username.trim() || !password) {
      Toast.show({ content: '请输入用户名和密码', icon: 'fail' })
      return
    }
    setLoading(true)
    const res = await login(username.trim(), password)
    setLoading(false)
    if (res.success) {
      Toast.show({ content: '登录成功', icon: 'success' })
      navigate('/')
    } else {
      Toast.show({ content: res.error || '登录失败', icon: 'fail' })
    }
  }

  return (
    <div className="min-h-screen bg-white flex flex-col">
      <NavBar onBack={() => navigate(-1)} className="border-b" />

      <div className="flex-1 px-6 py-8">
        {/* Logo */}
        <div className="text-center mb-8">
          <div className="w-20 h-20 mx-auto rounded-2xl bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center text-white text-4xl mb-3">
            🤝
          </div>
          <h1 className="text-2xl font-bold text-gray-800">茂名搭子</h1>
          <p className="text-gray-400 text-sm mt-1">找到你的活动搭子</p>
        </div>

        {/* 表单 */}
        <div className="space-y-4">
          <div className="border border-gray-200 rounded-xl px-4 py-3 flex items-center gap-3">
            <UserOutline className="text-gray-400 text-lg" />
            <input
              className="flex-1 outline-none text-base"
              placeholder="用户名"
              value={username}
              onChange={e => setUsername(e.target.value)}
              autoComplete="username"
            />
          </div>

          <div className="border border-gray-200 rounded-xl px-4 py-3 flex items-center gap-3">
            <LockOutline className="text-gray-400 text-lg" />
            <input
              className="flex-1 outline-none text-base"
              placeholder="密码"
              type={showPwd ? 'text' : 'password'}
              value={password}
              onChange={e => setPassword(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleLogin()}
              autoComplete="current-password"
            />
            <button onClick={() => setShowPwd(!showPwd)} className="text-gray-400">
              {showPwd ? <EyeInvisibleOutline /> : <EyeOutline />}
            </button>
          </div>

          <Button
            block
            color="primary"
            size="large"
            loading={loading}
            onClick={handleLogin}
            className="!rounded-xl !text-base !h-12"
          >
            登录
          </Button>
        </div>

        <div className="text-center mt-6">
          <span className="text-gray-400 text-sm">还没有账号？</span>
          <button
            className="text-blue-500 text-sm ml-1 font-medium"
            onClick={() => navigate('/register')}
          >
            立即注册
          </button>
        </div>
      </div>
    </div>
  )
}
