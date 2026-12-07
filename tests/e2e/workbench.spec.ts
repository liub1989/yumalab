import { test as base, expect, type Page } from '@playwright/test'
import { readFile, mkdtemp, rm, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
const test = base.extend<{ monitor: void }>({
  monitor: [
    async ({ page }, use) => {
      const errors: string[] = []
      page.on('console', (msg) => {
        if (msg.type() === 'error') errors.push(msg.text())
      })
      page.on('pageerror', (e) => errors.push(e.message))
      page.on('request', (r) => {
        if (r.url().startsWith('http') && !r.url().startsWith('http://127.0.0.1:4175/'))
          errors.push('External request ' + r.url())
      })
      await use()
      expect(errors).toEqual([])
    },
    { auto: true },
  ],
})
async function tab(p: Page, name: string) {
  await p.getByRole('navigation').getByRole('link', { name, exact: true }).click()
  await expect(p).toHaveTitle(name + ' · YumaLab')
}
async function setRange(p: Page, id: string, value: number) {
  await p.locator('#' + id).evaluate((el: HTMLInputElement, v) => {
    el.value = String(v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }, value)
}
async function getDownload(p: Page, selector: string) {
  const [d] = await Promise.all([p.waitForEvent('download'), p.locator(selector).click()])
  return readFile((await d.path())!, 'utf8')
}
test.beforeAll(async () => {
  await mkdir('evidence', { recursive: true })
})
test('judge landing, chart inspection, five presets and telemetry', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('h1')).toHaveText('Weight-Copying Cartel')
  await expect(page.locator('.verdict-card .badge')).toHaveText(['FAIL', 'PASS'])
  await page.getByRole('button', { name: 'Yield ratio help' }).hover()
  await expect(page.getByRole('tooltip', { name: /Dividends per unit/ })).toBeVisible()
  await page.locator('#plot svg').focus()
  await page.keyboard.press('ArrowLeft')
  await expect(page.locator('.plot-tip')).toContainText('Epoch 59')
  await page.locator('#smoothing').selectOption('raw')
  const names = await page.locator('#scenario option').allTextContents()
  for (const name of names) {
    await page.locator('#scenario').selectOption({ label: name })
    await expect(page.locator('h1')).toHaveText(name)
  }
  await page.locator('#scenario').selectOption('weight-copying')
  await page.locator('#role').selectOption('Copier')
  await expect(page.locator('tbody tr')).toHaveCount(2)
  await page.locator('[data-sort="emission"]').click()
  const values = await page.locator('tbody td:nth-child(8)').allTextContents()
  expect(Number(values[0])).toBeLessThanOrEqual(Number(values[1]))
  await page.locator('#variant').selectOption('attack')
})
test('capture entitlement and KPI colors follow payouts and the active policy', async ({ page }) => {
  await page.goto('/')
  const retention = page
    .locator('.kpi')
    .filter({ has: page.getByRole('heading', { name: 'Honest miner retention' }) })
  const pair = retention.locator('.kpi-pair span')
  await expect(pair.first()).toHaveCSS('color', 'rgb(15, 23, 42)')
  await expect(pair.last()).toHaveCSS('color', 'rgb(5, 150, 105)')
  await expect(page.locator('.kpi').filter({ hasText: 'Attacker capture' })).toContainText(
    'vs 28.0% stake share',
  )
  await tab(page, 'CI Policy & Math')
  await setRange(page, 'min_honest_miner_retention', 1)
  await tab(page, 'Adversarial Lab')
  await expect(retention).toContainText('Policy floor 100.0%')
  for (const el of [pair.first(), pair.last()]) await expect(el).toHaveCSS('color', 'rgb(220, 38, 38)')
})
for (const [id, low, high, guidance] of [
  ['sybil-flood', '0.3', '0.55', '35% sponsor'],
  ['validator-collusion', '0.35', '0.6', '38% ring'],
] as const) {
  test(id + ' applies and restores its κ defense, context and telemetry groups', async ({ page }) => {
    await page.goto('/')
    await page.locator('#scenario').selectOption(id)
    await expect(page.locator('.defense-box')).toContainText(guidance)
    await expect(page.locator('#kappa')).toHaveValue(low)
    await expect(page.locator('.verdict-card .badge')).toHaveText(['FAIL', 'FAIL'])
    await page.getByRole('button', { name: 'Apply Recommended Defense' }).click()
    await expect(page.locator('#kappa')).toHaveValue(high)
    await expect(page.locator('.verdict-card .badge')).toHaveText(['FAIL', 'PASS'])
    await expect(page.locator('.kpi').filter({ hasText: 'Attacker capture' })).toContainText('quality share')
    if (id === 'validator-collusion') {
      await page.mouse.move(0, 0)
      await page.screenshot({ path: 'evidence/desktop-collusion.png' })
    }
    const groups = page.getByRole('group', { name: 'Telemetry groups' })
    for (const [group, count] of [
      ['Attackers', id === 'sybil-flood' ? 5 : 4],
      ['Validators', 6],
      ['Miners', id === 'sybil-flood' ? 10 : 7],
      ['All', id === 'sybil-flood' ? 16 : 13],
    ] as const) {
      const pill = groups.getByRole('button', { name: group, exact: true })
      await pill.click()
      await expect(pill).toHaveAttribute('aria-pressed', 'true')
      await expect(page.locator('tbody tr')).toHaveCount(count)
      const roles = page.locator('tbody td:nth-child(2)')
      if (group === 'Attackers')
        expect(await roles.allTextContents()).not.toContainEqual(expect.stringContaining('Honest'))
      if (group === 'Validators' || group === 'Miners')
        for (const text of await roles.allTextContents()) expect(text).toContain(group.slice(0, -1))
    }
    await page.locator('#apply-defense').click()
    await expect(page.locator('#kappa')).toHaveValue(low)
    await expect(page.locator('.verdict-card .badge')).toHaveText(['FAIL', 'FAIL'])
  })
}
test('live settings, manual defenses and measured sixty-epoch update', async ({ page }) => {
  await page.goto('/')
  const before = await page.locator('.kpi:first-child').innerText()
  await page.locator('#commit_reveal_lag').focus()
  await page.keyboard.press('ArrowRight')
  expect(await page.locator('.kpi:first-child').innerText()).not.toBe(before)
  await page.locator('#reset').click()
  await page.locator('#apply-defense').click()
  await expect(page.getByRole('switch')).toHaveAttribute('aria-checked', 'false')
  await expect(page.locator('.verdict-card .badge')).toHaveText(['FAIL', 'FAIL'])
  await page.getByRole('button', { name: 'Apply Recommended Defense' }).click()
  await expect(page.locator('.verdict-card .badge')).toHaveText(['FAIL', 'PASS'])
  await page.getByRole('switch').click()
  await expect(page.getByRole('switch')).toHaveAttribute('aria-checked', 'false')
  await page.locator('#reset').click()
  const times = await page.evaluate(() => {
    const fields: [string, string][] = [
      ['kappa', '.51'],
      ['kappa', '.50'],
      ['alpha_low', '.69'],
      ['alpha_high', '.91'],
      ['bonds_moving_avg', '910000'],
      ['commit_reveal_lag', '2'],
      ['epochs', '59'],
      ['epochs', '60'],
    ]
    return fields.map(([key, value]) => {
      const el = document.getElementById(key) as HTMLInputElement,
        t = performance.now()
      el.value = value
      el.dispatchEvent(new Event('input', { bubbles: true }))
      document.body.getBoundingClientRect()
      return { key, ms: performance.now() - t, engine: Number(document.documentElement.dataset.computeMs) }
    })
  })
  console.log('Live controls including synchronous DOM layout (ms)', JSON.stringify(times))
  expect(Math.max(...times.map((t) => t.ms))).toBeLessThan(50)
})
test('browser JSON and Markdown are byte-identical to the copied CLI command', async ({ page }) => {
  await page.goto('/')
  await page.locator('#scenario').selectOption('custom-lab')
  await setRange(page, 'kappa', 0.58)
  await setRange(page, 'epochs', 31)
  await setRange(page, 'alpha_low', 0.62)
  await tab(page, 'CI Policy & Math')
  await setRange(page, 'max_copier_advantage', 0.95)
  await tab(page, 'Adversarial Lab')
  const json = await getDownload(page, '[data-export=json]'),
    md = await getDownload(page, '[data-export=md]')
  await page.locator('[data-export=cli]').click()
  const cmd = await page.evaluate(() => navigator.clipboard.readText())
  const args = cmd
    .match(/'[^']*'|\S+/g)!
    .slice(1)
    .map((v) => v.replace(/^'|'$/g, ''))
  const dir = await mkdtemp(join(tmpdir(), 'yumalab-parity-'))
  try {
    execFileSync(process.execPath, [resolve('dist-cli/cli.js'), ...args, '--out', 'result.json'], {
      cwd: dir,
    })
    expect(json).toBe(await readFile(join(dir, 'result.json'), 'utf8'))
    expect(md).toBe(await readFile(join(dir, 'result.md'), 'utf8'))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
test('combined frontier opens on all five scenarios and applies the shortest passing recommendation', async ({
  page,
}) => {
  await page.goto('/#frontier')
  await expect(page.getByLabel('Sweep scenario')).toHaveValue('all')
  const cells = page.locator('.front-cell')
  await expect(cells).toHaveCount(48)
  const counts = await cells.locator('small').allTextContents()
  const verdicts = await cells.locator('span').allTextContents()
  for (const [i, count] of counts.entries()) {
    expect(count).toMatch(/^[0-5]\/5$/)
    expect(verdicts[i]).toBe(count === '5/5' ? 'PASS' : 'FAIL')
  }
  await cells.first().focus()
  await expect(page.getByRole('tooltip')).toContainText('2/5 scenarios pass')
  await expect(page.getByRole('tooltip')).toContainText('Sybil Low-Effort Miner Flood')
  await expect(page.locator('.front-cell.safe small')).toHaveCount(19)
  await expect(page.locator('.front-pair')).toHaveText('κ 0.55 · 2 ep')
  await page.getByRole('button', { name: 'Apply to lab' }).click()
  await expect(page.locator('#scenario')).toHaveValue('weight-copying')
  await expect(page.locator('#kappa')).toHaveValue('0.55')
  await expect(page.locator('#commit_reveal_lag')).toHaveValue('2')
  await tab(page, 'Safety Frontier')
  await page.getByLabel('Sweep scenario').selectOption('sybil-flood')
  await expect(cells.first().locator('small')).toHaveText(/^\d+\.\d%$/)
  await page.getByRole('button', { name: 'Apply to lab' }).click()
  await expect(page.locator('#scenario')).toHaveValue('sybil-flood')
})
test('frontier measures the active policy, compares alpha, and applies the inspected cell to the lab', async ({
  page,
}) => {
  await page.goto('/#frontier')
  const cells = page.locator('.front-cell'),
    toggle = page.getByRole('switch', { name: 'Compare Liquid Alpha ON vs OFF' })
  await expect(cells).toHaveCount(48)
  await expect(page.locator('.front-cell[aria-current=true]')).toHaveAccessibleName(/κ = 0.50, Lag = 3 ep/)
  const on = await page.locator('.front-cell.safe').count()
  const cold = await page.locator('#view').getAttribute('data-sweep-ms')
  const redraws = await toggle.evaluate(() =>
    [0, 1].map(() => {
      const t = performance.now()
      document.querySelector<HTMLButtonElement>('#compare-alpha')!.click()
      document.body.getBoundingClientRect()
      return { ms: performance.now() - t, count: document.querySelectorAll('.front-cell.safe').length }
    }),
  )
  console.log('Frontier cold compute and ON/OFF redraw with layout (ms)', cold, JSON.stringify(redraws))
  expect(Math.max(Number(cold), ...redraws.map((r) => r.ms))).toBeLessThan(180)
  expect(redraws[0].count).toBeLessThan(on)
  expect(redraws[1].count).toBe(on)
  await page.getByLabel('Sweep scenario').selectOption('weight-copying')
  const opt = cells.filter({ has: page.locator('i') })
  await expect(opt.locator('small')).toHaveText(/^\d+\.\d{2}×$/)
  await opt.hover()
  await expect(page.getByRole('tooltip')).toContainText(/Copier .* · Capture .* · Retention .* · PASS/)
  await opt.focus()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('tooltip')).toBeHidden()
  const name = await opt.getAttribute('aria-label')
  const [, kappa, lag] = name!.match(/κ = ([.\d]+), Lag = (\d+)/)!
  await page.keyboard.press('Enter')
  await expect(page.locator('#kappa')).toHaveValue(String(Number(kappa)))
  await expect(page.locator('#commit_reveal_lag')).toHaveValue(lag)
  const exported = JSON.parse(await getDownload(page, '[data-export=json]'))
  expect(name).toContain('Copier ' + exported.defended.metrics.advantage.toFixed(2) + '×')
  await tab(page, 'Safety Frontier')
  await toggle.click()
  const fail = page.locator('.front-cell.unsafe').first()
  await fail.click()
  await expect(page.getByRole('switch')).toHaveAttribute('aria-checked', 'false')
  await expect(page.locator('.verdict-card .badge').last()).toHaveText('FAIL')
  await tab(page, 'CI Policy & Math')
  await setRange(page, 'max_copier_advantage', 0)
  await tab(page, 'Safety Frontier')
  await expect(page.locator('.front-caption')).toContainText('0 / 48 pass')
  await expect(page.locator('.recommend')).toContainText('No cell')
})
test('both archived metagraphs render ranked 16 by 16 cells and respond to stake edits within 100 ms', async ({
  page,
}) => {
  await page.goto('/#snapshot')
  await expect(page.locator('#snapshot-select')).toHaveValue('sn19')
  await expect(page.locator('.meta')).toContainText('Finney Mainnet · SN19')
  await expect(page.locator('.meta')).toContainText('Block 4,500,000')
  expect((await page.locator('#snapshot-select option').allTextContents()).slice(0, 2)).toEqual([
    'Finney Mainnet · SN19',
    'Finney Mainnet · SN1',
  ])
  const timings = await page.evaluate(() =>
    ['sn1', 'sn19'].map((value) => {
      const start = performance.now(),
        select = document.querySelector<HTMLSelectElement>('#snapshot-select')!
      select.value = value
      select.dispatchEvent(new Event('change', { bubbles: true }))
      document.body.getBoundingClientRect()
      const rendered = performance.now()
      const field = document.querySelector<HTMLInputElement>('#injected')!
      field.value = '.19'
      field.dispatchEvent(new Event('input', { bubbles: true }))
      document.body.getBoundingClientRect()
      return {
        value,
        select: rendered - start,
        edit: performance.now() - rendered,
        rows: document.querySelectorAll('.heat-row:not(.heat-axis)').length,
        cells: document.querySelectorAll('.heat-row span').length,
      }
    }),
  )
  console.log('Finney preset and 16-epoch stake edit including layout (ms)', JSON.stringify(timings))
  for (const t of timings) {
    expect(t.rows).toBe(16)
    expect(t.cells).toBe(256)
    expect(Math.max(t.select, t.edit)).toBeLessThan(100)
  }
  await expect(page.locator('.snap-charts')).toContainText('Showing top 16 of 256 UIDs by stake/weight')
  for (const key of ['synthetic1', 'synthetic19']) {
    await page.locator('#snapshot-select').selectOption(key)
    await expect(page.locator('.meta')).toContainText('Synthetic')
  }
})
test('copier dividends show signed percentage-point deltas and use injected stake as the color boundary', async ({
  page,
}) => {
  await page.goto('/#snapshot')
  const values = page.locator('.injection-values')
  await expect(values.locator('.metric-good')).toHaveText('13.0%')
  await expect(values.locator('.metric-bad')).toHaveText('15.1%')
  await expect(values.locator('small')).toHaveText(['-2.0 pp vs stake', '+0.1 pp excess'])
  await setRange(page, 'injected', 0.26)
  await expect(values.locator('small')).toHaveText(['-3.4 pp vs stake', '+0.6 pp excess'])
  await page.locator('#snapshot-select').selectOption('sn1')
  await setRange(page, 'injected', 0.15)
  await expect(values.locator('.metric-good')).toHaveText(['12.5%', '13.7%'])
  await expect(values.locator('small')).toHaveText(['-2.5 pp vs stake', '-1.3 pp vs stake'])

  const equal = {
    netuid: 1,
    block: 1,
    uids: [1],
    stake: [1],
    weights: [[1]],
    incentive: [1],
    dividends: [1],
    trust: [1],
    consensus: [1],
  }
  await page.locator('#snapshot-file').setInputFiles({
    name: 'equal.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(equal)),
  })
  await expect(page.locator('.meta')).toContainText('equal.json')
  await setRange(page, 'injected', 0.25)
  await expect(values.locator('.metric-good')).toHaveText(['25.0%', '25.0%'])
  await expect(values.locator('small')).toHaveText(['0.0 pp vs stake', '0.0 pp vs stake'])
})
test('snapshot selection, stake injection, bad file recovery and upload', async ({ page }) => {
  await page.goto('/#snapshot')
  await page.getByText('Export from live Bittensor subnet', { exact: true }).click()
  const bridge = await readFile('examples/export-metagraph.py', 'utf8')
  await expect(page.locator('.sdk-bridge pre code')).toHaveText(bridge.trimEnd(), { useInnerText: true })
  await page.getByRole('button', { name: 'Copy Python' }).click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(bridge)
  await page.locator('#snapshot-select').selectOption('sn19')
  await expect(page.locator('.meta')).toContainText('SN19')
  const old = await page.locator('.injection-values').innerText()
  await setRange(page, 'injected', 0.26)
  expect(await page.locator('.injection-values').innerText()).not.toBe(old)
  await page
    .locator('#snapshot-file')
    .setInputFiles({ name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from('{}') })
  await expect(page.getByRole('alert')).toBeVisible()
  await page.locator('#snapshot-file').setInputFiles('examples/snapshots/sn1-text-prompting.json')
  await expect(page.locator('.meta')).toContainText('sn1-text-prompting.json')
  await expect(page.getByRole('alert')).toHaveCount(0)
  const report = JSON.parse(await getDownload(page, '#snapshot-download'))
  expect(report.netuid).toBe(1)
  expect(report.injection.injectedShare).toBe(0.26)
})
test('CI policy reacts across all scenarios and exports YAML and workflow', async ({ page }) => {
  await page.goto('/#ci')
  await expect(page.locator('.check-row')).toHaveCount(5)
  await expect(page.locator('.suite-status')).toContainText('PASS')
  await setRange(page, 'min_honest_miner_retention', 1)
  await expect(page.locator('.suite-status')).toContainText('FAIL')
  await expect(page.locator('.check-row .fail')).toHaveCount(5)
  await page.locator('#copy-code').click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('min_honest_miner_retention: 1')
  await page.locator('[data-code=workflow]').click()
  await page.locator('#copy-code').click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    await readFile('.github/workflows/yumalab-audit.yml', 'utf8'),
  )
  await page.locator('summary', { hasText: 'Liquid Alpha' }).click()
  await expect(page.locator('details[open]').filter({ hasText: 'Buy gaps' })).toBeVisible()
})
for (const [width, height] of [
  [1440, 900],
  [1280, 800],
  [390, 844],
]) {
  test('layout, screenshots and console at ' + width + '×' + height, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.goto('/')
    for (const [key, name] of [
      ['lab', 'Adversarial Lab'],
      ['frontier', 'Safety Frontier'],
      ['snapshot', 'Metagraph Snapshot Audit'],
      ['ci', 'CI Policy & Math'],
    ]) {
      await tab(page, name)
      await expect(page.locator('h1')).toBeVisible()
      const noOverflow = () =>
        page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth && document.body.scrollWidth <= innerWidth,
        )
      expect(await noOverflow()).toBe(true)
      if (key === 'lab' && width >= 1280) {
        const bounds = await page.evaluate(() => {
          const bottom = (sel: string) => document.querySelector(sel)!.getBoundingClientRect().bottom
          return {
            fourth: bottom('tbody tr:nth-child(4)'),
            visible: Math.min(
              bottom('#uid-table'),
              document.querySelector('.export-bar')!.getBoundingClientRect().top,
            ),
          }
        })
        expect(bounds.fourth).toBeLessThanOrEqual(bounds.visible)
        await expect(page.getByRole('group', { name: 'Telemetry groups' })).toBeInViewport()
      }
      if (key === 'snapshot' && width === 1440) {
        const visible = await page.evaluate(
          () =>
            document.querySelector('.injection-values')!.getBoundingClientRect().bottom <=
            document.querySelector('.export-bar')!.getBoundingClientRect().top,
        )
        expect(visible).toBe(true)
      }
      if (key === 'lab' && width === 390) {
        const inset = await page.evaluate(() => {
          const left = document.querySelector('.chart-panel')!.getBoundingClientRect().left
          const labels = document.querySelectorAll('#plot text[text-anchor=end]')
          return Math.min(...Array.from(labels, (el) => el.getBoundingClientRect().left - left))
        })
        expect(inset).toBeGreaterThanOrEqual(10)
      }
      if (key === 'frontier' || key === 'snapshot') {
        const measured = await page
          .locator(key === 'frontier' ? '.front-cell' : '.heat-axis b')
          .evaluateAll((els) =>
            els.every((el) => {
              const rect = el.getBoundingClientRect()
              return rect.left >= 0 && rect.right <= innerWidth && el.clientWidth >= el.scrollWidth
            }),
          )
        expect(measured).toBe(true)
      }
      await page.mouse.move(0, 0)
      if (width === 1440 || (width === 390 && key === 'lab'))
        await page.screenshot({
          path: 'evidence/' + (width === 390 ? 'mobile' : 'desktop') + '-' + key + '.png',
        })
      if (width === 390) {
        await page.locator('.rail-fold').click()
        await expect(page.locator('.rail-fold')).toHaveAttribute('aria-expanded', 'true')
        expect(await noOverflow()).toBe(true)
        if (key === 'lab') {
          await page.locator('#scenario').selectOption('sybil-flood')
          await expect(page.locator('h1')).toContainText('Sybil')
        }
        if (key === 'snapshot') {
          await page.locator('#snapshot-select').selectOption('sn1')
          await expect(page.locator('.meta')).toContainText('Block 360,000')
        }
        if (key === 'frontier') {
          for (const id of [
            'weight-copying',
            'sybil-flood',
            'validator-collusion',
            'stale-validator',
            'custom-lab',
          ]) {
            await page.getByLabel('Sweep scenario').selectOption(id)
            const fit = await page.locator('.front-cell small').evaluateAll(
              (labels) =>
                labels.length === 48 &&
                labels.every((label) => {
                  const rect = label.getBoundingClientRect()
                  const cell = label.parentElement!.getBoundingClientRect()
                  return rect.left >= cell.left && rect.right <= cell.right && rect.bottom <= cell.bottom
                }),
            )
            expect(fit).toBe(true)
          }
        }
      }
    }
  })
}
