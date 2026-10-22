#!/usr/bin/env python3
"""Builds the food plan's recipe data (recipe-index.json, recipe-text-<lang>.json
and recipe-licence.txt) in the site root from our recipe files in tools/recipes/.
Run from the site root with python3 -I (stdlib only):

    python3 -I tools/build-recipe-data.py --unitools <recipes.json> --sr <sr csv dir or zip> [--ciqual <dir>]
            [--check <group>]   validate one group (and the base table), print its table; writes nothing
            [--fixture]         build tools/recipes/fixture.json into zz-food-fixture-*.json (test data)
    python3 -I tools/build-recipe-data.py --lang es|fr|de
                                validate tools/recipes/text-<lang>.json against the built
                                recipe-index.json and recipe-text-en.json (no sources needed),
                                write recipe-text-<lang>.json and bump DATA_VERSION if it changed

With none of them it builds everything (every language too), bumps
DATA_VERSION in food-plan-engine.js (and credits.html's data-version) when
the output changed, and prints the coverage table.

HOW-TO for the content builders (mains-a, mains-b, breakfasts, snacks, extras)
------------------------------------------------------------------------
Your files: tools/recipes/<group>.json, <group>.foods.json, <group>.photos.json.
Each group file already holds one worked example: keep it, copy its shape.
tools/recipes/fixture.json has 19 more finished recipes (adobo, souvlaki,
salmon traybake, tofu stir-fry, suya ...): copy any that are on your list.

1. Write the recipe (format: build spec section 4.2). Amounts are for
   "servings" people. Lines name a food key; "unit" is one of
   g kg ml l tsp tbsp piece clove slice sprig pinch taste. "scale" is lin
   (most things), damp (spices, garlic, sauces) or fixed (salt to taste).
   "eat" < 1 for frying oil or a marinade poured away. "uses" lists the
   lines first added in a step (each line in one step at most). A wait
   worth a timer gets "timer": true, "min" (and "max" for "5 to 10 min")
   and its time phrase wrapped once in [[...]].
   UniTools recipes: "ut" on each line is the UniTools ingredient id; every
   UniTools ingredient is mapped or listed in "dropped" with why. Say what
   we changed in "changed" (one sentence).
2. Foods: look in tools/recipe-foods.json first. Add only missing foods to
   <group>.foods.json, same shape, with complete and conservative tags
   (spec 4.3: soy sauce = soy + gluten, stock = celery gluten soy milk,
   bread = gluten sesame soy milk eggs lupin, wine = alcohol grape sulphites,
   coriander leaf or seed has "coriander", mushrooms have "mushroom").
   When unsure, tag it. Find the USDA id with
       python3 -I tools/recipe-usda-lookup.py --sr <sr dir> search "chickpeas canned"
       python3 -I tools/recipe-usda-lookup.py --sr <sr dir> show 173800
   and take grams per tbsp, clove or piece from "show" (SR's own portions).
   A stand-in ("standin:sr:<id>") needs a "why". "raw": true marks a food
   eaten raw or undercooked; the build refuses it. --check reads only the
   base table and your own foods file: if another group already added a
   food you need, add it to yours with exactly the same data (the full
   build stops on two different definitions of one key).
3. Photos: put {"<id>": {"file": "File:....jpg", "focus": [x%, y%],
   "looked": "<what you checked>"}} or {"<id>": null} in <group>.photos.json,
   then fill "meta" from Commons and download the thumbnails to look at:
       python3 -I tools/recipe-photo-fetch.py tools/recipes/<group>.photos.json --download <your $S/food-dl-<group>/>
   Open every thumbnail before you write "looked". Allowed: CC0, public
   domain, CC BY, CC BY-SA (any version). No people, no logos, same dish
   and same main protein. No photo is fine (null = a plain tile).
   To find a UniTools photo's original on Commons, the earlier tracing
   scripts (trace_photo.py, trace_by_user.py: search by name and author,
   then compare difference hashes) are in the scratchpad's rp-scripts folder.
4. Check until clean (errors stop it, warnings are worth fixing):
       python3 -I tools/build-recipe-data.py --unitools <recipes.json> --sr <sr dir> --ciqual <ciqual dir> --check <group>
   The table shows kcal, protein, carbs, fat and protein per 100 kcal per
   serving, the allergens, the diets it fits and the minutes. The Atwater
   check counts fibre at 2 kcal/g and alcohol at 7 kcal/g, so wine and
   greens pass; if it still fails, a gram weight or a food id is wrong.

Sources, pinned in tools/recipe-data-version.json so a rebuild gives the same:
  UniTools World Recipes (CC BY-SA 4.0): https://theunitools.com/en/data
    recipes.json; we adapt the text, keep their ingredient ids as "ut".
    The pinned file at a fixed address (unitools_url in the version file):
    https://raw.githubusercontent.com/farcrak/unitools-recipes/2f554073f7e730b18d707fe1164d18308f6ec16c/unitools-recipes-v1.json
  USDA FoodData Central, SR Legacy (public domain): calories and macros.
    https://fdc.nal.usda.gov/download-datasets.html (CSV, April 2018);
    the zip or its unzipped folder, both checked against the pins.
  Anses CIQUAL 2020 (Licence Ouverte): only foods SR lacks (soy yogurt, smoked tofu);
    the folder's compo_2020_07_07.xml is checked against its pin.
  Wikimedia Commons: photos, each under its own licence (tools/recipe-photo-fetch.py).
Allergens and diets are worked out here from our own food table, never taken
from UniTools.
"""
import csv, datetime, hashlib, io, json, os, re, sys, zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
# Written to the site root, not a folder: the site's upload has dropped
# subfolders before (icons/ on 2026-10-07, exercise-data/ on 2026-10-11).
OUT = os.path.join(HERE, '..')
RECIPES = os.path.join(HERE, 'recipes')
# extras: simple recipes of our own added at the merge where a diet had too few.
GROUPS = ['mains-a', 'mains-b', 'breakfasts', 'snacks', 'extras']
LANGS = ['es', 'fr', 'de']
INDEX_FILE = 'recipe-index.json'
TEXT_FILE = 'recipe-text-{}.json'
FIXTURE_PREFIX = 'zz-food-fixture-'

