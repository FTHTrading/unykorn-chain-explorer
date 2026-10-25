// Node registry for both UnyKorn chains and the merge of that registry with live validator data.
// EVM addresses and roles come from unykorn-chain/docs/ops/aws-node-use1.md, aws-node-euw1.md, aws-node-b.md and
// devnet/networkFiles/keys (verified 2026-10-11). Live data always wins over the registry; the registry only names nodes.
// UNY: every authority is matched to its host by its Session validator account, and only by account. Each pairing below
// was verified on 2026-10-25 two independent ways, and the node row says so (uny_pairing):
//   1. host side: the keystore file names (public keys only) under the node's base path, read over AWS SSM for the four AWS
//      hosts and over SSH for the Oracle host (uny-validator@N runs with --base-path /var/lib/unykorn-uny/vN); every UNY
//      validator service runs with --validator;
//   2. chain side: Session::NextKeys(account) on UnyKorn Chain Beta (spec 101, block 219670) returns exactly that Aura +
//      GRANDPA key pair, and the Aura key is the live Aura authority at the account's Session index.
// An account in the live set that is not listed here appears as an unregistered, unverified row; nothing is guessed.
import { ss58Encode } from "./scale.js";

export const PROVIDERS = ["Oracle Cloud", "AWS"];
export const UNY_USE1_ACCOUNT = "5GsBFMcqdJ2suMWwi4YBBMF98eEt8dHvMyEoAbCEDYHeEtSM";
export const UNY_EUW1_ACCOUNT = "5CPACxA1t6RqzEMSFAyB78shEzNjjdgJBsMZ52XNdU8Tjy2V";
export const UNY_USE1B_ACCOUNT = "5FNvwj7T9mkdxsbSbi8eSBi6M6XHbeW8wBbedYaJZAdomkpy";
export const UNY_EUW1B_ACCOUNT = "5HduHasbdwpTNPbUcQDUQpNTsCa1LBToNvzRQnB4zywXqybu";
// What was verified the last time someone looked. Used only when a live read is not available, and labelled "documented" then.
export const DOCUMENTED = { evm_validators: 6, uny_validators: 8, regions: 3, as_of: "2026-10-25", source: "UNY: keystore + Session::NextKeys check 2026-10-25; EVM: unykorn-chain/docs/ops/aws-node-b.md" };

const ORACLE_HOST = "one Oracle Cloud VM, four validator processes";
const pairing = (aura, grandpa, where) => ({ verified: true, as_of: "2026-10-25", aura_key: "0x" + aura, grandpa_key: "0x" + grandpa, evidence: where + " holds this Aura + GRANDPA key pair, and Session::NextKeys on chain returns the same pair" });

