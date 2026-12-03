# Microsoft 365, имэйл, cloud — тохируулах заавар

Систем дотор бүх код бэлэн. Доорх утгуудыг `.env`-д бөглөхөд л идэвхжинэ, хоосон бол одоогийнх шигээ (нууц үгээр нэвтрэх, локал PostgreSQL, локал файл) ажиллана.

| Боломж | Хэн хийх | `.env` |
|---|---|---|
| Microsoft 365-аар нэвтрэх | СЭЗИС-ийн IT (Entra ID админ) | `MS_TENANT_ID`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET`, `APP_URL` |
| Имэйлээр сануулга, нэвтрэх OTP | Өөрөө (1а) эсвэл IT (2) | `MAIL_PROVIDER=outlook` эсвэл `graph`, `MAIL_FROM` |
| Cloud өгөгдлийн сан | Баг (Azure for Students) | `DATABASE_URL=...?sslmode=require` |
| Cloud файлын сан | Баг | `STORAGE_PROVIDER=azure`, `AZURE_STORAGE_CONNECTION_STRING` |

## 1. Microsoft 365-аар нэвтрэх (IT-ээс хүсэх)

**IT-д илгээх хүсэлт:** Entra ID → App registrations → New registration

- Name: `ДТЯУС — Дипломын явц (МСМ тэнхим)`
- Supported account types: **Accounts in this organizational directory only** (зөвхөн СЭЗИС)
- Redirect URI (Web):
  - хөгжүүлэлт: `http://localhost:5173/api/auth/microsoft/callback`
  - cloud: `https://<сайтын-хаяг>/api/auth/microsoft/callback`
- API permissions (Delegated): `openid`, `profile`, `email` — админ зөвшөөрөл (Grant admin consent)
- Certificates & secrets → New client secret (6–12 сар)

**IT-ээс авах 3 утга:** Directory (tenant) ID, Application (client) ID, client secret-ийн **Value**. Нууц утгыг Teams/имэйлээр биш, нууц үг хуваалцах аюулгүй аргаар авна; `.env`-д л хадгална (git-д орохгүй).

```
APP_URL=http://localhost:5173
MS_TENANT_ID=<tenant id>
MS_CLIENT_ID=<client id>
MS_CLIENT_SECRET=<secret value>
MS_ALLOWED_DOMAINS=ufe.edu.mn
```

**Ажиллах зарчим**

1. «Microsoft 365-аар нэвтрэх» → Microsoft-ын хуудас. Authenticator (MFA)-ийг СЭЗИС-ийн бодлогоор Microsoft өөрөө шаардана; манай систем нууц үгийг огт харахгүй.
2. Буцаж ирэхэд сервер шалгана: СЭЗИС-ийн tenant мөн эсэх, `@ufe.edu.mn` домэйн, тэр имэйлтэй **идэвхтэй хэрэглэгч системд байгаа эсэх**. Шинэ хэрэглэгч автоматаар үүсэхгүй — нарийн бичиг бүртгэсэн хүн л нэвтэрнэ.
3. Анх нэвтрэхэд Microsoft-ын бүртгэлийн ID (`users.ms_oid`) холбогдоно; дараа нь имэйл өөрчлөгдсөн ч тэр бүртгэлээр орно. Өөр Microsoft бүртгэл тэр имэйлийг авч чадахгүй.
4. PKCE, нэг удаагийн `state` (10 мин), нэг удаагийн солих код (60 сек) — токен URL-д гарахгүй.
5. Нууц үгээр нэвтрэх хэвээр үлдэнэ (гадны комиссын гишүүн, IT тохируулахаас өмнө).

Алдааны үед нэвтрэх хуудас Монгол тайлбар харуулна (бүртгэлгүй, өөр домэйн, идэвхгүй гэх мэт).

### 1а. IT-гүйгээр өөрөө тохируулах: Microsoft нэвтрэлт + Outlook OTP + мэдэгдэл

Microsoft-оор нэвтэрсний дараа систем тухайн хүний Outlook руу **6 оронтой нэг удаагийн код (OTP)** илгээнэ (10 минут, 5 оролдлого). Кодыг оруулсны дараа л нэвтэрнэ. Мэдэгдлүүд мөн тэр Outlook руу очно. Имэйл илгээгч тохируулаагүй бол Microsoft товч идэвхжихгүй.

