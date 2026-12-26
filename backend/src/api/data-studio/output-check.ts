import { DataStudioEvidenceError } from './data-studio.service';

/**
 * Lets an agent ask what a set of coins carries before it spends them.
 *
 * The answer comes from the protocol indexes and names, for every coin and
 * every protocol, whether the index answered completely and how far it had
 * read. An index that is late or silent never turns into "nothing found": a
 * program that acts on its own has nobody who would notice the difference.
 */

const OUTPOINT = /^[0-9a-f]{64}:(0|[1-9]\d{0,9})$/;
const PROTOCOL = /^[a-z0-9][a-z0-9_-]{0,39}$/i;
const DEADLINE_MS = 12_000;
const MAX_ANSWER_BYTES = 4_194_304;
const MAX_PARALLEL = 2;
export const OUTPUT_CHECK_LIMIT = 50;

export const OUTPUT_CHECK_TOOL = {
  name: 'check_outputs',
  description:
    'Check what up to 50 Bitcoin outputs carry (Ordinals, rare sats, Runes, Atomicals) before spending them. Every output gets a verdict: holds-assets, nothing-found or not-fully-checked. Only nothing-found means that each index asked has a complete and fresh answer; it covers the listed protocols and no others. Do not read not-fully-checked as empty.',
  inputSchema: {
    type: 'object',
    properties: {
      outpoints: {
        type: 'array',
        minItems: 1,
        maxItems: OUTPUT_CHECK_LIMIT,
        items: { type: 'string', pattern: '^[0-9a-f]{64}:(0|[1-9][0-9]{0,9})$' },
        description: 'Outputs as txid:vout.',
      },
      requiredProtocols: {
        type: 'array',
        minItems: 1,
        maxItems: 32,
        items: { type: 'string' },
        description: 'Protocols that must have answered. Without it, every protocol read per output here.',
      },
      maxLagBlocks: {
        type: 'integer',
        minimum: 0,
        maximum: 144,
        default: 0,
        description: 'How many blocks an index may be behind the chain.',
      },
    },
    required: ['outpoints'],
    additionalProperties: false,
  },
};

export type OutputVerdict = 'holds-assets' | 'nothing-found' | 'not-fully-checked';

export interface OutputCheck {
  outpoint: string;
  verdict: OutputVerdict;
  assets: { protocolId: string; assetId: string; name: string | null; quantityAtomic: string | null; decimals: number | null }[];
  /** How each protocol answered: the state, the block it had read and its distance from the tip. */
  protocols: { protocolId: string; state: string; indexedHeight: string | null; lagBlocks: string | null }[];
}

export interface OutputCheckResult {
  chain: 'bitcoin';
  tipHeight: string | null;
  maxLagBlocks: number;
  outputs: OutputCheck[];
}

