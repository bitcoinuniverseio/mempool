import { TransactionFlags } from '@app/shared/filters.utils';
import { getVarIntLength, parseMultisigScript, isPoint, parseTapscriptMultisig, parseTapscriptUnanimousMultisig, ScriptInfo } from '@app/shared/script.utils';
import { Transaction, Vin, Utxo } from '@interfaces/electrs.interface';
import { CpfpInfo, RbfInfo, TransactionStripped } from '@interfaces/node-api.interface';
import { StateService } from '@app/services/state.service';
import { hash } from '@app/shared/sha256';
import type { AddressType } from './address-utils';


// Bitcoin Core default policy settings
const MAX_STANDARD_TX_WEIGHT = 400_000;
const MAX_BLOCK_SIGOPS_COST = 80_000;
const MAX_STANDARD_TX_SIGOPS_COST = (MAX_BLOCK_SIGOPS_COST / 5);
const MIN_STANDARD_TX_NONWITNESS_SIZE = 65;
const MAX_P2SH_SIGOPS = 15;
const MAX_STANDARD_P2WSH_STACK_ITEMS = 100;
const MAX_STANDARD_P2WSH_STACK_ITEM_SIZE = 80;
const MAX_STANDARD_TAPSCRIPT_STACK_ITEM_SIZE = 80;
const MAX_STANDARD_P2WSH_SCRIPT_SIZE = 3600;
const MAX_STANDARD_SCRIPTSIG_SIZE = 1650;
const DUST_RELAY_TX_FEE = 3;
export const MAX_OP_RETURN_RELAY = 83;
const DEFAULT_PERMIT_BAREMULTISIG = true;
const MAX_TX_LEGACY_SIGOPS = 2_500 * 4; // witness-adjusted sigops

const TAPROOT_NUMS_INTERNAL_KEY = '50929b74c1a04954b78b4b6035e97a5e078a5a0f28ec96d547bfee9ace803ac0';


export function countScriptSigops(script: string, isRawScript: boolean = false, witness: boolean = false): number {
  if (!script?.length) {
    return 0;
  }

  let sigops = 0;
  // count OP_CHECKSIG and OP_CHECKSIGVERIFY
  sigops += (script.match(/OP_CHECKSIG/g)?.length || 0);

  // count OP_CHECKMULTISIG and OP_CHECKMULTISIGVERIFY
  if (isRawScript) {
    // in scriptPubKey or scriptSig, always worth 20
    sigops += 20 * (script.match(/OP_CHECKMULTISIG/g)?.length || 0);
  } else {
    // in redeem scripts and witnesses, worth N if preceded by OP_N, 20 otherwise
    const matches = script.matchAll(/(?:OP_(?:PUSHNUM_)?(\d+))? OP_CHECKMULTISIG/g);
    for (const match of matches) {
      const n = parseInt(match[1]);
      if (Number.isInteger(n)) {
        sigops += n;
      } else {
        sigops += 20;
      }
    }
  }

  return witness ? sigops : (sigops * 4);
}

export function setSchnorrSighashFlags(flags: bigint, witness: string[]): bigint {
  // no witness items
  if (!witness?.length) {
    return flags;
  }
  const taprootInfo = parseTaproot(witness);
  if (taprootInfo.keyPath) {
    // keypath spend, signature is the only witness item
    if (witness[0].length === 130) {
      flags |= setSighashFlags(flags, witness[0]);
    } else {
      flags |= TransactionFlags.sighash_default;
    }
  } else {
    // scriptpath spend, all initial stack items could be signatures
    const stack = taprootInfo.stack;
    for (const w of stack) {
      // handle probable signatures
      if (w.length === 130) {
        flags |= setSighashFlags(flags, w);
      } else if (w.length === 128) {
        flags |= TransactionFlags.sighash_default;
      }
    }
  }
  return flags;
}

export function isDERSig(w: string): boolean {
  // heuristic to detect probable DER signatures
  return (w.length >= 18
    && w.startsWith('30') // minimum DER signature length is 8 bytes + sighash flag (see testnet transaction c6c232a36395fa338da458b86ff1327395a9afc28c5d2daa4273e410089fd433)
    && ['01', '02', '03', '81', '82', '83'].includes(w.slice(-2)) // signature must end with a valid sighash flag
    && (w.length === (2 * parseInt(w.slice(2, 4), 16)) + 6) // second byte encodes the combined length of the R and S components
  );
}

// enforce canonical DER-encoded signature format
// <0x30> <total len> <0x02> <len R> <R> <0x02> <len S> <S> <hashtype>
// see https://github.com/bitcoin/bitcoin/blob/9a05b45da60d214cb1e5a50c3d2293b1defc9bb0/src/script/interpreter.cpp#L97-L106
export function isCanonicalDERSig(w: string): boolean {
  // minimum DER signature length is 8 bytes + sighash flag (see testnet transaction c6c232a36395fa338da458b86ff1327395a9afc28c5d2daa4273e410089fd433)
  if (w.length < 18) {
    return false;
  }

  // first byte is 0x30 ("SEQUENCE")
  if (!w.startsWith('30')) {
    return false;
  }

  // second byte encodes the total length of the sequence (not including sighash flag)
  const compoundLength = parseInt(w.slice(2, 4), 16);
  if (w.length !== (compoundLength * 2) + 6) {
    return false;
  }

  // third byte is 0x02 ("INTEGER")
  if (w.slice(4, 6) !== '02') {
    return false;
  }

  // fourth byte encodes the length of the R component
  const rLength = parseInt(w.slice(6, 8), 16);
  // rLength doesn't overflow remaining space
  if (w.length < (rLength * 2) + 10) {
    return false;
  }
  const sEnd = 8 + (rLength * 2);

  // next byte after R is 0x02 ("INTEGER")
  if (w.slice(sEnd, sEnd + 2) !== '02') {
    return false;
  }

  // next byte encodes the length of the S component
  const sLength = parseInt(w.slice(sEnd + 2, sEnd + 4), 16);
  // R + S lengths exactly fit the length of the signature
  if (w.length !== ((rLength + sLength) * 2) + 14) {
    return false;
  }

  return true;
}

export enum SighashFlag {
  DEFAULT = 0,
  ALL = 1,
  NONE = 2,
  SINGLE = 3,
  ANYONECANPAY = 0x80
}

export type SighashValue =
  SighashFlag.DEFAULT |
  SighashFlag.ALL |
  SighashFlag.NONE |
  SighashFlag.SINGLE |
  (SighashFlag.ALL & SighashFlag.ANYONECANPAY) |
  (SighashFlag.NONE & SighashFlag.ANYONECANPAY) |
  (SighashFlag.SINGLE & SighashFlag.ANYONECANPAY) |
  (SighashFlag.ALL & SighashFlag.NONE);

