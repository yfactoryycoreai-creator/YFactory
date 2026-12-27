import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import {
  ThinkTagStreamParser,
  TimelineAccumulator,
  deserializeTimelineSteps,
  serializeTimelineSteps,
  shouldShowSummaryRow,
  type NormalizedStreamEvent,
} from "./streaming/timelineNormalizer.ts";
import {
  buildMobileYFactoryAgentSystemPrompt,
  runNativeAgentToolLoop,
  type AgentActionCard,
  type NativeAgentToolHandlers,
} from "./agent/nativeAgentTools.ts";
import {
  filterAndDeduplicateChatModels,
  inferChatCapabilityBadges,
  isChatCompatibleModelId,
} from "./providers/modelFilter.ts";
import {
  DEFAULT_PERSISTED_COMPOSER_TOGGLES,
  readChatComposerToggles,
  readConversationScrollPosition,
  readLastActiveConversationId,
  readSelectedChatModelKey,
  writeChatComposerToggles,
  writeConversationScrollPosition,
  writeLastActiveConversationId,
  writeSelectedChatModelKey,
} from "./appPreferences.ts";
import {
  LOCALE_STORAGE_KEY,
  persistAppLanguage,
  readPersistedAppLanguage,
} from "../i18n.ts";

function installMockLocalStorage() {
  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => store.clear(),
    get length() {
      return store.size;
    },
    key: (index: number) => [...store.keys()][index] ?? null,
  };
  (globalThis as unknown as { window?: unknown }).window = {
    localStorage: mockStorage,
    dispatchEvent: () => true,
  };
  return { store, mockStorage };
}

