import Decimal from 'decimal.js'
import { AnimatePresence, m } from 'framer-motion'
import { fromAtomic, isNetwork, isRfqMarket, type OfferPlan } from '@arkade-os/solver-discovery'
import type { OpenRfqOffer, Quote } from '@arkade-os/swap'
import { useSolverQuote } from '../../../hooks/useSolverQuote'
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import Button from '../../../components/Button'
import Content from '../../../components/Content'
import Header from '../../../components/Header'
import Padded from '../../../components/Padded'
import { toast } from '../../../components/Toast'
import { EASE_IN_OUT_QUINT_TUPLE } from '../../../lib/animations'
import { atomicToUnits, unitsToAtomic } from '../../../lib/assets'
import { extractError } from '../../../lib/error'
import { normalizeBitcoinUnit, prettyFiatAmount, prettyNumber } from '../../../lib/format'
import { hapticLight, hapticSubtle, hapticTap } from '../../../lib/haptics'
import { BTC_ASSET_ID, findMarket, l1ScriptForAddress, validatePlan } from '@arkade-os/swap/protocol'
import { marketLegId } from '../../../lib/swapMarkets'
import { Currencies, Unit } from '../../../lib/types'
import { OperatorContext } from '../../../providers/operator'
import { SwapsContext } from '../../../providers/swaps'
import { ConfigContext } from '../../../providers/config'
import { FiatContext } from '../../../providers/fiat'
import { FlowContext } from '../../../providers/flow'
import { NavigationContext, Pages } from '../../../providers/navigation'
import { WalletContext } from '../../../providers/wallet'
import { usePortfolioFiat } from '../../../hooks/usePortfolioFiat'
import { useReducedMotion } from '../../../hooks/useReducedMotion'
import { verifiedDesignatedCurrency } from '../../../lib/accountAssets'
import { useTranslation } from '../../../providers/language'
import { readSolverCards, saveSolverCards } from '../../../lib/solverCards'
import { l1NetworkOf } from '../../../lib/onchainPayout'
import { isSolverEnabled } from '../../../lib/solverRouting'
import QuoteChoices from './QuoteChoices'
import {
  AssetPickerDrawer,
  Keypad,
  ReviewDrawer,
  SwapAssetList,
  SwapComposer,
  SwapSuccessOverlay,
  SwapUnavailableState,
} from './SwapComponents'
import {
  amountForQuote,
  amountInAssetUnits,
  assetBalanceAtomic,
  buildQuoteFromPlan,
  buildQuoteSnapshot,
  emptySwapAsset,
  estimateRowUsdPrice,
  firstPositiveBalanceAsset,
  hasDistinctCurrencyConversion,
  isBalanceLimitValidation,
  quoteFeeLabel,
  resolveInitialFromAssetId,
  selectedQuoteDisplay,
  swapValidationMessage,
  swapValidationText,
  validAssetDecimals,
  type AmountMode,
  type AssetTarget,
  type DrawerState,
  type SwapAsset,
  type SwapQuote,
  type SwapStep,
  type SwapValidationState,
} from './swapHelpers'

