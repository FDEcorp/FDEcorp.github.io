import {get, update, remove, ref} from "https://www.gstatic.com/firebasejs/10.12.3/firebase-database.js";

if (localStorage.getItem('admin') !== 'true') location.href = 'menu.html'

const $ = id => document.getElementById(id)
const base = `businesses/${localStorage.getItem('business')}`
const money = n => Number(n || 0).toLocaleString('es-MX', { style: 'currency', currency: 'MXN' })
const pad = n => String(n).padStart(2, '0')
const inputDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const read = async path => (await get(ref(db, path))).val() || {}
const add = (obj, key, n) => obj[key] = (obj[key] || 0) + n

const chartsReady = new Promise(resolve => {
    google.charts.load('current', { packages: ['corechart'] })
    google.charts.setOnLoadCallback(resolve)
})
const products = read(`${base}/Products`) // loaded once, for categories

let sales = []      // [id, sale] of the selected day
let filter = ''     // '', 'cash' or 'card'
let selected = null // id of the sale in the details window
let paths = {}      // database paths of the selected day
let loadRun = 0

// element(tag, text or children..., props)
function el(tag, content = [], props = {}) {
    const node = Object.assign(document.createElement(tag), props)
    node.append(...[content].flat())
    return node
}

async function load() {
    const run = ++loadRun
    const [year, month, day] = $('from-date').value.split('-')
    if (!day) return
    const dayPath = `${year}/${Number(month)}/${day}`
    const [data, cortes, catalog] = await Promise.all(
        [read(`${base}/sales/${dayPath}`), read(`${base}/Cortes/${dayPath}`), products])
    if (run !== loadRun) return // the date changed while loading

    paths = { sales: `${base}/sales/${dayPath}`, cortes: `${base}/Cortes/${dayPath}`, label: `${day}/${month}/${year}` }
    sales = Object.entries(data)
    $('sale-details').style.visibility = 'hidden'
    renderSummary(catalog)
    renderSales()
    renderCortes(Object.entries(cortes))
}

function renderSummary(catalog) {
    let total = 0, cash = 0
    const hours = {}, catQty = {}, catMoney = {}, itemQty = {}, itemMoney = {}
    for (const [, sale] of sales) {
        const amount = Number(sale.Total) || 0
        total += amount
        if (sale.Method === 'cash') cash += amount
        add(hours, Number(String(sale.Time).split(':')[0]), amount)
        for (const [name, [qty, price]] of Object.entries(sale.Items || {})) {
            const category = catalog[name.split(' ')[0]]?.category || 'sin categoría'
            const item = name.replaceAll('_', ' ')
            add(catQty, category, Number(qty))
            add(catMoney, category, qty * price)
            add(itemQty, item, Number(qty))
            add(itemMoney, item, qty * price)
        }
    }
    $('sales-total').textContent = money(total)
    $('sales-total-cash').textContent = money(cash)
    $('sales-total-card').textContent = money(total - cash)

    const units = Object.values(catQty).reduce((a, b) => a + b, 0)
    const lines = (id, qty, amounts) => $(id).replaceChildren(...Object.keys(qty).sort().map(key =>
        el('li', [el('span', key), el('span', `x${qty[key]} (${(qty[key] * 100 / units).toFixed(1)}%) - ${money(amounts[key])}`)],
            { className: 'line' })))
    lines('cat-list', catQty, catMoney)
    lines('prod-list', itemQty, itemMoney)
    drawCharts(hours, catQty, catMoney)
}

async function drawCharts(hours, catQty, catMoney) {
    await chartsReady
    const draw = (type, id, rows, options) => {
        if (rows.length < 2) return $(id).replaceChildren('Sin ventas')
        new google.visualization[type]($(id)).draw(google.visualization.arrayToDataTable(rows), options)
    }
    draw('ColumnChart', 'chart_div', [['Hora', 'Ventas', { role: 'annotation' }],
        ...Object.keys(hours).sort((a, b) => a - b).map(h => [`${h}:00`, hours[h], String(Math.round(hours[h]))])],
        { colors: ['#e24848'], legend: 'none', chartArea: { left: 50, width: '85%', height: '75%' } })
    const donut = { pieHole: 0.4, colors: ['#e24848', '#e06161', '#e97272', '#e88c8c', '#f09e9e', '#f1b7b7'],
        legend: { position: 'labeled' }, chartArea: { width: '90%', height: '70%' } }
    draw('PieChart', 'donutchart', [['Categoría', 'Cantidad'], ...Object.entries(catQty)], { ...donut, title: 'Unidades' })
    draw('PieChart', 'donutchart2', [['Categoría', 'Ventas'], ...Object.entries(catMoney)], { ...donut, title: 'Importe' })
}

