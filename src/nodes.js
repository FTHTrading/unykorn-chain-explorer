// Node registry for both UnyKorn chains and the merge of that registry with live validator data.
// Live data always wins over the registry; the registry only names the machine behind a key.
//
// EVM addresses and roles: unykorn-chain/docs/ops/aws-node-use1.md, aws-node-euw1.md, aws-node-b.md; the live set was read
// from Besu on the rail host on 2026-11-10 (qbft_getValidatorsByBlockNumber: the six validators below).
//
// UNY: every authority is matched to its machine by its Session validator account, and only by account. Each pairing was
// checked on 2026-11-10 three ways that agree (test/fixtures/uny-2026-11-10.json holds the reads):
//   1. chain: Session::NextKeys(account) on UnyKorn Chain Beta (spec 101) returns the Aura + GRANDPA key pair listed here,
//      and the Aura key is the live Aura authority at the account's Session index;
//   2. host: the keystore FILE NAMES (key type + public key; no key material was opened) under the node's base path hold
//      exactly that pair: uny-validator@1..4 on the Oracle host, one UNY service on each of the four AWS instances;
//   3. journal: each node's own log shows it sealing the blocks of its slot (slot index = Aura slot mod 8).
// An account in the live set that is not listed here appears as "not yet matched to a host"; nothing is guessed.
import { ss58Encode } from "./scale.js";

export const PROVIDERS = ["Oracle Cloud", "AWS"];
export const REGISTRY_VERIFIED = "2026-11-10";
// What was verified the last time someone looked. Used only when a live read is not available, and labelled "documented" then.
export const DOCUMENTED = { evm_validators: 6, uny_validators: 8, regions: 3, as_of: REGISTRY_VERIFIED, source: "host keystore names + Session::NextKeys + node journals (UNY) and Besu qbft_getValidatorsByBlockNumber on the rail host (EVM), 2026-11-10" };

// The machines. Four Oracle validator processes share one machine; each AWS node is its own EC2 instance.
export const HOSTS = [
  { key: "oracle-rail-01", provider: "Oracle Cloud", region_key: "oracle", area: "Northern Virginia, US", text: "one Oracle Cloud machine (Ashburn) running four validator processes" },
  { key: "aws-use1", provider: "AWS", region_key: "aws-virginia", area: "Northern Virginia, US", text: "its own AWS instance (us-east-1c)" },
  { key: "aws-use1b", provider: "AWS", region_key: "aws-virginia", area: "Northern Virginia, US", text: "its own AWS instance (us-east-1a)" },
  { key: "aws-euw1", provider: "AWS", region_key: "aws-ireland", area: "Ireland", text: "its own AWS instance (eu-west-1a)" },
  { key: "aws-euw1b", provider: "AWS", region_key: "aws-ireland", area: "Ireland", text: "its own AWS instance (eu-west-1b)" },
];

