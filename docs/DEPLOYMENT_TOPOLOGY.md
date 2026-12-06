# Tek sunuculuk yayın bağlantı planı

CV demosu tek küçük sunucuda Next.js BFF, NestJS API, PostgreSQL ve Redis çalıştırır. Dışarıya açılan uygulama adresi `https://mutabik.site` olur; `https://www.mutabik.site` ana adrese yönlenir.

```text
Tarayıcı → HTTPS (Caddy:443) → web:3001
                                 ├→ api:3000 → postgres:5432
                                 │          └→ redis:6379
                                 └→ redis:6379 (oturumlar)
```

| Servis | Görevi | Sunucunun dışından erişim |
| --- | --- | --- |
| Caddy | HTTPS bağlantısı ve web'e yönlendirme | Sunucunun 80 ve 443 portları açık |
| Web | Sayfalar, BFF ve oturum çerezi | Port yayımlanmıyor; Caddy `web:3001` kullanır |
| API | Yetkilendirme ve iş kuralları | Port yayımlanmıyor; web `http://api:3000/api` kullanır |
| PostgreSQL | Kalıcı iş verisi | Port yayımlanmıyor; yalnızca API ve migrator bağlanır |
| Redis | BFF oturumları ve API hız sınırı | Port yayımlanmıyor; web ve API bağlanır |
| Migrator | Şema değişikliklerini bir kez uygular | Port yayımlanmıyor; normal çalışmada kapalı profil |

Docker Compose servis adlarını aynı ağda DNS adı gibi çözer. Konteynerin içindeki `localhost` kendisini gösterdiği için web'in API adresi `localhost:3000` olamaz. Dışarıya yalnızca Caddy'nin 80 ve 443 portları yayımlanır; web, API, PostgreSQL ve Redis portları yayımlanmaz. Caddy sertifika verisini `caddy_data` hacminde saklar, böylece yeniden başlatıldığında sertifikayı kaybetmez.

Gerçek sunucuda sertifika alabilmesi için Cloudflare'daki `mutabik.site` ve `www` A kayıtları sunucunun Esnek IP adresini göstermeli, sunucu güvenlik duvarında 80 ve 443 açık olmalı ve Cloudflare SSL/TLS modu **Full (strict)** olmalıdır. Caddy her iki ad için sertifika alır ve `www` adresini ana adrese yönlendirir. İki adresin de HTTPS üzerinden çalıştığı canlı sunucuda doğrulanmıştır.

GitHub Actions ana dala gönderilen değişikliklerde önce uygulama ve PostgreSQL entegrasyon testlerini çalıştırır. Bu işler başarılı olursa web, API ve migrator Docker imajlarını da derleyerek Dockerfile'ların çalıştığını kontrol eder. Bu kontrol imajları registry'ye yüklemez. CI yeşil olduktan sonra `Publish container images` iş akışı `main` dalında elle başlatılabilir. Bu akış üç imajı aynı Git commit SHA etiketiyle GHCR'ye yükler; sunucuda dağıtım yapmaz. Özel GHCR paketleri sunucuda `read:packages` yetkisiyle indirilir.

Production değişkenleri `deploy/production.env.example` temel alınarak Git'e girmeyen `.env.production` dosyasında tutulur. İmajlar CI tarafından oluşturulup sunucuya çekilir; 2 GB sunucuda Next.js derlemesi yapılmaz. PostgreSQL parolası bağlantı URL'sine yerleştirildiği için URL güvenli rastgele karakterlerden oluşmalıdır. Migration, yedek alma ve ayrı bir veritabanına geri yükleme adımları canlı sunucuda doğrulanmıştır.

Sunucuda yapılandırmayı kontrol etmek için `.env.production` hazırlandıktan sonra `docker compose --env-file .env.production -f compose.production.yaml config --quiet` çalıştırılır. Bu komut konteyner başlatmaz. `config` komutunu `--quiet` olmadan kullanmak parolaları terminale yazdırabilir.
