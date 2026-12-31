import qr from './qr.mjs'
import {icon, escape, notify, copy} from './app.js'

const fields = [
  ['name', 'Full name', 'text', 70],
  ['title', 'Job title', 'text', 50],
  ['company', 'Company', 'text', 60],
  ['phone', 'Work phone', 'tel', 32],
  ['email', 'Work email', 'email', 90],
  ['hours', 'Work hours', 'text', 60],
  ['cc', 'Manager email for drafts only', 'email', 90]
]
const storageKey = 'agent-contact'

function decode(encoded) {
  if (!encoded || encoded.length > 1800) return null
  try {
    const data = JSON.parse(decodeURIComponent(encoded))
    data.hours ??= ''
    data.cc ??= ''
    for (const [key,,, max] of fields) {
      if (typeof data[key] !== 'string' || data[key].length > max || /[\x00-\x1f]/.test(data[key])) return null
    }
    if (!data.name.trim() || !(data.phone || data.email)) return null
    if (data.cc && !/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(data.cc)) return null
    if (data.phone && !/^[+\d(). -]*\d[+\d(). -]*$/.test(data.phone)) return null
    return data
  } catch {
    return null
  }
}
function vcard(data) {
  const clean = value => value.replaceAll('\\','\\\\').replaceAll(';','\\;').replaceAll(',','\\,')
  const name = data.name.split(/\s+/)
  const last = name.length > 1 ? name.pop() : ''
  const lines = [
    'BEGIN:VCARD', 'VERSION:3.0',
    'N:' + clean(last) + ';' + clean(name.join(' ')) + ';;;',
    'FN:' + clean(data.name)
  ]
  for (const [key, label] of [['title','TITLE'],['company','ORG'],['phone','TEL;TYPE=WORK'],['email','EMAIL;TYPE=WORK'],['hours','NOTE']]) {
    if (data[key]) lines.push(label + ':' + clean(data[key]))
  }
  return [...lines, 'END:VCARD', ''].join('\r\n')
}

