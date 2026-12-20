import { useEffect, useMemo, useState } from 'react'
import { api } from '../api'
import { Modal, Tag, Pager } from '../components/ui'
import { useToast } from '../components/toast'
import { money, APP_STATUS, maskPhone } from '../utils'

export default function Approval() {
  const toast = useToast()
  const [tab, setTab] = useState('pending')
  const [pending, setPending] = useState([])
  const [summary, setSummary] = useState(null)
  const [history, setHistory] = useState([])
  const [historyTotal, setHistoryTotal] = useState(0)
  const [historyPage, setHistoryPage] = useState(1)
  const [selectedId, setSelectedId] = useState(null)
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)
  const [recFilter, setRecFilter] = useState('')
  const [detail, setDetail] = useState(null)
  const [confirm, setConfirm] = useState(null)  // 'approve' | 'reject'

  const openDetail = async (id) => {
    try {
      setDetail(await api.get(`/loans/${id}`))
    } catch (e) {
      toast(e.message)
    }
  }

  const loadPending = () => api.get('/approval/pending').then((res) => {
    setPending(res.items)
    setSelectedId((cur) => (res.items.some((p) => p.id === cur) ? cur : res.items[0]?.id || null))
  })
  const loadSummary = () => api.get('/approval/summary').then(setSummary)
  const loadHistory = (pg, st) => api.get(
    `/approval/history?page=${pg}&page_size=20&status=${encodeURIComponent(st)}`
  ).then((res) => { setHistory(res.items); setHistoryTotal(res.total) })

  useEffect(() => { loadPending(); loadSummary() }, [])
  useEffect(() => { loadHistory(historyPage, recFilter) }, [historyPage, recFilter])

  const selected = pending.find((a) => a.id === selectedId)

  const waitHours = (a) => {
    if (!a.submitted_at) return 0
    const t = new Date(a.submitted_at.replace(' ', 'T')).getTime()
    return Math.max(0, Math.round(((Date.now() - t) / 3600000) * 10) / 10)
  }

  const askReview = (action) => {
    if (!selected) return
    if (action === 'reject' && !comment.trim()) {
      toast('拒绝申请时必须填写审批意见'); return
    }
    setConfirm(action)
  }

  const review = async () => {
    const action = confirm
    if (!selected || !action) return
    setBusy(true)
    try {
      await api.post(`/loans/${selected.id}/review`, { action, comment })
      toast(action === 'approve'
        ? '审批通过！申请已标记为「审批通过」，请到合同管理生成合同'
        : '已拒绝该贷款申请，拒绝原因已记录')
      setComment('')
      setConfirm(null)
      loadPending()
      loadSummary()
      loadHistory(historyPage, recFilter)
    } catch (e) {
      toast(e.message)
    } finally {
      setBusy(false)
    }
  }

  const s = summary || { pending_count: 0, today_reviewed: 0, today_approved: 0, today_rejected: 0, pass_rate: 0, contracted_count: 0 }

  return (
    <div>
      <div className="page-head">
        <div><h1>贷款审批</h1><p>根据客户基本属性、征信记录与贷款方案进行准入判断</p></div>
      </div>

      <div style={{ display: 'flex', gap: 26, borderBottom: '1px solid var(--line)', marginBottom: 16 }}>
        {[['pending', '贷款审批'], ['records', '审批记录']].map(([key, label]) => (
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
            {key === 'pending' && s.pending_count > 0 && (
              <span className="nav-badge" style={{ marginLeft: 6, background: 'var(--warn)', verticalAlign: '1px' }}>{s.pending_count}</span>
            )}
          </div>
        ))}
      </div>

      {tab === 'pending' && (
        <>
          <div className="grid g4" style={{ marginBottom: 14 }}>
            <div className="card kpi"><div className="k-top">待审批</div><div className="k-val num" style={{ color: 'var(--warn)' }}>{s.pending_count}</div><div className="k-sub">{pending.some((p) => waitHours(p) > 24) ? '存在超时申请' : '均在时限内'}</div></div>
            <div className="card kpi"><div className="k-top">今日已审批</div><div className="k-val num">{s.today_reviewed}</div><div className="k-sub">通过 {s.today_approved} · 拒绝 {s.today_rejected}</div></div>
            <div className="card kpi"><div className="k-top">通过率</div><div className="k-val num">{s.pass_rate}%</div><div className="k-sub">历史累计</div></div>
            <div className="card kpi"><div className="k-top">已转合同</div><div className="k-val num">{s.contracted_count.toLocaleString()}</div><div className="k-sub">在合同管理中生成</div></div>
          </div>

          <div className="grid g-1-2">
            <div className="card">
              <div className="card-head"><h3>待审批列表</h3><span className="hint">按提交时间排序</span></div>
              <div style={{ padding: 10 }}>
                {pending.length === 0 && <div className="empty">暂无待审批申请</div>}
                {pending.map((a) => (
                  <div key={a.id} className={`kcard ${selectedId === a.id ? 'active' : ''}`} onClick={() => { setSelectedId(a.id); setComment('') }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span className="kc-name">{a.customer_name}</span>
                      {waitHours(a) > 24 ? <span className="tag bad">超时</span> : <span className="tag warn">待审批</span>}
                    </div>
                    <div className="kc-meta">{a.app_no} · {a.product_name}</div>
                    <div className="kc-foot">
                      <span className="num" style={{ fontWeight: 600 }}>{money(a.loan_amount)}</span>
                      <span className={`sub ${waitHours(a) > 24 ? 'overdue' : ''}`}>等待 {waitHours(a)} 小时</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="card">
              <div className="card-head"><h3>申请详情</h3><span className="hint">{selected ? `申请单号：${selected.app_no}` : ''}</span></div>
              {!selected ? <div className="empty">请选择左侧待审批申请</div> : (
                <div className="card-body">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 16 }}>
                    <div className="avatar" style={{ width: 44, height: 44, fontSize: 16 }}>{selected.customer_name[0]}</div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 16, fontWeight: 650 }}>{selected.customer_name}</div>
                      <div className="sub">
                        {maskPhone(selected.phone)} · {selected.city} · {selected.education} · {selected.marital_status} · {selected.has_house ? '有房' : '无房'} · {selected.has_overdue_credit ? '征信有逾期' : '无逾期'} · {selected.has_children ? '有子女' : '无子女'}
                      </div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div className="sub">申请金额</div>
                      <div className="num" style={{ fontSize: 19, fontWeight: 650 }}>{money(selected.loan_amount)}</div>
                    </div>
                  </div>

                  <div className="section-title">准入校验</div>
                  <div className="grid g3" style={{ marginBottom: 16 }}>
                    <div style={{ padding: '10px 12px', border: '1px solid var(--line)', borderRadius: 8 }}>
                      <div className="sub">征信记录</div>
                      <div style={{ marginTop: 4, fontWeight: 600, color: selected.has_overdue_credit ? 'var(--bad)' : 'var(--ok)' }}>
                        {selected.has_overdue_credit ? '存在逾期记录' : '无逾期记录'}
                      </div>
                    </div>
                    <div style={{ padding: '10px 12px', border: '1px solid var(--line)', borderRadius: 8 }}>
                      <div className="sub">名下房产</div>
                      <div style={{ marginTop: 4, fontWeight: 600 }}>{selected.has_house ? '有' : '无'}</div>
                    </div>
                    <div style={{ padding: '10px 12px', border: '1px solid var(--line)', borderRadius: 8 }}>
                      <div className="sub">建议</div>
                      <div style={{ marginTop: 4, fontWeight: 600 }}>{selected.has_overdue_credit && !selected.has_house ? '建议拒绝' : '符合准入'}</div>
                    </div>
                  </div>

                  <div className="section-title">产品方案</div>
                  <div className="kv" style={{ marginBottom: 16 }}>
                    <dt>贷款产品</dt><dd>{selected.product_name}（{selected.car_model}）</dd>
                    <dt>年利率 / 期限</dt><dd>{selected.annual_rate}% · {selected.term_months} 个月</dd>
                    <dt>月供（等额本息）</dt><dd className="num">{money(selected.monthly_payment, 2)}</dd>
                    <dt>所属 4S 店</dt><dd>{selected.store_name}</dd>
                    <dt>录入员 / 时间</dt><dd>{selected.created_by} · {selected.submitted_at}</dd>
                  </div>

                  <div className="section-title">审批意见</div>
                  <textarea className="input" style={{ height: 70 }} placeholder="请输入审批意见（拒绝时必填）" value={comment} onChange={(e) => setComment(e.target.value)} />
                  <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 10, marginTop: 14 }}>
                    <span className="sub" style={{ marginRight: 'auto' }}>通过后仅标记为「审批通过」，合同在合同管理模块生成</span>
                    <button className="btn danger" disabled={busy} onClick={() => askReview('reject')}>拒绝申请</button>
                    <button className="btn primary" disabled={busy} onClick={() => askReview('approve')}>审批通过</button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {tab === 'records' && (
        <div className="card">
          <div className="card-head">
            <h3>审批记录</h3>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <span className="hint">共 {historyTotal.toLocaleString()} 条</span>
              <select className="input" style={{ width: 130, height: 30 }} value={recFilter} onChange={(e) => { setRecFilter(e.target.value); setHistoryPage(1) }}>
                <option value="">全部状态</option>
                <option value="approved">审批通过</option>
                <option value="rejected">已拒绝</option>
                <option value="contracted">已转合同</option>
              </select>
            </div>
          </div>
          <table>
            <thead><tr><th>申请单号</th><th>客户</th><th>产品</th><th>贷款金额</th><th>审批人</th><th>审批时间</th><th>状态</th><th>审批意见</th></tr></thead>
            <tbody>
              {history.length === 0 && <tr><td colSpan={8} className="empty">暂无审批记录</td></tr>}
              {history.map((a) => (
                <tr key={a.id}>
                  <td><button className="btn sm link mono" style={{ padding: 0 }} onClick={() => openDetail(a.id)}>{a.app_no}</button></td>
                  <td>{a.customer_name}</td>
                  <td>{a.product_name}</td>
                  <td className="num">{money(a.loan_amount)}</td>
                  <td>{a.reviewer_name || '—'}</td>
                  <td>{a.reviewed_at || '—'}</td>
                  <td><Tag map={APP_STATUS} value={a.status} /></td>
                  <td className="sub">{a.review_comment || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pager page={historyPage} pageSize={20} total={historyTotal} onChange={setHistoryPage} />
        </div>
      )}

      {detail && (
        <Modal
          title={`贷款申请详情 · ${detail.app_no}`}
          width={780}
          onClose={() => setDetail(null)}
          footer={<button className="btn primary" onClick={() => setDetail(null)}>关闭</button>}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 16 }}>
            <div className="avatar" style={{ width: 44, height: 44, fontSize: 16 }}>{detail.customer_name[0]}</div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 16, fontWeight: 650 }}>{detail.customer_name}</div>
              <div className="sub">{detail.app_no} · {detail.submitted_at} 提交</div>
            </div>
            <Tag map={APP_STATUS} value={detail.status} />
          </div>

          <div className="section-title">客户基本信息</div>
          <div className="kv" style={{ marginBottom: 16 }}>
            <dt>姓名</dt><dd>{detail.customer_name}</dd>
            <dt>身份证号</dt><dd className="mono">{detail.id_card}</dd>
            <dt>手机号</dt><dd>{detail.phone}</dd>
            <dt>申请发生地</dt><dd>{detail.city}</dd>
            <dt>学历</dt><dd>{detail.education}</dd>
            <dt>婚姻状况</dt><dd>{detail.marital_status}</dd>
            <dt>名下房产</dt><dd>{detail.has_house ? '有' : '无'}</dd>
            <dt>征信逾期记录</dt><dd style={{ color: detail.has_overdue_credit ? 'var(--bad)' : 'var(--ok)' }}>{detail.has_overdue_credit ? '有逾期记录' : '无逾期记录'}</dd>
            <dt>子女</dt><dd>{detail.has_children ? '有' : '无'}</dd>
            <dt>月收入</dt><dd className="num">{detail.monthly_income ? money(detail.monthly_income) : '—'}</dd>
            <dt>工作单位</dt><dd>{detail.employer || '—'}</dd>
            <dt>职业</dt><dd>{detail.occupation || '—'}</dd>
          </div>

          <div className="section-title">贷款方案</div>
          <div className="kv" style={{ marginBottom: 16 }}>
            <dt>贷款产品</dt><dd>{detail.product_name}（{detail.car_model} · 车价 {money(detail.car_price)}）</dd>
            <dt>年利率 / 期限</dt><dd>{detail.annual_rate}% · {detail.term_months} 个月</dd>
            <dt>贷款金额</dt><dd className="num">{money(detail.loan_amount)}</dd>
            <dt>首付比例</dt><dd>{detail.down_payment_ratio}%</dd>
            <dt>预计月供</dt><dd className="num">{money(detail.monthly_payment, 2)}（等额本息）</dd>
            <dt>所属 4S 店</dt><dd>{detail.store_name || '—'}</dd>
          </div>

          <div className="section-title">流程信息</div>
          <div className="kv">
            <dt>录入员</dt><dd>{detail.created_by || '—'}</dd>
            <dt>提交时间</dt><dd>{detail.submitted_at || '—'}</dd>
            <dt>审批人</dt><dd>{detail.reviewer_name || '待审批'}</dd>
            <dt>审批时间</dt><dd>{detail.reviewed_at || '—'}</dd>
            <dt>审批意见</dt><dd>{detail.review_comment || '—'}</dd>
          </div>
        </Modal>
      )}

      {confirm && selected && (
        <Modal
          title={confirm === 'approve' ? '确认审批通过' : '确认拒绝申请'}
          width={460}
          onClose={() => { if (!busy) setConfirm(null) }}
          footer={(
            <>
              <button className="btn" disabled={busy} onClick={() => setConfirm(null)}>取消</button>
              <button className={`btn ${confirm === 'approve' ? 'primary' : 'danger'}`} disabled={busy} onClick={review}>
                {busy ? '处理中…' : confirm === 'approve' ? '确认通过' : '确认拒绝'}
              </button>
            </>
          )}
        >
          <div style={{ fontSize: 13, lineHeight: 1.8 }}>
            {confirm === 'approve' ? (
              <>确定要通过客户 <b>{selected.customer_name}</b>（{selected.app_no}）的贷款申请吗？
                <div className="sub" style={{ marginTop: 6 }}>申请金额 {money(selected.loan_amount)}，产品 {selected.product_name}。通过后申请状态将标记为「审批通过」，请在合同管理模块生成合同。</div>
              </>
            ) : (
              <>确定要拒绝客户 <b>{selected.customer_name}</b>（{selected.app_no}）的贷款申请吗？
                <div className="sub" style={{ marginTop: 6 }}>拒绝原因：{comment.trim() || '—'}。拒绝后不可撤销。</div>
              </>
            )}
          </div>
        </Modal>
      )}
    </div>
  )
}
