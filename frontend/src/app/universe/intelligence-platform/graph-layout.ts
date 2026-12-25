/** Turns checked graph evidence into boxes and lines. It adds nothing to it. */
export interface GraphBox {
  readonly id: string;
  readonly kind: 'transaction' | 'outpoint' | 'address' | 'more';
  /** Steps from the start: negative is where coins came from. */
  readonly level: number;
  readonly x: number;
  readonly y: number;
  /** Sats on the lines between this box and the ones nearer the start. */
  readonly moved: number;
  readonly status: string;
  readonly block: number | null;
  /** How many items a "more" box stands for. */
  readonly count: number;
}
export interface GraphLine { readonly path: string; readonly width: number; readonly before: boolean }
export interface GraphDrawing {
  readonly vertical: boolean;
  readonly width: number;
  readonly height: number;
  readonly boxWidth: number;
  readonly boxHeight: number;
  readonly boxes: readonly GraphBox[];
  readonly lines: readonly GraphLine[];
}

interface Edge { source_id: string; target_id: string; value_sats: number; vout: number }

/** The same output can be reported from both of its ends. It is one movement. */
function uniqueEdges(graph: any): Edge[] {
  const transactions = new Set(graph.nodes.filter((n: any) => n.type === 'transaction').map((n: any) => n.id));
  const seen = new Set<string>();
  return graph.edges.filter((edge: Edge) => {
    if (!transactions.has(edge.source_id)) { return true; }
    const key = `${edge.source_id}:${edge.vout}:${edge.target_id}`;
    return !seen.has(key) && !!seen.add(key);
  });
}

/** Level is the column; distance is how many payments away the start is. */
function placesFrom(root: string, edges: readonly Edge[]): Map<string, { level: number; distance: number }> {
  const near = new Map<string, [string, number][]>();
  const add = (from: string, to: string, by: number): void => { near.set(from, [...(near.get(from) ?? []), [to, by]]); };
  for (const edge of edges) { add(edge.source_id, edge.target_id, 1); add(edge.target_id, edge.source_id, -1); }
  const places = new Map([[root, { level: 0, distance: 0 }]]);
  for (const queue = [root]; queue.length;) {
    const at = queue.shift()!;
    for (const [next, by] of near.get(at) ?? []) {
      const here = places.get(at)!;
      if (!places.has(next)) { places.set(next, { level: here.level + by, distance: here.distance + 1 }); queue.push(next); }
    }
  }
  return places;
}

