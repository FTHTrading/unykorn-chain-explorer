// Read-only JSON-RPC proxy in front of Besu on the rail host (unykorn-rail-01). Binds 127.0.0.1 only; the public reaches
// it through a Cloudflare tunnel hostname, and it answers only requests that carry the shared secret header, which only
// the explorer Worker holds. Every call is screened by the same rules as the Worker (../src/evmrpc.js): allowlisted read
// methods with checked parameters, 16 KiB body cap, batch <= 20, eth_getLogs <= 2,000 blocks with an address, eth_call to
// the record contract only. Besu's own error text is never relayed. No dependencies beyond Node's standard library.
//
// Run: node rail/besu-rpc-proxy.mjs   (systemd unit rail/unykorn-besu-rpc-proxy.service)
// Env: BESU_PROXY_PORT (default 8560), BESU_UPSTREAM (default http://127.0.0.1:8546),
//      secret file: $CREDENTIALS_DIRECTORY/gateway-secret (systemd LoadCredential) or BESU_PROXY_SECRET_FILE.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { screenEvm, normalize, sanitizeAnswer, rpcErrorBody, SECRET_HEADER, MAX_BODY_BYTES } from "../src/evmrpc.js";

const digest = (s) => crypto.createHash("sha256").update(String(s)).digest();

export function createProxy({ secret, upstream = "http://127.0.0.1:8546", timeoutMs = 10000 }) {
  if (typeof secret !== "string" || secret.length < 32) throw new Error("gateway secret missing or shorter than 32 characters");
  const want = digest(secret);
  const up = new URL(upstream);
  const send = (res, status, body) => {
    const t = JSON.stringify(body);
    res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store", "content-length": Buffer.byteLength(t) });
    res.end(t);
  };
  // Answer 413 and drop the connection once the answer is out, so an oversized body is never read to the end.
  const tooBig = (req, res) => { res.once("finish", () => req.destroy()); res.setHeader("connection", "close"); send(res, 413, rpcErrorBody(-32600, "request body over 16 KiB")); };
  const down = (res) => send(res, 502, rpcErrorBody(-32000, "the record chain did not answer"));

  return http.createServer((req, res) => {
    req.on("error", () => {});
    if (req.url !== "/") { req.resume(); return send(res, 404, rpcErrorBody(-32601, "not found")); }
    if (req.method !== "POST") { req.resume(); return send(res, 405, rpcErrorBody(-32601, "POST only")); }
    const given = req.headers[SECRET_HEADER];
    if (typeof given !== "string" || !crypto.timingSafeEqual(digest(given), want)) { req.resume(); return send(res, 401, rpcErrorBody(-32001, "unauthorized")); }
    const len = req.headers["content-length"];
    if (len !== undefined && (!/^\d+$/.test(len) || Number(len) > MAX_BODY_BYTES)) return tooBig(req, res);
    const parts = []; let size = 0; let cut = false;
    req.on("data", (d) => {
      if (cut) return;
      size += d.length;
      if (size > MAX_BODY_BYTES) { cut = true; tooBig(req, res); return; }
      parts.push(d);
    });
    req.on("end", () => {
      if (cut) return;
      let body;
      try { body = JSON.parse(Buffer.concat(parts).toString("utf8")); } catch { return send(res, 400, rpcErrorBody(-32700, "parse error")); }
      const ok = screenEvm(body);
      if (!ok.ok) return send(res, 403, rpcErrorBody(-32601, ok.error));
      const fwd = normalize(body);
      const payload = JSON.stringify(fwd);
      const u = http.request({ host: up.hostname, port: up.port, path: up.pathname || "/", method: "POST", headers: { "content-type": "application/json", "content-length": Buffer.byteLength(payload) }, timeout: timeoutMs }, (ur) => {
        const chunks = []; let n = 0; let big = false;
        ur.on("data", (d) => { n += d.length; if (n > 8 * 1024 * 1024) { big = true; ur.destroy(); } else chunks.push(d); });
        ur.on("end", () => {
          if (big || ur.statusCode !== 200 || !String(ur.headers["content-type"] || "").includes("application/json")) return down(res);
          let out;
          try { out = sanitizeAnswer(JSON.parse(Buffer.concat(chunks).toString("utf8")), fwd); } catch { out = null; }
          if (out == null) return down(res);
          send(res, 200, out);
        });
        ur.on("error", () => { if (!res.headersSent) down(res); });
      });
      u.on("timeout", () => u.destroy(new Error("timeout")));
      u.on("error", () => { if (!res.headersSent) down(res); });
      u.end(payload);
    });
  });
}

function readSecret() {
  const file = process.env.CREDENTIALS_DIRECTORY ? path.join(process.env.CREDENTIALS_DIRECTORY, "gateway-secret") : process.env.BESU_PROXY_SECRET_FILE;
  if (!file) throw new Error("no secret file: set LoadCredential=gateway-secret:... or BESU_PROXY_SECRET_FILE");
  return fs.readFileSync(file, "utf8").trim();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.BESU_PROXY_PORT || 8560);
  const server = createProxy({ secret: readSecret(), upstream: process.env.BESU_UPSTREAM || "http://127.0.0.1:8546" });
  server.headersTimeout = 10000; server.requestTimeout = 15000; server.maxHeadersCount = 50;
  server.listen(port, "127.0.0.1", () => console.log(`besu-rpc-proxy listening on 127.0.0.1:${port}`));
}
