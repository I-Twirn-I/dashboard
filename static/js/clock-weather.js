// ── Clock ──────────────────────────────────────────────────────────────
const CLOCK_DEFAULT = { tz1: 'Europe/Istanbul', label1: 'İstanbul', tz2: 'Europe/Berlin', label2: 'Stuttgart' };
const _cs = JSON.parse(localStorage.getItem('clock_settings') || 'null') || CLOCK_DEFAULT;
let primaryTZ = _cs.tz1;
let secondaryTZ = _cs.tz2;
let primaryLabel = _cs.label1;
let secondaryLabel = _cs.label2;

function getTime(tz) {
    const now = new Date();
    const parts = new Intl.DateTimeFormat('tr-TR', {
        timeZone: tz, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
    }).formatToParts(now);
    const get = t => parts.find(p => p.type === t)?.value ?? '00';
    return { h: get('hour'), m: get('minute'), s: get('second') };
}

let _lastSceneHour = -1;
function updateClock() {
    const primary = getTime(primaryTZ);
    const secondary = getTime(secondaryTZ);
    const days = ['Pazar','Pazartesi','Salı','Çarşamba','Perşembe','Cuma','Cumartesi'];
    const months = ['Ocak','Şubat','Mart','Nisan','Mayıs','Haziran','Temmuz','Ağustos','Eylül','Ekim','Kasım','Aralık'];
    const now = new Date();
    document.getElementById('clock-time').innerHTML = `${primary.h}:${primary.m}<span class="clock-seconds">:${primary.s}</span>`;
    document.getElementById('clock-date').textContent = `${days[now.getDay()]}, ${now.getDate()} ${months[now.getMonth()]} ${now.getFullYear()}`;
    document.getElementById('clock-secondary').textContent = `${secondary.h}:${secondary.m}`;
    document.getElementById('secondary-label').textContent = secondaryLabel;
    const h = now.getHours();
    if (h !== _lastSceneHour) { _lastSceneHour = h; updateClockScene(h); }
}

