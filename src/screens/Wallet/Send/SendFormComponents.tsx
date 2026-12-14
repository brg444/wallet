import { useContext } from 'react'
import type { Payment } from '@branta-ops/branta'
import Button from '../../../components/Button'
import FlexCol from '../../../components/FlexCol'
import FlexRow from '../../../components/FlexRow'
import InputContainer from '../../../components/InputContainer'
import Shadow from '../../../components/Shadow'
import SheetModal from '../../../components/SheetModal'
import Text from '../../../components/Text'
import TokenLogo, { tokenLogoTickerForTicker } from '../../../components/TokenLogo'
import UnverifiedBadge from '../../../components/UnverifiedBadge'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../../../components/ui/dropdown-menu'
import { designatedAccountCurrency } from '../../../lib/accountAssets'
import { prettyAssetAmount } from '../../../lib/assets'
import { prettyNumber } from '../../../lib/format'
import { hapticLight } from '../../../lib/haptics'
import { AssetOption, Themes } from '../../../lib/types'
import { useTranslation } from '../../../providers/language'
import { OperatorContext } from '../../../providers/operator'
import { WalletContext } from '../../../providers/wallet'

export function AssetIcon({ asset }: { asset: AssetOption | null }) {
  const { operatorInfo } = useContext(OperatorContext)
  const { isVerifiedAsset } = useContext(WalletContext)
  // official token logos are pinned to verified asset IDs, not self-reported
  // tickers; designated assets wear their currency account's flag
  const verified = Boolean(asset) && isVerifiedAsset(asset!.assetId)
  const currency = verified ? designatedAccountCurrency(operatorInfo.network, asset!.assetId) : undefined
  const tokenTicker = !asset
    ? 'BTC'
    : currency
      ? tokenLogoTickerForTicker(currency)
      : verified
        ? tokenLogoTickerForTicker(asset.ticker)
        : null

  if (tokenTicker) {
    return (
      <span className='send-asset-icon' aria-hidden='true'>
        <TokenLogo ticker={tokenTicker} />
      </span>
    )
  }

  if (asset?.icon) {
    return <img className='send-asset-icon' src={asset.icon} alt='' />
  }

  return (
    <span className='send-asset-icon send-asset-icon--fallback' aria-hidden='true'>
      {asset?.ticker?.[0] ?? 'A'}
    </span>
  )
}

export function BrantaVerificationCard({
  payment,
  verifyUrl,
  effectiveTheme,
}: {
  payment: Payment
  verifyUrl?: string
  effectiveTheme: Themes
}) {
  const { t } = useTranslation()
  const logoUrl =
    effectiveTheme === Themes.Light
      ? (payment.platformLogoLightUrl ?? payment.platformLogoUrl)
      : payment.platformLogoUrl
  const card = (
    <Shadow>
      <FlexRow between padding='0.75rem'>
        <FlexCol gap='0.1rem'>
          <Text smaller>{payment.platform}</Text>
          {payment.description ? (
            <Text smaller color='neutral-500'>
              {payment.description}
            </Text>
          ) : null}
          <Text smaller color='neutral-500'>
            {t('send.verifiedByBranta')}
          </Text>
        </FlexCol>
        {logoUrl ? <img src={logoUrl} alt={payment.platform} width={48} height={48} /> : null}
      </FlexRow>
    </Shadow>
  )

  // Only wrap in an anchor when there's a real verify URL; an <a> without href is a
  // placeholder link that screen readers may still announce.
  return verifyUrl ? (
    <a
      href={verifyUrl}
      target='_blank'
      rel='noreferrer'
      style={{ textDecoration: 'none', display: 'block', cursor: 'pointer' }}
    >
      {card}
    </a>
  ) : (
    card
  )
}

