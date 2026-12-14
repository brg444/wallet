import Decimal from 'decimal.js'
import { fromAtomic, type OfferPlan } from '@arkade-os/solver-discovery'
import type { Quote } from '@arkade-os/swap'
import { BTC_ASSET_ID, validatePlan } from '@arkade-os/swap/protocol'
import type { PortfolioRow } from '../../../hooks/usePortfolioFiat'
import { atomicToUnits } from '../../../lib/assets'
import { formatFiatAmountParts, prettyFiatAmount, prettyNumber } from '../../../lib/format'
import { swapRouteTicker } from '../../../lib/swapDisplay'
import { preFeeDisplayRate } from '../../../lib/swapMarkets'
import type { AssetSwapQuoteSnapshot } from '../../../lib/swapRepository'
import { Currencies, Unit } from '../../../lib/types'
import { formatQuoteAmount } from './QuoteChoices'

export type AssetTarget = 'from' | 'to'
export type DrawerState = 'to' | 'quotes' | 'refresh-quotes' | 'review' | null
export type SwapStep = 'select-from' | 'compose'
export type AmountMode = 'asset' | 'fiat'
export type SwapValidationState = 'idle' | 'insufficient-balance' | 'quote-unavailable'

export interface SwapAsset {
  assetId: string
  name: string
  ticker: string
  currency?: Currencies
  decimals: number
  balance: number | bigint
  fiatText?: string
  icon?: string
  usdPrice?: number
  external?: boolean
  networkLabel?: string
}

export interface SwapQuote {
  fromAsset: SwapAsset
  toAsset?: SwapAsset
  fromAmount: string
  fromCurrency: string
  toAmount: string
  toCurrency: string
  feeLabel: string
  rateFromTicker: string
  rateToTicker: string
  rateLabel: string
  fromCurrencyValue: number
  toCurrencyValue: number
  giveCurrencyValue: number
}

export const keypadKeys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'Back']
export const rateNote = 'Rates are dynamic and may update before you confirm.'
export const rateNoteAutoDismissMs = 2400

export const emptySwapAsset: SwapAsset = {
  assetId: 'swap-empty',
  name: 'Asset',
  ticker: 'ASSET',
  decimals: 0,
  balance: BigInt(0),
  usdPrice: 0,
}

export const validAssetDecimals = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 36

/** Long amounts (a full-precision balance plus ticker) shrink in steps so
 * they stay inside the card — stepped rather than fit-to-width so the
 * per-character animation keeps stable metrics while typing. */
export function amountFontScale(length: number): number {
  if (length <= 12) return 1
  if (length <= 16) return 0.8
  if (length <= 20) return 0.66
  if (length <= 26) return 0.54
  return 0.44
}

export function amountCharacterSlotKey(character: string, characterIndex: number, source: string[]): string {
  if (/\d/.test(character)) {
    const digitPosition = source.slice(0, characterIndex).filter((candidate) => /\d/.test(candidate)).length
    return `digit-${digitPosition}`
  }

  if (character === '.') return 'decimal-point'
  if (character === ' ')
    return `space-${source.slice(0, characterIndex).filter((candidate) => candidate === ' ').length}`
  // a repeated letter in the ticker suffix (e.g. the two 's' in "sats") must
  // not collapse onto the same React key, or the animated renderer smears it
  return `symbol-${character}-${source.slice(0, characterIndex).filter((candidate) => candidate === character).length}`
}

export function amountCharacterSlotClassName(character: string): string {
  if (character === ' ') return 'swap-amount-character-slot swap-amount-character-slot--space'
  if (/\d/.test(character)) return 'swap-amount-character-slot swap-amount-character-slot--digit'
  return 'swap-amount-character-slot'
}

