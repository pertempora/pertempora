// Client-side pipeline benchmark, bundled for the browser. A dataset arrives as
// JSON text from a server; every stage is timed separately.
import { intersects, prepare, readDataset, validateDataset, wholePeriod, type PreparedExtent, type TemporalExtent, type TemporalRecord } from '../../implementations/typescript/src/index.ts';

const ms = (t: number) => +(performance.now() - t).toFixed(2);
function pct(samples: number[]) {
  const s = [...samples].sort((a, b) => a - b);
  const q = (p: number) => +(s[Math.min(s.length - 1, Math.floor(p * s.length))] ?? 0).toFixed(3);
  return { n: s.length, p50: q(0.5), p95: q(0.95), p99: q(0.99), max: +(s.at(-1) ?? 0).toFixed(3) };
}
function navigable(records: TemporalRecord[]) {
  const out: { record: TemporalRecord; extent: TemporalExtent }[] = [];
  for (const r of records) {
    if (r.kind === 'relationship') for (const v of r.validity) out.push({ record: r, extent: v });
    else if ((r.kind === 'observation' || r.kind === 'occurrence') && r.time.kind !== 'subject') out.push({ record: r, extent: r.time });
  }
  return out;
}
const label = (r: TemporalRecord) => (r as { label?: string }).label ?? r.id;

async function load(url: string, validate: boolean) {
  let t = performance.now();
  const response = await fetch(url);
  const text = await response.text();
  const transfer = ms(t);
  t = performance.now(); JSON.parse(text); const parse = ms(t);
  t = performance.now(); const { dataset } = readDataset(text); const read = ms(t);
  let validation: number | undefined;
  if (validate) { t = performance.now(); validateDataset(dataset!); validation = ms(t); }
  const items = navigable(dataset!.records as TemporalRecord[]);
  t = performance.now(); const prepared = items.map(i => prepare(i.extent)); const preparation = ms(t);
  return { dataset: dataset!, items, prepared, stages: { bytes: text.length, transfer, parse, readDataset: read, validation, preparation, extents: items.length } };
}

function navigate(sets: { items: { record: TemporalRecord }[]; prepared: PreparedExtent[] }[], list: HTMLElement) {
  const periods = Array.from({ length: 101 }, (_, i) => prepare(wholePeriod(String(1926 + i))));
  const evaluate: number[] = [];
  const render: number[] = [];
  for (const period of periods) {
    let t = performance.now();
    const visible: TemporalRecord[] = [];
    let possible = 0;
    for (const set of sets) set.prepared.forEach((p, i) => {
      const v = intersects(p, period);
      if (v === 'definite') visible.push(set.items[i]!.record); else if (v === 'possible') possible++;
    });
    evaluate.push(performance.now() - t);
    t = performance.now();
    // Render what a timeline shows at once: the first 200 items and the counts.
    const fragment = document.createDocumentFragment();
    for (const r of visible.slice(0, 200)) { const li = document.createElement('li'); li.textContent = label(r); fragment.append(li); }
    list.replaceChildren(fragment);
    list.dataset.counts = `${visible.length}/${possible}`;
    void list.offsetHeight; // force layout so rendering cost is measured, not deferred
    render.push(performance.now() - t);
  }
  return { years: 101, evaluate: pct(evaluate), render: pct(render) };
}

(globalThis as unknown as { bench: unknown }).bench = {
  async single(url: string) {
    const list = document.getElementById('list')!;
    const loaded = await load(url, true);
    return { ...loaded.stages, navigation: navigate([loaded], list) };
  },
  async overlay(personalUrl: string, publicUrl: string) {
    const list = document.getElementById('list')!;
    const personal = await load(personalUrl, true);
    const publicData = await load(publicUrl, false); // a read-only public dataset, validated by its publisher
    const alone = navigate([personal], list);
    const combined = navigate([personal, publicData], list);
    return { personal: personal.stages, public: publicData.stages, personalOnly: alone, withPublicLayer: combined };
  },
};
