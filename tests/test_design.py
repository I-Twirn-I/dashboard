import os, sys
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
c1, c2 = A.app.test_client(), A.app.test_client()
for c, u in ((c1, 'kuzey'), (c2, 'arkadas')):
    c.post('/register', data=dict(username=u, email=f'{u}@x.com', password='uzunsifre1', security_question=Q, security_answer='a'))
    c.post('/login', data=dict(username=u, password='uzunsifre1'))

ok(c1.get('/api/data').get_json()['design'] == {'frame': 'none', 'screen': 'none', 'bg': 'wood', 'card': 'doku'}, 'varsayilan tasarim')
r = c1.post('/api/design', json={'frame': 'neon'})
ok(r.status_code == 200 and r.get_json()['design']['frame'] == 'neon', 'cerceve neon')
r = c1.post('/api/design', json={'bg': 'granite', 'card': 'glass'})
ok(r.get_json()['design'] == {'frame': 'neon', 'screen': 'none', 'bg': 'granite', 'card': 'glass'}, 'iki alan birden, oncekiler korunur')
ok(c1.post('/api/design', json={'frame': 'rainbow'}).status_code == 400, 'gecersiz deger reddedildi')
ok(c1.post('/api/design', json={'bg': 'stars', 'card': '<script>'}).status_code == 400, 'karisik gecersiz -> hic biri yazilmaz')
ok(c1.get('/api/data').get_json()['design']['bg'] == 'granite', '...ve bg degismedi')
ok(c1.post('/api/design', json={}).status_code == 400, 'bos govde 400')
ok(c1.post('/api/design', data='x', content_type='text/plain').status_code == 400, 'json olmayan govde 400')
ok(c2.get('/api/data').get_json()['design']['frame'] == 'none', 'tasarim kullaniciya ozel')
ok(A.app.test_client().post('/api/design', json={'frame': 'neon'}).status_code in (302, 401), 'girissiz erisim yok')

# Bozuk kayitli tasarim (eski/elle duzenlenmis) duzeltilir
def corrupt(d): d['design'] = {'frame': 'zzz', 'bg': 5}
with A.app.test_request_context():
    pass
c2.post('/api/design', json={'card': 'ink'})
import json as _j
with A.Db() as db:
    row = db.execute('SELECT data FROM users WHERE username=?', ('arkadas',)).fetchone()
    d = _j.loads(row['data']); d['design'] = {'frame': 'zzz', 'bg': 5}
    db.execute('UPDATE users SET data=? WHERE username=?', (_j.dumps(d), 'arkadas')).commit()
ok(c2.post('/api/design', json={'card': 'matte'}).get_json()['design'] == {'frame': 'none', 'screen': 'none', 'bg': 'wood', 'card': 'matte'}, 'bozuk kayit varsayilana cekildi')

print(f'\n{sum(results)}/{len(results)} gecti')
r = c1.post('/api/design', json={'screen': 'ember'})
ok(r.status_code == 200 and r.get_json()['design']['screen'] == 'ember' and r.get_json()['design']['frame'] == 'neon', 'ekran cercevesi ayri kaydedilir')
ok(c1.post('/api/design', json={'screen': 'wood'}).status_code == 400, 'ekran cercevesine gecersiz deger reddedildi')
print(f'{sum(results)}/{len(results)} gecti (son)')