export function selectedQuoteDisplay(display: SwapQuote, quote: Quote): SwapQuote {
  const to = display.toAsset
  if (!to) return display
  const from = display.fromAsset
  const fromDecimals = from.assetId === BTC_ASSET_ID ? 8 : from.decimals
  const toDecimals = to.assetId === BTC_ASSET_ID || to.external ? 8 : to.decimals
  const rate = new Decimal(quote.take.amount.toString())
    .div(new Decimal(10).pow(toDecimals))
    .div(new Decimal(quote.give.amount.toString()).div(new Decimal(10).pow(fromDecimals)))
  return {
    ...display,
    fromAmount: formatQuoteAmount(quote.give.amount, from.decimals),
    toAmount: formatQuoteAmount(quote.take.amount, to.decimals),
    toCurrency: '',
    toCurrencyValue: 0,
    feeLabel: quoteFeeLabel(display, quote),
    rateLabel: rate.toSignificantDigits(10).toFixed(),
    rateToTicker: to.external ? 'BTC' : display.rateToTicker,
  }
}

export function quoteFeeLabel(display: SwapQuote, quote: Quote): string {
  const feeAsset = quote.fee.asset === quote.give.asset ? display.fromAsset : display.toAsset
  return feeAsset ? `${formatQuoteAmount(quote.fee.amount, feeAsset.decimals)} ${feeAsset.ticker}` : display.feeLabel
}

export function buildQuoteFromPlan(
  plan: OfferPlan | null,
  assetAmount: string,
  entryMode: AmountMode,
  fromAsset: SwapAsset,
  toAsset: SwapAsset | undefined,
  unitOfAccountUsd: number,
  currency: Currencies,
  bitcoinUnit: Unit,
): SwapQuote {
  const parsed = Number(assetAmount) || 0
  const fromUsd = estimateSwapUsd(fromAsset)
  const toUsd = toAsset ? estimateSwapUsd(toAsset) : 0
  const fromScale = protocolToDisplayScale(fromAsset)
  const toScale = toAsset ? protocolToDisplayScale(toAsset) : 1
  // fromUsd/toUsd price per whole protocol unit (whole BTC, not sats), same
  // as the solver's plan.*.display — do the USD math and the rate in that
  // scale, and only convert to sats for the on-screen amount labels below.
  const estimatedFromUnitsProtocol = parsed / fromScale
  const fromUnitsProtocol = plan ? Number(plan.deposit.display) : estimatedFromUnitsProtocol
  const receivedProtocol = plan && toAsset ? Number(plan.receive.display) : 0
  const fromUnits = fromUnitsProtocol * fromScale
  const received = receivedProtocol * toScale
  const fromCurrencyAvailable = hasCurrencyConversion(fromAsset, unitOfAccountUsd)
  const toCurrencyAvailable = Boolean(toAsset && hasCurrencyConversion(toAsset, unitOfAccountUsd))
  const receivedCurrencyAmount = toCurrencyAvailable ? (receivedProtocol * toUsd) / unitOfAccountUsd : 0
  const feeFraction = (plan?.market.fee_bps ?? 0) / 10_000
  // received amounts are net of the fee; grossUp recovers the pre-fee total
  const grossUp = feeFraction < 1 ? 1 / (1 - feeFraction) : 0
  // once a live quote exists, price the give side off that SAME quote (via
  // the solver's own exchange rate) instead of this asset's own independent
  // price estimate — fromUsd/toUsd are fetched from two unrelated feeds, and
  // when they disagree even slightly the two sides of one trade can show
  // wildly different dollar values. Fall back to the independent per-asset
  // estimate before a quote exists, OR when the receive asset has no price
  // feed (receivedCurrencyAmount 0) — otherwise a priced give side would read
  // $0 just because the receive side can't be valued.
  const giveEstimate = fromCurrencyAvailable ? (fromUnitsProtocol * fromUsd) / unitOfAccountUsd : 0
  const selectedCurrencyAmount =
    plan && toAsset && grossUp > 0 && receivedCurrencyAmount > 0 ? receivedCurrencyAmount * grossUp : giveEstimate
  // the review drawer's Fees row itemizes the fee, so the Rate row quotes the
  // market feed's pre-fee price — a net-derived rate would count the fee
  // twice and read consistently fee_bps below the market
  const rate = plan ? preFeeDisplayRate(plan) : 0
  // the market fee is deducted from the payout, so show it in the receive
  // asset (like the Swap/Receive rows), not the wallet's fiat display currency:
  // the fee is the gross-minus-net gap
  const feeReceived = received * feeFraction * grossUp
  const formatOptions = { bitcoinUnit }

  return {
    fromAsset,
    toAsset,
    fromAmount: formatAssetQuantity(fromUnits, fromAsset.decimals),
    fromCurrency: fromCurrencyAvailable ? prettyFiatAmount(selectedCurrencyAmount, currency, formatOptions) : '',
    // from the atomic amount: Number() drops the last digits of an 18-decimal token
    toAmount: toAsset
      ? formatAssetQuantity(plan ? formatQuoteAmount(plan.receive.atomic, toAsset.decimals) : 0, toAsset.decimals)
      : '0',
    toCurrency: toCurrencyAvailable ? prettyFiatAmount(receivedCurrencyAmount, currency, formatOptions) : '',
    feeLabel: toAsset ? `${formatAssetQuantity(feeReceived, toAsset.decimals)} ${toAsset.ticker}` : '',
    // the rate is always quoted per whole BTC even though amounts display in
    // sats — "1 sats = 0.0000006 USD" is technically correct but unreadable
    rateFromTicker: swapRouteTicker(fromAsset.assetId, fromAsset.ticker) ?? '',
    rateToTicker: toAsset ? (swapRouteTicker(toAsset.assetId, toAsset.ticker) ?? '') : '',
    rateLabel: prettyNumber(rate, swapAmountDecimals(rate)),
    fromCurrencyValue: fromCurrencyAvailable ? selectedCurrencyAmount : 0,
    toCurrencyValue: receivedCurrencyAmount,
    // what the persisted receipt echoes as the trade's volume: in fiat entry
    // the user committed a fiat figure converted at the wallet's own rate, so
    // echo it back (a "$5" swap reads $5.00 in activity, not a solver-rate
    // $4.99); in unit entry the solver-priced give label is what they saw
    // next to their amount and confirmed
    giveCurrencyValue: fromCurrencyAvailable ? (entryMode === 'fiat' ? giveEstimate : selectedCurrencyAmount) : 0,
  }
}

