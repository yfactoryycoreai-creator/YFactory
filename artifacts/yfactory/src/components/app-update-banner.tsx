import { Download, RefreshCw, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAppUpdater } from '@/lib/platform/appUpdater';

export function AppUpdateBanner() {
  const { i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const isAr = locale.startsWith('ar');
  const isFr = locale.startsWith('fr');

  const {
    updateAvailable,
    isOtaUpdate,
    isApplyingOta,
    otaError,
    latestInfo,
    dismissUpdate,
    openUpdateUrl,
  } = useAppUpdater(true);

  if (!updateAvailable || !latestInfo) return null;

  const title = isOtaUpdate
    ? isAr
      ? `تحديث فوري متاح (#${latestInfo.buildNumber})`
      : isFr
        ? `Mise à jour instantanée (#${latestInfo.buildNumber})`
        : `Instant update ready (#${latestInfo.buildNumber})`
    : isAr
      ? `تحديث نظام جديد (#${latestInfo.buildNumber})`
      : isFr
        ? `Mise à jour système (#${latestInfo.buildNumber})`
        : `Native system update (#${latestInfo.buildNumber})`;

  const subtitle = otaError
    ? otaError
    : latestInfo.commitSha
      ? `${isOtaUpdate ? 'OTA' : 'APK'} · v${latestInfo.versionName || `1.0.${latestInfo.buildNumber}`} · ${latestInfo.commitSha}`
      : `${isOtaUpdate ? 'OTA' : 'APK'} · v${latestInfo.versionName || `1.0.${latestInfo.buildNumber}`}`;

  const actionLabel = isApplyingOta
    ? isAr
      ? 'جارٍ التطبيق...'
      : isFr
        ? 'Application...'
        : 'Applying...'
    : isOtaUpdate
      ? isAr
        ? 'تطبيق التحديث'
        : isFr
          ? 'Appliquer'
          : 'Apply Update Now'
      : isAr
        ? 'تنزيل APK'
        : isFr
          ? 'Télécharger APK'
          : 'Download APK';
  const dismissLabel = isAr ? 'إغلاق' : isFr ? 'Fermer' : 'Dismiss';

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="app-update-banner"
      dir={isAr ? 'rtl' : 'ltr'}
      style={{
        position: 'fixed',
        top: 'calc(env(safe-area-inset-top, 0px) + 10px)',
        insetInlineStart: '12px',
        insetInlineEnd: '12px',
        zIndex: 90,
        display: 'flex',
        alignItems: 'center',
        gap: '10px',
        padding: '10px 12px',
        borderRadius: '14px',
        background: 'rgba(20, 20, 24, 0.96)',
        border: '1px solid rgba(255, 255, 255, 0.14)',
        boxShadow: '0 12px 32px rgba(0, 0, 0, 0.45)',
        backdropFilter: 'blur(12px)',
        color: '#f4f4f5',
      }}
    >
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: '13px', fontWeight: 600, lineHeight: 1.3 }}>
          {title}
        </div>
        <div
          dir="ltr"
          style={{
            fontSize: '11px',
            color: otaError ? '#fca5a5' : 'rgba(244, 244, 245, 0.68)',
            marginTop: '2px',
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
            textAlign: 'start',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {subtitle}
        </div>
      </div>
      <button
        type="button"
        onClick={openUpdateUrl}
        disabled={isApplyingOta}
        data-testid="button-update-now"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
          minHeight: '40px',
          padding: '0 12px',
          borderRadius: '10px',
          border: 'none',
          background: '#ffffff',
          color: '#0a0a0c',
          fontSize: '12px',
          fontWeight: 600,
          cursor: isApplyingOta ? 'wait' : 'pointer',
          whiteSpace: 'nowrap',
          opacity: isApplyingOta ? 0.75 : 1,
        }}
      >
        {isOtaUpdate ? (
          <RefreshCw size={14} className={isApplyingOta ? 'loading-spinner' : ''} aria-hidden="true" />
        ) : (
          <Download size={14} aria-hidden="true" />
        )}
        <span>{actionLabel}</span>
      </button>
      <button
        type="button"
        onClick={dismissUpdate}
        aria-label={dismissLabel}
        data-testid="button-dismiss-update"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: '28px',
          height: '28px',
          borderRadius: '8px',
          border: 'none',
          background: 'transparent',
          color: 'rgba(244, 244, 245, 0.72)',
          cursor: 'pointer',
          flexShrink: 0,
        }}
      >
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  );
}
