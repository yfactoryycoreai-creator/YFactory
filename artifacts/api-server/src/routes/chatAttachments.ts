import express, { Router, type IRouter, type Request, type Response } from "express";
import { verifyFirebaseIdToken } from "../lib/firebaseAdmin";
import {
  buildContentDispositionHeader,
  cancelAttachmentUpload,
  ChatAttachmentError,
  completeAttachmentUpload,
  createAttachmentAccessTicket,
  createAttachmentReadStream,
  deleteOwnedAttachment,
  getAttachmentStorageConfig,
  initAttachmentUpload,
  resolveOwnedAttachmentFile,
  verifyAttachmentAccessTicket,
  writeAttachmentChunk,
} from "../lib/chatAttachmentService";

function isValidId(value: string): boolean {
  return /^[A-Za-z0-9_-]{4,128}$/.test(value);
}

export function createChatAttachmentsRouter(): IRouter {
  const router: IRouter = Router();

  const requireUid = async (
    req: Request,
    res: Response,
  ): Promise<string | null> => {
    const token = (req.get("authorization") ?? "").match(/^Bearer\s+(.+)$/i)?.[1];
    if (!token) {
      res.status(401).json({ error: "Sign in to manage attachments.", code: "auth_failed" });
      return null;
    }
    try {
      const uid = await verifyFirebaseIdToken(token);
      if (uid) return uid;
    } catch {
      // Do not leak auth internals
    }
    res.status(401).json({ error: "Sign in again to manage attachments.", code: "auth_failed" });
    return null;
  };

  router.get("/chat/attachments/config", async (req, res): Promise<void> => {
    const uid = await requireUid(req, res);
    if (!uid) return;
    res.json(getAttachmentStorageConfig());
  });

  router.post("/chat/attachments/init", async (req, res): Promise<void> => {
    const uid = await requireUid(req, res);
    if (!uid) return;
    const body = (req.body ?? {}) as Record<string, unknown>;
    try {
      const session = await initAttachmentUpload(uid, {
        fileName: String(body.fileName ?? ""),
        mimeType: typeof body.mimeType === "string" ? body.mimeType : undefined,
        sizeBytes: typeof body.sizeBytes === "number" ? body.sizeBytes : 0,
        conversationId:
          typeof body.conversationId === "string" ? body.conversationId : null,
      });
      res.status(201).json(session);
    } catch (err) {
      if (err instanceof ChatAttachmentError) {
        res.status(err.status).json({ error: err.message, code: err.code });
        return;
      }
      res.status(500).json({ error: "Could not initialize upload.", code: "upload_init_failed" });
    }
  });

  router.put(
    "/chat/attachments/chunk/:uploadId/:chunkIndex",
    express.raw({ type: "application/octet-stream", limit: "4mb" }),
    async (req, res): Promise<void> => {
      const uid = await requireUid(req, res);
      if (!uid) return;
      const uploadId = String(req.params.uploadId ?? "").trim();
      const chunkIndex = Number(req.params.chunkIndex);
      if (!isValidId(uploadId) || !Number.isInteger(chunkIndex) || chunkIndex < 0) {
        res.status(400).json({ error: "Invalid chunk upload parameters.", code: "invalid_chunk" });
        return;
      }
      const chunkBuf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      try {
        const result = await writeAttachmentChunk(uid, uploadId, chunkIndex, chunkBuf);
        res.json(result);
      } catch (err) {
        if (err instanceof ChatAttachmentError) {
          res.status(err.status).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: "Could not write upload chunk.", code: "chunk_write_failed" });
      }
    },
  );

  router.post("/chat/attachments/complete/:uploadId", async (req, res): Promise<void> => {
    const uid = await requireUid(req, res);
    if (!uid) return;
    const uploadId = String(req.params.uploadId ?? "").trim();
    if (!isValidId(uploadId)) {
      res.status(400).json({ error: "Invalid upload ID.", code: "invalid_upload" });
      return;
    }
    try {
      const attachment = await completeAttachmentUpload(uid, uploadId);
      res.status(201).json({ attachment });
    } catch (err) {
      if (err instanceof ChatAttachmentError) {
        res.status(err.status).json({ error: err.message, code: err.code });
        return;
      }
      res.status(500).json({ error: "Could not finalize uploaded file.", code: "upload_complete_failed" });
    }
  });

  router.delete("/chat/attachments/upload/:uploadId", async (req, res): Promise<void> => {
    const uid = await requireUid(req, res);
    if (!uid) return;
    const uploadId = String(req.params.uploadId ?? "").trim();
    if (!isValidId(uploadId)) {
      res.status(400).json({ error: "Invalid upload ID.", code: "invalid_upload" });
      return;
    }
    try {
      await cancelAttachmentUpload(uid, uploadId);
      res.sendStatus(204);
    } catch (err) {
      if (err instanceof ChatAttachmentError) {
        res.status(err.status).json({ error: err.message, code: err.code });
        return;
      }
      res.status(500).json({ error: "Could not cancel upload.", code: "upload_cancel_failed" });
    }
  });

  router.post("/chat/attachments/:attachmentId/ticket", async (req, res): Promise<void> => {
    const uid = await requireUid(req, res);
    if (!uid) return;
    const attachmentId = String(req.params.attachmentId ?? "").trim();
    if (!isValidId(attachmentId)) {
      res.status(400).json({ error: "Invalid attachment ID.", code: "invalid_id" });
      return;
    }
    try {
      const resolved = await resolveOwnedAttachmentFile(uid, attachmentId);
      if (!resolved) {
        res.status(404).json({ error: "Attachment file not found.", code: "not_found" });
        return;
      }
      const { ticket, expiresAt } = createAttachmentAccessTicket(uid, attachmentId);
      res.json({
        ticket,
        expiresAt,
        streamUrl: `/api/chat/attachments/${encodeURIComponent(attachmentId)}/content?ticket=${encodeURIComponent(ticket)}`,
        downloadUrl: `/api/chat/attachments/${encodeURIComponent(attachmentId)}/content?ticket=${encodeURIComponent(ticket)}&download=1`,
      });
    } catch {
      res.status(500).json({ error: "Could not create attachment access ticket.", code: "ticket_failed" });
    }
  });

  router.get("/chat/attachments/:attachmentId/content", async (req, res): Promise<void> => {
    const attachmentId = String(req.params.attachmentId ?? "").trim();
    if (!isValidId(attachmentId)) {
      res.status(400).json({ error: "Invalid attachment ID.", code: "invalid_id" });
      return;
    }

    let uid: string | null = null;
    const bearer = (req.get("authorization") ?? "").match(/^Bearer\s+(.+)$/i)?.[1];
    if (bearer) {
      try {
        uid = await verifyFirebaseIdToken(bearer);
      } catch {
        uid = null;
      }
    }
    if (!uid && typeof req.query.ticket === "string" && req.query.ticket.trim()) {
      const verified = verifyAttachmentAccessTicket(req.query.ticket.trim(), attachmentId);
      if (verified) uid = verified.uid;
    }
    if (!uid) {
      res.status(401).json({ error: "Unauthorized attachment access.", code: "auth_failed" });
      return;
    }

    try {
      const resolved = await resolveOwnedAttachmentFile(uid, attachmentId);
      if (!resolved) {
        res.status(404).json({ error: "Attachment is no longer available on storage.", code: "not_found" });
        return;
      }

      const asDownload = req.query.download === "1" || req.query.download === "true";
      const totalSize = resolved.sizeBytes;
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Content-Security-Policy", "sandbox");
      res.setHeader("Cache-Control", "private, max-age=300");
      res.setHeader("Accept-Ranges", "bytes");
      res.setHeader("Content-Type", resolved.record.mimeType);
      res.setHeader(
        "Content-Disposition",
        buildContentDispositionHeader(resolved.record.name, asDownload),
      );

      const rangeHeader = req.get("range");
      if (rangeHeader && /^bytes=\d*-\d*$/.test(rangeHeader.trim())) {
        const [rawStart, rawEnd] = rangeHeader.replace(/^bytes=/, "").split("-");
        const start = rawStart ? parseInt(rawStart, 10) : 0;
        const end = rawEnd
          ? Math.min(totalSize - 1, parseInt(rawEnd, 10))
          : totalSize - 1;
        if (
          !Number.isFinite(start) ||
          !Number.isFinite(end) ||
          start < 0 ||
          start >= totalSize ||
          end < start
        ) {
          res.status(416).setHeader("Content-Range", `bytes */${totalSize}`).end();
          return;
        }
        res.status(206);
        res.setHeader("Content-Range", `bytes ${start}-${end}/${totalSize}`);
        res.setHeader("Content-Length", String(end - start + 1));
        const stream = createAttachmentReadStream(resolved.absolutePath, { start, end });
        stream.on("error", () => {
          if (!res.headersSent) res.status(500).end();
        });
        stream.pipe(res);
        return;
      }

      res.setHeader("Content-Length", String(totalSize));
      const stream = createAttachmentReadStream(resolved.absolutePath);
      stream.on("error", () => {
        if (!res.headersSent) res.status(500).end();
      });
      stream.pipe(res);
    } catch {
      if (!res.headersSent) {
        res.status(500).json({ error: "Could not stream attachment.", code: "stream_failed" });
      }
    }
  });

  router.delete("/chat/attachments/:attachmentId", async (req, res): Promise<void> => {
    const uid = await requireUid(req, res);
    if (!uid) return;
    const attachmentId = String(req.params.attachmentId ?? "").trim();
    if (!isValidId(attachmentId)) {
      res.status(400).json({ error: "Invalid attachment ID.", code: "invalid_id" });
      return;
    }
    try {
      const deleted = await deleteOwnedAttachment(uid, attachmentId);
      if (!deleted) {
        res.status(404).json({ error: "Attachment not found.", code: "not_found" });
        return;
      }
      res.sendStatus(204);
    } catch {
      res.status(500).json({ error: "Could not delete attachment.", code: "delete_failed" });
    }
  });

  return router;
}

export default createChatAttachmentsRouter();