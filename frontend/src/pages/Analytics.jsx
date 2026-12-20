import { useEffect, useMemo, useRef, useState } from 'react'
import * as echarts from 'echarts'
import chinaGeo from '../assets/china.json'
import { api } from '../api'

echarts.registerMap('china', chinaGeo)

const RANGES = [
  ['7d', '近 7 天'],
  ['30d', '近 30 天'],
  ['90d', '近 90 天'],
  ['all', '全部时间'],
]

const FONT = '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif'
const AXIS_LABEL = { color: '#6b7a90', fontSize: 11 }
const SPLIT_LINE = { lineStyle: { color: '#eef2f8' } }
const TOOLTIP = {
  backgroundColor: '#fff',
  borderColor: '#e4e9f2',
  borderWidth: 1,
  padding: [8, 12],
  textStyle: { color: '#1a2433', fontSize: 12 },
  extraCssText: 'box-shadow:0 6px 20px rgba(16,32,64,.12);border-radius:8px;',
}
const STATUS_COLOR = {
  '待审批': '#e8930c',
  '审批通过': '#2b6cf6',
  '已拒绝': '#e5484d',
  '已转合同': '#17a673',
}

const wanNum = (n) => Number((Number(n || 0) / 10000).toFixed(1)).toLocaleString('zh-CN')

function Chart({ option, height = 290 }) {
  const ref = useRef(null)
  useEffect(() => {
    if (!ref.current) return
    const chart = echarts.init(ref.current)
    chart.setOption(option)
    const ro = new ResizeObserver(() => chart.resize())
    ro.observe(ref.current)
    return () => { ro.disconnect(); chart.dispose() }
  }, [option])
  return <div ref={ref} style={{ width: '100%', height }} />
}

function Kpi({ title, value, unit, sub, color }) {
  return (
    <div className="card kpi">
      <div className="k-top">{title}</div>
      <div className="k-val num" style={{ color }}>
        {value}
        {unit && <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--muted)', marginLeft: 4 }}>{unit}</span>}
      </div>
      <div className="k-sub">{sub}</div>
    </div>
  )
}

