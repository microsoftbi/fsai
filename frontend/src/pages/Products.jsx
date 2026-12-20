import { useEffect, useState } from 'react'
import { api } from '../api'
import { Modal, Tag, Field } from '../components/ui'
import { useToast } from '../components/toast'
import { money, PRODUCT_STATUS, monthlyPayment } from '../utils'

const CARS = [
  ['A200', 200000], ['B200', 150000], ['C200', 300000], ['E200', 400000], ['S200', 800000],
]
const RATES = [3, 5, 8, 12]
const TERMS = [12, 24, 36, 48, 60]

const EMPTY = { name: '', car_model: 'A200', annual_rate: 5, term_months: 36, status: 'active' }

export default function Products() {
  const toast = useToast()
  const [list, setList] = useState([])
  const [loading, setLoading] = useState(true)
  const [modal, setModal] = useState(null)  // null | {id?, ...}
  const [saving, setSaving] = useState(false)
  const [confirm, setConfirm] = useState(null)  // 待确认上架/下架的产品
  const [toggling, setToggling] = useState(false)

  const load = () => api.get('/products').then(setList).finally(() => setLoading(false))
  useEffect(() => { load() }, [])

  const save = async () => {
    if (!modal.name.trim()) { toast('请填写产品名称'); return }
    setSaving(true)
    try {
      const body = {
        name: modal.name, car_model: modal.car_model,
        car_price: CARS.find((c) => c[0] === modal.car_model)[1],
        annual_rate: Number(modal.annual_rate),
        term_months: Number(modal.term_months),
        status: modal.status,
      }
      if (modal.id) await api.put(`/products/${modal.id}`, body)
      else await api.post('/products', body)
      toast(modal.id ? '产品已更新' : '产品已创建')
      setModal(null)
      load()
    } catch (e) {
      toast(e.message)
    } finally {
      setSaving(false)
    }
  }

  const doToggle = async () => {
    const p = confirm
    if (!p) return
    setToggling(true)
    try {
      await api.post(`/products/${p.id}/status`)
      toast(p.status === 'active' ? '产品已下架' : '产品已上架')
      setConfirm(null)
      load()
    } catch (e) {
      toast(e.message)
    } finally {
      setToggling(false)
    }
  }

  if (loading) return <div className="empty">加载中…</div>

  const carPrice = (model) => CARS.find((c) => c[0] === model)?.[1] || 0
  const active = list.filter((p) => p.status === 'active')
  const preview = modal ? {
    price: carPrice(modal.car_model),
    monthly: monthlyPayment(carPrice(modal.car_model), Number(modal.annual_rate), Number(modal.term_months)),
  } : null

  return (
    <div>
      <div className="page-head">
        <div><h1>产品设计</h1><p>根据车型属性搭配贷款利率与期限，生成可对外销售的金融产品组合</p></div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button className="btn primary" onClick={() => setModal({ ...EMPTY })}>+ 新建产品</button>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 14 }}>
        <div className="card-body" style={{ display: 'flex', gap: 26, alignItems: 'center', flexWrap: 'wrap' }}>
          <div>
            <div className="sub" style={{ marginBottom: 6 }}>车型基础库（5 款）</div>
            <div className="radio-row">
              {CARS.map(([m, p]) => <span key={m} className="radio-pill">{m} · {p / 10000}万</span>)}
            </div>
          </div>
          <div style={{ width: 1, height: 38, background: 'var(--line)' }} />
          <div>
            <div className="sub" style={{ marginBottom: 6 }}>可选年利率</div>
            <div className="radio-row">{RATES.map((r) => <span key={r} className="radio-pill">{r}%</span>)}</div>
          </div>
          <div style={{ width: 1, height: 38, background: 'var(--line)' }} />
          <div>
            <div className="sub" style={{ marginBottom: 6 }}>可选期限</div>
            <div className="radio-row">{TERMS.map((t) => <span key={t} className="radio-pill">{t}期</span>)}</div>
          </div>
        </div>
      </div>

      <div className="grid g4" style={{ marginBottom: 14 }}>
        {active.slice(0, 4).map((p, i) => (
          <div key={p.id} className={`card prod-card ${['', 'gold', 'ok', ''][i]}`}>
            <div className="p-strip" />
            <div className="p-car">{p.car_model} · {p.car_price / 10000}万</div>
            <div className="p-name">{p.name}</div>
            <div className="p-row"><span>年利率</span><b>{p.annual_rate}%</b></div>
            <div className="p-row"><span>期限</span><b>{p.term_months} 个月</b></div>
            <div className="p-row"><span>月供</span><b className="num">{money(p.monthly_payment)}</b></div>
            <div style={{ marginTop: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <Tag map={PRODUCT_STATUS} value={p.status} />
              <button className="btn sm" onClick={() => setModal({ ...p })}>编辑</button>
            </div>
          </div>
        ))}
        {active.length === 0 && <div className="card empty" style={{ gridColumn: '1 / -1' }}>暂无已上架产品</div>}
      </div>

      <div className="card">
        <div className="card-head">
          <h3>产品列表</h3>
          <span className="hint">共 {list.length} 个产品组合 · {active.length} 个已上架</span>
        </div>
        <table>
          <thead><tr><th>产品编号</th><th>产品名称</th><th>车型</th><th>车价</th><th>年利率</th><th>期限</th><th>月供（等额本息）</th><th>状态</th><th>操作</th></tr></thead>
          <tbody>
            {list.map((p) => (
              <tr key={p.id}>
                <td className="mono">{p.code}</td>
                <td>{p.name}</td>
                <td>{p.car_model}</td>
                <td className="num">{money(p.car_price)}</td>
                <td>{p.annual_rate}%</td>
                <td>{p.term_months} 个月</td>
                <td className="num">{money(p.monthly_payment)}</td>
                <td><Tag map={PRODUCT_STATUS} value={p.status} /></td>
                <td>
                  <button className="btn sm link" onClick={() => setModal({ ...p })}>编辑</button>
                  {p.status === 'active' ? (
                    <button className="btn sm link" style={{ color: 'var(--bad)' }} onClick={() => setConfirm(p)}>下架</button>
                  ) : (
                    <button className="btn sm link" onClick={() => setConfirm(p)}>上架</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modal && (
        <Modal
          title={modal.id ? '编辑贷款产品' : '新建贷款产品'}
          onClose={() => setModal(null)}
          footer={(
            <>
              <button className="btn" onClick={() => setModal(null)}>取消</button>
              <button className="btn primary" disabled={saving} onClick={save}>{saving ? '保存中…' : '保存'}</button>
            </>
          )}
        >
          <div className="section-title">车型属性</div>
          <div className="form-grid">
            <Field label="车型" required>
              <select className="input" value={modal.car_model} onChange={(e) => setModal({ ...modal, car_model: e.target.value })}>
                {CARS.map(([m, p]) => <option key={m} value={m}>{m}（{p / 10000}万）</option>)}
              </select>
            </Field>
            <Field label="车价">
              <input className="input num" value={money(preview.price)} disabled />
            </Field>
            <Field label="产品名称" required>
              <input className="input" value={modal.name} onChange={(e) => setModal({ ...modal, name: e.target.value })} placeholder="如：轻松贷 A200" />
            </Field>
          </div>
          <div className="section-title" style={{ marginTop: 18 }}>利率与期限组合</div>
          <div className="form-grid">
            <Field label="年利率" required>
              <select className="input" value={modal.annual_rate} onChange={(e) => setModal({ ...modal, annual_rate: e.target.value })}>
                {RATES.map((r) => <option key={r} value={r}>{r}%</option>)}
              </select>
            </Field>
            <Field label="贷款期限" required>
              <select className="input" value={modal.term_months} onChange={(e) => setModal({ ...modal, term_months: e.target.value })}>
                {TERMS.map((t) => <option key={t} value={t}>{t} 个月</option>)}
              </select>
            </Field>
            <Field label="上架状态">
              <select className="input" value={modal.status} onChange={(e) => setModal({ ...modal, status: e.target.value })}>
                <option value="active">保存并上架</option>
                <option value="draft">保存草稿</option>
              </select>
            </Field>
          </div>
          <div style={{ marginTop: 16, padding: '12px 14px', borderRadius: 9, background: 'var(--brand-soft)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ color: '#2a5cc9' }}>试算月供（等额本息）</span>
            <b className="num" style={{ fontSize: 18, color: 'var(--brand)' }}>{money(preview.monthly)} / 月</b>
          </div>
        </Modal>
      )}

      {confirm && (
        <Modal
          title={confirm.status === 'active' ? '确认下架产品' : '确认上架产品'}
          width={440}
          onClose={() => { if (!toggling) setConfirm(null) }}
          footer={(
            <>
              <button className="btn" disabled={toggling} onClick={() => setConfirm(null)}>取消</button>
              <button
                className={`btn ${confirm.status === 'active' ? 'danger' : 'primary'}`}
                disabled={toggling}
                onClick={doToggle}
              >
                {toggling ? '处理中…' : confirm.status === 'active' ? '确认下架' : '确认上架'}
              </button>
            </>
          )}
        >
          <div style={{ fontSize: 13, lineHeight: 1.8 }}>
            {confirm.status === 'active' ? (
              <>确定要下架产品 <b>{confirm.name}</b>（{confirm.code}）吗？<div className="sub" style={{ marginTop: 6 }}>下架后，4S 店将无法再选择该产品录入新的贷款申请，已生成的合同不受影响。</div></>
            ) : (
              <>确定要上架产品 <b>{confirm.name}</b>（{confirm.code}）吗？<div className="sub" style={{ marginTop: 6 }}>上架后，4S 店可在贷款录入时选择该产品。</div></>
            )}
          </div>
        </Modal>
      )}
    </div>
  )
}
