import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  type DocumentData,
} from "firebase/firestore";
import { firestore } from "@/lib/firebase";
import { requireSignedInUid } from "@/lib/e2eeBrowserVault";
import {
  loadChatModels,
  sendChatCompletion,
  type ChatMessageInput,
} from "@/lib/chatApi";
import { buildSkillsSystemDirective } from "@/lib/skillsStore";

export type StudentDocumentType = "exam" | "lesson" | "book_page" | "notes";
export type StudentGradeLevel =
  | "elementary"
  | "middle"
  | "high_school"
  | "university";
export type StudentTeachingStyle =
  | "visual_step_by_step"
  | "simple_friendly"
  | "exam_focused"
  | "deep_academic";

export type StudentExtractedQuestion = {
  number: number;
  text: string;
  topic: string;
  difficulty: "easy" | "medium" | "hard";
};

export type StudentVisualResource = {
  id: string;
  topic: string;
  sourceName: string;
  title: string;
  sourceUrl: string;
  imageUrl: string | null;
  licenseNote: string;
  relationNote: string;
  summary: string;
  isAiGenerated: boolean;
  scientificCheckNote?: string;
};

export type StudentVisualBreakdown = {
  topic: string;
  subject: string;
  visualType:
    | "anatomy"
    | "timeline"
    | "geography"
    | "math_steps"
    | "physics_diagram"
    | "concept_map";
  summary: string;
  steps: Array<{ label: string; detail: string }>;
  glossary: Array<{ term: string; definition: string }>;
};

export type StudentTutorMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  topic?: string;
  style?: StudentTeachingStyle;
  createdAt: number;
};

export type StudentLessonRecord = {
  id: string;
  title: string;
  documentType: StudentDocumentType;
  subject: string;
  gradeLevel: StudentGradeLevel;
  teachingStyle: StudentTeachingStyle;
  extractedText: string;
  questions: StudentExtractedQuestion[];
  lessons: string[];
  topics: string[];
  keyConcepts: string[];
  resources: StudentVisualResource[];
  breakdowns: StudentVisualBreakdown[];
  tutorMessages: StudentTutorMessage[];
  createdAt: number;
  updatedAt: number;
};

export type StudentModelSelection = {
  provider: string;
  keyId: string;
  modelName: string;
};

export class StudentsApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code: string, status: number) {
    super(message);
    this.name = "StudentsApiError";
    this.code = code;
    this.status = status;
  }
}

function lessonsCollection(uid: string) {
  if (!firestore) {
    throw new StudentsApiError(
      "Firebase Firestore is not configured.",
      "firestore_unavailable",
      500,
    );
  }
  return collection(firestore, "users", uid, "studentLessons");
}

function toMillis(val: unknown, fallback = Date.now()): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === "number" && Number.isFinite(val)) return val;
  return fallback;
}

function stripUndefined<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj)) as T;
}

function tryParseJson(raw: string): Record<string, unknown> | null {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  try {
    const parsed = JSON.parse(cleaned);
    if (parsed && typeof parsed === "object") return parsed as Record<string, unknown>;
  } catch {
    const m = cleaned.match(/\{[\s\S]*\}/);
    if (m) {
      try {
        const parsed = JSON.parse(m[0]);
        if (parsed && typeof parsed === "object") return parsed as Record<string, unknown>;
      } catch {
        return null;
      }
    }
  }
  return null;
}

