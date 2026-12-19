import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_LIVE_EXECUTION_STEPS,
  applyLiveStepEvent,
  extractRealSourcesFromText,
  formatCompletedStepsHeadline,
  getStepStatusLabel,
  isLegacyBoilerplateStep,
  isSafeExternalUrl,
  resolveDisplayProgressSteps,
  summarizeExecutionSteps,
  type ChatProgressStep,
} from './chatMessageUtils';

test('extractRealSourcesFromText extracts real markdown & bare URLs and returns empty when none exist', () => {
  assert.deepEqual(
    extractRealSourcesFromText('هذه إجابة عادية بدون أي روابط أو مصادر خارجية.'),
    [],
  );

  const reply = [
    'يمكنك مراجعة [وثائق React الرسمية](https://react.dev/learn) وأيضاً:',
    'https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API.',
    'وتكرار الرابط نفسه [React](https://react.dev/learn) يجب ألا يكرر المصدر.',
    'ورابط غير آمن [XSS](javascript:alert(1)) يجب رفضه.',
  ].join('\n');

  const sources = extractRealSourcesFromText(reply);
  assert.equal(sources.length, 2);
  assert.equal(sources[0]?.url, 'https://react.dev/learn');
  assert.equal(sources[0]?.title, 'وثائق React الرسمية');
  assert.equal(sources[0]?.domain, 'react.dev');
  assert.equal(
    sources[1]?.url,
    'https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API',
  );
  assert.equal(sources[1]?.domain, 'developer.mozilla.org');
});

test('isSafeExternalUrl allows http/https and rejects javascript/data schemes', () => {
  assert.equal(isSafeExternalUrl('https://github.com/yfactoryycoreai-creator/YFactory'), true);
  assert.equal(isSafeExternalUrl('http://example.com'), true);
  assert.equal(isSafeExternalUrl('javascript:alert(1)'), false);
  assert.equal(isSafeExternalUrl('data:text/html,hi'), false);
  assert.equal(isSafeExternalUrl('not-a-url'), false);
});

test('isLegacyBoilerplateStep identifies removed synthetic step IDs and preserves real events', () => {
  for (const id of ['understanding', 'analyzing', 'executing', 'generating', 'reviewing', 'stream', 'save']) {
    assert.equal(
      isLegacyBoilerplateStep({ id, label: 'Legacy step', status: 'completed' }),
      true,
    );
  }
  assert.equal(
    isLegacyBoilerplateStep({ id: 'ysearch-1', label: 'Searched AI news', status: 'completed' }),
    false,
  );
  assert.equal(
    isLegacyBoilerplateStep({ id: 'thinking-1', label: 'Thinking...', status: 'running' }),
    false,
  );
  assert.equal(
    isLegacyBoilerplateStep({ id: 'mcp-github', label: 'Running MCP tool', status: 'completed' }),
    false,
  );
});

test('applyLiveStepEvent transitions steps from real events and keeps reference on no-op', () => {
  let steps: ChatProgressStep[] = [];

  steps = applyLiveStepEvent(steps, {
    type: 'start',
    id: 'stream',
    label: 'Connecting to model',
    kind: 'think',
    detail: 'Model: gemini-2.5-pro',
  });
  assert.equal(steps.length, 1);
  assert.equal(steps[0]?.status, 'running');
  assert.equal(steps[0]?.detail, 'Model: gemini-2.5-pro');

  // No-op update keeps referential equality to avoid redundant streaming re-renders
  const sameRef = applyLiveStepEvent(steps, {
    type: 'update',
    id: 'stream',
    label: 'Connecting to model',
  });
  assert.equal(sameRef, steps);

  steps = applyLiveStepEvent(steps, {
    type: 'update',
    id: 'stream',
    label: 'Generating response',
  });
  assert.equal(steps[0]?.label, 'Generating response');
  assert.equal(steps[0]?.status, 'running');

  steps = applyLiveStepEvent(steps, {
    type: 'complete',
    id: 'stream',
  });
  assert.equal(steps[0]?.status, 'completed');

  steps = applyLiveStepEvent(steps, {
    type: 'start',
    id: 'create_files',
    label: 'Creating file',
    kind: 'build',
    detail: 'story.txt',
  });
  steps = applyLiveStepEvent(steps, {
    type: 'complete',
    id: 'create_files',
    detail: 'Created: story.txt',
  });
  assert.equal(steps.length, 2);
  assert.equal(steps[1]?.status, 'completed');
  assert.equal(steps[1]?.detail, 'Created: story.txt');
});

