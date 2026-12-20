import { useEffect, useState } from 'react'
import { api } from '../api'
import { Modal, Field } from '../components/ui'
import { useToast } from '../components/toast'

const EMPTY = { username: '', password: '123456', name: '', role: '贷款申请录入员', org: '总部' }

export default function Users({ user }) {
  const toast = useToast()
  const [perm, setPerm] = useState(null)
  const [users, setUsers] = useState([])
  const [modal, setModal] = useState(null)
  const [tab, setTab] = useState('users')

  const load = () => api.get('/users').then(setUsers)
  useEffect(() => {
    api.get('/users/permissions').then(setPerm)
    load()
  }, [])

  const save = async () => {
    if (!modal.username.trim() || !modal.name.trim()) { toast('请填写账号与姓名'); return }
    if (!modal.id && !modal.password) { toast('请设置初始密码'); return }
    try {
      if (modal.id) {
        const body = { name: modal.name, role: modal.role, org: modal.org }
        if (modal.password) body.password = modal.password
        await api.put(`/users/${modal.id}`, body)
        toast('用户已更新')
      } else {
        await api.post('/users', modal)
        toast('用户已创建')
      }
      setModal(null)
      load()
    } catch (e) { toast(e.message) }
  }

  const toggleActive = async (u) => {
    try {
      await api.put(`/users/${u.id}`, { active: !u.active })
      toast(u.active ? '账号已禁用' : '账号已启用')
      load()
    } catch (e) { toast(e.message) }
  }

  const edit = (u) => setModal({ id: u.id, username: u.username, name: u.name, role: u.role, org: u.org, password: '' })

  return (
    <div>
      <div className="page-head">
        <div><h1>用户与权限</h1><p>7 类系统角色与功能权限矩阵，支持按角色分配账号</p></div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button className="btn primary" onClick={() => setModal({ ...EMPTY })}>+ 新建用户</button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 26, borderBottom: '1px solid var(--line)', marginBottom: 16 }}>
        {[['users', '系统用户列表'], ['matrix', '角色权限矩阵']].map(([key, label]) => (
          <div
            key={key}
            onClick={() => setTab(key)}
            style={{
              padding: '8px 2px 10px', cursor: 'pointer', fontSize: 13,
              fontWeight: tab === key ? 650 : 500,
              color: tab === key ? 'var(--brand)' : 'var(--muted)',
              borderBottom: tab === key ? '2px solid var(--brand)' : '2px solid transparent',
              marginBottom: -1,
            }}
          >
            {label}
            {key === 'users' && users.length > 0 && (
              <span className="nav-badge" style={{ marginLeft: 6, background: 'var(--brand)', verticalAlign: '1px' }}>{users.length}</span>
            )}
          </div>
        ))}
      </div>

      {tab === 'matrix' && perm && (
        <div className="card" style={{ marginBottom: 14 }}>
          <div className="card-head"><h3>角色权限矩阵</h3><span className="hint">✓ 表示该角色具备对应模块的操作权限</span></div>
          <table>
            <thead>
              <tr>
                <th>角色</th>
                {Object.keys(perm.modules).filter((m) => m !== 'dashboard' && m !== 'analytics').map((m) => <th key={m}>{perm.modules[m]}</th>)}
              </tr>
            </thead>
            <tbody>
              {perm.matrix.map((row) => (
                <tr key={row.role}>
                  <td><b>{row.role}</b></td>
                  {Object.keys(perm.modules).filter((m) => m !== 'dashboard' && m !== 'analytics').map((m) => (
                    <td key={m} style={row[m] ? { color: 'var(--ok)' } : { color: 'var(--muted)' }}>{row[m] ? '✓' : '—'}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'users' && (
      <div className="card">
        <div className="card-head"><h3>系统用户列表</h3><span className="hint">共 {users.length} 个账号</span></div>
        <table>
          <thead><tr><th>姓名</th><th>账号</th><th>所属机构</th><th>角色</th><th>状态</th><th>最近登录</th><th>操作</th></tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td>{u.name}</td>
                <td className="mono">{u.username}</td>
                <td>{u.org}</td>
                <td><span className="tag info">{u.role}</span></td>
                <td>{u.active ? <span className="tag ok">启用</span> : <span className="tag gray">禁用</span>}</td>
                <td>{u.last_login || '—'}</td>
                <td>
                  <button className="btn sm link" onClick={() => edit(u)}>编辑</button>
                  {u.id !== user.id && (
                    <button className="btn sm link" onClick={() => toggleActive(u)}>{u.active ? '禁用' : '启用'}</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}

      {modal && (
        <Modal
          title={modal.id ? '编辑用户' : '新建用户'}
          width={560}
          onClose={() => setModal(null)}
          footer={(
            <>
              <button className="btn" onClick={() => setModal(null)}>取消</button>
              <button className="btn primary" onClick={save}>保存</button>
            </>
          )}
        >
          <div className="form-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
            <Field label="账号" required>
              <input className="input" value={modal.username} disabled={!!modal.id} onChange={(e) => setModal({ ...modal, username: e.target.value })} />
            </Field>
            <Field label="姓名" required>
              <input className="input" value={modal.name} onChange={(e) => setModal({ ...modal, name: e.target.value })} />
            </Field>
            <Field label="角色" required>
              <select className="input" value={modal.role} onChange={(e) => setModal({ ...modal, role: e.target.value })}>
                {(perm?.roles || []).map((r) => <option key={r}>{r}</option>)}
              </select>
            </Field>
            <Field label="所属机构">
              <input className="input" value={modal.org} onChange={(e) => setModal({ ...modal, org: e.target.value })} />
            </Field>
            <Field label={modal.id ? '重置密码（留空则不修改）' : '初始密码'} required={!modal.id}>
              <input className="input" type="text" value={modal.password} onChange={(e) => setModal({ ...modal, password: e.target.value })} placeholder="至少 6 位" />
            </Field>
          </div>
        </Modal>
      )}
    </div>
  )
}
