// Node registry for both UnyKorn chains and the merge of that registry with live validator data.
// EVM addresses and roles come from unykorn-chain/docs/ops/aws-node-use1.md, aws-node-euw1.md, aws-node-b.md and
// devnet/networkFiles/keys (verified 2026-10-11). Live data always wins over the registry; the registry only names nodes.
// UNY: every authority is matched to its host by its Session validator account. Oracle accounts are their own Aura keys
// (spec-101 migration rule) and uny_index pairs them to uny-validator@1..4; the AWS accounts were registered with
// session.setKeys and are matched by account. All eight pairings were verified on 2026-10-19 three ways: the keystore file
// names on each host (public keys only), block authorship in each node's journal (slot mod 8), and Session::NextKeys on
// chain. Evidence: side-session notes, chain-network-diligence/01-uny-authority-key-host-table.md.
import { ss58Encode } from "./scale.js";

export const PROVIDERS = ["Oracle Cloud", "AWS"];
export const UNY_USE1_ACCOUNT = "5GsBFMcqdJ2suMWwi4YBBMF98eEt8dHvMyEoAbCEDYHeEtSM";
export const UNY_EUW1_ACCOUNT = "5CPACxA1t6RqzEMSFAyB78shEzNjjdgJBsMZ52XNdU8Tjy2V";
export const UNY_USE1B_ACCOUNT = "5FNvwj7T9mkdxsbSbi8eSBi6M6XHbeW8wBbedYaJZAdomkpy";
export const UNY_EUW1B_ACCOUNT = "5HduHasbdwpTNPbUcQDUQpNTsCa1LBToNvzRQnB4zywXqybu";
export const UNY_AWS_ACCOUNTS = [UNY_USE1_ACCOUNT, UNY_EUW1_ACCOUNT, UNY_USE1B_ACCOUNT, UNY_EUW1B_ACCOUNT];
// Oracle validator accounts (= their Aura keys, ss58 prefix 42). Matched by account first; uny_index is only the fallback.
export const UNY_ORACLE_ACCOUNTS = ["5CFMQNbP1aF28LigV3PzDvotkJDopakcJhu5PKecrtQzeuMb", "5FZ4A7zrSiGwKd34SXxtVRhhdX45LbhkiP3DuoDLba6d2AnE", "5Dk9p1SUM7GxMJvw4FMyRYsydvvfC7ZbVcaznWsGpnn2ZtcS", "5GKrCvyguLRG8kEDcz6LCKX5qEWKa9fToFW73BvYqJoLUJXQ"];
// What was verified the last time someone looked. Used only when a live read is not available, and labelled "documented" then.
export const DOCUMENTED = { evm_validators: 6, uny_validators: 8, regions: 3, as_of: "2026-10-19", source: "chain-network-diligence/01-uny-authority-key-host-table.md (unykorn-chain/docs/ops/aws-node-b.md for the EVM set)" };

export const NODES = [
  { name: "oracle-n1", label: "Oracle node 1", provider: "Oracle Cloud", region: "Ashburn, Virginia (Oracle)", region_key: "oracle", evm_address: "0x5a3e219cb2d6e2f88d5871bbca54f4eeb7ab3303", evm_role: "validator", uny_role: "validator", uny_index: 0 },
  { name: "oracle-n2", label: "Oracle node 2", provider: "Oracle Cloud", region: "Ashburn, Virginia (Oracle)", region_key: "oracle", evm_address: "0x6472d1b8eba3ec6534329e573b77e6bc650a1a8b", evm_role: "validator", uny_role: "validator", uny_index: 1 },
  { name: "oracle-n3", label: "Oracle node 3", provider: "Oracle Cloud", region: "Ashburn, Virginia (Oracle)", region_key: "oracle", evm_address: "0xffa62f5ea25781e834d332da3c270296feae118b", evm_role: "follower", uny_role: "validator", uny_index: 2 },
  { name: "oracle-n4", label: "Oracle node 4", provider: "Oracle Cloud", region: "Ashburn, Virginia (Oracle)", region_key: "oracle", evm_address: "0xffd201305ef30baf9b20fde0b9548b15f49e4f79", evm_role: "follower", uny_role: "validator", uny_index: 3 },
  { name: "aws-use1", label: "AWS Virginia use1", provider: "AWS", region: "us-east-1, Virginia", region_key: "aws-virginia", evm_address: "0x664e7dc076c0ec4de2f1b2dcae873793350dd27a", evm_role: "validator", uny_role: "validator", uny_account: UNY_USE1_ACCOUNT },
  { name: "aws-use1b", label: "AWS Virginia use1b", provider: "AWS", region: "us-east-1, Virginia", region_key: "aws-virginia", evm_address: "0x3affd9da79699b5677e659782c5559d25b683b97", evm_role: "validator", uny_role: "validator", uny_account: UNY_USE1B_ACCOUNT },
  { name: "aws-euw1", label: "AWS Ireland euw1", provider: "AWS", region: "eu-west-1, Ireland", region_key: "aws-ireland", evm_address: "0x74b56b7b406a8839051285e86bcdb62cc482a35c", evm_role: "validator", uny_role: "validator", uny_account: UNY_EUW1_ACCOUNT },
  { name: "aws-euw1b", label: "AWS Ireland euw1b", provider: "AWS", region: "eu-west-1, Ireland", region_key: "aws-ireland", evm_address: "0x88e8c6eadb12323d50637bec3af679a31e03299e", evm_role: "validator", uny_role: "validator", uny_account: UNY_EUW1B_ACCOUNT },
];

