"""Tüm testleri çalıştırır:  python tests/run_all.py   (-v: her satırı göster)

Her test dosyası ayrı bir süreçte, kendi geçici klasöründe ve boş bir SQLite
veritabanıyla çalışır. DATABASE_URL her zaman kaldırılır: testler canlı
(Vercel/PostgreSQL) veritabanına asla dokunmaz.
"""
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
verbose = '-v' in sys.argv

env = dict(os.environ, PYTHONIOENCODING='utf-8')
env.pop('DATABASE_URL', None)
env.pop('SECRET_KEY', None)

failed = []
for name in sorted(f for f in os.listdir(HERE) if f.startswith('test_') and f.endswith('.py')):
    p = subprocess.run([sys.executable, os.path.join(HERE, name)], env=env,
                       capture_output=True, text=True, encoding='utf-8', errors='replace')
    out = p.stdout + p.stderr
    bad = [l for l in out.splitlines() if l.startswith('FAIL') or 'Traceback' in l]
    oks = sum(1 for l in out.splitlines() if l.startswith('OK'))
    ok = p.returncode == 0 and not bad
    print(f"{'✓' if ok else '✗'} {name:<22} {oks} kontrol geçti" + ('' if ok else f', {len(bad)} sorun'))
    if verbose or not ok:
        for line in (out.splitlines() if verbose else bad + out.splitlines()[-15:]):
            print('    ' + line)
    if not ok:
        failed.append(name)

print('\nHepsi geçti.' if not failed else f"\nBaşarısız: {', '.join(failed)}")
sys.exit(1 if failed else 0)
