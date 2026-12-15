export type VaultUiStrings = {
  // Settings menu entry
  vaultSecurityTitle: string;
  vaultSecuritySubtitleUnlocked: string;
  vaultSecuritySubtitleLocked: string;
  vaultSecuritySubtitleInit: string;

  // Vault Security subview
  statusLabel: string;
  statusUnlockedV2: string;
  statusLockedV2: string;
  statusLockedLegacy: string;
  statusInitializing: string;
  recoveryKeyLabel: string;
  recoveryKeyMissingLocal: string;
  revealKey: string;
  hideKey: string;
  copyKey: string;
  copiedKey: string;
  downloadBackup: string;
  rotateKeyBtn: string;
  rotatingKey: string;
  rotateConfirmTitle: string;
  rotateConfirmDesc: string;
  rotateConfirmBtn: string;
  rotateSuccess: (count: number) => string;
  rotateFailed: string;
  vaultSecurityNote: string;

  // Save Recovery Key Sheet
  saveSheetTitle: string;
  saveSheetSubtitle: string;
  saveSheetNote: string;
  saveToPasswordManagerDone: string;
  passwordManagerSaved: string;
  backupDownloaded: string;

  // Vault Locked Banner & Unlock Sheet
  lockedBannerTitle: string;
  lockedBannerDesc: (count: number) => string;
  lockedBannerLegacyDesc: (count: number) => string;
  unlockVaultBtn: string;
  unlockSheetTitle: string;
  unlockSheetSubtitle: string;
  unlockInputLabel: string;
  unlockInputPlaceholder: string;
  unlockSubmitBtn: string;
  unlockingBtn: string;
  unlockSuccess: string;
  errInvalidFormat: string;
  errWrongKey: string;
  errLegacyV1: string;
  errGeneric: string;

  // Reset Vault
  lostKeyPrompt: string;
  resetVaultBtn: string;
  resetConfirmTitle: string;
  resetConfirmDesc: string;
  resetConfirmAction: string;
  resettingVault: string;
  resetFailed: string;
  cancel: string;

  // Storage & Cache Cleaner
  storageSectionTitle: string;
  storageSectionSubtitle: string;
  browserEstimateLabel: string;
  browserEstimateUnavailable: string;
  usedOfQuota: (used: string, quota: string) => string;
  imageStudioStoreTitle: string;
  imageStudioStoreMeta: (count: number, size: string) => string;
  tempMediaStoreTitle: string;
  tempMediaStoreMeta: (count: number, size: string) => string;
  clearImageHistoryBtn: string;
  clearTempMediaBtn: string;
  clearingBtn: string;
  clearImageConfirmTitle: string;
  clearImageConfirmDesc: string;
  clearTempConfirmTitle: string;
  clearTempConfirmDesc: string;
  clearedItemsOk: (count: number) => string;
  storageProtectionNotice: string;
  refreshStorageBtn: string;
};

