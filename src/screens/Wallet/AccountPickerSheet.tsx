import { useContext } from 'react'
import AssetCard from '../../components/AssetCard'
import SheetModal from '../../components/SheetModal'
import { type PortfolioRow } from '../../hooks/usePortfolioFiat'
import { hapticLight } from '../../lib/haptics'
import { FlowContext, emptyRecvInfo, emptySendInfo } from '../../providers/flow'
import { useTranslation } from '../../providers/language'
import { NavigationContext, Pages } from '../../providers/navigation'
import { sendInfoForRow } from './accountSend'

export type AccountAction = 'receive' | 'send'

export type CustomAccountActionHandler = (
  action: AccountAction,
  row: PortfolioRow,
  portfolioRows: PortfolioRow[],
) => boolean

/**
 * Receive or Send from Home: the person picks the account first, then gets
 * that account's own flow, the same one its screen opens.
 */
export function useAccountAction(customHandler?: CustomAccountActionHandler) {
  const { setRecvInfo, setSendInfo } = useContext(FlowContext)
  const { navigate } = useContext(NavigationContext)

  return (action: AccountAction, row: PortfolioRow, portfolioRows: PortfolioRow[]) => {
    if (customHandler?.(action, row, portfolioRows)) return
    if (action === 'send') {
      setSendInfo(row.assetId === 'btc' ? emptySendInfo : sendInfoForRow(row))
      navigate(Pages.SendForm)
      return
    }
    const assetId = row.assetId === 'btc' ? undefined : (row.sourceAsset?.assetId ?? row.assetId)
    setRecvInfo(assetId ? { ...emptyRecvInfo, assetId, assetAmount: BigInt(0) } : emptyRecvInfo)
    navigate(Pages.ReceiveQRCode)
  }
}

export default function AccountPickerSheet({
  action,
  rows,
  portfolioRows,
  onClose,
  customHandler,
  isTrustedRow,
}: {
  /** Closed when undefined. */
  action: AccountAction | undefined
  rows: PortfolioRow[]
  portfolioRows: PortfolioRow[]
  onClose: () => void
  customHandler?: CustomAccountActionHandler
  isTrustedRow?: (row: PortfolioRow) => boolean
}) {
  const open = useAccountAction(customHandler)
  const { t } = useTranslation()

  const choose = (row: PortfolioRow) => {
    if (!action) return
    hapticLight()
    onClose()
    open(action, row, portfolioRows)
  }

  return (
    <SheetModal isOpen={Boolean(action)} onClose={onClose} labelledBy='account-picker-title'>
      <div className='flex flex-col gap-3' data-testid='account-picker-sheet'>
        <h2 id='account-picker-title' className='home-section-label'>
          {action === 'send' ? t('wallet.sendWhat') : t('wallet.receiveWhat')}
        </h2>
        <div className='home-section__content'>
          {rows.map((row) => (
            <AssetCard
              key={row.assetId}
              assetId={row.assetId === 'btc' ? '' : row.assetId}
              name={row.name}
              ticker={row.ticker}
              icon={row.icon}
              decimals={row.decimals}
              balance={row.balance}
              trusted={isTrustedRow ? isTrustedRow(row) : false}
              onClick={() => choose(row)}
            />
          ))}
        </div>
      </div>
    </SheetModal>
  )
}
