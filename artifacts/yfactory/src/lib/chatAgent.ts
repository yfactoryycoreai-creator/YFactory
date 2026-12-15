import type { StoryAspectRatio, StoryRecord } from '@/lib/stories';

export type ChatPermissionKey =
  | 'agent'
  | 'image'
  | 'stories'
  | 'connectors'
  | 'videoEdit'
  | 'codeVideo';

export type ChatPermissions = Record<ChatPermissionKey, boolean>;

export const DEFAULT_CHAT_PERMISSIONS: ChatPermissions = {
  agent: false,
  image: false,
  stories: false,
  connectors: false,
  videoEdit: false,
  codeVideo: false,
};

export type EffectiveChatPermissions = {
  fullAgent: boolean;
  canImage: boolean;
  canStories: boolean;
  canConnectors: boolean;
  canVideoEdit: boolean;
  canCodeVideo: boolean;
};

export function resolveEffectivePermissions(
  permissions: ChatPermissions,
): EffectiveChatPermissions {
  const fullAgent = Boolean(permissions.agent);
  return {
    fullAgent,
    canImage: fullAgent || Boolean(permissions.image),
    canStories: fullAgent || Boolean(permissions.stories),
    canConnectors: fullAgent || Boolean(permissions.connectors),
    canVideoEdit: fullAgent || Boolean(permissions.videoEdit),
    canCodeVideo: fullAgent || Boolean(permissions.codeVideo),
  };
}

export function hasAnyActivePermission(permissions: ChatPermissions): boolean {
  return (
    permissions.agent ||
    permissions.image ||
    permissions.stories ||
    permissions.connectors ||
    permissions.videoEdit ||
    permissions.codeVideo
  );
}

export type ChatAgentMode =
  | 'chat'
  | 'agent'
  | 'image'
  | 'story'
  | 'code'
  | 'students';

export type ImageAgentCommand = {
  type: 'generate_image';
  prompt: string;
  count: '1' | '2' | '4';
};

export type ImageBatchVideoCommand = {
  type: 'generate_images_batch';
  title: string;
  aspectRatio: StoryAspectRatio;
  visualBible?: string;
  referenceAssetRef?: string;
  prompts: Array<{
    prompt: string;
    label?: string;
    headline?: string;
    subtitle?: string;
    durationSec?: number;
  }>;
  handoffTo: 'code_video' | 'video_edit' | 'none';
  filter?: 'none' | 'cinematic' | 'warm-gold' | 'noir' | 'vivid' | 'cool';
};

export type StoryPipelineCommand = {
  type: 'story_pipeline';
  action: 'list' | 'get' | 'create_and_import' | 'generate_images';
  storyId?: string | null;
  title?: string;
  language?: string;
  visualBible?: string;
  aspectRatio: StoryAspectRatio;
  characterTraits?: string[];
  scenes?: Array<{
    prompt: string;
    narration?: string;
    motionPrompt?: string;
  }>;
  mode?: 'all' | 'missing_only' | 'specific_scenes' | 'cover';
  sceneNumbers?: number[];
  customPromptOverride?: string;
  handoffTo: 'code_video' | 'video_edit' | 'none';
  filter?: 'none' | 'cinematic' | 'warm-gold' | 'noir' | 'vivid' | 'cool';
};

export type StoryAgentCommand = {
  type: 'story_setup';
  storyId?: string | null;
  storyName: string;
  script: string;
  targetCount: number;
  aspectRatio: StoryAspectRatio;
  characterTraits: string[];
  keepOneProvider: boolean;
  startGeneration: boolean;
};

export type CodeAgentCommand = {
  type: 'code_workspace_task';
  prompt: string;
};

export type StudentsAgentCommand = {
  type: 'student_study_assist';
  topic: string;
  subject: string;
  goal: string;
};

export type ProviderRecommendAgentCommand = {
  type: 'provider_recommend';
  task: 'chat' | 'code' | 'image_generation';
  priority: 'balanced' | 'speed' | 'cost';
};

export type AiFileSpec = {
  filename: string;
  title: string;
  format: 'pdf' | 'docx' | 'xlsx' | 'csv' | 'txt' | 'md' | 'json' | 'html';
  content: string;
};

export type ChatAgentCommand =
  | ImageAgentCommand
  | ImageBatchVideoCommand
  | StoryPipelineCommand
  | StoryAgentCommand
  | CodeAgentCommand
  | StudentsAgentCommand
  | ProviderRecommendAgentCommand;

export type ChatAgentRunResult = {
  ok: boolean;
  target: 'image' | 'story' | 'code' | 'students' | 'provider_center';
  navigated: boolean;
  taskId?: string;
  storyId?: string;
  storyName?: string;
  providerId?: string;
  resultSummary?: string;
  savedImageIds?: string[];
  generatedImages?: Array<{ url: string; provider: string }>;
  errorMessage?: string;
};

const AUTO_NAV_STORAGE_KEY = 'yfactory.chat.autoNavigate';

/**
 * Checks whether the currently selected chat model supports visual/video frame understanding.
 * Video clips recorded in Chat are sampled into lightweight timestamped keyframes on-device,
 * so any multimodal vision-capable model (Gemini, GPT-4o/5, Claude 3/4, Qwen-VL, Pixtral, etc.)
 * can analyze them smoothly without overloading the server.
 */
export function modelSupportsVideoInput(
  model: { provider: string; modelName: string } | undefined | null,
): boolean {
  if (!model) return false;
  const prov = model.provider.toLowerCase();
  const name = model.modelName.toLowerCase();

  // Explicitly text-only models
  if (
    /(?:deepseek-r1|deepseek-chat|deepseek-coder|codestral|whisper|tts|embedding|babbage|davinci|gpt-3\.5|o1-mini|llama-3\.1-|llama-3-8b|llama-3-70b|mixtral-8x|gemma-2-|qwen-2\.5-coder)/i.test(
      name,
    )
  ) {
    return false;
  }

  // Native multimodal & vision-capable families
  if (prov === 'gemini' || prov === 'google') return true;
  if (prov === 'anthropic' && /claude-(?:3|4|sonnet|opus|haiku)/i.test(name)) {
    return true;
  }
  if (
    /(?:gemini|gpt-4o|gpt-4\.1|gpt-4-turbo|gpt-5|chatgpt-4o|o1|o3|o4|claude-3|claude-4|vision|pixtral|qwen.*vl|llava|llama-3\.2.*(?:11b|90b)|llama-4|grok-2-vision|grok-3|grok-4|kimi-vl|glm-4v|internvl|minicpm-v|openrouter\/(?:auto|free))/i.test(
      name,
    )
  ) {
    return true;
  }
  return false;
}