function updateClockScene(h) {
    const el = document.getElementById('clock-scene');
    if (!el) return;
    const starDots = Array.from({length:16}, (_,i) => {
        const x = 12 + ((i*71)%256), y = 4 + ((i*31)%32), r = 0.9+(i%3)*0.6, d = (i*0.28)%2.5;
        return `<circle cx="${x}" cy="${y}" r="${r}" fill="white" opacity="0.65" style="animation:wxSunPulse ${1.4+d}s ease-in-out ${d}s infinite"/>`;
    }).join('');
    if (h >= 6 && h < 12) { // Sabah
        el.innerHTML = `<svg width="100%" height="44" viewBox="0 0 280 44" preserveAspectRatio="none">
            <defs><linearGradient id="csMorn" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#fed7aa" stop-opacity="0.35"/><stop offset="100%" stop-color="#fde68a" stop-opacity="0.1"/></linearGradient></defs>
            <rect width="280" height="44" fill="url(#csMorn)" rx="10"/>
            <line x1="0" y1="36" x2="280" y2="36" stroke="#fed7aa" stroke-width="0.8" opacity="0.35"/>
            <g transform="translate(140,36)">
                <circle cx="0" cy="-9" r="13" fill="#f97316" opacity="0.88"/>
                <g style="animation:wxSunSpin 18s linear infinite;transform-origin:0px -9px">
                    ${[0,36,72,108,144,180,216,252,288,324].map(a=>{const c=Math.cos(a*Math.PI/180),s=Math.sin(a*Math.PI/180);return `<line x1="${16*c}" y1="${16*s-9}" x2="${22*c}" y2="${22*s-9}" stroke="#fb923c" stroke-width="2" stroke-linecap="round" opacity="0.7"/>`;}).join('')}
                </g>
            </g>
            <g opacity="0.5" style="animation:wxFloat1 8s ease-in-out infinite"><ellipse cx="44" cy="20" rx="22" ry="9" fill="#fed7aa"/><ellipse cx="28" cy="23" rx="14" ry="8" fill="#fed7aa"/><ellipse cx="58" cy="23" rx="12" ry="7" fill="#fed7aa"/></g>
            <g opacity="0.38" style="animation:wxFloat2 10s ease-in-out infinite"><ellipse cx="228" cy="17" rx="20" ry="8" fill="#fed7aa"/><ellipse cx="212" cy="20" rx="13" ry="7" fill="#fed7aa"/><ellipse cx="244" cy="20" rx="11" ry="6" fill="#fed7aa"/></g>
        </svg>`;
    } else if (h >= 12 && h < 17) { // Öğle
        el.innerHTML = `<svg width="100%" height="44" viewBox="0 0 280 44" preserveAspectRatio="none">
            <defs>
                <radialGradient id="csDayGlow" cx="84%" cy="50%" r="40%"><stop offset="0%" stop-color="#fbbf24" stop-opacity="0.3"/><stop offset="100%" stop-color="#fbbf24" stop-opacity="0"/></radialGradient>
                <linearGradient id="csDay" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#3b82f6" stop-opacity="0.14"/><stop offset="100%" stop-color="#60a5fa" stop-opacity="0.04"/></linearGradient>
            </defs>
            <rect width="280" height="44" fill="url(#csDay)" rx="10"/>
            <rect width="280" height="44" fill="url(#csDayGlow)" rx="10"/>
            <g transform="translate(238,22)">
                <g style="animation:wxSunSpin 22s linear infinite;transform-origin:0px 0px">
                    ${[0,40,80,120,160,200,240,280,320].map(a=>{const c=Math.cos(a*Math.PI/180),s=Math.sin(a*Math.PI/180);return `<line x1="${17*c}" y1="${17*s}" x2="${25*c}" y2="${25*s}" stroke="#fbbf24" stroke-width="2.5" stroke-linecap="round"/>`;}).join('')}
                </g>
                <circle cx="0" cy="0" r="13" fill="#fbbf24" style="animation:wxSunPulse 3.5s ease-in-out infinite"/>
                <circle cx="0" cy="0" r="9" fill="#fde68a"/>
            </g>
            <g opacity="0.5" style="animation:wxFloat1 7s ease-in-out infinite"><ellipse cx="70" cy="22" rx="30" ry="11" fill="#e2e8f0"/><ellipse cx="48" cy="26" rx="19" ry="10" fill="#e2e8f0"/><ellipse cx="90" cy="26" rx="17" ry="9" fill="#e2e8f0"/></g>
        </svg>`;
    } else if (h >= 17 && h < 20) { // Akşam
        el.innerHTML = `<svg width="100%" height="44" viewBox="0 0 280 44" preserveAspectRatio="none">
            <defs><linearGradient id="csSun" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#f97316" stop-opacity="0.3"/><stop offset="50%" stop-color="#ec4899" stop-opacity="0.18"/><stop offset="100%" stop-color="#7c3aed" stop-opacity="0.12"/></linearGradient></defs>
            <rect width="280" height="44" fill="url(#csSun)" rx="10"/>
            <line x1="0" y1="36" x2="280" y2="36" stroke="#f97316" stroke-width="0.8" opacity="0.3"/>
            <ellipse cx="28" cy="36" rx="16" ry="7" fill="#f97316" opacity="0.4"/>
            <circle cx="28" cy="32" r="12" fill="#f97316" opacity="0.82"/>
            ${[320,350,20,50,80].map(a=>{const c=Math.cos(a*Math.PI/180),s=Math.sin(a*Math.PI/180);return `<line x1="${28+15*c}" y1="${32+15*s}" x2="${28+22*c}" y2="${32+22*s}" stroke="#fb923c" stroke-width="2" stroke-linecap="round" opacity="0.55"/>`;}).join('')}
            <g opacity="0.6" style="animation:wxFloat2 9s ease-in-out infinite"><ellipse cx="162" cy="18" rx="38" ry="12" fill="#fed7aa"/><ellipse cx="136" cy="22" rx="22" ry="10" fill="#fed7aa"/><ellipse cx="186" cy="22" rx="20" ry="9" fill="#fdba74"/></g>
        </svg>`;
    } else { // Gece
        el.innerHTML = `<svg width="100%" height="44" viewBox="0 0 280 44" preserveAspectRatio="none">
            <defs>
                <radialGradient id="csMoonGlow" cx="86%" cy="50%" r="30%"><stop offset="0%" stop-color="#c4b5fd" stop-opacity="0.28"/><stop offset="100%" stop-color="#c4b5fd" stop-opacity="0"/></radialGradient>
                <linearGradient id="csNight" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#1e1b4b" stop-opacity="0.45"/><stop offset="100%" stop-color="#1e1b4b" stop-opacity="0.1"/></linearGradient>
            </defs>
            <rect width="280" height="44" fill="url(#csNight)" rx="10"/>
            <rect width="280" height="44" fill="url(#csMoonGlow)" rx="10"/>
            ${starDots}
            <circle cx="242" cy="22" r="13" fill="#e2e8f0" opacity="0.92"/>
            <circle cx="249" cy="18" r="10" fill="#1e293b" opacity="0.88"/>
            <circle cx="234" cy="26" r="1.8" fill="#cbd5e1" opacity="0.45"/>
            <circle cx="244" cy="30" r="1.4" fill="#cbd5e1" opacity="0.38"/>
            <circle cx="238" cy="17" r="1.1" fill="#cbd5e1" opacity="0.38"/>
        </svg>`;
    }
}

