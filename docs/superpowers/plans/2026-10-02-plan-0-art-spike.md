# План 0: проба арта и размера — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** За не более чем 10 долларов выяснить, какой моделью OpenRouter и каким способом получить красивые спрайты и движение юнитов, сколько клеток показывать на телефоне и сколько будет стоить полный комплект арта.

**Architecture:** Отдельный одноразовый пакет `spike/art/` на Node и TypeScript, не связанный с будущим кодом игры. Все платные вызовы идут через один клиент с кешем и журналом расходов: клиент отказывает в вызове, если предел будет превышен, и не платит дважды за один и тот же результат. Результаты показываются автору одной самодостаточной HTML-страницей — макетом экрана боя, — и автор выбирает глазами.

**Tech Stack:** Node 24, TypeScript 7.0.2 (запуск через tsx 4.23.15), Vitest 5.0.3, sharp 0.35.5 для обработки картинок, ffmpeg-static 5.3.0 для нарезки видео на кадры. В системе нет ни ffmpeg, ни ImageMagick — обработка берётся из npm. Браузера в системе тоже нет (нет системных библиотек и нет прав их поставить), зато есть Docker: снимки страницы-макета делает Chromium из образа `mcr.microsoft.com/playwright:v1.63.0-noble` (уже скачан), без сети.

**Spec:** `docs/superpowers/specs/2026-10-02-game-concept-and-vertical-slice-design.md`, разделы 8 и 10 (этап 0).

## Global Constraints

- Пакеты ставятся только без установочных скриптов: в `spike/art/.npmrc` стоит `ignore-scripts=true`. Единственное исключение — явный запуск `node node_modules/ffmpeg-static/install.js` в задаче 1.
- Жёсткий предел расходов в коде — **9,00 USD** (разрешено 10; запас на расхождение оценки и счёта). Ни один платный вызов не идёт в обход журнала расходов.
- **Никогда не запускать два платных скрипта одновременно** (`bakeoff`, `assets`, `anim`): журнал — один файл, который читается и переписывается целиком.
- Повторная генерация того же самого делается только флагом `--take имя=N`; число повторов одного ассета — не больше двух без разрешения автора.
- Ключ читается из переменной `OPENROUTER_API_KEY` или из файла `/home/ubuntu/git/openrouter`. Ключ не печатается, не попадает в журналы, кеш, отчёт, страницу-макет и git. Файл ключа не открывать инструментами чтения и не выводить командой.
- В запросах к генераторам не называются чужие игры и студии; чужие скриншоты не используются как образцы.
- Вид «три четверти спереди»: камера смотрит на север и вниз. Свет сверху слева. Тень под объектом в спрайт не запекается.
- Клетка 64×48 логических пикселей. Спрайты готовятся с запасом: солдат 384 пикселя в высоту, башня 512 в ширину.
- Критерий выбора — красота, а не цена генерации (в пределах бюджета).
- Наружу ничего не выкладывается, кроме приватной страницы-артефакта для автора. Публичная ссылка на картинку, хостинг, туннель — только по решению автора.
- Код пробы одноразовый: в игру он не переносится. В git попадают код, журнал расходов, отчёт и отобранные результаты (`out/`); кеш сырых ответов, видео и собранная страница — нет.
- Работа ведётся в ветке `spike/art`. Все команды ниже выполняются из `spike/art/`, если не сказано иное.

## Факты об API (проверено 2026-10-02 по документации и открытым спискам)

- Картинки: `POST https://openrouter.ai/api/v1/images`, тело `{ model, prompt, aspect_ratio?, quality?, resolution?, input_references? }`. Ответ: `data[0].b64_json`, `data[0].media_type`, `usage.cost` в долларах. Неудачная генерация возвращает ошибочный статус и не оплачивается.
- Образцы: `input_references: [{ type: "image_url", image_url: { url } }]`, где `url` — HTTPS или base64 data URL.
- Список и цены моделей картинок: `GET /api/v1/images/models` и `GET /api/v1/images/models/<id>/endpoints` (без ключа).
- Видео: `POST https://openrouter.ai/api/v1/videos`, тело `{ model, prompt, duration, resolution, aspect_ratio, generate_audio, frame_images: [{ type: "image_url", image_url: { url }, frame_type: "first_frame" | "last_frame" }] }`. Ответ сразу: `{ id, polling_url, status }`. Опрос `polling_url` до `completed`; затем `unsigned_urls[0]` или `GET /api/v1/videos/<id>/content?index=0`; цена — в `usage.cost` ответа опроса.
- Список и цены видео-моделей: `GET /api/v1/videos/models` (без ключа), поля `supported_durations`, `supported_resolutions`, `supported_aspect_ratios`, `supported_frame_images`, `pricing_skus`.
- Счётчик ключа: `GET /api/v1/key` → `data.usage`, `data.limit`, `data.limit_remaining`. Поле `data.label` содержит часть ключа — его не читать и не печатать.
- **Не проверено:** принимает ли `frame_images` base64 data URL. Документация требует «directly downloadable image URL». Задача 8 проверяет это одним самым дешёвым вызовом.

Цены на 2026-10-02 (перепроверяются в задаче 5):

| Модель | Цена | Параметры в пробе |
|---|---|---|
| `openai/gpt-image-2` | по токенам; пример из документации — 0,13 USD за картинку 16:9 высокого качества | `quality: high` |
| `bytedance-seed/seedream-5-0-pro` | 0,045 USD за картинку | `resolution: 1K` |
| `black-forest-labs/flux-3-image` | 0,048 USD за картинку 1K | `resolution: 1K` |
| `google/veo-3.1-lite` | 0,03 USD за секунду, 720p без звука; длительности 4, 6, 8 с; первый и последний кадр | 4 с |
| `alibaba/wan-3.0` | 0,10 USD за секунду, 720p; от 2 с; только первый кадр | 3 с |
| `kwaivgi/kling-v3.0-std` | 0,084 USD за секунду; от 3 с; первый и последний кадр | 3 с |

## Review Focus

1. **Процесс умер, пока видео готовилось.** Ожидание: следующий запуск продолжает ждать то же задание и не отправляет второе, платное. Тест — в задаче 2.
2. **Ответ без `usage.cost` или с нулём; сбой между резервированием и расчётом.** Ожидание: расход считается по оценке, а не нулём, запись не пропадает. Тесты — в задачах 1 и 2.
3. **Модель нарисовала не ровный пурпурный фон, а градиент, пол или сцену.** Ожидание: обработка отказывается вырезать фон и сообщает об этом, а не выдаёт спрайт с обрывками; остальные ассеты того же запуска всё равно делаются. Тест — в задаче 3; изоляция сбоев — в скриптах задач 6 и 8.
4. **Запрос отклонён до генерации (400, 402) или генерация не удалась (5xx у картинок).** Ожидание: резерв в журнале снимается, ошибка показывается с текстом ответа, ключ в сообщении не появляется. Тест — в задаче 2.
5. **Нет части ассетов или листов кадров.** Ожидание: страница-макет открывается, рисует то, что есть, и пишет словами, что именно сейчас на экране, чтобы автор не оценил один способ, глядя на другой. Тест — в задаче 7.

## Раскладка бюджета

| Шаг | Вызовы | Оценка сверху, USD |
|---|---|---|
| Сравнение стилей: башня и солдат на трёх моделях | 6 картинок | 0,78 |
| Комплект на выбранной модели: башня 2 и 3 уровня, солдат спереди и сзади, панель, трава, дорога | 7 картинок | 1,75 |
| Лист кадров от генератора картинок | 1 картинка | 0,25 |
| Ходьба в профиль на трёх видео-моделях | 3 ролика | 0,80 |
| Удар, ходьба к зрителю и от зрителя на лучшей видео-модели | 3 ролика | 1,05 |
| Запас на повторы | — | 2,00 |
| **Итого** | | **6,63** |

Оценки намеренно завышены; журнал расходов заменяет их фактическими ценами из ответов.

## Контрольные точки автора

Работа останавливается и ждёт ответа автора четыре раза:

| № | Когда | Что решает автор |
|---|---|---|
| А | задача 5, до первой траты | согласен ли с раскладкой бюджета |
| Б | задача 6, после сравнения стилей | какая модель картинок |
| В | задача 8, после ходьбы тремя способами | способ движения, видео-модель, число клеток по высоте, общий вид |
| Г | задача 8, после удара и двух других направлений | два направления или четыре |

Задачи 1–4 и 7 денег не тратят и ответа автора не требуют.

## Структура файлов

```
spike/art/
  package.json, tsconfig.json, .gitignore
  ledger.json              журнал расходов (в git)
  src/
    paths.ts               пути от корня пакета, а не от текущей папки
    ledger.ts              журнал расходов: резерв, расчёт, снятие, предел
    openrouter.ts          клиент: картинка, видео, счётчик ключа; кеш и журнал
    image.ts               вырезание пурпурного фона, обрезка, размер, ровный холст
    video.ts               кадры из видео, выравнивание по ступням, поиск петли, лист кадров
    prompts.ts             описания вида, ракурса и предметов
    models.ts              модели, их параметры и оценки; выбранная автором модель
    cli/
      args.ts              разбор --take
      prices.ts            цены и счётчик ключа → out/prices.json
      bakeoff.ts           сравнение стилей
      assets.ts            комплект статичных ассетов
      anim.ts              движение: probe | walk | sheet | more
      build-viewer.ts      сборка страницы-макета в один файл
      spend.ts             итог расходов
  viewer/index.html        страница-макет (шаблон)
  shots.sh                 снимки собранной страницы в Chromium из Docker
  viewer/dist/index.html   собранная страница (не в git)
  cache/                   сырые ответы, видео, кадры (не в git)
  out/                     результаты (в git)
  test/*.test.ts
```

---

### Task 1: Каркас и журнал расходов

**Files:**
- Create: `spike/art/package.json`, `spike/art/.npmrc`, `spike/art/tsconfig.json`, `spike/art/.gitignore`
- Create: `spike/art/src/paths.ts`, `spike/art/src/ledger.ts`
- Test: `spike/art/test/ledger.test.ts`

**Interfaces:**
- Produces:
  - `ROOT: string`, `at(...parts: string[]): string` — путь внутри `spike/art/` независимо от текущей папки
  - `interface Entry { id: string; kind: 'image' | 'video'; model: string; estimateUsd: number; costUsd: number | null; at: string }`
  - `interface Ledger { capUsd: number; entries: Entry[] }`
  - `class BudgetExceeded extends Error`
  - `emptyLedger(capUsd: number): Ledger`
  - `spent(l: Ledger): number`
  - `reserve(l: Ledger, e: { id: string; kind: 'image' | 'video'; model: string; estimateUsd: number }, now?: Date): Ledger`
  - `settle(l: Ledger, id: string, costUsd: number | undefined): Ledger`
  - `release(l: Ledger, id: string): Ledger`
  - `loadLedger(path: string, capUsd: number): Ledger`, `saveLedger(path: string, l: Ledger): void`

- [ ] **Step 1: Создать ветку и каркас пакета**

```bash
git checkout -b spike/art
mkdir -p spike/art/src/cli spike/art/test spike/art/viewer
```

`spike/art/package.json`:

```json
{
  "name": "art-spike",
  "private": true,
  "type": "module",
  "scripts": {
    "test": "vitest run",
    "typecheck": "tsc --noEmit",
    "prices": "tsx src/cli/prices.ts",
    "bakeoff": "tsx src/cli/bakeoff.ts",
    "assets": "tsx src/cli/assets.ts",
    "anim": "tsx src/cli/anim.ts",
    "viewer": "tsx src/cli/build-viewer.ts",
    "spend": "tsx src/cli/spend.ts"
  },
  "dependencies": {
    "ffmpeg-static": "5.3.0",
    "sharp": "0.35.5"
  },
  "devDependencies": {
    "@types/node": "^24.0.0",
    "tsx": "4.23.15",
    "typescript": "7.0.2",
    "vite": "8.3.2",
    "vitest": "5.0.3"
  }
}
```

`spike/art/tsconfig.json`:

```json
{
  "compilerOptions": {
    "target": "ES2023",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "strict": true,
    "noEmit": true,
    "skipLibCheck": true,
    "types": ["node"]
  },
  "include": ["src", "test"]
}
```

`spike/art/.gitignore`:

```
node_modules/
cache/
viewer/dist/
*.mp4
```

`spike/art/src/paths.ts`:

```ts
import { join } from 'node:path';

/** The package folder (spike/art), so scripts behave the same from any working directory. */
export const ROOT = join(import.meta.dirname, '..');

export const at = (...parts: string[]): string => join(ROOT, ...parts);
```

`spike/art/.npmrc` — пакеты ставятся без их установочных скриптов; файл создаётся **до** первой установки:

```ini
ignore-scripts=true
```

```bash
cd spike/art && npm install
node node_modules/ffmpeg-static/install.js
```

Expected: установка без ошибок. Установочные скрипты объявляют три пакета: `esbuild` (скрипт только проверяет двоичный файл, который приходит отдельным пакетом, — не нужен), `fsevents` (macOS, не нужен) и `ffmpeg-static` — его скрипт скачивает двоичный файл ffmpeg с GitHub, и без него ffmpeg не появится. Поэтому этот один скрипт запускается явно, второй командой; перед запуском прочитать `node_modules/ffmpeg-static/install.js` (около 200 строк: скачивание по адресу из `package.json`, распаковка, `chmod`). Никакие другие скрипты пакетов не запускаются.

- [ ] **Step 2: Убедиться, что sharp и ffmpeg работают**

```bash
node --input-type=module -e "import sharp from 'sharp'; console.log('sharp', sharp.versions.sharp)"
node --input-type=module -e "import f from 'ffmpeg-static'; import { execFileSync } from 'node:child_process'; console.log(execFileSync(f, ['-version']).toString().split('\n')[0])"
```

Expected: `sharp 0.35.5` и строка `ffmpeg version …`. Если вторая команда падает с «ENOENT» — установочный скрипт `ffmpeg-static` не выполнился: запустить `npm rebuild ffmpeg-static` и повторить. Если не помогло — остановиться и сообщить автору: без ffmpeg способ «картинка → видео → кадры» проверить нельзя.

- [ ] **Step 3: Написать падающий тест журнала**

`spike/art/test/ledger.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { BudgetExceeded, emptyLedger, release, reserve, settle, spent } from '../src/ledger.js';

const img = (id: string, estimateUsd: number) => ({ id, kind: 'image' as const, model: 'm', estimateUsd });

describe('ledger', () => {
  it('counts a reserved but unsettled entry at its estimate', () => {
    const l = reserve(emptyLedger(9), img('a', 0.2));
    expect(spent(l)).toBeCloseTo(0.2);
  });

  it('replaces the estimate with the actual cost on settle', () => {
    const l = settle(reserve(emptyLedger(9), img('a', 0.2)), 'a', 0.13);
    expect(spent(l)).toBeCloseTo(0.13);
  });

  it('keeps the estimate when the response reports no cost or zero', () => {
    const base = reserve(emptyLedger(9), img('a', 0.2));
    expect(spent(settle(base, 'a', undefined))).toBeCloseTo(0.2);
    expect(spent(settle(base, 'a', 0))).toBeCloseTo(0.2);
  });

  it('refuses a reservation that would exceed the cap', () => {
    const l = reserve(emptyLedger(1), img('a', 0.9));
    expect(() => reserve(l, img('b', 0.2))).toThrow(BudgetExceeded);
  });

  it('allows a reservation that lands exactly on the cap', () => {
    const l = reserve(emptyLedger(1), img('a', 0.6));
    expect(spent(reserve(l, img('b', 0.4)))).toBeCloseTo(1);
  });

  it('rejects a non-positive estimate', () => {
    expect(() => reserve(emptyLedger(9), img('a', 0))).toThrow();
  });

  it('release removes a reservation that never generated anything', () => {
    const l = release(reserve(emptyLedger(9), img('a', 0.2)), 'a');
    expect(spent(l)).toBe(0);
    expect(l.entries).toHaveLength(0);
  });
});
```

- [ ] **Step 4: Запустить тест и убедиться, что он падает**

Run: `npx vitest run test/ledger.test.ts`
Expected: FAIL, модуль `../src/ledger.js` не найден.

- [ ] **Step 5: Реализовать журнал**

`spike/art/src/ledger.ts`:

```ts
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

export interface Entry {
  id: string;
  kind: 'image' | 'video';
  model: string;
  estimateUsd: number;
  costUsd: number | null;
  at: string;
}

export interface Ledger {
  capUsd: number;
  entries: Entry[];
}

export class BudgetExceeded extends Error {}

export const emptyLedger = (capUsd: number): Ledger => ({ capUsd, entries: [] });

export const spent = (l: Ledger): number =>
  l.entries.reduce((sum, e) => sum + (e.costUsd ?? e.estimateUsd), 0);

export function reserve(
  l: Ledger,
  e: Pick<Entry, 'id' | 'kind' | 'model' | 'estimateUsd'>,
  now: Date = new Date(),
): Ledger {
  if (!(e.estimateUsd > 0)) throw new Error(`estimate must be positive: ${e.id}`);
  const total = spent(l) + e.estimateUsd;
  if (total > l.capUsd + 1e-9) {
    throw new BudgetExceeded(
      `${e.id}: ${total.toFixed(2)} USD would exceed the cap of ${l.capUsd.toFixed(2)} USD`,
    );
  }
  return { ...l, entries: [...l.entries, { ...e, costUsd: null, at: now.toISOString() }] };
}

export function settle(l: Ledger, id: string, costUsd: number | undefined): Ledger {
  return {
    ...l,
    entries: l.entries.map((e) =>
      e.id === id
        ? { ...e, costUsd: typeof costUsd === 'number' && costUsd > 0 ? costUsd : e.estimateUsd }
        : e,
    ),
  };
}

export function release(l: Ledger, id: string): Ledger {
  return { ...l, entries: l.entries.filter((e) => e.id !== id) };
}

export function loadLedger(path: string, capUsd: number): Ledger {
  if (!existsSync(path)) return emptyLedger(capUsd);
  const stored = JSON.parse(readFileSync(path, 'utf8')) as Ledger;
  return { capUsd, entries: stored.entries };
}

export function saveLedger(path: string, l: Ledger): void {
  writeFileSync(path, JSON.stringify(l, null, 2) + '\n');
}
```

