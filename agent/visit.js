import {icon, escape, notify, copy} from './app.js'
import {services} from './services.js'
import {savedCard} from './card.js'

export const visit = {ids:new Set(), tests:[], customer:'', work:'', followup:'', message:''}
export function price(cents) {
  return (cents / 100).toLocaleString('en-US',{style:'currency',currency:'USD'})
}
export function toggleService(id) {
  if (visit.ids.has(id)) visit.ids.delete(id)
  else visit.ids.add(id)
  visit.message=''
}
export function addReading(reading) {
  visit.tests.push(reading)
  visit.message=''
}
function draft(profile, selected) {
  const name=visit.customer.trim()
  const work=visit.work.trim()
  const followup=visit.followup.trim()
  const greeting=name ? 'Hi '+name+',' : 'Hi there,'
  const thanks=work ? 'Thanks for having me over today. I’m glad I could help with '+work.replace(/[.!?]+$/,'')+'.' :
    'Thanks for having me over today. I enjoyed working with you and getting everything set up.'
  const items=selected.map(e=>e.name+' · '+e.id)
  const tests=visit.tests.map(t=>t.room+': '+t.down+' Mbps down, '+t.up+' Mbps up, '+t.latency+' ms response time')
  const signature=profile ? [profile.name,profile.title,profile.company,profile.phone,profile.email,profile.hours].filter(Boolean).join('\n') : 'Your Geek Squad Agent'
  return [greeting, thanks, items.length && 'Services from today’s visit\n'+items.join('\n'),
    tests.length && 'Wi-Fi results\n'+tests.join('\n'), followup && 'One thing to try next\n'+followup,
    'Once you’ve had a chance to use everything, let me know how it’s going. If a question comes up or something feels off, I’d be happy to help.',
    'Thanks again,\n'+signature].filter(Boolean).join('\n\n')
}

export function summary(main) {
  const profile=savedCard()
  const selected=services.filter(e=>visit.ids.has(e.id))
  const total=selected.reduce((sum,e)=>sum+e.cents,0)
  const rows=selected.map(e=>'<div class="line summary-row"><div>'+escape(e.name)+'<small>'+e.id+'</small></div><b>'+price(e.cents)+'</b><button class="plain" aria-label="Remove service" data-remove="'+e.id+'">'+icon('minus')+'</button></div>').join('')
  const readings=visit.tests.map((test,index)=>'<div class="line summary-row"><div>'+escape(test.room)+'<small>'+test.down+' down / '+test.up+' up · Mbps</small></div><button class="plain" aria-label="Remove reading" data-reading="'+index+'">'+icon('minus')+'</button></div>').join('')
  main.insertAdjacentHTML('beforeend',`
    <section class="panel">
      <div class="line heading"><h2>Services</h2><a href="#sku">Add service ${icon('plus')}</a></div>
      ${rows || '<p>Choose services to include in this visit.</p>'}
      ${selected.length ? '<div class="line heading"><strong>List price estimate</strong><b>'+price(total)+'</b></div><small>Before discounts, taxes and parts.</small>' : ''}
      <div class="line heading"><h2>Wi-Fi results</h2><a href="#wifi">Run test ${icon('arrow-right')}</a></div>
      ${readings || '<p>Add a reading from the Wi-Fi tester.</p>'}
    </section>
    <section class="panel form">
      <h2>Thank-you note</h2>
      <p>These details stay in this tab until you refresh or end the visit.</p>
      <label>Customer’s first name<input id="customer" maxlength="50" autocomplete="off" value="${escape(visit.customer)}"></label>
      <label>What you helped with<input id="work" maxlength="200" placeholder="getting the new TV and soundbar working together" value="${escape(visit.work)}"></label>
      <label>Follow-up tip<textarea id="followup" maxlength="400" placeholder="Try the TV remote to adjust the soundbar volume.">${escape(visit.followup)}</textarea></label>
      ${profile ? '' : '<a class="source" href="#card">Add your contact details to the signature</a>'}
      <label>Message<textarea id="message" rows="12"></textarea></label>
      <div class="actions">
        <button id="copy-note" class="primary">${icon('copy')}Copy note</button>
        <button id="email-note">${icon('mail')}Email draft</button>
        ${navigator.share ? '<button id="share-note">'+icon('share-2')+'Share</button>' : ''}
      </div>
      <details><summary>End visit</summary><p>Clear this visit’s services, readings and message.</p><button id="clear-visit">Clear visit</button></details>
    </section>`)
  const field=id=>main.querySelector('#'+id)
  const message=field('message')
  message.value=visit.message || draft(profile,selected)
  message.oninput=()=>visit.message=message.value
  for (const key of ['customer','work','followup']) {
    field(key).oninput=event=>{
      visit[key]=event.target.value
      visit.message=''
      message.value=draft(profile,selected)
    }
  }
  field('copy-note').onclick=()=>copy(message.value)
  field('email-note').onclick=()=>{
    const body=encodeURIComponent(message.value.replace(/\r?\n/g,'\r\n'))
    location.href='mailto:?subject=Thank%20you%20for%20today%E2%80%99s%20visit&body='+body
  }
  if (field('share-note')) field('share-note').onclick=async()=>{
    try {await navigator.share({title:'Thank you for today’s visit',text:message.value})}
    catch (error) {if (error.name!=='AbortError') notify('Try copying the note instead.')}
  }
  function refresh() {
    main.querySelectorAll('.panel').forEach(p=>p.remove())
    summary(main)
  }
  main.querySelectorAll('[data-remove]').forEach(button=>button.onclick=()=>{
    toggleService(button.dataset.remove)
    refresh()
  })
  main.querySelectorAll('[data-reading]').forEach(button=>button.onclick=()=>{
    visit.tests.splice(Number(button.dataset.reading),1)
    visit.message=''
    refresh()
  })
  field('clear-visit').onclick=()=>{
    Object.assign(visit,{ids:new Set(),tests:[],customer:'',work:'',followup:'',message:''})
    refresh()
    notify('Visit cleared')
  }
}
