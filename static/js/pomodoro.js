// ── Pomodoro ───────────────────────────────────────────────────────────
const POMO_WORK = 25 * 60;
const POMO_BREAK = 5 * 60;
const CIRCUMFERENCE = 213.6;
let pomoSeconds = POMO_WORK;
let pomoTotal = POMO_WORK;
let pomoRunning = false;
let pomoInterval = null;
let pomoIsBreak = false;
let pomoEndTime = null;

// İstatistikler artık hesapta: appData.pomo_log = { 'YYYY-MM-DD': { s: seans, m: dakika } }
function fmtMins(mins) {
    const h = Math.floor(mins / 60), m = mins % 60;
    return h > 0 ? `${h}s ${m}dk` : `${m} dk`;
}

function pomoDay(key) {
    return (appData.pomo_log || {})[key] || { s: 0, m: 0 };
}

function updatePomoStats() {
    const days = lastNDays(7);
    const today = pomoDay(days[6]);
    const week = days.reduce((a, k) => { const d = pomoDay(k); return { s: a.s + d.s, m: a.m + d.m }; }, { s: 0, m: 0 });
    document.getElementById('pomo-today').textContent = `${today.s} · ${fmtMins(today.m)}`;
    document.getElementById('pomo-week').textContent = `${week.s} · ${fmtMins(week.m)}`;
    const max = Math.max(1, ...days.map(k => pomoDay(k).m));
    const names = ['Pz','Pt','Sa','Ça','Pe','Cu','Ct'];
    document.getElementById('pomo-bars').innerHTML = days.map((k, i) => {
        const d = pomoDay(k);
        const pct = Math.round(d.m / max * 100);
        return `<div class="pomo-bar ${d.m ? 'has' : ''} ${i === 6 ? 'today' : ''}" title="${k}: ${d.s} seans, ${fmtMins(d.m)}">
            <i style="height:${Math.max(pct, 4)}%"></i><span>${names[keyToDate(k).getDay()]}</span></div>`;
    }).join('');
}

function recordPomoSession(sessions = 1, minutes = 25, date = todayKey(), todoId = null) {
    appData.pomo_log = appData.pomo_log || {};
    const d = pomoDay(date);
    appData.pomo_log[date] = { s: d.s + sessions, m: d.m + minutes };
    const task = todoId != null && (appData.todos || []).find(t => t.id === todoId);
    if (task) { task.mins = (task.mins || 0) + minutes; renderTodos(); }
    updatePomoStats();
    renderCalendar();
    const body = { date, sessions, minutes };
    if (task) body.todo_id = todoId;
    fetch('/api/pomodoro/session', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
    }).then(r => r.ok && r.json()).then(res => {
        if (!res) return;
        if (res.pomo_log) { appData.pomo_log = res.pomo_log; appData.todos = res.todos; renderTodos(); }
        else appData.pomo_log = res;
        updatePomoStats(); renderCalendar();
    }).catch(() => {});
}

// ── Pomodoro'yu bir göreve bağlama ──
let pomoTaskId = (() => { const v = parseInt(localStorage.getItem('pomo_task') || '', 10); return Number.isFinite(v) ? v : null; })();

function renderPomoTasks() {
    const sel = document.getElementById('pomo-task');
    if (!sel) return;
    const open = (appData.todos || []).filter(t => !t.done);
    if (pomoTaskId != null && !open.some(t => t.id === pomoTaskId)) {
        pomoTaskId = null; localStorage.removeItem('pomo_task');
    }
    const cut = s => s.length > 34 ? s.slice(0, 33) + '…' : s;
    sel.innerHTML = `<option value="">Görev seç</option>` + open.map(t =>
        `<option value="${t.id}" ${t.id === pomoTaskId ? 'selected' : ''}>${escapeHtml(cut(t.text))}</option>`).join('');
    sel.classList.toggle('linked', pomoTaskId != null);
    sel.hidden = open.length === 0;
}

function setPomoTask(v) {
    const id = parseInt(v, 10);
    pomoTaskId = Number.isFinite(id) ? id : null;
    if (pomoTaskId == null) localStorage.removeItem('pomo_task');
    else localStorage.setItem('pomo_task', String(pomoTaskId));
    renderTodos();
}

