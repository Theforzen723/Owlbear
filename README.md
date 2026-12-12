# Ajan Yetenekleri v2 — Owlbear Rodeo eklentisi (Valorant D&D)

## Oyuncu ekranları
- **Ajanım**: Kendi ajanın büyük kartla: yetenekler (tıkla → Hazır/Aktif/Kullanıldı), ulti puanları,
  Tarkov tarzı vücut şeması, kalkan, envanter, bu turun alımları (geri satış).
- **Mağaza**: Sadece kendi ajanın için alışveriş. Silah, kalkan, yetenek şarjı, **Medikal** malzemeler.
  Satın alma fazında bu tur aldıklarını **↩ Sat** ile geri satabilirsin; savaş başlayınca alımlar kesinleşir.
- **Takım**: Takım arkadaşlarının yetenek/ulti/can durumu (salt okunur), düşmanlar ayrı bölümde.
- Oyuncular sadece kendilerine atanmış ajanı kontrol eder; dolmamış ultiye basamaz.

## DM ekranları
- **Ajanlar**: Bütün ajanlar, düzenleyici (ikon, ses, ulti müziği, fiyat, şarj, gösteri), ❤ can penceresi.
- **Mağaza**: Herhangi bir ajan için alışveriş, kredi düzenleme, herkese kredi.
- **Tablo**: Tüm ajanlar tek ekranda: sahip oyuncu ataması, kredi, +200 leş ödülü, ulti puanı, can, 🙈 can gizleme.
- **Tur**: Satın alma fazı → Savaş → Kazandık/Kaybettik. Ödüller, kredi tavanı, kanama hasarı,
  tur başı ulti puanı, yetenek yenileme, can yenileme ayarları.
- **Günlük**: Kim ne aldı, kim ulti attı, hasarlar, tur sonuçları. Son 12 olay ↩ ile geri alınabilir.
- **Şablon**: Ajan kitlerini (ad, görsel, yetenekler, ses, müzik, fiyat) kaydet, seçili tokenlara tek tıkla uygula,
  JSON olarak dışa/içe aktar. Şablonlar GM'in tarayıcısında saklanır.

## v2.2 yenilikleri
- **⚔ Ateş et**: Saldıran → hedef, mermi sayısı (silahın seri atışına kadar, her ek mermi −1), nişan (rastgele ya da bölge, kafa −5),
  siper (açık 10 / yarım 13 / tam 16 / smoke 18), ek değiştirici. d20 + silah isabeti ≥ zorluk → isabet; 20 = kafaya kritik, 1 = ıska.
  Hasar Valorant profili (kafa / gövde+kollar / bacak), kalkan ve Tarkov yayılma kurallarıyla uygulanır. Kol sakatlığı ve ağrı isabet cezası verir.
  Oyuncunun düşman token'ını düzenleme izni yoksa isabet GM'in eklentisine gönderilip orada uygulanır.
- **Kill feed**: biri ölünce herkesin ekranının sağ üstünde "Ayşe [VANDAL] 🎯 Haydut". Leş/ölüm otomatik sayılır (K/Ö/A).
- **Skor**: biz – onlar, tur rozetinde ve HUD'da.
- **Ölüm kuralı**: Valorant (ölen silahını, kalkanını, envanterini kaybeder, yeni turda dirilir) ya da Tarkov (ölüm kalıcı).
- **Kayıp serisi**: 1900 → 2400 → 2900 (ayarlanabilir). **Spike ödülü** +300.
- **💣 Spike sayacı**: herkesin ekranında geri sayım ve hızlanan bip; duraklat / etkisizleştir / patlat.
- **Sıra takibi**: d20 inisiyatif, sıradaki token haritada altın halkayla işaretlenir, "Sıra sende!" uyarısı, ölüler atlanır.
- **Yetenek alanları**: yeteneğe alan tanımla (smoke, molly, duvar, yavaşlatma, iyileştirme ya da özel renk/boyut/süre).
  Yetenek kullanılınca haritaya alan bırakılır; sürüklenip döndürülebilir; süresi (sıra turu) ya da tur bitince silinir.
- **Oyun yedeği**: Şablon sekmesinde bütün ajanları ve tur durumunu JSON olarak yedekle / geri yükle.
- Silah hasarları `public/magaza/silahlar.json` içinde `dmg: {head, body, leg}`, `burst`, `acc`, `pellets` alanlarıyla değiştirilebilir.

## 🎬 Sinema (v2.1) — bölüm sonu videosu
- DM **Sinema** sekmesinden bir videoyu **herkese tam ekran** oynatır. Harita tıklanamaz, video bitince kendiliğinden kapanır.
- **Zorunlu izleme**: oyuncular atlayamaz; pencereyi kapatırsa kaldığı yerden yeniden açılır. Kapalıysa oyuncuda "Atla ✕" çıkar.
- Herkes aynı anda başlar; geç katılan ya da sayfayı yenileyen videoya kaldığı yerden katılır.
- DM ekranının köşesinde **⏹ Herkes için durdur**.
- Tarayıcı sesli otomatik oynatmayı engellerse video sessiz başlar ve "🔊 Sesi açmak için tıkla" düğmesi çıkar.
- Videolar: `public/videolar/` (MP4/WebM; 720p H.264, 50 MB altı önerilir) ya da herkese açık doğrudan .mp4 linki.

