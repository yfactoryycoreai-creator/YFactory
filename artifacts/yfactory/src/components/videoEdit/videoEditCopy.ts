import type {
  TextOverlayAnimation,
  TextOverlayBgStyle,
  VideoEditFilter,
} from "@/lib/videoEdit";

export type VideoEditStudioCopy = {
  studioTitlePlaceholder: string;
  close: string;
  undo: string;
  redo: string;
  exportBtn: string;
  play: string;
  pause: string;
  emptyStageTitle: string;
  emptyStageSub: string;
  addMediaFirst: string;
  trackVideo: string;
  trackText: string;
  trackAudio: string;
  zoomIn: string;
  zoomOut: string;
  toolAddMedia: string;
  toolSplit: string;
  toolTrim: string;
  toolSpeed: string;
  toolText: string;
  toolFilter: string;
  toolAudio: string;
  toolMoveLeft: string;
  toolMoveRight: string;
  toolDuplicate: string;
  toolDelete: string;
  trimSheetTitle: string;
  trimStartLabel: string;
  trimEndLabel: string;
  trimDurationLabel: (sec: string) => string;
  speedSheetTitle: string;
  speedNote: string;
  textSheetTitleAdd: string;
  textSheetTitleEdit: string;
  textPlaceholder: string;
  textBgStyle: string;
  textAnimation: string;
  textColor: string;
  textPositionY: string;
  textSize: string;
  textDuration: string;
  textAddBtn: string;
  textSaveBtn: string;
  filterSheetTitle: string;
  fitModeLabel: string;
  fitCover: string;
  fitContain: string;
  audioSheetTitle: string;
  audioImportBtn: string;
  audioSfxSoonBtn: string;
  audioSfxSoonHint: string;
  audioClipVolume: string;
  audioMute: string;
  audioUnmute: string;
  audioNoSelection: string;
  exportSheetTitle: string;
  exportQuality720: string;
  exportQuality1080: string;
  exportStartBtn: string;
  renderingLabel: (pct: number) => string;
  cancelExport: string;
  exportErrorGeneric: string;
  exportDetailDuration: (s: string) => string;
  exportDetailResolution: (w: number, h: number) => string;
  unsavedTitle: string;
  unsavedBody: string;
  unsavedKeepEditing: string;
  unsavedDiscard: string;
  splitHint: string;
  filters: Record<VideoEditFilter, string>;
  bgStyles: Record<TextOverlayBgStyle, string>;
  animations: Record<TextOverlayAnimation, string>;
  // Chat summary card & quick launch
  openStudioQuickBtn: string;
  summaryCardBadge: string;
  summaryCardOpenBtn: string;
  summaryClipsCount: (n: number) => string;
  summaryOverlaysCount: (n: number) => string;
  summaryFilterLabel: string;
  summarySpeedLabel: string;
  summaryInvalidTitle: string;
  summaryInvalidSub: string;
  // Inline AI-Edited Video Player Card
  inlinePlayerBadge: string;
  inlineWhatEdited: string;
  inlineExportBtn: string;
  inlineFineTuneBtn: string;
  inlineAudioMuted: string;
  inlineAudioVolume: (pct: number) => string;
  inlineNoMediaHint: string;
  inlineTrimSummary: (start: string, end: string) => string;
  inlineSplitSummary: (at: string) => string;
};