> Exchange Online нууц үгээр SMTP нэвтрэлтийг (Basic auth) хаасан тул SMTP биш, Microsoft Graph-ийн **delegated** `Mail.Send` ашиглана. Хэрэглэгч өөрөө зөвшөөрдөг эрх тул ихэнхдээ админ хэрэггүй.

1. https://entra.microsoft.com → сургуулийн бүртгэлээр нэвтэрнэ → **App registrations → New registration**
   - Name: `ДТЯУС`
   - Supported account types: **Accounts in this organizational directory only**
   - Redirect URI: **Web** → `http://localhost:5173/api/auth/microsoft/callback`
2. **Overview** хуудаснаас *Application (client) ID* ба *Directory (tenant) ID*-г хуулна.
3. **Certificates & secrets → New client secret** → *Value*-г хуулна (дахин харагдахгүй).
4. **API permissions → Add → Microsoft Graph → Delegated** → `Mail.Send`, `offline_access` нэмнэ (`openid`, `profile`, `email` анхнаасаа бий; `User.Read` байж болно).
5. **Authentication → Advanced settings → Allow public client flows → Yes** (Outlook-оо холбох device code нэвтрэлтэд) → Save.
6. `.env` (өөрөө бөглөнө, git-д орохгүй):
   ```
   MS_TENANT_ID=<tenant id>
   MS_CLIENT_ID=<client id>
   MS_CLIENT_SECRET=<secret value>
   MS_ALLOWED_DOMAINS=ufe.edu.mn,ufenu.edu.mn
   MAIL_PROVIDER=outlook
   MAIL_FROM=<таны Outlook хаяг>
   ```
7. Илгээгч Outlook-оо холбоно (нэг удаа): `npm run mail:connect` → гарч ирсэн кодыг https://microsoft.com/devicelogin дээр оруулж нэвтэрнэ. Токен `server/.data/mail-token.json`-д хадгалагдана (нууц үг хадгалагдахгүй).
8. API-г дахин асаана (`npm run api:dev`). Консолд `имэйл: outlook` гэж гарна.

Хэрэв нэвтрэхэд «Need admin approval» гарвал сургуулийн tenant хэрэглэгчийн зөвшөөрлийг хаасан байна. Тэр үед IT-ээс энэ аппад admin consent өгөхийг хүснэ.

## 2. Имэйлээр сануулга (IT-ээс хүсэх)

Мэдэгдэл үүсэхэд `email_outbox` дараалалд орж, сервер минут тутам илгээнэ. Имэйлээр очих төрөл: хугацааны сануулга (3 ба 1 хоногийн өмнө), сэдэв батлагдсан/татгалзсан, хуваарь, урьдчилсан хамгаалалтын шийдвэр, шүүмж, дүн, ажлын төлөвлөгөө, бүртгэл. Сэтгэгдэл, таалагдлаа зэрэг жижиг мэдэгдэл имэйлээр очихгүй. `@example.com` хаягт хэзээ ч илгээхгүй.

**IT-д хүсэх:**

1. Тэнхимийн shared mailbox (жишээ: `msm-diplom@ufe.edu.mn`).
2. Дээрх апп бүртгэлд Microsoft Graph → **Application** permission `Mail.Send` + admin consent.
3. Аппыг зөвхөн тэр нэг шуудангийн хайрцгаас илгээдэг болгож хязгаарлах (Exchange Online «RBAC for Applications» эсвэл `New-ApplicationAccessPolicy`). Үгүй бол `Mail.Send` бүх хэрэглэгчийн нэрээр илгээх эрх болно.

```
MAIL_PROVIDER=graph
MAIL_FROM=msm-diplom@ufe.edu.mn
```

Туршихад `MAIL_PROVIDER=log` — имэйлийг илгээхгүй, зөвхөн серверийн консолд хэвлэнэ.

