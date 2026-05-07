// Supabase 客户端配置
import { createClient } from '@supabase/supabase-js'

const SUPABASE_URL = 'https://evltmeyeyrsdixpjjlhe.supabase.co'
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImV2bHRtZXlleXJzZGl4cGpqbGhlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzgwODUwOTMsImV4cCI6MjA5MzY2MTA5M30.TQFw8FcA51p-US0cqn0PVpX42qzoSX14Z8kqZc7Q-Tk'

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY)

// ========== 认证 API ==========
export async function login(username, password) {
  const { data, error } = await supabase
    .from('users')
    .select('*')
    .eq('username', username)
    .eq('password', hashPassword(password))
    .single()

  if (error || !data) return { user: null, error: '用户名或密码错误' }
  if (data.is_banned) return { user: null, error: '账号已被封禁' }

  // 不返回密码
  const { password: _, ...user } = data
  return { user, error: null }
}

export async function register(username, password, nickname) {
  // 检查用户名是否存在
  const { data: existing } = await supabase
    .from('users')
    .select('id')
    .eq('username', username)
    .maybeSingle()

  if (existing) return { user: null, error: '用户名已存在' }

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

  if (error) return { user: null, error: error.message }

  const { password: _, ...user } = data
  return { user, error: null }
}

export async function getCurrentUser(id) {
  const { data, error } = await supabase
    .from('users')
    .select('*')
    .eq('id', id)
    .single()

  if (error || !data) return null
  const { password: _, ...user } = data
  return user
}

// ========== 活动 API ==========
export async function getActivities(filters = {}) {
  let query = supabase
    .from('activities')
    .select(`
      *,
      creator:users!activities_creator_id_fkey(id, username, nickname, avatar, status)
    `)
    .order('created_at', { ascending: false })

  if (filters.category && filters.category !== '全部') {
    query = query.eq('category', filters.category)
  }
  if (filters.status) {
    query = query.eq('status', filters.status)
  }
  if (filters.creator_id) {
    query = query.eq('creator_id', filters.creator_id)
  }

  const { data, error } = await query
  return { data: data || [], error }
}

export async function getActivity(id) {
  const { data, error } = await supabase
    .from('activities')
    .select(`
      *,
      creator:users!activities_creator_id_fkey(id, username, nickname, avatar, status),
      activity_participants(
        id, user_id, joined_at,
        user:users!activity_participants_user_id_fkey(id, username, nickname, avatar, status)
      )
    `)
    .eq('id', id)
    .single()

  return { data, error }
}

export async function createActivity(activity) {
  const { data, error } = await supabase
    .from('activities')
    .insert([{
      ...activity,
      current_participants: 1,
      status: '招募中',
    }])
    .select()
    .single()

  return { data, error }
}

export async function joinActivity(activityId, userId) {
  // 检查是否已参与
  const { data: existing } = await supabase
    .from('activity_participants')
    .select('id')
    .eq('activity_id', activityId)
    .eq('user_id', userId)
    .maybeSingle()

  if (existing) return { error: '您已参与此活动' }

  // 插入参与者
  const { error } = await supabase
    .from('activity_participants')
    .insert([{ activity_id: activityId, user_id: userId }])

  if (error) return { error: error.message }

  // 更新活动人数
  await supabase.rpc('increment_participants', { activity_id: activityId })

  // 更新用户状态
  await supabase
    .from('users')
    .update({ status: '参与活动中' })
    .eq('id', userId)

  return { error: null }
}

export async function leaveActivity(activityId, userId) {
  const { error } = await supabase
    .from('activity_participants')
    .delete()
    .eq('activity_id', activityId)
    .eq('user_id', userId)

  if (error) return { error: error.message }

  // 更新活动人数
  await supabase.rpc('decrement_participants', { activity_id: activityId })

  // 检查用户是否还参与其他活动
  const { data: otherActivities } = await supabase
    .from('activity_participants')
    .select('id')
    .eq('user_id', userId)
    .limit(1)

  if (!otherActivities || otherActivities.length === 0) {
    await supabase
      .from('users')
      .update({ status: '空闲' })
      .eq('id', userId)
  }

  return { error: null }
}

// ========== 俱乐部 API ==========
export async function getClubs() {
  const { data, error } = await supabase
    .from('clubs')
    .select('*')
    .order('created_at', { ascending: false })
  return { data: data || [], error }
}

export async function getClub(id) {
  const { data, error } = await supabase
    .from('clubs')
    .select(`
      *,
      creator:users!clubs_creator_id_fkey(id, username, nickname, avatar),
      members:club_members(
        id, user_id, role, joined_at,
        user:users!club_members_user_id_fkey(id, username, nickname, avatar)
      )
    `)
    .eq('id', id)
    .single()
  return { data, error }
}

// ========== 通知 API ==========
export async function getNotifications(userId) {
  const { data, error } = await supabase
    .from('notifications')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(50)
  return { data: data || [], error }
}

export async function markNotificationRead(id) {
  const { error } = await supabase
    .from('notifications')
    .update({ is_read: true })
    .eq('id', id)
  return { error }
}

// ========== 工具函数 ==========
export function hashPassword(str) {
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) - hash) + str.charCodeAt(i)
    hash = hash & hash
  }
  return 'h' + Math.abs(hash).toString(36) + str.length
}

export function formatTime(time) {
  const date = new Date(time)
  const now = new Date()
  const diff = now.getTime() - date.getTime()

  if (diff < 60000) return '刚刚'
  if (diff < 3600000) return `${Math.floor(diff / 60000)}分钟前`
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}小时前`

  return date.toLocaleDateString('zh-CN', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })
}

export function getCategoryEmoji(category) {
  const map = {
    '电影': '🎬',
    'KTV': '🎤',
    '运动': '🏃',
    '美食': '🍜',
    '桌游': '🎲',
    '喝酒': '🍺',
    '旅行': '✈️',
    '其他': '📌',
  }
  return map[category] || '📌'
}