test('applyLiveStepEvent caps new live operations at MAX_LIVE_EXECUTION_STEPS (6)', () => {
  let steps: ChatProgressStep[] = [];
  for (let i = 1; i <= 9; i += 1) {
    steps = applyLiveStepEvent(steps, {
      type: 'start',
      id: `step_${i}`,
      label: `Step ${i}`,
      kind: 'tool',
    });
  }
  assert.equal(MAX_LIVE_EXECUTION_STEPS, 6);
  assert.equal(steps.length, 6);
  assert.equal(steps[5]?.id, 'step_6');

  // Existing step updates still succeed at cap
  steps = applyLiveStepEvent(steps, {
    type: 'complete',
    id: 'step_6',
    detail: 'Finished batch',
  });
  assert.equal(steps[5]?.status, 'completed');
  assert.equal(steps[5]?.detail, 'Finished batch');
});

test('applyLiveStepEvent handles failure and cancellation cleanly without stranded running steps', () => {
  let steps: ChatProgressStep[] = [];
  steps = applyLiveStepEvent(steps, {
    type: 'start',
    id: 'stream',
    label: 'Generating response',
    kind: 'think',
  });
  steps = applyLiveStepEvent(steps, {
    type: 'fail',
    detail: 'rate_limited',
  });
  assert.equal(steps[0]?.status, 'failed');
  assert.equal(steps[0]?.detail, 'rate_limited');
  assert.equal(steps.some((s) => s.status === 'running'), false);

  let cancelled: ChatProgressStep[] = [];
  cancelled = applyLiveStepEvent(cancelled, {
    type: 'start',
    id: 'step_1',
    label: 'Step 1',
    kind: 'file',
  });
  cancelled = applyLiveStepEvent(cancelled, { type: 'complete', id: 'step_1' });
  cancelled = applyLiveStepEvent(cancelled, {
    type: 'start',
    id: 'step_2',
    label: 'Step 2',
    kind: 'think',
  });
  cancelled = applyLiveStepEvent(cancelled, {
    type: 'cancel',
    detail: 'Stopped by user',
  });
  assert.equal(cancelled[0]?.status, 'completed');
  assert.equal(cancelled[1]?.status, 'cancelled');
  assert.equal(cancelled[1]?.detail, 'Stopped by user');
  assert.equal(cancelled.some((s) => s.status === 'running'), false);
});

test('resolveDisplayProgressSteps and summarizeExecutionSteps preserve legacy >6 steps and resolve idle running states', () => {
  const legacySteps: ChatProgressStep[] = Array.from({ length: 14 }, (_, idx) => ({
    id: `legacy_${idx + 1}`,
    label: `Legacy step ${idx + 1}`,
    status: idx === 13 ? 'running' : 'completed',
    kind: 'tool',
  }));

  // Idle display resolves stranded running step without mutating or truncating legacy list
  const resolved = resolveDisplayProgressSteps(legacySteps, { isActive: false });
  assert.equal(resolved.length, 14);
  assert.equal(resolved[13]?.status, 'completed');
  assert.equal(legacySteps[13]?.status, 'running');

  const resolvedStopped = resolveDisplayProgressSteps(legacySteps, {
    isActive: false,
    stopped: true,
  });
  assert.equal(resolvedStopped[13]?.status, 'cancelled');

  // Active display preserves running state
  const activeSummary = summarizeExecutionSteps(legacySteps, 'en', { isActive: true });
  assert.equal(activeSummary?.status, 'running');
  assert.equal(activeSummary?.headline, 'Legacy step 14');

  // Empty steps return null (no row rendered)
  assert.equal(summarizeExecutionSteps([], 'en'), null);
  assert.equal(summarizeExecutionSteps(undefined, 'ar'), null);
});

