// ── Drag-and-drop ──────────────────────────────────────────────────────
// HTML'deki sıra = varsayılan düzen (sayfa yüklenince bir kez okunur)
const DEFAULT_ORDER = [...document.querySelectorAll('#main-grid [data-card]')].map(c => c.dataset.card);

function applyCardOrder(order) {
    if (!order || order.length === 0) return;
    const grid = document.getElementById('main-grid');
    const cards = {};
    grid.querySelectorAll('[data-card]').forEach(c => { cards[c.dataset.card] = c; });
    // Kayıtlı sırada olmayan kartlar (ör. sonradan eklenen Alışkanlıklar) varsayılan
    // yerine yerleşsin; eskiden en başta kalıp tüm düzeni kaydırıyorlardı.
    const final = [...new Set(order)].filter(k => cards[k]);
    DEFAULT_ORDER.forEach((k, i) => { if (!final.includes(k)) final.splice(Math.min(i, final.length), 0, k); });
    final.forEach(k => grid.appendChild(cards[k]));
}

function resetCardOrder() {
    applyCardOrder(DEFAULT_ORDER);
    appData.card_order = DEFAULT_ORDER;
    fetch('/api/card-order', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ order: DEFAULT_ORDER }) }).catch(() => {});
    showToast('Kartlar varsayılan düzene döndü', 'success');
}

function initSortable() {
    const grid = document.getElementById('main-grid');
    Sortable.create(grid, {
        animation: 200,
        handle: '.card-drag-handle',
        ghostClass: 'sortable-ghost',
        chosenClass: 'sortable-chosen',
        onEnd() {
            const order = [...grid.querySelectorAll('[data-card]')].map(c => c.dataset.card);
            appData.card_order = order;
            fetch('/api/card-order', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({order}) });
        }
    });
}

// ── Uygulama olarak kurulum ────────────────────────────────────────────
let installPrompt = null;
if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
function setInstallVisible(on) {
    document.getElementById('install-btn').hidden = !on;
    document.getElementById('more-dot').hidden = !on;   // ⋯ üstünde küçük işaret: menüde yeni bir şey var
}
window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    installPrompt = e;
    setInstallVisible(true);
});
window.addEventListener('appinstalled', () => {
    installPrompt = null;
    setInstallVisible(false);
    showToast('Uygulama yüklendi. Artık masaüstünden ya da ana ekrandan açabilirsin.', 'success');
});
async function installApp() {
    if (!installPrompt) return;
    installPrompt.prompt();
    await installPrompt.userChoice.catch(() => null);
    installPrompt = null;
    setInstallVisible(false);
}

// ── Tasarım: çerçeve / arka plan / kart yüzeyi ─────────────────────────
const DESIGN = {
    frame: [
        { id: 'none',  name: 'Sade',          hint: 'İnce, sessiz kenar' },
        { id: 'neon',  name: 'Neon mor',      hint: 'İçi pembe, nabız gibi atar' },
        { id: 'smoke', name: 'Kara duman',    hint: 'Kenarlarda dolaşan is' },
        { id: 'ember', name: 'Dumanlı kızıl', hint: 'Kızıl neon, üstünde duman' },
        { id: 'gold',  name: 'Altın varak',   hint: 'Üstünden ışık geçer' },
    ],
    bg: [
        { id: 'wood',    name: 'Ahşap',    hint: 'Ceviz masa' },
        { id: 'granite', name: 'Granit',   hint: 'Siyahla lacivert arası' },
        { id: 'flow',    name: 'Geçişli',  hint: 'Yavaşça akan renkler' },
        { id: 'stars',   name: 'Yıldızlı', hint: 'Göz kırpan gece' },
    ],
    card: [
        { id: 'doku',  name: 'Doku',       hint: 'Kağıt dokulu (şimdiki)' },
        { id: 'glass', name: 'Buzlu cam',  hint: 'Arkası bulanık görünür' },
        { id: 'ink',   name: 'Mürekkep',   hint: 'Derin lacivert, parlak kenar' },
        { id: 'matte', name: 'Kömür mat',  hint: 'Dokusuz, sade siyah' },
    ],
};
DESIGN.screen = DESIGN.frame;   // ekran çerçevesi: kart çerçevesiyle aynı seçenekler
const DESIGN_DEFAULT = { frame: 'none', screen: 'none', bg: 'wood', card: 'doku' };
let design = { ...DESIGN_DEFAULT };

function applyDesign(d) {
    design = { ...DESIGN_DEFAULT };
    for (const k in DESIGN) if (DESIGN[k].some(o => o.id === d?.[k])) design[k] = d[k];
    const root = document.documentElement;
    for (const k in design) root.setAttribute('data-' + k, design[k]);
    try { localStorage.setItem('dashboard_design', JSON.stringify(design)); } catch {}
    document.querySelectorAll('.design-opt').forEach(b => {
        const on = design[b.dataset.key] === b.dataset.id;
        b.classList.toggle('on', on);
        b.setAttribute('aria-checked', on);
    });
}