/** BTC's USD price and the solver's plan.*.display are both in whole-BTC
 * scale, but the swap screen enters/displays BTC in whatever unit the wallet
 * picks — sats/₿ (0 entry decimals) needs scaling up from whole BTC, while
 * BTC entry (8 decimals) is already that same scale (a no-op, like every
 * other asset). */
export function protocolToDisplayScale(asset: SwapAsset): number {
  return asset.assetId === BTC_ASSET_ID && asset.decimals === 0 ? 1e8 : 1
}

/** Currency amount converted into the asset's entry/display scale (sats for
 * BTC, the asset's own decimals otherwise). Returns undefined with no price feed. */
export function assetUnitsFromCurrencyAmount(
  amount: string,
  fromAsset: SwapAsset,
  unitOfAccountUsd: number,
): number | undefined {
  const assetUsd = estimateSwapUsd(fromAsset)
  if (!assetUsd || !unitOfAccountUsd) return undefined
  return (((Number(amount) || 0) * unitOfAccountUsd) / assetUsd) * protocolToDisplayScale(fromAsset)
}

export function amountInAssetUnits(
  amount: string,
  mode: AmountMode,
  fromAsset: SwapAsset,
  unitOfAccountUsd: number,
): string {
  if (mode === 'asset') return amount
  const units = assetUnitsFromCurrencyAmount(amount, fromAsset, unitOfAccountUsd)
  if (units === undefined) return ''
  // this string is parsed by Number()/BigInt downstream (the quote debounce
  // gate, amountForQuote, the solver's giveAmount) — no thousands separators
  return prettyNumber(fromAsset.decimals === 0 ? Math.floor(units) : units, fromAsset.decimals, false)
}

