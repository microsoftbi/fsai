import { useEffect, useState } from 'react'
import { api, setToken, getToken } from './api'
import { Icon } from './components/ui'
import { ToastContext } from './components/toast'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Analytics from './pages/Analytics'
import Products from './pages/Products'
import Loans from './pages/Loans'
import Approval from './pages/Approval'
import Contracts from './pages/Contracts'
import Service from './pages/Service'
import Collections from './pages/Collections'
import Users from './pages/Users'

const NAV = [
  { group: '工作台', items: [['dashboard', '工作台', 'dashboard'], ['analytics', '仪表板', 'chart']] },
  { group: '业务办理', items: [['products', '产品设计', 'products'], ['loans', '贷款录入', 'loans'], ['approval', '贷款审批', 'approval'], ['contracts', '合同管理', 'contracts']] },
  { group: '贷后服务', items: [['service', '客户服务', 'service'], ['collections', '催收管理', 'collections']] },
  { group: '系统管理', items: [['users', '用户与权限', 'users']] },
]

const TITLES = {
  dashboard: '工作台', analytics: '仪表板', products: '产品设计', loans: '贷款录入', approval: '贷款审批',
  contracts: '合同管理', service: '客户服务', collections: '催收管理', users: '用户与权限',
}

const PAGES = { dashboard: Dashboard, analytics: Analytics, products: Products, loans: Loans, approval: Approval, contracts: Contracts, service: Service, collections: Collections, users: Users }

export default function App() {
  const [auth, setAuth] = useState(null)   // { user, perms }
  const [booting, setBooting] = useState(true)
  const [view, setView] = useState('dashboard')
  const [toast, setToast] = useState('')
  const [badges, setBadges] = useState({ approval: 0, collections: 0 })

  const showToast = (msg) => {
    setToast(msg)
    window.clearTimeout(window.__toastTimer)
    window.__toastTimer = window.setTimeout(() => setToast(''), 2600)
  }

  useEffect(() => {
    const onUnauthorized = () => setAuth(null)
    window.addEventListener('autofin:unauthorized', onUnauthorized)
    if (getToken()) {
      api.get('/auth/me')
        .then((res) => setAuth(res))
        .catch(() => setAuth(null))
        .finally(() => setBooting(false))
    } else {
      setBooting(false)
    }
    return () => window.removeEventListener('autofin:unauthorized', onUnauthorized)
  }, [])

  useEffect(() => {
    if (!auth) return
    const allowed = NAV.flatMap((g) => g.items.map((i) => i[0])).filter((v) => auth.perms.includes(v))
    if (!allowed.includes(view)) setView(allowed[0] || 'dashboard')
    // 侧边栏角标
    api.get('/dashboard').then((d) => {
      setBadges({ approval: d.pending_approval, collections: d.overdue_count })
    }).catch(() => {})
  }, [auth])

  const go = (v) => {
    if (auth && !auth.perms.includes(v)) return
    setView(v)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  if (booting) return <div className="empty" style={{ paddingTop: 120 }}>加载中…</div>

  if (!auth) {
    return (
      <ToastContext.Provider value={showToast}>
        <Login onLogin={(res) => { setToken(res.token); setAuth({ user: res.user, perms: res.perms }) }} />
        {toast && <div className="toast">{toast}</div>}
      </ToastContext.Provider>
    )
  }

  const Page = PAGES[view]
  const groups = NAV.map((g) => ({ ...g, items: g.items.filter((i) => auth.perms.includes(i[0])) })).filter((g) => g.items.length)

  return (
    <ToastContext.Provider value={showToast}>
      <div className="app">
        <aside className="sidebar">
          <div className="logo">
            <div className="logo-mark">车</div>
            <div className="logo-text"><strong>AutoFin</strong><span>汽车金融系统</span></div>
          </div>
          <nav className="nav">
            {groups.map((g) => (
              <div key={g.group}>
                <div className="nav-title">{g.group}</div>
                {g.items.map(([key, label, icon]) => (
                  <div key={key} className={`nav-item ${view === key ? 'active' : ''}`} onClick={() => go(key)}>
                    <Icon name={icon} />
                    {label}
                    {key === 'approval' && badges.approval > 0 && <span className="nav-badge">{badges.approval}</span>}
                    {key === 'collections' && badges.collections > 0 && <span className="nav-badge">{badges.collections}</span>}
                  </div>
                ))}
              </div>
            ))}
          </nav>
          <div className="sidebar-foot">v1.0 · FastAPI + SQLite</div>
        </aside>
        <div className="main">
          <header className="topbar">
            <div className="crumb">汽车金融 / <b>{TITLES[view]}</b></div>
            <div className="top-search">
              <Icon name="search" size={14} />
              <input placeholder="搜索客户、合同号、申请单…" />
            </div>
            <button className="icon-btn" title="消息"><span className="dot" /><Icon name="bell" /></button>
            <div className="user">
              <div className="avatar">{auth.user.name[0]}</div>
              <div className="user-meta">
                <strong>{auth.user.name}</strong>
                <span>{auth.user.role}</span>
              </div>
              <button className="btn sm ghost" onClick={() => { setToken(''); setAuth(null) }}>退出</button>
            </div>
          </header>
          <div className="content">
            <div className="view">
              <Page key={view} user={auth.user} perms={auth.perms} go={go} />
            </div>
          </div>
        </div>
      </div>
      {toast && <div className="toast">{toast}</div>}
    </ToastContext.Provider>
  )
}
