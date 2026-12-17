import os, sys, json, datetime
import tempfile
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.environ.pop('DATABASE_URL', None)   # asla canli veritabanina dokunma
os.chdir(tempfile.mkdtemp(prefix='dashtest-'))   # bos SQLite burada olusur
if os.path.exists('dashboard.db'):
    os.remove('dashboard.db')
sys.path.insert(0, ROOT)
import app as A

A.app.config['TESTING'] = True
results = []
def ok(cond, msg):
    results.append(bool(cond)); print(('OK  ' if cond else 'FAIL') + ' ' + msg)

Q = A.SECURITY_QUESTIONS[0]
c = A.app.test_client()
c.post('/register', data=dict(username='kuzey', email='k@x.com', password='uzunsifre1', security_question=Q, security_answer='a'))
c.post('/login', data=dict(username='kuzey', password='uzunsifre1'))
today = datetime.date.today().isoformat()

# Görev + pomodoro bağlantısı
c.post('/api/todos', json={'text': 'Sunum hazırla'})
c.post('/api/todos', json={'text': 'Kitap oku'})
r = c.post('/api/pomodoro/session', json={'date': today, 'todo_id': 1}).get_json()
ok(isinstance(r, dict) and 'pomo_log' in r and 'todos' in r, 'todo_id ile seans → pomo_log + todos döner')
t1 = [t for t in r['todos'] if t['id'] == 1][0]
ok(t1.get('mins') == 25 and r['pomo_log'][today]['s'] == 1, 'göreve 25 dk yazıldı, günlük log da arttı')
c.post('/api/pomodoro/session', json={'date': today, 'todo_id': 1})
ok([t for t in c.get('/api/data').get_json()['todos'] if t['id'] == 1][0]['mins'] == 50, 'ikinci seans → 50 dk')
r = c.post('/api/pomodoro/session', json={'date': today}).get_json()
ok(today in r and 'todos' not in r, 'görevsiz seans eski biçimde (yalnız pomo_log) döner')
r = c.post('/api/pomodoro/session', json={'date': today, 'todo_id': 999}).get_json()
ok(all('mins' not in t or t['id'] == 1 for t in r['todos']), 'olmayan görev id → hiçbir göreve yazılmaz')
r = c.post('/api/pomodoro/session', json={'date': today, 'todo_id': '1'}).get_json()
ok(today in r, 'metin todo_id yok sayılır')
r = c.post('/api/pomodoro/session', json={'date': today, 'todo_id': True}).get_json()
ok(today in r, 'bool todo_id yok sayılır')

# Görev bitiş günü
yday = (datetime.date.today() - datetime.timedelta(days=1)).isoformat()
todos = c.post('/api/todos/2/toggle', json={'date': yday}).get_json()
ok([t for t in todos if t['id'] == 2][0].get('done_at') == yday, 'görev bitince done_at = istemci tarihi')
todos = c.post('/api/todos/2/toggle', json={'date': yday}).get_json()
ok('done_at' not in [t for t in todos if t['id'] == 2][0], 'geri alınınca done_at silinir')
todos = c.post('/api/todos/2/toggle').get_json()
ok([t for t in todos if t['id'] == 2][0].get('done_at') == today, 'tarih yoksa bugün')

# Yedek
r = c.get('/api/export')
body = json.loads(r.get_data(as_text=True))
ok(r.status_code == 200 and 'attachment' in r.headers.get('Content-Disposition', ''), 'yedek dosya olarak iniyor: ' + r.headers.get('Content-Disposition', ''))
ok(body['username'] == 'kuzey' and body['data']['todos'][0]['text'] == 'Sunum hazırla', 'yedekte kullanıcının verisi var')
raw = r.get_data(as_text=True).lower()
ok('password' not in raw and 'security' not in raw and 'spotify_access' not in raw, 'yedekte şifre / güvenlik cevabı / jeton yok')
ok(A.app.test_client().get('/api/export').status_code in (302, 401), 'girişsiz yedek alınamaz')

# PWA
anon = A.app.test_client()
m = anon.get('/manifest.webmanifest')
mj = json.loads(m.get_data(as_text=True))
ok(m.status_code == 200 and m.mimetype == 'application/manifest+json', 'manifest girişsiz açılıyor, doğru tür')
ok(mj['start_url'] == '/' and mj['display'] == 'standalone' and len(mj['icons']) == 3, 'manifest alanları')
for ic in mj['icons']:
    ok(anon.get(ic['src']).status_code == 200, 'simge var: ' + ic['src'])
sw = anon.get('/sw.js')
ok(sw.status_code == 200 and 'javascript' in sw.mimetype and sw.headers.get('Service-Worker-Allowed') == '/', 'sw.js kökten, doğru başlıklarla')
ok('/api' in sw.get_data(as_text=True) and "cache.put" in sw.get_data(as_text=True), 'sw yalnız statik dosyaları önbelleğe alıyor')

# Sayfalar
page = c.get('/').get_data(as_text=True)
ok('manifest.webmanifest' in page and 'install-btn' in page and 'week-summary' in page and 'pomo-task' in page and 'music-glow' in page, 'dashboard yeni öğeleri içeriyor')
lp = anon.get('/login').get_data(as_text=True)
ok('dataset.phase' in lp and 'login-sub' in lp and 'manifest.webmanifest' in lp, 'giriş sayfası saate uyuyor + manifest')

print(f'\n{sum(results)}/{len(results)} geçti')
