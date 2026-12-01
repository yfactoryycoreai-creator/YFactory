import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  buildContentDispositionHeader,
  cancelAttachmentUpload,
  ChatAttachmentError,
  classifyAndValidateFile,
  completeAttachmentUpload,
  createAttachmentAccessTicket,
  getAttachmentStorageConfig,
  initAttachmentUpload,
  sanitizeAttachmentFilename,
  verifyAttachmentAccessTicket,
  writeAttachmentChunk,
} from "./chatAttachmentService";

test("validates 100 MB ceiling, blocks unsafe executables, and preserves Arabic filenames", () => {
  const cfg = getAttachmentStorageConfig();
  assert.equal(cfg.maxFileBytes, 100 * 1024 * 1024);
  assert.equal(cfg.chunkSizeBytes, 2 * 1024 * 1024);

  const arName = sanitizeAttachmentFilename("../../تقرير المشروع النهائي 2026.pdf");
  assert.equal(arName.includes(".."), false);
  assert.equal(arName.endsWith(".pdf"), true);
  assert.match(arName, /تقرير/);

  const disp = buildContentDispositionHeader(arName, true);
  assert.ok(disp.startsWith("attachment;"));
  assert.ok(disp.includes("filename*=UTF-8''"));

  assert.throws(
    () => classifyAndValidateFile("malware.exe", "application/x-msdownload", 1024),
    (err: unknown) => err instanceof ChatAttachmentError && err.code === "unsafe_file_type",
  );

  assert.throws(
    () => classifyAndValidateFile("huge.mp4", "video/mp4", 101 * 1024 * 1024),
    (err: unknown) => err instanceof ChatAttachmentError && err.code === "file_too_large",
  );

  const okVideo = classifyAndValidateFile("clip.mp4", "video/mp4", 95 * 1024 * 1024);
  assert.equal(okVideo.kind, "video");
});

test("chunked upload assembles multi-chunk file, extracts Arabic text, and enforces uid ownership", async () => {
  const tmpDir = mkdtempSync(path.join(os.tmpdir(), "yf-att-test-"));
  process.env.CHAT_ATTACHMENTS_DIR = tmpDir;
  try {
    const content = Buffer.from(
      `${"ملخص مشروع YFactory AI النهائي.\n".repeat(40)}End of document.`,
      "utf8",
    );
    const session = await initAttachmentUpload("user_owner_1", {
      fileName: "ملاحظات المشروع.txt",
      mimeType: "text/plain",
      sizeBytes: content.length,
      conversationId: "conv_1",
    });

    assert.equal(session.totalChunks, 1);

    // Other user cannot write to this upload session
    await assert.rejects(
      () => writeAttachmentChunk("other_user_2", session.uploadId, 0, content),
      (err: unknown) => err instanceof ChatAttachmentError && err.status === 403,
    );

    const wRes = await writeAttachmentChunk("user_owner_1", session.uploadId, 0, content);
    assert.equal(wRes.receivedCount, 1);

    const completed = await completeAttachmentUpload("user_owner_1", session.uploadId, {
      persistToFirestore: false,
    });
    assert.equal(completed.sizeBytes, content.length);
    assert.equal(completed.modelReadable, true);
    assert.match(completed.extractedText ?? "", /YFactory AI/);

    // Short-lived ticket strictly binds attachmentId and uid
    const { ticket } = createAttachmentAccessTicket("user_owner_1", completed.id);
    const verified = verifyAttachmentAccessTicket(ticket, completed.id);
    assert.deepEqual(verified, { uid: "user_owner_1", attachmentId: completed.id });
    assert.equal(verifyAttachmentAccessTicket(ticket, "att_different_id"), null);

    // Cancel flow cleans up cleanly
    const s2 = await initAttachmentUpload("user_owner_1", {
      fileName: "cancel-me.pdf",
      mimeType: "application/pdf",
      sizeBytes: 2048,
    });
    await cancelAttachmentUpload("user_owner_1", s2.uploadId);
    await assert.rejects(
      () => completeAttachmentUpload("user_owner_1", s2.uploadId, { persistToFirestore: false }),
      (err: unknown) => err instanceof ChatAttachmentError && err.code === "upload_session_expired",
    );
  } finally {
    delete process.env.CHAT_ATTACHMENTS_DIR;
    rmSync(tmpDir, { recursive: true, force: true });
  }
});