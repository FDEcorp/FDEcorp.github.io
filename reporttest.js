
import {get, ref} from "https://www.gstatic.com/firebasejs/10.12.3/firebase-database.js";

const $ = id => document.getElementById(id)
const base = `businesses/${localStorage.getItem('business')}`
const money = n => n.toLocaleString('es-MX', { style: 'currency', currency: 'MXN' })
const pad = n => String(n).padStart(2, '0')
const inputDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const parseDate = s => new Date(s + 'T00:00:00')
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
const add = (obj, key, n) => obj[key] = (obj[key] || 0) + n
const read = async path => (await get(ref(db, `${base}/${path}`))).val() || {}

// Extraordinary expenses only affect profit. Anything else that isn't variable is fixed.
const VARIABLE = ['insumos', 'impuestos', 'comisiones']
// How each category is projected. Not listed: monthly average (fixed) or % of sales (variable).
//   last: same as the latest payment   every: paid every N months   average: monthly average
const RULES = {
    renta: { method: 'last' },
    telefono: { method: 'last' },
    luz: { method: 'every', months: 2 },
    impuestos: { method: 'average' }
}
const isVariable = x => VARIABLE.includes(x.record.category)
const isExtra = x => x.record.category === 'extraordinario'
const isFixed = x => !isVariable(x) && !isExtra(x)

google.charts.load('current', { packages: ['corechart'] })

// Returns [{date, record}] from year/month/day/id, with or without leading zeros
async function load(node, from, to) {
    const out = []
    for (let year = from.getFullYear(); year <= to.getFullYear(); year++) {
        const months = await read(`${node}/${year}`)
        for (const [m, days] of Object.entries(months))
            for (const [d, records] of Object.entries(days || {})) {
                const date = new Date(year, Number(m) - 1, Number(d))
                if (date < from || date > to) continue
                for (const record of Object.values(records || {}))
                    if (record) out.push({ date, record })
            }
    }
    return out
}

const sum = (list, field) => list.reduce((t, x) => t + (Number(x.record[field]) || 0), 0)

function kpi(label, value, note = '', target = 'kpis') {
    const card = document.createElement('div')
    card.className = 'kpi'
    const big = document.createElement('b')
    big.textContent = value
    card.append(label, big, note)
    $(target).append(card)
}

// "+12% vs periodo anterior"
const change = (now, before) => before
    ? `${now >= before ? '+' : ''}${((now - before) / before * 100).toFixed(0)}% vs ultimos ${days} días`
    : 'sin datos anteriores'

function bars(id, rows) {
    const max = Math.max(...rows.map(r => r[1]), 1)
    $(id).textContent = rows.length ? '' : 'Sin datos'
    for (const [label, value] of rows) {
        const row = document.createElement('div')
        row.className = 'item'
        row.style.setProperty('--w', `${value / max * 100}%`)
        row.textContent = `${label}: ${money(value)}`
        $(id).append(row)
    }
}

const ranked = obj => Object.entries(obj).sort((a, b) => b[1] - a[1])

