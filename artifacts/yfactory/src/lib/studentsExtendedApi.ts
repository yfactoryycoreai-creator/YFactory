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
import { loadChatModels, sendChatCompletion } from "@/lib/chatApi";
import type { StudentGradeLevel, StudentModelSelection } from "@/lib/studentsApi";

export type ExamQuestionType =
  | "multiple_choice"
  | "true_false"
  | "short_answer"
  | "fill_blank"
  | "image_based"
  | "math_problem";

export type ExamMode = "exam" | "practice";
export type ExamDifficulty = "adaptive" | "easy" | "medium" | "hard";

export type ExamQuestionRecord = {
  id: string;
  index: number;
  type: ExamQuestionType;
  topic: string;
  difficulty: "easy" | "medium" | "hard";
  prompt: string;
  options: string[];
  imageUrl: string | null;
  imageCaption: string | null;
  hint: string;
  correctAnswer: string;
  explanation: string;
  userAnswer: string | null;
  isCorrect: boolean | null;
  score: number | null;
  feedback: string | null;
  answeredAt: number | null;
};

export type StudentExamRecord = {
  id: string;
  lessonId: string | null;
  title: string;
  subject: string;
  gradeLevel: StudentGradeLevel;
  mode: ExamMode;
  difficulty: ExamDifficulty;
  topics: string[];
  status: "in_progress" | "completed";
  questions: ExamQuestionRecord[];
  totalQuestions: number;
  answeredCount: number;
  correctCount: number;
  scorePct: number | null;
  weakTopics: string[];
  strongTopics: string[];
  summaryNote: string | null;
  createdAt: number;
  updatedAt: number;
  completedAt: number | null;
};

export type TopicMasteryRecord = {
  id: string;
  topic: string;
  subject: string;
  attempts: number;
  correctCount: number;
  accuracyPct: number;
  difficultyTier: "foundation" | "intermediate" | "advanced";
  status: "needs_review" | "learning" | "mastered";
  lastPracticedAt: number;
};

export type StudentProgressSummary = {
  lessonsStudiedCount: number;
  examsCompletedCount: number;
  averageScorePct: number | null;
  masteredTopics: TopicMasteryRecord[];
  reviewTopics: TopicMasteryRecord[];
  learningTopics: TopicMasteryRecord[];
  examHistory: Array<{
    id: string;
    title: string;
    subject: string;
    mode: ExamMode;
    scorePct: number | null;
    correctCount: number;
    totalQuestions: number;
    status: "in_progress" | "completed";
    completedAt: number | null;
    createdAt: number;
  }>;
  levelTrend: Array<{
    examId: string;
    title: string;
    scorePct: number;
    date: number;
  }>;
  nextRecommendations: Array<{
    kind: "reexplain_weak" | "retest_weak" | "advance_mastered" | "start_first_exam";
    topic: string;
    subject: string;
    reason: string;
  }>;
};

export class StudentsExtendedApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code: string, status: number) {
    super(message);
    this.name = "StudentsExtendedApiError";
    this.code = code;
    this.status = status;
  }
}

function examsCollection(uid: string) {
  if (!firestore) {
    throw new StudentsExtendedApiError(
      "Firebase Firestore is not configured.",
      "firestore_unavailable",
      500,
    );
  }
  return collection(firestore, "users", uid, "studentExams");
}

