export interface Outpoint { txid: string; vout: number }

export interface PrevoutSource<V> {
  /** The inputs of a confirmed transaction with what they spend, from one question. Left out where the node does not have it. */
  whole: (txid: string) => Promise<(Partial<Outpoint> & { prevout?: V | null })[]>;
  /** All outputs of one transaction. */
  outputs: (txid: string) => Promise<V[]>;
}

/** More parents than this, and one question for the whole transaction costs the node less. */
const FEW_PARENTS = 4;
/** Questions one reader has open at a time. */
const PARALLEL = 4;
const HELD_OUTPUTS = 10_000;
const answered = (error: unknown): boolean => typeof (error as { code?: unknown } | null)?.code === 'number';
const key = (outpoint: Outpoint): string => outpoint.txid + ':' + outpoint.vout;

/**
 * What the inputs of a transaction spend.
 *
 * Reading the parents one after the other took more than 30 seconds for a
 * transaction with 131 inputs, and the gateway gave up. Here every parent is
 * asked for once, a few at a time, and a confirmed transaction with many of them
 * is asked for in one piece.
 *
 * An output is fixed by the ID of its transaction. It is the same after a reorg,
 * so it can be shared between readers and kept for the next attempt. Whether a
 * transaction is confirmed is never kept here.
 */
export class PrevoutReads<V extends object> {
  private readonly held = new Map<string, V>();
  private readonly running = new Map<string, Promise<unknown>>();

  constructor(private readonly source: PrevoutSource<V>) {}

  /**
   * In the order of the inputs. All of them, or an error; with `allowMissing`,
   * null where the node did not return the parent.
   *
   * @asyncUnsafe The caller handles rejection.
   */
  async read(txid: string, inputs: Outpoint[], options: { confirmed?: boolean; allowMissing?: boolean } = {}): Promise<(V | null)[]> {
    const found = new Map<string, V>();
    const open = (): string[] => [...new Set(inputs.filter(input => {
      const output = found.get(key(input)) ?? this.held.get(key(input));
      if (output) { found.set(key(input), output); }
      return !output;
    }).map(input => input.txid))];
    const take = (outpoint: Outpoint, output: V | null | undefined): void => {
      if (output) { found.set(key(outpoint), output); this.keep(key(outpoint), output); }
    };

    if (options.confirmed && open().length > FEW_PARENTS) {
      try {
        const whole = await this.once('whole ' + txid, () => this.source.whole(txid));
        inputs.forEach((input, index) => {
          if (whole[index]?.txid === input.txid && whole[index].vout === input.vout) { take(input, whole[index].prevout); }
        });
      } catch (error) {
        // An answer of the node, such as an unknown option. A silent node would only get more questions.
        if (!answered(error)) { throw error; }
      }
    }

    const parents = open();
    let next = 0, failed = false;
    await Promise.all(Array.from({ length: Math.min(PARALLEL, parents.length) }, /** @asyncUnsafe */ async () => {
      while (!failed && next < parents.length) {
        const parent = parents[next++];
        try {
          const outputs = await this.once('outputs ' + parent, () => this.source.outputs(parent));
          inputs.filter(input => input.txid === parent).forEach(input => take(input, outputs[input.vout]));
        } catch (error) {
          if (options.allowMissing && answered(error)) { continue; }
          failed = true;
          if (options.allowMissing) { return; }
          // "No such transaction" is about the parent. Passed on, it would call the payment itself missing.
          throw answered(error) ? new Error('The node does not have a transaction this one spends from') : error;
        }
      }
    }));

    return inputs.map(input => {
      const output = found.get(key(input));
      if (!output && options.allowMissing) { return null; }
      if (!output) { throw new Error('The node did not return the output an input spends'); }
      return { ...output };
    });
  }

  private once<T>(question: string, ask: () => Promise<T>): Promise<T> {
    const running = this.running.get(question);
    if (running) { return running as Promise<T>; }
    const answer = ask().finally(() => this.running.delete(question));
    this.running.set(question, answer);
    return answer;
  }

  private keep(outpoint: string, output: V): void {
    this.held.delete(outpoint);
    this.held.set(outpoint, output);
    if (this.held.size > HELD_OUTPUTS) { this.held.delete(this.held.keys().next().value!); }
  }
}
