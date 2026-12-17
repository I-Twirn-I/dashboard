// ── Müzik: Spotify / YouTube Music ─────────────────────────────────────
const MUSIC_SOURCES = ['spotify', 'youtube'];
let musicSource = 'spotify';
let musicTimer = null;
let musicSeq = 0;          // eski isteklerin yeni kaynağın üstüne yazmasını engeller
let musicHtml = '';        // aynıysa yeniden çizme (yazarken input silinmesin)
let ytEditing = false;

function initMusic(source) {
    musicSource = MUSIC_SOURCES.includes(source) ? source : 'spotify';
    updateMusicPicker();
    refreshMusic();
    clearInterval(musicTimer);
    musicTimer = setInterval(() => { if (!document.hidden) refreshMusic(); }, 5000);
    document.addEventListener('click', e => {
        if (!document.getElementById('music-picker').contains(e.target)) closeMusicMenu();
    });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMusicMenu(); });
}

function updateMusicPicker() {
    document.getElementById('music-dot').dataset.source = musicSource;
    document.querySelectorAll('.music-opt').forEach(b => {
        const on = b.dataset.source === musicSource;
        b.classList.toggle('active', on);
        b.setAttribute('aria-checked', on);
    });
}

function toggleMusicMenu(e) {
    e.stopPropagation();
    closeMoreMenu();
    const picker = document.getElementById('music-picker');
    const open = !picker.classList.contains('open');
    picker.classList.toggle('open', open);
    document.getElementById('music-btn').setAttribute('aria-expanded', open);
}

function closeMusicMenu() {
    document.getElementById('music-picker').classList.remove('open');
    document.getElementById('music-btn').setAttribute('aria-expanded', 'false');
}

async function chooseMusicSource(source) {
    closeMusicMenu();
    if (source === musicSource) return;
    musicSource = source;
    ytEditing = false;
    updateMusicPicker();
    const slot = document.getElementById('spotify-content');
    slot.classList.add('music-leave');
    await new Promise(r => setTimeout(r, 220));
    musicHtml = '';
    await refreshMusic();
    slot.classList.remove('music-leave');
    slot.classList.remove('music-enter'); void slot.offsetWidth; slot.classList.add('music-enter');
    const res = await apiFetch('/api/music/source', {
        method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({source})
    });
    if (res) appData.music_source = res.music_source;
}

function setMusicHtml(html) {
    if (html === musicHtml) return;
    musicHtml = html;
    document.getElementById('spotify-content').innerHTML = html;
}

async function refreshMusic() {
    const seq = ++musicSeq;
    const source = musicSource;
    if (source === 'youtube' && ytEditing) { renderYtForm(); return; }
    try {
        const res = await fetch(source === 'youtube' ? '/api/music/youtube' : '/api/spotify');
        if (!res.ok) return;
        const data = await res.json();
        if (seq !== musicSeq || source !== musicSource) return;
        if (source === 'youtube') renderYoutube(data); else renderSpotify(data);
        if (data.playing && data.album_art) setMusicGlow(data.album_art); else clearMusicGlow();
    } catch {}
}

function renderSpotify(data) {
    if (!data.connected) {
        setMusicHtml(`
            <div class="spotify-widget music-src-spotify" style="flex-direction:column;align-items:flex-start;gap:8px;">
                <p style="color:var(--text-secondary);font-size:0.88rem;">Spotify bağlı değil</p>
                <a href="/spotify/login" class="spotify-btn">🎵 Bağlan</a>
            </div>`);
        return;
    }
    if (!data.playing) {
        setMusicHtml(`
            <div class="spotify-widget music-src-spotify">
                <span style="font-size:2rem">🎵</span>
                <div class="spotify-info">
                    <div class="spotify-title">Şu an çalmıyor</div>
                    <div class="spotify-artist">Spotify · <a href="/spotify/disconnect" style="color:var(--text-muted);font-size:0.75rem;">Bağlantıyı kes</a></div>
                </div>
            </div>`);
        return;
    }
    const pct = data.duration ? Math.round((data.progress / data.duration) * 100) : 0;
    setMusicHtml(`
        <div class="spotify-widget music-src-spotify">
            <img class="spotify-art" src="${escapeHtml(data.album_art)}" alt="kapak" loading="lazy" />
            <div class="spotify-info">
                <div class="spotify-title">${escapeHtml(data.title)}</div>
                <div class="spotify-artist">${escapeHtml(data.artist)}</div>
                <div class="spotify-progress"><div class="spotify-progress-bar" style="width:${pct}%"></div></div>
            </div>
        </div>`);
}

function renderYtForm() {
    const cur = escapeHtml(appData.listenbrainz_user || '');
    setMusicHtml(`
        <form class="spotify-widget music-src-youtube yt-form" onsubmit="saveListenBrainz(event)">
            <div class="spotify-info">
                <div class="spotify-title">YouTube Music</div>
                <div class="spotify-artist">ListenBrainz kullanıcı adını gir
                    <span class="yt-help" title="Tarayıcına Web Scrobbler eklentisini kur ve ListenBrainz hesabına bağla. YouTube Music'te çalan şarkı burada görünür.">?</span></div>
                <div class="yt-form-row">
                    <input id="lb-user" class="yt-input" maxlength="64" placeholder="kullanıcı adı" value="${cur}" autocomplete="off" required />
                    <button type="submit" class="spotify-btn">Kaydet</button>
                </div>
            </div>
        </form>`);
}