export const SighashLabels: Record<number, string> = {
  '0': 'SIGHASH_DEFAULT',
  '1': 'SIGHASH_ALL',
  '2': 'SIGHASH_NONE',
  '3': 'SIGHASH_SINGLE',
  '129': 'SIGHASH_ALL | ACP',
  '130': 'SIGHASH_NONE | ACP',
  '131': 'SIGHASH_SINGLE | ACP',
};

export interface SigInfo {
  signature: string;
  sighash: SighashValue;
}

export class Sighash {
  static isACP(val: SighashValue): boolean {
    return val >= SighashFlag.ANYONECANPAY;
  }

  static isNone(val: SighashValue): boolean {
    return (val & 0x7F) === SighashFlag.NONE;
  }

  static isSingle(val: SighashValue): boolean {
    return (val & 0x7F) === SighashFlag.SINGLE;
  }

  static isAll(val: SighashValue): boolean {
    return (val & 0x7F) === SighashFlag.ALL;
  }

  static isDefault(val: SighashValue): boolean {
    return val === SighashFlag.DEFAULT;
  }
}

export function decodeSighashFlag(sighash: number): SighashValue {
  if (sighash >= 0 && sighash <= 0x03 || sighash > 0x80 && sighash <= 0x83) {
    return sighash as SighashValue;
  }
  return SighashFlag.DEFAULT;
}

export function extractDERSignaturesWitness(witness: string[]): SigInfo[] {
  if (!witness?.length) {
    return [];
  }

  const signatures: SigInfo[] = [];

  for (const w of witness) {
    if (isCanonicalDERSig(w)) {
      signatures.push({
        signature: w,
        sighash: decodeSighashFlag(parseInt(w.slice(-2), 16)),
      });
    }
  }

  return signatures;
}

export function extractDERSignaturesASM(script_asm: string): SigInfo[] {
  if (!script_asm) {
    return [];
  }

  const signatures: SigInfo[] = [];
  const ops = script_asm.split(' ');

  for (let i = 0; i < ops.length - 1; i++) {
    // Look for OP_PUSHBYTES_N followed by a hex string
    if (ops[i].startsWith('OP_PUSHBYTES_')) {
      const hexData = ops[i + 1];
      if (isCanonicalDERSig(hexData)) {
        const sighash = decodeSighashFlag(parseInt(hexData.slice(-2), 16));
        signatures.push({
          signature: hexData,
          sighash
        });
      }
    }
  }

  return signatures;
}

export function extractSchnorrSignatures(witnesses: string[]): SigInfo[] {
  if (!witnesses?.length) {
    return [];
  }

  const signatures: SigInfo[] = [];

  for (const witness of witnesses) {
    if (witness.length === 130) {
      signatures.push({
        signature: witness,
        sighash: decodeSighashFlag(parseInt(witness.slice(-2), 16)),
      });
    } else if (witness.length === 128) {
      signatures.push({
        signature: witness,
        sighash: SighashFlag.DEFAULT,
      });
    }
  }

  return signatures;
}

export function processInputSignatures(vin: Vin): SigInfo[] {
  const addressType = vin.prevout?.scriptpubkey_type as AddressType;
  let signatures: SigInfo[] = [];
  switch(addressType) {
    case 'p2pk':
    case 'multisig':
    case 'p2pkh':
      signatures = extractDERSignaturesASM(vin.scriptsig_asm);
      break;
    case 'p2sh': {
      if (vin.witness?.length) {
        signatures = extractDERSignaturesWitness(vin.witness || []);
      } else {
        signatures = [...extractDERSignaturesASM(vin.scriptsig_asm), ...extractDERSignaturesASM(vin.inner_redeemscript_asm)];
      }
    } break;
    case 'v0_p2wpkh':
      signatures = extractDERSignaturesWitness(vin.witness || []);
      break;
    case 'v0_p2wsh':
      signatures = extractDERSignaturesWitness(vin.witness || []);
      break;
    case 'v1_p2tr': {
      const taprootInfo = parseTaproot(vin.witness);
      signatures = extractSchnorrSignatures(taprootInfo.stack);
    } break;
    default:
      // non-signed input types?
      break;
  }
  return signatures;
}