ALLERGENS = {'gluten', 'crustaceans', 'molluscs', 'eggs', 'fish', 'peanuts', 'soy', 'milk', 'nuts', 'coconut',
             'celery', 'mustard', 'sesame', 'sulphites', 'lupin'}
CONTAINS = {'pork', 'beef', 'lamb', 'poultry', 'game', 'meat-unknown', 'fish-nonkosher', 'alcohol', 'grape',
            'gelatin', 'honey', 'rennet-animal', 'cheese', 'mushroom', 'coriander'}
# halal-soy, halal-tofu: brewed soy sauce holds a little alcohol. no-gelatin: some
# yogurts and sour creams are set with it. whey: made in cheese making, rennet unknown.
BUY = {'halal-meat', 'kosher-meat', 'kosher-cheese', 'veg-rennet', 'vegan-bread', 'halal-soy', 'halal-tofu',
       'no-gelatin', 'whey'}
AISLES = {'produce', 'meat-fish', 'dairy-eggs', 'bakery', 'frozen', 'pantry', 'spices', 'none'}
UNITS = ['g', 'kg', 'ml', 'l', 'tsp', 'tbsp', 'piece', 'clove', 'slice', 'sprig', 'pinch', 'taste']
SCALES = {'lin', 'damp', 'fixed'}
MEALS = {'breakfast', 'lunch', 'dinner', 'snack'}
# A teaspoon and a tablespoon in millilitres, for liquids that have a density.
TSP_ML, TBSP_ML = 4.93, 14.79

# ---------------------------------------------------------------- the diet rules (spec 3.4), written once
MEAT = {'pork', 'beef', 'lamb', 'poultry', 'game', 'meat-unknown'}
NOT_VEGETARIAN = MEAT | {'fish', 'fish-nonkosher', 'crustaceans', 'molluscs', 'gelatin', 'rennet-animal'}
DIET_OUT = {
    'vegetarian': NOT_VEGETARIAN,
    'vegan': NOT_VEGETARIAN | {'eggs', 'milk', 'honey'},
    'pescatarian': MEAT | {'gelatin', 'rennet-animal'},
    'halal': {'pork', 'alcohol', 'grape', 'gelatin', 'rennet-animal', 'meat-unknown'},
    'kosher': {'pork', 'crustaceans', 'molluscs', 'fish-nonkosher', 'game', 'meat-unknown', 'gelatin', 'grape', 'alcohol'},
}
DIETS = ['vegetarian', 'vegan', 'pescatarian', 'halal', 'kosher']


def fits(tags):
    """The diets a recipe with these allergen and contains tags fits ("everything" is implied)."""
    out = []
    for diet in DIETS:
        if tags & DIET_OUT[diet]:
            continue
        # Kosher also keeps meat apart from milk and from fish.
        if diet == 'kosher' and tags & MEAT and tags & {'milk', 'fish', 'fish-nonkosher'}:
            continue
        out.append(diet)
    return out


# Photo licences we may use in a paid app: CC0, public domain, CC BY and CC BY-SA, any version or port.
LICENCE_OK = re.compile(r'^(CC0( 1\.0)?|Public domain|CC BY(-SA)? \d\.\d( [a-z]{2,3})?)$', re.I)

errors, warnings = [], []


def fail(where, text):
    errors.append(f'{where}: {text}')


def warn(where, text):
    warnings.append(f'{where}: {text}')


def load_json(path, default=None):
    if not os.path.exists(path):
        return default
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def sha256(path):
    digest = hashlib.sha256()
    with open(path, 'rb') as f:
        for block in iter(lambda: f.read(1 << 20), b''):
            digest.update(block)
    return digest.hexdigest()


# ---------------------------------------------------------------- sources
def read_sr(path, wanted, pins):
    """kcal, protein, carbs and fat per 100 g for the wanted SR ids, plus fibre
    and alcohol for the Atwater check. The path is the unzipped CSV folder or
    the zip itself; either way it is checked against its pin."""
    if zipfile.is_zipfile(path):
        if sha256(path) != pins.get('sr_zip_sha256'):
            fail('sources', f'{path} is not the pinned SR Legacy zip')
        archive = zipfile.ZipFile(path)
        name = next(n for n in archive.namelist() if n.endswith('/food_nutrient.csv') or n == 'food_nutrient.csv')
        handle = io.TextIOWrapper(archive.open(name), encoding='utf-8')
    else:
        csv_path = os.path.join(path, 'food_nutrient.csv')
        if sha256(csv_path) != pins.get('sr_csv_sha256'):
            fail('sources', f'{csv_path} is not the pinned SR Legacy food_nutrient.csv')
        handle = open(csv_path, encoding='utf-8')
    fields = {'1008': 'kcal', '1003': 'p', '1005': 'c', '1004': 'f', '1079': 'fib', '1018': 'alc'}
    out = {}
    with handle:
        for row in csv.DictReader(handle):
            if row['fdc_id'] in wanted and row['nutrient_id'] in fields:
                out.setdefault(row['fdc_id'], {})[fields[row['nutrient_id']]] = float(row['amount'])
    # SR's carbohydrate is "by difference", so it holds the fibre.
    for values in out.values():
        values['atw'] = atwater_of(values, fibre_in_carbs=True)
    return out