async function report() {
    const from = parseDate($('from-date').value), to = parseDate($('to-date').value)
    if (!(from <= to)) return alert('Revisa las fechas')
    window.days = Math.round((to - from) / 86400000) + 1
    const prevFrom = addDays(from, -days), prevTo = addDays(from, -1)
    const label = `Vs últimos ${days} días`
    $('search').disabled = true
    $('status').textContent = 'Cargando...'
    try {
        const [sales, prevSales, expenses, prevExpenses, cortes, products] = await Promise.all([
            load('sales', from, to), load('sales', prevFrom, prevTo),
            load('expenses', from, to), load('expenses', prevFrom, prevTo),
            load('Cortes', from, to), read('Products')
        ])

        const total = sum(sales, 'Total'), spent = sum(expenses, 'amount')
        const cash = sum(sales.filter(s => s.record.Method === 'cash'), 'Total')
        const income = total + sum(cortes, 'diff') // sales + corte surplus
        const profit = income - spent

        $('kpis').textContent = ''
        kpi('Ventas', money(total), change(total, sum(prevSales, 'Total')))
        kpi('Ventas + Superhábit', money(income), `Superhábit ${money(sum(cortes, 'diff'))}`)
        kpi('Gastos', money(spent), change(spent, sum(prevExpenses, 'amount')))
        kpi('Gastos fijos', money(sum(expenses.filter(isFixed), 'amount')))
        kpi('Gastos extraordinarios', money(sum(expenses.filter(isExtra), 'amount')))
        kpi('Gastos variables', money(sum(expenses.filter(isVariable), 'amount')),
            income > 0 ? `${(sum(expenses.filter(isVariable), 'amount') / income * 100).toFixed(1)}% de ventas + superhábit` : '')
        kpi('Ventas + Superhábit − gastos', money(profit),
            income > 0 ? `${(profit / income * 100).toFixed(0)}% de ventas + superhábit` : '')
        kpi('Tickets', sales.length, `Promedio ${money(sales.length ? total / sales.length : 0)}`)
        kpi('Venta diaria promedio', money(total / days), `${days} días`)
        kpi('Venta diaria promedio + Superhábit', money(income / days), `${days} días`)
        kpi('Efectivo', money(cash), `Tarjeta y otros ${money(total - cash)}`)
        kpi('Diferencia en cortes', money(sum(cortes, 'diff')), `${cortes.length} cortes`)

        const byProduct = {}, byCategory = {}, byHour = {}, byDay = {}, spentByDay = {}, byWeekday = {}, byFixed = {}, byVariable = {}, byExtra = {}
        for (const { date, record } of sales) {
            const amount = Number(record.Total) || 0
            add(byDay, inputDate(date), amount)
            add(byWeekday, date.getDay(), amount)
            if (record.Time) add(byHour, String(record.Time).split(':')[0].padStart(2, '0'), amount)
            for (const [name, [qty, price]] of Object.entries(record.Items || {})) {
                const product = name.split(' ')[0]
                const value = (Number(qty) || 0) * (Number(price) || 0)
                add(byProduct, product.replaceAll('_', ' '), value)
                add(byCategory, products[product]?.category || 'sin categoría', value)
            }
        }
        for (const { date, record } of expenses) {
            add(spentByDay, inputDate(date), Number(record.amount) || 0)
            const variable = isVariable({ record }), extra = isExtra({ record })
            const label = variable || extra
                ? (record.description || record.category).trim().toLowerCase()
                : record.category || 'otros'
            add(variable ? byVariable : extra ? byExtra : byFixed, label, Number(record.amount) || 0)
        }

        const count = {}, chartRows = []
        for (let d = from; d <= to; d = addDays(d, 1)) {
            add(count, d.getDay(), 1)
            chartRows.push([`${d.getDate()}/${d.getMonth() + 1}`, byDay[inputDate(d)] || 0, spentByDay[inputDate(d)] || 0])
        }

        bars('products', ranked(byProduct).slice(0, 10))
        bars('categories', ranked(byCategory))
        bars('hours', Object.entries(byHour).sort().map(([h, v]) => [`${h}:00`, v]))
        const names = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']
        bars('weekdays', [1, 2, 3, 4, 5, 6, 0].filter(i => count[i])
            .map(i => [names[i], (byWeekday[i] || 0) / count[i]]))
        bars('fixed', ranked(byFixed))
        bars('variable', ranked(byVariable).slice(0, 10))
        bars('extra', ranked(byExtra))

        google.charts.setOnLoadCallback(() => new google.visualization.LineChart($('chart')).draw(
            google.visualization.arrayToDataTable([['Día', 'Ventas', 'Gastos'], ...chartRows]),
            { colors: ['#1fa6ff', '#ed3b3b'], legend: { position: 'bottom' }, chartArea: { width: '82%', height: '65%' } }))
        $('status').textContent = ''
    } catch (err) {
        console.error(err)
        $('status').textContent = 'No se pudo generar el reporte: ' + err.message
    }
    $('search').disabled = false
}

let breakEvenPoint = null

