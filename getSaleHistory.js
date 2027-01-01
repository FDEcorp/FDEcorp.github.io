import {get, ref} from "https://www.gstatic.com/firebasejs/10.12.3/firebase-database.js";

const $ = id => document.getElementById(id)
const base = `businesses/${localStorage.getItem('business')}`
const money = n => n.toLocaleString('es-MX', { style: 'currency', currency: 'MXN' })
const num = n => n.toLocaleString('es-MX', { maximumFractionDigits: 1 })
const pad = n => String(n).padStart(2, '0')
const inputDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const parseDate = s => new Date(s + 'T00:00:00')
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
const add = (obj, key, n) => obj[key] = (obj[key] || 0) + n
const pretty = key => key.replaceAll('_', ' ')
const read = async path => (await get(ref(db, `${base}/${path}`))).val() || {}
const select = $('item-select')
let cache = {}, run = 0

const chartsReady = new Promise(resolve => {
    google.charts.load('current', { packages: ['corechart'] })
    google.charts.setOnLoadCallback(resolve)
})

// One ticket per sale: {date, hour, lines: [{product, size, qty, value}]}
async function tickets(from, to) {
    const out = []
    for (let year = from.getFullYear(); year <= to.getFullYear(); year++) {
        const months = await (cache[year] ??= read(`sales/${year}`))
        for (const [m, days] of Object.entries(months))
            for (const [d, sales] of Object.entries(days || {})) {
                const date = new Date(year, Number(m) - 1, Number(d))
                if (date < from || date > to) continue
                for (const sale of Object.values(sales || {})) {
                    if (!sale) continue
                    const lines = Object.entries(sale.Items || {}).map(([name, [qty, price]]) => {
                        const [product, ...size] = name.split(' ')
                        return { product, size: size.join(' ') || 'Único', qty: Number(qty) || 0, value: (Number(qty) || 0) * (Number(price) || 0) }
                    })
                    out.push({ date, hour: Number(String(sale.Time).split(':')[0]), lines })
                }
            }
    }
    return out
}

// Units and revenue per product
function totals(list) {
    const out = {}
    for (const t of list)
        for (const l of t.lines) {
            const p = out[l.product] ??= { qty: 0, value: 0 }
            p.qty += l.qty
            p.value += l.value
        }
    return out
}

const change = (now, before) => before > 0 ? `${now >= before ? '+' : ''}${((now / before - 1) * 100).toFixed(0)}%` : 'sin datos'

function card(label, value, note = '') {
    const node = Object.assign(document.createElement('div'), { className: 'kpi', textContent: label })
    node.append(Object.assign(document.createElement('b'), { textContent: value }), note)
    $('kpis').append(node)
}

// rows: [label, number, text, onclick]
function bars(id, rows) {
    const max = Math.max(...rows.map(r => r[1]), 1)
    $(id).replaceChildren(...rows.map(([label, value, text, onclick]) => {
        const row = Object.assign(document.createElement('div'), { className: 'bar', textContent: `${label}: ${text}`, onclick })
        row.style.setProperty('--w', `${value / max * 100}%`)
        return row
    }))
    if (!rows.length) $(id).textContent = 'Sin datos'
}

