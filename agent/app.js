import {tools, entries} from './data.js'
import {card, activateCard} from './card.js'
import {wifi} from './wifi.js'
import {remotes} from './remotes.js'
import {guides, showGuide} from './guides.js'
import {visit, summary, price, toggleService} from './visit.js'
import {addService} from './services.js'

const main = document.querySelector('main')
const status = document.querySelector('#status')
const toast = document.querySelector('#toast')
const stars = new Set(JSON.parse(localStorage.getItem('agent-stars') || '[]'))
const sales = JSON.parse(localStorage.getItem('agent-sales') || '{}')
const nav = document.querySelector('nav')
const icons = {home:'house', wifi:'wifi', remote:'tv', sku:'receipt-text', guides:'book-open', visit:'clipboard-list', pc:'monitor', card:'contact-round'}
let timer, controller, route, lastSale
let searchState = {}

export function icon(name) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24"><use href="icons.svg#${name}"/></svg>`
}
export function escape(value) {
  return String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
}
export function notify(message, undo) {
  toast.textContent = message
  clearTimeout(timer)
  if (undo) {
    const button = document.createElement('button')
    button.textContent = 'Undo'
    button.onclick = () => {
      undo()
      notify('Sale undone')
    }
    toast.append(button)
  }
  timer = setTimeout(() => toast.replaceChildren(), undo ? 6000 : 2400)
}
export async function copy(value) {
  try {
    await navigator.clipboard.writeText(value)
    notify('Copied ' + (value.length < 64 ? value : 'message'))
  } catch {
    window.prompt('Select and copy', value)
  }
}
function updateStatus() {
  status.textContent = !navigator.onLine ? 'Offline' : navigator.serviceWorker?.controller ? 'Offline ready' : 'Online'
}
updateStatus()
window.addEventListener('online', updateStatus)
window.addEventListener('offline', updateStatus)
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('controllerchange', updateStatus)
  navigator.serviceWorker.register('./sw.js').catch(() => notify('Offline storage unavailable'))
}
const theme = document.querySelector('#theme')
function setTheme(light) {
  document.documentElement.classList.toggle('light',light)
  theme.innerHTML = icon(light ? 'moon' : 'sun')
  theme.setAttribute('aria-label', light ? 'Use dark mode' : 'Use light mode')
}
setTheme(localStorage.getItem('agent-theme') === 'light')
theme.onclick = () => {
  const light = !document.documentElement.classList.contains('light')
  localStorage.setItem('agent-theme', light ? 'light' : 'dark')
  setTheme(light)
}
document.querySelector('.locker').insertAdjacentHTML('beforeend',icon('arrow-right'))
document.querySelector('#saved').innerHTML = icon('star')
nav.innerHTML = Object.entries({home:'Home',remote:'Remotes',sku:'Services',wifi:'Wi-Fi',guides:'Guides',visit:'Visit'}).map(([id,label]) =>
  `<a href="#${id}">${icon(icons[id])}${label}</a>`).join('')

