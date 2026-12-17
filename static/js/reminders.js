// ── Reminders ─────────────────────────────────────────────────────────
const _firedToday = new Set();

function requestNotifPermission() {
    if ('Notification' in window && Notification.permission === 'default') {
        Notification.requestPermission();
    }
}

function renderReminders() {
    const list = document.getElementById('reminder-list');
    const reminders = appData.reminders || [];
    const activeCount = reminders.filter(r => r.active).length;
    document.getElementById('reminder-count').textContent = activeCount > 0 ? `${activeCount} aktif` : '';

    if (reminders.length === 0) {
        list.innerHTML = `<div class="reminder-empty" style="padding:10px 0 4px">
            <svg width="42" height="46" viewBox="0 0 42 46" style="display:block;margin:0 auto 6px">
                <g style="animation:bellSwing 3.5s ease-in-out infinite;transform-origin:21px 3px">
                    <path d="M21 3 C13 3 8 10 8 20 L8 33 L4 37 L38 37 L34 33 L34 20 C34 10 29 3 21 3Z" style="fill:var(--accent)" opacity="0.85"/>
                    <rect x="14" y="37" width="14" height="5" rx="2.5" style="fill:var(--accent)" opacity="0.55"/>
                    <circle cx="21" cy="43" r="3.5" style="fill:var(--brick)" opacity="0.7"/>
                    <path d="M21 3 C19.2 3 17.5 3.8 17.5 5.5 L24.5 5.5 C24.5 3.8 22.8 3 21 3Z" fill="#fff" opacity="0.35"/>
                    <ellipse cx="17" cy="18" rx="3" ry="6" fill="#fff" opacity="0.18"/>
                </g>
            </svg>
            <span style="display:block;font-size:0.8rem;color:var(--text-muted)">Henüz hatırlatıcı yok</span>
        </div>`;
        return;
    }
    list.innerHTML = reminders.map(r => `
        <div class="reminder-item ${r.active ? '' : 'inactive'}" id="rem-${r.id}">
            <span class="reminder-time">${escapeHtml(r.time)}</span>
            <span class="reminder-title">${escapeHtml(r.title)}</span>
            <span class="reminder-repeat">${r.repeat === 'daily' ? '🔁' : '1x'}</span>
            <div class="reminder-actions">
                <button class="reminder-btn" onclick="toggleReminder(${r.id})" title="${r.active ? 'Devre dışı bırak' : 'Etkinleştir'}">${r.active ? '⏸' : '▶'}</button>
                <button class="reminder-btn del" onclick="deleteReminder(${r.id})">✕</button>
            </div>
        </div>
    `).join('');
}

function addReminder() {
    const title = document.getElementById('rem-title').value.trim();
    const time  = document.getElementById('rem-time').value;
    const repeat = document.getElementById('rem-repeat').value;
    if (!title || !time) { showToast('Başlık ve saat zorunludur.', 'error'); return; }
    const id = nextId(appData.reminders || []);
    appData.reminders = [...(appData.reminders || []), { id, title, time, repeat, active: true }];
    document.getElementById('rem-title').value = '';
    document.getElementById('rem-time').value = '';
    renderReminders();
    showToast('Hatırlatıcı eklendi ✓', 'success');
    bgSave('/api/reminders', 'POST', { title, time, repeat });
}

function deleteReminder(id) {
    appData.reminders = (appData.reminders || []).filter(r => r.id !== id);
    renderReminders();
    bgSave(`/api/reminders/${id}`, 'DELETE');
}

function toggleReminder(id) {
    const r = (appData.reminders || []).find(r => r.id === id);
    if (r) r.active = !r.active;
    renderReminders();
    bgSave(`/api/reminders/${id}/toggle`);
}

function checkReminders() {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const currentTime = `${hh}:${mm}`;
    const todayStr = todayKey();

    (appData.reminders || []).forEach(r => {
        if (!r.active) return;
        if (r.time !== currentTime) return;
        const fireKey = `${r.id}-${todayStr}`;
        if (_firedToday.has(fireKey)) return;
        _firedToday.add(fireKey);
        fireReminder(r);
    });
}

function fireReminder(r) {
    playReminderSound();
    showToast(`🔔 ${r.title} — ${r.time}`, 'info');
    const el = document.getElementById(`rem-${r.id}`);
    if (el) el.classList.add('reminder-firing');
    if ('Notification' in window && Notification.permission === 'granted') {
        new Notification('⏰ Hatırlatıcı', { body: `${r.title} — ${r.time}`, icon: '/favicon.ico' });
    }
}

function playReminderSound() {
    try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const pattern = [
            { freq: 660, start: 0,   dur: 0.15 },
            { freq: 660, start: 0.2,  dur: 0.15 },
            { freq: 0,   start: 0.35, dur: 0.05 },
            { freq: 660, start: 0.4,  dur: 0.15 },
            { freq: 0,   start: 0.55, dur: 0.05 },
            { freq: 523, start: 0.6,  dur: 0.15 },
            { freq: 660, start: 0.8,  dur: 0.2  },
            { freq: 784, start: 1.1,  dur: 0.4  },
        ];
        pattern.forEach(({ freq, start, dur }) => {
            if (!freq) return;
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.frequency.value = freq;
            osc.type = 'sine';
            gain.gain.setValueAtTime(0.5, ctx.currentTime + start);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + start + dur);
            osc.start(ctx.currentTime + start);
            osc.stop(ctx.currentTime + start + dur + 0.05);
        });
    } catch {}
}

// Yerel tarih anahtarı. toISOString UTC verir: Türkiye'de 00:00–03:00 arası dünü gösterirdi.
function dateKey(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function todayKey() { return dateKey(new Date()); }
function keyToDate(k) { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); }
function lastNDays(n) {
    const t = new Date();
    return Array.from({ length: n }, (_, i) => dateKey(new Date(t.getFullYear(), t.getMonth(), t.getDate() - (n - 1 - i))));
}
