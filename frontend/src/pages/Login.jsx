import { useState } from 'react'
import { api } from '../api'

const DEMO_ACCOUNTS = [
  ['admin', '超级管理员'],
  ['sunqian', '产品设计专员'],
  ['chenchen', '贷款录入员'],
  ['zhaolei', '贷款审批员'],
  ['wudi', '合同管理员'],
  ['linxue', '客服专员'],
  ['liugang', '催收专员'],
]

export default function Login({ onLogin }) {
  const [username, setUsername] = useState('admin')
  const [password, setPassword] = useState('123456')
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    setErr('')
    setLoading(true)
    try {
      const res = await api.post('/auth/login', { username, password })
      onLogin(res)
    } catch (ex) {
      setErr(ex.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="login-view">
      <div className="login-left">
        <div>
          <div className="logo" style={{ border: 0, padding: 0 }}>
            <div className="logo-mark">车</div>
            <div className="logo-text"><strong>AutoFin 汽车金融系统</strong><span>Auto Finance Platform</span></div>
          </div>
          <h1 style={{ marginTop: 70 }}>从<em>产品设计</em>到<em>贷后催收</em><br />全流程一体化管理</h1>
          <p>覆盖贷款产品配置、贷款申请录入、审批、合同与还款计划、每日扣款、客户服务与逾期催收的完整业务闭环。</p>
          <div className="login-feats">
            <div><b>5</b><span>车型产品线</span></div>
            <div><b>7</b><span>角色权限体系</span></div>
            <div><b>3</b><span>级催收策略</span></div>
            <div><b>24h</b><span>自动扣款巡检</span></div>
          </div>
        </div>
        <div style={{ fontSize: 11, color: '#7f96ba' }}>© 2026 AutoFin · React + FastAPI + SQLite</div>
      </div>
      <div className="login-right">
        <form className="login-box" onSubmit={submit}>
          <h2>欢迎登录</h2>
          <div className="sub">请使用系统账号登录汽车金融业务平台</div>
          <div className="field">
            <label>用户名</label>
            <input className="input" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="请输入用户名" />
          </div>
          <div className="field">
            <label>密码</label>
            <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="请输入密码" />
          </div>
          <button className="btn primary" type="submit" disabled={loading}>{loading ? '登录中…' : '登 录'}</button>
          <div className="err">{err}</div>
          <div className="role-hint">
            <b style={{ color: 'var(--ink)' }}>演示账号（密码均为 123456）：</b>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
              {DEMO_ACCOUNTS.map(([u, role]) => (
                <span key={u} className="radio-pill" style={{ padding: '3px 8px', fontSize: 11 }} onClick={() => { setUsername(u); setPassword('123456') }}>
                  {u} · {role}
                </span>
              ))}
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}
