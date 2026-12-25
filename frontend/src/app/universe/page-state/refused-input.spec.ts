// @vitest-environment jsdom
import { Subject, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { OFFCHAIN_SIGNED_SAMPLE } from '@app/universe/offchain/offchain-signed-sample';
import { OffchainPackageWorkspaceComponent } from '@app/universe/offchain/offchain-package-workspace.component';
import { ArkPackageToolComponent } from '@app/universe/ark-vpack/ark-package-tool.component';
import { SilentPaymentsAddressComponent } from '@app/universe/silent-payments/silent-payments-address.component';
import { SilentPaymentsPsbtComponent } from '@app/universe/silent-payments/silent-payments-psbt.component';
import { SwapsInspectComponent } from '@app/universe/swaps/swaps-inspect.component';
import { SwapsRecoverComponent } from '@app/universe/swaps/swaps-recover.component';
import { PolicyLabComponent } from '@app/universe/intelligence-platform/policy-lab.component';

vi.mock('@app/services/state.service', () => ({ StateService: class {} }));
const cd = { markForCheck: vi.fn(), detectChanges: vi.fn() } as any;
const state = { network: '', env: { ROOT_NETWORK: 'mainnet' }, networkChanged$: new Subject<string>() } as any;
const outage = 'Not available right now.';

/** The live server answered 400 to a bad input on each of these pages. */
describe('A refused input is not called an outage', () => {
  it.each([[400, false], [503, true]])('on %i', async (status, isOutage) => {
    const fail = () => throwError(() => ({ status }));
    const offchain = new OffchainPackageWorkspaceComponent({ verifyStatechainTransfer$: fail } as any, cd, state);
    offchain.packageInput = JSON.stringify(OFFCHAIN_SIGNED_SAMPLE.statechain); offchain.verifyPackage();
    const ark: any = new (ArkPackageToolComponent as any)({ post: fail }, state, cd);
    ark.input = '{}'; ark.run();
    const policy = new PolicyLabComponent({ evaluatePackage$: fail } as any, cd, state);
    policy.loadSample(); await policy.evaluate();
    const api = { network: 'mainnet', network$: new Subject<string>(), verify$: fail, recover$: fail } as any, raw = '{"chain":"bitcoin","network":"mainnet"}';
    const inspect = new SwapsInspectComponent(api, cd); inspect.raw = raw; inspect.verify();
    const recover = new SwapsRecoverComponent(api, cd, {} as any); recover.raw = raw; recover.destination = 'bc1q'; recover.fee = 1000; recover.generate();
    const silent = { networkChanges$: new Subject<string>(), validateAddress$: fail, validatePsbt$: fail } as any;
    const address = new SilentPaymentsAddressComponent(silent, cd); address.rawInput = 'sp1qtypo'; address.validate();
    const psbt = new SilentPaymentsPsbtComponent(silent, cd); psbt.rawPsbt = 'x'; psbt.inspect();
    if (!isOutage) { expect(address.errorMessage).toContain('Do not pay it'); }
    for (const text of [address.errorMessage, psbt.errorMessage, offchain.error, ark.error, policy.errorMessage, inspect.error, recover.error]) { expect(text).toBeTruthy(); expect(text === outage).toBe(isOutage); }
  });
});