function masteryCollection(uid: string) {
  if (!firestore) {
    throw new StudentsExtendedApiError(
      "Firebase Firestore is not configured.",
      "firestore_unavailable",
      500,
    );
  }
  return collection(firestore, "users", uid, "studentMastery");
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

function normalizeExam(id: string, data: DocumentData): StudentExamRecord {
  const createdAt = toMillis(data.createdAt);
  const updatedAt = toMillis(data.updatedAt, createdAt);
  const questions = Array.isArray(data.questions)
    ? (data.questions as ExamQuestionRecord[])
    : [];
  return {
    id,
    lessonId: typeof data.lessonId === "string" ? data.lessonId : null,
    title: typeof data.title === "string" ? data.title : "Interactive Exam",
    subject: typeof data.subject === "string" ? data.subject : "General",
    gradeLevel:
      data.gradeLevel === "elementary" ||
      data.gradeLevel === "middle" ||
      data.gradeLevel === "university"
        ? data.gradeLevel
        : "high_school",
    mode: data.mode === "practice" ? "practice" : "exam",
    difficulty:
      data.difficulty === "easy" ||
      data.difficulty === "medium" ||
      data.difficulty === "hard"
        ? data.difficulty
        : "adaptive",
    topics: Array.isArray(data.topics)
      ? data.topics.filter((x): x is string => typeof x === "string")
      : [],
    status: data.status === "completed" ? "completed" : "in_progress",
    questions,
    totalQuestions:
      typeof data.totalQuestions === "number" ? data.totalQuestions : questions.length,
    answeredCount:
      typeof data.answeredCount === "number"
        ? data.answeredCount
        : questions.filter((q) => q.userAnswer !== null).length,
    correctCount:
      typeof data.correctCount === "number"
        ? data.correctCount
        : questions.filter((q) => q.isCorrect === true).length,
    scorePct: typeof data.scorePct === "number" ? data.scorePct : null,
    weakTopics: Array.isArray(data.weakTopics)
      ? data.weakTopics.filter((x): x is string => typeof x === "string")
      : [],
    strongTopics: Array.isArray(data.strongTopics)
      ? data.strongTopics.filter((x): x is string => typeof x === "string")
      : [],
    summaryNote: typeof data.summaryNote === "string" ? data.summaryNote : null,
    createdAt,
    updatedAt,
    completedAt: typeof data.completedAt === "number" ? data.completedAt : null,
  };
}

function normalizeMastery(id: string, data: DocumentData): TopicMasteryRecord {
  const attempts = typeof data.attempts === "number" ? data.attempts : 0;
  const correctCount = typeof data.correctCount === "number" ? data.correctCount : 0;
  const accuracyPct =
    typeof data.accuracyPct === "number"
      ? data.accuracyPct
      : attempts > 0
        ? Math.round((correctCount / attempts) * 100)
        : 0;
  const status: TopicMasteryRecord["status"] =
    accuracyPct >= 80 && attempts >= 2
      ? "mastered"
      : accuracyPct < 60
        ? "needs_review"
        : "learning";
  return {
    id,
    topic: typeof data.topic === "string" ? data.topic : id,
    subject: typeof data.subject === "string" ? data.subject : "General",
    attempts,
    correctCount,
    accuracyPct,
    difficultyTier:
      accuracyPct >= 80
        ? "advanced"
        : accuracyPct >= 55
          ? "intermediate"
          : "foundation",
    status,
    lastPracticedAt: toMillis(data.lastPracticedAt),
  };
}

function masteryDocId(subject: string, topic: string): string {
  return `${subject}_${topic}`
    .toLowerCase()
    .replace(/[^a-z0-9\u0600-\u06FF]+/gi, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 100) || "general_topic";
}

async function resolveExamModel(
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
    models.find((m) => m.provider === "openrouter") ??
    models[0];
  if (!chosen) {
    throw new StudentsExtendedApiError(
      "Add a chat API key in Provider Center to generate exams.",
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

export async function fetchStudentExams(
  _idToken: string,
): Promise<StudentExamRecord[]> {
  const uid = requireSignedInUid();
  const snap = await getDocs(
    query(examsCollection(uid), orderBy("updatedAt", "desc")),
  );
  return snap.docs.map((d) => normalizeExam(d.id, d.data()));
}

export async function generateInteractiveExam(
  idToken: string,
  input: {
    lessonId?: string;
    customTopic?: string;
    focusTopics?: string[];
    subject?: string;
    gradeLevel?: StudentGradeLevel;
    mode: ExamMode;
    difficulty: ExamDifficulty;
    questionCount: number;
    questionTypes: ExamQuestionType[];
    locale: string;
    modelSelection?: StudentModelSelection;
  },
): Promise<StudentExamRecord> {
  const uid = requireSignedInUid();
  const model = await resolveExamModel(idToken, input.modelSelection);

  let lessonContext = "";
  let subject = input.subject?.trim() || "General";
  let gradeLevel: StudentGradeLevel = input.gradeLevel ?? "high_school";
  let topics = [...(input.focusTopics ?? [])];

  if (input.lessonId && firestore) {
    const lSnap = await getDoc(
      doc(firestore, "users", uid, "studentLessons", input.lessonId),
    );
    if (lSnap.exists()) {
      const ld = lSnap.data();
      if (typeof ld.subject === "string" && ld.subject.trim()) subject = ld.subject;
      if (typeof ld.extractedText === "string") {
        lessonContext = ld.extractedText.slice(0, 5000);
      }
      if (topics.length === 0 && Array.isArray(ld.topics)) {
        topics = (ld.topics as unknown[]).map((x) => String(x)).filter(Boolean);
      }
    }
  }
  if (input.customTopic?.trim()) {
    topics = [input.customTopic.trim(), ...topics];
  }
  topics = [...new Set(topics)].slice(0, 8);

  const count = Math.min(20, Math.max(3, Math.floor(input.questionCount) || 6));
  const types =
    input.questionTypes.length > 0 ? input.questionTypes : (["multiple_choice"] as ExamQuestionType[]);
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
        content: [
          `You are an expert exam author writing an interactive ${input.mode} in ${langName}.`,
          `Grade level: ${gradeLevel}. Subject: ${subject}. Difficulty: ${input.difficulty}.`,
          `Allowed question types: ${types.join(", ")}.`,
          'Return STRICT JSON ONLY: {"title":"...","questions":[{"type":"multiple_choice|true_false|short_answer|fill_blank|math_problem","topic":"...","difficulty":"easy|medium|hard","prompt":"...","options":["..."],"hint":"...","correctAnswer":"...","explanation":"..."}]}.',
          "For multiple_choice, provide 4 clear options and set correctAnswer to the exact text of the winning option. For true_false, provide 2 options (True/False in target language).",
        ].join("\n"),
      },
      {
        role: "user",
        content: [
          `Create exactly ${count} well-crafted questions.`,
          topics.length > 0 ? `Focus topics: ${topics.join(", ")}` : "",
          lessonContext ? `Reference lesson:\n${lessonContext}` : "",
        ]
          .filter(Boolean)
          .join("\n\n"),
      },
    ],
  });

  const parsed = tryParseJson(reply);
  const rawQuestions = Array.isArray(parsed?.questions)
    ? (parsed.questions as Array<Record<string, unknown>>)
    : [];

  if (rawQuestions.length === 0) {
    throw new StudentsExtendedApiError(
      "Could not parse generated exam questions. Please retry.",
      "exam_parse_failed",
      502,
    );
  }

  const questions: ExamQuestionRecord[] = rawQuestions.slice(0, count).map((q, idx) => {
    const rawType = String(q.type ?? types[0] ?? "multiple_choice");
    const qType: ExamQuestionType =
      rawType === "true_false" ||
      rawType === "short_answer" ||
      rawType === "fill_blank" ||
      rawType === "image_based" ||
      rawType === "math_problem"
        ? rawType
        : "multiple_choice";
    const opts = Array.isArray(q.options)
      ? q.options.map((o) => String(o).trim()).filter(Boolean)
      : [];
    return {
      id: `q_${idx + 1}_${Date.now()}`,
      index: idx + 1,
      type: qType,
      topic: String(q.topic ?? topics[0] ?? subject).trim(),
      difficulty:
        q.difficulty === "easy" || q.difficulty === "hard" ? q.difficulty : "medium",
      prompt: String(q.prompt ?? "").trim(),
      options: opts,
      imageUrl: null,
      imageCaption: null,
      hint: String(q.hint ?? "").trim(),
      correctAnswer: String(q.correctAnswer ?? "").trim(),
      explanation: String(q.explanation ?? "").trim(),
      userAnswer: null,
      isCorrect: null,
      score: null,
      feedback: null,
      answeredAt: null,
    };
  });

  const now = Date.now();
  const docRef = doc(examsCollection(uid));
  const examData: Record<string, unknown> = stripUndefined({
    lessonId: input.lessonId ?? null,
    title:
      typeof parsed?.title === "string" && parsed.title.trim()
        ? parsed.title.trim().slice(0, 140)
        : `${subject} — ${topics[0] ?? "Exam"}`,
    subject,
    gradeLevel,
    mode: input.mode,
    difficulty: input.difficulty,
    topics: [...new Set([...topics, ...questions.map((q) => q.topic)])].slice(0, 10),
    status: "in_progress",
    questions,
    totalQuestions: questions.length,
    answeredCount: 0,
    correctCount: 0,
    scorePct: null,
    weakTopics: [],
    strongTopics: [],
    summaryNote: null,
    createdAt: now,
    updatedAt: now,
    completedAt: null,
  });

  await setDoc(docRef, { ...examData, serverUpdatedAt: serverTimestamp() });
  return normalizeExam(docRef.id, examData);
}

