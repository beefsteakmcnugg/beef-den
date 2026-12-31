import {icon, escape, notify} from './app.js'
import {visit, addReading} from './visit.js'

async function transfer(bytes, signal, upload=false) {
  const url='https://speed.cloudflare.com/' + (upload ? '__up' : '__down?bytes='+bytes)
  const data=upload ? new Uint8Array(bytes) : undefined
  const response=await fetch(url,{
    method:upload?'POST':'GET', body:data, cache:'no-store', credentials:'omit', signal
  })
  const size=(await response.arrayBuffer()).byteLength
  if (!response.ok || (!upload && size!==bytes)) throw new Error()
}

async function measure(bytes, signal, upload=false, streams=1) {
  const start=performance.now()
  const batch=new AbortController()
  const timeout=AbortSignal.any([signal,batch.signal,AbortSignal.timeout(12000)])
  try {
    await Promise.all(Array.from({length:streams},()=>transfer(bytes,timeout,upload)))
  } catch (error) {
    batch.abort()
    throw error
  }
  return performance.now()-start
}

async function bandwidth(signal, upload, quick, dance) {
  const streams=quick ? 2 : 4
  const bytes=quick ? 1000000 : upload ? 2000000 : 5000000
  let duration
  let speed
  try {
    duration=await measure(bytes,signal,upload,streams)
    speed=bytes*streams*0.008/duration
  } catch (error) {
    if (signal.aborted || quick) throw error
    const elapsed=await measure(1000000,signal,upload,2)
    duration=elapsed
    speed=16000/elapsed
  }
  if (!upload) dance(speed)
  // Give fast connections a longer sample after the warm-up.
  if (!quick && duration<4000) {
    const larger=duration<1300 ? (upload ? 4000000 : 10000000) : bytes
    try {
      const elapsed=await measure(larger,signal,upload,streams)
      speed=Math.max(speed,larger*streams*0.008/elapsed)
      if (!upload) dance(speed)
    } catch (error) {
      if (signal.aborted) throw error
      // Keep the completed measurement if the optional larger sample stalls.
    }
  }
  return speed.toFixed(1)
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
  return '<h3>Least overlap: '+options.join(' / ')+'</h3><p>2.4 GHz · 20 MHz channels</p>'+bands.join('')
}