def atwater_of(v, fibre_in_carbs):
    """kcal per 100 g from the macros: 4 per g protein and carbohydrate, 9 per g
    fat, 2 per g fibre and 7 per g alcohol (so wine and greens check out too)."""
    fibre, alcohol = v.get('fib', 0), v.get('alc', 0)
    carbs = v.get('c', 0) - (fibre if fibre_in_carbs else 0)
    return v.get('p', 0) * 4 + carbs * 4 + v.get('f', 0) * 9 + fibre * 2 + alcohol * 7


def read_ciqual(folder, wanted, pins):
    """The same four numbers from CIQUAL 2020 (codes 328 kcal, 25000 protein,
    31000 carbohydrate, 40000 fat; 34100 fibre and 60000 alcohol for the
    Atwater check). Values use a decimal comma; '-' and 'traces' count as 0."""
    fields = {'328': 'kcal', '25000': 'p', '31000': 'c', '40000': 'f', '34100': 'fib', '60000': 'alc'}
    xml_path = os.path.join(folder, 'compo_2020_07_07.xml')
    if sha256(xml_path) != pins.get('ciqual_xml_sha256'):
        fail('sources', f'{xml_path} is not the pinned CIQUAL 2020 compo_2020_07_07.xml')
    text = open(xml_path, encoding='windows-1252').read()
    out = {}
    pattern = r'<alim_code>\s*(\d+)\s*</alim_code>\s*<const_code>\s*(\d+)\s*</const_code>\s*<teneur>\s*([^<]*?)\s*</teneur>'
    for code, const, value in re.findall(pattern, text):
        if code in wanted and const in fields:
            value = value.replace(',', '.').replace('<', '').strip()
            try:
                number = float(value)
            except ValueError:
                number = 0.0
            out.setdefault(code, {})[fields[const]] = number
    # CIQUAL's carbohydrate leaves the fibre out.
    for values in out.values():
        values['atw'] = atwater_of(values, fibre_in_carbs=False)
    return out


# ---------------------------------------------------------------- foods
FOOD_KEYS = {'name', 'one', 'src', 'why', 'per', 'ml', 'aisle', 'al', 'has', 'buy', 'count', 'list', 'raw'}


def check_food(key, food, where):
    missing = FOOD_KEYS - set(food)
    if missing:
        fail(where, f'food {key} lacks {", ".join(sorted(missing))}')
        return
    src = food['src']
    if not re.fullmatch(r'(standin:)?(sr|ciqual):\d+|zero', src or ''):
        fail(where, f'food {key} has an unknown src {src!r}')
    if src.startswith('standin:') and not food['why']:
        fail(where, f'food {key} is a stand-in without a why')
    if food['aisle'] not in AISLES:
        fail(where, f'food {key} has an unknown aisle {food["aisle"]!r}')
    for field, allowed in (('al', ALLERGENS), ('has', CONTAINS), ('buy', BUY)):
        bad = set(food[field]) - allowed
        if bad:
            fail(where, f'food {key} has unknown {field} tags {sorted(bad)}')
    bad_units = set(food['per']) - {'tsp', 'tbsp', 'piece', 'clove', 'slice', 'sprig', 'pinch'}
    if bad_units:
        fail(where, f'food {key} has grams for unknown units {sorted(bad_units)}')


def load_foods(groups):
    """The base table plus each group's own foods. A food defined twice must
    be defined the same way."""
    base_path = os.path.join(HERE, 'recipe-foods.json')
    foods = load_json(base_path, {})
    origin = {key: 'recipe-foods.json' for key in foods}
    for key, food in foods.items():
        check_food(key, food, 'recipe-foods.json')
    for group in groups:
        name = f'{group}.foods.json'
        for key, food in (load_json(os.path.join(RECIPES, name), {}) or {}).items():
            check_food(key, food, name)
            if key in foods and foods[key] != food:
                fail(name, f'food {key} is already defined differently in {origin[key]}')
            foods.setdefault(key, food)
            origin.setdefault(key, name)
    return foods


def grams_per(food, unit):
    """Grams in one unit of this food, or None."""
    per, ml = food['per'], food['ml']
    if unit == 'g':
        return 1.0
    if unit == 'kg':
        return 1000.0
    if unit in ('ml', 'l'):
        return ml * (1000 if unit == 'l' else 1) if ml else None
    if unit in per:
        return per[unit]
    if unit == 'tsp':
        return per['tbsp'] / 3 if 'tbsp' in per else (ml * TSP_ML if ml else None)
    if unit == 'tbsp':
        return per['tsp'] * 3 if 'tsp' in per else (ml * TBSP_ML if ml else None)
    if unit == 'pinch':
        tsp = grams_per(food, 'tsp')
        return tsp / 16 if tsp else None
    return None


def full_per(food):
    """The food's grams per unit with tsp, tbsp and pinch filled in where they
    follow from each other or from the density, for the engine's amounts."""
    out = dict(food['per'])
    for unit in ('tsp', 'tbsp', 'pinch'):
        if unit not in out:
            grams = grams_per(food, unit)
            if grams:
                out[unit] = round(grams, 2)
    return out


# ---------------------------------------------------------------- recipes
RECIPE_KEYS = {'id', 'src', 'country', 'meals', 'servings', 'active', 'total', 'keeps', 'spicy', 'name', 'summary',
               'warn', 'lines', 'steps'}


