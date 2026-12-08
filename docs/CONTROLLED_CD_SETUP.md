# Kontrollü canlı dağıtım kurulumu

Bu deponun özel görünürlüğü için canlı dağıtım **ayrı bir elle başlatılan GitHub Actions işi** olarak tasarlanmıştır. Böylece GitHub Free planında private depolarda bulunmayan environment reviewer özelliğine ihtiyaç yoktur. `PUBLISH_ON_CI=true` depo değişkeni ayarlanıncaya kadar CI sonrası otomatik imaj yayını kapalıdır. `Deploy production` işi her zaman elle başlatılır.

Akış: `main` push → CI başarılı → aynı commit'in API, web ve migrator imajları GHCR'ye yayınlanır → sahibi `Deploy production` işini elle başlatır → CI başarısı yeniden doğrulanır → Systems Manager Run Command EC2'de yayın betiğini çalıştırır → veritabanı yedeği → migration → API/web/proxy güncellemesi → yerel HTTPS sağlık kontrolü.

## 1. EC2 hazırlığı

EC2 bölgesi `eu-north-1`, sunucu kimliği `i-022ce04e885ec6795` olmalıdır. Sunucu üzerinde `sudo snap services amazon-ssm-agent` ile SSM Agent'ın çalıştığını kontrol edin. AWS Systems Manager → Fleet Manager veya Managed nodes ekranında bu sunucu `Online` görünmelidir. Bunun için EC2'ye bağlı IAM rolünde `AmazonSSMManagedInstanceCore` politikası ve AWS uç noktalarına ağ erişimi gerekir. Rol yoksa EC2 → Instances → sunucuyu seç → Actions → Security → Modify IAM role üzerinden bu politikayı taşıyan bir instance rolü bağlayın. [AWS kurulum rehberi](https://docs.aws.amazon.com/systems-manager/latest/userguide/setup-instance-permissions.html).

Windows PowerShell'de yayın betiğini sunucuya **bir kez** kopyalayın:

```powershell
scp -i "$env:USERPROFILE\Downloads\mutabik-demo-key.pem" "E:\mutabık-erp\deploy\release-production.sh" ubuntu@16.171.118.14:/home/ubuntu/mutabik/deploy/release-production.sh
ssh -i "$env:USERPROFILE\Downloads\mutabik-demo-key.pem" ubuntu@16.171.118.14 "bash -n /home/ubuntu/mutabik/deploy/release-production.sh && chmod 700 /home/ubuntu/mutabik/deploy/release-production.sh"
```

SSH güvenlik grubunu GitHub IP'lerine veya herkese açmaya gerek yoktur. Run Command EC2 üzerinde ek hizmet ücreti olmadan kullanılabilir. [AWS Run Command](https://docs.aws.amazon.com/systems-manager/latest/userguide/run-command.html).

## 2. GitHub için sınırlı AWS rolü

AWS IAM → Identity providers → Add provider: tür `OpenID Connect`, URL `https://token.actions.githubusercontent.com`, audience `sts.amazonaws.com`. Sonra bu sağlayıcıyı kullanan `mutabik-github-cd` rolünü oluşturun. Rolün trust policy'si yalnızca bu deponun `main` dalına izin vermelidir (`ACCOUNT_ID` yerine kendi 12 haneli AWS hesap kimliğinizi yazın):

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
        "token.actions.githubusercontent.com:sub": "repo:muratakdere/mutabik-erp:ref:refs/heads/main"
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

## 3. GitHub secret ve imaj yayını

1. GitHub deposunda Settings → Secrets and variables → Actions → Repository secrets altına `AWS_CD_ROLE_ARN` adında, yukarıdaki rolün ARN değerini ekleyin. Bu bir rol kimliğidir, gizli anahtar değildir.
2. Settings → Secrets and variables → Actions → Variables altında depo değişkeni `PUBLISH_ON_CI=true` oluşturun. Bu, başarılı CI sonrası üç imajı otomatik yayınlar; **canlıya otomatik dağıtım yapmaz**.

GitHub Free planında environment reviewers yalnızca **public** depolarda kullanılabilir. Bu private depoda GitHub Actions `workflow_dispatch` düğmesi açık insan kararını temsil eder. [GitHub environment belgeleri](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments).

## 4. İlk deneme ve kontroller

CI başarılı olduktan sonra `Publish container images` işinin aynı commit için yeşil olduğunu doğrulayın. Henüz otomatik yayını açmadıysanız bu işi `Run workflow` ile elle başlatabilirsiniz. Sonra Actions → `Deploy production` → Run workflow (`main`) düğmesine basın. İş, seçilen commit'in başarılı CI kaydını GitHub API üzerinden doğrular; ardından Systems Manager komutu çalışır. Actions işinde `Release healthy: <SHA>` görülmeli. Ardından `https://mutabik.site/api/bff/health`, giriş ve temel sipariş ekranı tarayıcıdan kontrol edilmeli. EC2'de `df -h /`, `sudo docker compose --env-file .env.production -f compose.production.yaml ps` ve yeni yedeğin varlığı incelenmeli.

Yayın betiği yeni üç imajı sunucuya indirir; en az 6 GiB boş disk ister. Migration öncesi yeni ve boş olmayan PostgreSQL yedeği arar. Hata olursa önceki imaj etiketlerini geri yüklemeyi ve uygulamayı yeniden başlatmayı dener. **Veritabanı migration'ını otomatik geri almaz.** Şema değişiklikleri önce mevcut sürümle uyumluluk açısından incelenmelidir. Betik güncellenirse yeni sürümü EC2'ye yeniden kopyalayın.

Başarılı yayından sonra betik çalışan ve bir önceki sürümün imajlarını saklar; daha eski Mutabık imaj etiketlerini temizler. Disk kontrolü, yedekler ve Docker hacimleri yine düzenli izlenmelidir.

CI sonrası otomatik imaj yayınını durdurmak için depo değişkeni `PUBLISH_ON_CI` değerini `false` yapın. Bu çalışan sunucuyu durdurmaz. Canlı dağıtım her zaman `Deploy production` işinin elle başlatılmasını gerektirir.