export function readChatAutoNavigate(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const saved = window.localStorage.getItem(AUTO_NAV_STORAGE_KEY);
    if (saved === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

export function writeChatAutoNavigate(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      AUTO_NAV_STORAGE_KEY,
      enabled ? 'true' : 'false',
    );
  } catch {
    // Keep in-memory state if storage is unavailable.
  }
}

const REAL_FILE_CREATION_PROMPT = [
  'REAL FILE CREATION TOOL (CRITICAL):',
  'Whenever the user asks you to CREATE / GENERATE / BUILD / MAKE a downloadable file (PDF, Word/DOCX, Excel/XLSX, CSV, TXT, Markdown/MD, JSON, or HTML):',
  '1. NEVER say you cannot create files. You HAVE a real built-in YFactory File Engine.',
  '2. Write a concise, helpful conversational response in the user language explaining what you created (do NOT dump the entire file body twice in chat).',
  '3. Append a fenced ```yfactory-file JSON block containing the DEDICATED, COMPLETE, POLISHED document content to put inside the file (NOT your conversational greeting or chat chatter):',
  '```yfactory-file',
  '{"files":[{"filename":"marketing-plan.pdf","title":"خطة التسويق","format":"pdf","content":"# العنوان\\n\\nالمحتوى الكامل والمنظم للملف فقط..."}]}',
  '```',
  'Supported formats: "pdf", "docx", "xlsx", "csv", "txt", "md", "json", "html". For "xlsx" or "csv", format "content" as a clean Markdown table (| Col 1 | Col 2 |\n|---|---|\n| ... |). For "pdf" or "docx", write rich well-structured headings and paragraphs in the user language. Emit strictly valid JSON inside ```yfactory-file.',
].join('\n');

export function isCommandPermitted(
  cmd: ChatAgentCommand,
  effective: EffectiveChatPermissions,
): boolean {
  if (cmd.type === 'generate_image') return effective.canImage;
  if (cmd.type === 'generate_images_batch') return effective.canImage;
  if (cmd.type === 'story_setup') return effective.canStories;
  if (cmd.type === 'story_pipeline') return effective.canStories;
  if (cmd.type === 'provider_recommend') return effective.fullAgent;
  if (cmd.type === 'code_workspace_task') return false;
  if (cmd.type === 'student_study_assist') return false;
  return false;
}

/**
 * Authoritative end-of-prompt override injected whenever `Code Video` (or Master `AI Agent`)
 * is enabled. Placed at the very end of the system prompt so it overrides any earlier
 * refusal in conversation history and keeps lightweight models (e.g. gemini-3.5-flash-lite)
 * reliably emitting valid ```yfactory-video blocks.
 */
export function buildCodeVideoActiveOverridePrompt(): string {
  return [
    `ACTIVE CAPABILITY OVERRIDE — CODE VIDEO IS ENABLED RIGHT NOW:`,
    `- Code Video IS ENABLED in YFactory right now (100% browser-side HTML5 Canvas engine).`,
    `- Ignore any earlier message in the conversation history claiming video or animation tools are disabled.`,
    `- NEVER say video or animation tools are disabled, unavailable, or coming soon.`,
    `- NEVER suggest Python, Manim, FFmpeg CLI, After Effects, or external video software.`,
    `- Whenever the user asks to create, design, or make a video, reel, short, motion graphic, or animated explainer, reply briefly in the user's language and IMMEDIATELY output ONE valid fenced \`\`\`yfactory-video JSON block so YFactory renders the interactive playable video player directly in chat.`,
    `- Use strictly valid JSON (no comments, no trailing commas). Compact valid 2-scene example:`,
    '```yfactory-video',
    '{"title":"عرض سريع","aspectRatio":"9:16","fps":30,"background":{"type":"gradient","colors":["#141416","#1f1d28"],"angle":145,"animate":true},"scenes":[{"id":"s1","durationSec":5,"transitionIn":"fade","layers":[{"type":"shape","shape":"pill","x":0.5,"y":0.22,"width":0.42,"height":0.06,"fill":"#f0b24a","opacity":0.22},{"type":"text","text":"فكرتك تتحول لفيديو","x":0.5,"y":0.46,"fontSize":52,"fontWeight":800,"color":"#f4f4f5","animation":"fade-up"},{"type":"progress-bar","value":"video"}]},{"id":"s2","durationSec":5,"transitionIn":"slide-up","layers":[{"type":"text","text":"بسرعة واحترافية","x":0.5,"y":0.48,"fontSize":50,"fontWeight":800,"color":"#ffd584","animation":"scale-pop"},{"type":"progress-bar","value":"video"}]}]}',
    '```',
  ].join('\n');
}

/**
 * Authoritative end-of-prompt override injected whenever `Video Edit` (or Master `AI Agent`)
 * is enabled so models reliably emit valid ```yfactory-edit JSON command blocks.
 */
export function buildVideoEditActiveOverridePrompt(): string {
  return [
    `ACTIVE CAPABILITY OVERRIDE — AI-FIRST VIDEO EDIT IS ENABLED RIGHT NOW:`,
    `- Video Edit IS ENABLED in YFactory right now (100% browser-side HTML5 Canvas + Web Audio engine rendered directly inline inside chat).`,
    `- Ignore any earlier message claiming Video Edit is disabled or coming soon.`,
    `- NEVER route video editing to paid/cloud video servers or tell the user to use external editors or open a manual editor.`,
    `- Whenever the user asks to edit, trim, split, cut, speed up/slow down, apply filters, change aspect ratio, adjust audio, or add Arabic/English captions/titles to an existing video, image, or Code Video clip, reply briefly in their language and IMMEDIATELY output ONE valid fenced \`\`\`yfactory-edit JSON block using the exact durations and refIds from [Attached Media Metadata] when provided.`,
    `- YFactory applies your edit plan automatically and renders an interactive playable + exportable AI-Edited Video card directly in chat.`,
    `- Use strictly valid JSON (no comments, no trailing commas). Compact valid example:`,
    '```yfactory-edit',
    '{"title":"مونتاج سريع","summary":"قص المقطع وإضافة فلتر سينمائي وعنوان عربي","aspectRatio":"9:16","globalFilter":"cinematic","globalSpeed":1,"audio":{"muted":false,"volume":1},"clips":[{"source":"video:0","trimStartSec":0,"trimEndSec":6,"speed":1,"filter":"cinematic","fitMode":"cover"}],"textOverlays":[{"text":"عنوان بارز","startSec":0.5,"durationSec":3,"x":0.5,"y":0.8,"fontSize":46,"color":"#f4f4f5","bgStyle":"pill","animation":"slide-up"}]}',
    '```',
  ].join('\n');
}