function normalizeLesson(id: string, data: DocumentData): StudentLessonRecord {
  const createdAt = toMillis(data.createdAt);
  const updatedAt = toMillis(data.updatedAt, createdAt);
  const docType: StudentDocumentType =
    data.documentType === "exam" ||
    data.documentType === "book_page" ||
    data.documentType === "notes"
      ? data.documentType
      : "lesson";
  const gradeLevel: StudentGradeLevel =
    data.gradeLevel === "elementary" ||
    data.gradeLevel === "middle" ||
    data.gradeLevel === "university"
      ? data.gradeLevel
      : "high_school";
  const teachingStyle: StudentTeachingStyle =
    data.teachingStyle === "simple_friendly" ||
    data.teachingStyle === "exam_focused" ||
    data.teachingStyle === "deep_academic"
      ? data.teachingStyle
      : "visual_step_by_step";

  return {
    id,
    title: typeof data.title === "string" && data.title.trim() ? data.title : "Untitled Lesson",
    documentType: docType,
    subject: typeof data.subject === "string" ? data.subject : "General",
    gradeLevel,
    teachingStyle,
    extractedText: typeof data.extractedText === "string" ? data.extractedText : "",
    questions: Array.isArray(data.questions)
      ? (data.questions as StudentExtractedQuestion[])
      : [],
    lessons: Array.isArray(data.lessons)
      ? data.lessons.filter((x): x is string => typeof x === "string")
      : [],
    topics: Array.isArray(data.topics)
      ? data.topics.filter((x): x is string => typeof x === "string")
      : [],
    keyConcepts: Array.isArray(data.keyConcepts)
      ? data.keyConcepts.filter((x): x is string => typeof x === "string")
      : [],
    resources: Array.isArray(data.resources)
      ? (data.resources as StudentVisualResource[])
      : [],
    breakdowns: Array.isArray(data.breakdowns)
      ? (data.breakdowns as StudentVisualBreakdown[])
      : [],
    tutorMessages: Array.isArray(data.tutorMessages)
      ? (data.tutorMessages as StudentTutorMessage[])
      : [],
    createdAt,
    updatedAt,
  };
}

async function resolveStudentModel(
  idToken: string,
  preferred?: StudentModelSelection,
): Promise<StudentModelSelection> {
  const models = await loadChatModels(idToken);
  if (preferred?.keyId && preferred?.modelName) {
    const exact = models.find(
      (m) => m.id === preferred.keyId && m.modelName === preferred.modelName,
    );
    if (exact) {
      return {
        provider: exact.provider,
        keyId: exact.id,
        modelName: exact.modelName,
      };
    }
  }
  const chosen =
    models.find((m) => m.provider === "gemini") ??
    models.find((m) => m.provider === "openai") ??
    models.find((m) => m.provider === "openrouter") ??
    models[0];
  if (!chosen) {
    throw new StudentsApiError(
      "Add a chat API key (such as Gemini or OpenRouter) in Provider Center first.",
      "missing_key",
      400,
    );
  }
  return {
    provider: chosen.provider,
    keyId: chosen.id,
    modelName: chosen.modelName,
  };
}

export async function fetchStudentLessons(
  _idToken: string,
): Promise<StudentLessonRecord[]> {
  const uid = requireSignedInUid();
  const snap = await getDocs(
    query(lessonsCollection(uid), orderBy("updatedAt", "desc")),
  );
  return snap.docs.map((d) => normalizeLesson(d.id, d.data()));
}