def build_recipe(r, where, foods, nutrition, unitools):
    rid = r.get('id', '?')
    here = f'{where} {rid}'
    missing = RECIPE_KEYS - set(r)
    if missing:
        fail(here, f'missing {", ".join(sorted(missing))}')
        return None
    if not re.fullmatch(r'(u|own)-[a-z0-9-]+', rid):
        fail(here, 'the id must be u-<UniTools slug> or own-<slug>')
    is_ut = r['src'] == 'unitools'
    if r['src'] not in ('unitools', 'own') or rid.startswith('u-') != is_ut:
        fail(here, 'src must be "unitools" for u- ids and "own" for own- ids')
    if not r['meals'] or set(r['meals']) - MEALS:
        fail(here, 'meals must be a non-empty list of breakfast, lunch, dinner, snack')
    if not isinstance(r['servings'], (int, float)) or r['servings'] <= 0:
        fail(here, 'servings must be more than 0')
        return None
    if not (isinstance(r['active'], int) and isinstance(r['total'], int) and 0 < r['active'] <= r['total']):
        fail(here, 'active and total are whole minutes, with active at most total')
    if r['total'] > 60:
        warn(here, f'total is {r["total"]} min (over 60)')
    if r['spicy'] not in (0, 1, 2) or not isinstance(r['keeps'], int) or r['keeps'] < 0:
        fail(here, 'spicy is 0, 1 or 2 and keeps is a whole number of days')
    if r['country'] is not None and not re.fullmatch(r'[A-Z]{2}', r['country']):
        fail(here, 'country is an ISO 3166-1 alpha-2 code or null')
    for field in ('name', 'summary', 'warn', 'changed'):
        value = r.get(field)
        if value and re.search('[–—‘’]', value):
            fail(here, f'{field} has an en or em dash or a curly apostrophe')

    source = None
    if is_ut:
        source = unitools.get(r.get('slug'))
        if not source or rid != 'u-' + r.get('slug', ''):
            fail(here, f'no UniTools recipe with the slug {r.get("slug")!r}')
        if not r.get('changed'):
            fail(here, 'UniTools recipes say what we changed in "changed"')

    lines, eaten = [], {'kcal': 0.0, 'p': 0.0, 'c': 0.0, 'f': 0.0, 'atw': 0.0}
    tags, buy, mapped = set(), set(), set()
    if len(r['lines']) > 12:
        warn(here, f'{len(r["lines"])} lines (over 12)')
    for i, line in enumerate(r['lines']):
        at = f'{here} line {i}'
        food = foods.get(line.get('food'))
        if food is None:
            fail(at, f'unknown food {line.get("food")!r}')
            continue
        unit, scale = line.get('unit'), line.get('scale')
        if unit not in UNITS:
            fail(at, f'unknown unit {unit!r}')
            continue
        if scale not in SCALES:
            fail(at, f'unknown scale {scale!r}')
        if food['raw']:
            fail(at, f'{line["food"]} is eaten raw or undercooked; no raw dishes')
        eat = line.get('eat', 1)
        if not (0 <= eat <= 1):
            fail(at, 'eat is a share from 0 to 1')
        if line.get('ut'):
            mapped.add(line['ut'])
        tags |= set(food['al']) | set(food['has'])
        buy |= set(food['buy'])
        if unit == 'taste':
            lines.append({'food': line['food'], 'g': 0, 'q': None, 'unit': 'taste', 'scale': 'fixed'})
            continue
        q = line.get('q')
        factor = grams_per(food, unit)
        if not isinstance(q, (int, float)) or q <= 0:
            fail(at, 'q must be more than 0 (or use the unit "taste")')
            continue
        if factor is None:
            fail(at, f'no gram weight for {unit} of {line["food"]}')
            continue
        grams = q * factor * eat / r['servings']
        values = nutrition.get(line['food'])
        if values is None:
            fail(at, f'no nutrition for {line["food"]}')
            continue
        for k in eaten:
            eaten[k] += grams * values[k] / 100
        lines.append({'food': line['food'], 'g': round(grams, 1), 'q': round(q / r['servings'], 3),
                      'unit': unit, 'scale': scale})

    if source:
        ids = {ing['id'] for ing in source['ingredients']}
        dropped = {d.get('ut') for d in r.get('dropped') or []}
        for d in r.get('dropped') or []:
            if not d.get('why'):
                fail(here, f'dropped {d.get("ut")} says no why')
        stray = (mapped | dropped) - ids
        if stray:
            fail(here, f'UniTools has no ingredients {sorted(stray)}')
        left = ids - mapped - dropped
        if left:
            fail(here, f'UniTools ingredients neither mapped nor dropped: {sorted(left)}')

    # Steps: text with at most one [[time phrase]], minutes, timer and the lines each one adds.
    steps, used = [], {}
    for n, step in enumerate(r['steps']):
        at = f'{here} step {n + 1}'
        text = step.get('text', '')
        opens, closes = text.count('[['), text.count(']]')
        if opens != closes or re.search(r'\[\[[^\]]*\[\[|\]\][^\[]*\]\]', text) or (opens and text.index('[[') > text.index(']]')):
            fail(at, 'unbalanced [[ ]]')
        if opens > 1:
            fail(at, 'more than one [[ ]] phrase')
        if re.search('[–—‘’]', text):
            fail(at, 'an en or em dash or a curly apostrophe')
        if len(text) > 220:
            warn(at, f'{len(text)} characters (over 220)')
        if step.get('timer'):
            if not isinstance(step.get('min'), (int, float)):
                fail(at, 'timer: true needs min')
            if not opens:
                warn(at, 'timer: true without a [[ ]] phrase')
        if step.get('max') is not None and (step.get('min') is None or step['max'] <= step['min']):
            fail(at, 'max must be more than min')
        for index in step.get('uses', []):
            if not isinstance(index, int) or not 0 <= index < len(r['lines']):
                fail(at, f'uses {index} is out of range')
            elif index in used:
                fail(at, f'line {index} is already used by step {used[index]}')
            else:
                used[index] = n + 1
        steps.append({'min': step.get('min'), 'max': step.get('max'), 'timer': bool(step.get('timer')),
                      'uses': step.get('uses', [])})
    for i, line in enumerate(r['lines']):
        if i not in used and line.get('unit') != 'taste':
            warn(here, f'line {i} ({line.get("food")}) is used by no step, so cook mode never lists it')

    kcal = eaten['kcal']
    if kcal <= 0:
        fail(here, 'no calories')
        return None
    atwater = eaten['atw']
    if abs(atwater / kcal - 1) > 0.10:
        fail(here, f'Atwater {atwater:.0f} is more than 10% from {kcal:.0f} kcal')
    pd = eaten['p'] / kcal * 100
    low = {'breakfast': 5, 'snack': 6}.get(r['meals'][0], 6)
    if pd < low:
        warn(here, f'{pd:.1f} g protein per 100 kcal (under {low})')
    if source:
        theirs = source['nutritionPerServing']['calories']
        if theirs and abs(kcal / theirs - 1) > 0.25:
            warn(here, f'{kcal:.0f} kcal a serving, UniTools says {theirs}')

    allergens = sorted(tags & ALLERGENS)
    contains = sorted(tags & CONTAINS)
    return {
        'id': rid, 'src': r['src'], 'slug': r.get('slug') if is_ut else None, 'country': r['country'],
        'meals': r['meals'], 'active': r['active'], 'total': r['total'], 'keeps': r['keeps'], 'spicy': r['spicy'],
        'lines': lines, 'steps': steps,
        'per': {'kcal': round(kcal), 'p': round(eaten['p'], 1), 'c': round(eaten['c'], 1), 'f': round(eaten['f'], 1),
                'pd': round(pd, 1)},
        'allergens': allergens, 'contains': contains, 'fits': fits(tags), 'buy': sorted(buy),
        'photo': None, 'wikidata': r.get('wikidata'),
    }


