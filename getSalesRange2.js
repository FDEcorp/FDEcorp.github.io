import {get, ref} from "https://www.gstatic.com/firebasejs/10.12.3/firebase-database.js";

const $ = id => document.getElementById(id)
const base = `businesses/${localStorage.getItem('business')}`
const money = n => n.toLocaleString('es-MX', { style: 'currency', currency: 'MXN' })
const pad = n => String(n).padStart(2, '0')
const inputDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` // local, not UTC
const parseDate = s => new Date(s + 'T00:00:00')
const add = (obj, key, n) => obj[key] = (obj[key] || 0) + n
const cache = {}
const readYear = path => cache[path] ??= get(ref(db, `${base}/${path}`)).then(s => s.val() || {})
let run = 0

const chartsReady = new Promise(resolve => {
    google.charts.load('current', { packages: ['corechart'] })
    google.charts.setOnLoadCallback(resolve)
})

// [{date, record}] between two dates, from year/month/day/id
async function load(node, from, to) {
    const out = []
    for (let year = from.getFullYear(); year <= to.getFullYear(); year++) {
        for (const [month, days] of Object.entries(await readYear(`${node}/${year}`)))
            for (const [day, records] of Object.entries(days || {})) {
                const date = new Date(year, Number(month) - 1, Number(day))
                if (date < from || date > to) continue
                for (const record of Object.values(records || {})) if (record) out.push({ date, record })
            }
    }
    return out
}

// Same date one year earlier (Feb 29 becomes Feb 28)
function yearBefore(date) {
    const d = new Date(date.getFullYear() - 1, date.getMonth(), date.getDate())
    if (d.getMonth() !== date.getMonth()) d.setDate(0)
    return d
}

// The same figures as the cards, for any list of sales and cortes
function figures(sales, cortes) {
    const sum = (list, field) => list.reduce((t, x) => t + (Number(x.record[field]) || 0), 0)
    const total = sum(sales, 'Total'), surplus = sum(cortes, 'diff')
    const cash = sum(sales.filter(x => x.record.Method === 'cash'), 'Total')
    const open = new Set(sales.map(x => inputDate(x.date))).size || 1
    const hours = new Set(sales.map(x => String(x.record.Time).split(':')[0])).size || 1
    return [total, cash, total - cash, surplus, total + surplus, total / open,
        (total + surplus) / open, total / (open * hours), (total + surplus) / open * 30.4]
}

async function show() {
    const current = ++run
    const from = parseDate($('from-date').value), to = parseDate($('to-date').value)
    if (!(from <= to)) return $('status').textContent = 'Revisa las fechas'
    $('status').textContent = 'Cargando...'
    // don't compare against days that haven't happened yet
    const today = parseDate(inputDate(new Date()))
    const prevFrom = yearBefore(from), prevTo = yearBefore(to > today ? today : to)
    const [sales, cortes, prevSales, prevCortes] = await Promise.all(
        [load('sales', from, to), load('Cortes', from, to), load('sales', prevFrom, prevTo), load('Cortes', prevFrom, prevTo)])
    if (current !== run) return

    const days = {}, months = {}, hours = {}
    const dayOf = date => days[inputDate(date)] ??= { date, sales: 0, extra: 0, count: 0 }
    let total = 0, cash = 0, surplus = 0
    for (const { date, record } of sales) {
        const amount = Number(record.Total) || 0
        const day = dayOf(date)
        day.sales += amount
        day.count++
        total += amount
        if (record.Method === 'cash') cash += amount
        if (record.Time) add(hours, Number(String(record.Time).split(':')[0]), amount)
    }
    for (const { date, record } of cortes) {
        const diff = Number(record.diff) || 0
        dayOf(date).extra += diff
        surplus += diff
    }

    const list = Object.values(days).sort((a, b) => a.date - b.date)
    const open = list.filter(d => d.count).length || 1 // days with sales
    const hourTotal = Object.values(hours).reduce((a, b) => a + b, 0)
    const hourCount = Object.keys(hours).length
    const before = prevSales.length ? figures(prevSales, prevCortes) : null
    const year = prevFrom.getFullYear()
    $('kpis').replaceChildren(...[
        ['Venta total', total], ['Efectivo', cash], ['Tarjeta', total - cash], ['Superhábit', surplus], ['Venta total + superhábit', total + surplus],
        ['Promedio diario', total / open], ['Promedio diario + superhábit', (total + surplus) / open],
        ['Promedio por hora abierta', hourCount ? hourTotal / (hourCount * open) : 0],
        ['Mensual estimado + superhábit', (total + surplus) / open * 30.4]
    ].map(([label, value], i) => {
        const card = Object.assign(document.createElement('div'), { className: 'kpi', textContent: label })
        card.append(Object.assign(document.createElement('b'), { textContent: money(value) }))
        if (before) {
            const old = before[i]
            const change = old > 0 ? (value / old - 1) * 100 : null
            const note = Object.assign(document.createElement('span'), {
                textContent: `${change === null ? '' : `${change >= 0 ? '+' : ''}${change.toFixed(1)}% `}vs ${year} (${money(old)})` })
            if (change !== null) note.style.color = change >= 0 ? 'green' : 'red'
            card.append(note)
        }
        return card
    }))

    // Month by month, so long ranges can be compared
    for (const d of list) {
        const m = months[inputDate(d.date).slice(0, 7)] ??= { sales: 0, extra: 0, open: 0 }
        m.sales += d.sales
        m.extra += d.extra
        if (d.count) m.open++
    }
    $('months').textContent = ''
    for (const cells of [['Mes', 'Ventas', 'Superhábit', 'Total', 'Días', 'Prom. diario', 'Prom. diario + superhábit'], ...Object.entries(months).map(([key, m]) =>
        [parseDate(key + '-01').toLocaleDateString('es-MX', { month: 'short', year: '2-digit' }),
            money(m.sales), money(m.extra), money(m.sales + m.extra), m.open, money(m.sales / (m.open || 1)), money((m.sales + m.extra) / (m.open || 1))])]) {
        const row = $('months').insertRow()
        for (const text of cells) row.insertCell().textContent = text
    }

    await chartsReady
    if (current !== run) return
    drawComparison(from, to, { sales, cortes }, { sales: prevSales, cortes: prevCortes }, prevFrom)
    $('status').textContent = list.length ? '' : 'Sin ventas en este periodo'
    if (!list.length) return ['chart_div', 'chart_div2'].forEach(id => $(id).replaceChildren())

    // Long ranges are grouped by week (average per open day) to stay readable
    const weekly = (to - from) / 86400000 > 62
    const groups = {}
    for (const d of list) {
        const start = new Date(d.date)
        if (weekly) start.setDate(start.getDate() - (start.getDay() + 6) % 7) // Monday
        const g = groups[inputDate(start)] ??= { date: start, sales: 0, extra: 0, open: 0 }
        g.sales += d.sales
        g.extra += d.extra
        g.open += d.count ? 1 : 0
    }
    $('daily-title').textContent = weekly ? 'Promedio diario por semana' : 'Venta por día'
    const points = Object.values(groups).map(g => {
        const n = weekly ? g.open || 1 : 1
        return [g.date, g.sales / n, (g.sales + g.extra) / n, total / open]
    })
    const common = { legend: { position: 'bottom' }, chartArea: { left: 60, width: '82%', height: '68%' }, vAxis: { format: '$#,###', minValue: 0 } }
    new google.visualization.LineChart($('chart_div2')).draw(
        google.visualization.arrayToDataTable([['Fecha', 'Ventas', 'Ventas + superhábit', 'Promedio'], ...points]),
        { ...common, colors: ['#e24848', '#2e9e5b', '#969696'], hAxis: { format: 'd/MMM' },
            series: { 2: { lineDashStyle: [4, 4] } },
            trendlines: points.length > 5 ? { 0: { color: '#1fa6ff', labelInLegend: 'Tendencia', visibleInLegend: true } } : {} })
    new google.visualization.ColumnChart($('chart_div')).draw(
        google.visualization.arrayToDataTable([['Hora', 'Promedio por día'],
            ...Object.keys(hours).sort((a, b) => a - b).map(h => [`${h}:00`, hours[h] / open])]),
        { ...common, legend: 'none', colors: ['#e24848'] })
}

// Running total of sales + surplus, day by day, for both years
function drawComparison(from, to, now, before, prevFrom) {
    const box = $('compare-chart')
    box.hidden = !before.sales.length
    if (box.hidden) {
        box.replaceChildren()
        return $('compare-note').textContent = 'No hay ventas en el mismo periodo del año anterior.'
    }
    const byDay = ({ sales, cortes }) => {
        const out = {}
        for (const x of sales) add(out, inputDate(x.date), Number(x.record.Total) || 0)
        for (const x of cortes) add(out, inputDate(x.date), Number(x.record.diff) || 0)
        return out
    }
    const a = byDay(now), b = byDay(before)
    const first = before.sales.reduce((min, x) => x.date < min ? x.date : min, before.sales[0].date)
    $('compare-note').textContent = 'Acumulado de ventas + superhábit.'
        + (first > prevFrom ? ` Ojo: los datos del año anterior empiezan el ${first.toLocaleDateString('es-MX')}.` : '')

    const rows = []
    const today = new Date()
    let sumNow = 0, sumBefore = 0
    for (let d = new Date(from); d <= to; d.setDate(d.getDate() + 1)) {
        const old = yearBefore(d)
        sumNow += a[inputDate(d)] || 0
        if (!(d.getMonth() === 1 && d.getDate() === 29)) sumBefore += b[inputDate(old)] || 0
        rows.push([new Date(d), d <= today ? sumNow : null, sumBefore])
    }
    new google.visualization.LineChart(box).draw(
        google.visualization.arrayToDataTable([['Fecha', String(from.getFullYear()), String(prevFrom.getFullYear())], ...rows]),
        { colors: ['#e24848', '#969696'], legend: { position: 'bottom' }, chartArea: { left: 70, width: '80%', height: '68%' },
            hAxis: { format: 'd/MMM' }, vAxis: { format: '$#,###', minValue: 0 } })
}

const search = () => show().catch(err => $('status').textContent = 'No se pudo cargar: ' + err.message)

// 0 = this month, 1 = last month, 3 = the last three months including this one
function preset(months) {
    const t = new Date()
    const back = months === 3 ? 2 : months
    $('from-date').value = inputDate(new Date(t.getFullYear(), t.getMonth() - back, 1))
    $('to-date').value = inputDate(months === 1 ? new Date(t.getFullYear(), t.getMonth(), 0) : t)
    search()
}

for (const button of document.querySelectorAll('[data-months]'))
    button.addEventListener('click', () => preset(Number(button.dataset.months)))
$('search').addEventListener('click', () => { for (const key in cache) delete cache[key]; search() })
preset(0)
