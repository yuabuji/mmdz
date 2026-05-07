// API 基础地址
// 开发环境：代理到 localhost:3000
// 生产环境：使用 Railway 后端地址
const API_BASE = import.meta.env.VITE_API_BASE || ''

export function api(path, options = {}) {
  return fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
  }).then(r => r.json())
}