// Shows which step the cost projection is waiting on
const costStep = text => { const note = $('cost-note'); if (note) note.textContent = `v4: ${text}` }
costStep('esperando el punto de equilibrio...')

// Month to date plus, for each remaining day, the average of that weekday (selected number of weeks)
let forecastRun = 0
async function forecast() {
    const run = ++forecastRun
    costStep('calculando la proyección de ventas...')
    const weeks = Number($('weeks').value)
    const t = new Date()
    const realToday = new Date(t.getFullYear(), t.getMonth(), t.getDate())
    // The "to" date is the cut-off: nothing after it is used
    const picked = parseDate($('to-date').value)
    const today = picked < realToday ? picked : realToday
    const isToday = today >= realToday
    const first = new Date(today.getFullYear(), today.getMonth(), 1)
    const last = new Date(today.getFullYear(), today.getMonth() + 1, 0)
    const since = addDays(today, -7 * weeks)
    // Always load the whole current month, even if the selected weeks start later
    const loadFrom = since < first ? since : first
    const [sales, cortes] = await Promise.all([load('sales', loadFrom, today), load('Cortes', loadFrom, today)])
    // Same month, one year earlier
    const prevFirst = new Date(first.getFullYear() - 1, first.getMonth(), 1)
    const prevLast = new Date(first.getFullYear() - 1, first.getMonth() + 1, 0)
    const [prevSales, prevCortes] = await Promise.all([load('sales', prevFirst, prevLast), load('Cortes', prevFirst, prevLast)])
    if (run !== forecastRun) return // the selection changed while loading
    const hasPrev = prevSales.length > 0
    const prevByDay = {}
    for (const x of prevSales) add(prevByDay, x.date.getDate(), Number(x.record.Total) || 0)
    for (const x of prevCortes) add(prevByDay, x.date.getDate(), Number(x.record.diff) || 0)

    const byDay = {}
    for (const x of sales) add(byDay, inputDate(x.date), Number(x.record.Total) || 0)
    for (const x of cortes) add(byDay, inputDate(x.date), Number(x.record.diff) || 0)

    // Closed days count as zero, but not the days before the first recorded sale
    const earliest = sales.reduce((min, x) => x.date < min ? x.date : min, today)
    const start = earliest > since ? earliest : since // averages use only the selected weeks
    const totals = {}, count = {}
    // an unfinished day (today) is left out of the averages
    const historyEnd = isToday ? addDays(today, -1) : today
    for (let d = start; d <= historyEnd; d = addDays(d, 1)) {
        add(totals, d.getDay(), byDay[inputDate(d)] || 0)
        add(count, d.getDay(), 1)
    }
    const average = d => count[d.getDay()] ? totals[d.getDay()] / count[d.getDay()] : 0

    let real = 0, projected = 0, prevTotal = 0, prevToDate = 0
    const rows = []
    for (let d = first; d <= last; d = addDays(d, 1)) {
        const actual = byDay[inputDate(d)] || 0
        if (d <= today) real += actual
        // if the cut-off is today, it isn't over yet: use whichever is higher
        projected += d > today ? average(d) : d < today || !isToday ? actual : Math.max(actual, average(d))
        const row = [d.getDate(), d <= today ? real : null, d >= addDays(today, -1) ? projected : null]
        prevTotal += prevByDay[d.getDate()] || 0
        if (d <= today) prevToDate = prevTotal
        if (hasPrev) row.push(prevTotal)
        if (breakEvenPoint) row.push(breakEvenPoint)
        rows.push(row)
    }

    $('forecast').textContent = ''
    $('forecast-note').textContent = `Ventas + superhábit, según el promedio de cada día de la semana en las últimas ${weeks} semanas.`
    const thisMonth = x => x.date >= first && x.date <= today
    kpi(`Acumulado al ${today.toLocaleDateString('es-MX')}`, money(real),
        `Ventas ${money(sum(sales.filter(thisMonth), 'Total'))} + extra ${money(sum(cortes.filter(thisMonth), 'diff'))} `,
        'forecast')
    kpi('Cierre estimado', money(projected), `Faltan por vender ${money(projected - real)} aprox.`, 'forecast')
    if (breakEvenPoint) {
        const gap = projected - breakEvenPoint
        kpi('Contra punto de equilibrio', `${gap >= 0 ? '+' : ''}${money(gap)}`,
            gap >= 0 ? 'Se alcanzaría' : 'No se alcanzaría', 'forecast')
    }

    if (hasPrev) {
        const year = prevFirst.getFullYear()
        kpi(`${year}: mismo periodo`, money(prevToDate),
            prevToDate > 0 ? `Este año ${real >= prevToDate ? '+' : ''}${((real / prevToDate - 1) * 100).toFixed(0)}%` : '', 'forecast')
        kpi(`${year}: cierre del mes`, money(prevTotal), '', 'forecast')
    } else $('forecast-note').textContent += ' No hay datos del mismo mes del año pasado.'

    const header = ['Día', 'Actual', 'Proyección']
    const colors = ['#cf1717', '#f5ac02']
    if (hasPrev) { header.push(String(prevFirst.getFullYear())); colors.push('#9c9c9c') }
    if (breakEvenPoint) { header.push('Punto de equilibrio'); colors.push('#86bdd1') }

    // Add an annotation column after each series, labeling only its last non-null value
    const seriesHeaders = header.slice(1)
    const originalRows = rows.map(row => row.slice())

    const lastIndexes = seriesHeaders.map((_, seriesIndex) => {
        // Skip Actual (series index 0), but retain its annotation column
        if (seriesIndex === 0) return -1

        for (let i = originalRows.length - 1; i >= 0; i--) {
            const value = originalRows[i][seriesIndex + 1]
            if (value !== null && value !== undefined) return i
        }
        return -1
    })

    const annotatedHeader = ['Día']
    seriesHeaders.forEach(seriesName => {
        annotatedHeader.push(seriesName, { type: 'string', role: 'annotation' })
    })

    const annotatedRows = originalRows.map((row, rowIndex) => {
        const annotatedRow = [row[0]]
        seriesHeaders.forEach((_, seriesIndex) => {
            const value = row[seriesIndex + 1]
            annotatedRow.push(value)
            annotatedRow.push(rowIndex === lastIndexes[seriesIndex] && value !== null && value !== undefined
                ? money(value)
                : null)
        })
        return annotatedRow
    })

    google.charts.setOnLoadCallback(() => new google.visualization.LineChart($('projection')).draw(
        google.visualization.arrayToDataTable([annotatedHeader, ...annotatedRows]), {
            colors, legend: { position: 'bottom' },
            chartArea: { left: 60, width: '80%', height: '70%' }, vAxis: { minValue: 0 },
            series: { 1: { lineDashStyle: [6, 4] } },
            annotations: {
                alwaysOutside: true,
                textStyle: {
                    fontSize: 11,
                    bold: true
                }
            }
        }))

    await projectCosts(run, first, today, projected, real)
        .catch(err => { console.error(err); $('cost-note').textContent = 'No se pudo proyectar los costos: ' + err.message })
}