test('formatCompletedStepsHeadline and getStepStatusLabel localize en, ar, and fr accurately', () => {
  assert.equal(formatCompletedStepsHeadline(1, 'en'), 'Completed 1 step');
  assert.equal(formatCompletedStepsHeadline(3, 'en'), 'Completed 3 steps');
  assert.equal(formatCompletedStepsHeadline(1, 'ar'), 'اكتملت خطوة واحدة');
  assert.equal(formatCompletedStepsHeadline(2, 'ar'), 'اكتملت خطوتان');
  assert.equal(formatCompletedStepsHeadline(4, 'ar'), 'اكتملت 4 خطوات');
  assert.equal(formatCompletedStepsHeadline(12, 'ar'), 'اكتملت 12 خطوة');
  assert.equal(formatCompletedStepsHeadline(1, 'fr'), '1 étape terminée');
  assert.equal(formatCompletedStepsHeadline(5, 'fr'), '5 étapes terminées');

  assert.equal(getStepStatusLabel('running', 'ar'), 'قيد التنفيذ');
  assert.equal(getStepStatusLabel('completed', 'en'), 'Completed');
  assert.equal(getStepStatusLabel('failed', 'fr'), 'Échec');
  assert.equal(getStepStatusLabel('cancelled', 'ar'), 'ملغى');
  assert.equal(getStepStatusLabel('pending', 'en'), 'Pending');
});

test('chat real execution timeline handles stream -> file creation -> save, save failure, and mid-stream cancel', () => {
  // 1) Story with TXT file creation + successful save
  let steps = applyLiveStepEvent([], {
    type: 'start',
    id: 'stream',
    kind: 'think',
    label: 'Connecting to model...',
    detail: 'Model: gemini-2.5-pro',
  });
  steps = applyLiveStepEvent(steps, {
    type: 'update',
    id: 'stream',
    label: 'Generating response',
  });
  steps = applyLiveStepEvent(steps, {
    type: 'complete',
    id: 'stream',
    label: 'Generated response',
  });
  steps = applyLiveStepEvent(steps, {
    type: 'start',
    id: 'create_files',
    kind: 'build',
    label: 'Creating & saving file',
    detail: 'story (TXT)',
  });
  steps = applyLiveStepEvent(steps, {
    type: 'complete',
    id: 'create_files',
    label: 'File created',
    detail: 'story.txt (1.2 KB) · Saved to cloud storage',
  });
  steps = applyLiveStepEvent(steps, {
    type: 'start',
    id: 'save',
    kind: 'file',
    label: 'Saving conversation',
  });
  const savedSteps = applyLiveStepEvent(steps, {
    type: 'complete',
    id: 'save',
    label: 'Conversation saved',
  });

  const okSummary = summarizeExecutionSteps(savedSteps, 'en', { isActive: false });
  assert.equal(okSummary?.status, 'completed');
  assert.equal(okSummary?.totalCount, 3);
  assert.equal(okSummary?.headline, 'Completed 3 steps');

  // 2) Failed cloud save marks only save step as failed
  const failedSaveSteps = applyLiveStepEvent(steps, {
    type: 'fail',
    id: 'save',
    label: 'Could not save conversation',
    detail: 'Reply is visible locally, but cloud sync failed',
  });
  const failSaveSummary = summarizeExecutionSteps(failedSaveSteps, 'en', { isActive: false });
  assert.equal(failSaveSummary?.status, 'failed');
  assert.equal(failedSaveSteps.find((s) => s.id === 'save')?.status, 'failed');
  assert.equal(failedSaveSteps.find((s) => s.id === 'create_files')?.status, 'completed');

  // 3) Mid-stream cancel followed by saving partial text still surfaces cancelled status
  let cancelled = applyLiveStepEvent([], {
    type: 'start',
    id: 'stream',
    kind: 'think',
    label: 'Generating response',
  });
  cancelled = applyLiveStepEvent(cancelled, {
    type: 'cancel',
    detail: 'Stopped by user',
  });
  cancelled = applyLiveStepEvent(cancelled, {
    type: 'start',
    id: 'save',
    kind: 'file',
    label: 'Saving conversation',
  });
  cancelled = applyLiveStepEvent(cancelled, {
    type: 'complete',
    id: 'save',
    label: 'Conversation saved',
  });
  const cancelSummary = summarizeExecutionSteps(cancelled, 'ar', {
    isActive: false,
    stopped: true,
  });
  assert.equal(cancelSummary?.status, 'cancelled');
  assert.equal(cancelSummary?.headline, 'تم إيقاف التنفيذ');
});