function swapClocks() {
    [primaryTZ, secondaryTZ] = [secondaryTZ, primaryTZ];
    [primaryLabel, secondaryLabel] = [secondaryLabel, primaryLabel];
    updateClock();
}

function toggleClockSettings() {
    const panel = document.getElementById('clock-settings-panel');
    const isOpen = panel.classList.toggle('open');
    if (isOpen) {
        document.getElementById('tz1-label').value = primaryLabel;
        document.getElementById('tz2-label').value = secondaryLabel;
        document.getElementById('tz1-zone').value = primaryTZ;
        document.getElementById('tz2-zone').value = secondaryTZ;
    }
}

function saveClockSettings() {
    const label1 = document.getElementById('tz1-label').value.trim() || 'Saat 1';
    const tz1    = document.getElementById('tz1-zone').value;
    const label2 = document.getElementById('tz2-label').value.trim() || 'Saat 2';
    const tz2    = document.getElementById('tz2-zone').value;
    primaryTZ = tz1; primaryLabel = label1;
    secondaryTZ = tz2; secondaryLabel = label2;
    localStorage.setItem('clock_settings', JSON.stringify({ tz1, label1, tz2, label2 }));
    document.getElementById('clock-settings-panel').classList.remove('open');
    updateClock();
    showToast('Saat ayarları kaydedildi', 'success');
}

// ── Greeting ───────────────────────────────────────────────────────────
function updateGreeting() {
    const h = new Date().getHours();
    // Masa lambasının rengi/yönü günün saatine göre (desk.css → data-phase)
    document.documentElement.dataset.phase =
        h >= 6 && h < 12 ? 'morning' : h >= 12 && h < 17 ? 'day' : h >= 17 && h < 20 ? 'evening' : 'night';
    let greeting, sub;
    if (h < 6)       { greeting = 'İyi geceler'; sub = 'Geç saatlere kadar mı çalışıyorsun? 🌙'; }
    else if (h < 12) { greeting = 'Günaydın';    sub = 'Yeni bir gün, yeni fırsatlar ☀️'; }
    else if (h < 18) { greeting = 'İyi öğlenler'; sub = 'Bugün neler yapacaksın? 🚀'; }
    else             { greeting = 'İyi akşamlar'; sub = 'Harika bir akşam geçir ✨'; }
    // Yalnızca baştaki metni değiştir; <span> içindeki adı sunucu yazdı
    document.getElementById('greeting-text').firstChild.nodeValue = `${greeting}, `;
    document.getElementById('greeting-sub').textContent = sub;
}

// ── Weather ────────────────────────────────────────────────────────────
// Sahneler: sunny, partly, cloudy, foggy, rainy, snowy, stormy × gündüz/gece.
// Her sahne gökyüzü gradyanı + tepe silüeti + katmanlı (paralaks) bulutlar.
const WX_SKY = {
    day:   { sunny: ['#4f9fe6', '#bfe1f7'], partly: ['#5d9fd8', '#c6dff0'], cloudy: ['#7f97ad', '#c4d0db'],
             foggy: ['#9aa4ad', '#d5d9dd'], rainy: ['#55667a', '#8f9cab'], snowy: ['#93a9bf', '#e1e9f1'], stormy: ['#262a40', '#4b4f69'] },
    night: { sunny: ['#0b1030', '#2b2456'], partly: ['#0e1332', '#2a2650'], cloudy: ['#141a2e', '#2d3248'],
             foggy: ['#1c2130', '#3a3f4e'], rainy: ['#10152a', '#2a2f45'], snowy: ['#18203a', '#3a4462'], stormy: ['#0c0e1e', '#262a40'] },
};