export async function analyzeStudentPhoto(
  idToken: string,
  input: {
    image?: {
      mimeType: "image/jpeg" | "image/png" | "image/webp" | "image/gif";
      dataUrl: string;
    };
    pastedText?: string;
    gradeLevel: StudentGradeLevel;
    locale: string;
    modelSelection?: StudentModelSelection;
  },
): Promise<StudentLessonRecord> {
  const uid = requireSignedInUid();
  const model = await resolveStudentModel(idToken, input.modelSelection);
  const langName = input.locale.startsWith("ar")
    ? "Arabic"
    : input.locale.startsWith("fr")
      ? "French"
      : "English";

  const skillsNote = buildSkillsSystemDirective("students");
  const systemPrompt = [
    "You are an expert educational document analyzer for YFactory Students Workspace.",
    `Respond exclusively in ${langName} (matching the student's language).`,
    `Target student level: ${input.gradeLevel}.`,
    skillsNote,
    'Return STRICT JSON ONLY with this schema: {"title":"...","documentType":"exam|lesson|book_page|notes","subject":"...","extractedText":"...","questions":[{"number":1,"text":"...","topic":"...","difficulty":"easy|medium|hard"}],"lessons":["..."],"topics":["..."],"keyConcepts":["..."]}.',
  ]
    .filter(Boolean)
    .join("\n\n");

  const userContent = [
    input.image ? "Carefully read and transcribe the attached study photo/page." : "",
    input.pastedText?.trim()
      ? `Student pasted study notes/text:\n${input.pastedText.trim().slice(0, 12_000)}`
      : "",
    "Extract clean text, identify the subject, main topics, key concepts, and any questions.",
  ]
    .filter(Boolean)
    .join("\n\n");

  const messages: ChatMessageInput[] = [
    { role: "system", content: systemPrompt },
    {
      role: "user",
      content: userContent || "Analyze this study material.",
      ...(input.image ? { images: [input.image] } : {}),
    },
  ];

  let reply: string;
  try {
    reply = await sendChatCompletion(idToken, {
      provider: model.provider,
      keyId: model.keyId,
      modelName: model.modelName,
      messages,
    });
  } catch (err) {
    throw new StudentsApiError(
      err instanceof Error ? err.message : "Could not analyze study material.",
      "analyze_failed",
      503,
    );
  }

  const parsed = tryParseJson(reply);
  const now = Date.now();
  const docRef = doc(lessonsCollection(uid));

  const lessonData: Record<string, unknown> = stripUndefined({
    title:
      typeof parsed?.title === "string" && parsed.title.trim()
        ? parsed.title.trim().slice(0, 140)
        : input.pastedText?.trim().slice(0, 60) || "Study Lesson",
    documentType:
      parsed?.documentType === "exam" ||
      parsed?.documentType === "book_page" ||
      parsed?.documentType === "notes"
        ? parsed.documentType
        : "lesson",
    subject:
      typeof parsed?.subject === "string" && parsed.subject.trim()
        ? parsed.subject.trim().slice(0, 80)
        : "General",
    gradeLevel: input.gradeLevel,
    teachingStyle: "visual_step_by_step",
    extractedText:
      typeof parsed?.extractedText === "string" && parsed.extractedText.trim()
        ? parsed.extractedText.trim().slice(0, 20_000)
        : input.pastedText?.trim() || reply.slice(0, 12_000),
    questions: Array.isArray(parsed?.questions)
      ? (parsed.questions as Array<Record<string, unknown>>)
          .slice(0, 30)
          .map((q, idx) => ({
            number: typeof q.number === "number" ? q.number : idx + 1,
            text: String(q.text ?? "").trim(),
            topic: String(q.topic ?? "General").trim(),
            difficulty:
              q.difficulty === "easy" || q.difficulty === "hard"
                ? q.difficulty
                : "medium",
          }))
          .filter((q) => q.text.length > 0)
      : [],
    lessons: Array.isArray(parsed?.lessons)
      ? parsed.lessons.map((x) => String(x).trim()).filter(Boolean).slice(0, 15)
      : [],
    topics: Array.isArray(parsed?.topics)
      ? parsed.topics.map((x) => String(x).trim()).filter(Boolean).slice(0, 15)
      : [],
    keyConcepts: Array.isArray(parsed?.keyConcepts)
      ? parsed.keyConcepts.map((x) => String(x).trim()).filter(Boolean).slice(0, 20)
      : [],
    resources: [],
    breakdowns: [],
    tutorMessages: [],
    createdAt: now,
    updatedAt: now,
  });

  await setDoc(docRef, { ...lessonData, serverUpdatedAt: serverTimestamp() });
  return normalizeLesson(docRef.id, lessonData);
}

export async function saveStudentLessonEdits(
  _idToken: string,
  lessonId: string,
  patch: Partial<StudentLessonRecord>,
): Promise<StudentLessonRecord> {
  const uid = requireSignedInUid();
  const ref = doc(lessonsCollection(uid), lessonId);
  const existing = await getDoc(ref);
  if (!existing.exists()) {
    throw new StudentsApiError("Lesson not found.", "lesson_not_found", 404);
  }
  const updates = stripUndefined({ ...patch, updatedAt: Date.now() });
  delete (updates as Record<string, unknown>).id;
  await updateDoc(ref, { ...updates, serverUpdatedAt: serverTimestamp() });
  const refreshed = await getDoc(ref);
  return normalizeLesson(refreshed.id, refreshed.data() ?? {});
}

