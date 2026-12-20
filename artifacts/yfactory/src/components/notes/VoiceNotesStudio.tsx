import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import { MobileSelect } from "@/components/ui/MobileSelect";
import {
  ArrowLeft,
  BookmarkPlus,
  Check,
  CheckCircle2,
  ClipboardPaste,
  Copy,
  Download,
  FileAudio,
  MessageSquarePlus,
  Mic,
  Search,
  Settings2,
  Square,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  AudioTranscriptionError,
  MAX_AUDIO_FILE_BYTES,
  createVoiceNote,
  deleteVoiceNote,
  exportNoteMarkdown,
  listTranscriptionProviders,
  listVoiceNotes,
  saveNoteHighlightsToMemory,
  searchVoiceNotes,
  summarizeTranscript,
  toggleActionItem,
  transcribeAudioFile,
  updateVoiceNote,
  type AudioLanguageHint,
  type SummarizerModelHint,
  type TranscriptionProviderOption,
  type VoiceNoteRecord,
} from "@/lib/notes";
import { useBackEntry } from "@/hooks/use-back-entry";
import { BACK_PRIORITY } from "@/lib/platform/backStack";

export type VoiceNotesStudioProps = {
  locale: string;
  refreshSignal?: number;
  activeModelHint?: SummarizerModelHint;
  onBack: () => void;
  onAskAiWithNote: (note: VoiceNoteRecord) => void;
  onOpenProviderCenter?: () => void;
  onNotesChanged?: (count: number) => void;
};

type ProgressStage = "idle" | "transcribing" | "summarizing" | "saved";
type FilterMode = "all" | "open_tasks";
type DetailTab = "summary" | "transcript";

function formatDuration(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function formatRelTime(ts: number, locale: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  const lower = locale.toLowerCase();
  const isAr = lower.startsWith("ar");
  const isFr = lower.startsWith("fr");
  if (diffSec < 60) return isAr ? "الآن" : isFr ? "À l’instant" : "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    return isAr ? `منذ ${diffMin} د` : isFr ? `il y a ${diffMin} min` : `${diffMin}m ago`;
  }
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) {
    return isAr ? `منذ ${diffHr} س` : isFr ? `il y a ${diffHr} h` : `${diffHr}h ago`;
  }
  const diffDay = Math.floor(diffHr / 24);
  return isAr ? `منذ ${diffDay} ي` : isFr ? `il y a ${diffDay} j` : `${diffDay}d ago`;
}

