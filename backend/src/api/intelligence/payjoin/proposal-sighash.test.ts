import { Psbt, payments, Transaction } from 'bitcoinjs-lib';
import * as ecc from 'tiny-secp256k1';
import { payjoinService } from './payjoin.service';
import { asksForOpenSignature, hasOpenSignature } from './signature-types';

const senderKey = Buffer.alloc(32, 1), receiverKey = Buffer.alloc(32, 2);
const signer = (key: Buffer) => ({ publicKey: Buffer.from(ecc.pointFromScalar(key)!), sign: (hash: Buffer) => Buffer.from(ecc.sign(hash, key)) });
const sender = signer(senderKey), receiver = signer(receiverKey);
const senderScript = payments.p2wpkh({ pubkey: sender.publicKey }).output!, receiverScript = payments.p2wpkh({ pubkey: receiver.publicKey }).output!;

/** A proposal that is right in every other respect; the receiver only asks the sender for another kind of signature. */
function request(sighashType?: number) {
  const original = new Psbt().addInput({ hash: '11'.repeat(32), index: 0, witnessUtxo: { value: 100000, script: senderScript } })
    .addOutput({ script: receiverScript, value: 60000 }).addOutput({ script: senderScript, value: 39000 });
  original.signInput(0, sender).finalizeAllInputs();
  const proposal = new Psbt().addInput({ hash: '11'.repeat(32), index: 0, ...(sighashType === undefined ? {} : { sighashType }) })
    .addInput({ hash: '22'.repeat(32), index: 0, witnessUtxo: { value: 25000, script: receiverScript } })
    .addOutput({ script: receiverScript, value: 84500 }).addOutput({ script: senderScript, value: 39000 });
  proposal.signInput(1, receiver).finalizeInput(1);
  return { original_psbt: original.toBase64(), proposal_psbt: proposal.toBase64() };
}

describe('a receiver who asks for a signature that leaves the outputs open', () => {
  it.each([['NONE', 0x02], ['SINGLE', 0x03], ['ALL and ANYONECANPAY', 0x81], ['NONE and ANYONECANPAY', 0x82], ['SINGLE and ANYONECANPAY', 0x83], ['an undefined type', 0x50]])(
    'is refused with a warning: %s', (_name, type) => {
      const result = payjoinService.analyzeProposal(request(type));
      expect(result).toMatchObject({ psbt_envelope_checks_passed: false, is_valid: false });
      expect(result.validation_messages.join(' ')).toMatch(/Do not sign/);
    });
  it.each([['no type', undefined], ['ALL', 0x01]])('and nothing changes for %s', (_name, type) => {
    expect(payjoinService.analyzeProposal(request(type))).toMatchObject({ structural_checks_passed: true, psbt_envelope_checks_passed: true, is_valid: null });
  });
});

const TAPROOT = '5120' + '11'.repeat(32), WITNESS = senderScript.toString('hex');
it('takes the Taproot default only from a Taproot coin', () => {
  expect([asksForOpenSignature(0, TAPROOT), asksForOpenSignature(0, WITNESS), asksForOpenSignature(0, null)]).toEqual([false, true, true]);
  expect(asksForOpenSignature(2, TAPROOT)).toBe(true);
});

describe('a finished signature that leaves something open is found', () => {
  const types: Array<[number, boolean]> = [[0x01, false], [0x02, true], [0x03, true], [0x81, true], [0x82, true], [0x83, true]];
  const spend = (script: Buffer, sighashType: number) => {
    const psbt = new Psbt().addInput({ hash: '11'.repeat(32), index: 0, sighashType, witnessUtxo: { value: 100000, script } })
      .addOutput({ script: receiverScript, value: 90000 });
    psbt.signInput(0, sender, [sighashType]); return psbt;
  };
  it.each(types)('in a segwit input, type %i', (type, open) => {
    const psbt = spend(senderScript, type); const witness = [psbt.data.inputs[0].partialSig![0].signature, sender.publicKey];
    psbt.finalizeAllInputs(); expect(hasOpenSignature(psbt.data.inputs[0], witness, WITNESS)).toBe(open);
  });
  it.each(types)('in a legacy input, type %i', (type, open) => {
    const script = payments.p2pkh({ pubkey: sender.publicKey }).output!; const previous = new Transaction(); previous.addInput(Buffer.alloc(32, 3), 0); previous.addOutput(script, 100000);
    const psbt = new Psbt().addInput({ hash: previous.getId(), index: 0, sighashType: type, nonWitnessUtxo: previous.toBuffer() }).addOutput({ script: receiverScript, value: 90000 });
    psbt.signInput(0, sender, [type]).finalizeAllInputs(); expect(hasOpenSignature(psbt.data.inputs[0], [], script.toString('hex'))).toBe(open);
  });
  it('in a Taproot input, by key and by script, with and without annex', () => {
    const plain = Buffer.alloc(64, 7), typed = (type: number) => Buffer.concat([plain, Buffer.from([type])]);
    const annex = Buffer.from([0x50, 1]), script = Buffer.from([0x51]), control = Buffer.alloc(65, 0xc0);
    const open = (...witness: Buffer[]) => hasOpenSignature({}, witness, TAPROOT);
    expect([open(plain), open(typed(1)), open(plain, annex), open(plain, script, control), open(script, control, annex)]).toEqual([false, false, false, false, false]);
    expect([open(typed(2)), open(typed(0x83), annex), open(typed(3), script, control), open(plain, typed(0x82), script, control, annex)]).toEqual([true, true, true, true]);
  });
});

it('lists no wallet that cannot send or receive Payjoins safely today', () => {
  const list = payjoinService.getCompatibility();
  expect(list.map(entry => entry.software)).toEqual(['Sparrow Wallet']); expect(list[0].role).toBe('sender');
  expect(list[0].notes).toMatch(/Do not use JoinMarket to send Payjoins/);
});
