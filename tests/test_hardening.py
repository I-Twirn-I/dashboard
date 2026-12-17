import os, sys, json, time, importlib, urllib.error
import tempfile
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.environ.pop('DATABASE_URL', None)   # asla canli veritabanina dokunma
os.chdir(tempfile.mkdtemp(prefix='dashtest-'))   # bos SQLite burada olusur
if os.path.exists('dashboard.db'):
    os.remove('dashboard.db')
os.environ.pop('SECRET_KEY', None)
sys.path.insert(0, ROOT)
import app as A

A.app.config['TESTING'] = True
ok = lambda cond, msg: print(('OK  ' if cond else 'FAIL') + ' ' + msg) or cond
Q = A.SECURITY_QUESTIONS[0]

c = A.app.test_client()
c.post('/register', data=dict(username='veli', email='v@x.com', password='uzunsifre1', security_question=Q, security_answer='x'))

# ── Kilit veritabanında: yeni bir sunucu kopyası da görür ─────────────────────
for _ in range(5):
    c.post('/login', data=dict(username='veli', password='yanlis'))
with A.Db() as db:
    n = db.execute("SELECT COUNT(*) AS n FROM login_failures WHERE fkey = 'login:veli'").fetchone()['n']
ok(n == 5, f'hatalı denemeler veritabanına yazıldı ({n})')

A = importlib.reload(A)          # Vercel'de yeni bir kopyanın soğuk başlaması gibi
A.app.config['TESTING'] = True
c2 = A.app.test_client()
r = c2.post('/login', data=dict(username='veli', password='uzunsifre1'))
ok(r.status_code == 200 and 'Çok fazla hatalı deneme' in r.get_data(as_text=True), 'kilit yeni kopyada da geçerli')

# Kullanıcı adı büyük/küçük harfle kilit aşılamıyor
r = c2.post('/login', data=dict(username='VELI', password='uzunsifre1'))
ok('Çok fazla hatalı deneme' in r.get_data(as_text=True), 'büyük harfli kullanıcı adıyla kilit aşılamıyor')

# Süresi geçen denemeler sayılmıyor ve süpürülüyor
with A.Db() as db:
    db.execute("UPDATE login_failures SET ts = ? WHERE fkey = 'login:veli'", (time.time() - 16 * 60,))
    db.commit()
ok(A._failures('login:veli', A.LOGIN_WINDOW) == 0, '15 dakikadan eski denemeler sayılmıyor')
r = c2.post('/login', data=dict(username='veli', password='uzunsifre1'))
ok(r.status_code == 302, 'süre dolunca doğru şifreyle giriş')
A._record_failure('baska')
with A.Db() as db:
    db.execute("UPDATE login_failures SET ts = ? WHERE fkey = 'baska'", (time.time() - 3 * 3600,))
    db.commit()
A._record_failure('tetik')
with A.Db() as db:
    left = db.execute("SELECT COUNT(*) AS n FROM login_failures WHERE fkey = 'baska'").fetchone()['n']
ok(left == 0, 'çok eski kayıtlar tablodan siliniyor')
ok(A._failures('tetik', 60) == 1, 'yeni kayıt duruyor')
A._clear_failures('tetik')
ok(A._failures('tetik', 60) == 0, 'başarılı girişte sayaç temizleniyor')

# ── Spotify: jeton hep reddedilirse sonsuz döngü yok ──────────────────────────
with A.Db() as db:
    db.execute("UPDATE users SET spotify_access_token = 'eski', spotify_refresh_token = 'yenileme' WHERE username = 'veli'")
    db.commit()
calls = {'n': 0}
real_urlopen = A.urllib.request.urlopen
def fake_urlopen(req, *a, **kw):
    calls['n'] += 1
    ok('timeout' in kw, f'istek zaman aşımıyla gönderiliyor ({req.full_url.split("/")[2]})') if calls['n'] <= 2 else None
    if 'api.spotify.com' in req.full_url:
        raise urllib.error.HTTPError(req.full_url, 401, 'no', {}, None)
    class R:
        status = 200
        def __enter__(s): return s
        def __exit__(s, *x): pass
        def read(s): return json.dumps({'access_token': 'yeni'}).encode()
    return R()
A.urllib.request.urlopen = fake_urlopen
try:
    j = c2.get('/api/spotify').get_json()
finally:
    A.urllib.request.urlopen = real_urlopen
ok(j == {'connected': False} and calls['n'] == 3, f'401 → bir kez yenile, yine 401 → bağlantı kesildi ({calls["n"]} istek)')
with A.Db() as db:
    tok = db.execute("SELECT spotify_access_token AS t FROM users WHERE username = 'veli'").fetchone()['t']
ok(tok == '', 'bozuk jeton temizlendi')

# Spotify geri dönüşünde hata 500 değil, anlaşılır mesaj
with c2.session_transaction() as s:
    s['spotify_state'] = 'abc'
def boom(*a, **kw): raise OSError('ağ yok')
A.urllib.request.urlopen = boom
try:
    r = c2.get('/callback?code=x&state=abc')
finally:
    A.urllib.request.urlopen = real_urlopen
ok(r.status_code == 502 and 'Spotify' in r.get_data(as_text=True), 'Spotify yanıt vermezse anlaşılır hata (502)')

# ── Hava durumu: şehir adı sınırlı ────────────────────────────────────────────
seen = []
A.fetch_weather_openmeteo = lambda city: seen.append(city) or {'city': city}
r = c2.get('/api/weather?city=' + 'a' * 5000)
ok(len(seen[-1]) == 80, f'şehir adı 80 karakterle sınırlı ({len(seen[-1])})')
c2.get('/api/weather?city=')
ok(seen[-1] == 'Istanbul', 'boş şehir → Istanbul')

# ── Çerezler Vercel'de güvenli ────────────────────────────────────────────────
os.environ['VERCEL'] = '1'
A = importlib.reload(A)
ok(A.app.config['SESSION_COOKIE_SECURE'] and A.app.config['REMEMBER_COOKIE_SECURE'], "VERCEL ortamında çerezler yalnızca https")
os.environ.pop('VERCEL')