- [ ] **Step 6: Запустить тест и убедиться, что он проходит**

Run: `npx vitest run test/ledger.test.ts`
Expected: PASS, 7 тестов.

- [ ] **Step 7: Commit**

```bash
git add spike/art/package.json spike/art/package-lock.json spike/art/tsconfig.json spike/art/.gitignore spike/art/src spike/art/test
git commit -m "Add art spike scaffold and spend ledger"
```

---

### Task 2: Клиент OpenRouter с кешем и журналом

**Files:**
- Create: `spike/art/src/openrouter.ts`
- Test: `spike/art/test/openrouter.test.ts`

**Interfaces:**
- Consumes: `loadLedger`, `saveLedger`, `reserve`, `settle`, `release` из `src/ledger.ts`; `at` из `src/paths.ts`.
- Produces:
  - `interface Deps { fetch: typeof fetch; key: string; cacheDir: string; ledgerPath: string; capUsd: number; sleep(ms: number): Promise<void> }`
  - `readKey(): string`, `defaultDeps(): Deps` (кеш и журнал — по абсолютным путям внутри `spike/art/`, предел 9)
  - `interface ImageReq { model: string; prompt: string; aspect_ratio?: string; quality?: string; resolution?: string; refs?: string[]; take?: number }`
  - `interface VideoReq { model: string; prompt: string; duration: number; resolution: string; aspect_ratio: string; firstFrame: string; lastFrame?: string; take?: number }`
  - `interface Paid { path: string; costUsd: number; cached: boolean }`
  - `generateImage(d: Deps, name: string, req: ImageReq, estimateUsd: number): Promise<Paid>` — результат всегда PNG
  - `generateVideo(d: Deps, name: string, req: VideoReq, estimateUsd: number, maxPolls?: number): Promise<Paid>`
  - `keyUsage(d: Deps): Promise<{ usage: number | null; limit: number | null; limitRemaining: number | null }>`

Правила клиента, которые закрепляют тесты:

- Кеш — по имени и по содержимому запроса, включая `take` и хеши файлов-образцов. Тот же запрос второй раз не оплачивается. `take` в API не отправляется: это единственный способ сгенерировать то же самое заново.
- Перед вызовом расход резервируется по оценке; если предел будет превышен, вызов не делается.
- Картинка: любой ошибочный статус снимает резерв (за неудачу не берут); оборванное соединение резерв оставляет.
- Видео: сразу после принятия задания его номер пишется в файл рядом с будущим роликом. Следующий запуск с тем же запросом читает этот файл и продолжает ждать, а не отправляет новое задание. Неудачный опрос тратит попытку, но ничего не значит. Ожидание — до 120 опросов по 15 секунд. Цена записывается до скачивания.
- Адрес опроса должен вести на `openrouter.ai`: ключ никуда больше не отправляется.

- [ ] **Step 1: Написать падающие тесты**

`spike/art/test/openrouter.test.ts`:

```ts
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { beforeEach, describe, expect, it } from 'vitest';
import { spent } from '../src/ledger.js';
import { type Deps, generateImage, generateVideo, keyUsage } from '../src/openrouter.js';

const PNG_1PX =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

let dir: string;
let calls: { url: string; init?: RequestInit }[];

function deps(handler: (url: string, init?: RequestInit) => Response): Deps {
  return {
    key: 'sk-test-secret',
    cacheDir: join(dir, 'cache'),
    ledgerPath: join(dir, 'ledger.json'),
    capUsd: 9,
    sleep: async () => {},
    fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, init });
      return handler(url, init);
    }) as typeof fetch,
  };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const image = (cost?: number) => json({ data: [{ b64_json: PNG_1PX, media_type: 'image/png' }], ...(cost === undefined ? {} : { usage: { cost } }) });
const ledger = () => JSON.parse(readFileSync(join(dir, 'ledger.json'), 'utf8'));
const posts = () => calls.filter((c) => c.init?.method === 'POST');

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'spike-'));
  calls = [];
});

describe('generateImage', () => {
  it('saves a PNG, records the actual cost and sends the key only in the header', async () => {
    const r = await generateImage(deps(() => image(0.05)), 'tower', { model: 'm', prompt: 'p' }, 0.2);
    expect(r).toMatchObject({ cached: false, costUsd: 0.05 });
    expect((await sharp(r.path).metadata()).format).toBe('png');
    expect(spent(ledger())).toBeCloseTo(0.05);
    expect((calls[0].init?.headers as Record<string, string>).Authorization).toBe('Bearer sk-test-secret');
    expect(String(calls[0].init?.body)).not.toContain('sk-test-secret');
    for (const f of readdirSync(join(dir, 'cache'))) {
      expect(readFileSync(join(dir, 'cache', f)).includes('sk-test-secret')).toBe(false);
    }
  });

  it('re-encodes a JPEG answer as PNG', async () => {
    const jpeg = await sharp({ create: { width: 4, height: 4, channels: 3, background: '#ff00ff' } }).jpeg().toBuffer();
    const d = deps(() => json({ data: [{ b64_json: jpeg.toString('base64'), media_type: 'image/jpeg' }], usage: { cost: 0.05 } }));
    const r = await generateImage(d, 'tower', { model: 'm', prompt: 'p' }, 0.2);
    expect((await sharp(r.path).metadata()).format).toBe('png');
  });

  it('does not call the API or spend again for an identical request', async () => {
    const d = deps(() => image(0.05));
    await generateImage(d, 'tower', { model: 'm', prompt: 'p' }, 0.2);
    const again = await generateImage(d, 'tower', { model: 'm', prompt: 'p' }, 0.2);
    expect(again).toMatchObject({ cached: true, costUsd: 0 });
    expect(calls).toHaveLength(1);
    expect(spent(ledger())).toBeCloseTo(0.05);
  });

  it('generates again for a new take, without sending the take to the API', async () => {
    const d = deps(() => image(0.05));
    const first = await generateImage(d, 'tower', { model: 'm', prompt: 'p' }, 0.2);
    const second = await generateImage(d, 'tower', { model: 'm', prompt: 'p', take: 2 }, 0.2);
    expect(second.cached).toBe(false);
    expect(second.path).not.toBe(first.path);
    expect(calls).toHaveLength(2);
    expect(JSON.parse(String(calls[1].init?.body))).toEqual({ model: 'm', prompt: 'p' });
  });

  it('falls back to the estimate when the response has no cost', async () => {
    await generateImage(deps(() => image()), 'tower', { model: 'm', prompt: 'p' }, 0.2);
    expect(spent(ledger())).toBeCloseTo(0.2);
  });

  it.each([400, 402, 502])('releases the reservation and hides the key on HTTP %i', async (status) => {
    const d = deps(() => json({ error: { message: 'bad aspect_ratio' } }, status));
    const err = await generateImage(d, 'tower', { model: 'm', prompt: 'p' }, 0.2).catch((e: Error) => e);
    expect((err as Error).message).toContain(String(status));
    expect((err as Error).message).toContain('bad aspect_ratio');
    expect((err as Error).message).not.toContain('sk-test-secret');
    expect(spent(ledger())).toBe(0);
  });

  it('keeps the reservation when the connection drops, because the outcome is unknown', async () => {
    const d = deps(() => { throw new TypeError('fetch failed'); });
    await generateImage(d, 'tower', { model: 'm', prompt: 'p' }, 0.2).catch(() => {});
    expect(spent(ledger())).toBeCloseTo(0.2);
  });

  it('refuses to call the API when the cap would be exceeded', async () => {
    const d = { ...deps(() => image(0.05)), capUsd: 0.1 };
    await expect(generateImage(d, 'tower', { model: 'm', prompt: 'p' }, 0.2)).rejects.toThrow(/cap/);
    expect(calls).toHaveLength(0);
  });
});

describe('generateVideo', () => {
  const frame = () => {
    const p = join(dir, 'frame.png');
    writeFileSync(p, Buffer.from(PNG_1PX, 'base64'));
    return p;
  };
  const req = () => ({ model: 'v', prompt: 'walk', duration: 4, resolution: '720p', aspect_ratio: '16:9', firstFrame: frame() });
  const pending = { id: 'job1', polling_url: '/api/v1/videos/job1', status: 'pending' };
  const done = { ...pending, status: 'completed', unsigned_urls: ['https://cdn.example/v.mp4'], usage: { cost: 0.12 } };
  const bytes = () => new Response(new Uint8Array([1, 2, 3]), { status: 200 });
  const jobFiles = () => readdirSync(join(dir, 'cache')).filter((f) => f.endsWith('.job.json'));

  it('polls until completed, downloads the file and records the cost', async () => {
    let polls = 0;
    const d = deps((url, init) => {
      if (init?.method === 'POST') return json(pending);
      if (url.endsWith('/api/v1/videos/job1')) return json((polls += 1) < 3 ? { ...pending, status: 'in_progress' } : done);
      return bytes();
    });
    const r = await generateVideo(d, 'walk', req(), 0.15);
    expect(readFileSync(r.path)).toHaveLength(3);
    expect(r.costUsd).toBeCloseTo(0.12);
    expect(spent(ledger())).toBeCloseTo(0.12);
    expect(jobFiles()).toEqual([]);
    const body = JSON.parse(String(calls[0].init?.body));
    expect(body.generate_audio).toBe(false);
    expect(body.frame_images).toHaveLength(1);
    expect(body.frame_images[0].frame_type).toBe('first_frame');
    expect(body.frame_images[0].image_url.url.startsWith('data:image/png;base64,')).toBe(true);
  });

  it('sends the last frame when one is given', async () => {
    const d = deps((url, init) => (init?.method === 'POST' ? json(pending) : url.includes('/videos/') ? json(done) : bytes()));
    const r = req();
    await generateVideo(d, 'attack', { ...r, lastFrame: r.firstFrame }, 0.15);
    const body = JSON.parse(String(calls[0].init?.body));
    expect(body.frame_images.map((f: any) => f.frame_type)).toEqual(['first_frame', 'last_frame']);
  });

  it('gives up waiting after maxPolls, keeps the reservation, and resumes the same job on the next run', async () => {
    let finished = false;
    const d = deps((url, init) => {
      if (init?.method === 'POST') return json(pending);
      if (url.endsWith('/api/v1/videos/job1')) return json(finished ? done : { ...pending, status: 'in_progress' });
      return bytes();
    });
    await expect(generateVideo(d, 'walk', req(), 0.15, 3)).rejects.toThrow(/did not complete/);
    expect(spent(ledger())).toBeCloseTo(0.15);
    expect(jobFiles()).toHaveLength(1);

    finished = true;
    const r = await generateVideo(d, 'walk', req(), 0.15, 3);
    expect(posts()).toHaveLength(1);
    expect(r.costUsd).toBeCloseTo(0.12);
    expect(ledger().entries).toHaveLength(1);
    expect(spent(ledger())).toBeCloseTo(0.12);
  });

  it('survives failed polls: a 429 or a dropped connection only uses up an attempt', async () => {
    let polls = 0;
    const d = deps((url, init) => {
      if (init?.method === 'POST') return json(pending);
      if (url.endsWith('/api/v1/videos/job1')) {
        polls += 1;
        if (polls === 1) return json({ error: 'slow down' }, 429);
        if (polls === 2) throw new TypeError('fetch failed');
        return json(done);
      }
      return bytes();
    });
    const r = await generateVideo(d, 'walk', req(), 0.15);
    expect(r.costUsd).toBeCloseTo(0.12);
  });

  it('settles before downloading, and a failed download is retried by the next run without a new job', async () => {
    let downloadWorks = false;
    const d = deps((url, init) => {
      if (init?.method === 'POST') return json(pending);
      if (url.endsWith('/api/v1/videos/job1')) return json(done);
      return downloadWorks ? bytes() : new Response('gone', { status: 503 });
    });
    await expect(generateVideo(d, 'walk', req(), 0.15)).rejects.toThrow(/download 503/);
    expect(spent(ledger())).toBeCloseTo(0.12);
    downloadWorks = true;
    const r = await generateVideo(d, 'walk', req(), 0.15);
    expect(existsSync(r.path)).toBe(true);
    expect(posts()).toHaveLength(1);
    expect(ledger().entries).toHaveLength(1);
  });

  it('forgets a failed job but keeps its reservation, since a failed job may still be billed', async () => {
    const d = deps((_url, init) => (init?.method === 'POST' ? json(pending) : json({ ...pending, status: 'failed', error: 'moderation' })));
    await expect(generateVideo(d, 'walk', req(), 0.15)).rejects.toThrow(/moderation/);
    expect(spent(ledger())).toBeCloseTo(0.15);
    expect(jobFiles()).toEqual([]);
  });

  it('releases the reservation when the submit is rejected', async () => {
    const d = deps(() => json({ error: { message: 'frame_images url must be https' } }, 400));
    await expect(generateVideo(d, 'walk', req(), 0.15)).rejects.toThrow(/must be https/);
    expect(spent(ledger())).toBe(0);
  });

  it('refuses to send the key to a polling URL on another host', async () => {
    const d = deps((_url, init) => (init?.method === 'POST' ? json({ ...pending, polling_url: 'https://evil.example/poll' }) : json(done)));
    await expect(generateVideo(d, 'walk', req(), 0.15)).rejects.toThrow(/points away/);
    expect(calls.filter((c) => c.url.includes('evil.example'))).toHaveLength(0);
  });
});

describe('keyUsage', () => {
  it('returns the counters and leaves the key label out', async () => {
    const d = deps(() => json({ data: { label: 'sk-or-v1-abc...xyz', usage: 1.5, limit: 10, limit_remaining: 8.5 } }));
    expect(await keyUsage(d)).toEqual({ usage: 1.5, limit: 10, limitRemaining: 8.5 });
  });

  it('reports a key without a limit as null', async () => {
    const d = deps(() => json({ data: { usage: 0, limit: null, limit_remaining: null } }));
    expect(await keyUsage(d)).toEqual({ usage: 0, limit: null, limitRemaining: null });
  });
});
```

- [ ] **Step 2: Запустить и убедиться, что падает**

Run: `npx vitest run test/openrouter.test.ts`
Expected: FAIL, модуль `../src/openrouter.js` не найден.

- [ ] **Step 3: Реализовать клиент**

`spike/art/src/openrouter.ts`:

