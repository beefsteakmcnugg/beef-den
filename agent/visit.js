import {icon, escape, notify, copy} from './app.js'
import {services} from './services.js'
import {savedCard} from './card.js'

export const visit = {ids:new Set(), tests:[], customer:'', work:'', followup:'', message:'', includeResults:false}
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
  const thanks='Thanks for choosing Geek Squad! I’m glad I could help'+(work ? ' with '+work.replace(/[.!?]+$/,'') : ' today')+'.'
  const items=selected.map(e=>e.name)
  const tests=visit.tests.map(t=>t.room+' — '+t.down+' Mbps down, '+t.up+' Mbps up')
  const signature=profile ? [profile.name,profile.title,profile.company,profile.phone,profile.email,profile.hours].filter(Boolean).join('\n') : 'Your Geek Squad Agent'
  return [greeting,thanks,followup,
    visit.includeResults && items.length && items.join('\n'),
    visit.includeResults && tests.length && 'Wi-Fi results\n'+tests.join('\n'),
    'If you need anything or have a question, just reach out. I’m happy to help!',
    signature].filter(Boolean).join('\n\n')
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
      <label>First name <input id="customer" maxlength="50" autocomplete="off" placeholder="Optional" value="${escape(visit.customer)}"></label>
      <details><summary>Personalize</summary>
      <label>What you helped with<input id="work" maxlength="200" placeholder="setting up your new TV" value="${escape(visit.work)}"></label>
      <label>Follow-up tip<textarea id="followup" maxlength="400" placeholder="Try the TV remote to adjust the soundbar volume.">${escape(visit.followup)}</textarea></label>
      </details>
      ${profile ? '' : '<a class="source" href="#card">Add your contact details to the signature</a>'}
      ${selected.length||visit.tests.length ? '<label class="option"><input type="checkbox" id="include" '+(visit.includeResults?'checked':'')+'>Include services and Wi-Fi results</label>' : ''}
      <label>Message<textarea id="message" rows="10"></textarea></label>
      ${profile?.cc ? '<label class="option"><input type="checkbox" id="cc">CC '+escape(profile.cc)+' on email</label>' : '<a class="source" href="#card">Set up a manager CC in your card</a>'}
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
  if (field('include')) field('include').onchange=event=>{
    visit.includeResults=event.target.checked
    visit.message=''
    message.value=draft(profile,selected)
  }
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
    const cc=field('cc')?.checked ? '&cc='+encodeURIComponent(profile.cc) : ''
    location.href='mailto:?subject=Thanks%20for%20choosing%20Geek%20Squad&body='+body+cc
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
    Object.assign(visit,{ids:new Set(),tests:[],customer:'',work:'',followup:'',message:'',includeResults:false})
    refresh()
    notify('Visit cleared')
  }
}