export function wifi(main, signal) {
  const metrics=[['speed','Download','Mbps'],['up','Upload','Mbps'],['latency','Latency','ms'],['jitter','Jitter','ms']]
  main.insertAdjacentHTML('beforeend', '<section class="panel"><div class="dance-stage">'+
    '<div class="dancer" aria-hidden="true"><i class="arm left"></i><i class="arm right"></i><i class="foot left"></i><i class="foot right"></i><img src="../nugget-shooter/nugget.webp" alt=""></div>'+
    '<div><small>Download speed</small><strong id="dance-speed">Ready</strong><div class="signal-bars" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div></div></div>'+
    '<p>Faster downloads, faster dance. Your browser can’t measure signal strength.</p>'+
    '<div class="line test-options"><button class="primary" id="test">'+icon('signal')+'Full test</button><button id="quick">Quick check</button><button id="walk">Walk test</button><button id="cancel" hidden>Stop</button></div>'+
    '<small>Full up to 90 MB · Quick 4 MB · Walk 20 MB</small>'+
    '<div class="metrics">'+metrics.map(([id,name,unit])=>'<div><small>'+name+'</small><strong id="'+id+'">—</strong> '+unit+'</div>').join('')+'</div>'+
    '<p role="status" id="progress"></p><form id="save-reading" hidden><label>Room or location<input name="room" maxlength="45" placeholder="Living room · after setup" required></label><button>Add to visit</button></form>'+
    '<div id="readings"></div></section>'+
    '<section class="panel"><h2>Channel analyzer</h2><p>Paste a Windows scan or enter nearby 2.4 GHz channels.</p>'+
    '<button class="code" data-copy="netsh wlan show networks mode=bssid">netsh wlan show networks mode=bssid '+icon('copy')+'</button>'+
    '<form id="channels"><textarea aria-label="Nearby channels or scan" placeholder="1, 1, 6, 11" required></textarea><button class="primary">Compare channels</button></form><div id="chart" role="status"></div>'+
    '</section>')
  const output=id=>main.querySelector('#'+id)
  const test=output('test'), progress=output('progress'), save=output('save-reading'), cancel=output('cancel')
  const quick=output('quick'), walk=output('walk')
  const dancer=main.querySelector('.dancer')
  const bars=main.querySelectorAll('.signal-bars i')
  let reading, active
  function dance(speed) {
    const level=[0,10,50,150,400].filter(x=>speed>x).length
    dancer.style.setProperty('--beat', (1.55-level*.21)+'s')
    dancer.classList.toggle('moving',level>0)
    output('dance-speed').textContent=level ? speed.toFixed(1)+' Mbps' : 'Ready'
    bars.forEach((bar,i)=>bar.classList.toggle('lit',i<level))
  }
  function history() {
    output('readings').innerHTML=visit.tests.length ? '<div class="line heading"><h3>Visit readings</h3><a href="#visit">View visit</a></div>'+
      visit.tests.map(t=>'<div class="summary-row"><strong>'+escape(t.room)+'</strong><small>'+t.down+' Mbps down · '+t.up+' Mbps up'+(t.latency===null?'':' · '+t.latency+' ms')+'</small></div>').join('') : ''
  }
  history()
  cancel.onclick=()=>active.abort()
  test.onclick=()=>run(false)
  quick.onclick=()=>run(true)
  walk.onclick=async()=>{
    quick.disabled=test.disabled=walk.disabled=true
    cancel.hidden=false
    save.hidden=true
    active=new AbortController()
    const timeout=AbortSignal.any([signal,active.signal,AbortSignal.timeout(60000)])
    for (const [id] of metrics) output(id).textContent='—'
    dance(0)
    const samples=[]
    try {
      for (let i=0;i<10;i++) {
        progress.textContent='Walk test · '+(i+1)+' of 10'
        const elapsed=await measure(1000000,timeout,false,2)
        const speed=16000/elapsed
        dance(speed)
        output('speed').textContent=speed.toFixed(1)
        samples.push(speed)
        if (i<9) await new Promise(resolve=>setTimeout(resolve,1600))
        timeout.throwIfAborted()
      }
      progress.textContent='Walk complete · '+Math.round(Math.min(...samples))+'–'+Math.round(Math.max(...samples))+' Mbps'
    } catch {
      progress.textContent=active.signal.aborted ? 'Walk stopped.' : 'Walk interrupted. Check the connection.'
      active.abort()
    } finally {
      quick.disabled=test.disabled=walk.disabled=false
      cancel.hidden=true
    }
  }
  async function run(isQuick) {
    quick.disabled=test.disabled=walk.disabled=true
    dance(0)
    cancel.hidden=false
    save.hidden=true
    active=new AbortController()
    const timeout=AbortSignal.any([signal,active.signal,AbortSignal.timeout(75000)])
    for (const [id] of metrics) output(id).textContent='—'
    try {
      progress.textContent='Measuring response time…'
      const times=[]
      for (let i=0;i<6;i++) {
        try {
          const elapsed=await measure(i===0 && !isQuick ? 250000 : 1,AbortSignal.any([timeout,AbortSignal.timeout(2500)]))
          if (i>0) times.push(elapsed)
        } catch (error) {
          if (timeout.aborted) throw error
          if (i>0) break
        }
      }
      let latency=null
      if (times.length>=2) {
        const sorted=[...times].sort((a,b)=>a-b)
        const differences=times.slice(1).map((time,i)=>Math.abs(time-times[i]))
        latency=Math.round(sorted[Math.floor(sorted.length/2)])
        output('latency').textContent=latency
        output('jitter').textContent=Math.round(differences.reduce((sum,n)=>sum+n,0)/differences.length)
      }
      progress.textContent='Measuring download speed…'
      const down=await bandwidth(timeout,false,isQuick,dance)
      output('speed').textContent=down
      progress.textContent='Measuring upload speed…'
      const up=await bandwidth(timeout,true,isQuick,dance)
      output('up').textContent=up
      reading={down,up,latency}
      save.hidden=false
      progress.textContent=latency===null ? 'Speed measured. Latency unavailable.' : 'Test complete. Save this room or try another spot.'
    } catch {
      progress.textContent=active.signal.aborted ? 'Test stopped.' : 'Test interrupted. Check your connection and try again.'
      active.abort()
    } finally {
      quick.disabled=test.disabled=walk.disabled=false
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
