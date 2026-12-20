import { Component } from '@angular/core';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
export const LOCAL_RPC_EXAMPLE =
  '# Bitcoin Core 29 local RPC example only\n# Keep existing network/datadir selection explicit.\nserver=1\n# No rpcpassword or rpcauth: use default generated cookie credentials.\n# RPC defaults to loopback; review existing config/command-line overrides.\nrest=0';
@Component({
  selector: 'app-node-security-configuration',
  standalone: true,
  imports: [RouterModule, RelativeUrlPipe],
  template: ` <div class="container-xl py-4">
    <h1>Node settings example</h1>
    <a [routerLink]="'/node/security' | relativeUrl">Back to node security</a>
    <p>
      An example for Bitcoin Core 29. It does not check your setup.
    </p>
    <h2>Local cookie authentication</h2>
    <pre class="card p-3" style="white-space:pre-wrap" tabindex="0">{{
      example
    }}</pre>
    <p>
      Without an RPC password, Bitcoin Core creates a login cookie at startup.
    </p>
    <p>
      RPC only listens on this machine by default. Check your overrides.
    </p>
    <a
      href="https://github.com/bitcoin/bitcoin/blob/v29.0/doc/JSON-RPC-interface.md#security"
      target="_blank"
      rel="noopener noreferrer"
      >Bitcoin Core 29 RPC authentication and security documentation</a
    >
  </div>`,
})
export class NodeSecurityConfigurationComponent {
  example = LOCAL_RPC_EXAMPLE;
}