export async function deleteStudentLessonApi(
  _idToken: string,
  lessonId: string,
): Promise<void> {
  const uid = requireSignedInUid();
  await deleteDoc(doc(lessonsCollection(uid), lessonId));
}

async function fetchWikipediaSummaryDirect(
  topic: string,
  langCode: string,
): Promise<StudentVisualResource | null> {
  const wikiLang = langCode.startsWith("ar")
    ? "ar"
    : langCode.startsWith("fr")
      ? "fr"
      : "en";
  try {
    const searchUrl = `https://${wikiLang}.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(
      topic,
    )}&limit=1&namespace=0&format=json&origin=*`;
    const searchResp = await fetch(searchUrl);
    if (!searchResp.ok) return null;
    const searchData = (await searchResp.json()) as [string, string[], string[], string[]];
    const title = searchData?.[1]?.[0];
    if (!title) return null;

    const sumResp = await fetch(
      `https://${wikiLang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`,
    );
    if (!sumResp.ok) return null;
    const sum = (await sumResp.json()) as {
      title?: string;
      extract?: string;
      thumbnail?: { source?: string };
      content_urls?: { desktop?: { page?: string } };
    };

    return {
      id: `wiki_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      topic,
      sourceName: `Wikipedia (${wikiLang.toUpperCase()})`,
      title: sum.title || title,
      sourceUrl:
        sum.content_urls?.desktop?.page ||
        `https://${wikiLang}.wikipedia.org/wiki/${encodeURIComponent(title)}`,
      imageUrl: sum.thumbnail?.source ?? null,
      licenseNote: "CC BY-SA 4.0 / Wikimedia",
      relationNote: `Educational overview for "${topic}"`,
      summary: (sum.extract || "").slice(0, 480),
      isAiGenerated: false,
    };
  } catch {
    return null;
  }
}

export async function runStudentWebResearch(
  idToken: string,
  input: {
    lessonId?: string;
    topics: string[];
    subject: string;
    gradeLevel: StudentGradeLevel;
    locale: string;
    includeVisualBreakdown?: boolean;
    modelSelection?: StudentModelSelection;
  },
): Promise<{
  resources: StudentVisualResource[];
  breakdowns: StudentVisualBreakdown[];
  lesson: StudentLessonRecord | null;
}> {
  const uid = requireSignedInUid();
  const cleanTopics = input.topics
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 5);

  const wikiResults = await Promise.all(
    cleanTopics.map((topic) => fetchWikipediaSummaryDirect(topic, input.locale)),
  );
  const resources = wikiResults.filter((r): r is StudentVisualResource => Boolean(r));

  let breakdowns: StudentVisualBreakdown[] = [];
  if (input.includeVisualBreakdown !== false && cleanTopics.length > 0) {
    try {
      const model = await resolveStudentModel(idToken, input.modelSelection);
      const langName = input.locale.startsWith("ar")
        ? "Arabic"
        : input.locale.startsWith("fr")
          ? "French"
          : "English";
      const reply = await sendChatCompletion(idToken, {
        provider: model.provider,
        keyId: model.keyId,
        modelName: model.modelName,
        messages: [
          {
            role: "system",
            content: `You create structured visual study breakdowns in ${langName} for ${input.gradeLevel} students. Return STRICT JSON ONLY: {"breakdowns":[{"topic":"...","subject":"${input.subject}","visualType":"anatomy|timeline|geography|math_steps|physics_diagram|concept_map","summary":"...","steps":[{"label":"...","detail":"..."}],"glossary":[{"term":"...","definition":"..."}]}]}.`,
          },
          {
            role: "user",
            content: `Subject: ${input.subject}\nTopics: ${cleanTopics.join(", ")}\nCreate up to 3 clear step-by-step visual study breakdowns.`,
          },
        ],
      });
      const parsed = tryParseJson(reply);
      if (Array.isArray(parsed?.breakdowns)) {
        breakdowns = (parsed.breakdowns as Array<Record<string, unknown>>)
          .slice(0, 4)
          .map((b) => ({
            topic: String(b.topic ?? cleanTopics[0] ?? "Topic"),
            subject: String(b.subject ?? input.subject),
            visualType:
              b.visualType === "anatomy" ||
              b.visualType === "timeline" ||
              b.visualType === "geography" ||
              b.visualType === "math_steps" ||
              b.visualType === "physics_diagram"
                ? b.visualType
                : "concept_map",
            summary: String(b.summary ?? "").slice(0, 800),
            steps: Array.isArray(b.steps)
              ? (b.steps as Array<Record<string, unknown>>)
                  .slice(0, 8)
                  .map((s) => ({
                    label: String(s.label ?? ""),
                    detail: String(s.detail ?? ""),
                  }))
              : [],
            glossary: Array.isArray(b.glossary)
              ? (b.glossary as Array<Record<string, unknown>>)
                  .slice(0, 10)
                  .map((g) => ({
                    term: String(g.term ?? ""),
                    definition: String(g.definition ?? ""),
                  }))
              : [],
          }));
      }
    } catch {
      // Keep Wikipedia resources even if AI breakdown fails
    }
  }

  let updatedLesson: StudentLessonRecord | null = null;
  if (input.lessonId) {
    const ref = doc(lessonsCollection(uid), input.lessonId);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const prev = normalizeLesson(snap.id, snap.data());
      const mergedResources = [...resources, ...prev.resources].slice(0, 24);
      const mergedBreakdowns = [...breakdowns, ...prev.breakdowns].slice(0, 12);
      await updateDoc(ref, {
        resources: stripUndefined(mergedResources),
        breakdowns: stripUndefined(mergedBreakdowns),
        updatedAt: Date.now(),
        serverUpdatedAt: serverTimestamp(),
      });
      const refreshed = await getDoc(ref);
      updatedLesson = normalizeLesson(refreshed.id, refreshed.data() ?? {});
    }
  }

  return { resources, breakdowns, lesson: updatedLesson };
}