/*
 * returns the number of missing signatures, the number of bytes to add to the transaction
 * and whether these should benefit from witness discounting
 * - Add a DER sig     in scriptsig/witness: 71 bytes signature + 1 push or witness size byte = 72 bytes
 * - Add a public key  in scriptsig/witness: 33 bytes pubkey    + 1 push or witness size byte = 34 bytes
 * - Add a Schnorr sig in           witness: 64 bytes signature + 1 witness size byte         = 65 bytes
*/
export function fillUnsignedInput(vin: Vin): { missingSigs: number, bytes: number, addToWitness: boolean } {
  let missingSigs = 0;
  let bytes = 0;
  let addToWitness = false;

  const addressType = vin.prevout?.scriptpubkey_type as AddressType;
  let signatures: SigInfo[] = [];
  let multisig: { m: number, n: number } | null = null;
  switch (addressType) {
    case 'p2pk':
      signatures = extractDERSignaturesASM(vin.scriptsig_asm);
      if (!signatures.length) {
        missingSigs = 1;
        bytes = 72;
      }
      break;
    case 'multisig':
      signatures = extractDERSignaturesASM(vin.scriptsig_asm);
      multisig = parseMultisigScript(vin.prevout.scriptpubkey_asm);
      if (multisig && multisig.m - signatures.length > 0) {
        missingSigs = multisig.m - signatures.length;
        bytes = 72 * missingSigs + 1; // add empty stack item required for OP_CHECKMULTISIG
        const scriptsigLength = vin.scriptsig.length / 2;
        const newLength = scriptsigLength + bytes;
        if (scriptsigLength < 253 && newLength >= 253) {
          bytes += 2; // Increase scriptsig's compact size from 1 to 3 bytes
        }
      }
      break;
    case 'p2pkh':
      signatures = extractDERSignaturesASM(vin.scriptsig_asm);
      if (!signatures.length) {
        missingSigs = 1;
        bytes = 106; // 72 + 34 (sig + public key)
      }
      break;
    case 'p2sh':
      // Check for P2SH multisig
      multisig = parseMultisigScript(vin.inner_redeemscript_asm);
      if (multisig) {
        signatures = extractDERSignaturesASM(vin.scriptsig_asm);
        if (multisig.m - signatures.length > 0) {
          missingSigs = multisig.m - signatures.length;
          bytes = 72 * missingSigs + 1; // empty push required for OP_CHECKMULTISIG
          const scriptsigLength = vin.scriptsig.length / 2;
          const newLength = scriptsigLength + bytes;
          if (scriptsigLength < 253 && newLength >= 253) {
            bytes += 2; // Increase scriptsig's compact size from 1 to 3 bytes
          }
        }
      }

      // P2SH-P2WSH
      if (/OP_0 OP_PUSHBYTES_32 [a-fA-F0-9]{64}/.test(vin.inner_redeemscript_asm) && vin.inner_witnessscript_asm) {
        // Check for P2WSH multisig
        multisig = parseMultisigScript(vin.inner_witnessscript_asm);
        if (multisig) {
          signatures = extractDERSignaturesWitness(vin.witness || []);
          if (multisig.m - signatures.length > 0) {
            missingSigs = multisig.m - signatures.length;
            bytes = 72 * missingSigs + 1; // empty push required for OP_CHECKMULTISIG
            addToWitness = true;
          }
        }
      }

      // P2SH-P2WPKH
      if (/OP_0 OP_PUSHBYTES_20 [a-fA-F0-9]{40}/.test(vin.inner_redeemscript_asm)) {
        signatures = extractDERSignaturesWitness(vin.witness || []);
        if (!signatures.length) {
          missingSigs = 1;
          bytes = 106; // 72 + 34 (sig + public key)
          addToWitness = true;
        }
      }
      break;
    case 'v0_p2wpkh':
      signatures = extractDERSignaturesWitness(vin.witness || []);
      if (!signatures.length) {
        missingSigs = 1;
        bytes = 106; // 72 + 34 (sig + public key)
        addToWitness = true;
      }
      break;
    case 'v0_p2wsh':
      signatures = extractDERSignaturesWitness(vin.witness || []);
      multisig = parseMultisigScript(vin.inner_witnessscript_asm);
      if (multisig) {
        signatures = extractDERSignaturesWitness(vin.witness || []);
        if (multisig.m - signatures.length > 0) {
          missingSigs = multisig.m - signatures.length;
          bytes = 72 * missingSigs + 1; // empty push required for OP_CHECKMULTISIG
          addToWitness = true;
        }
      }
      break;
    case 'v1_p2tr': {
      const taprootInfo = parseTaproot(vin.witness);
      signatures = extractSchnorrSignatures(taprootInfo.stack);
      if (taprootInfo.scriptPath) {
        if (/^OP_PUSHBYTES_32 [a-fA-F0-9]{64} OP_CHECKSIG$/.test(vin.inner_witnessscript_asm)) {
          if (!signatures.length) {
            missingSigs = 1;
            bytes = 65;
            addToWitness = true;
          }
        }

        multisig = parseTapscriptMultisig(vin.inner_witnessscript_asm);
        if (multisig) {
          if (multisig.m - signatures.length > 0) {
            missingSigs = multisig.m - signatures.length;
            bytes = 65 * missingSigs + (multisig.n - multisig.m); // empty witness items for each non-signing keys
            addToWitness = true;
          }
        }

        const unanimousMultisig = parseTapscriptUnanimousMultisig(vin.inner_witnessscript_asm);
        if (unanimousMultisig) {
          if (unanimousMultisig - signatures.length > 0) {
            missingSigs = unanimousMultisig - signatures.length;
            bytes = 65 * missingSigs;
            addToWitness = true;
          }
        }
      } else { // Assume keyspend
        if (!signatures.length) {
          missingSigs = 1;
          bytes = 65;
          addToWitness = true;
        }
      }
    } break;
    default:
      break;
  }
  return { missingSigs, bytes, addToWitness };
}

export function getDustThreshold(scriptpubkey: string): number {
  let dustSize = (scriptpubkey.length / 2);
  dustSize += getVarIntLength(dustSize);
  dustSize += 8;
  dustSize += isWitnessProgram(scriptpubkey) ? 67 : 148;
  return dustSize * DUST_RELAY_TX_FEE;
}

function isDustOutput(value: number, scriptpubkey: string): boolean {
  return value < getDustThreshold(scriptpubkey);
}

/**
 * Validates most standardness rules
 *
 * returns true early if any standardness rule is violated, otherwise false
 * (except for non-mandatory-script-verify-flag and p2sh script evaluation rules which are *not* enforced)
 *
 * As standardness rules change, we'll need to apply the rules in force *at the time* to older blocks.
 * For now, just pull out individual rules into versioned functions where necessary.
 */
