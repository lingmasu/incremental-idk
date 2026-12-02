import { describe, expect, it } from 'vitest'
import {
  Decimal,
  add,
  div,
  eq,
  formatNumber,
  gt,
  gte,
  isDecimalText,
  log10Number,
  lt,
  mul,
  pow,
  sub,
} from '../src/utils/bigNumber'

describe('大数运算', () => {
  it('可以表示超过 Number 上限的数值', () => {
    const big = add('1e308', '1e308')
    expect(formatNumber(big)).toBe('2e308')
    expect(gt(big, Number.MAX_VALUE)).toBe(true)
  })

  it('四则运算保持十进制精度', () => {
    expect(formatNumber(add('0.1', '0.2'))).toBe('0.3')
    expect(eq(sub('10', '4'), '6')).toBe(true)
    expect(eq(mul('1e10', '1e10'), pow(10, 20))).toBe(true)
    expect(eq(div('1e20', '1e10'), pow(10, 10))).toBe(true)
  })

  it('非 10 底的整数指数幂精确（价格曲线无浮点尾差）', () => {
    expect(eq(pow(3, 3), 27)).toBe(true)
    expect(eq(mul(20, pow(3, 3)), 540)).toBe(true)
    expect(eq(pow(3, 7), 2187)).toBe(true)
    expect(eq(pow(8, 6), 262144)).toBe(true)
    expect(eq(pow(5, 0), 1)).toBe(true)
  })

  it('比较运算', () => {
    expect(gte('1e100', '1e99')).toBe(true)
    expect(lt('1e99', '1e100')).toBe(true)
    expect(gte('1e100', '1e100')).toBe(true)
  })

  it('log10 对非正数返回 -Infinity', () => {
    expect(log10Number(0)).toBe(-Infinity)
    expect(log10Number(-1)).toBe(-Infinity)
    expect(log10Number('1e6')).toBeCloseTo(6)
  })
})

describe('数字格式化', () => {
  it.each([
    ['0', '0'],
    ['0.5', '0.5'],
    ['123.456', '123.46'],
    ['999.999', '1,000'],
    ['1234', '1,234'],
    ['999999', '999,999'],
    ['1234567', '1.23e6'],
    ['1e100', '1e100'],
    ['0.004', '4e-3'],
    ['0.0004', '4e-4'],
    ['1e-10', '1e-10'],
  ])('%s → %s', (input, expected) => {
    expect(formatNumber(input)).toBe(expected)
  })

  it('极端层级使用递归指数', () => {
    expect(formatNumber('1e1e6')).toBe('1e1,000,000')
    expect(formatNumber('1e1e100')).toBe('e1e100')
  })

  it('层级极小值不会格式化为 NaN/Infinity', () => {
    const tiny = Decimal.fromComponents(1, 2, -400)
    expect(tiny.toString()).toBe('ee-400')
    expect(formatNumber(tiny)).toBe('e-1e400')

    const deeper = formatNumber(Decimal.fromComponents(1, 6, -400))
    expect(deeper).not.toContain('NaN')
    expect(deeper).not.toContain('Infinity')
  })

  it('特殊值', () => {
    expect(formatNumber(Number.NaN)).toBe('NaN')
    expect(formatNumber(Infinity)).toBe('∞')
    expect(formatNumber(-Infinity)).toBe('-∞')
    expect(formatNumber(-5)).toBe('-5')
  })
})

describe('大数文本白名单', () => {
  it.each([
    '0',
    '0.0004',
    '123.456789',
    '1e308',
    '1e-10',
    '-5',
    '1e400',
    'ee400',
    'eeee400',
    'ee-400',
    '(e^6)400',
    '(e^6)-400',
    '-eeee400',
  ])('接受 break_eternity 合法格式：%s', (text) => {
    expect(isDecimalText(text)).toBe(true)
  })

  it.each(['', 'abc', '12px', 'NaN', 'Infinity', '-Infinity', 'ee--400', '1e', '--1'])(
    '拒绝非法文本：%s',
    (text) => {
      expect(isDecimalText(text)).toBe(false)
    },
  )
})
