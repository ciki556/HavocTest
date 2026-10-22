#!/usr/bin/env python3
"""Builds icons.js from the SVG icon set in tools/icons/: one hidden sprite of
<symbol>s plus a small loader that draws them inside the page's
<i class="ph ph-..."> glyph elements, so every page keeps its markup and its
size and colour rules. Run from the site root after adding or changing an icon:
    python3 tools/build-icons.py
then bump icons.js?v= in tools/stamp-shared.py and restamp.

Naming: a file called <phosphor-name>.svg (for example gear.svg) replaces the
glyph ph-gear everywhere. The first set used its own names; ALIASES maps them.
Colours: the set's warm white becomes currentColor (so it follows the text
colour: white on dark, near-black in light mode), its orange becomes the
accent, and its dark details follow the page background. Icons listed in KEEP
keep their own colours (the discs and the flame, which work on both themes)."""
import glob, json, os, re

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, 'icons')
OUT = os.path.join(HERE, '..', 'js', 'icons.js')

# set file name -> the Phosphor glyph names it replaces
ALIASES = {
    'home': ['house'],
    'tools': ['toolbox'],
    'today_dumbbell': ['barbell'],
    'chats': ['chats'],
    'profile': ['user'],
    'calendar': ['calendar-blank'],
    'exercise_forms': ['book-open-text'],
    'food_plan': ['fork-knife'],
    'gym_finder': ['map-pin'],
    'calculators': ['calculator'],
    'streak_flame': ['fire'],
    'notifications': ['bell'],
    'training_label': [],                      # the Training tag on dark cards (see the loader)
    # the second pack (descriptive names) -> the glyphs they replace
    'achievement_post': ['trophy'], 'add_gif': ['image'], 'admin_panel': ['shield-check'], 'back': ['arrow-left'],
    'close_remove': ['x'], 'copy_referral_link': ['copy'], 'download_plan': ['download-simple'], 'edit': ['pencil-simple'],
    'emoji_picker': ['smiley'], 'friends': ['users'], 'friends_count': ['users-three'], 'go_premium': ['sparkle'],
    'holiday_island': ['island'], 'like': ['heart'], 'list_admin': ['list-bullets'], 'logout': ['sign-out'],
    'my_location': ['crosshair'], 'open_row': ['caret-right'], 'password_security': ['lock-key'], 'pdf': ['file-pdf'],
    'rating': ['star'], 'reload_retry': ['arrow-clockwise'], 'reply_message': ['chat-circle'], 'report': ['flag'],
    'search': ['magnifying-glass'], 'send': ['paper-plane-right'], 'settings': ['gear'], 'stats_admin': ['chart-bar'],
    'tap_hint': ['hand-tap'], 'today_play': ['play'], 'xp_shop': ['storefront'],
    'add': [],                                 # discs: in the sprite, not mapped to inline glyphs
    'arrow': [],
    'mascot_blue': [],
    'mascot_pink': [],
}
KEEP = {'add', 'arrow', 'streak_flame', 'mascot_blue', 'mascot_pink'}
WARM = {'#F8F5F2', '#FFF8F0'}
DARK = {'#171717', '#171017', '#101820'}
ORANGE = {'#FF861F'}

