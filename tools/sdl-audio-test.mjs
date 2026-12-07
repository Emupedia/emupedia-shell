// Checks web/sdl/audio.js (the wider sound buffers of an SDL game, and the master volume on its output) with a fake Web Audio, no browser.   node tools/sdl-audio-test.mjs
import assert from 'node:assert/strict';
import * as kit from '../web/sdl/audio.js';

// What the browser gives: the handler is a property the prototype owns, and the browser calls it with an event that holds the buffer to fill.
class FakeNode {
  constructor(size, inputs, outputs, sampleRate) {
    Object.assign(this, { size, inputs, sampleRate, handler: null, to: null, channels: Array.from({ length: outputs }, () => new Float32Array(size)) });
  }

  get onaudioprocess() { return this.handler; }

  set onaudioprocess(fn) { this.handler = fn; }

  connect(destination) { this.to = destination; return destination; }

  // the browser asking for the next buffer
  fire(playbackTime = 10) {
    const outputBuffer = { length: this.size, numberOfChannels: this.channels.length, sampleRate: this.sampleRate, getChannelData: (channel) => this.channels[channel] };
    this.handler?.call(this, { outputBuffer, inputBuffer: null, playbackTime });
  }
}

class FakeContext {
  sampleRate = 48000;
  state = 'suspended';
  asked = [];
  nodes = [];
  resumed = 0;
  destination = { name: 'destination' };

  createScriptProcessor(size, inputs, outputs) {
    this.asked.push([size, inputs, outputs]);
    const node = new FakeNode(size, inputs, outputs, this.sampleRate);
    this.nodes.push(node);
    return node;
  }

  createGain() {
    const gain = { gain: { value: 1 }, to: null, connect(destination) { this.to = destination; return destination; } };
    (this.gains ||= []).push(gain);
    return gain;
  }

  resume() { this.resumed++; this.state = 'running'; return Promise.resolve(); }
}

const widened = (size) => {
  const Context = class extends FakeContext {};
  kit.widenOutputBuffers(Context, size);
  return new Context();
};

// a context class with the kit installed
function installed() {
  const Context = class extends FakeContext {};
  const sdl = kit.createSdlAudio(Context);
  sdl.install();
  return { Context, sdl, out: sdl.out };
}

