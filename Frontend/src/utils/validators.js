import { z } from 'zod'

/** Digits only, exactly 10 (Indian mobile) */
export const phoneSchema = z
  .string()
  .trim()
  .regex(/^[0-9]{10}$/, 'Phone must be exactly 10 digits')

/** Digits only, exactly 6 (Indian PIN) */
export const pincodeSchema = z
  .string()
  .trim()
  .regex(/^[0-9]{6}$/, 'Pincode must be exactly 6 digits')

/** Strip non-digits and cap length while typing */
export function digitsOnly(value, maxLen) {
  const digits = String(value || '').replace(/\D/g, '')
  return maxLen ? digits.slice(0, maxLen) : digits
}
