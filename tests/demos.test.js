const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const Demos = require('../demos.js');

const week = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'workout.json'), 'utf8'));

function axis(rot) {
  const a = Math.abs(rot % 180);
  return Math.min(a, 180 - a);
}
function horiz(db) { return !db.end && axis(db.rot) < 20; }
function vert(db) { return !db.end && axis(db.rot) > 70; }

function each(id, fn) {
  ['side', 'front'].forEach(view => {
    [0, 0.5, 1].forEach(p => fn(Demos.sample(id, view, p), view, p));
  });
}

test('every programmed exercise has a demo', () => {
  const ids = new Set();
  week.days.forEach(day => day.exercises.forEach(ex => ids.add(ex.id)));
  ids.forEach(id => {
    assert.notEqual(Demos.resolve(id), 'generic', id);
    assert.ok(Demos.ids.includes(Demos.resolve(id)), id);
  });
});

test('figures stay on screen and dumbbells stay on the body', () => {
  Demos.ids.concat(['generic']).forEach(id => {
    each(id, (s, view, p) => {
      assert.ok(s.points.length >= 6, id + ' ' + view + ' ' + p);
      s.points.forEach(pt => {
        assert.ok(Number.isFinite(pt[0]) && Number.isFinite(pt[1]), id);
        assert.ok(pt[0] > -20 && pt[0] < 220, id + ' x ' + pt[0] + ' ' + view + ' p=' + p);
        assert.ok(pt[1] > -30 && pt[1] < 190, id + ' y ' + pt[1] + ' ' + view + ' p=' + p);
      });
      s.dbs.forEach(db => {
        const near = s.points.some(pt => Math.hypot(pt[0] - db.x, pt[1] - db.y) < 36);
        assert.equal(near, true, id + ' dumbbell is off the body ' + view);
      });
    });
  });
});

test('presses, rows, and flies are horizontal, not standing on end', () => {
  ['bench-press', 'seated-press', 'one-arm-row', 'incline-fly', 'rdl'].forEach(id => {
    each(id, (s) => {
      assert.ok(s.dbs.length >= 1, id);
      s.dbs.forEach(db => assert.equal(horiz(db), true, id + ' rot ' + db.rot + ' end ' + db.end));
    });
  });
});

test('goblet and overhead triceps stay vertical', () => {
  ['goblet-squat', 'overhead-triceps'].forEach(id => {
    each(id, (s) => {
      assert.ok(s.dbs.length >= 1, id);
      s.dbs.forEach(db => assert.equal(vert(db), true, id + ' rot ' + db.rot));
    });
  });
  each('goblet-squat', s => assert.equal(s.dbs.length, 1));
});

test('hammer curl is neutral and a palms-up curl is not', () => {
  each('hammer-curl', (s, view, p) => {
    // Side view: the handle points forward with the arm down, then turns with the forearm as it curls.
    if (view === 'side') s.dbs.forEach(db => {
      assert.equal(db.end, false, 'hammer side shows the handle');
      if (p === 0) assert.equal(horiz(db), true, 'hammer side at the bottom');
    });
    if (view === 'front') s.dbs.forEach(db => assert.equal(db.end, true, 'hammer front end-on'));
  });
  each('biceps-curl', (s, view) => {
    if (view === 'front') s.dbs.forEach(db => assert.equal(horiz(db), true, 'curl front'));
    if (view === 'side') s.dbs.forEach(db => assert.equal(db.end, true, 'curl side end-on'));
  });
});

test('lunges and calf raises hold the bells at the sides', () => {
  ['reverse-lunge', 'calf-raise'].forEach(id => {
    const front = Demos.sample(id, 'front', 0.7);
    assert.equal(front.dbs.length, 2, id);
    front.dbs.forEach(db => assert.equal(horiz(db), true, id));
    const xs = front.dbs.map(db => db.x).sort((a, b) => a - b);
    assert.ok(xs[0] < 78, id + ' left bell ' + xs[0]);
    assert.ok(xs[1] > 122, id + ' right bell ' + xs[1]);
    const side = Demos.sample(id, 'side', 0.7);
    assert.ok(side.dbs.length >= 1, id);
    side.dbs.forEach(db => assert.equal(db.end, true, id + ' side should show the plate, held at the side'));
  });
});

test('the floor bridge shows one bell across the hips', () => {
  const side = Demos.sample('glute-bridge', 'side', 1);
  assert.equal(side.dbs.length, 1);
  assert.equal(side.dbs[0].end, true);
  const front = Demos.sample('glute-bridge', 'front', 1);
  assert.equal(front.dbs.length, 1);
  assert.equal(horiz(front.dbs[0]), true);
  assert.ok(front.dbs[0].x > 70 && front.dbs[0].x < 130);
});

test('dead bug and push-up have no dumbbell', () => {
  ['dead-bug', 'push-up'].forEach(id => {
    each(id, s => assert.equal(s.dbs.length, 0));
  });
});