function star(id) {
  return `<button class="star plain" data-star="${escape(id)}" aria-pressed="${stars.has(id)}" aria-label="Favorite">${icon('star')}</button>`
}
function source(url, label='Manual') {
  return `<a class="source" href="${url}" target="_blank" rel="noopener">${label} ${icon('external-link')}</a>`
}
function chip(value) {
  return `<button class="code" data-copy="${escape(value)}">${escape(value)} ${icon('copy')}</button>`
}
function relatedSku(entry) {
  const other=entry.related
  if (!other) return ''
  const role=other.group==='Add-on' ? 'Add-on' : 'Parent'
  return `<div class="line alternate">
    <strong>${role}</strong><b class="price">${price(other.cents)}</b>${chip(other.id)}
    <button class="plain" data-add="${other.id}" aria-label="Add ${role} to visit" aria-pressed="${visit.ids.has(other.id)}">${icon(visit.ids.has(other.id)?'check':'plus')}</button>
  </div>`
}
function row(entry, compact=false) {
  const {id, name, group, values, type, source: url, note, cents} = entry
  const sku = type === 'sku'
  return `<article class="entry">
    <div class="line">
      ${star(id)}
      <div class="info"><strong>${escape(name)}</strong><small>${group==='In home' ? 'Parent · In home' : group}${sku && sales[id] ? ' · Sold ' + sales[id] : ''}</small></div>
      ${sku ? `<b class="price">${price(cents)}</b>` : ''}
      ${chip(values[0])}
    </div>
    ${!compact && note ? `<p>${note} ${!sku && url ? source(url,'Source') : ''}</p>` : ''}
    ${sku && !compact ? relatedSku(entry) : ''}
    ${sku && !compact ? `<div class="actions">
      <button data-sale="${id}">${icon('check')} Mark sold</button>
      <button data-add="${id}" aria-pressed="${visit.ids.has(id)}">${icon(visit.ids.has(id) ? 'check' : 'plus')} ${visit.ids.has(id) ? 'In visit' : 'Add to visit'}</button>
      ${url ? source(url,'Best Buy') : ''}
    </div>` : ''}
  </article>`
}
function tile(id) {
  return `<a class="tile line" href="#${id}">
    <span class="tile-icon">${icon(icons[id])}</span>
    <div><strong>${tools[id][0]}</strong><small>${tools[id][1]}</small></div>
    ${icon('chevron-right')}
  </a>`
}
function frequent() {
  return entries.filter(e => e.type === 'sku' && (sales[e.id] || stars.has(e.id)))
    .sort((a,b) => Number(stars.has(b.id))-Number(stars.has(a.id)) || (sales[b.id]||0)-(sales[a.id]||0))
}
function home() {
  const top = frequent().slice(0,4)
  return `<section class="hero">
    <div><h1>Wi-Fi tester</h1><p>Test speed and compare rooms.</p>
    <a class="primary" href="#wifi">Test connection ${icon('arrow-right')}</a></div>
    <img src="kit.png" alt="">
  </section>
  <div class="grid">${['remote','sku','guides','visit','card','pc'].map(tile).join('')}</div>
  <div class="line heading"><h2>${top.length ? 'Frequent SKUs' : 'Quick reference'}</h2>
    <a href="#${top.length ? 'sku/frequent' : 'all'}">View all ${icon('arrow-right')}</a></div>
  <div class="list">${(top.length ? top : ['local','8789297','signal'].map(id => entries.find(e => e.id === id))).map(e => row(e,true)).join('')}</div>`
}

const remoteRows = remotes.flatMap(model => Object.entries(model.groups || {}).flatMap(([type, brands]) =>
  Object.entries(brands).map(([brand,values]) => ({
    model, type, brand, values:values.split(' '),
    id: 'remote:' + model.name + ':' + type + ':' + brand,
    index: (model.name + ' ' + type + ' ' + brand + ' ' + values).toLowerCase()
  }))))
