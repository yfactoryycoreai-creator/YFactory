import { Router, type IRouter, type Request, type Response } from "express";
import { verifyFirebaseIdToken } from "../lib/firebaseAdmin";
import {
  callMcpServerTool,
  discoverMcpServer,
  McpProxyError,
} from "../lib/mcpClientProxy";
import {
  createMcpAccessToken,
  handleYFactoryMcpRpc,
  listMcpAccessTokens,
  revokeMcpAccessToken,
  verifyMcpAccessToken,
  type JsonRpcRequest,
} from "../lib/mcpServerService";

const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT = 45;

function isValidId(value: string): boolean {
  return /^[A-Za-z0-9_-]{3,128}$/.test(value);
}

export function createMcpRouter(): IRouter {
  const router: IRouter = Router();
  const rateBuckets = new Map<string, number[]>();

  const allowRequest = (key: string, now = Date.now()): boolean => {
    const recent = (rateBuckets.get(key) ?? []).filter(
      (ts) => now - ts < RATE_WINDOW_MS,
    );
    if (recent.length >= RATE_LIMIT) {
      rateBuckets.set(key, recent);
      return false;
    }
    recent.push(now);
    rateBuckets.set(key, recent);
    return true;
  };

  const requireFirebaseUid = async (
    req: Request,
    res: Response,
  ): Promise<string | null> => {
    const token = (req.get("authorization") ?? "").match(/^Bearer\s+(.+)$/i)?.[1];
    if (!token) {
      res.status(401).json({ error: "Sign in to manage MCP connectors.", code: "auth_failed" });
      return null;
    }
    try {
      const uid = await verifyFirebaseIdToken(token);
      if (uid) return uid;
    } catch {
      // Do not expose auth internals.
    }
    res.status(401).json({ error: "Sign in again to manage MCP connectors.", code: "auth_failed" });
    return null;
  };

  const resolveMcpServerUid = async (req: Request): Promise<string | null> => {
    const headerTok = (req.get("x-yfactory-mcp-token") ?? "").trim();
    const bearer =
      (req.get("authorization") ?? "").match(/^Bearer\s+(.+)$/i)?.[1]?.trim() ?? "";

    const mcpTok = headerTok || (bearer.startsWith("yfmcp_") ? bearer : "");
    if (mcpTok) {
      try {
        const verified = await verifyMcpAccessToken(mcpTok);
        if (verified) return verified.uid;
      } catch {
        return null;
      }
      return null;
    }

    if (bearer) {
      try {
        return await verifyFirebaseIdToken(bearer);
      } catch {
        return null;
      }
    }
    return null;
  };

  /* ==================== OFFICIAL YFACTORY MCP SERVER ==================== */

  router.post("/mcp", async (req, res): Promise<void> => {
    const uid = await resolveMcpServerUid(req);
    if (!uid) {
      res.status(401).json({
        jsonrpc: "2.0",
        id: null,
        error: {
          code: -32001,
          message: "Unauthorized. Provide a valid Bearer yfmcp_ access key.",
        },
      });
      return;
    }

    if (!allowRequest(`srv:${uid}`)) {
      res.status(429).json({
        jsonrpc: "2.0",
        id: null,
        error: { code: -32029, message: "MCP rate limit exceeded. Wait briefly." },
      });
      return;
    }

    const body = req.body as JsonRpcRequest | JsonRpcRequest[] | null;
    if (!body || typeof body !== "object") {
      res.status(400).json({
        jsonrpc: "2.0",
        id: null,
        error: { code: -32700, message: "Invalid JSON-RPC body." },
      });
      return;
    }

    try {
      if (Array.isArray(body)) {
        const responses = [];
        for (const item of body.slice(0, 10)) {
          const out = await handleYFactoryMcpRpc(uid, item ?? {});
          if (out) responses.push(out);
        }
        if (responses.length === 0) {
          res.status(202).end();
          return;
        }
        res.json(responses);
        return;
      }

      const out = await handleYFactoryMcpRpc(uid, body);
      if (!out) {
        res.status(202).end();
        return;
      }
      res.json(out);
    } catch {
      res.status(500).json({
        jsonrpc: "2.0",
        id: !Array.isArray(body) && body.id !== undefined ? body.id : null,
        error: { code: -32603, message: "Internal MCP server error." },
      });
    }
  });

  /* ==================== MCP SERVER TOKEN MANAGEMENT ==================== */

  router.get("/mcp/tokens", async (req, res): Promise<void> => {
    const uid = await requireFirebaseUid(req, res);
    if (!uid) return;
    try {
      const tokens = await listMcpAccessTokens(uid);
      res.json({ tokens });
    } catch {
      res.status(500).json({ error: "Could not load MCP keys.", code: "mcp_tokens_failed" });
    }
  });

  router.post("/mcp/tokens", async (req, res): Promise<void> => {
    const uid = await requireFirebaseUid(req, res);
    if (!uid) return;
    const body = (req.body ?? {}) as Record<string, unknown>;
    try {
      const created = await createMcpAccessToken(
        uid,
        typeof body.label === "string" ? body.label : undefined,
      );
      res.status(201).json(created);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : "Could not create MCP key.",
        code: "mcp_token_create_failed",
      });
    }
  });

  router.delete("/mcp/tokens/:tokenId", async (req, res): Promise<void> => {
    const uid = await requireFirebaseUid(req, res);
    if (!uid) return;
    const tokenId = String(req.params.tokenId ?? "").trim();
    if (!isValidId(tokenId)) {
      res.status(400).json({ error: "Invalid MCP key ID.", code: "invalid_id" });
      return;
    }
    try {
      const ok = await revokeMcpAccessToken(uid, tokenId);
      if (!ok) {
        res.status(404).json({ error: "MCP key not found.", code: "not_found" });
        return;
      }
      res.json({ revoked: true, id: tokenId });
    } catch {
      res.status(500).json({ error: "Could not revoke MCP key.", code: "mcp_revoke_failed" });
    }
  });

  /* ==================== STATELESS MCP CLIENT PROXY ==================== */

  router.post("/mcp/client/discover", async (req, res): Promise<void> => {
    const uid = await requireFirebaseUid(req, res);
    if (!uid) return;
    if (!allowRequest(`cli:${uid}`)) {
      res.status(429).json({ error: "Rate limit reached. Wait briefly.", code: "rate_limited" });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    try {
      const discovery = await discoverMcpServer({
        url: typeof body.url === "string" ? body.url : "",
        authToken: typeof body.authToken === "string" ? body.authToken : undefined,
        customHeaders:
          body.customHeaders && typeof body.customHeaders === "object"
            ? (body.customHeaders as Record<string, string>)
            : undefined,
      });
      res.json(discovery);
    } catch (err) {
      if (err instanceof McpProxyError) {
        res.status(err.status).json({ error: err.message, code: err.code });
        return;
      }
      res.status(502).json({ error: "Could not connect to MCP server.", code: "mcp_discover_failed" });
    }
  });

  router.post("/mcp/client/call", async (req, res): Promise<void> => {
    const uid = await requireFirebaseUid(req, res);
    if (!uid) return;
    if (!allowRequest(`cli:${uid}`)) {
      res.status(429).json({ error: "Rate limit reached. Wait briefly.", code: "rate_limited" });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    try {
      const outcome = await callMcpServerTool({
        url: typeof body.url === "string" ? body.url : "",
        authToken: typeof body.authToken === "string" ? body.authToken : undefined,
        customHeaders:
          body.customHeaders && typeof body.customHeaders === "object"
            ? (body.customHeaders as Record<string, string>)
            : undefined,
        toolName: typeof body.toolName === "string" ? body.toolName : "",
        arguments:
          body.arguments && typeof body.arguments === "object"
            ? (body.arguments as Record<string, unknown>)
            : {},
      });
      res.json(outcome);
    } catch (err) {
      if (err instanceof McpProxyError) {
        res.status(err.status).json({ error: err.message, code: err.code });
        return;
      }
      res.status(502).json({ error: "MCP tool call failed.", code: "mcp_call_failed" });
    }
  });

  return router;
}

export default createMcpRouter();