// 模拟手机(iPhone 13)截图各页面,输出到 /tmp/m_*.png 供自查移动端效果。
import { chromium, devices } from '@playwright/test'

const base = process.env.BASE || 'http://127.0.0.1:5557'
const iphone = devices['iPhone 13']
const browser = await chromium.launch()
const ctx = await browser.newContext({ ...iphone })
const page = await ctx.newPage()

async function shot(path, name, full = true) {
  await page.goto(base + path, { waitUntil: 'networkidle' })
  await page.waitForTimeout(600)
  await page.screenshot({ path: `/tmp/m_${name}.png`, fullPage: full })
  console.log('shot', name, '->', `/tmp/m_${name}.png`)
}

await shot('/', 'home')
await shot('/characters', 'characters')
await shot('/scripts', 'scripts')

// 建一个 12 人对局看大圆桌
const scripts = await (await fetch(base + '/api/scripts')).json()
const g = await (await fetch(base + '/api/games', {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ scriptId: scripts[0].id, playerCount: 12 }),
})).json()
await shot('/games/' + g.id, 'game', false) // 对局页不整页,看首屏圆桌

await browser.close()
console.log('done')
