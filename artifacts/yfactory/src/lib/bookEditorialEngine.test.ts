import assert from "node:assert/strict";
import test from "node:test";
import {
  buildChaptersFromStory,
  buildEditorialBlueprint,
  defaultRightsNotice,
  getTemplatePreset,
  type StoryAssetImage,
} from "./bookApi";
import {
  buildMultiPagePdfBinary,
  encodePdfUnicodeString,
  resolveEditorialBookPages,
  verifyBookExportParity,
  type BookDraftInput,
} from "./bookPdfEngine";
import {
  autoFixBookQualityIssues,
  runBookQualityCheck,
} from "./bookQualityEngine";

function makeSample25SceneStory(): StoryAssetImage[] {
  return Array.from({ length: 25 }, (_, i) => ({
    id: `img_${i + 1}`,
    storyId: "story_ninja_2026",
    url: `https://example.com/ninja/scene-${i + 1}.jpg`,
    sceneNumber: i + 1,
    prompt:
      `Character traits to keep consistent: traditional anime style; dark fantasy aesthetic\n` +
      `Scene ${i + 1}: Wide cinematic shot of young ninja Ren on Mount Kuragari facing the shadow beast, evoking the dark aesthetic of Attack on Titan.`,
    narration:
      i % 2 === 0
        ? `وقف رين على حافة جبل كوراغاري يرقب الضباب المتصاعد، وهمس بصوت حازم: «لن أسمح للظلام أن يبتلع هذه القرية مرة أخرى».`
        : `تردّد صدى الزئير بين القمم الثلجية، فأطبق رين قبضته على سيفه المتوهج وانطلق كالسهم نحو الهاوية.`,
    createdAt: 1_700_000_000_000 + i * 1000,
  }));
}

function makeRichArabicBook(): BookDraftInput {
  const images = makeSample25SceneStory();
  const preset = getTemplatePreset("fantasy");
  const chapters = buildChaptersFromStory(
    "أساطير جبال النينجا: عهد الظلال",
    "",
    images,
    "rtl",
  ).map((ch, idx) => ({
    ...ch,
    title: `بوابة الظلال — الجزء ${idx + 1}`,
    subtitle: "عندما تهبط العتمة على قمم كوراغاري",
    quote: "الشجاعة الحقيقية لا تولد حين يغيب الخوف، بل حين تقف في وجهه ثابتاً.",
    body: [
      `تسلّلت رياح الغسق الباردة عبر بوابات التوري القديمة المغطاة بالثلج، فيما كان رين يراقب الأفق بعينين تشتعلان بالعزم. لم تكن هذه الليلة كسابقاتها، فقد اهتزت الصخور تحت قدميه معلنةً استيقاظ لعنة منسية منذ قرون.`,
      `«هل أنت مستعد يا رين؟» سأله رفيقه بصوت خافت وهو يشدّ رباط سيفه. أجاب رين دون أن يلتفت: «لو تراجعنا اليوم، فلن يبقى غداً مكان نعود إليه».`,
      `اندفع المحاربون فوق قمم الصنوبر العملاقة، يمزّقون الضباب الكثيف كأشباح من نور وظل، بينما كانت السماء تتلبد بغيوم قرمزية تنذر بمواجهة لا مفر منها.`,
    ].join("\n\n"),
  }));

  const draft: BookDraftInput = {
    storyId: "story_ninja_2026",
    storyName: "أساطير جبال النينجا: عهد الظلال",
    bookLanguage: "ar",
    narrativeTone: "epic",
    title: "أساطير جبال النينجا: عهد الظلال",
    subtitle: "ملحمة مصوّرة من قمم كوراغاري",
    authorName: "Youssef",
    coverImageUrl: images[0]!.url,
    coverImageId: images[0]!.id,
    copyrightText: "جميع الحقوق محفوظة © 2026 Youssef.",
    rightsNotice: defaultRightsNotice("rtl"),
    includeTitlePage: true,
    includeIntro: true,
    introTitle: "مقدمة الكتاب",
    introText:
      "في أعالي جبال كوراغاري حيث يمتزج الضباب بالأسطورة، تبدأ حكاية شاب حمل عهد قبيلته على كتفيه في ليلة استيقظ فيها الظل القديم.",
    includeToc: true,
    includeBackCover: true,
    backCoverTitle: "عن هذا الكتاب",
    backCoverText:
      "رواية مصوّرة مشوّقة تجمع بين السرد الأدبي الفصيح واللوحات السينمائية الداكنة في رحلة شجاعة ووفاء لا تُنسى.",
    chapters,
    design: {
      template: preset.id,
      pageSize: "a4",
      fontFamily: preset.fontRtl,
      marginPreset: "standard",
      fontSize: "medium",
      imageLayout: "editorial_auto",
      coverStyle: preset.coverStyle,
      accentColor: preset.accentColor,
      paperColor: preset.paperColor,
      textColor: preset.textColor,
      direction: "rtl",
      showPageNumbers: true,
      showRunningHeader: true,
      highQualityImages: true,
    },
  };

  draft.editorialPages = buildEditorialBlueprint(draft);
  return draft;
}