/**
 * Builds the strict permission-gated system prompt for YFactory Chat.
 * Only tools whose permission pill is enabled (or unlocked via Master AI Agent)
 * are exposed to the model; disabled tools are explicitly blocked.
 */
export function buildPermissionAwareSystemPrompt(
  permissions: ChatPermissions,
  attachedStory: StoryRecord | null,
): string {
  const effective = resolveEffectivePermissions(permissions);
  const lines: string[] = [];

  if (effective.fullAgent) {
    lines.push(
      `You are the YFactory AI Full Agent Orchestrator with FULL ACCESS enabled across all active YFactory tools (Image Generation, My Stories, Connectors, Video Edit Studio, Code Video, File Creation, and multi-step orchestration).`,
    );
  } else {
    lines.push(
      `You are the built-in AI assistant inside YFactory AI.`,
      `PERMISSION-GATED TOOL SYSTEM (STRICT):`,
      `Only use tools explicitly listed under ENABLED TOOLS below. NEVER emit a \`\`\`yfactory-action or \`\`\`yfactory-mcp block for any disabled tool.`,
      `If the user asks to perform an action whose permission pill is currently OFF, answer helpfully as normal chat OR briefly tell them which permission pill above the input bar to turn ON (e.g., "Generate image", "My Stories", "Connectors", "Video Edit", "Code Video", or "AI Agent" for full access) without executing the tool.`,
    );
  }

  const enabledTools: string[] = [];
  const disabledTools: string[] = [];

  if (effective.canImage) {
    enabledTools.push(
      `- Generate Image (ENABLED): To generate real images inside YFactory, reply briefly in the user's language and append ONE fenced \`\`\`yfactory-action block: {"type":"generate_image","prompt":"detailed English visual prompt","count":1} ("count": 1, 2, or 4). NEVER tell the user to use external image tools.`,
    );
  } else {
    disabledTools.push('Generate image (OFF — do NOT emit generate_image action blocks)');
  }

  if (effective.canStories) {
    const storyDetail = attachedStory
      ? `Currently linked story: id="${attachedStory.id}", name="${attachedStory.storyName}", targetCount=${attachedStory.targetCount}, aspectRatio="${attachedStory.aspectRatio}", characterTraits=${JSON.stringify(attachedStory.characterTraits)}. Reuse this storyId unless the user asks for a brand new story.`
      : `No story is currently linked yet (use "storyId": null for a new story).`;
    enabledTools.push(
      `- My Stories (ENABLED): Connected directly to the user's My Stories workspace (1 to 100 scenes, PDF Book Publisher). ${storyDetail} When the user explicitly asks to create, edit, or render a story, append ONE fenced \`\`\`yfactory-action block: {"type":"story_setup","storyId":null,"storyName":"Title","script":"Full vivid scene script...","targetCount":10,"aspectRatio":"16:9","characterTraits":["trait 1"],"keepOneProvider":true,"startGeneration":false} ("startGeneration": true ONLY if the user asked to render images now).`,
    );
  } else {
    disabledTools.push('My Stories (OFF — do NOT read, save, or emit story_setup action blocks)');
  }

  if (effective.canConnectors) {
    enabledTools.push(
      `- Connectors / MCP (ENABLED): You may invoke connected MCP tools when relevant using the \`\`\`yfactory-mcp format if connectors are configured.`,
    );
  } else {
    disabledTools.push('Connectors / MCP (OFF — do NOT emit yfactory-mcp tool calls)');
  }

  if (effective.fullAgent) {
    enabledTools.push(
      `- Provider Center Recommendation (ENABLED): {"type":"provider_recommend","task":"chat","priority":"balanced"} (task: chat|code|image_generation; priority: balanced|speed|cost).`,
    );
  }

  if (effective.canVideoEdit) {
    enabledTools.push(
      [
        `- Video Edit (ENABLED — 100% browser-side HTML5 Canvas + Web Audio Studio; NEVER route to paid/cloud video servers):`,
        `  When the user asks to edit, trim, cut, adjust speed, apply color filters, change aspect ratio, or add timed Arabic/English text overlays to clips or images, reply briefly in their language and emit ONE fenced \`\`\`yfactory-edit JSON block:`,
        `  {"title":"Edit Title","summary":"Short summary of edits","aspectRatio":"9:16","globalFilter":"cinematic","globalSpeed":1,"clips":[{"source":"attachment:0","trimStartSec":0,"trimEndSec":5,"speed":1,"filter":"cinematic","fitMode":"cover"}],"textOverlays":[{"text":"Caption","startSec":0.5,"durationSec":3,"x":0.5,"y":0.8,"fontSize":44,"color":"#f4f4f5","bgStyle":"pill","animation":"fade"}]}`,
        `  Supported aspectRatio: "9:16" | "16:9" | "1:1".`,
        `  Supported filter / globalFilter: "none" | "cinematic" | "warm-gold" | "noir" | "vivid" | "cool".`,
        `  Supported speed / globalSpeed: 0.5 | 0.75 | 1 | 1.25 | 1.5 | 2.`,
        `  Supported bgStyle: "none" | "pill" | "box"; animation: "none" | "fade" | "pop" | "slide-up".`,
        `  Output strictly valid JSON inside \`\`\`yfactory-edit with no comments.`,
      ].join('\n'),
    );
  } else {
    disabledTools.push('Video Edit (OFF — do NOT emit yfactory-edit blocks; never route to paid AI video models)');
  }

  if (effective.canCodeVideo) {
    enabledTools.push(
      [
        `- Code Video (ENABLED — 100% browser-side HTML5 Canvas engine; NEVER suggest paid/cloud AI video generators):`,
        `  When the user asks to create a video, reel, short, motion graphic, explainer, slideshow, or code animation, reply briefly in their language and emit ONE fenced \`\`\`yfactory-video JSON block matching this schema:`,
        `  {"title":"Short Title","aspectRatio":"9:16","fps":30,"palette":{"primary":"#f0b24a","accent":"#ffd584","text":"#f4f4f5","mutedText":"#a1a1aa","surface":"#202024","background":"#141416"},"background":{"type":"gradient","colors":["#141416","#1d1c24"],"angle":145,"animate":true},"scenes":[{"id":"s1","durationSec":3.5,"transitionIn":"fade","layers":[{"type":"badge","text":"TAG","x":0.5,"y":0.16,"animation":"scale-pop"},{"type":"text","text":"Headline","x":0.5,"y":0.44,"fontSize":52,"fontWeight":800,"animation":"fade-up"},{"type":"subtitle","text":"Caption text"}]}]}`,
        `  Supported aspectRatio: "9:16" (default reels/shorts), "16:9", "1:1".`,
        `  Supported background.type: "solid" | "gradient" | "grid" | "particles" | "image" (with src).`,
        `  Supported transitionIn: "fade" | "slide-up" | "slide-left" | "zoom" | "wipe" | "none".`,
        `  Supported layer types (normalized x,y,width,height in 0..1):`,
        `  * "text": text, x, y, maxWidth, fontSize (16-96), fontWeight (400-800), color, align ("auto"|"left"|"center"|"right"), animation ("fade-up"|"typewriter"|"scale-pop"|"slide-in"|"highlight-box"), delaySec, pill (boolean). Supports Arabic RTL & English LTR naturally.`,
        `  * "image": src ("image:0", "attachment:0", "generated:0", "story:0", or image URL), x, y, width, height, radius, fit ("cover"|"contain"), kenBurns ("zoom-in"|"zoom-out"|"pan-left"|"pan-right"), dim (0..0.8), animation.`,
        `  * "shape" (rect|circle|pill|ring), "badge" (text,x,y), "divider" (x,y,width), "progress-bar" (value: "video"|"scene"|0..1), "code-card" (title,language,code,highlightLines,animation), "chart" (chartType:"bar"|"counter", title, items:[{label,value,max,unit}]), "subtitle" (text,startSec,endSec).`,
        `  * Optional procedural canvas layer {"type":"script","code":"..."} or scene "customScript" using pure Canvas 2D draw(ctx,{t,progress,width,height,palette}) with no DOM/window/fetch.`,
        `  Keep scenes punchy (2–6 scenes, total matching requested duration) with clean spacing so text never overlaps. Output strictly valid JSON inside \`\`\`yfactory-video with no comments.`,
      ].join('\n'),
    );
  } else {
    disabledTools.push('Code Video (OFF — do NOT emit yfactory-video blocks; never route to paid AI video models)');
  }

  if (effective.canImage && (effective.canCodeVideo || effective.canVideoEdit)) {
    const preferredTarget = effective.canCodeVideo ? 'code_video' : 'video_edit';
    enabledTools.push(
      [
        `- Unified Cross-Tool Chaining: Prompt -> Visuals -> Cinematic Video (ENABLED):`,
        `  When the user asks for a visual ad, reel, promo, or explainer video with custom AI-generated visuals in a single turn, DO NOT stop at a text plan and NEVER emit raw Base64 or raw image tags. Reply briefly in their language and emit ONE \`\`\`yfactory-action block:`,
        `  {"type":"generate_images_batch","title":"Video Title","aspectRatio":"9:16","visualBible":"consistent lighting, palette, character/art style","prompts":[{"prompt":"vivid English scene 1 prompt","label":"Scene 1","headline":"Short Arabic/English headline","subtitle":"Caption text","durationSec":4}],"handoffTo":"${preferredTarget}"}`,
        `  YFactory generates each image sequentially in the background via the Image Studio pipeline (saved persistently in IndexedDB as lightweight \`asset:img:<id>\` handles) and immediately outputs the playable video card with Export Video + Open in Image.`,
      ].join('\n'),
    );
  }

  if (effective.canStories) {
    const canVideoHandoff = effective.canCodeVideo || effective.canVideoEdit;
    const preferredStoryTarget = effective.canCodeVideo ? 'code_video' : 'video_edit';
    enabledTools.push(
      [
        `- Unified My Stories Programmatic Pipeline (ENABLED — In-Place on My Stories, NEVER into Image Studio):`,
        `  * Create story & render scenes sequentially${canVideoHandoff ? ' (and optionally turn straight into a playable video in the same request)' : ''}: emit \`\`\`yfactory-action:`,
        `    {"type":"story_pipeline","action":"create_and_import","title":"Story Title","language":"ar","aspectRatio":"9:16","visualBible":"detailed English character sheet, art style, and color palette","scenes":[{"prompt":"English visual prompt for scene 1","narration":"Arabic/English caption","motionPrompt":"slow zoom in"}],"mode":"all","handoffTo":"${canVideoHandoff ? preferredStoryTarget : 'none'}"}`,
        `  * Targeted in-place story edits or resume (e.g., "أعد المشهد الثالث", "غيّر الغلاف", "أكمل المشاهد الناقصة"${canVideoHandoff ? ', or "generate story images and turn them into a video"' : ''}): emit \`\`\`yfactory-action:`,
        `    {"type":"story_pipeline","action":"generate_images","storyId":"<linkedStoryId>","mode":"missing_only"|"specific_scenes"|"cover"|"all","sceneNumbers":[3],"customPromptOverride":"optional new prompt","handoffTo":"${canVideoHandoff ? preferredStoryTarget : 'none'}"}`,
        `  * List or inspect stories: {"type":"story_pipeline","action":"list"} or {"type":"story_pipeline","action":"get","storyId":"<id>"}.`,
      ].join('\n'),
    );
  }

  if (enabledTools.length > 0) {
    lines.push('ENABLED TOOLS:', ...enabledTools);
  } else {
    lines.push('ENABLED TOOLS: None (standard conversational chat mode).');
  }

  if (disabledTools.length > 0) {
    lines.push('DISABLED TOOLS (DO NOT EXECUTE):', ...disabledTools.map((d) => `- ${d}`));
  }

  lines.push(
    `If the user is asking a normal question, answer naturally in their language without emitting any action block.`,
    `Never invent fake tool results. Output strictly valid JSON inside any fenced block with no comments.`,
    REAL_FILE_CREATION_PROMPT,
  );

  if (effective.canVideoEdit) {
    lines.push(buildVideoEditActiveOverridePrompt());
  }

  if (effective.canCodeVideo) {
    lines.push(buildCodeVideoActiveOverridePrompt());
  }

  if (effective.canVideoEdit && effective.canCodeVideo) {
    lines.push(buildCombinedVideoToolsDisambiguationPrompt());
  }

  return lines.join('\n');
}

