// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { ScriptStudioComponent } from './script-studio.component';

const open = (path: string): unknown[][] => {
  const page = new ScriptStudioComponent({ setTitle: () => undefined } as never,
    { snapshot: { routeConfig: { path } } } as never, { nativeElement: document.createElement('div') } as never);
  const selectTab = vi.fn();
  page.workbench = { selectTab } as never;
  page.ngOnInit();
  return selectTab.mock.calls;
};

describe('script tools', () => {
  it.each(['descriptor', 'miniscript', 'taproot'])('opens the %s tool from its own address', (tool) => {
    expect(open('tools/' + tool)).toEqual([[tool]]);
  });
  it('starts on the first tab from the general address', () => {
    expect(open('tools/script')).toEqual([]);
  });
});
