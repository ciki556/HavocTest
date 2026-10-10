#!/usr/bin/env python3
"""Builds exercise-data/ (the search index and the step-by-step files) from
two public datasets. Run from the site root:

    python3 tools/build-exercise-data.py <exercises-dataset.json> <free-exercise-db.json>

Sources, pinned so a rebuild gives the same result:
  exercises-dataset (MIT): names, body parts, equipment, muscles and steps.
    https://github.com/hasaneyldrm/exercises-dataset  (data/exercises.json)
    Its GIFs and images are Gym visual's and are NOT used.
  free-exercise-db (public domain): the start and end photos, and the steps
    for the few exercises our plans use that the first dataset lacks.
    https://github.com/yuhonas/free-exercise-db  (dist/exercises.json)

Hand-checked mappings live next to this script:
  exercise-aliases.json  the app's own exercise names -> dataset id
  exercise-photos.json   dataset id -> free-exercise-db folder (same movement)
"""
import hashlib, json, os, re, subprocess, sys, tempfile, urllib.parse, urllib.request

FREE_DB_COMMIT = 'f00c92c7dcf1216a928a52c3706c7ce8e2f71ed5'
PHOTO_BASE = f'https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@{FREE_DB_COMMIT}/exercises/'
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'exercise-data')
LANGS = ['en', 'es', 'fr']
SMALL = {'a', 'an', 'and', 'at', 'by', 'for', 'in', 'of', 'on', 'or', 'the', 'to', 'with', 'v.'}
# free-exercise-db names muscles; the index groups by the dataset's body parts.
PART_OF = {'abdominals': 'waist', 'chest': 'chest', 'shoulders': 'shoulders', 'biceps': 'upper arms',
           'triceps': 'upper arms', 'forearms': 'lower arms', 'quadriceps': 'upper legs', 'hamstrings': 'upper legs',
           'glutes': 'upper legs', 'adductors': 'upper legs', 'abductors': 'upper legs', 'calves': 'lower legs',
           'lats': 'back', 'middle back': 'back', 'lower back': 'back', 'traps': 'back', 'neck': 'neck'}
# ...and words for muscles and equipment that differ from the dataset's.
TARGET_OF = {'quadriceps': 'quads', 'shoulders': 'delts', 'abdominals': 'abs', 'middle back': 'upper back',
             'chest': 'pectorals', 'lower back': 'spine'}
EQUIP_OF = {'body only': 'body weight', 'bands': 'band', 'machine': 'leverage machine', 'e-z curl bar': 'ez barbell',
            'exercise ball': 'stability ball', 'foam roll': 'roller', 'other': 'body weight', None: 'body weight'}
UPPER = {'ez': 'EZ', 'v': 'V', 'pov': 'POV', 'trx': 'TRX', 'hiit': 'HIIT'}


def cap(part):
    lead = '(' if part.startswith('(') else ''
    core = part[len(lead):]
    if core.lower().rstrip(')') in UPPER:
        return lead + UPPER[core.lower().rstrip(')')] + (')' if core.endswith(')') else '')
    return lead + core[:1].upper() + core[1:]


def title(name):
    name = name.replace('в°', '°').strip()
    words = name.split(' ')
    out = []
    for i, word in enumerate(words):
        low = word.lower()
        if i and low in SMALL:
            out.append(low)
        else:
            # Capitalise each hyphen part: "pull-up" -> "Pull-Up", "(male)" -> "(Male)", "ez-bar" -> "EZ-Bar".
            out.append('-'.join(cap(part) for part in word.split('-')))
    return ' '.join(out)


