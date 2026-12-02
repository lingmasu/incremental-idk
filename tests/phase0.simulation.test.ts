import { describe, expect, it } from 'vitest'
import { GameEngine } from '../src/game/engine'
import { STAGE_0B_EXIT_PLANCK } from '../src/config'
import { D } from '../src/utils/bigNumber'
import { createTestEngine } from './fixtures'

/**
 * 正常速度（×1、无注入）下的 0A/0B 时长模拟。
 * 购买策略为测试用贪心策略，不代表正式玩法建议：
 * 引力 → 时间压缩 → 时空曲率，买得起就买；不买弦模生成（不影响 0B 退出）。
 * 本测试只输出报告与结构性断言，不把占位数值的耗时固化为正式规则。
 */
describe('第0阶段正常速度时长模拟', () => {
  it(
    '贪心策略下 0A/0B 耗时与购买顺序报告',
    () => {
      const engine = createTestEngine()
      const STEP = 1
      const CAP_SECONDS = 7 * 24 * 3600
      const purchases: string[] = []
      let expansionAt: number | null = null
      let exitAt: number | null = null
      let t = 0

      const tryBuy = (id: string, name: string) => {
        let cost = engine.getUpgradeCost(id)
        while (cost !== null && engine.buyUpgrade(id)) {
          purchases.push(`t=${t}s ${name} Lv.${engine.getUpgradeLevel(id)} 花费 ${cost.toString()} Eₚ`)
          cost = engine.getUpgradeCost(id)
        }
      }

      while (t < CAP_SECONDS) {
        engine.simulate(STEP, STEP)
        t += STEP
        tryBuy('gravity', '引力解锁')
        tryBuy('timeCompression', '时间压缩')
        tryBuy('spacetimeCurvature', '时空曲率')
        if (expansionAt === null && engine.triggerExpansion()) {
          expansionAt = t
          purchases.push(`t=${t}s 触发宇宙膨胀（0A 完成，消耗 100 Eₚ）`)
        }
        if (engine.state.stageId >= 2) {
          exitAt = t
          break
        }
      }

      const rates = engine.getProductionRates()
      const lines = [
        '=== 第0阶段正常速度模拟报告（贪心策略，占位数值） ===',
        `0A 耗时：${expansionAt ?? '未完成'} 秒`,
        `0B 耗时：${exitAt !== null && expansionAt !== null ? exitAt - expansionAt : '未完成（7 天上限）'} 秒`,
        `总耗时：${exitAt ?? `>${CAP_SECONDS}`} 秒`,
        `能量产量：${rates['energy'].toString()} Eₚ/秒（全程恒定，无产能升级）`,
        `退出时宇宙时间：${engine.state.universeTimePlanck.toString()} tₚ（阈值 ${STAGE_0B_EXIT_PLANCK}）`,
        `退出时时间流速：${engine.getTimeFlowRate().toString()} tₚ/秒`,
        '购买顺序：',
        ...purchases.map((p) => '  ' + p),
      ]
      if (exitAt === null) {
        const tcLevel = engine.getUpgradeLevel('timeCompression')
        const nextCost = engine.getUpgradeCost('timeCompression')
        lines.push(
          `数值瓶颈：7 天内时间压缩仅到 Lv.${tcLevel}，下一级需 ${nextCost?.toString()} Eₚ，`,
          `而能量产量恒为 1 Eₚ/秒，攒钱速度远落后于 8ⁿ 价格增长；0B 退出依赖时间压缩等级。`,
        )
      }
      console.log(lines.join('\n'))

      expect(expansionAt).not.toBeNull()
      expect(purchases[0]).toContain('引力解锁')
      const firstCurvature = purchases.findIndex((p) => p.includes('时空曲率'))
      const firstGravity = purchases.findIndex((p) => p.includes('引力解锁'))
      if (firstCurvature >= 0) expect(firstGravity).toBeLessThan(firstCurvature)
      expect(engine.state.universeTimePlanck.gte(0)).toBe(true)
      expect(D(STAGE_0B_EXIT_PLANCK).gt(0)).toBe(true)
    },
    120_000,
  )
})