def english_text(r):
    entry = {'name': r['name'], 'summary': r['summary'], 'lines': [line.get('note') or '' for line in r['lines']],
             'steps': [s['text'] for s in r['steps']], 'changed': r.get('changed'), 'warn': r.get('warn')}
    entry['from'] = text_hash(entry)
    return entry


def text_hash(entry):
    core = {k: entry.get(k) for k in ('name', 'summary', 'lines', 'steps', 'changed', 'warn')}
    return hashlib.sha1(json.dumps(core, ensure_ascii=False, sort_keys=True).encode('utf-8')).hexdigest()


# ---------------------------------------------------------------- photos
def build_photo(pick, where):
    """The index photo from a <group>.photos.json entry (null = no photo)."""
    if pick is None:
        return None
    meta = pick.get('meta')
    if not meta:
        fail(where, 'photo has no meta: run tools/recipe-photo-fetch.py on the photo file')
        return None
    if not pick.get('looked'):
        fail(where, 'photo has no "looked": open the thumbnail and say what you checked')
    if not LICENCE_OK.match(meta.get('lic') or ''):
        fail(where, f'photo licence {meta.get("lic")!r} is not CC0, public domain, CC BY or CC BY-SA')
    if not (meta.get('by') or '').strip():
        fail(where, 'photo has no author')
    if meta.get('restrictions'):
        fail(where, f'photo has restrictions: {meta["restrictions"]}')
    if meta.get('deletion'):
        fail(where, f'photo is up for deletion or lacks a licence: {meta["deletion"]}')
    if not re.search(r'\.(jpe?g|png)$', meta.get('thumb', ''), re.I):
        fail(where, 'photo is not a JPEG or PNG')
    if meta.get('w') not in (960, 500, 330):
        fail(where, 'photo w must be 960, 500 or 330')
    focus = pick.get('focus') or [50, 50]
    if len(focus) != 2 or not all(0 <= v <= 100 for v in focus):
        fail(where, 'focus is [x, y] in percent')
    # Flickr imports put "by" in front of the name ("by stu_spivack"); the app says "Photo: <author>".
    by = re.sub(r'^by\s+', '', meta['by'].strip(), flags=re.I)
    return {'thumb': meta['thumb'], 'w': meta['w'], 'focus': focus, 'by': by, 'lic': meta['lic'],
            'licUrl': meta.get('licUrl'), 'page': meta['page']}


# ---------------------------------------------------------------- one run
def read_group(name):
    data = load_json(os.path.join(RECIPES, f'{name}.json'))
    if data is None:
        fail(name, f'tools/recipes/{name}.json is missing')
        return []
    return data.get('recipes', [])


