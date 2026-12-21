// Checks web/gamekeys.js (the logic of a game's own Redefine keys screens: groups, the keys of each action, what a rebind writes, the shape of a provider) with plain
// data, no browser.   node tools/gamekeys-test.mjs
import assert from 'node:assert/strict';
import { checkKeysProvider, groupActions, keysByAction, planClear, planRebind } from '../web/gamekeys.js';

const actions = [
  { id: '+forward', label: 'Move forward', group: 'Movement' },
  { id: '+jump', label: 'Jump', group: 'Movement' },
  { id: '+attack', label: 'Primary attack', group: 'Actions' },
  { id: '+use', label: 'Use', group: 'Actions' },
  { id: 'pause', label: 'Pause', group: 'Other' },
];
const label = (key) => key.toUpperCase();

const provider = () => ({
  actions,
  slots: 2,
  live: true,
  fromEvent: () => ({ key: 'a' }),
  label,
  read: () => ({}),
  bind() {},
  reset() {},
});

const tests = {
  'groupActions keeps the order of first appearance': () => {
    const groups = groupActions([actions[0], actions[2], actions[1], actions[4], actions[3]]);
    assert.deepEqual(groups.map((g) => g.group), ['Movement', 'Actions', 'Other']);
    assert.deepEqual(groups[0].actions.map((a) => a.id), ['+forward', '+jump']);
    assert.deepEqual(groups[1].actions.map((a) => a.id), ['+attack', '+use']);
  },
  'keysByAction lists each action\'s keys by label and ignores commands that are not actions': () => {
    const bindings = { w: '+forward', UPARROW: '+forward', e: '+use', weird: 'not an action', SPACE: '+jump' };
    const by = keysByAction(bindings, actions, label);
    assert.deepEqual(by.get('+forward'), ['UPARROW', 'w']);       // sorted by label: UPARROW before W
    assert.deepEqual(by.get('+use'), ['e']);
    assert.deepEqual(by.get('+attack'), []);                       // every action has an entry
    assert.deepEqual([...by.keys()], actions.map((a) => a.id));
    assert.ok(![...by.values()].some((keys) => keys.includes('weird')));
  },
  'planRebind moves a slot: the old key is unbound, the new key bound': () => {
    const plan = planRebind({ bindings: { e: '+use' }, actions, action: '+use', slot: 0, key: 'f', label });
    assert.deepEqual(plan.ops, [{ key: 'e', action: null }, { key: 'f', action: '+use' }]);
    assert.equal(plan.displaced, null);
  },
  'planRebind into an empty slot only binds': () => {
    const plan = planRebind({ bindings: { e: '+use' }, actions, action: '+use', slot: 1, key: 'f', label });
    assert.deepEqual(plan.ops, [{ key: 'f', action: '+use' }]);
  },
  'planRebind of a key another action has names that action as displaced, whether or not it is in the list': () => {
    const a = planRebind({ bindings: { e: '+use', SPACE: '+jump' }, actions, action: '+use', slot: 0, key: 'SPACE', label });
    assert.equal(a.displaced, '+jump');
    assert.deepEqual(a.ops, [{ key: 'e', action: null }, { key: 'SPACE', action: '+use' }]);
    const b = planRebind({ bindings: { x: 'weird' }, actions, action: '+use', slot: 0, key: 'x', label });
    assert.equal(b.displaced, 'weird');
    assert.deepEqual(b.ops, [{ key: 'x', action: '+use' }]);
  },
  'planRebind to the key the slot already has, or a key the action already has in another slot, is no operation': () => {
    const bindings = { UPARROW: '+forward', w: '+forward' };
    assert.deepEqual(planRebind({ bindings, actions, action: '+forward', slot: 0, key: 'UPARROW', label }), { ops: [], displaced: null });
    assert.deepEqual(planRebind({ bindings, actions, action: '+forward', slot: 0, key: 'w', label }), { ops: [], displaced: null });
  },
  'planClear unbinds the slot\'s key, and an empty slot is no operation': () => {
    assert.deepEqual(planClear({ bindings: { w: '+forward', UPARROW: '+forward' }, actions, action: '+forward', slot: 1, label }), { ops: [{ key: 'w', action: null }] });
    assert.deepEqual(planClear({ bindings: { w: '+forward' }, actions, action: '+forward', slot: 1, label }), { ops: [] });
  },
  'checkKeysProvider accepts a provider, with or without mouse and available': () => {
    checkKeysProvider(provider());
    checkKeysProvider({ ...provider(), available: () => false, mouse: { buttons: [{ key: 'MOUSE1', label: 'Left button' }] } });
  },
  'checkKeysProvider names the first missing or wrong field': () => {
    const bad = (change, field) => assert.throws(() => checkKeysProvider({ ...provider(), ...change }), (e) => e.message.includes(field), field);
    bad({ actions: undefined }, 'keys.actions');
    bad({ actions: [{ id: 'x', label: 'X' }] }, 'keys.actions');           // no group
    bad({ slots: 0 }, 'keys.slots');
    bad({ slots: 1.5 }, 'keys.slots');
    bad({ fromEvent: undefined }, 'keys.fromEvent');
    bad({ label: undefined }, 'keys.label');
    bad({ read: undefined }, 'keys.read');
    bad({ bind: undefined }, 'keys.bind');
    bad({ reset: undefined }, 'keys.reset');
    bad({ mouse: {} }, 'keys.mouse.buttons');
    assert.throws(() => checkKeysProvider(null), /keys/);
  },
  'checkKeysProvider takes a mouse button that says which button of the picture it paints, and refuses another word': () => {
    for (const paints of ['left', 'right', 'middle', 'wheel']) checkKeysProvider({ ...provider(), mouse: { buttons: [{ key: 'Mouse Left', label: 'Left', paints }] } });
    assert.throws(() => checkKeysProvider({ ...provider(), mouse: { buttons: [{ key: 'Mouse Left', label: 'Left', paints: 'top' }] } }), (e) => e.message.includes('keys.mouse.buttons') && e.message.includes('"top"'));
  },
  'checkKeysProvider takes a code(key) for the key pictures, and says what is wrong with one that is not a function': () => {
    checkKeysProvider({ ...provider(), code: () => 'KeyW' });
    assert.throws(() => checkKeysProvider({ ...provider(), code: 5 }), (e) => e.message.includes('keys.code'));
  },
};

let failed = 0;
for (const [name, run] of Object.entries(tests)) {
  try { run(); console.log(`ok    ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n${e.message}`); }
}
console.log(failed ? `${failed} failed` : `${Object.keys(tests).length} passed`);
process.exit(failed ? 1 : 0);
