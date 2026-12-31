// Expense entry pane on the point of sale. db is the global one from dbconfig.js.
import {update, ref} from "https://www.gstatic.com/firebasejs/10.12.3/firebase-database.js";

const $ = id => document.getElementById(id)
const pad = (n, size = 2) => String(n).padStart(size, '0')
const money = n => n.toLocaleString('es-MX', { style: 'currency', currency: 'MXN' })

// Local date as YYYY-MM-DD (toISOString would use UTC)
function today() {
    const d = new Date()
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function openPane() {
    $('expense-form').reset()
    $('exp-date').value = today()
    $('exp-status').textContent = ''
    $('expense-pane').style.visibility = 'visible'
}

async function saveExpense(event) {
    event.preventDefault()
    const date = $('exp-date').value
    const data = {
        amount: Number($('exp-amount').value),
        category: $('exp-category').value,
        paymentMethod: $('exp-method').value,
        description: $('exp-description').value.trim(),
        user: localStorage.getItem('USER') || ''
    }
    // Same id and path format as the expenses page
    const t = new Date()
    const id = date.replaceAll('-', '') + pad(t.getHours()) + pad(t.getMinutes())
        + pad(t.getSeconds()) + pad(t.getMilliseconds(), 3)
    const [y, m, d] = date.split('-')
    const path = `businesses/${localStorage.getItem('business')}/expenses/${y}/${m}/${d}/${id}`

    $('exp-save').disabled = true
    $('exp-status').textContent = 'Guardando...'
    try {
        await update(ref(db, path), data)
        $('expense-form').reset()
        $('exp-date').value = date // keep the date for the next one
        $('exp-status').textContent = `Gasto registrado: ${money(data.amount)}`
    } catch (err) {
        $('exp-status').textContent = 'No se pudo guardar: ' + err.message
    }
    $('exp-save').disabled = false
}

$('open-expense').addEventListener('click', openPane)
$('close-expense').addEventListener('click', () => $('expense-pane').style.visibility = 'hidden')
$('expense-form').addEventListener('submit', saveExpense)
