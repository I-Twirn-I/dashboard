import os, sys, json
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
Q = A.SECURITY_QUESTIONS[1]

ok(A.app.secret_key not in A._KNOWN_WEAK_KEYS and len(A.app.secret_key) >= 32, 'SECRET_KEY yoksa rastgele anahtar')
ok(A.app.config['SESSION_COOKIE_SAMESITE'] == 'Lax' and A.app.config['REMEMBER_COOKIE_SAMESITE'] == 'Lax', 'çerezler SameSite=Lax')

c = A.app.test_client()
reg = lambda **kw: c.post('/register', data={**dict(username='ali', email='a@x.com', password='uzunsifre1', security_question=Q, security_answer='Kedi'), **kw})
ok(b'8 karakter' in reg(password='kisa12').data, 'kısa şifre reddedildi (en az 8)')
ok(b'zorunlu' in reg(security_question='uydurma soru').data, 'listede olmayan güvenlik sorusu reddedildi')
ok(b'e-posta' in reg(email='gecersiz').data, 'geçersiz e-posta reddedildi')
ok(reg().status_code == 302, 'geçerli kayıt')
ok(c.post('/register', data=dict(username='şükrü', email='s@x.com', password='uzunsifre1', security_question=Q, security_answer='x')).status_code == 302, 'Türkçe karakterli kullanıcı adı kabul')

# Giriş: 5 hatalı denemeden sonra doğru şifre de 15 dk kabul edilmez
for _ in range(5):
    c.post('/login', data=dict(username='ali', password='yanlis'))
r = c.post('/login', data=dict(username='ali', password='uzunsifre1'))
ok(r.status_code == 200 and 'Çok fazla hatalı deneme' in r.get_data(as_text=True), 'girişte 5 hatadan sonra kilit')
A._clear_failures('login:ali')
ok(c.post('/login', data=dict(username='ali', password='uzunsifre1')).status_code == 302, 'kilit kalkınca giriş çalışıyor')
c.get('/logout')

# Şifre sıfırlama: kullanıcı varlığı sızmıyor
r = c.post('/forgot-password', data=dict(step='1', username='olmayan_biri')).get_data(as_text=True)
ok('bulunamadı' not in r and any(q in r for q in A.SECURITY_QUESTIONS), 'olmayan kullanıcıya da soru gösteriliyor (sızıntı yok)')
r2 = c.post('/forgot-password', data=dict(step='1', username='olmayan_biri')).get_data(as_text=True)
ok([q for q in A.SECURITY_QUESTIONS if q in r] == [q for q in A.SECURITY_QUESTIONS if q in r2], 'yem soru tutarlı')
r = c.post('/forgot-password', data=dict(step='2', username='olmayan_biri', answer='x', new_password='uzunsifre2', confirm_password='uzunsifre2')).get_data(as_text=True)
ok('Cevap yanlış' in r, 'olmayan kullanıcıda cevap "yanlış" (var olanla aynı mesaj)')

for _ in range(5):
    c.post('/forgot-password', data=dict(step='2', username='ali', answer='kopek', new_password='uzunsifre2', confirm_password='uzunsifre2'))
r = c.post('/forgot-password', data=dict(step='2', username='ali', answer='kedi', new_password='uzunsifre2', confirm_password='uzunsifre2')).get_data(as_text=True)
ok('Çok fazla hatalı deneme' in r, 'güvenlik cevabında 5 hatadan sonra kilit (doğru cevap da reddedilir)')
A._clear_failures('reset:ali')
r = c.post('/forgot-password', data=dict(step='2', username='ali', answer='KEDI ', new_password='yenisifre99', confirm_password='yenisifre99')).get_data(as_text=True)
ok('başarıyla' in r, 'doğru cevapla sıfırlama çalışıyor')
ok(c.post('/login', data=dict(username='ali', password='yenisifre99')).status_code == 302, 'yeni şifreyle giriş')

# Girdi temizleme
r = c.post('/api/bookmarks', json={'name': 'kötü', 'url': 'javascript:alert(1)', 'icon': '<img src=x onerror=alert(1)>'})
bm = r.get_json()[-1]
ok(bm['url'].startswith('https://') and len(bm['icon']) <= 8, 'javascript: bağlantısı ve uzun ikon etkisizleştirildi: ' + json.dumps(bm, ensure_ascii=False))
r = c.post('/api/bookmarks', json={'name': 'Örnek', 'url': 'github.com'})
ok(r.get_json()[-1]['url'] == 'https://github.com', 'şemasız URL https:// ile tamamlandı')
ok(c.post('/api/notes', json={'notes': 'x' * 20001}).status_code == 400, 'çok uzun not reddedildi')
ok(c.post('/api/reminders', json={'title': 'a', 'time': '25:99'}).status_code == 400, 'geçersiz saat reddedildi')
ok(c.post('/api/calendar-notes', json={'date': '../../etc', 'note': 'x'}).status_code == 400, 'geçersiz tarih reddedildi')
r = c.post('/api/card-order', json={'order': ['clock', '<script>', 'weather', 5]})
ok(c.get('/api/data').get_json()['card_order'] == ['clock', 'weather'], 'kart sırası temizlendi')

# Spotify state
r = c.get('/spotify/login')
ok('state=' in r.headers['Location'], 'Spotify yönlendirmesinde state var')
ok(c.get('/callback?code=abc&state=sahte').status_code == 400, 'yanlış state reddedildi')