export default function VoiceNotesStudio({
  locale,
  refreshSignal = 0,
  activeModelHint,
  onBack,
  onAskAiWithNote,
  onOpenProviderCenter,
  onNotesChanged,
}: VoiceNotesStudioProps) {
  const lower = locale.toLowerCase();
  const isAr = lower.startsWith("ar");
  const isFr = lower.startsWith("fr");
  const dir = isAr ? "rtl" : "ltr";

  const tr = useCallback(
    (ar: string, fr: string, en: string) => (isAr ? ar : isFr ? fr : en),
    [isAr, isFr],
  );

  const [notes, setNotes] = useState<VoiceNoteRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<DetailTab>("summary");
  const [query, setQuery] = useState("");
  const [filterMode, setFilterMode] = useState<FilterMode>("all");
  const [languageHint, setLanguageHint] = useState<AudioLanguageHint>("auto");

  const [providers, setProviders] = useState<TranscriptionProviderOption[]>([]);
  const [selectedProviderId, setSelectedProviderId] = useState<string>("");

  const [stage, setStage] = useState<ProgressStage>("idle");
  const [statusError, setStatusError] = useState("");
  const [micNotice, setMicNotice] = useState("");
  const [toastMsg, setToastMsg] = useState("");

  // Live MediaRecorder state
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const recordingSecRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Paste text modal
  const [pasteOpen, setPasteOpen] = useState(false);
  useBackEntry(pasteOpen, () => setPasteOpen(false), {
    priority: BACK_PRIORITY.sheet,
    kind: "sheet",
  });
  useBackEntry(selectedId !== null, () => setSelectedId(null), {
    priority: BACK_PRIORITY.subView + 1,
    kind: "view",
  });
  const [pasteTitle, setPasteTitle] = useState("");
  const [pasteText, setPasteText] = useState("");

  // Editable transcript state
  const [editingTranscript, setEditingTranscript] = useState(false);
  const [draftTranscript, setDraftTranscript] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [memoryBusy, setMemoryBusy] = useState(false);
  const [copiedTranscript, setCopiedTranscript] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? "" : prev));
    }, 2800);
  }, []);

  const refreshNotes = useCallback(
    async (searchTerm = query, mode = filterMode) => {
      try {
        const all = await listVoiceNotes();
        onNotesChanged?.(all.length);
        if (searchTerm.trim() || mode === "open_tasks") {
          const hits = await searchVoiceNotes(searchTerm, {
            onlyOpenTasks: mode === "open_tasks",
          });
          setNotes(hits);
        } else {
          setNotes(all);
        }
      } catch {
        setNotes([]);
      } finally {
        setLoading(false);
      }
    },
    [query, filterMode, onNotesChanged],
  );

  const refreshProviders = useCallback(async () => {
    try {
      const list = await listTranscriptionProviders();
      setProviders(list);
      setSelectedProviderId((prev) => {
        if (prev && list.some((p) => p.id === prev)) return prev;
        return list[0]?.id ?? "";
      });
    } catch {
      setProviders([]);
    }
  }, []);

  useEffect(() => {
    void refreshProviders();
  }, [refreshProviders, refreshSignal]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void refreshNotes(query, filterMode);
    }, query.trim() ? 90 : 0);
    return () => window.clearTimeout(timer);
  }, [query, filterMode, refreshSignal, refreshNotes]);

  const stopRecordingTracks = useCallback(() => {
    if (recordTimerRef.current !== null) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
      mediaStreamRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopRecordingTracks();
      abortRef.current?.abort();
    };
  }, [stopRecordingTracks]);

  const selectedNote = useMemo(
    () => notes.find((n) => n.id === selectedId) ?? null,
    [notes, selectedId],
  );

  useEffect(() => {
    setEditingTranscript(false);
    setConfirmDeleteId(null);
    setDraftTranscript(selectedNote?.transcript ?? "");
  }, [selectedNote?.id, selectedNote?.transcript]);

  const processAudioBlob = useCallback(
    async (
      audio: File | Blob,
      sourceType: "recorded" | "imported",
      fileName?: string,
      durationSec?: number,
    ) => {
      setStatusError("");
      setMicNotice("");

      if (audio.size > MAX_AUDIO_FILE_BYTES) {
        setStatusError(
          tr(
            "حجم الملف يتجاوز الحد الآمن (20 ميجابايت). قصّر التسجيل أو اضغطه أولاً.",
            "Le fichier dépasse la limite de 20 Mo. Compressez ou découpez l’audio.",
            "Audio file exceeds the 20 MB client limit. Please trim or compress it first.",
          ),
        );
        return;
      }

      if (providers.length === 0) {
        setStatusError(
          tr(
            "لا يوجد مفتاح API متوافق للتفريغ. أضف مفتاح Groq أو Gemini أو OpenAI من مركز المزوّدين.",
            "Aucune clé API compatible trouvée. Ajoutez une clé Groq, Gemini ou OpenAI dans le Centre des fournisseurs.",
            "No compatible BYOK key found. Add a Groq, Gemini, or OpenAI key in Provider Center.",
          ),
        );
        return;
      }

      const controller = new AbortController();
      abortRef.current = controller;
      setStage("transcribing");

      try {
        const tx = await transcribeAudioFile({
          audio,
          language: languageHint,
          preferredProviderId: selectedProviderId || undefined,
          signal: controller.signal,
        });

        setStage("summarizing");
        const structured = await summarizeTranscript({
          transcript: tx.transcript,
          language: tx.detectedLanguage,
          modelHint: activeModelHint,
          signal: controller.signal,
        });

        const saved = await createVoiceNote({
          title: structured.title,
          sourceType,
          fileName,
          durationSec,
          language: tx.detectedLanguage,
          transcript: tx.transcript,
          summary: structured.summary,
          keyPoints: structured.keyPoints,
          decisions: structured.decisions,
          actionItems: structured.actionItems,
          tags: structured.tags,
          providerUsed: tx.providerUsed,
          savedToMemory: false,
        });

        setStage("saved");
        await refreshNotes("", filterMode);
        setQuery("");
        setSelectedId(saved.id);
        setDetailTab("summary");
        showToast(
          tr(
            "تم حفظ الملاحظة أوفلاين بنجاح.",
            "Note enregistrée hors ligne.",
            "Voice note saved offline.",
          ),
        );
        window.setTimeout(() => {
          setStage((prev) => (prev === "saved" ? "idle" : prev));
        }, 1600);
      } catch (err) {
        if (
          controller.signal.aborted ||
          (err instanceof AudioTranscriptionError && err.code === "aborted")
        ) {
          setStage("idle");
          showToast(tr("تم الإلغاء.", "Annulé.", "Cancelled."));
          return;
        }
        setStage("idle");
        setStatusError(
          err instanceof Error
            ? err.message
            : tr(
                "تعذّر تفريغ الملف الصوتي.",
                "Impossible de transcrire l’audio.",
                "Failed to transcribe audio.",
              ),
        );
      } finally {
        abortRef.current = null;
      }
    },
    [
      providers.length,
      languageHint,
      selectedProviderId,
      activeModelHint,
      filterMode,
      refreshNotes,
      showToast,
      tr,
    ],
  );

  const handleToggleRecord = useCallback(async () => {
    setStatusError("");
    setMicNotice("");

    if (isRecording) {
      try {
        mediaRecorderRef.current?.stop();
      } catch {
        setIsRecording(false);
        stopRecordingTracks();
      }
      return;
    }

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== "function" ||
      typeof MediaRecorder === "undefined"
    ) {
      setMicNotice(
        tr(
          "الميكروفون غير متاح داخل هذا المتصفح. استخدم زر «استيراد ملف صوتي» لتحويل أي تسجيل أو رسالة واتساب.",
          "Le micro n’est pas disponible dans cette WebView. Utilisez « Importer audio » pour vos enregistrements.",
          "Live microphone is unavailable in this WebView. Use 1-tap “Import Audio” for recordings or WhatsApp voice notes.",
        ),
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      recordedChunksRef.current = [];

      const mimeCandidates = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4",
        "audio/ogg",
      ];
      const supportedMime = mimeCandidates.find((m) =>
        typeof MediaRecorder.isTypeSupported === "function"
          ? MediaRecorder.isTypeSupported(m)
          : false,
      );

      const recorder = supportedMime
        ? new MediaRecorder(stream, { mimeType: supportedMime })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recordedChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const duration = recordingSecRef.current;
        const mime = recorder.mimeType || supportedMime || "audio/webm";
        const blob = new Blob(recordedChunksRef.current, { type: mime });
        recordedChunksRef.current = [];
        setIsRecording(false);
        setRecordingSec(0);
        recordingSecRef.current = 0;
        stopRecordingTracks();
        if (blob.size > 0) {
          void processAudioBlob(blob, "recorded", undefined, duration);
        }
      };

      mediaRecorderRef.current = recorder;
      recordingSecRef.current = 0;
      setRecordingSec(0);
      setIsRecording(true);
      recorder.start(500);

      recordTimerRef.current = window.setInterval(() => {
        recordingSecRef.current += 1;
        setRecordingSec(recordingSecRef.current);
      }, 1000);
    } catch {
      stopRecordingTracks();
      setIsRecording(false);
      setMicNotice(
        tr(
          "تم رفض إذن الميكروفون أو لا يدعمه التطبيق حالياً. اضغط «استيراد ملف صوتي» لاختيار تسجيل أو رسالة صوتية (.mp3, .m4a, .ogg, .opus, .wav).",
          "Permission micro refusée ou indisponible. Appuyez sur « Importer audio » (.mp3, .m4a, .ogg, .opus, .wav).",
          "Mic permission denied or unavailable on this Android WebView. Tap “Import Audio” to transcribe recordings or WhatsApp voice notes (.mp3, .m4a, .ogg, .opus, .wav).",
        ),
      );
    }
  }, [isRecording, processAudioBlob, stopRecordingTracks, tr]);

  const handleImportFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    void processAudioBlob(file, "imported", file.name);
  };

  const handlePasteSubmit = async () => {
    const text = pasteText.trim();
    if (!text) return;
    setPasteOpen(false);
    setStatusError("");
    const controller = new AbortController();
    abortRef.current = controller;
    setStage("summarizing");
    try {
      const structured = await summarizeTranscript({
        transcript: text,
        language: languageHint,
        modelHint: activeModelHint,
        signal: controller.signal,
      });
      const saved = await createVoiceNote({
        title: pasteTitle.trim() || structured.title,
        sourceType: "pasted",
        language: languageHint,
        transcript: text,
        summary: structured.summary,
        keyPoints: structured.keyPoints,
        decisions: structured.decisions,
        actionItems: structured.actionItems,
        tags: structured.tags,
        providerUsed: structured.providerUsed,
        savedToMemory: false,
      });
      setPasteTitle("");
      setPasteText("");
      setStage("saved");
      await refreshNotes("", filterMode);
      setSelectedId(saved.id);
      setDetailTab("summary");
      showToast(tr("تم تلخيص النص وحفظه.", "Texte résumé et enregistré.", "Text summarized & saved offline."));
      window.setTimeout(() => {
        setStage((prev) => (prev === "saved" ? "idle" : prev));
      }, 1500);
    } catch (err) {
      if (controller.signal.aborted) {
        setStage("idle");
        return;
      }
      setStage("idle");
      setStatusError(
        err instanceof Error
          ? err.message
          : tr("تعذّر تلخيص النص.", "Échec du résumé.", "Failed to summarize text."),
      );
    } finally {
      abortRef.current = null;
    }
  };

  const handleToggleTask = async (noteId: string, itemId: string) => {
    const updated = await toggleActionItem(noteId, itemId);
    if (updated) {
      setNotes((prev) => prev.map((n) => (n.id === noteId ? updated : n)));
    }
  };

  const handleSaveTranscript = async () => {
    if (!selectedNote) return;
    const updated = await updateVoiceNote(selectedNote.id, {
      transcript: draftTranscript,
    });
    if (updated) {
      setNotes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
      setEditingTranscript(false);
      showToast(tr("تم تحديث النص.", "Transcription mise à jour.", "Transcript updated."));
    }
  };

  const handleCopyTranscript = async () => {
    if (!selectedNote?.transcript) return;
    try {
      await navigator.clipboard.writeText(selectedNote.transcript);
      setCopiedTranscript(true);
      showToast(tr("تم النسخ.", "Copié.", "Copied transcript."));
      window.setTimeout(() => setCopiedTranscript(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSaveToMemory = async (note: VoiceNoteRecord) => {
    setMemoryBusy(true);
    try {
      const res = await saveNoteHighlightsToMemory(note.id);
      if (res.ok) {
        await refreshNotes();
        showToast(
          tr(
            "تم حفظ الملخّص في الذاكرة المحلية.",
            "Résumé enregistré dans la mémoire locale.",
            "Saved highlights to local memory.",
          ),
        );
      } else {
        showToast(
          tr(
            "تعذّر الحفظ في الذاكرة (قد يحتوي النص على بيانات حساسة).",
            "Impossible d’enregistrer dans la mémoire.",
            "Could not save to local memory.",
          ),
        );
      }
    } finally {
      setMemoryBusy(false);
    }
  };

  const handleExportMd = async (note: VoiceNoteRecord) => {
    const md = await exportNoteMarkdown(note.id);
    if (!md) return;
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const slug = note.title
      .toLowerCase()
      .replace(/[^a-z0-9\u0600-\u06FF]+/gi, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48);
    a.href = url;
    a.download = `${slug || "ynote"}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast(tr("تم تصدير ملف Markdown.", "Export Markdown prêt.", "Markdown exported."));
  };

  const handleDeleteNote = async (id: string) => {
    await deleteVoiceNote(id);
    setConfirmDeleteId(null);
    if (selectedId === id) setSelectedId(null);
    await refreshNotes();
    showToast(tr("تم حذف الملاحظة.", "Note supprimée.", "Note deleted."));
  };

  const isBusy = stage === "transcribing" || stage === "summarizing";

  return (
    <div
      dir={dir}
      data-testid="voice-notes-studio"
      className="flex h-full w-full max-w-full min-w-0 flex-col overflow-x-hidden overflow-y-auto"
      style={{
        background: "#1B1B1A",
        color: "#f4f4f5",
        touchAction: "manipulation",
      }}
    >
      {/* Hidden 1-tap Audio File Picker */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".mp3,.m4a,.wav,.ogg,.opus,.webm,.aac,.flac,audio/*"
        className="hidden"
        onChange={handleImportFile}
        data-testid="ynotes-file-input"
      />

      {/* Sticky Header */}
      <header
        className="sticky top-0 z-10 flex items-center gap-2 border-b px-3 py-2.5"
        style={{
          background: "#1B1B1A",
          borderColor: "rgba(255,255,255,0.08)",
          paddingTop: "calc(10px + var(--yf-safe-top, env(safe-area-inset-top, 0px)))",
        }}
      >
        <button
          type="button"
          onClick={() => {
            if (selectedNote) setSelectedId(null);
            else onBack();
          }}
          aria-label={tr("رجوع", "Retour", "Back")}
          data-testid="ynotes-back"
          className="inline-flex h-10 w-10 min-h-10 min-w-10 shrink-0 items-center justify-center rounded-xl text-zinc-200 hover:bg-white/10"
        >
          <ArrowLeft size={20} className="rtl:rotate-180" aria-hidden="true" />
        </button>

        <div className="min-w-0 flex-1">
          <h1 className="truncate text-base font-bold text-zinc-100">
            {selectedNote
              ? selectedNote.title
              : tr("الملاحظات الصوتية (YNotes)", "Notes vocales (YNotes)", "Voice Notes (YNotes)")}
          </h1>
          {!selectedNote && (
            <p className="truncate text-xs text-zinc-400">
              {tr(
                "تفريغ وتلخيص عربي/إنجليزي أوفلاين بدون خادم",
                "Transcription & résumé hors ligne BYOK",
                "Zero-server Arabic/English transcriber & summary",
              )}
            </p>
          )}
        </div>

        {onOpenProviderCenter && !selectedNote && (
          <button
            type="button"
            onClick={onOpenProviderCenter}
            aria-label={tr("إعدادات المفاتيح", "Fournisseurs", "Provider Center")}
            data-testid="ynotes-open-providers"
            className="inline-flex h-10 w-10 min-h-10 min-w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 text-zinc-300 hover:bg-white/10"
          >
            <Settings2 size={18} aria-hidden="true" />
          </button>
        )}
      </header>

      {/* Main Content */}
      <main className="mx-auto flex w-full max-w-2xl min-w-0 flex-1 flex-col gap-3 px-3 py-3 pb-10">
        {toastMsg && (
          <div
            role="status"
            className="rounded-xl border border-amber-500/30 bg-amber-500/15 px-3 py-2 text-sm text-amber-200"
          >
            {toastMsg}
          </div>
        )}

        {selectedNote ? (
          /* ================= NOTE DETAIL VIEW ================= */
          <section className="flex min-w-0 flex-col gap-3" data-testid="ynotes-detail-view">
            {/* Meta row */}
            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
              <span className="rounded-full bg-white/10 px-2.5 py-1 text-zinc-200">
                {selectedNote.sourceType === "recorded"
                  ? tr("مسجّل", "Enregistré", "Recorded")
                  : selectedNote.sourceType === "imported"
                    ? tr("مستورد", "Importé", "Imported")
                    : tr("نص ملصوق", "Collé", "Pasted")}
              </span>
              <span className="rounded-full bg-white/10 px-2.5 py-1 uppercase text-zinc-200">
                {selectedNote.language}
              </span>
              <span>{formatRelTime(selectedNote.updatedAt, locale)}</span>
              {selectedNote.durationSec ? (
                <span dir="ltr">{formatDuration(selectedNote.durationSec)}</span>
              ) : null}
              {selectedNote.providerUsed ? (
                <span className="truncate text-zinc-500" dir="ltr">
                  {selectedNote.providerUsed}
                </span>
              ) : null}
            </div>

            {/* Detail Tabs */}
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-white/5 p-1">
              <button
                type="button"
                onClick={() => setDetailTab("summary")}
                data-testid="ynotes-tab-summary"
                className={`min-h-10 rounded-lg text-sm font-semibold transition ${
                  detailTab === "summary"
                    ? "bg-[#d9941e] text-zinc-950"
                    : "text-zinc-300 hover:bg-white/5"
                }`}
              >
                {tr("الملخّص والمهام", "Résumé & tâches", "Summary & Tasks")}
              </button>
              <button
                type="button"
                onClick={() => setDetailTab("transcript")}
                data-testid="ynotes-tab-transcript"
                className={`min-h-10 rounded-lg text-sm font-semibold transition ${
                  detailTab === "transcript"
                    ? "bg-[#d9941e] text-zinc-950"
                    : "text-zinc-300 hover:bg-white/5"
                }`}
              >
                {tr("النص الكامل", "Transcription", "Full Transcript")}
              </button>
            </div>

            {detailTab === "summary" ? (
              <div className="flex min-w-0 flex-col gap-3">
                {/* Summary */}
                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
                  <h2 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-amber-400">
                    {tr("الملخّص", "Résumé", "Summary")}
                  </h2>
                  <p dir="auto" className="whitespace-pre-wrap text-sm leading-relaxed text-zinc-100">
                    {selectedNote.summary || tr("لا يوجد ملخّص.", "Aucun résumé.", "No summary.")}
                  </p>
                </div>

                {/* Action Items */}
                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
                  <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-amber-400">
                    {tr("المهام المطلوبة", "Actions à suivre", "Action Items")} (
                    {selectedNote.actionItems.filter((a) => !a.done).length}/
                    {selectedNote.actionItems.length})
                  </h2>
                  {selectedNote.actionItems.length === 0 ? (
                    <p className="text-sm text-zinc-400">
                      {tr(
                        "لم يتم استخراج مهام من هذا التسجيل.",
                        "Aucune tâche détectée.",
                        "No action items extracted.",
                      )}
                    </p>
                  ) : (
                    <ul className="flex flex-col gap-2">
                      {selectedNote.actionItems.map((item) => (
                        <li key={item.id}>
                          <button
                            type="button"
                            onClick={() => void handleToggleTask(selectedNote.id, item.id)}
                            className="flex min-h-10 w-full items-start gap-2.5 rounded-xl bg-white/[0.03] px-2.5 py-2 text-start hover:bg-white/[0.07]"
                          >
                            <span
                              className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                                item.done
                                  ? "border-emerald-400 bg-emerald-500 text-zinc-950"
                                  : "border-zinc-500"
                              }`}
                            >
                              {item.done && <Check size={13} strokeWidth={3} />}
                            </span>
                            <span
                              dir="auto"
                              className={`min-w-0 flex-1 text-sm leading-snug ${
                                item.done ? "text-zinc-500 line-through" : "text-zinc-100"
                              }`}
                            >
                              {item.text}
                              {item.dueHint && (
                                <span className="ms-2 inline-block rounded bg-amber-500/15 px-1.5 py-0.5 text-[11px] text-amber-300">
                                  {item.dueHint}
                                </span>
                              )}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* Key Points */}
                {selectedNote.keyPoints.length > 0 && (
                  <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
                    <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-amber-400">
                      {tr("النقاط الرئيسية", "Points clés", "Key Points")}
                    </h2>
                    <ul className="flex list-disc flex-col gap-1.5 ps-5 text-sm text-zinc-200">
                      {selectedNote.keyPoints.map((pt, i) => (
                        <li key={i} dir="auto">
                          {pt}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Decisions */}
                {selectedNote.decisions.length > 0 && (
                  <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
                    <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-amber-400">
                      {tr("القرارات", "Décisions", "Decisions")}
                    </h2>
                    <ul className="flex list-disc flex-col gap-1.5 ps-5 text-sm text-zinc-200">
                      {selectedNote.decisions.map((dec, i) => (
                        <li key={i} dir="auto">
                          {dec}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            ) : (
              /* Full Transcript Tab */
              <div className="flex min-w-0 flex-col gap-2.5 rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wide text-amber-400">
                    {tr("النص الكامل", "Transcription complète", "Full Transcript")}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyTranscript()}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-white/10 px-3 text-xs font-medium text-zinc-200 hover:bg-white/10"
                    >
                      {copiedTranscript ? <Check size={14} /> : <Copy size={14} />}
                      {tr("نسخ", "Copier", "Copy")}
                    </button>
                    {!editingTranscript ? (
                      <button
                        type="button"
                        onClick={() => setEditingTranscript(true)}
                        className="inline-flex min-h-10 items-center rounded-lg border border-white/10 px-3 text-xs font-medium text-zinc-200 hover:bg-white/10"
                      >
                        {tr("تعديل", "Modifier", "Edit")}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleSaveTranscript()}
                        className="inline-flex min-h-10 items-center rounded-lg bg-[#d9941e] px-3 text-xs font-bold text-zinc-950"
                      >
                        {tr("حفظ", "Enregistrer", "Save")}
                      </button>
                    )}
                  </div>
                </div>

                {editingTranscript ? (
                  <textarea
                    value={draftTranscript}
                    onChange={(e) => setDraftTranscript(e.target.value)}
                    rows={12}
                    dir="auto"
                    className="w-full rounded-xl border border-white/15 bg-black/30 p-3 text-base text-zinc-100 outline-none focus:border-amber-500"
                  />
                ) : (
                  <p
                    dir="auto"
                    className="whitespace-pre-wrap break-words text-sm leading-relaxed text-zinc-100"
                  >
                    {selectedNote.transcript || tr("لا يوجد نص.", "Texte vide.", "Empty transcript.")}
                  </p>
                )}
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                disabled={memoryBusy}
                onClick={() => void handleSaveToMemory(selectedNote)}
                data-testid="ynotes-save-memory"
                className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-3 text-sm font-semibold text-zinc-100 hover:bg-white/10 disabled:opacity-60"
              >
                {selectedNote.savedToMemory ? (
                  <CheckCircle2 size={16} className="text-emerald-400" />
                ) : (
                  <BookmarkPlus size={16} />
                )}
                <span>
                  {selectedNote.savedToMemory
                    ? tr("محفوظة بالذاكرة", "En mémoire", "Saved to Memory")
                    : tr("حفظ في الذاكرة المحلية", "Sauver en mémoire", "Save to Local Memory")}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onAskAiWithNote(selectedNote)}
                data-testid="ynotes-ask-ai"
                className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[#d9941e] px-3 text-sm font-bold text-zinc-950 hover:bg-[#e5a22b]"
              >
                <MessageSquarePlus size={16} />
                <span>{tr("اسأل الذكاء في المحادثة", "Discuter avec l’IA", "Ask AI in Chat")}</span>
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleExportMd(selectedNote)}
                data-testid="ynotes-export-md"
                className="inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-xl border border-white/10 px-3 text-xs font-semibold text-zinc-200 hover:bg-white/10"
              >
                <Download size={15} />
                {tr("تصدير Markdown", "Exporter .md", "Export Markdown")}
              </button>

              {confirmDeleteId === selectedNote.id ? (
                <button
                  type="button"
                  onClick={() => void handleDeleteNote(selectedNote.id)}
                  data-testid="ynotes-confirm-delete"
                  className="inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-red-600 px-3 text-xs font-bold text-white"
                >
                  <Trash2 size={15} />
                  {tr("تأكيد الحذف", "Confirmer", "Confirm Delete")}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(selectedNote.id)}
                  data-testid="ynotes-delete"
                  className="inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-xl border border-red-500/30 px-3 text-xs font-semibold text-red-300 hover:bg-red-500/10"
                >
                  <Trash2 size={15} />
                  {tr("حذف", "Supprimer", "Delete")}
                </button>
              )}
            </div>
          </section>
        ) : (
          /* ================= LIST & CAPTURE VIEW ================= */
          <>
            {/* Capture Bar */}
            <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-3">
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleToggleRecord()}
                  data-testid="ynotes-btn-record"
                  className={`flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl px-2 py-2 text-xs font-semibold transition disabled:opacity-50 ${
                    isRecording
                      ? "bg-red-600 text-white"
                      : "bg-[#d9941e] text-zinc-950 hover:bg-[#e5a22b]"
                  }`}
                >
                  {isRecording ? (
                    <>
                      <Square size={17} fill="currentColor" />
                      <span dir="ltr">{formatDuration(recordingSec)}</span>
                    </>
                  ) : (
                    <>
                      <Mic size={18} />
                      <span>{tr("تسجيل", "Enregistrer", "Record")}</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={isBusy || isRecording}
                  onClick={() => fileInputRef.current?.click()}
                  data-testid="ynotes-btn-import"
                  className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl border border-white/15 bg-white/[0.06] px-2 py-2 text-xs font-semibold text-zinc-100 hover:bg-white/10 disabled:opacity-50"
                >
                  <Upload size={18} />
                  <span className="truncate">{tr("استيراد صوت", "Importer", "Import Audio")}</span>
                </button>

                <button
                  type="button"
                  disabled={isBusy || isRecording}
                  onClick={() => setPasteOpen(true)}
                  data-testid="ynotes-btn-paste"
                  className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl border border-white/15 bg-white/[0.06] px-2 py-2 text-xs font-semibold text-zinc-100 hover:bg-white/10 disabled:opacity-50"
                >
                  <ClipboardPaste size={18} />
                  <span className="truncate">{tr("لصق نص", "Coller texte", "Paste Text")}</span>
                </button>
              </div>

              {/* Language & Provider Row */}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1 rounded-lg bg-black/30 p-0.5">
                  {(
                    [
                      ["auto", tr("تلقائي", "Auto", "Auto")],
                      ["ar", "العربية"],
                      ["en", "English"],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setLanguageHint(val)}
                      className={`min-h-8 rounded-md px-2.5 text-xs font-semibold transition ${
                        languageHint === val
                          ? "bg-white/15 text-zinc-100"
                          : "text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {providers.length > 0 ? (
                  <MobileSelect
                    aria-label={tr("مزوّد التفريغ", "Fournisseur", "Transcription provider")}
                    title={tr("مزوّد التفريغ", "Fournisseur", "Transcription provider")}
                    value={selectedProviderId}
                    onChange={(val) => setSelectedProviderId(val)}
                    dir="ltr"
                    data-testid="ynotes-provider-select"
                    compact
                    className="w-auto max-w-full"
                    options={providers.map((p) => ({
                      value: p.id,
                      label: p.label,
                      description: p.maskedValue,
                      dir: "ltr",
                    }))}
                  />
                ) : (
                  <button
                    type="button"
                    onClick={onOpenProviderCenter}
                    className="min-h-9 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 text-xs font-semibold text-amber-300"
                  >
                    {tr("أضف مفتاح Groq/Gemini/OpenAI", "Ajouter une clé BYOK", "Configure BYOK Key →")}
                  </button>
                )}
              </div>

              {isRecording && (
                <div className="mt-2.5 flex items-center gap-2 text-xs text-red-300">
                  <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-500" />
                  <span>
                    {tr(
                      "جارٍ التسجيل... اضغط المربع للإيقاف والتفريغ.",
                      "Enregistrement… appuyez sur stop pour transcrire.",
                      "Recording… tap Stop to transcribe.",
                    )}
                  </span>
                </div>
              )}

              {micNotice && (
                <div
                  role="note"
                  className="mt-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs leading-relaxed text-amber-200"
                >
                  {micNotice}
                </div>
              )}

              {statusError && (
                <div
                  role="alert"
                  className="mt-2.5 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs leading-relaxed text-red-200"
                >
                  {statusError}
                </div>
              )}

              {/* Live Progress Stepper */}
              {stage !== "idle" && (
                <div
                  data-testid="ynotes-progress"
                  className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={
                        stage === "transcribing"
                          ? "font-semibold text-amber-300"
                          : "text-emerald-400"
                      }
                    >
                      1. {tr("تفريغ الصوت…", "Transcription…", "Transcribing…")}
                    </span>
                    <span className="text-zinc-600">→</span>
                    <span
                      className={
                        stage === "summarizing"
                          ? "font-semibold text-amber-300"
                          : stage === "saved"
                            ? "text-emerald-400"
                            : "text-zinc-500"
                      }
                    >
                      2. {tr("تلخيص واستخراج المهام…", "Résumé & tâches…", "Summarizing…")}
                    </span>
                    <span className="text-zinc-600">→</span>
                    <span
                      className={
                        stage === "saved" ? "font-semibold text-emerald-400" : "text-zinc-500"
                      }
                    >
                      3. {tr("محفوظ أوفلاين", "Enregistré", "Saved offline")}
                    </span>
                  </div>
                  {isBusy && (
                    <button
                      type="button"
                      onClick={() => abortRef.current?.abort()}
                      className="min-h-8 rounded-lg border border-white/15 px-2.5 text-xs font-semibold text-zinc-200 hover:bg-white/10"
                    >
                      {tr("إلغاء", "Annuler", "Cancel")}
                    </button>
                  )}
                </div>
              )}
            </section>

            {/* Instant Search & Filter */}
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="relative min-w-0 flex-1">
                <Search
                  size={15}
                  className="pointer-events-none absolute top-1/2 -translate-y-1/2 text-zinc-500 start-3"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={tr(
                    "ابحث في التسجيلات والملخّصات والمهام…",
                    "Rechercher dans vos notes…",
                    "Search transcripts, summaries & tasks…",
                  )}
                  data-testid="ynotes-search-input"
                  className="min-h-10 w-full rounded-xl border border-white/10 bg-white/[0.04] ps-9 pe-3 text-base text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-amber-500"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setFilterMode("all")}
                  className={`min-h-10 rounded-xl px-3 text-xs font-semibold ${
                    filterMode === "all"
                      ? "bg-white/15 text-zinc-100"
                      : "bg-white/[0.04] text-zinc-400"
                  }`}
                >
                  {tr("الكل", "Tout", "All")}
                </button>
                <button
                  type="button"
                  onClick={() => setFilterMode("open_tasks")}
                  className={`min-h-10 rounded-xl px-3 text-xs font-semibold ${
                    filterMode === "open_tasks"
                      ? "bg-amber-500/20 text-amber-300"
                      : "bg-white/[0.04] text-zinc-400"
                  }`}
                >
                  {tr("بها مهام مفتوحة", "Tâches ouvertes", "Has Open Tasks")}
                </button>
              </div>
            </div>

            {/* Notes List */}
            {loading ? (
              <div className="py-10 text-center text-sm text-zinc-400">
                {tr("جارٍ تحميل الملاحظات…", "Chargement…", "Loading notes…")}
              </div>
            ) : notes.length === 0 ? (
              <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-white/10 px-4 py-10 text-center">
                <FileAudio size={28} className="text-zinc-500" aria-hidden="true" />
                <p className="text-sm font-medium text-zinc-300">
                  {query.trim() || filterMode === "open_tasks"
                    ? tr(
                        "لا توجد ملاحظات مطابقة.",
                        "Aucune note correspondante.",
                        "No matching notes found.",
                      )
                    : tr(
                        "لا توجد ملاحظات صوتية بعد. سجّل الآن، أو استورد رسالة صوتية من واتساب، أو الصق نصاً.",
                        "Aucune note encore. Enregistrez, importez un audio ou collez un texte.",
                        "No voice notes yet. Record now, import a WhatsApp voice note / lecture, or paste text.",
                      )}
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-2.5" data-testid="ynotes-list">
                {notes.map((note) => {
                  const openTasks = note.actionItems.filter((a) => !a.done).length;
                  return (
                    <button
                      key={note.id}
                      type="button"
                      onClick={() => {
                        setSelectedId(note.id);
                        setDetailTab("summary");
                      }}
                      data-testid={`ynotes-card-${note.id}`}
                      className="flex w-full min-w-0 flex-col gap-1.5 rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 text-start transition hover:bg-white/[0.06]"
                    >
                      <div className="flex w-full items-start justify-between gap-2">
                        <strong
                          dir="auto"
                          className="min-w-0 flex-1 truncate text-sm font-semibold text-zinc-100"
                        >
                          {note.title}
                        </strong>
                        <span className="shrink-0 text-[11px] text-zinc-400">
                          {formatRelTime(note.updatedAt, locale)}
                        </span>
                      </div>

                      {note.summary && (
                        <p
                          dir="auto"
                          className="line-clamp-2 w-full text-xs leading-relaxed text-zinc-400"
                        >
                          {note.summary}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px]">
                        <span className="rounded-md bg-white/10 px-2 py-0.5 text-zinc-300">
                          {note.sourceType === "recorded"
                            ? tr("تسجيل", "Audio", "Recorded")
                            : note.sourceType === "imported"
                              ? tr("مستورد", "Importé", "Imported")
                              : tr("نص", "Texte", "Pasted")}
                        </span>
                        {openTasks > 0 && (
                          <span className="rounded-md bg-amber-500/20 px-2 py-0.5 font-semibold text-amber-300">
                            {openTasks}{" "}
                            {tr("مهام مفتوحة", "tâches", openTasks === 1 ? "task" : "tasks")}
                          </span>
                        )}
                        {note.savedToMemory && (
                          <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-emerald-300">
                            {tr("في الذاكرة", "Mémoire", "In Memory")}
                          </span>
                        )}
                        {note.tags.slice(0, 3).map((tag) => (
                          <span key={tag} className="rounded-md bg-white/5 px-2 py-0.5 text-zinc-400">
                            #{tag}
                          </span>
                        ))}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </>
        )}
      </main>

      {/* Paste Text Modal */}
      {pasteOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-3 sm:items-center"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPasteOpen(false);
          }}
        >
          <div className="flex w-full max-w-lg flex-col gap-3 rounded-2xl border border-white/15 bg-[#1B1B1A] p-4 shadow-xl">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-zinc-100">
                {tr("لصق نص للتلخيص واستخراج المهام", "Coller un texte à résumer", "Paste Text to Summarize")}
              </h2>
              <button
                type="button"
                onClick={() => setPasteOpen(false)}
                aria-label={tr("إغلاق", "Fermer", "Close")}
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-zinc-400 hover:bg-white/10"
              >
                <X size={18} />
              </button>
            </div>

            <input
              type="text"
              value={pasteTitle}
              onChange={(e) => setPasteTitle(e.target.value)}
              placeholder={tr("عنوان اختياري", "Titre optionnel", "Optional title")}
              dir="auto"
              className="min-h-10 w-full rounded-xl border border-white/15 bg-black/30 px-3 text-base text-zinc-100 outline-none focus:border-amber-500"
            />
            <textarea
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              rows={7}
              dir="auto"
              placeholder={tr(
                "الصق تفريغ اجتماع أو محاضرة أو ملاحظات خام…",
                "Collez vos notes de réunion ou cours…",
                "Paste meeting notes, lecture transcript, or raw text…",
              )}
              data-testid="ynotes-paste-textarea"
              className="w-full rounded-xl border border-white/15 bg-black/30 p-3 text-base text-zinc-100 outline-none focus:border-amber-500"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPasteOpen(false)}
                className="min-h-10 rounded-xl border border-white/10 px-4 text-sm text-zinc-300"
              >
                {tr("إلغاء", "Annuler", "Cancel")}
              </button>
              <button
                type="button"
                disabled={!pasteText.trim()}
                onClick={() => void handlePasteSubmit()}
                data-testid="ynotes-paste-submit"
                className="min-h-10 rounded-xl bg-[#d9941e] px-4 text-sm font-bold text-zinc-950 disabled:opacity-50"
              >
                {tr("تلخيص وحفظ", "Résumer & sauvegarder", "Summarize & Save")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
