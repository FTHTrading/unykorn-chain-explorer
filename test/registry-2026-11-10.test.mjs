// Node registry, 2026-11-10: every live UNY authority is matched to the machine that holds its key, from three reads
// that agree (chain, host keystore file names, each node's own journal). Fixtures were recorded read-only that day.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { decodeKeyList, ss58Encode } from "../src/scale.js";
import { NODES, buildNodes, validatorCounts, DOCUMENTED, REGIONS, HOSTS, UNMATCHED } from "../src/nodes.js";

const fx = (name) => JSON.parse(readFileSync(new URL("./fixtures/" + name, import.meta.url), "utf8"));
const UNY = fx("uny-2026-11-10.json");
const EVM = fx("evm-2026-11-10.json");
const SERVED = fx("api-network-served-2026-11-10.json");

const aura = decodeKeyList(UNY.aura_hex), session = decodeKeyList(UNY.session_hex);
const liveUny = (produced = {}) => ({ ok: true, aura, session, produced, window: 12 });
const proposers = () => { const c = {}; for (const b of EVM.blocks) c[b.miner] = (c[b.miner] || 0) + 1; return c; };
const liveEvm = () => ({ ok: true, head: parseInt(EVM.head, 16), set: EVM.validators, proposers: proposers(), window: EVM.blocks.length });

test("the served feed of 2026-11-10 is the defect: three live authorities had no node", () => {
  const stray = SERVED.nodes.filter((n) => n.provider === "unknown");
  assert.equal(stray.length, 3);
  assert.equal(SERVED.validators.uny.documented, 5);
  assert.equal(SERVED.validators.evm.source, "unavailable");
});

test("all eight live UNY authorities map to a named node; nothing is unknown or unmatched", () => {
  assert.equal(aura.length, 8); assert.equal(session.length, 8);
  const rows = buildNodes({ evm: liveEvm(), uny: liveUny({ 0: 2, 1: 2, 2: 2, 3: 1, 4: 1, 5: 2, 6: 1, 7: 1 }) });
  assert.equal(rows.length, 8, "eight nodes, no extra rows");
  for (const r of rows) {
    assert.notEqual(r.provider, "unknown", r.name);
    assert.notEqual(r.region, "unknown", r.name);
    assert.notEqual(r.region_key, UNMATCHED.region_key, r.name);
    assert.equal(r.uny_role, "validator", r.name);
    assert.equal(r.uny_source, "live", r.name);
    assert.equal(r.status, "proposing", r.name);
    assert.doesNotMatch(JSON.stringify(r), /unregistered|unknown/i, r.name + ": with both sets read live nothing is unknown");
  }
  const at = Object.fromEntries(rows.map((r) => [r.uny_index, r.name]));
  assert.deepEqual(at, { 0: "oracle-n1", 1: "oracle-n2", 2: "oracle-n3", 3: "oracle-n4", 4: "aws-use1", 5: "aws-euw1", 6: "aws-use1b", 7: "aws-euw1b" });
});

test("registry keys agree three ways: Session::NextKeys on chain, the host keystore file names, the live Aura set", () => {
  for (const s of UNY.session) {
    const node = NODES.find((n) => n.uny_account === s.account);
    assert.ok(node, "session account " + s.account + " is in the registry");
    assert.equal("0x" + node.uny_aura, s.next_aura, node.name + " Aura key = Session::NextKeys");
    assert.equal("0x" + node.uny_grandpa, s.next_grandpa, node.name + " GRANDPA key = Session::NextKeys");
    assert.equal(aura[s.index], s.next_aura, node.name + " Aura key is the live authority at its session index");
    const host = UNY.hosts.find((h) => h.node === node.name);
    assert.ok(host, node.name + " has a host read");
    assert.equal(host.aura, node.uny_aura, node.name + " keystore holds the Aura key");
    assert.equal(host.grandpa, node.uny_grandpa, node.name + " keystore holds the GRANDPA key");
    // Each node's own journal: the blocks it sealed fall in its slot (block 441771 was slot index 0, eight authorities).
    for (const b of host.sealed) assert.equal(((b - 441771) % 8 + 8) % 8, s.index, node.name + " sealed block " + b);
  }
  assert.equal(new Set(NODES.map((n) => n.uny_account)).size, 8);
  for (let i = 0; i < 4; i++) assert.equal(ss58Encode(aura[i]), NODES[i].uny_account, "Oracle accounts are their Aura keys");
});

test("matching is by account only: a changed session order still lands on the right nodes", () => {
  const order = [7, 6, 5, 4, 3, 2, 1, 0];
  const rows = buildNodes({ evm: { ok: false }, uny: { ok: true, aura: order.map((i) => aura[i]), session: order.map((i) => session[i]), produced: {}, window: 12 } });
  const by = Object.fromEntries(rows.map((r) => [r.name, r]));
  assert.equal(by["aws-euw1b"].uny_index, 0);
  assert.equal(by["oracle-n1"].uny_index, 7);
  assert.equal(rows.length, 8);
});

test("a rotated signing key is said out loud, not silently trusted", () => {
  const rotated = aura.slice(); rotated[5] = "0x" + "11".repeat(32);
  const rows = buildNodes({ evm: { ok: false }, uny: { ok: true, aura: rotated, session, produced: {}, window: 12 } });
  const by = Object.fromEntries(rows.map((r) => [r.name, r]));
  assert.equal(by["aws-euw1"].uny_key_current, false);
  assert.match(by["aws-euw1"].uny_pairing, /key changed since 2026-11-10/);
  assert.equal(by["aws-use1"].uny_key_current, true);
  assert.match(by["aws-use1"].uny_pairing, /^verified 2026-11-10/);
});