```ts
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { loadLedger, release, reserve, saveLedger, settle } from './ledger.js';
import { at } from './paths.js';

const ORIGIN = 'https://openrouter.ai';
const API = `${ORIGIN}/api/v1`;
const KEY_FILE = '/home/ubuntu/git/openrouter';

export interface Deps {
  fetch: typeof fetch;
  key: string;
  cacheDir: string;
  ledgerPath: string;
  capUsd: number;
  sleep(ms: number): Promise<void>;
}

export function readKey(): string {
  const key = process.env.OPENROUTER_API_KEY ?? (existsSync(KEY_FILE) ? readFileSync(KEY_FILE, 'utf8') : '');
  if (!key.trim()) throw new Error('OpenRouter key not found in OPENROUTER_API_KEY or the key file');
  return key.trim();
}

export function defaultDeps(): Deps {
  return {
    fetch,
    key: readKey(),
    cacheDir: at('cache'),
    ledgerPath: at('ledger.json'),
    capUsd: 9,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  };
}

export interface ImageReq {
  model: string;
  prompt: string;
  aspect_ratio?: string;
  quality?: string;
  resolution?: string;
  /** Paths of reference images. */
  refs?: string[];
  /** Attempt number. Not sent to the API; a new take is a new cache entry, so it generates again. */
  take?: number;
}

export interface VideoReq {
  model: string;
  prompt: string;
  duration: number;
  resolution: string;
  aspect_ratio: string;
  firstFrame: string;
  /** Same image as the first frame makes the clip return to its starting pose. */
  lastFrame?: string;
  take?: number;
}

export interface Paid {
  path: string;
  /** Zero when the result came from the cache. */
  costUsd: number;
  cached: boolean;
}

/** The API refused the request or failed without generating; nothing was charged. */
class NotCharged extends Error {}

const sha = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');
const fileHash = (path: string) => sha(readFileSync(path));
const dataUrl = (path: string) => `data:image/png;base64,${readFileSync(path).toString('base64')}`;

function cachePath(d: Deps, name: string, identity: unknown, ext: string): string {
  mkdirSync(d.cacheDir, { recursive: true });
  return join(d.cacheDir, `${name}-${sha(JSON.stringify(identity)).slice(0, 12)}.${ext}`);
}

const ledgerOf = (d: Deps) => loadLedger(d.ledgerPath, d.capUsd);
const costOf = (d: Deps, id: string) => ledgerOf(d).entries.find((e) => e.id === id)?.costUsd ?? 0;

/** An error status below `unchargedBelow` means nothing was generated and nothing was charged. */
async function post(d: Deps, path: string, body: unknown, unchargedBelow: number): Promise<any> {
  const res = await d.fetch(`${API}${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${d.key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (res.ok) return res.json();
  const message = `POST ${path}: ${res.status} ${(await res.text()).slice(0, 500)}`;
  throw res.status < unchargedBelow ? new NotCharged(message) : new Error(message);
}

/**
 * One image. OpenRouter bills images all-or-nothing and answers a failed generation with an error
 * status, so any error response releases the reservation; a dropped connection keeps it.
 */
export async function generateImage(d: Deps, name: string, req: ImageReq, estimateUsd: number): Promise<Paid> {
  const { refs = [], take = 1, ...fields } = req;
  const path = cachePath(d, name, { ...fields, take, refs: refs.map(fileHash) }, 'png');
  if (existsSync(path)) return { path, costUsd: 0, cached: true };

  const body = {
    ...fields,
    ...(refs.length ? { input_references: refs.map((p) => ({ type: 'image_url', image_url: { url: dataUrl(p) } })) } : {}),
  };
  const id = `${name}-${Date.now()}`;
  saveLedger(d.ledgerPath, reserve(ledgerOf(d), { id, kind: 'image', model: req.model, estimateUsd }));
  try {
    const result = await post(d, '/images', body, 600);
    const b64 = result?.data?.[0]?.b64_json;
    if (typeof b64 !== 'string') throw new Error(`${name}: response has no image`);
    // Models may answer with JPEG or WebP; everything downstream expects PNG.
    await sharp(Buffer.from(b64, 'base64')).png().toFile(path);
    writeFileSync(`${path}.json`, JSON.stringify({ req: { ...fields, take }, media_type: result.data[0].media_type, usage: result.usage }, null, 2));
    saveLedger(d.ledgerPath, settle(ledgerOf(d), id, result?.usage?.cost));
  } catch (err) {
    if (err instanceof NotCharged) saveLedger(d.ledgerPath, release(ledgerOf(d), id));
    throw err;
  }
  return { path, costUsd: costOf(d, id), cached: false };
}

interface Job {
  id: string;
  polling_url: string;
  status: string;
  error?: string;
  unsigned_urls?: string[];
  usage?: { cost?: number };
}

/**
 * One clip from a first frame. The job id is written to disk as soon as the job is accepted, so a run
 * that dies while waiting is resumed by the next run instead of being paid for twice.
 */
export async function generateVideo(d: Deps, name: string, req: VideoReq, estimateUsd: number, maxPolls = 120): Promise<Paid> {
  const { firstFrame, lastFrame, take = 1, ...fields } = req;
  const identity = { ...fields, take, firstFrame: fileHash(firstFrame), lastFrame: lastFrame ? fileHash(lastFrame) : null };
  const path = cachePath(d, name, identity, 'mp4');
  if (existsSync(path)) return { path, costUsd: 0, cached: true };

  const jobFile = `${path}.job.json`;
  let job: Job;
  let entryId: string;
  if (existsSync(jobFile)) {
    ({ entryId, ...job } = JSON.parse(readFileSync(jobFile, 'utf8')) as Job & { entryId: string });
  } else {
    entryId = `${name}-${Date.now()}`;
    saveLedger(d.ledgerPath, reserve(ledgerOf(d), { id: entryId, kind: 'video', model: req.model, estimateUsd }));
    const frame = (p: string, frame_type: string) => ({ type: 'image_url', image_url: { url: dataUrl(p) }, frame_type });
    const body = {
      ...fields,
      generate_audio: false,
      frame_images: [frame(firstFrame, 'first_frame'), ...(lastFrame ? [frame(lastFrame, 'last_frame')] : [])],
    };
    try {
      const accepted = await post(d, '/videos', body, 500);
      job = { id: accepted.id, polling_url: accepted.polling_url, status: accepted.status };
    } catch (err) {
      if (err instanceof NotCharged) saveLedger(d.ledgerPath, release(ledgerOf(d), entryId));
      throw err;
    }
    writeFileSync(jobFile, JSON.stringify({ ...job, entryId }, null, 2));
  }

  const pollUrl = new URL(job.polling_url, ORIGIN);
  if (pollUrl.origin !== ORIGIN) throw new Error(`${name}: polling URL points away from OpenRouter`);
  for (let attempt = 0; job.status !== 'completed'; attempt += 1) {
    if (['failed', 'cancelled', 'expired'].includes(job.status)) {
      rmSync(jobFile);
      throw new Error(`${name}: video ${job.status}: ${job.error ?? 'no reason given'}`);
    }
    if (attempt >= maxPolls) throw new Error(`${name}: video did not complete after ${maxPolls} polls; run again to keep waiting`);
    await d.sleep(15_000);
    // A failed poll says nothing about the job; it only uses up one attempt.
    const res = await d.fetch(pollUrl.toString(), { headers: { Authorization: `Bearer ${d.key}` } }).catch(() => null);
    if (res?.ok) job = (await res.json()) as Job;
  }
  saveLedger(d.ledgerPath, settle(ledgerOf(d), entryId, job.usage?.cost));

  const url = job.unsigned_urls?.[0] ?? `${API}/videos/${job.id}/content?index=0`;
  const file = await d.fetch(url, url.startsWith(API) ? { headers: { Authorization: `Bearer ${d.key}` } } : undefined);
  if (!file.ok) throw new Error(`${name}: download ${file.status}; run again to retry the download`);
  writeFileSync(path, Buffer.from(await file.arrayBuffer()));
  writeFileSync(`${path}.json`, JSON.stringify({ req: { ...fields, take }, jobId: job.id, usage: job.usage }, null, 2));
  rmSync(jobFile);
  return { path, costUsd: costOf(d, entryId), cached: false };
}

/** Spend counters of the key as OpenRouter sees them. The key label is deliberately left out. */
export async function keyUsage(d: Deps): Promise<{ usage: number | null; limit: number | null; limitRemaining: number | null }> {
  const res = await d.fetch(`${API}/key`, { headers: { Authorization: `Bearer ${d.key}` } });
  if (!res.ok) throw new Error(`GET /key: ${res.status}`);
  const data = ((await res.json()) as any)?.data ?? {};
  const num = (v: unknown) => (typeof v === 'number' ? v : null);
  return { usage: num(data.usage), limit: num(data.limit), limitRemaining: num(data.limit_remaining) };
}
```

- [ ] **Step 4: Запустить и убедиться, что проходит**

Run: `npx vitest run test/openrouter.test.ts`
Expected: PASS, 20 тестов.

- [ ] **Step 5: Commit**

```bash
git add spike/art/src/openrouter.ts spike/art/test/openrouter.test.ts
git commit -m "Add OpenRouter client with cache, ledger and resumable video jobs"
```

---

### Task 3: Обработка картинок — вырезание фона и приведение к размеру

**Files:**
- Create: `spike/art/src/image.ts`
- Test: `spike/art/test/image.test.ts`

**Interfaces:**
- Produces:
  - `interface Rgba { px: Uint8Array; w: number; h: number }`, `interface Box { x: number; y: number; w: number; h: number }`
  - `class BackgroundNotKeyable extends Error`
  - `magentaness(r: number, g: number, b: number): number` — 0 для любого цвета без пурпурного оттенка, 1 для `#FF00FF`
  - `chromaKey(px: Uint8Array): void` — меняет RGBA на месте: пурпурное становится прозрачным, кайма очищается от пурпурного отсвета
  - `keyableFraction(img: Rgba): number` — доля пурпурных точек в рамке шириной 4% по краю кадра
  - `alphaBox(img: Rgba, threshold?: number): Box | null`
  - `loadRgba(path: string | Buffer): Promise<Rgba>`, `fromRgba(img: Rgba): sharp.Sharp`
  - `loadKeyed(path: string | Buffer, minFraction?: number): Promise<{ img: Rgba; box: Box }>` — бросает `BackgroundNotKeyable`
  - `interface SpriteInfo { w: number; h: number; heightShare: number; centreOffset: number }`
  - `toSprite(inPath: string, outPath: string, size: { height: number } | { width: number }): Promise<SpriteInfo>`
  - `onFlatCanvas(inPath: string, outPath: string, aspect: number, widthPx: number, heightShare?: number): Promise<void>` — вырезанная фигура на чистом пурпурном холсте заданных пропорций

Генераторы не отдают прозрачный фон надёжно, поэтому всё рисуется на ровном пурпурном фоне `#FF00FF` и вырезается кодом. Пурпурный выбран потому, что в средневековом арте его почти нет, в отличие от зелёного. «Пурпурность» считается как избыток красного и синего над зелёным, поэтому тёмно-красный плащ или синее знамя не вырезаются.

- [ ] **Step 1: Написать падающие тесты**

`spike/art/test/image.test.ts`:

```ts
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { BackgroundNotKeyable, alphaBox, chromaKey, keyableFraction, loadRgba, magentaness, onFlatCanvas, toSprite } from '../src/image.js';

type Rect = { x: number; y: number; w: number; h: number; fg: number[] };

/** w×h RGBA filled with `bg`, with `rects` painted over it in order. */
function canvas(w: number, h: number, bg: number[], ...rects: Rect[]): Uint8Array {
  const px = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      let colour = bg;
      for (const r of rects) if (x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) colour = r.fg;
      px.set(colour, (y * w + x) * 4);
    }
  }
  return px;
}

const MAGENTA = [255, 0, 255, 255];
const BROWN = [120, 80, 40, 255];
const dir = mkdtempSync(join(tmpdir(), 'img-'));
const write = (name: string, px: Uint8Array, w: number, h: number) => {
  const p = join(dir, name);
  return sharp(Buffer.from(px), { raw: { width: w, height: h, channels: 4 } }).png().toFile(p).then(() => p);
};

describe('magentaness', () => {
  it('is 1 for pure, dark and 0.5 for pale magenta, and 0 for ordinary colours', () => {
    expect(magentaness(255, 0, 255)).toBe(1);
    expect(magentaness(90, 0, 90)).toBe(1);
    expect(magentaness(255, 128, 255)).toBeCloseTo(0.5, 1);
    expect(magentaness(120, 80, 40)).toBe(0);
    expect(magentaness(200, 30, 30)).toBe(0);
    expect(magentaness(0, 0, 0)).toBe(0);
    expect(magentaness(240, 240, 240)).toBe(0);
  });
});

describe('chromaKey', () => {
  it('removes the backdrop and a shadow cast on it, and keeps the subject', () => {
    const px = new Uint8Array([255, 0, 255, 255, 150, 0, 150, 255, 120, 80, 40, 255, 20, 20, 20, 255]);
    chromaKey(px);
    expect([px[3], px[7], px[11], px[15]]).toEqual([0, 0, 255, 255]);
  });

  it('gives a soft edge to a colour between backdrop and subject and removes its magenta cast', () => {
    const px = new Uint8Array([200, 130, 200, 255]);
    chromaKey(px);
    expect(px[3]).toBeGreaterThan(0);
    expect(px[3]).toBeLessThan(255);
    expect(px[0]).toBeLessThan(200);
    expect(px[2]).toBeLessThan(200);
  });
});

describe('keyableFraction', () => {
  it('is 1 for a flat magenta border around the subject', () => {
    const px = canvas(100, 100, MAGENTA, { x: 30, y: 30, w: 40, h: 40, fg: BROWN });
    expect(keyableFraction({ px, w: 100, h: 100 })).toBe(1);
  });

  it('is 0 when the model painted a scene instead of a backdrop', () => {
    expect(keyableFraction({ px: canvas(100, 100, [90, 140, 60, 255]), w: 100, h: 100 })).toBe(0);
  });

  it('drops when a floor is painted along the bottom, even with magenta corners elsewhere', () => {
    const px = canvas(100, 100, MAGENTA, { x: 0, y: 90, w: 100, h: 10, fg: [110, 100, 90, 255] });
    expect(keyableFraction({ px, w: 100, h: 100 })).toBeLessThan(0.8);
  });
});

describe('alphaBox', () => {
  it('finds the bounding box of opaque pixels', () => {
    const px = canvas(32, 32, [0, 0, 0, 0], { x: 5, y: 7, w: 10, h: 12, fg: [1, 2, 3, 255] });
    expect(alphaBox({ px, w: 32, h: 32 })).toEqual({ x: 5, y: 7, w: 10, h: 12 });
  });

  it('returns null for a fully transparent image', () => {
    expect(alphaBox({ px: canvas(8, 8, [0, 0, 0, 0]), w: 8, h: 8 })).toBeNull();
  });
});

describe('toSprite', () => {
  it('cuts the subject out, scales it to the requested height and reports how it sat in the frame', async () => {
    const src = await write('ok.png', canvas(200, 200, MAGENTA, { x: 50, y: 40, w: 60, h: 120, fg: BROWN }), 200, 200);
    const out = join(dir, 'ok-sprite.png');
    const info = await toSprite(src, out, { height: 240 });
    expect(info).toMatchObject({ w: 120, h: 240 });
    expect(info.heightShare).toBeCloseTo(0.6);
    expect(info.centreOffset).toBeCloseTo(-0.1);
    const { px, w, h } = await loadRgba(out);
    expect(px[(Math.floor(h / 2) * w + Math.floor(w / 2)) * 4 + 3]).toBe(255);
  });

  it('scales by width when asked', async () => {
    const src = await write('wide.png', canvas(200, 200, MAGENTA, { x: 50, y: 40, w: 60, h: 120, fg: BROWN }), 200, 200);
    expect(await toSprite(src, join(dir, 'wide-sprite.png'), { width: 30 })).toMatchObject({ w: 30, h: 60 });
  });

  it('drops a shadow painted on the backdrop instead of keeping it as part of the subject', async () => {
    const shadow = { x: 40, y: 160, w: 80, h: 10, fg: [140, 0, 140, 255] };
    const src = await write('shadow.png', canvas(200, 200, MAGENTA, shadow, { x: 50, y: 40, w: 60, h: 120, fg: BROWN }), 200, 200);
    expect(await toSprite(src, join(dir, 'shadow-sprite.png'), { height: 240 })).toMatchObject({ w: 120, h: 240 });
  });

  it('refuses an image whose background is not flat magenta, naming the file', async () => {
    const src = await write('scene.png', canvas(200, 200, [90, 140, 60, 255]), 200, 200);
    const err = await toSprite(src, join(dir, 'scene-sprite.png'), { height: 240 }).catch((e: Error) => e);
    expect(err).toBeInstanceOf(BackgroundNotKeyable);
    expect((err as Error).message).toContain('scene.png');
  });

  it('refuses an image with nothing but background', async () => {
    const src = await write('empty.png', canvas(200, 200, MAGENTA), 200, 200);
    await expect(toSprite(src, join(dir, 'empty-sprite.png'), { height: 240 })).rejects.toThrow(/empty/);
  });
});

describe('onFlatCanvas', () => {
  it('puts the subject on a canvas of the requested aspect that is exactly #FF00FF everywhere else', async () => {
    // The model's own backdrop is slightly off; the result must not contain it.
    const src = await write('off.png', canvas(100, 100, [240, 20, 235, 255], { x: 40, y: 20, w: 20, h: 60, fg: BROWN }), 100, 100);
    const out = join(dir, 'frame.png');
    await onFlatCanvas(src, out, 16 / 9, 1280, 0.6);
    const { px, w, h } = await loadRgba(out);
    expect([w, h]).toEqual([1280, 720]);
    for (const [x, y] of [[0, 0], [1279, 719], [300, 360], [900, 100]]) {
      const i = (y * w + x) * 4;
      expect([px[i], px[i + 1], px[i + 2], px[i + 3]]).toEqual([255, 0, 255, 255]);
    }
    const centre = (360 * w + 640) * 4;
    expect([px[centre], px[centre + 1], px[centre + 2]]).toEqual([120, 80, 40]);
    // The subject is 60% of the canvas height: rows 144..575.
    expect(px[(150 * w + 640) * 4 + 1]).toBe(80);
    expect(px[(130 * w + 640) * 4 + 1]).toBe(0);
  });
});
```

- [ ] **Step 2: Запустить и убедиться, что падает**

Run: `npx vitest run test/image.test.ts`
Expected: FAIL, модуль `../src/image.js` не найден.

- [ ] **Step 3: Реализовать обработку**

`spike/art/src/image.ts`:

```ts
import sharp from 'sharp';

export class BackgroundNotKeyable extends Error {}

export interface Rgba {
  px: Uint8Array;
  w: number;
  h: number;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * How magenta a colour is, 0..1: red and blue both well above green. Unlike a distance to #FF00FF,
 * this also catches darker and lighter magenta, so a shadow cast on the backdrop is removed with it.
 */
export function magentaness(r: number, g: number, b: number): number {
  const low = Math.min(r, b);
  const high = Math.max(r, b);
  return high === 0 ? 0 : Math.max(0, low - g) / high;
}

const OPAQUE_BELOW = 0.15;
const CLEAR_ABOVE = 0.5;

/** In place: magenta pixels become transparent, with a soft ramp, and the magenta cast is removed from edges. */
export function chromaKey(px: Uint8Array): void {
  for (let i = 0; i < px.length; i += 4) {
    const r = px[i], g = px[i + 1], b = px[i + 2];
    const m = magentaness(r, g, b);
    if (m <= OPAQUE_BELOW) continue;
    const alpha = m >= CLEAR_ABOVE ? 0 : Math.round((255 * (CLEAR_ABOVE - m)) / (CLEAR_ABOVE - OPAQUE_BELOW));
    px[i + 3] = Math.min(px[i + 3], alpha);
    // Despill: pull red and blue toward green in proportion to how transparent the pixel is.
    px[i] = Math.round(g + ((r - g) * alpha) / 255);
    px[i + 2] = Math.round(g + ((b - g) * alpha) / 255);
  }
}

/** Share of the pixels in a frame-shaped border (4% of the shorter side) that are clearly magenta. */
export function keyableFraction({ px, w, h }: Rgba): number {
  const band = Math.max(1, Math.round(Math.min(w, h) * 0.04));
  let magenta = 0, total = 0;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (x >= band && x < w - band && y >= band && y < h - band) continue;
      const i = (y * w + x) * 4;
      total += 1;
      if (magentaness(px[i], px[i + 1], px[i + 2]) >= CLEAR_ABOVE) magenta += 1;
    }
  }
  return magenta / total;
}

export function alphaBox({ px, w, h }: Rgba, threshold = 16): Box | null {
  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (px[(y * w + x) * 4 + 3] > threshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  return maxX < 0 ? null : { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

export async function loadRgba(path: string | Buffer): Promise<Rgba> {
  const { data, info } = await sharp(path).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { px: new Uint8Array(data.buffer, data.byteOffset, data.length), w: info.width, h: info.height };
}

export const fromRgba = ({ px, w, h }: Rgba) => sharp(Buffer.from(px), { raw: { width: w, height: h, channels: 4 } });

/** Loads an image drawn on flat magenta and removes the background. Refuses anything else. */
export async function loadKeyed(path: string | Buffer, minFraction = 0.9): Promise<{ img: Rgba; box: Box }> {
  const img = await loadRgba(path);
  const fraction = keyableFraction(img);
  if (fraction < minFraction) {
    throw new BackgroundNotKeyable(`only ${Math.round(fraction * 100)}% of the border is flat magenta`);
  }
  chromaKey(img.px);
  const box = alphaBox(img);
  if (!box) throw new Error('empty after keying');
  return { img, box };
}

export interface SpriteInfo {
  w: number;
  h: number;
  /** Subject height as a share of the source image height: how large the model drew it. */
  heightShare: number;
  /** Horizontal offset of the subject's centre from the image centre, as a share of the image width. */
  centreOffset: number;
}

/** Cuts the subject off its magenta background, trims it and scales it to the given height or width. */
export async function toSprite(inPath: string, outPath: string, size: { height: number } | { width: number }): Promise<SpriteInfo> {
  let keyed;
  try {
    keyed = await loadKeyed(inPath);
  } catch (err) {
    if (err instanceof BackgroundNotKeyable) throw new BackgroundNotKeyable(`${inPath}: ${err.message}`);
    throw new Error(`${inPath}: ${(err as Error).message}`);
  }
  const { img, box } = keyed;
  const out = await fromRgba(img)
    .extract({ left: box.x, top: box.y, width: box.w, height: box.h })
    .resize(size)
    .png()
    .toFile(outPath);
  return {
    w: out.width,
    h: out.height,
    heightShare: box.h / img.h,
    centreOffset: (box.x + box.w / 2 - img.w / 2) / img.w,
  };
}

/**
 * Puts the keyed subject on one perfectly flat magenta canvas of the given aspect, standing at
 * `heightShare` of the canvas height. Used as the first frame of a clip: the model's own backdrop is
 * never exactly #FF00FF, and padding it would leave a visible panel.
 */
export async function onFlatCanvas(inPath: string, outPath: string, aspect: number, widthPx: number, heightShare = 0.6): Promise<void> {
  const heightPx = Math.round(widthPx / aspect);
  const { img, box } = await loadKeyed(inPath);
  const subject = await fromRgba(img)
    .extract({ left: box.x, top: box.y, width: box.w, height: box.h })
    .resize({ height: Math.round(heightPx * heightShare) })
    .png()
    .toBuffer();
  await sharp({ create: { width: widthPx, height: heightPx, channels: 4, background: { r: 255, g: 0, b: 255, alpha: 1 } } })
    .composite([{ input: subject, gravity: 'centre' }])
    .flatten({ background: { r: 255, g: 0, b: 255 } })
    .png()
    .toFile(outPath);
}
```

- [ ] **Step 4: Запустить и убедиться, что проходит**

Run: `npx vitest run test/image.test.ts`
Expected: PASS, 14 тестов.

- [ ] **Step 5: Commit**

```bash
git add spike/art/src/image.ts spike/art/test/image.test.ts
git commit -m "Add magenta keying and sprite sizing"
```

---

### Task 4: Кадры — выравнивание, петля, лист

**Files:**
- Create: `spike/art/src/video.ts`
- Test: `spike/art/test/video.test.ts`

**Interfaces:**
- Consumes: `Rgba`, `Box`, `alphaBox`, `fromRgba`, `loadKeyed` из `src/image.ts`.
- Produces:
  - `ffmpeg(): string` — путь к двоичному файлу; бросает понятную ошибку, если его нет
  - `extractFrames(mp4: string, outDir: string, fps: number): Promise<string[]>` — сначала очищает папку
  - `interface Aligned { tiles: Buffer[]; frameW: number; frameH: number; figureH: number }`
  - `alignKeyed(items: { img: Rgba; box: Box }[], figureH: number): Promise<Aligned>` — все кадры в одинаковых ячейках, ступни в одной точке, масштаб по первому кадру
  - `alignFrames(framePaths: string[], figureH: number): Promise<Aligned>` — то же для файлов на пурпурном фоне
  - `tileSignature(tile: Buffer): Promise<number[]>`
  - `interface Loop { start: number; end: number; error: number; relative: number }`
  - `bestLoop(signatures: number[][], minLen: number, maxLen: number): Loop` — `relative` меньше 1 значит, что стык петли не заметнее обычного шага
  - `interface SheetMeta { frameW: number; frameH: number; count: number; fps: number; figureH: number }`
  - `packSheet(a: Aligned, pick: { start: number; end: number }, outPng: string, fps: number): Promise<SheetMeta>` — кадры в одну строку слева направо; рядом пишется `<имя>.json` с `SheetMeta`
  - `sliceFigures(img: Rgba, count: number): Box[]` — фигуры на листе ищутся по пустым промежуткам, а не делением на равные части

Эта задача денег не тратит: всё проверяется на синтетических кадрах и на ролике, который ffmpeg сам рисует в тесте.

- [ ] **Step 1: Написать падающие тесты**

`spike/art/test/video.test.ts`:

```ts
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { loadKeyed, loadRgba } from '../src/image.js';
import { alignFrames, bestLoop, extractFrames, ffmpeg, packSheet, sliceFigures, tileSignature } from '../src/video.js';

type Rect = { x: number; y: number; w: number; h: number; fg?: number[] };
const BROWN = [120, 80, 40, 255];

/** Writes a w×h magenta PNG with the given rectangles and returns its path. */
async function frame(dir: string, name: string, w: number, h: number, rects: Rect[]): Promise<string> {
  const px = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      let colour = [255, 0, 255, 255];
      for (const r of rects) if (x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) colour = r.fg ?? BROWN;
      px.set(colour, (y * w + x) * 4);
    }
  }
  const p = join(dir, name);
  await sharp(Buffer.from(px), { raw: { width: w, height: h, channels: 4 } }).png().toFile(p);
  return p;
}

const alphaAt = async (tile: Buffer, x: number, y: number) => {
  const { px, w } = await loadRgba(tile);
  return px[(y * w + x) * 4 + 3];
};

describe('bestLoop', () => {
  const circle = (period: number, n: number) =>
    Array.from({ length: n }, (_, k) => [Math.sin((2 * Math.PI * k) / period) * 100, Math.cos((2 * Math.PI * k) / period) * 100]);

  it('finds a whole number of periods of a repeating motion', () => {
    const loop = bestLoop(circle(8, 30), 5, 12);
    expect(loop.end - loop.start).toBe(8);
    expect(loop.error).toBeCloseTo(0);
    expect(loop.relative).toBeCloseTo(0);
  });

  it('is not fooled by a half cycle, where the pose matches but the direction is opposite', () => {
    // One value per frame: frames 0 and 6 are equal, but the motion after them goes opposite ways.
    const swing = Array.from({ length: 40 }, (_, k) => [Math.sin((2 * Math.PI * k) / 12) * 100]);
    const loop = bestLoop(swing, 5, 16);
    expect(loop.end - loop.start).toBe(12);
  });

  it('takes the longest loop among those about as good as the best', () => {
    const loop = bestLoop(circle(8, 40), 5, 20);
    expect(loop.end - loop.start).toBe(16);
  });

  it('reports a rough seam as a relative error above 1', () => {
    const drift = Array.from({ length: 20 }, (_, k) => [k * 10]);
    expect(bestLoop(drift, 5, 8).relative).toBeGreaterThan(1);
  });

  it('throws when the clip is too short to hold a loop', () => {
    expect(() => bestLoop([[0], [1], [2]], 5, 16)).toThrow(/too short/);
  });
});

describe('alignFrames', () => {
  it('keeps a figure that drifts across the frame in the same place of every tile', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'align-'));
    const frames = [
      await frame(dir, 'a.png', 100, 100, [{ x: 30, y: 30, w: 20, h: 40 }]),
      await frame(dir, 'b.png', 100, 100, [{ x: 45, y: 32, w: 20, h: 40 }]),
    ];
    const a = await alignFrames(frames, 80);
    expect(a).toMatchObject({ frameW: 40, frameH: 80, figureH: 80 });
    expect(Buffer.compare(await sharp(a.tiles[0]).raw().toBuffer(), await sharp(a.tiles[1]).raw().toBuffer())).toBe(0);
  });

  it('widens the cell for an outstretched weapon without moving the body', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'align-'));
    const body = { x: 30, y: 30, w: 20, h: 40 };
    const frames = [
      await frame(dir, 'a.png', 100, 100, [body]),
      await frame(dir, 'b.png', 100, 100, [body, { x: 50, y: 40, w: 20, h: 4 }]),
    ];
    const a = await alignFrames(frames, 80);
    // Feet centre is x=40; the spear reaches 30 px to the right of it, so the cell is 60 px wide, ×2 = 120.
    expect(a).toMatchObject({ frameW: 120, frameH: 80 });
    for (const tile of a.tiles) {
      expect(await alphaAt(tile, 60, 40)).toBe(255);   // body centre
      expect(await alphaAt(tile, 30, 40)).toBe(0);     // left of the body
    }
    expect(await alphaAt(a.tiles[0], 100, 24)).toBe(0);
    expect(await alphaAt(a.tiles[1], 100, 24)).toBe(255);   // the spear
  });

  it('scales every tile by the first frame, so a raised arm does not shrink the figure', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'align-'));
    const frames = [
      await frame(dir, 'a.png', 100, 100, [{ x: 30, y: 30, w: 20, h: 40 }]),
      await frame(dir, 'b.png', 100, 100, [{ x: 30, y: 30, w: 20, h: 40 }, { x: 36, y: 20, w: 4, h: 10 }]),
    ];
    const a = await alignFrames(frames, 80);
    expect(a).toMatchObject({ frameH: 100, figureH: 80 });
  });

  it('names the frame whose backdrop is no longer magenta', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'align-'));
    const frames = [
      await frame(dir, 'a.png', 100, 100, [{ x: 30, y: 30, w: 20, h: 40 }]),
      await frame(dir, 'b.png', 100, 100, [{ x: 0, y: 0, w: 100, h: 100, fg: [90, 140, 60, 255] }]),
    ];
    await expect(alignFrames(frames, 80)).rejects.toThrow(/b\.png/);
  });
});

describe('packSheet and tileSignature', () => {
  it('writes the chosen tiles in one row with a description, and gives equal tiles equal signatures', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sheet-'));
    const frames = [];
    for (const x of [30, 40, 50]) frames.push(await frame(dir, `f${x}.png`, 100, 100, [{ x, y: 30, w: 20, h: 40 }]));
    const a = await alignFrames(frames, 80);
    const out = join(dir, 'sheet.png');
    expect(await packSheet(a, { start: 1, end: 3 }, out, 12)).toEqual({ frameW: 40, frameH: 80, count: 2, fps: 12, figureH: 80 });
    const info = await sharp(out).metadata();
    expect([info.width, info.height]).toEqual([80, 80]);
    expect(await tileSignature(a.tiles[0])).toEqual(await tileSignature(a.tiles[2]));
    expect(await tileSignature(a.tiles[0])).toHaveLength(24 * 32);
  });
});

describe('sliceFigures', () => {
  it('finds unevenly spaced figures by the gaps between them', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'slice-'));
    const p = await frame(dir, 'row.png', 300, 100, [
      { x: 10, y: 20, w: 40, h: 60 },
      { x: 90, y: 25, w: 50, h: 55 },
      { x: 220, y: 20, w: 30, h: 60 },
    ]);
    const { img } = await loadKeyed(p);
    expect(sliceFigures(img, 3)).toEqual([
      { x: 10, y: 20, w: 40, h: 60 },
      { x: 90, y: 25, w: 50, h: 55 },
      { x: 220, y: 20, w: 30, h: 60 },
    ]);
  });

  it('ignores specks and returns fewer boxes when there are fewer figures', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'slice-'));
    const p = await frame(dir, 'row.png', 300, 100, [{ x: 10, y: 20, w: 40, h: 60 }, { x: 150, y: 50, w: 2, h: 2 }]);
    const { img } = await loadKeyed(p);
    expect(sliceFigures(img, 6)).toEqual([{ x: 10, y: 20, w: 40, h: 60 }]);
  });
});

describe('extractFrames', () => {
  it('cuts a clip into frames with the bundled ffmpeg and clears frames left from an earlier run', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ffmpeg-'));
    const clip = join(dir, 'clip.mp4');
    execFileSync(ffmpeg(), ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=0xFF00FF:s=160x90:d=1:r=24', clip]);
    const out = join(dir, 'frames');
    mkdirSync(out);
    writeFileSync(join(out, '999.png'), 'stale');
    const frames = await extractFrames(clip, out, 12);
    expect(frames.length).toBeGreaterThanOrEqual(11);
    expect(frames.length).toBeLessThanOrEqual(13);
    expect(frames.some((f) => f.endsWith('999.png'))).toBe(false);
  });
});
```

- [ ] **Step 2: Запустить и убедиться, что падает**

Run: `npx vitest run test/video.test.ts`
Expected: FAIL, модуль `../src/video.js` не найден.

- [ ] **Step 3: Реализовать работу с кадрами**

`spike/art/src/video.ts`:

```ts
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import ffmpegPath from 'ffmpeg-static';
import sharp from 'sharp';
import { type Box, type Rgba, fromRgba, loadKeyed } from './image.js';

const run = promisify(execFile);

/** Path of the bundled ffmpeg. Throws if the package's download step did not leave a binary. */
export function ffmpeg(): string {
  const path = ffmpegPath as unknown as string | null;
  if (!path || !existsSync(path)) throw new Error('ffmpeg binary is missing: reinstall ffmpeg-static with its install script allowed');
  return path;
}

/** Writes the clip's frames as PNG files into an emptied `outDir` and returns their paths in order. */
export async function extractFrames(mp4: string, outDir: string, fps: number): Promise<string[]> {
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  await run(ffmpeg(), ['-y', '-loglevel', 'error', '-i', mp4, '-vf', `fps=${fps}`, join(outDir, '%03d.png')]);
  return readdirSync(outDir).filter((f) => f.endsWith('.png')).sort().map((f) => join(outDir, f));
}

export interface Aligned {
  /** One PNG per frame, all `frameW`×`frameH`, the figure standing on the bottom edge at the horizontal centre. */
  tiles: Buffer[];
  frameW: number;
  frameH: number;
  /** Height in pixels of the figure in the first item; the scale every tile shares. */
  figureH: number;
}

/** Mean x of the opaque pixels in the lowest fifth of the box: where the figure stands. */
function feetCentre({ px, w }: Rgba, box: Box): number {
  const from = box.y + Math.floor(box.h * 0.8);
  let sum = 0, count = 0;
  for (let y = from; y < box.y + box.h; y += 1) {
    for (let x = box.x; x < box.x + box.w; x += 1) {
      if (px[(y * w + x) * 4 + 3] > 16) {
        sum += x + 0.5;
        count += 1;
      }
    }
  }
  return count ? sum / count : box.x + box.w / 2;
}

/**
 * Cuts each figure out and places it in a cell of one shared size, anchored by its feet, so that a
 * figure drifting across the frame or changing its outline does not slide or change size in the sheet.
 * The first item sets the scale: its figure becomes exactly `figureH` pixels tall.
 */
export async function alignKeyed(items: { img: Rgba; box: Box }[], figureH: number): Promise<Aligned> {
  if (items.length === 0) throw new Error('no frames');
  const anchors = items.map(({ img, box }) => feetCentre(img, box));
  let side = 0, up = 0;
  items.forEach(({ box }, i) => {
    side = Math.max(side, anchors[i] - box.x, box.x + box.w - anchors[i]);
    up = Math.max(up, box.h);
  });
  const cellW = 2 * Math.ceil(side);
  const cellH = up;
  const scale = figureH / items[0].box.h;
  const frameW = Math.round(cellW * scale);
  const frameH = Math.round(cellH * scale);
  const tiles = await Promise.all(
    items.map(async ({ img, box }, i) => {
      const figure = await fromRgba(img).extract({ left: box.x, top: box.y, width: box.w, height: box.h }).png().toBuffer();
      const cell = await sharp({ create: { width: cellW, height: cellH, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
        .composite([{ input: figure, left: Math.round(cellW / 2 - (anchors[i] - box.x)), top: cellH - box.h }])
        .png()
        .toBuffer();
      return sharp(cell).resize(frameW, frameH, { fit: 'fill' }).png().toBuffer();
    }),
  );
  return { tiles, frameW, frameH, figureH };
}

/** Keys the frames of a clip and aligns them. A frame whose backdrop is no longer magenta stops the run. */
export async function alignFrames(framePaths: string[], figureH: number): Promise<Aligned> {
  const items = [];
  for (const path of framePaths) {
    try {
      items.push(await loadKeyed(path, 0.75));
    } catch (err) {
      throw new Error(`${path}: ${(err as Error).message}`);
    }
  }
  return alignKeyed(items, figureH);
}

/** 24×32 greyscale thumbnail of an aligned tile on mid-grey; used to compare poses. */
export async function tileSignature(tile: Buffer): Promise<number[]> {
  const data = await sharp(tile).flatten({ background: '#808080' }).resize(24, 32, { fit: 'fill' }).greyscale().raw().toBuffer();
  return Array.from(data);
}

const diff = (a: number[], b: number[]) => a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length;

export interface Loop {
  /** Frames [start, end) form the loop. */
  start: number;
  end: number;
  /** Mismatch at the seam: pose and next pose at `end` against those at `start`. Zero is a perfect loop. */
  error: number;
  /** The same mismatch divided by the typical change between neighbouring frames; below 1 the seam is no rougher than the motion itself. */
  relative: number;
}

/**
 * Finds where the motion comes back to where it started. Two consecutive frames are compared, so a
 * half cycle (same pose, opposite direction) does not pass for a loop. Among loops about as good as
 * the best one the longest wins, which keeps a nearly still stretch from being chosen.
 */
export function bestLoop(signatures: number[][], minLen: number, maxLen: number): Loop {
  const n = signatures.length;
  if (n < minLen + 2) throw new Error(`clip too short: ${n} frames, need at least ${minLen + 2}`);
  const candidates: { start: number; end: number; error: number }[] = [];
  for (let start = 0; start + minLen + 1 < n; start += 1) {
    for (let end = start + minLen; end <= start + maxLen && end + 1 < n; end += 1) {
      candidates.push({ start, end, error: diff(signatures[start], signatures[end]) + diff(signatures[start + 1], signatures[end + 1]) });
    }
  }
  const lowest = Math.min(...candidates.map((c) => c.error));
  const good = candidates.filter((c) => c.error <= lowest * 1.25 + 0.5);
  const best = good.reduce((a, b) => (b.end - b.start > a.end - a.start ? b : a));
  const steps = signatures.slice(1).map((s, i) => diff(signatures[i], s)).sort((a, b) => a - b);
  const typical = steps[Math.floor(steps.length / 2)] || 1;
  return { ...best, relative: best.error / (2 * typical) };
}

export interface SheetMeta {
  frameW: number;
  frameH: number;
  count: number;
  fps: number;
  /** Height of the standing figure inside a frame; the frame may be taller to fit a raised weapon. */
  figureH: number;
}

/** Lays tiles out in one row and writes the sheet with a JSON description next to it. */
export async function packSheet(a: Aligned, pick: { start: number; end: number }, outPng: string, fps: number): Promise<SheetMeta> {
  const tiles = a.tiles.slice(pick.start, pick.end);
  await sharp({ create: { width: a.frameW * tiles.length, height: a.frameH, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite(tiles.map((input, i) => ({ input, left: i * a.frameW, top: 0 })))
    .png()
    .toFile(outPng);
  const meta: SheetMeta = { frameW: a.frameW, frameH: a.frameH, count: tiles.length, fps, figureH: a.figureH };
  writeFileSync(outPng.replace(/\.png$/, '.json'), JSON.stringify(meta, null, 2) + '\n');
  return meta;
}

/**
 * Finds separate figures in a keyed image by the empty columns between them. Returns up to `count`
 * boxes, left to right; fewer if the image holds fewer figures.
 */
export function sliceFigures(img: Rgba, count: number): Box[] {
  const { px, w, h } = img;
  const filled = new Uint8Array(w);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) if (px[(y * w + x) * 4 + 3] > 16) filled[x] = 1;
  }
  const runs: { x0: number; x1: number }[] = [];
  for (let x = 0; x <= w; x += 1) {
    const on = x < w && filled[x] === 1;
    const open = runs.at(-1);
    if (on && (!open || open.x1 !== -1)) runs.push({ x0: x, x1: -1 });
    else if (!on && open && open.x1 === -1) open.x1 = x;
  }
  const minWidth = Math.max(2, Math.round(w * 0.02));
  const widest = runs
    .filter((r) => r.x1 - r.x0 >= minWidth)
    .sort((a, b) => b.x1 - b.x0 - (a.x1 - a.x0))
    .slice(0, count)
    .sort((a, b) => a.x0 - b.x0);
  return widest.map(({ x0, x1 }) => {
    let y0 = h, y1 = -1;
    for (let y = 0; y < h; y += 1) {
      for (let x = x0; x < x1; x += 1) {
        if (px[(y * w + x) * 4 + 3] > 16) {
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
      }
    }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 + 1 };
  });
}
```

- [ ] **Step 4: Запустить и убедиться, что проходит**

Run: `npx vitest run test/video.test.ts`
Expected: PASS, 13 тестов.

- [ ] **Step 5: Commit**

```bash
git add spike/art/src/video.ts spike/art/test/video.test.ts
git commit -m "Add frame alignment, loop search and sheet packing"
```

---

### Task 5: Цены, счётчик ключа и раскладка бюджета — контрольная точка А

**Files:**
- Create: `spike/art/src/models.ts`, `spike/art/src/cli/prices.ts`
- Create: `spike/art/out/prices.json` (результат запуска)

**Interfaces:**
- Consumes: `defaultDeps`, `keyUsage` из `src/openrouter.ts`; `at` из `src/paths.ts`.
- Produces:
  - `interface ImageModel { id: string; params: { quality?: string; resolution?: string }; estimateUsd: number }`, `IMAGE_MODELS: ImageModel[]`
  - `interface VideoModel { id: string; duration: number; estimateUsd: number; lastFrame: boolean }`, `VIDEO_MODELS: VideoModel[]`
  - `slug(id: string): string` — имя модели, пригодное для имени файла
  - `chosenImageModel(): ImageModel` — читает `out/chosen.json` (`{ "imageModel": "<id>" }`), бросает понятную ошибку, если файла нет
  - `out/prices.json` — `{ checkedAt, key: { usage, limit, limitRemaining }, images, videos }`

Эта задача денег не тратит: списки моделей открыты, запрос счётчика ключа бесплатен.

- [ ] **Step 1: Записать модели и их параметры**

`spike/art/src/models.ts`:

```ts
import { existsSync, readFileSync } from 'node:fs';
import { at } from './paths.js';

export interface ImageModel {
  id: string;
  /** Sent with every request to this model, so that all its images are made the same way. */
  params: { quality?: string; resolution?: string };
  /** Upper bound for one image with these parameters. */
  estimateUsd: number;
}

export const IMAGE_MODELS: ImageModel[] = [
  { id: 'openai/gpt-image-2', params: { quality: 'high' }, estimateUsd: 0.25 },
  { id: 'bytedance-seed/seedream-5-0-pro', params: { resolution: '1K' }, estimateUsd: 0.06 },
  { id: 'black-forest-labs/flux-3-image', params: { resolution: '1K' }, estimateUsd: 0.08 },
];

export interface VideoModel {
  id: string;
  /** Shortest clip the model makes, in seconds. */
  duration: number;
  estimateUsd: number;
  /** Whether the model accepts a last frame, which makes a clip return to its starting pose. */
  lastFrame: boolean;
}

export const VIDEO_MODELS: VideoModel[] = [
  { id: 'google/veo-3.1-lite', duration: 4, estimateUsd: 0.15, lastFrame: true },
  { id: 'alibaba/wan-3.0', duration: 3, estimateUsd: 0.35, lastFrame: false },
  { id: 'kwaivgi/kling-v3.0-std', duration: 3, estimateUsd: 0.3, lastFrame: true },
];

export const slug = (id: string): string => id.replace(/[^a-z0-9]+/gi, '-');

/** The image model the owner picked after the style comparison, with the parameters it was compared with. */
export function chosenImageModel(): ImageModel {
  const file = at('out', 'chosen.json');
  if (!existsSync(file)) throw new Error('out/chosen.json is missing: the style comparison has not been decided yet');
  const { imageModel } = JSON.parse(readFileSync(file, 'utf8')) as { imageModel: string };
  const model = IMAGE_MODELS.find((m) => m.id === imageModel);
  if (!model) throw new Error(`out/chosen.json names an unknown image model: ${imageModel}`);
  return model;
}
```

- [ ] **Step 2: Написать скрипт цен**

`spike/art/src/cli/prices.ts`:

```ts
import { mkdirSync, writeFileSync } from 'node:fs';
import { IMAGE_MODELS, VIDEO_MODELS } from '../models.js';
import { defaultDeps, keyUsage } from '../openrouter.js';
import { at } from '../paths.js';

async function getJson(url: string): Promise<any> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status} ${await res.text()}`);
  return res.json();
}

