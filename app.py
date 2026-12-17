import copy
import hashlib
import json
import os
import re
import secrets
from datetime import timedelta
import sqlite3
import urllib.request
import urllib.parse
import urllib.error
import base64
import time
from collections import defaultdict
from functools import wraps
from flask import Flask, jsonify, request, render_template, redirect, url_for, session
from flask_login import LoginManager, UserMixin, login_user, logout_user, login_required, current_user
from werkzeug.security import generate_password_hash, check_password_hash

# ── Database backend seçimi ────────────────────────────────────────────────────
# DATABASE_URL tanımlıysa (Vercel'de) PostgreSQL, yoksa yerelde SQLite kullanılır.

DATABASE_URL = os.environ.get('DATABASE_URL', '')
if DATABASE_URL.startswith('postgres://'):
    DATABASE_URL = DATABASE_URL.replace('postgres://', 'postgresql://', 1)

USE_PG = bool(DATABASE_URL)
LOCAL_DB = 'dashboard.db'

if USE_PG:
    import psycopg
    from psycopg.rows import dict_row


class Db:
    """SQLite ve PostgreSQL için ortak arayüz."""

    def __init__(self):
        if USE_PG:
            self._conn = psycopg.connect(DATABASE_URL, row_factory=dict_row)
            self._cur  = self._conn.cursor()
        else:
            self._conn = sqlite3.connect(LOCAL_DB)
            self._conn.row_factory = sqlite3.Row
            self._cur  = self._conn.cursor()
        self._ph = '%s' if USE_PG else '?'

    def _sql(self, q):
        return q.replace('?', self._ph)

    def execute(self, query, params=()):
        self._cur.execute(self._sql(query), params)
        return self

    def fetchone(self):
        row = self._cur.fetchone()
        return dict(row) if row else None

    def fetchall(self):
        return [dict(r) for r in self._cur.fetchall()]

    def commit(self):
        self._conn.commit()
        return self

    def close(self):
        try:
            self._cur.close()
        except Exception:
            pass
        self._conn.close()

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self.close()


SPOTIFY_CLIENT_ID     = os.environ.get('SPOTIFY_CLIENT_ID', '')
SPOTIFY_CLIENT_SECRET = os.environ.get('SPOTIFY_CLIENT_SECRET', '')
SPOTIFY_REDIRECT_URI  = os.environ.get('SPOTIFY_REDIRECT_URI', 'http://localhost:5000/callback')
SPOTIFY_SCOPES        = 'user-read-currently-playing user-read-playback-state'

app = Flask(__name__)

# ── Gizli anahtar ve çerezler ──────────────────────────────────────────────────
# Eskiden SECRET_KEY yoksa herkesin bildiği sabit bir anahtar kullanılıyordu; onu
# bilen biri oturum çerezi üretip herhangi bir hesaba girebilirdi. Artık anahtar
# yoksa her açılışta rastgele bir anahtar üretilir (güvenli, ama sunucu yeniden
# başlayınca oturumlar kapanır). Kalıcı oturum için ortamda SECRET_KEY tanımlayın.
_KNOWN_WEAK_KEYS = {'', 'change-this-before-deploying', 'guclu-bir-rastgele-anahtar-buraya'}
_secret = os.environ.get('SECRET_KEY', '')
if _secret in _KNOWN_WEAK_KEYS or len(_secret) < 16:
    _secret = secrets.token_hex(32)
    print('UYARI: SECRET_KEY tanımlı değil ya da zayıf; geçici rastgele anahtar kullanılıyor. '
          'Sunucu her yeniden başladığında oturumlar kapanır. Ortama güçlü bir SECRET_KEY ekleyin.', flush=True)
app.secret_key = _secret

# Vercel (ve eski Render kurulumu) https üzerinden sunar: çerezler yalnızca https ile gitsin.
IS_PROD = USE_PG or bool(os.environ.get('VERCEL') or os.environ.get('RENDER'))
app.config.update(
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE='Lax',       # başka sitelerden gelen POST'lara çerez gitmez (CSRF)
    SESSION_COOKIE_SECURE=IS_PROD,
    REMEMBER_COOKIE_HTTPONLY=True,
    REMEMBER_COOKIE_SAMESITE='Lax',
    REMEMBER_COOKIE_SECURE=IS_PROD,
    REMEMBER_COOKIE_DURATION=timedelta(days=30),
    MAX_CONTENT_LENGTH=256 * 1024,       # tek istekte en fazla 256 KB
)

MIN_PASSWORD_LEN = 8
SECURITY_QUESTIONS = [
    'İlk evcil hayvanınızın adı neydi?',
    'Annenizin kızlık soyadı nedir?',
    'İlk öğretmeninizin adı neydi?',
    'Doğduğunuz şehir neresi?',
    'En sevdiğiniz film nedir?',
]

login_manager = LoginManager()
login_manager.init_app(app)
login_manager.login_view = 'login'

DEFAULT_CARD_ORDER = ['clock', 'weather', 'bookmarks', 'todos', 'notes', 'pomodoro', 'reminders', 'habits']

DEFAULT_DATA = {
    "todos": [],
    "notes": "",
    "bookmarks": [
        {"icon": "🔍", "name": "Google",  "url": "https://google.com"},
        {"icon": "📺", "name": "YouTube", "url": "https://youtube.com"},
        {"icon": "🐙", "name": "GitHub",  "url": "https://github.com"},
        {"icon": "📰", "name": "Reddit",  "url": "https://reddit.com"},
    ],
    "theme": "dark",
    "city": "Istanbul",
    "reminders": [],
    "habits": [],
    "calendar_notes": {},
    "card_order": DEFAULT_CARD_ORDER,
    "pomo_log": {},
    "music_source": "spotify",
    "listenbrainz_user": "",
    "design": {"frame": "none", "screen": "none", "bg": "wood", "card": "doku"},
}

# ⋯ → Tasarım paneli: kart çerçevesi, ekran çerçevesi, arka plan, kart yüzeyi
DESIGN_OPTIONS = {
    'frame': ('none', 'neon', 'smoke', 'ember', 'gold'),
    'screen': ('none', 'neon', 'smoke', 'ember', 'gold'),
    'bg': ('wood', 'granite', 'flow', 'stars'),
    'card': ('doku', 'glass', 'ink', 'matte'),
}

MUSIC_SOURCES = ('spotify', 'youtube')

POMO_KEEP_DAYS = 120
HABIT_EDIT_DAYS = 7


def _client_date(body):
    """İstemcinin yerel tarihini (YYYY-MM-DD) doğrular; yoksa sunucu tarihi.
    Sunucu UTC'de çalıştığı için gece yarısı Türkiye saatiyle kayma olmasın diye
    tarihi tarayıcı gönderir. Bugünden en fazla 1 gün ileri, HABIT_EDIT_DAYS geri."""
    from datetime import date, timedelta
    today = date.today()
    raw = (body or {}).get('date', '')
    try:
        d = date.fromisoformat(str(raw)[:10])
    except ValueError:
        return today
    if today - timedelta(days=HABIT_EDIT_DAYS) <= d <= today + timedelta(days=1):
        return d
    return today