function renderDesignPanel() {
    document.querySelectorAll('.design-opts').forEach(box => {
        const key = box.dataset.key;
        box.setAttribute('role', 'radiogroup');
        box.innerHTML = DESIGN[key].map(o => `
            <button type="button" class="design-opt" role="radio" data-key="${key}" data-id="${o.id}"
                    onclick="chooseDesign('${key}','${o.id}')" title="${o.hint}">
                <span class="design-swatch sw-${key}-${o.id}"><i></i></span>
                <b>${o.name}</b><small>${o.hint}</small>
            </button>`).join('');
    });
    applyDesign(design);
}

function chooseDesign(key, id) {
    if (design[key] === id) return;
    applyDesign({ ...design, [key]: id });
    appData.design = { ...design };
    fetch('/api/design', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ [key]: id }) })
        .then(r => { if (!r.ok) showToast('Tasarım kaydedilemedi.', 'error'); })
        .catch(() => showToast('Tasarım kaydedilemedi.', 'error'));
}

function openDesign() {
    const p = document.getElementById('design-panel');
    if (!p.querySelector('.design-opt')) renderDesignPanel();
    p.hidden = false;
    requestAnimationFrame(() => p.classList.add('open'));
    p.querySelector('.design-opt.on')?.focus({ preventScroll: true });
}
function closeDesign() {
    const p = document.getElementById('design-panel');
    if (p.hidden) return;
    p.classList.remove('open');
    setTimeout(() => { if (!p.classList.contains('open')) p.hidden = true; }, 250);
}
document.addEventListener('click', e => {
    const p = document.getElementById('design-panel');
    if (!p.hidden && !p.contains(e.target) && !e.target.closest('#more-picker')) closeDesign();
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeDesign(); });

// ── Emoji seçici (kısayol ve alışkanlık simgesi) ───────────────────────
const EMOJI_SETS = {
    bm:    ['🔗', '🎵', '🎬', '🎮', '📚', '💻', '💼', '🛒', '📰', '✉️', '🎨', '⭐'],
    habit: ['💧', '📖', '🏃', '🧘', '💪', '🥗', '😴', '📝', '🌱', '🗣️', '💊', '🎯'],
};
function openEmoji(f) {
    document.querySelectorAll('.emoji-field.open').forEach(o => { if (o !== f) o.classList.remove('open'); });
    const v = f.querySelector('input').value.trim();
    f.querySelectorAll('.emoji-opt').forEach(b => b.classList.toggle('on', b.dataset.e === v));
    f.classList.add('open');
}
function initEmojiPickers() {
    document.querySelectorAll('.emoji-field').forEach(f => {
        const input = f.querySelector('input'), pop = f.querySelector('.emoji-pop');
        pop.innerHTML = EMOJI_SETS[f.dataset.set].map(e =>
            `<button type="button" class="emoji-opt" role="option" data-e="${e}" aria-label="${e}">${e}</button>`).join('');
        input.addEventListener('focus', () => openEmoji(f));
        input.addEventListener('click', () => openEmoji(f));
        pop.addEventListener('mousedown', e => e.preventDefault());   // tıklarken yazı kutusu odağı kaybetmesin
        pop.addEventListener('click', e => {
            const b = e.target.closest('.emoji-opt');
            if (!b) return;
            input.value = b.dataset.e;
            f.classList.remove('open');
            // sıradaki alana geç (kısayolda isim, alışkanlıkta ad)
            f.parentElement.querySelector(':scope > input')?.focus();
        });
        f.addEventListener('focusout', e => { if (!f.contains(e.relatedTarget)) f.classList.remove('open'); });
        input.addEventListener('keydown', e => { if (e.key === 'Escape') f.classList.remove('open'); });
    });
    document.addEventListener('click', e => {
        document.querySelectorAll('.emoji-field.open').forEach(f => { if (!f.contains(e.target)) f.classList.remove('open'); });
    });
}

// ── ⋯ menüsü ───────────────────────────────────────────────────────────
function toggleMoreMenu(e) {
    e.stopPropagation();
    closeMusicMenu();
    const picker = document.getElementById('more-picker');
    const open = !picker.classList.contains('open');
    picker.classList.toggle('open', open);
    document.getElementById('more-btn').setAttribute('aria-expanded', open);
    if (open) picker.querySelector('.more-item:not([hidden])')?.focus({ preventScroll: true });
}
function closeMoreMenu() {
    document.getElementById('more-picker').classList.remove('open');
    document.getElementById('more-btn').setAttribute('aria-expanded', 'false');
}
document.addEventListener('click', e => {
    if (!document.getElementById('more-picker').contains(e.target)) closeMoreMenu();
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMoreMenu(); });

// Tüm dosyalar yüklendi: başlat
init();
