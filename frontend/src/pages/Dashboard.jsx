import { useEffect, useState } from 'react'
import { api } from '../api'
import { Icon } from '../components/ui'
import { money, wan } from '../utils'

const FLOW = [
  ['产品设计', '配置车型 / 利率 / 期限', 'products'],
  ['贷款录入', '4S 店提交客户资料', 'loans'],
  ['贷款审批', '合规校验 / 通过或拒绝', 'approval'],
  ['合同管理', '生成合同与还款计划', 'contracts'],
  ['每日扣款', '自动扣款并回写计划', 'contracts'],
  ['客服 / 催收', '咨询应答 · 分级催收', 'collections'],
]

export default function Dashboard({ go, perms }) {
  const [data, setData] = useState(null)

  useEffect(() => {
    api.get('/dashboard').then(setData).catch(() => {})
  }, [])

  if (!data) return <div className="empty">加载中…</div>

  const trend = data.trend || []
  const max = Math.max(...trend.map((t) => t.amount), 1)
  const pts = trend.map((t, i) => {
    const x = 35 + i * (258 / Math.max(trend.length - 1, 1))
    const y = 140 - (t.amount / max) * 110
    return [x, y]
  })
  const line = pts.map((p) => p.join(',')).join(' ')
  const area = `${line} ${pts.length ? `${pts[pts.length - 1][0]},140 ${pts[0][0]},140` : ''}`

  const items = []
  data.pending_approval_items.forEach((a) => items.push({
    title: '贷款申请待审批', who: `${a.customer_name} · ${a.app_no}`,
    tag: a.wait_hours > 24 ? ['超时', 'bad'] : ['审批', 'warn'],
    time: `已等待 ${a.wait_hours} 小时`, danger: a.wait_hours > 24,
    btn: '去处理', action: () => go('approval'), primary: true,
  }))
  data.unsigned_contracts.forEach((c) => items.push({
    title: '合同待签署归档', who: `${c.customer_name} · ${c.contract_no}`,
    tag: ['合同', 'info'], time: '待处理', btn: '查看', action: () => go('contracts'),
  }))
  data.visit_tasks.forEach((t) => items.push({
    title: `逾期 ${t.overdue_days} 天 · 待上门催收`, who: t.customer_name,
    tag: ['催收', 'bad'], time: '需尽快处理', danger: true, btn: '查看', action: () => go('collections'),
  }))

  return (
    <div>
      <div className="page-head">
        <div><h1>工作台</h1><p>{data.date} · 今日待处理事项一览</p></div>
      </div>

      <div className="grid g4" style={{ marginBottom: 14 }}>
        <div className="card kpi">
          <div className="k-top">本月放款金额 <span className="k-icon" style={{ background: 'var(--brand-soft)', color: 'var(--brand)' }}><Icon name="money" size={15} /></span></div>
          <div className="k-val num">¥ {wan(data.month_disbursed)}<span style={{ fontSize: 13, fontWeight: 500 }}>万</span></div>
          <div className="k-sub">当月已放款合同合计</div>
        </div>
        <div className="card kpi">
          <div className="k-top">待审批申请 <span className="k-icon" style={{ background: 'var(--warn-soft)', color: 'var(--warn)' }}><Icon name="clock" size={15} /></span></div>
          <div className="k-val num">{data.pending_approval} <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--muted)' }}>笔</span></div>
          <div className="k-sub">待审批队列实时统计</div>
        </div>
        <div className="card kpi">
          <div className="k-top">今日应扣款 <span className="k-icon" style={{ background: 'var(--ok-soft)', color: 'var(--ok)' }}><Icon name="card" size={15} /></span></div>
          <div className="k-val num">¥ {wan(data.today_due_amount)}<span style={{ fontSize: 13, fontWeight: 500 }}>万</span></div>
          <div className="k-sub"><span className="up">成功 {data.today_paid_count} 笔</span> · <span className="down">失败 {data.today_failed_count} 笔</span></div>
        </div>
        <div className="card kpi">
          <div className="k-top">逾期未还 <span className="k-icon" style={{ background: 'var(--bad-soft)', color: 'var(--bad)' }}><Icon name="warn" size={15} /></span></div>
          <div className="k-val num">{data.overdue_count} <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--muted)' }}>笔</span></div>
          <div className="k-sub">合计未还 {money(data.overdue_amount)}</div>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 14 }}>
        <div className="card-head"><h3>业务全流程</h3><span className="hint">产品设计 → 贷款录入 → 审批 → 合同与还款计划 → 每日扣款 → 客服 / 催收</span></div>
        <div className="flow">
          {FLOW.map(([name, desc], i) => (
            <div key={name} className={`flow-step ${i < 2 ? 'done' : ''}`}>
              <div className="fi"><Icon name={['products', 'loans', 'approval', 'contracts', 'card', 'service'][i]} size={18} /></div>
              <div className="fn">{name}</div>
              <div className="fd">{desc}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid g-2-1">
        <div className="card">
          <div className="card-head">
            <h3>待处理事项</h3>
            <button className="btn sm ghost" onClick={() => go('approval')}>查看全部 →</button>
          </div>
          <table>
            <thead><tr><th>事项</th><th>客户 / 编号</th><th>类型</th><th>时限</th><th></th></tr></thead>
            <tbody>
              {items.length === 0 && <tr><td colSpan={5} className="empty">暂无待处理事项</td></tr>}
              {items.map((it, i) => (
                <tr key={i}>
                  <td>{it.title}</td>
                  <td>{it.who}</td>
                  <td><span className={`tag ${it.tag[1]}`}>{it.tag[0]}</span></td>
                  <td className={it.danger ? 'overdue' : ''}>{it.time}</td>
                  <td><button className={`btn sm ${it.primary ? 'primary' : ''}`} onClick={it.action}>{it.btn}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="card">
          <div className="card-head"><h3>近 7 日放款趋势</h3><span className="hint">单位：万元</span></div>
          <div className="card-body">
            <svg viewBox="0 0 320 170" width="100%" height="170">
              <g stroke="#eef1f6" strokeWidth="1">
                <line x1="20" y1="20" x2="310" y2="20" /><line x1="20" y1="60" x2="310" y2="60" />
                <line x1="20" y1="100" x2="310" y2="100" /><line x1="20" y1="140" x2="310" y2="140" />
              </g>
              <polygon fill="rgba(43,108,246,.1)" points={area} />
              <polyline fill="none" stroke="#2b6cf6" strokeWidth="2.5" points={line} />
              {pts.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r="3.5" fill="#2b6cf6" />)}
              {trend.map((t, i) => (
                <text key={i} x={pts[i][0]} y="158" fill="#8b9ab0" fontSize="9" textAnchor="middle">{t.date}</text>
              ))}
            </svg>
            <div className="mini-stats" style={{ marginTop: 8, borderTop: '1px solid var(--line)', paddingTop: 12 }}>
              <div className="ms"><span>今日放款</span><b className="num">{money(data.month_disbursed > 0 ? trend[trend.length - 1].amount : 0)}</b></div>
              <div className="ms"><span>待审批</span><b className="num">{data.pending_approval} 笔</b></div>
              <div className="ms"><span>逾期合同</span><b className="num">{data.overdue_count} 份</b></div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
