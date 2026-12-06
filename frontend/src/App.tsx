import Simulator from './Simulator'
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import './App.css'

const api = (import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000') + '/api/v1'
type Machine = {code: string, name: string, limit_kw: number, tariff: number}
type Reading = {id: number, recorded: string, voltage: number, current: number, kw: number, kwh: number, limit_kw: number, alert: number}
type History = {totals: {samples: number, energy: number, cost: number, alerts: number}, readings: Reading[]}

function Settings({machine, saved}: {machine?: Machine, saved: (code: string) => void}) {
  const [message, setMessage] = useState('')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const code = machine?.code || String(data.get('code')).trim().toUpperCase()
    const body = {code, name: String(data.get('name')).trim(), limit_kw: Number(data.get('limit')), tariff: Number(data.get('rate'))}
    try {
      const response = await fetch(api + '/machines' + (machine ? '/' + code : ''), {method: machine ? 'PUT' : 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(body)})
      if (!response.ok) throw Error(response.status === 409 ? 'Code already exists.' : 'Check the machine settings.')
      setMessage('Saved.')
      saved(code)
    } catch (err) { setMessage(String(err)) }
  }
  return <details><summary>{machine ? 'Edit machine settings' : 'Register machine'}</summary><form onSubmit={submit}>
    {!machine && <label>Machine code<input name="code" pattern="[A-Z0-9][A-Z0-9\-]{0,29}" required /></label>}
    <label>Name<input name="name" defaultValue={machine?.name} maxLength={80} required /></label>
    <label>Power limit (kW)<input type="number" name="limit" min="0.001" step="any" defaultValue={machine?.limit_kw ?? 5.5} required /></label>
    <label>Tariff (₹/kWh)<input type="number" name="rate" min="0" step="any" defaultValue={machine?.tariff ?? 8} required /></label>
    <button>Save machine</button><output>{message}</output></form></details>
}

