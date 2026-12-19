const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const SITE = 'https://shea-nelson.github.io/';
const STUB_ROOTS = [
  'recipes', 'planner', 'shopping', 'kitchen', 'bible', 'lesson',
  'grok-lessons', 'family-time', 'games', 'hub', 'shelf'
];

function destination(pathname, search, hash) {
  const html = fs.readFileSync(path.join(root, '404.html'), 'utf8');
  const rulesMatch = /var RULES = (\[[\s\S]*?\]);/.exec(html);
  assert.ok(rulesMatch, '404.html RULES');
  const rules = Function('return ' + rulesMatch[1])();
  const m = pathname.match(/^\/workout-app\/(.*)$/);
  if (!m) return null;
  for (let i = 0; i < rules.length; i++) {
    if (m[1].indexOf(rules[i][0]) === 0) {
      return SITE + rules[i][1] + m[1].slice(rules[i][0].length) + (search || '') + (hash || '');
    }
  }
  return null;
}

test('404.html still forwards old moved-app links', () => {
  const html = fs.readFileSync(path.join(root, '404.html'), 'utf8');
  assert.match(html, /location\.replace/);
  assert.match(html, /\/workout-app\//);
  assert.equal(destination('/workout-app/recipes/', '?x=1', '#top'), SITE + 'kitchen/recipes/?x=1#top');
  assert.equal(destination('/workout-app/planner/week.json'), SITE + 'kitchen/planner/week.json');
  assert.equal(destination('/workout-app/shopping/'), SITE + 'kitchen/shopping/');
  assert.equal(destination('/workout-app/bible/matthew-1/'), SITE + 'bible-study/bible/matthew-1/');
  assert.equal(destination('/workout-app/bible/'), SITE + 'bible-study/bible/');
  assert.equal(destination('/workout-app/grok-lessons/guides/'), SITE + 'grok-lessons/guides/');
  assert.equal(destination('/workout-app/lesson/'), SITE + 'grok-lessons/lesson/');
  assert.equal(destination('/workout-app/family-time/'), SITE + 'family-time/');
  assert.equal(destination('/workout-app/games/'), SITE + 'game-library/');
  assert.equal(destination('/workout-app/hub/'), SITE);
  assert.equal(destination('/workout-app/'), null);
  assert.equal(destination('/workout-app/index.html'), null);
});

test('the leftover moved redirect stub files are gone', () => {
  STUB_ROOTS.forEach(name => {
    assert.equal(fs.existsSync(path.join(root, name)), false, name);
  });
  const leftovers = [];
  function walk(dir) {
    fs.readdirSync(dir, { withFileTypes: true }).forEach(entry => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === '.git' || entry.name === 'demos' || entry.name === 'icons' || entry.name === 'tests') return;
        walk(full);
        return;
      }
      if (entry.name.endsWith('.html') && entry.name !== '404.html' && entry.name !== 'index.html') leftovers.push(path.relative(root, full));
      if (entry.isFile() && /Moved:/.test(fs.readFileSync(full, 'utf8'))) leftovers.push(path.relative(root, full));
    });
  }
  walk(root);
  assert.deepEqual(leftovers, []);
});