def build(names, args, pins):
    """Validates and builds the named groups. Returns (index, text_en, rows)."""
    unitools = {}
    if args.get('unitools'):
        if sha256(args['unitools']) != pins.get('unitools_sha256'):
            fail('sources', f'{args["unitools"]} is not the pinned UniTools recipes.json')
        unitools = {r['slug']: r for r in load_json(args['unitools'])['recipes']}
    else:
        fail('sources', '--unitools is needed')
    foods = load_foods(names)
    groups = {name: read_group(name) for name in names}
    used = {line.get('food') for recipes in groups.values() for r in recipes for line in r.get('lines', [])}
    wanted_sr = {foods[k]['src'].split(':')[-1] for k in used if k in foods and ':sr:' in ':' + foods[k]['src']}
    wanted_ciqual = {foods[k]['src'].split(':')[-1] for k in used if k in foods and 'ciqual:' in foods[k]['src']}
    sr = read_sr(args['sr'], wanted_sr, pins) if args.get('sr') else {}
    if not args.get('sr'):
        fail('sources', '--sr is needed')
    ciqual = {}
    if wanted_ciqual:
        if args.get('ciqual'):
            ciqual = read_ciqual(args['ciqual'], wanted_ciqual, pins)
        else:
            fail('sources', '--ciqual is needed for ' + ', '.join(sorted(k for k in used if k in foods and 'ciqual:' in foods[k]['src'])))
    nutrition = {}
    for key in used:
        food = foods.get(key)
        if not food:
            continue
        if food['src'] == 'zero':
            nutrition[key] = {'kcal': 0, 'p': 0, 'c': 0, 'f': 0, 'atw': 0}
            continue
        code = food['src'].split(':')[-1]
        values = (ciqual if 'ciqual:' in food['src'] else sr).get(code)
        if values and all(k in values for k in ('kcal', 'p', 'c', 'f')):
            nutrition[key] = values
        else:
            fail('foods', f'{key}: {food["src"]} has no calories and macros in the source')

    index, text, rows, seen = [], {}, [], {}
    for name, recipes in groups.items():
        photos = load_json(os.path.join(RECIPES, f'{name}.photos.json'), {}) or {}
        for r in recipes:
            rid = r.get('id')
            if rid in seen:
                fail(name, f'{rid} is also in {seen[rid]}')
                continue
            seen[rid] = name
            built = build_recipe(r, name, foods, nutrition, unitools)
            if built is None:
                continue
            if rid in photos:
                built['photo'] = build_photo(photos[rid], f'{name} {rid} photo')
            else:
                warn(f'{name} {rid}', f'no entry in {name}.photos.json (no photo)')
            index.append(built)
            text[rid] = english_text(r)
            rows.append((name, r, built))
    used_foods = sorted({line['food'] for r in index for line in r['lines']})
    index_foods = {}
    for key in used_foods:
        food, values = foods[key], nutrition.get(key, {})
        index_foods[key] = {'kcal': round(values.get('kcal', 0), 1), 'p': round(values.get('p', 0), 1),
                            'c': round(values.get('c', 0), 1), 'f': round(values.get('f', 0), 1),
                            'src': food['src'], 'aisle': food['aisle'], 'per': full_per(food), 'ml': food['ml'],
                            'al': food['al'], 'has': food['has'], 'buy': food['buy'], 'count': food['count'],
                            'list': food['list']}
    text_en = {'lang': 'en', 'foods': {k: {'name': foods[k]['name'], 'one': foods[k]['one']} for k in used_foods},
               'recipes': text}
    return {'foods': index_foods, 'recipes': index}, text_en, rows, foods


def translate(lang, source_name, text_en, index):
    """Checks a translation file against the English text and returns the
    recipe-text-<lang>.json content. Missing recipes fall back to English in the app."""
    data = load_json(os.path.join(RECIPES, source_name))
    if data is None:
        fail(lang, f'tools/recipes/{source_name} is missing')
        return None
    steps_of = {r['id']: len(r['steps']) for r in index['recipes']}
    lines_of = {r['id']: len(r['lines']) for r in index['recipes']}
    foods, untranslated = {}, []
    for key, en in text_en['foods'].items():
        mine = (data.get('foods') or {}).get(key)
        if mine and mine.get('name'):
            foods[key] = {'name': mine['name'], 'one': mine.get('one') or mine['name']}
        else:
            untranslated.append(key)
    if untranslated:
        warn(lang, f'{len(untranslated)} foods are not translated (English shows): {", ".join(untranslated)}')
    missing = sorted(set(text_en['recipes']) - set(data.get('recipes') or {}))
    if missing:
        warn(lang, f'{len(missing)} recipes are not translated (English shows): {", ".join(missing)}')
    recipes = {}
    for rid, entry in (data.get('recipes') or {}).items():
        at = f'{lang} {rid}'
        if rid not in text_en['recipes']:
            fail(at, 'no such recipe in the English text')
            continue
        en = text_en['recipes'][rid]
        if len(entry.get('steps', [])) != steps_of[rid]:
            fail(at, f'{len(entry.get("steps", []))} steps, the index has {steps_of[rid]}')
        if len(entry.get('lines', [])) != lines_of[rid]:
            fail(at, f'{len(entry.get("lines", []))} lines, the index has {lines_of[rid]}')
        for n, (mine, theirs) in enumerate(zip(entry.get('steps', []), en['steps'])):
            if mine.count('[[') != theirs.count('[[') or mine.count(']]') != theirs.count(']]'):
                fail(at, f'step {n + 1} lost or added a [[ ]] phrase')
        if entry.get('from') != en['from']:
            warn(at, 'translated from an older English text; check it against recipe-text-en.json')
        recipes[rid] = {'name': entry.get('name') or en['name'], 'summary': entry.get('summary') or en['summary'],
                        'lines': entry.get('lines', en['lines']), 'steps': entry.get('steps', en['steps']),
                        'changed': entry.get('changed') if en['changed'] else None,
                        'warn': entry.get('warn') if en['warn'] else None,
                        'from': en['from'], 'checked': entry.get('checked') is True}
    return {'lang': lang, 'foods': foods, 'recipes': recipes}


# ---------------------------------------------------------------- reports
def print_table(rows):
    print('%-28s %-22s %5s %5s %5s %5s %5s  %-7s  %s' % ('recipe', 'meals', 'kcal', 'p', 'c', 'f', 'p/100', 'min', 'allergens | contains | fits'))
    for name, r, built in rows:
        per = built['per']
        print('%-28s %-22s %5d %5.1f %5.1f %5.1f %5.1f  %-7s  %s | %s | %s' % (
            built['id'][:28], ','.join(built['meals']), per['kcal'], per['p'], per['c'], per['f'], per['pd'],
            f'{built["active"]}/{built["total"]}', ' '.join(built['allergens']) or '-',
            ' '.join(built['contains']) or '-', ' '.join(built['fits']) or '-'))


# The engine's time caps per meal (spec 3.5): (active, total) for 15, 30 and 60 minutes a day.
TIME_CAPS = {
    15: {'breakfast': (5, 10), 'snack': (5, 10), 'main': (15, 30)},
    30: {'breakfast': (10, 20), 'snack': (5, 15), 'main': (25, 45)},
    60: {'breakfast': (15, 30), 'snack': (10, 30), 'main': (45, 90)},
}