symbols = []
mapping = {}
for path in sorted(glob.glob(os.path.join(SRC, '*.svg'))):
    name = os.path.splitext(os.path.basename(path))[0]
    svg = open(path).read()
    m = re.search(r'<svg[^>]*viewBox="([^"]+)"[^>]*>(.*)</svg>', svg, re.S)
    if not m:
        print('skipped (no viewBox):', name); continue
    box, inner = m.groups()
    inner = re.sub(r'<title>.*?</title>', '', inner, flags=re.S).strip()
    # Only drawing goes into the page: no scripts, handlers, links or embeds.
    inner = re.sub(r'<(script|foreignObject|a|image|use)\b.*?(</\1>|/>)', '', inner, flags=re.S | re.I)
    inner = re.sub(r'\s+on[a-z]+\s*=\s*("[^"]*"|\'[^\']*\')', '', inner, flags=re.I)
    inner = re.sub(r'\s+(xlink:)?href\s*=\s*("[^"]*"|\'[^\']*\')', '', inner, flags=re.I)
    assert 'javascript:' not in inner.lower() and '<script' not in inner.lower(), name
    if name not in KEEP:
        for c in WARM: inner = inner.replace(c, 'currentColor').replace(c.lower(), 'currentColor')
        for c in ORANGE: inner = inner.replace(c, 'var(--ico-accent)').replace(c.lower(), 'var(--ico-accent)')
        for c in DARK: inner = inner.replace(c, 'var(--ico-dark)').replace(c.lower(), 'var(--ico-dark)')
    symbols.append(f'<symbol id="ico-{name}" viewBox="{box}">{inner}</symbol>')
    for glyph in ALIASES.get(name, [name]):
        mapping[glyph] = name

sprite = '<svg xmlns="http://www.w3.org/2000/svg" class="ico-sprite" aria-hidden="true" focusable="false" style="position:absolute;width:0;height:0;overflow:hidden">' + ''.join(symbols) + '</svg>'
js = """// The icon set (tools/icons/*.svg), built by tools/build-icons.py: a hidden
// sprite and a loader that draws an icon inside every <i class="ph ph-..."> it
// has a file for. Glyphs without one stay as the Phosphor font draws them.
(function () {
    var SPRITE = %s;
    var MAP = %s;
    var root = document.documentElement;

    function symbolFor(el) {
        var name = null;
        for (var i = 0; i < el.classList.length; i++) {
            var c = el.classList[i];
            if (c.indexOf('ph-') === 0) { name = c.slice(3); break; }
        }
        if (!name) return null;
        // The Training tag on the dark cards wears the pale dumbbell.
        if (name === 'barbell' && el.closest('.task-tag') && MAP['__training_label']) return 'training_label';
        return MAP[name] || null;
    }

    function draw(el) {
        var id = symbolFor(el);
        if (!id) { if (el.classList.contains('has-ico')) { el.classList.remove('has-ico'); el.textContent = ''; } return; }
        if (el.classList.contains('has-ico') && el.dataset.ico === id) return;
        el.classList.add('has-ico');
        el.dataset.ico = id;
        el.innerHTML = '<svg class="ico" aria-hidden="true" focusable="false"><use href="#ico-' + id + '"></use></svg>';
    }

    function apply(node) {
        if (!node || node.nodeType !== 1) return;
        if (node.matches && node.matches('i.ph')) draw(node);
        var all = node.querySelectorAll ? node.querySelectorAll('i.ph') : [];
        for (var i = 0; i < all.length; i++) draw(all[i]);
    }

    function start() {
        if (!document.getElementById('ico-sprite-host')) {
            var host = document.createElement('div');
            host.id = 'ico-sprite-host';
            host.innerHTML = SPRITE;
            document.body.insertBefore(host, document.body.firstChild);
        }
        apply(document.body);
        new MutationObserver(function (changes) {
            for (var i = 0; i < changes.length; i++) {
                var change = changes[i];
                if (change.type === 'attributes') { apply(change.target); continue; }
                for (var j = 0; j < change.addedNodes.length; j++) apply(change.addedNodes[j]);
            }
        }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
"""
mapping['__training_label'] = 'training_label' if 'training_label' in [os.path.splitext(os.path.basename(p))[0] for p in glob.glob(os.path.join(SRC, '*.svg'))] else ''
open(OUT, 'w').write(js % (json.dumps(sprite), json.dumps(mapping, indent=0)))
print('wrote icons.js:', len(symbols), 'symbols,', len([k for k in mapping if not k.startswith('__')]), 'glyphs mapped:', ', '.join(sorted(k for k in mapping if not k.startswith('__'))))
