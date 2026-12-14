import { AnimatePresence, LayoutGroup, m } from 'framer-motion'
import { type CSSProperties, type ReactNode, useCallback, useEffect, useId, useRef, useState } from 'react'
import AssetAvatar from '../../../components/AssetAvatar'
import Button from '../../../components/Button'
import TokenLogo, { tokenLogoTickerForAsset } from '../../../components/TokenLogo'
import WalletSuccessSplash from '../../../components/WalletSuccessSplash'
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from '../../../components/ui/drawer'
import { useReducedMotion } from '../../../hooks/useReducedMotion'
import ArrowUpDownIcon from '../../../icons/ArrowUpDown'
import ChevronDownIcon from '../../../icons/ChevronDown'
import InfoIcon from '../../../icons/Info'
import SwapIcon from '../../../icons/Swap'
import { EASE_IN_OUT_QUINT_TUPLE, EASE_OUT_QUINT_TUPLE } from '../../../lib/animations'
import { swapRouteTicker } from '../../../lib/swapDisplay'
import { Currencies, Unit } from '../../../lib/types'
import { useTranslation } from '../../../providers/language'
import {
  amountCharacterSlotClassName,
  amountCharacterSlotKey,
  amountFontScale,
  filterAssets,
  formatAssetBalance,
  formatCurrencyInputAmount,
  keypadKeys,
  rateNote,
  rateNoteAutoDismissMs,
  swapValidationText,
  type AmountMode,
  type AssetTarget,
  type SwapAsset,
  type SwapQuote,
  type SwapValidationState,
} from './swapHelpers'

export function SwapUnavailableState() {
  const { t } = useTranslation()
  return (
    <div className='swap-unavailable-state'>
      <span className='swap-unavailable-state__icon'>
        <SwapIcon />
      </span>
      <div>
        <p>{t('swap.swapsUnavailable')}</p>
        <span>{t('swap.swapsUnavailableText')}</span>
      </div>
    </div>
  )
}

