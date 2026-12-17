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
c = A.app.test_client()
ok = lambda cond, msg: print(('OK  ' if cond else 'FAIL') + ' ' + msg) or cond

r = c.post('/register', data=dict(username='deneme', email='d@x.com', password='uzunsifre1', security_question=A.SECURITY_QUESTIONS[0], security_answer='a'))
ok(r.status_code == 302, 'kayıt')
r = c.post('/login', data=dict(username='deneme', password='uzunsifre1'))
ok(r.status_code == 302, 'giriş')

r = c.get('/')
html = r.get_data(as_text=True)
ok(r.status_code == 200 and 'desk.css' in html and 'habit-list' in html, 'ana sayfa + yeni kart')
r = c.get('/static/desk.css')
ok(r.status_code == 200 and b'desk-cal' in r.data, 'desk.css servis ediliyor')
r.close()

d = c.get('/api/data').get_json()
ok(d.get('pomo_log') == {} and d.get('habits') == [], 'varsayılan pomo_log/habits')

today = datetime.date.today()
r = c.post('/api/pomodoro/session', json={'date': today.isoformat()})
ok(r.get_json() == {today.isoformat(): {'s': 1, 'm': 25}}, 'pomodoro seans: ' + json.dumps(r.get_json()))
r = c.post('/api/pomodoro/session', json={'date': today.isoformat(), 'sessions': 3, 'minutes': 75})
ok(r.get_json()[today.isoformat()] == {'s': 4, 'm': 100}, 'pomodoro toplu taşıma')
r = c.post('/api/pomodoro/session', json={'date': '1999-01-01'})
ok('1999-01-01' not in r.get_json(), 'çok eski tarih reddedilip bugüne yazılıyor')
r = c.post('/api/pomodoro/session', json={'sessions': 'abc'})
ok(r.status_code == 400, 'geçersiz değer 400')

r = c.post('/api/habits', json={'name': 'Su iç', 'emoji': '💧'})
hid = r.get_json()[0]['id']
y = (today - datetime.timedelta(days=1)).isoformat()
r = c.post(f'/api/habits/{hid}/check', json={'date': y})
ok(r.get_json()[0]['checks'] == {y: True}, 'dünü işaretle')
r = c.post(f'/api/habits/{hid}/check', json={'date': y})
ok(r.get_json()[0]['checks'] == {}, 'dünü geri al')
r = c.post(f'/api/habits/{hid}/check', json={})
ok(today.isoformat() in r.get_json()[0]['checks'], 'tarih yoksa bugün')

# Sığ kopya hatası: habits alanı olmayan eski kayıt, varsayılanı kirletmemeli
with A.Db() as db:
    db.execute("UPDATE users SET data = ? WHERE username = 'deneme'", (json.dumps({'todos': []}),)).commit()
c.post('/api/habits', json={'name': 'Kirletme testi'})
ok(A.DEFAULT_DATA['habits'] == [], 'DEFAULT_DATA kirlenmedi')

# Tema döngüsü: gece → mor → gündüz → gece, ve doğrudan ayar
seq = [c.post('/api/theme').get_json()['theme'] for _ in range(3)]
ok(seq == ['purple', 'light', 'dark'], 'tema döngüsü: ' + ' → '.join(seq))
ok(c.post('/api/theme', json={'theme': 'purple'}).get_json()['theme'] == 'purple', 'temayı doğrudan mor yap')
ok(c.post('/api/theme', json={'theme': 'hacker'}).get_json()['theme'] == 'light', 'geçersiz tema → sıradaki')
