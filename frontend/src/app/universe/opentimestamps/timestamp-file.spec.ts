import { Subject } from 'rxjs';
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { EXAMPLE, hashFile, hashOfProof, isProof, toBase64 } from './timestamp-file';
import { OpenTimestampsVerifyComponent } from './opentimestamps-verify.component';

const samples = '../backend/src/api/intelligence/opentimestamps/__fixtures__/';
const load = (name: string) => new File([readFileSync(samples + name)], name);
function page() {
  const api = { verifyProof$: vi.fn(() => new Subject()) };
  return { api, view: new OpenTimestampsVerifyComponent(api as any, { network: '', networkChanged$: new Subject<string>() } as any) };
}

describe('timestamp files', () => {
  it('ships the official example unchanged', async () => {
    const proof = new Uint8Array(readFileSync(samples + 'hello-world.txt.ots'));
    expect(toBase64(proof)).toBe(EXAMPLE.proof);
    expect(isProof(proof)).toBe(true);
    expect(hashOfProof(EXAMPLE.proof)).toBe('SHA-256');
    expect(await hashFile(new Uint8Array(readFileSync(samples + 'hello-world.txt')).buffer, 'SHA-256')).toBe(EXAMPLE.digest);
  });

  it.each([[['hello-world.txt', 'hello-world.txt.ots']], [['hello-world.txt.ots', 'hello-world.txt']]])('tells file and proof apart in any order: %j', async names => {
    const { view, api } = page();
    await view.take(names.map(load));
    expect([view.fileName, view.proofName]).toEqual(['hello-world.txt', 'hello-world.txt.ots']);
    expect(api.verifyProof$).toHaveBeenCalledTimes(1);
    expect(api.verifyProof$).toHaveBeenCalledWith({ proof: EXAMPLE.proof, digest: EXAMPLE.digest, network: 'mainnet' });
  });

  it('waits for the proof and never sends the file', async () => {
    const { view, api } = page();
    await view.take([load('hello-world.txt')]);
    expect(api.verifyProof$).not.toHaveBeenCalled();
    await view.take([load('hello-world.txt.ots')]);
    expect(api.verifyProof$).toHaveBeenCalledWith({ proof: EXAMPLE.proof, digest: EXAMPLE.digest, network: 'mainnet' });
  });

  it('refuses a file that only has the name of a proof', async () => {
    const { view, api } = page();
    await view.take([new File(['hello'], 'fake.ots')]);
    expect(view.fileError).toContain('not a timestamp proof');
    expect(api.verifyProof$).not.toHaveBeenCalled();
  });

  it('forgets the old file hash when a new file is chosen', async () => {
    const { view, api } = page();
    view.example();
    await view.take([load('merkle1.txt')]);
    expect(view.expectedDigest).not.toBe(EXAMPLE.digest);
    expect((api.verifyProof$.mock.calls as any).at(-1)[0].digest).toBe(view.expectedDigest);
  });

  it('says what each answer means', () => {
    const { view } = page();
    (view as any).verificationState = 'invalid';
    expect(view.answer.title).toBe('This is not a timestamp proof');
    view.verificationResult = { status: 'file_mismatch' } as any;
    expect(view.answer.title).toBe('This is a different file');
  });
});