# ── Rate limiting ──────────────────────────────────────────────────────────────

def _client_ip():
    """Canlıda (Vercel) uygulama proxy arkasında: remote_addr herkes için proxy'nin
    adresi olur. Proxy'nin eklediği en sağdaki X-Forwarded-For değeri gerçek
    istemcidir (istemci kendi başlığını ekleyebilir ama en sağı değiştiremez)."""
    if IS_PROD:
        fwd = request.headers.get('X-Forwarded-For', '')
        if fwd:
            return fwd.split(',')[-1].strip()
    return request.remote_addr or '?'


_rate_store = defaultdict(list)
_rate_store_last_cleanup = [time.time()]

def _cleanup_rate_store():
    now = time.time()
    if now - _rate_store_last_cleanup[0] > 300:
        expired = [ip for ip, times in _rate_store.items() if not times or now - times[-1] > 120]
        for ip in expired:
            del _rate_store[ip]
        _rate_store_last_cleanup[0] = now

def rate_limit(max_requests=30, window=60):
    def decorator(f):
        @wraps(f)
        def wrapper(*args, **kwargs):
            # Sayaç IP + uç nokta başına: eskiden tüm uç noktalar tek sayacı
            # paylaşıyordu (not kaydetmek giriş hakkını da tüketiyordu).
            key = f'{_client_ip()}|{f.__name__}'
            now = time.time()
            _cleanup_rate_store()
            _rate_store[key] = [t for t in _rate_store[key] if now - t < window]
            if len(_rate_store[key]) >= max_requests:
                return jsonify({'error': 'Çok fazla istek. Lütfen bekleyin.'}), 429
            _rate_store[key].append(now)
            return f(*args, **kwargs)
        return wrapper
    return decorator


# ── Hatalı deneme sınırı (şifre / güvenlik cevabı tahminine karşı) ─────────────
# Veritabanında tutulur: Vercel her isteği ayrı, kısa ömürlü kopyalarda çalıştırır;
# bellekteki bir sayaç kopyalar arasında bölünür ve her soğuk başlangıçta sıfırlanırdı.

LOGIN_MAX_FAILS, LOGIN_WINDOW = 5, 15 * 60
RESET_MAX_FAILS, RESET_WINDOW = 5, 30 * 60
_FAIL_KEEP = max(LOGIN_WINDOW, RESET_WINDOW)

def _failures(key, window):
    with Db() as db:
        row = db.execute('SELECT COUNT(*) AS n FROM login_failures WHERE fkey = ? AND ts > ?',
                         (key, time.time() - window)).fetchone()
    return int(row['n']) if row else 0

def _record_failure(key):
    now = time.time()
    with Db() as db:
        db.execute('INSERT INTO login_failures (fkey, ts) VALUES (?, ?)', (key, now))
        db.execute('DELETE FROM login_failures WHERE ts < ?', (now - _FAIL_KEEP,))  # eskileri süpür
        db.commit()

def _clear_failures(key):
    with Db() as db:
        db.execute('DELETE FROM login_failures WHERE fkey = ?', (key,))
        db.commit()
LOCKED_MSG = 'Çok fazla hatalı deneme. Lütfen {} dakika sonra tekrar dene.'


def _decoy_question(username):
    """Olmayan kullanıcılar için de soru göster: hangi hesapların var olduğu
    sızmasın. Aynı kullanıcı adı hep aynı soruyu alır."""
    h = int(hashlib.sha256(username.lower().encode()).hexdigest(), 16)
    return SECURITY_QUESTIONS[h % len(SECURITY_QUESTIONS)]


# ── Girdi temizleme ────────────────────────────────────────────────────────────

def _text(value, limit):
    return str(value or '').strip()[:limit]


def _clean_url(url):
    """Yalnızca http(s) bağlantılarına izin ver (javascript: vb. engellenir)."""
    url = _text(url, 500)
    if not url:
        return None
    if not re.match(r'^https?://', url, re.I):
        url = 'https://' + url
    parsed = urllib.parse.urlparse(url)
    if parsed.scheme.lower() not in ('http', 'https') or not parsed.netloc or ' ' in parsed.netloc:
        return None
    return url


# ── Database init ──────────────────────────────────────────────────────────────

def init_db():
    with Db() as db:
        pk = 'SERIAL PRIMARY KEY' if USE_PG else 'INTEGER PRIMARY KEY AUTOINCREMENT'
        db.execute(f'''
            CREATE TABLE IF NOT EXISTS users (
                id                    {pk},
                username              TEXT UNIQUE NOT NULL,
                email                 TEXT UNIQUE NOT NULL,
                password_hash         TEXT NOT NULL,
                data                  TEXT NOT NULL DEFAULT '{{}}',
                spotify_access_token  TEXT DEFAULT '',
                spotify_refresh_token TEXT DEFAULT '',
                security_question     TEXT DEFAULT '',
                security_answer_hash  TEXT DEFAULT ''
            )
        ''')
        db.execute('''
            CREATE TABLE IF NOT EXISTS login_failures (
                fkey TEXT NOT NULL,
                ts   DOUBLE PRECISION NOT NULL
            )
        ''')
        db.execute('CREATE INDEX IF NOT EXISTS login_failures_key ON login_failures (fkey, ts)')
        db.commit()
        # Mevcut veritabanına sütun ekle (migration)
        for col, typedef in [
            ('security_question',    "TEXT DEFAULT ''"),
            ('security_answer_hash', "TEXT DEFAULT ''"),
        ]:
            try:
                if USE_PG:
                    db.execute(f'ALTER TABLE users ADD COLUMN IF NOT EXISTS {col} {typedef}')
                else:
                    db.execute(f'ALTER TABLE users ADD COLUMN {col} {typedef}')
                db.commit()
            except Exception:
                pass


# ── Flask-Login ────────────────────────────────────────────────────────────────

class User(UserMixin):
    def __init__(self, id, username, email):
        self.id = id
        self.username = username
        self.email = email


@login_manager.user_loader
def load_user(user_id):
    with Db() as db:
        row = db.execute('SELECT id, username, email FROM users WHERE id = ?', (user_id,)).fetchone()
    if row:
        return User(row['id'], row['username'], row['email'])
    return None


# ── Per-user data helpers ──────────────────────────────────────────────────────

def _parse_data(row):
    from datetime import date
    if row and row['data']:
        try:
            stored = json.loads(row['data'])
            # deepcopy: sığ kopyada varsayılan listeler (habits, todos...) tüm
            # kullanıcılar arasında paylaşılıp append ile kirlenebiliyordu.
            merged = copy.deepcopy(DEFAULT_DATA)
            merged.update(stored)
            if 'card_order' not in merged:
                merged['card_order'] = DEFAULT_CARD_ORDER[:]
            if merged.get('calendar_notes'):
                today = date.today()
                current_month = (today.year, today.month)
                merged['calendar_notes'] = {
                    k: v for k, v in merged['calendar_notes'].items()
                    if tuple(int(x) for x in k.split('-')[:2]) >= current_month
                }
            return merged
        except Exception:
            pass
    return copy.deepcopy(DEFAULT_DATA)


