import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  ExternalLink,
  Globe,
  KeyRound,
  Layers,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Star,
  Trash2,
  Wifi,
  X,
} from 'lucide-react';
import {
  addProviderKey,
  addProviderKeyModel,
  deleteProviderKey,
  fetchProviderCatalog,
  fetchProviderDetails,
  fetchProviderLiveModels,
  ProviderCenterApiError,
  removeProviderKeyModel,
  setDefaultProviderKey,
  testOfficialProviderConnection,
  updateProviderKey,
  type CatalogAuditSummary,
  type LiveDiscoveredModel,
  type ProviderConnectionTestRecord,
  type ProviderDetailResponse,
  type ProviderSummaryItem,
} from '@/lib/providerCenterApi';
import {
  DIRECT_PROVIDER_ROUTES,
  isProviderCorsBlocked,
  parseCloudflareCredential,
} from '@/lib/directAiTransport';
import { isRtlLanguage } from '@/lib/languages';
import { auth } from '@/lib/firebase';
import {
  E2EE_VAULT_UPDATED_EVENT,
  getBrowserVaultStatus,
  getDefaultBrowserKeySecret,
  type VaultStatusSnapshot,
} from '@/lib/e2eeBrowserVault';
import {
  addManualModelId,
  getCachedDiscoveredModels,
  MODELS_DISCOVERY_UPDATED_EVENT,
  removeManualModelId,
  syncAllConfiguredProviders,
  syncProviderModels,
} from '@/lib/providers/modelDiscovery';
import { CustomGatewaysTab } from '@/components/providers/CustomGatewaysTab';
import { AutoSwitchTab } from '@/components/providers/AutoSwitchTab';
import { OpenRouterOAuthCard } from '@/components/providers/OpenRouterOAuthCard';
import { isChatCapableProviderId } from '@/components/providers/QuickConnectGateway';
import {
  isOpenRouterOAuthConnected,
  OPENROUTER_OAUTH_UPDATED_EVENT,
} from '@/lib/providers/openrouterOAuth';
import {
  ProviderConnectionTester,
  ProviderDiagnosticsBar,
} from '@/components/provider-diagnostics';
import {
  SaveRecoveryKeySheet,
  UnlockVaultSheet,
  VaultLockedBanner,
} from '@/components/vault-recovery-sheets';
import { BrokenRingLoader } from '@/components/ui/ActivityLoaders';
import { useBackEntry } from '@/hooks/use-back-entry';
import { BACK_PRIORITY } from '@/lib/platform/backStack';
import './provider-center.css';

type ProviderCenterProps = {
  userId: string | null;
  getIdToken?: () => Promise<string>;
  initialModelTarget?: { provider: string; id: string } | null;
};

type PrimarySectionTab = 'official' | 'custom' | 'routing';

type FilterTab =
  | 'all'
  | 'connected'
  | 'chat'
  | 'code'
  | 'image'
  | 'storage'
  | 'free_tier'
  | 'paid';

type ModelFilterTab = 'all' | 'free' | 'paid' | 'enabled';

function providerInitials(name: string): string {
  const parts = name.replace(/[^A-Za-z0-9\s]/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0]![0]}${parts[1]![0]}`.toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

function validateHttpsRelayUrl(raw: string): {
  valid: boolean;
  normalized: string | null;
} {
  const trimmed = raw.trim();
  if (!trimmed) return { valid: true, normalized: null };
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' || !parsed.hostname) {
      return { valid: false, normalized: null };
    }
    return { valid: true, normalized: parsed.toString().replace(/\/+$/, '') };
  } catch {
    return { valid: false, normalized: null };
  }
}

export function buildCloudflareWorkerRelayTemplate(
  providerId: string,
  providerName: string,
  fallbackBaseUrl?: string | null,
): string {
  const route = DIRECT_PROVIDER_ROUTES[providerId.trim().toLowerCase()];
  const upstreamBase = (route?.baseUrl || fallbackBaseUrl || 'https://api.example.com/v1')
    .trim()
    .replace(/\/+$/, '');
  let upstreamHost = 'api.example.com';
  try {
    upstreamHost = new URL(upstreamBase).hostname;
  } catch {
    // fallback host already set
  }

  return `// Personal Cloudflare Worker Relay for ${providerName}
// Required env var: ALLOWED_ORIGIN = "https://your-yfactory-origin.example"
// Forwards ONLY to ${upstreamHost} and never logs auth headers.
const UPSTREAM_BASE = "${upstreamBase}";
const ALLOWED_UPSTREAM_HOST = "${upstreamHost}";
const UPSTREAM_PREFIX = new URL(UPSTREAM_BASE).pathname.replace(/\\/+$/, "");

