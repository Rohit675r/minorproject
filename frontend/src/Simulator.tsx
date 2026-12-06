import { useEffect, useRef, useState } from 'react'

type Props = { api: string, code: string, limit: number }

export default function Simulator({api, code, limit}: Props) {
  const [amps, setAmps] = useState(8.2)
  const [running, setRunning] = useState(false)
  const [busy, setBusy] = useState(false)
  const [receipt, setReceipt] = useState('')
  const current = useRef(8.2)
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined)
  const posting = useRef(false)
  const power = Math.sqrt(3) * 415 * amps * 0.85 / 1000

  useEffect(() => () => clearInterval(timer.current), [])

  function adjust(value: number) {
    current.current = value
    setAmps(value)
  }

  function pause() {
    clearInterval(timer.current)
    timer.current = undefined
    setRunning(false)
  }

  async function send() {
    if (posting.current) return
    posting.current = true
    setBusy(true)
    try {
      const response = await fetch(api + '/machines/' + code + '/readings', {
        method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({voltage: 415, current: current.current, pf: 0.85, seconds: 5}),
        signal: AbortSignal.timeout(8000)
      })
      if (!response.ok) throw Error()
      const stored = await response.json()
      setReceipt('Stored #' + stored.id + ' · ' + stored.kw.toFixed(2) + ' kW · ' + (stored.alert ? 'Over limit' : 'Normal'))
    } catch {
      pause()
      setReceipt('Delivery unconfirmed. Check machine history before sending again.')
    } finally {
      posting.current = false
      setBusy(false)
    }
  }

  function start() {
    if (timer.current !== undefined) return
    timer.current = setInterval(() => void send(), 5000)
    setRunning(true)
  }

  return <section className="panel" id="simulator">
    <div className="heading"><h2>Load simulator</h2><small>{code} · 415 V · Power factor 0.85</small></div>
    <label>Motor current · {amps.toFixed(1)} A
      <input aria-label="Motor current in amperes" type="range" min="0" max="20" step="0.1" value={amps} onChange={e => adjust(Number(e.target.value))}/>
    </label>
    <div className="sim-controls"><button onClick={() => adjust(8.2)}>8.2 A preset</button><button onClick={() => adjust(10)}>10 A preset</button></div>
    <p><strong>{power.toFixed(2)} kW</strong> predicted · {power > limit ? 'Above' : 'Within'} the {limit} kW limit</p>
    <div className="sim-controls"><button onClick={running ? pause : start} disabled={!running && busy}>{running ? 'Pause streaming' : 'Start streaming'}</button>
    <button disabled={running || busy} onClick={() => void send()}>Send one reading</button></div>
    <p role="status">{running ? 'Streaming every 5 seconds' : 'Paused'}{busy ? ' · Sending…' : ''}{receipt && ' · ' + receipt}</p>
  </section>
}