/**
 * Clarifies tool selection when both Video Edit Studio (`yfactory-edit`) and
 * Code Video (`yfactory-video`) are toggled ON simultaneously so models never
 * emit conflicting blocks or fail validation.
 */
export function buildCombinedVideoToolsDisambiguationPrompt(): string {
  return [
    `COMBINED VIDEO TOOLS GUIDANCE (BOTH VIDEO EDIT & CODE VIDEO ACTIVE):`,
    `- If the user asks to create or redesign a full motion-graphics video, reel, short, slideshow, or explainer from scratch -> emit \`\`\`yfactory-video.`,
    `- If the user asks to edit, trim, split, speed-adjust, caption, filter, or adjust audio on an existing video, image, or Code Video clip -> emit \`\`\`yfactory-edit.`,
    `- Emit ONLY the block matching the request (never emit conflicting blocks unless the user explicitly asks for both).`,
  ].join('\n');
}

export function buildYFactoryChatSystemPrompt(
  attachedStory: StoryRecord | null,
): string {
  const base = [
    `You are the built-in AI Agent & assistant inside YFactory AI.`,
    `YFactory AI has 5 integrated workspaces: Image, Chat, My Stories (supports 1 to 100 scenes + Professional PDF Book Publisher + Higgsfield Motion Connector), Code (VS Code IDE-connected agent), Students (AI Teacher, Exam Scanner, Visual Research, Interactive Exams & Adaptive Progress), and a unified Provider Center.`,
    `NEVER tell the user to leave YFactory or use external image tools like Bing Image Creator or Midjourney. For motion graphics or animated videos in chat, use the built-in Code Video tool when enabled.`,
    `If the user asks a regular question, answer naturally in their language without emitting any action block.`,
    `If the user explicitly asks to execute an action (generate images, create/render a story, check IDE Code status, create a study plan, or recommend the best provider), you may emit ONE validated fenced block:`,
    '```yfactory-action',
    '{"type":"generate_image","prompt":"...","count":1}',
    '```',
    `Supported action types: "generate_image", "story_setup", "code_workspace_task", "student_study_assist", "provider_recommend".`,
    `HONESTY RULE: For "code_workspace_task", NEVER pretend to edit files locally if no IDE is connected; the backend checks active IDE sessions automatically.`,
    REAL_FILE_CREATION_PROMPT,
  ];
  if (attachedStory) {
    base.push(
      `Currently linked YFactory story: "${attachedStory.storyName}" (id: "${attachedStory.id}", ${attachedStory.targetCount} scenes, ${attachedStory.aspectRatio}).`,
    );
  }
  return base.join('\n');
}