test('markup has two labeled views', () => {
  const html = Demos.html('hammer-curl', '#5b3df5');
  assert.match(html, /Side view of hammer curl/);
  assert.match(html, /Front view of hammer curl/);
  assert.match(html, /data-view="side"/);
  assert.match(html, /data-view="front"/);
  assert.match(Demos.html('bench-press', '#000'), /Above view of bench press/);
});

test('chin tuck, Y-T raise, and rear-delt fly have their own demos', () => {
  ['chin-tuck', 'yt-raise', 'rear-delt-fly'].forEach(id => {
    assert.equal(Demos.resolve(id), id);
    assert.ok(Demos.ids.includes(id));
  });
  assert.equal(Demos.resolve('chin-tucks'), 'chin-tuck');
  assert.equal(Demos.resolve('prone-yt'), 'yt-raise');
  assert.equal(Demos.resolve('rear-delt-flyes'), 'rear-delt-fly');
  each('chin-tuck', s => assert.equal(s.dbs.length, 0));
  each('yt-raise', s => assert.equal(s.dbs.length, 0));
  each('rear-delt-fly', s => {
    assert.ok(s.dbs.length >= 1);
    s.dbs.forEach(db => assert.equal(horiz(db), true, 'rear-delt rot ' + db.rot + ' end ' + db.end));
  });
  assert.match(Demos.html('chin-tuck', '#000'), /Side view of chin tuck/);
  assert.match(Demos.html('chin-tuck', '#000'), /Front view of chin tuck/);
  assert.match(Demos.html('yt-raise', '#000'), /Above view of yt raise/);
  assert.match(Demos.html('rear-delt-fly', '#000'), /Front view of rear delt fly/);
});

test('step-up and floor-press have their own demos', () => {
  ['step-up', 'floor-press'].forEach(id => {
    assert.equal(Demos.resolve(id), id);
    assert.ok(Demos.ids.includes(id));
  });
  assert.equal(Demos.resolve('step-ups'), 'step-up');
  assert.equal(Demos.resolve('stepup'), 'step-up');
  assert.equal(Demos.resolve('db-floor-press'), 'floor-press');
  each('step-up', s => assert.equal(s.dbs.length, 0));
  each('floor-press', s => {
    assert.ok(s.dbs.length >= 1);
    s.dbs.forEach(db => assert.equal(horiz(db), true, 'floor-press rot ' + db.rot + ' end ' + db.end));
  });
  const down = Demos.sample('step-up', 'side', 0);
  const up = Demos.sample('step-up', 'side', 1);
  assert.ok(up.head[1] < down.head[1] - 8, 'standing on the step should raise the head, down=' + down.head[1] + ' up=' + up.head[1]);
  assert.match(Demos.html('step-up', '#000'), /Side view of step up/);
  assert.match(Demos.html('step-up', '#000'), /Front view of step up/);
  assert.match(Demos.html('floor-press', '#000'), /Top-down view of floor press/);
  assert.match(Demos.html('floor-press', '#000'), /Side view of floor press/);
  assert.doesNotMatch(Demos.html('floor-press', '#000'), /<svg/);
});

