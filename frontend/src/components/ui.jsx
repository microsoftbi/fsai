export function Tag({ map, value }) {
  const m = map[value] || { label: value, cls: 'gray' }
  return <span className={`tag ${m.cls}`}>{m.label}</span>
}

export function Modal({ title, onClose, children, footer, width }) {
  return (
    <div className="mask" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="modal" style={width ? { width } : undefined}>
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="x" onClick={onClose}>×</button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  )
}

export function Drawer({ title, onClose, children, footer }) {
  return (
    <>
      <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,31,61,.25)', zIndex: 55 }} onClick={onClose} />
      <div className="drawer">
        <div className="drawer-head">
          <h3>{title}</h3>
          <button className="x" onClick={onClose}>×</button>
        </div>
        <div className="drawer-body">{children}</div>
        {footer && <div className="drawer-foot">{footer}</div>}
      </div>
    </>
  )
}

export function Field({ label, required, children }) {
  return (
    <div className="field">
      <label>{label}{required && <i>*</i>}</label>
      {children}
    </div>
  )
}

export function RadioGroup({ options, value, onChange }) {
  return (
    <div className="radio-row">
      {options.map((o) => (
        <span
          key={String(o.value)}
          className={`radio-pill ${value === o.value ? 'on' : ''}`}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </span>
      ))}
    </div>
  )
}

export const Icon = ({ name, size = 16 }) => {
  const paths = {
    dashboard: <><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>,
    chart: <><path d="M3 20h18" /><rect x="5" y="11" width="3.2" height="6" rx="1" /><rect x="10.4" y="6" width="3.2" height="11" rx="1" /><rect x="15.8" y="9" width="3.2" height="8" rx="1" /></>,
    products: <><path d="M3 8l9-5 9 5-9 5-9-5z" /><path d="M3 8v8l9 5 9-5V8" /><path d="M12 13v8" /></>,
    loans: <><path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8l-5-5z" /><path d="M14 3v5h5" /><path d="M9 13h6M9 17h4" /></>,
    approval: <><path d="M9 11l3 3 8-8" /><path d="M20 12v6a2 2 0 01-2 2H6a2 2 0 01-2-2V6a2 2 0 012-2h9" /></>,
    contracts: <><path d="M4 4h13l3 3v13H4z" /><path d="M8 10h8M8 14h8M8 18h5" /></>,
    service: <><path d="M4 14v-2a8 8 0 0116 0v2" /><rect x="2" y="13" width="4" height="6" rx="1.5" /><rect x="18" y="13" width="4" height="6" rx="1.5" /><path d="M20 19a3 3 0 01-3 3h-3" /></>,
    collections: <><path d="M12 3v18M5 8h14M5 8l-2 6a4 4 0 008 0L9 8M19 8l-2 6a4 4 0 008 0l-2-6" /></>,
    users: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0113 0" /><circle cx="17" cy="9" r="2.5" /><path d="M17 14a4.5 4.5 0 015 4.5" /></>,
    bell: <><path d="M18 8a6 6 0 10-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" /><path d="M10 21h4" /></>,
    search: <><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></>,
    money: <path d="M12 2v20M17 6H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6" />,
    clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
    card: <><rect x="2" y="5" width="20" height="14" rx="2" /><path d="M2 10h20" /></>,
    warn: <><path d="M12 9v4M12 17h.01" /><path d="M10.3 3.9L2.5 18a2 2 0 001.7 3h15.6a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z" /></>,
    car: <><path d="M5 17h14M4 17V11l2-5h12l2 5v6h-2M7 17a2 2 0 104 0M13 17a2 2 0 104 0" /></>,
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      {paths[name] || null}
    </svg>
  )
}

export function Pager({ page, pageSize, total, onChange }) {
  if (!total) return null
  const pages = Math.max(1, Math.ceil(total / pageSize))
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 10, padding: '10px 16px', borderTop: '1px solid var(--line)' }}>
      <span className="sub">共 {Number(total).toLocaleString()} 条 · 第 {page} / {pages} 页</span>
      <button className="btn sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>上一页</button>
      <button className="btn sm" disabled={page >= pages} onClick={() => onChange(page + 1)}>下一页</button>
    </div>
  )
}
