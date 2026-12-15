import { useRef, useState, type FormEvent } from "react";
import {
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  LoaderCircle,
  Lock,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import SmoothBottomSheet from "@/components/smooth-bottom-sheet";
import ConfirmActionDialog, {
  type ConfirmActionDialogHandle,
} from "@/components/confirm-action-dialog";
import {
  acknowledgeRecoveryKeyBackup,
  resetBrowserVault,
  unlockBrowserVaultWithRecoveryKey,
} from "@/lib/e2eeBrowserVault";
import { buildRecoveryKeyBackupText } from "@/lib/vaultRecoveryCrypto";
import { getVaultUiStrings } from "@/lib/vaultUiStrings";
import { isRtlLanguage } from "@/lib/languages";
import "./vault-recovery-sheets.css";

type PasswordCredentialConstructor = new (data: {
  id: string;
  password: string;
  name?: string;
}) => Credential;

export function triggerRecoveryKeyDownload(
  recoveryKey: string,
  accountHint?: string | null,
): void {
  const content = buildRecoveryKeyBackupText(recoveryKey, accountHint);
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `yfactory-recovery-key-${new Date().toISOString().slice(0, 10)}.txt`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

async function tryStoreInPasswordManager(
  accountId: string,
  recoveryKey: string,
): Promise<boolean> {
  if (typeof window === "undefined") return false;
  try {
    const win = window as unknown as {
      PasswordCredential?: PasswordCredentialConstructor;
    };
    if (
      typeof win.PasswordCredential === "function" &&
      navigator.credentials &&
      typeof navigator.credentials.store === "function"
    ) {
      const cred = new win.PasswordCredential({
        id: accountId,
        password: recoveryKey,
        name: "YFactory Vault Recovery Key",
      });
      await navigator.credentials.store(cred);
      return true;
    }
  } catch {
    // Graceful fallback: native form submission still triggers browser password manager heuristics
  }
  return false;
}

export type SaveRecoveryKeySheetProps = {
  open: boolean;
  recoveryKey: string;
  accountIdentifier: string;
  locale: string;
  onClose: () => void;
};

export function SaveRecoveryKeySheet({
  open,
  recoveryKey,
  accountIdentifier,
  locale,
  onClose,
}: SaveRecoveryKeySheetProps) {
  const ui = getVaultUiStrings(locale);
  const dir = isRtlLanguage(locale) ? "rtl" : "ltr";
  const [copied, setCopied] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(recoveryKey);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // Clipboard API may be unavailable on non-HTTPS origins
    }
  };

  const handleDownload = () => {
    triggerRecoveryKeyDownload(recoveryKey, accountIdentifier);
    setDownloaded(true);
    window.setTimeout(() => setDownloaded(false), 2500);
  };

  const handleFormSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await tryStoreInPasswordManager(accountIdentifier, recoveryKey);
      await acknowledgeRecoveryKeyBackup().catch(() => undefined);
    } finally {
      setSaving(false);
      onClose();
    }
  };

  return (
    <SmoothBottomSheet
      open={open}
      title={ui.saveSheetTitle}
      subtitle={ui.saveSheetSubtitle}
      dir={dir}
      locale={locale}
      testId="sheet-save-recovery-key"
      onClose={() => {
        void acknowledgeRecoveryKeyBackup().catch(() => undefined);
        onClose();
      }}
    >
      <div className="yf-vault-sheet-body">
        <div className="yf-vault-key-box">
          <code
            className="yf-vault-key-code"
            dir="ltr"
            data-testid="text-generated-recovery-key"
          >
            {recoveryKey}
          </code>
        </div>

        <p className="yf-vault-note">{ui.saveSheetNote}</p>

        <div className="yf-vault-actions-row">
          <button
            type="button"
            className="yf-vault-btn is-gold"
            onClick={() => void handleCopy()}
            data-testid="button-copy-recovery-key"
          >
            {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
            <span>{copied ? ui.copiedKey : ui.copyKey}</span>
          </button>

          <button
            type="button"
            className="yf-vault-btn is-secondary"
            onClick={handleDownload}
            data-testid="button-download-recovery-key"
          >
            <Download size={16} aria-hidden="true" />
            <span>{downloaded ? ui.backupDownloaded : ui.downloadBackup}</span>
          </button>
        </div>

        {/* Semantic credential form for Google Password Manager / iCloud Keychain save prompts */}
        <form
          className="yf-vault-form"
          autoComplete="on"
          onSubmit={(e) => void handleFormSubmit(e)}
        >
          <input
            type="text"
            id="yf-vault-save-username"
            name="username"
            autoComplete="username"
            spellCheck={false}
            value={accountIdentifier}
            readOnly
            tabIndex={-1}
            aria-hidden="true"
            className="yf-sr-only"
          />
          <input
            type="password"
            id="yf-vault-save-password"
            name="new-password"
            autoComplete="new-password"
            value={recoveryKey}
            readOnly
            tabIndex={-1}
            aria-hidden="true"
            className="yf-sr-only"
          />
          <button
            type="submit"
            className="yf-vault-btn is-secondary is-full"
            disabled={saving}
            data-testid="button-save-recovery-key-done"
          >
            {saving ? (
              <LoaderCircle className="loading-spinner" size={16} aria-hidden="true" />
            ) : (
              <ShieldCheck size={16} aria-hidden="true" />
            )}
            <span>{ui.saveToPasswordManagerDone}</span>
          </button>
        </form>
      </div>
    </SmoothBottomSheet>
  );
}

