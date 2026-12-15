import assert from 'node:assert/strict';
import test from 'node:test';
import {
  APP_NAV_TABS,
  CHAT_FONT_SIZE_SPECS,
  clampFloatingHandlePosition,
  getChatFontScale,
  hasCompletedDisplayNamePrompt,
  markDisplayNamePromptCompleted,
  normalizeAppSection,
  readAppTheme,
  readChatFontSize,
  readDefaultAppSection,
  readFloatingHandlePosition,
  readPreferredVoiceUri,
  readSavedDisplayName,
  sanitizeDisplayName,
  writeAppTheme,
  writeChatFontSize,
  writeDefaultAppSection,
  writeFloatingHandlePosition,
  writePreferredVoiceUri,
  writeSavedDisplayName,
} from './appPreferences';

function installMockBrowserEnv() {
  const store = new Map<string, string>();
  const events: Array<{ type: string; detail: unknown }> = [];
  const styleProps = new Map<string, string>();
  const classes = new Set<string>();
  const dataset: Record<string, string> = {};

  (globalThis as unknown as Record<string, unknown>).window = {
    localStorage: {
      getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
      setItem: (k: string, v: string) => {
        store.set(k, String(v));
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    },
    dispatchEvent: (ev: { type: string; detail?: unknown }) => {
      events.push({ type: ev.type, detail: ev.detail });
      return true;
    },
  };
  (globalThis as unknown as Record<string, unknown>).CustomEvent = class {
    type: string;
    detail: unknown;
    constructor(type: string, init?: { detail?: unknown }) {
      this.type = type;
      this.detail = init?.detail;
    }
  };
  (globalThis as unknown as Record<string, unknown>).document = {
    documentElement: {
      dataset,
      style: {
        colorScheme: '',
        setProperty: (k: string, v: string) => {
          styleProps.set(k, v);
        },
      },
      classList: {
        toggle: (cls: string, force?: boolean) => {
          if (force) classes.add(cls);
          else classes.delete(cls);
        },
      },
    },
  };

  return { store, events, styleProps, dataset, classes };
}

test('theme and chat font size persist and apply live CSS scale without breaking defaults', () => {
  const env = installMockBrowserEnv();
  assert.equal(readAppTheme(), 'dark');
  assert.equal(readChatFontSize(), 'md');
  assert.equal(CHAT_FONT_SIZE_SPECS.length, 5);

  writeAppTheme('light');
  assert.equal(readAppTheme(), 'light');
  assert.equal(env.dataset.theme, 'light');

  writeAppTheme('dark');
  assert.equal(readAppTheme(), 'dark');
  assert.equal(env.dataset.theme, 'dark');

  writeChatFontSize('xl');
  assert.equal(readChatFontSize(), 'xl');
  assert.equal(env.dataset.chatFontSize, 'xl');
  assert.equal(env.styleProps.get('--yf-chat-font-scale'), String(getChatFontScale('xl')));
});

test('3-tab navigation config and stale students/driftgrav fallback to safe Agent tab', () => {
  const env = installMockBrowserEnv();
  assert.deepEqual([...APP_NAV_TABS], ['image', 'chat', 'stories']);
  assert.equal(readDefaultAppSection(), 'chat');

  writeDefaultAppSection('stories');
  assert.equal(readDefaultAppSection(), 'stories');
  assert.equal(env.store.has('yfactory.chat.activeConversationId'), false);

  writeDefaultAppSection('image');
  assert.equal(readDefaultAppSection(), 'image');

  // Stale saved sections from previous releases must safely fall back to 'chat' (Agent)
  env.store.set('yfactory.app.defaultSection', 'students');
  assert.equal(readDefaultAppSection(), 'chat');

  env.store.set('yfactory.app.defaultSection', 'driftgrav');
  assert.equal(readDefaultAppSection(), 'chat');

  assert.equal(normalizeAppSection('students'), 'chat');
  assert.equal(normalizeAppSection('driftgrav'), 'chat');
  assert.equal(normalizeAppSection('agent'), 'chat');
  assert.equal(normalizeAppSection('image'), 'image');
  assert.equal(normalizeAppSection('stories'), 'stories');
  assert.equal(normalizeAppSection('unknown', 'image'), 'image');
});

test('voice preference, profile display name, and first-login prompt persist per uid', () => {
  installMockBrowserEnv();
  assert.equal(readPreferredVoiceUri(), '');
  writePreferredVoiceUri('Google العربية');
  assert.equal(readPreferredVoiceUri(), 'Google العربية');
  writePreferredVoiceUri('');
  assert.equal(readPreferredVoiceUri(), '');

  const uid = 'user_abc_123';
  assert.equal(hasCompletedDisplayNamePrompt(uid), false);
  assert.equal(sanitizeDisplayName('  Youssef \n  Ben  '), 'Youssef Ben');
  writeSavedDisplayName(uid, '  Youssef  ');
  assert.equal(readSavedDisplayName(uid), 'Youssef');

  markDisplayNamePromptCompleted(uid);
  assert.equal(hasCompletedDisplayNamePrompt(uid), true);
  assert.equal(hasCompletedDisplayNamePrompt('other_user'), false);
});

test('floating drag handle position clamps safely within mobile viewport bounds', () => {
  installMockBrowserEnv();
  const def = readFloatingHandlePosition();
  assert.ok(def.xRatio > 0 && def.xRatio < 1);
  assert.ok(def.yRatio > 0.1 && def.yRatio < 0.85);

  const clamped = clampFloatingHandlePosition({ xRatio: 5, yRatio: -2 });
  assert.equal(clamped.xRatio, 0.97);
  assert.equal(clamped.yRatio, 0.14);

  writeFloatingHandlePosition({ xRatio: 0.08, yRatio: 0.62 });
  assert.deepEqual(readFloatingHandlePosition(), { xRatio: 0.08, yRatio: 0.62 });
});