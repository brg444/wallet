import { VerifyStatus, type Payment, type VerifyResult } from '@branta-ops/branta'
import type { PayRequest } from '@arkade-os/lnurl-client'
import { isBTCAddress } from '../../../lib/address'
import { decodeBip21, isBip21 } from '../../../lib/bip21'

// resolve() spreads the raw server body, so transferAmounts survives at runtime though PayRequest omits it
export type LnUrlConditions = PayRequest & {
  sendRanges: { min: number; max: number }[]
  transferAmounts?: { method: string; available: boolean }[]
}

/** Spread before the one target a recipient sets, so the previous one cannot be paid instead. */
export const noTarget = {
  address: undefined,
  arkAddress: undefined,
  invoice: undefined,
  lnUrl: undefined,
  pendingLnSend: undefined,
}

// decodeBip21 ignores these, but the SDK can verify an on-chain URI that carries both;
// it matches decoded, lowercased names, so this must too
export const hasBrantaParams = (value: string): boolean => {
  const query = value.includes('?') ? value.slice(value.indexOf('?') + 1) : ''
  const names = new Set([...new URLSearchParams(query).keys()].map((name) => name.toLowerCase()))
  return names.has('branta_id') && names.has('branta_secret')
}

export const isPlainOnchainTypedRecipient = (value: string): boolean => {
  if (isBTCAddress(value)) return true
  if (!isBip21(value.toLowerCase())) return false

  try {
    const decoded = decodeBip21(value)
    return Boolean(
      decoded.address &&
        isBTCAddress(decoded.address) &&
        !decoded.arkAddress &&
        !decoded.invoice &&
        !decoded.lnUrl &&
        !decoded.assetId &&
        !hasBrantaParams(value),
    )
  } catch {
    return false
  }
}

const isHttpsUrl = (val: unknown): boolean => typeof val === 'string' && val.startsWith('https://')

// only a match earns the card; unknown, tampered and incomplete all show nothing
export const brantaCard = (result: VerifyResult): { payment: Payment; verifyUrl?: string } | null => {
  const payment = result.status === VerifyStatus.Match ? result.payments[0] : undefined
  if (!payment) return null
  return {
    payment: {
      ...payment,
      platformLogoUrl: isHttpsUrl(payment.platformLogoUrl) ? payment.platformLogoUrl : undefined,
      platformLogoLightUrl: isHttpsUrl(payment.platformLogoLightUrl) ? payment.platformLogoLightUrl : undefined,
    },
    verifyUrl: isHttpsUrl(result.verifyUrl) ? result.verifyUrl : undefined,
  }
}
