# Tek sunucuda yayın sırası

Bu rehber, `compose.production.yaml` ile çalışan tek sunuculuk CV demosu içindir. Komutlar sunucuda, depo kökünde ve Linux kabuğunda çalıştırılır. `.env.production` gerçek değerlerle doldurulmuş, Git dışında tutulmuş ve imajlar sunucuda erişilebilir olmalıdır. API, web ve migrator imajları `Publish container images` GitHub Actions akışıyla aynı commit etiketiyle GHCR'ye yüklenir; sunucuda indirmek için `read:packages` yetkili erişim gerekir.

## İlk kurulum

```bash
set -e
docker compose --env-file .env.production -f compose.production.yaml config --quiet
docker compose --env-file .env.production -f compose.production.yaml up -d postgres redis
docker compose --env-file .env.production -f compose.production.yaml run --rm migrator
docker compose --env-file .env.production -f compose.production.yaml up -d api web proxy
docker compose --env-file .env.production -f compose.production.yaml ps
```

`migrator`, API imajıyla aynı kod sürümünden üretilmiş olmalıdır. `run --rm migrator` bekleyen Prisma migration dosyalarını bir kez uygular ve çıkar. Komut hata verirse API/web/proxy başlatılmaz; hata incelenir. `depends_on` veritabanının hazır olmasını bekler, migration tamamlandığını tek başına garanti etmez.

## Sonraki sürümler

Şema değişikliğinin mevcut sürümle uyumunu önceden incele. Bu tek sunuculuk düzende uyumsuz değişiklik için kısa bakım aralığı planla. Yeni sürümün üç imajı (API, web, migrator) aynı Git commit'inden gelmeli; `.env.production` içindeki imaj etiketleri bu sürüme ayarlanmalı.

```bash
set -e
docker compose --env-file .env.production -f compose.production.yaml stop proxy web api
umask 077
mkdir -p backups
backup_file="backups/mutabik-$(date -u +%Y%m%dT%H%M%SZ).dump"
docker compose --env-file .env.production -f compose.production.yaml exec -T postgres \
  pg_dump -U mutabik -d mutabik_prod -Fc \
  > "$backup_file"
test -s "$backup_file"
docker compose --env-file .env.production -f compose.production.yaml run --rm migrator
docker compose --env-file .env.production -f compose.production.yaml up -d api web proxy
docker compose --env-file .env.production -f compose.production.yaml ps
```

Yedek dosyasının oluştuğunu ve `pg_dump` komutunun başarılı bittiğini migration'dan önce kontrol et. Sunucudaki tek kopya yeterli değildir; yedeği sunucu dışında saklama ve ayrı veritabanında geri yükleme denemesi, gerçek yayın kontrolünün parçasıdır. Migration hatasında yeni uygulamayı başlatma; hata ve geri yükleme planını değerlendir. `docker compose down -v` veri hacimlerini siler ve bu akışta kullanılmaz.

Yayın sonrası `https://mutabik.site/api/bff/health` adresi, giriş ve temel bir iş akışı tarayıcıdan kontrol edilir. DNS kaydı sunucuya yönlenmeden ve Caddy sertifika almadan bu kontrol yapılamaz.

## Günlük veritabanı yedeği

`deploy/backup-production.sh`, çalışan PostgreSQL konteynerinden `pg_dump` ile özel biçimli bir yedek alır. Dosyayı yalnızca başarılı ve boş olmayan bir dökümden sonra `backups/` altında son adına taşır. Bu dizin EC2'nin mevcut EBS diskindedir; ayrı bir AWS yedekleme hizmeti kullanmaz. Betik aynı anda iki kez çalışırsa ikinci çalıştırma yeni yedek oluşturmaz.

Sunucuda, depo kökünden önce elle deneyin:

```bash
bash deploy/backup-production.sh
ls -lh backups/mutabik-*.dump | tail -n 3
df -h /
```

Komut başarılıysa Ubuntu kullanıcısının crontab dosyasına şu tek satırı ekleyin (`crontab -e`); saat UTC'dir:

```cron
17 2 * * * /bin/bash /home/ubuntu/mutabik/deploy/backup-production.sh >> /home/ubuntu/mutabik/backups/backup.log 2>&1
```

Zamanlayıcıyı `crontab -l` ile doğrulayın. Yedek hatalarını `tail -n 20 backups/backup.log` ile inceleyin. Betik eski yedekleri otomatik silmez; `df -h /` ve `du -sh backups` ile disk doluluğunu düzenli kontrol edin. Aynı diskteki yedek, disk silinirse kaybolur; güncel bir kopyayı sunucu dışında saklayın ve ara sıra ayrı bir veritabanına geri yükleyerek doğrulayın. Bu yedek yalnızca PostgreSQL verisini kapsar; `.env.production` ve SSH anahtarı ayrıca güvenli şekilde saklanmalıdır.
