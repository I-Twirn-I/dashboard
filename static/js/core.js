// ── Ortak durum ──
let appData = {};
let notesTimeout = null;

// ── Toast ──────────────────────────────────────────────────────────────
function showToast(msg, type = 'error') {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = msg;
    container.appendChild(toast);
    setTimeout(() => toast.remove(), 3000);
}

// ── API helper ─────────────────────────────────────────────────────────
async function apiFetch(url, opts = {}) {
    try {
        const res = await fetch(url, opts);
        if (res.status === 429) { showToast('Çok fazla istek. Biraz bekle.', 'error'); return null; }
        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            showToast(err.error || `Hata: ${res.status}`, 'error');
            return null;
        }
        return await res.json();
    } catch {
        showToast('Bağlantı hatası.', 'error');
        return null;
    }
}

// ── Init ───────────────────────────────────────────────────────────────
async function init() {
    // Card entrance stagger
    document.querySelectorAll('.card').forEach((card, i) => {
        card.style.setProperty('--enter-delay', `${i * 0.06}s`);
        card.classList.add('card-enter');
        card.addEventListener('animationend', () => {
            card.classList.remove('card-enter');
            card.style.removeProperty('--enter-delay');
        }, { once: true });
    });

    try {
        const res = await fetch('/api/data');
        appData = await res.json();
    } catch {
        appData = { todos: [], notes: '', bookmarks: [], theme: 'dark', city: 'Istanbul', reminders: [], habits: [], card_order: [] };
    }

    applyTheme(appData.theme || 'dark');
    applyDesign(appData.design);
    initEmojiPickers();
    initMusic(appData.music_source);
    updateClock();
    setInterval(updateClock, 1000);
    updateGreeting();
    setInterval(updateGreeting, 300000);
    renderTodos();
    renderBookmarks();
    renderReminders();
    document.getElementById('notes-area').value = appData.notes || '';
    document.getElementById('city-input').value = appData.city || 'Istanbul';
    fetchWeather(appData.city || 'Istanbul');
    calendarNotes = appData.calendar_notes || {};
    renderCalendar();
    updatePomoUI();
    migrateLocalPomoStats();
    updatePomoStats();
    renderHabits();
    renderWeekSummary();
    // Gece yarısı geçince "bugün" vurgularını tazele
    let _lastDay = todayKey();
    setInterval(() => {
        const k = todayKey();
        if (k !== _lastDay) { _lastDay = k; renderCalendar(); updatePomoStats(); renderHabits(); }
    }, 60000);
    applyCardOrder(appData.card_order || []);
    initSortable();
    requestNotifPermission();
    setInterval(checkReminders, 30000);
    fetchRates();
    setInterval(fetchRates, 300000);
    fetchEurChart();
    setInterval(fetchEurChart, 3600000);

    document.getElementById('notes-area').addEventListener('input', () => {
        const status = document.getElementById('notes-status');
        status.textContent = 'Yazıyor...';
        status.classList.remove('saved');
        clearTimeout(notesTimeout);
        notesTimeout = setTimeout(saveNotes, 800);
    });
}

// ── Utils ──────────────────────────────────────────────────────────────
function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = String(str || '');
    // Öznitelik içinde (src="...", value="...") de güvenli olsun
    return div.innerHTML.replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