async function show() {
    const current = ++run
    const from = parseDate($('from-date').value), to = parseDate($('to-date').value)
    if (!(from <= to)) return $('status').textContent = 'Revisa las fechas'
    $('status').textContent = 'Cargando...'
    const length = Math.round((to - from) / 86400000) + 1
    const yearAgo = d => new Date(d.getFullYear() - 1, d.getMonth(), d.getDate())
    const [now, before, lastYear] = await Promise.all(
        [tickets(from, to), tickets(addDays(from, -length), addDays(from, -1)), tickets(yearAgo(from), yearAgo(to))])
    if (current !== run) return

    const item = select.value
    const all = totals(now), prev = totals(before), old = totals(lastYear)
    const openDays = new Set(now.map(t => inputDate(t.date))).size || 1
    const revenue = Object.values(all).reduce((t, p) => t + p.value, 0)
    const ranking = Object.entries(all).sort((a, b) => b[1].value - a[1].value)
    $('kpis').replaceChildren()
    $('detail').hidden = !item
    $('overview').hidden = Boolean(item)
    $('status').textContent = now.length ? '' : 'Sin ventas en este periodo'

    if (!item) {
        const units = Object.values(all).reduce((t, p) => t + p.qty, 0)
        card('Ingreso por productos', money(revenue))
        card('Unidades vendidas', num(units), `${num(units / openDays)} por día`)
        card('Productos con venta', String(ranking.length))
        card('Top 5 representan', `${num(ranking.slice(0, 5).reduce((t, [, p]) => t + p.value, 0) / (revenue || 1) * 100)}%`, 'del ingreso')
        return bars('ranking', ranking.map(([key, p], i) => [`${i + 1}. ${pretty(key)}`, p.value,
            `${money(p.value)} · ${p.qty} u · ${change(p.qty, prev[key]?.qty)} vs periodo anterior`,
            () => { select.value = key; search() }]))
    }

    const p = all[item] || { qty: 0, value: 0 }
    const withItem = now.filter(t => t.lines.some(l => l.product === item))
    const daily = {}, sizes = {}, sizeValue = {}, weekdays = {}, hours = {}, pairs = {}
    for (const t of withItem) {
        for (const l of t.lines.filter(l => l.product === item)) {
            add(daily, inputDate(t.date), l.qty)
            add(sizes, l.size, l.qty)
            add(sizeValue, l.size, l.value)
            add(weekdays, t.date.getDay(), l.qty)
            add(hours, t.hour, l.qty)
        }
        for (const other of new Set(t.lines.map(l => l.product))) if (other !== item) add(pairs, other, 1)
    }
    const best = Object.entries(daily).sort((a, b) => b[1] - a[1])[0]
    const rank = ranking.findIndex(([key]) => key === item) + 1

    card('Unidades', num(p.qty), `${num(p.qty / openDays)} por día abierto`)
    card('Ingreso', money(p.value), `${num(p.value / (revenue || 1) * 100)}% del total`)
    card('Lugar en ingreso', rank ? `#${rank}` : '-', `de ${ranking.length} productos`)
    card('Vs periodo anterior', change(p.qty, prev[item]?.qty), `antes ${prev[item]?.qty ?? 0} u`)
    card('Vs año anterior', change(p.qty, old[item]?.qty), `antes ${old[item]?.qty ?? 0} u`)
    card('En tickets', `${num(withItem.length / (now.length || 1) * 100)}%`, `${withItem.length} de ${now.length}`)
    card('Mejor día', best ? `${best[1]} u` : '-', best ? parseDate(best[0]).toLocaleDateString('es-MX') : '')

    bars('sizes', Object.entries(sizes).sort((a, b) => b[1] - a[1])
        .map(([size, qty]) => [size, qty, `${qty} u · ${money(sizeValue[size])}`]))

    const openByWeekday = {}
    for (const day of new Set(now.map(t => inputDate(t.date)))) add(openByWeekday, parseDate(day).getDay(), 1)
    const names = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']
    bars('weekdays', [1, 2, 3, 4, 5, 6, 0].filter(d => openByWeekday[d]).map(d => {
        const avg = (weekdays[d] || 0) / openByWeekday[d]
        return [names[d], avg, `${num(avg)} u`]
    }))
    bars('hours', Object.keys(hours).sort((a, b) => a - b).map(h => [`${h}:00`, hours[h], `${hours[h]} u`]))
    bars('pairs', Object.entries(pairs).sort((a, b) => b[1] - a[1]).slice(0, 5)
        .map(([key, n]) => [pretty(key), n, `en ${num(n / withItem.length * 100)}% de sus tickets`]))

    // Long ranges are grouped by week
    const weekly = length > 62
    const points = {}
    for (let d = from; d <= to; d = addDays(d, 1)) {
        const start = weekly ? addDays(d, -((d.getDay() + 6) % 7)) : d
        const point = points[inputDate(start)] ??= [start, 0]
        point[1] += daily[inputDate(d)] || 0
    }
    $('daily-title').textContent = weekly ? 'Unidades por semana' : 'Unidades por día'
    await chartsReady
    if (current !== run) return
    new google.visualization.ColumnChart($('chart_div')).draw(
        google.visualization.arrayToDataTable([['Fecha', 'Unidades'], ...Object.values(points)]),
        { colors: ['#e24848'], legend: 'none', chartArea: { left: 40, width: '88%', height: '72%' }, hAxis: { format: 'd/MMM' },
            vAxis: { minValue: 0 }, trendlines: Object.keys(points).length > 5 ? { 0: { color: '#1fa6ff' } } : {} })
}

const search = () => show().catch(err => $('status').textContent = 'No se pudo cargar: ' + err.message)

const today = new Date()
$('from-date').value = inputDate(new Date(today.getFullYear(), today.getMonth(), 1))
$('to-date').value = inputDate(today)
select.addEventListener('change', search)
$('search').addEventListener('click', () => { cache = {}; search() })

read('Products').then(products => {
    select.append(...Object.keys(products).sort().map(key => new Option(pretty(key), key)))
    const wanted = new URL(location).searchParams.get('prod')
    if (wanted) select.value = wanted
    search()
})
