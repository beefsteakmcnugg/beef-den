import {icon} from './app.js'

async function measure(bytes, signal) {
  const start = performance.now()
  const response = await fetch('https://speed.cloudflare.com/__down?bytes=' + bytes, {
    cache:'no-store', credentials:'omit', signal
  })
  if (!response.ok || (await response.arrayBuffer()).byteLength !== bytes) throw new Error()
  return performance.now() - start
}

function channels(text) {
  const raw = text.trim()
  if (/^\d+(?:[\s,]+\d+)*$/.test(raw)) {
    const values = raw.split(/[\s,]+/).map(Number)
    return values.every(ch => ch >= 1 && ch <= 13) ? values : []
  }
  const values = []
  let band = ''
  for (const line of raw.split(/\r?\n/)) {
    if (/^\s*BSSID\s+\d+/i.test(line)) band = ''
    const found = line.match(/^\s*Band\s*:\s*([\d.]+)/i)
    if (found) band = found[1]
    const channel = line.match(/^\s*Channel\s*:\s*(\d+)/i)
    if (channel && (!band || band === '2.4') && +channel[1] >= 1 && +channel[1] <= 13) values.push(+channel[1])
  }
  return values
}

export function wifi(main, signal) {
  const connection = navigator.connection?.type
  main.insertAdjacentHTML('beforeend', '<section class="panel">' +
    '<h2>Connection test</h2><p>Connect to the Wi-Fi you want to test. This measures your current internet connection using about 6 MB from Cloudflare.</p>' +
    (connection && connection !== 'wifi' ? '<p>Current connection: ' + connection + '</p>' : '') +
    '<div class="metrics"><div><small>Download</small><strong id="speed">—</strong> Mbps</div><div><small>Latency</small><strong id="latency">—</strong> ms</div><div><small>Jitter</small><strong id="jitter">—</strong> ms</div></div>' +
    '<button class="primary" id="test">' + icon('signal') + 'Run test</button><p role="status" id="progress"></p></section>' +
    '<section class="panel"><h2>2.4 GHz channel overlap</h2><p>Enter nearby channels, one per access point, or paste an English Windows scan. Your browser needs this input to compare channels.</p>' +
    '<button class="code" data-copy="netsh wlan show networks mode=bssid">netsh wlan show networks mode=bssid ' + icon('copy') + '</button>' +
    '<form><textarea aria-label="Nearby channels or scan" placeholder="1, 1, 6, 11" required></textarea><button class="primary">Compare channels</button></form><div id="chart" role="status"></div></section>')
  const test = main.querySelector('#test')
  const progress = main.querySelector('#progress')
  const output = id => main.querySelector('#' + id)
  test.onclick = async () => {
    test.disabled = true
    for (const id of ['speed','latency','jitter']) output(id).textContent = '—'
    const timeout = AbortSignal.any([signal, AbortSignal.timeout(30000)])
    try {
      progress.textContent = 'Measuring response time…'
      await measure(1, timeout)
      const times = []
      for (let i = 0; i < 5; i++) times.push(await measure(1, timeout))
      const sorted = [...times].sort((a,b) => a-b)
      const differences = times.slice(1).map((time,i) => Math.abs(time - times[i]))
      output('latency').textContent = Math.round(sorted[2])
      output('jitter').textContent = Math.round(differences.reduce((sum,n) => sum+n, 0) / 4)
      progress.textContent = 'Measuring download speed…'
      const elapsed = await measure(1000000, timeout) + await measure(5000000, timeout)
      output('speed').textContent = (48000 / elapsed).toFixed(1)
      progress.textContent = 'Test complete. Latency is the median HTTP response time. Jitter is the average change between samples.'
    } catch {
      progress.textContent = 'Test interrupted. Check your connection and try again.'
    } finally {
      test.disabled = false
    }
  }
  const chart = output('chart')
  const form = main.querySelector('form')
  form.oninput = () => chart.replaceChildren()
  form.onsubmit = event => {
    event.preventDefault()
    const values = channels(form.querySelector('textarea').value)
    if (!values.length) {
      chart.textContent = 'Enter channels 1–13 or paste the output of the Windows command above.'
      return
    }
    const scores = [1,6,11].map(ch => ({
      ch, count: values.filter(value => Math.abs(ch-value) < 5).length
    }))
    const best = Math.min(...scores.map(item => item.count))
    const candidates = scores.filter(item => item.count === best).map(item => item.ch)
    chart.innerHTML = '<h3>Least overlap: ' + candidates.join(' / ') + '</h3>' +
      scores.map(({ch, count}) => '<div class="bar line">Ch ' + ch + '<meter max="' + values.length + '" value="' + count + '"></meter>' + count + '</div>').join('') +
      '<p>Overlapping access points out of ' + values.length + ' detected. This estimate assumes 20 MHz channels and ignores signal strength and traffic.</p>'
  }
}