export default {
  async fetch(request, env) {
    const allowedOrigin = (env.ALLOWED_ORIGIN || "").trim();
    const origin = request.headers.get("Origin") || "";
    if (!allowedOrigin || origin !== allowedOrigin) {
      return new Response("Forbidden origin", { status: 403 });
    }

    const corsHeaders = {
      "Access-Control-Allow-Origin": allowedOrigin,
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization, Accept",
      "Vary": "Origin",
    };

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }
    if (request.method !== "GET" && request.method !== "POST") {
      return new Response("Method not allowed", { status: 405, headers: corsHeaders });
    }

    const reqUrl = new URL(request.url);
    let forwardPath = reqUrl.pathname;
    while (
      UPSTREAM_PREFIX &&
      (forwardPath === UPSTREAM_PREFIX || forwardPath.startsWith(\`\${UPSTREAM_PREFIX}/\`))
    ) {
      forwardPath = forwardPath.slice(UPSTREAM_PREFIX.length) || "/";
    }
    const targetUrl = new URL(\`\${UPSTREAM_BASE}\${forwardPath}\${reqUrl.search}\`);
    if (targetUrl.hostname !== ALLOWED_UPSTREAM_HOST || targetUrl.protocol !== "https:") {
      return new Response("Invalid upstream host", { status: 400, headers: corsHeaders });
    }

    const forwardHeaders = new Headers();
    const contentType = request.headers.get("Content-Type");
    if (contentType) forwardHeaders.set("Content-Type", contentType);
    const accept = request.headers.get("Accept");
    if (accept) forwardHeaders.set("Accept", accept);
    const auth = request.headers.get("Authorization");
    if (auth) forwardHeaders.set("Authorization", auth);

    const upstream = await fetch(targetUrl.toString(), {
      method: request.method,
      headers: forwardHeaders,
      body: request.method === "POST" ? request.body : undefined,
    });

    const respHeaders = new Headers(upstream.headers);
    for (const [key, value] of Object.entries(corsHeaders)) {
      respHeaders.set(key, value);
    }
    return new Response(upstream.body, {
      status: upstream.status,
      headers: respHeaders,
    });
  },
};`;
}

function getCopy(lang: string) {
  const isFr = lang.toLowerCase().startsWith('fr');
  if (lang.startsWith('ar')) {
    return {
      title: `مركز المزودين والنماذج`,
      subtitle: `جميع شركات الذكاء الاصطناعي ومفاتيحك والنماذج المجانية والمدفوعة في مكان واحد.`,
      basic: `الوضع المبسط`,
      advanced: `الوضع المتقدم`,
      statProviders: `إجمالي الشركات`,
      statConnected: `متصلة بمفتاح`,
      statModels: `نماذج الكتالوج`,
      searchPh: `ابحث عن شركة أو نموذج أو خدمة من أول حرف...`,
      fAll: `الكل`,
      fConn: `المتصلة`,
      fChat: `شات`,
      fCode: `برمجة`,
      fImage: `صور`,
      fVideo: `فيديو`,
      fStorage: `تخزين`,
      fFree: `باقة مجانية`,
      fPaid: `مدفوع`,
      keysCount: (c: number, m: number | null) =>
        m === null ? `${c} مفاتيح · ∞` : `${c}/${m} مفاتيح`,
      modelsCount: (c: number) => `${c} نموذج`,
      stConnected: `متصل`,
      stNotConf: `غير مهيأ`,
      stFailing: `تحقق من المفتاح`,
      stCooldown: `تهدئة مؤقتة`,
      stLocked: `الخزنة مقفلة`,
      stUnavail: `بلا API عامة`,
      keyStatusReady: `جاهز`,
      keyStatusCooldown: `تهدئة مؤقتة`,
      keyStatusLocked: `مقفل`,
      keyStatusFailing: `فشل المصادقة`,
      testKeyBtn: `اختبار`,
      testingKeyBtn: `جارٍ الاختبار...`,
      keyTestOk: (ms: number | null) =>
        ms ? `اتصال ناجح (${ms}ms)` : `اتصال ناجح`,
      backToCenter: `العودة لمركز المزودين`,
      loading: `جارٍ تحميل مركز المزودين...`,
      emptySearch: `لا يوجد مزود مطابق للبحث أو الفلتر الحالي.`,
      keysSection: `مفاتيح API الخاصة بك`,
      keyLimitHint: (c: number, m: number | null) =>
        m === null
          ? `${c} مفتاح محفوظ — عدد غير محدود مع تبديل تلقائي (مشفر بـ AES-256-GCM ومخفي دائماً)`
          : `${c} من ${m} مفاتيح مستخدمة (مشفر بـ AES-256-GCM ومخفي دائماً)`,
      clCloudNamePh: `Cloud Name (مثال: dxyz123)`,
      clApiKeyPh: `API Key (مثال: 123456789012345)`,
      clApiSecretPh: `API Secret (يبقى مشفراً محلياً بـ AES-256-GCM)`,
      clOrUrlHint: `أو الصق رابط cloudinary://api_key:api_secret@cloud_name مباشرةً:`,
      cfFormatLabel: `صيغة مفتاح Cloudflare المطلوبة:`,
      cfAccountIdLabel: `معرّف حساب Cloudflare (Account ID)`,
      cfApiTokenLabel: `توكن Cloudflare API (Workers AI)`,
      cfAccountIdPh: `مثال: 0123456789abcdef0123456789abcdef`,
      cfApiTokenPh: `الصق Cloudflare API Token هنا...`,
      cfFormatHint: `يُحفظ المفتاح مشفراً بصيغة accountId:apiToken. انسخ Account ID من لوحة Cloudflare Workers AI وأنشئ API Token بصلاحية Workers AI (Read/Edit).`,
      cfReplaceHint: `أدخل القيمة بالصيغة المطلوبة: accountId:apiToken`,
      cfKeyInvalid: `صيغة مفتاح Cloudflare غير صالحة. يجب إدخال Account ID و API Token بصيغة accountId:apiToken (دون مسافات أو روابط في Account ID).`,
      cfRelayHint: `أدخل رابط الـ Worker الأساسي فقط (مثال: https://cf-relay.your-subdomain.workers.dev) دون إضافة /client/v4. سيرسل YFactory مسارات /accounts/{accountId}/ai/... تلقائياً.`,
      agnesKeyPh: `الصق مفتاح Agnes AI API هنا...`,
      addKeyBtn: `إضافة مفتاح API`,
      keyLabelPh: `اسم اختياري للمفتاح (مثلاً: المفتاح الرئيسي)`,
      keyValPh: `الصق مفتاح API هنا...`,
      relayUrlLabel: `رابط Custom Relay (اختياري — HTTPS)`,
      relayUrlLabelCors: `رابط Custom Relay الشخصي (موصى به لتجاوز حظر CORS)`,
      relayUrlPh: `https://my-relay.your-subdomain.workers.dev`,
      relayUrlHint: `اتركه فارغاً للاتصال المباشر من المتصفح، أو أدخل رابط HTTPS لوسيط شخصي تملكه.`,
      relayUrlHintCors: `هذا المزود يحظر طلبات المتصفح المباشرة (CORS). أدخل رابط HTTPS لوسيط شخصي تملكه (مثل Cloudflare Worker الخاص بك) أو استخدم OpenRouter كبديل.`,
      relayUrlInvalid: `يجب أن يبدأ رابط Custom Relay بـ https:// ويكون عنواناً صالحاً.`,
      editRelay: `رابط Relay`,
      editRelayPh: `https://my-relay.workers.dev (اتركه فارغاً للإزالة)`,
      corsBadge: `محجوب بـ CORS`,
      corsPanelTitle: `هذا المزود يحظر الاتصال المباشر من المتصفح (CORS)`,
      corsPanelBody: `تعمل طلبات YFactory مباشرةً من المتصفح دون خادم وسيط. لاستخدام هذا المزود مباشرةً، أضف رابط Custom Relay شخصي تملكه (HTTPS) على المفتاح أدناه، ولا تستخدم أبداً خدمات Proxy عامة.`,
      corsPanelOrHint: `كما يدعم هذا المزود التحويل التلقائي عبر مفتاح OpenRouter الخاص بك إذا كان مضافاً في مركز المزودين.`,
      workerSummary: `قالب Cloudflare Worker شخصي (مقيّد بـ ALLOWED_ORIGIN)`,
      workerNote: `اضبط متغير البيئة ALLOWED_ORIGIN على نطاق YFactory الخاص بك. القالب يمرر الطلبات لنطاق المزود الرسمي فقط، ويزيل تلقائياً أي تكرار لبادئة المسار (مثل /client/v4)، ولا يسجّل ترويسات المصادقة.`,
      copyTemplate: `نسخ القالب`,
      copiedTemplate: `تم النسخ`,
      makeDef: `تعيين كمفتاح افتراضي`,
      saveKey: `حفظ المفتاح`,
      cancel: `إلغاء`,
      defBadge: `افتراضي`,
      setDef: `تعيين كافتراضي`,
      rename: `تسمية`,
      replace: `استبدال`,
      del: `حذف`,
      replacePh: `أدخل مفتاح API الجديد...`,
      renamePh: `الاسم الجديد للمفتاح...`,
      save: `حفظ`,
      modelsSection: `النماذج المتاحة (مجانية ومدفوعة)`,
      refreshLive: `تحديث النماذج من المزود`,
      loadingLive: `جارٍ جلب النماذج المباشرة من المزود...`,
      liveLoaded: (n: number) => `تم جلب ${n} نموذجاً مباشرة من واجهة المزود الرسمية.`,
      liveAddKeyHint: `أضف مفتاح API أعلاه لجلب جميع النماذج المجانية والمدفوعة من المزود تلقائياً وتفعيلها في الشات.`,
      modelSearchPh: `ابحث في نماذج هذه الشركة...`,
      mfAll: `الكل`,
      mfFree: `مجاني / Free`,
      mfPaid: `مدفوع / Paid`,
      mfEnabled: `المفعّلة في الشات`,
      enableChat: `تفعيل للشات`,
      enabledChat: `مفعّل في الشات`,
      manualModelPh: `أضف معرّف نموذج يدوياً (مثل openrouter/free أو llama-3.3-70b-versatile)`,
      addModel: `إضافة نموذج`,
      noModelsMatch: `لا توجد نماذج مطابقة.`,
      inactiveToggle: (n: number) => `نماذج متوقفة أو قديمة غير مفعّلة (${n})`,
      officialLinks: `الروابط الرسمية والتوثيق`,
      transparency: `شفافية الاتصال الرسمي (How YFactory Connects)`,
      notAvail: `غير متاح`,
      linkWebsite: `الموقع الرسمي`,
      linkPlatform: `منصة API الرسمية`,
      linkDocs: `توثيق API الرسمي`,
      linkKeyPage: `صفحة إنشاء المفتاح`,
      linkUsage: `لوحة الاستخدام`,
      linkBilling: `لوحة الفوترة`,
      linkModels: `توثيق النماذج`,
      lblBaseUrl: `عنوان API الأساسي`,
      lblChatEp: `نقطة اتصال الشات`,
      lblAuth: `طريقة المصادقة`,
      lblVerStatus: `حالة التحقق`,
      lblRoute: `مسار الطلبات`,
      routeDesc: `تُرسل الطلبات مباشرةً من المتصفح باستخدام مفتاحك المُفكَّك محلياً (أو عبر رابط Custom Relay خاص بك للمزودين المحجوبين بـ CORS)، دون المرور بخادم YFactory أو أي Proxy خارجي.`,
      lblPricing: `التسعير`,
      lblLimits: `حدود الاستخدام`,
      verOfficial: `نطاق رسمي متحقق منه`,
      verPending: `قيد التحقق`,
      verNoApi: `لا توجد API عامة رسمية`,
      openWeightsNote: `Open Weights (يتطلب استضافة API — ليس مجانياً تلقائياً)`,
      savedOk: `تم حفظ التغيير بنجاح.`,
      keySavedOk: `تم حفظ المفتاح المشفر بنجاح وجارٍ تحميل النماذج...`,
      delConfirm: `هل تريد حذف هذا المفتاح نهائياً؟`,
      noPublicApiMsg: `هذه الشركة لا توفر API عامة رسمية حالياً ولا يمكن إضافة مفتاح لها.`,
    };
  }
  return {
    title: `Provider Center`,
    subtitle: `All AI companies, encrypted API keys, and free & paid models in one unified center.`,
    basic: `Basic`,
    advanced: `Advanced`,
    statProviders: `Providers`,
    statConnected: `Connected`,
    statModels: `Catalog models`,
    searchPh: `Search providers, models, or services from the 1st letter...`,
    fAll: `All`,
    fConn: `Connected`,
    fChat: `Chat`,
    fCode: `Code`,
    fImage: `Image`,
    fVideo: `Video`,
    fStorage: `Storage`,
    fFree: `Free Tier`,
    fPaid: `Paid`,
    keysCount: (c: number, m: number | null) =>
      m === null ? `${c} keys · ∞` : `${c}/${m} keys`,
    modelsCount: (c: number) => `${c} models`,
    stConnected: `Connected`,
    stNotConf: `Not configured`,
    stFailing: `Check key`,
    stCooldown: `Cooling down`,
    stLocked: isFr ? `Coffre verrouillé` : `Vault Locked`,
    stUnavail: `No public API`,
    keyStatusReady: `Ready`,
    keyStatusCooldown: `Cooldown`,
    keyStatusLocked: isFr ? `Verrouillé` : `Locked`,
    keyStatusFailing: `Auth failed`,
    testKeyBtn: `Test`,
    testingKeyBtn: `Testing...`,
    keyTestOk: (ms: number | null) =>
      ms ? `Connected (${ms}ms)` : `Connected`,
    backToCenter: `Back to Provider Center`,
    loading: `Loading Provider Center...`,
    emptySearch: `No providers match your current search or filter.`,
    keysSection: `Your API Keys`,
    keyLimitHint: (c: number, m: number | null) =>
      m === null
        ? `${c} key(s) saved — unlimited keys with automatic failover (AES-256-GCM encrypted)`
        : `${c} of ${m} keys saved (AES-256-GCM encrypted & hidden)`,
    clCloudNamePh: `Cloud Name (e.g. dxyz123)`,
    clApiKeyPh: `API Key (e.g. 123456789012345)`,
    clApiSecretPh: `API Secret (AES-256-GCM encrypted in browser)`,
    clOrUrlHint: `Or paste full cloudinary://api_key:api_secret@cloud_name URL:`,
    cfFormatLabel: isFr
      ? `Format de clé Cloudflare requis :`
      : `Required Cloudflare key format:`,
    cfAccountIdLabel: isFr
      ? `Identifiant de compte Cloudflare (Account ID)`
      : `Cloudflare Account ID`,
    cfApiTokenLabel: isFr
      ? `Jeton API Cloudflare (Workers AI)`
      : `Cloudflare API Token (Workers AI)`,
    cfAccountIdPh: isFr
      ? `ex. 0123456789abcdef0123456789abcdef`
      : `e.g. 0123456789abcdef0123456789abcdef`,
    cfApiTokenPh: isFr
      ? `Collez votre Cloudflare API Token...`
      : `Paste your Cloudflare API Token...`,
    cfFormatHint: isFr
      ? `Enregistré chiffré au format accountId:apiToken. Copiez votre Account ID depuis Cloudflare Dashboard → Workers AI et créez un API Token avec les permissions Workers AI (Read/Edit).`
      : `Saved encrypted as accountId:apiToken. Copy your Account ID from Cloudflare Dashboard → Workers AI and create an API Token with Workers AI Read/Edit permissions.`,
    cfReplaceHint: isFr
      ? `Format requis : accountId:apiToken (séparés par « : »).`
      : `Required format: accountId:apiToken (Account ID and API Token separated by ":").`,
    cfKeyInvalid: isFr
      ? `Format Cloudflare invalide. Utilisez accountId:apiToken (sans espaces ni URL dans Account ID).`
      : `Invalid Cloudflare key format. Use accountId:apiToken (no spaces or URLs in Account ID).`,
    cfRelayHint: isFr
      ? `Saisissez uniquement l’URL de base de votre Worker (ex. https://cf-relay.your-subdomain.workers.dev) sans ajouter /client/v4. YFactory envoie automatiquement les chemins /accounts/{accountId}/ai/....`
      : `Enter your personal Worker base URL (e.g. https://cf-relay.your-subdomain.workers.dev) without appending /client/v4. YFactory automatically sends /accounts/{accountId}/ai/... paths.`,
    agnesKeyPh: `Paste your Agnes AI API key...`,
    addKeyBtn: `Add API Key`,
    keyLabelPh: `Optional key label (e.g. Primary key)`,
    keyValPh: `Paste your API key...`,
    relayUrlLabel: `Custom Relay URL (Optional — HTTPS)`,
    relayUrlLabelCors: `Personal Custom Relay URL (Recommended for CORS-blocked provider)`,
    relayUrlPh: `https://my-relay.your-subdomain.workers.dev`,
    relayUrlHint: `Leave blank for direct browser requests, or enter your own HTTPS relay URL.`,
    relayUrlHintCors: `This provider blocks direct browser requests (CORS). Enter an HTTPS URL for your own personal relay (e.g., your Cloudflare Worker) or use OpenRouter fallback.`,
    relayUrlInvalid: `Custom Relay URL must be a valid https:// URL.`,
    editRelay: `Relay URL`,
    editRelayPh: `https://my-relay.workers.dev (leave blank to clear)`,
    corsBadge: `CORS-blocked`,
    corsPanelTitle: `Browser-direct requests are blocked by CORS`,
    corsPanelBody: `YFactory sends requests directly from your browser and never routes keys through a backend server. To connect directly, attach your own personal HTTPS Custom Relay URL to a key below. Never use public CORS proxies.`,
    corsPanelOrHint: `This provider also supports automatic OpenRouter fallback if you add your own OpenRouter key in Provider Center.`,
    workerSummary: `Personal Cloudflare Worker Relay Template (locked to ALLOWED_ORIGIN)`,
    workerNote: isFr
      ? `Définissez ALLOWED_ORIGIN sur votre origine YFactory. Ce modèle transmet uniquement vers l’hôte officiel, supprime les préfixes dupliqués (ex. /client/v4) et ne journalise jamais les en-têtes d’authentification.`
      : `Set the ALLOWED_ORIGIN environment variable to your YFactory origin. This template forwards only to the official provider host, safely strips duplicate path prefixes (e.g. /client/v4), and never logs auth headers.`,
    copyTemplate: `Copy template`,
    copiedTemplate: `Copied`,
    makeDef: `Set as default key`,
    saveKey: `Save Key`,
    cancel: `Cancel`,
    defBadge: `Default`,
    setDef: `Set default`,
    rename: `Rename`,
    replace: `Replace`,
    del: `Delete`,
    replacePh: `Paste replacement API key...`,
    renamePh: `New key label...`,
    save: `Save`,
    modelsSection: `Available Models (Free & Paid)`,
    refreshLive: `Refresh Live Models`,
    loadingLive: `Fetching live models from provider API...`,
    liveLoaded: (n: number) => `Loaded ${n} live models directly from the official provider API.`,
    liveAddKeyHint: `Add your API key above to automatically load all free & paid models from this provider.`,
    modelSearchPh: `Search models for this provider...`,
    mfAll: `All`,
    mfFree: `Free`,
    mfPaid: `Paid`,
    mfEnabled: `Enabled in Chat`,
    enableChat: `Enable`,
    enabledChat: `Enabled`,
    manualModelPh: `Add exact model ID manually (e.g. openrouter/free, llama-3.3-70b-versatile)`,
    addModel: `Add model`,
    noModelsMatch: `No matching models found.`,
    inactiveToggle: (n: number) => `Deprecated / unavailable models (${n})`,
    officialLinks: `Official Links & Documentation`,
    transparency: `Official API Transparency (How YFactory Connects)`,
    notAvail: `Not available`,
    linkWebsite: `Official Website`,
    linkPlatform: `API Platform`,
    linkDocs: `API Documentation`,
    linkKeyPage: `API Key Creation Page`,
    linkUsage: `Usage Dashboard`,
    linkBilling: `Billing Dashboard`,
    linkModels: `Models Documentation`,
    lblBaseUrl: `Official API Base URL`,
    lblChatEp: `Chat Endpoint`,
    lblAuth: `Authentication Method`,
    lblVerStatus: `Verification Status`,
    lblRoute: `Request Routing`,
    routeDesc: `Requests run directly from your browser using locally decrypted keys (or your own Custom Relay URL for CORS-blocked providers) — never through YFactory Backend or any third-party proxy.`,
    lblPricing: `Pricing`,
    lblLimits: `Usage Limits`,
    verOfficial: `Verified Official Endpoint`,
    verPending: `Verification Pending`,
    verNoApi: `No Official Public API`,
    openWeightsNote: `Open weights (hosted API — not automatically free)`,
    savedOk: `Saved successfully.`,
    keySavedOk: `Encrypted key saved. Loading provider models...`,
    delConfirm: `Permanently delete this API key?`,
    noPublicApiMsg: `This provider does not offer an official public API.`,
  };
}

function capLabel(cap: string, isAr: boolean): string {
  const map: Record<string, [string, string]> = {
    chat: ['Chat', 'شات'],
    code: ['Code', 'برمجة'],
    image_generation: ['Image', 'صور'],
    image_editing: ['Image Edit', 'تعديل صور'],
    image_understanding: ['Vision', 'رؤية'],
    video_generation: ['Video', 'فيديو'],
    image_to_video: ['Img→Video', 'صورة→فيديو'],
    storage: ['Storage', 'تخزين'],
  };
  const pair = map[cap];
  return pair ? (isAr ? pair[1] : pair[0]) : cap;
}

export default function ProviderCenter({
  userId,
  getIdToken,
  initialModelTarget = null,
}: ProviderCenterProps) {
  const { i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const isRtl = isRtlLanguage(locale);
  const isAr = locale.startsWith('ar');
  const ui = getCopy(locale);

  const [sectionTab, setSectionTab] = useState<PrimarySectionTab>('official');
  const [syncingAll, setSyncingAll] = useState(false);
  const [syncAllNotice, setSyncAllNotice] = useState('');
  const [, setDiscoveryTick] = useState(0);
  const [mode, setMode] = useState<'basic' | 'advanced'>('basic');
  const [providers, setProviders] = useState<ProviderSummaryItem[]>([]);
  const [audit, setAudit] = useState<CatalogAuditSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterTab>('all');

  const [selectedId, setSelectedId] = useState<string | null>(
    initialModelTarget?.provider ?? null,
  );
  useBackEntry(selectedId !== null, () => setSelectedId(null), {
    priority: BACK_PRIORITY.subView + 1,
    kind: 'view',
  });
  const [detail, setDetail] = useState<ProviderDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [detailNotice, setDetailNotice] = useState('');

  const [liveModels, setLiveModels] = useState<LiveDiscoveredModel[]>([]);
  const [liveSupported, setLiveSupported] = useState(false);
  const [liveLoading, setLiveLoading] = useState(false);
  const [liveError, setLiveError] = useState('');
  const [modelSearch, setModelSearch] = useState('');
  const [modelFilter, setModelFilter] = useState<ModelFilterTab>('all');
  const [manualModelId, setManualModelId] = useState('');
  const [modelBusyId, setModelBusyId] = useState<string | null>(null);

  const [addFormOpen, setAddFormOpen] = useState(false);
  const [newKeyLabel, setNewKeyLabel] = useState('');
  const [newKeyValue, setNewKeyValue] = useState('');
  const [newKeyRelayUrl, setNewKeyRelayUrl] = useState('');
  const [clCloudName, setClCloudName] = useState('');
  const [clApiKey, setClApiKey] = useState('');
  const [clApiSecret, setClApiSecret] = useState('');
  const [cfAccountId, setCfAccountId] = useState('');
  const [cfAccountTouched, setCfAccountTouched] = useState(false);
  const [cfApiToken, setCfApiToken] = useState('');
  const [newKeyDefault, setNewKeyDefault] = useState(true);
  const [keyBusy, setKeyBusy] = useState(false);
  const [testingKeyId, setTestingKeyId] = useState<string | null>(null);
  const [copiedWorkerFor, setCopiedWorkerFor] = useState<string | null>(null);
  const [keyTestResults, setKeyTestResults] = useState<
    Record<string, ProviderConnectionTestRecord>
  >({});
  const [editKeyState, setEditKeyState] = useState<{
    keyId: string;
    kind: 'rename' | 'replace' | 'relay';
    value: string;
    touched?: boolean;
  } | null>(null);

  const loadCatalog = useCallback(async () => {
    if (!getIdToken) return;
    setLoading(true);
    setError('');
    try {
      const token = await getIdToken();
      const data = await fetchProviderCatalog(token);
      setProviders(data.providers);
      setAudit(data.auditSummary);
    } catch (err) {
      setError(
        err instanceof ProviderCenterApiError
          ? err.message
          : 'Could not load Provider Center.',
      );
    } finally {
      setLoading(false);
    }
  }, [getIdToken]);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog, userId]);

  const [vaultStatus, setVaultStatus] = useState<VaultStatusSnapshot | null>(null);
  const [openRouterOAuthConnected, setOpenRouterOAuthConnected] = useState<boolean>(() =>
    isOpenRouterOAuthConnected(),
  );
  const [unlockSheetOpen, setUnlockSheetOpen] = useState(false);
  const [saveSheetKey, setSaveSheetKey] = useState<string | null>(null);
  const accountIdentifier = auth?.currentUser?.email || userId || 'yfactory-account';

  const refreshVaultStatus = useCallback(async () => {
    if (!userId) return;
    try {
      const st = await getBrowserVaultStatus();
      setVaultStatus(st);
    } catch {
      // ignore transient status errors
    }
  }, [userId]);

  useEffect(() => {
    void refreshVaultStatus();
    const onVaultChange = () => {
      void refreshVaultStatus();
      void loadCatalog();
    };
    const onDiscoveryChange = () => {
      setDiscoveryTick((t) => t + 1);
    };
    const onOpenRouterOAuthChange = () => {
      setOpenRouterOAuthConnected(isOpenRouterOAuthConnected());
      setDiscoveryTick((t) => t + 1);
      void refreshVaultStatus();
      void loadCatalog();
      if (detail?.provider.id === 'openrouter' && getIdToken) {
        void getIdToken()
          .then((token) => fetchProviderDetails(token, 'openrouter'))
          .then((next) => setDetail(next))
          .catch(() => undefined);
      }
    };
    window.addEventListener(E2EE_VAULT_UPDATED_EVENT, onVaultChange);
    window.addEventListener(MODELS_DISCOVERY_UPDATED_EVENT, onDiscoveryChange);
    window.addEventListener(OPENROUTER_OAUTH_UPDATED_EVENT, onOpenRouterOAuthChange);
    return () => {
      window.removeEventListener(E2EE_VAULT_UPDATED_EVENT, onVaultChange);
      window.removeEventListener(MODELS_DISCOVERY_UPDATED_EVENT, onDiscoveryChange);
      window.removeEventListener(OPENROUTER_OAUTH_UPDATED_EVENT, onOpenRouterOAuthChange);
    };
  }, [refreshVaultStatus, loadCatalog, detail?.provider.id, getIdToken]);

  const handleSyncAllModels = useCallback(async () => {
    setSyncingAll(true);
    setSyncAllNotice('');
    try {
      const res = await syncAllConfiguredProviders({ forceRefresh: true });
      setDiscoveryTick((t) => t + 1);
      setSyncAllNotice(
        isAr
          ? `تمت مزامنة ${res.totalModels} نموذجاً من ${res.results.length} مزوّد${res.failedCount > 0 ? ` (${res.failedCount} تعذر)` : ''}.`
          : `Synced ${res.totalModels} model(s) across ${res.results.length} provider(s)${res.failedCount > 0 ? ` (${res.failedCount} failed)` : ''}.`,
      );
    } catch {
      setSyncAllNotice(
        isAr ? 'تعذرت مزامنة بعض النماذج.' : 'Could not sync all providers.',
      );
    } finally {
      setSyncingAll(false);
    }
  }, [isAr]);

  const loadLiveModels = useCallback(
    async (providerId: string, preferredKeyId?: string) => {
      if (!getIdToken) return;
      setLiveLoading(true);
      setLiveError('');
      try {
        const secret = await getDefaultBrowserKeySecret(providerId, preferredKeyId).catch(() => null);
        if (secret?.value) {
          const synced = await syncProviderModels({
            providerId,
            apiKey: secret.value,
            baseUrl: secret.customBaseUrl ?? null,
            forceRefresh: true,
          });
          setLiveSupported(true);
          setLiveModels(
            synced.models.map((m) => ({
              modelId: m.id,
              modelName: m.label,
              pricingTier: m.pricingTier ?? 'unknown',
              ...(m.contextWindow ? { contextLength: m.contextWindow } : {}),
              source: 'live_api' as const,
            })),
          );
          if (synced.error && synced.models.length === 0) {
            setLiveError(synced.error);
          }
          return;
        }
        const token = await getIdToken();
        const res = await fetchProviderLiveModels(token, providerId, preferredKeyId);
        setLiveSupported(res.supported);
        setLiveModels(res.models);
        if (res.error) setLiveError(res.error);
      } catch (err) {
        setLiveModels([]);
        setLiveError(
          err instanceof ProviderCenterApiError
            ? err.message
            : 'Could not fetch live models.',
        );
      } finally {
        setLiveLoading(false);
      }
    },
    [getIdToken],
  );

  const openProvider = useCallback(
    async (providerId: string) => {
      if (!getIdToken) return;
      setSelectedId(providerId);
      setDetailLoading(true);
      setDetailError('');
      setDetailNotice('');
      setLiveModels([]);
      setLiveError('');
      setLiveSupported(false);
      setModelSearch('');
      setModelFilter('all');
      setManualModelId('');
      setAddFormOpen(false);
      setEditKeyState(null);
      setKeyTestResults({});
      setClCloudName('');
      setClApiKey('');
      setClApiSecret('');
      setCfAccountId('');
      setCfAccountTouched(false);
      setCfApiToken('');
      setNewKeyValue('');
      setNewKeyLabel('');
      setNewKeyRelayUrl('');
      setCopiedWorkerFor(null);
      try {
        const token = await getIdToken();
        const data = await fetchProviderDetails(token, providerId);
        setDetail(data);
        if (data.keys.length > 0) {
          const defKey = data.keys.find((k) => k.isDefault) ?? data.keys[0];
          void loadLiveModels(providerId, defKey?.id);
        }
      } catch (err) {
        setDetailError(
          err instanceof ProviderCenterApiError
            ? err.message
            : 'Could not load provider details.',
        );
      } finally {
        setDetailLoading(false);
      }
    },
    [getIdToken, loadLiveModels],
  );

  useEffect(() => {
    if (initialModelTarget?.provider) {
      void openProvider(initialModelTarget.provider);
    }
  }, [initialModelTarget?.provider, openProvider]);

  const filteredProviders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return providers.filter((p) => {
      if (filter === 'connected' && p.connectionStatus !== 'connected') return false;
      if (filter === 'chat' && !p.capabilities.includes('chat')) return false;
      if (filter === 'code' && !p.capabilities.includes('code')) return false;
      if (
        filter === 'image' &&
        !p.capabilities.includes('image_generation') &&
        !p.capabilities.includes('image_editing')
      ) {
        return false;
      }
      if (filter === 'storage' && !p.capabilities.includes('storage')) {
        return false;
      }
      if (
        filter === 'free_tier' &&
        !p.accessTypes.includes('free_tier') &&
        !p.accessTypes.includes('free')
      ) {
        return false;
      }
      if (filter === 'paid' && !p.accessTypes.includes('paid')) return false;
      if (!q) return true;
      const localizedCaps = p.capabilities.flatMap((cap) => [
        cap,
        capLabel(cap, false),
        capLabel(cap, true),
      ]);
      const hay = [
        p.id,
        p.name,
        p.shortDescription,
        p.pricingSummary,
        p.connectionDetails.apiBaseUrl ?? '',
        ...localizedCaps,
        ...p.modelNamesPreview,
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [providers, search, filter]);

  const connectedCount = useMemo(
    () => providers.filter((p) => p.connectionStatus === 'connected').length,
    [providers],
  );

  const connectedChatCount = useMemo(
    () =>
      providers.filter(
        (p) =>
          p.connectionStatus === 'connected' &&
          isChatCapableProviderId(p.id) &&
          (p.capabilities.includes('chat') || p.chatAdapterReady),
      ).length,
    [providers],
  );

  const activeKey = useMemo(() => {
    if (!detail || detail.keys.length === 0) return null;
    return detail.keys.find((k) => k.isDefault) ?? detail.keys[0] ?? null;
  }, [detail]);

  const enabledModelSet = useMemo(
    () => new Set(activeKey?.models ?? []),
    [activeKey],
  );

  const mergedModels = useMemo(() => {
    const list: Array<{
      modelId: string;
      modelName: string;
      pricingTier: 'free' | 'paid' | 'open_weights' | 'unknown';
      category: string;
      source: 'live' | 'catalog' | 'saved';
      hosts?: string[];
      notes?: string;
    }> = [];
    const seen = new Set<string>();

    // 1. Live discovered models first
    for (const lm of liveModels) {
      if (seen.has(lm.modelId)) continue;
      seen.add(lm.modelId);
      list.push({
        modelId: lm.modelId,
        modelName: lm.modelName,
        pricingTier: lm.pricingTier,
        category: 'text_chat',
        source: 'live',
      });
    }

    // 2. Saved models on the key (if not already in live)
    for (const savedId of activeKey?.models ?? []) {
      if (seen.has(savedId)) continue;
      seen.add(savedId);
      list.push({
        modelId: savedId,
        modelName: savedId,
        pricingTier: savedId.includes(':free') || savedId === 'openrouter/free' ? 'free' : 'unknown',
        category: 'text_chat',
        source: 'saved',
      });
    }

    // 3. Catalog models for this provider
    for (const cm of detail?.models ?? []) {
      if (cm.modelId === 'various' || seen.has(cm.modelId)) continue;
      seen.add(cm.modelId);
      const tier =
        cm.accessType === 'free' || cm.accessType === 'free_tier'
          ? 'free'
          : cm.accessType === 'open_weights_hosted' || cm.accessType === 'paid_open_weights'
            ? 'open_weights'
            : 'paid';
      list.push({
        modelId: cm.modelId,
        modelName: cm.modelName,
        pricingTier: tier,
        category: cm.category,
        source: 'catalog',
        hosts: cm.apiHosts,
        notes: cm.notes,
      });
    }

    const q = modelSearch.trim().toLowerCase();
    return list.filter((item) => {
      if (modelFilter === 'free' && item.pricingTier !== 'free') return false;
      if (modelFilter === 'paid' && item.pricingTier !== 'paid') return false;
      if (modelFilter === 'enabled' && !enabledModelSet.has(item.modelId)) return false;
      if (!q) return true;
      return (
        item.modelId.toLowerCase().includes(q) ||
        item.modelName.toLowerCase().includes(q)
      );
    });
  }, [liveModels, activeKey, detail, modelSearch, modelFilter, enabledModelSet]);

  const resolveNewKeyValue = (): string => {
    const pid = detail?.provider.id;
    if (pid === 'cloudinary') {
      if (newKeyValue.trim()) return newKeyValue.trim();
      const cn = clCloudName.trim();
      const ak = clApiKey.trim();
      const sec = clApiSecret.trim();
      if (cn && ak && sec) {
        return `cloudinary://${encodeURIComponent(ak)}:${encodeURIComponent(sec)}@${cn}`;
      }
      return '';
    }
    if (pid === 'cloudflare') {
      const acc = cfAccountId.trim();
      const tok = cfApiToken.trim();
      if (acc && tok) {
        const candidate = `${acc}:${tok}`;
        return parseCloudflareCredential(candidate) ? candidate : '';
      }
      if (newKeyValue.trim()) {
        return parseCloudflareCredential(newKeyValue) ? newKeyValue.trim() : '';
      }
      return '';
    }
    return newKeyValue.trim();
  };

  const handleAddKey = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!detail || !getIdToken || keyBusy) return;
    const resolvedVal = resolveNewKeyValue();
    if (!resolvedVal) {
      if (detail.provider.id === 'cloudflare' && (cfAccountId.trim() || cfApiToken.trim())) {
        setCfAccountTouched(true);
        setDetailError(ui.cfKeyInvalid);
      }
      return;
    }
    const relayCheck = validateHttpsRelayUrl(newKeyRelayUrl);
    if (!relayCheck.valid) {
      setDetailError(ui.relayUrlInvalid);
      return;
    }
    setKeyBusy(true);
    setDetailError('');
    setDetailNotice('');
    try {
      const token = await getIdToken();
      const created = await addProviderKey(token, detail.provider.id, {
        label: newKeyLabel.trim() || undefined,
        value: resolvedVal,
        makeDefault: newKeyDefault,
        customBaseUrl: relayCheck.normalized,
      });
      setNewKeyLabel('');
      setNewKeyValue('');
      setNewKeyRelayUrl('');
      setClCloudName('');
      setClApiKey('');
      setClApiSecret('');
      setCfAccountId('');
      setCfAccountTouched(false);
      setCfApiToken('');
      setAddFormOpen(false);
      setDetailNotice(ui.keySavedOk);
      const refreshed = await fetchProviderDetails(token, detail.provider.id);
      setDetail(refreshed);
      void loadCatalog();
      void loadLiveModels(detail.provider.id, created.id);
    } catch (err) {
      setDetailError(
        err instanceof ProviderCenterApiError ? err.message : 'Could not save API key.',
      );
    } finally {
      setKeyBusy(false);
    }
  };

  const handleTestSingleKey = async (keyId: string) => {
    if (!detail || !getIdToken || testingKeyId) return;
    setTestingKeyId(keyId);
    setDetailError('');
    try {
      const token = await getIdToken();
      const result = await testOfficialProviderConnection(token, detail.provider.id, {
        keyId,
      });
      setKeyTestResults((prev) => ({ ...prev, [keyId]: result }));
      const refreshed = await fetchProviderDetails(token, detail.provider.id);
      setDetail(refreshed);
      void loadCatalog();
    } catch (err) {
      setDetailError(
        err instanceof ProviderCenterApiError ? err.message : 'Connection test failed.',
      );
    } finally {
      setTestingKeyId(null);
    }
  };


  const handleSetDefault = async (keyId: string) => {
    if (!detail || !getIdToken || keyBusy) return;
    setKeyBusy(true);
    setDetailError('');
    try {
      const token = await getIdToken();
      await setDefaultProviderKey(token, detail.provider.id, keyId);
      const refreshed = await fetchProviderDetails(token, detail.provider.id);
      setDetail(refreshed);
      setDetailNotice(ui.savedOk);
      void loadCatalog();
    } catch (err) {
      setDetailError(
        err instanceof ProviderCenterApiError ? err.message : 'Could not update default key.',
      );
    } finally {
      setKeyBusy(false);
    }
  };

  const handleEditKeySubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!detail || !editKeyState || !getIdToken || keyBusy) {
      return;
    }
    if (editKeyState.kind !== 'relay' && !editKeyState.value.trim()) {
      return;
    }
    let payload: { label?: string; value?: string; customBaseUrl?: string | null };
    if (editKeyState.kind === 'relay') {
      const relayCheck = validateHttpsRelayUrl(editKeyState.value);
      if (!relayCheck.valid) {
        setEditKeyState({ ...editKeyState, touched: true });
        setDetailError(ui.relayUrlInvalid);
        return;
      }
      payload = { customBaseUrl: relayCheck.normalized };
    } else if (editKeyState.kind === 'rename') {
      payload = { label: editKeyState.value.trim() };
    } else {
      const nextVal = editKeyState.value.trim();
      if (detail.provider.id === 'cloudflare' && !parseCloudflareCredential(nextVal)) {
        setEditKeyState({ ...editKeyState, touched: true });
        setDetailError(ui.cfKeyInvalid);
        return;
      }
      payload = { value: nextVal };
    }
    const editedKeyId = editKeyState.keyId;
    const editedKind = editKeyState.kind;
    setKeyBusy(true);
    setDetailError('');
    try {
      const token = await getIdToken();
      await updateProviderKey(
        token,
        detail.provider.id,
        editedKeyId,
        payload,
      );
      setEditKeyState(null);
      setKeyTestResults((prev) => {
        if (!(editedKeyId in prev)) return prev;
        const next = { ...prev };
        delete next[editedKeyId];
        return next;
      });
      const refreshed = await fetchProviderDetails(token, detail.provider.id);
      setDetail(refreshed);
      setDetailNotice(ui.savedOk);
      void loadCatalog();
      if (editedKind === 'relay' || editedKind === 'replace') {
        void loadLiveModels(detail.provider.id, editedKeyId);
      }
    } catch (err) {
      setDetailError(
        err instanceof ProviderCenterApiError ? err.message : 'Could not update key.',
      );
    } finally {
      setKeyBusy(false);
    }
  };

  const handleDeleteKey = async (keyId: string) => {
    if (!detail || !getIdToken || keyBusy) return;
    if (!window.confirm(ui.delConfirm)) return;
    setKeyBusy(true);
    setDetailError('');
    try {
      const token = await getIdToken();
      await deleteProviderKey(token, detail.provider.id, keyId);
      const refreshed = await fetchProviderDetails(token, detail.provider.id);
      setDetail(refreshed);
      if (refreshed.keys.length === 0) setLiveModels([]);
      setDetailNotice(ui.savedOk);
      void loadCatalog();
    } catch (err) {
      setDetailError(
        err instanceof ProviderCenterApiError ? err.message : 'Could not delete key.',
      );
    } finally {
      setKeyBusy(false);
    }
  };

  const handleToggleModel = async (modelId: string) => {
    if (!detail || !activeKey || !getIdToken || modelBusyId) return;
    setModelBusyId(modelId);
    setDetailError('');
    try {
      const token = await getIdToken();
      const removing = enabledModelSet.has(modelId);
      const updatedKey = removing
        ? await removeProviderKeyModel(token, detail.provider.id, activeKey.id, modelId)
        : await addProviderKeyModel(token, detail.provider.id, activeKey.id, modelId);
      if (removing) {
        removeManualModelId(detail.provider.id, modelId);
      } else {
        addManualModelId(detail.provider.id, modelId);
      }
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              keys: prev.keys.map((k) => (k.id === updatedKey.id ? updatedKey : k)),
            }
          : prev,
      );
    } catch (err) {
      setDetailError(
        err instanceof ProviderCenterApiError ? err.message : 'Could not update model.',
      );
    } finally {
      setModelBusyId(null);
    }
  };

  const handleAddManualModel = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const id = manualModelId.trim();
    if (!detail || !activeKey || !getIdToken || !id || modelBusyId) return;
    setModelBusyId(id);
    setDetailError('');
    try {
      const token = await getIdToken();
      const updatedKey = await addProviderKeyModel(token, detail.provider.id, activeKey.id, id);
      addManualModelId(detail.provider.id, id);
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              keys: prev.keys.map((k) => (k.id === updatedKey.id ? updatedKey : k)),
            }
          : prev,
      );
      setManualModelId('');
      setDetailNotice(ui.savedOk);
    } catch (err) {
      setDetailError(
        err instanceof ProviderCenterApiError ? err.message : 'Could not add model.',
      );
    } finally {
      setModelBusyId(null);
    }
  };

  const statusText = (st: ProviderSummaryItem['connectionStatus']) => {
    if (st === 'connected') return ui.stConnected;
    if (st === 'locked') return ui.stLocked;
    if (st === 'failing') return ui.stFailing;
    if (st === 'cooldown') return ui.stCooldown;
    if (st === 'unavailable') return ui.stUnavail;
    return ui.stNotConf;
  };

  const renderVaultSheets = () => (
    <>
      <UnlockVaultSheet
        open={unlockSheetOpen}
        accountIdentifier={accountIdentifier}
        locale={locale}
        isLegacyLocked={vaultStatus?.isLegacyLocked === true}
        onClose={() => setUnlockSheetOpen(false)}
        onUnlocked={() => {
          void refreshVaultStatus();
          void loadCatalog();
          if (selectedId) void openProvider(selectedId);
        }}
        onResetComplete={(newKey) => {
          setSaveSheetKey(newKey);
          void refreshVaultStatus();
          void loadCatalog();
          if (selectedId) void openProvider(selectedId);
        }}
      />
      <SaveRecoveryKeySheet
        open={Boolean(saveSheetKey)}
        recoveryKey={saveSheetKey ?? ''}
        accountIdentifier={accountIdentifier}
        locale={locale}
        onClose={() => setSaveSheetKey(null)}
      />
    </>
  );

  if (selectedId) {
    const p = detail?.provider;
    return (
      <section className="pc-root" dir={isRtl ? 'rtl' : 'ltr'} data-testid="provider-detail-view">
        {vaultStatus?.state === 'locked' && (
          <VaultLockedBanner
            locale={locale}
            lockedKeyCount={vaultStatus.lockedKeyCount}
            isLegacyLocked={vaultStatus.isLegacyLocked}
            onUnlockClick={() => setUnlockSheetOpen(true)}
          />
        )}
        <div className="pc-detail-header">
          <button
            type="button"
            className="pc-back-btn"
            onClick={() => {
              setSelectedId(null);
              setDetail(null);
            }}
          >
            <ArrowLeft size={16} aria-hidden="true" />
            <span>{ui.backToCenter}</span>
          </button>
          <div className="pc-mode-switch" role="group" aria-label="View mode">
            <button
              type="button"
              className={mode === 'basic' ? 'is-active' : ''}
              onClick={() => setMode('basic')}
            >
              {ui.basic}
            </button>
            <button
              type="button"
              className={mode === 'advanced' ? 'is-active' : ''}
              onClick={() => setMode('advanced')}
            >
              {ui.advanced}
            </button>
          </div>
        </div>

        {detailLoading ? (
          <div className="pc-empty-box">
            <BrokenRingLoader size={22} label={ui.loading} />
          </div>
        ) : !p ? (
          <div className="pc-banner-err" role="alert">
            <AlertCircle size={16} />
            <span>{detailError || 'Provider not found.'}</span>
          </div>
        ) : (() => {
          const corsBlocked = isProviderCorsBlocked(p.id);
          const routeInfo = DIRECT_PROVIDER_ROUTES[p.id.trim().toLowerCase()];
          const workerTemplate = corsBlocked
            ? buildCloudflareWorkerRelayTemplate(
                p.id,
                p.name,
                p.connectionDetails.apiBaseUrl,
              )
            : '';
          const newKeyRelayValid = validateHttpsRelayUrl(newKeyRelayUrl).valid;
          const cfAccountTrimmed = cfAccountId.trim();
          const cfAccountInvalid =
            p.id === 'cloudflare' &&
            cfAccountTouched &&
            cfAccountTrimmed.length > 0 &&
            (/^https?$/i.test(cfAccountTrimmed) || /[\s:/?#]/.test(cfAccountTrimmed));
          const editRelayInvalid =
            editKeyState?.kind === 'relay' &&
            !validateHttpsRelayUrl(editKeyState.value).valid;
          const editCfReplaceInvalid =
            p.id === 'cloudflare' &&
            editKeyState?.kind === 'replace' &&
            Boolean(editKeyState.touched) &&
            editKeyState.value.trim().length > 0 &&
            !parseCloudflareCredential(editKeyState.value);

          const handleCopyWorkerTemplate = async () => {
            try {
              await navigator.clipboard.writeText(workerTemplate);
              setCopiedWorkerFor(p.id);
              window.setTimeout(() => {
                setCopiedWorkerFor((cur) => (cur === p.id ? null : cur));
              }, 2000);
            } catch {
              // Ignore clipboard permission errors silently
            }
          };

          return (
          <>
            <div className="pc-panel">
              <div className="pc-card-head">
                <span className="pc-logo" aria-hidden="true">
                  {providerInitials(p.name)}
                </span>
                <div className="pc-card-title-wrap">
                  <div className="pc-card-name-row">
                    <strong>{p.name}</strong>
                    {p.connectionDetails.verificationStatus === 'verified_official' && (
                      <ShieldCheck size={16} className="pc-verified-dot" />
                    )}
                    <span className={`pc-status-badge is-${p.connectionStatus}`}>
                      {statusText(p.connectionStatus)}
                    </span>
                  </div>
                  <p className="pc-card-desc">{p.shortDescription}</p>
                </div>
              </div>
              <div className="pc-badge-row">
                {p.capabilities
                  .filter((cap) => cap !== 'video_generation' && cap !== 'image_to_video')
                  .map((cap) => (
                    <span className="pc-cap-badge is-gold" key={cap}>
                      {capLabel(cap, isAr)}
                    </span>
                  ))}
                <span className="pc-cap-badge">{p.pricingSummary}</span>
                {corsBlocked && (
                  <span className="pc-cap-badge is-warn">
                    <ShieldAlert size={11} aria-hidden="true" />
                    {ui.corsBadge}
                  </span>
                )}
              </div>
            </div>

            {detailNotice && (
              <div className="pc-banner-ok" role="status">
                <CheckCircle2 size={16} />
                <span>{detailNotice}</span>
              </div>
            )}
            {detailError && (
              <div className="pc-banner-err" role="alert">
                <AlertCircle size={16} />
                <span>{detailError}</span>
              </div>
            )}

            {p.id === 'openrouter' && (
              <OpenRouterOAuthCard
                locale={locale}
                syncingModels={liveLoading}
                onSyncModels={() => loadLiveModels('openrouter')}
                onConnectedChange={(connected) => setOpenRouterOAuthConnected(connected)}
              />
            )}

            {/* API Keys Management */}
            <div className="pc-panel">
              <div className="pc-panel-head">
                <div>
                  <h2>
                    {p.id === 'openrouter' && openRouterOAuthConnected
                      ? isAr
                        ? 'أو أدخل مفتاح API يدوياً'
                        : 'Or enter API key manually'
                      : ui.keysSection}
                  </h2>
                  <small>{ui.keyLimitHint(detail.keys.length, p.maxKeys)}</small>
                </div>
                {p.role !== 'no_public_api' &&
                  (p.maxKeys === null || detail.keys.length < p.maxKeys) && (
                  <button
                    type="button"
                    className="pc-btn is-primary"
                    onClick={() => setAddFormOpen((v) => !v)}
                    data-testid="button-pc-add-key"
                  >
                    <Plus size={15} />
                    <span>{ui.addKeyBtn}</span>
                  </button>
                )}
              </div>

              {p.role === 'no_public_api' && (
                <div className="pc-banner-err">
                  <AlertCircle size={16} />
                  <span>{ui.noPublicApiMsg}</span>
                </div>
              )}

              {corsBlocked && (
                <div className="pc-cors-panel" data-testid="cors-blocked-help-panel">
                  <div className="pc-cors-head">
                    <ShieldAlert size={16} aria-hidden="true" />
                    <strong>{ui.corsPanelTitle}</strong>
                  </div>
                  <p className="pc-cors-body">{ui.corsPanelBody}</p>
                  {p.id === 'cloudflare' && (
                    <p className="pc-cors-body is-muted">
                      {ui.cfFormatLabel}{' '}
                      <code dir="ltr" className="pc-inline-code">
                        accountId:apiToken
                      </code>
                    </p>
                  )}
                  {routeInfo?.openRouterModelPrefix && (
                    <p className="pc-cors-body is-muted">{ui.corsPanelOrHint}</p>
                  )}
                  <details
                    className="pc-worker-details"
                    data-testid="cors-worker-template-details"
                  >
                    <summary className="pc-worker-summary">
                      <span>{ui.workerSummary}</span>
                      <ChevronDown
                        size={15}
                        className="pc-worker-chevron"
                        aria-hidden="true"
                      />
                    </summary>
                    <div className="pc-worker-body">
                      <p className="pc-worker-note">{ui.workerNote}</p>
                      <div className="pc-worker-toolbar">
                        <code dir="ltr" className="pc-worker-host">
                          {routeInfo?.baseUrl ?? p.connectionDetails.apiBaseUrl ?? ''}
                        </code>
                        <button
                          type="button"
                          className="pc-btn"
                          onClick={() => void handleCopyWorkerTemplate()}
                          data-testid="button-copy-worker-template"
                        >
                          {copiedWorkerFor === p.id ? (
                            <Check size={14} aria-hidden="true" />
                          ) : (
                            <Copy size={14} aria-hidden="true" />
                          )}
                          <span>
                            {copiedWorkerFor === p.id
                              ? ui.copiedTemplate
                              : ui.copyTemplate}
                          </span>
                        </button>
                      </div>
                      <div className="pc-worker-code-wrap">
                        <pre className="pc-worker-pre" dir="ltr">
                          <code>{workerTemplate}</code>
                        </pre>
                      </div>
                    </div>
                  </details>
                </div>
              )}

              {addFormOpen && (
                <form className="pc-form" onSubmit={(e) => void handleAddKey(e)}>
                  <input
                    className="pc-input"
                    type="text"
                    maxLength={80}
                    placeholder={ui.keyLabelPh}
                    value={newKeyLabel}
                    onChange={(e) => setNewKeyLabel(e.currentTarget.value)}
                  />
                  {p.id === 'cloudinary' ? (
                    <>
                      <input
                        className="pc-input"
                        type="text"
                        dir="ltr"
                        maxLength={200}
                        placeholder={ui.clCloudNamePh}
                        value={clCloudName}
                        onChange={(e) => setClCloudName(e.currentTarget.value)}
                        data-testid="input-pc-cloudinary-cloudname"
                      />
                      <input
                        className="pc-input"
                        type="text"
                        dir="ltr"
                        maxLength={200}
                        placeholder={ui.clApiKeyPh}
                        value={clApiKey}
                        onChange={(e) => setClApiKey(e.currentTarget.value)}
                        data-testid="input-pc-cloudinary-apikey"
                      />
                      <input
                        className="pc-input"
                        type="password"
                        dir="ltr"
                        maxLength={500}
                        autoComplete="new-password"
                        placeholder={ui.clApiSecretPh}
                        value={clApiSecret}
                        onChange={(e) => setClApiSecret(e.currentTarget.value)}
                        data-testid="input-pc-cloudinary-secret"
                      />
                      <small style={{ color: 'var(--app-secondary)', fontSize: 11.5 }}>
                        {ui.clOrUrlHint}
                      </small>
                      <input
                        className="pc-input"
                        type="password"
                        maxLength={4096}
                        dir="ltr"
                        autoComplete="new-password"
                        placeholder="cloudinary://api_key:api_secret@cloud_name"
                        value={newKeyValue}
                        onChange={(e) => setNewKeyValue(e.currentTarget.value)}
                        data-testid="input-pc-key-value"
                      />
                    </>
                  ) : p.id === 'cloudflare' ? (
                    <div className="pc-cf-key-group" data-testid="pc-cloudflare-key-fields">
                      <div className="pc-field-label">
                        <KeyRound size={13} aria-hidden="true" />
                        <span>{ui.cfFormatLabel}</span>
                        <code dir="ltr" className="pc-inline-code">
                          accountId:apiToken
                        </code>
                      </div>
                      <label className="pc-sub-label" htmlFor="pc-cf-account-id">
                        {ui.cfAccountIdLabel}
                      </label>
                      <input
                        id="pc-cf-account-id"
                        className={`pc-input ${cfAccountInvalid ? 'is-invalid' : ''}`}
                        type="text"
                        dir="ltr"
                        maxLength={200}
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        aria-invalid={cfAccountInvalid}
                        aria-describedby={
                          cfAccountInvalid
                            ? 'pc-cf-format-hint pc-cf-account-err'
                            : 'pc-cf-format-hint'
                        }
                        placeholder={ui.cfAccountIdPh}
                        value={cfAccountId}
                        onChange={(e) => {
                          setCfAccountId(e.currentTarget.value);
                          if (detailError) setDetailError('');
                        }}
                        onBlur={() => setCfAccountTouched(true)}
                        data-testid="input-pc-cloudflare-account"
                      />
                      <label className="pc-sub-label" htmlFor="pc-cf-api-token">
                        {ui.cfApiTokenLabel}
                      </label>
                      <input
                        id="pc-cf-api-token"
                        className="pc-input"
                        type="password"
                        dir="ltr"
                        maxLength={2048}
                        autoComplete="new-password"
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        aria-describedby="pc-cf-format-hint"
                        placeholder={ui.cfApiTokenPh}
                        value={cfApiToken}
                        onChange={(e) => {
                          setCfApiToken(e.currentTarget.value);
                          if (detailError) setDetailError('');
                        }}
                        data-testid="input-pc-cloudflare-token"
                      />
                      <small id="pc-cf-format-hint" className="pc-field-hint">
                        {ui.cfFormatHint}
                      </small>
                      {cfAccountInvalid && (
                        <small id="pc-cf-account-err" className="pc-field-err" role="alert">
                          {ui.cfKeyInvalid}
                        </small>
                      )}
                    </div>
                  ) : (
                    <input
                      className="pc-input"
                      type="password"
                      required
                      maxLength={4096}
                      dir="ltr"
                      autoComplete="new-password"
                      placeholder={p.id === 'agnes' ? ui.agnesKeyPh : ui.keyValPh}
                      value={newKeyValue}
                      onChange={(e) => setNewKeyValue(e.currentTarget.value)}
                      data-testid="input-pc-key-value"
                    />
                  )}
                  <div className={`pc-relay-field ${corsBlocked ? 'is-highlighted' : ''}`}>
                    <label className="pc-field-label" htmlFor="pc-add-relay-url">
                      <Globe size={13} aria-hidden="true" />
                      <span>{corsBlocked ? ui.relayUrlLabelCors : ui.relayUrlLabel}</span>
                    </label>
                    <input
                      id="pc-add-relay-url"
                      className={`pc-input ${!newKeyRelayValid ? 'is-invalid' : ''}`}
                      type="url"
                      inputMode="url"
                      dir="ltr"
                      maxLength={512}
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      aria-invalid={!newKeyRelayValid}
                      aria-describedby={
                        !newKeyRelayValid
                          ? 'pc-add-relay-hint pc-add-relay-err'
                          : 'pc-add-relay-hint'
                      }
                      placeholder={ui.relayUrlPh}
                      value={newKeyRelayUrl}
                      onChange={(e) => setNewKeyRelayUrl(e.currentTarget.value)}
                      data-testid="input-pc-custom-relay-url"
                    />
                    <small id="pc-add-relay-hint" className="pc-field-hint">
                      {p.id === 'cloudflare'
                        ? ui.cfRelayHint
                        : corsBlocked
                          ? ui.relayUrlHintCors
                          : ui.relayUrlHint}
                    </small>
                    {!newKeyRelayValid && (
                      <small id="pc-add-relay-err" className="pc-field-err" role="alert">
                        {ui.relayUrlInvalid}
                      </small>
                    )}
                  </div>
                  <label className="pc-checkbox-row">
                    <input
                      type="checkbox"
                      checked={newKeyDefault}
                      onChange={(e) => setNewKeyDefault(e.currentTarget.checked)}
                    />
                    <span>{ui.makeDef}</span>
                  </label>
                  <div className="pc-key-actions">
                    <button
                      type="submit"
                      className="pc-btn is-primary"
                      disabled={keyBusy || !resolveNewKeyValue() || !newKeyRelayValid}
                      data-testid="button-pc-save-key"
                    >
                      {keyBusy && <BrokenRingLoader size={14} />}
                      <span>{ui.saveKey}</span>
                    </button>
                    <button
                      type="button"
                      className="pc-btn"
                      onClick={() => setAddFormOpen(false)}
                    >
                      {ui.cancel}
                    </button>
                  </div>
                </form>
              )}

              {detail.keys.length > 0 && (
                <div className="pc-key-list">
                  {detail.keys.map((k) => (
                    <div
                      key={k.id}
                      className={`pc-key-row ${k.isDefault ? 'is-default' : ''}`}
                    >
                      <div className="pc-key-top">
                        <div className="pc-key-meta">
                          <div className="pc-card-name-row">
                            <KeyRound size={14} />
                            <strong>{k.label}</strong>
                            {k.isDefault && (
                              <span className="pc-cap-badge is-gold">
                                <Star size={10} />
                                {ui.defBadge}
                              </span>
                            )}
                            <span
                              className={`pc-status-badge is-${
                                k.status === 'ready'
                                  ? 'connected'
                                  : k.status === 'cooldown'
                                    ? 'cooldown'
                                    : k.status === 'locked'
                                      ? 'locked'
                                      : 'failing'
                              }`}
                            >
                              {k.status === 'ready'
                                ? ui.keyStatusReady
                                : k.status === 'cooldown'
                                  ? ui.keyStatusCooldown
                                  : k.status === 'locked'
                                    ? ui.keyStatusLocked
                                    : ui.keyStatusFailing}
                            </span>
                          </div>
                          <code dir="ltr">{k.maskedValue}</code>
                          {k.customBaseUrl && (
                            <div className="pc-key-relay" dir="ltr">
                              <Globe size={12} aria-hidden="true" />
                              <span>{k.customBaseUrl}</span>
                            </div>
                          )}
                          {keyTestResults[k.id] && (
                            <small
                              style={{
                                display: 'block',
                                marginTop: 4,
                                fontSize: 11.5,
                                color: keyTestResults[k.id]!.authenticated
                                  ? 'var(--app-success-text, #34d399)'
                                  : 'var(--app-danger-text, #f87171)',
                              }}
                            >
                              {keyTestResults[k.id]!.authenticated
                                ? `✓ ${ui.keyTestOk(keyTestResults[k.id]!.apiResponseTimeMs ?? keyTestResults[k.id]!.networkLatencyMs)}`
                                : `✕ ${keyTestResults[k.id]!.errorMessage || 'Authentication failed.'}`}
                            </small>
                          )}
                        </div>
                        <div className="pc-key-actions">
                          <button
                            type="button"
                            className="pc-btn"
                            disabled={keyBusy || testingKeyId !== null}
                            onClick={() => void handleTestSingleKey(k.id)}
                            data-testid={`button-pc-test-key-${k.id}`}
                          >
                            {testingKeyId === k.id ? (
                              <BrokenRingLoader size={14} />
                            ) : (
                              <Wifi size={13} />
                            )}
                            <span>
                              {testingKeyId === k.id ? ui.testingKeyBtn : ui.testKeyBtn}
                            </span>
                          </button>
                          {!k.isDefault && (
                            <button
                              type="button"
                              className="pc-btn"
                              disabled={keyBusy}
                              onClick={() => void handleSetDefault(k.id)}
                            >
                              <Star size={13} />
                              <span>{ui.setDef}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            className={`pc-btn ${corsBlocked && !k.customBaseUrl ? 'is-accent-outline' : ''}`}
                            disabled={keyBusy}
                            onClick={() =>
                              setEditKeyState({
                                keyId: k.id,
                                kind: 'relay',
                                value: k.customBaseUrl ?? '',
                              })
                            }
                            data-testid={`button-pc-edit-relay-${k.id}`}
                          >
                            <Globe size={13} />
                            <span>{ui.editRelay}</span>
                          </button>
                          <button
                            type="button"
                            className="pc-btn"
                            disabled={keyBusy}
                            onClick={() =>
                              setEditKeyState({
                                keyId: k.id,
                                kind: 'rename',
                                value: k.label,
                              })
                            }
                          >
                            <Pencil size={13} />
                            <span>{ui.rename}</span>
                          </button>
                          <button
                            type="button"
                            className="pc-btn"
                            disabled={keyBusy}
                            onClick={() =>
                              setEditKeyState({
                                keyId: k.id,
                                kind: 'replace',
                                value: '',
                              })
                            }
                          >
                            <RefreshCw size={13} />
                            <span>{ui.replace}</span>
                          </button>
                          <button
                            type="button"
                            className="pc-btn is-danger"
                            disabled={keyBusy}
                            onClick={() => void handleDeleteKey(k.id)}
                          >
                            <Trash2 size={13} />
                            <span>{ui.del}</span>
                          </button>
                        </div>
                      </div>

                      {editKeyState?.keyId === k.id && (
                        <form
                          className="pc-edit-key-form"
                          onSubmit={(e) => void handleEditKeySubmit(e)}
                        >
                          <div className="pc-inline-add-model">
                            <input
                              className={`pc-input ${
                                editRelayInvalid || editCfReplaceInvalid ? 'is-invalid' : ''
                              }`}
                              type={
                                editKeyState.kind === 'replace'
                                  ? 'password'
                                  : editKeyState.kind === 'relay'
                                    ? 'url'
                                    : 'text'
                              }
                              inputMode={editKeyState.kind === 'relay' ? 'url' : undefined}
                              dir={
                                editKeyState.kind === 'replace' ||
                                editKeyState.kind === 'relay'
                                  ? 'ltr'
                                  : 'auto'
                              }
                              autoCorrect="off"
                              autoCapitalize="none"
                              spellCheck={false}
                              aria-invalid={editRelayInvalid || editCfReplaceInvalid}
                              aria-describedby={
                                p.id === 'cloudflare' && editKeyState.kind === 'replace'
                                  ? editCfReplaceInvalid
                                    ? `pc-edit-hint-${k.id} pc-edit-err-${k.id}`
                                    : `pc-edit-hint-${k.id}`
                                  : p.id === 'cloudflare' && editKeyState.kind === 'relay'
                                    ? editRelayInvalid
                                      ? `pc-edit-hint-${k.id} pc-edit-err-${k.id}`
                                      : `pc-edit-hint-${k.id}`
                                    : editRelayInvalid
                                      ? `pc-edit-err-${k.id}`
                                      : undefined
                              }
                              placeholder={
                                editKeyState.kind === 'relay'
                                  ? ui.editRelayPh
                                  : editKeyState.kind === 'replace'
                                    ? p.id === 'cloudinary'
                                      ? 'cloudinary://api_key:api_secret@cloud_name'
                                      : p.id === 'cloudflare'
                                        ? 'accountId:apiToken'
                                        : ui.replacePh
                                    : ui.renamePh
                              }
                              value={editKeyState.value}
                              onChange={(e) => {
                                setEditKeyState({
                                  ...editKeyState,
                                  value: e.currentTarget.value,
                                });
                                if (detailError) setDetailError('');
                              }}
                              onBlur={() =>
                                setEditKeyState((cur) =>
                                  cur ? { ...cur, touched: true } : cur,
                                )
                              }
                              data-testid={
                                editKeyState.kind === 'relay'
                                  ? 'input-pc-edit-relay-url'
                                  : editKeyState.kind === 'replace'
                                    ? 'input-pc-edit-replace-key'
                                    : undefined
                              }
                            />
                            <button
                              type="submit"
                              className="pc-btn is-primary"
                              disabled={
                                keyBusy ||
                                (editKeyState.kind === 'relay'
                                  ? editRelayInvalid
                                  : !editKeyState.value.trim())
                              }
                            >
                              {ui.save}
                            </button>
                            <button
                              type="button"
                              className="pc-btn"
                              onClick={() => setEditKeyState(null)}
                            >
                              {ui.cancel}
                            </button>
                          </div>
                          {p.id === 'cloudflare' && editKeyState.kind === 'replace' && (
                            <small id={`pc-edit-hint-${k.id}`} className="pc-field-hint">
                              {ui.cfReplaceHint}
                            </small>
                          )}
                          {p.id === 'cloudflare' && editKeyState.kind === 'relay' && (
                            <small id={`pc-edit-hint-${k.id}`} className="pc-field-hint">
                              {ui.cfRelayHint}
                            </small>
                          )}
                          {editRelayInvalid && (
                            <small
                              id={`pc-edit-err-${k.id}`}
                              className="pc-field-err"
                              role="alert"
                            >
                              {ui.relayUrlInvalid}
                            </small>
                          )}
                          {editCfReplaceInvalid && (
                            <small
                              id={`pc-edit-err-${k.id}`}
                              className="pc-field-err"
                              role="alert"
                            >
                              {ui.cfKeyInvalid}
                            </small>
                          )}
                        </form>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Official API Verification & Provider Ping Test */}
            <ProviderConnectionTester
              provider={p}
              activeKeyId={activeKey?.id ?? null}
              activeModelId={activeKey?.models[0] ?? null}
              locale={locale}
              getIdToken={getIdToken}
              onTestFinished={() => void loadCatalog()}
            />

            {/* Live + Catalog Models */}
            <div className="pc-panel">
              <div className="pc-panel-head">
                <div>
                  <h2>{ui.modelsSection}</h2>
                  {liveModels.length > 0 && (
                    <small>{ui.liveLoaded(liveModels.length)}</small>
                  )}
                </div>
                {activeKey && (
                  <button
                    type="button"
                    className="pc-btn"
                    disabled={liveLoading}
                    onClick={() => void loadLiveModels(p.id, activeKey.id)}
                    data-testid="button-pc-refresh-models"
                  >
                    <RefreshCw
                      size={14}
                      className={liveLoading ? 'loading-spinner' : ''}
                    />
                    <span>{ui.refreshLive}</span>
                  </button>
                )}
              </div>

              {!activeKey && p.role !== 'no_public_api' && (
                <p className="pc-card-desc">{ui.liveAddKeyHint}</p>
              )}

              {liveLoading && (
                <div className="pc-banner-ok">
                  <BrokenRingLoader size={14} />
                  <span>{ui.loadingLive}</span>
                </div>
              )}

              {liveError && (
                <div className="pc-banner-err" role="alert">
                  <AlertCircle size={15} />
                  <span>{liveError}</span>
                </div>
              )}

              {activeKey && p.chatAdapterReady && (
                <form
                  className="pc-inline-add-model"
                  onSubmit={(e) => void handleAddManualModel(e)}
                >
                  <input
                    className="pc-input"
                    type="text"
                    dir="ltr"
                    maxLength={200}
                    placeholder={ui.manualModelPh}
                    value={manualModelId}
                    onChange={(e) => setManualModelId(e.currentTarget.value)}
                    data-testid="input-pc-manual-model"
                  />
                  <button
                    type="submit"
                    className="pc-btn is-primary"
                    disabled={!manualModelId.trim() || Boolean(modelBusyId)}
                    data-testid="button-pc-add-manual-model"
                  >
                    <Plus size={14} />
                    <span>{ui.addModel}</span>
                  </button>
                </form>
              )}

              <div className="pc-search-box">
                <Search size={16} aria-hidden="true" />
                <input
                  type="search"
                  value={modelSearch}
                  onChange={(e) => setModelSearch(e.currentTarget.value)}
                  placeholder={ui.modelSearchPh}
                />
                {modelSearch && (
                  <button
                    type="button"
                    className="pc-clear-btn"
                    onClick={() => setModelSearch('')}
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              <div className="pc-filter-strip">
                {(
                  [
                    ['all', ui.mfAll],
                    ['free', ui.mfFree],
                    ['paid', ui.mfPaid],
                    ['enabled', ui.mfEnabled],
                  ] as const
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    className={`pc-filter-pill ${modelFilter === k ? 'is-active' : ''}`}
                    onClick={() => setModelFilter(k)}
                  >
                    {lbl}
                  </button>
                ))}
              </div>

              <div className="pc-model-list">
                {mergedModels.length === 0 ? (
                  <div className="pc-empty-box">{ui.noModelsMatch}</div>
                ) : (
                  mergedModels.map((m) => {
                    const enabled = enabledModelSet.has(m.modelId);
                    const busy = modelBusyId === m.modelId;
                    return (
                      <div
                        key={m.modelId}
                        className={`pc-model-row ${enabled ? 'is-enabled' : ''}`}
                      >
                        <div className="pc-model-info">
                          <strong dir="ltr">{m.modelName}</strong>
                          <code dir="ltr">{m.modelId}</code>
                          <div className="pc-badge-row">
                            {m.pricingTier === 'free' && (
                              <span className="pc-cap-badge is-free">Free</span>
                            )}
                            {m.pricingTier === 'paid' && (
                              <span className="pc-cap-badge">Paid</span>
                            )}
                            {m.pricingTier === 'open_weights' && (
                              <span className="pc-cap-badge">
                                {ui.openWeightsNote}
                              </span>
                            )}
                            {m.category === 'image_generation' && (
                              <span className="pc-cap-badge">{capLabel('image_generation', isAr)}</span>
                            )}
                            {m.category === 'media_storage' && (
                              <span className="pc-cap-badge">{capLabel('storage', isAr)}</span>
                            )}
                            {m.source === 'live' && liveSupported && (
                              <span className="pc-cap-badge is-gold">Live API</span>
                            )}
                          </div>
                        </div>
                        {activeKey && p.chatAdapterReady && m.category === 'text_chat' && (
                          <button
                            type="button"
                            className={`pc-model-toggle ${enabled ? 'is-enabled' : ''}`}
                            disabled={Boolean(modelBusyId)}
                            onClick={() => void handleToggleModel(m.modelId)}
                          >
                            {busy ? (
                              <BrokenRingLoader size={14} />
                            ) : enabled ? (
                              <Check size={14} />
                            ) : (
                              <Plus size={14} />
                            )}
                            <span>{enabled ? ui.enabledChat : ui.enableChat}</span>
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {detail.inactiveModels.length > 0 && (
                <details>
                  <summary style={{ cursor: 'pointer', fontSize: 12.5, color: 'var(--app-secondary)' }}>
                    {ui.inactiveToggle(detail.inactiveModels.length)}
                  </summary>
                  <div className="pc-model-list" style={{ marginTop: 8 }}>
                    {detail.inactiveModels.map((im) => (
                      <div key={im.id} className="pc-model-row">
                        <div className="pc-model-info">
                          <strong dir="ltr">{im.modelName}</strong>
                          <code dir="ltr">{im.modelId}</code>
                        </div>
                        <span className="pc-status-badge is-unavailable">
                          {im.rawAccessType}
                        </span>
                      </div>
                    ))}
                  </div>
                </details>
              )}
            </div>

            {/* Advanced Mode: Official Links + API Transparency */}
            {mode === 'advanced' && (
              <>
                <div className="pc-panel">
                  <div className="pc-panel-head">
                    <h2>{ui.officialLinks}</h2>
                  </div>
                  <div className="pc-links-grid">
                    {(
                      [
                        [ui.linkWebsite, p.officialLinks.website],
                        [ui.linkPlatform, p.officialLinks.apiPlatform],
                        [ui.linkDocs, p.officialLinks.docsUrl],
                        [ui.linkKeyPage, p.officialLinks.apiKeyPage],
                        [ui.linkUsage, p.officialLinks.usageDashboard],
                        [ui.linkBilling, p.officialLinks.billingDashboard],
                        [ui.linkModels, p.officialLinks.modelsDocsUrl],
                      ] as const
                    ).map(([label, href]) =>
                      href ? (
                        <a
                          key={label}
                          href={href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="pc-link-tile"
                        >
                          <span>{label}</span>
                          <ExternalLink size={14} aria-hidden="true" />
                        </a>
                      ) : (
                        <span key={label} className="pc-link-tile is-missing">
                          <span>{label}</span>
                          <small>{ui.notAvail}</small>
                        </span>
                      ),
                    )}
                  </div>
                </div>

                <div className="pc-panel">
                  <div className="pc-panel-head">
                    <h2>{ui.transparency}</h2>
                  </div>
                  <dl className="pc-tech-dl">
                    <div className="pc-tech-row">
                      <dt>{ui.lblVerStatus}</dt>
                      <dd>
                        {p.connectionDetails.verificationStatus === 'verified_official'
                          ? ui.verOfficial
                          : p.connectionDetails.verificationStatus === 'no_public_api'
                            ? ui.verNoApi
                            : ui.verPending}
                      </dd>
                    </div>
                    <div className="pc-tech-row">
                      <dt>{ui.lblBaseUrl}</dt>
                      <dd dir="ltr">{p.connectionDetails.apiBaseUrl ?? ui.notAvail}</dd>
                    </div>
                    <div className="pc-tech-row">
                      <dt>{ui.lblChatEp}</dt>
                      <dd dir="ltr">{p.connectionDetails.chatEndpoint ?? ui.notAvail}</dd>
                    </div>
                    <div className="pc-tech-row">
                      <dt>{ui.lblAuth}</dt>
                      <dd dir="ltr">{p.connectionDetails.authMethod ?? ui.notAvail}</dd>
                    </div>
                    <div className="pc-tech-row">
                      <dt>{ui.lblRoute}</dt>
                      <dd>{ui.routeDesc}</dd>
                    </div>
                    <div className="pc-tech-row">
                      <dt>{ui.lblPricing}</dt>
                      <dd>{p.pricingSummary}</dd>
                    </div>
                    <div className="pc-tech-row">
                      <dt>{ui.lblLimits}</dt>
                      <dd>{p.usageLimitsNote}</dd>
                    </div>
                  </dl>
                </div>
              </>
            )}
          </>
          );
        })()}
        {renderVaultSheets()}
      </section>
    );
  }

  return (
    <section className="pc-root" dir={isRtl ? 'rtl' : 'ltr'} data-testid="provider-center">
      {vaultStatus?.state === 'locked' && (
        <VaultLockedBanner
          locale={locale}
          lockedKeyCount={vaultStatus.lockedKeyCount}
          isLegacyLocked={vaultStatus.isLegacyLocked}
          onUnlockClick={() => setUnlockSheetOpen(true)}
        />
      )}
      <div className="pc-top-bar">
        <div className="pc-title-block">
          <h1>{ui.title}</h1>
          <p>{ui.subtitle}</p>
        </div>
        {sectionTab === 'official' && (
          <div className="pc-v2-top-actions">
            <button
              type="button"
              className="pc-btn pc-v2-touch"
              disabled={syncingAll}
              onClick={() => void handleSyncAllModels()}
              data-testid="button-sync-all-models"
            >
              {syncingAll ? (
                <BrokenRingLoader size={14} />
              ) : (
                <RefreshCw size={14} />
              )}
              <span>
                {syncingAll
                  ? isAr
                    ? 'جارٍ المزامنة...'
                    : 'Syncing...'
                  : isAr
                    ? 'مزامنة كل النماذج'
                    : 'Sync All Models'}
              </span>
            </button>
            <div className="pc-mode-switch" role="group" aria-label="View mode">
              <button
                type="button"
                className={mode === 'basic' ? 'is-active' : ''}
                onClick={() => setMode('basic')}
              >
                {ui.basic}
              </button>
              <button
                type="button"
                className={mode === 'advanced' ? 'is-active' : ''}
                onClick={() => setMode('advanced')}
              >
                {ui.advanced}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Primary Section Tabs: Official | Custom URL | Routing */}
      <div className="pc-v2-primary-tabs" role="tablist" aria-label="Provider Center sections">
        <button
          type="button"
          role="tab"
          aria-selected={sectionTab === 'official'}
          className={`pc-v2-primary-tab ${sectionTab === 'official' ? 'is-active' : ''}`}
          onClick={() => setSectionTab('official')}
          data-testid="tab-pc-official"
        >
          {isAr ? 'الرسميون' : locale.toLowerCase().startsWith('fr') ? 'Officiels' : 'Official'}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={sectionTab === 'custom'}
          className={`pc-v2-primary-tab ${sectionTab === 'custom' ? 'is-active' : ''}`}
          onClick={() => setSectionTab('custom')}
          data-testid="tab-pc-custom"
        >
          {isAr ? 'روابط مخصصة' : locale.toLowerCase().startsWith('fr') ? 'URL perso' : 'Custom URL'}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={sectionTab === 'routing'}
          className={`pc-v2-primary-tab ${sectionTab === 'routing' ? 'is-active' : ''}`}
          onClick={() => setSectionTab('routing')}
          data-testid="tab-pc-routing"
        >
          {isAr ? 'التوجيه' : locale.toLowerCase().startsWith('fr') ? 'Routage' : 'Routing'}
        </button>
      </div>

      {sectionTab === 'custom' ? (
        <div key="custom">
          <CustomGatewaysTab locale={locale} />
          {renderVaultSheets()}
        </div>
      ) : sectionTab === 'routing' ? (
        <div key="routing">
          <AutoSwitchTab locale={locale} getIdToken={getIdToken} />
          {renderVaultSheets()}
        </div>
      ) : (
        <div key="official" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {!openRouterOAuthConnected && connectedChatCount === 0 && (
            <div data-testid="provider-center-openrouter-hero">
              <OpenRouterOAuthCard
                locale={locale}
                syncingModels={syncingAll}
                onSyncModels={handleSyncAllModels}
                onConnectedChange={(connected) => setOpenRouterOAuthConnected(connected)}
              />
            </div>
          )}

          {syncAllNotice && (
            <div className="pc-v2-banner-ok" role="status">
              <CheckCircle2 size={15} />
              <span>{syncAllNotice}</span>
            </div>
          )}

          <div className="pc-stats-strip" role="status" aria-live="polite">
            <span className="pc-stats-strip-item">
              <strong>{providers.length}</strong>
              <span>{ui.statProviders}</span>
            </span>
            <span className="pc-stats-strip-sep" aria-hidden="true">·</span>
            <span className="pc-stats-strip-item">
              <strong>{connectedCount}</strong>
              <span>{ui.statConnected}</span>
            </span>
            <span className="pc-stats-strip-sep" aria-hidden="true">·</span>
            <span className="pc-stats-strip-item">
              <strong>{audit?.verifiedActiveModels ?? 0}</strong>
              <span>{ui.statModels}</span>
            </span>
          </div>

          <ProviderDiagnosticsBar
            locale={locale}
            getIdToken={getIdToken}
            onSelectProvider={(pid) => void openProvider(pid)}
          />

          <label className="pc-search-box">
            <Search size={17} aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.currentTarget.value)}
              placeholder={ui.searchPh}
              aria-label={ui.searchPh}
              data-testid="input-pc-search"
            />
            {search && (
              <button
                type="button"
                className="pc-clear-btn"
                onClick={() => setSearch('')}
                aria-label={ui.cancel}
              >
                <X size={14} />
              </button>
            )}
          </label>

          <div className="pc-filter-strip" role="tablist">
            {(
              [
                ['all', ui.fAll],
                ['connected', ui.fConn],
                ['chat', ui.fChat],
                ['code', ui.fCode],
                ['image', ui.fImage],
                ['storage', ui.fStorage],
                ['free_tier', ui.fFree],
                ['paid', ui.fPaid],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={filter === k}
                className={`pc-filter-pill ${filter === k ? 'is-active' : ''}`}
                onClick={() => setFilter(k)}
              >
                {lbl}
              </button>
            ))}
          </div>

          {error && (
            <div className="pc-banner-err" role="alert">
              <AlertCircle size={16} />
              <span>{error}</span>
            </div>
          )}

          {loading ? (
            <div className="pc-empty-box">
              <BrokenRingLoader size={22} label={ui.loading} />
              <p>{ui.loading}</p>
            </div>
          ) : filteredProviders.length === 0 ? (
            <div className="pc-empty-box">
              <Layers size={24} />
              <p>{ui.emptySearch}</p>
            </div>
          ) : (
            <div className="pc-grid">
              {filteredProviders.map((provider) => {
                const discoveredCount = getCachedDiscoveredModels(provider.id).length;
                return (
                  <button
                    type="button"
                    key={provider.id}
                    className={`pc-card ${
                      provider.connectionStatus === 'connected' ? 'is-connected' : ''
                    }`}
                    onClick={() => void openProvider(provider.id)}
                    data-testid={`card-provider-${provider.id}`}
                  >
                    <div className="pc-card-head">
                      <span className="pc-logo" aria-hidden="true">
                        {providerInitials(provider.name)}
                      </span>
                      <div className="pc-card-title-wrap">
                        <div className="pc-card-name-row">
                          <strong>{provider.name}</strong>
                          {provider.connectionDetails.verificationStatus ===
                            'verified_official' && (
                            <ShieldCheck size={14} className="pc-verified-dot" />
                          )}
                        </div>
                        <span className={`pc-status-badge is-${provider.connectionStatus}`}>
                          {statusText(provider.connectionStatus)}
                        </span>
                      </div>
                    </div>

                    <p className="pc-card-desc">{provider.shortDescription}</p>

                    <div className="pc-badge-row">
                      {provider.capabilities
                        .filter((cap) => cap !== 'video_generation' && cap !== 'image_to_video')
                        .slice(0, 4)
                        .map((cap) => (
                          <span className="pc-cap-badge" key={cap}>
                            {capLabel(cap, isAr)}
                          </span>
                        ))}
                      {(provider.accessTypes.includes('free_tier') ||
                        provider.accessTypes.includes('free')) && (
                        <span className="pc-cap-badge is-free">{ui.fFree}</span>
                      )}
                      {discoveredCount > 0 && (
                        <span className="pc-cap-badge is-gold">
                          {isAr ? `${discoveredCount} متزامن` : `${discoveredCount} synced`}
                        </span>
                      )}
                      {provider.id === 'openrouter' && openRouterOAuthConnected && (
                        <span className="pc-cap-badge is-free">
                          {isAr ? 'حساب OAuth' : 'OAuth'}
                        </span>
                      )}
                      {isProviderCorsBlocked(provider.id) && (
                        <span className="pc-cap-badge is-warn">
                          <ShieldAlert size={10} aria-hidden="true" />
                          {ui.corsBadge}
                        </span>
                      )}
                    </div>

                    {mode === 'advanced' && provider.connectionDetails.apiBaseUrl && (
                      <code
                        dir="ltr"
                        style={{
                          fontSize: 10.5,
                          color: 'var(--app-secondary)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {provider.connectionDetails.apiBaseUrl}
                      </code>
                    )}

                    <div className="pc-card-foot">
                      <span>{ui.modelsCount(Math.max(provider.modelCount, discoveredCount))}</span>
                      <span>{ui.keysCount(provider.keyCount, provider.maxKeys)}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
          {renderVaultSheets()}
        </div>
      )}
    </section>
  );
}