export function isNonStandard(tx: Transaction, height?: number, network?: string): boolean {
  // version
  if (isNonStandardVersion(tx, height, network)) {
    return true;
  }

  // tx-size
  if (tx.weight > MAX_STANDARD_TX_WEIGHT) {
    return true;
  }

  // tx-size-small
  if (getNonWitnessSize(tx) < MIN_STANDARD_TX_NONWITNESS_SIZE) {
    return true;
  }

  // bad-txns-too-many-sigops
  if (tx.sigops && tx.sigops > MAX_STANDARD_TX_SIGOPS_COST) {
    return true;
  }

  // legacy sigops
  if (isNonStandardLegacySigops(tx, height, network)) {
    return true;
  }

  // input validation
  for (const vin of tx.vin) {
    if (vin.is_coinbase) {
      // standardness rules don't apply to coinbase transactions
      return false;
    }
    // scriptsig-size
    if ((vin.scriptsig.length / 2) > MAX_STANDARD_SCRIPTSIG_SIZE) {
      return true;
    }
    // scriptsig-not-pushonly
    if (vin.scriptsig_asm) {
      for (const op of vin.scriptsig_asm.split(' ')) {
        if (opcodes[op] && opcodes[op] > opcodes['OP_16']) {
          return true;
        }
      }
    }
    // bad-txns-nonstandard-inputs
    if (vin.prevout?.scriptpubkey_type === 'p2sh') {
      // TODO: evaluate script (https://github.com/bitcoin/bitcoin/blob/1ac627c485a43e50a9a49baddce186ee3ad4daad/src/policy/policy.cpp#L177)
      // countScriptSigops returns the witness-scaled sigops, so divide by 4 before comparison with MAX_P2SH_SIGOPS
      const sigops = (countScriptSigops(vin.inner_redeemscript_asm || '') / 4);
      if (sigops > MAX_P2SH_SIGOPS) {
        return true;
      }
    } else if (['unknown', 'provably_unspendable', 'empty'].includes(vin.prevout?.scriptpubkey_type || '')) {
      return true;
    } else if (vin.prevout?.scriptpubkey_type === 'anchor' && isNonStandardAnchor(vin, height, network)) {
      return true;
    }
    // bad-witness-nonstandard
    if (vin.prevout?.scriptpubkey_type === 'v1_p2tr' && vin.witness?.length) {
      const taprootInfo = parseTaproot(vin.witness);
      // annex is non-standard
      if (taprootInfo.annex) {
        return true;
      }
      if (taprootInfo.scriptPath) {
        // script path spend
        // control block is required
        if (!taprootInfo.controlBlock.length) {
          return false;
        } else {
          // Leaf version must be 0xc0 (aka Tapscript, see BIP 342)
          if (taprootInfo.scriptPath.leafVersion !== 0xc0) {
            return false;
          }
        }
        // remaining witness items (except for the script) must be within MAX_STANDARD_TAPSCRIPT_STACK_ITEM_SIZE limit
        if (taprootInfo.stack.some(v => v.length > 160)) {
          return false;
        }
      }
    }
    // TODO: other bad-witness-nonstandard cases
  }

  // output validation
  let opreturnCount = 0;
  let opreturnBytes = 0;
  for (const vout of tx.vout) {
    // scriptpubkey
    if (['nonstandard', 'provably_unspendable', 'empty'].includes(vout.scriptpubkey_type)) {
      // (non-standard output type)
      return true;
    } else if (vout.scriptpubkey_type === 'unknown') {
      // undefined segwit version/length combinations are actually standard in outputs
      // https://github.com/bitcoin/bitcoin/blob/2c79abc7ad4850e9e3ba32a04c530155cda7f980/src/script/interpreter.cpp#L1950-L1951
      if (vout.scriptpubkey.startsWith('00') || !isWitnessProgram(vout.scriptpubkey)) {
        return true;
      }
    } else if (vout.scriptpubkey_type === 'multisig') {
      if (!DEFAULT_PERMIT_BAREMULTISIG) {
        // bare-multisig
        return true;
      }
      const mOfN = parseMultisigScript(vout.scriptpubkey_asm);
      if (!mOfN || mOfN.n < 1 || mOfN.n > 3 || mOfN.m < 1 || mOfN.m > mOfN.n) {
        // (non-standard bare multisig threshold)
        return true;
      }
    } else if (vout.scriptpubkey_type === 'op_return') {
      opreturnCount++;
      opreturnBytes += vout.scriptpubkey.length / 2;
    }
    // dust
    if (vout.scriptpubkey_type !== 'op_return' && isDustOutput(vout.value, vout.scriptpubkey)) {
      // under minimum output size
      return !isStandardEphemeralDust(tx, height, network);
    }
  }

  // op_return
  if (opreturnCount > 0) {
    if (!isStandardOpReturn(opreturnBytes, opreturnCount, height, network)) {
      return true;
    }
  }

  // TODO: non-mandatory-script-verify-flag

  return false;
}

// Individual versioned standardness rules

const V3_STANDARDNESS_ACTIVATION_HEIGHT = {
  'testnet4': 42_000,
  'testnet': 2_900_000,
  'signet': 211_000,
  '': 863_500,
};
function isNonStandardVersion(tx: Transaction, height?: number, network?: string): boolean {
  let TX_MAX_STANDARD_VERSION = 3;
  if (
    height != null
    && network != null
    && V3_STANDARDNESS_ACTIVATION_HEIGHT[network]
    && height <= V3_STANDARDNESS_ACTIVATION_HEIGHT[network]
  ) {
    // V3 transactions were non-standard to spend before v28.x (scheduled for 2024/09/30 https://github.com/bitcoin/bitcoin/issues/29891)
    TX_MAX_STANDARD_VERSION = 2;
  }

  if (tx.version > TX_MAX_STANDARD_VERSION) {
    return true;
  }
  return false;
}

const ANCHOR_STANDARDNESS_ACTIVATION_HEIGHT = {
  'testnet4': 42_000,
  'testnet': 2_900_000,
  'signet': 211_000,
  '': 863_500,
};
function isNonStandardAnchor(vin: Vin, height?: number, network?: string): boolean {
  if (
    height != null
    && network != null
    && ANCHOR_STANDARDNESS_ACTIVATION_HEIGHT[network]
    && height <= ANCHOR_STANDARDNESS_ACTIVATION_HEIGHT[network]
    && vin.prevout?.scriptpubkey === '51024e73'
  ) {
    // anchor outputs were non-standard to spend before v28.x (scheduled for 2024/09/30 https://github.com/bitcoin/bitcoin/issues/29891)
    return true;
  }
  return false;
}

// Ephemeral dust is a new concept that allows a single dust output in a transaction, provided the transaction is zero fee
const EPHEMERAL_DUST_STANDARDNESS_ACTIVATION_HEIGHT = {
  'testnet4': 90_500,
  'testnet': 4_550_000,
  'signet': 260_000,
  '': 905_000,
};
function isStandardEphemeralDust(tx: Transaction, height?: number, network?: string): boolean {
  if (
    tx.fee === 0
    && (height == null || (
      EPHEMERAL_DUST_STANDARDNESS_ACTIVATION_HEIGHT[network]
      && height >= EPHEMERAL_DUST_STANDARDNESS_ACTIVATION_HEIGHT[network]
    ))
  ) {
    return true;
  }
  return false;
}

// OP_RETURN size & count limits were lifted in v28.3/v29.2/v30.0
const OP_RETURN_STANDARDNESS_ACTIVATION_HEIGHT = {
  'testnet4': 108_000,
  'testnet': 4_750_000,
  'signet': 276_500,
  '': 921_000,
};
const MAX_DATACARRIER_BYTES = 83;
function isStandardOpReturn(bytes: number, outputs: number,height?: number, network?: string): boolean {
  if (
    (height == null || (
      OP_RETURN_STANDARDNESS_ACTIVATION_HEIGHT[network]
      && height >= OP_RETURN_STANDARDNESS_ACTIVATION_HEIGHT[network]
    )) // limits lifted
    || // OR
    (bytes <= MAX_DATACARRIER_BYTES && outputs <= 1) // below old limits
  ) {
    return true;
  }
  return false;
}

// New legacy sigops limit started to be enforced in v30.0
const LEGACY_SIGOPS_STANDARDNESS_ACTIVATION_HEIGHT = {
  'testnet4': 108_000,
  'testnet': 4_750_000,
  'signet': 276_500,
  '': 921_000,
};
function isNonStandardLegacySigops(tx: Transaction, height?: number, network?: string): boolean {
  if (
    height == null || (
      LEGACY_SIGOPS_STANDARDNESS_ACTIVATION_HEIGHT[network]
      && height >= LEGACY_SIGOPS_STANDARDNESS_ACTIVATION_HEIGHT[network]
    )
  ) {
    if (!checkSigopsBIP54(tx, MAX_TX_LEGACY_SIGOPS)) {
      return true;
    }
  }
  return false;
}

