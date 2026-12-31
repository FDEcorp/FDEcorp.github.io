import {update, ref, onValue} from "https://www.gstatic.com/firebasejs/10.12.3/firebase-database.js";

const $ = id => document.getElementById(id)
const base = `businesses/${localStorage.getItem('business')}/Items`
const list = $('items-window'), filterSelect = $('cat-filter'), search = $('prod-search')

let items = []      // [key, data], kept up to date by onValue
let summary = false // "Resumen": only items with something to order
let pending = false // data changed while a field was being edited

// lowercase, without accents, underscores as spaces
const clean = text => String(text ?? '').toLowerCase().replaceAll('_', ' ')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()

function cell(tag, props) {
    return Object.assign(document.createElement(tag), props)
}

function makeRow([key, item]) {
    const row = cell('div', { className: 'cost-row' })
    row.dataset.key = key
    const name = cell('div', { className: 'name', textContent: key.replaceAll('_', ' ') })
    const pack = cell('input', { type: 'number', inputMode: 'decimal', value: item.packQty ?? '' })
    pack.dataset.field = 'packQty'
    const price = cell('input', { type: 'text', inputMode: 'decimal', value: `$ ${item.packPrice ?? 0}` })
    price.dataset.field = 'packPrice'
    row.append(name, pack, price)
    return row
}

function render() {
    pending = false
    const category = filterSelect.value, term = clean(search.value)
    const order = [...new Set(items.map(([, i]) => clean(i.category)))].reverse()
    const rows = items
        .filter(([key, i]) =>
            (category === 'all' || clean(i.category) === category) &&
            (!term || clean(key).includes(term) || clean(i.vendor).includes(term)) &&
            (!summary || i.orderQty > 0))
        .sort((a, b) => order.indexOf(clean(a[1].category)) - order.indexOf(clean(b[1].category)))
        .map(makeRow)
    list.replaceChildren(...rows) // one screen update instead of one per item
}

function renderCategories() {
    const selected = filterSelect.value
    const categories = [...new Set(items.map(([, i]) => clean(i.category)))].sort()
    filterSelect.replaceChildren(new Option('Categoria', 'all'), ...categories.map(c => new Option(c, c)))
    filterSelect.value = categories.includes(selected) ? selected : 'all'
}

// One listener: loads the data and refreshes it when it changes
onValue(ref(db, base), snapshot => {
    items = []
    snapshot.forEach(child => { items.push([child.key, child.val()]) })
    renderCategories()
    // don't rebuild the rows under the user's cursor
    if (list.contains(document.activeElement)) pending = true
    else render()
})

list.addEventListener('focusout', e => {
    if (pending && !list.contains(e.relatedTarget)) render()
})

list.addEventListener('change', e => {
    const field = e.target.dataset.field
    if (!field) return
    const key = e.target.closest('.cost-row').dataset.key
    update(ref(db, `${base}/${key}`), {
        [field]: Number(e.target.value.replace(/[^0-9.]/g, '')),
        lastUpdate: String(new Date()).substring(0, 11) + String(new Date()).substring(16, 21)
    }).catch(err => alert('No se pudo guardar: ' + err.message))
})

list.addEventListener('click', e => {
    if (!e.target.classList.contains('name')) return
    const key = e.target.closest('.cost-row').dataset.key
    location.href = `ItemDetails.html?prod=${encodeURIComponent(key)}`
})

filterSelect.addEventListener('change', () => { search.value = ''; render() })
search.addEventListener('input', () => { filterSelect.value = 'all'; render() })
$('filter-reset').addEventListener('click', () => { filterSelect.value = 'all'; render() })
$('search-reset').addEventListener('click', () => { search.value = ''; render() })
$('resumen-button').addEventListener('click', () => {
    summary = !summary
    $('resumen-button').classList.toggle('gray-bg', summary)
    render()
})
