# AR Salon Oyunları 🏁

Marker tabanlı, **çok oyunculu (1-5 kişi)** artırılmış gerçeklik oyun **koleksiyonu** — tek bir uygulamada 6 oyun. Tamamen tarayıcıda çalışır, kurulum yok. Instagram'daki "evde AR" videosundan esinlenildi: herkes aynı fiziksel noktaya bakar, oyun gerçek zeminde belirir.

## Oyunlar (lobideki menüden seçilir)
| | Oyun | Amaç |
|---|---|---|
| 🏁 | **Yarış** | Virajlı Mario-Kart tarzı pistte turları ilk tamamla (drift + mini-turbo + boost pedleri). |
| ⭐ | **Toplama** | 60 saniyede zeminde beliren en çok yıldızı topla. |
| 🔫 | **Arena** | Tepeden bakışlı kartlarla birbirinize ateş et; ilk 5 vuruş. |
| 🤼 | **Sumo** | Küçülen platformda rakipleri it; son ayakta kalan kazanır. |
| 🐍 | **Yılan** | İz bırak, rakip/kendi izine ve duvara çarpma; son yaşayan kazanır. |
| 🎯 | **FPS** | **Birinci şahıs** nişancı (videodaki konsept): telefon = gözün. Nişangâhla hedefe ateş et, isabet hitbox'ta cana işler; ilk 6 vuruş. |

### Efektler / "juice"
Uçan puan yazıları (`+1 ⭐`, `-34`), tur/sonuç **banner'ları** (`SON TUR!`, `VURULDUN!`), **ekran flaşı + sarsıntı** (hasar/düşme), isabet/kaza/toplama anında **3B kıvılcımlar**, her modda **minimap** ve yarışta araba-araba **çarpışmalar**.

Host oyunu menüden seçip başlatır; herkeste aynı oyun açılır.

**AI botları:** Host lobide **bot sayısı** seçer; boş yerler botlarla dolar, böylece tek kişi bile dolu bir oda oynar. Botlar her oyuna özel davranır (yarışta pist takibi, arenada nişan alıp ateş, toplamada yıldız avı, sumoda ram, yılanda kaçınma) ve host tarafından simüle edilip ağa yayınlanır.

**Yarış derinliği:** **DRİFT** düğmesini basılı tutup viraja gir, bırakınca **mini-turbo**; pistteki **mavi boost pedlerinden** geçmek de hız verir.

## Nasıl çalışır (mimari)

- **Ortak konum:** [AR.js](https://ar-js-org.github.io/AR.js-Docs/) + **Hiro işaretçisi**. Ortak noktaya konan tek bir marker, tüm telefonların ortak orijini olur; açı/uzaklık farkını AR.js'in poz hesabı çözer. iOS Safari + Android Chrome'da çalışır.
- **3B sahne:** [A-Frame](https://aframe.io) — pist (elips), arabalar, etiketler marker'a çocuk olarak bağlı.
- **Çok oyunculu:** [PeerJS](https://peerjs.com) / WebRTC, **yıldız topolojisi**. Host bir oda kodu alır; diğerleri bağlanır; host gelen mesajları herkese yansıtır. Sunucu kurmana gerek yok (genel PeerJS broker'ı).
- Her araba **kendi telefonunda** simüle edilir, sadece pozisyon/tur yayınlanır. Kendi araban gecikmesiz; rakipler yumuşatılır.

## Dosyalar

```
index.html        # giriş, lobi, HUD
marker.html       # yazdırılabilir Hiro işaretçisi
css/style.css
js/net.js         # PeerJS oda + relay
js/game.js        # motor: sahne, marker, kamera, varlıklar, partiküller, kontrol, ağ dağıtımı
js/modes.js       # 6 oyun modülü (yarış, toplama, arena, sumo, yılan, fps)
js/fx.js          # ekran efektleri: uçan puan, banner, flaş, sarsıntı
js/app.js         # UI akışı + menü + minimap + Net↔motor köprüsü
```

Mimari: ince **motor** (`game.js`) + takılabilir **mod modülleri** (`modes.js`). Her mod kendi fiziğini, skorunu, kazanma koşulunu ve ağ mesajlarını tanımlar; hepsi aynı lobi/marker/kontrolleri paylaşır.

## Çalıştırma — telefonda denemek için HTTPS şart

Kamera (`getUserMedia`) yalnız **HTTPS** veya `localhost`'ta açılır. `file://` ile telefonda kamera açılmaz. Seçenekler:

**A) GitHub Pages (en kolay, ücretsiz):**
1. Bu klasörü bir GitHub deposuna koy.
2. Repo → Settings → Pages → Branch: `main` /root → Save.
3. Verilen `https://kullanıcı.github.io/repo/` adresini tüm telefonlarda aç.

**B) Yerel ağ + hızlı tünel:**
```powershell
npx serve .            # yerelde yayınla (http://localhost:3000)
npx localtunnel --port 3000   # https public adres verir
```
Verilen `https://...loca.lt` adresini telefonlarda aç.

**C) Masaüstünde mantık testi (kamerasız):**
`index.html?debug=1` → kamera yerine sabit tepe kamera; yarış + ağ mantığını denersin. `?debug=1&solo=1` otomatik tek kişilik oda açar.

## Oynanış

1. İşaretçiyi aç (`marker.html`), yazdır veya ikinci bir ekranda göster, ortak noktaya koy.
2. Herkes oyunu açar: biri **Oda Kur** (kodu paylaşır), diğerleri kodla **Katıl**.
3. Telefonları işaretçiye doğrultun; pist belirir.
4. Host menüden **oyunu seçer** ve **Başlat**'a basar → 3-2-1 geri sayım.
5. Kontrol: ekranın altındaki **◀ ▶** (otomatik gaz). Orta düğme oyuna göre değişir: Arena/FPS'te **ATEŞ** (basılı tut = seri ateş), Yarış'ta **DRİFT** (basılı tut + viraj → bırak = mini-turbo). FPS'te ekranda **nişangâh** çıkar ve telefonu çevirerek nişan alırsın. Masaüstünde ok tuşları + Boşluk/Shift.
6. Oyunun kazanma koşulu dolunca sonuç ekranı gelir; host **Yeniden** diyebilir (menüden başka oyuna da geçebilir).

## Bilinen sınırlar / sonraki adımlar

- **Marker görünürde olmalı:** telefon işaretçiyi kaybederse o telefonda sahne kaybolur (AR.js pattern marker doğası). Daha dayanıklı için ileride NFT/görsel-hedef veya WebXR çapası eklenebilir.
- Fizik basit arcade (çarpışma yok). İstersen araba-araba çarpışması, nitro, güçlendirmeler, farklı pistler eklerim.
- Doku yönü (ayna/çevrilme) AR'da ters görünürse söyle, tek satırda düzeltirim.
- PeerJS genel broker'ı nadiren yoğun olabilir; gerekirse kendi broker'ımızı/ayrı TURN'ü ekleriz.

## Sürüm pinleri
A-Frame 1.5.0 · AR.js 3.4.5 · PeerJS 1.5.4
