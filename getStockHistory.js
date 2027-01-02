import {get, update, ref} from "https://www.gstatic.com/firebasejs/10.12.3/firebase-database.js";

const $ = id => document.getElementById(id)
const base = `businesses/${localStorage.getItem('business')}`
const money = n => n.toLocaleString('es-MX', { style: 'currency', currency: 'MXN' })
const num = n => Number(n || 0).toLocaleString('es-MX', { maximumFractionDigits: 1 })
const pad = n => String(n).padStart(2, '0')
const inputDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const parseDate = s => new Date(s + 'T00:00:00')
const pretty = key => key.replaceAll('_', ' ')
const read = async path => (await get(ref(db, `${base}/${path}`))).val() || {}
const select = $('item-select')
let items = {}, everything = null, run = 0

const chartsReady = new Promise(resolve => {
    google.charts.load('current', { packages: ['corechart'] })
    google.charts.setOnLoadCallback(resolve)
})

// Keys are either a date text or milliseconds
const timeOf = key => /^\d+$/.test(key) ? Number(key) : Date.parse(key.split(' (')[0])

// What was used, received and corrected between two dates
function usage(history, from, to) {
    const records = Object.entries(history || {}).map(([key, r]) => ({ time: timeOf(key), ...r }))
        .filter(r => Number.isFinite(r.time)).sort((a, b) => a.time - b.time)
    const end = new Date(to.getFullYear(), to.getMonth(), to.getDate() + 1)
    const out = { used: 0, received: 0, adjusted: 0, daily: {}, levels: {}, days: 0 }
    let previous = null
    for (const r of records) {
        if (r.time >= end) break
        const stock = Number(r.stock)
        if (r.time >= from) {
            const key = inputDate(new Date(r.time))
            const delta = Number(r.delta)
            if (delta < 0) {
                out.used -= delta
                out.daily[key] = (out.daily[key] || 0) - delta
            } else if (delta > 0) out.received += delta
            // no delta: a manual count, so the difference is a correction
            else if (r.delta === undefined && previous !== null && Number.isFinite(stock)) out.adjusted += stock - previous
            if (Number.isFinite(stock)) out.levels[key] = stock
        }
        if (Number.isFinite(stock)) previous = stock
    }
    // calendar days covered: from the later of "Desde" and the first record, up to today at most
    const start = Math.max(from, records[0] ? new Date(records[0].time).setHours(0, 0, 0, 0) : from)
    const last = Math.min(to, new Date().setHours(0, 0, 0, 0))
    out.days = Math.max(1, Math.round((last - start) / 86400000) + 1)
    return out
}

function plan(item, u) {
    const perDay = u.used / u.days
    const pack = Number(item.packQty) || 1
    const coming = (Number(item.orderQty) || 0) * pack
    const need = perDay * Number($('cover').value) + (Number(item.minStock) || 0) - (Number(item.stock) || 0) - coming
    return {
        perDay,
        daysLeft: perDay > 0 ? Math.max(0, item.stock) / perDay : null,
        packs: need > 0 ? Math.ceil(need / pack) : 0,
        cost: u.used / pack * (Number(item.packPrice) || 0)
    }
}

function cards(list) {
    $('kpis').replaceChildren(...list.map(([label, value, note = '']) => {
        const node = Object.assign(document.createElement('div'), { className: 'kpi', textContent: label })
        node.append(Object.assign(document.createElement('b'), { textContent: value }), note)
        return node
    }))
}

function showOverview(from, to) {
    const rows = Object.entries(items).map(([key, item]) => {
        const u = everything ? usage(everything[key], from, to) : null
        return { key, item, u, p: u && plan(item, u), low: Number(item.stock) < Number(item.minStock) }
    })
    const low = rows.filter(r => r.low)
    // before usage is calculated only items below minimum are listed
    const shown = (everything ? rows.filter(r => r.low || r.p.packs > 0) : low)
        .sort((a, b) => (a.p?.daysLeft ?? Infinity) - (b.p?.daysLeft ?? Infinity))
    cards([['Insumos', String(rows.length)], ['Bajo el mínimo', String(low.length)],
        ...(everything ? [['Costo consumido', money(rows.reduce((t, r) => t + r.p.cost, 0))],
            ['Costo del pedido sugerido', money(rows.reduce((t, r) => t + r.p.packs * (Number(r.item.packPrice) || 0), 0))]] : [])])
    $('list-title').textContent = everything ? 'Por pedir' : 'Bajo el mínimo'
    $('list').replaceChildren(...shown.map(r => Object.assign(document.createElement('div'), {
        className: r.low ? 'line low' : 'line',
        textContent: `${pretty(r.key)}: stock ${num(r.item.stock)} (mín. ${num(r.item.minStock)})`
            + (r.p ? ` · ${r.p.daysLeft === null ? 'sin consumo' : `${num(r.p.daysLeft)} días`} · pedir ${r.p.packs} paq.` : ''),
        onclick: () => { select.value = r.key; search() }
    })))
    if (!shown.length) $('list').textContent = 'Nada pendiente'
}