export function amountForQuote(amount: string, fromAsset: SwapAsset): string {
  // BTC entered in whole-BTC (8 decimals) is already the solver's expected
  // format — only a sats/₿ (0-decimal) entry needs converting to atomic
  if (fromAsset.assetId !== BTC_ASSET_ID || fromAsset.decimals > 0) return amount
  return fromAtomic(BigInt(amount.split('.')[0].replace(/\D/g, '') || '0'), 8)
}

export function swapValidationMessage({
  amount,
  exceedsBalance,
  lacksChangeCarrier,
  fromAsset,
  pairAvailable,
  plan,
  planError,
  solvable,
  status,
}: {
  amount: string
  exceedsBalance: boolean
  lacksChangeCarrier: boolean
  fromAsset: SwapAsset
  pairAvailable: boolean | undefined
  plan: OfferPlan | null
  planError: ReturnType<typeof validatePlan>
  solvable: boolean | undefined
  status: string
}): string {
  if (!Number(amount)) return ''
  if (exceedsBalance) return 'Insufficient balance'
  if (lacksChangeCarrier) {
    return "You don't have enough bitcoin to do a partial swap. Please swap all or acquire some bitcoin."
  }
  if (pairAvailable === undefined) return ''
  if (!pairAvailable || solvable === false) return 'Swap unavailable for this pair'
  if (status === 'error') return 'Quote unavailable'
  if (!plan) return ''
  switch (planError) {
    case 'insufficient-balance':
      return 'Insufficient balance'
    case 'side-disabled':
      return 'Swap unavailable for this pair'
    case 'below-min':
      return formatLimitMessage('Minimum', plan.limits.min, plan, fromAsset)
    case 'above-max':
      return formatLimitMessage('Maximum', plan.limits.max, plan, fromAsset)
    case 'below-dust':
      return 'Amount too small'
    default:
      return ''
  }
}

export function isBalanceLimitValidation(message: string): boolean {
  return message === 'Insufficient balance' || message.startsWith('Minimum ') || message.startsWith('Maximum ')
}

/** swapValidationMessage() doubles as both an internal state marker and the
 * user-facing error text. Keep the markers as-is for state logic and localize
 * only the strings actually rendered (inline error / validation toast). */
export function swapValidationText(message: string, t: (key: string) => string): string {
  if (message === 'Insufficient balance') return t('swap.insufficientBalance')
  if (message === 'Swap unavailable for this pair') return t('swap.pairUnavailable')
  if (message === 'Quote unavailable') return t('swap.quoteUnavailable')
  if (message === 'Amount too small') return t('swap.amountTooSmall')
  if (message === "You don't have enough bitcoin to do a partial swap. Please swap all or acquire some bitcoin.")
    return t('swap.partialSwapNeedsBtc')
  const minMatch = message.match(/^Minimum (.*)$/)
  if (minMatch) return `${t('swap.minimum')} ${minMatch[1]}`
  const maxMatch = message.match(/^Maximum (.*)$/)
  if (maxMatch) return `${t('swap.maximum')} ${maxMatch[1]}`
  return message
}

/** plan.limits bound the RECEIVE side (see validatePlan), but the user is
 * typing the GIVE (from) side — quoting a receive-side minimum/maximum while
 * they're staring at the from-asset field reads as a typo ("Minimum 1 USDT"
 * while typing a BTC amount). Convert through the plan's own price into the
 * equivalent give-side amount instead. */