// A witness program is any valid scriptpubkey that consists of a 1-byte push opcode
// followed by a data push between 2 and 40 bytes.
// https://github.com/bitcoin/bitcoin/blob/2c79abc7ad4850e9e3ba32a04c530155cda7f980/src/script/script.cpp#L224-L240
function isWitnessProgram(scriptpubkey: string): false | { version: number, program: string } {
  if (scriptpubkey.length < 8 || scriptpubkey.length > 84) {
    return false;
  }
  const version = parseInt(scriptpubkey.slice(0,2), 16);
  if (version !== 0 && version < 0x51 || version > 0x60) {
      return false;
  }
  const push = parseInt(scriptpubkey.slice(2,4), 16);
  if (push + 2 === (scriptpubkey.length / 2)) {
    return {
      version: version ? version - 0x50 : 0,
      program: scriptpubkey.slice(4),
    };
  }
  return false;
}

export function getNonWitnessSize(tx: Transaction): number {
  let weight = tx.weight;
  let hasWitness = false;
  for (const vin of tx.vin) {
    if (vin.witness?.length) {
      hasWitness = true;
      // witness count
      weight -= getVarIntLength(vin.witness.length);
      for (const witness of vin.witness) {
        // witness item size + content
        weight -= getVarIntLength(witness.length / 2) + (witness.length / 2);
      }
    }
  }
  if (hasWitness) {
    // marker & segwit flag
    weight -= 2;
  }
  return Math.ceil(weight / 4);
}

export function setSegwitSighashFlags(flags: bigint, witness: string[]): bigint {
  for (const w of witness) {
    if (isCanonicalDERSig(w)) {
      flags |= setSighashFlags(flags, w);
    }
  }
  return flags;
}

export function setLegacySighashFlags(flags: bigint, scriptsig_asm: string): bigint {
  for (const item of scriptsig_asm.split(' ')) {
    // skip op_codes
    if (item.startsWith('OP_')) {
      continue;
    }
    // check pushed data
    if (isCanonicalDERSig(item)) {
      flags |= setSighashFlags(flags, item);
    }
  }
  return flags;
}

export function setSighashFlags(flags: bigint, signature: string): bigint {
  switch(signature.slice(-2)) {
    case '01': return flags | TransactionFlags.sighash_all;
    case '02': return flags | TransactionFlags.sighash_none;
    case '03': return flags | TransactionFlags.sighash_single;
    case '81': return flags | TransactionFlags.sighash_all | TransactionFlags.sighash_acp;
    case '82': return flags | TransactionFlags.sighash_none | TransactionFlags.sighash_acp;
    case '83': return flags | TransactionFlags.sighash_single | TransactionFlags.sighash_acp;
    default: return flags | TransactionFlags.sighash_default; // taproot only
  }
}

export function isBurnKey(pubkey: string): boolean {
  return [
    '022222222222222222222222222222222222222222222222222222222222222222',
    '033333333333333333333333333333333333333333333333333333333333333333',
    '020202020202020202020202020202020202020202020202020202020202020202',
    '030303030303030303030303030303030303030303030303030303030303030303',
  ].includes(pubkey);
}