const images: Record<string, unknown> = {};
for (const { id } of IMAGE_MODELS) {
  const j = await getJson(`https://openrouter.ai/api/v1/images/models/${id}/endpoints`);
  const first = (j.endpoints ?? [])[0];
  if (!first) throw new Error(`no endpoints for ${id}`);
  images[id] = {
    provider: first.provider_name,
    pricing: first.pricing,
    aspect_ratio: first.supported_parameters?.aspect_ratio?.values ?? null,
    resolution: first.supported_parameters?.resolution?.values ?? null,
    quality: first.supported_parameters?.quality?.values ?? null,
    input_references: first.supported_parameters?.input_references ?? null,
  };
}

const all = (await getJson('https://openrouter.ai/api/v1/videos/models')).data as any[];
const videos: Record<string, unknown> = {};
for (const { id } of VIDEO_MODELS) {
  const m = all.find((x) => x.id === id);
  if (!m) throw new Error(`video model not listed: ${id}`);
  videos[id] = {
    durations: m.supported_durations,
    resolutions: m.supported_resolutions,
    aspect_ratios: m.supported_aspect_ratios,
    frame_images: m.supported_frame_images,
    pricing: m.pricing_skus,
  };
}

// The key's own counters: the number to compare the ledger with at the end.
const key = await keyUsage(defaultDeps());

