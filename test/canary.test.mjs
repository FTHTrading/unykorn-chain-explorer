// T8 item 9: the canary turns red when a stream stops advancing, the validator identities drift, or the Base
// checkpoint goes stale. Pure rules here; the Worker gathers the inputs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluateCanary, LAG_MS, CHECKPOINT_MAX_MS } from "../src/canary.js";

const NOW = Date.parse("2026-10-25T20:00:00Z");
const ago = (min) => new Date(NOW - min * 60000).toISOString();
const green = () => ({
  now: NOW,
  record_job: { ok: true, reason: "producing blocks and recording", failed: [] },
  uny: { ok: true, finalized: 219700, lag: 1 },
  streams: {
    rail: { records: 1141, last_at: ago(10) }, "uny:rail": { records: 1141, last_at: ago(5) },
    desk: { records: 54, last_at: ago(240) }, "uny:desk": { records: 54, last_at: ago(235) },
    agents: { records: 22, last_at: "2026-10-10T10:27:08.359Z" }, "uny:agents": { records: 22, last_at: "2026-10-10T13:36:19.733Z" },
  },
  rail: { checked: 50, unanchored: [] },
  agents: { live_cards: 22, missing: [] },
  validators: { headline: 8, rows: 8, unverified: 0, ok: true },
  checkpoint: { at: ago(14 * 60), base_read: true, calldata_ok: true },
});

const by = (r) => Object.fromEntries(r.checks.map((c) => [c.key, c]));

test("all inputs healthy: green, and the agents check says there are simply no new agent records", () => {
  const r = evaluateCanary(green());
  assert.equal(r.status, "green", JSON.stringify(r.checks.filter((c) => c.state !== "green")));
  assert.equal(r.ok, true);
  assert.match(by(r).agents.detail, /no new agent records since 2026-10-10/);
  assert.match(by(r).agents.detail, /22 live agent cards/);
  for (const k of ["record_job", "uny_chain", "rail", "desk", "agents", "validators", "checkpoint"]) assert.ok(by(r)[k], k);
});

test("rail: a receipt not anchored after the lag window is red; a fresh one is only waiting", () => {
  const fresh = green(); fresh.rail.unanchored = [{ id: "g402-a", at: ago(5) }];
  assert.equal(evaluateCanary(fresh).status, "green");
  assert.match(by(evaluateCanary(fresh)).rail.detail, /1 waiting for the next 15-minute run/);
  const stale = green(); stale.rail.unanchored = [{ id: "g402-a", at: ago(LAG_MS / 60000 + 1) }];
  const r = evaluateCanary(stale);
  assert.equal(r.status, "red"); assert.equal(by(r).rail.state, "red");
  const unread = green(); unread.rail = null;
  assert.equal(by(evaluateCanary(unread)).rail.state, "grey");
});

test("streams: the two chains disagreeing on a record count is red once the newer batch is past the lag window", () => {
  const s = green(); s.streams["uny:desk"] = { records: 53, last_at: ago(235) };
  assert.equal(by(evaluateCanary(s)).desk.state, "red");
  const t = green(); t.streams.desk = { records: 55, last_at: ago(3) };
  assert.equal(by(evaluateCanary(t)).desk.state, "green", "the other chain's run is still inside the window");
  const f = green(); f.record_job = { ok: false, reason: "recording failed: desk", failed: ["desk"] };
  const r = evaluateCanary(f);
  assert.equal(by(r).desk.state, "red"); assert.equal(by(r).record_job.state, "red");
});

test("agents: red only when a new or changed agent card is not anchored after the lag window", () => {
  const quiet = green(); // no batch for 15 days, nothing new: not red
  assert.equal(by(evaluateCanary(quiet)).agents.state, "green");
  const pending = green(); pending.agents.missing = [{ ref: "sales-11@abcd", first_seen: ago(4) }];
  assert.equal(by(evaluateCanary(pending)).agents.state, "green");
  const stuck = green(); stuck.agents.missing = [{ ref: "sales-11@abcd", first_seen: ago(40) }];
  assert.equal(by(evaluateCanary(stuck)).agents.state, "red");
  assert.match(by(evaluateCanary(stuck)).agents.detail, /sales-11@abcd/);
  const unread = green(); unread.agents = null;
  assert.equal(by(evaluateCanary(unread)).agents.state, "grey");
});

test("validators: count mismatch or any unverified pairing is red", () => {
  const a = green(); a.validators = { headline: 8, rows: 7, unverified: 0, ok: false };
  assert.equal(by(evaluateCanary(a)).validators.state, "red");
  const b = green(); b.validators = { headline: 8, rows: 8, unverified: 1, ok: false };
  assert.equal(by(evaluateCanary(b)).validators.state, "red");
  assert.match(by(evaluateCanary(b)).validators.detail, /1 unverified/);
  const c = green(); c.validators = { headline: null, rows: 0, unverified: 0, ok: false };
  assert.equal(by(evaluateCanary(c)).validators.state, "red");
});

test("Base checkpoint older than 26 hours, or calldata that does not match its digest, is red", () => {
  const old = green(); old.checkpoint.at = new Date(NOW - CHECKPOINT_MAX_MS - 60000).toISOString();
  assert.equal(by(evaluateCanary(old)).checkpoint.state, "red");
  assert.equal(CHECKPOINT_MAX_MS, 26 * 3600 * 1000);
  const bad = green(); bad.checkpoint.calldata_ok = false;
  assert.equal(by(evaluateCanary(bad)).checkpoint.state, "red");
  const unread = green(); unread.checkpoint.base_read = false; unread.checkpoint.calldata_ok = null;
  // Changed in the T8 review (I-1): an unread Base link is grey, never green, and keeps the canary from reading ok.
  assert.equal(by(evaluateCanary(unread)).checkpoint.state, "grey", "fresh checkpoint, Base not read: not confirmed, so not green");
  assert.equal(evaluateCanary(unread).ok, false);
  const none = green(); none.checkpoint = null;
  assert.equal(by(evaluateCanary(none)).checkpoint.state, "red");
});

test("UnyKorn Chain not finalizing is red", () => {
  const s = green(); s.uny = { ok: false };
  assert.equal(by(evaluateCanary(s)).uny_chain.state, "red");
  const lag = green(); lag.uny = { ok: true, finalized: 1, lag: 40 };
  assert.equal(by(evaluateCanary(lag)).uny_chain.state, "red");
});