export function getVaultUiStrings(locale: string): VaultUiStrings {
  const lower = (locale || "en").trim().toLowerCase();

  if (lower.startsWith("ar")) {
    return {
      vaultSecurityTitle: "أمان الخزنة ومفتاح الاسترداد",
      vaultSecuritySubtitleUnlocked: "مفتوحة · تشفير صفري المعرفة v2",
      vaultSecuritySubtitleLocked: "الخزنة مقفلة — أدخل مفتاح الاسترداد",
      vaultSecuritySubtitleInit: "تفعيل مفتاح الاسترداد التلقائي",

      statusLabel: "حالة الخزنة",
      statusUnlockedV2: "مفتوحة · v2 صفرية المعرفة",
      statusLockedV2: "مقفلة · تحتاج مفتاح الاسترداد",
      statusLockedLegacy: "مقفلة · سجل قديم (v1)",
      statusInitializing: "جارٍ التهيئة...",
      recoveryKeyLabel: "مفتاح الاسترداد الخاص بحسابك",
      recoveryKeyMissingLocal: "افتح الخزنة لعرض مفتاح الاسترداد على هذا الجهاز.",
      revealKey: "إظهار",
      hideKey: "إخفاء",
      copyKey: "نسخ مفتاح الاسترداد",
      copiedKey: "تم النسخ",
      downloadBackup: "تنزيل نسخة احتياطية .txt",
      rotateKeyBtn: "تدوير مفتاح الاسترداد",
      rotatingKey: "جارٍ التدوير وإعادة التشفير...",
      rotateConfirmTitle: "تدوير مفتاح الاسترداد؟",
      rotateConfirmDesc:
        "سيتم إنشاء مفتاح استرداد جديد وإعادة تشفير جميع مفاتيح API المفتوحة حالياً في حسابك. سيصبح المفتاح القديم غير صالح.",
      rotateConfirmBtn: "تدوير المفتاح",
      rotateSuccess: (count) =>
        `تم إنشاء مفتاح استرداد جديد وإعادة تشفير ${count} مفتاح بنجاح.`,
      rotateFailed: "تعذّر تدوير مفتاح الاسترداد. حاول مرة أخرى.",
      vaultSecurityNote:
        "لا تستطيع YFactory رؤية هذا المفتاح أو استعادته. احفظه في مدير كلمات المرور أو ملاحظاتك لتتمكن من استعادة مفاتيح API عند مسح بيانات المتصفح أو تبديل الجهاز.",

      saveSheetTitle: "احفظ مفتاح الاسترداد الخاص بك",
      saveSheetSubtitle: "تشفير صفري المعرفة · خاص بحسابك فقط",
      saveSheetNote:
        "لا تستطيع YFactory رؤية هذا المفتاح أو استعادته. احفظه في مدير كلمات المرور أو ملاحظاتك لتتمكن من استعادة مفاتيح API إذا مسحت بيانات المتصفح أو بدّلت جهازك.",
      saveToPasswordManagerDone: "حفظ في مدير كلمات المرور / تم",
      passwordManagerSaved: "تم الحفظ والإغلاق.",
      backupDownloaded: "تم تنزيل ملف النسخة الاحتياطية .txt.",

      lockedBannerTitle: "الخزنة مقفلة",
      lockedBannerDesc: (count) =>
        `مفاتيح API الخاصة بك (${count}) محفوظة ومشفّرة بأمان، لكن بيانات هذا المتصفح ممسوحة أو أنك على جهاز جديد. افتح الخزنة بمفتاح الاسترداد.`,
      lockedBannerLegacyDesc: (count) =>
        `توجد ${count} مفاتيح مشفّرة بنسخة قديمة (v1) قبل تفعيل مفاتيح الاسترداد ولم يعد مفتاح الجهاز موجوداً. يمكنك إعادة تعيين الخزنة لإضافة مفاتيح جديدة بأمان.`,
      unlockVaultBtn: "فتح الخزنة",
      unlockSheetTitle: "فتح خزنة مفاتيح API",
      unlockSheetSubtitle: "استخدم الملء التلقائي لمدير كلمات المرور أو الصق مفتاح الاسترداد",
      unlockInputLabel: "مفتاح الاسترداد",
      unlockInputPlaceholder: "YF-XXXX-XXXX-XXXX-...",
      unlockSubmitBtn: "فتح الخزنة",
      unlockingBtn: "جارٍ التحقق وفتح الخزنة...",
      unlockSuccess: "تم فتح الخزنة واستعادة جميع مفاتيحك بنجاح.",
      errInvalidFormat:
        "صيغة مفتاح الاسترداد غير صالحة. تأكد من لصق المفتاح كاملاً (يبدأ بـ YF-).",
      errWrongKey:
        "مفتاح الاسترداد غير مطابق لهذا الحساب. تحقق من المفتاح المحفوظ وحاول مجدداً.",
      errLegacyV1:
        "تم تشفير هذه المفاتيح بنسخة قديمة (v1) قبل وجود مفاتيح الاسترداد، وفُقد مفتاح الجهاز المحلي. استخدم «إعادة تعيين الخزنة» أدناه لبدء خزنة v2 جديدة بمفتاح استرداد.",
      errGeneric: "تعذّر فتح الخزنة حالياً. حاول مرة أخرى.",

      lostKeyPrompt: "فقدت مفتاح الاسترداد؟",
      resetVaultBtn: "إعادة تعيين الخزنة",
      resetConfirmTitle: "إعادة تعيين الخزنة بالكامل؟",
      resetConfirmDesc:
        "سيؤدي هذا إلى حذف مستندات المفاتيح المشفّرة غير القابلة للقراءة من Firestore، وإنشاء خزنة v2 جديدة ومفتاح استرداد جديد فوراً لتتمكن من إضافة مفاتيحك من جديد.",
      resetConfirmAction: "نعم، أعد تعيين الخزنة",
      resettingVault: "جارٍ إعادة التعيين...",
      resetFailed: "تعذّرت إعادة تعيين الخزنة. حاول مرة أخرى.",
      cancel: "إلغاء",

      storageSectionTitle: "التخزين والذاكرة المؤقتة",
      storageSectionSubtitle: "تنظيف الوسائط الثقيلة دون المساس بمفاتيحك",
      browserEstimateLabel: "مساحة المتصفح المستخدمة (تقريبياً)",
      browserEstimateUnavailable: "تقدير مساحة المتصفح غير متاح في هذا المتصفح.",
      usedOfQuota: (used, quota) => `${used} مستخدمة من ${quota}`,
      imageStudioStoreTitle: "سجل استوديو الصور",
      imageStudioStoreMeta: (count, size) => `${count} صورة · ${size}`,
      tempMediaStoreTitle: "الوسائط المؤقتة وذاكرة الفيديو",
      tempMediaStoreMeta: (count, size) => `${count} عنصر · ${size}`,
      clearImageHistoryBtn: "مسح سجل استوديو الصور",
      clearTempMediaBtn: "مسح الوسائط المؤقتة وذاكرة الفيديو",
      clearingBtn: "جارٍ التنظيف...",
      clearImageConfirmTitle: "مسح سجل استوديو الصور؟",
      clearImageConfirmDesc:
        "سيتم حذف الصور المخزنة محلياً في استوديو الصور من هذا الجهاز فقط. لن يتأثر حسابك أو مفاتيح API أو مفتاح الاسترداد.",
      clearTempConfirmTitle: "مسح الوسائط المؤقتة وذاكرة الفيديو؟",
      clearTempConfirmDesc:
        "سيتم حذف ملفات الوسائط المؤقتة وذاكرة التخزين المؤقت للفيديو واللصق. لن يتأثر حسابك أو مفاتيح API أو مفتاح الاسترداد.",
      clearedItemsOk: (count) => `تم مسح ${count} عنصر بنجاح مع الحفاظ الكامل على الخزنة.`,
      storageProtectionNotice:
        "مسح الوسائط من هنا لا يزيل أبداً مفاتيح API أو مفتاح الاسترداد أو حسابك.",
      refreshStorageBtn: "تحديث",
    };
  }

  if (lower.startsWith("fr")) {
    return {
      vaultSecurityTitle: "Sécurité du coffre",
      vaultSecuritySubtitleUnlocked: "Déverrouillé · v2 Zero-Knowledge",
      vaultSecuritySubtitleLocked: "Coffre verrouillé — clé de récupération requise",
      vaultSecuritySubtitleInit: "Initialiser votre clé de récupération",

      statusLabel: "État du coffre",
      statusUnlockedV2: "Déverrouillé · v2 Zero-Knowledge",
      statusLockedV2: "Verrouillé · Clé requise",
      statusLockedLegacy: "Verrouillé · Ancien format (v1)",
      statusInitializing: "Initialisation...",
      recoveryKeyLabel: "Clé de récupération du compte",
      recoveryKeyMissingLocal: "Déverrouillez le coffre pour afficher la clé sur cet appareil.",
      revealKey: "Afficher",
      hideKey: "Masquer",
      copyKey: "Copier la clé",
      copiedKey: "Copiée",
      downloadBackup: "Télécharger la sauvegarde .txt",
      rotateKeyBtn: "Renouveler la clé de récupération",
      rotatingKey: "Renouvellement et rechiffrement...",
      rotateConfirmTitle: "Renouveler la clé de récupération ?",
      rotateConfirmDesc:
        "Une nouvelle clé sera générée et toutes vos clés API actuellement déverrouillées seront rechiffrées. L'ancienne clé ne fonctionnera plus.",
      rotateConfirmBtn: "Renouveler",
      rotateSuccess: (count) =>
        `Nouvelle clé générée et ${count} clé(s) rechiffrée(s) avec succès.`,
      rotateFailed: "Impossible de renouveler la clé de récupération.",
      vaultSecurityNote:
        "YFactory ne peut ni voir ni récupérer cette clé. Enregistrez-la dans votre gestionnaire de mots de passe ou vos notes pour restaurer vos clés API si vous effacez les données du navigateur ou changez d'appareil.",

      saveSheetTitle: "Enregistrez votre clé de récupération",
      saveSheetSubtitle: "Chiffrement Zero-Knowledge · Propre à votre compte",
      saveSheetNote:
        "YFactory ne peut ni voir ni récupérer cette clé. Enregistrez-la dans votre gestionnaire de mots de passe ou vos notes afin de restaurer vos clés API si vous effacez les données du navigateur ou changez d'appareil.",
      saveToPasswordManagerDone: "Enregistrer dans le gestionnaire / Terminé",
      passwordManagerSaved: "Enregistré.",
      backupDownloaded: "Sauvegarde .txt téléchargée.",

      lockedBannerTitle: "Coffre verrouillé",
      lockedBannerDesc: (count) =>
        `Vos clés API (${count}) sont conservées chiffrées, mais la clé locale du navigateur est absente. Déverrouillez le coffre avec votre clé de récupération.`,
      lockedBannerLegacyDesc: (count) =>
        `${count} clé(s) ont été chiffrées avec l'ancien format v1 avant l'introduction des clés de récupération et la clé locale a été effacée. Réinitialisez le coffre pour ajouter de nouvelles clés.`,
      unlockVaultBtn: "Déverrouiller",
      unlockSheetTitle: "Déverrouiller le coffre",
      unlockSheetSubtitle:
        "Remplissez automatiquement via votre gestionnaire de mots de passe ou collez votre clé",
      unlockInputLabel: "Clé de récupération",
      unlockInputPlaceholder: "YF-XXXX-XXXX-XXXX-...",
      unlockSubmitBtn: "Déverrouiller le coffre",
      unlockingBtn: "Vérification en cours...",
      unlockSuccess: "Coffre déverrouillé et clés API restaurées.",
      errInvalidFormat:
        "Format de clé invalide. Vérifiez que la clé complète (commençant par YF-) est collée.",
      errWrongKey:
        "Cette clé de récupération ne correspond pas à ce compte. Vérifiez votre sauvegarde.",
      errLegacyV1:
        "Ces clés ont été créées avant les clés de récupération (v1) et la clé locale du navigateur a été effacée. Utilisez « Réinitialiser le coffre » ci-dessous pour repartir sur un coffre v2 sécurisé.",
      errGeneric: "Impossible de déverrouiller le coffre. Veuillez réessayer.",

      lostKeyPrompt: "Clé de récupération perdue ?",
      resetVaultBtn: "Réinitialiser le coffre",
      resetConfirmTitle: "Réinitialiser le coffre ?",
      resetConfirmDesc:
        "Les clés chiffrées illisibles dans Firestore seront supprimées afin d'initialiser un nouveau coffre v2 avec une nouvelle clé de récupération.",
      resetConfirmAction: "Réinitialiser le coffre",
      resettingVault: "Réinitialisation...",
      resetFailed: "Impossible de réinitialiser le coffre.",
      cancel: "Annuler",

      storageSectionTitle: "Stockage et cache",
      storageSectionSubtitle: "Libérer l'espace média sans toucher à vos clés",
      browserEstimateLabel: "Estimation du stockage navigateur",
      browserEstimateUnavailable:
        "L'estimation du stockage n'est pas disponible sur ce navigateur.",
      usedOfQuota: (used, quota) => `${used} utilisés sur ${quota}`,
      imageStudioStoreTitle: "Historique Image Studio",
      imageStudioStoreMeta: (count, size) => `${count} image(s) · ${size}`,
      tempMediaStoreTitle: "Cache média temporaire et vidéo",
      tempMediaStoreMeta: (count, size) => `${count} élément(s) · ${size}`,
      clearImageHistoryBtn: "Vider l'historique Image Studio",
      clearTempMediaBtn: "Vider le cache média et vidéo",
      clearingBtn: "Nettoyage...",
      clearImageConfirmTitle: "Vider l'historique Image Studio ?",
      clearImageConfirmDesc:
        "Supprime uniquement les images locales d'Image Studio sur cet appareil. Vos clés API, votre clé de récupération et votre compte restent intacts.",
      clearTempConfirmTitle: "Vider le cache média et vidéo ?",
      clearTempConfirmDesc:
        "Supprime uniquement les fichiers médias temporaires locaux. Vos clés API, votre clé de récupération et votre compte restent intacts.",
      clearedItemsOk: (count) =>
        `${count} élément(s) supprimé(s). Votre coffre et vos clés sont intacts.`,
      storageProtectionNotice:
        "Effacer les médias ici ne supprime jamais vos clés API, votre clé de récupération ni votre compte.",
      refreshStorageBtn: "Actualiser",
    };
  }

  return {
    vaultSecurityTitle: "Vault Security",
    vaultSecuritySubtitleUnlocked: "Unlocked · v2 Zero-Knowledge",
    vaultSecuritySubtitleLocked: "Vault locked — Recovery Key required",
    vaultSecuritySubtitleInit: "Set up automatic Recovery Key",

    statusLabel: "Vault status",
    statusUnlockedV2: "Unlocked · v2 Zero-Knowledge",
    statusLockedV2: "Locked · Recovery Key needed",
    statusLockedLegacy: "Locked · Legacy v1 vault",
    statusInitializing: "Initializing...",
    recoveryKeyLabel: "Your Account Recovery Key",
    recoveryKeyMissingLocal: "Unlock your vault to view your Recovery Key on this device.",
    revealKey: "Reveal",
    hideKey: "Hide",
    copyKey: "Copy Recovery Key",
    copiedKey: "Copied",
    downloadBackup: "Download .txt Backup",
    rotateKeyBtn: "Rotate Recovery Key",
    rotatingKey: "Rotating & re-encrypting...",
    rotateConfirmTitle: "Rotate Recovery Key?",
    rotateConfirmDesc:
      "This generates a fresh Recovery Key and re-encrypts all currently unlocked API keys in Firestore. Your previous Recovery Key will stop working.",
    rotateConfirmBtn: "Rotate Key",
    rotateSuccess: (count) =>
      `New Recovery Key generated and ${count} key(s) re-encrypted cleanly.`,
    rotateFailed: "Could not rotate Recovery Key. Please try again.",
    vaultSecurityNote:
      "YFactory cannot see or recover this key. Save it in your password manager or notes so you can restore your API keys if you clear browser data or switch devices.",

    saveSheetTitle: "Save Your Recovery Key",
    saveSheetSubtitle: "Zero-Knowledge v2 · Unique to your account",
    saveSheetNote:
      "YFactory cannot see or recover this key. Save it in your password manager or notes so you can restore your API keys if you clear browser data or switch devices.",
    saveToPasswordManagerDone: "Save to Password Manager / Done",
    passwordManagerSaved: "Saved.",
    backupDownloaded: "Recovery Key .txt backup downloaded.",

    lockedBannerTitle: "Vault Locked",
    lockedBannerDesc: (count) =>
      `Your ${count} encrypted API key(s) are safe in Firestore, but this browser's local key is missing. Unlock with your Recovery Key to restore access.`,
    lockedBannerLegacyDesc: (count) =>
      `${count} key(s) were encrypted under legacy v1 before Recovery Keys existed, and the device key was cleared. Reset Vault to start a fresh v2 vault with a Recovery Key.`,
    unlockVaultBtn: "Unlock Vault",
    unlockSheetTitle: "Unlock Your Vault",
    unlockSheetSubtitle:
      "Autofill from your password manager in 1 tap or paste your Recovery Key",
    unlockInputLabel: "Recovery Key",
    unlockInputPlaceholder: "YF-XXXX-XXXX-XXXX-...",
    unlockSubmitBtn: "Unlock Vault",
    unlockingBtn: "Verifying & unlocking...",
    unlockSuccess: "Vault unlocked — all provider keys restored.",
    errInvalidFormat:
      "Invalid Recovery Key format. Paste the full key starting with YF-.",
    errWrongKey:
      "That Recovery Key does not match this account. Check your saved key and try again.",
    errLegacyV1:
      "These keys were created under legacy v1 before Recovery Keys existed, and the local device key was cleared. Use Reset Vault below to clear unreadable records and create a new v2 vault.",
    errGeneric: "Could not unlock vault right now. Please try again.",

    lostKeyPrompt: "Lost Recovery Key?",
    resetVaultBtn: "Reset Vault",
    resetConfirmTitle: "Reset Vault?",
    resetConfirmDesc:
      "Unreadable encrypted key entries in Firestore will be permanently cleared so you can add fresh API keys under a new v2 vault and Recovery Key.",
    resetConfirmAction: "Reset Vault",
    resettingVault: "Resetting vault...",
    resetFailed: "Could not reset vault. Please try again.",
    cancel: "Cancel",

    storageSectionTitle: "Storage & Cache",
    storageSectionSubtitle: "Clear heavy local media without touching your API keys",
    browserEstimateLabel: "Browser storage estimate",
    browserEstimateUnavailable: "Browser storage estimate is unavailable in this browser.",
    usedOfQuota: (used, quota) => `${used} used of ${quota}`,
    imageStudioStoreTitle: "Image Studio History",
    imageStudioStoreMeta: (count, size) => `${count} image(s) · ${size}`,
    tempMediaStoreTitle: "Temporary Media & Video Cache",
    tempMediaStoreMeta: (count, size) => `${count} item(s) · ${size}`,
    clearImageHistoryBtn: "Clear Image Studio History",
    clearTempMediaBtn: "Clear Temporary Media & Video Cache",
    clearingBtn: "Clearing...",
    clearImageConfirmTitle: "Clear Image Studio History?",
    clearImageConfirmDesc:
      "Removes locally cached Image Studio images from this device. Your API keys, Recovery Key, and account are never touched.",
    clearTempConfirmTitle: "Clear Temporary Media & Video Cache?",
    clearTempConfirmDesc:
      "Removes temporary media, video, and pasted-content caches on this device. Your API keys, Recovery Key, and account are never touched.",
    clearedItemsOk: (count) =>
      `Cleared ${count} item(s). Your API keys and Recovery Key remain protected.`,
    storageProtectionNotice:
      "Clearing media here never removes your API keys, Recovery Key, or account.",
    refreshStorageBtn: "Refresh",
  };
}
