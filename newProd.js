
import {set, get, update, remove, ref, child} from "https://www.gstatic.com/firebasejs/10.12.3/firebase-database.js";

let item = document.getElementById('new-item-name')
let itemCat = document.getElementById('new-item-cat')
let itemImg = document.getElementById('new-item-img')

let numberOfOptions = document.getElementById('new-item-skus')
let submitButton = document.getElementById('add-item-button')
let form = document.getElementById('new-product-form')

// Keep what was typed in the size and price fields when the rows are redrawn
const drafts = {}

document.addEventListener('input', e => {
    if (/^item-(size|price)-\d+$/.test(e.target.id)) drafts[e.target.id] = e.target.value
})

new MutationObserver(() => {
    for (const [id, value] of Object.entries(drafts)) {
        const field = document.getElementById(id)
        if (field && field.value !== value) field.value = value
    }
}).observe(document.body, { childList: true, subtree: true })

function uploadItem(event) {
    event.preventDefault()

    const itemName = String(item.value).trim().replaceAll(' ','_')
    if (!itemName) return

    const business = localStorage.getItem('business')

    const sizes = []
    for (let i = 0; i < Number(numberOfOptions.value); i++) {
        sizes.push({
            sizeLabel: document.getElementById('item-size-'+i).value,
            // keep the decimal point, so 12.50 doesn't become 1250
            price: Number(document.getElementById('item-price-'+i).value.replace(/[^\d.]/g,''))
        })
    }

    submitButton.disabled = true // avoids double saves

    update(ref(db,`businesses/${business}/Products/${itemName}`), {
        Sizes: sizes,
        image: itemImg.value,
        category: String(itemCat.value).trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,"")
    }).then(()=>{
        location.href = confirm("Registrado! Deseas agregar otro producto?") ? 'newProduct.html' : 'pos.html'
    }).catch(err => {
        submitButton.disabled = false
        alert('No se pudo guardar: ' + err.message)
    })
}

// Submit with Enter or by clicking the button
form.addEventListener('submit', uploadItem)
