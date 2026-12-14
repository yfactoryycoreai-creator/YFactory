import assert from "node:assert/strict";
import test from "node:test";
import {
  SmoothStreamPacer,
  tokenizeSafeWordUnits,
  type PacerFrameScheduler,
} from "./smoothStreamPacer.ts";

function createFakeScheduler() {
  let currentTime = 0;
  let nextId = 1;
  const queue = new Map<number, (ts: number) => void>();

  const scheduler: PacerFrameScheduler = {
    requestFrame(cb) {
      const id = nextId++;
      queue.set(id, cb);
      return id;
    },
    cancelFrame(id) {
      queue.delete(id);
    },
    now() {
      return currentTime;
    },
  };

  const step = (deltaMs = 32) => {
    currentTime += deltaMs;
    const entries = Array.from(queue.entries());
    queue.clear();
    for (const [, cb] of entries) {
      cb(currentTime);
    }
  };

  const drainAll = (maxSteps = 200, deltaMs = 32) => {
    let steps = 0;
    while (queue.size > 0 && steps < maxSteps) {
      step(deltaMs);
      steps += 1;
    }
    return steps;
  };

  return { scheduler, step, drainAll, pendingCount: () => queue.size };
}

test("tokenizeSafeWordUnits preserves whole Arabic words with diacritics and emojis", () => {
  const sample = "مرحباً بِكُم في عَالَمِ الشِّعْرِ العربي 🌟✨\n\nالبيتُ الأولُ";
  const units = tokenizeSafeWordUnits(sample);
  assert.equal(units.join(""), sample);
  assert.ok(units.includes("مرحباً "), "Arabic word should stay intact");
  assert.ok(units.includes("بِكُم "), "Arabic word with harakat should stay intact");
  assert.ok(units.includes("🌟✨"), "Emoji sequence should stay intact");
  assert.ok(units.includes("\n\n"), "Paragraph break preserved");
});

test("SmoothStreamPacer paces single-shot non-streaming dump smoothly across multiple frames", async () => {
  const fake = createFakeScheduler();
  const snapshots: string[] = [];
  const pacer = new SmoothStreamPacer({
    onUpdate: (text) => snapshots.push(text),
    scheduler: fake.scheduler,
  });

  const fullPoem =
    "على قدر أهل العزم تأتي العزائم وتأتي على قدر الكرام المكارم وتعظم في عين الصغير صغارها وتصغر في عين العظيم العظائم";
  pacer.push(fullPoem);
  const donePromise = pacer.markComplete();

  const steps = fake.drainAll();
  const final = await donePromise;

  assert.equal(final, fullPoem);
  assert.ok(steps >= 3, `Expected multi-frame pacing, got ${steps} steps`);
  assert.ok(snapshots.length >= 3, `Expected multiple snapshots, got ${snapshots.length}`);
  // Every intermediate snapshot must end on a word boundary (never split an Arabic word mid-word)
  for (let i = 0; i < snapshots.length - 1; i++) {
    const snap = snapshots[i]!;
    assert.ok(
      snap.endsWith(" ") || snap.endsWith("\n"),
      `Intermediate snapshot should end on whitespace boundary, got: "${snap.slice(-12)}"`,
    );
  }
});

test("SmoothStreamPacer.stop() immediately freezes displayedText without losing rendered text", async () => {
  const fake = createFakeScheduler();
  const snapshots: string[] = [];
  const pacer = new SmoothStreamPacer({
    onUpdate: (text) => snapshots.push(text),
    scheduler: fake.scheduler,
  });

  pacer.push("الكلمة الأولى والثانية والثالثة والرابعة والخامسة والسادسة والسابعة");
  fake.step(35);
  fake.step(35);

  const beforeStop = pacer.getDisplayedText();
  assert.ok(beforeStop.length > 0, "Should have rendered some words before stop");
  assert.ok(
    beforeStop.length < pacer.getRawBuffer().length,
    "Should still have buffered words remaining",
  );

  const frozen = pacer.stop();
  assert.equal(frozen, beforeStop);
  assert.equal(pacer.isStopped(), true);
  assert.equal(fake.pendingCount(), 0);

  // Further pushes or frames must NOT change displayedText
  pacer.push(" كلام إضافي بعد الإيقاف");
  fake.drainAll();
  assert.equal(pacer.getDisplayedText(), frozen);
  assert.equal(snapshots[snapshots.length - 1], frozen);
});

test("SmoothStreamPacer.setTarget() handles stripped action blocks safely", async () => {
  const fake = createFakeScheduler();
  const snapshots: string[] = [];
  const pacer = new SmoothStreamPacer({
    onUpdate: (text) => snapshots.push(text),
    scheduler: fake.scheduler,
  });

  pacer.setTarget("Hello world from YFactory");
  fake.step(35);
  assert.ok(pacer.getDisplayedText().length > 0);

  // Target updates with additional text
  pacer.setTarget("Hello world from YFactory smooth engine");
  const done = pacer.markComplete();
  fake.drainAll();
  assert.equal(await done, "Hello world from YFactory smooth engine");
});