// Bulut yolu: ~ (3..90, -12..42) kutusunda yumuşak, kabarık bir bulut
const CLOUD_D = 'M18 42H74A14 14 0 0 0 76 14A20 20 0 0 0 40 8A16 16 0 0 0 14 20A11 11 0 0 0 18 42Z';
function wxCloud(x, y, s, shade, anim = '') {
    const fill = { light: 'url(#wxCl)', mid: 'url(#wxCm)', dark: 'url(#wxCd)' }[shade];
    return `<g style="${anim}"><g transform="translate(${x} ${y}) scale(${s})">
        <path d="${CLOUD_D}" fill="${fill}" filter="url(#wxSh)"/>
        <path d="M20 20A11 11 0 0 1 36 12" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="2.2" stroke-linecap="round"/>
    </g></g>`;
}

function wxSun(cx, cy, r, spin = true) {
    const rays = Array.from({ length: 12 }, (_, i) => {
        const a = i * 30 * Math.PI / 180, r1 = r + 6, r2 = r + (i % 2 ? 11 : 16);
        return `<line x1="${(r1 * Math.cos(a)).toFixed(1)}" y1="${(r1 * Math.sin(a)).toFixed(1)}" x2="${(r2 * Math.cos(a)).toFixed(1)}" y2="${(r2 * Math.sin(a)).toFixed(1)}"/>`;
    }).join('');
    return `<g transform="translate(${cx} ${cy})">
        <circle r="${r * 3}" fill="url(#wxSunGlow)" style="animation:wxSunGlow 4s ease-in-out infinite"/>
        <g stroke="#ffd36b" stroke-width="2.6" stroke-linecap="round" opacity=".85" style="${spin ? 'animation:wxSunSpin 40s linear infinite;' : ''}transform-origin:0 0">${rays}</g>
        <circle r="${r}" fill="url(#wxSunCore)"/>
    </g>`;
}

function wxMoon(cx, cy, r) {
    return `<g transform="translate(${cx} ${cy})">
        <circle r="${r * 2.8}" fill="url(#wxMoonGlow)" style="animation:wxSunGlow 5s ease-in-out infinite"/>
        <circle r="${r}" fill="#efe9dc" mask="url(#wxMoonMask)"/>
        <circle cx="${-r * .35}" cy="${-r * .1}" r="${r * .16}" fill="#d6cdbb" opacity=".8"/>
        <circle cx="${-r * .05}" cy="${r * .45}" r="${r * .1}" fill="#d6cdbb" opacity=".7"/>
    </g>`;
}

function wxStars(n, maxY) {
    return Array.from({ length: n }, (_, i) => {
        const x = (i * 53 + 17) % 236 + 2, y = (i * 29 + 7) % maxY + 3, r = .6 + (i % 3) * .45, d = (i * .37) % 3;
        return `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" style="animation:wxStarTwinkle ${2 + (i % 4) * .6}s ease-in-out ${d.toFixed(2)}s infinite"/>`;
    }).join('');
}

function wxRain(n, heavy) {
    return Array.from({ length: n }, (_, i) => {
        const x = 14 + (i * 211) % 226, len = heavy ? 12 + (i % 3) * 3 : 8 + (i % 3) * 3;
        const dur = ((heavy ? .5 : .75) + (i % 5) * .08).toFixed(2), delay = ((i * .13) % 1.1).toFixed(2);
        return `<line x1="${x}" y1="58" x2="${x - 4}" y2="${58 + len}" stroke="#bcd9ff" stroke-width="${heavy ? 1.8 : 1.4}" stroke-linecap="round" opacity="${(.45 + (i % 3) * .15).toFixed(2)}"
            style="animation:wxRainFall ${dur}s linear ${delay}s infinite"/>`;
    }).join('');
}

function wxSnow(n) {
    return Array.from({ length: n }, (_, i) => {
        const x = 10 + (i * 197) % 224, r = 1.4 + (i % 3) * .8;
        const dur = (3.2 + (i % 5) * .7).toFixed(1), delay = ((i * .41) % 3.5).toFixed(2);
        return `<circle cx="${x}" cy="52" r="${r.toFixed(1)}" fill="#fff" opacity="${(.7 + (i % 3) * .1).toFixed(2)}"
            style="animation:wxSnowFall ${dur}s linear -${delay}s infinite"/>`;
    }).join('');
}

