#!/usr/bin/env python3
"""Stamps the shared pieces (head links, the rail, the public header and
footer) into every page between their markers, so one edit here lands on
every page. Run from the site root: python3 tools/stamp-shared.py [files...]"""
import re, sys, glob

HEAD = """<!-- head -->
    <link rel="icon" type="image/x-icon" href="/photos/havoc.ico?v=1">
    <link rel="manifest" href="/manifest.json?v=8">
    <link rel="apple-touch-icon" sizes="180x180" type="image/png" href="/photos/havoc-icon-180.png?v=1">
    <meta name="mobile-web-app-capable" content="yes">
    <meta name="apple-mobile-web-app-capable" content="yes">
    <meta name="apple-mobile-web-app-title" content="HAVOC">
    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
    <meta name="theme-color" media="(prefers-color-scheme: light)" content="#1C1C1E">
    <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#1C1C1E">
    <meta name="color-scheme" content="dark">
    <link rel="preconnect" href="https://hpemrvjavsvvfxrnifgn.supabase.co" crossorigin>
    <link rel="preload" href="/css/fonts/work-sans-latin.woff2?v=1" as="font" type="font/woff2" crossorigin>
    <link rel="preload" href="/css/fonts/general-sans-700.woff2?v=1" as="font" type="font/woff2" crossorigin>
    <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@phosphor-icons/web@2.1.1/src/regular/style.css" crossorigin="anonymous">
    <link rel="stylesheet" href="/css/brotein.css?v=128">
    <link rel="stylesheet" href="/css/violet.css?v=6">
    <link rel="stylesheet" href="/css/havoc.css?v=13">
    <link rel="stylesheet" href="/css/havoc-kit.css?v=2">
    <link rel="stylesheet" href="/css/havoc-motion.css?v=5">
    <link rel="stylesheet" href="/css/startup.css?v=2">
    <script src="/js/appearance.js?v=15"></script>
    <script src="/js/no-zoom.js?v=2"></script>
    <script src="/js/orientation-lock.js?v=1"></script>
    <script src="/js/page-transition.js?v=21"></script>
    <script src="/js/i18n.js?v=36" defer></script>
    <script src="/js/gate.js?v=10"></script>
    <script src="/js/havoc-motion.js?v=3"></script>
    <script src="/js/startup.js?v=2"></script>
    <script src="/js/havoc-icons.js?v=3"></script>
    <script src="/js/scenes.js?v=1"></script>
    <script src="/js/havoc-ui.js?v=7"></script>
    <script src="/js/havoc-dock.js?v=4" defer></script>
    <script type="module" src="/js/avatars.js?v=3"></script>
    <script src="/js/icons.js?v=3" defer></script>
    <!-- /head -->"""

RAIL = """<!-- rail -->
        <aside class="rail" aria-label="Menu">
            <a class="logo" href="/html/home.html"><img src="/photos/havoc-logo.png?v=1" alt="HAVOC" width="44" height="44" decoding="async"></a>
            <span class="rail-cap">Do</span>
            <a href="/html/workout.html" data-tab="today"><i class="ph ph-play"></i> Today</a>
            <a href="/html/calendar.html" data-tool data-note="Your week, weigh-ins and moved sessions"><i class="ph ph-calendar-blank"></i> Calendar</a>
            <a href="/html/exercises.html" data-tool data-note="How to do every exercise, with photos"><i class="ph ph-book-open-text"></i> Exercise forms</a>
            <span class="rail-cap">People</span>
            <a href="/html/home.html" data-tab="home"><i class="ph ph-house"></i> Home</a>
            <a href="/html/social.html#messages" id="messagesLink" data-tab="chats"><i class="ph ph-chats"></i> Chats</a>
            <a href="/html/duels.html" data-tool data-note="One week against a friend"><i class="ph ph-sword"></i> Duels</a>
            <a href="/html/ranked.html" data-tool data-note="Your rank this season and the top 100"><i class="ph ph-ranking"></i> Ranked</a>
            <a href="/html/dashboard.html" data-tab="profile"><i class="ph ph-user"></i> Profile</a>
            <span class="rail-cap">Set up</span>
            <a href="/html/plan.html" data-tool data-note="The training week built around you"><i class="ph ph-barbell"></i> Workout plan</a>
            <a href="/html/food-plan.html" data-tool data-note="Daily targets and meals"><i class="ph ph-fork-knife"></i> Food plan</a>
            <a href="/html/gym-finder.html" data-tool data-note="Gyms near you and their hours today"><i class="ph ph-map-pin"></i> Gym finder</a>
            <a href="/html/calculators.html" data-tool data-note="BMI, calories and eating for a goal"><i class="ph ph-calculator"></i> Calculators</a>
            <a href="/html/shop.html" class="phone-only"><i class="ph ph-storefront"></i> Shop</a>
            <a href="/html/toolbox.html"><i class="ph ph-toolbox"></i> All tools</a>
            <div class="grow"></div>
            <a href="/html/upgrade.html" id="upgradeLink" hidden><i class="ph ph-sparkle"></i> Go Premium</a>
            <a href="/html/admin.html" id="adminLink" hidden><i class="ph ph-shield-check"></i> Admin panel</a>
            <a href="/html/settings.html"><i class="ph ph-gear"></i> Settings</a>
            <button type="button" id="logoutBtn" class="item"><i class="ph ph-sign-out"></i> Log out</button>
        </aside>
        <nav class="tabbar" aria-label="Menu">
            <div class="tabbar-side">
                <a href="/html/home.html" data-tab="home"><i class="ph ph-house"></i><span>Home</span></a>
                <button type="button" data-tab="tools" aria-haspopup="dialog" aria-expanded="false" aria-controls="toolsMenu"><i class="ph ph-toolbox" aria-hidden="true"></i><span>Tools</span></button>
            </div>
            <a href="/html/workout.html" data-tab="today" class="is-today"><i class="ph ph-barbell"></i><span>Today</span></a>
            <div class="tabbar-side">
                <a href="/html/social.html#messages" data-tab="chats"><i class="ph ph-chats"></i><span>Chats</span></a>
                <a href="/html/dashboard.html" data-tab="profile"><i class="ph ph-user"></i><span>Profile</span></a>
            </div>
        </nav>
        <!-- /rail -->"""