export function getTransactionFlags(tx: Transaction, cpfpInfo?: CpfpInfo, replacement?: boolean, height?: number, network?: string): bigint {
  let flags = tx.flags ? BigInt(tx.flags) : 0n;

  // Update variable flags (CPFP, RBF)
  if (cpfpInfo) {
    if (cpfpInfo.ancestors.length) {
      flags |= TransactionFlags.cpfp_child;
    }
    if (cpfpInfo.descendants?.length) {
      flags |= TransactionFlags.cpfp_parent;
    }
  }
  if (replacement) {
    flags |= TransactionFlags.replacement;
  }

  // Already processed static flags, no need to do it again
  if (tx.flags) {
    return flags;
  }

  // Process static flags
  if (tx.version === 1) {
    flags |= TransactionFlags.v1;
  } else if (tx.version === 2) {
    flags |= TransactionFlags.v2;
  } else if (tx.version === 3) {
    flags |= TransactionFlags.v3;
  }
  const reusedInputAddresses: { [address: string ]: number } = {};
  const reusedOutputAddresses: { [address: string ]: number } = {};
  const inValues = {};
  const outValues = {};
  let rbf = false;
  for (const vin of tx.vin) {
    if (vin.sequence < 0xfffffffe) {
      rbf = true;
    }
    switch (vin.prevout?.scriptpubkey_type) {
      case 'p2pk': flags |= TransactionFlags.p2pk; break;
      case 'multisig': flags |= TransactionFlags.p2ms; break;
      case 'p2pkh': flags |= TransactionFlags.p2pkh; break;
      case 'p2sh': flags |= TransactionFlags.p2sh; break;
      case 'v0_p2wpkh': flags |= TransactionFlags.p2wpkh; break;
      case 'v0_p2wsh': flags |= TransactionFlags.p2wsh; break;
      case 'v1_p2tr': {
        flags |= TransactionFlags.p2tr;
        // every valid taproot input has at least one witness item, however transactions
        // created before taproot activation don't need to have any witness data
        // (see transaction b10c007c60e14f9d087e0291d4d0c7869697c6681d979c6639dbd960792b4d41)
        if (vin.witness?.length) {
          const taprootInfo = parseTaproot(vin.witness);
          if (taprootInfo.scriptPath) {
            // the script itself is the second-to-last witness item, not counting the annex
            const asm = vin.inner_witnessscript_asm;
            // inscriptions smuggle data within an 'OP_0 OP_IF ... OP_ENDIF' envelope
            if (asm?.includes('OP_0 OP_IF')) {
              flags |= TransactionFlags.inscription;
            }
          }
          if (taprootInfo.annex) {
            flags |= TransactionFlags.annex;
          }
        }
      } break;
    }

    // sighash flags
    if (vin.prevout?.scriptpubkey_type === 'v1_p2tr') {
      flags |= setSchnorrSighashFlags(flags, vin.witness);
    } else if (vin.witness) {
      flags |= setSegwitSighashFlags(flags, vin.witness);
    } else if (vin.scriptsig?.length) {
      flags |= setLegacySighashFlags(flags, vin.scriptsig_asm);
    }

    if (vin.prevout?.scriptpubkey_address) {
      reusedInputAddresses[vin.prevout?.scriptpubkey_address] = (reusedInputAddresses[vin.prevout?.scriptpubkey_address] || 0) + 1;
    }
    inValues[vin.prevout?.value || Math.random()] = (inValues[vin.prevout?.value || Math.random()] || 0) + 1;
  }
  if (rbf) {
    flags |= TransactionFlags.rbf;
  } else {
    flags |= TransactionFlags.no_rbf;
  }
  let hasFakePubkey = false;
  let P2WSHCount = 0;
  let olgaSize = 0;
  for (const vout of tx.vout) {
    switch (vout.scriptpubkey_type) {
      case 'p2pk': {
        flags |= TransactionFlags.p2pk;
        // detect fake pubkey (i.e. not a valid DER point on the secp256k1 curve)
        hasFakePubkey = hasFakePubkey || !isPoint(vout.scriptpubkey?.slice(2, -2));
      } break;
      case 'multisig': {
        flags |= TransactionFlags.p2ms;
        // detect fake pubkeys (i.e. not valid DER points on the secp256k1 curve)
        const asm = vout.scriptpubkey_asm;
        for (const key of (asm?.split(' ') || [])) {
          if (!hasFakePubkey && !key.startsWith('OP_')) {
            hasFakePubkey = hasFakePubkey || isBurnKey(key) || !isPoint(key);
          }
        }
      } break;
      case 'p2pkh': flags |= TransactionFlags.p2pkh; break;
      case 'p2sh': flags |= TransactionFlags.p2sh; break;
      case 'v0_p2wpkh': flags |= TransactionFlags.p2wpkh; break;
      case 'v0_p2wsh': flags |= TransactionFlags.p2wsh; break;
      case 'v1_p2tr': flags |= TransactionFlags.p2tr; break;
      case 'op_return': flags |= TransactionFlags.op_return; break;
    }
    if (vout.scriptpubkey_address) {
      reusedOutputAddresses[vout.scriptpubkey_address] = (reusedOutputAddresses[vout.scriptpubkey_address] || 0) + 1;
    }
    if (vout.scriptpubkey_type === 'v0_p2wsh') {
      if (!P2WSHCount) {
        olgaSize = parseInt(vout.scriptpubkey.slice(4, 8), 16);
      }
      P2WSHCount++;
      if (P2WSHCount === Math.ceil((olgaSize + 2) / 32)) {
        const nullBytes = (P2WSHCount * 32) - olgaSize - 2;
        if (vout.scriptpubkey.endsWith(''.padEnd(nullBytes * 2, '0'))) {
          flags |= TransactionFlags.fake_scripthash;
        }
      }
    } else {
      P2WSHCount = 0;
    }
    outValues[vout.value || Math.random()] = (outValues[vout.value || Math.random()] || 0) + 1;
  }
  if (hasFakePubkey) {
    flags |= TransactionFlags.fake_pubkey;
  }

  // fast but bad heuristic to detect possible coinjoins
  // (at least 5 inputs and 5 outputs, less than half of which are unique amounts, with no address reuse)
  const hasCompleteVin = Array.isArray(tx.vin) && tx.vin.length > 0;
  const hasCompleteVout = Array.isArray(tx.vout) && tx.vout.length > 0;
  const hasAllPrevouts =
    hasCompleteVin &&
    tx.vin.every((v) => v?.is_coinbase || (v?.prevout != null && typeof v.prevout.value === 'number'));
  const addressReuse = Object.keys(reusedOutputAddresses).reduce((acc, key) => Math.max(acc, (reusedInputAddresses[key] || 0) + (reusedOutputAddresses[key] || 0)), 0) > 1;
  if (hasCompleteVin && hasCompleteVout && hasAllPrevouts) {
    if (!addressReuse && tx.vin.length >= 5 && tx.vout.length >= 5 && (Object.keys(inValues).length + Object.keys(outValues).length) <= (tx.vin.length + tx.vout.length) / 2 ) {
      flags |= TransactionFlags.coinjoin;
    }
    // more than 5:1 input:output ratio (never divide by 0 when vout is empty/missing!)
    if (tx.vin.length / tx.vout.length >= 5) {
      flags |= TransactionFlags.consolidation;
    }
    // less than 1:5 input:output ratio
    if (tx.vin.length / tx.vout.length <= 0.2) {
      flags |= TransactionFlags.batch_payout;
    }
  }

  if (isNonStandard(tx, height, network)) {
    flags |= TransactionFlags.nonstandard;
  }

  return flags;
}

export function getUnacceleratedFeeRate(tx: Transaction, accelerated: boolean): number {
  if (accelerated) {
    let ancestorVsize = tx.weight / 4;
    let ancestorFee = tx.fee;
    for (const ancestor of tx.ancestors || []) {
      ancestorVsize += (ancestor.weight / 4);
      ancestorFee += ancestor.fee;
    }
    return Math.min(tx.fee / (tx.weight / 4), (ancestorFee / ancestorVsize));
  } else {
    return tx.effectiveFeePerVsize;
  }
}

// Adapted from mempool backend https://github.com/mempool/mempool/blob/14e49126c3ca8416a8d7ad134a95c5e090324d69/backend/src/api/transaction-utils.ts#L254
// Converts hex bitcoin script to ASM
export function convertScriptSigAsm(hex: string): string {

  const buf = new Uint8Array(hex.length / 2);
  for (let i = 0; i < buf.length; i++) {
    buf[i] = parseInt(hex.substr(i * 2, 2), 16);
  }

  const b = [];
  let i = 0;

  while (i < buf.length) {
    const op = buf[i];
    if (op >= 0x01 && op <= 0x4e) {
      i++;
      let push;
      if (op === 0x4c) {
        push = buf[i];
        b.push('OP_PUSHDATA1');
        i += 1;
      } else if (op === 0x4d) {
        push = buf[i] | (buf[i + 1] << 8);
        b.push('OP_PUSHDATA2');
        i += 2;
      } else if (op === 0x4e) {
        push = buf[i] | (buf[i + 1] << 8) | (buf[i + 2] << 16) | (buf[i + 3] << 24);
        b.push('OP_PUSHDATA4');
        i += 4;
      } else {
        push = op;
        b.push('OP_PUSHBYTES_' + push);
      }

      const data = buf.slice(i, i + push);
      if (data.length !== push) {
        break;
      }

      b.push(uint8ArrayToHexString(data));
      i += data.length;
    } else {
      if (op === 0x00) {
        b.push('OP_0');
      } else if (op === 0x4f) {
        b.push('OP_PUSHNUM_NEG1');
      } else if (op === 0xb1) {
        b.push('OP_CLTV');
      } else if (op === 0xb2) {
        b.push('OP_CSV');
      } else if (op === 0xba) {
        b.push('OP_CHECKSIGADD');
      } else {
        const opcode = opcodes[op];
        if (opcode) {
          b.push(opcode);
        } else {
          b.push('OP_RETURN_' + op);
        }
      }
      i += 1;
    }
  }

  return b.join(' ');
}

