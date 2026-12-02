const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const magnets = require('../src/public/magnets');
assert.equal(magnets.items.length, 7);
assert.equal(new Set(magnets.items.map(item => item.id)).size, 7);
assert.deepEqual(magnets.pick(() => 0.5, 0), []);
assert.equal(new Set(magnets.pick(() => 0.5, 7)).size, 7);
for (const count of [-1, 8, 1.5]) assert.throws(() => magnets.pick(() => 0.5, count));
for (const item of magnets.items) {
  const contents = fs.readFileSync(path.join(__dirname, '..', 'src', 'public', 'magnets', item.file), 'utf8');
  assert.match(contents, /^<svg /);
  assert.equal(item.image, '/magnets/' + item.file);
}
console.log('PASS: generic magnets are available and can be selected without duplicates.');
