// ── Todos ──────────────────────────────────────────────────────────────
let currentPriority = 'medium';
const PRIORITY_ORDER = { high: 3, medium: 2, low: 1 };

function cyclePriority() {
    const order = ['medium', 'high', 'low'];
    currentPriority = order[(order.indexOf(currentPriority) + 1) % order.length];
    const btn = document.getElementById('todo-priority-btn');
    btn.className = `todo-priority-btn p-${currentPriority}`;
}

function renderTodos() {
    const list = document.getElementById('todo-list');
    const todos = appData.todos || [];
    const doneCount = todos.filter(t => t.done).length;
    const allDone = todos.length > 0 && doneCount === todos.length;

    if (todos.length === 0) {
        list.innerHTML = '<div class="todo-empty">Yapılacak bir şey yok — ya da henüz eklemedin 😉</div>';
    } else {
        const sorted = [...todos].sort((a, b) => {
            if (a.done !== b.done) return a.done ? 1 : -1;
            return (PRIORITY_ORDER[b.priority || 'medium'] || 2) - (PRIORITY_ORDER[a.priority || 'medium'] || 2);
        });
        const colors = ['#f0a73c','#86c2a6','#c75a43','#f6d77a','#e3705c','#86c2a6','#f0a73c','#c75a43','#f6d77a','#86c2a6'];
        const celebrateHTML = allDone ? `<div class="todo-celebrate">
            <svg width="100%" height="38" viewBox="0 0 200 38">
                ${Array.from({length:10}, (_,i) => {
                    const cx = 10 + i*18, cy = 22;
                    const dx = ((i-4.5)*9).toFixed(0), dy = (-12 - (i%3)*8).toFixed(0);
                    return `<circle cx="${cx}" cy="${cy}" r="3.2" fill="${colors[i]}" style="animation:tdStar 1.2s ease-out ${(i*0.08).toFixed(2)}s forwards;--dx:${dx}px;--dy:${dy}px"/>`;
                }).join('')}
                <text x="100" y="32" text-anchor="middle" font-size="10.5" fill="var(--success)" font-family="var(--font-main)" font-weight="600" opacity="0.9">Tümü tamamlandı ✓</text>
            </svg>
        </div>` : '';
        list.innerHTML = celebrateHTML + sorted.map(t => `
            <div class="todo-item ${t.done ? 'done' : ''} priority-${t.priority || 'medium'}" data-id="${t.id}" onclick="toggleTodo(${t.id})">
                <div class="todo-checkbox"></div>
                <span class="todo-text">${escapeHtml(t.text)}</span>
                ${t.mins ? `<span class="todo-mins" title="Bu göreve bağlı pomodoro süresi">🍅 ${fmtMins(t.mins)}</span>` : ''}
                ${!t.done && t.id === pomoTaskId ? '<span class="todo-focus" title="Pomodoro bu göreve bağlı">●</span>' : ''}
                <button class="todo-delete" onclick="event.stopPropagation();deleteTodo(${t.id})">✕</button>
            </div>
        `).join('');
    }
    document.getElementById('todo-count').textContent = `${doneCount}/${todos.length}`;
    renderPomoTasks();
}

function nextId(arr) {
    return (arr.length ? Math.max(...arr.map(x => x.id)) : 0) + 1;
}

function bgSave(url, method = 'POST', body = null) {
    const opts = { method, headers: body ? {'Content-Type': 'application/json'} : {} };
    if (body) opts.body = JSON.stringify(body);
    fetch(url, opts).catch(() => {});
}

function addTodo() {
    const input = document.getElementById('todo-input');
    const text = input.value.trim();
    if (!text) return;
    const id = nextId(appData.todos || []);
    appData.todos = [...(appData.todos || []), { id, text, done: false, priority: currentPriority }];
    input.value = '';
    renderTodos();
    bgSave('/api/todos', 'POST', { text, priority: currentPriority });
}

function toggleTodo(id) {
    const t = (appData.todos || []).find(t => t.id === id);
    if (!t) return;
    t.done = !t.done;
    if (t.done) t.done_at = todayKey(); else delete t.done_at;
    const el = document.querySelector(`.todo-item[data-id="${id}"]`);
    if (el) {
        el.classList.add(t.done ? 'anim-check' : 'anim-uncheck');
        // Optimistik: checkbox rengini hemen güncelle
        const cb = el.querySelector('.todo-checkbox');
        if (cb) { cb.style.background = t.done ? 'var(--success)' : ''; cb.style.borderColor = t.done ? 'var(--success)' : ''; }
        setTimeout(() => renderTodos(), 300);
    } else {
        renderTodos();
    }
    bgSave(`/api/todos/${id}/toggle`, 'POST', { date: todayKey() });
    if (t.done && t.id === pomoTaskId) setPomoTask('');
}

function deleteTodo(id) {
    appData.todos = (appData.todos || []).filter(t => t.id !== id);
    renderTodos();
    bgSave(`/api/todos/${id}`, 'DELETE');
}

// ── Notes ──────────────────────────────────────────────────────────────
async function saveNotes() {
    const notes = document.getElementById('notes-area').value;
    const status = document.getElementById('notes-status');
    await fetch('/api/notes', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({notes}) });
    status.textContent = '✓ Kaydedildi';
    status.classList.add('saved');
}

// ── Bookmarks ──────────────────────────────────────────────────────────
function renderBookmarks() {
    const list = document.getElementById('bookmarks-list');
    const bookmarks = appData.bookmarks || [];
    // Yalnızca http(s) bağlantıları tıklanabilir; ikon da metin olarak basılır
    const safeUrl = u => /^https?:\/\//i.test(String(u || '')) ? String(u) : '#';
    list.innerHTML = bookmarks.map((b, i) => `
        <a href="${escapeHtml(safeUrl(b.url))}" target="_blank" rel="noopener noreferrer" class="bookmark-item">
            <span class="bookmark-icon">${escapeHtml(b.icon || '🔗')}</span>
            <div>
                <div class="bookmark-name">${escapeHtml(b.name)}</div>
                <div class="bookmark-url">${escapeHtml(b.url.replace(/https?:\/\//, '').replace(/\/$/, ''))}</div>
            </div>
            <button class="bookmark-delete" onclick="event.preventDefault();event.stopPropagation();deleteBookmark(${i})">✕</button>
        </a>
    `).join('');
}

function addBookmark() {
    const icon = document.getElementById('bm-icon').value.trim() || '🔗';
    const name = document.getElementById('bm-name').value.trim();
    let url    = document.getElementById('bm-url').value.trim();
    if (!name || !url) { showToast('İsim ve URL zorunludur.', 'error'); return; }
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
    appData.bookmarks = [...(appData.bookmarks || []), { icon, name, url }];
    document.getElementById('bm-icon').value = '';
    document.getElementById('bm-name').value = '';
    document.getElementById('bm-url').value = '';
    renderBookmarks();
    bgSave('/api/bookmarks', 'POST', { icon, name, url });
}

function deleteBookmark(index) {
    appData.bookmarks = (appData.bookmarks || []).filter((_, i) => i !== index);
    renderBookmarks();
    bgSave(`/api/bookmarks/${index}`, 'DELETE');
}
