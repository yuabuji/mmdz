// server.js - 茂名搭子 v2 后端 API
const express = require('express')
const bcrypt = require('bcryptjs')
const { createClient } = require('@supabase/supabase-js')
const path = require('path')
const fs = require('fs')

const app = express()
app.use(express.json())

// ===== Supabase 管理端客户端 =====
const SUPABASE_URL = 'https://evltmeyeyrsdixpjjlhe.supabase.co'
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImV2bHRtZXlleXJzZGl4cGpqbGhlIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3ODA4NTA5MywiZXhwIjoyMDkzNjYxMDkzfQ.MGyVSYHnTJ5lP-WL9oru7QfYeZi5RizSylQUKpoNDU'
const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY)

// ===== 静态文件（生产环境）=====
const distPath = path.join(__dirname, 'dist')
if (fs.existsSync(distPath)) {
  app.use(express.static(distPath))
}

// ===== 工具函数：密码哈希 =====
function hashPassword(str) {
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) - hash) + str.charCodeAt(i)
    hash = hash & hash
  }
  return 'h' + Math.abs(hash).toString(36) + str.length
}

// ===== 认证 API =====
app.post('/api/auth/register', async (req, res) => {
  const { username, password, nickname } = req.body
  if (!username || !password) {
    return res.status(400).json({ success: false, error: '用户名和密码必填' })
  }
  // 检查用户名
  const { data: existing } = await supabase
    .from('users')
    .select('id')
    .eq('username', username)
    .maybeSingle()
  if (existing) {
    return res.status(409).json({ success: false, error: '用户名已存在' })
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
  if (error) return res.status(500).json({ success: false, error: error.message })
  const { password: _, ...user } = data
  res.json({ success: true, user })
})

app.post('/api/auth/login', async (req, res) => {
  const { username, password } = req.body
  if (!username || !password) {
    return res.status(400).json({ success: false, error: '用户名和密码必填' })
  }
  const { data, error } = await supabase
    .from('users')
    .select('*')
    .eq('username', username)
    .eq('password', hashPassword(password))
    .single()
  if (error || !data) {
    return res.status(401).json({ success: false, error: '用户名或密码错误' })
  }
  if (data.is_banned) {
    return res.status(403).json({ success: false, error: '账号已被封禁' })
  }
  const { password: _, ...user } = data
  res.json({ success: true, user })
})

app.post('/api/user/change-password', async (req, res) => {
  const { userId, oldPassword, newPassword } = req.body
  const { data: user } = await supabase
    .from('users')
    .select('password')
    .eq('id', userId)
    .single()
  if (!user || user.password !== oldPassword) {
    return res.status(400).json({ success: false, error: '原密码错误' })
  }
  const { error } = await supabase
    .from('users')
    .update({ password: newPassword })
    .eq('id', userId)
  if (error) return res.status(500).json({ success: false, error: error.message })
  res.json({ success: true })
})

// ===== 用户 API =====
app.get('/api/users/:id', async (req, res) => {
  const { data, error } = await supabase
    .from('users')
    .select('id, username, nickname, avatar, bio, points, status, role, club_id, created_at')
    .eq('id', req.params.id)
    .single()
  if (error) return res.status(404).json({ error: '用户不存在' })
  res.json(data)
})

// ===== 活动 API =====
app.get('/api/activities', async (req, res) => {
  const { category, status, creator_id } = req.query
  let query = supabase
    .from('activities')
    .select(`
      *,
      creator:users!activities_creator_id_fkey(id, username, nickname, avatar, status)
    `)
    .order('created_at', { ascending: false })

  if (category && category !== '全部') query = query.eq('category', category)
  if (status) query = query.eq('status', status)
  if (creator_id) query = query.eq('creator_id', creator_id)

  const { data, error } = await query
  if (error) return res.status(500).json({ error: error.message })
  res.json(data || [])
})

app.get('/api/activities/:id', async (req, res) => {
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
    .eq('id', req.params.id)
    .single()
  if (error) return res.status(404).json({ error: '活动不存在' })
  res.json(data)
})

app.post('/api/activities', async (req, res) => {
  const activity = req.body
  const { data, error } = await supabase
    .from('activities')
    .insert([{
      ...activity,
      current_participants: 1,
      status: '招募中',
    }])
    .select()
    .single()
  if (error) return res.status(500).json({ error: error.message })
  res.json(data)
})

app.post('/api/activities/:id/join', async (req, res) => {
  const { userId } = req.body
  const activityId = req.params.id

  // 检查是否已参与
  const { data: existing } = await supabase
    .from('activity_participants')
    .select('id')
    .eq('activity_id', activityId)
    .eq('user_id', userId)
    .maybeSingle()
  if (existing) return res.status(409).json({ error: '您已参与此活动' })

  // 插入参与者
  const { error } = await supabase
    .from('activity_participants')
    .insert([{ activity_id: activityId, user_id: userId }])
  if (error) return res.status(500).json({ error: error.message })

  // 更新人数
  await supabase.rpc('increment_participants', { activity_id: activityId })
  await supabase.from('users').update({ status: '参与活动中' }).eq('id', userId)

  res.json({ success: true })
})

app.post('/api/activities/:id/leave', async (req, res) => {
  const { userId } = req.body
  const activityId = req.params.id

  await supabase
    .from('activity_participants')
    .delete()
    .eq('activity_id', activityId)
    .eq('user_id', userId)

  await supabase.rpc('decrement_participants', { activity_id: activityId })

  const { data: others } = await supabase
    .from('activity_participants')
    .select('id')
    .eq('user_id', userId)
    .limit(1)
  if (!others || others.length === 0) {
    await supabase.from('users').update({ status: '空闲' }).eq('id', userId)
  }

  res.json({ success: true })
})

// ===== 通知 API =====
app.get('/api/notifications/:userId', async (req, res) => {
  const { data, error } = await supabase
    .from('notifications')
    .select('*')
    .eq('user_id', req.params.userId)
    .order('created_at', { ascending: false })
    .limit(50)
  if (error) return res.status(500).json({ error: error.message })
  res.json(data || [])
})

app.patch('/api/notifications/:id/read', async (req, res) => {
  const { error } = await supabase
    .from('notifications')
    .update({ is_read: true })
    .eq('id', req.params.id)
  if (error) return res.status(500).json({ error: error.message })
  res.json({ success: true })
})

// ===== 俱乐部 API =====
app.get('/api/clubs', async (req, res) => {
  const { data, error } = await supabase
    .from('clubs')
    .select('*')
    .order('created_at', { ascending: false })
  if (error) return res.status(500).json({ error: error.message })
  res.json(data || [])
})

// ===== Health Check =====
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', version: '2.0.0' })
})

// ===== SPA Fallback =====
if (fs.existsSync(distPath)) {
  app.get('*', (req, res) => {
    res.sendFile(path.join(distPath, 'index.html'))
  })
}

const PORT = process.env.PORT || 3000
app.listen(PORT, () => {
  console.log(`茂名搭子 v2 后端运行在端口 ${PORT}`)
})