export function drawGraph(graph: any, available: number): GraphDrawing {
  const vertical = available < 640;
  const across = vertical ? 3 : 7;
  const gap = 12, between = vertical ? 48 : 84, boxHeight = 60;
  const boxWidth = vertical ? Math.max(84, Math.floor((available - gap * (across - 1)) / across)) : 164;
  const edges = uniqueEdges(graph), places = placesFrom(graph.root_entity, edges);
  const distance = (id: string): number => places.get(id)?.distance ?? 0;

  const moved = new Map<string, number>();
  for (const edge of edges) {
    const from = distance(edge.source_id), to = distance(edge.target_id);
    if (from !== to) { const outer = from > to ? edge.source_id : edge.target_id; moved.set(outer, (moved.get(outer) ?? 0) + edge.value_sats); }
  }

  const groups = new Map<number, any[]>();
  for (const node of graph.nodes) {
    const level = places.get(node.id)?.level;
    if (level !== undefined) { groups.set(level, [...(groups.get(level) ?? []), node]); }
  }
  const order = [...groups.keys()].sort((a, b) => a - b);
  const most = Math.max(...order.map(level => Math.min(across, groups.get(level)!.length)));
  const step = (vertical ? boxWidth : boxHeight) + gap;
  const breadth = most * step - gap;

  // Choose what to show by size, then line it up with its neighbours nearer the
  // start, so lines cross as little as possible. The start is always shown.
  const side = new Map<string, number>(), columns = new Map<number, { shown: any[]; rest: any[] }>();
  const nearer = (id: string): number[] => edges.flatMap(edge => edge.source_id === id ? [edge.target_id] : edge.target_id === id ? [edge.source_id] : [])
    .filter(other => distance(other) < distance(id) && side.has(other)).map(other => side.get(other)!);
  const middle = (id: string): number => { const at = nearer(id); return at.length ? at.reduce((sum, v) => sum + v, 0) / at.length : 0; };
  for (const level of [...order].sort((a, b) => Math.abs(a) - Math.abs(b))) {
    const first = (id: string): number => id === graph.root_entity ? 0 : 1;
    const nodes = groups.get(level)!.sort((a, b) => first(a.id) - first(b.id) || (moved.get(b.id) ?? 0) - (moved.get(a.id) ?? 0) || (a.id < b.id ? -1 : 1));
    const shown = nodes.length > across ? nodes.slice(0, across - 1) : nodes.slice(), rest = nodes.slice(shown.length);
    if (level === 0) { shown.splice(Math.floor(shown.length / 2), 0, ...shown.splice(0, 1)); } else {
      const wish = new Map(shown.map(node => [node.id, middle(node.id)]));
      shown.sort((a, b) => wish.get(a.id)! - wish.get(b.id)!);
    }
    const slots = shown.length + (rest.length ? 1 : 0);
    [...shown, ...rest].forEach((node, i) => side.set(node.id, Math.min(i, slots - 1) - (slots - 1) / 2));
    columns.set(level, { shown, rest });
  }

  const boxes: GraphBox[] = [], boxOf = new Map<string, GraphBox>();
  order.forEach((level, index) => {
    const { shown, rest } = columns.get(level)!;
    const slots = shown.length + (rest.length ? 1 : 0);
    const start = (breadth - (slots * step - gap)) / 2;
    const place = (slot: number) => {
      const along = index * ((vertical ? boxHeight : boxWidth) + between), across = start + slot * step;
      return vertical ? { x: across, y: along } : { x: along, y: across };
    };
    shown.forEach((node, slot) => {
      const box: GraphBox = { id: node.id, kind: node.type, level, ...place(slot), moved: moved.get(node.id) ?? 0, status: node.status, block: node.block_height ?? null, count: 1 };
      boxes.push(box); boxOf.set(node.id, box);
    });
    if (rest.length) {
      const box: GraphBox = { id: `more${level}`, kind: 'more', level, ...place(slots - 1), moved: rest.reduce((sum, n) => sum + (moved.get(n.id) ?? 0), 0), status: 'unknown', block: null, count: rest.length };
      boxes.push(box); rest.forEach(node => boxOf.set(node.id, box));
    }
  });

  const joined = new Map<string, { from: GraphBox; to: GraphBox; sats: number; before: boolean }>();
  for (const edge of edges) {
    const from = boxOf.get(edge.source_id), to = boxOf.get(edge.target_id);
    if (!from || !to || from === to) { continue; }
    const key = `${from.id}>${to.id}`;
    joined.set(key, { from, to, sats: (joined.get(key)?.sats ?? 0) + edge.value_sats, before: distance(edge.target_id) < distance(edge.source_id) });
  }
  const largest = Math.max(1, ...[...joined.values()].map(line => line.sats));
  const lines = [...joined.values()].map(({ from, to, sats, before }): GraphLine => {
    const [x1, y1, x2, y2] = vertical
      ? [from.x + boxWidth / 2, from.y + boxHeight, to.x + boxWidth / 2, to.y]
      : [from.x + boxWidth, from.y + boxHeight / 2, to.x, to.y + boxHeight / 2];
    const bend = vertical ? `C${x1} ${(y1 + y2) / 2} ${x2} ${(y1 + y2) / 2} ${x2} ${y2}` : `C${(x1 + x2) / 2} ${y1} ${(x1 + x2) / 2} ${y2} ${x2} ${y2}`;
    return { path: `M${x1} ${y1}${bend}`, width: 2 + 8 * Math.sqrt(sats / largest), before };
  });

  const length = order.length * ((vertical ? boxHeight : boxWidth) + between) - between;
  return { vertical, width: vertical ? breadth : length, height: vertical ? length : breadth, boxWidth, boxHeight, boxes, lines };
}

/** Short enough for a box. The exact amount is one tap away. */
export function shortBtc(sats: number): string {
  if (sats > 0 && sats < 10_000) { return '<0.0001'; }
  const btc = sats / 1e8;
  return btc.toLocaleString('en-US', { maximumFractionDigits: btc >= 100 ? 0 : btc >= 1 ? 2 : 4 });
}
