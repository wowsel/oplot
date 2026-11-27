import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? sources(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : [],
  );
}

/** Source text with comments removed, line breaks kept, so that line numbers still match. */
export function withoutComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, '')).replace(/\/\/.*$/gm, '');
}

const imports = (file: string): string[] =>
  [...withoutComments(readFileSync(file, 'utf8')).matchAll(/(?:from|import)\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);

/** Whether `spec`, imported from `file`, is a relative path that stays inside `root`. */
const staysIn = (root: string, file: string, spec: string): boolean =>
  spec.startsWith('.') && !relative(resolve(root), resolve(dirname(file), spec)).startsWith('..' + sep) &&
  relative(resolve(root), resolve(dirname(file), spec)) !== '..';

describe('dependency rule', () => {
  it('keeps the simulation free of everything but itself', () => {
    for (const file of sources('src/sim')) {
      for (const spec of imports(file)) expect(staysIn('src/sim', file, spec), `${file} imports ${spec}`).toBe(true);
    }
  });

  it('lets content depend only on content and on the simulation', () => {
    for (const file of sources('src/content')) {
      for (const spec of imports(file)) {
        const ok = staysIn('src/content', file, spec) || staysIn('src/sim', file, spec);
        expect(ok, `${file} imports ${spec}`).toBe(true);
      }
    }
  });

  it('keeps clocks, randomness and the browser out of the simulation', () => {
    const banned = /\b(Math\.random|Date\.now|new Date|performance\.now|window|document|localStorage|setTimeout|setInterval)\b/;
    for (const file of sources('src/sim')) {
      const hit = withoutComments(readFileSync(file, 'utf8')).split('\n').findIndex((line) => banned.test(line));
      expect(hit, `${file}:${hit + 1}`).toBe(-1);
    }
  });

  it('keeps the scene and the panels apart: they meet only in the app', () => {
    for (const file of sources('src/view')) {
      for (const spec of imports(file)) {
        for (const other of ['src/ui', 'src/app', 'src/input']) expect(staysIn(other, file, spec), `${file} imports ${spec}`).toBe(false);
      }
    }
    for (const file of sources('src/ui')) {
      for (const spec of imports(file)) {
        for (const other of ['src/view', 'src/app', 'src/input']) expect(staysIn(other, file, spec), `${file} imports ${spec}`).toBe(false);
      }
    }
  });

  it('keeps the sound to itself: it knows only the simulation, and only the app knows it', () => {
    for (const file of sources('src/audio')) {
      for (const spec of imports(file)) {
        const ok = staysIn('src/audio', file, spec) || staysIn('src/sim', file, spec);
        expect(ok, `${file} imports ${spec}`).toBe(true);
      }
    }
    for (const dir of ['src/view', 'src/ui', 'src/input', 'src/sim', 'src/content']) {
      for (const file of sources(dir)) {
        for (const spec of imports(file)) expect(staysIn('src/audio', file, spec), `${file} imports ${spec}`).toBe(false);
      }
    }
  });

  it('keeps the reading of input free of the panels, the scene and the app', () => {
    for (const file of sources('src/input')) {
      for (const spec of imports(file)) {
        for (const other of ['src/ui', 'src/app', 'src/view']) expect(staysIn(other, file, spec), `${file} imports ${spec}`).toBe(false);
      }
    }
  });

  it('finds the sources of every layer, the ones with markup included', () => {
    for (const dir of ['src/sim', 'src/content', 'src/view', 'src/ui', 'src/input', 'src/app', 'src/audio']) {
      expect(sources(dir).length, dir).toBeGreaterThan(0);
    }
    expect(sources('src/ui').some((f) => f.endsWith('.tsx'))).toBe(true);
  });

  it('reads past comments, including ones that span lines, without losing line numbers', () => {
    const text = 'a();\n/**\n * the window of time\n */\nb(); // document\nc();';
    expect(withoutComments(text).split('\n')).toEqual(['a();', '', '', '', 'b(); ', 'c();']);
  });
});
