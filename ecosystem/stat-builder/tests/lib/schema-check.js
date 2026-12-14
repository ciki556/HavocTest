// A small JSON Schema checker for the subset the HAVOC contracts use. No npm.
// Keywords: $ref (local), type, const, enum, required, properties, additionalProperties,
// propertyNames, minProperties, items, minItems, maxItems, uniqueItems, minimum, maximum,
// minLength, maxLength, pattern, oneOf, anyOf, allOf. "format" is not checked.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

function typeOf(v) {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  if (typeof v === 'number') return Number.isInteger(v) ? 'integer' : 'number';
  return typeof v;
}

function typeOk(expected, v) {
  const actual = typeOf(v);
  return expected === actual || (expected === 'number' && actual === 'integer');
}

function resolve(root, ref) {
  if (!ref.startsWith('#/')) throw new Error('Only local refs: ' + ref);
  return ref.slice(2).split('/').reduce((node, key) => node[key], root);
}

function check(root, schema, v, at) {
  if (schema === true) return [];
  if (schema === false) return [at + ': not allowed'];
  const errs = [];
  const add = (m) => errs.push(at + ': ' + m);
  if (schema.$ref) errs.push(...check(root, resolve(root, schema.$ref), v, at));
  if (schema.type && ![].concat(schema.type).some((t) => typeOk(t, v))) add('wrong type ' + typeOf(v));
  if ('const' in schema && JSON.stringify(schema.const) !== JSON.stringify(v)) add('must be ' + JSON.stringify(schema.const));
  if (schema.enum && !schema.enum.some((e) => JSON.stringify(e) === JSON.stringify(v))) add('not in enum: ' + JSON.stringify(v));
  if (typeof v === 'number') {
    if (schema.minimum !== undefined && v < schema.minimum) add('below ' + schema.minimum);
    if (schema.maximum !== undefined && v > schema.maximum) add('above ' + schema.maximum);
  }
  if (typeof v === 'string') {
    if (schema.minLength !== undefined && v.length < schema.minLength) add('too short');
    if (schema.maxLength !== undefined && v.length > schema.maxLength) add('too long');
    if (schema.pattern && !new RegExp(schema.pattern, 'u').test(v)) add('does not match ' + schema.pattern);
  }
  if (Array.isArray(v)) {
    if (schema.minItems !== undefined && v.length < schema.minItems) add('too few items');
    if (schema.maxItems !== undefined && v.length > schema.maxItems) add('too many items');
    if (schema.uniqueItems && new Set(v.map((x) => JSON.stringify(x))).size !== v.length) add('items not unique');
    if (schema.items) v.forEach((x, i) => errs.push(...check(root, schema.items, x, at + '[' + i + ']')));
  }
  if (typeOf(v) === 'object') {
    const keys = Object.keys(v);
    (schema.required || []).filter((k) => !(k in v)).forEach((k) => add('missing ' + k));
    if (schema.minProperties !== undefined && keys.length < schema.minProperties) add('too few fields');
    const props = schema.properties || {};
    keys.forEach((k) => {
      if (schema.propertyNames) errs.push(...check(root, schema.propertyNames, k, at + '.<' + k + '>'));
      if (k in props) errs.push(...check(root, props[k], v[k], at + '.' + k));
      else if (schema.additionalProperties !== undefined) errs.push(...check(root, schema.additionalProperties, v[k], at + '.' + k));
    });
  }
  if (schema.allOf) schema.allOf.forEach((s) => errs.push(...check(root, s, v, at)));
  if (schema.anyOf && !schema.anyOf.some((s) => check(root, s, v, at).length === 0)) add('matches none of anyOf');
  if (schema.oneOf && schema.oneOf.filter((s) => check(root, s, v, at).length === 0).length !== 1) add('must match exactly one of oneOf');
  return errs;
}

function loadSchema(name) {
  const file = path.resolve(__dirname, '../../../contracts', name + '.schema.json');
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function validate(schema, value) {
  return check(schema, schema, value, '$');
}

module.exports = { validate, loadSchema };