export async function fetchStudentExamById(
  _idToken: string,
  examId: string,
): Promise<StudentExamRecord> {
  const uid = requireSignedInUid();
  const snap = await getDoc(doc(examsCollection(uid), examId));
  if (!snap.exists()) {
    throw new StudentsExtendedApiError("Exam not found.", "exam_not_found", 404);
  }
  return normalizeExam(snap.id, snap.data());
}

function normalizeAnswerText(val: string): string {
  return val
    .toLowerCase()
    .replace(/[\s\p{P}]+/gu, " ")
    .trim();
}

async function updateTopicMastery(
  uid: string,
  subject: string,
  topic: string,
  isCorrect: boolean,
): Promise<void> {
  const id = masteryDocId(subject, topic);
  const ref = doc(masteryCollection(uid), id);
  const snap = await getDoc(ref);
  const prevAttempts = snap.exists() ? Number(snap.data().attempts) || 0 : 0;
  const prevCorrect = snap.exists() ? Number(snap.data().correctCount) || 0 : 0;
  const attempts = prevAttempts + 1;
  const correctCount = prevCorrect + (isCorrect ? 1 : 0);
  const accuracyPct = Math.round((correctCount / attempts) * 100);
  const status =
    accuracyPct >= 80 && attempts >= 2
      ? "mastered"
      : accuracyPct < 60
        ? "needs_review"
        : "learning";
  const difficultyTier =
    accuracyPct >= 80 ? "advanced" : accuracyPct >= 55 ? "intermediate" : "foundation";

  await setDoc(
    ref,
    {
      topic,
      subject,
      attempts,
      correctCount,
      accuracyPct,
      status,
      difficultyTier,
      lastPracticedAt: Date.now(),
      serverUpdatedAt: serverTimestamp(),
    },
    { merge: true },
  );
}