test("25-scene Arabic story builds diverse editorial blueprint with 1:1 export parity", () => {
  const book = makeRichArabicBook();
  const resolved = resolveEditorialBookPages(book);
  const parity = verifyBookExportParity(book);

  assert.equal(parity.ok, true);
  assert.equal(parity.missingChapterRefs, 0);
  assert.equal(parity.emptyEditorialPages, 0);
  assert.ok(resolved.length >= 15, `Expected rich multi-page book, got ${resolved.length}`);

  // Confirm structural commercial book pages exist
  const kinds = new Set(resolved.map((r) => r.page.kind));
  assert.equal(kinds.has("cover"), true);
  assert.equal(kinds.has("title_page"), true);
  assert.equal(kinds.has("copyright"), true);
  assert.equal(kinds.has("toc"), true);
  assert.equal(kinds.has("intro"), true);
  assert.equal(kinds.has("back_cover"), true);

  // Confirm multiple distinct editorial layouts are used (not a repetitive single-template photo album)
  const layouts = new Set(
    resolved.filter((r) => r.page.kind === "editorial").map((r) => r.page.layout),
  );
  assert.ok(layouts.size >= 4, `Expected >= 4 varied layouts, got ${layouts.size}`);

  // Confirm QA passes cleanly with high commercial readiness score
  const qa = runBookQualityCheck(
    book,
    resolved.map((r) => r.page),
  );
  assert.equal(qa.issues.filter((i) => i.severity === "error").length, 0);
  assert.ok(qa.score >= 90, `Expected QA score >= 90, got ${qa.score}`);
});

test("QA engine detects prompt leaks, empty pages, RTL/font mismatches and auto-fixes them", () => {
  const book = makeRichArabicBook();
  // Inject deliberate defects
  book.design.direction = "ltr";
  book.design.fontFamily = "Georgia";
  book.editorialPages = [
    ...(book.editorialPages ?? []),
    {
      id: "pg_bad_leak",
      kind: "editorial",
      layout: "image_top_text_bottom",
      body: "Character traits to keep consistent: Wide cinematic shot evoking Attack on Titan.",
      images: [],
    },
    {
      id: "pg_empty",
      kind: "editorial",
      layout: "text_only",
      body: "",
      images: [],
    },
  ];

  const before = runBookQualityCheck(book, book.editorialPages);
  const categories = new Set(before.issues.map((i) => i.category));
  assert.equal(categories.has("prompt_leak"), true);
  assert.equal(categories.has("empty_page"), true);
  assert.equal(categories.has("direction_mismatch"), true);

  const fixed = autoFixBookQualityIssues(book, book.editorialPages);
  assert.ok(fixed.fixedCount >= 4);
  assert.equal(fixed.design.direction, "rtl");
  assert.equal(fixed.design.fontFamily, "Amiri");

  const after = runBookQualityCheck({ ...book, design: fixed.design }, fixed.pages);
  assert.equal(after.issues.some((i) => i.category === "empty_page"), false);
  assert.equal(after.issues.some((i) => i.category === "prompt_leak"), false);
  assert.equal(after.issues.some((i) => i.category === "direction_mismatch"), false);
  assert.ok(after.score > before.score);
});

test("PDF binary packager encodes Arabic UTF-16BE title and produces valid PDF 1.4 structure", async () => {
  const encodedTitle = encodePdfUnicodeString("أساطير جبال النينجا");
  assert.ok(encodedTitle.startsWith("<FEFF"));
  assert.ok(encodedTitle.endsWith(">"));
  assert.equal(encodedTitle.includes("?"), false);

  const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9]);
  const blob = buildMultiPagePdfBinary(
    [
      { jpegBytes: fakeJpeg, pixelW: 595, pixelH: 842, widthPt: 595, heightPt: 842 },
      { jpegBytes: fakeJpeg, pixelW: 595, pixelH: 842, widthPt: 595, heightPt: 842 },
    ],
    "أساطير جبال النينجا: عهد الظلال",
    "Youssef",
  );
  const text = await blob.text();
  assert.ok(text.startsWith("%PDF-1.4"));
  assert.ok(text.includes("/Count 2"));
  assert.ok(text.includes(encodedTitle.slice(0, 12)));
  assert.ok(text.trimEnd().endsWith("%%EOF"));
});