export function getVideoEditCopy(locale: string): VideoEditStudioCopy {
  const lower = locale.toLowerCase();
  if (lower.startsWith("ar")) {
    return {
      studioTitlePlaceholder: "مشروع مونتاج",
      close: "إغلاق",
      undo: "تراجع",
      redo: "إعادة",
      exportBtn: "تصدير",
      play: "تشغيل",
      pause: "إيقاف مؤقت",
      emptyStageTitle: "ابدأ المونتاج محلياً في المتصفح",
      emptyStageSub: "أضف مقاطع فيديو أو صور من جهازك، أو استورد مشاهد فيديو بالكود.",
      addMediaFirst: "إضافة فيديو أو صورة",
      trackVideo: "الفيديو",
      trackText: "النصوص",
      trackAudio: "الصوت",
      zoomIn: "تكبير",
      zoomOut: "تصغير",
      toolAddMedia: "وسائط +",
      toolSplit: "تقسيم",
      toolTrim: "قص",
      toolSpeed: "السرعة",
      toolText: "نص",
      toolFilter: "فلتر",
      toolAudio: "صوت",
      toolMoveLeft: "تقديم",
      toolMoveRight: "تأخير",
      toolDuplicate: "تكرار",
      toolDelete: "حذف",
      trimSheetTitle: "قص المقطع",
      trimStartLabel: "البداية",
      trimEndLabel: "النهاية",
      trimDurationLabel: (sec) => `المدة الناتجة: ${sec} ث`,
      speedSheetTitle: "سرعة التشغيل",
      speedNote: "تُحدّث السرعة مدة المقطع تلقائياً على الخط الزمني.",
      textSheetTitleAdd: "إضافة نص",
      textSheetTitleEdit: "تعديل النص",
      textPlaceholder: "اكتب العنوان أو التعليق هنا...",
      textBgStyle: "خلفية النص",
      textAnimation: "الحركة",
      textColor: "اللون",
      textPositionY: "الموضع الرأسي",
      textSize: "حجم الخط",
      textDuration: "المدة (ث)",
      textAddBtn: "إضافة للخط الزمني",
      textSaveBtn: "حفظ التعديلات",
      filterSheetTitle: "الفلاتر والإطار",
      fitModeLabel: "ملاءمة الإطار",
      fitCover: "ملء الإطار",
      fitContain: "احتواء كامل",
      audioSheetTitle: "الصوت والمؤثرات",
      audioImportBtn: "استيراد ملف صوتي من الجهاز",
      audioSfxSoonBtn: "مكتبة المؤثرات SFX · قريباً",
      audioSfxSoonHint: "تصفح +5M مؤثر صوتي مجاني سيصل في المرحلة القادمة.",
      audioClipVolume: "مستوى الصوت",
      audioMute: "كتم الصوت",
      audioUnmute: "إلغاء الكتم",
      audioNoSelection: "اختر مقطع فيديو أو صوت لضبط مستوى الصوت.",
      exportSheetTitle: "تصدير الفيديو",
      exportQuality720: "720p سريع",
      exportQuality1080: "1080p HD",
      exportStartBtn: "بدء التصدير المحلي",
      renderingLabel: (pct) => `جارٍ التصدير... ${pct}%`,
      cancelExport: "إلغاء",
      exportErrorGeneric: "تعذر تصدير الفيديو على هذا المتصفح.",
      exportDetailDuration: (s) => `المدة: ${s}`,
      exportDetailResolution: (w, h) => `الدقة: ${w}×${h}`,
      unsavedTitle: "تغييرات غير محفوظة",
      unsavedBody: "هل تريد إغلاق استوديو المونتاج وتجاهل التعديلات الحالية؟",
      unsavedKeepEditing: "متابعة التعديل",
      unsavedDiscard: "إغلاق وتجاهل",
      splitHint: "حرّك المؤشر الذهبي داخل المقطع المحدد لتقسيمه.",
      filters: {
        none: "أصلي",
        cinematic: "سينمائي",
        "warm-gold": "ذهبي دافئ",
        noir: "أبيض وأسود",
        vivid: "حيوي",
        cool: "بارد",
      },
      bgStyles: {
        none: "بدون",
        pill: "كبسولة",
        box: "صندوق",
      },
      animations: {
        none: "ثابت",
        fade: "تلاشي",
        pop: "نبضة",
        "slide-up": "انزلاق للأعلى",
      },
      openStudioQuickBtn: "فتح استوديو المونتاج",
      summaryCardBadge: "خطة مونتاج بالذكاء الاصطناعي",
      summaryCardOpenBtn: "فتح في استوديو المونتاج",
      summaryClipsCount: (n) => `${n} مقاطع`,
      summaryOverlaysCount: (n) => `${n} نصوص`,
      summaryFilterLabel: "فلتر",
      summarySpeedLabel: "سرعة",
      summaryInvalidTitle: "تعذر قراءة أوامر المونتاج",
      summaryInvalidSub: "يمكنك فتح الاستوديو يدوياً وتطبيق التعديلات مباشرة.",
      inlinePlayerBadge: "مونتاج بالذكاء الاصطناعي",
      inlineWhatEdited: "تعديلات الذكاء الاصطناعي",
      inlineExportBtn: "تصدير الفيديو",
      inlineFineTuneBtn: "ضبط يدوي",
      inlineAudioMuted: "كتم الصوت",
      inlineAudioVolume: (pct) => `الصوت: ${pct}%`,
      inlineNoMediaHint: "أرفق فيديو أو صورة في المحادثة لمعاينة التعديلات مباشرة على ملفك.",
      inlineTrimSummary: (start, end) => `قص المقطع: ${start}ث ← ${end}ث`,
      inlineSplitSummary: (at) => `تقسيم عند ${at}ث`,
    };
  }

  if (lower.startsWith("fr")) {
    return {
      studioTitlePlaceholder: "Montage sans titre",
      close: "Fermer",
      undo: "Annuler",
      redo: "Rétablir",
      exportBtn: "Exporter",
      play: "Lire",
      pause: "Pause",
      emptyStageTitle: "Montez directement dans le navigateur",
      emptyStageSub: "Ajoutez des vidéos ou photos locales, ou importez une scène Code Video.",
      addMediaFirst: "Ajouter média",
      trackVideo: "Vidéo",
      trackText: "Texte",
      trackAudio: "Audio",
      zoomIn: "Zoom +",
      zoomOut: "Zoom -",
      toolAddMedia: "+ Média",
      toolSplit: "Scinder",
      toolTrim: "Rogner",
      toolSpeed: "Vitesse",
      toolText: "Texte",
      toolFilter: "Filtre",
      toolAudio: "Audio",
      toolMoveLeft: "Gauche",
      toolMoveRight: "Droite",
      toolDuplicate: "Dupliquer",
      toolDelete: "Supprimer",
      trimSheetTitle: "Rogner le clip",
      trimStartLabel: "Début",
      trimEndLabel: "Fin",
      trimDurationLabel: (sec) => `Durée : ${sec}s`,
      speedSheetTitle: "Vitesse de lecture",
      speedNote: "La durée du clip s’ajuste automatiquement sur la timeline.",
      textSheetTitleAdd: "Ajouter un texte",
      textSheetTitleEdit: "Modifier le texte",
      textPlaceholder: "Saisissez un titre ou sous-titre...",
      textBgStyle: "Fond",
      textAnimation: "Animation",
      textColor: "Couleur",
      textPositionY: "Position verticale",
      textSize: "Taille",
      textDuration: "Durée (s)",
      textAddBtn: "Ajouter sur la timeline",
      textSaveBtn: "Enregistrer",
      filterSheetTitle: "Filtres & cadrage",
      fitModeLabel: "Cadrage",
      fitCover: "Remplir",
      fitContain: "Ajuster",
      audioSheetTitle: "Audio & effets",
      audioImportBtn: "Importer un fichier audio",
      audioSfxSoonBtn: "Bibliothèque SFX · Bientôt",
      audioSfxSoonHint: "L’explorateur Openverse SFX arrive dans la prochaine étape.",
      audioClipVolume: "Volume",
      audioMute: "Couper le son",
      audioUnmute: "Activer le son",
      audioNoSelection: "Sélectionnez un clip vidéo ou audio pour régler le volume.",
      exportSheetTitle: "Exporter la vidéo",
      exportQuality720: "720p Rapide",
      exportQuality1080: "1080p HD",
      exportStartBtn: "Lancer l’export local",
      renderingLabel: (pct) => `Rendu... ${pct}%`,
      cancelExport: "Annuler",
      exportErrorGeneric: "Impossible d’exporter la vidéo sur ce navigateur.",
      exportDetailDuration: (s) => `Durée : ${s}`,
      exportDetailResolution: (w, h) => `Résolution : ${w}×${h}`,
      unsavedTitle: "Modifications non enregistrées",
      unsavedBody: "Fermer le studio et ignorer les modifications en cours ?",
      unsavedKeepEditing: "Continuer",
      unsavedDiscard: "Fermer",
      splitHint: "Placez la tête de lecture dorée à l’intérieur du clip sélectionné.",
      filters: {
        none: "Original",
        cinematic: "Cinématique",
        "warm-gold": "Or chaud",
        noir: "Noir",
        vivid: "Vif",
        cool: "Froid",
      },
      bgStyles: {
        none: "Aucun",
        pill: "Pilule",
        box: "Boîte",
      },
      animations: {
        none: "Aucune",
        fade: "Fondu",
        pop: "Pop",
        "slide-up": "Glisser haut",
      },
      openStudioQuickBtn: "Ouvrir Studio Vidéo",
      summaryCardBadge: "Plan de montage IA",
      summaryCardOpenBtn: "Ouvrir dans Video Edit Studio",
      summaryClipsCount: (n) => `${n} clip${n > 1 ? "s" : ""}`,
      summaryOverlaysCount: (n) => `${n} texte${n > 1 ? "s" : ""}`,
      summaryFilterLabel: "Filtre",
      summarySpeedLabel: "Vitesse",
      summaryInvalidTitle: "Plan de montage invalide",
      summaryInvalidSub: "Vous pouvez ouvrir le studio manuellement pour éditer.",
      inlinePlayerBadge: "Montage vidéo IA",
      inlineWhatEdited: "Ce que l’IA a modifié",
      inlineExportBtn: "Exporter la vidéo",
      inlineFineTuneBtn: "Ajuster manuellement",
      inlineAudioMuted: "Audio coupé",
      inlineAudioVolume: (pct) => `Volume : ${pct}%`,
      inlineNoMediaHint: "Joignez une vidéo ou photo dans le chat pour prévisualiser vos médias.",
      inlineTrimSummary: (start, end) => `Découpe : ${start}s → ${end}s`,
      inlineSplitSummary: (at) => `Scindé à ${at}s`,
    };
  }

  return {
    studioTitlePlaceholder: "Untitled Edit",
    close: "Close",
    undo: "Undo",
    redo: "Redo",
    exportBtn: "Export",
    play: "Play",
    pause: "Pause",
    emptyStageTitle: "Edit 100% locally in your browser",
    emptyStageSub: "Add videos or photos from your device, or hand off a Code Video scene.",
    addMediaFirst: "Add Video or Photo",
    trackVideo: "Video",
    trackText: "Text",
    trackAudio: "Audio",
    zoomIn: "Zoom in",
    zoomOut: "Zoom out",
    toolAddMedia: "+ Media",
    toolSplit: "Split",
    toolTrim: "Trim",
    toolSpeed: "Speed",
    toolText: "Text",
    toolFilter: "Filter",
    toolAudio: "Audio",
    toolMoveLeft: "Move ←",
    toolMoveRight: "Move →",
    toolDuplicate: "Duplicate",
    toolDelete: "Delete",
    trimSheetTitle: "Trim Clip",
    trimStartLabel: "Start",
    trimEndLabel: "End",
    trimDurationLabel: (sec) => `Output duration: ${sec}s`,
    speedSheetTitle: "Playback Speed",
    speedNote: "Changing speed automatically updates the clip duration on the timeline.",
    textSheetTitleAdd: "Add Text Overlay",
    textSheetTitleEdit: "Edit Text Overlay",
    textPlaceholder: "Write a title or caption...",
    textBgStyle: "Background",
    textAnimation: "Animation",
    textColor: "Color",
    textPositionY: "Vertical position",
    textSize: "Font size",
    textDuration: "Duration (s)",
    textAddBtn: "Add to Timeline",
    textSaveBtn: "Save Changes",
    filterSheetTitle: "Filters & Framing",
    fitModeLabel: "Frame Fit",
    fitCover: "Cover",
    fitContain: "Contain",
    audioSheetTitle: "Audio & SFX",
    audioImportBtn: "Import Local Audio Track",
    audioSfxSoonBtn: "SFX Library · Soon",
    audioSfxSoonHint: "Openverse 5M+ royalty-free SFX browser is coming next.",
    audioClipVolume: "Volume",
    audioMute: "Mute",
    audioUnmute: "Unmute",
    audioNoSelection: "Select a video or audio clip to adjust its volume.",
    exportSheetTitle: "Export Video",
    exportQuality720: "720p Fast",
    exportQuality1080: "1080p HD",
    exportStartBtn: "Render Video Locally",
    renderingLabel: (pct) => `Rendering... ${pct}%`,
    cancelExport: "Cancel",
    exportErrorGeneric: "Could not export video in this browser.",
    exportDetailDuration: (s) => `Duration: ${s}`,
    exportDetailResolution: (w, h) => `Resolution: ${w}×${h}`,
    unsavedTitle: "Unsaved changes",
    unsavedBody: "Close Video Edit Studio and discard your current timeline edits?",
    unsavedKeepEditing: "Keep Editing",
    unsavedDiscard: "Discard & Close",
    splitHint: "Move the golden playhead inside the selected clip to split it.",
    filters: {
      none: "Original",
      cinematic: "Cinematic",
      "warm-gold": "Warm Gold",
      noir: "Noir",
      vivid: "Vivid",
      cool: "Cool",
    },
    bgStyles: {
      none: "None",
      pill: "Pill",
      box: "Box",
    },
    animations: {
      none: "None",
      fade: "Fade",
      pop: "Pop",
      "slide-up": "Slide Up",
    },
    openStudioQuickBtn: "Open Video Studio",
    summaryCardBadge: "AI Video Edit Plan",
    summaryCardOpenBtn: "Open in Video Edit Studio",
    summaryClipsCount: (n) => `${n} clip${n === 1 ? "" : "s"}`,
    summaryOverlaysCount: (n) => `${n} text layer${n === 1 ? "" : "s"}`,
    summaryFilterLabel: "Filter",
    summarySpeedLabel: "Speed",
    summaryInvalidTitle: "Could not read video edit plan",
    summaryInvalidSub: "You can still open Video Edit Studio manually.",
    inlinePlayerBadge: "AI-Edited Video",
    inlineWhatEdited: "What the AI edited",
    inlineExportBtn: "Export Video",
    inlineFineTuneBtn: "Fine-tune manually",
    inlineAudioMuted: "Audio muted",
    inlineAudioVolume: (pct) => `Volume: ${pct}%`,
    inlineNoMediaHint: "Attach a video or photo in chat to preview edits directly on your media.",
    inlineTrimSummary: (start, end) => `Trimmed: ${start}s → ${end}s`,
    inlineSplitSummary: (at) => `Split at ${at}s`,
  };
}