# The allergy answers (spec 3.2) and the allergen tags each one leaves out (spec 3.4).
ALLERGY_OUT = {'gluten': {'gluten'}, 'milk': {'milk'}, 'eggs': {'eggs'}, 'peanuts': {'peanuts'},
               'nuts': {'nuts', 'coconut'}, 'fish': {'fish', 'fish-nonkosher'}, 'shellfish': {'crustaceans', 'molluscs'},
               'soy': {'soy'}, 'sesame': {'sesame'}, 'mustard': {'mustard'}, 'celery': {'celery'},
               'sulphites': {'sulphites'}, 'lupin': {'lupin'}}
# Pairs the spec asks about by name (4.10), plus the thin ones the content builders found.
HARD_PAIRS = [('vegan', ['gluten']), ('vegetarian', ['milk', 'eggs']), ('halal', ['nuts', 'peanuts']),
              ('kosher', ['gluten']), ('vegan', ['soy']), ('vegan', ['peanuts']), ('vegan', ['gluten', 'soy']),
              ('everything', ['gluten', 'milk']), ('vegetarian', ['gluten']), ('pescatarian', ['fish'])]


def coverage(index):
    """Recipes per slot for each diet, under each time, with each single allergy
    left out, and for the hard pairs. A number under 7 (marked *) is a thin
    spot: the engine says the week repeats (under 3, that it can't fill it)."""
    recipes = index['recipes']

    def count(diet, allergies, minutes, slot):
        n = 0
        out = set().union(*(ALLERGY_OUT[a] for a in allergies)) if allergies else set()
        for r in recipes:
            if slot == 'main' and not set(r['meals']) & {'lunch', 'dinner'}:
                continue
            if slot != 'main' and slot not in r['meals']:
                continue
            if diet != 'everything' and diet not in r['fits']:
                continue
            if out & (set(r['allergens']) | set(r['contains'])):
                continue
            if minutes:
                active, total = TIME_CAPS[minutes][slot]
                if r['active'] > active or r['total'] > total:
                    continue
            n += 1
        return n

    def cell(diet, allergies, minutes):
        return ' / '.join('%2d%s' % (n, '*' if n < 7 else ' ') for n in
                          (count(diet, allergies, minutes, s) for s in ('breakfast', 'main', 'snack')))

    print('\nCoverage: breakfasts / lunch and dinner / snacks (* = under 7)')
    print('  %-34s %-19s %-19s %-19s %-19s' % ('', 'flexible', '60 min', '30 min', '15 min'))
    for diet in ['everything'] + DIETS:
        print('  %-34s %s' % (diet, '  '.join(cell(diet, [], m) for m in (0, 60, 30, 15))))
    print('With one allergy (flexible time):')
    print('  %-12s %s' % ('', ''.join('%-21s' % d for d in ['everything'] + DIETS)))
    for allergy in ALLERGY_OUT:
        print('  %-12s %s' % (allergy, ''.join('%-21s' % cell(d, [allergy], 0) for d in ['everything'] + DIETS)))
    print('Hard pairs:')
    for diet, allergies in HARD_PAIRS:
        label = diet + ' + no ' + ' + no '.join(allergies)
        print('  %-34s %s' % (label, '  '.join(cell(diet, allergies, m) for m in (0, 60, 30, 15))))


def licence_text(index, text_en):
    lines = [
        'Recipe data used by Brotein',
        '===========================',
        '',
        'recipe-index.json and recipe-text-*.json are built by',
        'tools/build-recipe-data.py from:',
        '',
        '1. UniTools World Recipes 2.0.0, by UniTools (theunitools.com)',
        '   https://theunitools.com/en/data',
        '   Licence: Creative Commons Attribution-ShareAlike 4.0 International',
        '   https://creativecommons.org/licenses/by-sa/4.0/',
        '   The recipes whose ids start with "u-" are adapted from it. We changed',
        '   them: amounts are scaled to each member, ingredients are named outright',
        '   (for example boneless, skinless thighs), some steps are shortened or',
        '   rewritten, tinned beans replace dried ones, and calories and macros are',
        '   worked out again from USDA data. Each recipe says what we changed in its',
        '   "changed" field. Our adapted text of these recipes (the "u-" entries in',
        '   recipe-text-*.json) is shared under the same licence, CC BY-SA 4.0.',
        '   Recipes whose ids start with "own-" are Brotein\'s own.',
        '',
        '2. USDA FoodData Central, SR Legacy (public domain)',
        '   U.S. Department of Agriculture, Agricultural Research Service, Beltsville',
        '   Human Nutrition Research Center. FoodData Central: SR Legacy, April 2018.',
        '   https://fdc.nal.usda.gov/',
        '   Calories, protein, carbohydrate and fat per 100 g.',
    ]
    if any('ciqual:' in f['src'] for f in index['foods'].values()):
        lines += ['',
                  '3. Anses. Ciqual French food composition table 2020.',
                  '   https://ciqual.anses.fr/  Licence Ouverte / Open Licence 2.0 (Etalab).',
                  '   Used only for foods SR Legacy lacks: ' +
                  ', '.join(text_en['foods'][k]['name'] for k, f in index['foods'].items() if 'ciqual:' in f['src']) + '.']
    if any(r.get('wikidata') for r in index['recipes']):
        lines += ['', '4. Wikidata (CC0), for some dish names. https://www.wikidata.org/']
    lines += ['', 'Photos (each under its own licence, from Wikimedia Commons, shown resized and cropped):', '']
    for r in index['recipes']:
        photo = r.get('photo')
        if photo:
            lines.append(f'- {text_en["recipes"][r["id"]]["name"]}: {photo["by"]}, {photo["lic"]}, {photo["page"]}')
    return '\n'.join(lines) + '\n'


