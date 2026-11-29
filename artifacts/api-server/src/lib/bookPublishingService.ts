import assert from "node:assert/strict";
import test from "node:test";
import {
  cleanScenePromptForBook,
  directionForBookLanguage,
} from "./bookPublishingService";

test("cleanScenePromptForBook strips camera directives, character traits headers, and franchise names", () => {
  const raw1 =
    "Character traits to keep consistent: traditional anime style; dark fantasy aesthetic; epic\n" +
    "Scene 1: Wide cinematic shot of the misty, jagged peaks of Mount Kuragari at dusk, ancient torii gates half-buried in snow, evoking the dark aesthetic of Attack on Titan.";
  const cleaned1 = cleanScenePromptForBook(raw1);

  assert.equal(/Character traits/i.test(cleaned1), false);
  assert.equal(/Attack on Titan/i.test(cleaned1), false);
  assert.equal(/Wide cinematic shot/i.test(cleaned1), false);
  assert.equal(/Scene 1:/i.test(cleaned1), false);
  assert.match(cleaned1, /Mount Kuragari/i);

  const raw2 =
    "Scene 2: Close-up of young ninja Ren with sharp, determined eyes, wearing a tattered dark shinobi-sho, a subtle curse mark glowing on his cheek like Jujutsu Kaisen.";
  const cleaned2 = cleanScenePromptForBook(raw2);

  assert.equal(/Jujutsu Kaisen/i.test(cleaned2), false);
  assert.equal(/Close-up/i.test(cleaned2), false);
  assert.match(cleaned2, /young ninja Ren/i);
});

test("directionForBookLanguage maps RTL and LTR publishing languages accurately", () => {
  assert.equal(directionForBookLanguage("ar"), "rtl");
  assert.equal(directionForBookLanguage("ar-TN"), "rtl");
  assert.equal(directionForBookLanguage("fa"), "rtl");
  assert.equal(directionForBookLanguage("ur"), "rtl");

  assert.equal(directionForBookLanguage("en"), "ltr");
  assert.equal(directionForBookLanguage("fr"), "ltr");
  assert.equal(directionForBookLanguage("es"), "ltr");
  assert.equal(directionForBookLanguage("ja"), "ltr");
});