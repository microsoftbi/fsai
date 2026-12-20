import { useEffect, useMemo, useState } from 'react'
import { api } from '../api'
import { Modal, Tag, Field, RadioGroup, Pager } from '../components/ui'
import { useToast } from '../components/toast'
import { money, APP_STATUS, monthlyPayment, maskPhone } from '../utils'

const CITIES = ['上海市', '北京市', '广州市', '深圳市', '杭州市', '成都市', '苏州市', '南京市']
const EDU = ['硕士及以上', '本科', '大专', '高中及以下']
const MARITAL = ['已婚', '未婚', '离异']
const OCCUPATIONS = ['企业职员', '个体经营者', '公务员', '事业单位职员', '教师', '医生', '工程师', '财务/会计', '销售人员', '自由职业', '其他']
const STORES = ['上海浦东星徽 4S 店', '上海闵行宝骏 4S 店', '北京朝阳奥通 4S 店', '广州天河星耀 4S 店']

const INIT = {
  customer_name: '', id_card: '', phone: '', city: '上海市', education: '本科',
  marital_status: '已婚', has_house: true, has_overdue_credit: false, has_children: false,
  monthly_income: '', employer: '', occupation: OCCUPATIONS[0],
  store_name: STORES[0], product_id: '', loan_amount: '', down_payment_ratio: 0,
}