Дараалал: 5 удаа оролдоод бүтэлгүйтвэл `failed`; 48 цагаас хуучин илгээгдээгүй мэдэгдлийг `skipped` болгоно (имэйл асаахад хуучин мэдэгдэл бөөнөөр очихгүй). Шалгах:

```sql
select status, count(*) from email_outbox group by status;
select to_email, subject, last_error from email_outbox where status <> 'sent' order by id desc limit 20;
```

## 3. Cloud өгөгдлийн сан (Azure Database for PostgreSQL)

Azure for Students (сургуулийн имэйлээр, картгүй) хангалттай.

1. Azure Portal → **Azure Database for PostgreSQL – Flexible Server** → Burstable **B1ms**, PostgreSQL 17, бүс: East Asia эсвэл Korea Central.
2. Networking → Public access, firewall-д өөрийн IP болон (cloud-д байршуулсан бол) «Allow Azure services».
3. Өгөгдлийн сан үүсгэх: `dtpms`.
4. Локал өгөгдлийг шилжүүлэх (PowerShell, нууц үгийг асуухад өөрөө оруулна):

```powershell
& "C:\Program Files\PostgreSQL\17\bin\pg_dump.exe" -h localhost -U postgres -d dtpms -Fc -f dtpms.dump
```

```powershell
& "C:\Program Files\PostgreSQL\17\bin\pg_restore.exe" -h <server>.postgres.database.azure.com -U <admin> -d dtpms --no-owner --no-acl dtpms.dump
```

5. `.env` (нууц үгэнд тусгай тэмдэгт байвал URL-encode хийнэ):

```
DATABASE_URL=postgres://<admin>:<password>@<server>.postgres.database.azure.com:5432/dtpms?sslmode=require
```

Эсвэл `PGHOST/PGUSER/PGPASSWORD/PGDATABASE` + `PGSSLMODE=require`. Migration-ууд сервер асахад автоматаар хэрэгжинэ. `dtpms.dump`-д хувийн мэдээлэл байгаа тул шилжүүлсний дараа устгана, git-д оруулахгүй.

## 4. Cloud файлын сан (Azure Blob Storage)

1. Storage account → Containers → `dtpms` (**Private**, нийтэд нээлттэй биш — файлыг зөвхөн API эрх шалгаад дамжуулна).
2. Access keys → Connection string.
3. Одоо байгаа файлуудыг хуулах:

```powershell
npm run api:storage:upload
```

```powershell
npm run api:storage:upload -- --apply
```

4. `.env`:

```
STORAGE_PROVIDER=azure
AZURE_STORAGE_CONNECTION_STRING=<connection string>
AZURE_STORAGE_CONTAINER=dtpms
```

## 5. Сайтыг cloud-д нэг сервероор байршуулах

API нь бэлэн frontend-ийг өөрөө дамжуулж чадна (`SERVE_WEB=1`), тиймээс нэг Azure App Service (Node 22) хангалттай:

```powershell
npm run build
```

App Service → Configuration-д `.env`-ийн утгуудыг (JWT_SECRET, DATABASE_URL, MS_*, MAIL_*, STORAGE_*) оруулж, нэмж `SERVE_WEB=1`, `APP_URL=https://<сайтын-хаяг>`, `CORS_ORIGIN=https://<сайтын-хаяг>`. Startup command: `npm run api:start`. Entra апп бүртгэлд cloud-ын redirect URI-г нэмэхийг IT-д хэлнэ.

## Систем томрох үед

- Сервер нь төлөвгүй (JWT, нэвтрэлтийн state ба имэйлийн дараалал өгөгдлийн санд, файл Blob-д) — App Service-ийг 2+ instance болгож болно. Имэйлийн дарааллыг олон instance зэрэг уншиж болох тул тэр үед `select ... for update skip locked` болгох эсвэл илгээгчийг нэг instance-д үлдээнэ.
- `PG_POOL_MAX` (анхдагч 10) — instance тутмын холболт; B1ms ~50 холболт даана.
- AI: скриптийн шалгалт файл бүрт үнэгүй; Claude-ийн гүнзгий шалгалт хүсэлтээр, оюутанд үзлэг тутамд 2 удаа, ижил файлыг дахин шалгахгүй (hash cache).