export function SendAssetDropdown({
  open,
  onOpenChange,
  activeAsset,
  selectedAssetLabel,
  selectedAssetBalance,
  verifiedAssetOptions,
  accountSourceAssetId,
  liquidBalanceLabel,
  assetLabelFor,
  isVerifiedAsset,
  onSelectAsset,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  activeAsset: AssetOption | null
  selectedAssetLabel: string
  selectedAssetBalance: string
  verifiedAssetOptions: AssetOption[]
  accountSourceAssetId?: string
  liquidBalanceLabel: string
  assetLabelFor: (asset: AssetOption) => string
  isVerifiedAsset: (assetId: string) => boolean
  onSelectAsset: (asset: AssetOption | null) => void
}) {
  const { t } = useTranslation()
  return (
    <FlexCol gap='0.5rem' className='send-asset-field'>
      <Text smaller color='neutral-500'>
        {t('send.asset')}
      </Text>
      <DropdownMenu
        open={open}
        onOpenChange={(nextOpen: boolean) => {
          if (nextOpen) hapticLight()
          onOpenChange(nextOpen)
        }}
        modal={false}
      >
        <DropdownMenuTrigger aria-expanded={open} className='send-asset-trigger' data-testid='asset-selector'>
          <span className='send-asset-trigger__main'>
            <AssetIcon asset={activeAsset} />
            <span className='send-asset-trigger__copy'>
              <span className='send-asset-trigger__name'>
                {selectedAssetLabel}
                {activeAsset && !isVerifiedAsset(activeAsset.assetId) ? <UnverifiedBadge /> : null}
              </span>
              <span className='send-asset-trigger__balance'>{selectedAssetBalance}</span>
            </span>
          </span>
          <span className='send-asset-trigger__chevron' aria-hidden='true'>
            {open ? '▲' : '▼'}
          </span>
        </DropdownMenuTrigger>
        <DropdownMenuContent className='send-asset-menu' align='start' side='bottom' sideOffset={8}>
          <FlexCol gap='0.25rem'>
            {activeAsset ? (
              <DropdownMenuItem className='send-asset-option' onClick={() => onSelectAsset(null)}>
                <span className='send-asset-option__main'>
                  <AssetIcon asset={null} />
                  <span>
                    <span className='send-asset-option__name'>{t('send.bitcoin')}</span>
                  </span>
                </span>
                <span className='send-asset-option__amount'>{liquidBalanceLabel}</span>
              </DropdownMenuItem>
            ) : null}
            {verifiedAssetOptions
              .filter((asset) => asset.assetId !== activeAsset?.assetId && asset.assetId !== accountSourceAssetId)
              .map((asset) => (
                <DropdownMenuItem
                  key={asset.assetId}
                  className='send-asset-option'
                  onClick={() => onSelectAsset(asset)}
                  data-testid={`asset-${asset.ticker.toLowerCase()}-option`}
                >
                  <span className='send-asset-option__main'>
                    <AssetIcon asset={asset} />
                    <span>
                      <span className='send-asset-option__name'>{assetLabelFor(asset)}</span>
                    </span>
                  </span>
                  <span className='send-asset-option__amount'>
                    {prettyAssetAmount(asset.balance, asset.decimals)} {asset.ticker}
                  </span>
                </DropdownMenuItem>
              ))}
          </FlexCol>
        </DropdownMenuContent>
      </DropdownMenu>
    </FlexCol>
  )
}

export function SendReserveSheet({
  isOpen,
  dust,
  liquidBalance,
  onConfirm,
  onClose,
}: {
  isOpen: boolean
  dust: bigint
  liquidBalance: number
  onConfirm: () => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  return (
    <SheetModal isOpen={isOpen} onClose={onClose}>
      <FlexCol gap='1rem'>
        <Text bold>{t('send.balanceReserve')}</Text>
        <Text color='neutral-500' small wrap>
          {t('send.balanceReserveText', { dust: dust.toString(), max: prettyNumber(liquidBalance) })}
        </Text>
        <FlexCol gap='0.5rem'>
          <Button onClick={onConfirm} label={t('send.sendMax')} />
          <Button onClick={onClose} label={t('common.cancel')} secondary />
        </FlexCol>
      </FlexCol>
    </SheetModal>
  )
}

export function SendContactSheet({
  isOpen,
  contactName,
  onContactNameChange,
  onConfirm,
  onClose,
}: {
  isOpen: boolean
  contactName: string
  onContactNameChange: (value: string) => void
  onConfirm: () => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  return (
    <SheetModal ariaLabel={t('contacts.save')} isOpen={isOpen} onClose={onClose}>
      <div className='contact-form'>
        <p className='settings-section-label'>{t('contacts.save')}</p>
        <InputContainer label={t('contacts.name')}>
          <input
            id='send-contact-name'
            className='input'
            aria-label={t('contacts.name')}
            value={contactName}
            onChange={(e) => onContactNameChange(e.target.value)}
          />
        </InputContainer>
        <Button label={t('contacts.save')} onClick={onConfirm} />
        <Button label={t('common.cancel')} secondary onClick={onClose} />
      </div>
    </SheetModal>
  )
}
