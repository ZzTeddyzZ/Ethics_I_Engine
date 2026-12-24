import { labelForCode, type ActionId, type InputBindings } from '../input';
import type { HudWidget } from './HudSystem';

export function createCrosshair(): HudWidget {
  const element = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  element.setAttribute('class', 'ethics-crosshair');
  element.setAttribute('viewBox', '0 0 18 18');
  element.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', 'M9 0v6M9 12v6M0 9h6M12 9h6');
  element.append(path);
  return { element };
}

export interface GuideEntry {
  readonly label: string;
  /** Actions whose current bindings are shown. */
  readonly actions?: readonly ActionId[];
  /** Fixed text for controls that are not bindable, such as the mouse. */
  readonly keys?: readonly string[];
}

/** Lists controls, following the player's bindings as they change. */
export function createControlGuide(
  bindings: InputBindings,
  entries: readonly GuideEntry[],
): HudWidget {
  const element = document.createElement('dl');
  element.className = 'ethics-guide';

  const render = (): void => {
    element.replaceChildren(
      ...entries.flatMap(({ label, actions = [], keys }) => {
        const labels =
          keys ??
          actions
            .map((action) => bindings.codesFor(action)[0])
            .map((code) => (code ? labelForCode(code) : 'unbound'));
        const term = document.createElement('dt');
        for (const text of labels) {
          const key = document.createElement('kbd');
          key.textContent = text;
          term.append(key);
        }
        const description = document.createElement('dd');
        description.textContent = label;
        return [term, description];
      }),
    );
  };
  render();
  return { element, dispose: bindings.onChanged.subscribe(render) };
}

export function createNotice(text: string): HudWidget {
  const element = document.createElement('p');
  element.className = 'ethics-notice';
  element.setAttribute('role', 'status');
  element.textContent = text;
  return { element };
}
