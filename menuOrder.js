// Drag-to-reorder for the menu. The order is saved per user in localStorage.
(() => {
    const grid = document.querySelector('.main-cont > div');
    const toggle = document.getElementById('re-order-toggle');
    if (!grid || !toggle) return;

    const storageKey = 'menuOrder:' + (localStorage.getItem('USER') || 'default');
    const items = () => [...grid.querySelectorAll('.menu-module')];
    // Items are identified by their text, so your duplicated ids don't matter
    const nameOf = el => el.textContent.trim().replace(/\s+/g, ' ');

    function restoreOrder() {
        let saved = [];
        try { saved = JSON.parse(localStorage.getItem(storageKey)) || []; } catch (e) {}
        // New menu items that aren't in the saved list go to the end
        const position = el => {
            const i = saved.indexOf(nameOf(el));
            return i === -1 ? saved.length : i;
        };
        items().sort((a, b) => position(a) - position(b)).forEach(el => grid.appendChild(el));
    }

    const saveOrder = () =>
        localStorage.setItem(storageKey, JSON.stringify(items().map(nameOf)));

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
        toggle.textContent = editing ? 'Listo' : 'Reordenar';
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

    restoreOrder();
})();