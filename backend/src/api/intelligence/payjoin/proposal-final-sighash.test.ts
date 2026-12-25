import { Psbt, payments } from 'bitcoinjs-lib';
import * as ecc from 'tiny-secp256k1';

// The script engine is right to call these signatures valid: they are valid for any outputs.
jest.mock('../workbench/transaction-script-verifier', () => ({
  verifyTransactionScripts: jest.fn(async (contexts: unknown[]) => ({ engine: 'test', results: contexts.map(() => ({ script_valid: true })) })) }));
const call = jest.fn();
jest.mock('../workbench/workbench-core', () => ({ ownedWorkbenchCore: { call: (...args: unknown[]) => call(...args) } }));
import { verifyFinalProposal } from './proposal-signatures';

const signer = (fill: number) => ({ publicKey: Buffer.from(ecc.pointFromScalar(Buffer.alloc(32, fill))!), sign: (hash: Buffer) => Buffer.from(ecc.sign(hash, Buffer.alloc(32, fill))) });
const sender = signer(1), receiver = signer(2);
const senderScript = payments.p2wpkh({ pubkey: sender.publicKey }).output!, receiverScript = payments.p2wpkh({ pubkey: receiver.publicKey }).output!;
const unsigned = (senderType: number, receiverType: number) => new Psbt()
  .addInput({ hash: '11'.repeat(32), index: 0, sighashType: senderType, witnessUtxo: { value: 100000, script: senderScript } })
  .addInput({ hash: '22'.repeat(32), index: 0, sighashType: receiverType, witnessUtxo: { value: 25000, script: receiverScript } })
  .addOutput({ script: receiverScript, value: 84500 }).addOutput({ script: senderScript, value: 39000 });

function request(senderType: number, receiverType = 1) {
  const original = new Psbt().addInput({ hash: '11'.repeat(32), index: 0, witnessUtxo: { value: 100000, script: senderScript } })
    .addOutput({ script: receiverScript, value: 60000 }).addOutput({ script: senderScript, value: 39000 });
  original.signInput(0, sender).finalizeAllInputs();
  const proposal = unsigned(1, receiverType).signInput(1, receiver, [receiverType]).finalizeInput(1);
  const final = unsigned(senderType, receiverType).signInput(0, sender, [senderType]).signInput(1, receiver, [receiverType]).finalizeAllInputs();
  return { original_psbt: original.toBase64(), proposal_psbt: proposal.toBase64(), final_signed_psbt: final.toBase64(), txid: final.extractTransaction(true).getId() };
}
beforeEach(() => { call.mockReset(); });

it.each([0x02, 0x03, 0x81, 0x82, 0x83])('never calls a payment good whose sender signature is of type %i, and does not show it to the node', async type => {
  const result = await verifyFinalProposal(request(type), 'tip');
  expect(result).toMatchObject({ signatures: false, policy: false }); expect(result.error).toMatch(/Do not send this/);
  expect(call).not.toHaveBeenCalled();
});
it.each([1, 0x81])('accepts a sender signature over the whole payment; the receiver signs their own coin with type %i', async receiverType => {
  const complete = request(1, receiverType);
  call.mockImplementation(async (method: string) => method === 'testmempoolaccept' ? [{ txid: complete.txid, allowed: true }] : 'tip');
  expect(await verifyFinalProposal(complete, 'tip')).toMatchObject({ signatures: true, policy: true, error: null });
});
