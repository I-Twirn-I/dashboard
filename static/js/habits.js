// ── Habits ─────────────────────────────────────────────────────────────
function habitStreak(checks) {
    // Bugün henüz işaretlenmediyse seri dünden saymaya devam eder (kırılmaz).
    const t = new Date();
    let i = checks[todayKey()] ? 0 : 1, n = 0;
    while (checks[dateKey(new Date(t.getFullYear(), t.getMonth(), t.getDate() - i))]) { n++; i++; }
    return n;
}

function habitBest(checks) {
    const keys = Object.keys(checks).filter(k => checks[k]).sort();
    let best = 0, run = 0, prev = null;
    for (const k of keys) {
        const d = keyToDate(k);
        run = prev && Math.round((d - prev) / 864e5) === 1 ? run + 1 : 1;
        best = Math.max(best, run); prev = d;
    }
    return best;
}

function renderHabits() {
    renderCalendar();   // takvimdeki alışkanlık noktaları da güncellensin
    const habits = appData.habits || [];
    const list = document.getElementById('habit-list');
    const week = lastNDays(7);
    const names = ['Pz','Pt','Sa','Ça','Pe','Cu','Ct'];
    if (!habits.length) {
        list.innerHTML = '<div class="habit-empty">Her gün yapmak istediğin bir şey ekle: su içmek, 10 dk okumak, yürüyüş…</div>';
    } else {
        list.innerHTML = habits.map(h => {
            const checks = h.checks || {};
            const s = habitStreak(checks);
            const dots = week.map((k, i) => {
                const on = !!checks[k];
                const label = `${names[keyToDate(k).getDay()]} ${keyToDate(k).getDate()}`;
                return `<button class="habit-dot ${on ? 'on' : ''} ${i === 6 ? 'today' : ''}" onclick="toggleHabit(${h.id}, '${k}', this)"
                    data-date="${k}" data-label="${label}" title="${label}${on ? ' ✓' : ''}" aria-label="${escapeHtml(h.name)} — ${label}" aria-pressed="${on}">${keyToDate(k).getDate()}</button>`;
            }).join('');
            return `<div class="habit-row" data-habit="${h.id}">
                <span class="habit-emoji">${escapeHtml(h.emoji || '✅')}</span>
                <div><div class="habit-name">${escapeHtml(h.name)}</div>
                    <div class="habit-streak ${s >= 3 ? 'hot' : ''}">${streakText(s)}</div></div>
                <div class="habit-days">${dots}</div>
                <button class="habit-del" onclick="deleteHabit(${h.id})" title="Sil" aria-label="${escapeHtml(h.name)} sil">✕</button>
            </div>`;
        }).join('');
    }
    const best = Math.max(0, ...habits.map(h => habitBest(h.checks || {})));
    document.getElementById('habit-best').textContent = best ? `En uzun seri: ${best}` : '';
    renderHabitHeat(habits);
}

function renderHabitHeat(habits) {
    // 12 hafta, sütunlar pazartesiden başlar; her kare o gün yapılan alışkanlık oranı.
    const t = new Date();
    const dow = (t.getDay() + 6) % 7; // 0 = Pazartesi
    const start = new Date(t.getFullYear(), t.getMonth(), t.getDate() - dow - 11 * 7);
    const total = habits.length;
    let cells = '', doneSum = 0;
    for (let i = 0; i < 84; i++) {
        const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
        const k = dateKey(d);
        if (d > t) { cells += '<i class="future"></i>'; continue; }
        const done = habits.filter(h => (h.checks || {})[k]).length;
        doneSum += done;
        const lvl = !total || !done ? 0 : Math.min(4, Math.ceil(done / total * 4));
        cells += `<i class="${lvl ? 'l' + lvl : ''} ${k === todayKey() ? 'today' : ''}" title="${d.getDate()}.${d.getMonth() + 1}: ${done}/${total}"></i>`;
    }
    document.getElementById('habit-heat').innerHTML = cells;
    document.getElementById('habit-heat-total').textContent = doneSum ? `${doneSum} işaret` : '';
}

async function addHabit() {
    const nameEl = document.getElementById('habit-name'), emojiEl = document.getElementById('habit-emoji');
    const name = nameEl.value.trim();
    if (!name) return;
    const emoji = emojiEl.value.trim() || '✅';
    nameEl.value = ''; emojiEl.value = '';
    const habits = await apiFetch('/api/habits', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, emoji }) });
    if (habits) { appData.habits = habits; renderHabits(); }
}

function streakText(s) { return s ? `🔥 ${s} günlük seri` : 'Seri yok, bugün başla'; }

// Tıklanan daire yerinde güncellenir (liste baştan çizilmez); sunucuya
// istenen durum gönderilir. Aynı gün için yalnızca son tıklamanın sonucu
// sayılır; istek başarısız olursa o tıklama geri alınır.
const habitSeq = {};
let habitCalTimer = null;
function toggleHabit(id, date, btn) {
    const h = (appData.habits || []).find(h => h.id === id);
    if (!h) return;
    h.checks = h.checks || {};
    const done = !h.checks[date];
    setHabitCheck(h, date, done, btn, true);
    const key = `${id}:${date}`;
    const seq = habitSeq[key] = (habitSeq[key] || 0) + 1;
    fetch(`/api/habits/${id}/check`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ date, done }) })
        .then(r => { if (!r.ok) throw new Error(r.status); })
        .catch(() => {
            if (habitSeq[key] !== seq) return;   // sonra yeni tıklama geldiyse o geçerli
            setHabitCheck(h, date, !done, null, false);
            showToast('İşaret kaydedilemedi, tekrar dene.', 'error');
        });
}

function setHabitCheck(h, date, done, btn, animate) {
    if (done) h.checks[date] = true; else delete h.checks[date];
    const row = document.querySelector(`.habit-row[data-habit="${h.id}"]`);
    btn = btn || row?.querySelector(`.habit-dot[data-date="${date}"]`);
    if (btn) {
        btn.classList.toggle('on', done);
        btn.setAttribute('aria-pressed', done);
        btn.title = btn.dataset.label + (done ? ' ✓' : '');
        if (animate) {
            btn.classList.remove('pop', 'unpop');
            void btn.offsetWidth;   // animasyonu yeniden başlat
            btn.classList.add(done ? 'pop' : 'unpop');
        }
    }
    const s = habitStreak(h.checks);
    const st = row?.querySelector('.habit-streak');
    if (st) { st.textContent = streakText(s); st.classList.toggle('hot', s >= 3); }
    const habits = appData.habits || [];
    const best = Math.max(0, ...habits.map(x => habitBest(x.checks || {})));
    document.getElementById('habit-best').textContent = best ? `En uzun seri: ${best}` : '';
    renderHabitHeat(habits);
    clearTimeout(habitCalTimer);   // takvimdeki noktalar: tıklamalar bitince bir kez
    habitCalTimer = setTimeout(renderCalendar, 400);
}

function deleteHabit(id) {
    const h = (appData.habits || []).find(h => h.id === id);
    if (!h) return;
    appData.habits = appData.habits.filter(x => x.id !== id);
    renderHabits();
    bgSave(`/api/habits/${id}`, 'DELETE');
    showToast(`"${h.name}" silindi`, 'info');
}