// First month to include, according to the "Meses a considerar" selector
async function historyStart(month) {
    const choice = $('cost-months').value
    if (choice !== 'all') return new Date(month.getFullYear(), month.getMonth() - Number(choice), 1)
    const years = Object.keys(await read('expenses')).map(Number)
    return new Date(Math.min(...years, month.getFullYear()), 0, 1)
}

// Expected costs and profit for the month of the cut-off date
async function projectCosts(run, first, today, income, incomeSoFar) {
    if (!$('cost-table')) $('projection').insertAdjacentHTML('afterend', `
        <h3>Proyección de costos y utilidad</h3>
        <p id="cost-note"></p>
        <div class="kpis" id="cost-kpis"></div>
        <div style="overflow-x: auto;"><table id="cost-table" style="width:100%; font-size:13px; text-align:right; white-space:nowrap; border-spacing:8px 4px;"></table></div>`)

    // Full months before the month being projected: the selected number, or all with data
    costStep('cargando gastos anteriores...')
    const from = await historyStart(first)
    const [sales, cortes, expenses] = await Promise.all(
        [load('sales', from, addDays(first, -1)), load('Cortes', from, addDays(first, -1)), load('expenses', new Date(Math.min(from, new Date(first.getFullYear() - 1, first.getMonth(), 1))), today)])
    if (run !== forecastRun) return

    const monthKey = x => inputDate(x.date).slice(0, 7)
    const current = inputDate(first).slice(0, 7)
    const allPast = expenses.filter(x => monthKey(x) < current)
    const previous = allPast.filter(x => x.date >= from)
    // Only months that have both sales and regular expenses
    const used = [...new Set(previous.filter(x => !isExtra(x)).map(monthKey))]
        .filter(m => sales.some(x => monthKey(x) === m)).sort()
    $('cost-kpis').textContent = ''
    $('cost-table').textContent = ''
    if (!used.length) return $('cost-note').textContent = 'No hay meses anteriores con ventas y gastos para proyectar.'

    const inUsed = x => used.includes(monthKey(x))
    const pastIncome = sum(sales.filter(inUsed), 'Total') + sum(cortes.filter(inUsed), 'diff')
    const base = previous.filter(inUsed)
    const spent = expenses.filter(x => monthKey(x) === current)
    const categories = list => [...new Set(list.map(x => x.record.category || 'otros'))]
    const ofCategory = (list, c) => sum(list.filter(x => (x.record.category || 'otros') === c), 'amount')

    // Fixed: monthly average. Variable: share of projected sales. Never below what is already paid.
    // The closer to month end, the more what is already registered counts
    const daysInMonth = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
    const daysLeft = daysInMonth - today.getDate()
    const pendingWeight = Math.min(1, daysLeft / 7) // unpaid fixed costs fade out in the last week
    const remainingSales = Math.max(0, income - incomeSoFar)
    const build = (filter, pending) => categories([...base, ...spent, ...allPast.filter(x => RULES[x.record.category])].filter(filter)).map(c => {
        const paid = ofCategory(spent, c)
        const average = ofCategory(base, c) / used.length
        const fade = Math.max(0, average - paid) * pendingWeight
        const rule = RULES[c]
        // amounts per month in which this category was paid, oldest first
        const byMonth = {}
        for (const x of allPast) if (x.record.category === c) add(byMonth, monthKey(x), Number(x.record.amount) || 0)
        const paidMonths = Object.keys(byMonth).sort()
        const lastMonth = paidMonths[paidMonths.length - 1]
        let rest = pending(ofCategory(base, c), paid, fade)
        if (rule?.method === 'average') rest = fade
        if (rule?.method === 'last') rest = paid || !lastMonth ? 0 : byMonth[lastMonth]
        if (rule?.method === 'every') {
            const since = lastMonth
                ? (first.getFullYear() - Number(lastMonth.slice(0, 4))) * 12 + first.getMonth() + 1 - Number(lastMonth.slice(5)) : 0
            const recent = paidMonths.slice(-3)
            rest = paid || since < rule.months ? 0 : recent.reduce((t, m) => t + byMonth[m], 0) / recent.length
        }
        return { name: c, paid, total: paid + rest }
    })
    const fixed = build(isFixed, (past, paid, fade) => fade)
    // variable costs are only added for the sales still to come
    const variable = build(isVariable, past => pastIncome > 0 ? past / pastIncome * remainingSales : 0)
    const extraPaid = sum(spent.filter(isExtra), 'amount') // never projected
    const total = (list, key) => list.reduce((t, x) => t + x[key], 0)
    const fixedTotal = total(fixed, 'total'), variableTotal = total(variable, 'total')
    const costs = fixedTotal + variableTotal + extraPaid
    const profit = income - costs
    const paidTotal = total(fixed, 'paid') + total(variable, 'paid') + extraPaid

    const names = used.map(m => parseDate(m + '-01').toLocaleDateString('es-MX', { month: 'short', year: '2-digit' }))
    $('cost-note').textContent = `Basado en ${used.length} mes(es): ${names.join(', ')}. `
        + (daysLeft ? `Faltan ${daysLeft} día(s): se suma lo pendiente estimado a lo registrado.` : 'Último día del mes: solo se usa lo registrado.')
    kpi('Gasto fijo proyectado', money(fixedTotal), '', 'cost-kpis')
    kpi('Gasto variable proyectado', money(variableTotal),
        income > 0 ? `${(variableTotal / income * 100).toFixed(1)}% de la venta proyectada` : '', 'cost-kpis')
    kpi('Costo total proyectado', money(costs), `Registrado: ${money(paidTotal)}`, 'cost-kpis')
    kpi('Utilidad proyectada', money(profit),
        income > 0 ? `${(profit / income * 100).toFixed(0)}% de margen` : '', 'cost-kpis')

    // Past months (actual) next to the projected month
    const history = used.map((m, i) => {
        const inMonth = x => monthKey(x) === m
        const monthIncome = sum(sales.filter(inMonth), 'Total') + sum(cortes.filter(inMonth), 'diff')
        const spentThen = previous.filter(inMonth)
        const f = sum(spentThen.filter(isFixed), 'amount'), v = sum(spentThen.filter(isVariable), 'amount')
        const e = sum(spentThen.filter(isExtra), 'amount')
        return [names[i], f, v, e, monthIncome, monthIncome - f - v - e]
    })
    const month = first.toLocaleDateString('es-MX', { month: 'short', year: '2-digit' })
    history.push([`${month} (proy.)`, fixedTotal, variableTotal, extraPaid, income, profit])
    const slices = [...fixed, ...variable].map(x => [x.name, x.total])
    slices.push(['extraordinario', extraPaid], ['utilidad', Math.max(profit, 0)])

    google.charts.setOnLoadCallback(() => {
        new google.visualization.ComboChart($('cost-history')).draw(
            google.visualization.arrayToDataTable([['Mes', 'Fijos', 'Variables', 'Extraordinarios', 'Ventas', 'Utilidad'], ...history]), {
                seriesType: 'bars', isStacked: true, legend: { position: 'bottom', maxLines: 3 },
                series: { 3: { type: 'line', color: '#1fa6ff', pointSize: 5 }, 4: { type: 'line', color: '#2e9e5b', pointSize: 5 } },
                colors: ['#cf1717', '#f5ac02', '#9c9c9c', '#1fa6ff', '#2e9e5b'],
                chartArea: { left: 60, width: '80%', height: '65%' }
            })
        new google.visualization.PieChart($('cost-pie')).draw(
            google.visualization.arrayToDataTable([['Concepto', 'Monto'], ...slices]),
            { pieHole: 0.45, chartArea: { width: '95%', height: '85%' } })
    })

    const rows = [['Concepto', 'Registrado', 'Proyección'],
        ...fixed.map(x => [`${x.name} (fijo)`, money(x.paid), money(x.total)]),
        ...variable.map(x => [`${x.name} (variable)`, money(x.paid), money(x.total)]),
        ['extraordinario', money(extraPaid), money(extraPaid)],
        ['Costo total', money(paidTotal), money(costs)]]
    for (const cells of rows) {
        const tr = $('cost-table').insertRow()
        for (const text of cells) tr.insertCell().textContent = text
    }
}

