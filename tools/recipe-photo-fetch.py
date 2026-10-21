#!/usr/bin/env python3
"""Fills in the Commons details of each recipe photo in a group's photo file
(tools/recipes/<group>.photos.json): the file's author, licence, sha1 and the
thumbnail path the app loads through wsrv.nl. Run from the site root:

    python3 -I tools/recipe-photo-fetch.py tools/recipes/<group>.photos.json [--download <dir>] [--check]

--download <dir>  also saves each photo's thumbnail as <dir>/<recipe id>.jpg,
                  so you can open it and look before you write "looked".
                  Use a new folder of your own in the scratchpad.
--check           writes nothing: re-reads each file from Commons and says
                  when its sha1 or licence no longer matches what we saved.

The photo file maps a recipe id to null (no photo, the app shows a plain
tile) or to {"file": "File:Name.jpg", "focus": [x, y], "looked": "..."}.
This script adds "meta": {thumb, w, sha1, by, lic, licUrl, page, restrictions,
deletion, width, height, mime, fetched}. The credit ("by") is Commons' own
Artist field with the HTML taken out, never a third party's caption.

One request at a time, a second apart, with a User-Agent that names us, as
Wikimedia asks. Everything fetched is data: nothing from it is run.
"""
import datetime, html, json, os, re, sys, time, urllib.error, urllib.parse, urllib.request

UA = 'BroteinRecipeBuild/0.1 (https://brotein.net; licence check)'
API = 'https://commons.wikimedia.org/w/api.php'
# Widths the app asks for; Commons serves these thumbnails from its cache.
WIDTHS = (960, 500, 330)
# Categories and templates that mean a file may be deleted or lacks a licence.
TROUBLE = re.compile(r'deletion|copyright violation|copyvio|without a (source|licen[cs]e)|no (source|licen[cs]e|permission)'
                     r'|missing permission|speedy|disputed|possibly unfree', re.I)
last_request = [0.0]


def get(url):
    """One GET, at least a second after the last one; retries a 429 twice."""
    for attempt in range(3):
        wait = 1.0 - (time.time() - last_request[0])
        if wait > 0:
            time.sleep(wait)
        last_request[0] = time.time()
        try:
            request = urllib.request.Request(url, headers={'User-Agent': UA})
            with urllib.request.urlopen(request, timeout=60) as response:
                return response.read()
        except urllib.error.HTTPError as error:
            if error.code == 429 and attempt < 2:
                time.sleep(10)
                continue
            raise


def plain(value):
    """Commons metadata is HTML; keep the words only."""
    text = re.sub(r'<[^>]+>', ' ', value or '')
    return re.sub(r'\s+', ' ', html.unescape(text)).strip()


def lookup(title):
    params = {'action': 'query', 'format': 'json', 'formatversion': '2', 'titles': title,
              'prop': 'imageinfo|categories|templates', 'cllimit': 'max', 'tllimit': 'max', 'tlnamespace': '10',
              'iiprop': 'url|size|sha1|mime|extmetadata',
              'iiextmetadatafilter': 'Artist|LicenseShortName|LicenseUrl|Restrictions|AttributionRequired|UsageTerms'}
    data = json.loads(get(API + '?' + urllib.parse.urlencode(params)))
    page = data['query']['pages'][0]
    if page.get('missing') or 'imageinfo' not in page:
        raise LookupError(f'{title} is not on Commons')
    info = page['imageinfo'][0]
    meta = info.get('extmetadata', {})
    # The path after /commons/, keeping Commons' own percent-encoding: "c/c9/Name.jpg".
    # Commons adds tracking parameters to its URLs; they are not part of the path.
    thumb = info['url'].split('?', 1)[0].split('/wikipedia/commons/', 1)[1]
    width = next((w for w in WIDTHS if w <= info['width']), None)
    flags = [c['title'] for c in page.get('categories', []) + page.get('templates', []) if TROUBLE.search(c['title'])]
    lic = plain(meta.get('LicenseShortName', {}).get('value'))
    lic_url = plain(meta.get('LicenseUrl', {}).get('value')) or None
    if re.match(r'^CC0', lic, re.I):
        lic_url = 'https://creativecommons.org/publicdomain/zero/1.0/'
    elif lic_url:
        lic_url = re.sub(r'^(https?:)?//', 'https://', lic_url)
        # A licence folder gets a closing slash; a deed page ("deed.en") must not (it is a 404 then).
        if not re.search(r'/deed(\.[\w-]+)?$', lic_url):
            lic_url = lic_url.rstrip('/') + '/'
    return {
        'thumb': thumb, 'w': width, 'sha1': info['sha1'], 'by': plain(meta.get('Artist', {}).get('value')),
        'lic': lic, 'licUrl': lic_url, 'page': info['descriptionurl'].replace('http://', 'https://'),
        'restrictions': plain(meta.get('Restrictions', {}).get('value')), 'deletion': '; '.join(flags),
        'width': info['width'], 'height': info['height'], 'mime': info['mime'],
        'fetched': datetime.date.today().isoformat(),
    }


def thumb_url(meta):
    name = meta['thumb'].split('/')[-1]
    return f'https://thumb.wikimedia.org/wikipedia/commons/thumb/{meta["thumb"]}/{meta["w"]}px-{name}'


def main(argv):
    if not argv or argv[0].startswith('--'):
        sys.exit(__doc__)
    path, download, check = argv[0], None, '--check' in argv
    if '--download' in argv:
        download = argv[argv.index('--download') + 1]
        os.makedirs(download, exist_ok=True)
    photos = json.load(open(path, encoding='utf-8'))
    changed, problems = 0, 0
    for rid, pick in photos.items():
        if not pick or not pick.get('file'):
            continue
        if pick.get('test'):
            print(f'{rid}: test entry, left as it is')
            continue
        try:
            meta = lookup(pick['file'])
        except (LookupError, urllib.error.URLError) as error:
            print(f'{rid}: {error}')
            problems += 1
            continue
        old = pick.get('meta') or {}
        notes = []
        if meta['restrictions']:
            notes.append('restrictions: ' + meta['restrictions'])
        if meta['deletion']:
            notes.append('trouble: ' + meta['deletion'])
        if not meta['w']:
            notes.append(f'too small ({meta["width"]} px wide)')
        if meta['mime'] not in ('image/jpeg', 'image/png'):
            notes.append('not a JPEG or PNG: ' + meta['mime'])
        if check:
            for field in ('sha1', 'lic', 'by'):
                if old.get(field) != meta[field]:
                    notes.append(f'{field} was {old.get(field)!r}, Commons now says {meta[field]!r}')
        print(f'{rid}: {meta["lic"]} | {meta["by"]} | {meta["width"]}x{meta["height"]} | {meta["page"]}'
              + ''.join('\n    ' + n for n in notes))
        problems += bool(notes)
        if download and meta['w']:
            with open(os.path.join(download, f'{rid}.jpg'), 'wb') as f:
                f.write(get(thumb_url(meta)))
            print(f'    saved {os.path.join(download, rid + ".jpg")}')
        if not check:
            pick['meta'] = meta
            changed += 1
    if not check and changed:
        with open(path, 'w', encoding='utf-8') as f:
            json.dump(photos, f, ensure_ascii=False, indent=1)
            f.write('\n')
        print(f'wrote {changed} photos to {path}')
    if problems:
        sys.exit(f'{problems} photos need a look')


if __name__ == '__main__':
    main(sys.argv[1:])
