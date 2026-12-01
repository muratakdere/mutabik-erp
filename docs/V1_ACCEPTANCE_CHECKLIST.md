# V1 kabul kontrolü

Bu liste, mevcut özellikleri gerçek bir işletme akışıyla doğrulamak içindir. Kutular yalnızca tarayıcıdan beklenen sonuç görüldüğünde işaretlenir. Test verileri yerel demo ortamında kullanılmalıdır.

## Otomatik kontrol (30 Kasım 2026)

- API: 158 birim testi geçti. Veritabanı gerektiren 11 test, ayrı komutta çalıştırıldı.
- Web: Redis test veritabanı ile 138 test geçti.
- PostgreSQL entegrasyonu: Ayrı `mutabik_integration_test` veritabanında 11 test geçti. Oturum, üyelik/davet ve depo transferi kapsandı.
- Yerel sağlık uçları: API, BFF ve Redis sağlıklı yanıt verdi.

Bu sonuçlar aşağıdaki tarayıcı akışının tamamlandığı anlamına gelmez.

## Bulunan arayüz eksikleri

- VIEWER, müşteri iadesi düğmesini görebiliyordu; API işlemi `403` ile engelledi. Satış ve satın alma detayları artık düğmeyi backend'in gönderdiği `canCreateReturn` bilgisine göre gösteriyor. VIEWER ile tarayıcıda yeniden doğrulandı.
- Başka şirketin siparişi açıldığında API kaydı göstermedi; web ekranda İngilizce `Sales order not found` mesajını gösteriyordu. Satış ve satın alma detaylarındaki `404` mesajı Türkçeleştirildi; tarayıcıda yeniden doğrulama bekleniyor.

## Tek ürünle işletme senaryosu

Başlangıç: Yeni, aktif bir ürün oluştur. Örnek: SKU `V1-KONTROL-20261130`, ad `V1 Kontrol Ürünü`, birim `ADET`, alış fiyatı ₺10, satış fiyatı ₺20. SKU doluysa benzersiz bir son ek kullan. Mevcut demo tedarikçi, müşteri ve aynı depo ile devam et. Test başlamadan bu ürünün stok bakiyesi 0 olmalı.

| Adım | İşlem | Beklenen sonuç | Durum |
| --- | --- | --- | --- |
| 1 | Ürünü oluştur ve listede ara | Ürün görünür; aynı şirkette aynı SKU ikinci kez oluşturulamaz | [x] |
| 2 | 10 adetlik satın alma taslağı oluştur ve onayla | Onay stok artırmaz | [x] |
| 3 | Önce 6 adet mal kabul et | Sipariş `PARTIALLY_RECEIVED`; eldeki stok 6 | [x] |
| 4 | Kalan 4 adedi kabul et | Sipariş `RECEIVED`; eldeki stok 10 | [x] |
| 5 | Tedarikçiye 2 adet stok iadesi kaydet | Elde 8; iade hareketi ve geçmişi görünür; varsa fatura tutarı değişmez | [x] |
| 6 | Müşteriye 5 adetlik satış taslağı oluştur ve onayla | Onay sonrası elde 8, rezerve 5, kullanılabilir 3 | [x] |
| 7 | Siparişi sevk et | Elde 3, rezerve 0, kullanılabilir 3; sevkiyat hareketi görünür | [x] |
| 8 | İç sistem satış faturası oluştur | Fatura görünür; stok değişmez; rapordaki dönemsel fatura tutarına dâhil olur | [x] |
| 9 | Müşteriden 2 adet stok iadesi kaydet | Elde 5; iade hareketi ve geçmişi görünür; fatura tutarı değişmez | [x] |
| 10 | Aynı iadeyi kalan miktarı aşacak şekilde dene | İşlem reddedilir; stok ve geçmiş değişmez | [x] |

## Ayrı güvenlik ve kullanım kontrolleri

| Kontrol | Beklenen sonuç | Durum |
| --- | --- | --- |
| Yetkisiz rol mevcut siparişte müşteri iadesi dener | `403`; iade kaydı ve stok değişmez | [x] |
| Başka şirkete ait sipariş bağlantısı açılır | Kayıt gösterilmez | [x] |
| Oturum kapanır ve korunan sayfa açılır | Giriş ekranına yönlendirilir | [x] |
| İade geçmişinde 5'ten fazla kayıt bulunur | Sayfalar beşer kayıt gösterir; toplam iade miktarı tüm kayıtları kapsar | [x] |
| Rapor CSV dosyası içe aktarılır | Güncel test hareketleri, Türkçe karakterler ve sütunlar doğru görünür | [x] |

## Kabulden sonraki production kontrolü

Fonksiyonel V1 kabul kontrolleri 1 Aralık 2026'da tamamlandı.

Gerçek kullanıcı akışı tamamlandıktan sonra dağıtım, secrets, production e-posta, yedekleme/geri yükleme, izleme, güvenlik ve hata senaryoları ayrıca gözden geçirilir. Bu liste production onayı yerine geçmez.