export async function submitExamAnswerApi(
  idToken: string,
  examId: string,
  input: {
    questionId: string;
    answer: string;
    locale: string;
    modelSelection?: StudentModelSelection;
  },
): Promise<{ exam: StudentExamRecord; question: ExamQuestionRecord }> {
  const uid = requireSignedInUid();
  const ref = doc(examsCollection(uid), examId);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    throw new StudentsExtendedApiError("Exam not found.", "exam_not_found", 404);
  }
  const exam = normalizeExam(snap.id, snap.data());
  const qIdx = exam.questions.findIndex((q) => q.id === input.questionId);
  if (qIdx < 0) {
    throw new StudentsExtendedApiError("Question not found.", "question_not_found", 404);
  }

  const question = { ...exam.questions[qIdx]! };
  const cleanAns = input.answer.trim();
  let isCorrect = false;
  let score = 0;
  let feedback = question.explanation;

  if (question.type === "multiple_choice" || question.type === "true_false") {
    isCorrect =
      normalizeAnswerText(cleanAns) === normalizeAnswerText(question.correctAnswer);
    score = isCorrect ? 100 : 0;
    feedback = isCorrect
      ? question.explanation || (input.locale.startsWith("ar") ? "إجابة صحيحة!" : "Correct!")
      : question.explanation ||
        (input.locale.startsWith("ar")
          ? `الإجابة الصحيحة هي: ${question.correctAnswer}`
          : `Correct answer: ${question.correctAnswer}`);
  } else {
    // Open-ended / fill_blank / math_problem: direct match first, then AI semantic grading
    if (normalizeAnswerText(cleanAns) === normalizeAnswerText(question.correctAnswer)) {
      isCorrect = true;
      score = 100;
    } else {
      try {
        const model = await resolveExamModel(idToken, input.modelSelection);
        const langName = input.locale.startsWith("ar")
          ? "Arabic"
          : input.locale.startsWith("fr")
            ? "French"
            : "English";
        const gradeReply = await sendChatCompletion(idToken, {
          provider: model.provider,
          keyId: model.keyId,
          modelName: model.modelName,
          messages: [
            {
              role: "system",
              content: `You are a fair teacher grading a student answer in ${langName}. Return STRICT JSON ONLY: {"isCorrect":true|false,"score":0-100,"feedback":"1-2 sentences explaining why"}.`,
            },
            {
              role: "user",
              content: `Question: ${question.prompt}\nExpected answer: ${question.correctAnswer}\nStudent answer: ${cleanAns}`,
            },
          ],
        });
        const parsed = tryParseJson(gradeReply);
        if (parsed) {
          isCorrect = parsed.isCorrect === true || Number(parsed.score) >= 70;
          score =
            typeof parsed.score === "number"
              ? Math.max(0, Math.min(100, Math.round(parsed.score)))
              : isCorrect
                ? 100
                : 0;
          if (typeof parsed.feedback === "string" && parsed.feedback.trim()) {
            feedback = parsed.feedback.trim();
          }
        }
      } catch {
        isCorrect = false;
        score = 0;
      }
    }
  }

  const now = Date.now();
  question.userAnswer = cleanAns;
  question.isCorrect = isCorrect;
  question.score = score;
  question.feedback = feedback;
  question.answeredAt = now;

  const updatedQuestions = [...exam.questions];
  updatedQuestions[qIdx] = question;

  const answeredCount = updatedQuestions.filter((q) => q.userAnswer !== null).length;
  const correctCount = updatedQuestions.filter((q) => q.isCorrect === true).length;

  await updateDoc(ref, {
    questions: stripUndefined(updatedQuestions),
    answeredCount,
    correctCount,
    updatedAt: now,
    serverUpdatedAt: serverTimestamp(),
  });

  await updateTopicMastery(uid, exam.subject, question.topic, isCorrect).catch(
    () => undefined,
  );

  const refreshed = await getDoc(ref);
  return {
    exam: normalizeExam(refreshed.id, refreshed.data() ?? {}),
    question,
  };
}

