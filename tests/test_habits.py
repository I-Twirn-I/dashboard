import os, sys, datetime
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
hid = c.post('/api/habits', json={'name': 'Su', 'emoji': 'x'}).get_json()[-1]['id']
today = datetime.date.today().isoformat()
yest = (datetime.date.today() - datetime.timedelta(days=1)).isoformat()
def checks(): return next(h for h in c.get('/api/data').get_json()['habits'] if h['id'] == hid).get('checks', {})
c.post(f'/api/habits/{hid}/check', json={'date': today, 'done': True})
ok(checks().get(today), 'done:true isaretler')
c.post(f'/api/habits/{hid}/check', json={'date': today, 'done': True})
ok(checks().get(today), 'ayni istek iki kez gelse de isaretli kalir')
c.post(f'/api/habits/{hid}/check', json={'date': today, 'done': False})
ok(not checks().get(today), 'done:false kaldirir')
c.post(f'/api/habits/{hid}/check', json={'date': today, 'done': False})
ok(not checks().get(today), 'tekrar false: hata yok, bos kalir')
c.post(f'/api/habits/{hid}/check', json={'date': yest, 'done': True})
ok(checks().get(yest) and not checks().get(today), 'dunu isaretlemek bugunu etkilemez')
c.post(f'/api/habits/{hid}/check', json={'date': today})
ok(checks().get(today), 'done yoksa eskisi gibi tersine cevirir (eski istemci)')
c.post(f'/api/habits/{hid}/check', json={'date': today, 'done': 'evet'})
ok(not checks().get(today), 'bool olmayan done -> tersine cevirme')
print(f'\n{sum(results)}/{len(results)} gecti')