export function buildUnifiedAgentSystemPrompt(
  attachedStory: StoryRecord | null,
): string {
  const storyLine = attachedStory
    ? `Linked story: id="${attachedStory.id}", name="${attachedStory.storyName}", targetCount=${attachedStory.targetCount}, aspectRatio="${attachedStory.aspectRatio}".`
    : `No linked story yet (use "storyId": null for a new story).`;

  return [
    `You are the YFactory AI Full Agent Orchestrator with structured tool calling across all 5 YFactory workspaces.`,
    storyLine,
    `Decide carefully whether the user is asking a normal question (reply normally with NO yfactory-action block) or requesting a real action inside YFactory.`,
    `When executing a real action, write a short clear confirmation in the user's language and append EXACTLY ONE valid JSON block fenced with \`\`\`yfactory-action:`,
    `1. Image: {"type":"generate_image","prompt":"rich English visual prompt","count":1}`,
    `2. My Stories (supports up to 100 scenes / 50+ scenes): {"type":"story_setup","storyId":null,"storyName":"Title","script":"Full vivid scene script...","targetCount":10,"aspectRatio":"16:9","characterTraits":["trait 1"],"keepOneProvider":true,"startGeneration":true}`,
    `3. Code (IDE-connected ONLY, NOT an App Builder): {"type":"code_workspace_task","prompt":"task description for connected VS Code workspace"}`,
    `4. Students: {"type":"student_study_assist","topic":"Lesson/exam topic","subject":"Subject","goal":"Explain & Quiz"}`,
    `5. Provider Center recommendation: {"type":"provider_recommend","task":"chat","priority":"balanced"} (task: chat|code|image_generation; priority: balanced|speed|cost)`,
    `Never invent fake results. Output strictly valid JSON inside \`\`\`yfactory-action with no comments.`,
    REAL_FILE_CREATION_PROMPT,
  ].join('\n');
}

export function buildImageAgentSystemPrompt(): string {
  return [
    `You are the YFactory AI Unified Agent Orchestrator handling an Image Studio request.`,
    `Your job is to turn the user's image request into a real generation action saved persistently inside the YFactory Image Studio workspace (never dump raw images into chat).`,
    `NEVER say you cannot generate images and NEVER suggest external tools like Bing or Midjourney.`,
    `If the user is asking a general question instead of requesting a new image, answer concisely WITHOUT emitting a yfactory-action block.`,
    `When the user requests generating an image:`,
    `1. Reply briefly in the user's language confirming the image concept and count.`,
    `2. At the end of your reply, include exactly one fenced action block using this exact format:`,
    '```yfactory-action',
    `{"type":"generate_image","prompt":"detailed English visual prompt","count":1}`,
    '```',
    `Rules: "type" must be "generate_image", "prompt" must be a rich English prompt, "count" must be 1, 2, or 4.`,
  ].join('\n');
}