function remoteRow(item, inModel) {
  return `<article class="entry remote"><div class="line">${star(item.id)}
    <div class="info"><strong>${escape(item.brand)}</strong><small>${item.type} · ${item.model.name}</small></div>
    ${inModel ? '' : `<a class="source" href="#remote/${remotes.indexOf(item.model)}?brand=${encodeURIComponent(item.brand)}">Setup ${icon('chevron-right')}</a>`}</div>
    <div class="codes">${item.values.map(chip).join('')}</div></article>`
}
function guideRow(guide) {
  return `<a class="tile line" href="#guides/${guide.id}"><span class="tile-icon">${icon(guide.icon)}</span>
    <div><strong>${guide.name}</strong><small>${guide.group}</small></div>${icon('chevron-right')}</a>`
}
function modelRow(model) {
  return `<a class="tile line" href="#remote/${remotes.indexOf(model)}">
    <span class="tile-icon">${icon('tv')}</span><div><strong>${model.name}</strong><small>${model.groups ? 'Codes and programming' : 'Programming guide'}</small></div>${icon('chevron-right')}</a>`
}
function showModel(model) {
  main.insertAdjacentHTML('beforeend',`<section class="panel setup">
    <ol>${model.steps.map(step=>'<li>'+step+'</li>').join('')}</ol>
    ${source(model.source, model.groups ? 'Full manual' : 'Instructions and lookup')}
    ${model.name.startsWith('Xfinity') ? source('https://www.xfinity.com/support/remotes','Code finder') : ''}
    </section>`)
  if (model.groups) browse('remote',model)
}
function customService(state, field, filters, refresh) {
  const form=main.querySelector('#custom-service')
  const sku=form.elements.sku
  form.oninput=()=>sku.setCustomValidity('')
  form.onsubmit=event=>{
    event.preventDefault()
    const name=form.elements.service.value.trim()
    if (!name) {
      form.elements.service.value=''
      return form.elements.service.reportValidity()
    }
    if (entries.some(entry=>entry.id===sku.value)) {
      sku.setCustomValidity('That SKU is already saved.')
      return sku.reportValidity()
    }
    const cents=Math.round(Number(form.elements.price.value)*100)
    entries.push(addService(sku.value,name,cents))
    state.term=field.value=sku.value
    state.group='All'
    filters.forEach(b=>b.setAttribute('aria-pressed',b.textContent==='All'))
    form.reset()
    form.closest('details').open=false
    refresh()
    notify('SKU saved on this device')
  }
}
function browse(page, model) {
  const isHome = page === 'home'
  const all = isHome || page === 'all' || page === 'favorites'
  const labels = {remote:'Search brand, provider, model or code',sku:'Search service or SKU',pc:'Search Windows commands',guides:'Search field guides'}
  const initialBrand = new URLSearchParams(route.split('?')[1]).get('brand') || ''
  const state = searchState[route] ||= {term:initialBrand,group:route === 'sku/frequent' ? 'Frequent' : 'All',limit:24}
  const groups = model ? Object.keys(model.groups) : page === 'sku' ? ['Frequent','Parent','Add-on','In store','Remote','Car installation','My SKUs'] :
    page === 'guides' ? [...new Set(guides.map(g=>g.group))] : page === 'pc' ? [...new Set(entries.filter(e=>e.type==='pc').map(e=>e.group))] : []
  main.insertAdjacentHTML('beforeend',`<div class="search line">
    <label class="line">${icon('search')}<input type="search" placeholder="${model ? 'Search brand or code' : labels[page] || 'Search tools, SKUs and codes'}" aria-label="Search" value="${escape(state.term)}"></label>
    </div>
    ${groups.length ? `<div class="filters line">${['All',...groups].map(g=>`<button aria-pressed="${state.group===g}">${g}</button>`).join('')}</div>` : ''}
    ${page==='sku' ? `<p class="meta">Add-ons require a parent service on the same order. Check prices before quoting.</p>
    <details class="custom"><summary>Add a local SKU</summary>
      <form class="form" id="custom-service">
        <label>Service name<input name="service" required maxlength="80"></label>
        <label>SKU<input name="sku" required inputmode="numeric" pattern="[0-9]{1,18}" maxlength="18"></label>
        <label>Price in USD<input type="number" name="price" min="0" max="99999.99" step="0.01" required></label>
        <button class="primary">Save SKU</button>
      </form>
    </details>` : ''}
    <section id="results"></section>`)
  const field=main.querySelector('input')
  const results=main.querySelector('#results')
  const filters=main.querySelectorAll('.filters button')
  function refresh() {
    const term=state.term.trim().toLowerCase()
    const words=term.split(/\s+/)
    const matches=text=>words.every(word=>text.includes(word))
    if (isHome && !term) {
      results.innerHTML=home()
      return
    }
    let content=[],refs=[],models=[],codes=[],visuals=[]
    if (page==='remote' || all) {
      if (!model && page!=='favorites') models=remotes.filter(m=>matches(m.name.toLowerCase()))
      if (model || term || page==='favorites') codes=remoteRows.filter(r=>
        (!model || r.model===model) && (state.group==='All' || r.type===state.group) &&
        (page!=='favorites' || stars.has(r.id)) && matches(r.index))
    }
    if (page==='guides' || (all && page!=='favorites')) {
      visuals=guides.filter(g=>(state.group==='All'||g.group===state.group) && matches((g.name+' '+g.group+' '+g.steps.join(' ')).toLowerCase()))
    }
    if (page==='sku' || page==='pc' || all) {
      const list=state.group==='Frequent' ? frequent() : entries
      refs=list.filter(e=>(all || e.type===page) && (page!=='favorites'||stars.has(e.id)) &&
        (['All','Frequent'].includes(state.group)||e.group===state.group||state.group==='Parent'&&e.group==='In home') &&
        matches([e.name,e.group,tools[e.type][0],e.group==='In home'?'parent':'',...e.values].join(' ').toLowerCase()))
      if (state.group==='All' && page!=='favorites') {
        const present=new Set(refs)
        refs=refs.filter(e=>e.group!=='Add-on'||!present.has(e.related)||term.includes(e.id))
      }
    }
    const tiles=isHome ? Object.keys(tools).filter(id=>matches(tools[id].join(' ').toLowerCase())).map(tile) : []
    if (tiles.length) content.push('<div class="grid">'+tiles.join('')+'</div>')
    if (refs.length) content.push('<div class="list">'+refs.map(e=>row(e)).join('')+'</div>')
    if (visuals.length) content.push('<div class="grid">'+visuals.map(guideRow).join('')+'</div>')
    if (models.length) content.push('<div class="grid">'+models.map(modelRow).join('')+'</div>')
    if (codes.length) {
      content.push('<div class="list">'+codes.slice(0,state.limit).map(item=>remoteRow(item,model)).join('')+'</div>')
      if (codes.length>state.limit) content.push(`<button id="more">Show more brands (${codes.length-state.limit} left)</button>`)
    }
    const empty = page==='favorites' ? 'Star a service, code or command to save it here.' : state.group==='Frequent' && !term ? 'Star a service or mark it sold to see it here.' : 'No matches. Try a different name, model or code.'
    results.innerHTML=content.join('') || '<p class="empty">'+empty+'</p>'
    const more=results.querySelector('#more')
    if (more) more.onclick=()=>{state.limit+=24;refresh()}
  }
  field.oninput=()=>{state.term=field.value;state.limit=24;refresh()}
  if (page==='sku') customService(state,field,filters,refresh)
  filters.forEach(button=>button.onclick=()=>{
    state.group=button.textContent
    state.limit=24
    filters.forEach(b=>b.setAttribute('aria-pressed',b===button))
    refresh()
  })
  main.addEventListener('click',event=>{
    const button=event.target.closest('[data-star],[data-sale],[data-add]')
    if (!button) return
    const {star:id, sale, add}=button.dataset
    if (id) {
      if (stars.has(id)) stars.delete(id)
      else stars.add(id)
      localStorage.setItem('agent-stars',JSON.stringify([...stars]))
      button.setAttribute('aria-pressed',stars.has(id))
      notify(stars.has(id) ? 'Added to favorites' : 'Removed from favorites')
      if (page==='favorites'||state.group==='Frequent'||isHome&&!state.term) refresh()
    }
    if (sale) {
      sales[sale]=(sales[sale]||0)+1
      lastSale=sale
      localStorage.setItem('agent-sales',JSON.stringify(sales))
      refresh()
      notify('Recorded SKU '+sale,()=>{
        if (lastSale!==sale) return
        sales[sale]--
        localStorage.setItem('agent-sales',JSON.stringify(sales))
        lastSale=null
        if (main.contains(results)) refresh()
      })
    }
    if (add) {
      toggleService(add)
      for (const b of results.querySelectorAll('[data-add="'+add+'"]')) {
        b.setAttribute('aria-pressed',visit.ids.has(add))
        b.innerHTML=icon(visit.ids.has(add)?'check':'plus')+(b.classList.contains('plain')?'':visit.ids.has(add)?' In visit':' Add to visit')
      }
      notify(visit.ids.has(add) ? 'Added to visit' : 'Removed from visit')
    }
  },{signal:controller.signal})
  refresh()
}
function navigate() {
  controller?.abort()
  controller=new AbortController()
  route=location.hash.slice(1) || 'home'
  if (route.startsWith('activate=')) {
    activateCard(route.slice(9))
    history.replaceState(null,'','#card')
    route='card'
  }
  const incoming=route.startsWith('contact=')
  const [key,sub]=route.split('?')[0].split('/')
  const page=incoming ? 'card' : Object.hasOwn(tools,key) || ['all','favorites'].includes(key) ? key : 'home'
  const model=page==='remote' && sub!==undefined ? remotes[Number(sub)] : null
  const guide=page==='guides' && guides.find(g=>g.id===sub)
  const title=incoming ? 'Shared contact' : model?.name || guide?.name || tools[page]?.[0] || ({all:'All references',favorites:'Favorites'})[page]
  document.title=title ? title+' · Agent Kit' : 'Agent Kit'
  for (const link of nav.children) link.setAttribute('aria-current', link.hash==='#'+page?'page':'false')
  main.innerHTML=title ? `<div class="page-title line"><a class="plain" href="#${guide||model?page:'home'}" aria-label="Back">${icon('arrow-left')}</a><h1>${title}</h1></div>` : ''
  if (page==='wifi') wifi(main,controller.signal)
  else if (page==='card') card(main,incoming ? route.slice(8) : null)
  else if (page==='visit') summary(main)
  else if (model) showModel(model)
  else if (guide) showGuide(main,guide)
  else browse(page)
  window.scrollTo(0,0)
}
main.addEventListener('click',event=>{
  const button=event.target.closest('[data-copy]')
  if (button) copy(button.dataset.copy)
})
window.addEventListener('hashchange',navigate)
navigate()
