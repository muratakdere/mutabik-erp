# Tek sunuculuk yayın bağlantı planı

CV demosu için ilk hedef tek küçük sunucuda Next.js BFF, NestJS API, PostgreSQL ve Redis çalıştırmaktır. Dışarıya açılan uygulama adresi `https://mutabik.site` olacaktır. Cloudflare DNS kaydını daha sonra sunucuya yönlendireceğiz.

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

Gerçek sunucuda sertifika alabilmesi için Cloudflare'daki `mutabik.site` A kaydı sunucunun IP adresini göstermeli, sunucu güvenlik duvarında 80 ve 443 açık olmalı ve Cloudflare SSL/TLS modu **Full (strict)** olmalıdır. Şu an alan adının A kaydı park sayfasına işaret ediyor; sunucu oluşturulmadan DNS kaydını değiştirmiyoruz. Sertifika alınmasını ve HTTPS akışını ancak gerçek sunucuda doğrulayabiliriz.

GitHub Actions ana dala gönderilen değişikliklerde önce uygulama ve PostgreSQL entegrasyon testlerini çalıştırır. Bu işler başarılı olursa web, API ve migrator Docker imajlarını da derleyerek Dockerfile'ların çalıştığını kontrol eder. Bu kontrol imajları registry'ye yüklemez. CI yeşil olduktan sonra `Publish container images` iş akışı `main` dalında elle başlatılabilir. Bu akış üç imajı aynı Git commit SHA etiketiyle GHCR'ye yükler; sunucuda dağıtım yapmaz. Özel GHCR paketlerini ileride sunucuda indirmek için salt okuma yetkili kimlik doğrulaması gerekecek.

Production değişkenleri `deploy/production.env.example` temel alınarak Git'e girmeyen `.env.production` dosyasında tutulur. Gerçek dağıtımda imajlar CI tarafından oluşturulup sunucuya çekilecek; 2 GB sunucuda Next.js derlemesi yapılmayacak. PostgreSQL parolası bağlantı URL'sine yerleştirildiği için URL güvenli rastgele karakterlerden oluşmalıdır. Migration ve yedekleme adımları ayrıca doğrulanmadan bu Compose dosyası yayına hazır kabul edilmez.

Sunucuda yapılandırmayı kontrol etmek için `.env.production` hazırlandıktan sonra `docker compose --env-file .env.production -f compose.production.yaml config --quiet` çalıştırılır. Bu komut konteyner başlatmaz. `config` komutunu `--quiet` olmadan kullanmak parolaları terminale yazdırabilir.