mkdirSync(at('out'), { recursive: true });
writeFileSync(at('out', 'prices.json'), JSON.stringify({ checkedAt: new Date().toISOString(), key, images, videos }, null, 2) + '\n');
console.log(JSON.stringify({ key, images, videos }, null, 2));
```

- [ ] **Step 3: Запустить**

Run: `npm run prices`
Expected: напечатан JSON: счётчик ключа, цены и параметры шести моделей; создан `out/prices.json`.

Если модели нет в списке (ошибка `not listed` или `no endpoints`) — заменить её ближайшей из того же семейства в `src/models.ts` и в таблицах этого плана, записать замену для отчёта и запустить снова.

- [ ] **Step 4: Сверить параметры и раскладку с ценами**

По `out/prices.json` проверить для каждой модели картинок, что значение из `params` есть в списке допустимых (`quality` или `resolution`) и что `1:1`, `3:2` и `21:9` есть в `aspect_ratio`. Для каждой видео-модели — что длительность из `VIDEO_MODELS`, `720p` и `16:9` допустимы, и что `frame_images` соответствует полю `lastFrame`. Несовпадение исправить в `src/models.ts` (ближайшее допустимое значение).

Пересчитать таблицу «Раскладка бюджета»: цена за картинку × число картинок, цена за секунду × длительность × число роликов. Оценки `estimateUsd` должны быть не ниже фактических цен; если ниже — поднять. Если итог с запасом превышает 8,00 USD — убрать из раскладки самую дорогую видео-модель и записать это для отчёта.

- [ ] **Step 5: Показать раскладку автору — контрольная точка А**

Отправить автору:
- таблицу «Раскладка бюджета» с пересчитанными числами и итогом;
- текущий счётчик ключа (`usage`, `limit`, `limitRemaining`) без каких-либо частей самого ключа;
- совет: если у ключа нет предела (`limit` равен `null`), поставить на странице ключа OpenRouter предел 10 долларов — это страховка, которая не зависит от кода пробы;
- напоминание, что дальше будут ещё три остановки (таблица «Контрольные точки автора»).

**Не переходить к задаче 6, пока автор не ответил.** Задача 7 денег не тратит — её можно делать в ожидании ответа.

- [ ] **Step 6: Commit**

```bash
git add spike/art/src/models.ts spike/art/src/cli/prices.ts spike/art/out/prices.json
git commit -m "Add model table, price check and key usage snapshot"
```

---

### Task 6: Сравнение стилей и комплект статичных ассетов — контрольная точка Б

**Files:**
- Create: `spike/art/src/prompts.ts`, `spike/art/src/cli/args.ts`, `spike/art/src/cli/bakeoff.ts`, `spike/art/src/cli/assets.ts`
- Test: `spike/art/test/args.test.ts`
- Create: `spike/art/out/bakeoff/*.png`, `spike/art/out/assets/*.png`, `spike/art/out/chosen.json` (результаты)

**Interfaces:**
- Consumes: `defaultDeps`, `generateImage` из `src/openrouter.ts`; `toSprite`, `BackgroundNotKeyable` из `src/image.ts`; `IMAGE_MODELS`, `slug`, `chosenImageModel` из `src/models.ts`; `at` из `src/paths.ts`.
- Produces:
  - `LOOK`, `VIEW`, `ON_MAGENTA`, `SUBJECTS`, `PANEL`, `TEXTURES`; `sprite(subject)`, `flatArt(subject)`, `texture(subject)` — три способа собрать запрос: предмет на карте, плоская деталь интерфейса, плитка земли
  - `takes(argv?: string[]): (name: string) => number` — разбор `--take tower2=2,panel=3`
  - `out/bakeoff/<модель>-tower1.png`, `<модель>-soldier-side.png` и те же с `-raw` (до вырезания)
  - `out/chosen.json` — `{ "imageModel": "<id>" }`
  - `out/assets/tower1.png`, `tower2.png`, `tower3.png` — ширина 512
  - `out/assets/soldier-side.png`, `soldier-front.png`, `soldier-back.png` — высота 384
  - `out/assets/raw-soldier-side.png`, `raw-soldier-front.png`, `raw-soldier-back.png` — на пурпурном фоне, нужны задаче 8
  - `out/assets/panel.png` — ширина 512; `out/assets/grass.png`, `road.png` — 512×512; `grass-2x2.png`, `road-2x2.png` — четыре плитки рядом для проверки швов

**Требуется ответ автора в контрольной точке А.**

- [ ] **Step 1: Записать описания**

Описание вида (`LOOK`) идёт во все запросы; описание ракурса (`VIEW`) — только в предметы на карте: плитке земли и панели ракурс «три четверти» вреден.

`spike/art/src/prompts.ts`:

```ts
/** How everything looks. Used for sprites, textures and interface art alike. */
export const LOOK =
  'Stylized fantasy strategy game art with the look of a high-detail 3D render: rounded readable forms, ' +
  'rich materials, soft global illumination, warm palette, key light from the top-left. No text, no logo, no border.';

/** How objects standing on the map are seen. Not used for textures or interface art. */
export const VIEW =
  'Three-quarter front view from slightly above: the camera faces north and is tilted about 40 degrees down, ' +
  'so the front face and the top are both visible. Crisp clean silhouette. No ground, no cast shadow.';

export const ON_MAGENTA =
  'Centered, fully inside the frame with a margin, isolated on a perfectly flat, uniform, solid magenta (#FF00FF) ' +
  'background with no gradient, no texture, no floor and no shadow. Nothing in the subject is magenta, pink or purple.';

export const SUBJECTS = {
  tower1:
    'A single small archer watchtower, level 1 of 3: rough timber frame on a low fieldstone base, shingled roof, one arrow slit.',
  tower2:
    'The same watchtower upgraded to level 2 of 3: taller, dressed stone walls, timber hoarding at the top, a small red banner. Same camera, same scale, same footprint.',
  tower3:
    'The same watchtower upgraded to level 3 of 3: tall fortified stone tower, iron-bound battlements, a ballista on the roof platform, two red banners. Same camera, same scale, same footprint.',
  soldierSide:
    'A single foot soldier with a spear and a round wooden shield, padded armour and a simple iron helmet, slightly chunky proportions for readability at small size. Full body, standing in a neutral pose, seen from the side, facing right.',
  soldierFront:
    'The same foot soldier, same armour, same colours, same proportions and same scale, facing the viewer. Full body, neutral standing pose.',
  soldierBack:
    'The same foot soldier, same armour, same colours, same proportions and same scale, seen from behind, facing away from the viewer. Full body, neutral standing pose.',
} as const;

export const PANEL =
  'A single game interface panel frame seen straight on, flat, no perspective: carved dark wood with brushed gold trim and small rivets, empty flat parchment centre, rounded corners.';

export const TEXTURES = {
  grass:
    'Seamless tileable texture seen straight from above: short meadow grass with a few tiny wildflowers, even lighting, no objects, no shadows, no horizon, edges that repeat without a visible seam.',
  road:
    'Seamless tileable texture seen straight from above: packed dirt road with small pebbles and faint cart ruts, even lighting, no objects, no shadows, edges that repeat without a visible seam.',
} as const;

export const sprite = (subject: string) => `${LOOK} ${VIEW} ${subject} ${ON_MAGENTA}`;
export const flatArt = (subject: string) => `${LOOK} ${subject} ${ON_MAGENTA}`;
export const texture = (subject: string) => `${LOOK} ${subject}`;
```

- [ ] **Step 2: Написать и проверить разбор `--take`**

`spike/art/test/args.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { takes } from '../src/cli/args.js';