test('character loops cover thirteen exercises and unclipped moves stay drawn', () => {
  const stand = ['front', 'side', 'front-3q', 'back'];
  const ground = ['top-down', 'side', 'front-3q', 'feet'];
  const moves = {
    'goblet-squat': { file: 'goblet-squat', angles: stand, def: 'front' },
    rdl: { file: 'romanian-deadlift', angles: stand, def: 'front' },
    'calf-raise': { file: 'calf-raise', angles: stand, def: 'front' },
    'step-up': { file: 'step-up', angles: stand, def: 'front' },
    'one-arm-row': { file: 'one-arm-row', angles: stand, def: 'front' },
    'seated-press': { file: 'seated-overhead-press', angles: stand, def: 'front' },
    'biceps-curl': { file: 'biceps-curl', angles: stand, def: 'front' },
    'overhead-triceps': { file: 'overhead-triceps', angles: stand, def: 'front' },
    'rear-delt-fly': { file: 'rear-delt-fly', angles: stand, def: 'front' },
    'chin-tuck': { file: 'chin-tuck', angles: stand, def: 'front' },
    'glute-bridge': { file: 'glute-bridge', angles: ground, def: 'side' },
    'floor-press': { file: 'floor-press', angles: ground, def: 'side' },
    'dead-bug': { file: 'dead-bug', angles: ground, def: 'side' }
  };
  const files = new Set();
  Object.keys(moves).forEach(id => {
    const spec = moves[id];
    const clip = Demos.clips(id);
    assert.equal(clip.id, Demos.resolve(id));
    assert.equal(clip.file, spec.file);
    assert.equal(clip.def, spec.def);
    assert.deepEqual(clip.angles.map(a => a.id), spec.angles);
    const html = Demos.html(id, '#0d5c45');
    assert.match(html, /<video\b/);
    assert.match(html, /\bautoplay\b/);
    assert.match(html, /\bloop\b/);
    assert.match(html, /\bmuted\b/);
    assert.match(html, /\bplaysinline\b/);
    assert.match(html, /preload="metadata"/);
    assert.match(html, /width="720"/);
    assert.match(html, /height="1272"/);
    assert.equal((html.match(/class="dangle"/g) || []).length, 4);
    assert.match(html, new RegExp('data-angle="' + spec.def + '"[^>]*aria-pressed="true"'));
    assert.doesNotMatch(html, /<svg/);
    assert.doesNotMatch(html, /<video[^>]*\ssrc=/);
    clip.angles.forEach(angle => {
      const view = Demos.clipView(id, angle.id);
      assert.equal(view.angle, angle.id);
      assert.equal(view.src, 'demos/videos/' + spec.file + '-' + angle.id + '.mp4');
      assert.equal(fs.existsSync(path.join(__dirname, '..', view.src)), true, view.src);
      assert.match(html, new RegExp('data-angle="' + angle.id + '"'));
      assert.match(html, new RegExp('data-src="' + view.src.replace(/[.]/g, '\\.') + '"'));
      files.add(view.src);
    });
    assert.equal(Demos.clipView(id, 'nope').angle, spec.def);
  });
  assert.equal(files.size, 52);
  const onDisk = fs.readdirSync(path.join(__dirname, '..', 'demos', 'videos')).filter(name => name.endsWith('.mp4'));
  assert.equal(onDisk.length, 52);
  assert.deepEqual(onDisk.filter(name => name.startsWith('dead-bug-')).sort(), [
    'dead-bug-feet.mp4', 'dead-bug-front-3q.mp4', 'dead-bug-side.mp4', 'dead-bug-top-down.mp4'
  ]);
  onDisk.forEach(name => assert.equal(files.has('demos/videos/' + name), true, name));

  assert.equal(Demos.clips('deadbug').id, 'dead-bug');
  assert.equal(Demos.clipView('deadbug', 'feet').src, 'demos/videos/dead-bug-feet.mp4');
  assert.match(Demos.html('dead-bug', '#000'), /Side view of dead bug/);
  assert.match(Demos.html('dead-bug', '#000'), /Top-down view of dead bug/);
  assert.match(Demos.html('dead-bug', '#000'), /Feet view of dead bug/);
  assert.doesNotMatch(Demos.html('dead-bug', '#000'), /<svg/);
  ['push-up', 'yt-raise', 'hammer-curl', 'bench-press', 'generic', 'incline-fly'].forEach(id => {
    assert.equal(Demos.clips(id), null, id);
    assert.match(Demos.html(id, '#000'), /<svg/);
    assert.doesNotMatch(Demos.html(id, '#000'), /<video\b/);
  });
  assert.equal(Demos.clips('romanian-deadlift').file, 'romanian-deadlift');
  assert.equal(Demos.clips('seated-overhead-press').id, 'seated-press');
  assert.equal(Demos.clipView('seated-overhead-press', 'back').src, 'demos/videos/seated-overhead-press-back.mp4');
});

test('clipped moves keep a drawn figure for offline and load errors', () => {
  Demos.ids.forEach(id => {
    if (!Demos.clips(id)) return;
    const drawn = Demos.html(id, '#0d5c45', { drawn: true });
    assert.match(drawn, /<svg/, id);
    assert.match(drawn, /data-view="side"/, id);
    assert.match(drawn, /data-view="front"/, id);
    assert.doesNotMatch(drawn, /<video\b/, id);
    assert.equal(drawn, Demos.drawnHtml(id, '#0d5c45'));
    each(id, (s, view, p) => {
      assert.ok(s.points.length >= 6, id + ' ' + view + ' ' + p);
    });
  });
  const src = fs.readFileSync(path.join(__dirname, '..', 'demos.js'), 'utf8');
  assert.match(src, /fallbackDrawn/);
  assert.match(src, /video\.addEventListener\('error'/);
  assert.match(src, /drawnHtml\(el\.dataset\.demo/);
});

test('the service worker versions the shell and leaves the plan and videos on the network', () => {
  const sw = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
  const cache = /const CACHE='([^']+)'/.exec(sw);
  assert.ok(cache, 'CACHE assignment');
  assert.match(cache[1], /^wk-v\d+$/);
  assert.match(sw, /\\.mp4\$\/i\.test\(u\.pathname\)\) return;/);
  assert.doesNotMatch(sw, /demos\/videos/);
  const shell = sw.slice(sw.indexOf('SHELL='), sw.indexOf('self.addEventListener'));
  assert.doesNotMatch(shell, /\.mp4/);
  assert.doesNotMatch(shell, /workout\.json/);
  assert.match(sw, /u\.pathname\.endsWith\('workout\.json'\)\?'workout\.json'/);
  assert.match(sw, /Network-first/);
  assert.match(sw, /plan-only update does not need a new CACHE version/);
});
