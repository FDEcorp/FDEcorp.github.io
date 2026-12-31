import {set, get, update, remove, ref} from "https://www.gstatic.com/firebasejs/10.12.3/firebase-database.js";

const $ = id => document.getElementById(id)
const business = localStorage.getItem('business')
const base = `businesses/${business}/expenses`
const money = n => n.toLocaleString('es-MX', { style: 'currency', currency: 'MXN' })
const pad = (n, size = 2) => String(n).padStart(size, '0')

const isAdmin = () => localStorage.getItem('admin') === 'true'

let editingId = null
let loadCount = 0

// Local date as YYYY-MM-DD (toISOString would use UTC)
function today() {
    const d = new Date()
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

// 20261228143005123 -> .../2026/12/28/20261228143005123
const pathFor = id => `${base}/${id.slice(0,4)}/${id.slice(4,6)}/${id.slice(6,8)}/${id}`

function newId(date) {
    const t = new Date()
    return date.replaceAll('-', '') + pad(t.getHours()) + pad(t.getMinutes())
        + pad(t.getSeconds()) + pad(t.getMilliseconds(), 3)
}

function resetForm() {
    editingId = null
    $('expense-form').reset()
    $('exp-date').value = today()
    $('exp-save').textContent = 'Registrar'
    $('exp-cancel').hidden = true
}

function startEdit(id, expense) {
    if (!isAdmin()) return
    editingId = id
    $('exp-date').value = `${id.slice(0,4)}-${id.slice(4,6)}-${id.slice(6,8)}`
    $('exp-amount').value = expense.amount
    $('exp-category').value = expense.category
    $('exp-method').value = expense.paymentMethod
    $('exp-description').value = expense.description
    $('exp-save').textContent = 'Guardar cambios'
    $('exp-cancel').hidden = false
    window.scrollTo({ top: 0, behavior: 'smooth' })
}

async function saveExpense(event) {
    event.preventDefault()
    if (editingId && !isAdmin()) return
    const date = $('exp-date').value
    const data = {
        amount: Number($('exp-amount').value),
        category: $('exp-category').value,
        paymentMethod: $('exp-method').value,
        description: $('exp-description').value.trim(),
        user: localStorage.getItem('USER') || ''
    }
    // Same id when editing; if the date changed, only the date part changes
    const id = editingId ? date.replaceAll('-', '') + editingId.slice(8) : newId(date)
    // One atomic write: save the new entry and remove the old one if it moved
    const changes = { [pathFor(id)]: data }
    if (editingId && editingId !== id) changes[pathFor(editingId)] = null

    $('exp-save').disabled = true
    $('exp-status').textContent = ''
    const wasEditing = Boolean(editingId)
    try {
        await update(ref(db), changes)
        resetForm()
        // after a new expense, keep the date for the next one
        if (!wasEditing) $('exp-date').value = date
        $('exp-status').textContent = wasEditing ? 'Cambios guardados' : `Gasto registrado: ${money(data.amount)}`
        $('exp-month').value = date.slice(0, 7)
        await loadMonth()
    } catch (err) {
        alert('No se pudo guardar: ' + err.message)
    }
    $('exp-save').disabled = false
}

async function deleteExpense(id) {
    if (!isAdmin()) return
    if (!confirm('¿Seguro que deseas eliminar este gasto?')) return
    try {
        await remove(ref(db, pathFor(id)))
        if (editingId === id) resetForm()
        await loadMonth()
    } catch (err) {
        alert('No se pudo eliminar: ' + err.message)
    }
}

function makeButton(label, action, style) {
    const button = document.createElement('button')
    button.textContent = label
    if (style) button.className = style
    button.addEventListener('click', action)
    return button
}

async function loadMonth() {
    if (!isAdmin()) return
    const current = ++loadCount
    const month = $('exp-month').value
    $('exp-list').textContent = 'Cargando...'
    $('exp-summary').textContent = ''
    $('exp-total').textContent = money(0)
    if (!month) return

    let days
    try {
        days = (await get(ref(db, `${base}/${month.replace('-', '/')}`))).val() || {}
    } catch (err) {
        $('exp-list').textContent = 'No se pudieron cargar los gastos'
        return
    }
    if (current !== loadCount) return // the month changed while loading

    // Newest first
    const entries = Object.values(days).flatMap(day => Object.entries(day))
        .sort((a, b) => b[0].localeCompare(a[0]))
    const totals = {}
    let total = 0
    $('exp-list').textContent = entries.length ? '' : 'Sin gastos este mes'

    for (const [id, expense] of entries) {
        const amount = Number(expense.amount) || 0
        total += amount
        totals[expense.category] = (totals[expense.category] || 0) + amount

        const row = document.createElement('div')
        row.className = 'exp-row'
        const text = document.createElement('span')
        text.textContent = `${id.slice(6,8)}/${id.slice(4,6)} | ${expense.category} | ${money(amount)} | ${expense.description} `
        row.append(text)
        if (isAdmin()) {
            row.append(
                makeButton('Editar', () => startEdit(id, expense), 'primary'),
                makeButton('X', () => deleteExpense(id)))
        }
        $('exp-list').append(row)
    }

    $('exp-total').textContent = money(total)
    $('exp-summary').textContent = Object.entries(totals)
        .map(([category, sum]) => `${category}: ${money(sum)}`).join(' | ')
}

$('expense-form').addEventListener('submit', saveExpense)
$('exp-cancel').addEventListener('click', resetForm)
$('exp-month').addEventListener('change', loadMonth)

resetForm()
$('exp-history').hidden = !isAdmin() // the list is for admins only
$('exp-month').value = today().slice(0, 7)
loadMonth()
