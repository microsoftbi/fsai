export const money = (n, digits = 0) => {
  if (n === null || n === undefined) return '—'
  return '¥ ' + Number(n).toLocaleString('zh-CN', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
}

export const wan = (n) => (Number(n) / 10000).toFixed(1)

export const PRODUCT_STATUS = {
  active: { label: '已上架', cls: 'ok' },
  draft: { label: '草稿', cls: 'warn' },
  offline: { label: '已下架', cls: 'gray' },
}

export const APP_STATUS = {
  pending: { label: '待审批', cls: 'warn' },
  approved: { label: '审批通过', cls: 'ok' },
  rejected: { label: '已拒绝', cls: 'bad' },
  contracted: { label: '已转合同', cls: 'info' },
}

export const CONTRACT_STATUS = {
  pending_sign: { label: '待签署', cls: 'warn' },
  active: { label: '正常', cls: 'ok' },
  overdue: { label: '逾期', cls: 'bad' },
  settled: { label: '已结清', cls: 'gray' },
}

export const SCHEDULE_STATUS = {
  paid: { label: '已还款', cls: 'ok' },
  pending: { label: '待扣款', cls: 'warn' },
  failed: { label: '扣款失败', cls: 'bad' },
  overdue: { label: '逾期', cls: 'bad' },
}

export const STRATEGY = {
  sms: { label: '短信提醒', cls: 'warn' },
  phone: { label: '电话催收', cls: 'warn' },
  visit: { label: '上门催收', cls: 'bad' },
}

export const COLLECTION_STATUS = {
  pending: { label: '待执行', cls: 'warn' },
  in_progress: { label: '跟进中', cls: 'info' },
  done: { label: '已完成', cls: 'ok' },
}

export const TASK_STATUS = {
  processing: { label: '处理中', cls: 'warn' },
  closed: { label: '已办结', cls: 'ok' },
}

export const fmtRate = (r) => `${r}%`

export const maskPhone = (p) => (p && p.length === 11 ? p.slice(0, 3) + '****' + p.slice(7) : p)

export function monthlyPayment(principal, annualRate, term) {
  const r = annualRate / 100 / 12
  if (!r) return principal / term
  const f = Math.pow(1 + r, term)
  return (principal * r * f) / (f - 1)
}
