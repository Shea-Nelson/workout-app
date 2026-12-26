const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const W = require('../week.js');

const root = path.join(__dirname, '..');
const week = JSON.parse(fs.readFileSync(path.join(root, 'workout.json'), 'utf8'));
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TITLE_SLUG = {
  'Lower Body Day': 'lower',
  'Upper Body Day': 'upper',
  'Full Body Day': 'full'
};

function addDays(iso, n) {
  const m = DATE_RE.exec(iso);
  const utc = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + n, 17, 0, 0));
  return utc.toISOString().slice(0, 10);
}

function expectedLabel(iso) {
  const m = DATE_RE.exec(iso);
  const utc = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 17, 0, 0));
  const weekday = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short' }).format(utc);
  const month = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: 'short' }).format(utc);
  return weekday + ' ' + month + ' ' + Number(m[3]);
}

function escapeRe(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

test('the week file is internally consistent and follows the standing split', () => {
  assert.equal(week.schema, 'workout.week');
  assert.equal(week.schemaVersion, 1);
  assert.equal(week.timezone, 'America/New_York');
  assert.match(week.weekStart, DATE_RE);
  assert.match(week.weekEnd, DATE_RE);
  assert.ok(week.weekStart <= week.weekEnd);
  assert.equal(W.weekdayLong(week.weekStart), 'Monday');
  assert.equal(W.weekdayLong(week.weekEnd), 'Sunday');
  assert.equal(addDays(week.weekStart, 13), week.weekEnd);
  assert.ok(week.title);
  assert.deepEqual(week.schedule.strengthDays, ['Monday', 'Wednesday', 'Friday']);
  assert.equal(week.schedule.time, '08:00');
  assert.equal(week.schedule.timeLabel, '8:00 AM');
  assert.match(week.schedule.split.effective, DATE_RE);
  assert.equal(week.schedule.split.Monday, 'Lower Body');
  assert.equal(week.schedule.split.Wednesday, 'Upper Body');
  assert.equal(week.schedule.split.Friday, 'Full Body');

  const plan = W.normalize(week);
  assert.equal(plan.legacy, false);
  assert.ok(plan.days.length >= 1);
  assert.equal(plan.days[0].date >= week.weekStart, true);
  assert.equal(plan.days[plan.days.length - 1].date <= week.weekEnd, true);

  const ids = new Set();
  const dates = new Set();
  plan.days.forEach((day, i) => {
    assert.match(day.date, DATE_RE, day.id);
    assert.equal(day.dateLabel, expectedLabel(day.date), day.id);
    assert.equal(day.time, week.schedule.time, day.id);
    assert.equal(day.timeLabel, week.schedule.timeLabel, day.id);
    assert.ok(TITLE_SLUG[day.title], day.title);
    assert.equal(day.id, day.date + '-' + TITLE_SLUG[day.title], day.id);
    assert.equal(ids.has(day.id), false, day.id);
    assert.equal(dates.has(day.date), false, day.date);
    ids.add(day.id);
    dates.add(day.date);
    if (i) assert.equal(day.date > plan.days[i - 1].date, true, day.id);
    const weekday = W.weekdayLong(day.date);
    assert.equal(week.schedule.strengthDays.includes(weekday), true, day.date + ' ' + weekday);
    if (day.date >= week.schedule.split.effective) {
      assert.match(day.title, new RegExp('^' + escapeRe(week.schedule.split[weekday])));
    }
    assert.equal(day.date >= week.weekStart && day.date <= week.weekEnd, true, day.id);
  });
});

test('the plan file stays on a rolling window of last week plus this week', () => {
  assert.match(week.authoring, /rolling window/i);
  assert.match(week.authoring, /current week plus last week/i);
  const ids = week.days.map(day => day.id);
  assert.deepEqual(ids, [...ids].sort());
  week.days.forEach(day => {
    assert.equal(day.date >= week.weekStart, true, day.id);
    assert.equal(day.date <= week.weekEnd, true, day.id);
  });
});

test('every programmed day stays inside the load, safety, and equipment rules', () => {
  const banned = /hip thrust|bulgarian|bench edge|slide off the bench|reverse lunge/i;
  week.days.forEach(day => {
    assert.ok(day.warmup.length >= 3, day.id);
    assert.ok(day.cooldown.length >= 3, day.id);
    assert.ok(day.notes.length >= 3, day.id);
    assert.match(day.notes.join(' '), /glucose tabs/i, day.id);
    assert.match(day.notes.join(' '), /10-minute walk/i, day.id);
    assert.match(day.notes.join(' '), /light/i, day.id);
    assert.equal(day.exercises.some(e => e.id === 'reverse-lunge'), false, day.id);
    day.exercises.forEach(ex => {
      assert.ok(ex.id && ex.name, day.id);
      assert.ok(ex.sets >= 1 && ex.reps >= 1, ex.id);
      assert.equal(typeof ex.weight, 'number', ex.id);
      assert.ok(ex.weight === 0 || (ex.weight >= 10 && ex.weight <= 30 && ex.weight % 5 === 0), ex.id + ' ' + ex.weight);
      assert.ok(ex.weightNote, ex.id);
      assert.ok(ex.cues && ex.cues.length >= 3, ex.id);
      assert.ok(ex.avoid && ex.avoid.length > 8, ex.id);
      assert.equal(banned.test(ex.name), false, ex.name);
      if (ex.id === 'step-up') {
        assert.match((ex.weightNote || '') + ' ' + (ex.safety || ''), /rail|wall/i);
      }
      if (ex.id === 'glute-bridge') assert.match(ex.name, /floor/i);
      if (ex.id === 'chin-tuck' || ex.id === 'rear-delt-fly') {
        assert.match(ex.safety || '', /pain, numbness, or tingling/i, ex.id);
      }
    });
    if (/Full Body/.test(day.title)) {
      assert.ok(day.cooldown.some(line => /doorway/i.test(line)), day.id);
    }
  });
});

test('the app opens the right day from the file, and rest days say so', () => {
  const days = W.normalize(week).days;
  const first = days[0].date;
  const last = days[days.length - 1].date;
  days.forEach((day, i) => {
    assert.deepEqual(W.pickDay(days, day.date), { index: i, reason: 'today' });
    assert.equal(W.restMessage(day.date, day, 'today'), '');
  });
  assert.deepEqual(W.pickDay(days, addDays(first, -1)), { index: 0, reason: 'upcoming' });
  const before = W.restMessage(addDays(first, -1), days[0], 'upcoming');
  assert.match(before, /rest or treadmill day/);
  assert.match(before, new RegExp(escapeRe(days[0].dateLabel)));
  assert.match(before, new RegExp(escapeRe(days[0].title.replace(/ Day$/, ''))));

  for (let iso = first; iso <= last; iso = addDays(iso, 1)) {
    const pick = W.pickDay(days, iso);
    const exact = days.findIndex(d => d.date === iso);
    if (exact >= 0) {
      assert.deepEqual(pick, { index: exact, reason: 'today' });
      continue;
    }
    const next = days.findIndex(d => d.date > iso);
    assert.equal(next >= 0, true, iso);
    assert.deepEqual(pick, { index: next, reason: 'upcoming' });
    const msg = W.restMessage(iso, days[next], pick.reason);
    assert.match(msg, /rest or treadmill day/);
    assert.match(msg, new RegExp(escapeRe(W.weekdayLong(iso))));
    assert.match(msg, new RegExp(escapeRe(days[next].dateLabel)));
    assert.match(msg, /8:00 AM/);
    assert.match(msg, new RegExp(escapeRe(days[next].title.replace(/ Day$/, ''))));
  }

  const after = addDays(last, 1);
  assert.deepEqual(W.pickDay(days, after), { index: days.length - 1, reason: 'past' });
  const done = W.restMessage(after, days[days.length - 1], 'past');
  assert.match(done, /finished/);
  assert.match(done, new RegExp(escapeRe(days[days.length - 1].dateLabel)));
});

test('New York date does not follow UTC across midnight', () => {
  assert.equal(W.nyToday(new Date('2026-11-10T02:30:00Z')), '2026-11-09');
  assert.equal(W.nyToday(new Date('2026-11-10T06:00:00Z')), '2026-11-10');
  assert.equal(W.formatTime('08:00'), '8:00 AM');
  assert.equal(W.formatTime('15:05'), '3:05 PM');
});

test('a single-day file still loads', () => {
  const legacy = W.normalize({
    id: '2026-11-06-full',
    date: '2026-11-06',
    dateLabel: 'Fri Nov 6',
    title: 'Full Body Day',
    exercises: [{ id: 'goblet-squat', sets: 3, reps: 10, weight: 20 }]
  });
  assert.equal(legacy.legacy, true);
  assert.equal(legacy.days.length, 1);
  assert.equal(legacy.days[0].id, '2026-11-06-full');
  assert.match(W.legacyMismatch('2026-11-09', legacy.days[0]), /Fri Nov 6/);
  assert.equal(W.legacyMismatch('2026-11-06', legacy.days[0]), '');
});

test('Finish payload keeps the old keys and names the day', () => {
  const days = W.normalize(week).days;
  const day = days.find(d => d.exercises.some(e => e.weight > 0)) || days[0];
  const state = W.freshState(day);
  assert.equal(W.stateFits(day, state), true);
  const loaded = day.exercises.findIndex(e => e.weight > 0);
  const exIndex = loaded >= 0 ? loaded : 0;
  const planned = day.exercises[exIndex];
  state.ex[exIndex].sets[0].done = true;
  state.ex[exIndex].sets[0].weight = planned.weight || 0;
  state.ex[exIndex].sets[0].reps = planned.reps;
  const sent = day.date + 'T13:00:00.000Z';
  const body = W.buildPayload(day, state, 'finished', {
    finishedAt: sent,
    log: W.logText(day, state)
  }, sent);
  assert.deepEqual(Object.keys(body), ['event', 'date', 'workout', 'workoutId', 'sentAt', 'finishedAt', 'log', 'exercises']);
  assert.equal(body.event, 'finished');
  assert.equal(body.date, day.date);
  assert.equal(body.workout, day.title);
  assert.equal(body.workoutId, day.id);
  assert.equal(body.exercises[exIndex].sets[0].done, true);
  if (planned.weight) {
    assert.equal(body.exercises[exIndex].sets[0].weight, planned.weight);
    assert.match(body.log, new RegExp(planned.weight + ' lb × ' + planned.reps));
  } else {
    assert.equal(body.exercises[exIndex].sets[0].weight, 0);
  }
  const bug = day.exercises.findIndex(e => e.id === 'dead-bug');
  if (bug >= 0) assert.equal(body.exercises[bug].sets[0].weight, 0);
  assert.match(body.log, new RegExp(escapeRe(day.title + ' · ' + day.dateLabel + ' · ' + day.id)));

  const setBody = W.buildPayload(day, state, 'set', { exercise: planned.id, set: 1 }, sent);
  assert.equal(setBody.event, 'set');
  assert.equal(setBody.exercise, planned.id);
  assert.equal(setBody.set, 1);
  assert.equal(setBody.workoutId, day.id);
  assert.ok(Array.isArray(setBody.exercises));
});
