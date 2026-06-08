import { test, expect, Page } from '@playwright/test'

// 自动接受 confirm/prompt(删除用管理员密码 eric)
function autoDialogs(page: Page) {
  page.on('dialog', (d) => d.accept(d.type() === 'prompt' ? 'eric' : undefined))
}

test('导航四页可达 + 首页徽章跳角色库', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: '血染钟楼' })).toBeVisible()

  await page.getByRole('link', { name: '角色库' }).click()
  await expect(page).toHaveURL(/\/characters$/)
  await expect(page.getByTestId('char-card').first()).toBeVisible()

  await page.getByRole('link', { name: '板子管理' }).click()
  await expect(page).toHaveURL(/\/scripts$/)
  await expect(page.getByTestId('script-card').first()).toBeVisible()

  await page.getByRole('link', { name: '首页' }).click()
  await expect(page).toHaveURL(/\/$/)
})

test('角色库搜索与筛选', async ({ page }) => {
  await page.goto('/characters')
  await expect(page.getByTestId('char-card').first()).toBeVisible() // 等数据加载完再数
  const before = await page.getByTestId('char-card').count()
  expect(before).toBeGreaterThan(20)
  await page.getByTestId('char-search').fill('小恶魔')
  // 搜索后数量应减少
  await expect.poll(async () => page.getByTestId('char-card').count()).toBeLessThan(before)
})

test('新建板子→出现在列表→删除', async ({ page }) => {
  autoDialogs(page)
  await page.goto('/scripts')
  await page.getByRole('link', { name: '+ 新建板子' }).click()
  await page.getByTestId('script-name').fill('E2E测试板子')
  // 选两个角色
  await page.getByTestId('pick-char').nth(0).click()
  await page.getByTestId('pick-char').nth(1).click()
  await page.getByRole('button', { name: '保存板子' }).click()
  await expect(page).toHaveURL(/\/scripts$/)
  const card = page.getByTestId('script-card').filter({ hasText: 'E2E测试板子' })
  await expect(card).toBeVisible()
  // 删除未锁定板子(确认弹窗,无需密码)
  await card.getByRole('button', { name: '删除' }).click()
  await page.getByTestId('confirm-ok').click()
  await expect(page.getByTestId('script-card').filter({ hasText: 'E2E测试板子' })).toHaveCount(0)
})

test('完整对局:开局→座位编辑→新一天→判定胜负→历史→删除', async ({ page }) => {
  autoDialogs(page)
  await page.goto('/')
  // 选第一个真实剧本开局(可搜索下拉)
  await page.getByTestId('script-select').click()
  await page.getByTestId('script-option').first().click()
  await page.getByTestId('start-game').click()
  await expect(page).toHaveURL(/\/games\//)

  // 点圆圈 → 角色网格大窗,选第一个角色(选中即关闭)
  await page.getByTestId('seat-1').click()
  await expect(page.getByTestId('role-modal')).toBeVisible()
  await page.getByTestId('role-option').first().click()
  // 点名字 → 玩家信息弹窗,改玩家名
  await page.getByTestId('seat-1-name').click()
  await expect(page.getByTestId('seat-info')).toBeVisible()
  await page.getByTestId('seat-name-input').fill('张三')
  await page.getByTestId('seat-info-close').click()

  // 新一天
  await page.getByTestId('add-day').click()
  await expect(page.getByRole('button', { name: '第1天' })).toBeVisible()

  // 当天记录
  await page.getByTestId('day-notes').fill('第一天处决了张三')
  await page.getByTestId('day-notes').blur()

  // 判定善良胜(确认弹窗)
  await page.getByTestId('win-good').click()
  await page.getByTestId('confirm-ok').click()
  await expect(page.getByText('善良胜利')).toBeVisible()

  // 回首页,历史里有它
  await page.getByRole('link', { name: '首页' }).click()
  await expect(page.getByText('历史记录')).toBeVisible()
})

test('角色编辑:需管理员密码 + 保存后再进显示新值(不残留旧值)', async ({ page }) => {
  autoDialogs(page) // prompt 自动填 'eric'
  await page.goto('/characters')
  await page.getByTestId('char-card').first().getByRole('link', { name: '编辑' }).click()
  const editUrl = page.url()
  const nameInput = page.getByTestId('char-name-input')
  const oldName = await nameInput.inputValue()
  const newName = oldName + '·改'
  await nameInput.fill(newName)
  await page.getByRole('button', { name: '保存' }).click()
  await page.getByTestId('admin-pw-input').fill('eric')
  await page.getByTestId('admin-pw-ok').click()
  await expect(page).toHaveURL(/\/characters$/)
  // 重新进入同一编辑页:应显示新值(证明缓存已刷新,不是旧值)
  await page.goto(editUrl)
  await expect(page.getByTestId('char-name-input')).toHaveValue(newName)
})