## Can sistemi (Escape From Tarkov)
| Bölge | Can |
|---|---|
| Kafa | 35 |
| Göğüs | 85 |
| Mide | 70 |
| Sol / Sağ kol | 60 |
| Sol / Sağ bacak | 65 |

- Kafa ya da göğüs 0 → ölüm.
- Kol/bacak/mide 0 → **kararır**. Kararmış bölgeye gelen hasar sağlam bölgelere dağılır (kol ×0.7, bacak ×1, mide ×1.5).
- **Kalkan** göğüs ve mideye gelen hasarı önce kendi üstüne alır (hafif 25, ağır 50).
- **Kanama** (hafif/ağır) her tur sonunda hasar verir. **Kırık**: topallama / nişan titremesi.
- Medikal: Bandaj (hafif kanama), Turnike (ağır kanama), Atel (kırık), AI-2 (+50), IFAK (+100, hafif kanama),
  Grizzly (+175, kanama, kırık), CMS (kararmış uzvu açar, maks. can −%15), Ağrı kesici.
- Token'ın üstünde 7 bölmeli can barı, kalkan çizgisi ve 🩸/🦴/☠ işaretleri görünür.

## Kurulum / güncelleme
```bash
npm install
npm run dev     # deneme: Owlbear'a http://localhost:5173/manifest.json ekle
npm run build   # yayın: dist klasörünü Netlify'a sürükle
```
Klasörler: `public/ikonlar`, `public/karakterler`, `public/sesler`, `public/muzikler`, `public/videolar` (listeler build sırasında otomatik oluşur),
`public/magaza/silahlar.json` (silah/kalkan fiyatları), `public/magaza/<silah-id>.png` (isteğe bağlı silah görseli).

> `ikonlar/yetenek-*.png` ve `ikonlar/valorant-*.png` Riot'a ait; eklenti herkese açık yayınlanırsa çıkarılmalı.

## v2.5
- **Yeni hazır ajanlar** (Şablon → Eklentideki hazır ajanlar): Zael (Sentinel), Kuklacı (2 setli), Xayah. Hepsinin ikonu, banner'ı var; Zael ve Kuklacı'nın karakter görseli de var.
- **Yetenek setleri:** Bir yeteneğe "Set 1 / Set 2" verilebilir. Baloncuklarda sadece aktif setin yetenekleri görünür. "⇄" işaretli yetenek kullanılınca ajan sonraki sete geçer. Baloncuk sırasının başındaki SET düğmesiyle elle de değiştirilebilir.
- **Ajan adına göre otomatik banner:** Ajanın banner'ı atanmamışsa, `bannerlar` klasöründe ajan adıyla aynı adlı dosya (ör. `Phoenix.jpg`) ulti açılınca kendiliğinden kullanılır. Hazır gelenler: Brimstone, Chamber, Deadlock, Fade, Neon, Phoenix, Reyna, Sage, Viper.

## v2.4
- **Bilgisayardan yükle:** İkon, karakter, banner, ses ve müzik galerilerinin en üstünde "📁 Bilgisayardan … yükle" düğmesi var. Resmi seç → eklentinin içinde kırp (sürükle, yakınlaştır, döndür, ikonlarda daire) → Owlbear'a yüklenir → açılan Owlbear penceresinde az önce yüklediğini seç, yeteneğe/ajana atanır.
- **Ses ve müzik kırpma:** Ses dosyasını seç, başlangıç ve uzunluğu ayarla (ses en fazla 8 sn, müzik 25 sn), dinle, yükle. Owlbear sadece resim ve video sakladığı için ses, siyah ekranlı küçük bir videoya çevrilip yüklenir; çalınırken yalnızca sesi kullanılır.
- **Sinema:** "📁 Bilgisayardan MP4 seç" ile videoyu Owlbear depolamana yükle, listede "▶ Herkese oynat". Liste bu tarayıcıda hatırlanır.
- **Ulti banner'ı:** Ajan düzenleyicide "Ulti banner'ı" satırı. Banner varsa ulti açılınca yetenek ikonu yerine geniş banner ekranı boydan boya keser.
- **Hazır ajanlar:** `public/ajanlar/*.json` dosyaları Şablonlar sekmesinde "Eklentideki hazır ajanlar" olarak çıkar. İlk hazır ajan: Maskeli Ajan (C Kanlı Göz, Q Zehir Şişesi, E Lanetli Mermi, X Kafatası Maskesi).