export async function saveStudentAiDiagram(
  _idToken: string,
  lessonId: string,
  input: {
    topic: string;
    imageUrl: string;
    providerName: string;
    relationNote: string;
  },
): Promise<StudentLessonRecord> {
  const uid = requireSignedInUid();
  const ref = doc(lessonsCollection(uid), lessonId);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    throw new StudentsApiError("Lesson not found.", "lesson_not_found", 404);
  }
  const prev = normalizeLesson(snap.id, snap.data());
  const item: StudentVisualResource = {
    id: `ai_diag_${Date.now()}`,
    topic: input.topic.trim(),
    sourceName: `AI Diagram (${input.providerName})`,
    title: input.topic.trim(),
    sourceUrl: input.imageUrl.startsWith("https://") ? input.imageUrl : "",
    imageUrl: input.imageUrl,
    licenseNote: "AI-generated educational illustration",
    relationNote: input.relationNote.trim(),
    summary: input.relationNote.trim(),
    isAiGenerated: true,
    scientificCheckNote: "Verify diagram details against your official textbook.",
  };
  const nextResources = [item, ...prev.resources].slice(0, 24);
  await updateDoc(ref, {
    resources: stripUndefined(nextResources),
    updatedAt: Date.now(),
    serverUpdatedAt: serverTimestamp(),
  });
  const refreshed = await getDoc(ref);
  return normalizeLesson(refreshed.id, refreshed.data() ?? {});
}

