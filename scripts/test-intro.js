const assert = require('node:assert/strict');
const intro = require('../src/public/intro');
const config = () => ({ ...intro.defaults, easing: [...intro.defaults.easing], entranceEasing: [...intro.defaults.entranceEasing] });
// Keep the previous choreography as an explicit regression fixture.
const defaults = { ...config(), startDelay: 0, letterDuration: 300, theDuration: 220, taglineDelay: 40, taglineInDuration: 220 };
assert.deepEqual(intro.validate(defaults), defaults);
const legacy = { easing: [.4, 0, .2, 1], hold: 500, stagger: 0, titleFade: 620, taglineFade: 560, revealStart: 800, revealDuration: 840, travel: 0, endScale: 1 };
assert.deepEqual(config(), { ...legacy, startDelay: 500, entranceEasing: [.16, 1, .3, 1], letterDuration: 400, letterStagger: 50, letterDistance: 16, theOffset: 0, theDuration: 800, taglineDelay: 0, taglineInDuration: 1000 });
assert.equal(intro.duration(config()), 3740);
assert.equal(intro.duration({ ...config(), startDelay: 1500 }), 4740);
assert.deepEqual(intro.phases(config()).map(p=>[p.name,p.start,p.end]), [['Start delay',0,500],['Group 1',500,900],['Group 2',550,950],['Group 3',600,1000],['Group 4',650,1050],['Group 5',700,1100],['the',650,1450],['Tagline in',1100,2100],['Title out',2600,3220],['Tagline out',2600,3160],['Fridge',2900,3740]]);
for(let time=0;time<500;time++) assert.deepEqual(intro.sample(config(),time),intro.sample(config(),0));
assert.ok(intro.sample(config(),501).letters[0].opacity>0);
assert.equal(intro.sample(config(),1100).tagline,0);
assert.ok(intro.sample(config(),1100).letters.every(l=>l.opacity===1));
assert.equal(intro.sample(config(),2100).tagline,1);
assert.equal(intro.sample(config(),2600).title,1);
assert.equal(intro.sample(config(),3740).surface,0);
assert.equal(intro.duration(defaults), 2400);
assert.equal('duration' in defaults, false);
assert.deepEqual(intro.sample(defaults, 0), { title: 1, tagline: 0, the: 0, letters: Array.from({ length: 5 }, () => ({ opacity: 0, y: -16 })), surface: 1, titleY: 0, taglineY: 0, titleScale: 1, taglineScale: 1 });
assert.deepEqual(intro.sample(defaults, 2400), { title: 0, tagline: 0, the: 1, letters: Array.from({ length: 5 }, () => ({ opacity: 1, y: 0 })), surface: 0, titleY: 0, taglineY: 0, titleScale: 1, taglineScale: 1 });
assert.deepEqual(intro.phases(defaults).map(p => [p.name, p.start, p.end]), [['Start delay',0,0],['Group 1',0,300],['Group 2',50,350],['Group 3',100,400],['Group 4',150,450],['Group 5',200,500],['the',150,370],['Tagline in',540,760],['Title out',1260,1880],['Tagline out',1260,1820],['Fridge',1560,2400]]);
const historicalDelay = { ...defaults, startDelay: 300 };
const delayed = intro.phases(historicalDelay), previous = intro.phases(defaults);
assert.deepEqual(delayed[0], { name: 'Start delay', start: 0, end: 300 });
previous.slice(1).forEach((phase,i) => assert.deepEqual(delayed[i+1], { ...phase, start: phase.start+300, end: phase.end+300 }));
for (let time=0;time<300;time++) assert.deepEqual(intro.sample(historicalDelay,time),intro.sample(defaults,0));
for (let time=0;time<=2400;time+=17) assert.deepEqual(intro.sample(historicalDelay,time+300),intro.sample(defaults,time));
assert.deepEqual(intro.sample(historicalDelay,2700),intro.sample(defaults,2400));
assert.ok(intro.sample(historicalDelay,301).letters[0].opacity>0);
const oldChoreography = { ...defaults }; delete oldChoreography.startDelay;
assert.equal(intro.validate(oldChoreography).startDelay, 0);
assert.equal(intro.duration(oldChoreography), 2400);
assert.equal('startDelay' in oldChoreography, false);
assert.ok(intro.sample({ ...legacy, startDelay: 300 }, 299).letters.every(letter=>letter.opacity===0));
assert.equal(intro.sample({ ...legacy, startDelay: 300 },299).the,0);
assert.equal(intro.sample({ ...legacy, startDelay: 300 },300).the,1);
assert.equal(intro.sample(defaults, 149).the, 0);
assert.ok(intro.sample(defaults, 250).the > 0 && intro.sample(defaults, 250).letters[3].opacity > 0);
assert.equal(intro.sample(defaults, 370).the, 1);
assert.equal(intro.sample(defaults, 539).tagline, 0);
assert.ok(intro.sample(defaults, 541).tagline > 0);
assert.equal(intro.sample(defaults, 760).tagline, 1);
assert.ok(intro.sample(defaults, 50).letters[0].opacity > intro.sample(defaults, 50).letters[1].opacity);
assert.ok(intro.sample(defaults, 250).letters.every((letter,i,a) => i === 0 || letter.opacity <= a[i-1].opacity));
assert.equal(intro.duration(legacy), 1640);
assert.equal(intro.sample(legacy, 0).tagline, 1);
assert.ok(intro.sample(legacy, 0).letters.every(letter => letter.opacity === 1 && letter.y === 0));
assert.deepEqual(legacy, { easing: [.4, 0, .2, 1], hold: 500, stagger: 0, titleFade: 620, taglineFade: 560, revealStart: 800, revealDuration: 840, travel: 0, endScale: 1 });
for (const easing of [[.4, 0, .2, 1], [.16, 1, .3, 1], [0, 0, 1, 1], [0, 1, 0, 1], [1, 0, 1, 0]]) {
  const c = { ...defaults, easing, travel: -24, endScale: .97 };
  let previous = intro.sample(c, 0);
  for (let time = 0; time <= intro.duration(c); time++) {
    const frame = intro.sample(c, time);
    for (const key of ['title', 'surface']) {
      assert.ok(frame[key] >= 0 && frame[key] <= 1);
      assert.ok(frame[key] <= previous[key] + 1e-8);
    }
    assert.ok(frame.tagline >= 0 && frame.tagline <= 1);
    assert.ok(time <= 760 ? frame.tagline >= previous.tagline - 1e-8 : frame.tagline <= previous.tagline + 1e-8);
    assert.ok(frame.the >= previous.the - 1e-8 && frame.the <= 1);
    frame.letters.forEach((letter,i) => {
      assert.ok(letter.opacity >= previous.letters[i].opacity - 1e-8 && letter.opacity <= 1);
      assert.ok(letter.y >= previous.letters[i].y - 1e-8 && letter.y <= 0);
    });
    assert.ok(frame.titleY >= -24 && frame.titleY <= 0);
    assert.ok(frame.titleScale >= .97 && frame.titleScale <= 1);
    previous = frame;
  }
}
assert.equal(intro.sample(defaults, 1259).title, 1);
assert.equal(intro.sample(defaults, 1259).tagline, 1);
assert.equal(intro.sample(defaults, 1880).title, 0);
assert.equal(intro.sample(defaults, 1820).tagline, 0);
assert.equal(intro.sample(defaults, 1559).surface, 1);
assert.equal(intro.sample(defaults, 2399).surface > 0, true);
for (const field of intro.fields) {
  const badValues = [NaN, Infinity, -Infinity, '1000', null];
  if (field.min !== undefined) badValues.push(field.min - 1);
  if (field.max !== undefined) badValues.push(field.max + 1);
  if (field.unit === 'ms') badValues.push(Number.MAX_SAFE_INTEGER + 1, .5);
  for (const bad of badValues) {
    assert.throws(() => intro.validate({ ...config(), [field.key]: bad }), Error);
  }
}
const withoutEntrance = intro.validate(legacy);
for (const bad of [null, [], {}, { ...config(), extra: true }, { ...config(), duration: 1000 }, { ...config(), easing: [0, 0, 1] }, { ...config(), easing: [-.1, 0, 1, 1] }, { ...config(), entranceEasing: [0, 0, 1, Infinity] }]) assert.throws(() => intro.validate(bad), Error);
assert.equal(intro.duration({ ...config(), hold: 3000, stagger: 1500 }), 7160);
assert.equal(intro.duration({ ...withoutEntrance, hold: 0, stagger: 0, titleFade: 50, taglineFade: 50, revealStart: 0, revealDuration: 50 }), 50);
const long = { ...config(), startDelay: 60000, letterDuration: 10000, letterStagger: 5000, theOffset: 50000, theDuration: 20000, taglineDelay: 60000, taglineInDuration: 10000 };
assert.deepEqual(intro.validate(long), long);
assert.equal(intro.duration(long), 161640);
assert.equal(Math.max(...intro.phases(long).map(p=>p.end)), 161640);
assert.equal(intro.phases(long).find(p=>p.name==='the').start, 125000);
assert.equal(intro.phases({ ...long, theOffset: -60000 }).find(p=>p.name==='the').start, 60000);
assert.equal(intro.sample(long, 59999).letters[0].opacity, 0);
assert.ok(intro.sample(long, 65000).letters[0].opacity > 0);
assert.equal(intro.sample(long, 161640).surface, 0);
const max = Number.MAX_SAFE_INTEGER, atLimit = { ...config(), startDelay: max - intro.duration({...config(),startDelay:0}) };
assert.equal(intro.duration(atLimit), max);
assert.equal(Math.max(...intro.phases(atLimit).map(p=>p.end)), max);
assert.equal(intro.sample(atLimit, max).surface, 0);
for (const overflow of [{startDelay:max}, {letterDuration:max}, {letterStagger:max}, {theOffset:max}, {taglineDelay:max}, {taglineInDuration:max}, {theDuration:max}]) {
  assert.throws(()=>intro.validate({...config(),...overflow}), /endpoint arithmetic/);
}
assert.equal(intro.validate({ ...config(), theOffset: -max }).theOffset, -max);
const partial = config(); delete partial.theDuration;
assert.throws(() => intro.validate(partial), /complete/);
for (const [changes, total] of [
  [{ hold: 1400 }, 2780],
  [{ stagger: 1000 }, 2820],
  [{ revealStart: 200 }, 1880],
  [{ titleFade: 1500 }, 2760],
  [{ taglineFade: 1500 }, 2760],
  [{ revealDuration: 1200 }, 2760],
  [{ letterDuration: 500 }, 2600],
  [{ letterStagger: 100 }, 2600],
  [{ theOffset: 500, theDuration: 800 }, 3090],
  [{ taglineDelay: 1000 }, 3360],
  [{ taglineInDuration: 1000 }, 3180],
  [{ ...withoutEntrance, hold: 0, titleFade: 500, taglineFade: 500, revealStart: 0, revealDuration: 500 }, 500],
  [{ ...withoutEntrance, hold: 0, titleFade: 300, taglineFade: 300, revealStart: 0, revealDuration: 300 }, 300],
  [{ ...withoutEntrance, hold: 0, titleFade: 4000, taglineFade: 4000, revealStart: 0, revealDuration: 4000 }, 4000]
]) {
  const c = { ...defaults, ...changes };
  assert.equal(intro.duration(c), total);
  assert.equal(Math.max(...intro.phases(c).map(p=>p.end)), total);
  const final = intro.sample(c, total), before = intro.sample(c, total - 1);
  assert.equal(Math.max(final.title, final.tagline, final.surface), 0);
  assert.ok(Math.max(before.title, before.tagline, before.surface) > 0);
  assert.deepEqual(intro.validate(c), c);
}
assert.throws(() => intro.sample(defaults, NaN), Error);
assert.deepEqual(intro.sample(defaults, -10), intro.sample(defaults, 0));
assert.deepEqual(intro.sample(defaults, 3000), intro.sample(defaults, 2400));
const cloned = intro.validate(defaults);
cloned.easing[0] = 1;
cloned.entranceEasing[0] = 1;
assert.equal(intro.defaults.easing[0], .4);
assert.equal(intro.defaults.entranceEasing[0], .16);
assert.equal(defaults.easing[0], .4);
assert.throws(() => intro.validate({ ...config(), endScale: 1.003 }), /0.005 steps/);
assert.equal(intro.validate({ ...config(), endScale: 1.005 }).endScale, 1.005);
assert.equal(intro.phases({ ...defaults, theOffset: -150 }).find(p=>p.name==='the').start, 0);
console.log('PASS: uncapped entrance timings, safe endpoint arithmetic, multi-minute/max-safe sequences, static beat, legacy normalization, unchanged defaults and deterministic easing/seek.');