export const REGIONS = [
  { key: "oracle", label: "Oracle Cloud · Ashburn" },
  { key: "aws-virginia", label: "AWS · us-east-1 Virginia" },
  { key: "aws-ireland", label: "AWS · eu-west-1 Ireland" },
];

export function nodeByEvmAddress(addr) {
  const a = String(addr || "").toLowerCase();
  return NODES.find((n) => n.evm_address === a) || null;
}

const lower = (list) => (list || []).map((x) => String(x).toLowerCase());

// Merge the registry with live reads.
//   evm: { ok, set: [address], proposers: {address: blocks}, window }      from qbft_getValidatorsByBlockNumber + recent block miners
//   uny: { ok, aura: [key], session: [account], produced: {index: blocks}, window }  from AuraApi_authorities + Session::Validators + Aura slots
// Status words: "proposing" (a block of its own in the window), "in set, no block in window", "unknown" (followers, or no live read).
export function buildNodes({ evm, uny }) {
  const evmLive = !!(evm && evm.ok && Array.isArray(evm.set));
  const evmSet = evmLive ? lower(evm.set) : null;
  const proposers = evmLive ? Object.fromEntries(Object.entries(evm.proposers || {}).map(([k, v]) => [k.toLowerCase(), v])) : {};
  const unyLive = !!(uny && uny.ok && Array.isArray(uny.aura) && uny.aura.length);
  const session = unyLive ? (Array.isArray(uny.session) && uny.session.length === uny.aura.length ? uny.session : uny.aura) : null;
  const accounts = unyLive ? session.map((k) => ss58Encode(k)) : null;
  const produced = unyLive ? uny.produced || {} : {};

  const rows = NODES.map((n) => {
    const row = { name: n.name, label: n.label, provider: n.provider, region: n.region, region_key: n.region_key, evm_address: n.evm_address };
    // EVM side
    if (evmLive) {
      row.evm_role = evmSet.includes(n.evm_address) ? "validator" : "follower";
      row.evm_source = "live";
      row.evm_blocks = row.evm_role === "validator" ? proposers[n.evm_address] || 0 : null;
      row.evm_status = row.evm_role === "validator" ? (row.evm_blocks > 0 ? "proposing" : "in set, no block in window") : "unknown";
    } else {
      row.evm_role = n.evm_role; row.evm_source = "documented"; row.evm_blocks = null; row.evm_status = "unknown";
    }
    // UNY side
    let idx = -1;
    if (unyLive) {
      const known = n.uny_account || (n.uny_index != null ? UNY_ORACLE_ACCOUNTS[n.uny_index] : null);
      if (known) idx = accounts.indexOf(known);
      // Fallback for an Oracle slot whose account changed (a key rotation): by index, unless that index holds a known AWS account.
      if (idx < 0 && !n.uny_account && n.uny_index != null && n.uny_index < accounts.length && !UNY_AWS_ACCOUNTS.includes(accounts[n.uny_index])) idx = n.uny_index;
      row.uny_role = idx >= 0 ? "validator" : "follower";
      row.uny_index = idx >= 0 ? idx : null;
      row.uny_source = "live";
      row.uny_account = idx >= 0 ? accounts[idx] : n.uny_account || null;
      row.uny_blocks = idx >= 0 ? produced[idx] || 0 : null;
      row.uny_status = idx >= 0 ? (row.uny_blocks > 0 ? "proposing" : "in set, no block in window") : "unknown";
    } else {
      row.uny_role = n.uny_role; row.uny_source = "documented"; row.uny_account = n.uny_account || null; row.uny_blocks = null; row.uny_status = "unknown";
    }
    row.status = row.evm_status === "proposing" || row.uny_status === "proposing" ? "proposing"
      : row.evm_status === "unknown" && row.uny_status === "unknown" ? "unknown"
      : "in set, no block in window";
    return row;
  });

  // Live validators the registry does not know yet (a new node voted in before this file was updated).
  if (evmLive) for (const a of evmSet) if (!nodeByEvmAddress(a)) {
    const blocks = proposers[a] || 0;
    rows.push({ name: "unregistered-" + a.slice(2, 10), label: "Unregistered validator", provider: "unknown", region: "unknown", region_key: "unknown", evm_address: a, evm_role: "validator", evm_source: "live", evm_blocks: blocks, evm_status: blocks > 0 ? "proposing" : "in set, no block in window", uny_role: "none", uny_source: "live", uny_account: null, uny_blocks: null, uny_status: "unknown", status: blocks > 0 ? "proposing" : "in set, no block in window" });
  }
  if (unyLive) accounts.forEach((acct, i) => {
    if (!rows.some((r) => r.uny_account === acct)) {
      const blocks = produced[i] || 0;
      rows.push({ name: "unregistered-uny-" + i, label: "Unregistered UNY authority", provider: "unknown", region: "unknown", region_key: "unknown", evm_address: null, evm_role: "none", evm_source: "live", evm_blocks: null, evm_status: "unknown", uny_role: "validator", uny_index: i, uny_source: "live", uny_account: acct, uny_blocks: blocks, uny_status: blocks > 0 ? "proposing" : "in set, no block in window", status: blocks > 0 ? "proposing" : "in set, no block in window" });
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
    operator: "UnyKorn LLC",
  };
}
