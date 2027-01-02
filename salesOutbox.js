// Keeps every sale in localStorage until Firebase confirms it. db is the global one from dbconfig.js.
import {get, update, ref, increment, onValue} from "https://www.gstatic.com/firebasejs/10.12.3/firebase-database.js";

const PREFIX = 'pendingSale:'
const inFlight = new Set() // sent in this page session; Firebase resends these itself on reconnect
let connected = false

const pendingKeys = () => Object.keys(localStorage).filter(k => k.startsWith(PREFIX))

const banner = document.createElement('div')
banner.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:2000;padding:10px;text-align:center;'
    + 'font-weight:bold;background:#ed3b3b;color:#fff;display:none'
document.body.append(banner)

function showStatus() {
    const n = pendingKeys().length
    const text = [!connected && 'SIN CONEXIÓN', n && `${n} venta(s) sin guardar en el servidor`].filter(Boolean).join(' · ')
    banner.textContent = text
    banner.style.display = text ? 'block' : 'none'
}

function send(key, sale) {
    inFlight.add(key)
    // one atomic write: either everything is saved or nothing is
    const changes = { [sale.salePath]: sale.data, ...sale.extra }
    for (const [path, amount] of Object.entries(sale.increments)) changes[path] = increment(amount)
    update(ref(db), changes) // resolves only when the server confirms
        .then(() => localStorage.removeItem(key))
        .catch(err => console.error('Sale not saved, kept for retry:', err))
        .finally(() => { inFlight.delete(key); showStatus() })
    showStatus()
}

// salePath: where the sale goes. data: the whole sale.
// extra: other writes (history records). increments: stock changes, e.g. { '.../Items/Leche/stock': -1 }
function saveSale(salePath, data, { extra = {}, increments = {} } = {}) {
    const key = PREFIX + salePath
    const sale = { salePath, data, extra, increments }
    localStorage.setItem(key, JSON.stringify(sale)) // saved on the device first
    send(key, sale)
}

// Sales left over from before a reload: discard if already on the server, otherwise send again
async function flush() {
    for (const key of pendingKeys()) {
        if (inFlight.has(key)) continue
        try {
            const sale = JSON.parse(localStorage.getItem(key))
            if (!sale) continue
            if ((await get(ref(db, sale.salePath))).exists()) localStorage.removeItem(key)
            else if (!inFlight.has(key)) send(key, sale)
        } catch (err) {
            console.error('Could not check pending sale:', err)
        }
    }
    showStatus()
}

// one flush at a time, also across open tabs
const safeFlush = () => navigator.locks ? navigator.locks.request('salesOutbox', flush) : flush()

onValue(ref(db, '.info/connected'), snapshot => {
    connected = snapshot.val() === true
    if (connected) safeFlush()
    setTimeout(showStatus, connected ? 0 : 3000) // avoid a flash while the page connects
})
setInterval(() => { if (connected && pendingKeys().length) safeFlush() }, 60000)

window.saveSale = saveSale
window.canMakeCorte = () => connected && !pendingKeys().length
