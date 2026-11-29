// Okabe–Ito: the standard colour-blind-safe categorical palette.
// (Its "black" is swapped for a light grey so it still reads on a dark canvas.)
export const palette = ["#56B4E9", "#E69F00", "#009E73", "#F0E442", "#0072B2", "#D55E00", "#CC79A7", "#B7BDC9"];

export const CARD_WIDTH = 172;
export const CARD_HEIGHT = 54;
const COLUMN_GAP = 56;
const ROW_GAP = 14;
const PAD_X = 40;
const HEAD = 76;
const PAD_BOTTOM = 40;
const MAX_PER_COLUMN = 8;

function groupBy(items, keyOf) {
    const groups = new Map();
    for (const item of items) {
        const key = keyOf(item);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(item);
    }
    return groups;
}

function distances(start, adjacency, nextId) {
    const levels = new Map([[start, 0]]);
    const queue = [start];
    for (const id of queue) {
        for (const edge of adjacency.get(id) || []) {
            const next = edge[nextId];
            if (levels.has(next)) continue;
            levels.set(next, levels.get(id) + 1);
            queue.push(next);
        }
    }
    return levels;
}

export function getTopology(components, dependencies) {
    const outgoing = groupBy(dependencies, edge => edge.provider_id);
    const incoming = groupBy(dependencies, edge => edge.consumer_id);
    const groups = groupBy(components, node => node.domain || "Unspecified");
    const colors = new Map([...groups.keys()].map((domain, index) => [domain, palette[index % palette.length]]));
    return { outgoing, incoming, groups, colors };
}

export function getTrace(topology, selected) {
    if (!selected) return null;
    const downstream = distances(selected, topology.outgoing, "consumer_id");
    const upstream = distances(selected, topology.incoming, "provider_id");
    downstream.delete(selected);
    upstream.delete(selected);
    return { downstream, upstream };
}

export function getLayout(components, topology, trace, selected, focus) {
    const columns = [];
    const focused = Boolean(focus && trace);
    if (focused) {
        const groups = groupBy(components.filter(node =>
            node.component_id === selected || trace.downstream.has(node.component_id) || trace.upstream.has(node.component_id)
        ), node => {
            const id = node.component_id;
            if (id === selected) return 0;
            return trace.downstream.get(id) ?? -trace.upstream.get(id);
        });
        for (const [level, nodes] of [...groups].sort(([a], [b]) => a - b)) {
            const label = level === 0 ? "Selected service" : level < 0 ? `Upstream · ${-level} hop${level === -1 ? "" : "s"}` : `Downstream · ${level} hop${level === 1 ? "" : "s"}`;
            columns.push({ label, nodes });
        }
    } else {
        for (const [domain, nodes] of topology.groups) {
            for (let index = 0; index < nodes.length; index += MAX_PER_COLUMN) {
                columns.push({ label: index ? "" : domain, nodes: nodes.slice(index, index + MAX_PER_COLUMN) });
            }
        }
    }

    const pitchX = CARD_WIDTH + COLUMN_GAP;
    const pitchY = CARD_HEIGHT + ROW_GAP;
    const tallest = Math.max(1, ...columns.map(column => column.nodes.length));
    const width = Math.max(560, PAD_X * 2 + columns.length * pitchX - COLUMN_GAP);
    const height = HEAD + tallest * pitchY - ROW_GAP + PAD_BOTTOM;
    const points = new Map();
    columns.forEach((column, index) => {
        column.x = PAD_X + index * pitchX;
        // In focus mode each hop is centred vertically so the chain reads like a tree.
        const lift = focused ? ((tallest - column.nodes.length) * pitchY) / 2 : 0;
        column.nodes.forEach((node, row) => points.set(node.component_id, {
            x: column.x, y: HEAD + lift + row * pitchY
        }));
    });
    return { columns, points, width, height };
}