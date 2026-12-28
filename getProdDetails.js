import {set, get, update, remove, ref, child, getDatabase} from "https://www.gstatic.com/firebasejs/10.12.3/firebase-database.js"; 
let business = localStorage.getItem('business')
let ProductSelect = document.getElementById('product-select')
let ProductSave = document.getElementById('save-button')
let prodDetail = {}
let skuList =  document.getElementById('sku-list')
let skuDrafts = [] // what is typed in each row, including rows currently hidden

get(child(ref(db),`/businesses/${business}/Products`)).then((Products) => {
    Products.forEach(
        function(product){
           ProductSelect.innerHTML += `
            <option value="${product.key}">${String(product.key).replaceAll("_"," ")}</option>
           `
        })
})

ProductSelect.addEventListener('change',()=>{
    getDetails(ProductSelect.value)
})

// Draws `count` rows, keeping whatever was already typed
function renderSkus(count){
    // Remember the rows on screen before clearing them
    for (let i = 0; document.getElementById(`item-size-${i}`); i++) {
        skuDrafts[i] = {
            sizeLabel: document.getElementById(`item-size-${i}`).value,
            price: document.getElementById(`item-price-${i}`).value
        }
    }

    skuList.innerHTML = ''
    for (let i = 0; i < count; i++) {
        skuList.insertAdjacentHTML('beforeend', `
        <div style="display: flex; flex-direction: row; gap: 0px;">
            <input type="text" id="item-size-${i}" style="width: 50px" placeholder="Tamaño">
            <input type="text" id="item-price-${i}" style="width: 125px" placeholder="Precio">
        </div>
        `)
        // Set values here so quotes (like 12") don't break the HTML
        document.getElementById(`item-size-${i}`).value = skuDrafts[i]?.sizeLabel ?? ''
        document.getElementById(`item-price-${i}`).value = skuDrafts[i]?.price ?? ''
    }
}

function getDetails(selected){
    get(child(ref(db),`/businesses/${business}/Products/${selected}`)).then((snapshot) => {
        const product = snapshot.val()
        if (!product) return

        document.getElementById('prod-cat').value = product.category ?? ''
        document.getElementById('prod-img').value = product.image ?? ''
        const sizes = Object.values(product.Sizes ?? {})
        document.getElementById('prod-skus').value = sizes.length

        // New product: drop the previous product's rows and drafts
        skuList.innerHTML = ''
        skuDrafts = sizes.map(size => ({ sizeLabel: size.sizeLabel, price: size.price }))
        renderSkus(sizes.length)
    })
}

const updateSkuRows = () => renderSkus(Number(document.getElementById('prod-skus').value))
document.getElementById('prod-skus').addEventListener('change', updateSkuRows)
document.getElementById('inc-skus').addEventListener('click', updateSkuRows)
document.getElementById('dec-skus').addEventListener('click', updateSkuRows)

ProductSave.addEventListener('click',()=>{
    updateItem()
})

document.getElementById('delete-product').addEventListener('click',()=>{
    deleteItem()
})


function deleteItem(){
    let item = document.getElementById('product-select')
    if(item.value==""){return}
    
    if(confirm('¿Seguro que deseas eliminar '+ item.value + '?')){
        remove(child(ref(db),`businesses/${business}/Products/${item.value}`))
        setTimeout(()=>{
            location.href = 'ProductDetails.html'
        },'1000')
    }
}

function updateItem(){
    const itemName = String(ProductSelect.value).trim().replaceAll(' ','_')
    if (!itemName) return

    const count = Number(document.getElementById('prod-skus').value)
    const sizes = []
    for (let i = 0; i < count; i++) {
        sizes.push({
            sizeLabel: document.getElementById('item-size-'+i).value,
            price: document.getElementById('item-price-'+i).value
        })
    }

    // One write replaces the old sizes, so no remove() or timers are needed
    update(ref(db,`businesses/${business}/Products/${itemName}`), {
        Sizes: sizes,
        image: document.getElementById('prod-img').value,
        category: String(document.getElementById('prod-cat').value).trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,"")
    }).then(()=>{
        location.href = confirm("Product modificado, Deseas regresar a Menu?") ? 'menu.html' : 'ProductDetails.html'
    }).catch(err => alert('No se pudo guardar: ' + err.message))
}

window.getDetails = getDetails
