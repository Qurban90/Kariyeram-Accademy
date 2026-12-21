#!/usr/bin/env node
// Veb üçün brend şəkillərini mövcud loqodan (apps/app/assets/icon.png) və brend şriftindən (Hanken Grotesk) yığır:
//   apps/app/public/og-image.png         1200×630  paylaşım kartı (WhatsApp, Telegram, Facebook, X)
//   apps/app/public/apple-touch-icon.png  180×180  iPhone "Ana ekrana əlavə et"
//   apps/app/public/icon-192.png          192×192  veb manifest
//   apps/app/public/icon-512.png          512×512  veb manifest
// Yeni paket tələb etmir: kompüterdəki Chrome-u playwright-core ilə açıb HTML-i ekran şəklinə çevirir.
// Şəkillər repoya yazılır; skript yalnız loqo və ya mətn dəyişəndə yenidən işə salınır:
//   node scripts/web/brand-images.mjs            (CHROME=<yol> ilə başqa brauzer)
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const OUT = resolve(ROOT, 'apps/app/public')
const b64 = (p) => readFileSync(resolve(ROOT, p)).toString('base64')
const icon = `data:image/png;base64,${b64('apps/app/assets/icon.png')}`
const font = (w) => `data:font/ttf;base64,${b64(`node_modules/@expo-google-fonts/hanken-grotesk/${w}/HankenGrotesk_${w}.ttf`)}`

// Rənglər apps/app/src/theme.ts-dəndir: krem fon (night), əsas mətn (ivory), qızılı mətn (goldBright), zolaq (band).
const C = { bg: '#F8F1E3', ink: '#2B1F0A', goldText: '#8F6410', band: '#E3B04B' }

const og = `<!doctype html><html lang="az"><head><meta charset="utf-8"><style>
@font-face{font-family:H;font-weight:700;src:url(${font('700Bold')})}
@font-face{font-family:H;font-weight:500;src:url(${font('500Medium')})}
html,body{margin:0;width:1200px;height:630px;background:${C.bg};font-family:H,sans-serif}
.w{display:flex;align-items:center;height:630px;padding:0 84px;box-sizing:border-box;gap:64px}
img{width:330px;height:330px;border-radius:72px;flex:none}
h1{margin:0;color:${C.ink};font-weight:700;font-size:76px;line-height:1.05;letter-spacing:-0.5px}
p{margin:26px 0 0;color:${C.goldText};font-weight:500;font-size:40px;line-height:1.3}
.bar{margin-top:34px;width:300px;height:10px;border-radius:5px;background:${C.band}}
</style></head><body><div class="w"><img src="${icon}" alt=""><div>
<h1>Karyeram Accademy</h1><p>Dövlət qulluğu və magistratura imtahanlarına hazırlıq</p><div class="bar"></div>
</div></div></body></html>`

const square = (n) => `<!doctype html><html><head><style>html,body{margin:0;width:${n}px;height:${n}px;background:#0B0A09}
img{display:block;width:${n}px;height:${n}px}</style></head><body><img src="${icon}" alt=""></body></html>`

const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' })
try {
  const shoot = async (html, w, h, file) => {
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 })
    await page.setContent(html)
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: resolve(OUT, file), type: 'png' })
    await page.close()
    console.log(`${file} ${w}x${h}`)
  }
  await shoot(og, 1200, 630, 'og-image.png')
  // iPhone ikonu küncləri özü yuvarlaqlaşdırır, şəffaflığı qara edir: ona görə tam kvadrat, şəffafsız.
  await shoot(square(180), 180, 180, 'apple-touch-icon.png')
  await shoot(square(192), 192, 192, 'icon-192.png')
  await shoot(square(512), 512, 512, 'icon-512.png')
} finally {
  await browser.close()
}
