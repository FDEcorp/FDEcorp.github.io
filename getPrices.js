import {update, ref, onValue} from "https://www.gstatic.com/firebasejs/10.12.3/firebase-database.js";

const $ = id => document.getElementById(id)
const base = `businesses/${localStorage.getItem('business')}/Products`
const list = $('items-window'), filterSelect = $('cat-filter'), search = $('prod-search')

let products = []   // [key, data], kept up to date by onValue
const chosen = {}   // product -> size selected in its dropdown
let pending = false // data changed while a price was being edited

// lowercase, without accents, underscores as spaces
const clean = text => String(text ?? '').toLowerCase().replaceAll('_', ' ')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()

const make = (tag, props) => Object.assign(document.createElement(tag), props)

function makeRow([key, product]) {
    const row = make('div', { className: 'cost-row' })
    const sizes = product.Sizes ?? {}
    const ids = Object.keys(sizes).filter(id => sizes[id])
    const name = make('div', { className: 'name', textContent: key.replaceAll('_', ' ') })
    const select = make('select', { ariaLabel: 'Tamaño' })
    select.append(...ids.map(id => new Option(sizes[id].sizeLabel || 'Único', id)))
    const price = make('input', { type: 'text', inputMode: 'decimal', ariaLabel: 'Precio', disabled: !ids.length })

    const showPrice = () => price.value = `$ ${sizes[select.value]?.price ?? 0}`
    if (ids.includes(chosen[key])) select.value = chosen[key]
    showPrice()

    select.addEventListener('change', () => {
        chosen[key] = select.value
        showPrice()
    })
    price.addEventListener('change', () => {
        const id = select.value
        const text = price.value.replace(/[^0-9.]/g, '')
        const value = Number(text)
        if (!text || !Number.isFinite(value)) return showPrice() // empty or invalid: keep the old price
        sizes[id].price = value // so switching sizes shows the new price right away
        update(ref(db, `${base}/${key}/Sizes/${id}`), { price: value })
            .catch(err => alert('No se pudo guardar: ' + err.message))
    })

    row.append(name, select, price)
    return row
}

function render() {
    pending = false
    const category = filterSelect.value, term = clean(search.value)
    list.replaceChildren(...products
        .filter(([key, p]) => (category === 'all' || clean(p.category) === category)
            && (!term || clean(key).includes(term)))
        .sort((a, b) => clean(a[1].category).localeCompare(clean(b[1].category)) || a[0].localeCompare(b[0]))
        .map(makeRow))
}

function renderCategories() {
    const selected = filterSelect.value
    const categories = [...new Set(products.map(([, p]) => clean(p.category)))].sort()
    filterSelect.replaceChildren(new Option('Categoria', 'all'), ...categories.map(c => new Option(c, c)))
    filterSelect.value = categories.includes(selected) ? selected : 'all'
}

onValue(ref(db, base), snapshot => {
    products = []
    snapshot.forEach(child => { products.push([child.key, child.val()]) })
    renderCategories()
    // don't rebuild the rows under the user's cursor
    if (list.contains(document.activeElement)) pending = true
    else render()
})

list.addEventListener('focusout', e => {
    if (pending && !list.contains(e.relatedTarget)) render()
})
filterSelect.addEventListener('change', () => { search.value = ''; render() })
search.addEventListener('input', () => { filterSelect.value = 'all'; render() })
$('filter-reset').addEventListener('click', () => { filterSelect.value = 'all'; render() })
$('search-reset').addEventListener('click', () => { search.value = ''; render() })