export function savedCard() {
  return decode(localStorage.getItem(storageKey))
}
export function activateCard(encoded) {
  const data=decode(encoded)
  if (!data) {
    notify('This setup link is incomplete.')
    return
  }
  const saved=savedCard()
  if (saved && saved.name!==data.name && !confirm('Replace the saved card with '+data.name+'?')) return
  localStorage.setItem(storageKey,encoded)
  notify('Your card is ready on this device.')
}
export function card(main, incoming) {
  const panel = document.createElement('section')
  panel.className = 'panel contact'
  main.append(panel)
  const saved = savedCard()
  if (incoming !== null) {
    const received = decode(incoming)
    if (received) preview(received, true)
    else panel.textContent = 'This contact link is incomplete. Ask the sender for a new link.'
  } else if (saved) preview(saved, false)
  else edit({title:'Agent', company:'Geek Squad'})

  function edit(data) {
    panel.innerHTML = '<form class="form">' + fields.map(([key, label, type, max]) =>
      '<label>' + label + '<input name="' + key + '" type="' + type + '" maxlength="' + max +
      '" value="' + escape(data[key] || '') + '" ' + (key === 'name' ? 'required' : '') + '></label>'
    ).join('') + '<p>Enter a work phone or email. Your card is saved on this device. Anyone with your QR code or link can read the details.</p>' +
      '<div class="actions"><button class="primary">Save card</button><button type="button" id="import-card">Import card</button></div><input type="file" accept=".json" hidden></form>'
    const form = panel.querySelector('form')
    const upload = form.querySelector('[type=file]')
    form.querySelector('#import-card').onclick = () => upload.click()
    upload.onchange = async () => {
      const file = upload.files[0]
      if (!file) return
      const imported = file.size < 4096 && decode(encodeURIComponent(await file.text()))
      if (!imported) return notify('Choose a valid Agent Kit card file.')
      edit(imported)
      notify('Check your details and save the card.')
    }
    const phone = form.elements.phone
    form.oninput = () => phone.setCustomValidity('')
    form.onsubmit = event => {
      event.preventDefault()
      const values = Object.fromEntries([...new FormData(form)].map(([k,v]) => [k, v.trim()]))
      if (!values.name) {
        form.elements.name.value = ''
        return form.elements.name.reportValidity()
      }
      if (!values.phone && !values.email) {
        phone.setCustomValidity('Add a phone number or email.')
        return phone.reportValidity()
      }
      if (values.phone && !/^[+\d(). -]*\d[+\d(). -]*$/.test(values.phone)) {
        phone.setCustomValidity('Check your phone number.')
        return phone.reportValidity()
      }
      const encoded = encodeURIComponent(JSON.stringify(values))
      if (!decode(encoded)) return notify('Shorten your contact details and try again.')
      localStorage.setItem(storageKey, encoded)
      preview(values, false)
    }
  }

  function preview(data, received) {
    const file = new File([vcard(data)], 'contact.vcf', {type:'text/vcard'})
    const link = new URL('./', location.href)
    const publicCard = Object.fromEntries(fields.filter(([key])=>key!=='cc').map(([key])=>[key,data[key]]))
    link.hash = 'contact=' + encodeURIComponent(JSON.stringify(publicCard))
    panel.innerHTML = '<div class="profile"><img src="card.png" alt=""><h2>' + escape(data.name) + '</h2>' +
      [data.title, data.company, data.phone, data.email, data.hours].filter(Boolean).map(v => '<div>' + escape(v) + '</div>').join('') +
      '</div>' + (received ? '' : '<canvas aria-label="Contact QR code"></canvas><p>Scan with an iPhone or Android camera to save this contact.</p>') +
      '<div class="actions"><button id="save" class="primary">' + icon('download') + 'Save contact</button>' +
      (received ? '' : '<button id="share">' + icon('share-2') + 'Share</button><button id="edit">' + icon('pencil') + 'Edit</button>') + '</div>'
    panel.querySelector('#save').onclick = () => {
      const a = document.createElement('a')
      a.href = URL.createObjectURL(file)
      a.download = file.name
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 30000)
    }
    if (received) return
    const code = qr(0, 'M')
    const local = ['localhost','127.0.0.1'].includes(location.hostname)
    qr.stringToBytes = text => new TextEncoder().encode(text)
    code.addData(local ? vcard(data) : link.href)
    code.make()
    const canvas = panel.querySelector('canvas')
    canvas.width = canvas.height = (code.getModuleCount() + 8) * 6
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = 'white'
    ctx.fillRect(0,0,canvas.width,canvas.height)
    ctx.translate(24,24)
    code.renderTo2dContext(ctx, 6)
    panel.querySelector('#edit').onclick = () => edit(data)
    panel.insertAdjacentHTML('beforeend', '<a class="primary message" href="#visit">Write a thank-you note</a><details><summary>Remove saved card</summary><p>Remove the card from this browser. Links you already shared will still work.</p><button id="remove">Remove card</button></details>')
    panel.querySelector('#remove').onclick = () => {
      localStorage.removeItem(storageKey)
      edit({title:'Agent', company:'Geek Squad'})
      notify('Card removed from this device')
    }
    panel.querySelector('#share').onclick = async () => {
      try {
        if (navigator.canShare?.({files:[file]})) await navigator.share({files:[file]})
        else if (navigator.share) await navigator.share(local ? {text:vcard(data)} : {url:link.href})
        else await copy(local ? vcard(data) : link.href)
      } catch (error) {
        if (error.name !== 'AbortError') await copy(local ? vcard(data) : link.href)
      }
    }
    panel.insertAdjacentHTML('beforeend', '<details><summary>Tap to share</summary><p>For two iPhones, save the contact as your My Card in Contacts. Hold the tops of the phones together and select Share in NameDrop. Check the fields before sharing.</p><p>For iPhone and Android, use the QR code or Share. You can also write the contact link to a blank NFC tag using Chrome on Android, then tap the tag with either phone.</p>' +
      (!local && 'NDEFReader' in window ? '<button id="write">Write NFC tag</button>' : '') + '</details>')
    const write = panel.querySelector('#write')
    if (write) write.onclick = async () => {
      write.disabled = true
      write.textContent = 'Hold a blank tag near your phone…'
      try {
        await new NDEFReader().write({records:[{recordType:'url',data:link.href}]}, {overwrite:false, signal:AbortSignal.timeout(30000)})
        notify('Contact link written to tag')
      } catch {
        notify('Could not write tag. Try a blank tag with more space.')
      }
      write.disabled = false
      write.textContent = 'Write NFC tag'
    }
  }
}