function wxDefs(type, isDay) {
    const [top, bottom] = WX_SKY[isDay ? 'day' : 'night'][type];
    return `<defs>
        <linearGradient id="wxSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient>
        <linearGradient id="wxCl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#d9e2ec"/></linearGradient>
        <linearGradient id="wxCm" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c9d3de"/><stop offset="1" stop-color="#8d9bab"/></linearGradient>
        <linearGradient id="wxCd" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6d7486"/><stop offset="1" stop-color="#383d4f"/></linearGradient>
        <radialGradient id="wxSunCore"><stop offset="0" stop-color="#fff6c9"/><stop offset=".55" stop-color="#ffd35a"/><stop offset="1" stop-color="#f5a623"/></radialGradient>
        <radialGradient id="wxSunGlow"><stop offset="0" stop-color="#ffe08a" stop-opacity=".55"/><stop offset="1" stop-color="#ffe08a" stop-opacity="0"/></radialGradient>
        <radialGradient id="wxMoonGlow"><stop offset="0" stop-color="#d9d2ff" stop-opacity=".35"/><stop offset="1" stop-color="#d9d2ff" stop-opacity="0"/></radialGradient>
        <mask id="wxMoonMask"><rect x="-50" y="-50" width="100" height="100" fill="#fff"/><circle cx="7" cy="-6" r="12" fill="#000"/></mask>
        <filter id="wxSh" x="-20%" y="-20%" width="140%" height="160%"><feDropShadow dx="0" dy="3" stdDeviation="2.5" flood-color="#000" flood-opacity=".22"/></filter>
        <filter id="wxBlur"><feGaussianBlur stdDeviation="3"/></filter>
    </defs>`;
}

function wxHills(type, isDay) {
    const snow = type === 'snowy';
    const back = snow ? '#e9eff5' : isDay ? '#3e5a4c' : '#141826';
    const front = snow ? '#ffffff' : isDay ? '#2f4a3d' : '#0d101b';
    return `<path d="M0 112 Q40 96 82 106 T164 102 T240 104 V130 H0Z" fill="${back}" opacity="${snow ? .9 : .75}"/>
            <path d="M0 120 Q55 106 112 117 T240 114 V130 H0Z" fill="${front}" opacity="${snow ? 1 : .9}"/>`;
}