export function SwapAssetList({
  title,
  assets,
  isVerified,
  selectedId,
  onSelect,
}: {
  title: string
  assets: SwapAsset[]
  isVerified: (asset: SwapAsset) => boolean
  selectedId?: string
  onSelect: (asset: SwapAsset) => void
}) {
  const prefersReduced = useReducedMotion()
  const { t } = useTranslation()
  const [search, setSearch] = useState('')
  const [showUnverified, setShowUnverified] = useState(false)
  const listId = useId()
  const verified = assets.filter(isVerified)
  const filteredAssets = filterAssets(showUnverified ? assets : verified, search)

  return (
    <div className='swap-asset-list-panel'>
      <div className='swap-step-heading'>
        <p>{title}</p>
        <span>{t('swap.selectAssetToTradeFrom')}</span>
      </div>
      <label className='swap-search-field'>
        <span>{t('swap.searchAssets')}</span>
        <input
          type='search'
          value={search}
          placeholder={t('swap.searchAssets')}
          autoComplete='off'
          spellCheck={false}
          onChange={(event) => setSearch(event.target.value)}
        />
      </label>
      {verified.length < assets.length ? (
        <UnverifiedAssetsToggle expanded={showUnverified} controls={listId} onToggle={setShowUnverified} />
      ) : null}
      <div id={listId} className='swap-token-list swap-token-list--page'>
        {filteredAssets.length === 0 ? (
          <div className='swap-empty-state'>{t('swap.noAssetsMatch')}</div>
        ) : (
          filteredAssets.map((asset, index) => (
            <m.div
              key={asset.assetId}
              initial={prefersReduced ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={
                prefersReduced ? { duration: 0 } : { duration: 0.22, delay: index * 0.035, ease: EASE_OUT_QUINT_TUPLE }
              }
            >
              <SwapAssetRow asset={asset} active={selectedId === asset.assetId} onClick={() => onSelect(asset)} />
            </m.div>
          ))
        )}
      </div>
    </div>
  )
}

export function SwapComposer({
  amount,
  assetAmount,
  amountMode,
  currency,
  bitcoinUnit,
  alternateCurrencyAmount,
  currencyConversionUseful,
  quote,
  fromAsset,
  toAsset,
  onAmountFocus,
  onModeToggle,
  onOpenReceiveDrawer,
  canSwapSides,
  onSwapSides,
  onUseMaxBalance,
  validationState,
  balanceValidation,
  quoteLoading,
  swapTurn,
}: {
  amount: string
  assetAmount: string
  amountMode: AmountMode
  currency: Currencies
  bitcoinUnit: Unit
  alternateCurrencyAmount?: string
  currencyConversionUseful: boolean
  quote: SwapQuote
  fromAsset: SwapAsset
  toAsset?: SwapAsset
  onAmountFocus: () => void
  onModeToggle: () => void
  onOpenReceiveDrawer: () => void
  canSwapSides: boolean
  onSwapSides: () => void
  onUseMaxBalance: () => void
  validationState: SwapValidationState
  balanceValidation: string
  quoteLoading: boolean
  swapTurn: number
}) {
  const prefersReduced = useReducedMotion()
  const { t } = useTranslation()
  const currencyAmountLabel =
    amountMode === 'fiat' || alternateCurrencyAmount !== undefined
      ? formatCurrencyInputAmount(
          amountMode === 'fiat' ? amount : alternateCurrencyAmount || '0',
          currency,
          bitcoinUnit,
        )
      : quote.fromCurrency
  const assetAmountLabel = `${assetAmount} ${fromAsset.ticker}`
  const secondaryAmountLabel = amountMode === 'fiat' ? assetAmountLabel : currencyAmountLabel
  const primaryAmountLabel = amountMode === 'fiat' ? currencyAmountLabel : assetAmountLabel
  const secondaryAmountMode = amountMode === 'fiat' ? 'asset' : 'fiat'
  const nextAmountModeLabel = amountMode === 'fiat' ? t('swap.assetAmount') : t('swap.currencyAmount', { currency })
  const amountValueTransition = prefersReduced ? { duration: 0 } : { duration: 0.22, ease: EASE_IN_OUT_QUINT_TUPLE }
  const amountLayoutId = useId()
  const secondaryMotion = {
    initial: prefersReduced ? false : { opacity: 0, y: 4, scale: 0.97 },
    animate: { opacity: 1, y: 0, scale: 1 },
    exit: prefersReduced ? undefined : { opacity: 0, y: -4, scale: 0.97 },
    transition: { duration: prefersReduced ? 0 : 0.16, ease: EASE_OUT_QUINT_TUPLE },
  }

  return (
    <div className='swap-composer'>
      <div className='swap-input-card'>
        <div className='swap-input-card__asset'>
          <TokenAvatar asset={fromAsset} size={36} />
          <div className='swap-input-card__asset-copy'>
            <span>{fromAsset.name}</span>
            <div className='swap-input-card__balance-slot' aria-live='polite'>
              <AnimatePresence mode='wait' initial={false}>
                {balanceValidation === 'Insufficient balance' ? (
                  <m.button
                    key='max'
                    type='button'
                    className='swap-input-card__balance swap-input-card__balance--max'
                    onClick={onUseMaxBalance}
                    aria-label={t('swap.useMaximum', { balance: formatAssetBalance(fromAsset) })}
                    {...secondaryMotion}
                  >
                    {t('swap.max')} {formatAssetBalance(fromAsset)}
                  </m.button>
                ) : balanceValidation ? (
                  <m.span key={balanceValidation} className='swap-input-card__balance-error' {...secondaryMotion}>
                    {swapValidationText(balanceValidation, t)}
                  </m.span>
                ) : (
                  <m.button
                    key='balance'
                    type='button'
                    className='swap-input-card__balance'
                    onClick={onUseMaxBalance}
                    {...secondaryMotion}
                  >
                    {formatAssetBalance(fromAsset)}
                  </m.button>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>
        <div className='swap-amount-stack'>
          <LayoutGroup id={amountLayoutId}>
            <div className='swap-amount-stage'>
              <button
                type='button'
                className={
                  validationState === 'idle'
                    ? 'swap-amount-display'
                    : 'swap-amount-display swap-amount-display--invalid'
                }
                onClick={onAmountFocus}
                aria-label={`Swap amount, ${primaryAmountLabel}`}
              >
                <m.span
                  className='swap-amount-value-shake'
                  data-testid='swap-amount-value-shake'
                  animate={prefersReduced || validationState === 'idle' ? undefined : { x: [0, -7, 6, -4, 2, 0] }}
                  transition={
                    prefersReduced || validationState === 'idle'
                      ? undefined
                      : { duration: 0.32, ease: EASE_OUT_QUINT_TUPLE }
                  }
                >
                  <m.span
                    key={amountMode}
                    layoutId={`swap-amount-${amountMode}`}
                    className='swap-amount-value-row'
                    transition={{ layout: amountValueTransition }}
                  >
                    <AnimatedAmountValue
                      value={primaryAmountLabel}
                      reducedMotion={prefersReduced}
                      className={
                        validationState === 'idle'
                          ? 'swap-amount-value--primary'
                          : 'swap-amount-value--primary swap-amount-value--invalid'
                      }
                    />
                  </m.span>
                </m.span>
              </button>
              {currencyConversionUseful ? (
                <button
                  type='button'
                  className='swap-amount-secondary'
                  onClick={onModeToggle}
                  aria-label={t('swap.showFirst', { mode: nextAmountModeLabel })}
                >
                  <m.span
                    className='swap-amount-secondary__background'
                    layout
                    transition={{ layout: amountValueTransition }}
                    aria-hidden='true'
                  />
                  <m.span
                    key={secondaryAmountMode}
                    layoutId={`swap-amount-${secondaryAmountMode}`}
                    className='swap-amount-secondary__label swap-amount-value--secondary'
                    transition={{ layout: amountValueTransition }}
                    aria-hidden='true'
                  >
                    {secondaryAmountLabel}
                  </m.span>
                  <m.span
                    className='swap-amount-secondary__icon'
                    layout='position'
                    transition={{ layout: amountValueTransition }}
                    aria-hidden='true'
                  >
                    <ArrowUpDownIcon />
                  </m.span>
                </button>
              ) : null}
            </div>
          </LayoutGroup>
        </div>
      </div>

      <m.button
        type='button'
        className='swap-flip-button'
        aria-label={t('swap.switchSwapDirection')}
        animate={{ rotate: swapTurn * 180 }}
        transition={prefersReduced ? { duration: 0 } : { duration: 0.22, ease: EASE_IN_OUT_QUINT_TUPLE }}
        disabled={!canSwapSides}
        onClick={onSwapSides}
      >
        <SwapIcon />
      </m.button>

      <button type='button' className='swap-receive-card' onClick={onOpenReceiveDrawer}>
        {toAsset ? (
          <>
            <TokenAvatar asset={toAsset} size={36} />
            <div>
              <span>
                {t('swap.receive')} {toAsset.ticker}
                {toAsset.external ? ` · ${toAsset.name}` : ''}
              </span>
              <small>
                {quoteLoading ? <SwapSkeletonText width='5.75rem' /> : `${quote.toAmount} ${toAsset.ticker}`}
              </small>
            </div>
            {quote.toCurrency ? (
              <strong>{quoteLoading ? <SwapSkeletonText width='3.75rem' /> : quote.toCurrency}</strong>
            ) : null}
          </>
        ) : (
          <>
            <span className='swap-receive-card__empty'>+</span>
            <div>
              <span>{t('swap.receive')}</span>
              <small>{t('swap.chooseAsset')}</small>
            </div>
            <ChevronDownIcon />
          </>
        )}
      </button>
    </div>
  )
}

function SwapSkeletonText({ width }: { width: string }) {
  return <span className='swap-skeleton-text' style={{ width }} aria-hidden='true' />
}

function AnimatedAmountValue({
  value,
  reducedMotion,
  className,
}: {
  value: string
  reducedMotion: boolean
  className: string
}) {
  const previousValueRef = useRef(value)
  const characters = Array.from(value)
  const previousCharacters = Array.from(previousValueRef.current)
  const previousCharacterBySlot = new Map(
    previousCharacters.map((character, index) => [
      amountCharacterSlotKey(character, index, previousCharacters),
      character,
    ]),
  )
  const shouldAnimate = previousValueRef.current !== value
  const isAdding = value.length > previousValueRef.current.length

  useEffect(() => {
    previousValueRef.current = value
  }, [value])

  return (
    <span
      className={`swap-amount-value ${className}`}
      aria-label={value}
      style={{ '--swap-amount-scale': amountFontScale(value.length) } as CSSProperties}
    >
      <AnimatePresence mode='popLayout' initial={false}>
        {characters.map((character, characterIndex) => {
          const slotKey = amountCharacterSlotKey(character, characterIndex, characters)
          const entering = shouldAnimate && previousCharacterBySlot.get(slotKey) !== character
          return (
            <m.span
              key={slotKey}
              layout={!reducedMotion}
              className={amountCharacterSlotClassName(character)}
              initial={reducedMotion ? false : { opacity: 0, y: isAdding ? 12 : 7 }}
              animate={reducedMotion ? undefined : { opacity: 1, y: 0 }}
              exit={reducedMotion ? undefined : { opacity: 0, y: -7 }}
              transition={
                reducedMotion
                  ? { duration: 0 }
                  : {
                      duration: isAdding ? 0.28 : 0.16,
                      ease: EASE_OUT_QUINT_TUPLE,
                      layout: { duration: 0.22, ease: EASE_OUT_QUINT_TUPLE },
                    }
              }
            >
              <AnimatePresence mode='popLayout' initial={shouldAnimate}>
                <m.span
                  key={character}
                  className={
                    entering && !reducedMotion
                      ? 'swap-amount-character swap-amount-character--entering'
                      : 'swap-amount-character'
                  }
                  initial={reducedMotion ? false : { opacity: 0, y: isAdding ? 12 : 7 }}
                  animate={reducedMotion ? undefined : { opacity: 1, y: 0 }}
                  exit={reducedMotion ? undefined : { opacity: 0, y: -6 }}
                  transition={
                    reducedMotion ? { duration: 0 } : { duration: isAdding ? 0.28 : 0.16, ease: EASE_OUT_QUINT_TUPLE }
                  }
                  aria-hidden='true'
                >
                  {character === ' ' ? '\u00a0' : character}
                </m.span>
              </AnimatePresence>
            </m.span>
          )
        })}
      </AnimatePresence>
    </span>
  )
}

function SwapAssetRow({ asset, active, onClick }: { asset: SwapAsset; active?: boolean; onClick: () => void }) {
  return (
    <button
      type='button'
      className={active ? 'swap-token-row swap-token-row--active' : 'swap-token-row'}
      data-testid={`swap-asset-row-${asset.ticker.toLowerCase()}`}
      onClick={onClick}
    >
      <TokenAvatar asset={asset} size={40} />
      <span className='swap-token-row__copy'>
        <span>{asset.name}</span>
        <small>{asset.networkLabel ?? formatAssetBalance(asset)}</small>
      </span>
      {asset.fiatText ? <strong>{asset.fiatText}</strong> : null}
    </button>
  )
}

function TokenAvatar({ asset, size }: { asset: SwapAsset; size: number }) {
  const tokenLogoTicker = tokenLogoTickerForAsset(asset.assetId, asset.ticker)
  if (tokenLogoTicker) {
    return (
      <span className='swap-token-avatar' style={{ width: size, height: size }}>
        <TokenLogo ticker={tokenLogoTicker} />
      </span>
    )
  }
  return <AssetAvatar icon={asset.icon} name={asset.name} ticker={asset.ticker} size={size} />
}

export function Keypad({ amount, onPress }: { amount: string; onPress: (key: string) => void }) {
  const prefersReduced = useReducedMotion()
  const { t } = useTranslation()

  return (
    <m.div
      className='swap-keypad-shell'
      aria-label={t('swap.keypadFor', { amount: amount || '0' })}
      initial={prefersReduced ? false : { opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={prefersReduced ? { duration: 0 } : { duration: 0.22, ease: EASE_OUT_QUINT_TUPLE }}
    >
      <div className='swap-keypad'>
        {keypadKeys.map((key) => (
          <button
            key={key}
            type='button'
            onClick={() => onPress(key)}
            aria-label={key === 'Back' ? t('swap.deleteDigit') : key}
          >
            {key === 'Back' ? '<' : key}
          </button>
        ))}
      </div>
    </m.div>
  )
}

export function AssetPickerDrawer({
  open,
  target,
  assets,
  isVerified,
  selectedId,
  onOpenChange,
  onSelect,
}: {
  open: boolean
  target: AssetTarget
  assets: SwapAsset[]
  isVerified: (asset: SwapAsset) => boolean
  selectedId?: string
  onOpenChange: (open: boolean) => void
  onSelect: (target: AssetTarget, asset: SwapAsset) => void
}) {
  const [query, setQuery] = useState('')
  const [showUnverified, setShowUnverified] = useState(false)
  const listId = useId()
  const verified = assets.filter(isVerified)
  const filteredAssets = filterAssets(showUnverified ? assets : verified, query)
  const { t } = useTranslation()

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent
        className='swap-drawer-content swap-review-drawer-content'
        initialFocus={(openType) => openType === 'keyboard'}
        finalFocus={(closeType) => closeType === 'keyboard'}
      >
        <DrawerHeader className='swap-picker-header'>
          <DrawerTitle>{target === 'from' ? t('swap.chooseAssetToSwap') : t('swap.chooseAssetToReceive')}</DrawerTitle>
          <DrawerDescription>{t('swap.pickAssetForSide')}</DrawerDescription>
        </DrawerHeader>
        <div className='swap-drawer-body'>
          <label className='swap-search-field'>
            <span>{t('swap.searchAssets')}</span>
            <input
              type='search'
              value={query}
              placeholder={t('swap.searchAssets')}
              autoComplete='off'
              spellCheck={false}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          {verified.length < assets.length ? (
            <UnverifiedAssetsToggle expanded={showUnverified} controls={listId} onToggle={setShowUnverified} />
          ) : null}
          <div id={listId} className='swap-token-list'>
            {filteredAssets.map((asset) => (
              <SwapAssetRow
                key={asset.assetId}
                asset={asset}
                active={selectedId === asset.assetId}
                onClick={() => onSelect(target, asset)}
              />
            ))}
          </div>
        </div>
      </DrawerContent>
    </Drawer>
  )
}

function UnverifiedAssetsToggle({
  expanded,
  controls,
  onToggle,
}: {
  expanded: boolean
  controls: string
  onToggle: (expanded: boolean) => void
}) {
  const { t } = useTranslation()

  return (
    <button
      type='button'
      className='min-h-6 self-start rounded-sm px-1 text-xs text-muted-foreground underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring'
      aria-expanded={expanded}
      aria-controls={controls}
      onClick={() => onToggle(!expanded)}
    >
      {t(expanded ? 'swap.hideUnverifiedAssets' : 'swap.showUnverifiedAssets')}
    </button>
  )
}

export function ReviewDrawer({
  open,
  quote,
  provider,
  destination,
  rememberSolver,
  onRememberSolverChange,
  canConfirm,
  confirming,
  error,
  note,
  quoteLoading,
  expiresIn,
  onViewQuotes,
  onOpenChange,
  onConfirm,
}: {
  open: boolean
  quote: SwapQuote
  provider?: string
  destination?: string
  rememberSolver: boolean
  onRememberSolverChange?: (remember: boolean) => void
  canConfirm: boolean
  confirming: boolean
  error: string
  note?: string
  quoteLoading: boolean
  expiresIn?: number
  onViewQuotes?: () => void
  onOpenChange: (open: boolean) => void
  onConfirm: () => void
}) {
  const prefersReduced = useReducedMotion()
  const { t } = useTranslation()

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className='swap-drawer-content'>
        <DrawerHeader className='swap-review-header'>
          <DrawerTitle>{t('swap.reviewSwap')}</DrawerTitle>
          <DrawerDescription>{t('swap.reviewSwapDescription')}</DrawerDescription>
        </DrawerHeader>
        <div className='swap-review-drawer-body'>
          <ReviewSummary quote={quote} loading={quoteLoading} />
          <QuoteDetails quote={quote} loading={quoteLoading} />
          {provider ? <MetricRow label={t('swap.provider')} value={provider} loading={false} /> : null}
          {destination ? (
            <div className='flex flex-col gap-2 px-1 py-3 text-sm'>
              <span className='text-muted-foreground'>{t('common.address')}</span>
              <p className='select-text break-all font-medium'>{destination}</p>
            </div>
          ) : null}
          {onRememberSolverChange ? (
            <label className='flex cursor-pointer items-center gap-3 px-1 py-3 text-sm'>
              <input
                type='checkbox'
                checked={rememberSolver}
                disabled={confirming}
                onChange={(event) => onRememberSolverChange(event.target.checked)}
              />
              {t('swap.saveSolverAfterSwap')}
            </label>
          ) : null}
          {note ? <p className='px-1 py-2 text-xs text-muted-foreground'>{note}</p> : null}
        </div>
        <div className='swap-review-action'>
          {expiresIn !== undefined && !confirming ? (
            <p className='pb-1 text-center text-xs text-muted-foreground'>
              {t('swap.offerExpiresIn', { seconds: expiresIn })}
            </p>
          ) : null}
          <AnimatePresence initial={false}>
            {error ? (
              <m.p
                className='swap-confirm-error'
                role='alert'
                initial={prefersReduced ? false : { opacity: 0, y: 6 }}
                animate={prefersReduced ? undefined : { opacity: 1, y: 0 }}
                exit={prefersReduced ? undefined : { opacity: 0, y: 6 }}
                transition={prefersReduced ? { duration: 0 } : { duration: 0.2, ease: EASE_OUT_QUINT_TUPLE }}
              >
                {error}
              </m.p>
            ) : null}
          </AnimatePresence>
          <Button
            label={t(onViewQuotes ? 'swap.viewQuotes' : 'swap.confirmSwap')}
            disabled={(!onViewQuotes && !canConfirm) || confirming}
            loading={confirming}
            onClick={onViewQuotes ?? onConfirm}
          />
        </div>
      </DrawerContent>
    </Drawer>
  )
}

export function SwapSuccessOverlay({ quote, onDone }: { quote?: SwapQuote; onDone: () => void }) {
  const { t } = useTranslation()
  return (
    <WalletSuccessSplash
      show={Boolean(quote)}
      headline={t('swap.swapCreated')}
      text={
        quote
          ? `${swapRouteTicker(quote.fromAsset.assetId, quote.fromAsset.ticker)} ${t('swap.routeConnector')} ${swapRouteTicker(quote.toAsset?.assetId, quote.toAsset?.ticker)} · ${t('swap.waitingForFill')}`
          : undefined
      }
      ariaLabel={t('swap.createdTapHome')}
      onDone={onDone}
    />
  )
}

function ReviewSummary({ quote, loading }: { quote: SwapQuote; loading: boolean }) {
  const { t } = useTranslation()
  return (
    <div className='swap-review-card'>
      <div className='swap-review-hero'>
        <div className='swap-review-avatars'>
          <TokenAvatar asset={quote.fromAsset} size={48} />
          {quote.toAsset ? <TokenAvatar asset={quote.toAsset} size={48} /> : null}
        </div>
        <div>
          <span>{t('swap.swapRoute')}</span>
          <h3 className='text-heading-sm'>
            {swapRouteTicker(quote.fromAsset.assetId, quote.fromAsset.ticker)} {t('swap.routeConnector')}{' '}
            {quote.toAsset?.external
              ? 'BTC'
              : (swapRouteTicker(quote.toAsset?.assetId, quote.toAsset?.ticker) ?? t('swap.asset'))}
          </h3>
        </div>
      </div>
      <MetricRow label={t('swap.title')} value={`${quote.fromAmount} ${quote.fromAsset.ticker}`} loading={loading} />
      <MetricRow
        label={quote.toAsset?.external ? t('swap.receiveBeforeBitcoinFee') : t('swap.receive')}
        value={quote.toAsset ? `${quote.toAmount} ${quote.toAsset.ticker}` : t('swap.chooseAsset')}
        loading={loading}
      />
      <MetricRow label={t('swap.fees')} value={quote.feeLabel} loading={loading} />
      {quote.toAsset?.networkLabel ? (
        <>
          <MetricRow label={t('common.network')} value={quote.toAsset.networkLabel} loading={false} />
          <p className='mt-2 text-sm text-muted-foreground'>{t('swap.onchainNetworkFees')}</p>
        </>
      ) : null}
    </div>
  )
}

function QuoteDetails({ quote, loading }: { quote: SwapQuote; loading: boolean }) {
  const { t } = useTranslation()
  return (
    <div className='swap-detail-card'>
      <MetricRow
        label={<RateLabel />}
        value={
          quote.toAsset ? `1 ${quote.rateFromTicker} = ${quote.rateLabel} ${quote.rateToTicker}` : t('swap.pending')
        }
        loading={loading}
      />
    </div>
  )
}

function RateLabel() {
  const tooltipId = useId()
  const prefersReduced = useReducedMotion()
  const dismissTimer = useRef<number>()
  const [tooltipOpen, setTooltipOpen] = useState(false)

  const clearDismissTimer = useCallback(() => {
    if (!dismissTimer.current) return
    window.clearTimeout(dismissTimer.current)
    dismissTimer.current = undefined
  }, [])

  const showTooltip = useCallback(
    (autoDismiss: boolean) => {
      clearDismissTimer()
      setTooltipOpen(true)
      if (!autoDismiss) return
      dismissTimer.current = window.setTimeout(() => {
        setTooltipOpen(false)
        dismissTimer.current = undefined
      }, rateNoteAutoDismissMs)
    },
    [clearDismissTimer],
  )

  const hideTooltip = useCallback(() => {
    clearDismissTimer()
    setTooltipOpen(false)
  }, [clearDismissTimer])

  useEffect(() => clearDismissTimer, [clearDismissTimer])

  return (
    <div className='swap-rate-label'>
      Rate
      <span className='swap-rate-disclosure'>
        <button
          type='button'
          aria-label={rateNote}
          aria-describedby={tooltipOpen ? tooltipId : undefined}
          title={rateNote}
          className='swap-rate-info'
          onClick={() => showTooltip(true)}
          onBlur={hideTooltip}
          onPointerEnter={(event) => {
            if (event.pointerType === 'mouse') showTooltip(false)
          }}
          onPointerLeave={(event) => {
            if (event.pointerType === 'mouse') hideTooltip()
          }}
        >
          <InfoIcon />
        </button>
        <AnimatePresence>
          {tooltipOpen ? (
            <m.div
              id={tooltipId}
              role='tooltip'
              className='swap-rate-tooltip'
              initial={prefersReduced ? false : { opacity: 0, y: 4, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 2, scale: 0.98 }}
              transition={prefersReduced ? { duration: 0 } : { duration: 0.18, ease: EASE_OUT_QUINT_TUPLE }}
            >
              {rateNote}
            </m.div>
          ) : null}
        </AnimatePresence>
      </span>
    </div>
  )
}

function MetricRow({ label, value, loading }: { label: ReactNode; value: string; loading?: boolean }) {
  return (
    <div className='swap-metric-row'>
      <span>{label}</span>
      <span>{loading ? <SwapSkeletonText width='7rem' /> : value}</span>
    </div>
  )
}
