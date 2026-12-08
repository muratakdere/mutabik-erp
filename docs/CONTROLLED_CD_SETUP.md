# Kontrollü canlı dağıtım kurulumu

Bu akış ilk kurulumda **kapalıdır**. Depodaki `CD_ENABLED` değişkeni `true` yapılana kadar CI sonrası otomatik imaj yayını ve canlı dağıtım başlamaz. Eski `Publish container images` akışı elle çalıştırılabilir. Canlı dağıtım, GitHub `production` ortamının onayından sonra başlar.

Akış: `main` push → CI başarılı → aynı commit'in API, web ve migrator imajları GHCR'ye yayınlanır → `production` onayı → Systems Manager Run Command EC2'de yayın betiğini çalıştırır → veritabanı yedeği → migration → API/web/proxy güncellemesi → yerel HTTPS sağlık kontrolü.

## 1. EC2 hazırlığı

EC2 bölgesi `eu-north-1`, sunucu kimliği `i-022ce04e885ec6795` olmalıdır. Sunucu üzerinde `sudo snap services amazon-ssm-agent` ile SSM Agent'ın çalıştığını kontrol edin. AWS Systems Manager → Fleet Manager veya Managed nodes ekranında bu sunucu `Online` görünmelidir. Bunun için EC2'ye bağlı IAM rolünde `AmazonSSMManagedInstanceCore` politikası ve AWS uç noktalarına ağ erişimi gerekir. Rol yoksa EC2 → Instances → sunucuyu seç → Actions → Security → Modify IAM role üzerinden bu politikayı taşıyan bir instance rolü bağlayın. [AWS kurulum rehberi](https://docs.aws.amazon.com/systems-manager/latest/userguide/setup-instance-permissions.html).

Windows PowerShell'de yayın betiğini sunucuya **bir kez** kopyalayın:

```powershell
scp -i "$env:USERPROFILE\Downloads\mutabik-demo-key.pem" "E:\mutabık-erp\deploy\release-production.sh" ubuntu@16.171.118.14:/home/ubuntu/mutabik/deploy/release-production.sh
ssh -i "$env:USERPROFILE\Downloads\mutabik-demo-key.pem" ubuntu@16.171.118.14 "bash -n /home/ubuntu/mutabik/deploy/release-production.sh && chmod 700 /home/ubuntu/mutabik/deploy/release-production.sh"
```

SSH güvenlik grubunu GitHub IP'lerine veya herkese açmaya gerek yoktur. Run Command EC2 üzerinde ek hizmet ücreti olmadan kullanılabilir. [AWS Run Command](https://docs.aws.amazon.com/systems-manager/latest/userguide/run-command.html).

## 2. GitHub için sınırlı AWS rolü

AWS IAM → Identity providers → Add provider: tür `OpenID Connect`, URL `https://token.actions.githubusercontent.com`, audience `sts.amazonaws.com`. Sonra bu sağlayıcıyı kullanan `mutabik-github-cd` rolünü oluşturun. Rolün trust policy'si yalnızca bu deponun onaylı ortamına izin vermelidir (`ACCOUNT_ID` yerine kendi 12 haneli AWS hesap kimliğinizi yazın):

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Principal": {"Federated": "arn:aws:iam::ACCOUNT_ID:oidc-provider/token.actions.githubusercontent.com"},
    "Action": "sts:AssumeRoleWithWebIdentity",
    "Condition": {
      "StringEquals": {
        "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
        "token.actions.githubusercontent.com:sub": "repo:muratakdere/mutabik-erp:environment:production"
      }
    }
  }]
}
```

Bu role yalnızca ilgili EC2'de Run Command başlatma ve sonucunu okuma izni verin:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": "ssm:SendCommand",
      "Resource": [
        "arn:aws:ssm:eu-north-1::document/AWS-RunShellScript",
        "arn:aws:ec2:eu-north-1:ACCOUNT_ID:instance/i-022ce04e885ec6795"
      ]
    },
    {
      "Effect": "Allow",
      "Action": "ssm:GetCommandInvocation",
      "Resource": "*"
    }
  ]
}
```

GitHub Actions bu rolü OIDC ile kısa süreli olarak üstlenir; uzun ömürlü AWS erişim anahtarı GitHub'a koyulmaz. [AWS OIDC rehberi](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_create_for-idp_oidc.html), [AWS Run Command izinleri](https://docs.aws.amazon.com/systems-manager/latest/userguide/run-command-setting-up.html).

## 3. GitHub onayı ve etkinleştirme

1. GitHub deposunda Settings → Environments → New environment: `production`.
2. `Required reviewers` bölümünde kendi hesabınızı seçin. Kendi yayınınızı onaylayabilmek için `Prevent self-review` seçeneğini açmayın. `Deployment branches` için yalnızca `main` seçin.
3. `production` ortamındaki secrets bölümüne `AWS_CD_ROLE_ARN` adında, yukarıdaki rolün ARN değerini ekleyin. Bu bir rol kimliğidir, gizli anahtar değildir.
4. Settings → Secrets and variables → Actions → Variables altında depo değişkeni `CD_ENABLED=true` oluşturun. **Bu son adımdır; ilk üç adım ve EC2 hazırlığı bitmeden etkinleştirmeyin.**

GitHub Free planında environment reviewers yalnızca **public** depolarda kullanılabilir. Depo private ise ücretli plan veya başka bir açık onay mekanizması seçilene kadar `CD_ENABLED` kapalı kalmalıdır. [GitHub environment belgeleri](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments).

## 4. İlk deneme ve kontroller

Etkinleştirmeden sonra Actions → `Publish container images` → Run workflow (`main`) ile mevcut commit'i yayınlayın. `publish` yeşil olmalı; `deploy` işi `production` onayı beklemeli. Onay verince Systems Manager komutu çalışır. Actions işinde `Release healthy: <SHA>` görülmeli. Ardından `https://mutabik.site/api/bff/health`, giriş ve temel sipariş ekranı tarayıcıdan kontrol edilmeli. EC2'de `df -h /`, `sudo docker compose --env-file .env.production -f compose.production.yaml ps` ve yeni yedeğin varlığı incelenmeli.

Yayın betiği yeni üç imajı sunucuya indirir; en az 6 GiB boş disk ister. Migration öncesi yeni ve boş olmayan PostgreSQL yedeği arar. Hata olursa önceki imaj etiketlerini geri yüklemeyi ve uygulamayı yeniden başlatmayı dener. **Veritabanı migration'ını otomatik geri almaz.** Şema değişiklikleri önce mevcut sürümle uyumluluk açısından incelenmelidir. Betik güncellenirse yeni sürümü EC2'ye yeniden kopyalayın.

Başarılı yayından sonra betik çalışan ve bir önceki sürümün imajlarını saklar; daha eski Mutabık imaj etiketlerini temizler. Disk kontrolü, yedekler ve Docker hacimleri yine düzenli izlenmelidir.

Canlıya yeni sürüm gönderimini durdurmak için depo değişkeni `CD_ENABLED` değerini `false` yapın. Bu çalışan sunucuyu durdurmaz; sadece CI sonrası otomatik yayın ve dağıtımı devre dışı bırakır.