function renderSales() {
    const shown = sales.filter(([, s]) => !filter || (filter === 'cash') === (s.Method === 'cash'))
    $('sales-list').replaceChildren(...shown.map(([id, s]) => el('li', [
        el('div', paths.label), el('div', String(s.Time)), el('div', s.Method), el('div', money(s.Total)),
        el('div', 'info', { onclick: () => showSale(id, s) })], { className: 'sale-record' })))
    if (!shown.length) $('sales-list').textContent = 'Sin transacciones'
    for (const button of document.querySelectorAll('[data-filter]'))
        button.className = button.dataset.filter === filter && filter ? 'primary' : 'secondary'
}

function showSale(id, sale) {
    selected = [id, sale]
    $('saleDetails-info').replaceChildren(...[`Sale ID: ${id}`, `Hora: ${sale.Time}`, sale.Seller || '',
        `Monto: ${money(sale.Total)}`, `Metodo: ${sale.Method}`].map(text => el('div', text)))
    $('saleDetails-list').replaceChildren(...Object.entries(sale.Items || {}).map(
        ([name, [qty, price]]) => el('li', `${name.replaceAll('_', ' ')} x ${qty} @ ${money(price)}`)))
    $('sale-details').style.visibility = 'visible'
}

// Runs a database change, then reloads the day
const save = change => change.then(load).catch(err => alert('No se pudo guardar: ' + err.message))

function renderCortes(cortes) {
    $('cortes-list').replaceChildren(...cortes.map(([id, c]) => {
        const diff = Number(c.diff) || 0
        const field = (label, value) => el('div', [`${label}: $ `, el('span', String(value ?? 0))])
        const values = [field('Total', c.total), field('Card', c.card), field('Cash', c.cash), field('Diff', diff)]
        values[3].style.color = diff > 0 ? 'green' : diff < 0 ? 'red' : 'gray'
        const edit = el('button', 'Editar', { className: 'primary' })
        edit.onclick = () => {
            if (edit.textContent === 'Editar') {
                for (const row of values.slice(1)) {
                    const span = row.querySelector('span')
                    span.replaceWith(el('input', [], { type: 'number', value: span.textContent }))
                }
                edit.textContent = 'Guardar'
                return
            }
            if (!confirm('¿Guardar los cambios? Verifica que los datos sean correctos.')) return load()
            const [card, cash, newDiff] = values.slice(1).map(row => Number(row.querySelector('input').value))
            save(update(ref(db, `${paths.cortes}/${id}`),
                { card, cash, total: cash + card, diff: newDiff, cashReal: cash + newDiff }))
        }
        const del = el('button', 'Borrar', { onclick: () => {
            if (confirm('¿Borrar este corte? No se podrá recuperar.')) save(remove(ref(db, `${paths.cortes}/${id}`)))
        } })
        return el('li', [el('div', [el('b', paths.label), el('div', c.TimeStamp || ''), del, edit]), el('div', values)],
            { className: 'corte-record' })
    }))
}

function shiftDay(n) {
    const d = new Date($('from-date').value + 'T00:00:00')
    d.setDate(d.getDate() + n)
    $('from-date').value = inputDate(d)
    load()
}

$('search').addEventListener('click', load)
$('previous').addEventListener('click', () => shiftDay(-1))
$('next').addEventListener('click', () => shiftDay(1))
for (const button of document.querySelectorAll('[data-filter]'))
    button.addEventListener('click', () => { filter = button.dataset.filter; renderSales() })
$('closeDetails').addEventListener('click', () => $('sale-details').style.visibility = 'hidden')
$('toggleMethod').addEventListener('click', () => {
    const [id, sale] = selected
    save(update(ref(db, `${paths.sales}/${id}`), { Method: sale.Method === 'cash' ? 'card' : 'cash' }))
})
$('deleteSale').addEventListener('click', () => {
    const [id] = selected
    if (confirm(`¿Borrar la venta ${id}? No se podrá recuperar.`)) save(remove(ref(db, `${paths.sales}/${id}`)))
})

$('from-date').value = inputDate(new Date())
load()
