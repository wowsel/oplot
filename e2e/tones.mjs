// Small sounds made on the spot for the browser check: WAV files of plain tones. They stand in for
// the art's MP3 files, which another part of the work makes; the game decodes both the same way.

/** A WAV file of a tone of `hz` for `sec` seconds, mono, 16 bits, at 22 050 a second. */
export function wav(sec, hz, level = 0.5) {
  const rate = 22050;
  const n = Math.floor(rate * sec);
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + n * 2, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i += 1) {
    const fade = Math.min(1, i / 200, (n - i) / 200);
    buf.writeInt16LE(Math.round(Math.sin((2 * Math.PI * hz * i) / rate) * level * fade * 32767), 44 + i * 2);
  }
  return buf;
}

/** A list of sounds in the form of the art's, naming the tones below. */
export const LIST = {
  version: 1,
  music: {
    title: { file: 'music/title.wav', loop: true, gain: 1, loopStart: 0.25, loopEnd: 1.75 },
    day: { file: 'music/day.wav', loop: true, gain: 1, loopStart: 0.1, loopEnd: 1.9 },
    night: { file: 'music/night.wav', loop: true, gain: 1 },
    'ambience.day': { file: 'music/ambience.wav', loop: true, gain: 1 },
  },
  sfx: {
    'ui.click': { files: ['sfx/click.wav'], gain: 1 },
    'blade.hit': { files: ['sfx/hit-1.wav', 'sfx/hit-2.wav'], gain: 1 },
    'night.horn': { files: ['sfx/horn.wav'], gain: 1 },
    'arrow.loose': { files: ['sfx/missing.wav'], gain: 1 },
  },
};

const FILES = {
  'music/title.wav': () => wav(2, 220), 'music/day.wav': () => wav(2, 262), 'music/night.wav': () => wav(2, 110),
  'music/ambience.wav': () => wav(2, 330, 0.1), 'sfx/click.wav': () => wav(0.05, 900), 'sfx/hit-1.wav': () => wav(0.2, 400),
  'sfx/hit-2.wav': () => wav(0.2, 420), 'sfx/horn.wav': () => wav(0.6, 150),
};

/** Serves the list and the tones in place of the game's own sounds. A file not in the list is not there. */
export async function serveTones(page) {
  await page.route('**/assets/audio/audio.json*', (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(LIST) }));
  await page.route('**/assets/audio/**/*.wav*', (route) => {
    const path = new URL(route.request().url()).pathname.split('/assets/audio/')[1];
    const make = FILES[path];
    return make ? route.fulfill({ contentType: 'audio/wav', body: make() }) : route.fulfill({ status: 404, body: 'gone' });
  });
}