// Uses the selected number of full months before the current one
let breakEvenRun = 0
async function breakEven() {
    const run = ++breakEvenRun
    const today = new Date()
    const first = await historyStart(today)
    const count = (today.getFullYear() - first.getFullYear()) * 12 + today.getMonth() - first.getMonth()
    const [sales, expenses, cortes] = await Promise.all(
        ['sales', 'expenses', 'Cortes'].map(node => load(node, first, today)))
    if (run !== breakEvenRun) return // the selection changed while loading
    breakEvenPoint = null
    $('break-even').textContent = ''
    const months = []
    for (let i = 0; i <= count; i++) {
        const start = new Date(first.getFullYear(), first.getMonth() + i, 1)
        const inMonth = x => x.date.getFullYear() === start.getFullYear() && x.date.getMonth() === start.getMonth()
        const spent = expenses.filter(inMonth)
        months.push({
            name: start.toLocaleDateString('es-MX', { month: 'short', year: 'numeric' }),
            current: i === count,
            records: spent.filter(x => !isExtra(x)).length,
            sales: sum(sales.filter(inMonth), 'Total'),
            income: sum(sales.filter(inMonth), 'Total') + sum(cortes.filter(inMonth), 'diff'),
            fixed: sum(spent.filter(isFixed), 'amount'),
            extra: sum(spent.filter(isExtra), 'amount'),
            variable: sum(spent.filter(isVariable), 'amount')
        })
    }

    const percent = m => m.income > 0 ? `${(m.variable / m.income * 100).toFixed(0)}%` : '-'
    const rows = [['Mes', 'Ventas', 'Ventas + Superhábit', 'Fijos', 'Variables', '% variable', 'Extraordinarios', 'Utilidad'],
        ...months.filter(m => m.sales || m.records || m.extra).map(m => [m.name + (m.current ? ' (en curso)' : ''),
            money(m.sales), money(m.income), money(m.fixed), money(m.variable), percent(m), money(m.extra), money(m.income - m.fixed - m.variable - m.extra)])]
    $('months').textContent = ''
    for (const cells of rows) {
        const tr = $('months').insertRow()
        for (const text of cells) tr.insertCell().textContent = text
    }

    // Only months with both sales and expenses; the current one only if there is nothing else
    const usable = months.filter(m => m.sales && m.records)
    const full = usable.filter(m => !m.current)
    const base = full.length ? full : usable
    if (!base.length) return $('be-note').textContent = 'Faltan ventas y gastos registrados para calcularlo.'

    const total = key => base.reduce((t, m) => t + m[key], 0)
    const fixed = total('fixed') / base.length
    const ratio = total('variable') / total('income')
    $('be-note').textContent = full.length
        ? `Basado en ${full.length} mes(es) completo(s).`
        : 'Preliminar: solo hay datos del mes en curso.'
    kpi('Gasto fijo mensual promedio', money(fixed), '', 'break-even')
    kpi('Costo variable promedio', `${(ratio * 100).toFixed(1)}%`, 'de ventas + superhábit', 'break-even')
    if (!fixed || !total('variable') || ratio >= 1) {
        $('be-note').textContent += ' Revisa que haya gastos fijos y variables, y que los variables sean menores que las ventas + superhábit.'
        return
    }
    const point = fixed / (1 - ratio)
    breakEvenPoint = point
    const now = months[count].income
    kpi('Punto de equilibrio mensual', money(point), `${money(point / 30.4)} por día`, 'break-even')
    kpi('Avance del mes en curso', `${(now / point * 100).toFixed(0)}%`,
        now >= point ? 'Punto de equilibrio alcanzado' : `Faltan ${money(point - now)}`, 'break-even')
}

breakEven()
    .catch(err => $('be-note').textContent = 'No se pudo calcular: ' + err.message)
    .then(updateForecast)

// Remember the chosen number of weeks on this device
$('weeks').value = localStorage.getItem('forecastWeeks') || '8'
$('weeks').addEventListener('change', () => {
    localStorage.setItem('forecastWeeks', $('weeks').value)
    updateForecast()
})

$('search').addEventListener('click', updateForecast)

$('cost-months').value = localStorage.getItem('costMonths') || '6'
$('cost-months').addEventListener('change', () => {
    localStorage.setItem('costMonths', $('cost-months').value)
    // break-even first, because the sales chart draws its line
    breakEven()
        .catch(err => $('be-note').textContent = 'No se pudo calcular: ' + err.message)
        .then(updateForecast)
})

function updateForecast() {
    forecast().catch(err => $('forecast-note').textContent = 'No se pudo proyectar: ' + err.message)
}

const now = new Date()
$('from-date').value = inputDate(new Date(now.getFullYear(), now.getMonth(), 1))
$('to-date').value = inputDate(now)
$('search').addEventListener('click', report)
report()