def main(dataset_path, freedb_path):
    dataset = json.load(open(dataset_path, encoding='utf-8'))
    freedb = {f['id']: f for f in json.load(open(freedb_path, encoding='utf-8'))}
    aliases = json.load(open(os.path.join(HERE, 'exercise-aliases.json'), encoding='utf-8'))
    photos = json.load(open(os.path.join(HERE, 'exercise-photos.json'), encoding='utf-8'))

    items, steps, seen, dup = [], {lang: {} for lang in LANGS}, {}, {}
    for record in dataset:
        name = title(record['name'])
        key = name.lower()
        if key in seen:                  # six names appear twice; keep the first
            dup[record['id']] = seen[key]
            continue
        seen[key] = record['id']
        photo = photos.get(record['id'])
        items.append({
            'id': record['id'], 'name': name, 'part': record['body_part'], 'equip': record['equipment'],
            'target': record['target'], 'also': record.get('secondary_muscles') or [],
            'photo': photo if photo in freedb else None,
        })
        for lang in LANGS:
            lines = (record.get('instruction_steps') or {}).get(lang)
            if lines:
                steps[lang][record['id']] = [line.strip() for line in lines if line.strip()]

    # Exercises our plans use that the dataset lacks come from free-exercise-db,
    # with ids "F-<folder>" (English steps only).
    for app_name, target in list(aliases.items()):
        if not isinstance(target, str) or not target.startswith('F-'):
            continue
        folder = target[2:]
        record = freedb.get(folder)
        if not record:
            print('missing free-exercise-db entry', folder, file=sys.stderr)
            del aliases[app_name]
            continue
        if target not in {i['id'] for i in items}:
            muscles = record.get('primaryMuscles') or []
            items.append({
                'id': target, 'name': app_name, 'part': PART_OF.get(muscles[0] if muscles else '', 'upper legs'),
                'equip': EQUIP_OF.get(record.get('equipment'), record.get('equipment')),
                'target': TARGET_OF.get(muscles[0], muscles[0]) if muscles else '',
                'also': record.get('secondaryMuscles') or [],
                'photo': folder if record.get('images') else None,
            })
            lines = [line.strip() for line in record.get('instructions') or [] if line.strip()]
            if len(lines) < 3:   # one long paragraph reads better as one sentence a step
                lines = [part for line in lines for part in re.split(r'(?<=[.!?])\s+(?=[A-Z])', line) if part]
            steps['en'][target] = lines

    ids = {i['id'] for i in items}
    clean_aliases = {}
    for app_name, target in sorted(aliases.items()):
        target = dup.get(target, target)
        if target in ids:
            clean_aliases[app_name] = target
        else:
            print('alias points nowhere', app_name, target, file=sys.stderr)

    parts = sorted({i['part'] for i in items if i['part']})
    items.sort(key=lambda i: i['name'].lower())
    os.makedirs(OUT, exist_ok=True)
    index = {'photoBase': PHOTO_BASE, 'parts': parts, 'items': items, 'aliases': clean_aliases}
    json.dump(index, open(os.path.join(OUT, 'index.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    for lang in LANGS:
        json.dump(steps[lang], open(os.path.join(OUT, f'steps-{lang}.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    with_photo = sum(1 for i in items if i['photo'])
    print(f'{len(items)} exercises, {with_photo} with photos, {len(clean_aliases)} app aliases, parts: {", ".join(parts)}')
    make_thumbs(sorted({i['photo'] for i in items if i['photo']}))
    bump_version()


def make_thumbs(folders):
    """Small copies of each start photo for lists (112 px wide, about 3 KB),
    made once with macOS's sips; existing ones are kept."""
    out = os.path.join(OUT, 'thumbs')
    os.makedirs(out, exist_ok=True)
    wanted = {f + '.jpg' for f in folders}
    for name in os.listdir(out):
        if name not in wanted:
            os.remove(os.path.join(out, name))
    made = 0
    for folder in folders:
        dest = os.path.join(out, folder + '.jpg')
        if os.path.exists(dest):
            continue
        try:
            with urllib.request.urlopen(PHOTO_BASE + urllib.parse.quote(folder) + '/0.jpg', timeout=30) as response:
                data = response.read()
            with tempfile.NamedTemporaryFile(suffix='.jpg') as tmp:
                tmp.write(data)
                tmp.flush()
                subprocess.run(['sips', '-Z', '112', '-s', 'format', 'jpeg', '-s', 'formatOptions', '55', tmp.name, '--out', dest],
                               check=True, capture_output=True)
            made += 1
        except Exception as error:   # a missing thumbnail falls back to the placeholder icon
            print('thumbnail failed', folder, error, file=sys.stderr)
    print(f'thumbnails: {made} made, {len(folders)} in all')


def bump_version():
    """The data is fetched as ?v=VERSION and the service worker keeps it
    forever, so any change to it needs a new VERSION in exercise-library.js."""
    digest = hashlib.sha1()
    for name in ['index.json'] + [f'steps-{lang}.json' for lang in LANGS]:
        digest.update(open(os.path.join(OUT, name), 'rb').read())
    for name in sorted(os.listdir(os.path.join(OUT, 'thumbs'))):
        digest.update(name.encode())
    record_path = os.path.join(HERE, 'exercise-data-version.json')
    record = json.load(open(record_path)) if os.path.exists(record_path) else {'version': 1, 'hash': ''}
    if record['hash'] == digest.hexdigest():
        return
    library = os.path.join(HERE, '..', 'exercise-library.js')
    text = open(library, encoding='utf-8').read()
    current = int(re.search(r'const VERSION = (\d+);', text).group(1))
    version = max(current, record['version']) + (1 if record['hash'] else 0)
    open(library, 'w', encoding='utf-8').write(re.sub(r'const VERSION = \d+;', f'const VERSION = {version};', text, count=1))
    json.dump({'version': version, 'hash': digest.hexdigest()}, open(record_path, 'w'))
    if version != current:
        print(f'data changed: exercise-library.js VERSION is now {version}; bump exercise-library.js?v= in the pages')


if __name__ == '__main__':
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])