HEADER = """<!-- header -->
    <header class="wrap">
        <nav class="nav" aria-label="Main">
            <a class="logo" href="/index.html"><img src="/photos/havoc-logo.png?v=1" alt="HAVOC" width="40" height="40"></a>
            <div class="links">
                <a href="/html/pricing.html">Pricing</a>
                <a href="/html/collaborations.html">Collaborations</a>
                <a class="is-off" aria-disabled="true" tabindex="-1" title="Not available right now">Contact</a>
            </div>
            <div class="acts">
                <a class="btn quiet sm guest-only" href="/html/login.html">Log in</a>
                <a class="btn accent sm guest-only" href="/index.html">Build my plan</a>
                <a class="btn accent sm member-only" href="/html/home.html">Open HAVOC <i class="ph ph-arrow-right"></i></a>
            </div>
        </nav>
    </header>
    <!-- /header -->"""

FOOT = """<!-- foot -->
    <footer class="wrap foot">
        <a class="logo" href="/index.html"><img src="/photos/havoc-logo.png?v=1" alt="HAVOC" width="40" height="40"></a>
        <nav aria-label="Footer"><a href="/html/collaborations.html">Collaborations</a><a class="is-off" aria-disabled="true" tabindex="-1" title="Not available right now">Contact</a><a href="/html/credits.html">Credits</a><a href="/html/privacy.html">Privacy</a><a href="/html/tos.html">Terms</a></nav>
        <small class="copyright">© 2026 HAVOC. All rights reserved.</small>
    </footer>
    <!-- /foot -->"""

BLOCKS = {'head': HEAD, 'rail': RAIL, 'header': HEADER, 'foot': FOOT}

# Usage: python3 tools/stamp-shared.py [--blocks head,rail,header,foot] [page.html ...]
# Only the named blocks are rewritten (all four by default). A block that is not
# being stamped but differs from the copy above is reported, not touched: some
# public pages keep their own header or footer on purpose.
args = sys.argv[1:]
only = list(BLOCKS)
if args and args[0] == '--blocks':
    only = [b.strip() for b in args[1].split(',') if b.strip() in BLOCKS]
    args = args[2:]

def stamp(path):
    s = open(path).read()
    out = s
    drift = []
    for name, block in BLOCKS.items():
        pattern = re.compile(r'<!-- %s -->.*?<!-- /%s -->' % (name, name), re.S)
        if name in only:
            out = pattern.sub(lambda m: block, out)
        else:
            found = pattern.search(s)
            if found and found.group(0) != block:
                drift.append(name)
    if out != s:
        open(path, 'w').write(out)
    return out != s, drift

files = args or [f for f in glob.glob('*.html') + glob.glob('html/*.html') if not f.split('/')[-1].startswith('zz-')]
for f in files:
    changed, drift = stamp(f)
    note = ('  (own ' + ', '.join(drift) + ')') if drift else ''
    print(('stamped ' if changed else 'skipped ') + f + note)