// Copied from mempool backend https://github.com/mempool/mempool/blob/14e49126c3ca8416a8d7ad134a95c5e090324d69/backend/src/api/transaction-utils.ts#L327
/**
 * This function must only be called when we know the witness we are parsing
 * is a taproot witness.
 * @param witness An array of hex strings that represents the witness stack of
 *                the input.
 * @returns null if the witness is not a script spend, and the hex string of
 *          the script item if it is a script spend.
 */
function witnessToP2TRScript(witness: string[]): string | null {
  if (witness.length < 2) {return null;}
  // Note: see BIP341 for parsing details of witness stack

  // If there are at least two witness elements, and the first byte of the
  // last element is 0x50, this last element is called annex a and
  // is removed from the witness stack.
  const hasAnnex = witness[witness.length - 1].substring(0, 2) === '50';
  // If there are at least two witness elements left, script path spending is used.
  // Call the second-to-last stack element s, the script.
  // (Note: this phrasing from BIP341 assumes we've *removed* the annex from the stack)
  if (hasAnnex && witness.length < 3) {return null;}
  const positionOfScript = hasAnnex ? witness.length - 3 : witness.length - 2;
  return witness[positionOfScript];
}

// Copied from mempool backend https://github.com/mempool/mempool/blob/14e49126c3ca8416a8d7ad134a95c5e090324d69/backend/src/api/transaction-utils.ts#L227
// Fills inner_redeemscript_asm and inner_witnessscript_asm fields of fetched prevouts for decoded transactions
export function addInnerScriptsToVin(vin: Vin): void {
  if (!vin.prevout) {
    return;
  }

  if (vin.prevout.scriptpubkey_type === 'p2sh') {
    const redeemScript = vin.scriptsig_asm.split(' ').reverse()[0];
    vin.inner_redeemscript_asm = convertScriptSigAsm(redeemScript);
    if (vin.witness && vin.witness.length > 2) {
      const witnessScript = vin.witness[vin.witness.length - 1];
      vin.inner_witnessscript_asm = convertScriptSigAsm(witnessScript);
    }
  }

  if (vin.prevout.scriptpubkey_type === 'v0_p2wsh' && vin.witness) {
    const witnessScript = vin.witness[vin.witness.length - 1];
    vin.inner_witnessscript_asm = convertScriptSigAsm(witnessScript);
  }

  if (vin.prevout.scriptpubkey_type === 'v1_p2tr' && vin.witness) {
    const witnessScript = witnessToP2TRScript(vin.witness);
    if (witnessScript !== null) {
      vin.inner_witnessscript_asm = convertScriptSigAsm(witnessScript);
    }
  }
}

// Copied from mempool backend https://github.com/mempool/mempool/blob/14e49126c3ca8416a8d7ad134a95c5e090324d69/backend/src/api/transaction-utils.ts#L177
export function countSigops(transaction: Transaction): number {
  let sigops = 0;

  for (const input of transaction.vin) {
    if (input.scriptsig_asm) {
      sigops += countScriptSigops(input.scriptsig_asm, true);
    }
    if (input.prevout) {
      switch (true) {
        case input.prevout.scriptpubkey_type === 'p2sh' && input.witness?.length === 2 && input.scriptsig && input.scriptsig.startsWith('160014'):
        case input.prevout.scriptpubkey_type === 'v0_p2wpkh':
          sigops += 1;
          break;

        case input.prevout?.scriptpubkey_type === 'p2sh' && input.witness?.length && input.scriptsig && input.scriptsig.startsWith('220020'):
        case input.prevout.scriptpubkey_type === 'v0_p2wsh':
          if (input.witness?.length) {
            sigops += countScriptSigops(convertScriptSigAsm(input.witness[input.witness.length - 1]), false, true);
          }
          break;

        case input.prevout.scriptpubkey_type === 'p2sh':
          if (input.inner_redeemscript_asm) {
            sigops += countScriptSigops(input.inner_redeemscript_asm);
          }
          break;
      }
    }
  }

  for (const output of transaction.vout) {
    if (output.scriptpubkey_asm) {
      sigops += countScriptSigops(output.scriptpubkey_asm, true);
    }
  }

  return sigops;
}

/**
 * see https://github.com/bitcoin/bitcoin/blob/25c45bb0d0bd6618ec9296a1a43605657124e5de/src/policy/policy.cpp#L166-L193
 * returns true if the transactions is permitted under bip54 sigops rules
 *
 * "Unlike the existing block wide sigop limit which counts sigops present in the block
 * itself (including the scriptPubKey which is not executed until spending later), BIP54
 * counts sigops in the block where they are potentially executed (only).
 * This means sigops in the spent scriptPubKey count toward the limit.
 * `fAccurate` means correctly accounting sigops for CHECKMULTISIGs(VERIFY) with 16 pubkeys
 * or fewer. This method of accounting was introduced by BIP16, and BIP54 reuses it.
 * The GetSigOpCount call on the previous scriptPubKey counts both bare and P2SH sigops."
 */
function checkSigopsBIP54(tx: Transaction, limit: number = MAX_TX_LEGACY_SIGOPS): boolean {
  let sigops = 0;
  for (const input of tx.vin) {
    if (input.scriptsig_asm) {
      sigops += countScriptSigops(input.scriptsig_asm);
    }
    if (input.prevout) {
      // P2SH redeem script
      if (input.prevout.scriptpubkey_type === 'p2sh' && input.inner_redeemscript_asm) {
        sigops += countScriptSigops(input.inner_redeemscript_asm);
      } else {
        // prevout scriptpubkey
        sigops += countScriptSigops(input.prevout.scriptpubkey_asm);
      }
    }

    if (sigops > limit) {
      return false;
    }
  }
  return true;
}

// Helper functions
export function uint8ArrayToHexString(uint8Array: Uint8Array): string {
  return Array.from(uint8Array).map(byte => byte.toString(16).padStart(2, '0')).join('');
}