export type UnlockVaultSheetProps = {
  open: boolean;
  accountIdentifier: string;
  locale: string;
  isLegacyLocked?: boolean;
  onClose: () => void;
  onUnlocked?: () => void;
  onResetComplete?: (newRecoveryKey: string) => void;
};

export function UnlockVaultSheet({
  open,
  accountIdentifier,
  locale,
  isLegacyLocked = false,
  onClose,
  onUnlocked,
  onResetComplete,
}: UnlockVaultSheetProps) {
  const ui = getVaultUiStrings(locale);
  const dir = isRtlLanguage(locale) ? "rtl" : "ltr";
  const [inputValue, setInputValue] = useState("");
  const [revealed, setRevealed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const resetDialogRef = useRef<ConfirmActionDialogHandle | null>(null);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submitting || !inputValue.trim()) return;
    setSubmitting(true);
    setErrorMsg("");
    try {
      const res = await unlockBrowserVaultWithRecoveryKey(inputValue);
      if (res.ok) {
        setInputValue("");
        onUnlocked?.();
        onClose();
        return;
      }
      if (res.code === "invalid_format") {
        setErrorMsg(ui.errInvalidFormat);
      } else if (res.code === "wrong_recovery_key") {
        setErrorMsg(ui.errWrongKey);
      } else if (res.code === "legacy_v1_no_recovery_key") {
        setErrorMsg(ui.errLegacyV1);
      } else {
        setErrorMsg(ui.errGeneric);
      }
    } catch {
      setErrorMsg(ui.errGeneric);
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetVault = async () => {
    const result = await resetBrowserVault();
    setInputValue("");
    setErrorMsg("");
    onClose();
    onResetComplete?.(result.recoveryKey);
  };

  return (
    <>
      <SmoothBottomSheet
        open={open}
        title={ui.unlockSheetTitle}
        subtitle={ui.unlockSheetSubtitle}
        dir={dir}
        locale={locale}
        testId="sheet-unlock-vault"
        onClose={onClose}
      >
        <div className="yf-vault-sheet-body">
          {isLegacyLocked && (
            <p className="yf-vault-error" role="alert">
              {ui.errLegacyV1}
            </p>
          )}

          <form
            className="yf-vault-form"
            autoComplete="on"
            onSubmit={(e) => void handleSubmit(e)}
          >
            <input
              type="text"
              id="yf-vault-unlock-username"
              name="username"
              autoComplete="username"
              spellCheck={false}
              value={accountIdentifier}
              readOnly
              tabIndex={-1}
              aria-hidden="true"
              className="yf-sr-only"
            />

            <div>
              <label
                htmlFor="yf-vault-unlock-password"
                className="yf-vault-field-label"
              >
                {ui.unlockInputLabel}
              </label>
              <div className="yf-vault-input-wrap">
                <input
                  id="yf-vault-unlock-password"
                  name="password"
                  type={revealed ? "text" : "password"}
                  autoComplete="current-password"
                  spellCheck={false}
                  autoCapitalize="characters"
                  enterKeyHint="done"
                  required
                  dir="ltr"
                  className="yf-vault-input"
                  value={inputValue}
                  onChange={(e) => {
                    setInputValue(e.target.value);
                    if (errorMsg) setErrorMsg("");
                  }}
                  placeholder={ui.unlockInputPlaceholder}
                  data-testid="input-unlock-recovery-key"
                />
                <button
                  type="button"
                  className="yf-vault-icon-btn"
                  onClick={() => setRevealed((v) => !v)}
                  aria-label={revealed ? ui.hideKey : ui.revealKey}
                  data-testid="button-toggle-unlock-key-visibility"
                >
                  {revealed ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            {errorMsg && (
              <p className="yf-vault-error" role="alert" data-testid="text-unlock-vault-error">
                {errorMsg}
              </p>
            )}

            <button
              type="submit"
              className="yf-vault-btn is-gold is-full"
              disabled={submitting || !inputValue.trim()}
              data-testid="button-submit-unlock-vault"
            >
              {submitting ? (
                <LoaderCircle className="loading-spinner" size={16} aria-hidden="true" />
              ) : (
                <KeyRound size={16} aria-hidden="true" />
              )}
              <span>{submitting ? ui.unlockingBtn : ui.unlockSubmitBtn}</span>
            </button>
          </form>

          <div className="yf-vault-reset-divider">
            <span className="yf-vault-reset-label">{ui.lostKeyPrompt}</span>
            <button
              type="button"
              className="yf-vault-btn is-danger"
              style={{ flex: "0 0 auto" }}
              onClick={() => resetDialogRef.current?.open()}
              data-testid="button-open-reset-vault"
            >
              <RotateCcw size={15} aria-hidden="true" />
              <span>{ui.resetVaultBtn}</span>
            </button>
          </div>
        </div>
      </SmoothBottomSheet>

      <ConfirmActionDialog
        ref={resetDialogRef}
        title={ui.resetConfirmTitle}
        description={ui.resetConfirmDesc}
        confirmLabel={ui.resetConfirmAction}
        busyLabel={ui.resettingVault}
        cancelLabel={ui.cancel}
        failureMessage={ui.resetFailed}
        onConfirm={handleResetVault}
        danger
        dir={dir}
      />
    </>
  );
}

export type VaultLockedBannerProps = {
  locale: string;
  lockedKeyCount: number;
  isLegacyLocked?: boolean;
  onUnlockClick: () => void;
};

export function VaultLockedBanner({
  locale,
  lockedKeyCount,
  isLegacyLocked = false,
  onUnlockClick,
}: VaultLockedBannerProps) {
  const ui = getVaultUiStrings(locale);
  return (
    <div
      className="yf-vault-locked-banner"
      role="status"
      data-testid="banner-vault-locked"
    >
      <div className="yf-vault-locked-banner-head">
        <span className="yf-vault-locked-banner-icon" aria-hidden="true">
          <Lock size={17} />
        </span>
        <div className="yf-vault-locked-banner-copy">
          <strong>{ui.lockedBannerTitle}</strong>
          <p>
            {isLegacyLocked
              ? ui.lockedBannerLegacyDesc(lockedKeyCount)
              : ui.lockedBannerDesc(lockedKeyCount)}
          </p>
        </div>
      </div>
      <button
        type="button"
        className="yf-vault-btn is-gold is-full"
        onClick={onUnlockClick}
        data-testid="button-banner-unlock-vault"
      >
        <KeyRound size={16} aria-hidden="true" />
        <span>{ui.unlockVaultBtn}</span>
      </button>
    </div>
  );
}