def write_json(name, data):
    with open(os.path.join(OUT, name), 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
        f.write('\n')


def bump_version(index, text_en, langs):
    """The data is fetched as ?v=DATA_VERSION and the service worker keeps it,
    so any change to it needs a new DATA_VERSION in food-plan-engine.js (and
    the same number in credits.html's data-version). The hash covers the data
    and every language's text (langs: lang -> recipe-text-<lang>.json content),
    not the version or the date, so a rebuild of the same data keeps it."""
    texts = [langs.get(lang) for lang in LANGS]
    digest = hashlib.sha1(json.dumps([index, text_en, texts], ensure_ascii=False, sort_keys=True).encode('utf-8')).hexdigest()
    record_path = os.path.join(HERE, 'recipe-data-version.json')
    record = load_json(record_path, {})
    if record.get('hash') == digest:
        return record['version']
    engine = os.path.join(OUT, 'food-plan-engine.js')
    current = record.get('version', 1)
    text = open(engine, encoding='utf-8').read() if os.path.exists(engine) else ''
    found = re.search(r'const DATA_VERSION = (\d+);', text)
    if found:
        current = max(current, int(found.group(1)))
    version = current + (1 if record.get('hash') else 0)
    if found:
        open(engine, 'w', encoding='utf-8').write(re.sub(r'const DATA_VERSION = \d+;', f'const DATA_VERSION = {version};', text, count=1))
    else:
        print('note: food-plan-engine.js has no "const DATA_VERSION = N;" line yet; set it to', version)
    credits = os.path.join(OUT, 'credits.html')
    if os.path.exists(credits):
        page = open(credits, encoding='utf-8').read()
        open(credits, 'w', encoding='utf-8').write(re.sub(r'data-version="\d+"', f'data-version="{version}"', page, count=1))
    record.update(version=version, hash=digest)
    with open(record_path, 'w', encoding='utf-8') as f:
        json.dump(record, f, indent=1)
        f.write('\n')
    if version != current:
        print(f'data changed: DATA_VERSION is {version}; bump food-plan-engine.js?v= and credits.js?v= in the pages')
    return version


def finish():
    for line in warnings:
        print('warning:', line)
    for line in errors:
        print('ERROR:', line)
    print(f'{len(errors)} errors, {len(warnings)} warnings')
    if errors:
        sys.exit(1)


def parse(argv):
    args, i = {}, 0
    while i < len(argv):
        flag = argv[i]
        if flag in ('--unitools', '--sr', '--ciqual', '--check', '--lang'):
            if i + 1 >= len(argv):
                sys.exit(__doc__)
            args[flag[2:]] = argv[i + 1]
            i += 2
        elif flag == '--fixture':
            args['fixture'] = True
            i += 1
        else:
            sys.exit(__doc__)
    return args


def main(argv):
    args = parse(argv)
    pins = load_json(os.path.join(HERE, 'recipe-data-version.json'), {})
    if args.get('lang'):
        if args['lang'] not in LANGS:
            sys.exit(f'--lang takes one of {", ".join(LANGS)}')
        # A translation is checked against the built English text and index, so it needs no sources.
        index = load_json(os.path.join(OUT, INDEX_FILE))
        text_en = load_json(os.path.join(OUT, TEXT_FILE.format('en')))
        if not index or not text_en:
            sys.exit('--lang needs recipe-index.json and recipe-text-en.json: run the full build first')
        out = translate(args['lang'], f'text-{args["lang"]}.json', text_en, index)
        if out and not errors:
            langs = {lang: load_json(os.path.join(OUT, TEXT_FILE.format(lang))) for lang in LANGS}
            langs[args['lang']] = out
            data = {'foods': index['foods'], 'recipes': index['recipes'], 'retired': index.get('retired', {})}
            bump_version(data, text_en, langs)
            write_json(TEXT_FILE.format(args['lang']), out)
        finish()
        return
    if not args.get('unitools') or not args.get('sr'):
        sys.exit(__doc__)
    if args.get('check'):
        if args['check'] not in GROUPS + ['fixture']:
            sys.exit(f'--check takes one of {", ".join(GROUPS)}')
        index, text_en, rows, foods = build([args['check']], args, pins)
        print_table(rows)
        finish()
        return
    if args.get('fixture'):
        index, text_en, rows, foods = build(['fixture'], args, pins)
        print_table(rows)
        if errors:
            finish()
        index = {'version': 0, 'built': 'fixture', 'foods': index['foods'], 'recipes': index['recipes'], 'retired': {}}
        write_json(FIXTURE_PREFIX + 'index.json', index)
        write_json(FIXTURE_PREFIX + 'text-en.json', text_en)
        for lang in ('de', 'es'):
            out = translate(lang, f'fixture-text-{lang}.json', text_en, index)
            if out:
                write_json(FIXTURE_PREFIX + f'text-{lang}.json', out)
        finish()
        return
    index, text_en, rows, foods = build(GROUPS, args, pins)
    print_table(rows)
    coverage(index)
    # Every language is written with the data, so one build gives one DATA_VERSION.
    langs = {lang: translate(lang, f'text-{lang}.json', text_en, index) for lang in LANGS}
    if errors:
        finish()
    retired = load_json(os.path.join(RECIPES, 'retired.json'), {}) or {}
    data = {'foods': index['foods'], 'recipes': index['recipes'], 'retired': retired}
    version = bump_version(data, text_en, langs)
    write_json(INDEX_FILE, {'version': version, 'built': datetime.date.today().isoformat(), **data})
    write_json(TEXT_FILE.format('en'), text_en)
    for lang, out in langs.items():
        write_json(TEXT_FILE.format(lang), out)
    with open(os.path.join(OUT, 'recipe-licence.txt'), 'w', encoding='utf-8') as f:
        f.write(licence_text(index, text_en))
    finish()


if __name__ == '__main__':
    main(sys.argv[1:])
