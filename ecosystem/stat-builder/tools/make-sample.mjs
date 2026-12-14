// Writes samples/sample-output.json: the engine's result for the "average" test user.
//   node ecosystem/stat-builder/tools/make-sample.mjs
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const require = createRequire(import.meta.url);
const bank = require(path.join(ROOT, 'bank.js'));
const config = require(path.join(ROOT, 'scoring-config.js'));
const engine = require(path.join(ROOT, 'engine.js'));

const fixture = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'average.json'), 'utf8'));
const meta = { assessmentId: 'sa_2026-12-14_sample01', completedAt: fixture.meta.completedAt, locale: 'en' };
const result = engine.score(bank, config, fixture.answers, fixture.context, meta);

fs.mkdirSync(path.join(ROOT, 'samples'), { recursive: true });
const out = path.join(ROOT, 'samples', 'sample-output.json');
fs.writeFileSync(out, JSON.stringify(result, null, 2) + '\n');
console.log(`Wrote ${path.relative(process.cwd(), out)}: ${result.class.name}, BODY ${result.body} LIFE ${result.life}`);