describe('takes', () => {
  it('is 1 for everything when the flag is absent', () => {
    expect(takes(['node', 'x'])('tower2')).toBe(1);
  });

  it('reads the listed takes and leaves the rest at 1', () => {
    const take = takes(['node', 'x', '--take', 'tower2=2,panel=3']);
    expect([take('tower2'), take('panel'), take('grass')]).toEqual([2, 3, 1]);
  });

  it('rejects a malformed entry', () => {
    expect(() => takes(['node', 'x', '--take', 'tower2=zero'])).toThrow(/bad --take/);
    expect(() => takes(['node', 'x', '--take', 'tower2=0'])).toThrow(/bad --take/);
  });
});
```

Run: `npx vitest run test/args.test.ts`
Expected: FAIL, модуль `../src/cli/args.js` не найден.

`spike/art/src/cli/args.ts`:

```ts
/**
 * Reads `--take tower2=2,panel=3` from the command line. A higher take generates the asset again;
 * anything not listed is take 1.
 */
export function takes(argv: string[] = process.argv): (name: string) => number {
  const i = argv.indexOf('--take');
  const map = new Map<string, number>();
  if (i !== -1) {
    for (const pair of (argv[i + 1] ?? '').split(',').filter(Boolean)) {
      const [name, value] = pair.split('=');
      const n = Number(value);
      if (!name || !Number.isInteger(n) || n < 1) throw new Error(`bad --take entry: ${pair}`);
      map.set(name, n);
    }
  }
  return (name) => map.get(name) ?? 1;
}
```

Run: `npx vitest run test/args.test.ts`
Expected: PASS, 3 теста.

- [ ] **Step 3: Написать скрипт сравнения стилей**

`spike/art/src/cli/bakeoff.ts`:

```ts
import { copyFileSync, mkdirSync } from 'node:fs';
import { BackgroundNotKeyable, toSprite } from '../image.js';
import { IMAGE_MODELS, slug } from '../models.js';
import { defaultDeps, generateImage } from '../openrouter.js';
import { at } from '../paths.js';
import { SUBJECTS, sprite } from '../prompts.js';
import { takes } from './args.js';

const SHOTS = [
  { name: 'tower1', subject: SUBJECTS.tower1, size: { width: 512 } },
  { name: 'soldier-side', subject: SUBJECTS.soldierSide, size: { height: 384 } },
] as const;

const d = defaultDeps();
const take = takes();
mkdirSync(at('out', 'bakeoff'), { recursive: true });

for (const model of IMAGE_MODELS) {
  for (const shot of SHOTS) {
    const name = `${slug(model.id)}-${shot.name}`;
    try {
      const raw = await generateImage(
        d,
        `bakeoff-${name}`,
        { model: model.id, prompt: sprite(shot.subject), aspect_ratio: '1:1', ...model.params, take: take(name) },
        model.estimateUsd,
      );
      copyFileSync(raw.path, at('out', 'bakeoff', `${name}-raw.png`));
      const info = await toSprite(raw.path, at('out', 'bakeoff', `${name}.png`), shot.size);
      console.log(
        `${name}: ${info.w}x${info.h}, fills ${Math.round(info.heightShare * 100)}% of the frame height, ` +
          `centre off by ${Math.round(info.centreOffset * 100)}%, ${raw.cached ? 'cached' : raw.costUsd.toFixed(3) + ' USD'}`,
      );
    } catch (err) {
      const kind = err instanceof BackgroundNotKeyable ? 'ФОН НЕ ВЫРЕЗАЛСЯ' : 'ОШИБКА';
      console.log(`${name}: ${kind}: ${(err as Error).message}`);
    }
  }
}
```

- [ ] **Step 4: Запустить сравнение стилей**

Run: `npm run bakeoff`
Expected: шесть строк — по две на модель: размеры, доля высоты кадра, которую заняла фигура, смещение центра, цена. В `out/bakeoff/` по два файла на каждую удачную генерацию.

Что делать со строками-ошибками (каждая — про один ассет, остальные при этом сделаны):
- `ОШИБКА: POST /images: 400 …` с названием параметра — модель не принимает параметр. Убрать или заменить его в `IMAGE_MODELS` и запустить снова: отклонённый запрос не оплачен, готовые картинки возьмутся из кеша.
- `ФОН НЕ ВЫРЕЗАЛСЯ` — модель не дала ровный пурпурный фон. Один раз повторить: `npm run bakeoff -- --take <имя из строки>=2`. Если снова — записать для отчёта как свойство модели.
- `ОШИБКА: … 5xx` или обрыв связи — запустить снова без `--take`.

- [ ] **Step 5: Проверить результат глазами и показать автору — контрольная точка Б**

Открыть каждый файл из `out/bakeoff/` инструментом чтения изображений. Для каждой модели записать для отчёта:
- единый ли вид у башни и солдата; тот ли ракурс (видны и передняя грань, и верх);
- чисты ли края после вырезания: нет пурпурной каймы, нет «съеденных» частей, нет дыр в фигуре;
- запечена ли тень или земля, хотя просили без них;
- читается ли солдат, если уменьшить его до 60 пикселей в высоту (посмотреть уменьшенную копию: `npx tsx -e "import sharp from 'sharp'; await sharp(process.argv[1]).resize({height:60}).toFile('cache/small.png')" out/bakeoff/<файл>.png` и открыть `cache/small.png`);
- числа из вывода: доля высоты и смещение центра.

Отправить автору шесть вырезанных картинок (инструментом отправки файлов, если он доступен; иначе — приватной страницей-артефактом с шестью картинками) с короткой подписью к каждой модели и собственной рекомендацией. Сказать прямо: полный комплект будет сделан только на выбранной модели, остальные дальше не участвуют.

**Дождаться выбора автора.** Записать его:

```bash
echo '{ "imageModel": "<идентификатор выбранной модели>" }' > out/chosen.json
```

- [ ] **Step 6: Написать скрипт комплекта**

Башня первого уровня и солдат сбоку берутся из сравнения стилей и служат образцами для остальных: так уровни башни и ракурсы солдата остаются одним объектом.

`spike/art/src/cli/assets.ts`:

```ts
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { toSprite } from '../image.js';
import { chosenImageModel, slug } from '../models.js';
import { defaultDeps, generateImage } from '../openrouter.js';
import { at } from '../paths.js';
import { PANEL, SUBJECTS, TEXTURES, flatArt, sprite, texture } from '../prompts.js';
import { takes } from './args.js';

const model = chosenImageModel();
const d = defaultDeps();
const take = takes();
const out = (...p: string[]) => at('out', 'assets', ...p);
mkdirSync(out(), { recursive: true });

async function step(name: string, run: () => Promise<string>): Promise<void> {
  try {
    console.log(`${name}: ${await run()}`);
  } catch (err) {
    console.log(`${name}: ОШИБКА: ${(err as Error).message}`);
  }
}

// The two comparison images of the chosen model are reused as level 1 and as the side view.
const tower1Raw = at('out', 'bakeoff', `${slug(model.id)}-tower1-raw.png`);
const soldierRaw = at('out', 'bakeoff', `${slug(model.id)}-soldier-side-raw.png`);
for (const raw of [tower1Raw, soldierRaw]) {
  if (!existsSync(raw)) throw new Error(`${raw} is missing: run the style comparison for ${model.id} first`);
}
copyFileSync(tower1Raw, out('raw-tower1.png'));
copyFileSync(soldierRaw, out('raw-soldier-side.png'));
await step('tower1', async () => JSON.stringify(await toSprite(tower1Raw, out('tower1.png'), { width: 512 })));
await step('soldier-side', async () => JSON.stringify(await toSprite(soldierRaw, out('soldier-side.png'), { height: 384 })));

const withRef = [
  { name: 'tower2', subject: SUBJECTS.tower2, ref: tower1Raw, size: { width: 512 } },
  { name: 'tower3', subject: SUBJECTS.tower3, ref: tower1Raw, size: { width: 512 } },
  { name: 'soldier-front', subject: SUBJECTS.soldierFront, ref: soldierRaw, size: { height: 384 } },
  { name: 'soldier-back', subject: SUBJECTS.soldierBack, ref: soldierRaw, size: { height: 384 } },
] as const;

for (const item of withRef) {
  await step(item.name, async () => {
    const raw = await generateImage(
      d,
      `asset-${item.name}`,
      { model: model.id, prompt: sprite(item.subject), aspect_ratio: '1:1', ...model.params, refs: [item.ref], take: take(item.name) },
      model.estimateUsd,
    );
    copyFileSync(raw.path, out(`raw-${item.name}.png`));
    return JSON.stringify(await toSprite(raw.path, out(`${item.name}.png`), item.size));
  });
}

await step('panel', async () => {
  const raw = await generateImage(
    d,
    'asset-panel',
    { model: model.id, prompt: flatArt(PANEL), aspect_ratio: '3:2', ...model.params, take: take('panel') },
    model.estimateUsd,
  );
  return JSON.stringify(await toSprite(raw.path, out('panel.png'), { width: 512 }));
});

for (const [name, text] of Object.entries(TEXTURES)) {
  await step(name, async () => {
    const raw = await generateImage(
      d,
      `asset-${name}`,
      { model: model.id, prompt: texture(text), aspect_ratio: '1:1', ...model.params, take: take(name) },
      model.estimateUsd,
    );
    await sharp(raw.path).resize(512, 512).png().toFile(out(`${name}.png`));
    // Four copies side by side make a seam visible, if there is one.
    await sharp({ create: { width: 1024, height: 1024, channels: 4, background: '#000' } })
      .composite([0, 1, 2, 3].map((i) => ({ input: out(`${name}.png`), left: (i % 2) * 512, top: Math.floor(i / 2) * 512 })))
      .png()
      .toFile(out(`${name}-2x2.png`));
    return '512x512, tiled preview written';
  });
}
```

- [ ] **Step 7: Запустить комплект**

Run: `npm run assets`
Expected: по строке на каждый из девяти ассетов; файлы в `out/assets/`.

Строки-ошибки разбираются так же, как в шаге 4 (повтор — `npm run assets -- --take tower2=2`). Если выбранная модель не принимает образцы (ошибка 400 про `input_references`) — остановиться и сообщить автору: нужна либо другая модель из сравнения, либо отдельная модель для вариаций; не подменять модель молча.

- [ ] **Step 8: Проверить глазами**

Открыть каждый файл из `out/assets/`. Записать для отчёта:
- башня трёх уровней: один ли это объект, совпадают ли масштаб, ракурс и основание;
- солдат в трёх ракурсах: один ли это персонаж (цвета, пропорции, снаряжение);
- `grass-2x2.png` и `road-2x2.png`: видны ли швы на стыках четырёх плиток;
- панель: пригодна ли как рамка, пустая ли у неё середина.

Заметно неудачный ассет повторить один раз через `--take`.

- [ ] **Step 9: Commit**

```bash
git add spike/art/src spike/art/test/args.test.ts spike/art/out spike/art/ledger.json
git commit -m "Add style comparison and static asset set"
```

---

### Task 7: Страница-макет экрана боя

**Files:**
- Create: `spike/art/viewer/index.html`, `spike/art/src/cli/build-viewer.ts`, `spike/art/shots.sh`
- Test: `spike/art/test/viewer.test.ts`

**Interfaces:**
- Consumes: `out/assets/*.png`; `out/anim/<имя>.png` и `<имя>.json` (`SheetMeta`), когда они появятся в задаче 8; `at` из `src/paths.ts`.
- Produces: `viewer/dist/index.html` — один файл без внешних ссылок: все картинки вписаны внутрь. Его можно открыть с диска или опубликовать как приватный артефакт.

Что показывает страница:
- землю 26×15 клеток с дорогой, четыре башни трёх уровней, панель с текстом, восемь солдат, которые ходят по прямоугольнику — то есть вправо, к зрителю, влево и от зрителя;
- переключатели: число клеток по высоте (10, 11, 12, 14), источник ходьбы (по кнопке на каждый лист `walk-*` и «кодом»), два или четыре направления, рост юнита, «идут / бьют», «день / ночь», «на весь экран»;
- строку справа вверху, которая словами говорит, что сейчас на экране: какой лист, сколько кадров, а где листа нет — что показан один спрайт с движением кодом.

Третий способ анимации — один спрайт и движение кодом — живёт только здесь: покачивание и наклон делаются при отрисовке. Скорость привязана ко времени (2,1 клетки в секунду, как у копейщика в спеке), а не к частоте экрана: у OnePlus 13 она 120 Гц.

Страница пишется без `<html>`, `<head>` и `<body>`: при публикации артефакта они добавляются сами, а с диска браузер открывает и так.

- [ ] **Step 1: Написать падающий тест страницы**

Тест исполняет скрипт страницы на подставном холсте — быстро и без браузера. Он не судит о красоте, но ловит скрипт, который падает, — на телефоне автора это был бы пустой экран. Настоящий снимок в браузере делается в шаге 5.

`spike/art/test/viewer.test.ts`:

```ts
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { at } from '../src/paths.js';

/**
 * Runs the page's script against a stand-in canvas. It cannot judge how the page looks, but it catches
 * a script that throws, which on the owner's phone would show as an empty screen.
 */
function run(art: unknown, steps: number): { info: string; draws: number; buttons: string[]; settle(): Promise<void> } {
  const html = readFileSync(at('viewer', 'index.html'), 'utf8');
  const script = /<script>([\s\S]*)<\/script>/.exec(html)![1].replace('/*ART*/null', JSON.stringify(art));
  let draws = 0;
  const buttons: string[] = [];
  const element = () => {
    const el: any = { dataset: {}, classList: { toggle() {} }, append() {}, querySelectorAll: () => [], onclick: null };
    return el;
  };
  const context = new Proxy<any>({}, { get: (t, k) => (k in t ? t[k] : () => (k === 'drawImage' ? draws++ : 0)), set: (t, k, v) => ((t[k] = v), true) });
  const byId: Record<string, any> = { c: { getContext: () => context }, info: element(), bar: element() };
  const queue: ((now: number) => void)[] = [];
  const pending: (() => void)[] = [];
  const env = {
    document: {
      getElementById: (id: string) => byId[id],
      createElement: (tag: string) => {
        const el = element();
        if (tag === 'button') Object.defineProperty(el, 'textContent', { set: (v: string) => buttons.push(v) });
        return el;
      },
      documentElement: {},
    },
    innerWidth: 915,
    innerHeight: 412,
    devicePixelRatio: 3,
    performance: { now: () => 0 },
    addEventListener() {},
    requestAnimationFrame: (f: (now: number) => void) => queue.push(f),
    Image: class {
      width = 200;
      height = 384;
      onload: () => void = () => {};
      set src(_: string) {
        pending.push(() => this.onload());
      }
    },
  };
  new Function(...Object.keys(env), script)(...Object.values(env));
  return {
    get info() { return byId.info.textContent as string; },
    get draws() { return draws; },
    buttons,
    async settle() {
      for (let i = 0; i < 50; i++) { while (pending.length) pending.shift()!(); await Promise.resolve(); }
      for (let i = 1; i <= steps; i++) queue.shift()?.(i * 16);
    },
  };
}

const px = 'data:image/png;base64,AAAA';
const meta = { frameW: 300, frameH: 400, count: 8, fps: 12, figureH: 384 };

