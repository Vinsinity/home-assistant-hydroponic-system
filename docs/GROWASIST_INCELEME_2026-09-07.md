**GrowAsist: çalışan sistem, eksikler ve geliştirme sırası**

7 Eylül 2026 · Raspberry Pi üzerinde canlı doğrulama ve kaynak incelemesi.

Önerim, Raspberry Pi üzerinde çalışan bağımsız GrowAsist Core'u korumak; ilk geliştirmeyi güvenilir sensör verisi, RDWC devresi ve günlük ekranını birleştirmeye ayırmak. Home Assistant geniş cihaz desteğini sağlayan isteğe bağlı bir köprü olabilir. Mevcut ürünün yeniden yazılması gerekmiyor.

İncelemenin önemli bağlamı: bu görevde açılan `/Users/clay/Documents/GrowAsist` klasörü eski `main` dalında (`8d2d60f`). Pi'de çalışan güncel kaynak ise [diğer çalışma klasöründe](/Users/clay/.codex/worktrees/594d/GrowAsist/README.md), `codex/grow-journal-v2` dalında (`bfdd2bd57fb0`). Canlı sürümün JavaScript ve CSS dosyaları bu klasördeki dosyalarla birebir eşleşti; Pi'nin aktif sürüm yolu da aynı commit'i gösteriyor. İlk incelemede eski main üzerinde bulunan günlük eksikleri ve geçmişin üzerine yazılması, güncel bağımsız uygulamada çözülmüş. Bu rapor güncel sürümü esas alır. Dallar birleştirilmedi ve çalışan sürüm değiştirilmedi.

**Canlı olarak doğrulanan durum**