async function saveListenBrainz(e) {
    e.preventDefault();
    const username = document.getElementById('lb-user').value.trim();
    if (!username) return;
    const res = await apiFetch('/api/music/listenbrainz', {
        method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({username})
    });
    if (!res) return;
    appData.listenbrainz_user = res.listenbrainz_user;
    ytEditing = false;
    musicHtml = '';
    setMusicHtml(`<div class="spotify-widget music-src-youtube"><span class="yt-eq"><i></i><i></i><i></i></span>
        <div class="spotify-info"><div class="spotify-title">Bağlanıyor…</div><div class="spotify-artist">YouTube Music</div></div></div>`);
    refreshMusic();
}

function editListenBrainz() {
    ytEditing = true;
    musicHtml = '';
    renderYtForm();
    const inp = document.getElementById('lb-user');
    if (inp) { inp.focus(); inp.select(); }
}

function renderYoutube(data) {
    if (!data.connected) { renderYtForm(); return; }
    const change = `<a href="#" onclick="editListenBrainz();return false;" class="yt-change">Değiştir</a>`;
    if (data.error === 'not_found') {
        setMusicHtml(`
            <div class="spotify-widget music-src-youtube">
                <span style="font-size:2rem">🔎</span>
                <div class="spotify-info">
                    <div class="spotify-title">Kullanıcı bulunamadı</div>
                    <div class="spotify-artist">ListenBrainz: ${escapeHtml(data.user)} · ${change}</div>
                </div>
            </div>`);
        return;
    }
    if (!data.playing) {
        setMusicHtml(`
            <div class="spotify-widget music-src-youtube">
                <span style="font-size:2rem">🎵</span>
                <div class="spotify-info">
                    <div class="spotify-title">Şu an çalmıyor</div>
                    <div class="spotify-artist">YouTube Music · ${change}</div>
                </div>
            </div>`);
        return;
    }
    const art = data.album_art
        ? `<img class="spotify-art yt-art" src="${escapeHtml(data.album_art)}" alt="kapak" loading="lazy" />`
        : `<span class="spotify-art yt-art yt-art-empty">♪</span>`;
    setMusicHtml(`
        <div class="spotify-widget music-src-youtube">
            ${art}
            <div class="spotify-info">
                <div class="spotify-title">${escapeHtml(data.title)}</div>
                <div class="spotify-artist">${escapeHtml(data.artist)}</div>
                <div class="yt-live"><span class="yt-eq"><i></i><i></i><i></i></span> YouTube Music'te çalıyor</div>
            </div>
        </div>`);
}

// ── Şarkıya göre ışık: kapağın rengi masaya vurur ──────────────────────
let glowArt = '';
function artColor(img) {
    const c = document.createElement('canvas'); c.width = c.height = 32;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, 32, 32);
    const px = ctx.getImageData(0, 0, 32, 32).data;
    let r = 0, g = 0, b = 0, w = 0;
    for (let i = 0; i < px.length; i += 4) {
        const R = px[i] / 255, G = px[i + 1] / 255, B = px[i + 2] / 255;
        const mx = Math.max(R, G, B), mn = Math.min(R, G, B), l = (mx + mn) / 2;
        const s = mx === mn ? 0 : (mx - mn) / (1 - Math.abs(2 * l - 1));
        const wt = s * s * (1 - Math.abs(l - 0.5) * 1.6) + 0.02;   // canlı ve orta tonlar ağır basar
        r += R * wt; g += G * wt; b += B * wt; w += wt;
    }
    // HSL'de doygunluğu ve parlaklığı ışık gibi görünecek aralığa çek
    let [R, G, B] = [r / w, g / w, b / w];
    const mx = Math.max(R, G, B), mn = Math.min(R, G, B);
    let h = 0;
    if (mx !== mn) {
        const d = mx - mn;
        h = mx === R ? ((G - B) / d) % 6 : mx === G ? (B - R) / d + 2 : (R - G) / d + 4;
        h *= 60; if (h < 0) h += 360;
    }
    const sat = mx === mn ? 0 : Math.max(0.5, Math.min(0.9, (mx - mn) / (1 - Math.abs(mx + mn - 1)) * 1.3));
    return `hsl(${Math.round(h)} ${Math.round(sat * 100)}% 60%)`;
}

function setMusicGlow(url) {
    if (!url) { clearMusicGlow(); return; }
    if (url === glowArt) return;
    glowArt = url;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
        if (glowArt !== url) return;
        try {
            const el = document.getElementById('music-glow');
            el.style.setProperty('--mg', artColor(img));
            el.classList.add('on');
        } catch { clearMusicGlow(); }
    };
    img.onerror = () => { if (glowArt === url) clearMusicGlow(); };
    img.src = url;
}

function clearMusicGlow() {
    glowArt = '';
    document.getElementById('music-glow').classList.remove('on');
}