export function formatLimitMessage(
  label: string,
  limit: OfferPlan['limits']['min'],
  plan: OfferPlan,
  fromAsset: SwapAsset,
): string {
  if (!limit) return ''
  const rate = preFeeDisplayRate(plan)
  if (!rate) return ''
  const limitReceiveProtocol = Number(limit.display)
  // the limits bound the NET receive side (post-fee), but the rate is the
  // pre-fee price — gross the bound up by the market fee or the suggested
  // give amount pays out just under the minimum
  const feeFraction = plan.market.fee_bps / 10_000
  const grossUp = feeFraction < 1 ? 1 / (1 - feeFraction) : 1
  // the rate is oriented give→receive, so dividing the receive-side limit by
  // it lands back on the give side in both market orientations
  const giveProtocol = (limitReceiveProtocol / rate) * grossUp
  // the market card also bounds the give side directly (atomic units of the
  // deposit asset); the user must satisfy whichever constraint is tighter —
  // e.g. a 1,000-sat card floor outranks a smaller converted receive minimum
  const isMin = label === 'Minimum'
  const giveCardAtomic = Number(
    isMin
      ? plan.give === 'base'
        ? plan.market.min_base_amount
        : plan.market.min_quote_amount
      : plan.give === 'base'
        ? plan.market.max_base_amount
        : plan.market.max_quote_amount,
  )
  const giveCardProtocol = giveCardAtomic / Math.pow(10, plan.deposit.asset.decimals)
  const combinedProtocol = isMin
    ? Math.max(giveProtocol, giveCardProtocol)
    : Math.min(giveProtocol, giveCardProtocol || Infinity)
  const raw = combinedProtocol * protocolToDisplayScale(fromAsset)
  // round the bound so the displayed amount actually satisfies it: a minimum
  // rounds up, a maximum rounds down — round-to-nearest could display a
  // minimum one atomic unit short of clearing the check, so entering exactly
  // the suggested amount still failed (the epsilon absorbs float noise). The
  // bound can never be finer than the asset's own precision: a 0-decimal
  // sats/₿ unit ceils to whole units, never "296.3665 sats"
  const decimals = Math.min(swapAmountDecimals(raw), fromAsset.decimals)
  const scale = Math.pow(10, decimals)
  const value = isMin ? Math.ceil(raw * scale - 1e-9) / scale : Math.floor(raw * scale + 1e-9) / scale
  return `${label} ${prettyNumber(value, decimals)} ${fromAsset.ticker}`.trim()
}

export function buildQuoteSnapshot(plan: OfferPlan, quote: SwapQuote, currency: Currencies): AssetSwapQuoteSnapshot {
  // ticker and decimals must come from the same source (quote.*Asset) —
  // plan.*.asset.decimals is the solver's real protocol decimals (8 for
  // BTC), which mismatches the 'sats' ticker the receipt actually stores
  return {
    fromTicker: quote.fromAsset.ticker,
    fromDecimals: quote.fromAsset.decimals,
    toTicker: quote.toAsset?.ticker ?? plan.receive.asset.ticker,
    toDecimals: quote.toAsset?.decimals ?? plan.receive.asset.decimals,
    feeBps: plan.market.fee_bps,
    // TODO: when currency is BTC this snapshot is write-only — every branch of
    // swapUnitOfAccountAmount ignores a BTC-denominated fiatAmount (it values
    // the BTC leg's sats directly, since the snapshot's sats-vs-BTC meaning
    // depends on the bitcoin-unit setting at swap time). Skip persisting it
    // next time the store shape changes.
    // unpriceable trade: omit rather than persist a fabricated zero
    ...(quote.giveCurrencyValue > 0 || quote.fromCurrencyValue > 0
      ? {
          fiatCurrency: currency,
          fromFiatAmount: quote.giveCurrencyValue > 0 ? quote.giveCurrencyValue : quote.fromCurrencyValue,
        }
      : {}),
  }
}

export function formatCurrencyInputAmount(amount: string, currency: Currencies, bitcoinUnit: Unit): string {
  const normalized = amount || '0'
  const fractionDigits = normalized.includes('.') ? (normalized.split('.')[1]?.length ?? 0) : 0
  const parts = formatFiatAmountParts(Number(normalized) || 0, currency, {
    bitcoinUnit,
    maximumFractionDigits: fractionDigits,
    minimumFractionDigits: fractionDigits,
  })
  const formattedAmount = normalized.endsWith('.') ? `${parts.amount}.` : parts.amount
  return parts.unit ? `${formattedAmount} ${parts.unit}` : formattedAmount
}

