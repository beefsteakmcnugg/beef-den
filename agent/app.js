import {tools, entries} from './data.js'
import {card} from './card.js'
import {wifi} from './wifi.js'

const main = document.querySelector('main')
const status = document.querySelector('#status')
const toast = document.querySelector('#toast')
const favorites = new Set(JSON.parse(localStorage.getItem('agent-stars') || '[]'))
let timer
let controller

export function icon(name) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24"><use href="icons.svg#${name}"/></svg>`
}
export function escape(value) {
  return String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
}
export function notify(message) {
  toast.textContent = message
  clearTimeout(timer)
  timer = setTimeout(() => toast.textContent = '', 2600)
}
export async function copy(value) {
  try {
    await navigator.clipboard.writeText(value)
    notify('Copied ' + value)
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
document.querySelector('.locker').insertAdjacentHTML('beforeend', icon('arrow-right'))

function star(id) {
  return `<button class="star plain" data-star="${id}" aria-pressed="${favorites.has(id)}" aria-label="Favorite">${icon('star')}</button>`
}
function row(entry, compact = false) {
  const {id, name, group, values, type, source, note} = entry
  const remote = type === 'remote'
  const label = type === 'sku' ? 'Best Buy' : 'Source'
  const link = source ? `<a href="${source}" target="_blank" rel="noopener">${label} ${icon('external-link')}</a>` : ''
  const buttons = values.map(value => `<button class="code" data-copy="${escape(value)}">${escape(value)} ${icon('copy')}</button>`).join('')
  return `<article class="entry ${compact ? 'compact' : ''}">
    <div class="line">
      ${star(id)}
      <div class="info"><strong>${name}</strong><small>${group}</small></div>
      ${remote ? '' : buttons}
      ${!compact && !remote ? link : ''}
    </div>
    ${remote ? `<div class="codes">${buttons}</div>` : ''}
    ${!compact && note ? `<p>${note} ${remote ? link : ''}</p>` : ''}
  </article>`
}
function tile(id) {
  const [name, description] = tools[id]
  return `<a class="tile line" href="#${id}">
    <img src="${id === 'wifi' ? 'kit' : id}.png" alt="">
    <div><strong>${name}</strong><small>${description}</small></div>
    ${icon('chevron-right')}
  </a>`
}
function home() {
  return `<section class="hero">
    <div><h1>Wi-Fi analyzer</h1><p>Check speed, latency and channel overlap.</p>
    <a class="primary line" href="#wifi">Analyze Wi-Fi ${icon('arrow-right')}</a></div>
    <img src="kit.png" alt="">
  </section>
  <h2>Quick tools</h2>
  <div class="grid">${['remote','sku','card','pc'].map(tile).join('')}</div>
  <div class="line heading"><h2>Quick reference</h2><a href="#all">View all ${icon('arrow-right')}</a></div>
  <div class="list">${['local','8789297','signal'].map(id => row(entries.find(e => e.id === id), true)).join('')}</div>`
}
function browse(page) {
  const isHome = page === 'home'
  const all = page === 'all' || page === 'favorites' || isHome
  const list = entries.filter(e => all || e.type === page)
  const groups = [...new Set(list.map(e => all ? tools[e.type][0] : e.group))]
  const labels = {remote:'Search TV brands, providers or codes',sku:'Search services or SKUs',pc:'Search Windows commands'}
  main.insertAdjacentHTML('beforeend',`
    <div class="search line">
      <label class="line">${icon('search')}<input type="search" placeholder="${labels[page] || 'Search tools, SKUs and codes'}" aria-label="Search"></label>
      ${isHome ? `<a class="fav line" href="#favorites" aria-label="Favorites">${icon('star')}<span>Favorites</span></a>` : ''}
    </div>
    ${isHome || page === 'favorites' ? '' : `<div class="filters line"><button aria-pressed="true">All</button>${groups.map(g => `<button aria-pressed="false">${g}</button>`).join('')}</div>`}
    <section id="results"></section>`)
  const field = main.querySelector('input')
  const results = main.querySelector('#results')
  const filters = main.querySelectorAll('.filters button')
  let group = ''
  function refresh() {
    const term = field.value.trim().toLowerCase()
    if (isHome && !term) {
      results.innerHTML = home()
      return
    }
    const matches = list.filter(e => {
      const text = [e.name, e.group, tools[e.type][0], ...e.values].join(' ').toLowerCase()
      return (page !== 'favorites' || favorites.has(e.id)) &&
        (!group || group === (all ? tools[e.type][0] : e.group)) &&
        term.split(/\s+/).every(word => text.includes(word))
    })
    const tiles = isHome ? Object.keys(tools).filter(id => tools[id].join(' ').toLowerCase().includes(term)) : []
    const empty = page === 'favorites' && !favorites.size ? 'Tap a star beside a code or SKU to save it here.' : 'No matches. Try a different name or code.'
    results.innerHTML = (tiles.length ? `<div class="grid">${tiles.map(tile).join('')}</div>` : '') +
      (matches.length ? `<div class="list">${matches.map(e => row(e)).join('')}</div>` : tiles.length ? '' : `<p class="empty">${empty}</p>`)
  }
  field.addEventListener('input', refresh)
  filters.forEach((button, index) => button.onclick = () => {
    group = index ? button.textContent : ''
    filters.forEach(b => b.setAttribute('aria-pressed', b === button))
    refresh()
  })
  main.addEventListener('click', event => {
    const button = event.target.closest('[data-star]')
    if (!button) return
    const id = button.dataset.star
    if (favorites.has(id)) favorites.delete(id)
    else favorites.add(id)
    localStorage.setItem('agent-stars', JSON.stringify([...favorites]))
    button.setAttribute('aria-pressed', favorites.has(id))
    if (page === 'favorites') refresh()
    notify(favorites.has(id) ? 'Added to favorites' : 'Removed from favorites')
  }, {signal:controller.signal})
  refresh()
}

function navigate() {
  controller?.abort()
  controller = new AbortController()
  const hash = location.hash.slice(1)
  const incoming = hash.startsWith('contact=')
  const page = incoming ? 'card' : Object.hasOwn(tools,hash) || ['all','favorites'].includes(hash) ? hash : 'home'
  const title = incoming ? 'Shared contact' : tools[page]?.[0] || ({all:'All references',favorites:'Favorites'})[page]
  document.title = title ? title + ' · Agent Kit' : 'Agent Kit'
  main.innerHTML = title ? `<div class="page-title line"><a class="plain" href="#" aria-label="Home">${icon('arrow-left')}</a><h1>${title}</h1></div>` : ''
  if (page === 'wifi') wifi(main, controller.signal)
  else if (page === 'card') card(main, incoming ? hash.slice(8) : null)
  else browse(page)
  window.scrollTo(0,0)
}
main.addEventListener('click', event => {
  const button = event.target.closest('[data-copy]')
  if (button) copy(button.dataset.copy)
})
window.addEventListener('hashchange', navigate)
navigate()
