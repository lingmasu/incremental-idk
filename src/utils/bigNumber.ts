import Decimal, { type DecimalSource } from 'break_eternity.js'

export { Decimal }
export type { DecimalSource }

/**
 * 全项目唯一的大数入口：业务代码不得直接实例化 Decimal 或混用 number 进行资源运算。
 */
export function D(value: DecimalSource = 0): Decimal {
  return value instanceof Decimal ? value : new Decimal(value)
}

export function dZero(): Decimal {
  return new Decimal(0)
}

export function add(a: DecimalSource, b: DecimalSource): Decimal {
  return D(a).add(b)
}

export function sub(a: DecimalSource, b: DecimalSource): Decimal {
  return D(a).sub(b)
}

export function mul(a: DecimalSource, b: DecimalSource): Decimal {
  return D(a).mul(b)
}

export function div(a: DecimalSource, b: DecimalSource): Decimal {
  return D(a).div(b)
}

export function pow(base: DecimalSource, exponent: DecimalSource): Decimal {
  const exp = D(exponent).toNumber()
  // break_eternity 的通用 pow 走近似路径，整数指数会产生尾差（如 3^3≠27），价格曲线需精确值
  if (Number.isInteger(exp) && exp >= 0 && exp <= 1024) {
    let result = D(1)
    let factor = D(base)
    let n = exp
    while (n > 0) {
      if (n & 1) result = result.mul(factor)
      factor = factor.mul(factor)
      n >>= 1
    }
    return result
  }
  return D(base).pow(exponent)
}

export function neg(value: DecimalSource): Decimal {
  return D(value).neg()
}

export function gte(a: DecimalSource, b: DecimalSource): boolean {
  return D(a).gte(b)
}

export function gt(a: DecimalSource, b: DecimalSource): boolean {
  return D(a).gt(b)
}

export function lte(a: DecimalSource, b: DecimalSource): boolean {
  return D(a).lte(b)
}

export function lt(a: DecimalSource, b: DecimalSource): boolean {
  return D(a).lt(b)
}

export function eq(a: DecimalSource, b: DecimalSource): boolean {
  return D(a).eq(b)
}

export function max(a: DecimalSource, b: DecimalSource): Decimal {
  return D(a).max(b)
}

export function min(a: DecimalSource, b: DecimalSource): Decimal {
  return D(a).min(b)
}

export function floor(value: DecimalSource): Decimal {
  return D(value).floor()
}

export function isZero(value: DecimalSource): boolean {
  return D(value).eq(0)
}

/** 供可视化、进度等非精确场景使用的 log10，非法输入返回 -Infinity。 */
export function log10Number(value: DecimalSource): number {
  const d = D(value)
  if (d.lte(0) || d.isNan()) return -Infinity
  return d.log10().toNumber()
}

export function formatPowerOfTen(exponent: number): string {
  const digits = '⁰¹²³⁴⁵⁶⁷⁸⁹'
  return '10' + String(exponent).replace(/[-0-9]/g, digit => digit === '-' ? '⁻' : digits[Number(digit)])
}

/** 尾数：整数或小数，可带一次科学计数法指数，如 1、1.5、1e21、-4 */
const DECIMAL_MANTISSA = String.raw`[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?`
/** 层级前缀：toString() 对层 2–5 输出重复 e，对层 >5 输出 (e^N) */
const DECIMAL_LAYER = String.raw`(?:e+|\(e\^\d+\))`

const DECIMAL_TEXT_PATTERN = new RegExp(
  String.raw`^(?:-?${DECIMAL_LAYER}[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?|${DECIMAL_MANTISSA})$`,
  'i',
)

/**
 * 严格判断文本是否为 break_eternity 可精确表示的十进制数值。
 * break_eternity 会把 "abc"、空串等非法输入静默解析为 0，因此存档与配置校验
 * 必须先通过此白名单，避免非法数据被当作 0 接受。
 */
export function isDecimalText(value: string): boolean {
  return DECIMAL_TEXT_PATTERN.test(value)
}

function trimTrailingZeros(text: string): string {
  if (!text.includes('.')) return text
  return text.replace(/\.?0+$/, '')
}

function groupThousands(text: string): string {
  return text.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

/**
 * 统一显示格式：
 * - < 1000：保留小数并去除尾零；
 * - < 1e6：整数并加千分位；
 * - < 1e(1e9)：科学计数法（指数加千分位）；
 * - 更大：指数递归，形如 e1.23e6。
 */
export function formatNumber(value: DecimalSource, decimals = 2): string {
  const d = D(value)
  if (d.isNan()) return 'NaN'
  if (!d.isFinite()) return d.sign >= 0 ? '∞' : '-∞'
  if (d.sign < 0) return `-${formatNumber(d.neg(), decimals)}`
  if (d.eq(0)) return '0'

  const log10 = d.log10().toNumber()

  if (log10 < 3) {
    const fixed = d.toNumber().toFixed(decimals)
    const rounded = Number(fixed)
    if (rounded === 0 && d.gt(0)) {
      // 极小正值用科学计数法，避免显示成 0 造成“产量为零”的误读
      if (!Number.isFinite(log10)) {
        // 层 ≥2 的极小值（如 ee-400）其 log10 超出 number 范围，递归格式化指数
        return `e${formatNumber(d.log10(), decimals)}`
      }
      const exponent = Math.floor(log10)
      const mantissa = d.div(pow(10, exponent)).toNumber()
      return `${trimTrailingZeros(mantissa.toFixed(decimals))}e${exponent}`
    }
    if (rounded < 1000) return trimTrailingZeros(fixed)
    return groupThousands(String(rounded))
  }

  if (log10 < 6) {
    return groupThousands(String(Math.floor(d.toNumber())))
  }

  if (log10 < 1e9) {
    let exponent = Math.floor(log10)
    let mantissaText = trimTrailingZeros(d.mantissa.toFixed(decimals))
    if (Number(mantissaText) >= 10) {
      exponent += 1
      mantissaText = '1'
    }
    return `${mantissaText}e${groupThousands(String(exponent))}`
  }

  return `e${formatNumber(d.log10(), decimals)}`
}
