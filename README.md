# 🚀 Personal Dashboard

🌐 **[Canlı Demo](https://dashboard-zeta-ten-43.vercel.app/)**

Kişisel kullanım için geliştirilmiş, tek sayfadan oluşan bir **fullstack dashboard** uygulaması. Günlük hayatı kolaylaştırmak için birçok özelliği tek ekranda sunar.

---

## ✨ Özellikler

| Özellik | Açıklama |
|---|---|
| 🕐 **Saat & Takvim** | Gerçek zamanlı saat, aylık takvim, takvimde ki günlere not ekleme ve 2 farklı şehrin saatini aynı anda görme (büyük/küçük format) |
| 🌤️ **Hava Durumu** | İstediğin şehri yazarak güncel hava durumu bilgisi alma |
| 🔗 **Kısayollar** | Sık kullanılan sitelere hızlı erişim linkleri |
| 🔔 **Hatırlatıcılar** | Zamanlı ve tekrarlayan hatırlatıcı oluşturma |
| ✅ **Yapılacaklar** | Görev ekleme, tamamlama ve takip |
| 📝 **Hızlı Notlar** | Anlık not alma alanı |
| 🍅 **Pomodoro** | Çalışma/mola zamanlayıcısı; istatistikler hesaba kaydedilir (her cihazda aynı), son 7 günün çubuk grafiği |
| 🔥 **Alışkanlıklar** | Günlük alışkanlık takibi, seri (streak) sayacı, son 7 günü geriye dönük işaretleme, 12 haftalık ısı haritası |
| 🪵 **Gece Masası teması** | Dokulu masa üstü görünümü (ahşap, kağıt, spiralli masa takvimi, çizgili defter); lamba ışığı günün saatine göre değişir |
| ◈ **Tasarım paneli** | ⋯ menüsünden kart çerçevesi, ekran çerçevesi (neon, duman, kızıl, altın), arka plan (ahşap, granit, geçişli, yıldızlı) ve kart yüzeyi (doku, buzlu cam, mürekkep, kömür mat) seçimi |
| 📈 **Piyasalar** | Döviz, kripto ve altın fiyatları |
| 🎵 **Spotify** | Spotify entegrasyonu ile müzik kontrolü |
| 👋 **Kişiselleştirilmiş Karşılama** | Kullanıcı adına ve günün saatine göre dinamik karşılama mesajı (günaydın / iyi günler / iyi akşamlar / iyi geceler) |
| 🔐 **Hesap Sistemi** | Kayıt ve giriş sistemi — her kullanıcı kendi verilerini (notlar, görevler, hatırlatıcılar, kısayollar vb.) ayrı ayrı görür |

---

## 🛠️ Teknolojiler

**Frontend**
- HTML5, CSS3, JavaScript (Vanilla)

**Backend**
- Python 3
- Flask

**Veritabanı**
- PostgreSQL

---

## 📁 Dosya düzeni

```
app.py                 Flask sunucusu ve API
templates/index.html   Ana sayfa (yalnızca HTML iskeleti)
static/desk.css        Tüm stiller (temalar, tasarım paneli)
static/js/             Sayfanın JavaScript'i, bölüm bölüm:
  core.js              ortak durum, API yardımcıları, init()
  clock-weather.js     saat, selamlama, hava durumu, tema
  tasks.js             yapılacaklar, notlar, kısayollar
  pomodoro.js          pomodoro ve göreve bağlama
  reminders.js         hatırlatıcılar
  habits.js            alışkanlıklar
  calendar.js          takvim ve pazar özeti
  music.js             Spotify / YouTube Music, kapak ışığı
  rates.js             piyasalar ve EUR/TRY grafiği
  ui.js                düzen, kurulum, tasarım paneli, emoji seçici, ⋯ menüsü (en son yüklenir, init() çağırır)
tests/                 Testler
```

CSS veya JS değiştirdiğinde `templates/index.html` başındaki `{% set v = '…' %}` sayısını artır: tarayıcılar eski dosyayı önbellekten göstermesin.

## 🧪 Testler

```
python tests/run_all.py        # hepsi; -v ile ayrıntılı
```

Her test kendi geçici klasöründe boş bir SQLite veritabanıyla çalışır; `DATABASE_URL` her zaman kaldırılır, yani testler canlı veritabanına dokunmaz.

---

## 📄 Lisans

[MIT](LICENSE)