export async function finishInteractiveExamApi(
  _idToken: string,
  examId: string,
  input: { locale: string; modelSelection?: StudentModelSelection },
): Promise<StudentExamRecord> {
  const uid = requireSignedInUid();
  const ref = doc(examsCollection(uid), examId);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    throw new StudentsExtendedApiError("Exam not found.", "exam_not_found", 404);
  }
  const exam = normalizeExam(snap.id, snap.data());
  const total = Math.max(1, exam.questions.length);
  const correctCount = exam.questions.filter((q) => q.isCorrect === true).length;
  const scorePct = Math.round((correctCount / total) * 100);

  const topicStats = new Map<string, { ok: number; total: number }>();
  for (const q of exam.questions) {
    const cur = topicStats.get(q.topic) ?? { ok: 0, total: 0 };
    cur.total += 1;
    if (q.isCorrect) cur.ok += 1;
    topicStats.set(q.topic, cur);
  }
  const weakTopics: string[] = [];
  const strongTopics: string[] = [];
  for (const [topic, st] of topicStats.entries()) {
    if (st.ok / st.total >= 0.7) strongTopics.push(topic);
    else weakTopics.push(topic);
  }

  const summaryNote = input.locale.startsWith("ar")
    ? `أنهيت الاختبار بنتيجة ${scorePct}% (${correctCount} من ${total}). ${
        weakTopics.length > 0
          ? `المواضيع التي تحتاج مراجعة: ${weakTopics.join("، ")}.`
          : "أداء ممتاز في جميع المواضيع!"
      }`
    : `Completed with ${scorePct}% (${correctCount}/${total}). ${
        weakTopics.length > 0
          ? `Topics to review: ${weakTopics.join(", ")}.`
          : "Strong performance across all topics!"
      }`;

  const now = Date.now();
  await updateDoc(ref, {
    status: "completed",
    correctCount,
    answeredCount: exam.questions.filter((q) => q.userAnswer !== null).length,
    scorePct,
    weakTopics,
    strongTopics,
    summaryNote,
    completedAt: now,
    updatedAt: now,
    serverUpdatedAt: serverTimestamp(),
  });

  const refreshed = await getDoc(ref);
  return normalizeExam(refreshed.id, refreshed.data() ?? {});
}

