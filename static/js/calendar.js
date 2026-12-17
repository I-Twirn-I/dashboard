// ── Calendar ───────────────────────────────────────────────────────────
let calendarDate = new Date();
let calendarNotes = {};
let selectedCalDate = null;

function renderCalendar() {
    const months = ['Ocak','Şubat','Mart','Nisan','Mayıs','Haziran','Temmuz','Ağustos','Eylül','Ekim','Kasım','Aralık'];
    const days = ['Pt','Sa','Ça','Pe','Cu','Ct','Pz'];
    const today = new Date();
    const year = calendarDate.getFullYear();
    const month = calendarDate.getMonth();

    document.getElementById('calendar-month').textContent = `${months[month]} ${year}`;
    const firstDay = new Date(year, month, 1).getDay();
    const offset = (firstDay === 0) ? 6 : firstDay - 1;
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    let html = days.map(d => `<div class="calendar-day-name">${d}</div>`).join('');
    for (let i = 0; i < offset; i++) html += `<div class="calendar-day empty"></div>`;
    for (let d = 1; d <= daysInMonth; d++) {
        const isToday = d === today.getDate() && month === today.getMonth() && year === today.getFullYear();
        const dateKey = `${year}-${String(month+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
        const hasNote = !!calendarNotes[dateKey];
        const tr = dayTrace(dateKey);
        html += `<div class="calendar-day ${isToday ? 'today' : ''} ${hasNote ? 'has-note' : ''}" onclick="openCalNote('${dateKey}', ${d})"${tr.title ? ` title="${tr.title}"` : ''}>${d}${tr.html}</div>`;
    }
    document.getElementById('calendar-grid').innerHTML = html;
}

// Günün izi: o gün kaç pomodoro yapıldı, alışkanlıkların kaçı tamamlandı
function dayTrace(key) {
    if (!appData) return { html: '', title: '' };
    const p = pomoDay(key);
    const habits = appData.habits || [];
    const done = habits.filter(h => (h.checks || {})[key]).length;
    if (!p.s && !done) return { html: '', title: '' };
    const parts = [];
    if (p.s) parts.push(`${p.s} pomodoro (${fmtMins(p.m)})`);
    if (done) parts.push(`${done}/${habits.length} alışkanlık`);
    const pomoDots = '<i class="tr-pomo"></i>'.repeat(Math.min(p.s, 3));
    const habitDot = done ? `<i class="tr-habit ${done === habits.length ? 'all' : ''}"></i>` : '';
    return { html: `<span class="day-trace">${pomoDots}${habitDot}</span>`, title: parts.join(' · ') };
}

function changeMonth(dir) {
    calendarDate.setMonth(calendarDate.getMonth() + dir);
    closeCalNote();
    renderCalendar();
}

function openCalNote(dateKey, day) {
    selectedCalDate = dateKey;
    const months = ['Ocak','Şubat','Mart','Nisan','Mayıs','Haziran','Temmuz','Ağustos','Eylül','Ekim','Kasım','Aralık'];
    const [y, m, d] = dateKey.split('-');
    document.getElementById('cal-note-label').textContent = `${parseInt(d)} ${months[parseInt(m)-1]} ${y}`;
    document.getElementById('cal-note-input').value = calendarNotes[dateKey] || '';
    const deleteBtn = document.getElementById('cal-note-delete-btn');
    deleteBtn.style.display = calendarNotes[dateKey] ? 'inline-block' : 'none';
    document.getElementById('cal-note-panel').classList.add('open');
    document.getElementById('cal-note-input').focus();
}

function closeCalNote() {
    document.getElementById('cal-note-panel').classList.remove('open');
    selectedCalDate = null;
}

async function saveCalNote() {
    if (!selectedCalDate) return;
    const note = document.getElementById('cal-note-input').value.trim();
    // Optimistic update
    if (note) calendarNotes[selectedCalDate] = note;
    else delete calendarNotes[selectedCalDate];
    closeCalNote();
    renderCalendar();
    // Arka planda sunucuya gönder
    fetch('/api/calendar-notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date: selectedCalDate, note })
    }).then(r => r.ok && r.json()).then(data => { if (data) calendarNotes = data; });
}

async function deleteCalNote() {
    if (!selectedCalDate) return;
    // Optimistic update
    delete calendarNotes[selectedCalDate];
    closeCalNote();
    renderCalendar();
    // Arka planda sunucuya gönder
    fetch('/api/calendar-notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date: selectedCalDate, note: '' })
    }).then(r => r.ok && r.json()).then(data => { if (data) calendarNotes = data; });
}

// ── Haftalık özet (pazar günleri) ──────────────────────────────────────
function weekKey() {   // haftanın pazar gününün tarihi: kapatınca o hafta bir daha çıkmasın
    const d = new Date(); d.setDate(d.getDate() + (7 - d.getDay()) % 7); return dateKey(d);
}

function renderWeekSummary() {
    const el = document.getElementById('week-summary');
    const forced = new URLSearchParams(location.search).has('ozet');
    const dismissed = localStorage.getItem('ozet_kapat') === weekKey();
    if (!forced && (new Date().getDay() !== 0 || dismissed)) { el.hidden = true; return; }

    const days = lastNDays(7), inWeek = new Set(days);
    const focus = days.reduce((a, k) => { const p = pomoDay(k); return { s: a.s + p.s, m: a.m + p.m }; }, { s: 0, m: 0 });
    let best = null;
    (appData.habits || []).forEach(h => { const s = habitStreak(h.checks || {}); if (s > 0 && (!best || s > best.s)) best = { s, h }; });
    const doneTodos = (appData.todos || []).filter(t => t.done && inWeek.has(t.done_at)).length;
    const topTask = (appData.todos || []).filter(t => t.mins).sort((a, b) => b.mins - a.mins)[0];

    const stat = (val, lbl) => `<div class="ws-stat"><b>${val}</b><span>${lbl}</span></div>`;
    el.innerHTML = `
        <div class="ws-head"><h2>Bu hafta</h2><p>${focus.s ? 'Yedi günün kısa bir dökümü.' : 'Bu hafta pomodoro yok — yarın küçük bir seansla başla.'}</p></div>
        <div class="ws-stats">
            ${stat(fmtMins(focus.m), `${focus.s} pomodoro ile odaklandın`)}
            ${stat(best ? `${best.s} gün` : '—', best ? `en uzun serin: ${escapeHtml(best.h.emoji || '')} ${escapeHtml(best.h.name)}` : 'henüz süren bir serin yok')}
            ${stat(doneTodos, 'görev bitirdin')}
            ${topTask ? stat(fmtMins(topTask.mins), `en çok: ${escapeHtml(topTask.text.length > 28 ? topTask.text.slice(0, 27) + '…' : topTask.text)}`) : ''}
        </div>
        <button type="button" class="ws-close" onclick="closeWeekSummary()" aria-label="Haftalık özeti kapat">Kapat</button>`;
    el.hidden = false;
}

function closeWeekSummary() {
    localStorage.setItem('ozet_kapat', weekKey());
    const el = document.getElementById('week-summary');
    el.classList.add('closing');
    setTimeout(() => { el.hidden = true; el.classList.remove('closing'); }, 250);
}