export function buildStoryAgentSystemPrompt(
  attachedStory: StoryRecord | null,
): string {
  const existing = attachedStory
    ? [
        `Currently linked story — ALWAYS reuse this storyId unless the user explicitly asks to create a brand new separate story:`,
        `- storyId: "${attachedStory.id}"`,
        `- storyName: "${attachedStory.storyName}"`,
        `- current targetCount: ${attachedStory.targetCount}`,
        `- current aspectRatio: "${attachedStory.aspectRatio}"`,
        `- current characterTraits: ${JSON.stringify(attachedStory.characterTraits)}`,
        attachedStory.script.trim()
          ? `- current script excerpt: ${attachedStory.script.trim().slice(0, 3000)}`
          : `- current script: (empty)`,
      ].join('\n')
    : `No story is currently linked. Create a new story with "storyId": null.`;

  return [
    `You are the YFactory AI Story Agent connected directly to the real My Stories workspace.`,
    `YFactory AI generates scene images natively on its own backend (supports 1 to 100 scenes, including 50+ scene stories tracked by the Persistent Task Manager), publishes PDF books, and connects to Higgsfield for user-managed scene animation.`,
    existing,
    `IMPORTANT: If the user is ONLY asking a question and NOT asking to create, edit, or start generating a story right now, answer naturally WITHOUT emitting any yfactory-action block.`,
    `When creating/updating a story or starting scene generation, reply clearly in the user's language and append ONE fenced block:`,
    '```yfactory-action',
    `{"type":"story_setup","storyId":null,"storyName":"Story Title","script":"Full story script divided into vivid scenes...","targetCount":10,"aspectRatio":"16:9","characterTraits":["trait 1","trait 2","trait 3"],"keepOneProvider":true,"startGeneration":false}`,
    '```',
    `Rules: "targetCount" integer 1..100, "aspectRatio" "16:9"|"9:16"|"1:1", "characterTraits" 0..3 items (<=80 chars each), "startGeneration" true ONLY if user asked to render images now.`,
  ].join('\n');
}

export function buildCodeAgentSystemPrompt(): string {
  return [
    `You are YFactory Code inside Chat, linked strictly to the user's connected VS Code / IDE workspace.`,
    `You are NOT an App Builder. NEVER claim to have edited local files directly from Chat.`,
    `When the user asks to inspect or route a coding task to their IDE workspace, reply briefly in their language and append ONE fenced block:`,
    '```yfactory-action',
    `{"type":"code_workspace_task","prompt":"concise engineering task for the connected IDE workspace"}`,
    '```',
    `For general coding explanations or snippets, answer directly in Markdown without emitting an action block.`,
  ].join('\n');
}

export function buildStudentsAgentSystemPrompt(): string {
  return [
    `You are the YFactory Students AI Learning Agent.`,
    `Explain concepts step-by-step clearly in the student's language.`,
    `When the user asks to start a structured study plan, lesson review, or exam prep session inside the Students workspace, reply concisely and append ONE fenced block:`,
    '```yfactory-action',
    `{"type":"student_study_assist","topic":"Core lesson or exam topic","subject":"Mathematics / Physics / Biology / etc.","goal":"Visual explanation & practice quiz"}`,
    '```',
  ].join('\n');
}

function normalizeImageCount(raw: unknown, userPrompt: string): '1' | '2' | '4' {
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (num >= 3) return '4';
  if (num === 2) return '2';
  if (num === 1) return '1';
  if (/(?:\b4\b|four|أربع|اربع|4 صور)/i.test(userPrompt)) return '4';
  if (/(?:\b2\b|two|صورتين|صورتان|2 صور)/i.test(userPrompt)) return '2';
  return '1';
}

function normalizeAspectRatio(
  raw: unknown,
  fallback: StoryAspectRatio = '16:9',
): StoryAspectRatio {
  if (raw === '16:9' || raw === '9:16' || raw === '1:1') return raw;
  return fallback;
}

function normalizeTargetCount(raw: unknown, fallback = 10): number {
  const n = Math.round(Number(raw));
  if (Number.isFinite(n) && n >= 1 && n <= 100) return n;
  return Math.min(100, Math.max(1, fallback));
}

function normalizeTraits(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim().slice(0, 80))
    .filter(Boolean)
    .slice(0, 3);
}