export async function deleteStudentExamApi(
  _idToken: string,
  examId: string,
): Promise<void> {
  const uid = requireSignedInUid();
  await deleteDoc(doc(examsCollection(uid), examId));
}

export async function fetchStudentProgress(
  _idToken: string,
  locale: string,
): Promise<StudentProgressSummary> {
  const uid = requireSignedInUid();
  if (!firestore) {
    throw new StudentsExtendedApiError(
      "Firebase Firestore is not configured.",
      "firestore_unavailable",
      500,
    );
  }

  const [lessonsSnap, examsSnap, masterySnap] = await Promise.all([
    getDocs(collection(firestore, "users", uid, "studentLessons")),
    getDocs(query(examsCollection(uid), orderBy("createdAt", "desc"))),
    getDocs(masteryCollection(uid)),
  ]);

  const exams = examsSnap.docs.map((d) => normalizeExam(d.id, d.data()));
  const completed = exams.filter((e) => e.status === "completed" && e.scorePct !== null);
  const averageScorePct =
    completed.length > 0
      ? Math.round(
          completed.reduce((sum, e) => sum + (e.scorePct ?? 0), 0) / completed.length,
        )
      : null;

  const masteries = masterySnap.docs.map((d) => normalizeMastery(d.id, d.data()));
  const masteredTopics = masteries.filter((m) => m.status === "mastered");
  const reviewTopics = masteries.filter((m) => m.status === "needs_review");
  const learningTopics = masteries.filter((m) => m.status === "learning");

  const nextRecommendations: StudentProgressSummary["nextRecommendations"] = [];
  for (const weak of reviewTopics.slice(0, 2)) {
    nextRecommendations.push({
      kind: "reexplain_weak",
      topic: weak.topic,
      subject: weak.subject,
      reason: locale.startsWith("ar")
        ? `دقة الإجابات ${weak.accuracyPct}% — يُنصح بإعادة الشرح بطريقة مبسطة.`
        : `Accuracy is ${weak.accuracyPct}% — review with a fresh explanation.`,
    });
  }
  if (reviewTopics[0]) {
    nextRecommendations.push({
      kind: "retest_weak",
      topic: reviewTopics[0].topic,
      subject: reviewTopics[0].subject,
      reason: locale.startsWith("ar")
        ? `اختبر نفسك مجددًا لتثبيت الفهم.`
        : `Retest this topic to lock in mastery.`,
    });
  }
  if (completed.length === 0) {
    nextRecommendations.push({
      kind: "start_first_exam",
      topic: locale.startsWith("ar") ? "أول اختبار تفاعلي" : "First Interactive Quiz",
      subject: "General",
      reason: locale.startsWith("ar")
        ? "ابدأ أول اختبار قصير لقياس مستواك وبناء خريطة تقدمك."
        : "Take your first quick quiz to start tracking topic mastery.",
    });
  }

  return {
    lessonsStudiedCount: lessonsSnap.size,
    examsCompletedCount: completed.length,
    averageScorePct,
    masteredTopics,
    reviewTopics,
    learningTopics,
    examHistory: exams.slice(0, 30).map((e) => ({
      id: e.id,
      title: e.title,
      subject: e.subject,
      mode: e.mode,
      scorePct: e.scorePct,
      correctCount: e.correctCount,
      totalQuestions: e.totalQuestions,
      status: e.status,
      completedAt: e.completedAt,
      createdAt: e.createdAt,
    })),
    levelTrend: completed
      .slice(0, 12)
      .reverse()
      .map((e) => ({
        examId: e.id,
        title: e.title,
        scorePct: e.scorePct ?? 0,
        date: e.completedAt ?? e.updatedAt,
      })),
    nextRecommendations,
  };
}