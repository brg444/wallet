import { useEffect, useState } from 'react'
import Button from '../../../components/Button'
import { TokenOnChainLogo } from '../../../components/ChainLogo'
import FlexCol from '../../../components/FlexCol'
import InputAmount, { type InputAmountMode } from '../../../components/InputAmount'
import SheetModal from '../../../components/SheetModal'
import Text, { TextSecondary } from '../../../components/Text'
import CheckMarkIcon from '../../../icons/CheckMark'
import CopyIcon from '../../../icons/Copy'
import { isMobileBrowser } from '../../../lib/browser'
import type { LnurlTokenQuote, LnurlTokenRail } from '../../../lib/receive/lnurlTokenRails'
import type { AssetOption } from '../../../lib/types'
import { useTranslation } from '../../../providers/language'

export const railLogo = (rail: LnurlTokenRail, ring: string) => (
  <TokenOnChainLogo ticker={rail.unit.code} chainId={rail.asset?.chainId ?? ''} ring={ring} />
)

export const CopyButton = (p: {
  label: string
  testId: string
  done: boolean
  onClick: () => void
  disabled?: boolean
}) => (
  <button
    type='button'
    aria-label={p.label}
    data-testid={p.testId}
    onClick={p.onClick}
    disabled={p.disabled}
    className='flex size-8 shrink-0 items-center justify-center text-neutral-500 disabled:opacity-40 [&_svg]:size-5'
  >
    {p.done ? <CheckMarkIcon /> : <CopyIcon />}
  </button>
)

export const CloseIcon = () => (
  <svg
    width='20'
    height='20'
    viewBox='0 0 20 20'
    fill='none'
    stroke='currentColor'
    strokeWidth='1.75'
    aria-hidden='true'
  >
    <path strokeLinecap='round' d='M5 5l10 10M15 5 5 15' />
  </svg>
)

export function TokenQuoteNote(p: {
  rail: LnurlTokenRail
  quote: LnurlTokenQuote
  copied: string
  onCopy: (value: string) => void
}) {
  const { rail, quote } = p
  const { t } = useTranslation()
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(tick)
  }, [])
  const seconds = Math.max(0, Math.ceil((quote.expiresAt - now) / 1000))
  const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
  return (
    <FlexCol gap='0.25rem' centered>
      <div className='flex items-center gap-1'>
        <Text small>
          {t('receive.tokenSendExactly', { amount: quote.amount, unit: rail.unit.code, chain: rail.chain })}
        </Text>
        <CopyButton
          label={t('receive.copyAria', { title: t('receive.tokenAmount', { unit: rail.unit.code }) })}
          testId='token-amount-address-copy'
          done={p.copied === quote.amount}
          onClick={() => p.onCopy(quote.amount)}
        />
      </div>
      <Text small color='neutral-500' wrap centered>
        {t('receive.tokenQuoteValid', { provider: rail.provider, time })}
        {isMobileBrowser && quote.value !== quote.destination ? (
          <>
            {' · '}
            <a href={quote.value} className='font-semibold text-purple-700 dark:text-purple-300'>
              {t('receive.openInWallet')}
            </a>
          </>
        ) : null}
      </Text>
    </FlexCol>
  )
}

export function ReceiveAmountSheet({
  isOpen,
  amountForTokens,
  assetOption,
  amountTextValue,
  entryMode,
  hasAmount,
  onChange,
  onModeChange,
  onConfirm,
  onClear,
  onFocusKeyboard,
  onClose,
}: {
  isOpen: boolean
  amountForTokens: boolean
  assetOption?: AssetOption
  amountTextValue: string
  entryMode: InputAmountMode
  hasAmount: boolean
  onChange: (value: string) => void
  onModeChange: (mode: InputAmountMode) => void
  onConfirm: () => void
  onClear: () => void
  onFocusKeyboard: () => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  return (
    <SheetModal isOpen={isOpen} onClose={onClose}>
      <FlexCol gap='1rem' padding='0.5rem 0'>
        <Text big bold>
          {amountForTokens ? t('receive.setAmountFirst') : t('receive.addAmount')}
        </Text>
        {amountForTokens ? <TextSecondary>{t('receive.setAmountFirstSub')}</TextSecondary> : null}
        <InputAmount
          label={t('receive.amount')}
          asset={assetOption}
          value={amountTextValue}
          focus={!isMobileBrowser}
          readOnly={isMobileBrowser}
          name='receive-amount-sheet'
          onChange={onChange}
          onModeChange={onModeChange}
          mode={entryMode}
          switchable
          onEnter={onConfirm}
          onFocus={onFocusKeyboard}
        />
        <Button label={t('receive.setAmount')} onClick={onConfirm} disabled={!amountTextValue} />
        {hasAmount ? <Button label={t('receive.clearAmount')} onClick={onClear} secondary /> : null}
      </FlexCol>
    </SheetModal>
  )
}
