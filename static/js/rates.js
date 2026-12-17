// ── Rates ─────────────────────────────────────────────────────────────
const RATE_META = {
    'USD/TRY':    { icon: '💵', suffix: ' ₺' },
    'EUR/TRY':    { icon: '💶', suffix: ' ₺' },
    'GBP/TRY':    { icon: '💷', suffix: ' ₺' },
    'BTC/USD':    { icon: '₿',  suffix: ' $', crypto: true },
    'ETH/USD':    { icon: 'Ξ',  suffix: ' $', crypto: true },
    'Gram Altın': { icon: '🥇', suffix: ' ₺' },
};

function formatRate(key, val) {
    const meta = RATE_META[key] || { icon: '', suffix: '' };
    if (meta.crypto) return val.toLocaleString('en-US', { maximumFractionDigits: 0 });
    return val.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

let _prevRates = JSON.parse(localStorage.getItem('prevRates') || '{}');
let _eurCache = null, _eurCacheTs = 0;

async function fetchRates() {
    try {
        const res = await fetch('/api/rates');
        if (!res.ok) return;
        const data = await res.json();
        const order = ['USD/TRY', 'EUR/TRY', 'GBP/TRY', 'BTC/USD', 'ETH/USD', 'Gram Altın'];
        const list = document.getElementById('rates-list');
        list.innerHTML = order.filter(k => data[k] !== undefined).map(k => {
            const meta = RATE_META[k];
            const prev = _prevRates[k];
            let arrow = '';
            if (prev !== undefined && data[k] !== prev) {
                const dir = data[k] > prev ? 'up' : 'down';
                arrow = `<span class="rate-arrow ${dir}">${dir === 'up' ? '▲' : '▼'}</span>`;
            }
            return `
                <div class="rate-item">
                    <span class="rate-label">${meta.icon} ${k}</span>
                    <span class="rate-value">${formatRate(k, data[k])}${meta.suffix}${arrow}</span>
                </div>`;
        }).join('');
        _prevRates = { ...data };
        localStorage.setItem('prevRates', JSON.stringify(_prevRates));
        const now = new Date();
        const el = document.getElementById('rates-updated');
        if (el) el.textContent = `${now.getHours().toString().padStart(2,'0')}:${now.getMinutes().toString().padStart(2,'0')} güncellendi`;
    } catch {}
}

// ── EUR/TRY Historical Chart ────────────────────────────────────────────
async function fetchEurChart() {
    if (_eurCache && Date.now() - _eurCacheTs < 3600000) { renderEurChart(_eurCache); return; }
    try {
        const start = new Date(Date.now() - 35 * 864e5).toISOString().slice(0,10);
        const res = await fetch(`https://api.frankfurter.app/${start}..?from=EUR&to=TRY`);
        const data = await res.json();
        const vals = Object.entries(data.rates || {})
            .sort((a,b) => a[0].localeCompare(b[0]))
            .map(([d,r]) => ({ d, v: r.TRY }));
        if (vals.length < 2) return;
        _eurCache = vals; _eurCacheTs = Date.now();
        renderEurChart(vals);
    } catch { /* API hata - grafik gösterme */ }
}

function renderEurChart(vals) {
    const el = document.getElementById('rates-chart');
    if (!el || !vals || vals.length < 2) return;
    const W = 220, H = 68, px = 3, py = 5;
    const vs = vals.map(v => v.v);
    const min = Math.min(...vs), max = Math.max(...vs), range = max - min || 1;
    const last = vs[vs.length-1], first = vs[0];
    const pct = ((last - first) / first * 100).toFixed(1);
    const up = last >= first;
    const pctColor = up ? '#f87171' : '#34d399'; // EUR↑ = TRY zayıf = kötü

    const pts = vals.map((v,i) => ({
        x: px + (i / (vals.length-1)) * (W - px*2),
        y: py + (1 - (v.v - min) / range) * (H - py*2)
    }));

    // Catmull-Rom smooth path
    function smooth(p) {
        let d = `M${p[0].x.toFixed(1)},${p[0].y.toFixed(1)}`;
        for (let i=1; i<p.length; i++) {
            const p0=p[Math.max(0,i-2)], p1=p[i-1], p2=p[i], p3=p[Math.min(p.length-1,i+1)];
            const cp1x=p1.x+(p2.x-p0.x)/5, cp1y=p1.y+(p2.y-p0.y)/5;
            const cp2x=p2.x-(p3.x-p1.x)/5, cp2y=p2.y-(p3.y-p1.y)/5;
            d += ` C${cp1x.toFixed(1)},${cp1y.toFixed(1)} ${cp2x.toFixed(1)},${cp2y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`;
        }
        return d;
    }
    const line = smooth(pts);
    const lp = pts[pts.length-1];
    const fill = `${line} L${lp.x.toFixed(1)},${H} L${pts[0].x.toFixed(1)},${H} Z`;
    const pathLen = Math.round(W * 2.2);
    const minY = pts.reduce((a,b)=>a.y>b.y?a:b); // highest y = lowest val
    const maxY = pts.reduce((a,b)=>a.y<b.y?a:b); // lowest y = highest val

    el.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:5px">
        <span style="font-size:.72rem;font-weight:600;color:var(--accent);letter-spacing:.8px">💶 EUR / TRY</span>
        <span style="font-family:var(--font-mono);font-size:.82rem;color:var(--text-primary);font-weight:500">
            ${last.toLocaleString('tr-TR',{minimumFractionDigits:2,maximumFractionDigits:2})}
            <span style="font-size:.65rem;color:${pctColor};margin-left:2px">${up?'+':''}${pct}%</span>
        </span>
    </div>
    <svg width="100%" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" style="display:block;overflow:visible">
        <defs>
            <linearGradient id="eurFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" style="stop-color:var(--accent)" stop-opacity=".4"/>
                <stop offset="100%" style="stop-color:var(--accent)" stop-opacity="0"/>
            </linearGradient>
            <filter id="eurGlow"><feGaussianBlur stdDeviation="2.5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
        </defs>
        <path d="${fill}" fill="url(#eurFill)"/>
        <path d="${line}" fill="none" style="stroke:var(--accent)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"
              filter="url(#eurGlow)"
              style="stroke-dasharray:${pathLen};stroke-dashoffset:${pathLen};animation:eurDraw 1.8s cubic-bezier(.4,0,.2,1) forwards"/>
        <circle cx="${lp.x.toFixed(1)}" cy="${lp.y.toFixed(1)}" r="3.5" style="fill:var(--accent);animation:wxSunPulse 2s ease-in-out infinite"/>
        <text x="${maxY.x.toFixed(1)}" y="${(maxY.y-4).toFixed(1)}" font-size="7.5" style="fill:var(--text-secondary)" text-anchor="middle" opacity=".85">${max.toLocaleString('tr-TR',{minimumFractionDigits:1,maximumFractionDigits:1})}</text>
        <text x="${minY.x.toFixed(1)}" y="${(minY.y+10).toFixed(1)}" font-size="7.5" style="fill:var(--text-muted)" text-anchor="middle" opacity=".85">${min.toLocaleString('tr-TR',{minimumFractionDigits:1,maximumFractionDigits:1})}</text>
    </svg>
    <div style="display:flex;justify-content:space-between;margin-top:3px">
        <span style="font-size:.6rem;color:var(--text-muted)">${vals[0].d.slice(5)}</span>
        <span style="font-size:.6rem;color:var(--text-muted)">${vals.length} gün</span>
        <span style="font-size:.6rem;color:var(--text-muted)">${vals[vals.length-1].d.slice(5)}</span>
    </div>`;
}
