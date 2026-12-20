import { useEffect, useState } from 'react'
import { api } from '../api'
import { Modal, Tag, Field, Pager } from '../components/ui'
import { useToast } from '../components/toast'
import { money, TASK_STATUS, CONTRACT_STATUS, SCHEDULE_STATUS, maskPhone } from '../utils'

const CATEGORIES = ['当前还款情况咨询', '扣款失败原因咨询', '提前还款规则咨询', '还款计划变更申请', '合同签署进度查询', '其他']
const EMPTY = { customer_name: '', phone: '', category: CATEGORIES[0], channel: '电话', description: '', contract_id: null }

const FAQS = [
  ['如何查询当前应还金额？', '客服可在「客户查询」输入手机号，查看本期应还、逾期天数与下次还款日。'],
  ['扣款失败会怎样？', '系统记录失败原因与未还金额；逾期后按天数自动进入催收流程。'],
  ['逾期后如何还款？', '需结清逾期本息，还款成功后系统更新还款计划并关闭催收任务。'],
  ['提前还款需要手续费吗？', '提前结清需提前 5 个工作日申请，是否收取手续费以合同约定为准。'],
  ['可以变更还款日吗？', '可提交还款计划变更申请，经合同管理员审核后自下一期生效。'],
  ['还款方式有哪些？', '支持银行卡自动扣款、主动转账还款两种方式。'],
  ['每月什么时候扣款？', '系统在每期应还日当天上午自动发起扣款。'],
  ['扣款失败后会自动重试吗？', '失败后次日重新扣款，连续失败将进入催收流程。'],
  ['如何更换扣款银行卡？', '客户可联系客服提交变更申请，核实身份后办理。'],
  ['合同签署后多久放款？', '签署完成并核验无误后 1 个工作日内放款。'],
  ['如何查询合同进度？', '客服可在「客户查询」中按合同号查看合同状态与还款计划。'],
  ['还款计划如何计算？', '采用等额本息方式，每月归还固定金额，其中本金逐期递增、利息逐期递减。'],
  ['逾期会产生罚息吗？', '逾期将按合同约定计收罚息，并可能影响征信记录。'],
  ['收到催收短信怎么办？', '请尽快核实逾期金额并完成还款，还款成功后催收任务自动关闭。'],
  ['上门催收是什么流程？', '逾期超过 10 天将安排外访人员上门核实并送达催收通知书。'],
  ['贷款申请被拒绝怎么办？', '4S 店录入员可根据拒绝原因修改资料后重新提交审批。'],
  ['审批需要多长时间？', '一般 1 个工作日内完成审批，超时申请会进入超时提醒。'],
  ['贷款金额可以调整吗？', '在审批前可修改申请金额，但不得超过车辆价格。'],
  ['可以办理展期吗？', '可提交还款计划变更申请，由合同管理员评估后办理。'],
  ['结清后如何开具结清证明？', '还款全部结清后，可联系客服申请开具贷款结清证明。'],
  ['如何更新手机号码？', '请携带身份证明联系客服或到 4S 店办理信息变更。'],
  ['合同丢失如何补办？', '可联系合同管理员申请补打合同副本。'],
  ['如何投诉服务？', '可通过客服热线或在线渠道提交投诉工单，我们将及时处理。'],
]

