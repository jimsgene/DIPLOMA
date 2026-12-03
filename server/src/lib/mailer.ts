// Имэйлийн дараалал (email_outbox) — мэдэгдэл үүсэхэд дараалалд орж, энэ ажил тусад нь илгээнэ.
// Илгээх арга: холбосон Outlook хайрцаг (delegated), тэнхимийн хайрцаг (application Mail.Send) эсвэл хөгжүүлэлтэд консол.
import type { Config } from '../config.ts'
import type { Database } from '../db/index.ts'
import { createGraphTokenProvider, createOutlookTokenProvider } from './m365.ts'

export interface Mailer {
  send(to: string, subject: string, html: string): Promise<void>
}

export function createMailer(config: Config): Mailer | null {
  if (config.mail.provider === 'log') {
    return {
      async send(to, subject) {
        console.log(`[имэйл] ${to}: ${subject}`)
      },
    }
  }
  if (config.mail.provider === 'outlook') {
    const token = createOutlookTokenProvider(config)
    if (!token) {
      console.warn('MAIL_PROVIDER=outlook боловч MS_CLIENT_ID/SECRET/TENANT_ID дутуу — имэйл илгээхгүй.')
      return null
    }
    return {
      async send(to, subject, html) {
        const { token: bearer } = await token()
        const res = await fetch('https://graph.microsoft.com/v1.0/me/sendMail', {
          method: 'POST',
          headers: { Authorization: `Bearer ${bearer}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: { subject, body: { contentType: 'HTML', content: html }, toRecipients: [{ emailAddress: { address: to } }] },
            saveToSentItems: false,
          }),
        })
        if (!res.ok) throw new Error(`Graph sendMail ${res.status}: ${(await res.text()).slice(0, 300)}`)
      },
    }
  }
  if (config.mail.provider === 'graph') {
    const token = createGraphTokenProvider(config)
    if (!token || !config.mail.from) {
      console.warn('MAIL_PROVIDER=graph боловч MS_CLIENT_ID/SECRET/TENANT_ID эсвэл MAIL_FROM дутуу — имэйл илгээхгүй.')
      return null
    }
    return {
      async send(to, subject, html) {
        const res = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(config.mail.from)}/sendMail`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: { subject, body: { contentType: 'HTML', content: html }, toRecipients: [{ emailAddress: { address: to } }] },
            saveToSentItems: false,
          }),
        })
        if (!res.ok) throw new Error(`Graph sendMail ${res.status}: ${(await res.text()).slice(0, 300)}`)
      },
    }
  }
  return null
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

/** Имэйлийн HTML (энгийн, бүх шуудангийн програмд зөв харагдана) */
export function renderEmail(appUrl: string, subject: string, payload: { body: string; link: string | null }): string {
  const link = payload.link ? `${appUrl}${payload.link}` : appUrl
  return `<div style="font-family:Segoe UI,Arial,sans-serif;max-width:560px;margin:0 auto;color:#10172e">
  <p style="font-size:12px;letter-spacing:.1em;text-transform:uppercase;color:#3445dc;margin:0 0 8px">Дипломын явц · СЭЗИС МСМ-ийн тэнхим</p>
  <h2 style="font-size:18px;margin:0 0 12px">${escapeHtml(subject)}</h2>
  ${payload.body ? `<p style="font-size:14px;line-height:1.6;color:#334155;white-space:pre-line">${escapeHtml(payload.body)}</p>` : ''}
  <p style="margin:20px 0"><a href="${escapeHtml(link)}" style="background:#3445dc;color:#fff;text-decoration:none;padding:10px 18px;border-radius:10px;font-size:14px">Системд нээх</a></p>
  <p style="font-size:12px;color:#94a3b8">Энэ мэдэгдлийг ДТЯУС автоматаар илгээв. Хариу бичих шаардлагагүй.</p>
</div>`
}

const MAX_ATTEMPTS = 5
const MAX_AGE_HOURS = 48

/** Дараалсан имэйлүүдийг илгээнэ. 48 цагаас хуучин (жишээ нь имэйл тохируулахаас өмнөх) мэдэгдлийг алгасна. */
export async function processOutbox(db: Database, mailer: Mailer, appUrl: string, batch = 20): Promise<{ sent: number; failed: number; skipped: number }> {
  const sys = { userId: null, role: 'secretary' as const }
  const stats = { sent: 0, failed: 0, skipped: 0 }
  const skipped = await db.tx(sys, (q) =>
    q.query(`update email_outbox set status = 'skipped' where status = 'pending' and created_at < now() - ($1 || ' hours')::interval returning id`, [String(MAX_AGE_HOURS)]),
  )
  stats.skipped = skipped.rows.length
  const { rows } = await db.tx(sys, (q) =>
    q.query<{ id: number; to_email: string; subject: string; body_html: string; attempts: number }>(
      `select id, to_email, subject, body_html, attempts from email_outbox where status = 'pending' order by created_at limit $1`,
      [batch],
    ),
  )
  for (const m of rows) {
    let payload: { body: string; link: string | null }
    try {
      payload = JSON.parse(m.body_html)
    } catch {
      payload = { body: m.body_html, link: null }
    }
    try {
      await mailer.send(m.to_email, m.subject, renderEmail(appUrl, m.subject, payload))
      await db.tx(sys, (q) => q.query(`update email_outbox set status = 'sent', sent_at = now(), attempts = attempts + 1 where id = $1`, [m.id]))
      stats.sent++
    } catch (e) {
      const failed = m.attempts + 1 >= MAX_ATTEMPTS
      await db.tx(sys, (q) =>
        q.query(`update email_outbox set attempts = attempts + 1, last_error = $2, status = $3 where id = $1`, [
          m.id,
          e instanceof Error ? e.message.slice(0, 500) : String(e),
          failed ? 'failed' : 'pending',
        ]),
      )
      stats.failed++
    }
  }
  return stats
}

/** Минут тутам дарааллыг шалгана */
export function scheduleOutbox(db: Database, config: Config, mailer: Mailer | null = createMailer(config)) {
  if (!mailer) return null
  const tick = () => processOutbox(db, mailer, config.appUrl).catch((e) => console.error('Имэйл илгээхэд алдаа:', e))
  void tick()
  return setInterval(tick, 60 * 1000)
}
