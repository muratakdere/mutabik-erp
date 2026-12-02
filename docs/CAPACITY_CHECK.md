# Yerel kapasite kontrolü (1 Aralık 2026)

Amaç: Düşük trafikli, tek sunuculu AWS denemesi için 2 GB RAM'in makul olup olmadığını önceden görmek.

Web, `apps/web/Dockerfile` ile production modunda derlendi; Docker ağı üzerinden yerel API ve Redis'e bağlandı. Web konteynerine 512 MB RAM sınırı kondu. Ana sayfa, giriş, kayıt ve BFF sağlık yolu HTTP 200 döndü. Bu üç sayfa ve sağlık yolu için aynı anda gönderilen 60 isteğin tamamı başarılı oldu.

| Konteyner | İsteklerden sonraki RAM |
| --- | ---: |
| Next.js web | 88 MiB |
| NestJS API | 90 MiB |
| PostgreSQL | 38 MiB |
| Redis | 13 MiB |
| Toplam | Yaklaşık 230 MiB |

Bu ilk sayılar tek anlık ölçümdür; gerçek tepe RAM'i, Linux işletim sistemi ve Docker yükünü kapsamaz. Bu nedenle 2 GB sunucu uygunluğu kesinleşmedi.

## Ek okuma yükü (2 Aralık 2026)

Demo hesabıyla API'ye giriş yapıldı; ürün listesi, stok değeri raporu, düşük stok raporu ve dashboard özeti başarılı döndü. Bu uçlara toplam 50 eşzamanlı GET isteği gönderildi; 50'si de başarılıydı. Örnekleme sırasında gözlenen en yüksek RAM: web 75 MiB, API 89 MiB, PostgreSQL 58 MiB, Redis 12 MiB (yaklaşık 234 MiB toplam). Web konteyneri bu ikinci yükün hedefi değildi. Örnekleme aralığı kısa tepe değerleri kaçırmış olabilir.

Bu sonuç düşük trafikli bir demo için 2 GB'ı makul bir aday yapar; işletim sistemi payı, gerçek sipariş işlemleri ve veri büyümesi ölçülmeden kesin kapasite garantisi vermez. Yayına çıkarken sunucunun RAM ve OOM durumunu izlemek gerekir.

## Production web imajı (2 Aralık 2026)

Next.js `standalone` çıktısına geçildi. Yerel web imajı yaklaşık 1176 MiB'den 317 MiB'ye indi. İmajda `.env.local` yok ve uygulama root olmayan kullanıcıyla çalışıyor.

512 MiB RAM sınırındaki yeni web konteynerinde ana sayfa, giriş, kayıt ve BFF sağlık yolu 200 döndü; 60 eşzamanlı açık sayfa/sağlık isteği başarılıydı. Docker'ın isteklerden sonra gösterdiği web RAM'i yaklaşık 52 MiB idi ve OOM oluşmadı. Demo hesabıyla BFF giriş (200), oturum okuma (200), çıkış (200) ve çıkış sonrası eski oturumun reddi (401) doğrulandı. Bu ölçümler CV demosu için güven veriyor; sürekli kullanıcı yükünü temsil etmiyor.