export const NODES = [
  { name: "oracle-n1", label: "Oracle node 1", provider: "Oracle Cloud", region: "Ashburn, Virginia (Oracle)", region_key: "oracle", host: ORACLE_HOST, evm_address: "0x5a3e219cb2d6e2f88d5871bbca54f4eeb7ab3303", evm_role: "validator", uny_role: "validator", uny_account: "5CFMQNbP1aF28LigV3PzDvotkJDopakcJhu5PKecrtQzeuMb", uny_pairing: pairing("081ed8e5c844cb4e17df058a887027e605dacb4c86c8f21f8aadd94cea72697e", "c23b359d9ce4bc53e4ba5290865a1d4669d9103e17db2a6c75a0acd3a86e6800", "The keystore of validator process 1 on the Oracle host") },
  { name: "oracle-n2", label: "Oracle node 2", provider: "Oracle Cloud", region: "Ashburn, Virginia (Oracle)", region_key: "oracle", host: ORACLE_HOST, evm_address: "0x6472d1b8eba3ec6534329e573b77e6bc650a1a8b", evm_role: "validator", uny_role: "validator", uny_account: "5FZ4A7zrSiGwKd34SXxtVRhhdX45LbhkiP3DuoDLba6d2AnE", uny_pairing: pairing("9a53e91f2c35599d2e486930bd592b3d760e5bed1a405e5c1cb2a41040ec7d0f", "c33049aff823a9cf74c75fb4501f1807a0bb13dd7e0c7f477a9a01a62fcdecde", "The keystore of validator process 2 on the Oracle host") },
  { name: "oracle-n3", label: "Oracle node 3", provider: "Oracle Cloud", region: "Ashburn, Virginia (Oracle)", region_key: "oracle", host: ORACLE_HOST, evm_address: "0xffa62f5ea25781e834d332da3c270296feae118b", evm_role: "follower", uny_role: "validator", uny_account: "5Dk9p1SUM7GxMJvw4FMyRYsydvvfC7ZbVcaznWsGpnn2ZtcS", uny_pairing: pairing("4a522c72429cd5b79d776fe27e76893bf7c1d2d4991a764887b9d59b86f1c86c", "e45a29219de353705b1b90f9f3730c228a26c61ea01a6f95d3e51e9f28be36ba", "The keystore of validator process 3 on the Oracle host") },
  { name: "oracle-n4", label: "Oracle node 4", provider: "Oracle Cloud", region: "Ashburn, Virginia (Oracle)", region_key: "oracle", host: ORACLE_HOST, evm_address: "0xffd201305ef30baf9b20fde0b9548b15f49e4f79", evm_role: "follower", uny_role: "validator", uny_account: "5GKrCvyguLRG8kEDcz6LCKX5qEWKa9fToFW73BvYqJoLUJXQ", uny_pairing: pairing("bc7db8a8569dd3b2bf292ac572b9a08050df9e0c95b50ff5944e29b77e629965", "737403c9c86f42141a05bcd40ca2156417b2b7b72f22aa9add6c9e6b3164257e", "The keystore of validator process 4 on the Oracle host") },
  { name: "aws-use1", label: "AWS Virginia use1", provider: "AWS", region: "us-east-1, Virginia", region_key: "aws-virginia", host: "one AWS EC2 instance", evm_address: "0x664e7dc076c0ec4de2f1b2dcae873793350dd27a", evm_role: "validator", uny_role: "validator", uny_account: UNY_USE1_ACCOUNT, uny_pairing: pairing("b05ba39e8c04c9f9c4d80090ce072a25f13ed323986ca244479582580f2efc70", "bf05ddd19e251a7c1bab20ad532650bae1e7c2aac8dbc7ccc365dd99f7128426", "The UNY node keystore on the use1 instance") },
  { name: "aws-use1b", label: "AWS Virginia use1b", provider: "AWS", region: "us-east-1, Virginia", region_key: "aws-virginia", host: "one AWS EC2 instance", evm_address: "0x3affd9da79699b5677e659782c5559d25b683b97", evm_role: "validator", uny_role: "validator", uny_account: UNY_USE1B_ACCOUNT, uny_pairing: pairing("4a76ba2b5ea77ca2b9cf89be08acb9830064dc5c682a527ba7fd167c19032568", "6b925adf3b34ac7f53a2cd8ceb1245487e1c146fff33211a0840573fd3a29515", "The UNY node keystore on the use1b instance") },
  { name: "aws-euw1", label: "AWS Ireland euw1", provider: "AWS", region: "eu-west-1, Ireland", region_key: "aws-ireland", host: "one AWS EC2 instance", evm_address: "0x74b56b7b406a8839051285e86bcdb62cc482a35c", evm_role: "validator", uny_role: "validator", uny_account: UNY_EUW1_ACCOUNT, uny_pairing: pairing("8ebe448f02f78e989c2db7c02455bf8fcb3c7250c5cae5f8a617ba3b61ae477a", "0fb98f263668c61e59c527ab445b1a6fddccc088b625559efa00e324c7056d2c", "The UNY node keystore on the euw1 instance") },
  { name: "aws-euw1b", label: "AWS Ireland euw1b", provider: "AWS", region: "eu-west-1, Ireland", region_key: "aws-ireland", host: "one AWS EC2 instance", evm_address: "0x88e8c6eadb12323d50637bec3af679a31e03299e", evm_role: "validator", uny_role: "validator", uny_account: UNY_EUW1B_ACCOUNT, uny_pairing: pairing("ae93b5674c3d6744f80a85bf3e928bb276c8db272fe515ba83352883f7a3ba3a", "96ffa02eb329830eb6223bd06850d9e3967d51438e9da417cc3134f8bc21b16c", "The UNY node keystore on the euw1b instance") },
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
    const row = { name: n.name, label: n.label, provider: n.provider, region: n.region, region_key: n.region_key, host: n.host || null, evm_address: n.evm_address };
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
      if (n.uny_account) idx = accounts.indexOf(n.uny_account);
      row.uny_role = idx >= 0 ? "validator" : "follower";
      row.uny_index = idx >= 0 ? idx : null;
      row.uny_source = "live";
      row.uny_account = idx >= 0 ? accounts[idx] : n.uny_account || null;
      row.uny_blocks = idx >= 0 ? produced[idx] || 0 : null;
      row.uny_status = idx >= 0 ? (row.uny_blocks > 0 ? "proposing" : "in set, no block in window") : "unknown";
      row.uny_verified = idx >= 0 ? !!(n.uny_pairing && n.uny_pairing.verified) : null;
      if (idx >= 0 && n.uny_pairing) row.uny_pairing = { verified: n.uny_pairing.verified, as_of: n.uny_pairing.as_of, evidence: n.uny_pairing.evidence };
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
      rows.push({ name: "unregistered-uny-" + i, label: "Unregistered UNY authority", provider: "unknown", region: "unknown", region_key: "unknown", evm_address: null, evm_role: "none", evm_source: "live", evm_blocks: null, evm_status: "unknown", uny_role: "validator", uny_index: i, uny_source: "live", uny_account: acct, uny_verified: false, uny_blocks: blocks, uny_status: blocks > 0 ? "proposing" : "in set, no block in window", status: blocks > 0 ? "proposing" : "in set, no block in window" });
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

// The network page headline must equal the rows it shows, and every live validator row must have a verified pairing.
export function countCheck(nodes, counts) {
  const rows = (nodes || []).filter((n) => n.uny_role === "validator" && n.uny_source === "live").length;
  const unverified = (nodes || []).filter((n) => n.uny_role === "validator" && n.uny_source === "live" && n.uny_verified !== true).length;
  const headline = counts && counts.uny ? counts.uny.validators : null;
  return { headline, rows, unverified, ok: headline != null && headline === rows && unverified === 0 };
}