export function swapAmountDecimals(value: number): number {
  if (value >= 1000) return 2
  if (value >= 1) return 4
  return 8
}

/** An asset amount at its full protocol precision, zero-padded — no compact
 * "100K", no trimmed trailing zeros: BRL/BTC always show their 8 decimals, a
 * 2-decimal currency shows 2, and the 0-decimal sats/₿ units stay whole
 * (never a fractional sat). */
export function formatAssetQuantity(value: number | string | Decimal, decimals: number): string {
  return prettyNumber(value, decimals, true, decimals)
}

export function estimateSwapUsd(asset: SwapAsset): number {
  return Number.isFinite(asset.usdPrice) ? (asset.usdPrice ?? 0) : 0
}

export function hasCurrencyConversion(asset: SwapAsset, unitOfAccountUsd: number): boolean {
  return Boolean(estimateSwapUsd(asset) && unitOfAccountUsd)
}

export function hasDistinctCurrencyConversion(
  asset: SwapAsset,
  currency: Currencies,
  unitOfAccountUsd: number,
): boolean {
  return asset.currency !== currency && hasCurrencyConversion(asset, unitOfAccountUsd)
}

export function estimateRowUsdPrice(
  row: PortfolioRow,
  fiat: Currencies,
  fromFiatAmount: (amount: number, currency: Currencies) => number,
  toFiat: (satoshis?: number) => number,
  toFiatAmount: (satoshis: number, currency: Currencies) => number,
): number {
  const ticker = row.ticker.trim().toUpperCase()
  const convertFiat = (amount: number, from: Currencies, to: Currencies) =>
    toFiatAmount(fromFiatAmount(amount, from), to)
  if (row.assetId === 'btc' || ticker === 'BTC') return convertFiat(toFiat(100_000_000), fiat, Currencies.USD)
  // verified fiat accounts price from their designation, not their ticker —
  // and the row's full-precision fiatAmount never has to divide a truncated balance
  if (row.fiatCurrency) return convertFiat(1, row.fiatCurrency, Currencies.USD)
  if (ticker === 'USDT' || ticker === 'USDC' || ticker === 'AUSD') return convertFiat(1, Currencies.USD, Currencies.USD)

  const rawBalance = typeof row.balance === 'bigint' ? Number(row.balance) : row.balance
  const unitBalance = rawBalance / 10 ** row.decimals
  if (!unitBalance || !row.hasFiatPrice) return 0

  return convertFiat(row.fiatAmount / unitBalance, fiat, Currencies.USD)
}

export function filterAssets(assets: SwapAsset[], query: string): SwapAsset[] {
  const normalized = query.trim().toLowerCase()
  if (!normalized) return assets
  return assets.filter((asset) => {
    // the BTC row's ticker is the display unit ('sats'/'₿'), not 'BTC' —
    // let searching "btc" still find it
    const searchableTicker = asset.assetId === BTC_ASSET_ID ? 'btc' : asset.ticker.toLowerCase()
    return asset.name.toLowerCase().includes(normalized) || searchableTicker.includes(normalized)
  })
}

export function resolveInitialFromAssetId(assets: SwapAsset[], requestedAssetId?: string): string | undefined {
  if (requestedAssetId) return assets.find((asset) => asset.assetId === requestedAssetId)?.assetId
  return firstPositiveBalanceAsset(assets)?.assetId ?? assets[0]?.assetId
}

/** The asset's atomic balance as a bigint, whichever way SwapAsset.balance holds it. */
export function assetBalanceAtomic(asset: SwapAsset): bigint {
  return typeof asset.balance === 'bigint' ? asset.balance : BigInt(asset.balance)
}

export function firstPositiveBalanceAsset(assets: SwapAsset[]): SwapAsset | undefined {
  return assets.find((asset) => assetBalanceAtomic(asset) > BigInt(0))
}

export function formatAssetBalance(asset: SwapAsset): string {
  return `${formatAssetQuantity(atomicToUnits(assetBalanceAtomic(asset), asset.decimals), asset.decimals)} ${asset.ticker}`
}