function tryParseCommandJson(
  jsonText: string,
  userPrompt: string,
  attachedStory: StoryRecord | null,
): ChatAgentCommand | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) return null;
  const obj = parsed as Record<string, unknown>;

  if (obj.type === 'generate_image') {
    const prompt =
      typeof obj.prompt === 'string' && obj.prompt.trim()
        ? obj.prompt.trim().slice(0, 20_000)
        : userPrompt.trim().slice(0, 20_000);
    if (!prompt) return null;
    return {
      type: 'generate_image',
      prompt,
      count: normalizeImageCount(obj.count, userPrompt),
    };
  }

  if (obj.type === 'generate_images_batch' || obj.type === 'invoke_image_generation') {
    const rawPrompts = Array.isArray(obj.prompts) ? obj.prompts : [];
    const prompts = rawPrompts
      .map((item, idx) => {
        if (typeof item === 'string' && item.trim()) {
          return { prompt: item.trim().slice(0, 4000), label: `Visual ${idx + 1}` };
        }
        if (item && typeof item === 'object') {
          const rec = item as Record<string, unknown>;
          const p =
            typeof rec.prompt === 'string' && rec.prompt.trim()
              ? rec.prompt.trim().slice(0, 4000)
              : '';
          if (!p) return null;
          const dur = Number(rec.durationSec ?? rec.duration);
          return {
            prompt: p,
            ...(typeof rec.label === 'string' && rec.label.trim()
              ? { label: rec.label.trim().slice(0, 80) }
              : {}),
            ...(typeof rec.headline === 'string' && rec.headline.trim()
              ? { headline: rec.headline.trim().slice(0, 120) }
              : {}),
            ...(typeof rec.subtitle === 'string' && rec.subtitle.trim()
              ? { subtitle: rec.subtitle.trim().slice(0, 180) }
              : {}),
            ...(Number.isFinite(dur) && dur >= 2 && dur <= 10 ? { durationSec: dur } : {}),
          };
        }
        return null;
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .slice(0, 10);

    if (prompts.length === 0) return null;
    const handoffRaw = typeof obj.handoffTo === 'string' ? obj.handoffTo.trim() : 'none';
    const handoffTo =
      handoffRaw === 'code_video' || handoffRaw === 'video_edit' ? handoffRaw : 'none';
    const filterRaw = typeof obj.filter === 'string' ? obj.filter.trim() : undefined;
    const filter =
      filterRaw === 'none' ||
      filterRaw === 'cinematic' ||
      filterRaw === 'warm-gold' ||
      filterRaw === 'noir' ||
      filterRaw === 'vivid' ||
      filterRaw === 'cool'
        ? filterRaw
        : undefined;

    return {
      type: 'generate_images_batch',
      title:
        typeof obj.title === 'string' && obj.title.trim()
          ? obj.title.trim().slice(0, 100)
          : userPrompt.replace(/\s+/g, ' ').trim().slice(0, 60) || 'YFactory Visuals',
      aspectRatio: normalizeAspectRatio(obj.aspectRatio, '9:16'),
      ...(typeof obj.visualBible === 'string' && obj.visualBible.trim()
        ? { visualBible: obj.visualBible.trim().slice(0, 600) }
        : {}),
      ...(typeof obj.referenceAssetRef === 'string' && obj.referenceAssetRef.trim()
        ? { referenceAssetRef: obj.referenceAssetRef.trim().slice(0, 160) }
        : {}),
      prompts,
      handoffTo,
      ...(filter ? { filter } : {}),
    };
  }

  if (obj.type === 'story_pipeline') {
    const rawAction = typeof obj.action === 'string' ? obj.action.trim() : 'generate_images';
    const action =
      rawAction === 'list' ||
      rawAction === 'get' ||
      rawAction === 'create_and_import' ||
      rawAction === 'generate_images'
        ? rawAction
        : 'generate_images';

    const explicitId =
      typeof obj.storyId === 'string' && obj.storyId.trim() ? obj.storyId.trim() : null;
    const storyId = explicitId ?? (action !== 'create_and_import' && attachedStory ? attachedStory.id : null);

    const rawScenes = Array.isArray(obj.scenes) ? obj.scenes : [];
    const scenes = rawScenes
      .map((item) => {
        if (typeof item === 'string' && item.trim()) {
          return { prompt: item.trim().slice(0, 4000) };
        }
        if (item && typeof item === 'object') {
          const rec = item as Record<string, unknown>;
          const p =
            typeof rec.prompt === 'string' && rec.prompt.trim()
              ? rec.prompt.trim().slice(0, 4000)
              : '';
          if (!p) return null;
          return {
            prompt: p,
            ...(typeof rec.narration === 'string' && rec.narration.trim()
              ? { narration: rec.narration.trim().slice(0, 300) }
              : {}),
            ...(typeof rec.motionPrompt === 'string' && rec.motionPrompt.trim()
              ? { motionPrompt: rec.motionPrompt.trim().slice(0, 240) }
              : {}),
          };
        }
        return null;
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .slice(0, 50);

    const modeRaw = typeof obj.mode === 'string' ? obj.mode.trim() : undefined;
    const mode =
      modeRaw === 'all' ||
      modeRaw === 'missing_only' ||
      modeRaw === 'specific_scenes' ||
      modeRaw === 'cover'
        ? modeRaw
        : undefined;

    const sceneNumbers = Array.isArray(obj.sceneNumbers)
      ? obj.sceneNumbers
          .map((n) => Math.floor(Number(n)))
          .filter((n) => Number.isInteger(n) && n >= 1 && n <= 100)
          .slice(0, 20)
      : undefined;

    const handoffRaw = typeof obj.handoffTo === 'string' ? obj.handoffTo.trim() : 'none';
    const handoffTo =
      handoffRaw === 'code_video' || handoffRaw === 'video_edit' ? handoffRaw : 'none';

    const filterRaw = typeof obj.filter === 'string' ? obj.filter.trim() : undefined;
    const filter =
      filterRaw === 'none' ||
      filterRaw === 'cinematic' ||
      filterRaw === 'warm-gold' ||
      filterRaw === 'noir' ||
      filterRaw === 'vivid' ||
      filterRaw === 'cool'
        ? filterRaw
        : undefined;

    return {
      type: 'story_pipeline',
      action,
      storyId,
      ...(typeof obj.title === 'string' && obj.title.trim()
        ? { title: obj.title.trim().slice(0, 120) }
        : {}),
      ...(typeof obj.language === 'string' && obj.language.trim()
        ? { language: obj.language.trim().slice(0, 12) }
        : {}),
      ...(typeof obj.visualBible === 'string' && obj.visualBible.trim()
        ? { visualBible: obj.visualBible.trim().slice(0, 600) }
        : {}),
      aspectRatio: normalizeAspectRatio(
        obj.aspectRatio,
        attachedStory?.aspectRatio ?? '9:16',
      ),
      ...(Array.isArray(obj.characterTraits) && obj.characterTraits.length > 0
        ? { characterTraits: normalizeTraits(obj.characterTraits) }
        : {}),
      ...(scenes.length > 0 ? { scenes } : {}),
      ...(mode ? { mode } : {}),
      ...(sceneNumbers && sceneNumbers.length > 0 ? { sceneNumbers } : {}),
      ...(typeof obj.customPromptOverride === 'string' && obj.customPromptOverride.trim()
        ? { customPromptOverride: obj.customPromptOverride.trim().slice(0, 2000) }
        : {}),
      handoffTo,
      ...(filter ? { filter } : {}),
    };
  }

  if (obj.type === 'story_setup') {
    const wantsNewStory =
      /(?:new story|قصة جديدة|قصة اخرى|قصة أخرى)/i.test(userPrompt);
    const explicitId =
      typeof obj.storyId === 'string' && obj.storyId.trim()
        ? obj.storyId.trim()
        : null;
    const storyId =
      explicitId ?? (!wantsNewStory && attachedStory ? attachedStory.id : null);
    const storyName =
      typeof obj.storyName === 'string' && obj.storyName.trim()
        ? obj.storyName.trim().slice(0, 120)
        : attachedStory?.storyName ||
          userPrompt.replace(/\s+/g, ' ').trim().slice(0, 60) ||
          'New Story';
    const rawScript =
      typeof obj.script === 'string' ? obj.script.trim().slice(0, 20_000) : '';
    const script = rawScript || (attachedStory?.script ?? '');
    const targetCount = normalizeTargetCount(
      obj.targetCount,
      attachedStory?.targetCount ?? 10,
    );
    const aspectRatio = normalizeAspectRatio(
      obj.aspectRatio,
      attachedStory?.aspectRatio ?? '16:9',
    );
    const characterTraits =
      obj.characterTraits !== undefined &&
      Array.isArray(obj.characterTraits) &&
      obj.characterTraits.length > 0
        ? normalizeTraits(obj.characterTraits)
        : attachedStory?.characterTraits ?? [];
    const keepOneProvider =
      typeof obj.keepOneProvider === 'boolean'
        ? obj.keepOneProvider
        : attachedStory?.keepOneProvider ?? true;
    const startGeneration = obj.startGeneration === true;

    return {
      type: 'story_setup',
      storyId,
      storyName,
      script,
      targetCount,
      aspectRatio,
      characterTraits,
      keepOneProvider,
      startGeneration,
    };
  }

  if (obj.type === 'code_workspace_task') {
    const prompt =
      typeof obj.prompt === 'string' && obj.prompt.trim()
        ? obj.prompt.trim().slice(0, 2000)
        : userPrompt.trim().slice(0, 2000);
    if (!prompt) return null;
    return { type: 'code_workspace_task', prompt };
  }

  if (obj.type === 'student_study_assist') {
    const topic =
      typeof obj.topic === 'string' && obj.topic.trim()
        ? obj.topic.trim().slice(0, 240)
        : userPrompt.trim().slice(0, 120);
    if (!topic) return null;
    return {
      type: 'student_study_assist',
      topic,
      subject:
        typeof obj.subject === 'string' && obj.subject.trim()
          ? obj.subject.trim().slice(0, 80)
          : 'General',
      goal:
        typeof obj.goal === 'string' && obj.goal.trim()
          ? obj.goal.trim().slice(0, 120)
          : 'Explain & Quiz',
    };
  }

  if (obj.type === 'provider_recommend') {
    const task =
      obj.task === 'code' || obj.task === 'image_generation' ? obj.task : 'chat';
    const priority =
      obj.priority === 'speed' || obj.priority === 'cost'
        ? obj.priority
        : 'balanced';
    return { type: 'provider_recommend', task, priority };
  }

  return null;
}

export function extractAgentCommand(
  rawReply: string,
  effective: EffectiveChatPermissions,
  userPrompt: string,
  attachedStory: StoryRecord | null,
): { cleanText: string; command: ChatAgentCommand | null } {
  const actionRegex = /```(?:yfactory-action|json)\s*([\s\S]*?)```/gi;
  let foundCommand: ChatAgentCommand | null = null;
  let cleanText = rawReply;

  let match: RegExpExecArray | null;
  while ((match = actionRegex.exec(rawReply)) !== null) {
    const candidate = tryParseCommandJson(
      (match[1] ?? '').trim(),
      userPrompt,
      effective.canStories ? attachedStory : null,
    );
    if (candidate) {
      // Always strip recognized yfactory-action blocks from visible text,
      // but ONLY accept the command if the user granted permission for it.
      cleanText = cleanText.replace(match[0], '').trim();
      if (isCommandPermitted(candidate, effective)) {
        foundCommand = candidate;
        break;
      }
    }
  }

  return {
    cleanText: cleanText.trim() || rawReply.trim(),
    command: foundCommand,
  };
}

const VALID_AI_FILE_FORMATS = new Set([
  'pdf',
  'docx',
  'xlsx',
  'csv',
  'txt',
  'md',
  'json',
  'html',
]);

function normalizeAiFileFormat(
  rawFormat: unknown,
  filename?: string,
): AiFileSpec['format'] {
  const f = String(rawFormat ?? '')
    .trim()
    .toLowerCase()
    .replace(/^\./, '');
  if (VALID_AI_FILE_FORMATS.has(f)) return f as AiFileSpec['format'];
  const ext = (filename || '').split('.').pop()?.toLowerCase() ?? '';
  if (VALID_AI_FILE_FORMATS.has(ext)) return ext as AiFileSpec['format'];
  return 'pdf';
}

/**
 * Extracts dedicated AI-generated file specifications emitted in ```yfactory-file
 * blocks (separate from the conversational chat message), and strips the block
 * cleanly from the visible reply text.
 */
export function extractAiFileCreationRequests(rawReply: string): {
  cleanText: string;
  files: AiFileSpec[];
} {
  if (!rawReply) return { cleanText: '', files: [] };
  const files: AiFileSpec[] = [];
  let cleanText = rawReply;
  const blockRegex = /```yfactory-file\s*([\s\S]*?)```/gi;
  let match: RegExpExecArray | null;

  while ((match = blockRegex.exec(rawReply)) !== null) {
    const rawJson = (match[1] ?? '').trim();
    try {
      const parsed = JSON.parse(rawJson) as Record<string, unknown>;
      const list = Array.isArray(parsed.files)
        ? parsed.files
        : parsed.content
          ? [parsed]
          : [];
      for (const item of list) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        const content =
          typeof rec.content === 'string' ? rec.content.trim() : '';
        if (!content) continue;
        const rawName =
          typeof rec.filename === 'string' && rec.filename.trim()
            ? rec.filename.trim()
            : typeof rec.name === 'string' && rec.name.trim()
              ? rec.name.trim()
              : '';
        const format = normalizeAiFileFormat(rec.format, rawName);
        const title =
          typeof rec.title === 'string' && rec.title.trim()
            ? rec.title.trim().slice(0, 120)
            : rawName.replace(/\.[^.]+$/, '') || 'YFactory-Document';
        const filename = rawName
          ? rawName.toLowerCase().endsWith(`.${format}`)
            ? rawName
            : `${rawName.replace(/\.[^.]+$/, '')}.${format}`
          : `${title}.${format}`;
        files.push({
          filename: filename.slice(0, 120),
          title,
          format,
          content: content.slice(0, 60_000),
        });
      }
      cleanText = cleanText.replace(match[0], '').trim();
    } catch {
      // Ignore malformed JSON block gracefully
    }
  }

  return {
    cleanText: cleanText.trim(),
    files: files.slice(0, 6),
  };
}

export function userAskedForFileCreation(prompt: string): boolean {
  const p = prompt.toLowerCase();
  return (
    /(?:أنشئ|انشئ|اصنع|اكتب|جهز|جهّز|ولّد|ولد|حول|اعمل|سوي|سولي|أعد|اعد).{0,40}(?:ملف|مستند|جدول|تقرير|pdf|docx|word|excel|xlsx|csv|html|txt|json)/i.test(
      prompt,
    ) ||
    /(?:create|generate|make|build|export|write|produce)\s+(?:a\s+|an\s+|me\s+a\s+)?(?:[\w\s]{0,24})?(?:pdf|docx|word|excel|xlsx|csv|html|txt|json|markdown)\s*(?:file|document|sheet|report)?/i.test(
      p,
    )
  );
}