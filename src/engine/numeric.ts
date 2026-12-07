// ECMAScript permits implementation-specific approximations for native sin, cos
// and exp. Use the same binary64 operations in Node and every browser instead.
const halfPi = Math.PI / 2
export function cosine(angle: number) {
  let x = Math.abs(angle % (2 * Math.PI))
  if (x > Math.PI) x = 2 * Math.PI - x
  const sign = x > halfPi ? -1 : 1
  if (sign === -1) x = Math.PI - x
  const negativeSquare = -x * x
  let term = 1,
    result = 1
  for (let i = 2; i <= 22; i += 2) {
    term *= negativeSquare / (i * (i - 1))
    result += term
  }
  return sign * result
}

export function sigmoid(x: number) {
  // Beyond these limits the omitted tail is smaller than binary64 epsilon.
  if (x >= 38) return 1
  if (x <= -38) return 0
  const z = -Math.abs(x),
    exponent = Math.round(z / Math.LN2)
  const remainder = z - exponent * Math.LN2
  let term = 1,
    result = 1
  for (let i = 1; i <= 14; i++) {
    term *= remainder / i
    result += term
  }
  const exp = result * 2 ** exponent
  return x >= 0 ? 1 / (1 + exp) : exp / (1 + exp)
}
