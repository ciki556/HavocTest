/* Run: node --test ecosystem/prototypes/drops/tests/  (from the repo root). Node only, no packages. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CASES } from './cases.js';

for (const c of CASES) {
  test(c.name, () => c.run(assert));
}
