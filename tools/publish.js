// Publishes the site: copies this project into the repo Cloudflare serves
// (github.com/Gajichh/Brotein, branch "site") and pushes it.
//
//     node tools/publish.js "What changed"
//     node tools/publish.js --dry-run        shows what would happen, changes nothing
//
// Run it from the project folder (the one with html/, css/ and js/). It:
//   1. keeps a copy of the site repo in .site-publish/ (made on the first run,
//      brought up to date with GitHub on every run, local leftovers dropped);
//   2. bumps ?v= on any stylesheet or script that changed but kept its old
//      number, in this project's files, so browsers and the app's cache fetch
//      the new one instead of keeping the old copy;
//   3. stops if a page asks for a file the site doesn't have;
//   4. mirrors html/, css/, js/, photos/ and data/ and the top-level site files
//      (a file deleted here is deleted there; CNAME, .github and the rest of
//      the site repo's own files are left alone);
//   5. commits and pushes, after showing what changed.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const REPO_URL = 'https://github.com/Gajichh/Brotein.git';
const BRANCH = 'site';
const FOLDERS = ['html', 'css', 'js', 'photos', 'data'];
const TOP_FILES = ['index.html', '404.html', 'manifest.json', 'robots.txt', 'sitemap.xml', 'sw.js', '_redirects',
    'README.md', 'security-headers-worker.js', 'wrangler.toml'];
// Files whose ?v= numbers matter: stylesheets, scripts and pictures.
const VERSIONED = /^(css|js|photos)\//;
const TEXT = /\.(html|js|css|json|xml|txt|md|toml)$|^_redirects$/i;

const root = path.join(__dirname, '..');
const work = path.join(root, '.site-publish');
const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const message = args.filter((a) => a !== '--dry-run').join(' ').trim() || `Publish ${new Date().toISOString().slice(0, 10)}`;