test("an authority the registry does not know is labelled 'not yet matched', never 'unknown'", () => {
  const extraKey = "0x" + "ab".repeat(32);
  const rows = buildNodes({ evm: { ok: true, set: EVM.validators.concat(["0x00000000000000000000000000000000000000aa"]), proposers: {}, window: 24 }, uny: { ok: true, aura: aura.concat([extraKey]), session: session.concat([extraKey]), produced: { 8: 1 }, window: 12 } });
  assert.equal(rows.length, 10);
  const stray = rows.filter((r) => r.region_key === UNMATCHED.region_key);
  assert.equal(stray.length, 2);
  for (const r of stray) {
    assert.equal(r.provider, UNMATCHED.provider);
    assert.match(r.label, /not yet matched/i);
    assert.doesNotMatch(JSON.stringify(r), /"unknown"|unregistered/i);
  }
  assert.equal(stray.find((r) => r.uny_role === "validator").status, "proposing");
});

test("EVM set read live: six validators, each with its blocks in the window; Oracle 3 and 4 are followers", () => {
  const rows = buildNodes({ evm: liveEvm(), uny: liveUny() });
  const by = Object.fromEntries(rows.map((r) => [r.name, r]));
  const vals = rows.filter((r) => r.evm_role === "validator");
  assert.equal(vals.length, 6);
  for (const v of vals) { assert.equal(v.evm_source, "live"); assert.equal(v.evm_blocks, 4, v.name); assert.equal(v.evm_status, "proposing"); }
  assert.equal(vals.reduce((a, v) => a + v.evm_blocks, 0), EVM.blocks.length, "block counts sum to the window");
  assert.equal(by["oracle-n3"].evm_role, "follower"); assert.equal(by["oracle-n4"].evm_role, "follower");
  assert.equal(by["oracle-n3"].evm_status, "not in set", "read live and not a validator is said as that, not as unknown");
  const c = validatorCounts({ evm: liveEvm(), uny: liveUny() });
  assert.deepEqual([c.evm.validators, c.evm.source, c.uny.validators, c.uny.source], [6, "live", 8, "live"]);
});

test("when a set cannot be read the feed says so and gives the documented figure with its date", () => {
  const c = validatorCounts({ evm: { ok: false, reason: "x" }, uny: { ok: false } });
  assert.deepEqual(c.evm, { validators: null, source: "unavailable", documented: 6, documented_as_of: "2026-11-10" });
  assert.deepEqual(c.uny, { validators: null, source: "unavailable", documented: 8, documented_as_of: "2026-11-10" });
  assert.equal(DOCUMENTED.as_of, "2026-11-10");
  const rows = buildNodes({ evm: { ok: false }, uny: { ok: false } });
  assert.equal(rows.length, 8);
  assert.ok(rows.every((r) => r.evm_source === "documented" && r.uny_source === "documented"));
  assert.equal(rows.filter((r) => r.uny_role === "validator").length, 8);
  assert.equal(rows.filter((r) => r.evm_role === "validator").length, 6);
});

test("places are counted plainly: 3 cloud regions, 2 providers, 5 machines, 2 metro areas", () => {
  const c = validatorCounts({ evm: liveEvm(), uny: liveUny() });
  assert.equal(c.regions, 3); assert.equal(REGIONS.length, 3);
  assert.equal(c.providers, 2);
  assert.equal(c.machines, 5); assert.equal(HOSTS.length, 5);
  assert.equal(c.areas, 2);
  assert.equal(c.operator, "UnyKorn LLC");
  assert.equal(NODES.filter((n) => n.host_key === "oracle-rail-01").length, 4, "the four Oracle nodes are processes on one machine");
  for (const n of NODES) assert.ok(HOSTS.some((h) => h.key === n.host_key), n.name);
  const rows = buildNodes({ evm: liveEvm(), uny: liveUny() });
  assert.match(rows[0].host, /one Oracle Cloud machine/i);
});

// Review 2026-11-10 (I-1, M-1): the session list is the only thing that ties an authority to an account. Without a clean
// one (missing, another length, a repeated account) no node may be published as "live", "not in set" or "not yet matched".
test("no usable session list: node rows fall back to the documented pairing, nothing is guessed from Aura keys", () => {
  const dup = session.slice(); dup[7] = dup[6];
  for (const [what, bad] of [["missing", []], ["null", null], ["one short", session.slice(0, 7)], ["one long", session.concat([session[0]])], ["repeated account", dup]]) {
    const rows = buildNodes({ evm: { ok: false }, uny: { ok: true, aura, session: bad, produced: { 0: 1 }, window: 12 } });
    assert.equal(rows.length, 8, what + ": eight named rows, no extras");
    assert.ok(rows.every((r) => r.uny_source === "documented" && r.uny_role === "validator" && r.uny_status === "unknown" && r.uny_index === null), what);
    assert.ok(!rows.some((r) => r.region_key === UNMATCHED.region_key || r.uny_status === "not in set"), what);
    // The number of authorities is still a live read (the Aura set itself answered).
    assert.equal(validatorCounts({ evm: { ok: false }, uny: { ok: true, aura, session: bad } }).uny.validators, 8, what);
  }
});

test("live validator count always equals the rows marked validator", () => {
  const rows = buildNodes({ evm: liveEvm(), uny: liveUny() });
  const c = validatorCounts({ evm: liveEvm(), uny: liveUny() });
  assert.equal(rows.filter((r) => r.uny_role === "validator" && r.uny_source === "live").length, c.uny.validators);
  assert.equal(rows.filter((r) => r.evm_role === "validator" && r.evm_source === "live").length, c.evm.validators);
});