describe('viewer page script', () => {
  it('says so when it was opened unbuilt', () => {
    const page = run(null, 0);
    expect(page.info).toMatch(/npm run viewer/);
  });

  it('draws frames with only still images and offers motion by code only', async () => {
    const page = run({ images: { grass: px, road: px, tower1: px, 'soldier-side': px, panel: px }, sheets: {} }, 30);
    await page.settle();
    expect(page.draws).toBeGreaterThan(100);
    expect(page.buttons).toContain('кодом');
    expect(page.info).toMatch(/Ходьба вбок: один спрайт, движение кодом/);
  });

  it('offers every side walk sheet by name and reports the one on screen', async () => {
    const page = run(
      { images: { 'soldier-side': px }, sheets: { 'walk-veo': { src: px, meta }, 'walk-imagesheet': { src: px, meta }, 'walk-front': { src: px, meta }, attack: { src: px, meta } } },
      30,
    );
    await page.settle();
    expect(page.buttons).toEqual(expect.arrayContaining(['veo', 'imagesheet', 'кодом']));
    expect(page.buttons).not.toContain('front');
    expect(page.info).toMatch(/лист «walk-veo», 8 кадров, 12 к\/с/);
  });
});
```

Run: `npx vitest run test/viewer.test.ts`
Expected: FAIL, файла `viewer/index.html` нет.

- [ ] **Step 2: Написать страницу**

`spike/art/viewer/index.html`:

```html
<title>Проба арта</title>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">
<style>
  :root { --bg: #10131a; --ink: #f2ead8; --bar: rgba(16, 19, 26, 0.82); --on: #d9a441; --line: rgba(242, 234, 216, 0.25); }
  html, body { margin: 0; height: 100%; background: var(--bg); color: var(--ink); overflow: hidden; font: 13px/1.3 system-ui, sans-serif; }
  canvas { position: fixed; inset: 0; width: 100%; height: 100%; display: block; touch-action: none; }
  #info { position: fixed; right: 8px; top: 6px; max-width: 46%; text-align: right; background: var(--bar); padding: 4px 8px; border-radius: 6px; font-size: 11px; white-space: pre-line; pointer-events: none; }
  #bar { position: fixed; left: 0; right: 0; bottom: 0; display: flex; gap: 10px; padding: 6px 16px; background: var(--bar); overflow-x: auto; white-space: nowrap; }
  #bar span { display: flex; gap: 4px; align-items: center; }
  button { font: inherit; color: var(--ink); background: transparent; border: 1px solid var(--line); border-radius: 6px; padding: 6px 9px; }
  button.on { background: var(--on); border-color: var(--on); color: #1b1408; }
</style>
<canvas id="c"></canvas>
<div id="info"></div>
<div id="bar"></div>
<script>
const ART = /*ART*/null;
const COLS = 26, ROWS = 15, CELL_ASPECT = 64 / 48, SPEED = 2.1;
const canvas = document.getElementById('c'), ctx = canvas.getContext('2d');
const info = document.getElementById('info'), bar = document.getElementById('bar');

const images = {}, sheets = {};
function load(src) {
  return new Promise((resolve) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = () => resolve(null); img.src = src; });
}

const sideWalks = () => Object.keys(sheets).filter((n) => n.startsWith('walk-') && n !== 'walk-front' && n !== 'walk-back');
const state = { rows: 11, walk: 'code', dirs: 2, attack: false, night: false, unit: 1.25 };

function group(label, options, key) {
  const span = document.createElement('span');
  span.append(label);
  for (const [text, value] of options) {
    const b = document.createElement('button');
    b.textContent = text;
    b.onclick = () => { state[key] = value; render(); };
    b.dataset.key = key; b.dataset.value = JSON.stringify(value);
    span.append(b);
  }
  bar.append(span);
}
function render() {
  for (const b of bar.querySelectorAll('button[data-key]')) b.classList.toggle('on', JSON.stringify(state[b.dataset.key]) === b.dataset.value);
  describe();
}

// What is actually on screen, so that nobody judges one method while looking at another.
function describe() {
  const s = sheets[state.walk];
  const lines = [];
  lines.push(s ? `Ходьба вбок: лист «${state.walk}», ${s.meta.count} кадров, ${s.meta.fps} к/с` : 'Ходьба вбок: один спрайт, движение кодом');
  if (state.dirs === 4) {
    for (const [name, title] of [['front', 'к зрителю'], ['back', 'от зрителя']]) {
      const w = sheets['walk-' + name];
      lines.push(`Ходьба ${title}: ` + (s && w ? `лист «walk-${name}», ${w.meta.count} кадров` : images['soldier-' + name] ? 'один спрайт, движение кодом' : 'спрайта нет, показан вид сбоку'));
    }
  } else lines.push('Вверх и вниз: вид сбоку');
  if (state.attack) lines.push(sheets.attack && s ? `Удар: лист «attack», ${sheets.attack.meta.count} кадров` : 'Удар: один спрайт, выпад кодом');
  const g = geometry();
  lines.push(`Клетка ${Math.round(g.cw)}×${Math.round(g.ch)} точек, плотность экрана ${devicePixelRatio.toFixed(2)}`);
  info.textContent = lines.join('\n');
}

function geometry() {
  const w = innerWidth, h = innerHeight;
  const ch = h / state.rows, cw = ch * CELL_ASPECT;
  // The camera looks at the middle of the land and never shows what is beyond its edge, unless the screen is wider than the land.
  const ox = Math.round(Math.min(0, Math.max(w - COLS * cw, w / 2 - (COLS / 2) * cw)) + Math.max(0, (w - COLS * cw) / 2));
  const oy = Math.round(Math.min(0, Math.max(h - ROWS * ch, h / 2 - (ROWS / 2) * ch)));
  return { w, h, cw, ch, ox, oy };
}

function resize() {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  describe();
}

function tile(img, g, x0, y0, x1, y1, cellsPerTile) {
  if (!img) return;
  const tw = cellsPerTile * g.cw, th = cellsPerTile * g.ch;
  for (let y = y0; y < y1; y += cellsPerTile) {
    for (let x = x0; x < x1; x += cellsPerTile) {
      const px = Math.round(g.ox + x * g.cw), py = Math.round(g.oy + y * g.ch);
      // Sizes come from rounded edges, so neighbouring tiles never leave a gap.
      ctx.drawImage(img, px, py, Math.round(g.ox + x * g.cw + tw) - px, Math.round(g.oy + y * g.ch + th) - py);
    }
  }
}

function shadow(x, y, rx, ry) {
  ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
}

// The soldiers walk around a rectangle, so every direction is seen: right, toward the viewer, left, away.
const LOOP = [[6, 7.9], [20, 7.9], [20, 11.4], [6, 11.4]];
const LEGS = LOOP.map((p, i) => { const q = LOOP[(i + 1) % 4]; return { p, q, len: Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1]) }; });
const TOTAL = LEGS.reduce((sum, l) => sum + l.len, 0);
function along(d) {
  d = ((d % TOTAL) + TOTAL) % TOTAL;
  for (const [i, l] of LEGS.entries()) {
    if (d <= l.len) { const k = d / l.len; return { x: l.p[0] + (l.q[0] - l.p[0]) * k, y: l.p[1] + (l.q[1] - l.p[1]) * k, dir: ['right', 'front', 'left', 'back'][i] }; }
    d -= l.len;
  }
}

function drawSoldier(g, pos, t, phase) {
  const x = g.ox + pos.x * g.cw, y = g.oy + pos.y * g.ch, height = state.unit * g.ch;
  shadow(x, y, height * 0.26, height * 0.09);
  const sideSheet = sheets[state.walk];
  let sheet = null, still = images['soldier-side'], flip = pos.dir === 'left';
  if (state.attack) { sheet = sideSheet ? sheets.attack : null; flip = false; }
  else if (state.dirs === 4 && (pos.dir === 'front' || pos.dir === 'back')) {
    sheet = sideSheet ? sheets['walk-' + pos.dir] : null;
    still = images['soldier-' + pos.dir] || still;
  } else {
    sheet = sideSheet;
    // With two directions a soldier walking up or down keeps facing the way the lane runs.
    if (pos.dir === 'front') flip = true;
  }
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  if (flip) ctx.scale(-1, 1);
  if (sheet) {
    const m = sheet.meta, k = height / m.figureH;
    const frame = Math.floor((t + phase) * m.fps) % m.count;
    ctx.drawImage(sheet.img, frame * m.frameW, 0, m.frameW, m.frameH, -m.frameW * k / 2, -m.frameH * k, m.frameW * k, m.frameH * k);
  } else if (still) {
    const k = height / still.height, step = (t + phase) * 9;
    if (state.attack) ctx.translate(Math.max(0, Math.sin(step * 0.7)) * height * 0.18, 0);
    else { ctx.translate(0, -Math.abs(Math.sin(step)) * height * 0.05); ctx.rotate(Math.sin(step) * 0.05); }
    ctx.drawImage(still, -still.width * k / 2, -still.height * k, still.width * k, still.height * k);
  }
  ctx.restore();
}

let last = performance.now(), walked = 0, clock = 0;
function frame(now) {
  // Movement is tied to time, not to the display rate: 2.1 cells per second on a 60 and on a 120 Hz screen.
  const dt = Math.min(0.1, (now - last) / 1000); last = now; clock += dt;
  if (!state.attack) walked += SPEED * dt;
  const g = geometry();
  ctx.clearRect(0, 0, g.w, g.h);
  tile(images.grass, g, 0, 0, COLS, ROWS, 4);
  tile(images.road, g, 0, 7, COLS, 9, 2);

  const things = [];
  [[9, 5, 'tower1'], [12, 5, 'tower2'], [15, 5, 'tower3'], [17, 9, 'tower3']].forEach(([cx, cy, name]) => {
    const img = images[name];
    if (!img) return;
    things.push({ y: cy + 1, draw() {
      const w = 1.3 * g.cw, h = w * img.height / img.width, x = g.ox + (cx + 0.5) * g.cw, y = g.oy + (cy + 0.9) * g.ch;
      shadow(x, y - g.ch * 0.1, w * 0.42, g.ch * 0.22);
      ctx.drawImage(img, Math.round(x - w / 2), Math.round(y - h), Math.round(w), Math.round(h));
    } });
  });
  for (let i = 0; i < 8; i++) {
    const pos = along(walked + i * (TOTAL / 8));
    things.push({ y: pos.y, draw: () => drawSoldier(g, pos, clock, i * 0.137) });
  }
  // Whatever stands lower on the screen is drawn later and covers what is behind it.
  things.sort((a, b) => a.y - b.y).forEach((o) => o.draw());

  if (state.night) {
    ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = '#5a6aa8'; ctx.fillRect(0, 0, g.w, g.h);
    ctx.globalCompositeOperation = 'source-over';
  }
  if (images.panel) {
    const w = 190, h = w * images.panel.height / images.panel.width;
    ctx.drawImage(images.panel, 16, 8, w, h);
    ctx.fillStyle = '#3a2a12'; ctx.font = '600 15px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('День 3 · Золото 12', 16 + w / 2, 8 + h / 2);
  }
  requestAnimationFrame(frame);
}

async function start() {
  if (!ART) { info.textContent = 'Страница не собрана: выполните npm run viewer и откройте viewer/dist/index.html'; return; }
  for (const [name, src] of Object.entries(ART.images)) { const img = await load(src); if (img) images[name] = img; }
  for (const [name, s] of Object.entries(ART.sheets)) { const img = await load(s.src); if (img) sheets[name] = { img, meta: s.meta }; }
  if (sideWalks().length) state.walk = sideWalks()[0];

  group('Клеток по высоте', [10, 11, 12, 14].map((n) => [String(n), n]), 'rows');
  group('Ходьба', [...sideWalks().map((n) => [n.replace(/^walk-/, ''), n]), ['кодом', 'code']], 'walk');
  group('Направления', [['2', 2], ['4', 4]], 'dirs');
  group('Рост юнита', [['1,0', 1], ['1,25', 1.25], ['1,5', 1.5]], 'unit');
  group('', [['идут', false], ['бьют', true]], 'attack');
  group('', [['день', false], ['ночь', true]], 'night');
  const full = document.createElement('button');
  full.textContent = 'на весь экран';
  full.onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {}));
  bar.append(full);

  addEventListener('resize', resize);
  resize(); render();
  requestAnimationFrame(frame);
}
start();
</script>
```

Run: `npx vitest run test/viewer.test.ts`
Expected: PASS, 3 теста.

- [ ] **Step 3: Написать сборку в один файл**

`spike/art/src/cli/build-viewer.ts`:

```ts
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { at } from '../paths.js';

/** Packs the mock-up page and everything it shows into one HTML file that needs no server. */
const png = (path: string) => `data:image/png;base64,${readFileSync(path).toString('base64')}`;

const images: Record<string, string> = {};
for (const name of ['grass', 'road', 'tower1', 'tower2', 'tower3', 'soldier-side', 'soldier-front', 'soldier-back', 'panel']) {
  const file = at('out', 'assets', `${name}.png`);
  if (existsSync(file)) images[name] = png(file);
}

const sheets: Record<string, { src: string; meta: unknown }> = {};
const animDir = at('out', 'anim');
for (const file of existsSync(animDir) ? readdirSync(animDir).filter((f) => f.endsWith('.json')).sort() : []) {
  const name = file.replace(/\.json$/, '');
  const image = at('out', 'anim', `${name}.png`);
  if (existsSync(image)) sheets[name] = { src: png(image), meta: JSON.parse(readFileSync(at('out', 'anim', file), 'utf8')) };
}

const MARK = '/*ART*/null';
const template = readFileSync(at('viewer', 'index.html'), 'utf8');
if (!template.includes(MARK)) throw new Error('viewer/index.html has no /*ART*/null marker');
mkdirSync(at('viewer', 'dist'), { recursive: true });
const html = template.replace(MARK, () => JSON.stringify({ images, sheets }));
writeFileSync(at('viewer', 'dist', 'index.html'), html);
console.log(`images: ${Object.keys(images).join(', ') || 'none'}`);
console.log(`sheets: ${Object.keys(sheets).join(', ') || 'none'}`);
console.log(`viewer/dist/index.html: ${(html.length / 1024 / 1024).toFixed(2)} MB`);
```

- [ ] **Step 4: Собрать и проверить**

Run: `npm run viewer`
Expected: три строки — список картинок, список листов, размер файла. До задачи 6 список картинок пуст («none»), это не ошибка; после неё — девять имён. Размер после задачи 8 должен остаться меньше 14 МБ; если больше — убрать из `out/anim` листы моделей, отвергнутых в контрольной точке В, и собрать снова.

Run: `npm test && npm run typecheck`
Expected: PASS, 60 тестов (7 + 20 + 14 + 13 + 3 + 3); проверка типов без ошибок.

- [ ] **Step 5: Снять страницу в браузере и посмотреть на неё**

`spike/art/shots.sh`:

```
#!/bin/sh
# Screenshots of the built mock-up at phone and laptop size, taken by Chromium inside the Playwright
# Docker image. The container has no network; it only sees viewer/dist.
set -e
cd "$(dirname "$0")"
IMAGE=mcr.microsoft.com/playwright:v1.63.0-noble
mkdir -p viewer/dist && chmod 777 viewer/dist
docker run --rm --network none -v "$PWD/viewer/dist:/w" "$IMAGE" sh -c '
  B=$(find /ms-playwright -type f -name chrome | head -1)
  for size in 915,412 1470,840; do
    "$B" --headless --no-sandbox --disable-gpu --hide-scrollbars --window-size=$size \
      --virtual-time-budget=2500 --screenshot=/w/shot-$size.png file:///w/index.html 2>/dev/null
  done
  ls /w'
```

```bash
chmod +x shots.sh && ./shots.sh
```

Expected: в `viewer/dist/` появились `shot-915,412.png` (телефон горизонтально) и `shot-1470,840.png` (макбук). Открыть оба инструментом чтения изображений и убедиться: земля и дорога закрывают весь экран без щелей, башни и солдаты стоят на земле, а не висят; панель и строка справа вверху читаются; кнопки внизу не перекрывают друг друга. До задачи 6 картинок ещё нет — на снимке будут только кнопки и строка; полноценная проверка повторяется в задаче 8 перед каждым показом автору.

Если Docker недоступен — пропустить шаг и сказать об этом автору при показе: тогда первым, кто увидит страницу, будет он.

- [ ] **Step 6: Commit**

```bash
git add spike/art/viewer/index.html spike/art/shots.sh spike/art/src/cli/build-viewer.ts spike/art/test/viewer.test.ts
git commit -m "Add battle screen mock-up page and single-file build"
```

---

### Task 8: Движение юнита тремя способами — контрольные точки В и Г

**Files:**
- Create: `spike/art/src/cli/anim.ts`
- Create: `spike/art/out/anim/*.png`, `spike/art/out/anim/*.json` (результаты)

**Interfaces:**
- Consumes: `defaultDeps`, `generateImage`, `generateVideo` из `src/openrouter.ts`; `loadKeyed`, `onFlatCanvas` из `src/image.ts`; `alignFrames`, `alignKeyed`, `bestLoop`, `extractFrames`, `packSheet`, `sliceFigures`, `tileSignature` из `src/video.ts`; `VIDEO_MODELS`, `chosenImageModel`, `slug` из `src/models.ts`; `takes` из `src/cli/args.ts`; `out/assets/raw-soldier-side.png`, `raw-soldier-front.png`, `raw-soldier-back.png`.
- Produces: листы кадров `out/anim/<имя>.png` и описания `out/anim/<имя>.json`:
  - `walk-<модель>` — ходьба в профиль, по листу на видео-модель
  - `walk-imagesheet` — ходьба в профиль, нарисованная генератором картинок
  - `attack`, `walk-front`, `walk-back` — на лучшей видео-модели

**Требуются задачи 6 и 7.**

- [ ] **Step 1: Написать скрипт движения**

Скрипт принимает режим: `probe`, `walk`, `sheet` или `more <идентификатор видео-модели>`. Первый кадр для видео — вырезанный солдат, заново положенный на чистый пурпурный холст 16:9: так фон первого кадра точно ровный, каким бы его ни нарисовала модель картинок. Для удара тот же кадр передаётся и последним (если модель это умеет), чтобы движение вернулось в исходную позу.

`spike/art/src/cli/anim.ts`:

```ts
import { mkdirSync } from 'node:fs';
import { loadKeyed, onFlatCanvas } from '../image.js';
import { VIDEO_MODELS, type VideoModel, chosenImageModel, slug } from '../models.js';
import { defaultDeps, generateImage, generateVideo } from '../openrouter.js';
import { at } from '../paths.js';
import { LOOK, ON_MAGENTA } from '../prompts.js';
import { alignFrames, alignKeyed, bestLoop, extractFrames, packSheet, sliceFigures, tileSignature } from '../video.js';
import { takes } from './args.js';

const FPS = 12;
/** Height of the standing figure in every sheet, matching the still sprites. */
const FIGURE_H = 384;
const STATIC =
  'The camera is completely static: no pan, no zoom, no cut. The background stays a perfectly flat solid magenta ' +
  'the whole time, with no floor and no shadow. Nothing else appears in the frame.';
const MOTION = {
  walk: `The soldier walks in place in a steady, even, looping walk cycle, facing right, never leaving the centre of the frame. ${STATIC}`,
  attack: `The soldier thrusts the spear forward once in a sharp stab and returns to the same neutral standing pose, staying in the centre of the frame. ${STATIC}`,
  walkFront: `The soldier walks in place toward the viewer in a steady, even, looping walk cycle, never leaving the centre of the frame. ${STATIC}`,
  walkBack: `The soldier walks in place away from the viewer in a steady, even, looping walk cycle, never leaving the centre of the frame. ${STATIC}`,
};

const d = defaultDeps();
const take = takes();
const asset = (name: string) => at('out', 'assets', name);
mkdirSync(at('out', 'anim'), { recursive: true });
mkdirSync(at('cache', 'frames'), { recursive: true });

