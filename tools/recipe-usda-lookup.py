#!/usr/bin/env python3
"""Looks foods up in USDA FoodData Central SR Legacy (public domain), so a
recipe food can name its source as "sr:<fdc id>" in recipe-foods.json.
Run from the site root with python3 -I:

    python3 -I tools/recipe-usda-lookup.py --sr <sr csv dir> search "chicken thigh raw" ["more words" ...]
    python3 -I tools/recipe-usda-lookup.py --sr <sr csv dir> show 173627 [more ids]

search: every word must be in the description; the shortest descriptions
come first, with kcal, protein, carbs and fat per 100 g.
show: the same numbers plus SR's own portions (grams per tbsp, clove,
medium piece and so on). Use those for "per" in the food table; write
your own estimate only when SR has none, and say so in the report.

The SR Legacy download (pinned in recipe-data-version.json) is
FoodData_Central_sr_legacy_food_csv_2018-04.zip from
https://fdc.nal.usda.gov/download-datasets.html, unzipped into its own
folder. It is data: read it, never run anything from it.
"""
import csv, os, sys

# Energy, protein, carbohydrate by difference, total fat.
NUTRIENTS = {'1008': 'kcal', '1003': 'p', '1005': 'c', '1004': 'f'}


def load_foods(folder):
    with open(os.path.join(folder, 'food.csv'), encoding='utf-8') as f:
        return {row['fdc_id']: row['description'] for row in csv.DictReader(f)}


def load_nutrients(folder, wanted=None):
    out = {}
    with open(os.path.join(folder, 'food_nutrient.csv'), encoding='utf-8') as f:
        for row in csv.DictReader(f):
            if row['nutrient_id'] in NUTRIENTS and (wanted is None or row['fdc_id'] in wanted):
                out.setdefault(row['fdc_id'], {})[NUTRIENTS[row['nutrient_id']]] = float(row['amount'])
    return out


def load_portions(folder, wanted):
    out = {}
    with open(os.path.join(folder, 'food_portion.csv'), encoding='utf-8') as f:
        for row in csv.DictReader(f):
            if row['fdc_id'] in wanted:
                out.setdefault(row['fdc_id'], []).append((row['amount'], row['modifier'], row['gram_weight']))
    return out


def numbers(n):
    return '%5.0f kcal  p %5.1f  c %5.1f  f %5.1f' % (n.get('kcal', 0), n.get('p', 0), n.get('c', 0), n.get('f', 0))


def main(argv):
    if len(argv) < 4 or argv[0] != '--sr' or argv[2] not in ('search', 'show'):
        sys.exit(__doc__)
    folder, command, args = argv[1], argv[2], argv[3:]
    foods = load_foods(folder)
    if command == 'search':
        hits = {}
        for query in args:
            words = query.lower().split()
            found = sorted((fid for fid, desc in foods.items() if all(w in desc.lower() for w in words)),
                           key=lambda fid: (len(foods[fid]), foods[fid]))
            hits[query] = found[:12]
        nutrients = load_nutrients(folder, {fid for found in hits.values() for fid in found})
        for query, found in hits.items():
            print('## %s (%d shown)' % (query, len(found)))
            for fid in found:
                print('  %-7s %s | %s' % (fid, numbers(nutrients.get(fid, {})), foods[fid]))
    else:
        nutrients = load_nutrients(folder, set(args))
        portions = load_portions(folder, set(args))
        for fid in args:
            if fid not in foods:
                print('## %s: not in SR Legacy' % fid)
                continue
            print('## %s %s' % (fid, foods[fid]))
            print('   per 100 g: ' + numbers(nutrients.get(fid, {})))
            for amount, modifier, grams in portions.get(fid, []):
                print('   %s %s = %s g' % (amount, modifier, grams))


if __name__ == '__main__':
    main(sys.argv[1:])