| Alan | Sonuç |
| --- | --- |
| Donanım | Raspberry Pi 5 Model B Rev 1.1 |
| İşletim sistemi | Debian GNU/Linux 13, Trixie |
| Ağ adı | `growasist`, `growasist.local` |
| Ethernet | `10.1.1.127`, `88:a2:9e:7c:c7:dd`; bağlantı aktif |
| Wi-Fi | `10.1.1.130`, `88:a2:9e:7c:c7:de`; bağlantı aktif |
| Uygulama | [GrowAsist paneli](http://10.1.1.127), sürüm `0.33.0.dev8` |
| Çalışma biçimi | Bağımsız Core; Home Assistant gerektirmiyor |
| Sağlık | HTTP sağlık yanıtı başarılı, servis aktif, SQLite bütünlük kontrolü başarılı |
| I²C | `/dev/i2c-1` mevcut ve uygulama kullanıcısı erişebiliyor |
| Yetiştirme verisi | 0 yetiştirme, 0 günlük olayı; henüz gerçek bir parti başlatılmamış |
| Otomatik kontrol | Kapalı |
| Yedekleme | Zamanlayıcı aktif; belgelenen varsayılan hedef aynı cihaz üzerinde |

Kullanıcının verdiği Ethernet IP/MAC bilgisi doğrudur. İlk ARP sorgusunun Wi-Fi MAC adresini göstermesinden sonra iki arayüzün adresleri doğrudan Pi'den doğrulandı. Ağ ayarlarına müdahale edilmedi.

Kayıtlı donanım keşfinin son tarihi 29 Ağustos; kayıtlı LAN taraması 28 Ağustos ve 35 aday bildiriyor. Bunlar bugünkü kesintisiz bağlantı durumunu kanıtlamaz. Uygulamanın eski bir `online` bayrağını güncel sağlıklı ölçüm gibi göstermemesi gerekir.

I²C üzerinde yalnız kimlik sorguları ve kayıtlı pH/RTD devrelerinden birer tanı okuması yapıldı. Kalibrasyon, adres değiştirme veya motor çalıştırma yapılmadı.

| Adres | Bugünkü yanıt | Yorumu |
| --- | --- | --- |
| `0x61` | EZO DO, firmware 2.16 | Devre kimliği yanıtlıyor; uygulamada henüz eklenmemiş. Oksijen ölçümü alınmadı. |
| `0x63` | EZO pH, firmware 2.16; tek okuma `0.0` | Uygulamada kayıtlı. Kullanıcı probların masada olduğunu belirtti; bu değer rezervuar pH ölçümü olarak kullanılmaz. |
| `0x64` | I/O hatası | Varsayılan EC adresinde yanıt alınamadı. EC kartının yokluğu kesinleşmez; farklı adres, UART modu veya bağlantı durumu araştırılabilir. |
| `0x66` | EZO RTD, firmware 2.14; tek okuma `-1023.0` | Uygulamada kayıtlı. Normal ortam/su sıcaklığı değildir. Atlas belgesi bunu prob bağlı olmadığındaki değer olarak gösterir. Bağlantı ve prob algılama kontrolü gerekir. |

RTD probu hava sıcaklığını da ölçebilir; masada olması tek başına `-1023` değerini açıklamaz. Kartın I²C yanıtı ile fiziksel probun geçerli ölçümü ayrı durumlar olarak ele alınmalı. [Atlas RTD belgesi, s. 8](https://files.atlas-scientific.com/EZO_RTD_Datasheet.pdf).

**Üründe zaten bulunanlar ve henüz tamamlanmayanlar**

| Alan | Güncel sürümde var | Tamamlanacak bölüm |
| --- | --- | --- |
| Bağımsız ürün | Yerel web paneli, kimlik doğrulama, API, Pi imajı, uygulama sürümü yükleme/geri alma düzeni | Tek ve açık geliştirme/kurulum belgesi; eski ana dal ile güncel ürünün ayrımını giderme |
| Yetiştirme | Başlatma, aşama değiştirme, bitirme, kalıcı parti kimliği ve geçmiş kayıtları | Tamamlanmış partileri seçip inceleyen arşiv deneyimi |
| Kütüphaneler | Bitki kimliği, yetiştirme profili ve besin envanteri birbirinden ayrı | Tür kaydından ayrı tekil bitki, etiket, kova ve konum takibi |
| Tarihsel bağlam | Parti başında bitki, profil, besin, sistem ve cihaz seçimlerinin kopyası saklanıyor | Parti sırasında değişen sensör/konum/hedef bağlarının tarihçesi |
| Günlük | Not, su, besin/pH uygulaması, bakım, kalibrasyon ve aşama olayları | Günün gerçek sensör özeti, bitki/parti filtreleri, geç gözlem kaydı |
| Dayanıklılık | SQLite WAL, atomik kayıt, değiştirilmeyen olaylar, bütünlük kontrolü ve yedek | İkinci fiziksel hedefe yedek ve oradan geri yükleme doğrulaması |
| Fotoğraf | URL içeren fotoğraf olayının veri modeli | Telefondan dosya yükleme, yerel saklama, küçük önizleme, albüm ve karşılaştırma |
| Yerel donanım | Atlas kimliği, PCA9685 adayları, açık cihaz ekleme, sınırlı pompa testi ve kalibrasyon akışı | Sürekli Atlas okuma, prob kalibrasyon ekranı, veri kalitesi ve sensör geçmişi |
| Ağdaki IoT | mDNS, SSDP, TP-Link UDP, Tuya yayınları, port ve MAC üretici bilgilerini birleştiren gerçek keşif | Kimlik doğrulama, gerçek özellik sorgusu, sürekli telemetri ve doğrulanmış kontrol adaptörleri |
| Asistan | HA adaptöründe rapor bağlamı ve entegrasyon çalışmaları | Bağımsız Core için sağlayıcı bağlantısı ve güvenilir veriye dayalı günlük özet |

Bugün en büyük kopukluk şudur: **cihaz bulunuyor ve kaydediliyor, fakat o cihazdan gelen ölçüm yetiştirmenin günlük hayatına akmıyor.** Yeni kütüphane veya daha fazla marka logosu eklemekten önce bu hat tamamlanmalı.

**Önerilen sorumluluklar**

GrowAsist Core; partileri, bitkileri, devreleri, günlükleri, ölçüm geçmişini ve kullanıcı arayüzünü sahiplenmeli. Pi'deki I²C işlemleri tek bir donanım kuyruğundan geçmeli. Başlangıçta bu, mevcut uygulama içinde iyi ayrılmış bir bileşen olabilir; bütün projeyi ayrı servislere bölmek ilk iş olmamalı. Süreç çökmesine dayanması gereken motor denetimi için ayrı donanım gözetimi ayrıca tasarlanmalı.

```mermaid
flowchart LR
    A[Atlas probları] --> B[Pi donanım kuyruğu]
    C[Yerel IoT adaptörleri] --> D[Ortak ölçüm modeli]
    H[İsteğe bağlı Home Assistant köprüsü] --> D
    B --> D
    D --> E[Ölçüm geçmişi ve günlük özet]
    E --> F[GrowAsist: devre, parti ve bitki]
    G[Notlar ve fotoğraflar] --> F
    F --> J[Bugün ekranı ve Grow Assistant]
```

Bu şema önerilen veri akışıdır; tüm kutular bugün çalışıyor anlamına gelmez.

Home Assistant kadar geniş destek istemek, her üreticinin protokolünü GrowAsist içinde yeniden uygulamayı gerektirmemeli. Öncelikli yerel cihazlara doğrudan adaptör yazılır; uzun kuyruktaki cihazlar isteğe bağlı HA köprüsünden alınır. Core, HA kapalıyken günlük tutmaya ve kendi Atlas sensörlerini okumaya devam eder. Köprü ilk olarak seçilmiş sensör durumlarını ve değişiklik olaylarını ortak ölçüm modeline dönüştürebilir. [HA REST API](https://developers.home-assistant.io/docs/api/rest/), [HA WebSocket API](https://developers.home-assistant.io/docs/api/websocket/).

Keşif, eşleştirme, veri okuma ve kontrol birbirinden farklı başarı aşamalarıdır. Home Assistant'ın kendi keşif yardımcıları da destekleyen entegrasyonlara aday bulur; bütün IP cihazları için genel bir sürücü sağlamaz. Buluta bağlı bir ürünün bulunması da yerel kontrol sağlayacağı anlamına gelmez. [HA ağ keşfi](https://developers.home-assistant.io/docs/network_discovery/), [entegrasyonların IoT sınıfları](https://developers.home-assistant.io/docs/creating_integration_manifest/#iot-class).

Kullanıcı cihaz kartında şu durumlardan birini görmeli: “bulundu”, “eşleştirme gerekiyor”, “bağlandı”, “son ölçüm 20 saniye önce”, “veri eskidi”, “prob algılanmıyor” veya “bu model henüz desteklenmiyor”. Destek matrisi marka bazında değil, model ve özellik bazında tutulmalı: kimlik, okuma, yerel çalışma, kontrol ve test edilen firmware.

İlk IoT hedefi mevcut kurulumda doğrulanmış bir Shelly modeli olabilir. Bağlı ayrı Home Assistant kaynağında bir Shelly sıcaklık/nem sensöründen veri alınabildi. Doğrudan adaptör geliştirilecekse cihaz kimliği ile gerçek bileşen durumu ayrı sorgulanmalı; model adından özellik tahmini yeterli değildir. [Shelly resmi API](https://shelly-api-docs.shelly.cloud/gen2/ComponentsAndServices/Shelly/).

MQTT köprüsü sonraki genişletme seçeneklerinden biridir. MQTT discovery, broker'a uygun yapılandırma mesajları yayımlanmasıyla çalışır; ağdaki bütün cihazları kendiliğinden taramaz. [HA MQTT discovery](https://www.home-assistant.io/integrations/mqtt/#mqtt-discovery).

**Bitki takibi ve günlük nasıl somutlaşır?**

RDWC'de ortak rezervuarın pH/EC ölçümünü her bitkinin ayrı ölçümü gibi saklamamak gerekir. Ortam, su devresi, yetiştirme partisi ve tekil bitki bağlantıları açık olmalı. Bir bitkinin başka devreye taşınması tarihli bir olaydır; önceki ölçüm bağını değiştirmez.

| Kayıt | Tutacağı bilgi |
| --- | --- |
| Alan | Oda/çadır, tesis saat dilimi, ilgili ortam sensörleri |
| RDWC devresi | Ortak rezervuar, gerçek çalışma hacmi, su sensörleri ve ilgili ekipman |
| Yetiştirme partisi | Başlangıç/bitiş, seçilmiş tür/çeşit, profil sürümü, devre bağlantısı |
| Tekil bitki | Kalıcı etiket, parti, kova/konum geçmişi, ekim/dikim/çıkarma olayları |
| Günlük olayı | Gerçekleşme zamanı, kayıt zamanı, ilgili devre/parti/bitki, tür, not ve kaynak |
| Fotoğraf | Dosya referansı, çekim zamanı, bitki/parti bağı ve önizleme |
| Ölçüm | Cihaz ve kanal kimliği, değer, birim, zaman, kalite, hata ve kalibrasyon bağlamı |
| Günlük özet | Minimum/maksimum, zaman ağırlıklı ortalama, hedef dışında kalma süresi ve veri kapsaması |

“Bugün” ekranı kullanıcıya tek bir soruyu cevaplamalı: **Bu yetiştirmede bugün ne oldu ve benim yapmam gereken ne var?** Üstte parti/aşama günü ve ölçüm sağlığı; altında su ve ortam özeti; aynı zaman çizgisinde not, fotoğraf, su değişimi, bakım, alarm ve yapılan müdahaleler görünmeli. “Not ekle”, “Fotoğraf ekle”, “Su işlemi kaydet” temel hızlı işlemler olabilir.

Günlük özet yalnız ortalama sayı göstermemeli. Örneğin “sıcaklık verisi günün %40'ında mevcut” ile “24 saat kesintisiz izlenmiş” aynı kesinlikle sunulamaz. Eksik veri boşluk olarak kalmalı. Devrenin su sıcaklığı, aynı devrenin pH/EC kompanzasyonuyla ilişkilendirilmeli; farklı odalardaki sensörler tek ortalamaya karıştırılmamalı.

EC temel iletkenlik ölçümü olarak tutulmalı; PPM gösterilirse kullanılan dönüşüm katsayısı ayrıca saklanmalı. RTD ölçeği ve EC/DO'nun açık çıktı alanları cihazdan okunmalı. Atlas çıkışlarının sırasını varsaymak yanlış birime neden olabilir. [Atlas EC belgesi](https://files.atlas-scientific.com/EC_EZO_Datasheet.pdf), [Atlas pH belgesi](https://files.atlas-scientific.com/pH_EZO_Datasheet.pdf).

Ham ölçümler mevcut yetiştirme state'ine eklenmemeli: her state değişikliği tüm geçmişi tekrar revizyon olarak saklıyor. Saniyeler ölçeğindeki veriler ayrı ölçüm tablolarına, günlük özetler ayrı özet tablolarına yazılmalı. Fotoğraflar da JSON içine gömülmemeli. HA üzerinden alınan geçmiş için HA Recorder'ın saklama/temizleme ayarlarına güvenerek bütün yetiştirme geçmişinin süresiz kalacağı varsayılmamalı. [Recorder](https://www.home-assistant.io/integrations/recorder/).

Yetiştirme hedefleri seçilmiş tür, yöntem ve reçeteye bağlı olmalı. Kütüphane başlangıç örnekleri evrensel optimumlar gibi sunulmamalı. Yapay zekâ ilk olarak ölçüm kapsamını belirten özetler, geçmişle karşılaştırmalar ve bakım önerileri üretebilir. Verisi olmayan hastalık veya besin eksikliği için kesin tanı vermemeli; motor komutunun yetkisi ayrı ve belirli kurallarla çalışan denetimde kalmalı.

**Geliştirme sırası ve bitmiş sayılma koşulları**

| Sıra | Teslimat | Kabul koşulu |
| --- | --- | --- |
| 0 | Güncel kaynak ve çalışma düzeni | Tek güncel ürün rehberi; Pi sürümü/commit'i panelde görünür. Eski HA kurulumu ayrı anlatılır. Yedek geri yüklemesi test ortamında denenir. |
| 1 | Güvenilir Atlas izleme | Kayıtlı pH ve RTD ile başlanır; DO ve EC fiziksel koşulları doğrulandıkça eklenir. Ölçüm zamanı, birim, veri yaşı, prob yok/bağlantı yok durumları ve geçmiş grafiği uçtan uca çalışır. |
| 2 | Günlük ve gerçek bitki bağı | Bir devreye parti ve etiketli bitkiler bağlanır. Not/fotoğraf/günlük ölçüm özeti birlikte görülür; parti bitince aynı ekran arşivden açılır. |
| 3 | Bir gerçek yerel IoT adaptörü | Seçilmiş Shelly modelinde kimlik doğrulama, gerçek durum okuma, kesinti/yeniden bağlanma ve günlük özete aktarım tamamlanır. |
| 4 | Geniş destek köprüsü | Kullanıcı HA'dan belirli cihaz/kanalları seçer; aynı sensör iki kez oluşturulmaz. HA kesilince Core ve yerel Atlas izleme devam eder. |
| 5 | Öneri ve kontrollü otomasyon | Önce günlük açıklamalar ve bakım görevleri; sonra doğrulanmış ölçüm, gerçek pompa kalibrasyonu ve bağımsız durdurma koşullarıyla sınırlı kontrol. |

Birinci teslimatın gerçek kabul testi: geçerli bağlanmış problarla 24 saat izleme; tek prob çıkarılınca diğerlerinin devam etmesi; geçersiz RTD değerinin sıcaklık olarak kaydedilmemesi; servis yeniden başladığında günlük ve geçmişin korunması. Bunlar bu incelemede tamamlanmış testler değildir; sonraki geliştirme için kabul şartlarıdır.

İlk yararlı ürün deneyimi şöyle olmalı: “Bir RDWC devresi aç → parti ve bitki etiketlerini ekle → gerçek ölçümleri gör → not ve fotoğraf bırak → ertesi gün ne değiştiğini gör → partiyi bitir → geçmişine tekrar ulaş.” Mevcut çalışma, bu akışın kayıt temelini zaten sağlıyor.

**Uygulama sırasında ele alınacak somut teknik noktalar**

- [Donanım gateway'i](/Users/clay/.codex/worktrees/594d/GrowAsist/growasist/hardware_gateway.py:70) keşif ve pompa işlemleri sunuyor; standalone içinde periyodik `read_measurement` çağrısı yok. Saklanan `poll_interval` henüz ölçüm döngüsüne bağlı değil.
- [I²C keşfi](/Users/clay/.codex/worktrees/594d/GrowAsist/growasist/service.py:936) motor çalıştırmayla aynı donanım kilidini kullanmıyor. Sürekli ölçüm eklenirken kimlik, okuma, kalibrasyon ve motor işlemleri aynı sıra üzerinden yürütülmeli.
- [HTTP sunucusunda](/Users/clay/.codex/worktrees/594d/GrowAsist/growasist/server.py:218) istek çalışanları daemon olarak kapanabiliyor. Motorun normal `finally` durdurması süreç kesilmesinde yeterli garanti sağlamaz; otomatik kontrol öncesinde kapanış ve donanım kesme davranışı doğrulanmalı.
- [Genel donanım ayar kaydı](/Users/clay/.codex/worktrees/594d/GrowAsist/growasist/service.py:806), özel fiziksel kalibrasyon akışından bağımsız kalibrasyon verisi kabul edebiliyor. İçe aktarılan, tahmin edilen ve bu cihazda ölçülerek doğrulanan kalibrasyonlar ayrılmalı.
- [Paylaşılan Atlas sürücüsünde](/Users/clay/.codex/worktrees/594d/GrowAsist/custom_components/hydroponic_system/hardware/atlas_ezo.py:199) EC tek nokta için `Cal,one,değer` oluşturuluyor; üretici biçimi `Cal,değer`. Standalone prob kalibrasyonu bağlanmadan düzeltilmeli. [Atlas EC belgesi, s. 49](https://files.atlas-scientific.com/EC_EZO_Datasheet.pdf).
- [Günlük ekranı](/Users/clay/.codex/worktrees/594d/GrowAsist/growasist/web/app.js:289) olayları tüm partilerden birleştiriyor; backend'de korunan arşiv kullanıcıya parti seçimiyle sunulmalı.
- [State revizyonları](/Users/clay/.codex/worktrees/594d/GrowAsist/growasist/storage.py:401) bütün geçmişi tekrar saklıyor; sensör örnekleri için ayrı depolama gerekli.
- [LAN keşfinde](/Users/clay/.codex/worktrees/594d/GrowAsist/growasist/discovery.py:577) Shelly'nin yayımladığı port taşınıyor, fakat HTTP yardımcı bağlantısı 80'i kullanıyor. Destek durumları ve arayüz seçimiyle birlikte ele alınabilecek dar bir düzeltme.

Bu incelemede güncel çalışma klasörünün mevcut test paketi çalıştırıldı: **110 test geçti**; standalone JavaScript sözdizimi kontrolü de başarılı. Bu sonuç gerçek donanımda uzun süre kararlı ölçüm, geçerli prob kalibrasyonu veya güvenli otomatik dozaj doğrulaması değildir. Canlı tarafta sürüm, servis, veritabanı sağlığı, iki ağ arayüzü, I²C erişimi ve yukarıdaki sınırlı cihaz yanıtları doğrulandı.

Sonraki çalışmanın başlangıç noktası eski `main` değil, Pi ile eşleşen `codex/grow-journal-v2` olmalı. İlk iş paketi **“Atlas ölçümünün güvenilir biçimde Bugün ekranına ve geçmişe akması”** olarak sınırlandırıldığında hem ilerleme görünür olur hem de bitki günlüğü ve sonraki cihaz adaptörleri ortak bir temel kazanır.
