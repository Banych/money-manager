import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Radix keeps the order of open layers (dialog, select, popover) inside its
 * dismissable-layer package. With two versions installed, the dialog does not
 * know of a select or calendar open over it: Escape or a tap outside closes
 * both and drops the entry being typed (`e2e/modal-layers.spec.ts`, not run
 * in CI). So Radix updates wait until every package asks for one version.
 */
describe('the Radix layer package', () => {
  it('is installed in one version', () => {
    const lock = readFileSync(resolve('yarn.lock'), 'utf8');
    const versions = [
      ...lock.matchAll(
        /^"@radix-ui\/react-dismissable-layer@[^\n]*:\r?\n {2}version "([^"]+)"/gm
      ),
    ].map((match) => match[1]);

    expect(versions).toHaveLength(1);
  });
});
