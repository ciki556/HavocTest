#!/usr/bin/env python3
"""Stamps the shared pieces (head links, the rail, the public header and
footer) into every page between their markers, so one edit here lands on
every page. Run from the site root: python3 tools/stamp-shared.py [files...]"""
import re, sys, glob

HEAD = """<!-- head -->
    <link rel="icon" type="image/x-icon" href="broteinico.ico">
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Archivo:ital,wdth,wght@0,62..125,100..900&family=Geist:wght@400;500;600;700&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@phosphor-icons/web@2.1.1/src/regular/style.css">
    <link rel="stylesheet" href="brotein.css?v=52">
    <link rel="stylesheet" href="page-transition.css?v=12">
    <script src="appearance.js?v=1"></script>
    <script src="page-transition.js?v=12"></script>
    <script src="gate.js?v=2"></script>
    <script type="module" src="avatars.js?v=2"></script>
    <!-- /head -->"""

RAIL = """<!-- rail -->
        <aside class="rail" aria-label="Menu">
            <a class="logo" href="home.html"><img src="broteinlogo.png" alt="Brotein"></a>
            <a href="home.html"><i class="ph ph-house"></i> Home</a>
            <a href="dashboard.html"><i class="ph ph-user"></i> Profile</a>
            <a href="my-plans.html"><i class="ph ph-notebook"></i> My plans</a>
            <a href="achievements.html"><i class="ph ph-trophy"></i> Achievements</a>
            <a href="friends.html"><i class="ph ph-users"></i> Friends</a>
            <a href="social.html#messages" id="messagesLink"><i class="ph ph-chats"></i> Messages</a>
            <a href="shop.html"><i class="ph ph-storefront"></i> Shop</a>
            <div class="sep"></div>
            <a href="workout.html"><i class="ph ph-play"></i> Today's workout</a>
            <a href="calendar.html"><i class="ph ph-calendar-blank"></i> Calendar</a>
            <a href="plan.html"><i class="ph ph-barbell"></i> Workout plans</a>
            <a href="food-plan.html"><i class="ph ph-fork-knife"></i> Food plans</a>
            <a href="gym-finder.html"><i class="ph ph-map-pin"></i> Gym finder</a>
            <a href="calculators.html"><i class="ph ph-calculator"></i> Calculators</a>
            <div class="grow"></div>
            <a href="upgrade.html" id="upgradeLink" hidden><i class="ph ph-sparkle"></i> Go Premium</a>
            <a href="admin.html" id="adminLink" hidden><i class="ph ph-shield-check"></i> Admin panel</a>
            <a href="settings.html"><i class="ph ph-gear"></i> Settings</a>
            <button type="button" id="logoutBtn" class="item"><i class="ph ph-sign-out"></i> Log out</button>
        </aside>
        <!-- /rail -->"""

HEADER = """<!-- header -->
    <header class="wrap">
        <nav class="nav" aria-label="Main">
            <a class="logo" href="index.html"><img src="broteinlogo.png" alt="Brotein"></a>
            <div class="links">
                <a href="index.html#tools">Tools</a>
                <a href="pricing.html">Pricing</a>
                <a href="collaborations.html">Collaborations</a>
                <a class="is-off" aria-disabled="true" tabindex="-1" title="Not available right now">Contact</a>
            </div>
            <div class="acts">
                <a class="btn quiet sm guest-only" href="login.html">Log in</a>
                <a class="btn accent sm guest-only" href="login.html?tab=register">Create a free account</a>
                <a class="btn accent sm member-only" href="home.html">Open Brotein <i class="ph ph-arrow-right"></i></a>
            </div>
        </nav>
    </header>
    <!-- /header -->"""

FOOT = """<!-- foot -->
    <footer class="wrap foot">
        <a class="logo" href="index.html"><img src="broteinlogo.png" alt="Brotein"></a>
        <nav aria-label="Footer"><a href="collaborations.html">Collaborations</a><a class="is-off" aria-disabled="true" tabindex="-1" title="Not available right now">Contact</a><a class="is-off" aria-disabled="true" tabindex="-1" title="Not available right now">Credits</a><a href="privacy.html">Privacy</a><a href="tos.html">Terms</a></nav>
        <div class="theme-seg" role="group" aria-label="Appearance">
            <button type="button" data-theme-pick="light">Light</button>
            <button type="button" data-theme-pick="dark">Dark</button>
            <button type="button" data-theme-pick="auto">Auto</button>
        </div>
    </footer>
    <!-- /foot -->"""

BLOCKS = {'head': HEAD, 'rail': RAIL, 'header': HEADER, 'foot': FOOT}

def stamp(path):
    s = open(path).read()
    out = s
    for name, block in BLOCKS.items():
        pattern = re.compile(r'<!-- %s -->.*?<!-- /%s -->' % (name, name), re.S)
        out = pattern.sub(lambda m: block, out)
    # pages that mark their current link by hand get it from rail.js instead
    if out != s:
        open(path, 'w').write(out)
        return True
    return False

files = sys.argv[1:] or [f for f in glob.glob('*.html') if not f.startswith('zz-')]
for f in files:
    print(('stamped ' if stamp(f) else 'skipped ') + f)
