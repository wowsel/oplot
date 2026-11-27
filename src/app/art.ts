/**
 * The art, as the app hands it out: the list is fetched once; the scene loads the pictures by it,
 * and the panels are told where the picture of a building or of a unit lies, to show it in a card
 * or on a badge.
 */
import type { BuildingKind, Content, Level } from '../sim';
import type { UiArt, UiPicture } from '../ui/model';
import { NO_ART, artUrl, readArt, type Art } from '../view/art';
import { baseKind, baseVariant, borrowedSpriteKeys, buildingSpriteKeys, pickSprite, unitSpriteKeys, variantBadge } from '../view/sprites';

/** The folder of the art, next to the page. */
export const ART_BASE = './assets/';

/** How long the list of the art is waited for. After that the game starts with stand-ins rather than not at all. */
export const ART_TIMEOUT_MS = 7000;

/** A short word made of a text: the same for the same text, another for another. */
function digest(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

/**
 * Reads the list of the art. A game without the list, with a broken one, or with one that does not
 * come in time is drawn with stand-ins. The version of the list is its own number and a digest of
 * its text: any change of the list gives every picture a new address.
 */
export async function fetchArt(
  base: string = ART_BASE, opts: { fetch?: typeof fetch; timeoutMs?: number } = {},
): Promise<Art> {
  const ask = opts.fetch ?? fetch;
  const abort = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_ok, fail) => {
    timer = setTimeout(() => {
      abort.abort();
      fail(new Error('не дождались'));
    }, opts.timeoutMs ?? ART_TIMEOUT_MS);
  });
  try {
    const text = await Promise.race([
      ask(`${base}manifest.json`, { cache: 'no-cache', signal: abort.signal }).then((res) => {
        if (!res.ok) throw new Error(String(res.status));
        return res.text();
      }),
      late,
    ]);
    const raw: unknown = JSON.parse(text);
    const own = typeof raw === 'object' && raw !== null && 'version' in raw ? String((raw as { version: unknown }).version) : '0';
    return readArt(raw, `${own.replace(/[^\w.-]/g, '')}-${digest(text)}`);
  } catch (e) {
    console.warn(`Оплот: список картинок не прочитан (${e instanceof Error ? e.message : String(e)}) — рисуются заглушки.`);
    return NO_ART;
  } finally {
    clearTimeout(timer);
  }
}

/** Where the panels find their pictures. `failed` names the pictures that would not load: the panels do not show those. */
export function picturesOf(
  art: Art, folder: string, failed: () => readonly string[], ground: (landId: string) => string | null, first = 'greenford',
  content: Content | null = null,
): UiArt {
  // Whole addresses: a style sheet would otherwise read a relative one from its own folder.
  const base = new URL(folder, document.baseURI).href;
  const picture = (keys: readonly string[]): UiPicture | null => {
    const bad = failed();
    const key = pickSprite(keys, (k) => art.sprites.has(k) && !bad.includes(k));
    if (key === null) return null;
    const e = art.sprites.get(key)!;
    if (e.strip) return null;
    return { url: artUrl(base, e.file, art.version), w: e.w / art.density, h: e.h / art.density };
  };
  return {
    building: (kind: BuildingKind, variantId: string | null, level: Level) => {
      const face = { spotId: '', kind, variantId, level, fallen: false, w: 1, h: kind === 'wall' ? 3 : 1 };
      const own = picture(buildingSpriteKeys(face));
      if (own || variantId === null || !content) return own;
      // A variant without a picture of its own: the picture of the first variant of its building, with a badge.
      const lent = picture(borrowedSpriteKeys(face, baseVariant(content, kind, variantId)));
      return lent ? { ...lent, badge: variantBadge(variantId) } : null;
    },
    unit: (kind: string) => {
      const own = picture(unitSpriteKeys(kind));
      if (own || !content) return own;
      // A unit without a picture of its own: the picture of the kind it is made from, with a badge.
      const base = baseKind(content, kind);
      const lent = base === kind ? null : picture(unitSpriteKeys(base));
      return lent ? { ...lent, badge: variantBadge(kind) } : null;
    },
    icon: (key: string) => picture([key]),
    get ground() {
      const file = ground(first);
      return file === null ? null : artUrl(base, file, art.version);
    },
    landGround(landId: string) {
      const file = ground(landId);
      return file === null ? null : artUrl(base, file, art.version);
    },
  };
}
