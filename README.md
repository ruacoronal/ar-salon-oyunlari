# AR Salon Oyunları

Tarayıcıda çalışan, 1-5 kişilik artırılmış gerçeklik oyunları. Kurulum ve derleme adımı yok.

**Oyunlar:** Yarış (3 pist, drift, eşya), Nişancı, Tank Arenası, Yıldız Avı, Sumo, Yılan. Boş yerler botla dolar.

## Oynamak
1. `marker.html` sayfasını yazdırıp halının ortasına koy ya da başka bir ekranda aç.
2. Biri **Oda kur**'a basar, diğerleri kodla ya da davet bağlantısıyla katılır.
3. Herkes telefonunu kâğıda doğrultur, oda sahibi başlatır.

Kamera ya da kâğıt yoksa aynı odada "Kamerasız" oynanabilir. Klavye: ok tuşları/WASD, Boşluk, Shift.
Kamera `https` (ya da `localhost`) ister. Android'de Chrome, iPhone'da Safari 16.4+ önerilir.

## Kod
| Yol | Görev |
| --- | --- |
| `src/ar/` | Kamera, Hiro algılayıcısı (worker), poz hesabı, jiroskop desteği |
| `src/sim/` | Oyun kuralları. Saf ve belirlenimci; DOM'a dokunmaz |
| `src/match.js` | Host yetkili çalışma, istemci tahmini ve düzeltmesi |
| `src/net.js` | PeerJS odası |
| `src/view/` | three.js modelleri, dünyalar, çizim |
| `src/main.js` | Ekranlar, göstergeler, ana döngü |

Yeni oyun: `src/sim/` içine `create / step / bot / standings` veren bir modül ekle, `src/sim/index.js`'e yaz, `world.js`'te görünüşünü tanımla.

## Test
```
npm test                      # kurallar, ağ gecikmesi, işaretçi algılama
npx serve .                   # yerelde çalıştır
```

## Sınırlar
- İşaretçi kadraj dışındayken yön jiroskopla izlenir, konum son görülen yerde kalır. Nişancıda yer değiştirince kâğıda kısaca bakmak konumu düzeltir.
- Odayı host'un telefonu yürütür; host sayfayı kapatırsa oda kapanır.