export const NODES = [
  { name: "oracle-n1", label: "Oracle node 1", provider: "Oracle Cloud", region: "Ashburn, Virginia (Oracle)", region_key: "oracle", host_key: "oracle-rail-01", evm_address: "0x5a3e219cb2d6e2f88d5871bbca54f4eeb7ab3303", evm_role: "validator", uny_role: "validator", uny_account: "5CFMQNbP1aF28LigV3PzDvotkJDopakcJhu5PKecrtQzeuMb", uny_aura: "081ed8e5c844cb4e17df058a887027e605dacb4c86c8f21f8aadd94cea72697e", uny_grandpa: "c23b359d9ce4bc53e4ba5290865a1d4669d9103e17db2a6c75a0acd3a86e6800" },
  { name: "oracle-n2", label: "Oracle node 2", provider: "Oracle Cloud", region: "Ashburn, Virginia (Oracle)", region_key: "oracle", host_key: "oracle-rail-01", evm_address: "0x6472d1b8eba3ec6534329e573b77e6bc650a1a8b", evm_role: "validator", uny_role: "validator", uny_account: "5FZ4A7zrSiGwKd34SXxtVRhhdX45LbhkiP3DuoDLba6d2AnE", uny_aura: "9a53e91f2c35599d2e486930bd592b3d760e5bed1a405e5c1cb2a41040ec7d0f", uny_grandpa: "c33049aff823a9cf74c75fb4501f1807a0bb13dd7e0c7f477a9a01a62fcdecde" },
  { name: "oracle-n3", label: "Oracle node 3", provider: "Oracle Cloud", region: "Ashburn, Virginia (Oracle)", region_key: "oracle", host_key: "oracle-rail-01", evm_address: "0xffa62f5ea25781e834d332da3c270296feae118b", evm_role: "follower", uny_role: "validator", uny_account: "5Dk9p1SUM7GxMJvw4FMyRYsydvvfC7ZbVcaznWsGpnn2ZtcS", uny_aura: "4a522c72429cd5b79d776fe27e76893bf7c1d2d4991a764887b9d59b86f1c86c", uny_grandpa: "e45a29219de353705b1b90f9f3730c228a26c61ea01a6f95d3e51e9f28be36ba" },
  { name: "oracle-n4", label: "Oracle node 4", provider: "Oracle Cloud", region: "Ashburn, Virginia (Oracle)", region_key: "oracle", host_key: "oracle-rail-01", evm_address: "0xffd201305ef30baf9b20fde0b9548b15f49e4f79", evm_role: "follower", uny_role: "validator", uny_account: "5GKrCvyguLRG8kEDcz6LCKX5qEWKa9fToFW73BvYqJoLUJXQ", uny_aura: "bc7db8a8569dd3b2bf292ac572b9a08050df9e0c95b50ff5944e29b77e629965", uny_grandpa: "737403c9c86f42141a05bcd40ca2156417b2b7b72f22aa9add6c9e6b3164257e" },
  { name: "aws-use1", label: "AWS Virginia use1", provider: "AWS", region: "us-east-1, Virginia", region_key: "aws-virginia", host_key: "aws-use1", evm_address: "0x664e7dc076c0ec4de2f1b2dcae873793350dd27a", evm_role: "validator", uny_role: "validator", uny_account: "5GsBFMcqdJ2suMWwi4YBBMF98eEt8dHvMyEoAbCEDYHeEtSM", uny_aura: "b05ba39e8c04c9f9c4d80090ce072a25f13ed323986ca244479582580f2efc70", uny_grandpa: "bf05ddd19e251a7c1bab20ad532650bae1e7c2aac8dbc7ccc365dd99f7128426" },
  { name: "aws-use1b", label: "AWS Virginia use1b", provider: "AWS", region: "us-east-1, Virginia", region_key: "aws-virginia", host_key: "aws-use1b", evm_address: "0x3affd9da79699b5677e659782c5559d25b683b97", evm_role: "validator", uny_role: "validator", uny_account: "5FNvwj7T9mkdxsbSbi8eSBi6M6XHbeW8wBbedYaJZAdomkpy", uny_aura: "4a76ba2b5ea77ca2b9cf89be08acb9830064dc5c682a527ba7fd167c19032568", uny_grandpa: "6b925adf3b34ac7f53a2cd8ceb1245487e1c146fff33211a0840573fd3a29515" },
  { name: "aws-euw1", label: "AWS Ireland euw1", provider: "AWS", region: "eu-west-1, Ireland", region_key: "aws-ireland", host_key: "aws-euw1", evm_address: "0x74b56b7b406a8839051285e86bcdb62cc482a35c", evm_role: "validator", uny_role: "validator", uny_account: "5CPACxA1t6RqzEMSFAyB78shEzNjjdgJBsMZ52XNdU8Tjy2V", uny_aura: "8ebe448f02f78e989c2db7c02455bf8fcb3c7250c5cae5f8a617ba3b61ae477a", uny_grandpa: "0fb98f263668c61e59c527ab445b1a6fddccc088b625559efa00e324c7056d2c" },
  { name: "aws-euw1b", label: "AWS Ireland euw1b", provider: "AWS", region: "eu-west-1, Ireland", region_key: "aws-ireland", host_key: "aws-euw1b", evm_address: "0x88e8c6eadb12323d50637bec3af679a31e03299e", evm_role: "validator", uny_role: "validator", uny_account: "5HduHasbdwpTNPbUcQDUQpNTsCa1LBToNvzRQnB4zywXqybu", uny_aura: "ae93b5674c3d6744f80a85bf3e928bb276c8db272fe515ba83352883f7a3ba3a", uny_grandpa: "96ffa02eb329830eb6223bd06850d9e3967d51438e9da417cc3134f8bc21b16c" },
];

