// Drag-to-reorder for the menu. Saved in Firebase (users/$user/orderpreference),
// with a localStorage copy so the menu loads instantly.
import { ref, get, set } from "https://www.gstatic.com/firebasejs/10.12.3/firebase-database.js";
// db is the global one that dbconfig.js provides, as in your other scripts

(() => {
    const grid = document.querySelector('.main-cont > div');
    const toggle = document.getElementById('re-order-toggle');
    if (!grid || !toggle) return;

    const user = localStorage.getItem('USER');
    const storageKey = 'menuOrder:' + (user || 'default');
    // Same key format as createNewUser(): letters and numbers only
    const userKey = (user || '').replace(/[^a-z0-9]/gi, '');
    const orderRef = () => ref(db, `users/${userKey}/orderpreference`);
    let changed = false; // true once the user moves something in this visit
    const items = () => [...grid.querySelectorAll('.menu-module')];
    // Items are identified by their text, so your duplicated ids don't matter
    const nameOf = el => el.textContent.trim().replace(/\s+/g, ' ');

    function readLocal() {
        try { return JSON.parse(localStorage.getItem(storageKey)) || []; } catch (e) { return []; }
    }

    function applyOrder(saved) {
        // New menu items that aren't in the saved list go to the end
        const position = el => {
            const i = saved.indexOf(nameOf(el));
            return i === -1 ? saved.length : i;
        };
        items().sort((a, b) => position(a) - position(b)).forEach(el => grid.appendChild(el));
    }

    function saveOrder() {
        const order = items().map(nameOf);
        localStorage.setItem(storageKey, JSON.stringify(order));
        if (userKey) set(orderRef(), order).catch(err => console.error('Order not saved:', err));
    }

    async function loadRemoteOrder() {
        if (!userKey) return;
        try {
            const order = (await get(orderRef())).val();
            // Don't overwrite a move made while we were still loading
            if (!Array.isArray(order) || changed) return;
            localStorage.setItem(storageKey, JSON.stringify(order));
            applyOrder(order);
        } catch (err) {
            console.error('Order not loaded:', err);
        }
    }

    const style = document.createElement('style');
    style.textContent = `
        #re-order-toggle { cursor: pointer; }
        .reordering .menu-module { cursor: grab; touch-action: none; user-select: none;
            outline: 2px dashed #777; outline-offset: 2px; }
        .reordering .menu-module.dragging { opacity: .5; cursor: grabbing; }`;
    document.head.appendChild(style);

    let editing = false;
    let dragged = null;
    let lastTarget = null;

    toggle.addEventListener('click', () => {
        editing = !editing;
        grid.classList.toggle('reordering', editing);
        toggle.textContent = editing ? 'Listo' : 'Reordenar menu';
        if (!editing) endDrag();
    });

    // While reordering, stop the items' onclick from opening pages
    grid.addEventListener('click', e => {
        if (editing) {
            e.preventDefault();
            e.stopPropagation();
        }
    }, true);

    grid.addEventListener('pointerdown', e => {
        const item = e.target.closest('.menu-module');
        if (!editing || !item) return;
        e.preventDefault();
        dragged = item;
        dragged.classList.add('dragging');
    });

    window.addEventListener('pointermove', e => {
        if (!dragged) return;
        const target = document.elementFromPoint(e.clientX, e.clientY)?.closest('.menu-module');
        if (target !== lastTarget && target && target !== dragged && grid.contains(target)) {
            const list = items();
            const movingForward = list.indexOf(dragged) < list.indexOf(target);
            grid.insertBefore(dragged, movingForward ? target.nextSibling : target);
            changed = true;
        }
        lastTarget = target;

        // Scroll when dragging near the top or bottom of the screen
        if (e.clientY < 60) window.scrollBy(0, -10);
        else if (e.clientY > window.innerHeight - 60) window.scrollBy(0, 10);
    });

    function endDrag() {
        if (!dragged) return;
        dragged.classList.remove('dragging');
        dragged = lastTarget = null;
        saveOrder();
    }
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);

    applyOrder(readLocal());
    loadRemoteOrder();
})();