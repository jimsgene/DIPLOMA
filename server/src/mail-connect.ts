// Outlook хайрцгийг имэйл илгээгчээр холбоно (нэг удаа): `npm run mail:connect`
// Microsoft-ын device code нэвтрэлт: хөтчөөр microsoft.com/devicelogin руу орж кодоо оруулна.
// Токены кэш MAIL_TOKEN_FILE (анхдагч server/.data/mail-token.json, git-д орохгүй) файлд хадгалагдана.
import { loadConfig } from './config.ts'
import { createOutlookClient, OUTLOOK_SCOPES } from './lib/m365.ts'

const config = loadConfig()
const pca = createOutlookClient(config)
if (!pca) {
  console.error('MS_TENANT_ID, MS_CLIENT_ID, MS_CLIENT_SECRET-ийг .env-д эхлээд тохируулна уу (docs/CLOUD_SETUP.md).')
  process.exit(1)
}
const result = await pca.acquireTokenByDeviceCode({
  scopes: OUTLOOK_SCOPES,
  deviceCodeCallback: (r) => console.log(`\n${r.message}\n`),
})
if (!result?.account) {
  console.error('Холбож чадсангүй.')
  process.exit(1)
}
console.log(`Холбогдлоо: ${result.account.username}. .env-д MAIL_PROVIDER=outlook болон MAIL_FROM=${result.account.username} тохируулаад API-г дахин асаана уу.`)
