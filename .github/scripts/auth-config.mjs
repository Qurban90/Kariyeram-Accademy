// Supabase Auth ayarlarını Management API ilə yazır: OTP e-poçt şablonları, MFA (TOTP) və (verilibsə) SMTP.
// config.toml lokal mühit üçündür (test OTP nömrələri var), ona görə `supabase config push` işlədilmir.
// Sirlər yalnız mühit dəyişənlərindən oxunur və heç vaxt çap olunmur.
import { readFileSync } from 'node:fs'

const { SUPABASE_ACCESS_TOKEN: token, SUPABASE_PROJECT_REF: ref, SITE_URL, SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_SENDER } = process.env
if (!token || !ref) { console.error('SUPABASE_ACCESS_TOKEN və SUPABASE_PROJECT_REF lazımdır'); process.exit(2) }

const otp = readFileSync('supabase/templates/otp.html', 'utf8')
const emailChange = readFileSync('supabase/templates/email_change.html', 'utf8')
// Parol qoyma/dəyişmə (`supabase.auth.reauthenticate()`, app/settings/password.tsx): standart ingiliscə məktub getməsin (D-406).
const reauth = readFileSync('supabase/templates/reauth.html', 'utf8')
// Parol qoyulandan və ya dəyişəndən sonra xəbərdarlıq məktubu (ADR 0018): hesab sahibi başqasının dəyişikliyindən xəbər tutur.
const passwordChanged = readFileSync('supabase/templates/password_changed.html', 'utf8')
const body = {
  external_email_enabled: true,
  mailer_autoconfirm: false,
  mailer_otp_length: 6,
  mailer_otp_exp: 600,
  mailer_subjects_confirmation: 'Karyeram Accademy: təsdiq kodu',
  mailer_templates_confirmation_content: otp,
  mailer_subjects_magic_link: 'Karyeram Accademy: giriş kodu',
  mailer_templates_magic_link_content: otp,
  mailer_subjects_email_change: 'Karyeram Accademy: e-poçtu təsdiqləyin',
  mailer_templates_email_change_content: emailChange,
  mailer_subjects_reauthentication: 'Karyeram Accademy: təsdiq kodu',
  mailer_templates_reauthentication_content: reauth,
  mfa_totp_enroll_enabled: true,
  mfa_totp_verify_enabled: true,
  // Parol (ADR 0012, 0018). Açar adları Management API-nin rəsmi OpenAPI sənədindəndir (api.supabase.com/api/v1-json, 2026-12-22).
  // Minimum yalnız parol QOYANDA yoxlanır: köhnə 8 simvolluq parolla giriş işləyir. Klient qaydası: apps/app/src/lib/passwordPolicy.ts.
  password_min_length: 10,
  password_required_characters: 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ:0123456789',
  security_update_password_require_reauthentication: true,
  mailer_notifications_password_changed_enabled: true,
  mailer_subjects_password_changed_notification: 'Karyeram Accademy: parolunuz dəyişdi',
  mailer_templates_password_changed_notification_content: passwordChanged,
  // IP üzrə həddlər (5 dəqiqədə), Supabase-in standart dəyərləri: paneldə artırılsa deploy geri qaytarır. Parolla giriş (`/token`)
  // `rate_limit_token_refresh` həddinə düşür; o, token yeniləmə ilə ortaqdır və mobil operatorda çox abunəçi bir IP-dən çıxır,
  // ona görə azaldılmır (azaltmaq hamını hesabdan çıxara bilər).
  rate_limit_otp: 30,
  rate_limit_verify: 30,
  rate_limit_token_refresh: 150,
}
if (SITE_URL) body.site_url = SITE_URL
if (SMTP_HOST && SMTP_USER && SMTP_PASS) {
  Object.assign(body, {
    smtp_host: SMTP_HOST, smtp_port: String(SMTP_PORT || 587), smtp_user: SMTP_USER, smtp_pass: SMTP_PASS,
    smtp_admin_email: SMTP_SENDER || SMTP_USER, smtp_sender_name: 'Karyeram Accademy',
    rate_limit_email_sent: 120,
  })
  console.log('SMTP: təyin olunur (host və göndərən verilib).')
} else {
  console.log('SMTP: sirlər verilməyib, Supabase-in daxili poçtu qalır (yalnız layihə üzvlərinə göndərir, saatda bir neçə məktub).')
}

const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/config/auth`, {
  method: 'PATCH', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
})
if (!res.ok) { console.error(`Auth ayarları yazılmadı: HTTP ${res.status} ${(await res.text()).slice(0, 400)}`); process.exit(1) }
console.log(`Auth ayarları yazıldı: ${Object.keys(body).filter((k) => k !== 'smtp_pass' && !k.includes('content')).join(', ')}`)
