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

Bu sayılar tek anlık ölçümdür; gerçek tepe RAM'i, Linux işletim sistemi ve Docker yükünü kapsamaz. Oturum açma, sipariş, rapor ve eşzamanlı kullanıcı akışları da henüz ölçülmedi. Bu nedenle 2 GB sunucu uygunluğu kesinleşmedi. Bir sonraki kontrol, uygulamanın tüm konteynerleriyle 2 GB sınırında gerçek iş akışlarını çalıştırıp tepe RAM'i ve OOM hatalarını izlemektir.