export default function Service({ user }) {
  const toast = useToast()
  const [q, setQ] = useState('')
  const [result, setResult] = useState(null)
  const [tickets, setTickets] = useState([])
  const [ticketsTotal, setTicketsTotal] = useState(0)
  const [ticketsAll, setTicketsAll] = useState(0)
  const [ticketsProcessing, setTicketsProcessing] = useState(0)
  const [ticketPage, setTicketPage] = useState(1)
  const [contractTickets, setContractTickets] = useState([])
  const [modal, setModal] = useState(null)
  const [closing, setClosing] = useState(null)
  const [confirmClose, setConfirmClose] = useState(null)
  const [closeResult, setCloseResult] = useState('')
  const [saving, setSaving] = useState(false)
  const [ticketKw, setTicketKw] = useState('')
  const [ticketCandidates, setTicketCandidates] = useState(null)
  const [ticketStatus, setTicketStatus] = useState('')
  const [faqKw, setFaqKw] = useState('')
  const [tab, setTab] = useState('query')
  const [contractDetail, setContractDetail] = useState(null)
  const [planDetail, setPlanDetail] = useState(null)
  const [ticketDetail, setTicketDetail] = useState(null)  // { ticket, contract }

  const openTicketDetail = async (t) => {
    try {
      let contract = null
      if (t.contract_id) contract = await api.get(`/contracts/${t.contract_id}`)
      setTicketDetail({ ticket: t, contract })
    } catch (e) {
      toast(e.message)
    }
  }

  const openContractDetail = async (id) => {
    try {
      const [detail, history] = await Promise.all([
        api.get(`/contracts/${id}`),
        api.get(`/service/tickets?contract_id=${id}&page_size=100`),
      ])
      setContractTickets(history.items || [])
      setContractDetail(detail)
    } catch (e) {
      toast(e.message)
    }
  }

  const loadTickets = async (pg = ticketPage, st = ticketStatus) => {
    const res = await api.get(`/service/tickets?page=${pg}&page_size=20&status=${encodeURIComponent(st)}`)
    setTickets(res.items)
    setTicketsTotal(res.total)
    setTicketsAll(res.total_all)
    setTicketsProcessing(res.processing)
    setTicketPage(res.page)
  }
  useEffect(() => { loadTickets(1, '') }, [])

  const search = async (keyword) => {
    const kw = keyword !== undefined ? keyword : q
    if (!kw.trim()) { toast('请输入手机号 / 身份证号 / 合同号'); return }
    try {
      const res = await api.get(`/service/customer?q=${encodeURIComponent(kw.trim())}`)
      setResult(res)
      if (!res.contracts?.length && !res.application) toast('未查询到匹配的客户或合同')
    } catch (e) { toast(e.message) }
  }

  const openNewTicket = () => {
    setTicketKw(q || '')
    setTicketCandidates(null)
    setModal({ ...EMPTY, step: 'search' })
  }

  const searchTicketContract = async () => {
    const kw = ticketKw.trim()
    if (!kw) { toast('请输入手机号 / 身份证号 / 合同号'); return }
    try {
      const res = await api.get(`/service/customer?q=${encodeURIComponent(kw)}`)
      const list = res.contracts || []
      setTicketCandidates(list)
      if (!list.length) toast('未找到匹配的合同，请检查查询条件')
    } catch (e) { toast(e.message) }
  }

  const pickTicketContract = (c) => {
    setModal({
      ...modal, step: 'form', contract_id: c.id, contract: c,
      customer_name: c.customer_name, phone: c.phone,
    })
  }

  const submitTicket = async () => {
    if (!modal.contract_id) { toast('请先查询并确定关联合同'); return }
    setSaving(true)
    try {
      await api.post('/service/tickets', {
        customer_name: modal.customer_name, phone: modal.phone,
        category: modal.category, channel: modal.channel,
        description: modal.description, contract_id: Number(modal.contract_id),
        handler: user.name,
      })
      toast('服务工单已创建')
      setModal(null)
      setTab('tickets')
      setTicketStatus('')
      loadTickets(1, '')
    } catch (e) { toast(e.message) } finally { setSaving(false) }
  }

  const submitClose = async () => {
    if (!closeResult.trim()) { toast('请填写处理结果'); return }
    setSaving(true)
    try {
      await api.put(`/service/tickets/${closing.id}`, { status: 'closed', result: closeResult.trim() })
      toast('工单已办结')
      setClosing(null)
      loadTickets(ticketPage, ticketStatus)
    } catch (e) { toast(e.message) } finally { setSaving(false) }
  }

  const c = result?.contracts?.[0]
  const contractList = result?.contracts || []
  const historyTickets = contractDetail ? contractTickets : []

  return (
    <div>
      <div className="page-head">
        <div><h1>客户服务</h1><p>客户来电咨询还款情况、合同信息与常见问题，形成服务工单</p></div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button className="btn primary" onClick={openNewTicket}>+ 新建服务工单</button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 26, borderBottom: '1px solid var(--line)', marginBottom: 16 }}>
        {[['query', '客户查询'], ['tickets', '服务工单列表'], ['faq', '高频问题速查']].map(([key, label]) => (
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
            {key === 'tickets' && ticketsAll > 0 && (
              <span className="nav-badge" style={{ marginLeft: 6, background: 'var(--brand)', verticalAlign: '1px' }}>{ticketsAll}</span>
            )}
          </div>
        ))}
      </div>

      {tab === 'query' && (
        <div className="card" style={{ maxWidth: 1040 }}>
          <div className="card-head"><h3>客户查询</h3></div>
          <div className="card-body">
            <div className="field" style={{ marginBottom: 12 }}>
              <label>手机号 / 身份证号 / 合同号</label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input className="input" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && search()} placeholder="请输入查询条件" />
                <button className="btn primary" onClick={() => search()}>查询</button>
              </div>
            </div>

            {!result && <div className="empty">输入客户手机号、身份证号或合同号查询当前还款情况</div>}

            {result && c && (
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
                  <div className="avatar">{c.customer_name[0]}</div>
                  <div><div style={{ fontWeight: 650 }}>{c.customer_name}</div><div className="sub">{maskPhone(c.phone)} · {c.city}</div></div>
                  <span className="sub" style={{ marginLeft: 'auto' }}>共 {contractList.length} 份合同</span>
                </div>
                <div style={{ border: '1px solid var(--line)', borderRadius: 9, overflow: 'hidden' }}>
                  <table>
                    <thead><tr><th>合同编号</th><th>客户</th><th>贷款产品</th><th>贷款金额</th><th>月供</th><th>已还期数</th><th>当前逾期</th><th>状态</th></tr></thead>
                    <tbody>
                      {contractList.map((ct) => (
                        <tr key={ct.id}>
                          <td><button className="btn sm link mono" style={{ padding: 0 }} onClick={() => openContractDetail(ct.id)}>{ct.contract_no}</button></td>
                          <td>{ct.customer_name}</td>
                          <td>{ct.product_name}</td>
                          <td className="num">{money(ct.loan_amount)}</td>
                          <td className="num">{money(ct.monthly_payment, 2)}</td>
                          <td>{ct.paid_periods} / {ct.term_months}</td>
                          <td className={ct.overdue_days > 0 ? 'overdue' : ''}>{ct.overdue_days > 0 ? `逾期 ${ct.overdue_days} 天` : '无'}</td>
                          <td><Tag map={CONTRACT_STATUS} value={ct.status} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {result && !c && result.application && (
              <div style={{ border: '1px solid var(--line)', borderRadius: 9, padding: 14 }}>
                <div style={{ fontWeight: 650, marginBottom: 8 }}>{result.application.customer_name} · 贷款申请</div>
                <div className="kv">
                  <dt>申请单号</dt><dd className="mono">{result.application.app_no}</dd>
                  <dt>产品</dt><dd>{result.application.product_name}</dd>
                  <dt>金额</dt><dd className="num">{money(result.application.loan_amount)}</dd>
                  <dt>状态</dt><dd>{result.application.status === 'pending' ? '待审批' : result.application.status === 'rejected' ? '已拒绝' : '已转合同'}</dd>
                </div>
                <div className="sub" style={{ marginTop: 10 }}>该客户暂无生效合同，可能尚在审批流程中。</div>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'tickets' && (
        <div className="card">
          <div className="card-head">
            <h3>服务工单列表</h3>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <span className="hint">共 {ticketsAll} 单 · 处理中 {ticketsProcessing} 单</span>
              <select className="input" style={{ width: 130, height: 30 }} value={ticketStatus} onChange={(e) => { const v = e.target.value; setTicketStatus(v); setTicketPage(1); loadTickets(1, v) }}>
                <option value="">全部状态</option>
                {Object.entries(TASK_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </select>
            </div>
          </div>
          <table>
            <thead><tr><th>工单号</th><th>客户</th><th>关联合同</th><th>咨询类型</th><th>渠道</th><th>受理人</th><th>创建时间</th><th>状态</th><th>操作</th></tr></thead>
            <tbody>
              {tickets.length === 0 && <tr><td colSpan={9} className="empty">暂无服务工单</td></tr>}
              {tickets.map((t) => (
                <tr key={t.id}>
                  <td><button className="btn sm link mono" style={{ padding: 0 }} onClick={() => openTicketDetail(t)}>{t.ticket_no}</button></td>
                  <td>{t.customer_name}</td>
                  <td className="mono">{t.contract_no || '—'}</td>
                  <td>{t.category}</td>
                  <td>{t.channel}</td>
                  <td>{t.handler}</td>
                  <td>{t.created_at}</td>
                  <td><Tag map={TASK_STATUS} value={t.status} /></td>
                  <td>
                    {t.status === 'processing'
                      ? <button className="btn sm link" onClick={() => setConfirmClose(t)}>办结</button>
                      : <span className="sub" title={t.result}>{t.result ? t.result.slice(0, 12) + (t.result.length > 12 ? '…' : '') : '—'}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="card-body" style={{ paddingTop: 0 }}>
            <Pager page={ticketPage} pageSize={20} total={ticketsTotal} onChange={(p) => loadTickets(p, ticketStatus)} />
          </div>
        </div>
      )}

      {tab === 'faq' && (
        <div className="card">
          <div className="card-head">
            <h3>高频问题速查</h3>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <span className="hint">共 {FAQS.length} 条 · 匹配 {FAQS.filter(([q, a]) => !faqKw.trim() || (q + a).toLowerCase().includes(faqKw.trim().toLowerCase())).length} 条</span>
              <input
                className="input" style={{ width: 240, height: 30 }}
                value={faqKw} onChange={(e) => setFaqKw(e.target.value)}
                placeholder="输入关键词模糊检索，如：逾期、扣款"
              />
            </div>
          </div>
          <div className="card-body grid g3">
            {FAQS.filter(([q, a]) => !faqKw.trim() || (q + a).toLowerCase().includes(faqKw.trim().toLowerCase())).map(([q, a]) => (
              <div key={q} style={{ padding: 12, border: '1px solid var(--line)', borderRadius: 8 }}>
                <div style={{ fontWeight: 600, marginBottom: 4 }}>{q}</div>
                <div className="sub">{a}</div>
              </div>
            ))}
            {FAQS.filter(([q, a]) => !faqKw.trim() || (q + a).toLowerCase().includes(faqKw.trim().toLowerCase())).length === 0 && (
              <div className="empty" style={{ gridColumn: '1 / -1' }}>未找到匹配的问题，请更换关键词</div>
            )}
          </div>
        </div>
      )}

      {modal && (
        <Modal
          title="新建服务工单"
          width={680}
          onClose={() => setModal(null)}
          footer={modal.step === 'search' ? (
            <>
              <button className="btn" onClick={() => setModal(null)}>取消</button>
              <button className="btn primary" onClick={searchTicketContract}>查询合同</button>
            </>
          ) : (
            <>
              <button className="btn" onClick={() => { setModal({ ...modal, step: 'search', contract_id: null, contract: null }); setTicketCandidates(null) }}>上一步</button>
              <button className="btn primary" disabled={saving} onClick={submitTicket}>{saving ? '提交中…' : '提交工单'}</button>
            </>
          )}
        >
          {modal.step === 'search' && (
            <>
              <div className="section-title">第一步：查询并确定合同</div>
              <div className="field" style={{ marginBottom: 12 }}>
                <label>手机号 / 身份证号 / 合同号<i>*</i></label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    className="input" value={ticketKw} autoFocus
                    onChange={(e) => setTicketKw(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && searchTicketContract()}
                    placeholder="请输入手机号、身份证号或合同号"
                  />
                  <button className="btn primary" onClick={searchTicketContract}>查询</button>
                </div>
              </div>
              {ticketCandidates === null && <div className="empty">输入客户手机号、身份证号或合同号，查询并选择要关联的合同</div>}
              {ticketCandidates && ticketCandidates.length === 0 && <div className="empty">未找到匹配的合同</div>}
              {ticketCandidates && ticketCandidates.length > 0 && (
                <div style={{ border: '1px solid var(--line)', borderRadius: 9, overflow: 'hidden' }}>
                  <table>
                    <thead><tr><th>合同编号</th><th>客户</th><th>手机号</th><th>产品</th><th>贷款金额</th><th>状态</th><th></th></tr></thead>
                    <tbody>
                      {ticketCandidates.map((ct) => (
                        <tr key={ct.id}>
                          <td className="mono">{ct.contract_no}</td>
                          <td>{ct.customer_name}</td>
                          <td>{maskPhone(ct.phone)}</td>
                          <td>{ct.product_name}</td>
                          <td className="num">{money(ct.loan_amount)}</td>
                          <td><Tag map={CONTRACT_STATUS} value={ct.status} /></td>
                          <td><button className="btn sm primary" onClick={() => pickTicketContract(ct)}>选择</button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}

          {modal.step === 'form' && (
            <>
              <div className="section-title">第二步：填写工单信息</div>
              {modal.contract && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', border: '1px solid var(--line)', borderRadius: 9, marginBottom: 14, background: '#f8fafd' }}>
                  <div className="avatar">{modal.contract.customer_name[0]}</div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 600 }}>{modal.contract.customer_name} <span className="sub" style={{ fontWeight: 400 }}>· {maskPhone(modal.contract.phone)} · {modal.contract.city}</span></div>
                    <div className="sub">关联合同：<span className="mono">{modal.contract.contract_no}</span> · {modal.contract.product_name} · {money(modal.contract.loan_amount)}</div>
                  </div>
                  <Tag map={CONTRACT_STATUS} value={modal.contract.status} />
                </div>
              )}
              <div className="form-grid" style={{ gridTemplateColumns: 'repeat(2,1fr)' }}>
                <Field label="咨询类型" required>
                  <select className="input" value={modal.category} onChange={(e) => setModal({ ...modal, category: e.target.value })}>
                    {CATEGORIES.map((x) => <option key={x}>{x}</option>)}
                  </select>
                </Field>
                <Field label="来电渠道">
                  <select className="input" value={modal.channel} onChange={(e) => setModal({ ...modal, channel: e.target.value })}>
                    {['电话', '在线', '到店'].map((x) => <option key={x}>{x}</option>)}
                  </select>
                </Field>
              </div>
              <div className="field" style={{ marginTop: 14 }}>
                <label>问题描述</label>
                <textarea className="input" style={{ height: 80 }} value={modal.description} onChange={(e) => setModal({ ...modal, description: e.target.value })} placeholder="请描述客户咨询内容" />
              </div>
            </>
          )}
        </Modal>
      )}

      {confirmClose && (
        <Modal
          title="确认办结工单"
          width={440}
          onClose={() => setConfirmClose(null)}
          footer={(
            <>
              <button className="btn" onClick={() => setConfirmClose(null)}>取消</button>
              <button
                className="btn primary"
                onClick={() => { setClosing(confirmClose); setCloseResult(''); setConfirmClose(null) }}
              >
                确认办结
              </button>
            </>
          )}
        >
          <div style={{ fontSize: 13, lineHeight: 1.8 }}>
            确定要办结工单 <b>{confirmClose.ticket_no}</b>（客户 {confirmClose.customer_name} · {confirmClose.category}）吗？
            <div className="sub" style={{ marginTop: 6 }}>确认后需填写处理结果并提交办结。</div>
          </div>
        </Modal>
      )}

      {closing && (
        <Modal
          title={`办结工单 · ${closing.ticket_no}`}
          width={520}
          onClose={() => setClosing(null)}
          footer={(
            <>
              <button className="btn" onClick={() => setClosing(null)}>取消</button>
              <button className="btn primary" disabled={saving} onClick={submitClose}>{saving ? '保存中…' : '确认办结'}</button>
            </>
          )}
        >
          <div className="kv" style={{ marginBottom: 14 }}>
            <dt>客户</dt><dd>{closing.customer_name} · {closing.phone}</dd>
            <dt>关联合同</dt><dd className="mono">{closing.contract_no || '—'}</dd>
            <dt>咨询类型</dt><dd>{closing.category}</dd>
            <dt>问题描述</dt><dd>{closing.description || '—'}</dd>
          </div>
          <div className="field">
            <label>处理结果<i>*</i></label>
            <textarea className="input" style={{ height: 80 }} value={closeResult} onChange={(e) => setCloseResult(e.target.value)} placeholder="填写处理结果与答复内容" />
          </div>
        </Modal>
      )}

      {contractDetail && (
        <Modal
          title={`合同详情 · ${contractDetail.contract_no}`}
          width={780}
          onClose={() => setContractDetail(null)}
          footer={(
            <>
              <button className="btn" onClick={() => setContractDetail(null)}>关闭</button>
              <button className="btn primary" onClick={() => setPlanDetail(contractDetail)}>还款计划</button>
            </>
          )}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
            <div className="avatar" style={{ width: 44, height: 44, fontSize: 16 }}>{contractDetail.customer_name[0]}</div>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 650, fontSize: 16 }}>{contractDetail.customer_name}</div>
              <div className="sub">{maskPhone(contractDetail.phone)} · {contractDetail.city} · 身份证 {contractDetail.id_card}</div>
            </div>
            <Tag map={CONTRACT_STATUS} value={contractDetail.status} />
          </div>

          <div className="section-title">合同信息</div>
          <div className="kv" style={{ marginBottom: 16 }}>
            <dt>合同编号</dt><dd className="mono">{contractDetail.contract_no}</dd>
            <dt>贷款产品</dt><dd>{contractDetail.product_name}（{contractDetail.car_model}）</dd>
            <dt>年利率 / 期限</dt><dd>{contractDetail.annual_rate}% · {contractDetail.term_months} 个月</dd>
            <dt>贷款本金</dt><dd className="num">{money(contractDetail.loan_amount)}</dd>
            <dt>月供（等额本息）</dt><dd className="num">{money(contractDetail.monthly_payment, 2)}</dd>
            <dt>利息总额</dt><dd className="num">{money(contractDetail.total_interest, 2)}</dd>
            <dt>还款总额</dt><dd className="num">{money(contractDetail.total_repay, 2)}</dd>
            <dt>放款日</dt><dd>{contractDetail.disbursed_at}</dd>
            <dt>首次还款日</dt><dd>{contractDetail.first_due_date}</dd>
            <dt>签署时间</dt><dd>{contractDetail.signed_at || '未签署'}</dd>
          </div>

          <div className="section-title">还款情况</div>
          <div className="mini-stats" style={{ padding: '12px 14px', border: '1px solid var(--line)', borderRadius: 9 }}>
            <div className="ms"><span>已还期数</span><b className="num">{contractDetail.paid_periods} / {contractDetail.term_months}</b></div>
            <div className="ms"><span>已还金额</span><b className="num">{money(contractDetail.paid_amount)}</b></div>
            <div className="ms"><span>未还金额</span><b className="num" style={{ color: contractDetail.unpaid_amount > 0 ? 'var(--bad)' : undefined }}>{money(contractDetail.unpaid_amount)}</b></div>
            <div className="ms"><span>当前逾期</span><b className="num" style={{ color: contractDetail.overdue_days > 0 ? 'var(--bad)' : undefined }}>{contractDetail.overdue_days} 天</b></div>
            <div className="ms"><span>下次还款日</span><b className="num" style={{ fontSize: 15 }}>{contractDetail.next_due || '—'}</b></div>
          </div>

          <div className="section-title" style={{ marginTop: 16 }}>历史工单</div>
          {historyTickets.length === 0 ? (
            <div className="sub">该合同暂无历史服务工单</div>
          ) : (
            <div style={{ border: '1px solid var(--line)', borderRadius: 9, overflow: 'hidden' }}>
              <table>
                <thead><tr><th>工单号</th><th>咨询类型</th><th>渠道</th><th>受理人</th><th>状态</th><th>创建时间</th><th>处理结果</th></tr></thead>
                <tbody>
                  {historyTickets.map((t) => (
                    <tr key={t.id}>
                      <td className="mono">{t.ticket_no}</td>
                      <td>{t.category}</td>
                      <td>{t.channel}</td>
                      <td>{t.handler}</td>
                      <td><Tag map={TASK_STATUS} value={t.status} /></td>
                      <td>{t.created_at}</td>
                      <td className="sub">{t.result || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Modal>
      )}

      {planDetail && (
        <Modal
          title={`还款计划 · ${planDetail.contract_no}（${planDetail.customer_name}）`}
          width={980}
          onClose={() => setPlanDetail(null)}
          footer={(
            <>
              <button className="btn" onClick={() => setPlanDetail(null)}>返回合同详情</button>
              <button className="btn primary" onClick={() => setPlanDetail(null)}>关闭</button>
            </>
          )}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', marginBottom: 14 }}>
            <Tag map={CONTRACT_STATUS} value={planDetail.status} />
            <span className="sub">{planDetail.product_name} · {planDetail.annual_rate}% · {planDetail.term_months} 个月 · 月供 {money(planDetail.monthly_payment, 2)}</span>
            <span style={{ marginLeft: 'auto', display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <span className="tag ok">已还款</span><span className="tag warn">待扣款</span><span className="tag bad">扣款失败 / 逾期</span>
            </span>
          </div>
          <div className="mini-stats" style={{ marginBottom: 14, padding: '12px 14px', border: '1px solid var(--line)', borderRadius: 9 }}>
            <div className="ms"><span>贷款本金</span><b className="num">{money(planDetail.loan_amount)}</b></div>
            <div className="ms"><span>已还期数</span><b className="num">{planDetail.paid_periods} / {planDetail.term_months}</b></div>
            <div className="ms"><span>已还金额</span><b className="num">{money(planDetail.paid_amount)}</b></div>
            <div className="ms"><span>未还金额</span><b className="num" style={{ color: planDetail.unpaid_amount > 0 ? 'var(--bad)' : undefined }}>{money(planDetail.unpaid_amount)}</b></div>
            <div className="ms"><span>当前逾期</span><b className="num" style={{ color: planDetail.overdue_days > 0 ? 'var(--bad)' : undefined }}>{planDetail.overdue_days} 天</b></div>
            <div className="ms"><span>下次还款日</span><b className="num" style={{ fontSize: 15 }}>{planDetail.next_due || '—'}</b></div>
          </div>
          <div style={{ border: '1px solid var(--line)', borderRadius: 9, overflow: 'hidden' }}>
            <table>
              <thead><tr><th>期次</th><th>应还日期</th><th>应还本金</th><th>应还利息</th><th>应还总额</th><th>实还金额</th><th>扣款状态</th><th>失败原因 / 备注</th></tr></thead>
              <tbody>
                {planDetail.schedules.map((s) => (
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

      {ticketDetail && (
        <Modal
          title={`服务工单详情 · ${ticketDetail.ticket.ticket_no}`}
          width={820}
          onClose={() => setTicketDetail(null)}
          footer={<button className="btn primary" onClick={() => setTicketDetail(null)}>关闭</button>}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
            <div className="avatar" style={{ width: 40, height: 40, fontSize: 15 }}>{ticketDetail.ticket.customer_name[0]}</div>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 650, fontSize: 15 }}>{ticketDetail.ticket.customer_name} <span className="sub" style={{ fontWeight: 400 }}>· {ticketDetail.ticket.phone}</span></div>
              <div className="sub">{ticketDetail.ticket.category} · {ticketDetail.ticket.channel} · 受理人 {ticketDetail.ticket.handler}</div>
            </div>
            <Tag map={TASK_STATUS} value={ticketDetail.ticket.status} />
          </div>

          <div className="section-title">工单信息</div>
          <div className="kv" style={{ marginBottom: 16 }}>
            <dt>工单号</dt><dd className="mono">{ticketDetail.ticket.ticket_no}</dd>
            <dt>关联合同号</dt><dd className="mono">{ticketDetail.ticket.contract_no || '未关联'}</dd>
            <dt>咨询类型</dt><dd>{ticketDetail.ticket.category}</dd>
            <dt>来电渠道</dt><dd>{ticketDetail.ticket.channel}</dd>
            <dt>受理人</dt><dd>{ticketDetail.ticket.handler}</dd>
            <dt>创建时间</dt><dd>{ticketDetail.ticket.created_at}</dd>
            <dt>办结时间</dt><dd>{ticketDetail.ticket.closed_at || '—'}</dd>
            <dt>问题描述</dt><dd>{ticketDetail.ticket.description || '—'}</dd>
            <dt>处理结果</dt><dd>{ticketDetail.ticket.result || '—'}</dd>
          </div>

          <div className="section-title">关联合同信息</div>
          {!ticketDetail.contract ? (
            <div className="sub">该工单未关联合同</div>
          ) : (
            <>
              <div className="kv" style={{ marginBottom: 14 }}>
                <dt>合同编号</dt><dd className="mono">{ticketDetail.contract.contract_no}</dd>
                <dt>客户</dt><dd>{ticketDetail.contract.customer_name} · {maskPhone(ticketDetail.contract.phone)} · {ticketDetail.contract.city}</dd>
                <dt>身份证号</dt><dd className="mono">{ticketDetail.contract.id_card}</dd>
                <dt>贷款产品</dt><dd>{ticketDetail.contract.product_name}（{ticketDetail.contract.car_model}）</dd>
                <dt>年利率 / 期限</dt><dd>{ticketDetail.contract.annual_rate}% · {ticketDetail.contract.term_months} 个月</dd>
                <dt>贷款本金</dt><dd className="num">{money(ticketDetail.contract.loan_amount)}</dd>
                <dt>月供（等额本息）</dt><dd className="num">{money(ticketDetail.contract.monthly_payment, 2)}</dd>
                <dt>还款总额</dt><dd className="num">{money(ticketDetail.contract.total_repay, 2)}</dd>
                <dt>放款日 / 首次还款日</dt><dd>{ticketDetail.contract.disbursed_at} / {ticketDetail.contract.first_due_date}</dd>
                <dt>合同状态</dt><dd><Tag map={CONTRACT_STATUS} value={ticketDetail.contract.status} /></dd>
              </div>
              <div className="mini-stats" style={{ padding: '12px 14px', border: '1px solid var(--line)', borderRadius: 9 }}>
                <div className="ms"><span>已还期数</span><b className="num">{ticketDetail.contract.paid_periods} / {ticketDetail.contract.term_months}</b></div>
                <div className="ms"><span>已还金额</span><b className="num">{money(ticketDetail.contract.paid_amount)}</b></div>
                <div className="ms"><span>未还金额</span><b className="num" style={{ color: ticketDetail.contract.unpaid_amount > 0 ? 'var(--bad)' : undefined }}>{money(ticketDetail.contract.unpaid_amount)}</b></div>
                <div className="ms"><span>当前逾期</span><b className="num" style={{ color: ticketDetail.contract.overdue_days > 0 ? 'var(--bad)' : undefined }}>{ticketDetail.contract.overdue_days} 天</b></div>
                <div className="ms"><span>下次还款日</span><b className="num" style={{ fontSize: 15 }}>{ticketDetail.contract.next_due || '—'}</b></div>
              </div>
            </>
          )}
        </Modal>
      )}
    </div>
  )
}
