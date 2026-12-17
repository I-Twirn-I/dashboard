import os, sys, json, io
import tempfile
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.environ.pop('DATABASE_URL', None)   # asla canli veritabanina dokunma
os.chdir(tempfile.mkdtemp(prefix='dashtest-'))   # bos SQLite burada olusur
if os.path.exists('dashboard.db'):
    os.remove('dashboard.db')
sys.path.insert(0, ROOT)
import app as A
import urllib.error

A.app.config['TESTING'] = True
results = []
def ok(cond, msg):
    results.append(bool(cond)); print(('OK  ' if cond else 'FAIL') + ' ' + msg)

# ListenBrainz'i taklit et
calls = []
FAKE = {}
class Resp(io.BytesIO):
    status = 200
    def __enter__(self): return self
    def __exit__(self, *a): pass
def fake_urlopen(req, timeout=None):
    url = req.full_url if hasattr(req, 'full_url') else req
    calls.append(url)
    user = url.split('/user/')[1].split('/')[0]
    if user not in FAKE:
        raise urllib.error.HTTPError(url, 404, 'nf', {}, None)
    return Resp(json.dumps(FAKE[user]).encode())
A.urllib.request.urlopen = fake_urlopen

Q = A.SECURITY_QUESTIONS[0]
c1, c2 = A.app.test_client(), A.app.test_client()
for c, u in ((c1, 'kuzey'), (c2, 'arkadas')):
    c.post('/register', data=dict(username=u, email=f'{u}@x.com', password='uzunsifre1', security_question=Q, security_answer='a'))
    c.post('/login', data=dict(username=u, password='uzunsifre1'))

ok(c1.get('/api/data').get_json()['music_source'] == 'spotify', 'varsayılan kaynak spotify')
ok(c1.post('/api/music/source', json={'source': 'tidal'}).status_code == 400, 'geçersiz kaynak reddedildi')
ok(c2.post('/api/music/source', json={'source': 'youtube'}).get_json()['music_source'] == 'youtube', 'arkadaş youtube seçti')
ok(c1.get('/api/data').get_json()['music_source'] == 'spotify', 'seçim kullanıcıya özel (benimki spotify kaldı)')
ok(c2.get('/api/music/youtube').get_json() == {'connected': False}, 'kullanıcı adı yokken connected=false')
ok(c2.post('/api/music/listenbrainz', json={'username': '../admin'}).status_code == 400, 'geçersiz kullanıcı adı reddedildi')
ok(c2.post('/api/music/listenbrainz', json={'username': 'Ark_1'}).get_json()['listenbrainz_user'] == 'Ark_1', 'kullanıcı adı kaydedildi')

FAKE['Ark_1'] = {'payload': {'count': 1, 'playing_now': True, 'listens': [{'playing_now': True, 'track_metadata': {
    'artist_name': 'Duman', 'track_name': 'Bu Akşam',
    'additional_info': {'origin_url': 'https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=x', 'music_service': 'music.youtube.com'}}}]}}
r = c2.get('/api/music/youtube').get_json()
ok(r.get('playing') and r['title'] == 'Bu Akşam' and r['artist'] == 'Duman', 'çalan şarkı okundu')
ok(r['album_art'] == 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg', 'YouTube kapağı origin_url’den: ' + r['album_art'])
n = len(calls); c2.get('/api/music/youtube')
ok(len(calls) == n, 'önbellek: 8 sn içinde ListenBrainz’e tekrar gidilmedi')

A._lb_cache.clear()
FAKE['Ark_1'] = {'payload': {'count': 0, 'listens': []}}
ok(c2.get('/api/music/youtube').get_json()['playing'] is False, 'çalmıyorsa playing=false')

A._lb_cache.clear()
FAKE['Ark_1'] = {'payload': {'listens': [{'track_metadata': {'artist_name': 'X', 'track_name': 'Y',
    'additional_info': {'origin_url': 'javascript:alert(1)'}}}]}}
ok(c2.get('/api/music/youtube').get_json()['album_art'] == '', 'YouTube dışı origin_url kapak üretmez')

c2.post('/api/music/listenbrainz', json={'username': 'yok boyle biri'})
r = c2.get('/api/music/youtube').get_json()
ok(r.get('error') == 'not_found', 'olmayan kullanıcı → not_found')
ok('yok%20boyle%20biri' in calls[-1], 'kullanıcı adı URL’de kodlandı')

ok(A._yt_thumb({'origin_url': 'https://youtu.be/dQw4w9WgXcQ'}).endswith('/dQw4w9WgXcQ/hqdefault.jpg'), 'youtu.be kısa link')
ok(A._yt_thumb({'origin_url': 'https://evil.com/watch?v=dQw4w9WgXcQ'}) == '', 'başka alan adı reddedildi')

anon = A.app.test_client()
ok(anon.get('/api/music/youtube').status_code in (302, 401), 'girişsiz erişim yok')

print(f'\n{sum(results)}/{len(results)} geçti')
