import type { HudWidget } from '../interface';
import type { FrameStats } from './FrameStats';

/** A titled group of values. Any system or game may contribute one. */
export interface DeveloperProbe {
  /** Overlay page that shows this group. Groups without one appear on every page. */
  readonly page?: string;
  read(): readonly (readonly [label: string, value: string])[];
}

const REFRESH_SECONDS = 0.2;
const GRAPH = { width: 240, height: 36, ceilingMs: 50 };

/** Text and frame graph panel. Refreshes a few times per second to stay readable. */
export class DeveloperOverlay implements HudWidget {
  readonly element = document.createElement('aside');
  private readonly graph = document.createElement('canvas');
  private readonly body = document.createElement('div');
  private elapsed = REFRESH_SECONDS;
  private readonly title = document.createElement('div');
  /** The page being shown. */
  page = 'player';

  constructor(
    private readonly probes: ReadonlyMap<string, DeveloperProbe>,
    private readonly stats: FrameStats,
  ) {
    this.element.className = 'ethics-overlay';
    this.element.setAttribute('aria-label', 'Developer overlay');
    this.graph.width = GRAPH.width;
    this.graph.height = GRAPH.height;
    this.graph.setAttribute('aria-hidden', 'true');
    this.title.className = 'ethics-overlay-title';
    this.element.append(this.graph, this.title, this.body);
  }

  /** Every page that has something to show, in the order probes were added. */
  get pages(): string[] {
    return [...new Set([...this.probes.values()].flatMap(({ page }) => (page ? [page] : [])))];
  }

  nextPage(): string {
    const { pages } = this;
    this.page = pages[(pages.indexOf(this.page) + 1) % pages.length] ?? this.page;
    this.elapsed = REFRESH_SECONDS;
    return this.page;
  }

  update({ delta }: { readonly delta: number }): void {
    if (this.element.hidden) return;
    this.elapsed += delta;
    if (this.elapsed < REFRESH_SECONDS) return;
    this.elapsed = 0;
    this.drawGraph();
    const { pages } = this;
    this.title.replaceChildren(
      ...pages.map((page) => {
        const tab = document.createElement('span');
        tab.textContent = page;
        tab.classList.toggle('ethics-overlay-current', page === this.page);
        return tab;
      }),
    );
    const sections = [...this.probes.values()]
      .filter(({ page }) => !page || page === this.page)
      .map((probe) => this.section(probe));
    this.body.replaceChildren(...sections.filter((section) => section.childElementCount > 0));
  }

  private section(probe: DeveloperProbe): HTMLElement {
    const section = document.createElement('section');
    for (const [label, value] of probe.read()) {
      const row = document.createElement('div');
      row.className = 'ethics-overlay-row';
      const name = document.createElement('span');
      name.textContent = label;
      const content = document.createElement('span');
      content.textContent = value;
      row.append(name, content);
      section.append(row);
    }
    return section;
  }

  /** One bar per frame. The line marks 16.7 ms; the top of the graph is 50 ms. */
  private drawGraph(): void {
    const context = this.graph.getContext('2d');
    if (!context) return;
    const { width, height, ceilingMs } = GRAPH;
    context.clearRect(0, 0, width, height);
    const recent = this.stats.recent.slice(-width / 2);
    recent.forEach((interval, i) => {
      const bar = Math.max(1, Math.min(1, interval / ceilingMs) * height);
      context.fillStyle = interval > 34 ? '#e4593b' : interval > 17.5 ? '#f2c12e' : '#8fb8ad';
      context.fillRect(i * 2, height - bar, 1.5, bar);
    });
    context.fillStyle = 'rgba(241,243,239,0.35)';
    context.fillRect(0, height - (16.7 / ceilingMs) * height, width, 1);
  }
}
