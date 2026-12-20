import { useEffect, useState } from 'react'
import { api } from '../api'
import { Modal, Tag } from '../components/ui'
import { useToast } from '../components/toast'
import { money, CONTRACT_STATUS, SCHEDULE_STATUS, maskPhone } from '../utils'

export default function Contracts() {
  const toast = useToast()
  const [list, setList] = useState([])
  const [detail, setDetail] = useState(null)
  const [dash, setDash] = useState(null)
  const [logs, setLogs] = useState([])
  const [showDeduct, setShowDeduct] = useState(false)
  const [running, setRunning] = useState(false)
  const [signing, setSigning] = useState(false)
  const [pendingApps, setPendingApps] = useState([])
  const [showGen, setShowGen] = useState(false)
  const [generating, setGenerating] = useState(null)
  const [showPlan, setShowPlan] = useState(false)
  const [confirmSign, setConfirmSign] = useState(null)  // 待确认签署的合同
  const [filter, setFilter] = useState('all')  // 合同列表筛选：all / active / due / paid / overdue

  const loadList = async () => {
    const items = await api.get('/contracts')
    setList(items)
  }
  const loadDetail = async (id) => {
    const d = await api.get(`/contracts/${id}`)
    setDetail(d)
    return d
  }
  const openPlan = async (c) => {
    try {
      await loadDetail(c.id)
      setShowPlan(true)
    } catch (e) {
      toast(e.message)
    }
  }
  const loadDash = () => api.get('/dashboard').then(setDash)
  const loadPendingApps = () => api.get('/contract-applications').then(setPendingApps)

  useEffect(() => { loadList(); loadDash(); loadPendingApps() }, [])

  const openGenerate = async () => {
    await loadPendingApps()
    setShowGen(true)
  }

  const generate = async (app) => {
    setGenerating(app.id)
    try {
      const c = await api.post(`/contract-applications/${app.id}/generate`)
      toast(`已为 ${c.customer_name} 生成合同 ${c.contract_no} 及还款计划`)
      setShowGen(false)
      await loadList()
      loadDash()
      loadPendingApps()
    } catch (e) {
      toast(e.message)
    } finally {
      setGenerating(null)
    }
  }

  const openDeduct = async () => {
    const data = await api.get('/deductions/today')
    setLogs(data)
    setShowDeduct(true)
  }

  const runDeduction = async () => {
    setRunning(true)
    try {
      const res = await api.post('/jobs/daily-deduction')
      toast(`今日扣款完成：应扣 ${res.total_count} 笔，成功 ${res.success_count} 笔，失败 ${res.failed_count} 笔`)
      setLogs(await api.get('/deductions/today'))
      loadList(); loadDash()
    } catch (e) {
      toast(e.message)
    } finally {
      setRunning(false)
    }
  }

  const sign = async () => {
    const target = confirmSign
    if (!target) return
    setSigning(true)
    try {
      await api.post(`/contracts/${target.id}/sign`)
      toast(`合同 ${target.contract_no} 已签署，状态变更为正常`)
      setConfirmSign(null)
      await loadList()
      if (showPlan && detail?.id === target.id) await loadDetail(target.id)
      loadDash()
    } catch (e) {
      toast(e.message)
    } finally {
      setSigning(false)
    }
  }

  const closePlan = () => {
    setShowPlan(false)
  }

  const activeCount = list.filter((c) => ['active', 'overdue'].includes(c.status)).length
  const balance = list.filter((c) => c.status !== 'pending_sign' && c.status !== 'settled')
    .reduce((s, c) => s + (c.loan_amount - c.paid_amount), 0)

  const FILTERS = [
    { key: 'all', title: '全部合同', value: list.length, sub: '点击查看全部合同', color: undefined },
    { key: 'active', title: '生效合同', value: activeCount, sub: `在贷余额 ${money(balance)}`, color: undefined },
    { key: 'due', title: '今日应扣款', value: dash ? `${dash.today_due_count} 笔` : '—', sub: `合计 ${money(dash ? dash.today_due_amount : 0)}`, color: undefined },
    { key: 'paid', title: '今日扣款成功', value: dash ? dash.today_paid_count : '—', sub: `成功率 ${dash && dash.today_due_count ? Math.round((dash.today_paid_count / dash.today_due_count) * 1000) / 10 : 0}%`, color: 'var(--ok)' },
    { key: 'overdue', title: '扣款失败 / 逾期', value: dash ? `${dash.today_failed_count} / ${dash.overdue_count}` : '—', sub: `未还金额 ${money(dash ? dash.overdue_amount : 0)}`, color: 'var(--bad)' },
  ]
  const MATCH = {
    all: () => true,
    active: (c) => ['active', 'overdue'].includes(c.status),
    due: (c) => c.due_today,
    paid: (c) => c.today_paid,
    overdue: (c) => c.overdue_days > 0 || c.today_failed,
  }
  const shown = list.filter(MATCH[filter] || MATCH.all)
  const filterLabel = FILTERS.find((f) => f.key === filter)?.title || '全部合同'

  return (
    <div>
      <div className="page-head">
        <div><h1>合同管理</h1><p>合同生成、还款计划管理、每日自动扣款与还款情况更新。基本合同管理功能，暂未考虑展期。</p></div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button className="btn" onClick={openDeduct}>今日扣款任务</button>
          <button className="btn primary" onClick={openGenerate}>+ 生成合同{pendingApps.length > 0 ? `（${pendingApps.length}）` : ''}</button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5,1fr)', gap: 14, marginBottom: 14 }}>
        {FILTERS.map((f) => (
          <div
            key={f.key}
            className="card kpi"
            onClick={() => setFilter(f.key)}
            title="点击筛选合同列表"
            style={{
              cursor: 'pointer', transition: '.15s',
              borderColor: filter === f.key ? 'var(--brand)' : undefined,
              boxShadow: filter === f.key ? '0 0 0 2px rgba(43,108,246,.18)' : undefined,
            }}
          >
            <div className="k-top">{f.title}</div>
            <div className="k-val num" style={{ color: f.color }}>{f.value}</div>
            <div className="k-sub">{f.sub}</div>
          </div>
        ))}
      </div>

      <div className="card" style={{ marginBottom: 14 }}>
        <div className="card-head">
          <h3>合同列表</h3>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <span className="tag info">当前筛选：{filterLabel}</span>
            <span className="hint">共 {shown.length} 份{filter !== 'all' ? ` / 全部 ${list.length} 份` : ''}</span>
          </div>
        </div>
        <table>
          <thead><tr><th>合同号</th><th>客户</th><th>产品</th><th>贷款金额</th><th>期限</th><th>月供</th><th>放款日</th><th>状态</th><th>操作</th></tr></thead>
          <tbody>
            {shown.length === 0 && <tr><td colSpan={9} className="empty">{list.length === 0 ? '暂无合同' : `暂无「${filterLabel}」的合同`}</td></tr>}
            {shown.map((c) => (
              <tr key={c.id} onClick={() => openPlan(c)} style={{ cursor: 'pointer', background: showPlan && detail?.id === c.id ? '#f7faff' : undefined }}>
                <td className="mono">{c.contract_no}</td>
                <td>{c.customer_name}</td>
                <td>{c.product_name}</td>
                <td className="num">{money(c.loan_amount)}</td>
                <td>{c.term_months} 个月</td>
                <td className="num">{money(c.monthly_payment)}</td>
                <td>{c.disbursed_at}</td>
                <td><Tag map={CONTRACT_STATUS} value={c.status} /></td>
                <td>
                  <button className="btn sm link" onClick={(e) => { e.stopPropagation(); openPlan(c) }}>还款计划</button>
                  {c.status === 'pending_sign' && (
                    <button className="btn sm link" onClick={(e) => { e.stopPropagation(); setConfirmSign(c) }}>签署</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showPlan && detail && (
        <Modal
          title={`还款计划 · ${detail.contract_no}（${detail.customer_name}）`}
          width={980}
          onClose={closePlan}
          footer={<button className="btn" onClick={closePlan}>关闭</button>}
        >
          <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap', marginBottom: 14 }}>
            <Tag map={CONTRACT_STATUS} value={detail.status} />
            <span className="sub">{detail.product_name} · {detail.annual_rate}% · {detail.term_months} 个月 · 放款日 {detail.disbursed_at}</span>
            <span style={{ marginLeft: 'auto', display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <span className="tag ok">已还款</span><span className="tag warn">待扣款</span><span className="tag bad">扣款失败 / 逾期</span>
            </span>
          </div>
          <div className="mini-stats" style={{ marginBottom: 14, padding: '12px 14px', border: '1px solid var(--line)', borderRadius: 9 }}>
            <div className="ms"><span>贷款本金</span><b className="num">{money(detail.loan_amount)}</b></div>
            <div className="ms"><span>已还期数</span><b className="num">{detail.paid_periods} / {detail.term_months}</b></div>
            <div className="ms"><span>已还金额</span><b className="num">{money(detail.paid_amount)}</b></div>
            <div className="ms"><span>未还金额</span><b className="num" style={{ color: detail.unpaid_amount > 0 ? 'var(--bad)' : undefined }}>{money(detail.unpaid_amount)}</b></div>
            <div className="ms"><span>当前逾期</span><b className="num" style={{ color: detail.overdue_days > 0 ? 'var(--bad)' : undefined }}>{detail.overdue_days} 天</b></div>
            <div className="ms"><span>下次还款日</span><b className="num" style={{ fontSize: 15 }}>{detail.next_due || '—'}</b></div>
          </div>
          <div style={{ border: '1px solid var(--line)', borderRadius: 9, overflow: 'hidden' }}>
            <table>
              <thead><tr><th>期次</th><th>应还日期</th><th>应还本金</th><th>应还利息</th><th>应还总额</th><th>实还金额</th><th>扣款状态</th><th>失败原因 / 备注</th></tr></thead>
              <tbody>
                {detail.schedules.map((s) => (
                  <tr key={s.id}>
                    <td>第 {s.period_no} 期</td>
                    <td>{s.due_date}</td>
                    <td className="num">{money(s.principal, 2)}</td>
                    <td className="num">{money(s.interest, 2)}</td>
                    <td className="num">{money(s.total, 2)}</td>
                    <td className={`num ${s.status === 'paid' ? 'paid' : ''}`}>{s.status === 'paid' ? money(s.paid_amount, 2) : '—'}</td>
                    <td><Tag map={SCHEDULE_STATUS} value={s.status} /></td>
                    <td className="sub">{s.fail_reason || (s.paid_at ? `自动扣款 · ${s.paid_at}` : '—')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Modal>
      )}

      {showDeduct && (
        <Modal
          title={`今日扣款任务 · ${new Date().toISOString().slice(0, 10)}`}
          width={860}
          onClose={() => setShowDeduct(false)}
          footer={(
            <>
              <button className="btn" onClick={() => setShowDeduct(false)}>关闭</button>
              <button className="btn primary" disabled={running} onClick={runDeduction}>{running ? '扣款执行中…' : '执行今日扣款'}</button>
            </>
          )}
        >
          <div className="mini-stats" style={{ marginBottom: 14 }}>
            <div className="ms"><span>今日日志</span><b className="num">{logs.length}</b></div>
            <div className="ms"><span>扣款成功</span><b className="num" style={{ color: 'var(--ok)' }}>{logs.filter((l) => l.status === 'success').length}</b></div>
            <div className="ms"><span>扣款失败</span><b className="num" style={{ color: 'var(--bad)' }}>{logs.filter((l) => l.status === 'failed').length}</b></div>
          </div>
          <table>
            <thead><tr><th>合同号</th><th>客户</th><th>期次</th><th>扣款金额</th><th>扣款结果</th><th>失败原因</th><th>扣款时间</th></tr></thead>
            <tbody>
              {logs.length === 0 && <tr><td colSpan={7} className="empty">今日暂无扣款记录，点击「执行今日扣款」开始巡检</td></tr>}
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="mono">{l.contract_no}</td>
                  <td>{l.customer_name}</td>
                  <td>第 {l.period_no} 期</td>
                  <td className="num">{money(l.amount, 2)}</td>
                  <td>{l.status === 'success' ? <span className="tag ok">成功</span> : <span className="tag bad">失败</span>}</td>
                  <td className={l.fail_reason ? 'overdue' : 'sub'}>{l.fail_reason || '—'}</td>
                  <td className="sub">{l.time}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div style={{ marginTop: 14, padding: '10px 12px', borderRadius: 8, background: 'var(--warn-soft)', color: '#9a6200', fontSize: 11.5 }}>
            扣款失败的记录会自动回写至还款计划并记录未还金额，逾期客户将自动流转至催收模块。
          </div>
        </Modal>
      )}

      {showGen && (
        <Modal
          title="生成合同 · 审批通过的贷款申请"
          width={860}
          onClose={() => setShowGen(false)}
          footer={<button className="btn" onClick={() => setShowGen(false)}>关闭</button>}
        >
          <table>
            <thead><tr><th>申请单号</th><th>客户</th><th>手机号</th><th>产品</th><th>贷款金额</th><th>审批人</th><th>审批时间</th><th>操作</th></tr></thead>
            <tbody>
              {pendingApps.length === 0 && <tr><td colSpan={8} className="empty">暂无待生成合同的申请</td></tr>}
              {pendingApps.map((a) => (
                <tr key={a.id}>
                  <td className="mono">{a.app_no}</td>
                  <td>{a.customer_name}</td>
                  <td>{maskPhone(a.phone)}</td>
                  <td>{a.product_name}</td>
                  <td className="num">{money(a.loan_amount)}</td>
                  <td>{a.reviewer_name || '—'}</td>
                  <td>{a.reviewed_at || '—'}</td>
                  <td>
                    <button className="btn sm primary" disabled={generating === a.id} onClick={() => generate(a)}>
                      {generating === a.id ? '生成中…' : '生成合同'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div style={{ marginTop: 14, padding: '10px 12px', borderRadius: 8, background: 'var(--brand-soft)', color: '#2a5cc9', fontSize: 11.5 }}>
            生成合同后将同步按等额本息生成完整还款计划，合同初始状态为「待签署」。
          </div>
        </Modal>
      )}

      {confirmSign && (
        <Modal
          title="确认签署合同"
          width={460}
          onClose={() => { if (!signing) setConfirmSign(null) }}
          footer={(
            <>
              <button className="btn" disabled={signing} onClick={() => setConfirmSign(null)}>取消</button>
              <button className="btn primary" disabled={signing} onClick={sign}>{signing ? '签署中…' : '确认签署'}</button>
            </>
          )}
        >
          <div style={{ fontSize: 13, lineHeight: 1.8 }}>
            确定要签署合同 <b>{confirmSign.contract_no}</b>（客户 {confirmSign.customer_name}）吗？
            <div className="sub" style={{ marginTop: 6 }}>
              合同金额 {money(confirmSign.loan_amount)}，{confirmSign.annual_rate}% · {confirmSign.term_months} 个月，月供 {money(confirmSign.monthly_payment, 2)}。签署后合同状态将变更为「正常」。
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