export default function WalletSwap() {
  const { operatorInfo } = useContext(OperatorContext)
  const {
    quoteExchange,
    acceptSwapQuote,
    markets,
    allMarkets = [],
    discoveryReady,
    swapAvailable,
  } = useContext(SwapsContext)
  const { config } = useContext(ConfigContext)
  const { fiatDecimals, fromFiatAmount, toFiat, toFiatAmount } = useContext(FiatContext)
  const { swapFromAssetId, setSwapFromAssetId } = useContext(FlowContext)
  const { goBack, navigate } = useContext(NavigationContext)
  const { assetMetadataCache, availableAssetBalances, availableBalance, isVerifiedAsset } = useContext(WalletContext)
  const { rows } = usePortfolioFiat()
  const prefersReduced = useReducedMotion()
  const { t } = useTranslation()
  const solverNetwork = isNetwork(operatorInfo.network) ? operatorInfo.network : undefined

  const btcUnit = normalizeBitcoinUnit(config.unit)
  const swapAssets = useMemo<SwapAsset[]>(() => {
    // Discovery is the allow-list. A balance or a cached name is not a market.
    // Bitcoin stays: it is the native asset, not a self-reported token.
    const uniqueAssets = new Map<string, { id: string; name: string; ticker: string; decimals: number }>()
    for (const market of markets) {
      // Lightning and onchain are send/receive corridors, not composable swaps.
      if (isRfqMarket(market)) continue
      for (const leg of [market.base_asset, market.quote_asset]) {
        const id = marketLegId(leg)
        if (id !== BTC_ASSET_ID && !uniqueAssets.has(id)) uniqueAssets.set(id, { ...leg, id })
      }
    }
    uniqueAssets.set(BTC_ASSET_ID, {
      id: BTC_ASSET_ID,
      name: 'Bitcoin',
      ticker: 'BTC',
      decimals: 8,
    })

    return [...uniqueAssets.values()].map((asset) => {
      if (asset.id === BTC_ASSET_ID) {
        const bitcoinRow = rows.find((row) => row.assetId === 'btc')
        return {
          assetId: BTC_ASSET_ID,
          name: 'Bitcoin',
          // BTC enters/displays in whatever unit the wallet's bitcoin-unit
          // setting picks (sats/BTC/₿), same as the rest of the wallet
          ticker: btcUnit === Unit.BTC ? 'BTC' : btcUnit,
          currency: Currencies.BTC,
          decimals: btcUnit === Unit.BTC ? 8 : 0,
          // the SDK's `available` already holds back the asset dust carrier
          balance: BigInt(availableBalance),
          fiatText: bitcoinRow?.hasFiatPrice
            ? prettyFiatAmount(bitcoinRow.fiatAmount, config.currency, { bitcoinUnit: config.unit })
            : undefined,
          usdPrice: bitcoinRow
            ? estimateRowUsdPrice(bitcoinRow, config.currency, fromFiatAmount, toFiat, toFiatAmount)
            : 0,
        }
      }

      const row = rows.find((candidate) => (candidate.sourceAsset?.assetId ?? candidate.assetId) === asset.id)
      const rowDecimals = row?.sourceAsset?.decimals ?? row?.decimals
      const cached = assetMetadataCache.get(asset.id)?.metadata
      const cachedDecimals = cached?.decimals
      const cachedName = typeof cached?.name === 'string' && cached.name.trim() ? cached.name.trim() : undefined
      const cachedTicker = typeof cached?.ticker === 'string' && cached.ticker.trim() ? cached.ticker.trim() : undefined
      // spendable, not owned: the composer offers this as a max
      const spendable = availableAssetBalances.find((balance) => balance.assetId === asset.id)
      const designatedCurrency = verifiedDesignatedCurrency(operatorInfo.network, asset.id, isVerifiedAsset)
      return {
        assetId: asset.id,
        name: row?.name ?? designatedCurrency ?? cachedName ?? asset.name,
        ticker: row?.ticker ?? designatedCurrency ?? cachedTicker ?? asset.ticker,
        currency: designatedCurrency,
        decimals: validAssetDecimals(rowDecimals)
          ? rowDecimals
          : validAssetDecimals(cachedDecimals)
            ? cachedDecimals
            : asset.decimals,
        balance: BigInt(spendable?.amount ?? 0),
        fiatText: row?.hasFiatPrice
          ? prettyFiatAmount(row.fiatAmount, config.currency, { bitcoinUnit: config.unit })
          : undefined,
        icon: assetMetadataCache.get(asset.id)?.metadata?.icon,
        usdPrice: row ? estimateRowUsdPrice(row, config.currency, fromFiatAmount, toFiat, toFiatAmount) : 0,
      }
    })
  }, [
    assetMetadataCache,
    operatorInfo.dust,
    operatorInfo.network,
    availableAssetBalances,
    availableBalance,
    btcUnit,
    config.currency,
    config.unit,
    fromFiatAmount,
    isVerifiedAsset,
    markets,
    rows,
    toFiat,
    toFiatAmount,
  ])
  const initialFromAssetId = resolveInitialFromAssetId(swapAssets, swapFromAssetId)
  const openedWithPreselectedAsset = useRef(Boolean(swapFromAssetId))
  const [step, setStep] = useState<SwapStep>(swapFromAssetId && initialFromAssetId ? 'compose' : 'select-from')
  const [amount, setAmount] = useState('0')
  const [selectedAmountMode, setSelectedAmountMode] = useState<AmountMode>('fiat')
  // Any path that changes the effective give amount must clear this pair.
  const [preservedAmountPair, setPreservedAmountPair] = useState<{
    assetId: string
    assetAmount: string
    currencyAmount: string
    entryMode: AmountMode
  }>()
  const [fromAssetId, setFromAssetId] = useState(initialFromAssetId ?? swapAssets[0]?.assetId ?? 'btc')
  const [toAssetId, setToAssetId] = useState<string | undefined>()
  const [destination, setDestination] = useState('')
  const [drawer, setDrawer] = useState<DrawerState>(null)
  const [swapTurn, setSwapTurn] = useState(0)
  const [confirming, setConfirming] = useState(false)
  const [confirmError, setConfirmError] = useState('')
  const [successQuote, setSuccessQuote] = useState<SwapQuote>()
  const [selectedOffer, setSelectedOffer] = useState<{
    quote: Quote
    offer: OpenRfqOffer
    inputKey: string
    destination?: string
    lost?: boolean
  }>()
  // Smart routing's firm quote per input, apart from a chosen offer so a late one never replaces it.
  const [firmQuotes, setFirmQuotes] = useState<Record<string, { quote: Quote; plan: OfferPlan } | { error: string }>>(
    {},
  )
  const [rememberSolver, setRememberSolver] = useState(false)
  // Inputs with a firm quote in flight; the solver refuses the same terms again while one lives.
  const [firmQuoting, setFirmQuoting] = useState<ReadonlySet<string>>(() => new Set())
  const [quoteClock, setQuoteClock] = useState(() => Math.floor(Date.now() / 1000))
  const submitting = useRef(false)

  const fromAsset =
    swapAssets.find((asset) => asset.assetId === fromAssetId) ??
    firstPositiveBalanceAsset(swapAssets) ??
    swapAssets[0] ??
    emptySwapAsset
  // shortcut: a quote already in review keeps its asset if discovery drops the market. Not offered in the pickers.
  const retainedSelection = (id: string): SwapAsset | undefined => {
    if (id === fromAsset.assetId) return
    const row = rows.find((candidate) => (candidate.sourceAsset?.assetId ?? candidate.assetId) === id)
    const meta = assetMetadataCache.get(id)?.metadata
    const decimals = row?.sourceAsset?.decimals ?? row?.decimals ?? meta?.decimals
    if (!validAssetDecimals(decimals)) return
    const name = row?.name ?? (typeof meta?.name === 'string' ? meta.name.trim() : '')
    const ticker = row?.ticker ?? (typeof meta?.ticker === 'string' ? meta.ticker.trim() : '')
    if (!name || !ticker) return
    const spendable = availableAssetBalances.find((balance) => balance.assetId === id)
    return { assetId: id, name, ticker, decimals, balance: BigInt(spendable?.amount ?? 0) }
  }
  const toAsset = toAssetId
    ? (swapAssets.find((asset) => asset.assetId === toAssetId && asset.assetId !== fromAsset.assetId) ??
      retainedSelection(toAssetId))
    : undefined
  const canSwapSides = Boolean(
    toAsset && !toAsset.external && swapAssets.some((asset) => asset.assetId === toAsset.assetId),
  )
  const destinationValid = useMemo(() => {
    if (!toAsset?.external) return true
    try {
      l1ScriptForAddress(destination.trim(), l1NetworkOf(operatorInfo.network))
      return true
    } catch {
      return false
    }
  }, [operatorInfo.network, destination, toAsset?.external])
  const unitOfAccountUsd = toFiatAmount(fromFiatAmount(1, config.currency), Currencies.USD)
  const currencyConversionUseful = hasDistinctCurrencyConversion(fromAsset, config.currency, unitOfAccountUsd)
  const amountMode = currencyConversionUseful ? selectedAmountMode : 'asset'

  useEffect(() => {
    if (currencyConversionUseful || selectedAmountMode !== 'fiat') return
    setPreservedAmountPair(undefined)
    setAmount('0')
    setSelectedAmountMode('asset')
  }, [currencyConversionUseful, selectedAmountMode])

  const pair = toAsset ? findMarket(markets, fromAsset.assetId, toAsset.assetId) : undefined
  const previewTargetId = toAsset?.external ? undefined : toAsset?.assetId
  const quoteMarkets = useMemo(() => {
    if (!previewTargetId) return []
    const precisionFor = (assetId: string) => {
      if (assetId === BTC_ASSET_ID) return 8
      const row = rows.find((candidate) => (candidate.sourceAsset?.assetId ?? candidate.assetId) === assetId)
      const decimals =
        row?.sourceAsset?.decimals ?? row?.decimals ?? assetMetadataCache.get(assetId)?.metadata?.decimals
      return validAssetDecimals(decimals) ? decimals : undefined
    }
    const giveDecimals = precisionFor(fromAsset.assetId)
    const takeDecimals = precisionFor(previewTargetId)
    return markets.filter((market) => {
      const candidate = findMarket([market], fromAsset.assetId, previewTargetId)
      if (!candidate?.market) return false
      const giveAsset = candidate.give === 'base' ? market.base_asset : market.quote_asset
      const takeAsset = candidate.give === 'base' ? market.quote_asset : market.base_asset
      return (
        (giveDecimals === undefined || giveAsset.decimals === giveDecimals) &&
        (takeDecimals === undefined || takeAsset.decimals === takeDecimals)
      )
    })
  }, [assetMetadataCache, fromAsset.assetId, markets, rows, previewTargetId])
  const { plan, setGiveAmount, solvable, status } = useSolverQuote(
    quoteMarkets,
    fromAsset.assetId,
    previewTargetId,
    operatorInfo.network,
    operatorInfo.dust,
  )
  const preservedAmounts = preservedAmountPair?.assetId === fromAsset.assetId ? preservedAmountPair : undefined
  const assetAmount =
    preservedAmounts?.assetAmount ?? amountInAssetUnits(amount, amountMode, fromAsset, unitOfAccountUsd)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setGiveAmount(Number(assetAmount) > 0 ? amountForQuote(assetAmount, fromAsset) : '')
    }, 600)
    return () => window.clearTimeout(timer)
  }, [assetAmount, fromAsset, setGiveAmount])

  const amountAtomic = unitsToAtomic(assetAmount, fromAsset.decimals)
  const planMatchesAssetAmount = Boolean(
    plan &&
      toAsset &&
      plan.deposit.atomic === amountAtomic &&
      plan.receive.asset.decimals === (toAsset.assetId === BTC_ASSET_ID || toAsset.external ? 8 : toAsset.decimals) &&
      new Decimal(plan.deposit.display).eq(amountForQuote(assetAmount, fromAsset) || '0'),
  )
  const currentPlan = status === 'success' && planMatchesAssetAmount ? plan : null
  const quoteStale = Boolean(toAsset && Number(assetAmount) > 0 && !currentPlan)
  const planError = currentPlan
    ? validatePlan(currentPlan, assetBalanceAtomic(fromAsset), operatorInfo.dust)
    : undefined
  const inputKey = `${operatorInfo.network}:${fromAsset.assetId}:${fromAsset.decimals}:${toAsset?.assetId}:${toAsset?.decimals}:${amountAtomic}:${destination}`
  const chosen = selectedOffer?.inputKey === inputKey ? selectedOffer : undefined
  const firmHere = firmQuotes[inputKey]
  const selected: { quote: Quote; offer?: OpenRfqOffer; plan?: OfferPlan; destination?: string } | undefined =
    chosen ?? (firmHere && 'quote' in firmHere ? firmHere : undefined)
  const quoteNow = Math.max(quoteClock, Math.floor(Date.now() / 1000))
  const selectedExpired = Boolean(selected && selected.quote.expiresAt <= quoteNow)
  const awaitingFirm = firmQuoting.has(inputKey) && !chosen
  const firmError = !chosen && !awaitingFirm && firmHere && 'error' in firmHere ? firmHere.error : ''

  useEffect(() => {
    setSelectedOffer(undefined)
    setRememberSolver(false)
    setConfirmError('')
    setDrawer((current) => (current === 'to' ? current : null))
  }, [inputKey])

  useEffect(() => {
    if (!selected) return
    setQuoteClock(Math.floor(Date.now() / 1000))
    const timer = window.setInterval(() => setQuoteClock(Math.floor(Date.now() / 1000)), 1000)
    return () => window.clearInterval(timer)
  }, [selected])
  const exceedsBalance = amountAtomic > assetBalanceAtomic(fromAsset)
  // a partial asset deposit leaves asset change, and that change needs a second
  // dust carrier; without one the SDK fails with a bare "Insufficient funds"
  const lacksChangeCarrier =
    fromAsset.assetId !== BTC_ASSET_ID &&
    amountAtomic < assetBalanceAtomic(fromAsset) &&
    availableBalance < 2 * Number(operatorInfo.dust)
  // Not keyed by input: another tab can spend these funds while a cached quote is in review.
  const fundsShort = exceedsBalance || lacksChangeCarrier
  const validationMessage = swapValidationMessage({
    amount,
    exceedsBalance,
    lacksChangeCarrier,
    fromAsset,
    pairAvailable: toAsset && pair?.market ? true : undefined,
    plan: currentPlan,
    planError,
    solvable: currentPlan || toAsset?.external || !pair?.market ? undefined : solvable,
    status: toAsset?.external || !pair?.market ? 'idle' : status,
  })
  const quote = useMemo(
    () =>
      buildQuoteFromPlan(
        currentPlan,
        assetAmount,
        preservedAmounts?.entryMode ?? amountMode,
        fromAsset,
        toAsset,
        unitOfAccountUsd,
        config.currency,
        config.unit,
      ),
    [
      amountMode,
      assetAmount,
      config.currency,
      config.unit,
      currentPlan,
      fromAsset,
      preservedAmounts?.entryMode,
      toAsset,
      unitOfAccountUsd,
    ],
  )
  const currentCurrencyValue = quote.fromCurrencyValue > 0 ? quote.fromCurrencyValue : undefined
  const alternateCurrencyAmount =
    Number(assetAmount) === 0
      ? '0'
      : currentCurrencyValue !== undefined
        ? prettyNumber(currentCurrencyValue, fiatDecimals(), false, fiatDecimals())
        : undefined
  const hasPositiveAmount = Number(amount) > 0
  const validationState: SwapValidationState =
    validationMessage && validationMessage !== 'Insufficient balance'
      ? 'quote-unavailable'
      : validationMessage === 'Insufficient balance'
        ? 'insufficient-balance'
        : 'idle'
  const balanceValidation = isBalanceLimitValidation(validationMessage) ? validationMessage : ''

  const quoteLoading = Boolean(
    !toAsset?.external && pair?.market && (status === 'loading' || (quoteStale && hasPositiveAmount)),
  )
  const canContinue = Boolean(toAsset && currentPlan && !planError && !validationMessage)
  const canViewQuotes = Boolean(
    toAsset && amountAtomic > 0n && !exceedsBalance && !lacksChangeCarrier && destinationValid,
  )
  const reviewNeedsQuotes =
    !awaitingFirm &&
    Boolean(chosen?.lost || (selectedExpired && selected?.offer) || ((!selected || selectedExpired) && !canContinue))
  const hasSavedSolver = Boolean(
    toAsset &&
      (toAsset.external ? allMarkets : quoteMarkets).some((market) => {
        if (
          toAsset.external &&
          (typeof market.discovery_pubkey !== 'string' || !(market.transports?.nostr?.relays?.length ?? 0))
        )
          return false
        const route = findMarket([market], fromAsset.assetId, toAsset.assetId)
        return route?.market && isSolverEnabled(market, route.give, operatorInfo.network)
      }),
  )
  const searchOpenByDefault = Boolean(
    discoveryReady && canViewQuotes && (!hasSavedSolver || (currentPlan && solvable === false)),
  )
  // The market's pre-fee rate beside the firm fee (spread plus any unreturned carrier) and amount.
  const firmDisplay = (estimate: OfferPlan, firm: Quote): SwapQuote => {
    const display = buildQuoteFromPlan(
      {
        ...estimate,
        receive: {
          ...estimate.receive,
          atomic: firm.take.amount,
          display: fromAtomic(firm.take.amount, estimate.receive.asset.decimals),
        },
      },
      assetAmount,
      preservedAmounts?.entryMode ?? amountMode,
      fromAsset,
      toAsset,
      unitOfAccountUsd,
      config.currency,
      config.unit,
    )
    return { ...display, feeLabel: quoteFeeLabel(display, firm) }
  }
  const reviewQuote = !selected
    ? quote
    : selected.plan
      ? firmDisplay(selected.plan, selected.quote)
      : selectedQuoteDisplay(quote, selected.quote)

  const stageTransition = prefersReduced ? { duration: 0 } : { duration: 0.28, ease: EASE_IN_OUT_QUINT_TUPLE }

  const isVerifiedPickerAsset = (asset: SwapAsset) =>
    asset.assetId === BTC_ASSET_ID || asset.external === true || isVerifiedAsset(asset.assetId)

  useEffect(() => {
    if (swapAssets.length === 0) return
    const currentAssetStillAvailable = swapAssets.some((asset) => asset.assetId === fromAssetId)
    if (currentAssetStillAvailable) return
    setFromAssetId(resolveInitialFromAssetId(swapAssets, swapFromAssetId) ?? swapAssets[0]?.assetId ?? 'btc')
  }, [fromAssetId, swapAssets, swapFromAssetId])

  const focusFromAsset = useCallback((assetId: string) => {
    setFromAssetId(assetId)
    setToAssetId((current) => (current && current !== assetId ? current : undefined))
    setStep('compose')
  }, [])

  useEffect(() => {
    if (!swapFromAssetId || swapAssets.length === 0) return
    if (!swapAvailable) {
      setSwapFromAssetId(undefined)
      setStep('select-from')
      return
    }

    const nextFromAssetId = resolveInitialFromAssetId(swapAssets, swapFromAssetId) ?? swapAssets[0]?.assetId ?? 'btc'

    focusFromAsset(nextFromAssetId)
    setSwapFromAssetId(undefined)
  }, [focusFromAsset, setSwapFromAssetId, swapAssets, swapAvailable, swapFromAssetId])

  const swapCommitted = confirming || Boolean(successQuote)

  useEffect(() => {
    if (swapCommitted || validationState === 'idle') return
    hapticSubtle()
  }, [swapCommitted, validationState])

  useEffect(() => {
    if (swapCommitted || balanceValidation || !validationMessage) {
      toast.dismiss('swap-validation')
      return
    }
    toast.error(swapValidationText(validationMessage, t), { id: 'swap-validation' })
  }, [amount, balanceValidation, swapCommitted, validationMessage, t])

  useEffect(
    () => () => {
      toast.dismiss('swap-validation')
    },
    [],
  )

  const openDrawer = (nextDrawer: DrawerState) => {
    hapticLight()
    if (nextDrawer === 'review') setConfirmError('')
    setDrawer(nextDrawer)
  }

  const selectFromAsset = (asset: SwapAsset) => {
    hapticLight()
    setPreservedAmountPair(undefined)
    focusFromAsset(asset.assetId)
  }

  const selectToAsset = (_target: AssetTarget, asset: SwapAsset) => {
    hapticLight()
    setConfirmError('')
    setToAssetId(asset.assetId)
    setDestination('')
    if (asset.assetId === fromAsset.assetId) setFromAssetId(toAsset?.assetId ?? fromAsset.assetId)
    setDrawer(null)
  }

  const swapSides = () => {
    if (!canSwapSides || !toAsset) return
    hapticLight()
    setPreservedAmountPair(undefined)
    setAmount('0')
    setGiveAmount('')
    setSwapTurn((current) => current + 1)
    setFromAssetId(toAsset.assetId)
    setToAssetId(fromAsset.assetId)
  }

  const pressKey = (key: string) => {
    setConfirmError('')
    const maxDecimals = amountMode === 'fiat' ? fiatDecimals() : fromAsset.decimals
    const canApplyKey = (current: string) => {
      if (key === 'Back') return current !== '0'
      const base = current === '0' && key !== '.' ? '' : current
      if (key === '.') return maxDecimals > 0 && !base.includes('.')
      const decimalIndex = base.indexOf('.')
      return decimalIndex < 0 || base.length - decimalIndex - 1 < maxDecimals
    }

    if (!canApplyKey(amount)) return
    hapticTap()
    setPreservedAmountPair(undefined)

    if (key === 'Back') {
      setAmount((current) => current.slice(0, -1) || '0')
      return
    }
    setAmount((current) => {
      const base = current === '0' && key !== '.' ? '' : current
      if (key === '.') return maxDecimals > 0 && !base.includes('.') ? `${base}.` : current
      const decimalIndex = base.indexOf('.')
      if (decimalIndex >= 0 && base.length - decimalIndex - 1 >= maxDecimals) return current
      return `${base}${key}`.slice(0, 10)
    })
  }

  const toggleAmountMode = () => {
    const nextAmount =
      amountMode === 'fiat'
        ? (preservedAmounts?.assetAmount ?? amountInAssetUnits(amount, amountMode, fromAsset, unitOfAccountUsd))
        : (preservedAmounts?.currencyAmount ?? alternateCurrencyAmount)
    if (nextAmount === undefined) return
    hapticLight()
    setPreservedAmountPair({
      assetId: fromAsset.assetId,
      assetAmount: amountMode === 'asset' ? amount : nextAmount,
      currencyAmount: amountMode === 'fiat' ? amount : nextAmount,
      entryMode: preservedAmounts?.entryMode ?? amountMode,
    })
    setAmount(nextAmount)
    setSelectedAmountMode((current) => (current === 'asset' ? 'fiat' : 'asset'))
  }

  const useMaxBalance = () => {
    const rawBalance = assetBalanceAtomic(fromAsset)
    if (rawBalance <= BigInt(0)) return
    hapticLight()
    setConfirmError('')
    setPreservedAmountPair(undefined)
    // enter the exact balance in the asset's own units — sidestep the fiat
    // round-trip so "max" funds the whole balance to the last atomic unit
    setSelectedAmountMode('asset')
    setAmount(atomicToUnits(rawBalance, fromAsset.decimals))
  }

  const handleBack = () => {
    if (step === 'compose' && !openedWithPreselectedAsset.current) {
      setStep('select-from')
      return
    }
    goBack()
  }

  const handleSuccessDone = useCallback(() => {
    setSuccessQuote(undefined)
    navigate(Pages.Wallet)
  }, [navigate])

  useEffect(() => {
    if (!successQuote) return
    const timer = window.setTimeout(handleSuccessDone, 3000)
    return () => window.clearTimeout(timer)
  }, [handleSuccessDone, successQuote])

  // The market the plan was priced against must still name this pair, the right way round.
  const planMatchesPair = (): boolean => {
    if (!plan || !pair?.market || !toAsset) return false
    const verified = findMarket([plan.market as typeof pair.market], fromAsset.assetId, toAsset.assetId)
    return Boolean(verified?.market && verified.give === plan.give)
  }

  // Fetched as the review opens so Confirm is one tap; keyed to the input it was asked for.
  const requestFirmQuote = async () => {
    if (!plan || !canContinue || firmQuoting.has(inputKey)) return
    if (!planMatchesPair()) {
      setConfirmError(t('swap.quoteUnavailable'))
      return
    }
    const requested = inputKey
    setFirmQuoting((current) => new Set(current).add(requested))
    setConfirmError('')
    let firm: { quote: Quote; plan: OfferPlan } | { error: string }
    try {
      firm = { quote: await quoteExchange(plan), plan }
    } catch (error) {
      firm = { error: extractError(error) }
    }
    setFirmQuotes((current) => ({ ...current, [requested]: firm }))
    setFirmQuoting((current) => {
      const next = new Set(current)
      next.delete(requested)
      return next
    })
  }

  const reportConfirmError = (error: unknown, offer?: OpenRfqOffer) => {
    const name = (error as Error)?.name
    const expired = name === 'QuoteExpired' || name === 'SendDeadlineExceededError'
    const unavailable = name === 'QuoteUnavailable'
    const message = expired ? t('swap.offerExpired') : extractError(error)
    if (offer && (expired || unavailable))
      setSelectedOffer((current) => (current?.offer === offer ? { ...current, lost: true } : current))
    if (!offer && unavailable) setFirmQuotes((current) => ({ ...current, [inputKey]: { error: message } }))
    if (expired) setQuoteClock(Math.floor(Date.now() / 1000))
    setConfirmError(message)
  }

  const confirmSwap = async () => {
    if (submitting.current || !toAsset || confirming || awaitingFirm || fundsShort || chosen?.lost) return
    const lapsed = selected && (selectedExpired || selected.quote.expiresAt <= Math.floor(Date.now() / 1000))
    if (selected?.offer && lapsed) {
      setConfirmError(t('swap.offerExpired'))
      return
    }
    // A lapsed firm quote falls through to smart routing, which quotes again.
    if (selected && !lapsed) {
      if (selected.quote.give.amount !== amountAtomic || selected.quote.take.amount <= 0n) return
      const offer = selected.offer
      submitting.current = true
      setConfirming(true)
      setConfirmError('')
      try {
        await acceptSwapQuote(
          selected.quote,
          selected.plan
            ? buildQuoteSnapshot(selected.plan, reviewQuote, config.currency)
            : {
                fromTicker: fromAsset.ticker,
                fromDecimals: fromAsset.decimals,
                toTicker: toAsset.ticker,
                toDecimals: toAsset.decimals,
              },
        )
        setDrawer(null)
        setSuccessQuote(reviewQuote)
        if (offer && rememberSolver && solverNetwork) {
          try {
            const cards = readSolverCards()
            const duplicate = cards.some(
              (input) =>
                input.network === solverNetwork &&
                (input.card as { discovery_pubkey?: string }).discovery_pubkey === offer.solverPubkey,
            )
            if (!duplicate)
              saveSolverCards([
                ...cards,
                { network: solverNetwork, label: offer.solverName.slice(0, 64), card: offer.signedCard },
              ])
          } catch (cause) {
            toast.error(extractError(cause))
          }
        }
        hapticLight()
      } catch (error) {
        reportConfirmError(error, offer)
      } finally {
        submitting.current = false
        setConfirming(false)
      }
      return
    }
    if (!plan || !pair?.market || !canContinue) return
    if (!planMatchesPair()) {
      setConfirmError(t('swap.quoteUnavailable'))
      return
    }

    // Never fund below the amount the review shows: show the new firm terms instead.
    const shown = selected?.plan ? selected.quote.take.amount : plan.receive.atomic
    setConfirmError('')
    submitting.current = true
    setConfirming(true)
    try {
      const firm = await quoteExchange(plan)
      // Kept before funding: a retry must accept this quote, not ask for its terms again.
      setFirmQuotes((current) => ({ ...current, [inputKey]: { quote: firm, plan } }))
      if (firm.take.amount < shown) {
        setConfirmError(t('swap.quoteTermsUpdated'))
        return
      }
      const funded = firmDisplay(plan, firm)
      await acceptSwapQuote(firm, buildQuoteSnapshot(plan, funded, config.currency))
      setDrawer(null)
      setSuccessQuote(funded)
      hapticLight()
    } catch (error) {
      reportConfirmError(error)
    } finally {
      submitting.current = false
      setConfirming(false)
    }
  }

  const receiveAssets = swapAssets.filter((asset) => asset.assetId !== fromAsset.assetId)

  return (
    <>
      <Header text={t('swap.title')} back={handleBack} />
      <Content className='asset-swap-content'>
        <Padded>
          <div className='asset-swap-lab'>
            <AnimatePresence mode='wait' initial={false}>
              {step === 'select-from' ? (
                <m.section
                  key='select-from'
                  className='swap-flow-stage'
                  initial={prefersReduced ? false : { opacity: 0, x: -16 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={prefersReduced ? undefined : { opacity: 0, x: -16 }}
                  transition={stageTransition}
                >
                  {swapAvailable ? (
                    <SwapAssetList
                      title={t('swap.chooseAssetToSwap')}
                      assets={swapAssets}
                      isVerified={isVerifiedPickerAsset}
                      onSelect={selectFromAsset}
                    />
                  ) : (
                    <SwapUnavailableState />
                  )}
                </m.section>
              ) : (
                <m.section
                  key='compose'
                  className='swap-flow-stage swap-flow-stage--compose'
                  initial={prefersReduced ? false : { opacity: 0, x: 18 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={prefersReduced ? undefined : { opacity: 0, x: 18 }}
                  transition={stageTransition}
                >
                  <SwapComposer
                    amount={amount}
                    assetAmount={assetAmount}
                    amountMode={amountMode}
                    currency={config.currency}
                    bitcoinUnit={config.unit}
                    alternateCurrencyAmount={preservedAmounts?.currencyAmount ?? alternateCurrencyAmount}
                    currencyConversionUseful={currencyConversionUseful}
                    quote={quote}
                    fromAsset={fromAsset}
                    toAsset={toAsset}
                    onAmountFocus={() => {}}
                    onModeToggle={toggleAmountMode}
                    onOpenReceiveDrawer={() => openDrawer('to')}
                    canSwapSides={canSwapSides}
                    onSwapSides={swapSides}
                    onUseMaxBalance={useMaxBalance}
                    validationState={validationState}
                    balanceValidation={balanceValidation}
                    quoteLoading={quoteLoading}
                    swapTurn={swapTurn}
                  />
                  {toAsset?.external ? (
                    <label className='mb-3 flex flex-col gap-2 text-sm'>
                      <span>{t('swap.onchainAddress', { network: toAsset.networkLabel ?? '' })}</span>
                      <input
                        type='text'
                        value={destination}
                        autoComplete='off'
                        autoCapitalize='none'
                        spellCheck={false}
                        className='rounded-xl border border-border bg-background px-4 py-3'
                        placeholder={t('swap.pasteBitcoinAddress')}
                        aria-label={t('swap.onchainAddress', { network: toAsset.networkLabel ?? '' })}
                        onChange={(event) => setDestination(event.target.value)}
                        aria-invalid={Boolean(destination && !destinationValid)}
                      />
                      {destination && !destinationValid ? (
                        <span role='alert' className='text-destructive'>
                          {t('swap.invalidBitcoinAddress')}
                        </span>
                      ) : null}
                    </label>
                  ) : null}
                  <Keypad amount={amount} onPress={pressKey} />
                  {searchOpenByDefault ? (
                    <p className='text-sm text-muted-foreground'>{t('swap.noSavedSolverOffers')}</p>
                  ) : null}
                  <Button label={t('swap.viewQuotes')} disabled={!canViewQuotes} onClick={() => openDrawer('quotes')} />
                </m.section>
              )}
            </AnimatePresence>
          </div>
        </Padded>
      </Content>

      <AssetPickerDrawer
        open={drawer === 'to'}
        target='to'
        assets={receiveAssets}
        isVerified={isVerifiedPickerAsset}
        selectedId={toAsset?.assetId}
        onOpenChange={(open) => {
          if (!open) setDrawer(null)
        }}
        onSelect={selectToAsset}
      />

      {toAsset ? (
        <QuoteChoices
          open={drawer === 'quotes' || drawer === 'refresh-quotes'}
          network={operatorInfo.network}
          from={fromAsset}
          to={toAsset}
          amount={amountAtomic}
          destination={toAsset.external ? destination.trim() : undefined}
          automaticAmount={canContinue ? currentPlan?.receive.atomic : undefined}
          autoSearch={drawer === 'quotes' && searchOpenByDefault}
          allowSmartRouting={!toAsset.external}
          onOpenChange={(open) => {
            if (!open) setDrawer(null)
          }}
          onSmartRouting={() => {
            setSelectedOffer(undefined)
            openDrawer('review')
            if (!firmHere || !('quote' in firmHere) || firmHere.quote.expiresAt <= Math.floor(Date.now() / 1000))
              void requestFirmQuote()
          }}
          onChoose={(verifiedQuote, offer) => {
            let verifiedDestination: string | undefined
            if (toAsset.external) {
              const take = verifiedQuote.route.take
              if (
                take.corridor !== 'onchain' ||
                take.instrument.kind !== 'address' ||
                take.asset !== toAsset.assetId ||
                verifiedQuote.take.asset !== toAsset.assetId
              )
                throw new Error(t('swap.destinationChanged'))
              const expectedScript = l1ScriptForAddress(destination.trim(), l1NetworkOf(operatorInfo.network))
              const preparedScript = l1ScriptForAddress(take.instrument.address, l1NetworkOf(operatorInfo.network))
              if (
                expectedScript.length !== preparedScript.length ||
                !expectedScript.every((value, index) => value === preparedScript[index])
              )
                throw new Error(t('swap.destinationChanged'))
              verifiedDestination = take.instrument.address
            }
            setRememberSolver(false)
            setSelectedOffer({ quote: verifiedQuote, offer, inputKey, destination: verifiedDestination })
            openDrawer('review')
          }}
        />
      ) : null}

      <ReviewDrawer
        open={drawer === 'review'}
        quote={reviewQuote}
        provider={selected?.offer?.solverName}
        destination={selected?.destination}
        rememberSolver={rememberSolver}
        onRememberSolverChange={selected?.offer && solverNetwork ? setRememberSolver : undefined}
        canConfirm={!awaitingFirm && !fundsShort && !reviewNeedsQuotes}
        confirming={confirming}
        error={
          fundsShort && !swapCommitted
            ? swapValidationText(validationMessage, t)
            : reviewNeedsQuotes && selectedExpired
              ? t('swap.offerExpired')
              : confirmError || firmError || (reviewNeedsQuotes ? t('swap.quoteUnavailable') : '')
        }
        note={
          selected?.plan && selected.quote.take.amount < selected.plan.receive.atomic
            ? t('swap.quoteBelowEstimate')
            : undefined
        }
        quoteLoading={awaitingFirm || (selected ? false : quoteLoading)}
        expiresIn={selected && !selectedExpired && !chosen?.lost ? selected.quote.expiresAt - quoteNow : undefined}
        onViewQuotes={
          reviewNeedsQuotes && canViewQuotes && !confirming ? () => openDrawer('refresh-quotes') : undefined
        }
        onOpenChange={(open) => {
          // keep the drawer up while the swap is being created so a late
          // failure still has a surface to report on
          if (!open && !confirming) setDrawer(null)
        }}
        onConfirm={confirmSwap}
      />
      <SwapSuccessOverlay quote={successQuote} onDone={handleSuccessDone} />
    </>
  )
}
