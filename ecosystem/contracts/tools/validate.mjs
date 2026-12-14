// Tiny JSON Schema checker for the HAVOC contracts. No npm, no downloads.
// It supports only the keywords these contracts use (draft 2020-12 subset):
// $ref (local #/$defs), type, const, enum, required, properties, additionalProperties,
// propertyNames, minProperties, items, minItems, maxItems, uniqueItems, minimum, maximum,
// minLength, maxLength, pattern, oneOf, anyOf, allOf, if/then. "format" is not checked.
//
// Usage (from the repo root):
//   node ecosystem/contracts/tools/validate.mjs            checks every example
//   node ecosystem/contracts/tools/validate.mjs <schema> <json>
// An example file may hold one object or an array of objects.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CONTRACTS = path.resolve(HERE, '..');
const PAIRS = [
  'assessment-result',
  'character-seed',
  'activity-event',
  'progression-snapshot',
  'ecosystem-reward',
];

function typeOf(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (typeof value === 'number') return Number.isInteger(value) ? 'integer' : 'number';
  return typeof value;
}

function typeMatches(expected, value) {
  const actual = typeOf(value);
  return expected === actual || (expected === 'number' && actual === 'integer');
}

function resolveRef(root, ref) {
  if (!ref.startsWith('#/')) throw new Error(`Only local refs are supported: ${ref}`);
  return ref.slice(2).split('/').reduce((node, key) => node[key], root);
}

function check(root, schema, value, where) {
  if (schema === true) return [];
  if (schema === false) return [`${where}: not allowed`];
  const errors = [];
  const add = (msg) => errors.push(`${where}: ${msg}`);

  if (schema.$ref) errors.push(...check(root, resolveRef(root, schema.$ref), value, where));
  if (schema.type) {
    const types = [].concat(schema.type);
    if (!types.some((t) => typeMatches(t, value))) add(`expected ${types.join('|')}, got ${typeOf(value)}`);
  }
  if ('const' in schema && JSON.stringify(schema.const) !== JSON.stringify(value)) add(`must be ${JSON.stringify(schema.const)}`);
  if (schema.enum && !schema.enum.some((e) => JSON.stringify(e) === JSON.stringify(value))) add(`must be one of ${schema.enum.join(', ')}`);

  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) add(`below ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum) add(`above ${schema.maximum}`);
  }
  if (typeof value === 'string') {
    if (schema.minLength !== undefined && value.length < schema.minLength) add(`shorter than ${schema.minLength}`);
    if (schema.maxLength !== undefined && value.length > schema.maxLength) add(`longer than ${schema.maxLength}`);
    if (schema.pattern && !new RegExp(schema.pattern, 'u').test(value)) add(`does not match ${schema.pattern}`);
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) add(`fewer than ${schema.minItems} items`);
    if (schema.maxItems !== undefined && value.length > schema.maxItems) add(`more than ${schema.maxItems} items`);
    if (schema.uniqueItems && new Set(value.map((v) => JSON.stringify(v))).size !== value.length) add('items not unique');
    if (schema.items) value.forEach((v, i) => errors.push(...check(root, schema.items, v, `${where}[${i}]`)));
  }
  if (typeOf(value) === 'object') {
    const keys = Object.keys(value);
    (schema.required || []).filter((k) => !(k in value)).forEach((k) => add(`missing "${k}"`));
    if (schema.minProperties !== undefined && keys.length < schema.minProperties) add(`fewer than ${schema.minProperties} fields`);
    const props = schema.properties || {};
    for (const key of keys) {
      if (schema.propertyNames) errors.push(...check(root, schema.propertyNames, key, `${where}.<${key}>`));
      if (key in props) errors.push(...check(root, props[key], value[key], `${where}.${key}`));
      else if (schema.additionalProperties !== undefined) {
        errors.push(...check(root, schema.additionalProperties, value[key], `${where}.${key}`));
      }
    }
  }
  if (schema.allOf) schema.allOf.forEach((s) => errors.push(...check(root, s, value, where)));
  if (schema.anyOf && !schema.anyOf.some((s) => check(root, s, value, where).length === 0)) add('matches none of anyOf');
  if (schema.oneOf) {
    const hits = schema.oneOf.filter((s) => check(root, s, value, where).length === 0).length;
    if (hits !== 1) add(`must match exactly one of oneOf (matched ${hits})`);
  }
  if (schema.if && check(root, schema.if, value, where).length === 0 && schema.then) {
    errors.push(...check(root, schema.then, value, where));
  }
  return errors;
}

function validateFile(schemaPath, jsonPath) {
  const schema = JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
  const data = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  const docs = Array.isArray(data) && schema.type !== 'array' ? data : [data];
  return docs.flatMap((doc, i) => check(schema, schema, doc, docs.length > 1 ? `$[${i}]` : '$'));
}

function main() {
  const [schemaArg, jsonArg] = process.argv.slice(2);
  const jobs = schemaArg
    ? [[schemaArg, jsonArg]]
    : PAIRS.map((name) => [
        path.join(CONTRACTS, `${name}.schema.json`),
        path.join(CONTRACTS, 'examples', `${name}.example.json`),
      ]);
  let failed = 0;
  for (const [schemaPath, jsonPath] of jobs) {
    const errors = validateFile(schemaPath, jsonPath);
    const label = path.basename(jsonPath);
    if (errors.length === 0) console.log(`PASS ${label}`);
    else {
      failed += 1;
      console.log(`FAIL ${label}`);
      errors.forEach((e) => console.log(`  ${e}`));
    }
  }
  process.exitCode = failed ? 1 : 0;
}

main();