export default function App() {
  const [machines, setMachines] = useState<Machine[]>([])
  const [code, select] = useState('MCH-001')
  const [revision, refresh] = useState(0)
  const [result, setResult] = useState<{code: string, history: History}>()
  const history = result?.code === code ? result.history : undefined
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>

    async function poll() {
      try {
        const responses = await Promise.all(['/machines', '/machines/' + code + '/history'].map(path => fetch(api + path, {signal: controller.signal})))
        if (responses.some(r => !r.ok)) throw Error()
        const [list, data] = await Promise.all(responses.map(r => r.json()))
        if (!controller.signal.aborted) { setMachines(list); setResult({code, history: data}); setError('') }
      } catch { if (!controller.signal.aborted) setError('Connection interrupted. Check the local API. Retrying…') }
      if (!controller.signal.aborted) timer = setTimeout(poll, 2000)
    }
    void poll()
    return () => { controller.abort(); clearTimeout(timer) }
  }, [code, revision])
  const machine = machines.find(m => m.code === code)
  const rows = history?.readings ?? []
  const latest = rows[0]
  const trend = rows.slice(0, 30).reverse()
  const ceiling = Math.max(1, machine?.limit_kw ?? 0, ...trend.map(r => r.kw))
  const scale = 2 ** Math.ceil(Math.log2(ceiling * 1.04))
  const gaugeMax = Math.max((machine?.limit_kw ?? 0) * 1.25, latest?.kw ?? 0, 1)
  const alertRows = rows.filter(r => r.alert).slice(0, 3)
  const metrics = [
    { label: 'Latest power', icon: 'ϟ', value: latest?.kw.toFixed(2), unit: 'kW', note: 'Most recent reading' },
    { label: 'Total energy', icon: '◫', value: history?.totals.energy.toFixed(4), unit: 'kWh', note: 'All stored readings' },
    { label: 'Energy cost', icon: '₹', value: history?.totals.cost.toFixed(3), unit: 'INR', note: 'Accumulated estimated cost' },
    { label: 'Over-limit samples', icon: '!', value: history?.totals.alerts, unit: '', note: 'All stored readings' },
  ]
  function saved(value: string) { select(value); refresh(n => n + 1) }

  return <div className="console">
    <a className="skip-link" href="#overview">Skip to overview</a>
    <aside className="sidebar">
      <a className="brand" href="#overview"><span aria-hidden="true">ϟ</span><div>SmartEnergy<small>ENERGY MONITOR</small></div></a>
      <nav aria-label="Dashboard sections">
        <a href="#overview" className="overview-link"><span aria-hidden="true">◫</span>Overview</a>
        <a href="#equipment"><span aria-hidden="true">◇</span>Equipment</a>
        <a href="#alerts"><span aria-hidden="true">!</span>Alerts</a>
        <a href="#history"><span aria-hidden="true">≡</span>Reading history</a>
        {machine && <a href="#simulator"><span aria-hidden="true">ϟ</span>Load simulator</a>}
      </nav>
    </aside>
    <div className="workspace">
      <header className="topbar"><span>Industrial monitoring</span><span className={'connection' + (error ? ' disconnected' : '')}>
        <i aria-hidden="true"/>{error ? 'API disconnected' : history ? 'API connected' : 'Connecting'}
      </span></header>
      <main id="overview" tabIndex={-1}>
        <section className="heading page-heading">
          <div><p className="eyebrow">MACHINE OVERVIEW</p><h1>{machine?.name ?? 'Workshop monitor'}</h1><p>{code}{machine && ' · Configured limit ' + machine.limit_kw + ' kW'}</p></div>
          <div className="toolbar">
            <label>Machine scope<select value={code} onChange={e => select(e.target.value)}>
              {!machine && <option value={code}>{code}</option>}
              {machines.map(m => <option key={m.code} value={m.code}>{m.code} · {m.name}</option>)}
            </select></label>
            {machine && <a className="action" href={api + '/machines/' + code + '/report.csv'}>↓ Export CSV</a>}
          </div>
        </section>
        {error && <p className="connection-error" role="alert">{error}</p>}
        <section className="metrics" aria-label="Machine metrics">
          {metrics.map(({label, icon, value, unit, note}) => <article key={label}>
            <div className="metric-title"><span aria-hidden="true">{icon}</span>{label}</div>
            <b>{value ?? '—'} <em>{unit}</em></b><small>{note}</small>
          </article>)}
        </section>
        <div className="monitor-grid">
          <section className="panel trend-panel" aria-labelledby="trend-title">
            <div className="heading"><div><h2 id="trend-title">Power trend</h2><p>Last {trend.length} machine readings</p></div><span className="chart-key"><i/> Measured kW</span></div>
            {trend.length ? <>
              <div className="chart" aria-hidden="true">
                <div className="axis">{[scale, scale * .75, scale * .5, scale * .25, 0].map(level => <span key={level}>{level}</span>)}</div>
                <div className="plot">
                  {machine && <div className="limit-line" style={{bottom: (machine.limit_kw / scale * 100) + '%'}}/>}
                  <div className="bars">{trend.map(r => <div className={r.alert ? 'over-bar' : ''} key={r.id}
                    title={new Date(r.recorded).toLocaleTimeString() + ' · ' + r.kw.toFixed(2) + ' kW' + (r.alert ? ' · Over limit' : '')}
                    style={{height: Math.max(1, r.kw / scale * 100) + '%'}} />)}</div>
                </div>
              </div>
              <div className="chart-caption"><small>{new Date(trend[0].recorded).toLocaleTimeString()} – {new Date(latest.recorded).toLocaleTimeString()}</small>
                {machine && <small className="limit-key">Dashed line · Current limit {machine.limit_kw} kW</small>}</div>
            </> : <p className="empty">No stored power readings for this machine.</p>}
            <a className="subtle-link" href="#history">View exact readings ↓</a>
          </section>
          <section className="panel gauge-panel">
            <h2>Latest power</h2><p>{code} · {latest ? new Date(latest.recorded).toLocaleTimeString() : 'Awaiting readings'}</p>
            <div className="gauge" style={{'--sweep': ((latest?.kw ?? 0) / gaugeMax * 180) + 'deg'} as React.CSSProperties}>
              <div className="gauge-fill" aria-hidden="true"/><div className="gauge-value"><strong>{latest?.kw.toFixed(2) ?? '—'}</strong><span>kW</span></div>
            </div>
            <div className="gauge-scale"><span>0 kW</span><span>{gaugeMax.toFixed(2)} kW</span></div>
            <div className="gauge-status"><span className={'status ' + (latest?.alert ? 'danger' : latest ? 'normal' : '')}>{latest ? latest.alert ? 'Over limit' : 'Within limit' : 'No reading'}</span>
              {machine && <small>Limit {machine.limit_kw} kW</small>}</div>
          </section>
          <section className="panel" id="equipment">
            <div className="heading"><h2>Equipment</h2><small>{machines.length} registered</small></div>
            <ul className="equipment-list">{machines.map(m => <li key={m.code}>
              <button aria-pressed={m.code === code} onClick={() => select(m.code)}><strong>{m.name}</strong><small>{m.code} · {m.limit_kw} kW limit</small></button>
              {m.code === code && <span className={'status ' + (latest?.alert ? 'danger' : latest ? 'normal' : '')}>{latest ? latest.alert ? 'Over limit' : 'Within limit' : 'No reading'}</span>}
            </li>)}</ul>
            {machine && <Settings key={code} machine={machine} saved={saved} />}<Settings saved={saved}/>
          </section>
          <section className="panel alert-panel" id="alerts">
            <div className="heading"><h2>Recent alerts</h2><small>{code}</small></div>
            {alertRows.length ? <ul className="alert-list">{alertRows.map(r => <li key={r.id}>
              <span className="alert-icon" aria-hidden="true">!</span>
              <div><strong>Power limit exceeded</strong><small>{r.kw.toFixed(2)} kW vs {r.limit_kw} kW limit</small></div>
              <time dateTime={r.recorded}>{new Date(r.recorded).toLocaleTimeString()}</time>
            </li>)}</ul> : <p className="empty">No alerts in the latest readings.</p>}
          </section>
        </div>
        <section className="panel" id="history">
          <div className="heading"><h2>Reading history</h2><small>{history?.totals.samples ?? 0} stored samples · Latest 100 shown</small></div>
          <div className="scroll" tabIndex={0} role="region" aria-label="Reading history table">
            <table><thead><tr>{['Local time','Voltage (V)','Current (A)','Power (kW)','Energy (kWh)','Limit (kW)','Status'].map(v => <th scope="col" key={v}>{v}</th>)}</tr></thead>
              <tbody>{rows.map(r => <tr key={r.id}><td>{new Date(r.recorded).toLocaleString()}</td><td>{r.voltage}</td><td>{r.current}</td><td>{r.kw.toFixed(2)}</td><td>{r.kwh.toFixed(5)}</td><td>{r.limit_kw}</td><td><span className={'status ' + (r.alert ? 'danger' : 'normal')}>{r.alert ? 'Over limit' : 'Normal'}</span></td></tr>)}</tbody>
            </table>
          </div>
        </section>
        {machine && <Simulator key={'sim-' + code} api={api} code={code} limit={machine.limit_kw} />}
      </main>
    </div>
  </div>
}
