import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildFullUserMessageForModel,
  createPastedContentItem,
  detectLikelyCode,
  extractLargeInsertedPaste,
  PASTED_CONTENT_CHAR_THRESHOLD,
  PASTED_CONTENT_LINE_THRESHOLD,
  shouldConvertToPastedCard,
} from './pastedContent';
import {
  buildPermissionAwareSystemPrompt,
  DEFAULT_CHAT_PERMISSIONS,
  extractAgentCommand,
  isCommandPermitted,
  resolveEffectivePermissions,
} from './chatAgent';

test('shouldConvertToPastedCard triggers at >= 1200 chars or >= 18 lines', () => {
  assert.equal(shouldConvertToPastedCard('short text'), false);
  assert.equal(
    shouldConvertToPastedCard('a'.repeat(PASTED_CONTENT_CHAR_THRESHOLD - 1)),
    false,
  );
  assert.equal(
    shouldConvertToPastedCard('a'.repeat(PASTED_CONTENT_CHAR_THRESHOLD)),
    true,
  );
  assert.equal(
    shouldConvertToPastedCard(
      Array.from({ length: PASTED_CONTENT_LINE_THRESHOLD - 1 }, (_, i) => `L${i}`).join('\n'),
    ),
    false,
  );
  assert.equal(
    shouldConvertToPastedCard(
      Array.from({ length: PASTED_CONTENT_LINE_THRESHOLD }, (_, i) => `L${i}`).join('\n'),
    ),
    true,
  );
});

test('extractLargeInsertedPaste catches Android mobile clipboard insertions without truncating', () => {
  const largeBlock = Array.from({ length: 25 }, (_, i) => `const line${i} = ${i};`).join('\n');
  const prev = 'Please review:  thanks';
  const next = `Please review: ${largeBlock} thanks`;

  const extracted = extractLargeInsertedPaste(prev, next);
  assert.ok(extracted);
  assert.equal(extracted.pastedText, largeBlock);
  assert.equal(extracted.remainingText, 'Please review:  thanks');

  assert.equal(extractLargeInsertedPaste('hello', 'hello world'), null);
});

test('buildFullUserMessageForModel preserves 100% untruncated content from multiple TXT cards', () => {
  const hugeA = 'A'.repeat(25_000);
  const hugeB = 'B'.repeat(40_000);
  const cardA = createPastedContentItem(hugeA);
  const cardB = createPastedContentItem(hugeB);

  const combined = buildFullUserMessageForModel('Compare these two files', [cardA, cardB]);
  assert.ok(combined.includes('Compare these two files'));
  assert.ok(combined.includes(hugeA));
  assert.ok(combined.includes(hugeB));
  assert.ok(combined.length > 65_000);

  const pasteOnly = buildFullUserMessageForModel('', [cardA]);
  assert.ok(pasteOnly.includes(hugeA));
});

test('detectLikelyCode distinguishes code from prose', () => {
  const tsCode = [
    'import { collection, getDocs } from "firebase/firestore";',
    'export async function loadItems() {',
    '  const snap = await getDocs(collection(db, "items"));',
    '  return snap.docs.map((d) => d.data());',
    '}',
  ].join('\n');
  assert.equal(detectLikelyCode(tsCode), true);
  assert.equal(
    detectLikelyCode('Bonjour, voici un texte normal en français pour tester la détection.'),
    false,
  );
});