export async function askStudentAiTeacher(
  idToken: string,
  input: {
    lessonId?: string;
    message: string;
    subject: string;
    gradeLevel: StudentGradeLevel;
    teachingStyle: StudentTeachingStyle;
    focusTopic?: string;
    reexplainDifferently?: boolean;
    locale: string;
    modelSelection?: StudentModelSelection;
  },
): Promise<{
  lesson: StudentLessonRecord;
  reply: StudentTutorMessage;
}> {
  const uid = requireSignedInUid();
  const model = await resolveStudentModel(idToken, input.modelSelection);

  let lessonRef = input.lessonId ? doc(lessonsCollection(uid), input.lessonId) : null;
  let lesson: StudentLessonRecord | null = null;
  if (lessonRef) {
    const snap = await getDoc(lessonRef);
    if (snap.exists()) {
      lesson = normalizeLesson(snap.id, snap.data());
    }
  }

  if (!lesson) {
    const now = Date.now();
    lessonRef = doc(lessonsCollection(uid));
    const initial: Record<string, unknown> = {
      title: input.focusTopic?.trim() || input.message.trim().slice(0, 60) || "Tutor Session",
      documentType: "notes",
      subject: input.subject || "General",
      gradeLevel: input.gradeLevel,
      teachingStyle: input.teachingStyle,
      extractedText: "",
      questions: [],
      lessons: [],
      topics: input.focusTopic ? [input.focusTopic] : [],
      keyConcepts: [],
      resources: [],
      breakdowns: [],
      tutorMessages: [],
      createdAt: now,
      updatedAt: now,
    };
    await setDoc(lessonRef, { ...initial, serverUpdatedAt: serverTimestamp() });
    lesson = normalizeLesson(lessonRef.id, initial);
  }

  const langName = input.locale.startsWith("ar")
    ? "Arabic"
    : input.locale.startsWith("fr")
      ? "French"
      : "English";
  const skillsNote = buildSkillsSystemDirective("students");

  const systemPrompt = [
    `You are a patient, crystal-clear personal AI teacher in YFactory Students Workspace.`,
    `Language: ${langName}. Subject: ${input.subject}. Level: ${input.gradeLevel}. Teaching style: ${input.teachingStyle}.`,
    input.focusTopic ? `Current focus topic: ${input.focusTopic}.` : "",
    input.reexplainDifferently
      ? "The student asked for a DIFFERENT explanation: use a fresh analogy, simpler breakdown, and concrete everyday example."
      : "",
    lesson.extractedText
      ? `Lesson context:\n${lesson.extractedText.slice(0, 4000)}`
      : "",
    skillsNote,
  ]
    .filter(Boolean)
    .join("\n\n");

  const historyMessages: ChatMessageInput[] = [
    { role: "system", content: systemPrompt },
    ...lesson.tutorMessages.slice(-12).map((m) => ({
      role: m.role,
      content: m.content,
    })),
    { role: "user", content: input.message.trim() },
  ];

  let replyText: string;
  try {
    replyText = await sendChatCompletion(idToken, {
      provider: model.provider,
      keyId: model.keyId,
      modelName: model.modelName,
      messages: historyMessages,
    });
  } catch (err) {
    throw new StudentsApiError(
      err instanceof Error ? err.message : "AI Teacher request failed.",
      "tutor_failed",
      503,
    );
  }

  const now = Date.now();
  const userMsg: StudentTutorMessage = {
    id: `u_${now}`,
    role: "user",
    content: input.message.trim(),
    ...(input.focusTopic ? { topic: input.focusTopic } : {}),
    style: input.teachingStyle,
    createdAt: now,
  };
  const aiMsg: StudentTutorMessage = {
    id: `a_${now + 1}`,
    role: "assistant",
    content: replyText.trim(),
    ...(input.focusTopic ? { topic: input.focusTopic } : {}),
    style: input.teachingStyle,
    createdAt: now + 1,
  };

  const nextTutorMessages = [...lesson.tutorMessages, userMsg, aiMsg].slice(-80);
  await updateDoc(lessonRef!, {
    tutorMessages: stripUndefined(nextTutorMessages),
    teachingStyle: input.teachingStyle,
    updatedAt: now + 1,
    serverUpdatedAt: serverTimestamp(),
  });

  const refreshed = await getDoc(lessonRef!);
  return {
    lesson: normalizeLesson(refreshed.id, refreshed.data() ?? {}),
    reply: aiMsg,
  };
}

export async function prepareStudentPhotoAttachment(
  file: File,
): Promise<{
  mimeType: "image/jpeg";
  dataUrl: string;
}> {
  if (file.size <= 0 || file.size > 15 * 1024 * 1024) {
    throw new Error("Photo must be under 15 MB.");
  }
  const objUrl = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = objUrl;
    await img.decode();
    const maxEdge = 1600;
    const scale = Math.min(1, maxEdge / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable.");
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return {
      mimeType: "image/jpeg",
      dataUrl: canvas.toDataURL("image/jpeg", 0.88),
    };
  } finally {
    URL.revokeObjectURL(objUrl);
  }
}