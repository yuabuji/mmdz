// Zustand 状态管理
import { create } from 'zustand'
import { supabase, hashPassword } from '../lib/supabase'

const useAuthStore = create((set, get) => ({
  user: null,
  loading: false,
  initialized: false,

  init: async () => {
    const saved = localStorage.getItem('mmdz_user')
    if (saved) {
      try {
        const user = JSON.parse(saved)
        set({ user, initialized: true })
        return
      } catch {
        localStorage.removeItem('mmdz_user')
      }
    }
    set({ initialized: true })
  },

  login: async (username, password) => {
    set({ loading: true })
    const { data, error } = await supabase
      .from('users')
      .select('*')
      .eq('username', username)
      .eq('password', hashPassword(password))
      .single()

    if (error || !data) {
      set({ loading: false })
      return { success: false, error: '用户名或密码错误' }
    }
    if (data.is_banned) {
      set({ loading: false })
      return { success: false, error: '账号已被封禁' }
    }
    set({ user: data, loading: false })
    localStorage.setItem('mmdz_user', JSON.stringify(data))
    return { success: true }
  },

  register: async (username, password, nickname) => {
    set({ loading: true })
    const { data: existing } = await supabase
      .from('users')
      .select('id')
      .eq('username', username)
      .maybeSingle()

    if (existing) {
      set({ loading: false })
      return { success: false, error: '用户名已存在' }
    }

    const { data, error } = await supabase
      .from('users')
      .insert([{
        username,
        password: hashPassword(password),
        nickname: nickname || username,
        points: 0,
        status: '空闲',
        role: 'user',
        is_banned: false,
      }])
      .select()
      .single()

    if (error) {
      set({ loading: false })
      return { success: false, error: error.message }
    }
    set({ user: data, loading: false })
    localStorage.setItem('mmdz_user', JSON.stringify(data))
    return { success: true }
  },

  logout: () => {
    set({ user: null })
    localStorage.removeItem('mmdz_user')
  },

  updateUser: async (updates) => {
    const { user } = get()
    if (!user) return
    const { data, error } = await supabase
      .from('users')
      .update(updates)
      .eq('id', user.id)
      .select()
      .single()
    if (data) {
      set({ user: data })
      localStorage.setItem('mmdz_user', JSON.stringify(data))
    }
  },
}))

export default useAuthStore