test('permission system strictly gates tools when AI Agent is OFF and unlocks all when ON', () => {
  const allOff = resolveEffectivePermissions(DEFAULT_CHAT_PERMISSIONS);
  assert.equal(allOff.fullAgent, false);
  assert.equal(allOff.canImage, false);
  assert.equal(allOff.canStories, false);
  assert.equal(allOff.canConnectors, false);
  assert.equal(allOff.canVideoEdit, false);
  assert.equal(allOff.canCodeVideo, false);

  const imageActionReply =
    'Sure!\n```yfactory-action\n{"type":"generate_image","prompt":"golden sunset","count":1}\n```';
  const blocked = extractAgentCommand(imageActionReply, allOff, 'draw a sunset', null);
  assert.equal(blocked.command, null);
  assert.equal(blocked.cleanText, 'Sure!');

  const imageOnly = resolveEffectivePermissions({
    ...DEFAULT_CHAT_PERMISSIONS,
    image: true,
  });
  const allowedImage = extractAgentCommand(imageActionReply, imageOnly, 'draw a sunset', null);
  assert.equal(allowedImage.command?.type, 'generate_image');
  assert.equal(
    isCommandPermitted(
      {
        type: 'story_setup',
        storyId: null,
        storyName: 'Test',
        script: 'Scene 1',
        targetCount: 5,
        aspectRatio: '16:9',
        characterTraits: [],
        keepOneProvider: true,
        startGeneration: false,
      },
      imageOnly,
    ),
    false,
  );

  const masterOn = resolveEffectivePermissions({
    ...DEFAULT_CHAT_PERMISSIONS,
    agent: true,
  });
  assert.equal(masterOn.fullAgent, true);
  assert.equal(masterOn.canImage, true);
  assert.equal(masterOn.canStories, true);
  assert.equal(masterOn.canConnectors, true);
  assert.equal(masterOn.canVideoEdit, true);
  assert.equal(masterOn.canCodeVideo, true);

  const promptAllOff = buildPermissionAwareSystemPrompt(DEFAULT_CHAT_PERMISSIONS, null);
  assert.ok(promptAllOff.includes('DISABLED TOOLS'));
  assert.ok(promptAllOff.includes('Generate image (OFF'));
  assert.ok(promptAllOff.includes('My Stories (OFF'));
  assert.ok(promptAllOff.includes('Connectors / MCP (OFF'));
  assert.ok(promptAllOff.includes('Code Video (OFF'));
  assert.ok(!promptAllOff.includes('ACTIVE CAPABILITY OVERRIDE'));

  // Video Edit toggled ALONE enables Video Edit Studio while Code Video stays OFF
  const promptVideoEditOnly = buildPermissionAwareSystemPrompt(
    { ...DEFAULT_CHAT_PERMISSIONS, videoEdit: true },
    null,
  );
  assert.ok(promptVideoEditOnly.includes('Video Edit (ENABLED'));
  assert.ok(promptVideoEditOnly.includes('```yfactory-edit'));
  assert.ok(
    promptVideoEditOnly.includes('ACTIVE CAPABILITY OVERRIDE — AI-FIRST VIDEO EDIT IS ENABLED RIGHT NOW'),
  );
  assert.ok(promptVideoEditOnly.includes('Code Video (OFF'));
  assert.ok(!promptVideoEditOnly.includes('SCHEDULED FOR NEXT RELEASE'));

  // Code Video ON must explicitly enable Code Video with ZERO next-release notices
  const promptCodeVideoOnly = buildPermissionAwareSystemPrompt(
    { ...DEFAULT_CHAT_PERMISSIONS, codeVideo: true },
    null,
  );
  assert.ok(promptCodeVideoOnly.includes('Code Video (ENABLED'));
  assert.ok(promptCodeVideoOnly.includes('ACTIVE CAPABILITY OVERRIDE — CODE VIDEO IS ENABLED RIGHT NOW'));
  assert.ok(promptCodeVideoOnly.includes('```yfactory-video'));
  assert.ok(!promptCodeVideoOnly.includes('SCHEDULED FOR NEXT RELEASE'));
  assert.ok(!promptCodeVideoOnly.includes('Code Video (OFF'));

  // Master AI Agent ON must unlock both Video Edit and Code Video with ZERO refusal notices
  const promptMasterAgent = buildPermissionAwareSystemPrompt(
    { ...DEFAULT_CHAT_PERMISSIONS, agent: true },
    null,
  );
  assert.ok(promptMasterAgent.includes('Video Edit (ENABLED'));
  assert.ok(promptMasterAgent.includes('Code Video (ENABLED'));
  assert.ok(
    promptMasterAgent.includes('ACTIVE CAPABILITY OVERRIDE — AI-FIRST VIDEO EDIT IS ENABLED RIGHT NOW'),
  );
  assert.ok(promptMasterAgent.includes('ACTIVE CAPABILITY OVERRIDE — CODE VIDEO IS ENABLED RIGHT NOW'));
  assert.ok(!promptMasterAgent.includes('SCHEDULED FOR NEXT RELEASE'));
  assert.ok(!promptMasterAgent.includes('Video Edit (OFF'));
  assert.ok(!promptMasterAgent.includes('Code Video (OFF'));
});