export const REGIONS = [
  { key: "oracle", label: "Oracle Cloud · Ashburn" },
  { key: "aws-virginia", label: "AWS · us-east-1 Virginia" },
  { key: "aws-ireland", label: "AWS · eu-west-1 Ireland" },
];

// A key seen live that this file cannot place on a machine yet. Said as that, never as an "unknown" operator.
export const UNMATCHED = { provider: "not yet matched", region: "not yet matched", region_key: "unmatched", label: "Not yet matched to a host", host: "this key is in the live set; the machine that holds it has not been matched yet" };

export const UNY_USE1_ACCOUNT = NODES.find((n) => n.name === "aws-use1").uny_account;

export function nodeByEvmAddress(addr) {
  const a = String(addr || "").toLowerCase();
  return NODES.find((n) => n.evm_address === a) || null;
}

const lower = (list) => (list || []).map((x) => String(x).toLowerCase());
const hostText = (n) => (HOSTS.find((h) => h.key === n.host_key) || {}).text || null;

// Merge the registry with live reads.
//   evm: { ok, set: [address], proposers: {address: blocks}, window }      from qbft_getValidatorsByBlockNumber + recent block miners
//   uny: { ok, aura: [key], session: [account], produced: {index: blocks}, window }  from AuraApi_authorities + Session::Validators + Aura slots
// Status words: "proposing" (a block of its own in the window), "in set, no block in window", "not in set" (the set was
// read live and this node is not a validator on that chain), "unknown" (no live read; the page prints "could not be read").
export function buildNodes({ evm, uny }) {
  const evmLive = !!(evm && evm.ok && Array.isArray(evm.set));
  const evmSet = evmLive ? lower(evm.set) : null;
  const proposers = evmLive ? Object.fromEntries(Object.entries(evm.proposers || {}).map(([k, v]) => [k.toLowerCase(), v])) : {};
  // The Session validator list is the only thing that ties an authority to an account. Rows are "live" only with a clean
  // one: same length as the Aura set, no account twice. Otherwise the rows show the documented pairing; an Aura key is
  // never used as a stand-in for an account.
  const auraLive = !!(uny && uny.ok && Array.isArray(uny.aura) && uny.aura.length);
  const sessionOk = auraLive && Array.isArray(uny.session) && uny.session.length === uny.aura.length && new Set(uny.session.map((k) => String(k).toLowerCase())).size === uny.session.length;
  const unyLive = auraLive && sessionOk;
  const session = unyLive ? uny.session : null;
  const accounts = unyLive ? session.map((k) => ss58Encode(k)) : null;
  const produced = unyLive ? uny.produced || {} : {};

  const rows = NODES.map((n) => {
    const row = { name: n.name, label: n.label, provider: n.provider, region: n.region, region_key: n.region_key, host: hostText(n), evm_address: n.evm_address };
    // EVM side
    if (evmLive) {
      row.evm_role = evmSet.includes(n.evm_address) ? "validator" : "follower";
      row.evm_source = "live";
      row.evm_blocks = row.evm_role === "validator" ? proposers[n.evm_address] || 0 : null;
      row.evm_status = row.evm_role === "validator" ? (row.evm_blocks > 0 ? "proposing" : "in set, no block in window") : "not in set";
    } else {
      row.evm_role = n.evm_role; row.evm_source = "documented"; row.evm_blocks = null; row.evm_status = "unknown";
    }
    // UNY side: by account only.
    if (unyLive) {
      const idx = accounts.indexOf(n.uny_account);
      row.uny_role = idx >= 0 ? "validator" : "follower";
      row.uny_index = idx >= 0 ? idx : null;
      row.uny_source = "live";
      row.uny_account = n.uny_account;
      row.uny_blocks = idx >= 0 ? produced[idx] || 0 : null;
      row.uny_status = idx >= 0 ? (row.uny_blocks > 0 ? "proposing" : "in set, no block in window") : "not in set";
      // The machine was matched to this Aura key. If the chain now shows another key for the account, say so.
      row.uny_key_current = idx >= 0 ? String(uny.aura[idx]).toLowerCase() === "0x" + n.uny_aura : null;
      row.uny_pairing = idx < 0 ? "not in the live set" : row.uny_key_current ? "verified " + REGISTRY_VERIFIED + " (host keystore, chain session keys, node journal)" : "account matched; signing key changed since " + REGISTRY_VERIFIED + ", host not re-checked";
    } else {
      row.uny_role = n.uny_role; row.uny_index = null; row.uny_source = "documented"; row.uny_account = n.uny_account; row.uny_blocks = null; row.uny_status = "unknown";
      row.uny_key_current = null; row.uny_pairing = "documented " + REGISTRY_VERIFIED;
    }
    const both = [row.evm_status, row.uny_status];
    row.status = both.includes("proposing") ? "proposing"
      : both.includes("in set, no block in window") ? "in set, no block in window"
      : both.every((s) => s === "not in set") ? "not in set"
      : "unknown";
    return row;
  });

  // Live validators the registry cannot place yet (a node voted in before this file was updated).
  const stray = (extra) => ({ label: UNMATCHED.label, provider: UNMATCHED.provider, region: UNMATCHED.region, region_key: UNMATCHED.region_key, host: UNMATCHED.host, evm_address: null, evm_role: "none", evm_source: "live", evm_blocks: null, evm_status: "none", uny_role: "none", uny_index: null, uny_source: "live", uny_account: null, uny_blocks: null, uny_status: "none", uny_key_current: null, uny_pairing: "not yet matched", ...extra });
  if (evmLive) for (const a of evmSet) if (!nodeByEvmAddress(a)) {
    const blocks = proposers[a] || 0, st = blocks > 0 ? "proposing" : "in set, no block in window";
    rows.push(stray({ name: "unmatched-evm-" + a.slice(2, 10), evm_address: a, evm_role: "validator", evm_blocks: blocks, evm_status: st, status: st }));
  }
  if (unyLive) accounts.forEach((acct, i) => {
    if (!NODES.some((n) => n.uny_account === acct)) {
      const blocks = produced[i] || 0, st = blocks > 0 ? "proposing" : "in set, no block in window";
      rows.push(stray({ name: "unmatched-uny-" + i, uny_role: "validator", uny_index: i, uny_account: acct, uny_blocks: blocks, uny_status: st, status: st }));
    }
  });
  return rows;
}

// Headline counts for both chains: live when read, otherwise the documented figure, always saying which.
export function validatorCounts({ evm, uny }) {
  const evmLive = !!(evm && evm.ok && Array.isArray(evm.set));
  const unyLive = !!(uny && uny.ok && Array.isArray(uny.aura) && uny.aura.length);
  return {
    evm: { validators: evmLive ? evm.set.length : null, source: evmLive ? "live" : "unavailable", documented: DOCUMENTED.evm_validators, documented_as_of: DOCUMENTED.as_of },
    uny: { validators: unyLive ? uny.aura.length : null, source: unyLive ? "live" : "unavailable", documented: DOCUMENTED.uny_validators, documented_as_of: DOCUMENTED.as_of },
    regions: REGIONS.length,
    providers: PROVIDERS.length,
    machines: HOSTS.length,
    areas: new Set(HOSTS.map((h) => h.area)).size,
    operator: "UnyKorn LLC",
  };
}