function renderWeatherAnim(type, isDay = true) {
    const el = document.getElementById('weather-anim');
    if (!WX_SKY.day[type]) type = 'cloudy';
    const drift = (s, d = 0, dir = 1) => `animation:${dir > 0 ? 'wxFloat1' : 'wxFloat2'} ${s}s ease-in-out ${d}s infinite`;
    let scene = '';

    if (type === 'sunny') {
        scene = isDay
            ? wxSun(168, 44, 17) + wxCloud(18, 52, .55, 'light', drift(11))
            : wxStars(26, 80) + wxMoon(170, 40, 15) + wxCloud(20, 60, .5, 'dark', drift(13));
    } else if (type === 'partly') {
        scene = (isDay ? wxSun(150, 40, 15) : wxStars(18, 70) + wxMoon(152, 36, 13))
            + wxCloud(118, 38, .95, isDay ? 'light' : 'mid', drift(9))
            + wxCloud(18, 58, .6, isDay ? 'light' : 'dark', drift(12, 1, -1));
    } else if (type === 'cloudy') {
        scene = wxCloud(140, 30, .8, 'mid', drift(14, 0, -1))
            + wxCloud(10, 34, .9, isDay ? 'mid' : 'dark', drift(12, 2))
            + wxCloud(70, 52, 1.05, isDay ? 'light' : 'mid', drift(9, .5));
    } else if (type === 'foggy') {
        const bands = [40, 58, 76, 94].map((y, i) =>
            `<rect x="${-40 + (i % 2) * 30}" y="${y}" width="${230 - i * 12}" height="10" rx="5" fill="#fff" opacity="${(.22 + i * .07).toFixed(2)}" filter="url(#wxBlur)" style="${drift(8 + i * 2, i * .7, i % 2 ? -1 : 1)}"/>`
        ).join('');
        scene = (isDay ? wxSun(170, 34, 12, false) : wxMoon(170, 32, 11)) + `<g opacity=".9">${bands}</g>`;
    } else if (type === 'rainy') {
        scene = wxRain(22, false)
            + wxCloud(118, 16, .95, 'dark', drift(10, 0, -1))
            + wxCloud(8, 22, 1.1, 'mid', drift(12, 1));
    } else if (type === 'snowy') {
        scene = wxSnow(26)
            + wxCloud(120, 14, .9, isDay ? 'light' : 'mid', drift(13, 0, -1))
            + wxCloud(10, 20, 1.05, isDay ? 'mid' : 'dark', drift(11, 1));
    } else if (type === 'stormy') {
        scene = `<rect width="240" height="130" fill="#e8e3ff" opacity="0" style="animation:wxStormFlash 4.2s ease-in-out infinite"/>`
            + wxRain(28, true)
            + `<g style="animation:wxFlash 4.2s ease-in-out infinite">
                <path d="M128 48 L114 74 L125 74 L111 100" fill="none" stroke="#ffe27a" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" filter="url(#wxBlur)"/>
                <path d="M128 48 L114 74 L125 74 L111 100" fill="none" stroke="#fffbe6" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
               </g>`
            + wxCloud(120, 12, 1, 'dark', drift(8, 0, -1))
            + wxCloud(4, 18, 1.15, 'dark', drift(10, .8));
    }

    el.className = `weather-anim wx-${type} ${isDay ? 'is-day' : 'is-night'}`;
    el.innerHTML = `<svg viewBox="0 0 240 130" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Hava durumu sahnesi">
        ${wxDefs(type, isDay)}
        <rect width="240" height="130" fill="url(#wxSky)"/>
        ${scene}
        ${wxHills(type, isDay)}
    </svg>`;
}

// Başlıktaki küçük ikon: sahnenin durağan, sade hali
function wxIcon(type, isDay) {
    const sun = `<circle cx="20" cy="18" r="9" fill="#ffc94a"/><g stroke="#ffc94a" stroke-width="2.4" stroke-linecap="round">${
        [0, 45, 90, 135, 180, 225, 270, 315].map(a => { const c = Math.cos(a * Math.PI / 180), s = Math.sin(a * Math.PI / 180); return `<line x1="${(20 + 12 * c).toFixed(1)}" y1="${(18 + 12 * s).toFixed(1)}" x2="${(20 + 16 * c).toFixed(1)}" y2="${(18 + 16 * s).toFixed(1)}"/>`; }).join('')}</g>`;
    const moon = `<path d="M24 6a12 12 0 1 0 10 18a10 10 0 0 1 -10 -18z" fill="#efe9dc"/>`;
    const cloud = (fill, y = 0) => `<g transform="translate(6 ${14 + y}) scale(.46)"><path d="${CLOUD_D}" fill="${fill}"/></g>`;
    const drops = (c) => [14, 24, 34].map(x => `<line x1="${x}" y1="40" x2="${x - 3}" y2="48" stroke="${c}" stroke-width="2.4" stroke-linecap="round"/>`).join('');
    const sky = isDay ? sun : moon;
    const body = {
        sunny: sky,
        partly: sky + cloud('#e6ecf2', 6),
        cloudy: cloud('#aab6c3', -4) + cloud('#e6ecf2', 6),
        foggy: [26, 34, 42].map((y, i) => `<rect x="${6 + i * 3}" y="${y}" width="${38 - i * 6}" height="4" rx="2" fill="#c9d1d9" opacity="${.9 - i * .15}"/>`).join('') + cloud('#e6ecf2', -8),
        rainy: cloud('#9aa7b6', 0) + drops('#8ec5ff'),
        snowy: cloud('#e6ecf2', 0) + [14, 24, 34].map(x => `<circle cx="${x}" cy="45" r="2.4" fill="#fff"/>`).join(''),
        stormy: cloud('#6d7486', 0) + `<path d="M26 34 L19 46 L25 46 L20 56" fill="none" stroke="#ffd94a" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`,
    }[type] || cloud('#e6ecf2');
    return `<svg viewBox="0 0 48 58" aria-hidden="true">${body}</svg>`;
}

