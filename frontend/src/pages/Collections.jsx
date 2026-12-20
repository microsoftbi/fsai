import { useEffect, useState } from 'react'
import { api } from '../api'
import { Drawer, Tag, Field } from '../components/ui'
import { useToast } from '../components/toast'
import { money, STRATEGY, COLLECTION_STATUS } from '../utils'

const STRATEGY_CARDS = [
  { key: 'sms', title: '短信提醒', desc: '逾期 1–2 天 · 系统自动发送', color: 'var(--warn)', tagStyle: { background: 'var(--warn-soft)', color: 'var(--warn)' }, tip: '策略：发送还款提醒短信，提示逾期金额与还款方式。' },
  { key: 'phone', title: '电话催收', desc: '逾期 3–5 天 · 人工外呼', color: '#e86a0c', tagStyle: { background: '#fff0e3', color: '#e86a0c' }, tip: '策略：客服专员电话联系客户，确认还款意愿与时间。' },
  { key: 'visit', title: '上门催收', desc: '逾期 6–10 天及以上 · 外访', color: 'var(--bad)', tagStyle: { background: 'var(--bad-soft)', color: 'var(--bad)' }, tip: '策略：安排外访人员上门核实并送达催收通知书。' },
]

export default function Collections() {
  const toast = useToast()
  const [tasks, setTasks] = useState([])
  const [current, setCurrent] = useState(null)
  const [method, setMethod] = useState('上门催收')
  const [result, setResult] = useState('客户承诺还款')
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [kw, setKw] = useState('')
  const [strategyFilter, setStrategyFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')

  const load = () => api.get('/collections').then((items) => {
    setTasks(items)
    setCurrent((cur) => (cur ? items.find((t) => t.id === cur.id) || null : null))
  })
  useEffect(() => { load() }, [])

  const open = (t) => {
    setCurrent(t)
    const map = { sms: '短信提醒', phone: '电话催收', visit: '上门催收' }
    setMethod(map[t.strategy] || '电话催收')
    setResult('客户承诺还款')
    setNote('')
  }

  const save = async () => {
    if (!current) return
    setSaving(true)
    try {
      await api.post(`/collections/${current.id}/records`, { method, result, note })
      toast('催收记录已保存')
      setNote('')
      await load()
      setCurrent(null)
    } catch (e) {
      toast(e.message)
    } finally {
      setSaving(false)
    }
  }

  const totalUnpaid = tasks.reduce((s, t) => s + t.unpaid_amount, 0)
  const keyword = kw.trim().toLowerCase()
  const shown = tasks.filter((t) => (
    (!strategyFilter || t.strategy === strategyFilter)
    && (!statusFilter || t.status === statusFilter)
    && (!keyword || [t.task_no, t.customer_name, t.phone, t.assignee].some((v) => String(v || '').toLowerCase().includes(keyword)))
  ))

  return (
    <div>
      <div className="page-head">
        <div><h1>催收管理</h1><p>逾期客户自动流转，按逾期天数分级执行催收策略</p></div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button className="btn" onClick={async () => { await api.get('/collections'); toast('已同步最新逾期状态'); load() }}>刷新逾期状态</button>
        </div>
      </div>

      <div className="grid g3" style={{ marginBottom: 14 }}>
        {STRATEGY_CARDS.map((s) => {
          const n = tasks.filter((t) => t.strategy === s.key).length
          return (
            <div key={s.key} className="card" style={{ padding: '14px 16px', borderLeft: `4px solid ${s.color}` }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div><div style={{ fontWeight: 650 }}>{s.title}</div><div className="sub">{s.desc}</div></div>
                <span className="tag" style={s.tagStyle}>{n} 人</span>
              </div>
              <div className="sub" style={{ marginTop: 10 }}>{s.tip}</div>
            </div>
          )
        })}
      </div>

      <div className="card">
        <div className="card-head">
          <h3>催收任务列表</h3>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <span className="hint">共 {tasks.length} 条逾期任务 · 合计未还 {money(totalUnpaid)}</span>
            <select className="input" style={{ width: 130, height: 30 }} value={strategyFilter} onChange={(e) => setStrategyFilter(e.target.value)}>
              <option value="">全部策略</option>
              {Object.entries(STRATEGY).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
            <select className="input" style={{ width: 120, height: 30 }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="">全部状态</option>
              {Object.entries(COLLECTION_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
            <input
              className="input" style={{ width: 220, height: 30 }}
              value={kw} onChange={(e) => setKw(e.target.value)}
              placeholder="搜索催收单号 / 客户 / 手机号"
            />
          </div>
        </div>
        <table>
          <thead><tr><th>催收单号</th><th>客户</th><th>手机号</th><th>逾期天数</th><th>未还金额</th><th>催收策略</th><th>负责人</th><th>任务状态</th><th>操作</th></tr></thead>
          <tbody>
            {shown.length === 0 && <tr><td colSpan={9} className="empty">{tasks.length === 0 ? '暂无逾期催收任务' : '未找到符合条件的催收任务'}</td></tr>}
            {shown.map((t) => (
              <tr key={t.id}>
                <td className="mono">{t.task_no}</td>
                <td>{t.customer_name}</td>
                <td>{t.phone}</td>
                <td className="overdue">{t.overdue_days} 天</td>
                <td className="num">{money(t.unpaid_amount, 2)}</td>
                <td><Tag map={STRATEGY} value={t.strategy} /></td>
                <td>{t.assignee}</td>
                <td><Tag map={COLLECTION_STATUS} value={t.status} /></td>
                <td><button className="btn sm link" onClick={() => open(t)}>{t.status === 'pending' ? '处理' : '查看'}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {current && (
        <Drawer
          title="催收任务处理"
          onClose={() => setCurrent(null)}
          footer={(
            <>
              <button className="btn" onClick={() => setCurrent(null)}>取消</button>
              <button className="btn primary" disabled={saving} onClick={save}>{saving ? '保存中…' : '保存记录'}</button>
            </>
          )}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
            <div className="avatar">{current.customer_name[0]}</div>
            <div>
              <div style={{ fontWeight: 650, fontSize: 15 }}>{current.customer_name}</div>
              <div className="sub">逾期 {current.overdue_days} 天 · 未还 {money(current.unpaid_amount, 2)}</div>
            </div>
            <span style={{ marginLeft: 'auto' }}><Tag map={STRATEGY} value={current.strategy} /></span>
          </div>

          <div className="section-title">催收策略说明</div>
          <div style={{ padding: 12, border: '1px solid var(--line)', borderRadius: 8, fontSize: 12, color: '#3b4a60', lineHeight: 1.8, marginBottom: 16 }}>
            逾期 2 天内：发送短信提醒；逾期 5 天内：电话催收；逾期 10 天内：安排上门催收。系统根据逾期天数自动匹配并升级策略。
          </div>

          <div className="section-title">催收记录</div>
          {current.records.length === 0 ? <div className="sub" style={{ marginBottom: 16 }}>暂无催收记录</div> : (
            <div className="tl" style={{ marginBottom: 16 }}>
              {current.records.map((r) => (
                <div key={r.id} className={`tl-item ${r.result === '已还款' || r.result === '已发送' ? 'done' : r.result === '拒绝还款' || r.result === '未联系上' ? 'bad' : ''}`}>
                  <div className="t">{r.method} · {r.result}</div>
                  <div className="d">{r.created_at} · {r.operator}{r.note ? ` · ${r.note}` : ''}</div>
                </div>
              ))}
            </div>
          )}

          <div className="section-title" style={{ marginTop: 18 }}>新增催收记录</div>
          <div className="form-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
            <Field label="催收方式">
              <select className="input" value={method} onChange={(e) => setMethod(e.target.value)}>
                {['短信提醒', '电话催收', '上门催收'].map((x) => <option key={x}>{x}</option>)}
              </select>
            </Field>
            <Field label="处理结果">
              <select className="input" value={result} onChange={(e) => setResult(e.target.value)}>
                {['客户承诺还款', '未联系上', '拒绝还款', '已还款'].map((x) => <option key={x}>{x}</option>)}
              </select>
            </Field>
          </div>
          <div className="field" style={{ marginTop: 12 }}>
            <label>备注</label>
            <textarea className="input" style={{ height: 72 }} value={note} onChange={(e) => setNote(e.target.value)} placeholder="记录沟通情况" />
          </div>
        </Drawer>
      )}
    </div>
  )
}