async function show() {
    const current = ++run
    const from = parseDate($('from-date').value), to = parseDate($('to-date').value)
    if (!(from <= to)) return $('status').textContent = 'Revisa las fechas'
    const key = select.value
    $('status').textContent = 'Cargando...'
    $('detail').hidden = !key
    $('overview').hidden = Boolean(key)
    if (!key) {
        $('status').textContent = ''
        return showOverview(from, to)
    }

    const [item, history] = await Promise.all([read(`Items/${key}`), read(`Consumo/${key}`)])
    if (current !== run) return
    items[key] = item
    const length = Math.round((to - from) / 86400000) + 1
    const u = usage(history, from, to)
    const before = usage(history, new Date(from.getFullYear(), from.getMonth(), from.getDate() - length),
        new Date(from.getFullYear(), from.getMonth(), from.getDate() - 1))
    const p = plan(item, u)
    const oldPerDay = before.used / before.days

    cards([
        ['Stock actual', num(item.stock), `mínimo ${num(item.minStock)}`],
        ['Alcanza para', p.daysLeft === null ? '-' : `${num(p.daysLeft)} días`, `${num(p.perDay)} por día`],
        ['Pedido sugerido', `${p.packs} paq.`, `${money(p.packs * (Number(item.packPrice) || 0))} · paquete de ${num(item.packQty)}`],
        ['Consumido', num(u.used), oldPerDay > 0 ? `${p.perDay >= oldPerDay ? '+' : ''}${((p.perDay / oldPerDay - 1) * 100).toFixed(0)}% por día vs periodo anterior` : ''],
        ['Costo consumido', money(p.cost)],
        ['Recibido', num(u.received)],
        ['Ajustes por conteo', num(u.adjusted), u.adjusted < 0 ? 'faltante o merma sin registrar' : '']
    ])
    $('stock-input').value = item.stock ?? 0
    $('order-input').value = item.orderQty ?? 0
    $('receive').disabled = !(item.orderQty > 0)
    $('status').textContent = Object.keys(u.levels).length ? '' : 'Sin movimientos en este periodo'

    await chartsReady
    if (current !== run) return
    const used = [], levels = []
    let level = null
    for (const d = new Date(from); d <= to && d <= new Date(); d.setDate(d.getDate() + 1)) {
        const day = inputDate(d)
        level = u.levels[day] ?? level
        used.push([new Date(d), u.daily[day] || 0])
        levels.push([new Date(d), level, Number(item.minStock) || 0])
    }
    const common = { chartArea: { left: 50, width: '85%', height: '70%' }, hAxis: { format: 'd/MMM' }, vAxis: { minValue: 0 } }
    const draw = (type, id, rows, options) => rows.length > 1
        ? new google.visualization[type]($(id)).draw(google.visualization.arrayToDataTable(rows), { ...common, ...options })
        : $(id).replaceChildren('Sin datos')
    draw('ColumnChart', 'chart_div', [['Fecha', 'Consumo'], ...used], { colors: ['#e24848'], legend: 'none' })
    draw('LineChart', 'chart_div2', [['Fecha', 'Stock', 'Mínimo'], ...levels], { colors: ['#1fa6ff', '#969696'], legend: { position: 'bottom' } })
}

const search = () => show().catch(err => $('status').textContent = 'No se pudo cargar: ' + err.message)

// Saves the item and adds one history record for a stock change
function save(changes, record) {
    const key = select.value
    const data = { [`Items/${key}/lastUpdate`]: new Date().toLocaleString() }
    for (const [field, value] of Object.entries(changes)) data[`Items/${key}/${field}`] = value
    if (record) data[`Consumo/${key}/${String(new Date())}`] = record
    everything = null
    update(ref(db, base), data).then(search).catch(err => alert('No se pudo guardar: ' + err.message))
}

$('stock-input').addEventListener('change', e => {
    if (e.target.value === '') return
    const stock = Number(e.target.value)
    save({ stock }, { stock })
})
$('order-input').addEventListener('change', e => save({ orderQty: Math.max(0, Number(e.target.value) || 0) }))
$('receive').addEventListener('click', async () => {
    $('receive').disabled = true // no double receipts
    const item = await read(`Items/${select.value}`)
    const delta = (Number(item.orderQty) || 0) * (Number(item.packQty) || 0)
    if (delta <= 0 || !confirm(`¿Recibir ${delta} unidades?`)) return search()
    const stock = (Number(item.stock) || 0) + delta
    save({ stock, orderQty: 0 }, { stock, delta })
})
$('edit-item').addEventListener('click', () => location.href = `ItemDetails.html?prod=${encodeURIComponent(select.value)}`)
$('all-usage').addEventListener('click', async () => {
    $('all-usage').disabled = true
    $('status').textContent = 'Descargando todo el historial, puede tardar...'
    try { everything = await read('Consumo') } catch (err) { $('status').textContent = err.message }
    $('all-usage').disabled = false
    search()
})
select.addEventListener('change', search)
$('cover').addEventListener('change', search)
$('search').addEventListener('click', search)

const today = new Date()
$('from-date').value = inputDate(new Date(today.getFullYear(), today.getMonth(), 1))
$('to-date').value = inputDate(today)
read('Items').then(data => {
    items = data
    select.append(...Object.keys(items).sort().map(key => new Option(pretty(key), key)))
    const wanted = new URL(location).searchParams.get('prod')
    if (wanted) select.value = wanted
    search()
})