const say = (text) => console.log(text);
const fail = (text) => { console.error('\n✗ ' + text + '\nNothing was published.'); process.exit(1); };
const git = (...gitArgs) => execFileSync('git', gitArgs, { cwd: work, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

for (const name of [...FOLDERS, 'index.html']) {
    if (!fs.existsSync(path.join(root, name))) fail(`Can't find ${name} in ${root}. Run this from the project folder.`);
}

// This folder is linked to the repo shared with your friend (only read here,
// never pushed to). A reminder, not a stop, when your friend has pushed
// updates you haven't pulled yet, since only what is in this folder goes live.
(function checkSharedRepo() {
    const own = (...gitArgs) => execFileSync('git', gitArgs, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
    try {
        own('fetch', '--quiet');
        const behind = Number(own('rev-list', '--count', 'HEAD..@{u}')) || 0;
        if (behind) say(`! The shared repo has ${behind} update${behind === 1 ? '' : 's'} you haven't pulled. Pull in GitHub Desktop first if you want them on the site.`);
    } catch (error) { /* offline or not linked: nothing to remind about */ }
})();

// ---- 1. the site repo, fresh from GitHub ----
try {
    if (!fs.existsSync(path.join(work, '.git'))) {
        say('Getting the site repo (first run only)…');
        execFileSync('git', ['clone', '--quiet', '--branch', BRANCH, REPO_URL, work], { stdio: 'inherit' });
    }
    git('fetch', '--quiet', 'origin', BRANCH);
    git('reset', '--quiet', '--hard', `origin/${BRANCH}`);
    git('clean', '--quiet', '-fd');
} catch (error) {
    fail('Could not reach the site repo on GitHub. Check your connection and that you are logged in to the Gajichh account.\n' + (error.stderr || error.message));
}

// ---- files in a folder, as paths like "css/brotein.css" ----
function listFiles(base) {
    const out = [];
    for (const folder of FOLDERS) {
        const walk = (rel) => {
            const full = path.join(base, rel);
            if (!fs.existsSync(full)) return;
            for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
                // zz- files are git-ignored mockups and prototype pages, never part of the site.
                if (entry.name.startsWith('zz-')) continue;
                const child = rel + '/' + entry.name;
                if (entry.isDirectory()) walk(child);
                else out.push(child);
            }
        };
        walk(folder);
    }
    for (const file of TOP_FILES) if (fs.existsSync(path.join(base, file))) out.push(file);
    return out;
}
// Same content? Line endings don't count (Windows and GitHub store them differently).
function sameFile(a, b) {
    if (!fs.existsSync(a) || !fs.existsSync(b)) return false;
    if (TEXT.test(path.basename(a))) return fs.readFileSync(a, 'utf8').replace(/\r\n/g, '\n') === fs.readFileSync(b, 'utf8').replace(/\r\n/g, '\n');
    return fs.readFileSync(a).equals(fs.readFileSync(b));
}
// Highest ?v= each file is asked for with, across the text files of a tree.
function versionsIn(base) {
    const found = new Map();
    for (const rel of listFiles(base).filter((f) => TEXT.test(f))) {
        const text = fs.readFileSync(path.join(base, rel), 'utf8');
        for (const m of text.matchAll(/\/((?:css|js|photos)\/[\w.\-]+)\?v=(\d+)/g)) {
            found.set(m[1], Math.max(found.get(m[1]) || 0, Number(m[2])));
        }
    }
    return found;
}

// ---- 2. bump ?v= on changed files that kept their old number ----
const projectFiles = listFiles(root);
const live = versionsIn(work);
const ours = versionsIn(root);
const bumps = [];
for (const rel of projectFiles.filter((f) => VERSIONED.test(f))) {
    if (sameFile(path.join(root, rel), path.join(work, rel))) continue;
    const was = live.get(rel);
    const now = ours.get(rel);
    if (was !== undefined && now !== undefined && now <= was) bumps.push({ rel, from: now, to: was + 1 });
}
if (bumps.length) {
    say('\nChanged but still on the old version number, so devices would keep the old copy:');
    for (const b of bumps) say(`  ${b.rel}  v=${b.from} -> v=${b.to}`);
    if (!dryRun) {
        for (const rel of projectFiles.filter((f) => TEXT.test(f))) {
            const file = path.join(root, rel);
            let text = fs.readFileSync(file, 'utf8');
            const before = text;
            for (const b of bumps) text = text.split(`/${b.rel}?v=`).map((part, i) => (i === 0 ? part : part.replace(/^\d+/, String(b.to)))).join(`/${b.rel}?v=`);
            if (text !== before) fs.writeFileSync(file, text);
        }
        say('  Bumped in this project too, so it matches what goes live.');
    }
}

// ---- 3. every local file a page asks for must exist ----
const have = new Set(projectFiles);
const missing = new Map();
for (const rel of projectFiles.filter((f) => /\.(html|js|css|json)$/i.test(f))) {
    const text = fs.readFileSync(path.join(root, rel), 'utf8');
    // One subfolder is looked into too (photos/ranks/x.png).
    for (const m of text.matchAll(/["'`(=]\/((?:html|css|js|photos|data)\/(?:[\w.\-]+\/)?[\w.\-]+\.(?:html|js|css|png|jpe?g|svg|ico|json|webp|gif|txt))(?=[?#"'`)\s]|$)/g)) {
        if (!have.has(m[1])) missing.set(m[1], rel);
    }
}
if (missing.size) fail('These are asked for but not in the project:\n' + [...missing].map(([f, from]) => `  /${f}  (in ${from})`).join('\n'));

// ---- 4. mirror the project into the site repo ----
if (!dryRun) {
    for (const folder of FOLDERS) fs.rmSync(path.join(work, folder), { recursive: true, force: true });
    for (const rel of listFiles(root)) {
        const to = path.join(work, rel);
        fs.mkdirSync(path.dirname(to), { recursive: true });
        fs.copyFileSync(path.join(root, rel), to);
    }
}
const planned = new Set(listFiles(root));
const siteFiles = new Set(listFiles(work));
let changes;
if (dryRun) {
    changes = [];
    for (const rel of planned) if (!sameFile(path.join(root, rel), path.join(work, rel))) changes.push((fs.existsSync(path.join(work, rel)) ? 'changed  ' : 'new      ') + rel);
    for (const rel of siteFiles) if (!planned.has(rel)) changes.push('removed  ' + rel);
} else {
    git('add', '-A');
    const status = git('-c', 'core.safecrlf=false', 'status', '--porcelain');
    changes = status ? status.split('\n').map((line) => ({ M: 'changed  ', A: 'new      ', D: 'removed  ', R: 'moved    ' }[line.trim()[0]] || line.slice(0, 3)) + line.slice(3)) : [];
}

if (!changes.length) {
    say('\n✓ Nothing new: the site already matches this project.');
    process.exit(0);
}
say(`\n${dryRun ? 'Would publish' : 'Publishing'} ${changes.length} file${changes.length === 1 ? '' : 's'}:`);
changes.sort().forEach((line) => say('  ' + line));

if (dryRun) {
    say('\n(dry run: nothing was changed or pushed)');
    process.exit(0);
}

// ---- 5. commit and push ----
try {
    git('commit', '--quiet', '-m', message);
    say('\nPushing to GitHub…');
    execFileSync('git', ['push', '--quiet', 'origin', BRANCH], { cwd: work, stdio: 'inherit' });
} catch (error) {
    fail('Pushing failed. Check your connection and that you are logged in to the Gajichh account.\n' + (error.stderr || error.message));
}
say(`\n✓ Published: "${message}". Cloudflare puts it live in about a minute.`);