def load_data():
    with Db() as db:
        row = db.execute('SELECT data FROM users WHERE id = ?', (current_user.id,)).fetchone()
    return _parse_data(row)


def save_data(data):
    with Db() as db:
        db.execute('UPDATE users SET data = ? WHERE id = ?',
                   (json.dumps(data, ensure_ascii=False), current_user.id))
        db.commit()


def atomic_update(modifier):
    """Race condition'ı önlemek için SELECT FOR UPDATE ile atomik güncelleme."""
    with Db() as db:
        if USE_PG:
            row = db.execute('SELECT data FROM users WHERE id = ? FOR UPDATE', (current_user.id,)).fetchone()
        else:
            row = db.execute('SELECT data FROM users WHERE id = ?', (current_user.id,)).fetchone()
        data = _parse_data(row)
        modifier(data)
        db.execute('UPDATE users SET data = ? WHERE id = ?',
                   (json.dumps(data, ensure_ascii=False), current_user.id))
        db.commit()
    return data


def get_spotify_tokens():
    with Db() as db:
        row = db.execute(
            'SELECT spotify_access_token, spotify_refresh_token FROM users WHERE id = ?',
            (current_user.id,)
        ).fetchone()
    return {
        'access_token':  (row or {}).get('spotify_access_token', ''),
        'refresh_token': (row or {}).get('spotify_refresh_token', ''),
    }


def set_spotify_tokens(access_token, refresh_token=None):
    with Db() as db:
        if refresh_token:
            db.execute(
                'UPDATE users SET spotify_access_token = ?, spotify_refresh_token = ? WHERE id = ?',
                (access_token, refresh_token, current_user.id)
            )
        else:
            db.execute(
                'UPDATE users SET spotify_access_token = ? WHERE id = ?',
                (access_token, current_user.id)
            )
        db.commit()


def clear_spotify_tokens():
    with Db() as db:
        db.execute(
            "UPDATE users SET spotify_access_token = '', spotify_refresh_token = '' WHERE id = ?",
            (current_user.id,)
        )
        db.commit()


# ── Auth routes ────────────────────────────────────────────────────────────────

