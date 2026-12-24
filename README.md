# AR Salon Oyunları

Tarayıcıda çalışan, 1-5 kişilik artırılmış gerçeklik oyunları. Kurulum ve derleme adımı yok.

**Oyunlar:** Nişancı (bomba, takım, herkes tek; 3 harita, 8 silah), Yarış (3 pist), Tank Arenası, Yıldız Avı, Sumo, Yılan. Boş yerler botla dolar.

## Oynamak
1. `marker.html` sayfasını yazdırıp halının üstüne **düz** koy ya da başka bir ekranda aç.
2. Biri **Oda kur**'a basar, diğerleri kodla ya da davet bağlantısıyla katılır.
3. Telefonu kâğıda doğrult. Zemin ızgarası çıkınca telefonu sağa sola çevirip odayı tarat, sonra başlat.

**Kontrol:** Yarış ve Tank tek parmakla oynanır; araç yolu izler, tank kendi ateş eder. Nişancıda düşmana dönmek yeter. Daha zorunu isteyen Ayarlar > Kontrol yardımı'nı azaltır.

Kamera ya da kâğıt yoksa "Kamerasız" oynanabilir. Klavye (nişancı): WASD, fare, R, Boşluk, Ctrl, 1-3, G, F, E, B, Tab.
Kamera `https` (ya da `localhost`) ister. Android'de Chrome, iPhone'da Safari 16.4+ önerilir.

## Oda takibi nasıl çalışır?
- **İşaretçi** (`src/ar/detector.js`, `pose.js`): orijini, ölçeği ve zemin düzlemini verir. Yerçekimi sensörü eğimi düzeltir.
- **Zemin haritası** (`src/ar/floor.js`): zemindeki desen noktalarını düzlem üzerinde numaralar, işaretçi görünmezken telefonun yerini onlardan bulur.
- **Dünya motoru** (`src/ar/tracker.js`): 8th Wall Engine her karede hareketi taşır. Yüklenemezse jiroskop kullanılır; Ayarlar'dan kapatılabilir.

## Kod
| Yol | Görev |
| --- | --- |
| `src/sim/` | Oyun kuralları ve botlar. Saf ve belirlenimci; DOM'a dokunmaz. Nişancı verileri `fpsdata.js` |
| `src/match.js`, `src/delta.js` | Host yetkili çalışma, istemci tahmini, fark kodlaması |
| `src/net.js` | PeerJS odası |
| `src/view/` | three.js modelleri, dünyalar, nişancı görünümü |
| `src/cshud.js`, `src/main.js` | Göstergeler, ekranlar, ana döngü |

`npm test` kuralları, ağ gecikmesini, işaretçiyi ve zemin takibini sınar.

## Üçüncü taraf
- [8th Wall Engine](https://github.com/8thwall/engine) © 2026 Niantic Spatial, Inc. Depoda yer almaz, resmî CDN'den özgün hâliyle yüklenir. [XR Engine License Agreement](https://github.com/8thwall/engine/blob/main/LICENSE) kapsamındadır: açık kaynak değildir, ücretli satılan ve değeri esasen bu motordan gelen ürünlerde kullanılamaz, garanti verilmez.
- three.js, PeerJS (MIT), Fredoka ve Saira (OFL): `vendor/LICENSES.txt`

## Sınırlar
- Düz renkli, desensiz zeminde takip zayıflar; kâğıda bakmak konumu her zaman düzeltir.
- Odayı host'un telefonu yürütür; host sayfayı kapatırsa oda kapanır.
