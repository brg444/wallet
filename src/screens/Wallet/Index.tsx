import { useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import DismissibleBanner from '../../components/DismissibleBanner'
import ErrorMessage from '../../components/Error'
import { WalletContext } from '../../providers/wallet'
import { OperatorContext } from '../../providers/operator'
import { operatorErrorText } from '../../lib/operator'
import { ConfigContext } from '../../providers/config'
import HomeIcon from '../../icons/Home'
import Padded from '../../components/Padded'
import Content from '../../components/Content'
import FlexCol from '../../components/FlexCol'
import { NavigationContext } from '../../providers/navigation'
import { NudgeContext } from '../../providers/nudge'
import { AnnouncementContext } from '../../providers/announcements'
import { WalletStaggerContainer, WalletStaggerChild } from '../../components/WalletLoadIn'
import { pwaCanInstall, usePwaInstalled, canPromptInstall, promptPwaInstall } from '../../lib/pwa'
import { isIOS, isAndroid } from '../../lib/browser'
import { setLogoAnchor, getBootAnimActive, subscribeBootAnim } from '../../lib/logoAnchor'
import HomeHeader from './HomeHeader'
import PortfolioHero from './PortfolioHero'
import HomeQuickActions from './HomeQuickActions'
import AssetsSection, { useHomeAccountRows } from './AssetsSection'
import AccountPickerSheet, { type AccountAction, useAccountAction } from './AccountPickerSheet'
import { hasSpendable } from './accountSend'
import HomeRecent from './HomeRecent'
import BalanceChart from './BalanceChart'
import { useIsDesktop } from '../../hooks/useIsDesktop'
import { usePortfolioBalanceDisplay } from '../../hooks/usePortfolioBalanceDisplay'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import { BackupContext } from '@/providers/backup'
import { useTranslation } from '../../providers/language'

export default function Wallet() {
  const { revalidatingOperator, operatorRevalidationFailed } = useContext(WalletContext)
  const { operatorInfo } = useContext(OperatorContext)
  const { announcement } = useContext(AnnouncementContext)
  const { config } = useContext(ConfigContext)
  const { backupAndUpdateConfig } = useContext(BackupContext)
  const { isInitialLoad } = useContext(NavigationContext)
  const { nudge, nudgeCheckComplete } = useContext(NudgeContext)
  const { t } = useTranslation()

  const [homeScrolled, setHomeScrolled] = useState(false)
  const [balanceCollapseProgress, setBalanceCollapseProgress] = useState(0)
  const [pickerAction, setPickerAction] = useState<AccountAction | undefined>()
  const bootAnimActive = useSyncExternalStore(subscribeBootAnim, getBootAnimActive)
  const {
    balance: portfolioBalance,
    maskedBalance: maskedPortfolioBalance,
    unit: portfolioBalanceUnit,
  } = usePortfolioBalanceDisplay()
  const { accountRows, portfolioRows } = useHomeAccountRows()
  const openAccountAction = useAccountAction()
  const desktop = useIsDesktop()
  const prefersReducedMotion = useReducedMotion()
  const shouldStagger = useRef(isInitialLoad).current

  const logoRef = useCallback((el: HTMLDivElement | null) => {
    setLogoAnchor(el)
  }, [])
  const balanceRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => () => setLogoAnchor(null), [])

  const pwaInstalled = usePwaInstalled()
  const dismissed = (config?.dismissedBanners ?? []).includes('pwa-install')
  const showPwaBanner = pwaCanInstall() && (isIOS() || isAndroid()) && !pwaInstalled && !dismissed
  const pwaBannerVisible = Boolean(nudgeCheckComplete && showPwaBanner)
  const hasHomeNotices = Boolean(nudge || pwaBannerVisible)
  const operatorUnavailable = operatorInfo.unreachable || Boolean(revalidatingOperator)

  const pwaDescription = isIOS() ? t('wallet.installIosDescription') : t('wallet.installAndroidDescription')

  const dismissPwaBanner = () => {
    if (!config) return
    const dismissedBanners = [...(config.dismissedBanners ?? []), 'pwa-install']
    backupAndUpdateConfig({ ...config, dismissedBanners })
  }

  const sendRows = accountRows.filter(hasSpendable)

  const handleReceive = () => {
    if (accountRows.length <= 1) {
      openAccountAction('receive', accountRows[0], portfolioRows)
      return
    }
    setPickerAction('receive')
  }

  const handleSend = () => {
    if (sendRows.length <= 1) {
      openAccountAction('send', sendRows[0] ?? accountRows[0], portfolioRows)
      return
    }
    setPickerAction('send')
  }

  useEffect(() => {
    const scrollEl = document.querySelector<HTMLElement>('.wallet-home-content')
    if (!scrollEl) return

    let frame = 0
    const updateScrolled = () => {
      frame = 0
      setHomeScrolled(scrollEl.scrollTop > 2)

      const balanceEl = balanceRef.current
      if (!balanceEl) {
        setBalanceCollapseProgress(0)
        return
      }

      const balanceRect = balanceEl.getBoundingClientRect()
      const headerBottom = document.querySelector('.home-header')?.getBoundingClientRect().bottom ?? 56
      const collapseStart = headerBottom + 12
      const collapseEnd = headerBottom - 28
      const progress = prefersReducedMotion
        ? Number(balanceRect.top <= headerBottom)
        : (collapseStart - balanceRect.top) / (collapseStart - collapseEnd)
      setBalanceCollapseProgress(Math.max(0, Math.min(1, progress)))
    }

    const handleScroll = () => {
      if (frame) return
      frame = window.requestAnimationFrame(updateScrolled)
    }

    updateScrolled()
    scrollEl.addEventListener('scroll', handleScroll, { passive: true })
    return () => {
      if (frame) window.cancelAnimationFrame(frame)
      scrollEl.removeEventListener('scroll', handleScroll)
    }
  }, [prefersReducedMotion])

  const notices = hasHomeNotices ? (
    <WalletStaggerChild animate={shouldStagger}>
      <FlexCol gap='0.75rem'>
        {nudge}
        <DismissibleBanner
          id='pwa-install'
          icon={<HomeIcon />}
          title={t('wallet.addArkadeToHome')}
          description={pwaDescription}
          action={
            canPromptInstall()
              ? {
                  label: t('wallet.install'),
                  onClick: async () => {
                    const outcome = await promptPwaInstall().catch(() => null)
                    if (outcome) dismissPwaBanner()
                  },
                }
              : undefined
          }
          onDismiss={dismissPwaBanner}
          visible={pwaBannerVisible}
        />
      </FlexCol>
    </WalletStaggerChild>
  ) : null

  const picker = (
    <AccountPickerSheet
      action={pickerAction}
      rows={pickerAction === 'send' ? sendRows : accountRows}
      portfolioRows={portfolioRows}
      onClose={() => setPickerAction(undefined)}
    />
  )

  if (desktop) {
    return (
      <Content className='wallet-home-content wallet-home-content--desktop'>
        <Padded>
          {announcement}
          <WalletStaggerContainer animate={shouldStagger} className='home-desk' hold={bootAnimActive}>
            <div className='home-desk__main'>
              <WalletStaggerChild animate={shouldStagger} className='home-desk__top'>
                <PortfolioHero ref={balanceRef} collapseProgress={0} />
                <HomeQuickActions
                  onReceive={handleReceive}
                  onSend={handleSend}
                  receiveDisabled={operatorUnavailable}
                  sendDisabled={operatorUnavailable}
                />
              </WalletStaggerChild>
              <div role='status'>
                <ErrorMessage
                  error={operatorInfo.unreachable || Boolean(operatorRevalidationFailed)}
                  text={
                    operatorInfo.unreachable
                      ? operatorErrorText(operatorInfo, t('wallet.showingLastSyncedData'), t('errors.outdatedWallet'))
                      : t('wallet.operatorSignerUnverified')
                  }
                />
              </div>
              {notices}
              <WalletStaggerChild animate={shouldStagger}>
                <BalanceChart />
              </WalletStaggerChild>
            </div>
            <div className='home-desk__side'>
              <WalletStaggerChild animate={shouldStagger} className='home-stack__section'>
                <AssetsSection />
              </WalletStaggerChild>
              <WalletStaggerChild animate={shouldStagger} className='home-stack__section'>
                <HomeRecent />
              </WalletStaggerChild>
            </div>
          </WalletStaggerContainer>
        </Padded>
        {picker}
      </Content>
    )
  }

  return (
    <Content className={homeScrolled ? 'wallet-home-content wallet-home-content--scrolled' : 'wallet-home-content'}>
      <Padded>
        {announcement}
        <HomeHeader
          ref={logoRef}
          balance={portfolioBalance}
          balanceProgress={balanceCollapseProgress}
          balanceUnit={portfolioBalanceUnit}
          logoVisible={!bootAnimActive}
          maskedBalance={maskedPortfolioBalance}
        />
        <WalletStaggerContainer animate={shouldStagger} className='home-stack' hold={bootAnimActive}>
          <WalletStaggerChild animate={shouldStagger} className='home-stack__hero'>
            <PortfolioHero ref={balanceRef} collapseProgress={balanceCollapseProgress} />
            <div role='status'>
              <ErrorMessage
                error={operatorInfo.unreachable || Boolean(operatorRevalidationFailed)}
                text={
                  operatorInfo.unreachable
                    ? operatorErrorText(operatorInfo, t('wallet.showingLastSyncedData'), t('errors.outdatedWallet'))
                    : t('wallet.operatorSignerUnverified')
                }
              />
            </div>
          </WalletStaggerChild>
          <WalletStaggerChild animate={shouldStagger} className='home-stack__actions'>
            <HomeQuickActions
              onReceive={handleReceive}
              onSend={handleSend}
              receiveDisabled={operatorUnavailable}
              sendDisabled={operatorUnavailable}
            />
          </WalletStaggerChild>
          {notices}
          <WalletStaggerChild animate={shouldStagger} className='home-stack__section'>
            <AssetsSection />
          </WalletStaggerChild>
          <WalletStaggerChild animate={shouldStagger} className='home-stack__section home-stack__recent'>
            <HomeRecent />
          </WalletStaggerChild>
        </WalletStaggerContainer>
      </Padded>
      {picker}
    </Content>
  )
}