@app.route('/login', methods=['GET', 'POST'])
@rate_limit(30, 60)
def login():
    if current_user.is_authenticated:
        return redirect(url_for('index'))
    error = None
    registered = request.args.get('registered')
    if request.method == 'POST':
        username = _text(request.form.get('username'), 64)
        password = request.form.get('password', '')[:256]
        key = 'login:' + username.lower()
        if _failures(key, LOGIN_WINDOW) >= LOGIN_MAX_FAILS:
            error = LOCKED_MSG.format(LOGIN_WINDOW // 60)
        else:
            with Db() as db:
                row = db.execute('SELECT * FROM users WHERE username = ?', (username,)).fetchone()
            if row and check_password_hash(row['password_hash'], password):
                _clear_failures(key)
                login_user(User(row['id'], row['username'], row['email']), remember=True)
                return redirect(url_for('index'))
            _record_failure(key)
            error = 'Kullanıcı adı veya şifre hatalı.'
    return render_template('login.html', error=error, registered=registered)


@app.route('/register', methods=['GET', 'POST'])
@rate_limit(10, 60)
def register():
    if current_user.is_authenticated:
        return redirect(url_for('index'))
    error = None
    if request.method == 'POST':
        username = request.form.get('username', '').strip()
        email    = request.form.get('email', '').strip()
        password = request.form.get('password', '')
        sec_q    = request.form.get('security_question', '').strip()
        sec_a    = request.form.get('security_answer', '').strip().lower()
        if not re.fullmatch(r'[\w.\-]{3,32}', username):
            error = 'Kullanıcı adı 3–32 karakter olmalı (harf, rakam, . _ -).'
        elif not re.fullmatch(r'[^@\s]+@[^@\s]+\.[^@\s]+', email) or len(email) > 254:
            error = 'Geçerli bir e-posta adresi gir.'
        elif not (MIN_PASSWORD_LEN <= len(password) <= 256):
            error = f'Şifre en az {MIN_PASSWORD_LEN} karakter olmalı.'
        elif sec_q not in SECURITY_QUESTIONS or not sec_a or len(sec_a) > 100:
            error = 'Güvenlik sorusu ve cevabı zorunludur.'
        else:
            try:
                with Db() as db:
                    db.execute(
                        'INSERT INTO users (username, email, password_hash, data, security_question, security_answer_hash) VALUES (?, ?, ?, ?, ?, ?)',
                        (username, email, generate_password_hash(password),
                         json.dumps(DEFAULT_DATA, ensure_ascii=False),
                         sec_q, generate_password_hash(sec_a))
                    )
                    db.commit()
                return redirect(url_for('login') + '?registered=1')
            except Exception:
                error = 'Bu kullanıcı adı veya e-posta zaten kullanımda.'
    return render_template('register.html', error=error)


@app.route('/logout')
@login_required
def logout():
    logout_user()
    return redirect(url_for('login'))


@app.route('/forgot-password', methods=['GET', 'POST'])
@rate_limit(15, 60)
def forgot_password():
    """Güvenlik sorusuyla sıfırlama. Hangi kullanıcı adlarının var olduğunu
    ele vermez (olmayanlara da sabit bir 'yem' soru gösterilir) ve hesap başına
    RESET_MAX_FAILS yanlış cevaptan sonra RESET_WINDOW boyunca kilitlenir."""
    if current_user.is_authenticated:
        return redirect(url_for('index'))
    error = None
    success = None
    question = None
    username = None

    if request.method == 'POST':
        step = request.form.get('step', '1')
        username = _text(request.form.get('username'), 64)
        if not username:
            return render_template('forgot_password.html', question=None, username=None,
                                   error='Kullanıcı adı gir.', success=None)
        key = 'reset:' + username.lower()
        with Db() as db:
            row = db.execute('SELECT security_question, security_answer_hash FROM users WHERE username = ?',
                             (username,)).fetchone()
        has_question = bool(row and row['security_question'] and row['security_answer_hash'])
        question = row['security_question'] if has_question else _decoy_question(username)

        if _failures(key, RESET_WINDOW) >= RESET_MAX_FAILS:
            error = LOCKED_MSG.format(RESET_WINDOW // 60)
        elif step == '2':
            answer   = request.form.get('answer', '').strip().lower()[:100]
            new_pw   = request.form.get('new_password', '')
            confirm  = request.form.get('confirm_password', '')
            if not (MIN_PASSWORD_LEN <= len(new_pw) <= 256):
                error = f'Yeni şifre en az {MIN_PASSWORD_LEN} karakter olmalı.'
            elif new_pw != confirm:
                error = 'Şifreler eşleşmiyor.'
            elif not has_question or not check_password_hash(row['security_answer_hash'], answer):
                _record_failure(key)
                left = RESET_MAX_FAILS - _failures(key, RESET_WINDOW)
                error = 'Cevap yanlış.' + (f' {left} deneme hakkın kaldı.' if left > 0 else '')
            else:
                with Db() as db:
                    db.execute('UPDATE users SET password_hash = ? WHERE username = ?',
                               (generate_password_hash(new_pw), username))
                    db.commit()
                _clear_failures(key)
                _clear_failures('login:' + username.lower())
                success = 'Şifre başarıyla sıfırlandı.'
                username = None
                question = None

    return render_template('forgot_password.html', question=question, username=username, error=error, success=success)


@app.route('/change-password', methods=['GET', 'POST'])
@login_required
def change_password():
    error = None
    success = None
    if request.method == 'POST':
        current_pw = request.form.get('current_password', '')
        new_pw     = request.form.get('new_password', '')
        confirm_pw = request.form.get('confirm_password', '')
        key = f'chpw:{current_user.id}'
        if _failures(key, LOGIN_WINDOW) >= LOGIN_MAX_FAILS:
            error = LOCKED_MSG.format(LOGIN_WINDOW // 60)
        elif not (MIN_PASSWORD_LEN <= len(new_pw) <= 256):
            error = f'Yeni şifre en az {MIN_PASSWORD_LEN} karakter olmalı.'
        elif new_pw != confirm_pw:
            error = 'Yeni şifreler eşleşmiyor.'
        else:
            with Db() as db:
                row = db.execute('SELECT password_hash FROM users WHERE id = ?', (current_user.id,)).fetchone()
            if not row or not check_password_hash(row['password_hash'], current_pw):
                _record_failure(key)
                error = 'Mevcut şifre hatalı.'
            else:
                _clear_failures(key)
                with Db() as db:
                    db.execute('UPDATE users SET password_hash = ? WHERE id = ?',
                               (generate_password_hash(new_pw), current_user.id))
                    db.commit()
                success = 'Şifre başarıyla değiştirildi.'
    return render_template('change_password.html', error=error, success=success)


# ── Main page ──────────────────────────────────────────────────────────────────

@app.route('/')
@login_required
def index():
    return render_template('index.html', username=current_user.username)


# ── Data API ───────────────────────────────────────────────────────────────────

@app.route('/api/data')
@login_required
def get_data():
    return jsonify(load_data())


@app.route('/api/todos', methods=['POST'])
@login_required
@rate_limit(30, 60)
def add_todo():
    body = request.get_json(silent=True)
    text = _text((body or {}).get('text'), 300)
    if not text:
        return jsonify({'error': 'Görev metni boş olamaz.'}), 400
    priority = body.get('priority', 'medium')
    if priority not in ('low', 'medium', 'high'):
        priority = 'medium'
    def _add(data):
        new_id = max((t['id'] for t in data['todos']), default=0) + 1
        data['todos'].append({'id': new_id, 'text': text, 'done': False, 'priority': priority})
    data = atomic_update(_add)
    return jsonify(data['todos'])


@app.route('/api/todos/<int:todo_id>/toggle', methods=['POST'])
@login_required
def toggle_todo(todo_id):
    # Bitiş günü haftalık özette "bu hafta biten görevler" için tutulur
    done_day = _client_date(request.get_json(silent=True) or {}).isoformat()
    def _toggle(data):
        for t in data['todos']:
            if t['id'] == todo_id:
                t['done'] = not t['done']
                if t['done']:
                    t['done_at'] = done_day
                else:
                    t.pop('done_at', None)
                break
    data = atomic_update(_toggle)
    return jsonify(data['todos'])


@app.route('/api/todos/<int:todo_id>/priority', methods=['POST'])
@login_required
def update_todo_priority(todo_id):
    body = request.get_json(silent=True)
    priority = (body or {}).get('priority', 'medium')
    if priority not in ('low', 'medium', 'high'):
        return jsonify({'error': 'Geçersiz öncelik.'}), 400
    def _update(data):
        for t in data.get('todos', []):
            if t['id'] == todo_id:
                t['priority'] = priority
                break
    data = atomic_update(_update)
    return jsonify(data['todos'])


@app.route('/api/todos/<int:todo_id>', methods=['DELETE'])
@login_required
def delete_todo(todo_id):
    def _delete(data):
        data['todos'] = [t for t in data['todos'] if t['id'] != todo_id]
    data = atomic_update(_delete)
    return jsonify(data['todos'])


@app.route('/api/notes', methods=['POST'])
@login_required
@rate_limit(60, 60)
def save_notes():
    body = request.get_json(silent=True)
    if body is None:
        return jsonify({'error': 'Geçersiz istek.'}), 400
    notes = str(body.get('notes', ''))
    if len(notes) > 20000:
        return jsonify({'error': 'Not çok uzun (en fazla 20.000 karakter).'}), 400
    atomic_update(lambda data: data.update({'notes': notes}))
    return jsonify({'ok': True})


@app.route('/api/bookmarks', methods=['POST'])
@login_required
@rate_limit(20, 60)
def add_bookmark():
    body = request.get_json(silent=True) or {}
    name = _text(body.get('name'), 60)
    url = _clean_url(body.get('url'))
    if not name or not url:
        return jsonify({'error': 'Geçerli bir isim ve http(s) bağlantısı gir.'}), 400
    bookmark = {'icon': _text(body.get('icon'), 8) or '🔗', 'name': name, 'url': url}
    def _add(data):
        if len(data['bookmarks']) >= 60:
            return
        data['bookmarks'].append(bookmark)
    data = atomic_update(_add)
    return jsonify(data['bookmarks'])


@app.route('/api/bookmarks/<int:index>', methods=['DELETE'])
@login_required
def delete_bookmark(index):
    def _delete(data):
        if 0 <= index < len(data['bookmarks']):
            data['bookmarks'].pop(index)
    data = atomic_update(_delete)
    return jsonify(data['bookmarks'])


THEMES = ('dark', 'purple', 'light')


@app.route('/api/theme', methods=['POST'])
@login_required
def toggle_theme():
    """Gövdede geçerli bir {theme} varsa onu ayarlar, yoksa sıradaki temaya geçer
    (gece → mor gece → gündüz → gece)."""
    wanted = (request.get_json(silent=True) or {}).get('theme')
    def _toggle(data):
        if wanted in THEMES:
            data['theme'] = wanted
        else:
            cur = data.get('theme') if data.get('theme') in THEMES else 'dark'
            data['theme'] = THEMES[(THEMES.index(cur) + 1) % len(THEMES)]
    data = atomic_update(_toggle)
    return jsonify({'theme': data['theme']})


@app.route('/api/design', methods=['POST'])
@login_required
@rate_limit(60, 60)
def set_design():
    """{frame?, screen?, bg?, card?}: yalnızca bilinen değerler kabul edilir."""
    body = request.get_json(silent=True) or {}
    changes = {k: body[k] for k in DESIGN_OPTIONS if k in body}
    if not changes or any(v not in DESIGN_OPTIONS[k] for k, v in changes.items()):
        return jsonify({'error': 'Geçersiz tasarım seçeneği.'}), 400
    def _apply(data):
        cur = data.get('design') if isinstance(data.get('design'), dict) else {}
        design = {k: cur.get(k) if cur.get(k) in opts else opts[0] for k, opts in DESIGN_OPTIONS.items()}
        design.update(changes)
        data['design'] = design
    data = atomic_update(_apply)
    return jsonify({'design': data['design']})


@app.route('/api/city', methods=['POST'])
@login_required
def update_city():
    body = request.get_json(silent=True)
    city = _text((body or {}).get('city'), 80)
    if not city:
        return jsonify({'error': 'Şehir adı boş olamaz.'}), 400
    atomic_update(lambda data: data.update({'city': city}))
    return jsonify({'ok': True})


@app.route('/api/card-order', methods=['POST'])
@login_required
def save_card_order():
    body = request.get_json(silent=True)
    if not body or not isinstance(body.get('order'), list):
        return jsonify({'error': 'Geçersiz sıralama.'}), 400
    order = [k for k in body['order'] if isinstance(k, str) and re.fullmatch(r'[a-z_]{1,20}', k)][:20]
    atomic_update(lambda data: data.update({'card_order': order}))
    return jsonify({'ok': True})


# ── Reminders API ──────────────────────────────────────────────────────────────

@app.route('/api/reminders', methods=['POST'])
@login_required
@rate_limit(20, 60)
def add_reminder():
    body = request.get_json(silent=True) or {}
    title = _text(body.get('title'), 120)
    when = _text(body.get('time'), 5)
    if not title or not re.fullmatch(r'([01]\d|2[0-3]):[0-5]\d', when):
        return jsonify({'error': 'Başlık ve geçerli bir saat (SS:DD) zorunludur.'}), 400
    repeat = body.get('repeat') if body.get('repeat') in ('daily', 'once') else 'daily'
    def _add(data):
        if 'reminders' not in data:
            data['reminders'] = []
        new_id = max((r['id'] for r in data['reminders']), default=0) + 1
        data['reminders'].append({
            'id': new_id,
            'title': title,
            'time': when,
            'repeat': repeat,
            'active': True,
        })
    data = atomic_update(_add)
    return jsonify(data['reminders'])


@app.route('/api/reminders/<int:reminder_id>', methods=['DELETE'])
@login_required
def delete_reminder(reminder_id):
    def _delete(data):
        data['reminders'] = [r for r in data.get('reminders', []) if r['id'] != reminder_id]
    data = atomic_update(_delete)
    return jsonify(data['reminders'])


@app.route('/api/reminders/<int:reminder_id>/toggle', methods=['POST'])
@login_required
def toggle_reminder(reminder_id):
    def _toggle(data):
        for r in data.get('reminders', []):
            if r['id'] == reminder_id:
                r['active'] = not r.get('active', True)
                break
    data = atomic_update(_toggle)
    return jsonify(data['reminders'])


# ── Habits API ─────────────────────────────────────────────────────────────────

@app.route('/api/habits', methods=['POST'])
@login_required
@rate_limit(20, 60)
def add_habit():
    body = request.get_json(silent=True) or {}
    name = _text(body.get('name'), 60)
    if not name:
        return jsonify({'error': 'Alışkanlık adı zorunludur.'}), 400
    def _add(data):
        if 'habits' not in data:
            data['habits'] = []
        if len(data['habits']) >= 30:
            return
        new_id = max((h['id'] for h in data['habits']), default=0) + 1
        data['habits'].append({
            'id': new_id,
            'name': name,
            'emoji': _text(body.get('emoji'), 8) or '✅',
            'checks': {},
        })
    data = atomic_update(_add)
    return jsonify(data['habits'])


@app.route('/api/habits/<int:habit_id>', methods=['DELETE'])
@login_required
def delete_habit(habit_id):
    def _delete(data):
        data['habits'] = [h for h in data.get('habits', []) if h['id'] != habit_id]
    data = atomic_update(_delete)
    return jsonify(data['habits'])


@app.route('/api/habits/<int:habit_id>/check', methods=['POST'])
@login_required
def check_habit(habit_id):
    """{date, done?}: done (true/false) verilirse o duruma ayarlar, böylece
    hızlı ardışık tıklamalar sıradan bağımsız aynı sonuca varır; verilmezse
    eskisi gibi tersine çevirir."""
    body = request.get_json(silent=True) or {}
    today = _client_date(body).isoformat()
    want = body.get('done')
    def _check(data):
        for h in data.get('habits', []):
            if h['id'] == habit_id:
                if 'checks' not in h:
                    h['checks'] = {}
                on = (not h['checks'].get(today)) if not isinstance(want, bool) else want
                if on:
                    h['checks'][today] = True
                else:
                    h['checks'].pop(today, None)
                break
    data = atomic_update(_check)
    return jsonify(data['habits'])


# ── Pomodoro API ───────────────────────────────────────────────────────────────

@app.route('/api/pomodoro/session', methods=['POST'])
@login_required
@rate_limit(30, 60)
def add_pomo_session():
    """Biten çalışma seansını hesaba yazar: {date, sessions?, minutes?}.
    sessions/minutes verilmezse 1 seans / 25 dk sayılır (eski localStorage
    istatistiklerini taşımak için toplu değer de gönderilebilir)."""
    from datetime import date, timedelta
    body = request.get_json(silent=True) or {}
    day = _client_date(body).isoformat()
    try:
        sessions = max(0, min(int(body.get('sessions', 1)), 48))
        minutes  = max(0, min(int(body.get('minutes', 25 * sessions)), 24 * 60))
    except (TypeError, ValueError):
        return jsonify({'error': 'Geçersiz değer.'}), 400
    todo_id = body.get('todo_id')
    if not isinstance(todo_id, int) or isinstance(todo_id, bool):
        todo_id = None
    cutoff = (date.today() - timedelta(days=POMO_KEEP_DAYS)).isoformat()
    def _add(data):
        log = data.get('pomo_log') or {}
        entry = log.get(day) or {'s': 0, 'm': 0}
        entry['s'] += sessions
        entry['m'] += minutes
        log[day] = entry
        data['pomo_log'] = {k: v for k, v in log.items() if k >= cutoff}
        # Seans bir göreve bağlıysa dakikayı görevin üstüne de yaz
        if todo_id is not None:
            for t in data.get('todos', []):
                if t.get('id') == todo_id:
                    t['mins'] = min(int(t.get('mins') or 0) + minutes, 100000)
                    break
    data = atomic_update(_add)
    if todo_id is not None:
        return jsonify({'pomo_log': data['pomo_log'], 'todos': data.get('todos', [])})
    return jsonify(data['pomo_log'])


# ── Yedek ──────────────────────────────────────────────────────────────────────

@app.route('/api/export')
@login_required
@rate_limit(10, 60)
def export_data():
    """Kullanıcının kendi verisini (notlar, görevler, alışkanlıklar...) JSON
    dosyası olarak indirir. Şifre / güvenlik cevabı / Spotify jetonları
    kullanıcı satırının ayrı sütunlarında durur, buraya girmez."""
    from datetime import date
    payload = {
        'app': 'dashboard',
        'exported_at': date.today().isoformat(),
        'username': current_user.username,
        'data': load_data(),
    }
    body = json.dumps(payload, ensure_ascii=False, indent=2)
    fname = f'dashboard-yedek-{date.today().isoformat()}.json'
    return app.response_class(body, mimetype='application/json', headers={
        'Content-Disposition': f'attachment; filename="{fname}"',
        'Cache-Control': 'no-store',
    })


# ── Uygulama olarak kurulum (PWA) ──────────────────────────────────────────────

@app.route('/manifest.webmanifest')
def web_manifest():
    manifest = {
        'name': 'Gece Masası — Dashboard',
        'short_name': 'Masa',
        'description': 'Notların, görevlerin, alışkanlıkların ve müziğin tek masada.',
        'start_url': '/',
        'scope': '/',
        'display': 'standalone',
        'background_color': '#16110d',
        'theme_color': '#16110d',
        'lang': 'tr',
        'icons': [
            {'src': '/static/icons/icon-192.png', 'sizes': '192x192', 'type': 'image/png'},
            {'src': '/static/icons/icon-512.png', 'sizes': '512x512', 'type': 'image/png'},
            {'src': '/static/icons/icon-maskable-512.png', 'sizes': '512x512', 'type': 'image/png', 'purpose': 'maskable'},
        ],
    }
    return app.response_class(json.dumps(manifest, ensure_ascii=False),
                              mimetype='application/manifest+json')


@app.route('/sw.js')
def service_worker():
    # Kök kapsamlı olması için /static altında değil, burada sunulur.
    resp = app.send_static_file('sw.js')
    resp.headers['Content-Type'] = 'application/javascript'
    resp.headers['Cache-Control'] = 'no-cache'
    resp.headers['Service-Worker-Allowed'] = '/'
    return resp


# ── Calendar Notes API ─────────────────────────────────────────────────────────

@app.route('/api/calendar-notes', methods=['POST'])
@login_required
@rate_limit(60, 60)
def save_calendar_note():
    body = request.get_json(silent=True)
    date_str = _text((body or {}).get('date'), 10)
    if not re.fullmatch(r'\d{4}-\d{2}-\d{2}', date_str):
        return jsonify({'error': 'Geçerli bir tarih (YYYY-AA-GG) zorunludur.'}), 400
    note_text = _text(body.get('note'), 1000)
    def _save(data):
        if 'calendar_notes' not in data:
            data['calendar_notes'] = {}
        if note_text:
            data['calendar_notes'][date_str] = note_text
        else:
            data['calendar_notes'].pop(date_str, None)
    data = atomic_update(_save)
    return jsonify(data['calendar_notes'])


# ── Rates (Döviz / Kripto / Altın) ────────────────────────────────────────────

_rates_cache = {}

@app.route('/api/rates')
@login_required
@rate_limit(10, 60)
def get_rates():
    now = time.time()
    if 'data' in _rates_cache and now - _rates_cache.get('time', 0) < 300:
        return jsonify(_rates_cache['data'])

    result = {}

    # Forex: USD/TRY ve EUR/TRY
    try:
        fx = open_url('https://api.frankfurter.app/latest?base=USD&symbols=TRY,EUR,GBP')
        usd_try = fx['rates']['TRY']
        usd_eur = fx['rates']['EUR']
        usd_gbp = fx['rates']['GBP']
        result['USD/TRY'] = round(usd_try, 2)
        result['EUR/TRY'] = round(usd_try / usd_eur, 2)
        result['GBP/TRY'] = round(usd_try / usd_gbp, 2)
        result['_usd_try'] = usd_try
    except Exception as e:
        print(f"Forex fetch failed: {e}", flush=True)

    # BTC/USD — blockchain.info (primary) → coincap (fallback)
    try:
        btc = open_url('https://blockchain.info/ticker')
        result['BTC/USD'] = round(float(btc['USD']['last']), 0)
    except Exception as e:
        print(f"BTC fetch failed (blockchain.info): {e}", flush=True)
        try:
            d = open_url('https://api.coincap.io/v2/assets/bitcoin')
            result['BTC/USD'] = round(float(d['data']['priceUsd']), 0)
        except Exception as e2:
            print(f"BTC fetch failed (coincap): {e2}", flush=True)

    def yahoo_price(symbol):
        url = f'https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(symbol)}'
        d = open_url(url)
        return float(d['chart']['result'][0]['meta']['regularMarketPrice'])

    # ETH/USD — Yahoo Finance (primary) → Kraken (fallback)
    try:
        result['ETH/USD'] = round(yahoo_price('ETH-USD'), 2)
    except Exception as e:
        print(f"ETH fetch failed (yahoo): {e}", flush=True)
        try:
            kr = open_url('https://api.kraken.com/0/public/Ticker?pair=ETHUSD')
            key = next(k for k in kr['result'] if 'ETH' in k)
            result['ETH/USD'] = round(float(kr['result'][key]['c'][0]), 2)
        except Exception as e2:
            print(f"ETH fetch failed (kraken): {e2}", flush=True)

    # Gram Altın — Yahoo Finance GC=F (primary) → metals.live (fallback)
    try:
        gold_oz_usd = yahoo_price('GC=F')
        usd_try = result.get('_usd_try', 1)
        result['Gram Altın'] = round((gold_oz_usd / 31.1035) * usd_try, 2)
    except Exception as e:
        print(f"Gold fetch failed (yahoo): {e}", flush=True)
        try:
            gd = open_url('https://api.metals.live/v1/spot')
            gold_oz_usd = float(gd[0]['gold'])
            usd_try = result.get('_usd_try', 1)
            result['Gram Altın'] = round((gold_oz_usd / 31.1035) * usd_try, 2)
        except Exception as e2:
            print(f"Gold fetch failed (metals.live): {e2}", flush=True)

    result.pop('_usd_try', None)
    # Only cache if we have a complete result; otherwise retry sooner
    _rates_cache['data'] = result
    _rates_cache['time'] = now if len(result) >= 5 else now - 240  # retry in 60s if incomplete
    return jsonify(result)


# ── Weather ────────────────────────────────────────────────────────────────────

weather_cache = {}

WTTR_CODE_MAP = {
    113: ('Açık',            '☀️',  'sunny'),
    116: ('Parçalı bulutlu', '⛅',  'cloudy'),
    119: ('Bulutlu',         '☁️',  'cloudy'),
    122: ('Kapalı',          '☁️',  'cloudy'),
    143: ('Sisli',           '🌫️', 'cloudy'),
    248: ('Sisli',           '🌫️', 'cloudy'),
    260: ('Sisli',           '🌫️', 'cloudy'),
    200: ('Fırtınalı',       '⛈️', 'stormy'),
    386: ('Fırtınalı',       '⛈️', 'stormy'),
    389: ('Fırtınalı',       '⛈️', 'stormy'),
    392: ('Fırtınalı',       '⛈️', 'stormy'),
    395: ('Fırtınalı',       '⛈️', 'stormy'),
}
WTTR_RAIN = {176, 263, 266, 281, 284, 293, 296, 299, 302, 305, 308, 353, 356, 359}
WTTR_SNOW = {179, 182, 185, 227, 230, 323, 326, 329, 332, 335, 338, 350, 362, 365, 368, 371, 374, 377}


def open_url(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
    with urllib.request.urlopen(req, timeout=15) as res:
        return json.loads(res.read().decode())


def fetch_weather_data(city):
    url  = f"https://wttr.in/{urllib.parse.quote(city)}?format=j1"
    data = open_url(url)
    cur  = data['current_condition'][0]
    nearest   = data.get('nearest_area', [{}])[0]
    city_name = nearest.get('areaName', [{}])[0].get('value', city)

    temp       = int(cur['temp_C'])
    feels_like = int(cur['FeelsLikeC'])
    humidity   = int(cur['humidity'])
    wind       = int(cur['windspeedKmph'])
    code       = int(cur['weatherCode'])

    if code in WTTR_CODE_MAP:
        desc, icon, anim_type = WTTR_CODE_MAP[code]
    elif code in WTTR_RAIN:
        desc, icon, anim_type = 'Yağmurlu', '🌧️', 'rainy'
    elif code in WTTR_SNOW:
        desc, icon, anim_type = 'Karlı', '🌨️', 'snowy'
    else:
        desc, icon, anim_type = 'Parçalı bulutlu', '⛅', 'cloudy'

    return {
        'city': city_name, 'temp': temp, 'feels_like': feels_like,
        'humidity': humidity, 'wind': wind,
        'desc': desc, 'icon': icon, 'anim_type': anim_type,
    }


def fetch_weather_openmeteo(city):
    """Fallback: Open-Meteo (free, no key). Geocodes city first."""
    geo = open_url(f'https://geocoding-api.open-meteo.com/v1/search?name={urllib.parse.quote(city)}&count=1&language=tr&format=json')
    loc = geo['results'][0]
    lat, lon = loc['latitude'], loc['longitude']
    city_name = loc.get('name', city)
    wx = open_url(
        f'https://api.open-meteo.com/v1/forecast?latitude={lat}&longitude={lon}'
        f'&current=temperature_2m,apparent_temperature,relative_humidity_2m,'
        f'wind_speed_10m,weather_code&wind_speed_unit=kmh'
    )
    cur = wx['current']
    temp       = int(round(cur['temperature_2m']))
    feels_like = int(round(cur['apparent_temperature']))
    humidity   = int(cur['relative_humidity_2m'])
    wind       = int(round(cur['wind_speed_10m']))
    code       = int(cur['weather_code'])

    # WMO weather codes → description
    WMO = {
        0: ('Açık', '☀️', 'sunny'),
        1: ('Az bulutlu', '🌤️', 'cloudy'), 2: ('Parçalı bulutlu', '⛅', 'cloudy'),
        3: ('Kapalı', '☁️', 'cloudy'),
        45: ('Sisli', '🌫️', 'cloudy'), 48: ('Sisli', '🌫️', 'cloudy'),
        51: ('Çisenti', '🌦️', 'rainy'), 53: ('Çisenti', '🌦️', 'rainy'), 55: ('Çisenti', '🌦️', 'rainy'),
        61: ('Yağmurlu', '🌧️', 'rainy'), 63: ('Yağmurlu', '🌧️', 'rainy'), 65: ('Yağmurlu', '🌧️', 'rainy'),
        71: ('Karlı', '🌨️', 'snowy'), 73: ('Karlı', '🌨️', 'snowy'), 75: ('Karlı', '🌨️', 'snowy'),
        80: ('Sağanak', '🌧️', 'rainy'), 81: ('Sağanak', '🌧️', 'rainy'), 82: ('Sağanak', '🌧️', 'rainy'),
        95: ('Fırtınalı', '⛈️', 'stormy'), 96: ('Dolu', '⛈️', 'stormy'), 99: ('Dolu', '⛈️', 'stormy'),
    }
    desc, icon, anim_type = WMO.get(code, ('Parçalı bulutlu', '⛅', 'cloudy'))
    return {
        'city': city_name, 'temp': temp, 'feels_like': feels_like,
        'humidity': humidity, 'wind': wind,
        'desc': desc, 'icon': icon, 'anim_type': anim_type,
    }


@app.route('/api/weather')
@login_required
@rate_limit(10, 60)
def get_weather():
    city = _text(request.args.get('city'), 80) or 'Istanbul'
    now  = time.time()

    if city in weather_cache and now - weather_cache[city]['time'] < 600:
        return jsonify(weather_cache[city]['data'])

    # Try Open-Meteo first (more reliable), then wttr.in as fallback
    for fetcher in (fetch_weather_openmeteo, fetch_weather_data):
        try:
            result = fetcher(city)
            if len(weather_cache) > 200:   # rastgele şehir adlarıyla bellek şişmesin
                weather_cache.clear()
            weather_cache[city] = {'data': result, 'time': now}
            return jsonify(result)
        except Exception as e:
            print(f"Weather fetch failed ({fetcher.__name__}): {type(e).__name__}: {e}", flush=True)

    if city in weather_cache:
        stale = dict(weather_cache[city]['data'])
        stale['stale'] = True
        return jsonify(stale)

    return jsonify({'error': 'Hava durumu alınamadı'}), 500


# ── Spotify ────────────────────────────────────────────────────────────────────

@app.route('/spotify/login')
@login_required
def spotify_login():
    # state: dönüşte aynı tarayıcıdan başlatıldığını doğrular (OAuth CSRF'e karşı)
    session['spotify_state'] = secrets.token_urlsafe(24)
    params = urllib.parse.urlencode({
        'client_id':     SPOTIFY_CLIENT_ID,
        'response_type': 'code',
        'redirect_uri':  SPOTIFY_REDIRECT_URI,
        'scope':         SPOTIFY_SCOPES,
        'state':         session['spotify_state'],
    })
    return redirect(f'https://accounts.spotify.com/authorize?{params}')


@app.route('/spotify/disconnect')
@login_required
def spotify_disconnect():
    clear_spotify_tokens()
    return redirect('/')


@app.route('/callback')
@login_required
def spotify_callback():
    code = request.args.get('code')
    expected = session.pop('spotify_state', None)
    if not expected or not secrets.compare_digest(expected, request.args.get('state', '')):
        return 'Hata: geçersiz Spotify yanıtı (state uyuşmuyor). Tekrar bağlanmayı dene.', 400
    if not code:
        return 'Hata: kod alınamadı', 400

    credentials = base64.b64encode(
        f'{SPOTIFY_CLIENT_ID}:{SPOTIFY_CLIENT_SECRET}'.encode()
    ).decode()
    data = urllib.parse.urlencode({
        'grant_type':   'authorization_code',
        'code':         code,
        'redirect_uri': SPOTIFY_REDIRECT_URI,
    }).encode()

    req = urllib.request.Request(
        'https://accounts.spotify.com/api/token',
        data=data,
        headers={
            'Authorization': f'Basic {credentials}',
            'Content-Type':  'application/x-www-form-urlencoded',
        }
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as res:
            tokens = json.loads(res.read().decode())
    except Exception:
        return 'Spotify şu an yanıt vermedi. Biraz sonra tekrar bağlanmayı dene.', 502

    set_spotify_tokens(tokens['access_token'], tokens.get('refresh_token', ''))
    return redirect('/')


def refresh_spotify_token():
    tokens = get_spotify_tokens()
    refresh_token = tokens.get('refresh_token', '')
    if not refresh_token:
        return False
    try:
        credentials = base64.b64encode(
            f'{SPOTIFY_CLIENT_ID}:{SPOTIFY_CLIENT_SECRET}'.encode()
        ).decode()
        data = urllib.parse.urlencode({
            'grant_type':    'refresh_token',
            'refresh_token': refresh_token,
        }).encode()
        req = urllib.request.Request(
            'https://accounts.spotify.com/api/token',
            data=data,
            headers={
                'Authorization': f'Basic {credentials}',
                'Content-Type':  'application/x-www-form-urlencoded',
            }
        )
        with urllib.request.urlopen(req, timeout=10) as res:
            new_tokens = json.loads(res.read().decode())
        set_spotify_tokens(
            new_tokens['access_token'],
            new_tokens.get('refresh_token') or refresh_token
        )
        return True
    except Exception:
        return False


@app.route('/api/spotify')
@login_required
def get_spotify(_retried=False):
    token = get_spotify_tokens().get('access_token', '')
    if not token:
        return jsonify({'connected': False})

    try:
        req = urllib.request.Request(
            'https://api.spotify.com/v1/me/player/currently-playing',
            headers={'Authorization': f'Bearer {token}'}
        )
        with urllib.request.urlopen(req, timeout=8) as res:
            if res.status == 204:
                return jsonify({'connected': True, 'playing': False})
            data = json.loads(res.read().decode())

        item = data.get('item', {})
        return jsonify({
            'connected':  True,
            'playing':    data.get('is_playing', False),
            'title':      item.get('name', ''),
            'artist':     ', '.join(a['name'] for a in item.get('artists', [])),
            'album_art':  item.get('album', {}).get('images', [{}])[0].get('url', ''),
            'progress':   data.get('progress_ms', 0),
            'duration':   item.get('duration_ms', 0),
        })
    except urllib.error.HTTPError as e:
        if e.code == 401:
            # Yenilenen jeton da reddedilirse tekrar denemeyiz (sonsuz döngü olmasın).
            if not _retried and refresh_spotify_token():
                return get_spotify(_retried=True)
            clear_spotify_tokens()
            return jsonify({'connected': False})
        return jsonify({'connected': True, 'playing': False})
    except Exception:
        return jsonify({'connected': True, 'playing': False})


# ── Müzik kaynağı + YouTube Music (ListenBrainz üzerinden) ─────────────────────
# YouTube Music'in "şu an çalan" API'si yok. Kullanıcı tarayıcısına Web Scrobbler
# eklentisini kurup ListenBrainz'e bağlar; biz ListenBrainz'in herkese açık
# playing-now ucunu okuruz (anahtar gerekmez).

LB_USER_RE = re.compile(r'^[\w.\- ]{1,64}$')
LB_CACHE_TTL = 8
_lb_cache = {}   # kullanıcı adı (küçük harf) -> (zaman, sonuç)
_YT_ID_RE = re.compile(r'^[\w-]{11}$')


def _yt_thumb(info):
    """Web Scrobbler'ın gönderdiği origin_url'den YouTube kapak görseli."""
    url = str((info or {}).get('origin_url') or '')
    try:
        parsed = urllib.parse.urlparse(url)
    except ValueError:
        return ''
    host = (parsed.hostname or '').lower()
    if not (host == 'youtu.be' or host.endswith('youtube.com')):
        return ''
    vid = parsed.path.lstrip('/') if host == 'youtu.be' else \
        (urllib.parse.parse_qs(parsed.query).get('v') or [''])[0]
    return f'https://i.ytimg.com/vi/{vid}/hqdefault.jpg' if _YT_ID_RE.match(vid) else ''


def _fetch_playing_now(username):
    key = username.lower()
    hit = _lb_cache.get(key)
    if hit and time.time() - hit[0] < LB_CACHE_TTL:
        return hit[1]
    url = ('https://api.listenbrainz.org/1/user/'
           f'{urllib.parse.quote(username, safe="")}/playing-now')
    req = urllib.request.Request(url, headers={'User-Agent': 'dashboard/1.0'})
    try:
        with urllib.request.urlopen(req, timeout=6) as res:
            payload = json.loads(res.read().decode()).get('payload') or {}
        listens = payload.get('listens') or []
        if not listens:
            result = {'connected': True, 'playing': False}
        else:
            meta = listens[0].get('track_metadata') or {}
            info = meta.get('additional_info') or {}
            result = {
                'connected': True,
                'playing':   True,
                'title':     _text(meta.get('track_name'), 200),
                'artist':    _text(meta.get('artist_name'), 200),
                'album_art': _yt_thumb(info),
            }
    except urllib.error.HTTPError as e:
        result = {'connected': True, 'playing': False,
                  'error': 'not_found' if e.code == 404 else 'unavailable'}
    except Exception:
        result = {'connected': True, 'playing': False, 'error': 'unavailable'}
    _lb_cache[key] = (time.time(), result)
    if len(_lb_cache) > 500:
        _lb_cache.clear()
    return result


@app.route('/api/music/source', methods=['POST'])
@login_required
@rate_limit(30, 60)
def set_music_source():
    source = (request.get_json(silent=True) or {}).get('source')
    if source not in MUSIC_SOURCES:
        return jsonify({'error': 'Geçersiz müzik kaynağı.'}), 400
    atomic_update(lambda data: data.update({'music_source': source}))
    return jsonify({'music_source': source})


@app.route('/api/music/listenbrainz', methods=['POST'])
@login_required
@rate_limit(20, 60)
def set_listenbrainz_user():
    name = _text((request.get_json(silent=True) or {}).get('username'), 64)
    if name and not LB_USER_RE.match(name):
        return jsonify({'error': 'Geçersiz ListenBrainz kullanıcı adı.'}), 400
    atomic_update(lambda data: data.update({'listenbrainz_user': name}))
    return jsonify({'listenbrainz_user': name})


@app.route('/api/music/youtube')
@login_required
@rate_limit(40, 60)
def get_youtube_music():
    name = load_data().get('listenbrainz_user') or ''
    if not name:
        return jsonify({'connected': False})
    result = dict(_fetch_playing_now(name))
    result['user'] = name
    return jsonify(result)


# ── Startup ────────────────────────────────────────────────────────────────────

init_db()

if __name__ == '__main__':
    app.run(debug=True)
