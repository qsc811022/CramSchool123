// Node 執行單元測試：node tests/run-node.mjs
import { run } from './unit.test.js';

const results = await run();
let failed = 0;
for (const r of results) {
  if (r.ok) console.log(`  ✓ ${r.name}`);
  else { failed += 1; console.log(`  ✗ ${r.name}\n    ${r.error}`); }
}
console.log(`\n${results.length - failed} passed, ${failed} failed, ${results.length} total`);
process.exit(failed ? 1 : 0);
