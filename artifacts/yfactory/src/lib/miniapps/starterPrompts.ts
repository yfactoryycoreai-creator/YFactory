import type { MiniAppCategory } from "./db.ts";

export type MiniAppStarterPrompt = {
  id: string;
  icon: string;
  category: MiniAppCategory;
  titleAr: string;
  titleEn: string;
  titleFr: string;
  promptAr: string;
  promptEn: string;
  promptFr: string;
};

export const MINIAPP_STARTER_PROMPTS: ReadonlyArray<MiniAppStarterPrompt> = [
  {
    id: "expense-tracker",
    icon: "💰",
    category: "finance",
    titleAr: "متتبع المصاريف اليومية",
    titleEn: "Daily Expense Tracker",
    titleFr: "Suivi des dépenses",
    promptAr:
      "أنشئ لي تطبيقاً مصغّراً (Mini-App) لمتابعة المصاريف اليومية باللغة العربية RTL، مع إضافة مصروف (المبلغ، الفئة، ملاحظة، التاريخ)، عرض إجمالي اليوم والشهر، رسم بياني بسيط حسب الفئة، وحفظ كل البيانات أوفلاين باستخدام window.YApp.",
    promptEn:
      "Build me a mobile-first Daily Expense Tracker mini-app with quick add (amount, category, note, date), today/month totals, a simple category breakdown bar, delete entries, and full offline persistence using window.YApp.get/set.",
    promptFr:
      "Crée une mini-application mobile de suivi des dépenses quotidiennes avec ajout rapide (montant, catégorie, note, date), totaux jour/mois, répartition par catégorie et sauvegarde hors ligne via window.YApp.",
  },
  {
    id: "habit-task-tracker",
    icon: "✅",
    category: "productivity",
    titleAr: "متتبع العادات والمهام",
    titleEn: "Habit & Task Tracker",
    titleFr: "Habitudes & Tâches",
    promptAr:
      "أنشئ تطبيقاً مصغّراً لتتبع العادات اليومية والمهام باللغة العربية RTL، يدعم عدّاد الأيام المتتالية (streak)، إضافة/حذف المهام والعادات، تصفية المكتمل، وحفظ التقدم أوفلاين عبر window.YApp.",
    promptEn:
      "Build a Smart Habit & Task Tracker mini-app with daily habit check-ins, streak counters, a quick to-do list, completion progress bar, and offline persistence using window.YApp.get/set.",
    promptFr:
      "Crée une mini-application de suivi des habitudes et des tâches avec séries (streaks), liste de tâches rapide, barre de progression et stockage hors ligne via window.YApp.",
  },
  {
    id: "flashcards",
    icon: "🧠",
    category: "study",
    titleAr: "بطاقات المراجعة الذكية",
    titleEn: "Interactive Flashcards",
    titleFr: "Cartes mémoire (Flashcards)",
    promptAr:
      "أنشئ تطبيقاً مصغّراً لبطاقات المراجعة الذكية (Flashcards) باللغة العربية RTL، يدعم إنشاء مجموعات، إضافة/تعديل بطاقات سؤال وجواب، تقليب البطاقة بلمسة، تقييم (سهل/صعب)، وحفظ كل البطاقات أوفلاين باستخدام window.YApp.",
    promptEn:
      "Build an Interactive Flashcards study mini-app supporting decks, adding Q&A cards, tap-to-flip animation, self-rating (Again / Good / Easy), session progress, and full offline storage using window.YApp.get/set.",
    promptFr:
      "Crée une mini-application de cartes mémoire (Flashcards) avec paquets, ajout de questions/réponses, retournement au toucher, auto-évaluation et stockage hors ligne via window.YApp.",
  },
  {
    id: "invoice-builder",
    icon: "🧾",
    category: "utility",
    titleAr: "منشئ فواتير سريعة",
    titleEn: "Quick Invoice Builder",
    titleFr: "Générateur de factures",
    promptAr:
      "أنشئ تطبيقاً مصغّراً لإنشاء فواتير عمل حر سريعة باللغة العربية RTL، مع اسم العميل، إضافة بنود (الوصف، الكمية، السعر)، حساب الضريبة والخصم والإجمالي تلقائياً، حفظ الفواتير أوفلاين عبر window.YApp، وزر طباعة/مشاركة نظيف.",
    promptEn:
      "Build a Quick Freelance Invoice Builder mini-app with client details, line items (description, qty, price), automatic subtotal/tax/discount/total calculation, saved invoice history via window.YApp.get/set, and a clean print view.",
    promptFr:
      "Crée une mini-application de création rapide de factures freelance avec infos client, lignes (description, qté, prix), calcul auto HT/TVA/remise/TTC, historique hors ligne via window.YApp et vue imprimable.",
  },
];

export function pickStarterPrompt(
  item: MiniAppStarterPrompt,
  locale: string,
): { title: string; prompt: string } {
  const lower = locale.toLowerCase();
  if (lower.startsWith("ar")) {
    return { title: item.titleAr, prompt: item.promptAr };
  }
  if (lower.startsWith("fr")) {
    return { title: item.titleFr, prompt: item.promptFr };
  }
  return { title: item.titleEn, prompt: item.promptEn };
}