// WMO kodu → [açıklama, sahne tipi]
const WMO_MAP = {
    0:  ['Açık', 'sunny'],
    1:  ['Az bulutlu', 'partly'], 2: ['Parçalı bulutlu', 'partly'], 3: ['Kapalı', 'cloudy'],
    45: ['Sisli', 'foggy'], 48: ['Kırağılı sis', 'foggy'],
    51: ['Çisenti', 'rainy'], 53: ['Çisenti', 'rainy'], 55: ['Yoğun çisenti', 'rainy'],
    56: ['Donan çisenti', 'rainy'], 57: ['Donan çisenti', 'rainy'],
    61: ['Hafif yağmur', 'rainy'], 63: ['Yağmurlu', 'rainy'], 65: ['Şiddetli yağmur', 'rainy'],
    66: ['Donan yağmur', 'rainy'], 67: ['Donan yağmur', 'rainy'],
    71: ['Hafif kar', 'snowy'], 73: ['Karlı', 'snowy'], 75: ['Yoğun kar', 'snowy'], 77: ['Kar taneleri', 'snowy'],
    80: ['Sağanak', 'rainy'], 81: ['Sağanak', 'rainy'], 82: ['Şiddetli sağanak', 'rainy'],
    85: ['Kar sağanağı', 'snowy'], 86: ['Kar sağanağı', 'snowy'],
    95: ['Fırtınalı', 'stormy'], 96: ['Dolu', 'stormy'], 99: ['Dolu', 'stormy'],
};

async function fetchWeather(city) {
    try {
        // Geocode
        const geoRes = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=tr&format=json`);
        const geoData = await geoRes.json();
        if (!geoData.results || !geoData.results.length) throw new Error('Şehir bulunamadı');
        const { latitude, longitude, name } = geoData.results[0];

        // Weather (is_day: şehrin kendi gündüz/gece durumu)
        const wxRes = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code,is_day&wind_speed_unit=kmh`);
        const wxData = await wxRes.json();
        const cur = wxData.current;
        const [desc, type] = WMO_MAP[cur.weather_code] || ['Parçalı bulutlu', 'partly'];
        const isDay = cur.is_day !== 0;

        document.getElementById('weather-icon').innerHTML = wxIcon(type, isDay);
        document.getElementById('weather-temp').textContent = `${Math.round(cur.temperature_2m)}°C`;
        document.getElementById('weather-desc').textContent = `${name} — ${desc}`;
        document.getElementById('weather-humidity').textContent = `${cur.relative_humidity_2m}%`;
        document.getElementById('weather-wind').textContent = `${Math.round(cur.wind_speed_10m)} km/h`;
        document.getElementById('weather-feels').textContent = `${Math.round(cur.apparent_temperature)}°C`;
        renderWeatherAnim(type, isDay);
    } catch {
        document.getElementById('weather-desc').textContent = 'Hava bilgisi alınamadı';
        document.getElementById('weather-icon').textContent = '–';
    }
}

async function changeCity() {
    const city = document.getElementById('city-input').value.trim();
    if (!city) return;
    appData.city = city;
    fetchWeather(city);
    fetch('/api/city', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({city}) }).catch(() => {});
}

// ── Theme ──────────────────────────────────────────────────────────────
function applyTheme(theme) {
    if (!THEMES[theme]) theme = 'dark';
    document.documentElement.setAttribute('data-theme', theme);
    const btn = document.getElementById('theme-btn');
    btn.textContent = THEMES[theme].icon;
    const next = THEMES[THEMES[theme].next];
    btn.title = `Tema: ${THEMES[theme].name} — tıkla: ${next.name}`;
    btn.setAttribute('aria-label', btn.title);
    try { localStorage.setItem('dashboard_theme', theme); } catch {}
}

// Gece → Mor gece → Gündüz → Gece
const THEMES = {
    dark:   { name: 'Gece',     icon: '🌙', next: 'purple' },
    purple: { name: 'Mor gece', icon: '🔮', next: 'light' },
    light:  { name: 'Gündüz',   icon: '☀️', next: 'dark' },
};

async function toggleTheme() {
    const newTheme = (THEMES[appData.theme] || THEMES.dark).next;
    appData.theme = newTheme;
    applyTheme(newTheme);
    fetch('/api/theme', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ theme: newTheme }) }).catch(() => {});
}
