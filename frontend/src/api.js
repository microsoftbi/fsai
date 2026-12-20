let token = localStorage.getItem('autofin_token') || ''

export function setToken(t) {
  token = t || ''
  if (t) localStorage.setItem('autofin_token', t)
  else localStorage.removeItem('autofin_token')
}

export function getToken() {
  return token
}

async function request(method, path, body) {
  const res = await fetch('/api' + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  let data = null
  try {
    data = await res.json()
  } catch (e) {
    data = null
  }
  if (!res.ok) {
    if (res.status === 401) {
      setToken('')
      window.dispatchEvent(new Event('autofin:unauthorized'))
    }
    const detail = data && data.detail
    throw new Error(typeof detail === 'string' ? detail : '请求失败，请稍后重试')
  }
  return data
}

export const api = {
  get: (path) => request('GET', path),
  post: (path, body) => request('POST', path, body === undefined ? {} : body),
  put: (path, body) => request('PUT', path, body),
}
