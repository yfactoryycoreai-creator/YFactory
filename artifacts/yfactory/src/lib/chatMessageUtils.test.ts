import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildChatProgressSteps,
  extractRealSourcesFromText,
  isSafeExternalUrl,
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

test('buildChatProgressSteps generates localized real task states (running, completed, failed, cancelled)', () => {
  const running = buildChatProgressSteps({
    locale: 'ar',
    hasAttachments: true,
    isAgentTask: true,
    stage: 'executing',
  });
  assert.equal(running.length, 5);
  assert.equal(running[0]?.status, 'completed');
  assert.equal(running[1]?.status, 'completed');
  assert.equal(running[2]?.status, 'running');
  assert.equal(running[3]?.status, 'pending');
  assert.equal(running[2]?.label, 'تنفيذ المهمة');

  const done = buildChatProgressSteps({
    locale: 'en',
    hasAttachments: false,
    isAgentTask: false,
    stage: 'done',
  });
  assert.equal(done.every((s) => s.status === 'completed'), true);

  const failed = buildChatProgressSteps({
    locale: 'ar',
    hasAttachments: true,
    isAgentTask: false,
    stage: 'generating',
    failed: true,
  });
  assert.equal(failed.find((s) => s.id === 'generating')?.status, 'failed');

  const cancelled = buildChatProgressSteps({
    locale: 'fr',
    hasAttachments: false,
    isAgentTask: true,
    stage: 'executing',
    cancelled: true,
  });
  assert.equal(cancelled.find((s) => s.id === 'executing')?.status, 'cancelled');
});