const tests = {
  // ---- wider buffers (from the Half-Life page's tests of audio.js) ----
  'a game that asks for 1024 frames gets a node of 2048, and the node the browser made': () => {
    const context = widened(2048);
    const node = context.createScriptProcessor(1024, 0, 2);
    assert.deepEqual(context.asked, [[2048, 0, 2]]);
    assert.equal(node, context.nodes[0]);
  },
  'the game\'s handler is called once for each 1024 frames, each time with its own half of the buffer': () => {
    const context = widened(2048);
    const node = context.createScriptProcessor(1024, 0, 2);
    const seen = [];
    node.onaudioprocess = function (event) {
      const left = event.outputBuffer.getChannelData(0), right = event.outputBuffer.getChannelData(1);
      seen.push({ self: this, length: event.outputBuffer.length, channels: event.outputBuffer.numberOfChannels, left: left.length, right: right.length });
      left.fill(seen.length);           // 1 for the first piece, 2 for the second
      right.fill(-seen.length);
    };
    node.fire();
    assert.equal(seen.length, 2);
    assert.ok(seen.every((call) => call.self === node && call.length === 1024 && call.channels === 2 && call.left === 1024 && call.right === 1024));
    assert.deepEqual([node.channels[0][0], node.channels[0][1023], node.channels[0][1024], node.channels[0][2047]], [1, 1, 2, 2]);
    assert.deepEqual([node.channels[1][0], node.channels[1][1023], node.channels[1][1024], node.channels[1][2047]], [-1, -1, -2, -2]);
  },
  'the second piece is played one piece later': () => {
    const context = widened(2048);
    const node = context.createScriptProcessor(1024, 0, 2);
    const times = [];
    node.onaudioprocess = (event) => times.push(event.playbackTime);
    node.fire(10);
    assert.deepEqual(times, [10, 10 + 1024 / 48000]);
  },
  'a handler that is replaced or removed is no longer called': () => {
    const context = widened(2048);
    const node = context.createScriptProcessor(1024, 0, 2);
    let first = 0, second = 0;
    node.onaudioprocess = () => first++;
    node.onaudioprocess = () => second++;
    node.fire();
    assert.deepEqual([first, second], [0, 2]);
    node.onaudioprocess = null;
    node.fire();
    assert.deepEqual([first, second], [0, 2]);
    assert.equal(node.onaudioprocess, null);
  },
  'a node that takes sound in, as the microphone does, is left alone': () => {
    const context = widened(2048);
    const node = context.createScriptProcessor(512, 1, 1);
    assert.deepEqual(context.asked, [[512, 1, 1]]);
    let calls = 0;
    node.onaudioprocess = () => calls++;
    node.fire();
    assert.equal(calls, 1);
  },
  'a buffer that is already as long as the wide one is left alone': () => {
    const context = widened(2048);
    context.createScriptProcessor(2048, 0, 2);
    context.createScriptProcessor(4096, 0, 2);
    assert.deepEqual(context.asked, [[2048, 0, 2], [4096, 0, 2]]);
  },
  'a size that does not divide the wide one is left alone': () => {
    const context = widened(2048);
    context.createScriptProcessor(768, 0, 2);
    assert.deepEqual(context.asked, [[768, 0, 2]]);
  },
  'asking for the change twice does not widen it twice': () => {
    const Context = class extends FakeContext {};
    kit.widenOutputBuffers(Context, 2048);
    kit.widenOutputBuffers(Context, 2048);
    const context = new Context();
    context.createScriptProcessor(1024, 0, 2);
    assert.deepEqual(context.asked, [[2048, 0, 2]]);
  },
  'a browser without Web Audio is no reason to fail': () => {
    assert.doesNotThrow(() => kit.widenOutputBuffers(undefined));
    assert.doesNotThrow(() => kit.createSdlAudio(undefined).install());
  },

  // ---- the master volume on the output ----
  'the game\'s sound goes through a gain node to the destination, and the buffers are wide': () => {
    const { Context } = installed();
    const context = new Context();
    const node = context.createScriptProcessor(1024, 0, 2);
    node.connect(context.destination);
    assert.equal(context.asked[0][0], 2048);
    assert.equal(context.gains.length, 1);
    assert.equal(node.to, context.gains[0]);
    assert.equal(context.gains[0].to, context.destination);
  },
  'the volume and the mute set the gain': () => {
    const { Context, out } = installed();
    const context = new Context();
    context.createScriptProcessor(1024, 0, 2).connect(context.destination);
    const gain = context.gains[0];
    out.setVolume(0.5);
    assert.equal(gain.gain.value, 0.5);
    out.setMuted(true);
    assert.equal(gain.gain.value, 0);
    out.setVolume(0.25);
    assert.equal(gain.gain.value, 0);                 // (still muted)
    out.setMuted(false);
    assert.equal(gain.gain.value, 0.25);
  },
  'a volume set before the sound exists is the gain when it does': () => {
    const { Context, out } = installed();
    out.setVolume(0.3);
    out.setMuted(false);
    const context = new Context();
    context.createScriptProcessor(1024, 0, 2).connect(context.destination);
    assert.equal(context.gains[0].gain.value, 0.3);
    const second = installed();
    second.out.setMuted(true);
    const other = new second.Context();
    other.createScriptProcessor(1024, 0, 2).connect(other.destination);
    assert.equal(other.gains[0].gain.value, 0);
  },
  'the output names the context that made the first processor, and unlocks it once': () => {
    const { Context, out } = installed();
    assert.equal(out.ctx, null);
    assert.doesNotThrow(() => out.unlock());
    const context = new Context();
    context.createScriptProcessor(1024, 0, 2);
    assert.equal(out.ctx, context);
    out.unlock();
    out.unlock();
    assert.equal(context.resumed, 1);                 // (it was suspended once; then it runs)
  },
  'a node that takes sound in is not put through the gain': () => {
    const { Context } = installed();
    const context = new Context();
    const mic = context.createScriptProcessor(512, 1, 1);
    mic.connect(context.destination);
    assert.equal(mic.to, context.destination);
    assert.equal(context.gains, undefined);
  },
  'a connection to anything but the destination is left as it is': () => {
    const { Context } = installed();
    const context = new Context();
    const node = context.createScriptProcessor(1024, 0, 2);
    const other = {};
    node.connect(other);
    assert.equal(node.to, other);
  },
  'installing twice puts the sound through one gain': () => {
    const Context = class extends FakeContext {};
    const sdl = kit.createSdlAudio(Context);
    sdl.install();
    sdl.install();
    const context = new Context();
    context.createScriptProcessor(1024, 0, 2).connect(context.destination);
    assert.equal(context.gains.length, 1);
    assert.equal(context.asked[0][0], 2048);
  },
};

let failed = 0;
for (const [name, run] of Object.entries(tests)) {
  try { await run(); console.log(`ok    ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n${e.message}`); }
}
console.log(failed ? `${failed} failed` : `${Object.keys(tests).length} passed`);
process.exit(failed ? 1 : 0);