// Eski sürüm bugünün istatistiğini tarayıcıda tutuyordu: bir kez hesaba taşı.
function migrateLocalPomoStats() {
    try {
        const old = JSON.parse(localStorage.getItem('pomo_stats') || 'null');
        localStorage.removeItem('pomo_stats');
        localStorage.removeItem('pomo_week_stats');
        if (old && old.sessions > 0 && old.date && !pomoDay(old.date).s) {
            recordPomoSession(old.sessions, old.minutes || old.sessions * 25, old.date);
        }
    } catch {}
}

function updatePomoUI() {
    const m = String(Math.floor(pomoSeconds / 60)).padStart(2, '0');
    const s = String(pomoSeconds % 60).padStart(2, '0');
    document.getElementById('pomo-time').textContent = `${m}:${s}`;
    const pct = pomoSeconds / pomoTotal;
    const ring = document.getElementById('pomo-ring');
    ring.style.strokeDashoffset = CIRCUMFERENCE * (1 - pct);
    ring.className = 'pomodoro-ring-fill' + (pomoIsBreak ? ' break' : '');
    document.getElementById('pomo-label').textContent = pomoIsBreak ? 'Mola' : 'Çalışma';
    updatePomoAnim();
}

function updatePomoAnim() {
    const glow = document.getElementById('pomo-ring-glow');
    const spin = document.getElementById('pomo-ring-spin');
    if (!glow || !spin) return;
    if (pomoRunning) {
        glow.classList.add('running');
        spin.classList.add('running');
        if (pomoIsBreak) {
            glow.classList.add('break'); spin.classList.add('break');
        } else {
            glow.classList.remove('break'); spin.classList.remove('break');
        }
    } else {
        glow.classList.remove('running', 'break');
        spin.classList.remove('running', 'break');
    }
}

function pomodoroTick() {
    const remaining = Math.round((pomoEndTime - Date.now()) / 1000);
    if (remaining <= 0) {
        clearInterval(pomoInterval);
        pomoRunning = false;
        const wasWork = !pomoIsBreak;
        pomoIsBreak = !pomoIsBreak;
        pomoSeconds = pomoIsBreak ? POMO_BREAK : POMO_WORK;
        pomoTotal = pomoSeconds;
        document.getElementById('pomo-start').textContent = '▶ Başlat';
        if (wasWork) recordPomoSession(1, 25, todayKey(), pomoTaskId);
        playPomoSound();
        flashPomoCard();
    } else {
        pomoSeconds = remaining;
    }
    updatePomoUI();
}

function pomodoroToggle() {
    if (pomoRunning) {
        clearInterval(pomoInterval);
        pomoRunning = false;
        pomoSeconds = Math.round((pomoEndTime - Date.now()) / 1000);
        document.getElementById('pomo-start').textContent = '▶ Devam';
        updatePomoUI();
    } else {
        pomoRunning = true;
        pomoEndTime = Date.now() + pomoSeconds * 1000;
        document.getElementById('pomo-start').textContent = '⏸ Duraklat';
        pomoInterval = setInterval(pomodoroTick, 500);
    }
}

document.addEventListener('visibilitychange', () => {
    if (!pomoRunning) return;
    if (document.hidden) return;
    pomodoroTick();
});

function playPomoSound() {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [0, 0.3, 0.6].forEach(delay => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.frequency.value = 880;
        gain.gain.setValueAtTime(0.4, ctx.currentTime + delay);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + delay + 0.3);
        osc.start(ctx.currentTime + delay);
        osc.stop(ctx.currentTime + delay + 0.3);
    });
}

function flashPomoCard() {
    const card = document.querySelector('.pomodoro-card');
    card.style.transition = 'box-shadow 0.2s';
    let count = 0;
    const flash = setInterval(() => {
        card.style.boxShadow = count % 2 === 0 ? '0 0 20px var(--accent)' : 'none';
        count++;
        if (count > 5) { clearInterval(flash); card.style.boxShadow = ''; }
    }, 200);
}

function pomodoroReset() {
    clearInterval(pomoInterval);
    pomoRunning = false;
    pomoIsBreak = false;
    pomoSeconds = POMO_WORK;
    pomoTotal = POMO_WORK;
    document.getElementById('pomo-start').textContent = '▶ Başlat';
    updatePomoUI();
    updatePomoAnim();
}
