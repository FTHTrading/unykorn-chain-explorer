import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { decodeKeyList, compactLength, twox128, storageKey, blake2b, ss58Encode, ss58Decode } from "../src/scale.js";
import { NODES, nodeByEvmAddress, buildNodes, DOCUMENTED, PROVIDERS, UNY_USE1_ACCOUNT } from "../src/nodes.js";
import { shapeBlock } from "../src/network.js";

const ROOT = new URL("../", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const PUBLIC = join(ROOT, "public");

// Live fixtures, read from rpc.unykorn.org/uny-beta on 2026-10-11 (spec 101, best block 0x4a09).
const AURA_HEX = "0x14081ed8e5c844cb4e17df058a887027e605dacb4c86c8f21f8aadd94cea72697e9a53e91f2c35599d2e486930bd592b3d760e5bed1a405e5c1cb2a41040ec7d0f4a522c72429cd5b79d776fe27e76893bf7c1d2d4991a764887b9d59b86f1c86cbc7db8a8569dd3b2bf292ac572b9a08050df9e0c95b50ff5944e29b77e629965b05ba39e8c04c9f9c4d80090ce072a25f13ed323986ca244479582580f2efc70";
const SESSION_HEX = "0x14081ed8e5c844cb4e17df058a887027e605dacb4c86c8f21f8aadd94cea72697e9a53e91f2c35599d2e486930bd592b3d760e5bed1a405e5c1cb2a41040ec7d0f4a522c72429cd5b79d776fe27e76893bf7c1d2d4991a764887b9d59b86f1c86cbc7db8a8569dd3b2bf292ac572b9a08050df9e0c95b50ff5944e29b77e629965d4626de6140a61829c4b81266f918e6b16673e51829f47cebc36cb30ec814436";

test("SCALE compact length prefix", () => {
  assert.deepEqual(compactLength(new Uint8Array([0x14])), { value: 5, bytes: 1 });
  assert.deepEqual(compactLength(new Uint8Array([0x10])), { value: 4, bytes: 1 });
  assert.deepEqual(compactLength(new Uint8Array([0x01, 0x01])), { value: 64, bytes: 2 });
});

test("Aura authorities decode from the live SCALE vector: 5 sr25519 keys", () => {
  const keys = decodeKeyList(AURA_HEX);
  assert.equal(keys.length, 5);
  assert.equal(keys[0], "0x081ed8e5c844cb4e17df058a887027e605dacb4c86c8f21f8aadd94cea72697e");
  assert.equal(keys[4], "0xb05ba39e8c04c9f9c4d80090ce072a25f13ed323986ca244479582580f2efc70");
  assert.throws(() => decodeKeyList("0x1400"), /length mismatch/);
  assert.deepEqual(decodeKeyList("0x00"), []);
});

test("Session validators decode: 4 Oracle accounts equal their Aura keys, the 5th is the AWS Virginia account", () => {
  const aura = decodeKeyList(AURA_HEX), session = decodeKeyList(SESSION_HEX);
  assert.equal(session.length, 5);
  for (let i = 0; i < 4; i++) assert.equal(session[i], aura[i]);
  assert.notEqual(session[4], aura[4]);
  assert.equal(ss58Encode(session[4]), UNY_USE1_ACCOUNT);
});

test("twox128 and storage keys match Substrate", () => {
  assert.equal(twox128("System"), "26aa394eea5630e07c48ae0c9558cef7");
  assert.equal(storageKey("Session", "Validators"), "0xcec5070d609dd3497f72bde07fc96ba088dcde934c658227ee1dfafcd6e16903");
});

test("blake2b-512 of the empty string (RFC 7693 vector)", () => {
  const hex = [...blake2b(new Uint8Array(0), 64)].map((x) => x.toString(16).padStart(2, "0")).join("");
  assert.equal(hex, "786a02f742015903c6c6fd852552d272912f4740e15847618a86e217f71f5419d25e1031afee585313896444934eb04b903a685b1448b755d56f701afe9be2ce");
});

test("SS58 round trip for the AWS Virginia validator account", () => {
  const d = ss58Decode(UNY_USE1_ACCOUNT);
  assert.equal(d.prefix, 42);
  assert.equal(d.pubkey, "0xd4626de6140a61829c4b81266f918e6b16673e51829f47cebc36cb30ec814436");
  assert.equal(ss58Encode(d.pubkey, 42), UNY_USE1_ACCOUNT);
});

test("every EVM address in the runbooks maps to exactly one node", () => {
  const map = {
    "0x5a3e219cb2d6e2f88d5871bbca54f4eeb7ab3303": "oracle-n1", "0x6472d1b8eba3ec6534329e573b77e6bc650a1a8b": "oracle-n2",
    "0xffa62f5ea25781e834d332da3c270296feae118b": "oracle-n3", "0xffd201305ef30baf9b20fde0b9548b15f49e4f79": "oracle-n4",
    "0x664e7dc076c0ec4de2f1b2dcae873793350dd27a": "aws-use1", "0x3affd9da79699b5677e659782c5559d25b683b97": "aws-use1b",
    "0x74b56b7b406a8839051285e86bcdb62cc482a35c": "aws-euw1", "0x88e8c6eadb12323d50637bec3af679a31e03299e": "aws-euw1b",
  };
  for (const [addr, name] of Object.entries(map)) assert.equal(nodeByEvmAddress(addr).name, name, addr);
  assert.equal(nodeByEvmAddress("0x5A3E219CB2D6E2F88D5871BBCA54F4EEB7AB3303").name, "oracle-n1", "case-insensitive");
  assert.equal(nodeByEvmAddress("0x0000000000000000000000000000000000000001"), null);
  assert.equal(NODES.length, 8);
  assert.equal(new Set(NODES.map((n) => n.evm_address)).size, 8);
  assert.deepEqual([...new Set(NODES.map((n) => n.provider))].sort(), [...PROVIDERS].sort());
  assert.equal(DOCUMENTED.evm_validators, 6);
  assert.equal(DOCUMENTED.uny_validators, 8);
  assert.equal(NODES.filter((n) => n.evm_role === "validator").length, 6);
});

test("live EVM set and proposers drive roles and status; nothing is green without a proposed block", () => {
  const evmSet = ["0x5a3e219cb2d6e2f88d5871bbca54f4eeb7ab3303", "0x6472d1b8eba3ec6534329e573b77e6bc650a1a8b", "0x664e7dc076c0ec4de2f1b2dcae873793350dd27a", "0x3affd9da79699b5677e659782c5559d25b683b97", "0x74b56b7b406a8839051285e86bcdb62cc482a35c", "0x88e8c6eadb12323d50637bec3af679a31e03299e"];
  const proposers = { "0x5a3e219cb2d6e2f88d5871bbca54f4eeb7ab3303": 4, "0x88e8c6eadb12323d50637bec3af679a31e03299e": 4 };
  const nodes = buildNodes({ evm: { ok: true, set: evmSet, proposers, window: 24 }, uny: { ok: true, aura: decodeKeyList(AURA_HEX), session: decodeKeyList(SESSION_HEX), produced: { 0: 3, 4: 2 }, window: 12 } });
  const by = Object.fromEntries(nodes.map((n) => [n.name, n]));
  assert.equal(by["oracle-n1"].evm_role, "validator"); assert.equal(by["oracle-n1"].evm_status, "proposing"); assert.equal(by["oracle-n1"].evm_blocks, 4);
  assert.equal(by["oracle-n2"].evm_role, "validator"); assert.equal(by["oracle-n2"].evm_status, "in set, no block in window");
  assert.equal(by["oracle-n3"].evm_role, "follower"); assert.equal(by["oracle-n3"].evm_status, "unknown");
  assert.equal(by["aws-euw1b"].evm_status, "proposing");
  // UNY: Aura index i <-> Session validator i; Oracle accounts are their own Aura keys, the AWS account is separate.
  assert.equal(by["oracle-n1"].uny_role, "validator"); assert.equal(by["oracle-n1"].uny_account, ss58Encode(decodeKeyList(AURA_HEX)[0])); assert.equal(by["oracle-n1"].uny_status, "proposing");
  assert.equal(by["oracle-n2"].uny_status, "in set, no block in window");
  assert.equal(by["aws-use1"].uny_role, "validator"); assert.equal(by["aws-use1"].uny_account, UNY_USE1_ACCOUNT); assert.equal(by["aws-use1"].uny_status, "proposing"); assert.equal(by["aws-use1"].uny_blocks, 2);
  assert.equal(by["aws-use1b"].uny_role, "follower"); assert.equal(by["aws-use1b"].uny_status, "unknown");
  assert.equal(by["oracle-n1"].status, "proposing");
  assert.equal(by["aws-use1b"].status, "in set, no block in window", "EVM validator without a block, UNY follower: not green, not unknown");
  assert.equal(by["oracle-n2"].status, "in set, no block in window");
  for (const n of nodes) { assert.ok(["validator", "follower", "none"].includes(n.evm_role)); assert.ok(["validator", "follower", "none"].includes(n.uny_role)); assert.ok(n.region && n.provider); }
});

test("when the EVM RPC is unreachable every EVM status is unknown and roles fall back to the documented set", () => {
  const nodes = buildNodes({ evm: { ok: false }, uny: { ok: false } });
  assert.ok(nodes.every((n) => n.evm_status === "unknown" && n.uny_status === "unknown" && n.status === "unknown"));
  assert.equal(nodes.filter((n) => n.evm_role === "validator").length, 6);
  assert.equal(nodes.filter((n) => n.uny_role === "validator").length, 8);
  assert.ok(nodes.every((n) => n.evm_source === "documented" && n.uny_source === "documented"));
});

test("a validator that joins the live set but is not in the registry still shows up, as an unnamed node", () => {
  const extra = "0x00000000000000000000000000000000000000aa";
  const nodes = buildNodes({ evm: { ok: true, set: [extra], proposers: { [extra]: 1 }, window: 24 }, uny: { ok: false } });
  const u = nodes.find((n) => n.evm_address === extra);
  assert.ok(u); assert.equal(u.name, "unregistered-" + extra.slice(2, 10)); assert.equal(u.evm_role, "validator"); assert.equal(u.provider, "unknown");
  // Registry validators that fell out of the live set are followers, not validators.
  assert.equal(nodes.find((n) => n.name === "oracle-n1").evm_role, "follower");
});

test("block producer index uses the live authority count, not a constant", () => {
  const LOG = "0x066175726120" + "4433221100000000"; // slot 0x11223344
  assert.equal(shapeBlock({ number: 1, hash: "0x", header: { digest: { logs: [LOG] } }, extrinsics: [], finalized: 1, authorities: 5 }).validator, (0x11223344 % 5) + 1);
  assert.equal(shapeBlock({ number: 1, hash: "0x", header: { digest: { logs: [LOG] } }, extrinsics: [], finalized: 1, authorities: 7 }).validator, (0x11223344 % 7) + 1);
  assert.equal(shapeBlock({ number: 1, hash: "0x", header: { digest: { logs: [LOG] } }, extrinsics: [], finalized: 1, authorities: 0 }).validator, null);
});

// Claims gate: the old fixed validator count must not survive anywhere that is served or shipped.
test("no page, script or source still says 4 or four validators", () => {
  const files = [...readdirSync(PUBLIC).filter((f) => /\.(html|js)$/.test(f)).map((f) => join(PUBLIC, f)), ...readdirSync(join(ROOT, "src")).map((f) => join(ROOT, "src", f)), join(ROOT, "scripts-smoke.mjs")];
  const hits = [];
  for (const f of files) {
    const text = readFileSync(f, "utf8");
    for (const re of [/\b4 validators\b/i, /\bfour validators\b/i, /All four validators/i, /on 4 validators/i, /VALIDATORS = 4/]) { const m = text.match(re); if (m) hits.push(`${f.replace(ROOT, "")}: "${m[0]}"`); }
  }
  assert.deepEqual(hits, []);
});

test("the network page carries both chains, a Nodes table and the three regions", () => {
  const html = readFileSync(join(PUBLIC, "network.html"), "utf8");
  assert.match(html, /id="nodeRows"/);
  assert.match(html, /id="sVal"/); assert.match(html, /id="sEvmVal"/);
  for (const r of ["Oracle", "AWS Virginia", "AWS Ireland"]) assert.ok(html.includes(r), r);
  assert.match(html, /all operated by UnyKorn today/i);
});

// Live fixture, read from rpc.unykorn.org/uny-beta on 2026-10-19 21:00Z (spec 101, 8 authorities). Hosts were
// verified three ways that day (keystore file names, block authorship in each node's journal, Session::NextKeys):
// index 0-3 = Oracle n1-n4, 4 = aws-use1, 5 = aws-euw1, 6 = aws-use1b, 7 = aws-euw1b.
const AURA8 = ["081ed8e5c844cb4e17df058a887027e605dacb4c86c8f21f8aadd94cea72697e", "9a53e91f2c35599d2e486930bd592b3d760e5bed1a405e5c1cb2a41040ec7d0f", "4a522c72429cd5b79d776fe27e76893bf7c1d2d4991a764887b9d59b86f1c86c", "bc7db8a8569dd3b2bf292ac572b9a08050df9e0c95b50ff5944e29b77e629965", "b05ba39e8c04c9f9c4d80090ce072a25f13ed323986ca244479582580f2efc70", "8ebe448f02f78e989c2db7c02455bf8fcb3c7250c5cae5f8a617ba3b61ae477a", "4a76ba2b5ea77ca2b9cf89be08acb9830064dc5c682a527ba7fd167c19032568", "ae93b5674c3d6744f80a85bf3e928bb276c8db272fe515ba83352883f7a3ba3a"];
const SESSION8 = ["081ed8e5c844cb4e17df058a887027e605dacb4c86c8f21f8aadd94cea72697e", "9a53e91f2c35599d2e486930bd592b3d760e5bed1a405e5c1cb2a41040ec7d0f", "4a522c72429cd5b79d776fe27e76893bf7c1d2d4991a764887b9d59b86f1c86c", "bc7db8a8569dd3b2bf292ac572b9a08050df9e0c95b50ff5944e29b77e629965", "d4626de6140a61829c4b81266f918e6b16673e51829f47cebc36cb30ec814436", "0e131e48e901654c5af8eecf753fa8ae3fe132d031a8e467c136e2a83b6ed32a", "929b2c50efeda6a04b7792bd6d57326938eabbecbba632b2d132f7fa8f94251a", "f67ebdb422522bd7aae56f7f58b4694511ca9f0da022e9b97c8f6e1b2c983f72"];
const AURA8_HEX = "0x20" + AURA8.join(""), SESSION8_HEX = "0x20" + SESSION8.join("");

test("the live 8-authority set (2026-10-19) maps every Aura index to a named node; nothing is unregistered", () => {
  const aura = decodeKeyList(AURA8_HEX), session = decodeKeyList(SESSION8_HEX);
  assert.equal(aura.length, 8); assert.equal(session.length, 8);
  const nodes = buildNodes({ evm: { ok: false }, uny: { ok: true, aura, session, produced: { 5: 1, 6: 1, 7: 2 }, window: 12 } });
  const by = Object.fromEntries(nodes.map((n) => [n.name, n]));
  assert.deepEqual(nodes.filter((n) => n.label === "Unregistered UNY authority"), [], "no unlabelled authority");
  assert.equal(nodes.length, 8, "exactly the eight registered nodes");
  const expect = { "oracle-n1": 0, "oracle-n2": 1, "oracle-n3": 2, "oracle-n4": 3, "aws-use1": 4, "aws-euw1": 5, "aws-use1b": 6, "aws-euw1b": 7 };
  for (const [name, idx] of Object.entries(expect)) {
    assert.equal(by[name].uny_role, "validator", name);
    assert.equal(by[name].uny_index, idx, name + " index");
    assert.equal(by[name].uny_account, ss58Encode(session[idx]), name + " account");
  }
  assert.equal(by["aws-euw1"].uny_account, "5CPACxA1t6RqzEMSFAyB78shEzNjjdgJBsMZ52XNdU8Tjy2V");
  assert.equal(by["aws-use1b"].uny_account, "5FNvwj7T9mkdxsbSbi8eSBi6M6XHbeW8wBbedYaJZAdomkpy");
  assert.equal(by["aws-euw1b"].uny_account, "5HduHasbdwpTNPbUcQDUQpNTsCa1LBToNvzRQnB4zywXqybu");
  assert.equal(by["aws-euw1b"].uny_status, "proposing"); assert.equal(by["aws-use1"].uny_status, "in set, no block in window");
  // The documented fallback matches what was verified that day.
  assert.equal(DOCUMENTED.uny_validators, 8); assert.equal(DOCUMENTED.as_of, "2026-10-19");
});

test("AWS accounts are matched by account, never by index, so a reordered set cannot mislabel a host", () => {
  const aura = decodeKeyList(AURA8_HEX), session = decodeKeyList(SESSION8_HEX);
  const swapped = [session[0], session[1], session[2], session[3], session[7], session[6], session[5], session[4]];
  const nodes = buildNodes({ evm: { ok: false }, uny: { ok: true, aura, session: swapped, produced: {}, window: 12 } });
  const by = Object.fromEntries(nodes.map((n) => [n.name, n]));
  assert.equal(by["aws-euw1b"].uny_index, 4); assert.equal(by["aws-use1"].uny_index, 7); assert.equal(by["aws-euw1"].uny_index, 6);
});

// Diligence order: the record layer is the claim, so it comes first; block statistics come last.
test("the network page leads with records, then who runs it, then block statistics", () => {
  const html = readFileSync(join(PUBLIC, "network.html"), "utf8");
  const at = (re) => { const m = html.search(re); assert.ok(m >= 0, String(re)); return m; };
  const records = at(/id="records"/), verify = at(/id="verifyForm"/), checkpoints = at(/id="checkpoints"/), validators = at(/id="validators"/), nodes = at(/id="nodes"/), blocks = at(/id="blocks"/);
  assert.ok(verify < records && records < checkpoints && checkpoints < validators && validators < nodes && nodes < blocks, "order: verify, records, checkpoints, validators, nodes, blocks");
  assert.match(html, /id="cpLatestLink"/, "latest checkpoint has its own Basescan link");
  assert.match(html, /basescan\.org/);
  assert.match(html, /run by UnyKorn LLC today/);
  assert.match(html, /independent operator/i);
  assert.match(html, /Block statistics are not the claim/);
  for (const banned of [/trustless/i, /decentrali[sz]ed/i, /\binsured\b/i, /\bimmutable\b/i, /custod/i]) assert.doesNotMatch(html, banned);
});

test("the page no longer calls the Oracle pairing a convention", () => {
  const html = readFileSync(join(PUBLIC, "network.html"), "utf8");
  assert.doesNotMatch(html, /not visible from outside the host/);
  assert.match(html, /verified on 2026-10-19/);
});