/** Generates one clip and turns it into a sheet in out/anim. `loop` picks the looping part; otherwise all frames are kept. */
async function clip(name: string, m: VideoModel, raw: string, prompt: string, opts: { loop: boolean; returnToPose: boolean }): Promise<void> {
  const first = at('cache', 'frames', `${name}-first.png`);
  await onFlatCanvas(raw, first, 16 / 9, 1280);
  const video = await generateVideo(
    d,
    name,
    {
      model: m.id, prompt, duration: m.duration, resolution: '720p', aspect_ratio: '16:9', firstFrame: first,
      lastFrame: opts.returnToPose && m.lastFrame ? first : undefined, take: take(name),
    },
    m.estimateUsd,
  );
  console.log(`${name}: clip ${video.cached ? 'from cache' : 'cost ' + video.costUsd.toFixed(3) + ' USD'}`);
  const frames = await extractFrames(video.path, at('cache', 'frames', name), FPS);
  const aligned = await alignFrames(frames, FIGURE_H);
  let pick = { start: 0, end: aligned.tiles.length };
  if (opts.loop) {
    const loop = bestLoop(await Promise.all(aligned.tiles.map(tileSignature)), 6, 18);
    pick = loop;
    console.log(`${name}: loop frames ${loop.start}..${loop.end - 1} of ${frames.length}, seam ${loop.relative.toFixed(2)} of a normal step (below 1 is smooth)`);
  }
  const meta = await packSheet(aligned, pick, at('out', 'anim', `${name}.png`), FPS);
  console.log(`${name}: sheet of ${meta.count} frames, ${meta.frameW}x${meta.frameH}`);
}

async function attempt(name: string, run: () => Promise<void>): Promise<void> {
  try {
    await run();
  } catch (err) {
    console.log(`${name}: ОШИБКА: ${(err as Error).message}`);
  }
}

const walkName = (m: VideoModel) => `walk-${slug(m.id)}`;
const side = asset('raw-soldier-side.png');
const mode = process.argv[2];

if (mode === 'probe') {
  // The cheapest call: tells whether a first frame may be sent as a data URL.
  const m = VIDEO_MODELS[0];
  await clip(walkName(m), m, side, MOTION.walk, { loop: true, returnToPose: false });
} else if (mode === 'walk') {
  for (const m of VIDEO_MODELS) {
    await attempt(walkName(m), () => clip(walkName(m), m, side, MOTION.walk, { loop: true, returnToPose: false }));
  }
} else if (mode === 'more') {
  const m = VIDEO_MODELS.find((x) => x.id === process.argv[3]);
  if (!m) throw new Error(`usage: anim more <video model id>; known: ${VIDEO_MODELS.map((x) => x.id).join(', ')}`);
  await attempt('attack', () => clip('attack', m, side, MOTION.attack, { loop: false, returnToPose: true }));
  await attempt('walk-front', () => clip('walk-front', m, asset('raw-soldier-front.png'), MOTION.walkFront, { loop: true, returnToPose: false }));
  await attempt('walk-back', () => clip('walk-back', m, asset('raw-soldier-back.png'), MOTION.walkBack, { loop: true, returnToPose: false }));
} else if (mode === 'sheet') {
  // Way 2: a row of frames drawn directly by the image model, with the soldier as a reference.
  const model = chosenImageModel();
  const prompt =
    `${LOOK} A sprite sheet: exactly six figures in one horizontal row with clear gaps between them, showing the same ` +
    `foot soldier from the reference in six consecutive phases of a walk cycle, seen from the side, facing right. ` +
    `Identical character, identical scale and identical ground level in every figure; only the legs, arms and spear move. ${ON_MAGENTA}`;
  await attempt('walk-imagesheet', async () => {
    const raw = await generateImage(
      d,
      'sheet-walk',
      { model: model.id, prompt, aspect_ratio: '21:9', ...model.params, refs: [side], take: take('walk-imagesheet') },
      model.estimateUsd,
    );
    const { img } = await loadKeyed(raw.path);
    const boxes = sliceFigures(img, 6);
    console.log(`walk-imagesheet: found ${boxes.length} figures of 6`);
    if (boxes.length < 4) throw new Error('too few separate figures to make a walk cycle');
    const aligned = await alignKeyed(boxes.map((box) => ({ img, box })), FIGURE_H);
    const meta = await packSheet(aligned, { start: 0, end: boxes.length }, at('out', 'anim', 'walk-imagesheet.png'), 8);
    console.log(`walk-imagesheet: sheet of ${meta.count} frames, ${meta.frameW}x${meta.frameH}`);
  });
} else {
  throw new Error('usage: anim probe | walk | sheet | more <video model id>   [--take name=2,...]');
}
```

Run: `npm run typecheck`
Expected: без ошибок.

- [ ] **Step 2: Проба — принимает ли видео картинку без публичной ссылки**

Run: `npm run anim -- probe`

Это один самый дешёвый ролик. Возможные исходы:

| Что напечатано | Что это значит | Что делать |
|---|---|---|
| `clip cost …`, `loop frames …`, `sheet of N frames …` | data URL принят, ролик обработан | перейти к шагу 3 |
| ошибка `POST /videos: 4xx …` | запрос отклонён, резерв снят, денег не списано | прочитать текст. Если дело в параметре (длительность, разрешение) — исправить в `VIDEO_MODELS` и повторить. Если дело в адресе картинки — всё равно перейти к шагу 3: другие модели могут принять |
| ошибка `video failed: …` (после принятия) | задание принято, но не выполнено; резерв остался по оценке | сверить счётчик (`npm run spend`); повторить один раз: `npm run anim -- probe --take walk-google-veo-3-1-lite=2` |
| ошибка `did not complete after 120 polls` | задание ещё готовится | запустить ту же команду снова: она продолжит ждать то же задание, без новой оплаты |
| ролик получен, затем `ОШИБКА`/исключение про фон или петлю | ролик оплачен и лежит в кеше; не удалась обработка | открыть несколько кадров из `cache/frames/walk-google-veo-3-1-lite/`; если модель не удержала ровный фон или персонаж ушёл из кадра — записать для отчёта как свойство модели; повторный запуск денег не стоит |

Если после шага 3 окажется, что **все три** видео-модели отклоняют data URL, — остановиться и сообщить автору: для способа «картинка → видео» первый кадр нужно выложить по публичной HTTPS-ссылке, а это публикация наружу — решение автора. Оставшиеся два способа (лист от генератора картинок и движение кодом) проверяются в любом случае.

- [ ] **Step 3: Ходьба на трёх видео-моделях**

Run: `npm run anim -- walk`
Expected: по группе строк на модель; уже сделанный ролик пробы берётся из кеша. Для каждой удачной модели — `out/anim/walk-<модель>.png` и `.json`. Ошибка одной модели не мешает остальным; исходы разбираются по таблице шага 2.

Записать для отчёта по каждой модели строку `seam … of a normal step`: меньше 1 — стык петли не заметнее обычного шага; заметно больше 1 — в петле будет рывок.

- [ ] **Step 4: Лист кадров от генератора картинок**

Run: `npm run anim -- sheet`
Expected: `walk-imagesheet: found N figures of 6` и `sheet of N frames …`; файл `out/anim/walk-imagesheet.png`.

Если фигур меньше четырёх или фон не вырезался — повторить один раз: `npm run anim -- sheet --take walk-imagesheet=2`. Если снова — записать для отчёта, что этим способом выбранная модель ходьбу не рисует.

- [ ] **Step 5: Посмотреть листы самому**

Открыть каждый `out/anim/walk-*.png` инструментом чтения изображений. Для каждого записать: тот же ли персонаж во всех кадрах и совпадает ли он со статичным спрайтом; одинаков ли размер фигуры; стоят ли ступни на одной линии; чисты ли края; есть ли в ходьбе чередование ног или фигура «плывёт».

Движение по листу оценить нельзя — его оценит автор на странице.

- [ ] **Step 6: Проверить, что ключ никуда не попал, и собрать страницу**

```bash
test -s /home/ubuntu/git/openrouter || { echo "файл ключа пуст или отсутствует: проверка не выполнена"; exit 2; }
npm run viewer
grep -rlF -f /home/ubuntu/git/openrouter . --exclude-dir=node_modules; echo "exit: $?"
./shots.sh
```

Expected: имён файлов не напечатано, `exit: 1`. Команда печатает только имена файлов, не сам ключ. Если напечатан хоть один файл — **ничего не публиковать**, остановиться и сообщить автору: ключ нужно отозвать.

Затем открыть оба снимка из `viewer/dist/` и убедиться, что страница выглядит как задумано (см. задачу 7, шаг 5). Снимки показывают один кадр; движение оценивает автор.

- [ ] **Step 7: Опубликовать страницу и показать автору — контрольная точка В**

Опубликовать `spike/art/viewer/dist/index.html` инструментом Artifact (значок — `castle`). Страница приватная: её видит только автор.

Отправить автору ссылку и попросить открыть её на OnePlus 13 горизонтально (кнопка «на весь экран») и на MacBook Air, затем ответить:
1. Какой способ ходьбы выглядит лучше всего — какая из кнопок в группе «Ходьба»? (Перечислить, какая кнопка что означает: видео-модели по именам, `imagesheet` — лист от генератора картинок, «кодом» — один спрайт.) Или ни один не годится?
2. Сколько клеток по высоте удобнее на телефоне: 10, 11 или 12? На макбуке 14 подходит?
3. Какой рост юнита лучше читается?
4. Устраивает ли вид в целом — башни, трава, дорога, панель, днём и ночью?

К вопросам приложить собственные наблюдения из шага 5 и рекомендацию.

**Дождаться ответа автора.** Если автор считает, что ни один способ не годится, — не тратить деньги на шаг 8, перейти к задаче 9 и записать в отчёт вывод спеки: нужен путь через 3D-модели.

- [ ] **Step 8: Удар и ходьба в двух других направлениях**

Только если автор выбрал видео-модель. Если выбран лист от генератора картинок или движение кодом, шаг пропускается: для четырёх направлений странице хватит статичных спрайтов спереди и сзади.

Run: `npm run anim -- more <идентификатор выбранной видео-модели>`
Expected: три группы строк; файлы `out/anim/attack.png`, `walk-front.png`, `walk-back.png` с описаниями. Исходы — по таблице шага 2.

Открыть три листа и записать наблюдения, как в шаге 5. Для удара отдельно: возвращается ли фигура в исходную позу.

- [ ] **Step 9: Пересобрать, опубликовать ту же страницу и показать автору — контрольная точка Г**

Повторить шаг 6 (проверка ключа и сборка), затем опубликовать тот же файл ещё раз — ссылка останется прежней.

Спросить автора:
1. Два направления (вверх и вниз юнит идёт боком) или четыре? Переключатель «Направления».
2. Годится ли удар? Переключатель «бьют».

**Дождаться ответа автора.**

- [ ] **Step 10: Commit**

```bash
git add spike/art/src/cli/anim.ts spike/art/out spike/art/ledger.json
git commit -m "Add unit motion trials: video models, image sheet, code motion"
```

---

### Task 9: Отчёт и оценка полного комплекта

**Files:**
- Create: `spike/art/src/cli/spend.ts`
- Create: `docs/superpowers/spikes/2026-10-02-art-spike-report.md`
- Modify: `docs/superpowers/specs/2026-10-02-game-concept-and-vertical-slice-design.md` (разделы 7.1, 8.1, 8.3, 9.4 — только если проба изменила решения)

**Interfaces:**
- Consumes: `spike/art/ledger.json`, `spike/art/out/prices.json`, записи наблюдений из задач 5–8, ответы автора в четырёх контрольных точках.

- [ ] **Step 1: Посчитать фактические расходы**

`spike/art/src/cli/spend.ts`:

```ts
import { existsSync, readFileSync } from 'node:fs';
import { loadLedger, spent } from '../ledger.js';
import { defaultDeps, keyUsage } from '../openrouter.js';
import { at } from '../paths.js';

const d = defaultDeps();
const ledger = loadLedger(d.ledgerPath, d.capUsd);

const byModel = new Map<string, { calls: number; usd: number; unsettled: number }>();
for (const e of ledger.entries) {
  const row = byModel.get(e.model) ?? { calls: 0, usd: 0, unsettled: 0 };
  row.calls += 1;
  row.usd += e.costUsd ?? e.estimateUsd;
  if (e.costUsd === null) row.unsettled += 1;
  byModel.set(e.model, row);
}
for (const [model, row] of byModel) {
  console.log(`${model}: ${row.calls} calls, ${row.usd.toFixed(3)} USD` + (row.unsettled ? `, ${row.unsettled} counted by estimate` : ''));
}
console.log(`ledger total: ${spent(ledger).toFixed(3)} USD of ${ledger.capUsd.toFixed(2)}`);

// The key's own counter is the truth; the ledger is our bookkeeping. They should agree to within the estimates.
const now = await keyUsage(d);
const pricesFile = at('out', 'prices.json');
const before = existsSync(pricesFile) ? (JSON.parse(readFileSync(pricesFile, 'utf8')).key?.usage ?? null) : null;
if (now.usage !== null && before !== null) {
  console.log(`key usage: ${before.toFixed(3)} at the start, ${now.usage.toFixed(3)} now, difference ${(now.usage - before).toFixed(3)} USD`);
} else {
  console.log('key usage: not available, compare with the OpenRouter activity page by hand');
}
```

Run: `npm run spend`
Expected: строка на модель, итог журнала не больше 9,00 и разница счётчика ключа с начала пробы. Итог журнала и разница счётчика должны совпадать с точностью до вызовов, посчитанных по оценке (`counted by estimate`). Если счётчик ключа вырос заметно больше, чем итог журнала, — записать расхождение в отчёт и сообщить автору.

- [ ] **Step 2: Оценить полный комплект арта**

Число ассетов по спеке (разделы 5.3, 6.1, 7.3):

| Что | Сколько | Расчёт |
|---|---|---|
| Здания | 57 картинок | 6 зданий × 3 варианта × 3 уровня + стена × 3 уровня |
| Свои юниты | 8 персонажей | король, лучник, арбалетчик, егерь, копейщик, щитоносец, рыцарь, ополченец |
| Враги | 7 персонажей | мародёр, гончая, латник, таран, Вожак, метатель, гарпия |
| Движения на персонажа | 3 | ходьба, удар, гибель |
| Направления | 2 или 4 | по ответу автора; рисуется 1 или 3 ракурса, остальные — отражением |
| Земля, интерфейс, эффекты | около 30 картинок | текстуры, панели, значки, снаряды |

Коэффициент повторов взять из самой пробы, а не с потолка: `k = число оплаченных генераций / число результатов, которые пошли в дело` — отдельно для картинок и для роликов (по журналу и по содержимому `out/`). Если `k` меньше 1,5 — взять 1,5.

Посчитать по фактическим ценам из журнала:
- картинки: `(57 + 15 × ракурсы + 30) × цена картинки × k`;
- движение, если выбрано видео: `15 × 3 × ракурсы × цена ролика × k`; если выбран лист от генератора картинок: `15 × 3 × ракурсы × цена картинки × k`; если движение кодом: 0.

Записать обе суммы и итог.

- [ ] **Step 3: Написать отчёт**

`docs/superpowers/spikes/2026-10-02-art-spike-report.md` со следующими разделами, заполненными фактами этой пробы:

```markdown
# Проба арта: отчёт

## Итог в трёх строках
## Решения автора (контрольные точки А–Г)
## Модели картинок: что получилось у каждой
## Статичный комплект: единство башни и солдата, швы плиток, панель
## Движение: три способа, по каждой модели — что получилось и число «стык петли»
## Размер клетки и рост юнита
## Расходы: по моделям, итог, сверка со счётчиком ключа
## Оценка полного комплекта
## Что не получилось и что осталось непроверенным
## Параметры для воспроизведения: модель, параметры запроса, тексты описаний
```

В разделе «Параметры для воспроизведения» записать идентификатор выбранной модели и её параметры из `src/models.ts` и сослаться на `src/prompts.ts`: по ним будет делаться весь остальной арт.

Если критерий «движение выглядит хорошо» не выполнен ни одним способом, в разделе «Итог» записать вывод спеки: нужен путь через 3D-модели, и привести то, что известно о его цене и сложности, пометив это как непроверенное.

- [ ] **Step 4: Обновить спеку, если решения изменились**

Если автор выбрал число клеток, отличное от 11 и 14, исправить его в разделах 7.1 и 9.4 спеки. Выбранный способ анимации вписать в раздел 8.3 одной фразой «Выбрано пробой: …» со ссылкой на отчёт. Выбранное число направлений — в раздел 8.1. Ничего другого в спеке не менять.

- [ ] **Step 5: Убедиться, что ключ не попал в репозиторий**

Run (из корня репозитория):

```bash
test -s /home/ubuntu/git/openrouter || { echo "файл ключа пуст или отсутствует: проверка не выполнена"; exit 2; }
git add -A
git grep --cached -l -F -f /home/ubuntu/git/openrouter; echo "git: $?"
grep -rlF -f /home/ubuntu/git/openrouter spike/art docs --exclude-dir=node_modules; echo "files: $?"
```

Expected: имён файлов не напечатано, `git: 1` и `files: 1`. Обе команды печатают только имена файлов. Если напечатан хоть один файл — не коммитить, остановиться и сообщить автору: ключ нужно отозвать.

- [ ] **Step 6: Commit**

```bash
git commit -m "Add art spike report"
```

Ветка `spike/art` после этого сливается в `main` целиком: код пробы остаётся в `spike/art/` как справка и в игру не подключается.
