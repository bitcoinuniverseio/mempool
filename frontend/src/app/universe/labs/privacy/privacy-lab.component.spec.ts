// @vitest-environment jsdom
import 'zone.js';
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { of } from 'rxjs';
import { convertToParamMap } from '@angular/router';
import { EXAMPLE_TXID, PrivacyLabComponent } from './privacy-lab.component';

function create(): { component: PrivacyLabComponent; navigate: ReturnType<typeof vi.fn>; getTransaction$: ReturnType<typeof vi.fn> } {
  const navigate = vi.fn();
  const getTransaction$ = vi.fn();
  const component = new PrivacyLabComponent({ getTransaction$ } as never, { network: '', isBrowser: false, env: {} } as never,
    { setTitle: vi.fn() } as never, { paramMap: of(convertToParamMap({})), snapshot: { paramMap: convertToParamMap({}) } } as never,
    { navigate } as never, { markForCheck: vi.fn() } as never);
  return { component, navigate, getTransaction$ };
}

describe('Privacy lab box', () => {
  it('looks up an id, and nothing else', () => {
    const { component, navigate } = create();
    component.entry = ` ${EXAMPLE_TXID.toUpperCase()} `;
    component.read();
    expect(navigate).toHaveBeenCalledOnce();
    expect(navigate.mock.calls[0][0][1]).toBe(EXAMPLE_TXID);
  });

  it('never sends raw data or text anywhere', () => {
    const { component, navigate, getTransaction$ } = create();
    for (const entry of ['hello', 'ab'.repeat(80), `${EXAMPLE_TXID}00`]) {
      component.entry = entry;
      component.read();
      expect(component.error).toBeTruthy();
    }
    expect(navigate).not.toHaveBeenCalled();
    expect(getTransaction$).not.toHaveBeenCalled();
  });

  it('refuses a recovery phrase and clears it from the box', () => {
    const { component, navigate } = create();
    component.entry = Array(12).fill('abandon').join(' ');
    component.read();
    expect(component.secretWarning).toContain('recovery phrase');
    expect(component.entry).toBe('');
    expect(component.rawInput).toBe('');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('draws the diagram without letting it look anything up', () => {
    const template = readFileSync('src/app/universe/labs/privacy/privacy-lab.component.html', 'utf8');
    const diagrams = template.match(/<tx-bowtie-graph[^]*?<\/tx-bowtie-graph>/g) ?? [];
    expect(diagrams).toHaveLength(1);
    expect(diagrams[0]).toContain('[cached]="true"');
  });
});