// Inversed the opcodes object from https://github.com/mempool/mempool/blob/14e49126c3ca8416a8d7ad134a95c5e090324d69/backend/src/utils/bitcoin-script.ts#L1
const opcodes = {
  0: 'OP_0',
  76: 'OP_PUSHDATA1',
  77: 'OP_PUSHDATA2',
  78: 'OP_PUSHDATA4',
  79: 'OP_PUSHNUM_NEG1',
  80: 'OP_RESERVED',
  81: 'OP_PUSHNUM_1',
  82: 'OP_PUSHNUM_2',
  83: 'OP_PUSHNUM_3',
  84: 'OP_PUSHNUM_4',
  85: 'OP_PUSHNUM_5',
  86: 'OP_PUSHNUM_6',
  87: 'OP_PUSHNUM_7',
  88: 'OP_PUSHNUM_8',
  89: 'OP_PUSHNUM_9',
  90: 'OP_PUSHNUM_10',
  91: 'OP_PUSHNUM_11',
  92: 'OP_PUSHNUM_12',
  93: 'OP_PUSHNUM_13',
  94: 'OP_PUSHNUM_14',
  95: 'OP_PUSHNUM_15',
  96: 'OP_PUSHNUM_16',
  97: 'OP_NOP',
  98: 'OP_VER',
  99: 'OP_IF',
  100: 'OP_NOTIF',
  101: 'OP_VERIF',
  102: 'OP_VERNOTIF',
  103: 'OP_ELSE',
  104: 'OP_ENDIF',
  105: 'OP_VERIFY',
  106: 'OP_RETURN',
  107: 'OP_TOALTSTACK',
  108: 'OP_FROMALTSTACK',
  109: 'OP_2DROP',
  110: 'OP_2DUP',
  111: 'OP_3DUP',
  112: 'OP_2OVER',
  113: 'OP_2ROT',
  114: 'OP_2SWAP',
  115: 'OP_IFDUP',
  116: 'OP_DEPTH',
  117: 'OP_DROP',
  118: 'OP_DUP',
  119: 'OP_NIP',
  120: 'OP_OVER',
  121: 'OP_PICK',
  122: 'OP_ROLL',
  123: 'OP_ROT',
  124: 'OP_SWAP',
  125: 'OP_TUCK',
  126: 'OP_CAT',
  127: 'OP_SUBSTR',
  128: 'OP_LEFT',
  129: 'OP_RIGHT',
  130: 'OP_SIZE',
  131: 'OP_INVERT',
  132: 'OP_AND',
  133: 'OP_OR',
  134: 'OP_XOR',
  135: 'OP_EQUAL',
  136: 'OP_EQUALVERIFY',
  137: 'OP_RESERVED1',
  138: 'OP_RESERVED2',
  139: 'OP_1ADD',
  140: 'OP_1SUB',
  141: 'OP_2MUL',
  142: 'OP_2DIV',
  143: 'OP_NEGATE',
  144: 'OP_ABS',
  145: 'OP_NOT',
  146: 'OP_0NOTEQUAL',
  147: 'OP_ADD',
  148: 'OP_SUB',
  149: 'OP_MUL',
  150: 'OP_DIV',
  151: 'OP_MOD',
  152: 'OP_LSHIFT',
  153: 'OP_RSHIFT',
  154: 'OP_BOOLAND',
  155: 'OP_BOOLOR',
  156: 'OP_NUMEQUAL',
  157: 'OP_NUMEQUALVERIFY',
  158: 'OP_NUMNOTEQUAL',
  159: 'OP_LESSTHAN',
  160: 'OP_GREATERTHAN',
  161: 'OP_LESSTHANOREQUAL',
  162: 'OP_GREATERTHANOREQUAL',
  163: 'OP_MIN',
  164: 'OP_MAX',
  165: 'OP_WITHIN',
  166: 'OP_RIPEMD160',
  167: 'OP_SHA1',
  168: 'OP_SHA256',
  169: 'OP_HASH160',
  170: 'OP_HASH256',
  171: 'OP_CODESEPARATOR',
  172: 'OP_CHECKSIG',
  173: 'OP_CHECKSIGVERIFY',
  174: 'OP_CHECKMULTISIG',
  175: 'OP_CHECKMULTISIGVERIFY',
  176: 'OP_NOP1',
  177: 'OP_CHECKLOCKTIMEVERIFY',
  178: 'OP_CHECKSEQUENCEVERIFY',
  179: 'OP_NOP4',
  180: 'OP_NOP5',
  181: 'OP_NOP6',
  182: 'OP_NOP7',
  183: 'OP_NOP8',
  184: 'OP_NOP9',
  185: 'OP_NOP10',
  186: 'OP_CHECKSIGADD',
  253: 'OP_PUBKEYHASH',
  254: 'OP_PUBKEY',
  255: 'OP_INVALIDOPCODE',
};

export interface ParsedTaproot {
  keyPath: boolean;
  scriptPath?: {
    leafVersion: number;
    parity: number;
    script: string;
    simplicityScript?: string; // liquid only
    merkleBranches: string[];
    internalKey: string;
    isNUMS?: boolean;
  }
  stack: string[]; // witness items excluding annex, script, control block
  annex?: string;
  controlBlock?: string;
  annexIndex?: number;
  controlBlockIndex?: number;
  scriptIndex?: number;
}

/**
 * Parse out the different parts of a taproot spend from a p2tr witness
 * if present, `witness` MUST be a valid p2tr witness stack, otherwise the result will be garbage
 * otherwise assume this is an unsigned input from a non finalized PSBT
 */
export function parseTaproot(witness: string[]): ParsedTaproot | null {
  if (!witness?.length) {
    return { keyPath: true, stack: [] };
  }
  const parsed: ParsedTaproot = {
    keyPath: true,
    stack: witness.slice(0, 1), // assume keyspend for now
  };
  const hasAnnex = witness.length > 1 && witness[witness.length - 1].startsWith('50');
  if (hasAnnex) {
    parsed.annexIndex = witness.length - 1;
    parsed.annex = witness[parsed.annexIndex];
  }
  if (witness.length > (hasAnnex ? 2 : 1)) {
    parsed.keyPath = false;
    parsed.controlBlockIndex = witness.length - (hasAnnex ? 2 : 1);
    parsed.scriptIndex = witness.length - (hasAnnex ? 3 : 2);
    // control block is the last non-annex element
    parsed.controlBlock = witness[parsed.controlBlockIndex];
    const leafVersionParity = parseInt(parsed.controlBlock.slice(0, 2), 16);
    const internalKey = parsed.controlBlock.slice(2, 66);
    parsed.scriptPath = {
      // script is the second last non-annex element
      script: witness[parsed.scriptIndex],
      // first two bytes are the leaf version & parity bit
      leafVersion: leafVersionParity & 0xfe,
      parity: leafVersionParity & 0x01,
      internalKey: internalKey,
      isNUMS: isInternalKeyNUMS(internalKey),
      merkleBranches: [],
    };
    for (let i = 66; (i + 64) <= parsed.controlBlock.length; i += 64) {
      parsed.scriptPath.merkleBranches.push(parsed.controlBlock.slice(i, i + 64));
    }
    // remaining items are the initial stack
    parsed.stack = witness.slice(0, (hasAnnex ? -3 : -2));

    if (parsed.scriptPath.leafVersion === 0xbe) {
      // override script stuff for simplicity
      parsed.scriptIndex = 1;
      parsed.scriptPath.simplicityScript = witness[parsed.scriptIndex];
    }
  }
  return parsed;
}

export function isInternalKeyNUMS(internalKey: string): boolean {
  return internalKey === TAPROOT_NUMS_INTERNAL_KEY;
}