export default function Loans() {
  const toast = useToast()
  const [products, setProducts] = useState([])
  const [list, setList] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState(INIT)
  const [saving, setSaving] = useState(false)
  const [keyword, setKeyword] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [detail, setDetail] = useState(null)
  const [editing, setEditing] = useState(null)  // 正在编辑的已拒绝申请

  const openDetail = async (id) => {
    try {
      setDetail(await api.get(`/loans/${id}`))
    } catch (e) {
      toast(e.message)
    }
  }

  const fetchList = (pg, kw, st) => api.get(
    `/loans?page=${pg}&page_size=20&status=${encodeURIComponent(st)}&keyword=${encodeURIComponent(kw.trim())}`
  ).then((res) => { setList(res.items); setTotal(res.total) }).finally(() => setLoading(false))
  const load = () => fetchList(page, keyword, statusFilter)

  useEffect(() => {
    api.get('/products').then((ps) => setProducts(ps.filter((p) => p.status === 'active')))
  }, [])

  useEffect(() => {
    const t = setTimeout(() => { fetchList(page, keyword, statusFilter) }, keyword ? 250 : 0)
    return () => clearTimeout(t)
  }, [page, keyword, statusFilter])

  // 编辑被拒绝申请时，若原产品已不在上架列表，则用申请快照补齐选项
  const productOptions = useMemo(() => {
    if (!editing || products.some((p) => p.id === editing.product_id)) return products
    return [...products, {
      id: editing.product_id, name: editing.product_name, car_model: editing.car_model,
      car_price: editing.car_price, annual_rate: editing.annual_rate, term_months: editing.term_months,
    }]
  }, [products, editing])

  const product = productOptions.find((p) => p.id === Number(form.product_id))
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  const openForm = () => {
    setEditing(null)
    setForm({ ...INIT, product_id: products[0]?.id || '', loan_amount: products[0]?.car_price || '' })
    setShowForm(true)
  }

  const openEdit = (a) => {
    setEditing(a)
    setForm({
      customer_name: a.customer_name, id_card: a.id_card, phone: a.phone, city: a.city,
      education: a.education, marital_status: a.marital_status, has_house: a.has_house,
      has_overdue_credit: a.has_overdue_credit, has_children: a.has_children,
      monthly_income: a.monthly_income || '', employer: a.employer || '',
      occupation: OCCUPATIONS.includes(a.occupation) ? a.occupation : (a.occupation || OCCUPATIONS[0]),
      store_name: a.store_name || STORES[0], product_id: a.product_id,
      loan_amount: a.loan_amount, down_payment_ratio: a.down_payment_ratio || 0,
    })
    setShowForm(true)
  }

  const onProductChange = (id) => {
    const p = productOptions.find((x) => x.id === Number(id))
    setForm((f) => ({ ...f, product_id: Number(id), loan_amount: p ? p.car_price : '' }))
  }

  const preview = useMemo(() => {
    if (!product || !form.loan_amount) return null
    const P = Number(form.loan_amount)
    const m = monthlyPayment(P, product.annual_rate, product.term_months)
    const total = m * product.term_months
    return { monthly: m, total, interest: total - P }
  }, [product, form.loan_amount])

  const submit = async () => {
    if (!form.customer_name.trim() || !form.id_card.trim() || !form.phone.trim()) {
      toast('请完整填写客户姓名、身份证号、手机号'); return
    }
    setSaving(true)
    try {
      const body = {
        ...form,
        monthly_income: Number(form.monthly_income) || 0,
        product_id: Number(form.product_id),
        loan_amount: Number(form.loan_amount),
        down_payment_ratio: Number(form.down_payment_ratio) || 0,
      }
      if (editing) {
        const res = await api.put(`/loans/${editing.id}`, body)
        toast(`申请单 ${res.app_no} 已修改并重新提交，进入审批队列`)
      } else {
        const res = await api.post('/loans', body)
        toast(`申请单 ${res.app_no} 已提交，流转至贷款审批环节`)
      }
      setShowForm(false)
      setEditing(null)
      if (page !== 1) setPage(1)
      else load()
    } catch (e) {
      toast(e.message)
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <div className="empty">加载中…</div>

  return (
    <div>
      <div className="page-head">
        <div><h1>贷款录入</h1><p>4S 店录入贷款申请，校验客户资料完整性后提交审批。真实场景中，贷款申请还需要上传很多扫描件材料，这里只做技术展示故忽略。</p></div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button className="btn primary" onClick={openForm}>+ 新建贷款申请</button>
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <h3>贷款申请列表</h3>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <span className="hint">共 {total.toLocaleString()} 笔</span>
            <select className="input" style={{ width: 130, height: 30 }} value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1) }}>
              <option value="">全部状态</option>
              {Object.entries(APP_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
            <input className="input" style={{ width: 220, height: 30 }} placeholder="搜索单号 / 姓名 / 手机号" value={keyword} onChange={(e) => { setKeyword(e.target.value); setPage(1) }} />
          </div>
        </div>
        <table>
          <thead><tr><th>申请单号</th><th>客户</th><th>手机号</th><th>申请城市</th><th>产品</th><th>贷款金额</th><th>提交时间</th><th>状态</th><th>操作</th></tr></thead>
          <tbody>
            {list.length === 0 && <tr><td colSpan={9} className="empty">{total === 0 && !keyword && !statusFilter ? '暂无贷款申请，点击右上角「新建贷款申请」开始录入' : '未找到符合条件的贷款申请'}</td></tr>}
            {list.map((a) => (
              <tr key={a.id}>
                <td><button className="btn sm link mono" style={{ padding: 0 }} onClick={() => openDetail(a.id)}>{a.app_no}</button></td>
                <td>{a.customer_name}</td>
                <td>{maskPhone(a.phone)}</td>
                <td>{a.city}</td>
                <td>{a.product_name}</td>
                <td className="num">{money(a.loan_amount)}</td>
                <td>{a.submitted_at}</td>
                <td><Tag map={APP_STATUS} value={a.status} /></td>
                <td>
                  {a.status === 'rejected'
                    ? <button className="btn sm link" onClick={() => openEdit(a)}>编辑</button>
                    : <span className="sub">—</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <Pager page={page} pageSize={20} total={total} onChange={setPage} />
      </div>

      {showForm && (
        <Modal
          title={editing ? `编辑贷款申请 · ${editing.app_no}` : '新建贷款申请'}
          width={920}
          onClose={() => { if (!saving) { setShowForm(false); setEditing(null) } }}
          footer={(
            <>
              <button className="btn" disabled={saving} onClick={() => { setShowForm(false); setEditing(null) }}>取消</button>
              <button className="btn primary" disabled={saving} onClick={submit}>
                {saving ? '提交中…' : editing ? '重新提交' : '提交审批'}
              </button>
            </>
          )}
        >
          {editing && editing.review_comment && (
            <div style={{ marginBottom: 14, padding: '10px 12px', borderRadius: 8, background: 'var(--bad-soft)', color: 'var(--bad)', fontSize: 12 }}>
              上次拒绝原因：{editing.review_comment}
            </div>
          )}
          <div className="section-title">客户基本信息</div>
          <div className="form-grid">
            <Field label="姓名" required>
              <input className="input" value={form.customer_name} onChange={(e) => set('customer_name', e.target.value)} placeholder="请输入客户姓名" />
            </Field>
            <Field label="身份证号" required>
              <input className="input mono" value={form.id_card} onChange={(e) => set('id_card', e.target.value)} placeholder="18 位身份证号" maxLength={18} />
            </Field>
            <Field label="手机号" required>
              <input className="input" value={form.phone} onChange={(e) => set('phone', e.target.value)} placeholder="11 位手机号" maxLength={11} />
            </Field>
            <Field label="贷款申请发生地（城市）" required>
              <select className="input" value={form.city} onChange={(e) => set('city', e.target.value)}>
                {CITIES.map((c) => <option key={c}>{c}</option>)}
              </select>
            </Field>
            <Field label="学历" required>
              <select className="input" value={form.education} onChange={(e) => set('education', e.target.value)}>
                {EDU.map((c) => <option key={c}>{c}</option>)}
              </select>
            </Field>
            <Field label="婚姻状况" required>
              <select className="input" value={form.marital_status} onChange={(e) => set('marital_status', e.target.value)}>
                {MARITAL.map((c) => <option key={c}>{c}</option>)}
              </select>
            </Field>
            <Field label="是否有名下房产" required>
              <RadioGroup options={[{ label: '是', value: true }, { label: '否', value: false }]} value={form.has_house} onChange={(v) => set('has_house', v)} />
            </Field>
            <Field label="征信是否有逾期记录" required>
              <RadioGroup options={[{ label: '是', value: true }, { label: '否', value: false }]} value={form.has_overdue_credit} onChange={(v) => set('has_overdue_credit', v)} />
            </Field>
            <Field label="是否有子女" required>
              <RadioGroup options={[{ label: '是', value: true }, { label: '否', value: false }]} value={form.has_children} onChange={(v) => set('has_children', v)} />
            </Field>
            <Field label="月收入（元）" required>
              <input className="input num" type="number" min="0" value={form.monthly_income} onChange={(e) => set('monthly_income', e.target.value)} placeholder="请输入月收入" />
            </Field>
            <Field label="工作单位" required>
              <input className="input" value={form.employer} onChange={(e) => set('employer', e.target.value)} placeholder="请输入工作单位" />
            </Field>
            <Field label="职业" required>
              <select className="input" value={form.occupation} onChange={(e) => set('occupation', e.target.value)}>
                {OCCUPATIONS.map((o) => <option key={o}>{o}</option>)}
              </select>
            </Field>
          </div>

          <div className="section-title" style={{ marginTop: 18 }}>贷款方案</div>
          <div className="form-grid">
            <Field label="所属 4S 店" required>
              <select className="input" value={form.store_name} onChange={(e) => set('store_name', e.target.value)}>
                {STORES.map((s) => <option key={s}>{s}</option>)}
              </select>
            </Field>
            <Field label="选择产品" required>
              <select className="input" value={form.product_id} onChange={(e) => onProductChange(e.target.value)}>
                {productOptions.map((p) => (
                  <option key={p.id} value={p.id}>{p.name} · {p.car_price / 10000}万 / {p.annual_rate}% / {p.term_months}期</option>
                ))}
              </select>
            </Field>
            <Field label="车型 / 车价">
              <input className="input" value={product ? `${product.car_model} · ${money(product.car_price)}` : '—'} disabled />
            </Field>
            <Field label="年利率 / 期限">
              <input className="input" value={product ? `${product.annual_rate}% · ${product.term_months} 个月` : '—'} disabled />
            </Field>
            <Field label="贷款金额" required>
              <input className="input num" type="number" value={form.loan_amount} onChange={(e) => set('loan_amount', e.target.value)} />
            </Field>
            <Field label="首付比例（%）">
              <input className="input num" type="number" value={form.down_payment_ratio} onChange={(e) => set('down_payment_ratio', e.target.value)} />
            </Field>
          </div>

          <div style={{ marginTop: 16, padding: '12px 14px', borderRadius: 9, background: 'var(--brand-soft)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <span style={{ color: '#2a5cc9' }}>方案试算（等额本息）</span>
            <div style={{ display: 'flex', gap: 22, alignItems: 'baseline' }}>
              <span style={{ color: '#2a5cc9', fontSize: 12 }}>月供 <b className="num" style={{ fontSize: 18, color: 'var(--brand)' }}>{preview ? money(preview.monthly, 2) : '—'}</b></span>
              <span style={{ color: '#2a5cc9', fontSize: 12 }}>利息总额 <b className="num">{preview ? money(preview.interest, 2) : '—'}</b></span>
              <span style={{ color: '#2a5cc9', fontSize: 12 }}>还款总额 <b className="num">{preview ? money(preview.total, 2) : '—'}</b></span>
            </div>
          </div>
          {form.has_overdue_credit && (
            <div style={{ marginTop: 10, padding: '8px 12px', borderRadius: 8, background: 'var(--warn-soft)', color: '#9a6200', fontSize: 11.5 }}>
              提示：客户征信存在逾期记录，提交后审批环节将重点审核。
            </div>
          )}
        </Modal>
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
    </div>
  )
}