/** Only this machine: the address is where the gateway listens, never a guest's choice. */
function readOrigin(value: string | undefined): string | null {
  try {
    const url = new URL(value ?? '');
    const local = ['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname);
    return local && url.protocol === 'http:' && !url.username && !url.password ? url.origin : null;
  } catch {
    return null;
  }
}

const unavailable = (): DataStudioEvidenceError =>
  new DataStudioEvidenceError('output-check-unavailable', 'The outputs could not be checked. Treat them as unchecked, not as empty.', 503);

export class OutputCheckService {
  private running = 0;
  constructor(
    private readonly origin: string | null = readOrigin(process.env.UNIVERSE_DATA_ASSET_ORIGIN),
    private readonly request: typeof fetch = fetch,
    private readonly deadlineMs = DEADLINE_MS
  ) {}

  get enabled(): boolean {
    return this.origin !== null;
  }

  /** @asyncUnsafe */
  async $check(args: unknown): Promise<OutputCheckResult> {
    const body = this.validate(args);
    if (this.origin === null || this.running >= MAX_PARALLEL) {
      throw unavailable();
    }
    this.running++;
    try {
      return this.read(await this.$ask(body), body);
    } finally {
      this.running--;
    }
  }

  private validate(args: unknown): { outpoints: string[]; requiredProtocols?: string[]; maxLagBlocks: number } {
    const bad = (message: string): never => {
      throw new DataStudioEvidenceError('invalid-output-check', message, 400);
    };
    if (!args || typeof args !== 'object' || Array.isArray(args)) {
      return bad('Arguments must be an object.');
    }
    const { outpoints, requiredProtocols, maxLagBlocks = 0, ...rest } = args as Record<string, unknown>;
    if (Object.keys(rest).length) {
      return bad(`Unknown argument: ${Object.keys(rest)[0].slice(0, 40)}.`);
    }
    if (!Array.isArray(outpoints) || !outpoints.length || outpoints.length > OUTPUT_CHECK_LIMIT) {
      return bad(`outpoints must list 1 to ${OUTPUT_CHECK_LIMIT} outputs.`);
    }
    const wrong = outpoints.findIndex((entry) => typeof entry !== 'string' || !OUTPOINT.test(entry) || Number(entry.slice(65)) > 0xffffffff);
    if (wrong !== -1) {
      return bad(`outpoints[${wrong}] is not txid:vout.`);
    }
    if (typeof maxLagBlocks !== 'number' || !Number.isInteger(maxLagBlocks) || maxLagBlocks < 0 || maxLagBlocks > 144) {
      return bad('maxLagBlocks must be a whole number from 0 to 144.');
    }
    if (requiredProtocols === undefined) {
      return { outpoints: [...new Set(outpoints as string[])], maxLagBlocks };
    }
    if (
      !Array.isArray(requiredProtocols) ||
      !requiredProtocols.length ||
      requiredProtocols.length > 32 ||
      requiredProtocols.some((entry) => typeof entry !== 'string' || !PROTOCOL.test(entry))
    ) {
      return bad('requiredProtocols must list 1 to 32 protocol ids.');
    }
    return { outpoints: [...new Set(outpoints as string[])], requiredProtocols: requiredProtocols as string[], maxLagBlocks };
  }

  /** @asyncUnsafe */
  private async $ask(body: object): Promise<any> {
    let response: Response;
    let text: string;
    try {
      response = await this.request(`${this.origin}/api/v1/universe/outpoints/batch`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(body),
        redirect: 'error',
        signal: AbortSignal.timeout(this.deadlineMs),
      });
      if (Number(response.headers.get('content-length') ?? 0) > MAX_ANSWER_BYTES) {
        throw unavailable();
      }
      text = await response.text();
    } catch {
      throw unavailable();
    }
    if (response.status === 400) {
      throw new DataStudioEvidenceError('invalid-output-check', 'A protocol in requiredProtocols is not known here.', 400);
    }
    if (!response.ok || text.length > MAX_ANSWER_BYTES) {
      throw unavailable();
    }
    try {
      return JSON.parse(text);
    } catch {
      throw unavailable();
    }
  }

  private read(answer: any, body: { outpoints: string[]; maxLagBlocks: number }): OutputCheckResult {
    if (!Array.isArray(answer?.results)) {
      throw unavailable();
    }
    const rows = new Map<string, any>(answer.results.map((row: any) => [row?.outpoint, row]));
    return {
      chain: 'bitcoin',
      tipHeight: typeof answer.freshness?.tipHeightAtomic === 'string' ? answer.freshness.tipHeightAtomic : null,
      maxLagBlocks: body.maxLagBlocks,
      outputs: body.outpoints.map((outpoint) => {
        const row = rows.get(outpoint);
        const positions: any[] = Array.isArray(row?.positions) ? row.positions : [];
        const protocols: any[] = Array.isArray(row?.freshness?.protocols) ? row.freshness.protocols : [];
        const assets = positions
          .filter((position) => position?.asset && position.state !== 'burned' && position.state !== 'invalidated')
          .map((position) => ({
            protocolId: String(position.asset.protocolId),
            assetId: String(position.asset.assetId),
            name: position.asset.displayName ?? position.asset.ticker ?? null,
            quantityAtomic: position.quantityAtomic ?? null,
            decimals: position.asset.decimals ?? null,
          }));
        // `met` is said by the index side. The states are read again, so that
        // the two can never disagree in favour of an empty answer.
        const complete =
          row?.freshness?.met === true && protocols.length > 0 && protocols.every((entry) => entry?.state === 'answered');
        return {
          outpoint,
          verdict: assets.length ? 'holds-assets' : complete ? 'nothing-found' : 'not-fully-checked',
          assets,
          protocols: protocols.map((entry) => ({
            protocolId: String(entry?.protocolId),
            state: String(entry?.state),
            indexedHeight: entry?.indexedHeightAtomic ?? null,
            lagBlocks: entry?.lagBlocksAtomic ?? null,
          })),
        };
      }),
    };
  }
}

export const outputCheckService = new OutputCheckService();
