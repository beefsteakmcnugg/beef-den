import {icon, escape, notify} from './app.js'
import {visit, addReading} from './visit.js'

async function measure(bytes, signal, upload=false) {
  const url='https://speed.cloudflare.com/' + (upload ? '__up' : '__down?bytes='+bytes)
  const data=upload ? new Uint8Array(bytes) : undefined
  const start=performance.now()
  const response=await fetch(url,{
    method:upload?'POST':'GET', body:data, cache:'no-store', credentials:'omit', signal
  })
  const size=(await response.arrayBuffer()).byteLength
  if (!response.ok || (!upload && size!==bytes)) throw new Error()
  return performance.now()-start
}

function scan(text) {
  const raw=text.trim()
  if (/^\d+(?:[\s,]+\d+)*$/.test(raw)) {
    const values=raw.split(/[\s,]+/).map(Number)
    return values.every(ch=>ch>=1 && ch<=13) ? values.map(ch=>({ch,band:'2.4'})) : []
  }
  const networks=[]
  let current={}
  for (const line of raw.split(/\r?\n/)) {
    if (/^\s*BSSID\s+\d+/i.test(line)) current={}
    const band=line.match(/^\s*Band\s*:\s*(2\.4|5|6)\s*GHz/i)
    const signal=line.match(/^\s*Signal\s*:\s*(\d+)\s*%/i)
    const channel=line.match(/^\s*Channel\s*:\s*(\d+)/i)
    if (band) current.band=band[1]
    if (signal && +signal[1]<=100) current.signal=+signal[1]
    if (channel && +channel[1]>0 && +channel[1]<=233) {
      current.ch=+channel[1]
      current.band ||= current.ch<=13 ? '2.4' : '5'
      networks.push(current)
      current={}
    }
  }
  return networks
}

function chartFor(networks) {
  const bands=['2.4','5','6'].map(band=>{
    const rows=networks.filter(n=>n.band===band)
    if (!rows.length) return ''
    const channels=[...new Set(rows.map(n=>n.ch))].sort((a,b)=>a-b)
    const bars=channels.map(ch=>{
      const group=rows.filter(n=>n.ch===ch)
      const strength=Math.max(...group.map(n=>n.signal??-1))
      return '<div class="bar line">Ch '+ch+'<meter max="'+rows.length+'" value="'+group.length+'"></meter>'+group.length+
        (strength>=0 ? '<small>'+strength+'% peak</small>' : '')+'</div>'
    }).join('')
    return '<h3>'+band+' GHz · '+rows.length+' access point'+(rows.length===1 ? '' : 's')+'</h3>'+bars
  })
  const low=networks.filter(n=>n.band==='2.4')
  if (!low.length) return bands.join('')
  const scores=[1,6,11].map(ch=>({ch,count:low.filter(n=>Math.abs(n.ch-ch)<5).length}))
  const best=Math.min(...scores.map(s=>s.count))
  const options=scores.filter(s=>s.count===best).map(s=>s.ch)
  return '<h3>Least overlap: '+options.join(' / ')+'</h3><p>2.4 GHz estimate for 20 MHz channels. Counts include nearby channels and ignore traffic and signal strength.</p>'+bands.join('')
}

export function wifi(main, signal) {
  const metrics=[['speed','Download','Mbps'],['up','Upload','Mbps'],['latency','Latency','ms'],['jitter','Jitter','ms']]
  main.insertAdjacentHTML('beforeend', '<section class="panel"><h2>Connection test</h2>'+
    '<p>Connect to the Wi-Fi you want to test. Each run uses about 10 MB through Cloudflare.</p>'+
    '<div class="metrics">'+metrics.map(([id,name,unit])=>'<div><small>'+name+'</small><strong id="'+id+'">—</strong> '+unit+'</div>').join('')+'</div>'+
    '<div class="line"><button class="primary" id="test">'+icon('signal')+'Run test</button><button id="cancel" hidden>Stop</button></div>'+
    '<p role="status" id="progress"></p><form id="save-reading" hidden><label>Room or location<input name="room" maxlength="45" placeholder="Living room · after setup" required></label><button>Add to visit</button></form>'+
    '<div id="readings"></div></section>'+
    '<section class="panel"><h2>Channel analyzer</h2><p>Paste an English Windows scan to see channel counts and peak signal. For a quick 2.4 GHz check, enter one channel per access point.</p>'+
    '<button class="code" data-copy="netsh wlan show networks mode=bssid">netsh wlan show networks mode=bssid '+icon('copy')+'</button>'+
    '<form id="channels"><textarea aria-label="Nearby channels or scan" placeholder="1, 1, 6, 11" required></textarea><button class="primary">Compare channels</button></form><div id="chart" role="status"></div>'+
    '<p>For scans without band labels, channels 1–13 count as 2.4 GHz and higher channels as 5 GHz.</p></section>')
  const output=id=>main.querySelector('#'+id)
  const test=output('test'), progress=output('progress'), save=output('save-reading'), cancel=output('cancel')
  let reading, active
  function history() {
    output('readings').innerHTML=visit.tests.length ? '<div class="line heading"><h3>Visit readings</h3><a href="#visit">View visit</a></div>'+
      visit.tests.map(t=>'<div class="summary-row"><strong>'+escape(t.room)+'</strong><small>'+t.down+' Mbps down · '+t.up+' Mbps up · '+t.latency+' ms</small></div>').join('') : ''
  }
  history()
  cancel.onclick=()=>active.abort()
  test.onclick=async()=>{
    test.disabled=true
    cancel.hidden=false
    save.hidden=true
    active=new AbortController()
    const timeout=AbortSignal.any([signal,active.signal,AbortSignal.timeout(45000)])
    for (const [id] of metrics) output(id).textContent='—'
    try {
      progress.textContent='Measuring response time…'
      await measure(1,timeout)
      const times=[]
      for (let i=0;i<5;i++) times.push(await measure(1,timeout))
      const sorted=[...times].sort((a,b)=>a-b)
      const differences=times.slice(1).map((time,i)=>Math.abs(time-times[i]))
      const latency=Math.round(sorted[2])
      output('latency').textContent=latency
      output('jitter').textContent=Math.round(differences.reduce((sum,n)=>sum+n,0)/4)
      progress.textContent='Measuring download speed…'
      const down=(48000/(await measure(1000000,timeout)+await measure(5000000,timeout))).toFixed(1)
      output('speed').textContent=down
      progress.textContent='Measuring upload speed…'
      const up=(32000/(await measure(1000000,timeout,true)+await measure(3000000,timeout,true))).toFixed(1)
      output('up').textContent=up
      reading={down,up,latency}
      save.hidden=false
      progress.textContent='Test complete. Latency is the median HTTP response time. Jitter is the average change between samples.'
    } catch {
      progress.textContent=active.signal.aborted ? 'Test stopped.' : 'Test interrupted. Check your connection and try again.'
    } finally {
      test.disabled=false
      cancel.hidden=true
    }
  }
  save.onsubmit=event=>{
    event.preventDefault()
    const room=save.elements.room.value.trim()
    if (!room || save.hidden) return
    addReading({...reading, room})
    save.hidden=true
    save.reset()
    history()
    notify('Reading added to visit')
  }
  const chart=output('chart')
  const form=output('channels')
  form.oninput=()=>chart.replaceChildren()
  form.onsubmit=event=>{
    event.preventDefault()
    const networks=scan(form.querySelector('textarea').value)
    chart.innerHTML=networks.length ? chartFor(networks) : 'Enter channels 1–13 or paste the output of the Windows command above.'
  }
}