export default function Analytics() {
  const [range, setRange] = useState('90d')
  const [city, setCity] = useState('全部')
  const [carModel, setCarModel] = useState('全部')
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let alive = true
    setLoading(true)
    const qs = `range=${encodeURIComponent(range)}&city=${encodeURIComponent(city)}&car_model=${encodeURIComponent(carModel)}`
    api.get(`/analytics?${qs}`)
      .then((res) => { if (alive) setData(res) })
      .catch(() => { if (alive) setData(null) })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [range, city, carModel])

  const kpis = data?.kpis
  const cities = data?.options?.cities || []
  const models = data?.options?.car_models || []

  const trendOption = useMemo(() => {
    const t = data?.trend || []
    return {
      textStyle: { fontFamily: FONT },
      color: ['#2b6cf6', '#17a673', '#e8930c'],
      grid: { left: 10, right: 16, top: 48, bottom: 6, containLabel: true },
      legend: { top: 4, right: 6, itemWidth: 14, itemHeight: 8, textStyle: { color: '#4a5a70', fontSize: 12 } },
      tooltip: {
        ...TOOLTIP,
        trigger: 'axis',
        formatter: (ps) => {
          const head = `<div style="font-weight:600;margin-bottom:5px">${ps[0].axisValue}</div>`
          const rows = ps.map((p) => {
            const isAmt = p.seriesName.includes('金额')
            const val = isAmt ? `${Number(p.value).toFixed(1)} 万元` : `${p.value} 笔`
            return `<div style="display:flex;justify-content:space-between;gap:18px;line-height:1.8"><span>${p.marker}${p.seriesName}</span><b>${val}</b></div>`
          }).join('')
          return head + rows
        },
      },
      xAxis: {
        type: 'category', boundaryGap: false, data: t.map((x) => x.label),
        axisTick: { show: false }, axisLine: { lineStyle: { color: '#dbe3f0' } }, axisLabel: AXIS_LABEL,
      },
      yAxis: [
        { type: 'value', name: '笔数', nameTextStyle: AXIS_LABEL, minInterval: 1, splitLine: SPLIT_LINE, axisLabel: AXIS_LABEL },
        { type: 'value', name: '万元', nameTextStyle: AXIS_LABEL, splitLine: { show: false }, axisLabel: AXIS_LABEL },
      ],
      series: [
        {
          name: '申请笔数', type: 'line', smooth: true, symbol: 'circle', symbolSize: 6,
          lineStyle: { width: 2.5 }, data: t.map((x) => x.applications),
          areaStyle: {
            color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: 'rgba(43,108,246,.22)' },
              { offset: 1, color: 'rgba(43,108,246,0)' },
            ]),
          },
        },
        {
          name: '放款笔数', type: 'line', smooth: true, symbol: 'circle', symbolSize: 6,
          lineStyle: { width: 2.5 }, data: t.map((x) => x.contracts),
        },
        {
          name: '放款金额（万元）', type: 'line', yAxisIndex: 1, smooth: true, symbol: 'circle', symbolSize: 5,
          lineStyle: { width: 2, type: 'dashed' },
          data: t.map((x) => Number((x.loan_amount / 10000).toFixed(1))),
        },
      ],
    }
  }, [data])

  const pieOption = useMemo(() => {
    const list = (data?.status_pie || []).map((d) => ({
      ...d, itemStyle: { color: STATUS_COLOR[d.name] || '#7c8db5' },
    }))
    return {
      textStyle: { fontFamily: FONT },
      tooltip: { ...TOOLTIP, trigger: 'item', formatter: '{b}<br/>{c} 笔（{d}%）' },
      legend: { bottom: 0, icon: 'circle', itemWidth: 9, itemHeight: 9, itemGap: 14, textStyle: { color: '#4a5a70', fontSize: 12 } },
      series: [{
        type: 'pie', radius: ['46%', '70%'], center: ['50%', '44%'], avoidLabelOverlap: true,
        itemStyle: { borderColor: '#fff', borderWidth: 2, borderRadius: 4 },
        label: { show: true, formatter: '{b}\n{c} 笔', color: '#31455f', fontSize: 11, lineHeight: 16 },
        labelLine: { length: 10, length2: 8, lineStyle: { color: '#c3cee0' } },
        data: list,
      }],
    }
  }, [data])

  const barOption = useMemo(() => {
    const list = data?.model_bar || []
    return {
      textStyle: { fontFamily: FONT },
      color: ['#2b6cf6', '#17a673'],
      grid: { left: 10, right: 12, top: 46, bottom: 6, containLabel: true },
      legend: { top: 4, right: 6, itemWidth: 14, itemHeight: 8, textStyle: { color: '#4a5a70', fontSize: 12 } },
      tooltip: { ...TOOLTIP, trigger: 'axis', axisPointer: { type: 'shadow', shadowStyle: { color: 'rgba(43,108,246,.06)' } } },
      xAxis: {
        type: 'category', data: list.map((m) => m.name),
        axisTick: { show: false }, axisLine: { lineStyle: { color: '#dbe3f0' } },
        axisLabel: { color: '#4a5a70', fontSize: 12 },
      },
      yAxis: { type: 'value', minInterval: 1, splitLine: SPLIT_LINE, axisLabel: AXIS_LABEL },
      series: [
        { name: '申请笔数', type: 'bar', barWidth: 16, itemStyle: { borderRadius: [4, 4, 0, 0] }, data: list.map((m) => m.applications) },
        { name: '合同笔数', type: 'bar', barWidth: 16, itemStyle: { borderRadius: [4, 4, 0, 0] }, data: list.map((m) => m.contracts) },
      ],
    }
  }, [data])

  const mapOption = useMemo(() => {
    const cities = (data?.map_cities || []).map((c) => ({
      name: c.name,
      value: [c.lng, c.lat, Number((c.value / 10000).toFixed(1))],
      applications: c.applications,
    }))
    const provs = (data?.map_provinces || []).map((p) => ({
      name: p.name, value: Number((p.value / 10000).toFixed(1)),
    }))
    const maxProv = Math.max(1, ...provs.map((p) => p.value))
    const maxCity = Math.max(1, ...cities.map((c) => c.value[2]))
    return {
      textStyle: { fontFamily: FONT },
      tooltip: {
        ...TOOLTIP,
        trigger: 'item',
        formatter: (p) => {
          if (p.seriesType === 'scatter') {
            return `<div style="font-weight:600;margin-bottom:4px">${p.name}</div>放款金额：<b>${p.value[2]} 万元</b><br/>申请笔数：<b>${p.data.applications} 笔</b>`
          }
          return `${p.name}<br/>放款金额：<b>${p.value ?? 0} 万元</b>`
        },
      },
      visualMap: {
        min: 0, max: maxProv, left: 14, bottom: 12, calculable: false,
        text: ['高', '低'], textStyle: { color: '#6b7a90', fontSize: 11 },
        itemWidth: 10, itemHeight: 78, seriesIndex: 0,
        inRange: { color: ['#edf4ff', '#c9dcff', '#8fb5ff', '#2b6cf6'] },
      },
      geo: {
        map: 'china', roam: false, zoom: 1.26, center: [104, 36],
        itemStyle: { areaColor: '#f1f6fe', borderColor: '#c9d8f0', borderWidth: 0.7 },
        emphasis: { disabled: true }, select: { disabled: true },
        regions: [{ name: '南海诸岛', itemStyle: { opacity: 0 }, label: { show: false } }],
      },
      series: [
        { name: '放款金额', type: 'map', map: 'china', geoIndex: 0, data: provs },
        {
          name: '城市', type: 'scatter', coordinateSystem: 'geo', zlevel: 2,
          data: cities,
          symbolSize: (v) => 10 + Math.sqrt(v[2] / maxCity) * 16,
          itemStyle: {
            color: '#e8930c', borderColor: '#fff', borderWidth: 1.5,
            shadowBlur: 10, shadowColor: 'rgba(232,147,12,.45)',
          },
          label: {
            show: true, formatter: '{b}', position: 'right', color: '#1a2433',
            fontSize: 11, fontWeight: 600, textBorderColor: '#fff', textBorderWidth: 2,
          },
          labelLayout: { hideOverlap: true },
          emphasis: { scale: 1.2 },
        },
      ],
    }
  }, [data])

  if (loading && !data) return <div className="empty">加载中…</div>
  if (!data) return <div className="empty">数据加载失败，请稍后重试</div>

  const hasTrend = (data.trend || []).some((t) => t.applications || t.contracts || t.loan_amount)
  const hasPie = (data.status_pie || []).length > 0
  const hasBar = (data.model_bar || []).some((m) => m.applications || m.contracts)
  const hasMap = (data.map_cities || []).length > 0

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>仪表板</h1>
          <p>多维度查看业务数据：贷款申请、审批通过、合同放款、在贷余额、逾期风险与客户服务</p>
        </div>
      </div>

      <div className="card" style={{ padding: '11px 16px', marginBottom: 14, display: 'flex', alignItems: 'center', gap: 18, flexWrap: 'wrap' }}>
        <span style={{ fontWeight: 600, fontSize: 12.5 }}>筛选条件</span>
        <label className="sub" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          时间范围
          <select className="input" style={{ width: 118, height: 30 }} value={range} onChange={(e) => setRange(e.target.value)}>
            {RANGES.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
          </select>
        </label>
        <label className="sub" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          城市
          <select className="input" style={{ width: 108, height: 30 }} value={city} onChange={(e) => setCity(e.target.value)}>
            <option value="全部">全部城市</option>
            {cities.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <label className="sub" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          车型
          <select className="input" style={{ width: 108, height: 30 }} value={carModel} onChange={(e) => setCarModel(e.target.value)}>
            <option value="全部">全部车型</option>
            {models.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        </label>
        <button
          className="btn sm ghost"
          onClick={() => { setRange('90d'); setCity('全部'); setCarModel('全部') }}
        >
          重置
        </button>
        <span className="hint" style={{ marginLeft: 'auto' }}>
          申请按提交时间统计，放款按放款日期统计{loading ? ' · 更新中…' : ''}
        </span>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 14, marginBottom: 14 }}>
        <Kpi title="贷款申请" value={kpis.applications} unit="笔" sub={`待审批 ${kpis.pending} 笔`} />
        <Kpi title="审批通过率" value={`${kpis.approval_rate}%`} sub={`通过 ${kpis.approved} 笔 · 拒绝 ${kpis.rejected} 笔`} />
        <Kpi title="放款金额" value={wanNum(kpis.loan_amount)} unit="万元" sub={`合同 ${kpis.contracts} 份 · 待签 ${kpis.pending_sign} 份`} />
        <Kpi title="在贷余额" value={wanNum(kpis.outstanding)} unit="万元" sub={`已还 ${wanNum(kpis.paid_amount)} 万元`} />
        <Kpi
          title="逾期合同"
          value={kpis.overdue_contracts}
          unit="笔"
          sub={`逾期率 ${kpis.overdue_rate}% · 未还 ${wanNum(kpis.overdue_amount)} 万`}
          color={kpis.overdue_contracts > 0 ? 'var(--bad)' : undefined}
        />
        <Kpi title="服务工单" value={kpis.tickets} unit="笔" sub={`处理中 ${kpis.tickets_processing} 笔 · 催收任务 ${kpis.collection_tasks} 笔`} />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1.55fr 1fr', gap: 14, marginBottom: 14 }}>
        <div className="card">
          <div className="card-head">
            <h3>申请与放款趋势</h3>
            <span className="hint">申请笔数 / 放款笔数 / 放款金额（万元）</span>
          </div>
          <div className="card-body">
            {hasTrend ? <Chart option={trendOption} height={292} /> : <div className="empty" style={{ height: 292, display: 'grid', placeItems: 'center' }}>当前筛选条件下暂无趋势数据</div>}
          </div>
        </div>
        <div className="card">
          <div className="card-head">
            <h3>申请状态分布</h3>
            <span className="hint">共 {kpis.applications} 笔</span>
          </div>
          <div className="card-body">
            {hasPie ? <Chart option={pieOption} height={292} /> : <div className="empty" style={{ height: 292, display: 'grid', placeItems: 'center' }}>暂无申请数据</div>}
          </div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.45fr', gap: 14 }}>
        <div className="card">
          <div className="card-head">
            <h3>各车型业务量</h3>
            <span className="hint">申请笔数与合同笔数对比</span>
          </div>
          <div className="card-body">
            {hasBar ? <Chart option={barOption} height={330} /> : <div className="empty" style={{ height: 330, display: 'grid', placeItems: 'center' }}>暂无车型数据</div>}
          </div>
        </div>
        <div className="card">
          <div className="card-head">
            <h3>城市放款分布</h3>
            <span className="hint">气泡大小 = 放款金额 · 颜色深浅 = 省级放款金额（万元）</span>
          </div>
          <div className="card-body">
            {hasMap ? <Chart option={mapOption} height={330} /> : <div className="empty" style={{ height: 330, display: 'grid', placeItems: 'center' }}>当前筛选条件下暂无城市放款数据</div>}
          </div>
        </div>
      </div>
    </div>
  )
}