describe("Batch 1 Mandatory Behavioral Verification Suite (React)", () => {
  it("1. Timeline Normalizer & Deduplication: handles split <think>, ToolStart/ToolEnd, dedup, and hides on plain chat", () => {
    // Plain chat with 0 thinking & 0 tools => STRICT TRUTH: hide Summary row completely
    const plainAcc = new TimelineAccumulator();
    plainAcc.ingest({ type: "AnswerDelta", text: "Hello! Here is your plain answer." });
    plainAcc.finalizeAll();
    assert.equal(plainAcc.snapshot().length, 0);
    assert.equal(shouldShowSummaryRow(plainAcc.snapshot()), false);

    // Split-chunk-safe <think>...</think> parser across arbitrary SSE chunk boundaries
    const parser = new ThinkTagStreamParser();
    const chunks = [
      "<thi",
      "nk>Analyzing the user request carefully.\n",
      "Analyzing the user request carefully.\n", // exact consecutive duplicate
      "Checking live pricing sources.\n",
      "</th",
      "ink>Here is the verified answer.",
    ];
    const events: NormalizedStreamEvent[] = [];
    for (const c of chunks) {
      events.push(...parser.push(c));
    }
    events.push(...parser.flush());

    const acc = new TimelineAccumulator();
    for (const ev of events) {
      acc.ingest(ev);
    }
    acc.ingest({
      type: "ToolStart",
      id: "tool_search_1",
      toolName: "web_search",
      title: "Searching live pricing",
      category: "search",
      inputSummary: "query: current pricing",
    });
    acc.ingest({
      type: "ToolEnd",
      id: "tool_search_1",
      toolName: "web_search",
      title: "Searched live pricing",
      category: "search",
      outputSummary: "Found 6 verified sources.",
      isError: false,
    });
    acc.finalizeAll();

    const steps = acc.snapshot();
    assert.equal(shouldShowSummaryRow(steps), true);

    const thinkingSteps = steps.filter((s) => s.kind === "thinking");
    assert.equal(
      thinkingSteps.length,
      2,
      `Expected deduplicated thinking steps (2), got ${thinkingSteps.length}: ${JSON.stringify(thinkingSteps)}`,
    );
    assert.equal(thinkingSteps[0]?.title, "Analyzing the user request carefully.");
    assert.equal(thinkingSteps[1]?.title, "Checking live pricing sources.");

    const searchStep = steps.find((s) => s.id === "tool_search_1");
    assert.ok(searchStep, "Expected ToolStart/ToolEnd search step");
    assert.equal(searchStep.kind, "search");
    assert.equal(searchStep.status, "done");
    assert.equal(searchStep.outputSummary, "Found 6 verified sources.");

    const answerText = events
      .filter((e): e is { type: "AnswerDelta"; text: string } => e.type === "AnswerDelta")
      .map((e) => e.text)
      .join("");
    assert.equal(answerText, "Here is the verified answer.");
    assert.ok(!answerText.includes("<think>"));
    assert.ok(!answerText.includes("</think>"));
  });

  it("2. Real Agent Tool Execution Loop: invokes web_search, create_or_update_yapp, create_motion_project, manage_ynotes with timeline events", async () => {
    const systemPrompt = buildMobileYFactoryAgentSystemPrompt("fr");
    assert.ok(
      systemPrompt.includes("create_motion_project") && systemPrompt.includes("create_or_update_yapp"),
      "Mobile agent system prompt must instruct real in-app tool execution",
    );
    assert.ok(
      systemPrompt.includes("C:\\Windows") || systemPrompt.toLowerCase().includes("never tell the user to run"),
      "Mobile agent system prompt must forbid desktop/Windows manual script instructions",
    );

    const invoked: string[] = [];
    const handlers: NativeAgentToolHandlers = {
      webSearch: async (query, deep) => {
        invoked.push(`web_search:${query}:${deep}`);
        return { summary: `Verified web results for ${query}`, sourceCount: 4 };
      },
      createOrUpdateYApp: async (args) => {
        invoked.push(`create_or_update_yapp:${args.title}`);
        return { id: "yapp_101", title: args.title, op: "created" };
      },
      createMotionProject: async (args) => {
        invoked.push(`create_motion_project:${args.title}`);
        return { id: "ym_202", title: args.title, sceneCount: args.scenes?.length ?? 2 };
      },
      manageYNotes: async (args) => {
        invoked.push(`manage_ynotes:${args.action}:${args.title ?? ""}`);
        return { id: "note_303", summary: `Saved note ${args.title}` };
      },
      manageMyStories: async () => ({ summary: "ok" }),
      generateImage: async () => ({ summary: "ok" }),
      callMcpTool: async () => ({ output: "ok" }),
    };

    const timelineEvents: NormalizedStreamEvent[] = [];
    const cards: AgentActionCard[] = [];
    let callTurn = 0;

    const result = await runNativeAgentToolLoop({
      initialMessages: [{ role: "user", content: "Research, build mini-app, motion ad, and save a note." }],
      handlers,
      locale: "en",
      onTimelineEvent: (ev) => timelineEvents.push(ev),
      onActionCard: (c) => cards.push(c),
      callModel: async () => {
        callTurn += 1;
        if (callTurn === 1) {
          return {
            text: "",
            toolCalls: [
              {
                id: "tc_1",
                name: "web_search",
                argumentsJson: JSON.stringify({ query: "YFactory launch trends" }),
                parsedArgs: { query: "YFactory launch trends" },
              },
              {
                id: "tc_2",
                name: "create_or_update_yapp",
                argumentsJson: JSON.stringify({
                  title: "Budget Calculator",
                  html: "<!doctype html><html><body><h1>Calculator</h1></body></html>",
                }),
                parsedArgs: {
                  title: "Budget Calculator",
                  html: "<!doctype html><html><body><h1>Calculator</h1></body></html>",
                },
              },
              {
                id: "tc_3",
                name: "create_motion_project",
                argumentsJson: JSON.stringify({
                  title: "Product Promo",
                  topic: "30s launch reel",
                  scenes: [{ title: "Hook", narration: "Meet YFactory." }],
                }),
                parsedArgs: {
                  title: "Product Promo",
                  topic: "30s launch reel",
                  scenes: [{ title: "Hook", narration: "Meet YFactory." }],
                },
              },
              {
                id: "tc_4",
                name: "manage_ynotes",
                argumentsJson: JSON.stringify({
                  action: "create",
                  title: "Launch Checklist",
                  content: "Verified trends & promo ready",
                }),
                parsedArgs: {
                  action: "create",
                  title: "Launch Checklist",
                  content: "Verified trends & promo ready",
                },
              },
            ],
          };
        }
        return {
          text: "All 4 actions completed inside YFactory.",
          toolCalls: [],
        };
      },
    });

    assert.equal(result.finalText, "All 4 actions completed inside YFactory.");
    assert.deepEqual(result.executedTools, [
      "web_search",
      "create_or_update_yapp",
      "create_motion_project",
      "manage_ynotes",
    ]);
    assert.equal(invoked.length, 4);
    assert.equal(timelineEvents.filter((e) => e.type === "ToolStart").length, 4);
    assert.equal(timelineEvents.filter((e) => e.type === "ToolEnd").length, 4);
    assert.ok(cards.some((c) => c.kind === "yapp" && c.targetId === "yapp_101"));
    assert.ok(cards.some((c) => c.kind === "ymotion" && c.targetId === "ym_202"));
  });

  it("3. Model Picker Filter & Deduplication: removes duplicate IDs and excludes TTS/transcribe/non-chat models", () => {
    const rawModels = [
      "gemini-4-helium",
      "models/gemini-4-helium",
      "GEMINI-4-HELIUM",
      "gemini-3.8-flash-lite-tts",
      "gpt-4o-mini-tts",
      "gpt-4o-transcribe",
      "whisper-1",
      "text-embedding-3-large",
      "imagen-3.0-generate-002",
      "claude-sonnet-4-5",
      "deepseek-r1",
      "gpt-4o-mini",
    ];

    assert.equal(isChatCompatibleModelId("gemini-3.8-flash-lite-tts"), false);
    assert.equal(isChatCompatibleModelId("gpt-4o-transcribe"), false);
    assert.equal(isChatCompatibleModelId("text-embedding-3-large"), false);
    assert.equal(isChatCompatibleModelId("imagen-3.0-generate-002"), false);
    assert.equal(isChatCompatibleModelId("gemini-4-helium"), true);

    const cleaned = filterAndDeduplicateChatModels(rawModels);
    assert.deepEqual(cleaned, [
      "gemini-4-helium",
      "claude-sonnet-4-5",
      "deepseek-r1",
      "gpt-4o-mini",
    ]);

    assert.ok(inferChatCapabilityBadges("deepseek-r1").includes("Reasoning"));
    assert.ok(inferChatCapabilityBadges("gpt-4o-mini").includes("Fast"));
    assert.ok(inferChatCapabilityBadges("claude-sonnet-4-5").includes("Vision"));
  });

  it("4. Main Screen Cleanup: Montage vidéo and Vidéo par code chips are completely removed from React & Android chat composers", () => {
    const reactChatSrc = readFileSync(
      resolve(process.cwd(), "src/components/chat-screen.tsx"),
      "utf8",
    );
    assert.ok(
      !reactChatSrc.includes('data-testid="button-chat-pill-video-edit"'),
      "React composer must NOT contain button-chat-pill-video-edit",
    );
    assert.ok(
      !reactChatSrc.includes('data-testid="button-chat-pill-code-video"'),
      "React composer must NOT contain button-chat-pill-code-video",
    );
    assert.ok(
      reactChatSrc.includes('data-testid="quick-open-ymotion"'),
      "React welcome screen must keep YMotion quick-launch entry pill",
    );

    const androidChatSrc = readFileSync(
      resolve(
        process.cwd(),
        "../yfactory-android-native/app/src/main/java/app/yfactory/nativeapp/ui/chat/ChatScreen.kt",
      ),
      "utf8",
    );
    assert.ok(
      !androidChatSrc.includes('"Montage vidéo"'),
      "Android ChatScreen must NOT render Montage vidéo pill",
    );
    assert.ok(
      !androidChatSrc.includes('"Vidéo par code"'),
      "Android ChatScreen must NOT render Vidéo par code pill",
    );
    assert.ok(
      androidChatSrc.includes('label = "YMotion"'),
      "Android welcome screen must keep YMotion center pill",
    );
  });

  it("5. Settings & Timeline Persistence: persists language, model, toggles, scroll, and timelineStepsJson without touching vault keys", () => {
    const { store } = installMockLocalStorage();

    // Seed an encrypted vault entry to prove settings persistence never wipes saved API keys
    const vaultKeySentinel = "yfactory.e2ee.vault.v2";
    store.set(vaultKeySentinel, JSON.stringify({ iv: "abc", ciphertext: "encrypted-key-payload" }));

    // Save language, model, toggles, last conversation, scroll position
    assert.equal(persistAppLanguage("ar"), "ar");
    writeSelectedChatModelKey("openai:key_1:gpt-4o");
    writeChatComposerToggles({
      ...DEFAULT_PERSISTED_COMPOSER_TOGGLES,
      agentFullAccess: true,
      canGenerateImages: true,
      searchMode: "deep",
    });
    writeLastActiveConversationId("conv_999");
    writeConversationScrollPosition("conv_999", 1420);

    // Simulate full app reload by re-reading directly from storage
    assert.equal(store.get(LOCALE_STORAGE_KEY), "ar");
    assert.equal(readPersistedAppLanguage(), "ar");
    assert.equal(readSelectedChatModelKey(), "openai:key_1:gpt-4o");
    assert.deepEqual(readChatComposerToggles(), {
      agentFullAccess: true,
      canGenerateImages: true,
      canAccessStories: false,
      canUseConnectors: false,
      searchMode: "deep",
    });
    assert.equal(readLastActiveConversationId(), "conv_999");
    assert.equal(readConversationScrollPosition("conv_999"), 1420);

    // Timeline JSON round-trip persistence
    const acc = new TimelineAccumulator();
    acc.ingest({ type: "ThinkingDelta", text: "Comparing two architectures." });
    acc.ingest({
      type: "ToolStart",
      id: "t1",
      toolName: "create_motion_project",
      title: "Creating YMotion project",
      category: "video",
      inputSummary: "topic: Launch Trailer",
    });
    acc.ingest({
      type: "ToolEnd",
      id: "t1",
      toolName: "create_motion_project",
      title: "Created YMotion project",
      category: "video",
      outputSummary: "3 scenes saved",
      isError: false,
    });
    acc.finalizeAll();
    const json = serializeTimelineSteps(acc.snapshot());
    const restored = deserializeTimelineSteps(json);
    assert.equal(restored.length, 2);
    assert.equal(restored[0]?.kind, "thinking");
    assert.equal(restored[1]?.kind, "video");
    assert.equal(restored[1]?.outputSummary, "3 scenes saved");

    // Verify encrypted API key vault entry remained 100% untouched
    assert.equal(
      store.get(vaultKeySentinel),
      JSON.stringify({ iv: "abc", ciphertext: "encrypted-key-payload" }),
    );
  });
});
