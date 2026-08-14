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

  await page.getByRole('link', { name: '个人' }).click()
  await expect(page).toHaveURL(/\/me$/)
  await expect(page.getByRole('heading', { name: '个人中心' })).toBeVisible()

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

/** 点魔典右上角菜单里的某一项。菜单是开关式的,已经开着就别再点按钮(否则会关掉)。 */
async function grimoireMenu(page: Page, label: string) {
  const drawer = page.locator('.gr-drawer')
  if (!(await drawer.isVisible())) await page.getByTestId('gr-menu-btn').click()
  await drawer.locator('li', { hasText: label }).first().click()
}

test('完整对局:开局→魔典配版→座位编辑→新一天→判定胜负→历史', async ({ page }) => {
  autoDialogs(page)
  await page.goto('/')
  // 选第一个真实剧本开局(可搜索下拉)
  await page.getByTestId('script-select').click()
  await page.getByTestId('script-option').first().click()
  await page.getByTestId('start-game').click()
  await expect(page).toHaveURL(/\/games\//)

  // 加减人数(魔典菜单 → 玩家)
  const cnt = page.getByTestId('seat-count')
  await expect(cnt).toHaveText('7')
  await grimoireMenu(page, '添加座位')
  await expect(cnt).toHaveText('8')
  await grimoireMenu(page, '移除座位')
  await expect(cnt).toHaveText('7')
  await page.keyboard.press('Escape')

  // 点 token → 角色网格,选第一个角色(选中即关闭)
  await page.getByTestId('seat-1-token').click()
  await expect(page.getByTestId('gr-modal')).toBeVisible()
  await page.getByTestId('role-option').first().click()
  await expect(page.getByTestId('gr-modal')).toHaveCount(0)

  // 双击名字条 → 就地改名
  await page.getByTestId('seat-1-name').dblclick()
  await page.getByTestId('seat-1-name-input').fill('张三')
  await page.getByTestId('seat-1-name-input').blur()
  await expect(page.getByTestId('seat-1-name')).toHaveText('张三')

  // 逐日记录:新一天 + 写记录
  await grimoireMenu(page, '逐日记录')
  await page.getByTestId('add-day').click()
  await expect(page.getByTestId('day-tab-1')).toBeVisible()
  await page.getByTestId('day-notes').fill('第一天处决了张三')
  await page.getByTestId('day-notes').blur()
  await page.keyboard.press('Escape')

  // 昼夜切换
  await page.getByRole('button', { name: /进入夜晚/ }).click()
  await expect(page.getByRole('button', { name: /进入白天/ })).toBeVisible()

  // 判定善良胜(确认弹窗)
  await grimoireMenu(page, '善良胜利')
  await page.getByTestId('confirm-ok').click()
  await expect(page.getByText('善良胜利').first()).toBeVisible()

  // 回首页,历史里有它
  await page.getByTestId('gr-back').click()
  await expect(page.getByText('历史记录')).toBeVisible()
})

test('魔典:备忘标记、恶魔伪装、提名投票记录', async ({ page }) => {
  autoDialogs(page)
  await page.goto('/')
  await page.getByTestId('script-select').click()
  await page.getByTestId('script-option').first().click()
  await page.getByTestId('start-game').click()
  await expect(page).toHaveURL(/\/games\//)

  // 一键配版,让座位上有角色(备忘标记依赖在场角色)
  await grimoireMenu(page, '分配角色')
  await expect(page.getByTestId('seat-1-token').locator('.gr-icon')).toBeVisible()

  // 给 1 号加一个备忘标记,再点掉
  await page.getByTestId('seat-1').hover()
  await page.getByTestId('seat-1').locator('.gr-reminder.add').click()
  await expect(page.getByTestId('gr-modal')).toBeVisible()
  await page.locator('.gr-rem-grid .gr-reminder').first().click()
  await expect(page.getByTestId('seat-1').locator('.gr-reminder:not(.add)')).toHaveCount(1)
  await page.getByTestId('seat-1').locator('.gr-reminder:not(.add)').click()
  await expect(page.getByTestId('seat-1').locator('.gr-reminder:not(.add)')).toHaveCount(0)

  // 恶魔伪装:第一个空位选个角色
  await page.locator('.gr-tray.bluffs .gr-token').first().click()
  await expect(page.getByTestId('gr-modal')).toBeVisible()
  await page.getByTestId('role-option').first().click()
  await expect(page.locator('.gr-tray.bluffs .gr-token .gr-icon').first()).toBeVisible()

  // 提名:1 号提名 2 号 → 投票面板 → 结束并记录 → 投票记录里有一行
  await page.getByTestId('seat-1-name').click()
  await page.getByTestId('seat-1-menu').getByText('提名该玩家').click()
  await page.getByTestId('seat-2-token').click()
  await expect(page.locator('.gr-vote')).toBeVisible()
  await page.locator('.gr-vote').getByRole('button', { name: '结束并记录' }).click()
  await grimoireMenu(page, '投票记录')
  await expect(page.locator('.gr-table tbody tr')).toHaveCount(1)
})

test('账号:注册→登录态→对局里标记"这是我"→个人中心出现我的记录→退出', async ({ page }) => {
  // 注册(需邀请码)
  await page.goto('/me')
  await page.getByTestId('tab-register').click()
  await page.getByTestId('auth-username').fill('e2euser')
  await page.getByTestId('auth-password').fill('1234')
  await page.getByTestId('auth-nickname').fill('E2E玩家')
  await page.getByTestId('auth-invite').fill('botc2026')
  await page.getByTestId('auth-submit').click()
  // 进入已登录面板
  await expect(page.getByTestId('logout')).toBeVisible()
  await expect(page.getByText('@e2euser')).toBeVisible()
  // 导航栏显示昵称
  await expect(page.getByRole('link', { name: '👤 E2E玩家' })).toBeVisible()

  // 开局
  await page.goto('/')
  await page.getByTestId('script-select').click()
  await page.getByTestId('script-option').first().click()
  await page.getByTestId('start-game').click()
  await expect(page).toHaveURL(/\/games\//)
  // 给座位1选个角色
  await page.getByTestId('seat-1-token').click()
  await page.getByTestId('role-option').first().click()
  // 玩家菜单里勾"这是我"(认领是异步:靠菜单文案翻转确认结果)
  await page.getByTestId('seat-1-name').click()
  await page.getByTestId('seat-1-claim').click()
  await page.getByTestId('seat-1-name').click()
  await expect(page.getByTestId('seat-1-claim')).toHaveText('取消「这是我」')
  await page.keyboard.press('Escape')

  // 判定胜负(让本局结束,才有胜率可统计)
  await grimoireMenu(page, '善良胜利')
  await page.getByTestId('confirm-ok').click()
  await expect(page.getByText('善良胜利').first()).toBeVisible()

  // 回首页:这局归我账号、未保存 → 有「保存」按钮,点后变「已保存」
  await page.getByTestId('gr-back').click()
  const saveBtn = page.getByTestId('save-game').first()
  await expect(saveBtn).toBeVisible()
  await saveBtn.click()
  await expect(page.getByText('已保存').first()).toBeVisible()

  // 个人中心:我的对局 ≥1,胜率卡片出现真实数据
  await page.getByRole('link', { name: '👤 E2E玩家' }).click()
  await expect(page.getByRole('heading', { name: '我的对局' })).toBeVisible()
  await expect(page.getByText('暂无 —— 在对局里勾')).toHaveCount(0)
  await expect(page.getByTestId('winrate-total')).toBeVisible()

  // 退出登录 → 回到登录表单
  await page.getByTestId('logout').click()
  await expect(page.getByTestId('auth-submit')).toBeVisible()
})

test('角色创建/编辑(免密)+ 保存后再进显示新值(不残留旧值)', async ({ page }) => {
  // 未锁内容创建/编辑无需密码
  await page.goto('/characters/new')
  await page.getByTestId('char-name-input').fill('E2E角色甲')
  await page.getByRole('button', { name: '保存' }).click()
  await expect(page).toHaveURL(/\/characters$/)
  await page.getByTestId('char-search').fill('E2E角色甲')
  const card = page.getByTestId('char-card').filter({ hasText: 'E2E角色甲' }).first()
  await card.getByRole('link', { name: '编辑' }).click()
  const editUrl = page.url()
  const newName = 'E2E角色乙'
  await page.getByTestId('char-name-input').fill(newName)
  await page.getByRole('button', { name: '保存' }).click()
  await expect(page).toHaveURL(/\/characters$/)
  // 重新进入同一编辑页:应显示新值(证明缓存已刷新,不是旧值)
  await page.goto(editUrl)
  await expect(page.getByTestId('char-name-input')).toHaveValue(newName)
})
