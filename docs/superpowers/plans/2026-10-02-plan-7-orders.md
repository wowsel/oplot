# План 7: приказы отрядам — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Игрок расставляет отряды: приказ «держать точку», «за королём» и «к казарме»; место и режим отряда запоминаются, переживают утро и сохранение.

**Architecture:** Приказ — команда симуляции, как стройка и движение короля; она меняет запись отряда `state.squads[казарма]`: точку `post` и режим `mode`. Бойцы идут к точке сами — этому их научил план 6. В режиме «за королём» точка каждый шаг переносится к королю (`keepUp`). Сохранение получает список отрядов и вторую версию формата. Выбор отрядов на панели — дело интерфейса: команда несёт список казарм.

**Tech Stack:** TypeScript 7.0.2, Vitest 5.0.3, Node 24. Новых зависимостей нет.

**Spec:** `docs/superpowers/specs/2026-10-02-game-concept-and-vertical-slice-design.md` — раздел 4 («Отряды»: панель, три приказа, два состояния, место запоминается), 9.3 (команды), 9.6 (в сохранении — места и состояния отрядов).

Это седьмой план этапа 1а. Он выполняется после плана 6 (`2026-10-02-plan-6-squads.md`).

| План | Что делает |
|---|---|
| 1 | каркас, сутки, экономика, сохранение |
| 2 | механизм модификаторов |
| 3 | ночь: шаг, движение, враги, волны, журнал команд |
| 4 | король: движение, оружие, «Натиск», падение и возвращение; враги против людей |
| 5 | башни и Цитадель, снаряды |
| 6 | отряды казарм: бойцы на поле, ближний бой и стрельба, утро |
| 7 (этот) | приказы отрядам, отряды в сохранении |
| 8 | боты, прогон баланса, настройка чисел |

## Global Constraints

- Все ограничения планов 1–6 остаются в силе: `src/sim` импортирует только себя; состояние — простые данные; числа баланса — в `src/content`; никакой случайности, кроме `nextRandom`, и никаких часов.
- Пакеты ставятся только без установочных скриптов (`.npmrc` с `ignore-scripts=true`). Этот план ничего не ставит.
- Единственный способ приказать отряду — команды `squadHold`, `squadFollow`, `squadHome` через `applyCommand`; они попадают в журнал, и бой с ними воспроизводится. Отклонённая команда состояние не меняет.
- Формат сохранения — версия 2: добавлен список отрядов. Сохранения версии 1 не читаются: игра ещё не выпущена, сохранений у игроков нет.
- Бойцы по-прежнему не сохраняются: загруженный бой ставит их на места у сохранённых точек.
- Названия — свои; ничего из чужих игр.
- Работа ведётся в ветке `feat/orders`, созданной от `feat/squads`. Коммит после каждой задачи.

## Как устроены приказы

**Команды.** Каждая несёт список отрядов — имена точек их казарм. Список должен быть непустым, без повторов, и каждое имя должно быть точкой земли, у казармы на которой есть отряд; иначе отказ `unknown-squad`. Бойцы без казармы (ополчение этапа 3) приказам не подчиняются. Журнал хранит свою копию команды: список, с которым приказ отдан, можно менять после. Приказы принимаются днём и ночью; после конца боя — отказ `wrong-phase`.

- `squadHold { squads, x, y }` — держать точку. Точка должна быть там, где свой может стоять: в пределах земли, не на скале, воде или стоящем здании; иначе отказ `bad-point`. Точка на своей стене, на пустом месте под стройку или на руине принимается, но отряд встаёт в ближайшую к ней открытую клетку (из равноудалённых — ту, что ближе к замку): отряд, посланный в проход, стоит за стеной, а не в ней, и не делится надвое. Несколько отрядов, посланных в одну точку, встают рядом: первый — в самой точке, следующие — в 1,6 клетки от неё в стороны, в порядке списка. «Рядом» — значит туда можно дойти по прямой по открытой земле: место за скалой, изгородью или стеной не годится, и отряд берёт следующую сторону, а если нет ни одной — саму точку.
- `squadFollow { squads }` — за королём. Точка отряда привязывается к королю: 1,3 клетки к югу от него у первого следующего отряда, к северу у второго, 1,7 к востоку и к западу у третьего и четвёртого — в порядке казарм на земле; сторона, куда от короля не дойти по прямой, заменяется следующей. Король не оказывается внутри строя, пока вокруг него есть хоть одна свободная сторона. Пока король пал, точка остаётся там, где он пал; вернулся — отряд идёт к нему. Король ходит быстрее бойцов, поэтому боец следующего отряда, кроме врагов у точки, бьёт и того, кто оказался в 1,5 клетки от него самого (`followGuard`): отставший отряд не идёт сквозь врагов молча.
- `squadHome { squads }` — к казарме: точка возвращается на место у казармы (`defaultPost`: клинки — перед казармой, стрелки — за ней), режим — «держит место».

**Событие.** Каждый приказ даёт `squadOrdered { spotId, mode, x, y }` на каждый отряд — для звука и отметки на карте.

**Память.** Точка и режим живут в `state.squads` и не сбрасываются ни ночью, ни утром: утром павшие появляются у точки, которую отряду дали, а не у казармы.

**Здание на точке.** Приказ ставит точку только на открытую землю, где строить нельзя. Но точка может прийти из сохранения или остаться от короля, стоявшего на месте под стройку; если на ней оказалось здание — после стройки, починки, утром или при загрузке, — она переезжает в середину ближайшей свободной клетки (`settlePosts`).

**Сохранение.** В `SaveV2` — `squads: { spotId, mode, x, y }[]` по одному на отряд, в порядке точек земли. При загрузке запись отряда принимается только для казармы, у которой отряд есть; точка вне земли, неизвестный режим, повтор — отказ. Точка, где стоять уже нельзя, не отказ: она сдвигается. Казарма без записи получает точку у казармы.

**Отчёт для панели.** `squadReport(state, world, spotId)` — кто бойцы, сколько их в полном отряде и сколько живых, режим и дерётся ли отряд сейчас: всё, что спека показывает на значке отряда.

## Порядок систем на шаге

К порядку плана 6 добавляется одно: после движения (ночью — после учёта пути врагов, днём — после расталкивания) `keepUp` переносит точки следующих отрядов туда, куда пришёл король. Желания бойцов на этом шаге уже посчитаны по прежней точке; отставание на один шаг незаметно, зато точка в состоянии всегда соответствует положению короля.

## Решения и отступления от спеки

- **Выбор отряда — не состояние симуляции.** Спека описывает тапы по значкам и «выбор не снимается после приказа»; это состояние панели. Симуляция получает готовый список отрядов в команде, и журнал воспроизводит бой без панели.
- **«Тап по королю» и «тап по своей казарме»** — тоже разбор ввода: интерфейс превращает их в `squadFollow` и `squadHome`.
- **Несколько отрядов в одной точке раздвигаются.** Спека про «Все» говорит только «выбраны все отряды». Четыре отряда в одной точке стояли бы друг в друге: свои своих почти не расталкивают.
- **Режим «за королём» переживает утро и сохранение.** Спека говорит «место запоминается»; режим — часть того же приказа.
- **Приказ рыцарям** (этап 3: «приказам с панели не подчиняются») здесь не запрещается: рыцарей ещё нет. Запрет ляжет в `named` — одно место, где проверяется список отрядов.
- **Старые сохранения не читаются**, а не переводятся в новую версию: переводить нечего.
- **Точка на стене или месте под стройку подменяется ближайшей открытой клеткой**, а не отклоняется: проход — самое естественное место для отряда, и отказ на тап по нему раздражал бы. Событие `squadOrdered` несёт настоящую точку.
- **Следующие отряды меняются сторонами, когда к ним присоединяется ещё один**: стороны раздаются по порядку казарм на земле. Замечено ревью, оставлено как есть.
- **Точка, на которой построили здание, сдвигается молча**, без события: отряд сам переходит на новое место, и это видно.

## Review Focus

1. **Приказ отряду, которого нет:** казарма не построена, это не казарма, имя как у встроенного свойства объекта, пустой список, повтор, не список. Ожидание: отказ `unknown-squad`, состояние не меняется. Тесты — в задачах 1 и 2.
2. **Точка, где стоять нельзя:** не число, за краем земли, скала, вода, замок, башня, сама казарма. Ожидание: отказ `bad-point`. Своя стена и пустое место под стройку принимаются и подменяются ближайшей открытой клеткой. Тесты — в задаче 1.
3. **Точка в проходе, на месте под стройку, у скалы; здание на точке отряда.** Ожидание: приказ в проход ставит весь отряд за стеной; второй отряд не оказывается по другую сторону скалы; точка под построенным или починенным зданием сдвигается в ближайшую свободную клетку. Тесты — в задачах 1 и 3.
4. **Король пал, пока отряд идёт за ним; король у воды, скалы, изгороди; король убежал от отряда.** Ожидание: точка остаётся, где он пал, и отряд идёт к королю после возвращения; сторона за преградой заменяется другой; отставший боец бьёт врага, который рядом с ним. Тесты — в задаче 2.
5. **Испорченное сохранение:** нет списка отрядов, отряд башни, отряд непостроенной казармы, повтор, неизвестный режим, точка не число или вне земли, старая версия. Ожидание: `fromSave` возвращает `null` и не бросает. Тесты — в задаче 3.

## Структура файлов

```
src/sim/
  orders.ts     приказы отрядам, перенос точек за королём, сдвиг точек из-под зданий, отчёт для панели
  меняются: state.ts, squads.ts, movement.ts, commands.ts, night.ts, step.ts, save.ts, index.ts
tests/orders/
  orders.test.ts, follow.test.ts, save.test.ts
tests/squads/muster.test.ts, tests/sim/save.test.ts   правки из задач 1 и 3
```

---

### Task 1: «Держать точку» и «к казарме»

**Files:**
- Create: `src/sim/orders.ts`
- Modify: `src/sim/state.ts`, `src/sim/squads.ts`, `src/sim/movement.ts`, `src/sim/commands.ts`, `src/sim/night.ts`, `src/sim/index.ts`
- Modify (тест плана 6): `tests/squads/muster.test.ts`
- Test: `tests/orders/orders.test.ts`

**Interfaces:**
- Consumes (план 6): `SquadState`, `defaultPost(state, world, spotId)`, `soldiersOf`, `squadOf`, `muster(state, world)`; (планы 1–4) `buildingAt`, `frameOf`, `Frame.solidAlly`, `freeAllies`, `emit`, `Reject`.
- Produces (в `state.ts`): `type SquadMode = 'hold' | 'follow'`; `SquadState` — `{ post: Vec; mode: SquadMode }`; событие `{ type: 'squadOrdered'; spotId; mode; x; y }`.
- Produces (в `movement.ts`): `nearestFreeCell(world, frame, p: Vec): Vec | null` — середина ближайшей клетки, где свой может стоять; ею же теперь пользуется `freeAllies`.
- Produces (из `orders.ts`):
  - `holdAt(state, world, frame, spotIds: readonly string[], x, y): Reject | null`
  - `goHome(state, world, spotIds: readonly string[]): Reject | null`
  - `settlePosts(state, world, frame): void` — сдвинуть точки, на которых теперь здание
  - `interface SquadReport { unit: string; size: number; alive: number; mode: SquadMode; fighting: boolean }`, `squadReport(state, world, spotId): SquadReport | null`
- Produces (в `commands.ts`): команды `{ type: 'squadHold'; squads: string[]; x: number; y: number }` и `{ type: 'squadHome'; squads: string[] }`; причины отказа `'unknown-squad'`, `'bad-point'`.
- Меняется: `muster` заводит отряд в режиме `hold`; `squads.ts` экспортирует `isOpen(world, x, y)` — «открытая земля»; команды `build` и `repair` и утро перед сбором зовут `settlePosts`.

Режим `follow` объявлен в типе уже здесь, чтобы состояние не меняло форму в задаче 2; приказ, который его ставит, появится там.

- [ ] **Step 1: Создать ветку и написать падающий тест**

```bash
cd /home/ubuntu/git/thegame
git checkout feat/squads && git checkout -b feat/orders
mkdir -p tests/orders
```

`tests/orders/orders.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { squadReport } from '../../src/sim';
import { WORLD, at, battle, build, emptyNight, foe, nightWith, order, post, refused, run, squad } from '../squads/helpers';

const places = (x: number, y: number) => [[x - 0.35, y - 0.35], [x + 0.35, y - 0.35], [x - 0.35, y + 0.35], [x + 0.35, y + 0.35]];

describe('an order to hold a point', () => {
  it('moves the squad\'s post there, and the soldiers walk to it and stay', () => {
    const s = battle();
    build(s, ['BI1:spearmen']);
    s.events = [];
    order(s, { type: 'squadHold', squads: ['BI1'], x: 9.5, y: 9.5 });
    expect(s.squads.BI1).toEqual({ post: { x: 9.5, y: 9.5 }, mode: 'hold' });
    expect(s.events).toEqual([{ type: 'squadOrdered', spotId: 'BI1', mode: 'hold', x: 9.5, y: 9.5 }]);
    run(s, 6);
    expect(squad(s, 'BI1').map(at)).toEqual(places(9.5, 9.5));
  });

  it('is refused for squads that do not exist, for no squads and for a squad named twice', () => {
    const s = battle();
    build(s, ['BI1:spearmen', 'T1:arrowtower']);
    // Soldiers that belong to no barracks take no orders.
    s.squads.militia = { post: { x: 12.5, y: 10.5 }, mode: 'hold' };
    const before = JSON.stringify(s);
    for (const squads of [['BI2'], ['T1'], ['nowhere'], ['constructor'], ['militia'], [], ['BI1', 'BI1'], ['BI1', 'BI2']]) {
      refused(s, { type: 'squadHold', squads, x: 9.5, y: 9.5 }, 'unknown-squad');
      refused(s, { type: 'squadHome', squads }, 'unknown-squad');
    }
    refused(s, { type: 'squadHold', squads: 'BI1' as unknown as string[], x: 9.5, y: 9.5 }, 'unknown-squad');
    expect(JSON.stringify(s)).toBe(before);
  });

  it('is refused for a point where nobody can stand', () => {
    const s = battle();
    build(s, ['BI1:spearmen', 'T1:arrowtower']);
    const before = JSON.stringify(s);
    const bad: [number, number][] = [[NaN, 5], [5, Infinity], [-0.5, 5], [26.2, 5], [5, 15.5], [7.5, 4.5], [5.5, 14.5], [12.5, 7.5], [15.5, 5.5], [5.5, 9.5]];
    for (const [x, y] of bad) refused(s, { type: 'squadHold', squads: ['BI1'], x, y }, 'bad-point');
    expect(JSON.stringify(s)).toBe(before);
  });

  it('on a wall or on a spot for a building is taken for the open cell nearest to it, on the castle\'s side', () => {
    const s = battle();
    build(s, ['BI1:spearmen', 'W1:wall']);
    order(s, { type: 'squadHold', squads: ['BI1'], x: 7.5, y: 7.5 });    // the middle of the west pass
    expect(s.squads.BI1.post).toEqual({ x: 8.5, y: 7.5 });               // behind the wall, not in it
    run(s, 8);
    expect(squad(s, 'BI1').map(at)).toEqual(places(8.5, 7.5));           // the whole squad on one side
    order(s, { type: 'squadHold', squads: ['BI1'], x: 10.5, y: 9.5 });   // the spot of the tower T2, not built
    expect(s.squads.BI1.post).toEqual({ x: 11.5, y: 9.5 });
  });

  it('is refused once the battle is over', () => {
    const s = battle();
    build(s, ['BI1:spearmen']);
    s.phase = 'lost';
    refused(s, { type: 'squadHold', squads: ['BI1'], x: 9.5, y: 9.5 }, 'wrong-phase');
    refused(s, { type: 'squadHome', squads: ['BI1'] }, 'wrong-phase');
  });

  it('puts several squads side by side around the point, in the order they were named', () => {
    const s = battle();
    build(s, ['BI1:spearmen', 'BA2:bowmen', 'BI2:shieldbearers']);
    order(s, { type: 'squadHold', squads: ['BA2', 'BI1', 'BI2'], x: 10.5, y: 5.5 });
    expect([s.squads.BA2.post, s.squads.BI1.post, s.squads.BI2.post]).toEqual([{ x: 10.5, y: 5.5 }, { x: 12.1, y: 5.5 }, { x: 8.9, y: 5.5 }]);
  });

  it('never puts a squad across a rock, a hedge or a wall from the point: it takes another side', () => {
    const s = battle();
    build(s, ['BI1:spearmen', 'BA2:bowmen', 'W1:wall']);
    // East of the point is a rock: the second squad stands west of it.
    order(s, { type: 'squadHold', squads: ['BA2', 'BI1'], x: 5.9, y: 4.5 });
    expect(s.squads.BI1.post.x).toBeCloseTo(4.3);
    expect(s.squads.BI1.post.y).toBe(4.5);
    // East is the yard beyond the rocks, west is the barracks: the second squad stands south.
    order(s, { type: 'squadHold', squads: ['BA2', 'BI1'], x: 6.5, y: 9.5 });
    expect(s.squads.BI1.post.x).toBe(6.5);
    expect(s.squads.BI1.post.y).toBeCloseTo(11.1);
    // By the pass: east is beyond the wall.
    order(s, { type: 'squadHold', squads: ['BA2', 'BI1'], x: 6.5, y: 7.5 });
    expect(s.squads.BI1.post.x).toBeCloseTo(4.9);
  });

  it('holds by night too: the squad fights around its new post and leaves its old one alone', () => {
    const s = nightWith(['BI1:spearmen']);
    order(s, { type: 'squadHold', squads: ['BI1'], x: 4.5, y: 12.5 });
    run(s, 3);
    expect(squad(s, 'BI1').map(at)).toEqual(places(4.5, 12.5));
    const far = post(s, 'ram', 4.5, 7.5);                 // by the old post: 5 cells from the new one
    far.cooldown = 100000;
    run(s, 1);
    expect(squad(s, 'BI1').every((u) => u.soldier!.targetUnit === null)).toBe(true);
    const near = post(s, 'ram', 4.5, 10.5);
    near.cooldown = 100000;
    run(s, 1);
    expect(squad(s, 'BI1').every((u) => u.soldier!.targetUnit === near.id)).toBe(true);
  });

  it('is remembered: in the morning the fallen are back at the post the squad was given, not at the barracks', () => {
    const s = battle();
    build(s, ['BI1:spearmen']);
    order(s, { type: 'squadHold', squads: ['BI1'], x: 9.5, y: 9.5 });
    run(s, 6);
    emptyNight(s);
    squad(s, 'BI1')[1].hp = 0;
    s.spawns = [];
    foe(s, 'marauder', 'east', 1).hp = 0;
    run(s, 1 / 30);
    expect(s).toMatchObject({ phase: 'day', day: 2 });
    expect(s.squads.BI1).toEqual({ post: { x: 9.5, y: 9.5 }, mode: 'hold' });
    expect(squad(s, 'BI1').map(at)).toEqual(places(9.5, 9.5));
  });

  it('gives way to a building: a post that is built over or repaired over moves to the nearest open cell', () => {
    const s = battle();
    build(s, ['BI1:spearmen', 'R1:goldmine']);
    s.squads.BI1.post = { x: 10.5, y: 9.5 };                             // the spot of the tower T2, as an old save may have it
    build(s, ['T2:arrowtower']);
    expect(s.squads.BI1.post).toEqual({ x: 10.5, y: 8.5 });
    run(s, 8);
    expect(squad(s, 'BI1').map(at)).toEqual(places(10.5, 8.5));
    s.buildings.R1.ruined = true;
    s.buildings.R1.hp = 0;
    s.squads.BI1.post = { x: 2.5, y: 6.5 };                              // on the ruin of the mine
    order(s, { type: 'repair', spotId: 'R1' });
    expect(s.squads.BI1.post).toEqual({ x: 2.5, y: 5.5 });
  });
});

describe('an order to go back to the barracks', () => {
  it('returns the post to its place beside the barracks', () => {
    const s = battle();
    build(s, ['BI1:spearmen']);
    order(s, { type: 'squadHold', squads: ['BI1'], x: 9.5, y: 9.5 });
    s.events = [];
    order(s, { type: 'squadHome', squads: ['BI1'] });
    expect(s.squads.BI1).toEqual({ post: { x: 4.5, y: 8.5 }, mode: 'hold' });
    expect(s.events).toEqual([{ type: 'squadOrdered', spotId: 'BI1', mode: 'hold', x: 4.5, y: 8.5 }]);
  });
});

describe('the report on a squad', () => {
  it('says who its soldiers are, how many of them stand, and what the squad is doing', () => {
    const s = nightWith(['BI1:spearmen', 'T1:arrowtower']);
    expect(squadReport(s, WORLD, 'BI1')).toEqual({ unit: 'spearman', size: 4, alive: 4, mode: 'hold', fighting: false });
    squad(s, 'BI1')[0].hp = 0;
    const m = post(s, 'ram', 4.5, 7.0);
    m.cooldown = 100000;
    run(s, 0.5);
    expect(squadReport(s, WORLD, 'BI1')).toEqual({ unit: 'spearman', size: 4, alive: 3, mode: 'hold', fighting: true });
    expect(squadReport(s, WORLD, 'T1')).toBeNull();
    expect(squadReport(s, WORLD, 'BI2')).toBeNull();
    expect(squadReport(s, WORLD, 'constructor')).toBeNull();
  });
});
```

- [ ] **Step 2: Запустить и убедиться, что падает**

Run: `npx vitest run tests/orders/orders.test.ts`
Expected: FAIL: команды `squadHold` нет (ошибка типов и отказ `applyCommand`), `squadReport` не экспортируется.

- [ ] **Step 3: Состояние и общий поиск свободной клетки**

`src/sim/state.ts` целиком (у отряда появился режим; событие `squadOrdered`):

```ts
import type { BuildingKind, DamageType, Level, Side, Vec } from './defs';
import type { Json, Timer } from './mods/types';

export type Phase = 'day' | 'night' | 'won' | 'lost';

export interface BuildingState {
  spotId: string;
  kind: BuildingKind;
  /** The castle has no variant until it reaches level 2. */
  variantId: string | null;
  level: Level;
  hp: number;
  /** A ruin gives nothing and stays so until repaired for gold. */
  ruined: boolean;
  /** Set when the building falls during the current night; cleared in the morning. */
  destroyedTonight: boolean;
  /** Mornings counted by growth-type income (granary); it stops one past the cap of the current level. */
  growth: number;
}

/** What an enemy is doing: walking its lane, going for a target, or walking back to its lane. */
export type EnemyMode = 'lane' | 'chase' | 'return';

/** `stuckBest` before anything was measured. A plain number, so that the state survives JSON. */
export const NOT_MEASURED = 1e9;

/** What an enemy keeps in mind from step to step. */
export interface EnemyMind {
  /** Gate id of the lane the enemy belongs to. */
  lane: string;
  /** How far along the lane the enemy has got. */
  progress: number;
  /** Where across the lane the enemy walks: negative to the right of the middle, positive to the left. */
  offset: number;
  mode: EnemyMode;
  /** The building the enemy is going for or attacking. */
  targetSpot: string | null;
  /** The king or a soldier the enemy is going for or attacking. At most one of the two targets is set. */
  targetUnit: number | null;
  /** The last of the player's units to have hurt this enemy. */
  provokedBy: number | null;
  /** Buildings the enemy got stuck on the way to and will not go for again. */
  givenUp: string[];
  /** The nearest the enemy has been to its goal, and for how many steps it has not got nearer. */
  stuckBest: number;
  stuckTicks: number;
  /** Whether the first remedy, a fresh start from the lane, has been tried. */
  stuckRetried: boolean;
}

/** What a soldier of a barracks keeps in mind from step to step. */
export interface SoldierMind {
  /** Spot id of the barracks the soldier belongs to. */
  squad: string;
  /** The soldier's place in the squad, from 0. */
  slot: number;
  /** The enemy the soldier is going for or attacking. */
  targetUnit: number | null;
}

/** What the game keeps about the squad of a barracks besides its soldiers. */
export interface SquadState {
  /** The point the squad holds. While the squad follows the king, the point moves with him. */
  post: Vec;
  mode: SquadMode;
}

/** What a squad was last told: to hold its post, or to follow the king. */
export type SquadMode = 'hold' | 'follow';

/** The king's unit always has this id; enemies are numbered from 1, soldiers have negative ids. */
export const KING_ID = 0;

/** A unit thrown back: it moves by (dx, dy) on every step and cannot act until the effect runs out. */
export interface KnockbackEffect {
  kind: 'knockback';
  ticksLeft: number;
  dx: number;
  dy: number;
}

/** A unit in a rush: it cannot be hurt, and it passes through other units instead of pushing them. */
export interface RushEffect {
  kind: 'rush';
  ticksLeft: number;
}

/** Something that acts on a unit for a while. Slow-downs and burns come with the buildings that cause them. */
export type UnitEffect = KnockbackEffect | RushEffect;

/** What the game keeps about the king besides his unit. */
export interface KingState {
  /** Whether the king is on the field. While he is, his unit is in `units` under KING_ID. */
  onField: boolean;
  /** The direction the player holds; no longer than 1. */
  moveX: number;
  moveY: number;
  /** The way the king last moved or struck: a vector of length 1. */
  faceX: number;
  faceY: number;
  /** Steps until the ability is ready again. */
  abilityCooldown: number;
  /** The rush in progress: steps left, the move per step, the damage it deals, and whom it has hit already. */
  dash: { ticksLeft: number; dx: number; dy: number; damage: number; hit: number[] } | null;
  /** Steps until a fallen king returns; null while he is on the field, and when he does not return before the morning. */
  respawnTicks: number | null;
  /** What dealt the blow the king fell to; kept from the blow until his fall is announced. */
  felledBy: DamageSource | null;
}

export interface UnitState {
  /** Unique among the units on the field. Enemies are numbered from 1 every night; the king is KING_ID; soldiers have negative ids. */
  id: number;
  kind: string;
  side: Side;
  /** Position in cells. Cell (x, y) spans from (x, y) to (x + 1, y + 1). */
  x: number;
  y: number;
  hp: number;
  /** Fixed when the unit appears, after modifiers. */
  maxHp: number;
  speed: number;
  damage: number;
  /** Steps until the unit may attack again. */
  cooldown: number;
  /** Whether the unit stands at its target and strikes it; the view shows the swing. */
  attacking: boolean;
  effects: UnitEffect[];
  /** Null for a unit that is not an enemy. */
  enemy: EnemyMind | null;
  /** Null for a unit that is not a soldier of a barracks. */
  soldier: SoldierMind | null;
}

/** A shot in the air. It follows the enemy it was aimed at and lands where that enemy is, or was last seen. */
export interface ProjectileState {
  /** Unique among the shots of one night. */
  id: number;
  /** Who shot: the hits are credited to it. */
  source: DamageSource;
  x: number;
  y: number;
  targetId: number;
  /** Where the target was last seen. */
  toX: number;
  toY: number;
  /** Cells per step. */
  speed: number;
  damage: number;
  damageType: DamageType;
  /** Radius of the damage around the landing point; zero for a shot that hits its target alone. */
  splash: number;
}

/** One enemy waiting to come through a gate. */
export interface Spawn {
  atTick: number;
  gateId: string;
  enemy: string;
}

/** Who caused damage and how. At most one id is set; none means a cause outside the game, such as a test. */
export interface DamageSource {
  unitId?: number;
  spotId?: string;
  modId?: string;
  via: 'attack' | 'ability' | 'effect';
}

export type GameEvent =
  | { type: 'built'; spotId: string }
  | { type: 'upgraded'; spotId: string; level: Level }
  | { type: 'repaired'; spotId: string }
  | { type: 'buildingDestroyed'; spotId: string; source: DamageSource }
  | { type: 'income'; spotId: string; amount: number }
  | { type: 'unitSpawned'; unitId: number; kind: string; gateId: string }
  | { type: 'unitAttacked'; unitId: number; spotId: string }
  /** A unit dealt a blow to other units. */
  | { type: 'unitStruck'; unitId: number; targetIds: number[] }
  /** A squad was given an order: what it does now, and where its post is. */
  | { type: 'squadOrdered'; spotId: string; mode: SquadMode; x: number; y: number }
  /** A unit loosed a shot. */
  | { type: 'unitShot'; unitId: number; projectileId: number; targetId: number }
  | { type: 'buildingShot'; spotId: string; projectileId: number; targetId: number }
  /** A shot came down at (x, y) and hit these units. */
  | { type: 'projectileLanded'; projectileId: number; x: number; y: number; hitIds: number[] }
  | { type: 'abilityUsed'; unitId: number; ability: string; dirX: number; dirY: number }
  | { type: 'kingFell'; source: DamageSource }
  | { type: 'kingReturned' }
  /** A unit lost this much health. */
  | { type: 'unitHit'; unitId: number; amount: number; source: DamageSource }
  | { type: 'unitDied'; unitId: number; kind: string; x: number; y: number; source: DamageSource }
  /** An enemy was stuck and has been put back on its lane: where it stood and which building it gave up on. */
  | { type: 'unitUnstuck'; unitId: number; x: number; y: number; spotId: string | null }
  | { type: 'nightStarted'; day: number }
  | { type: 'nightEnded'; day: number; score: number }
  | { type: 'dayStarted'; day: number }
  | { type: 'battleEnded'; result: 'won' | 'lost' };

export interface Loadout {
  perks: string[];
  mutations: string[];
}

export interface GameState {
  landId: string;
  /** Seed of the whole battle. */
  seed: number;
  /** Current generator state. Reset from the battle seed and the day every morning and when a night starts. */
  rng: number;
  /** 1-based. Day N is followed by night N. */
  day: number;
  phase: Phase;
  gold: number;
  /** Keyed by spot id; the castle is under CASTLE_SPOT. Read it through buildingAt and buildingsInOrder. */
  buildings: Record<string, BuildingState>;
  /** One entry per survived night. */
  nightScores: number[];
  loadout: Loadout;
  /** Private state of perks and mutations, keyed by their id. */
  modState: Record<string, Json>;
  /** Countdowns started by modifiers during the night. Empty by day; not saved. */
  timers: Timer[];
  /** Simulation steps left in the day when a mutation limits it; null when the day is unlimited. */
  dayTicksLeft: number | null;
  /** Steps since the day or the night began. Not saved. */
  tick: number;
  /** Everyone on the field, in the order they appeared. Not saved. */
  units: UnitState[];
  nextUnitId: number;
  /** Enemies still to come tonight, soonest first. Not saved. */
  spawns: Spawn[];
  /** Squads by the spot id of their barracks. Their posts and modes are saved; the soldiers are not. */
  squads: Record<string, SquadState>;
  /** Shots in the air, oldest first. Empty by day; not saved. */
  projectiles: ProjectileState[];
  nextProjectileId: number;
  /** Steps until a building may shoot again, by spot id. Empty by day; not saved. */
  reload: Record<string, number>;
  /** Not saved: a loaded battle finds the king at his starting point. */
  king: KingState;
  /** Things that happened since the last drain. Not saved. */
  events: GameEvent[];
}

/** The one place where events are recorded. */
export function emit(state: GameState, event: GameEvent): void {
  state.events.push(event);
}

/** Returns the pending events and clears the list. */
export function drainEvents(state: GameState): GameEvent[] {
  const out = state.events;
  state.events = [];
  return out;
}
```

`src/sim/squads.ts` целиком (отряд заводится в режиме `hold`):

```ts
/**
 * Squads: the soldiers a barracks keeps. A squad has a post on the field; its soldiers stand around
 * the post, one to a slot, and are back in full number and health every morning.
 */
import { CASTLE_SPOT, type Vec } from './defs';
import { buildingAt, buildingsInOrder, variantOf } from './buildings';
import { project } from './geometry';
import { cellIndex } from './grid';
import { squadOf } from './rules';
import type { GameState, UnitState } from './state';
import { unitById } from './units';
import { cellsOf, centreOf, footprintOf, type World } from './world';

/** Where the soldiers of a squad stand around its post, slot by slot, in units of the spacing between them. */
const SLOTS: readonly Vec[] = [
  { x: -0.5, y: -0.5 }, { x: 0.5, y: -0.5 }, { x: -0.5, y: 0.5 }, { x: 0.5, y: 0.5 },
  { x: -1.5, y: 0 }, { x: 1.5, y: 0 }, { x: 0, y: -1.5 }, { x: 0, y: 1.5 },
];
/** The most soldiers a squad may ever have. */
export const SQUAD_SLOTS = SLOTS.length;

/**
 * The id of the soldier in a slot of a barracks' squad. Soldiers have negative ids, the same through
 * the whole battle: the king is 0 and the enemies are numbered from 1 every night. Ids below those of
 * the land's last spot are free for soldiers that belong to no barracks.
 */
export function soldierId(world: World, spotId: string, slot: number): number {
  const index = world.land.spots.findIndex((s) => s.id === spotId);
  if (index < 0 || !(slot >= 0 && slot < SQUAD_SLOTS)) throw new Error(`no soldier ${slot} at ${spotId}`);
  return -(1 + index * SQUAD_SLOTS + slot);
}

const openGround = new WeakMap<World, Uint8Array>();

/** The cells of a land where a soldier may be told to stand: no rock or water, and nothing may ever be built there. */
function open(world: World): Uint8Array {
  let cells = openGround.get(world);
  if (!cells) {
    const { grid, land } = world;
    cells = Uint8Array.from(grid.blocked, (v) => (v ? 0 : 1));
    for (const id of [...land.spots.map((s) => s.id), CASTLE_SPOT]) {
      for (const c of cellsOf(footprintOf(world, id)!)) cells[cellIndex(grid, c.x, c.y)] = 0;
    }
    openGround.set(world, cells);
  }
  return cells;
}

/** Whether a point lies on open ground: inside the land, not on rock or water, and not where something may be built. */
export function isOpen(world: World, x: number, y: number): boolean {
  const { w, h } = world.grid;
  const cx = Math.floor(x), cy = Math.floor(y);
  return cx >= 0 && cy >= 0 && cx < w && cy < h && open(world)[cy * w + cx] === 1;
}

/**
 * Where a squad stands until told otherwise: an open cell beside its barracks. Soldiers with blades
 * take the one nearest to a lane, to meet the enemy; soldiers who shoot take the one furthest from
 * every lane, to shoot from behind their barracks.
 */
export function defaultPost(state: GameState, world: World, spotId: string): Vec {
  const r = footprintOf(world, spotId)!;
  const b = buildingAt(state, spotId);
  const squad = b ? variantOf(world, b)?.squad : undefined;
  const shooters = squad !== undefined && world.content.units[squad.unit].attack.projectileSpeed !== undefined;
  let best = centreOf(r), bestScore = Infinity;
  for (let y = r.y - 1; y <= r.y + r.h; y += 1) {
    for (let x = r.x - 1; x <= r.x + r.w; x += 1) {
      if (!isOpen(world, x, y)) continue;
      const p = { x: x + 0.5, y: y + 0.5 };
      let d = Infinity;
      for (const lane of world.lanes.values()) d = Math.min(d, project(lane.track, p).distance);
      // Nearer is better for blades, further for shooters.
      const score = shooters ? -d : d;
      if (score < bestScore) { best = p; bestScore = score; }
    }
  }
  return best;
}

/**
 * Where the soldier of a slot stands. The places around the post are taken in their order, leaving
 * out those that are not open ground: a soldier is never told to stand where a wall may rise. With
 * fewer places than soldiers some share one, and with none everybody stands on the post.
 */
export function slotPoint(world: World, post: Vec, slot: number): Vec {
  const { squadSpacing } = world.content.combat;
  const places: Vec[] = [];
  for (const at of SLOTS) {
    const p = { x: post.x + at.x * squadSpacing, y: post.y + at.y * squadSpacing };
    if (isOpen(world, p.x, p.y)) places.push(p);
  }
  return places.length === 0 ? post : places[slot % places.length];
}

/** Puts the soldier of a slot on the field, at its place by the post, with nothing yet of its numbers. */
function enlist(state: GameState, world: World, spotId: string, slot: number, kind: string): UnitState {
  const at = slotPoint(world, state.squads[spotId].post, slot);
  const u: UnitState = {
    id: soldierId(world, spotId, slot), kind, side: 'ally', x: at.x, y: at.y, hp: 0, maxHp: 0, speed: 0, damage: 0,
    cooldown: 0, attacking: false, effects: [], enemy: null, soldier: { squad: spotId, slot, targetUnit: null },
  };
  state.units.push(u);
  return u;
}

/**
 * Brings every squad to full number and health, with the numbers its barracks gives it now. A soldier
 * still on the field stays where it is; one that is missing appears at its place by the post. A squad
 * whose barracks lies in ruins is off the field. Soldiers that belong to no barracks are left alone.
 */
export function muster(state: GameState, world: World): void {
  const present = new Set<number>();
  for (const b of buildingsInOrder(state, world)) {
    const squad = b.ruined ? null : squadOf(state, world, b);
    if (!squad) continue;
    state.squads[b.spotId] ??= { post: defaultPost(state, world, b.spotId), mode: 'hold' };
    for (let slot = 0; slot < Math.min(squad.size, SQUAD_SLOTS); slot += 1) {
      const id = soldierId(world, b.spotId, slot);
      present.add(id);
      const u = unitById(state, id) ?? enlist(state, world, b.spotId, slot, squad.unit.id);
      u.maxHp = squad.maxHp;
      u.hp = squad.maxHp;
      u.speed = squad.speed;
      u.damage = squad.damage;
      u.cooldown = 0;
      u.attacking = false;
      u.effects = [];
      u.soldier!.targetUnit = null;
    }
  }
  // Soldiers stand in the list of units in the order of their ids, whenever each of them came to the
  // field: a loaded battle then lists them exactly as the saved one did.
  const ofBarracks = (u: UnitState): boolean => u.soldier !== null && world.spots.has(u.soldier.squad);
  const soldiers = state.units.filter((u) => ofBarracks(u) && present.has(u.id)).sort((a, b) => b.id - a.id);
  let next = 0;
  state.units = state.units.filter((u) => !ofBarracks(u) || present.has(u.id)).map((u) => (ofBarracks(u) ? soldiers[next++] : u));
}

/** The soldiers of a squad on the field, by slot. */
export function soldiersOf(state: GameState, spotId: string): UnitState[] {
  return state.units.filter((u) => u.soldier?.squad === spotId).sort((a, b) => a.soldier!.slot - b.soldier!.slot);
}
```

`src/sim/movement.ts` целиком (`nearestFreeCell` вынесена из `freeAllies`):

```ts
import type { Side, Vec } from './defs';
import type { Frame } from './frame';
import { KING_ID, type GameState, type UnitState } from './state';
import { TICKS_PER_SECOND } from './time';
import { isRushing } from './units';
import type { World } from './world';
import type { Wish } from './enemies';

/** Whether a unit of this side may stand at the point. */
function free(world: World, frame: Frame, side: Side, x: number, y: number): boolean {
  const cx = Math.floor(x), cy = Math.floor(y);
  if (cx < 0 || cy < 0 || cx >= world.grid.w || cy >= world.grid.h) return false;
  return (side === 'ally' ? frame.solidAlly : frame.solid)[cy * world.grid.w + cx] === 0;
}

/** Whether a straight move to another cell is open; a move across a corner needs both cells beside it open. */
function open(world: World, frame: Frame, side: Side, x0: number, y0: number, x1: number, y1: number): boolean {
  if (!free(world, frame, side, x1, y1)) return false;
  if (Math.floor(x0) === Math.floor(x1) || Math.floor(y0) === Math.floor(y1)) return true;
  return free(world, frame, side, x1, y0) && free(world, frame, side, x0, y1);
}

/** Moves a unit by (dx, dy) as far as the ground allows: the whole way, or along one axis, or not at all. */
export function nudge(world: World, frame: Frame, u: UnitState, dx: number, dy: number): void {
  if (open(world, frame, u.side, u.x, u.y, u.x + dx, u.y + dy)) { u.x += dx; u.y += dy; }
  else if (dx !== 0 && free(world, frame, u.side, u.x + dx, u.y)) u.x += dx;
  else if (dy !== 0 && free(world, frame, u.side, u.x, u.y + dy)) u.y += dy;
}

/**
 * Moves each of the player's units that stands where it cannot — a building has just gone up under
 * it — to the middle of the nearest free cell.
 */
export function freeAllies(state: GameState, world: World, frame: Frame): void {
  for (const u of state.units) {
    if (u.side !== 'ally' || free(world, frame, 'ally', u.x, u.y)) continue;
    const at = nearestFreeCell(world, frame, u);
    if (at) { u.x = at.x; u.y = at.y; }
  }
}

/** The middle of the cell nearest to a point where the player's units can stand, if there is any. */
export function nearestFreeCell(world: World, frame: Frame, p: Vec): Vec | null {
  const { w } = world.grid;
  let best = -1, bestD = Infinity;
  for (let i = 0; i < frame.solidAlly.length; i += 1) {
    if (frame.solidAlly[i]) continue;
    const dx = (i % w) + 0.5 - p.x, dy = Math.floor(i / w) + 0.5 - p.y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { best = i; bestD = d; }
  }
  return best < 0 ? null : { x: (best % w) + 0.5, y: Math.floor(best / w) + 0.5 };
}

/** Walks every unit toward where it wants to be, at its own speed. */
export function walk(world: World, frame: Frame, units: readonly UnitState[], wishes: readonly Wish[]): void {
  units.forEach((u, i) => {
    const wish = wishes[i];
    if (!wish) return;
    const dx = wish.x - u.x, dy = wish.y - u.y;
    const d = Math.hypot(dx, dy);
    if (d === 0) return;
    const step = Math.min(u.speed / TICKS_PER_SECOND, d);
    nudge(world, frame, u, (dx / d) * step, (dy / d) * step);
  });
}

/**
 * Pushes overlapping units apart as circles, each by half of the overlap. Nobody is pushed into a wall
 * or a rock. A unit in a rush neither pushes nor is pushed: it goes through. The player's own units
 * push each other only lightly.
 */
export function separate(state: GameState, world: World, frame: Frame): void {
  const units = state.units;
  const radius = units.map((u) => world.content.units[u.kind].radius);
  const { allyPush } = world.content.combat;
  for (let i = 0; i < units.length; i += 1) {
    if (isRushing(units[i])) continue;
    for (let j = i + 1; j < units.length; j += 1) {
      const a = units[i], b = units[j];
      if (isRushing(b)) continue;
      const dx = b.x - a.x, dy = b.y - a.y;
      const reach = radius[i] + radius[j];
      if (Math.abs(dx) >= reach || Math.abs(dy) >= reach) continue;
      const d = Math.hypot(dx, dy);
      if (d >= reach) continue;
      // Two units on the very same spot are pushed apart sideways, the older one to the left.
      const nx = d === 0 ? 1 : dx / d, ny = d === 0 ? 0 : dy / d;
      // The player's own units give way to each other: one walks through the others, and they close up
      // again. And it is the soldiers who give way to the king, never he to them.
      const own = a.side === 'ally' && b.side === 'ally';
      const push = ((reach - d) / 2) * (own ? allyPush : 1);
      if (!(own && a.id === KING_ID)) nudge(world, frame, a, -nx * push, -ny * push);
      if (!(own && b.id === KING_ID)) nudge(world, frame, b, nx * push, ny * push);
    }
  }
}
```

- [ ] **Step 4: Приказы**

`src/sim/orders.ts`:

```ts
/**
 * Orders to squads: hold a point, go back to the barracks. An order changes where the squad's post
 * is; the soldiers get there by themselves.
 */
import type { Vec } from './defs';
import { buildingAt } from './buildings';
import type { Reject } from './commands';
import type { Frame } from './frame';
import { dist } from './geometry';
import { nearestFreeCell } from './movement';
import { squadOf } from './rules';
import { defaultPost, isOpen, soldiersOf } from './squads';
import { emit, type GameState, type SquadMode, type SquadState } from './state';
import type { World } from './world';

/** Where the posts of several squads sent to one point lie around it, squad by squad, in cells. */
const SPREAD: readonly Vec[] = [{ x: 0, y: 0 }, { x: 1.6, y: 0 }, { x: -1.6, y: 0 }, { x: 0, y: 1.6 }, { x: 0, y: -1.6 }];

/** Whether one of the player's units may stand at the point. */
function open(world: World, frame: Frame, x: number, y: number): boolean {
  const cx = Math.floor(x), cy = Math.floor(y);
  return cx >= 0 && cy >= 0 && cx < world.grid.w && cy < world.grid.h && frame.solidAlly[cy * world.grid.w + cx] === 0;
}

/** Whether the straight way from one point to another lies over open ground, once it has left the cell it starts in. */
function clearWay(world: World, from: Vec, to: Vec): boolean {
  const n = Math.max(1, Math.ceil(dist(from, to) / 0.25));
  for (let i = 1; i <= n; i += 1) {
    const x = from.x + ((to.x - from.x) * i) / n, y = from.y + ((to.y - from.y) * i) / n;
    if (Math.floor(x) === Math.floor(from.x) && Math.floor(y) === Math.floor(from.y)) continue;
    if (!isOpen(world, x, y)) return false;
  }
  return true;
}

/**
 * A place beside a point: the point shifted by the first of the offsets, tried from `first` on, that
 * can be walked to straight over open ground; the point itself when there is none. A place across a
 * rock, a hedge or a wall from the point is not beside it.
 */
function beside(world: World, p: Vec, offsets: readonly Vec[], first: number): Vec {
  for (let k = 0; k < offsets.length; k += 1) {
    const o = offsets[(first + k) % offsets.length];
    const q = { x: p.x + o.x, y: p.y + o.y };
    if (clearWay(world, p, q)) return q;
  }
  return { x: p.x, y: p.y };
}

/**
 * The middle of the open cell nearest to a point; of several as near, the one nearest to the castle.
 * A squad sent to a pass stands behind the wall, not in it.
 */
function nearestOpen(world: World, p: Vec): Vec | null {
  const { w, h } = world.grid;
  const c = world.land.castle;
  const castle = { x: c.x + c.w / 2, y: c.y + c.h / 2 };
  let best: Vec | null = null, bestD = Infinity, bestC = Infinity;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const q = { x: x + 0.5, y: y + 0.5 };
      if (!isOpen(world, q.x, q.y)) continue;
      const d = dist(p, q), toCastle = dist(castle, q);
      if (d < bestD - 1e-9 || (Math.abs(d - bestD) <= 1e-9 && toCastle < bestC)) { best = q; bestD = d; bestC = toCastle; }
    }
  }
  return best;
}

/**
 * The squads an order names, or the reason it is refused: every one must be the squad of a barracks,
 * and none may be named twice. Soldiers that belong to no barracks take no orders.
 */
function named(state: GameState, world: World, spotIds: unknown): SquadState[] | Reject {
  if (state.phase !== 'day' && state.phase !== 'night') return 'wrong-phase';
  if (!Array.isArray(spotIds) || spotIds.length === 0 || new Set(spotIds).size !== spotIds.length) return 'unknown-squad';
  const out: SquadState[] = [];
  for (const id of spotIds) {
    if (typeof id !== 'string' || !world.spots.has(id) || !Object.hasOwn(state.squads, id)) return 'unknown-squad';
    out.push(state.squads[id]);
  }
  return out;
}

function announce(state: GameState, spotIds: readonly string[]): void {
  for (const spotId of spotIds) {
    const s = state.squads[spotId];
    emit(state, { type: 'squadOrdered', spotId, mode: s.mode, x: s.post.x, y: s.post.y });
  }
}

/**
 * Sends squads to hold a point. A point on a wall or on a spot for a building is taken for the open
 * cell nearest to it. Several squads sent together stand side by side around the point.
 */
export function holdAt(state: GameState, world: World, frame: Frame, spotIds: readonly string[], x: number, y: number): Reject | null {
  const squads = named(state, world, spotIds);
  if (typeof squads === 'string') return squads;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !open(world, frame, x, y)) return 'bad-point';
  const point = isOpen(world, x, y) ? { x, y } : nearestOpen(world, { x, y });
  if (!point) return 'bad-point';
  squads.forEach((s, i) => {
    s.mode = 'hold';
    s.post = beside(world, point, SPREAD, i % SPREAD.length);
  });
  announce(state, spotIds);
  return null;
}

/** Sends squads back to their barracks. */
export function goHome(state: GameState, world: World, spotIds: readonly string[]): Reject | null {
  const squads = named(state, world, spotIds);
  if (typeof squads === 'string') return squads;
  squads.forEach((s, i) => {
    s.mode = 'hold';
    s.post = defaultPost(state, world, spotIds[i]);
  });
  announce(state, spotIds);
  return null;
}

/** Moves a post that a building now stands on to the middle of the nearest open cell. */
export function settlePosts(state: GameState, world: World, frame: Frame): void {
  for (const s of Object.values(state.squads)) {
    if (!open(world, frame, s.post.x, s.post.y)) s.post = nearestFreeCell(world, frame, s.post) ?? s.post;
  }
}

/** What the squad panel shows about a squad. */
export interface SquadReport {
  /** The kind of its soldiers. */
  unit: string;
  /** How many soldiers it has when whole, and how many stand now. */
  size: number;
  alive: number;
  mode: SquadMode;
  /** Whether any of its soldiers has an enemy to deal with. */
  fighting: boolean;
}

/** The report on the squad of a barracks, or null when the barracks has no squad on the field. */
export function squadReport(state: GameState, world: World, spotId: string): SquadReport | null {
  const b = buildingAt(state, spotId);
  const squad = b && !b.ruined ? squadOf(state, world, b) : null;
  if (!squad || !Object.hasOwn(state.squads, spotId)) return null;
  const soldiers = soldiersOf(state, spotId);
  return {
    unit: squad.unit.id,
    size: squad.size,
    alive: soldiers.length,
    mode: state.squads[spotId].mode,
    fighting: soldiers.some((u) => u.soldier!.targetUnit !== null),
  };
}
```

`src/sim/commands.ts` целиком (команды `squadHold` и `squadHome`, причины `unknown-squad` и `bad-point`; стройка сдвигает точки отрядов):

```ts
import { CASTLE_SPOT, type Level } from './defs';
import { buildingAt } from './buildings';
import { setKingMove, useAbility } from './king';
import { frameOf } from './frame';
import { startNight } from './night';
import { goHome, holdAt, settlePosts } from './orders';
import { allowedVariants, price, refillHp, repairCost } from './rules';
import { muster } from './squads';
import { emit, type GameState } from './state';
import type { World } from './world';

export type Command =
  | { type: 'build'; spotId: string; variantId: string }
  /** `variantId` is given only for the castle's upgrade to level 2, which is when it picks its variant. */
  | { type: 'upgrade'; spotId: string; variantId?: string }
  | { type: 'repair'; spotId: string }
  | { type: 'startNight' }
  /** The direction the player holds for the king, no longer than 1; (0, 0) stops him. By day and by night. */
  | { type: 'move'; x: number; y: number }
  /** The king's ability. Only by night. */
  | { type: 'ability' }
  /** Orders to squads, named by the spot ids of their barracks. By day and by night. */
  | { type: 'squadHold'; squads: string[]; x: number; y: number }
  | { type: 'squadHome'; squads: string[] };

export type Reject =
  | 'wrong-phase'
  | 'unknown-spot'
  | 'occupied'
  | 'unknown-variant'
  | 'not-built'
  | 'max-level'
  | 'castle-level'
  | 'needs-variant'
  | 'variant-fixed'
  | 'ruined'
  | 'not-ruined'
  | 'no-gold'
  | 'bad-direction'
  | 'king-down'
  | 'not-ready'
  | 'unknown-squad'
  | 'bad-point';

export type CommandResult = { ok: true } | { ok: false; reason: Reject };

const no = (reason: Reject): CommandResult => ({ ok: false, reason });
const yes: CommandResult = { ok: true };
const result = (reject: Reject | null): CommandResult => (reject === null ? yes : no(reject));

/**
 * The only way to change the game from outside. A rejected command leaves the state untouched.
 * Each command checks the phase it needs itself: commands of later plans are valid at night.
 */
export function applyCommand(state: GameState, world: World, cmd: Command): CommandResult {
  switch (cmd.type) {
    case 'build':
      return build(state, world, cmd.spotId, cmd.variantId);
    case 'upgrade':
      return upgrade(state, world, cmd.spotId, cmd.variantId);
    case 'repair':
      return repair(state, world, cmd.spotId);
    case 'startNight':
      if (state.phase !== 'day') return no('wrong-phase');
      startNight(state, world);
      return yes;
    case 'move':
      return result(setKingMove(state, cmd.x, cmd.y));
    case 'ability':
      return result(useAbility(state, world));
    case 'squadHold':
      return result(holdAt(state, world, frameOf(state, world), cmd.squads, cmd.x, cmd.y));
    case 'squadHome':
      return result(goHome(state, world, cmd.squads));
  }
}

function build(state: GameState, world: World, spotId: string, variantId: string): CommandResult {
  if (state.phase !== 'day') return no('wrong-phase');
  const spot = world.spots.get(spotId);
  if (!spot) return no('unknown-spot');
  if (buildingAt(state, spotId)) return no('occupied');
  if (!allowedVariants(state, world, spot.kind).some((v) => v.id === variantId)) return no('unknown-variant');
  const cost = price(state, world, spot.kind, 1);
  if (state.gold < cost) return no('no-gold');
  state.gold -= cost;
  const b = { spotId, kind: spot.kind, variantId, level: 1 as Level, hp: 0, ruined: false, destroyedTonight: false, growth: 0 };
  state.buildings[spotId] = b;
  refillHp(state, world, [b]);
  // What is built may stand on a squad's post; and a barracks comes with its squad.
  settlePosts(state, world, frameOf(state, world));
  muster(state, world);
  emit(state, { type: 'built', spotId });
  return yes;
}

function upgrade(state: GameState, world: World, spotId: string, variantId: string | undefined): CommandResult {
  if (state.phase !== 'day') return no('wrong-phase');
  const b = buildingAt(state, spotId);
  if (!b) return no('not-built');
  if (b.ruined) return no('ruined');
  if (b.level >= 3) return no('max-level');
  const target = (b.level + 1) as Level;
  const picksVariant = b.kind === 'castle' && b.level === 1;
  if (picksVariant) {
    if (variantId === undefined) return no('needs-variant');
    if (!allowedVariants(state, world, 'castle').some((v) => v.id === variantId)) return no('unknown-variant');
  } else if (variantId !== undefined) {
    return no('variant-fixed');
  }
  if (b.kind !== 'castle' && state.buildings[CASTLE_SPOT].level < target) return no('castle-level');
  const cost = price(state, world, b.kind, target);
  if (state.gold < cost) return no('no-gold');
  state.gold -= cost;
  b.level = target;
  if (picksVariant) b.variantId = variantId!;
  refillHp(state, world, [b]);
  // A barracks of a higher level keeps more and stronger soldiers; other upgrades may change their numbers too.
  muster(state, world);
  emit(state, { type: 'upgraded', spotId, level: target });
  return yes;
}

function repair(state: GameState, world: World, spotId: string): CommandResult {
  if (state.phase !== 'day') return no('wrong-phase');
  const b = buildingAt(state, spotId);
  if (!b) return no('not-built');
  if (!b.ruined) return no('not-ruined');
  const cost = repairCost(state, world, b);
  if (state.gold < cost) return no('no-gold');
  state.gold -= cost;
  b.ruined = false;
  refillHp(state, world, [b]);
  // A squad may have been sent to stand on the ruin.
  settlePosts(state, world, frameOf(state, world));
  muster(state, world);
  emit(state, { type: 'repaired', spotId });
  return yes;
}
```

`src/sim/night.ts` целиком (утро сдвигает точки из-под восстановившихся зданий):

```ts
import { CASTLE_SPOT } from './defs';
import { buildingsInOrder, variantOf } from './buildings';
import { frameOf } from './frame';
import { restoreKing } from './king';
import { freeAllies } from './movement';
import { nightSeed } from './rng';
import { dayLimit, incomeOf, maxHp, nextGrowth, refillHp, staysRuined } from './rules';
import { settlePosts } from './orders';
import { muster } from './squads';
import { emit, type GameState } from './state';
import { nightSchedule, spawnsOf } from './waves';
import type { World } from './world';

/** Turns the day into the night. The generator restarts, so the same night always plays the same way. */
export function startNight(state: GameState, world: World): void {
  if (state.phase !== 'day') throw new Error(`startNight called during ${state.phase}`);
  // Modifiers that change the schedule draw from the night's own generator. A faulty schedule is
  // refused here, and the battle is left as it was.
  const dayRng = state.rng;
  state.rng = nightSeed(state.seed, state.day);
  try {
    state.spawns = spawnsOf(world, nightSchedule(state, world));
  } catch (fault) {
    state.rng = dayRng;
    throw fault;
  }
  state.phase = 'night';
  state.dayTicksLeft = null;
  state.tick = 0;
  restoreKing(state, world);
  muster(state, world);
  // Whatever was built since the last step may stand where one of the player's units does.
  freeAllies(state, world, frameOf(state, world));
  emit(state, { type: 'nightStarted', day: state.day });
}

/**
 * Closes the current night: defeat if the castle fell, otherwise the night's score, then either
 * victory (after the last night) or the morning.
 */
export function endNight(state: GameState, world: World): void {
  if (state.phase !== 'night') throw new Error(`endNight called during ${state.phase}`);
  state.timers = [];
  // The enemies leave the field, and the shots in the air with them; the player's units stay on it by day.
  state.units = state.units.filter((u) => u.side !== 'enemy');
  state.spawns = [];
  state.nextUnitId = 1;
  state.projectiles = [];
  state.nextProjectileId = 1;
  state.reload = {};
  state.tick = 0;
  const castle = state.buildings[CASTLE_SPOT];
  if (castle.hp <= 0) {
    state.phase = 'lost';
    emit(state, { type: 'battleEnded', result: 'lost' });
    return;
  }
  const { nightScoreBase, nightScoreCastle, nights } = world.content.economy;
  const score = Math.round(nightScoreBase + (nightScoreCastle * castle.hp) / maxHp(state, world, castle));
  state.nightScores.push(score);
  emit(state, { type: 'nightEnded', day: state.day, score });
  if (state.day >= nights) {
    state.phase = 'won';
    emit(state, { type: 'battleEnded', result: 'won' });
    return;
  }
  runMorning(state, world);
}

/**
 * Ruins, income and growth, building by building, as the night left things; then every building that
 * is not a ruin is brought to full health; then the next day begins.
 */
function runMorning(state: GameState, world: World): void {
  const buildings = buildingsInOrder(state, world);
  for (const b of buildings) {
    const fell = b.destroyedTonight;
    if (fell && staysRuined(state, world, b)) b.ruined = true;

    const amount = fell || b.ruined ? 0 : incomeOf(state, world, b);

    if (variantOf(world, b)?.income?.type === 'growth') {
      // A morning spent rebuilding counts as the first morning of a new count.
      b.growth = b.ruined ? 0 : nextGrowth(state, world, fell ? { ...b, growth: 0 } : b);
    }
    b.destroyedTonight = false;

    if (amount > 0) {
      state.gold += amount;
      emit(state, { type: 'income', spotId: b.spotId, amount });
    }
  }
  refillHp(state, world, buildings.filter((b) => !b.ruined));
  restoreKing(state, world);
  // What rebuilt itself may stand on a squad's post. The fallen soldiers are back; those still on the
  // field walk to their posts by themselves.
  const frame = frameOf(state, world);
  settlePosts(state, world, frame);
  muster(state, world);
  state.day += 1;
  state.phase = 'day';
  state.rng = nightSeed(state.seed, state.day);
  state.dayTicksLeft = dayLimit(state, world);
  emit(state, { type: 'dayStarted', day: state.day });
}

/**
 * One simulation step of a day. Does nothing unless a modifier limits the day; when the limit runs
 * out, the night starts by itself.
 */
export function tickDay(state: GameState, world: World): void {
  if (state.phase !== 'day' || state.dayTicksLeft === null) return;
  state.dayTicksLeft -= 1;
  if (state.dayTicksLeft <= 0) startNight(state, world);
}
```

`src/sim/index.ts` целиком (добавился `./orders`):

```ts
export * from './buildings';
export * from './commands';
export * from './damage';
export * from './defs';
export * from './effects';
export * from './enemies';
export * from './fields';
export * from './frame';
export * from './game';
export * from './geometry';
export * from './grid';
export * from './king';
export * from './lanes';
export * from './log';
export * from './mods';
export * from './movement';
export * from './night';
export * from './orders';
export * from './projectiles';
export * from './rng';
export * from './rules';
export * from './soldiers';
export * from './squads';
export * from './save';
export * from './state';
export * from './step';
export * from './time';
export * from './towers';
export * from './units';
export * from './waves';
export * from './world';
```

- [ ] **Step 5: Привести тест плана 6**

В `tests/squads/muster.test.ts` две правки — запись отряда получает режим. В тесте `appears with its barracks, by a post beside it on the side of the lane, each soldier at a place of its own`:

```ts
    expect(s.squads).toEqual({ BI1: { post: { x: 4.5, y: 8.5 }, mode: 'hold' } });
```

В тесте `leaves alone a soldier that belongs to no barracks`:

```ts
    s.squads.militia = { post: { x: 12.5, y: 10.5 }, mode: 'hold' };
```

- [ ] **Step 6: Запустить весь набор и проверку типов**

Run: `npm test && npm run typecheck`
Expected: PASS, 39 файлов, 467 тестов (12 новых).

- [ ] **Step 7: Commit**

```bash
git add src tests
git commit -m "feat(sim): orders to squads: hold a point, go back to the barracks"
```

---

### Task 2: «За королём»

**Files:**
- Modify: `src/sim/orders.ts`, `src/sim/commands.ts`, `src/sim/night.ts`, `src/sim/step.ts`, `src/sim/soldiers.ts`, `src/sim/defs.ts`, `src/sim/log.ts`, `src/content/combat.ts`
- Test: `tests/orders/follow.test.ts`

**Interfaces:**
- Consumes: `SquadMode`, `holdAt`, `goHome` (задача 1); `kingOf` (план 4).
- Produces (из `orders.ts`): `followKing(state, world, spotIds: readonly string[]): Reject | null`; `keepUp(state, world): void` — перенести точки следующих отрядов к королю.
- Produces (в `defs.ts` и `content/combat.ts`): `CombatDef.followGuard` = 1,5.
- Меняется `soldierWish` (план 6): у бойца с клинком поводок — функция; в режиме `follow` она пропускает и врага не дальше `followGuard` от самого бойца.
- Меняется `issue` в `log.ts`: в журнал кладётся копия команды.
- Produces (в `commands.ts`): команда `{ type: 'squadFollow'; squads: string[] }`. В игре без короля — отказ `king-down`.
- Меняется `step`: `keepUp` после движения, днём и ночью. Меняется утро: `keepUp` перед сбором отрядов, чтобы павшие появились рядом с королём.

- [ ] **Step 1: Написать падающий тест**

`tests/orders/follow.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { KING_ID, createGame, createWorld, damageUnit, issue, replay, sealLog, startLog, step, type Command } from '../../src/sim';
import { WORLD, at, battle, build, emptyNight, foe, king, nightWith, order, post, put, refused, run, squad } from '../squads/helpers';

describe('an order to follow the king', () => {
  it('ties the squad\'s post to the king: it is 1.3 cells south of him, wherever he goes', () => {
    const s = battle();
    build(s, ['BI1:spearmen']);
    put(s, 9.5, 4.5);
    s.events = [];
    order(s, { type: 'squadFollow', squads: ['BI1'] });
    expect(s.squads.BI1).toEqual({ post: { x: 9.5, y: 5.8 }, mode: 'follow' });
    expect(s.events).toEqual([{ type: 'squadOrdered', spotId: 'BI1', mode: 'follow', x: 9.5, y: 5.8 }]);
    order(s, { type: 'move', x: 1, y: 0 });
    run(s, 1);
    order(s, { type: 'move', x: 0, y: 0 });
    expect(king(s).x).toBeCloseTo(9.5 + 3.4);
    expect(s.squads.BI1.post.x).toBeCloseTo(king(s).x);
    expect(s.squads.BI1.post.y).toBeCloseTo(5.8);
    run(s, 6);
    const centre = squad(s, 'BI1').reduce((sum, u) => ({ x: sum.x + u.x / 4, y: sum.y + u.y / 4 }), { x: 0, y: 0 });
    expect(centre.x).toBeCloseTo(king(s).x, 1);
    expect(centre.y).toBeCloseTo(5.8, 1);
  });

  it('gives each following squad a side of the king, in the order of their barracks on the land', () => {
    const s = battle();
    build(s, ['BI1:spearmen', 'BA2:bowmen', 'BI2:shieldbearers']);
    put(s, 9.5, 11.5);
    order(s, { type: 'squadFollow', squads: ['BI2', 'BI1', 'BA2'] });
    // The land lists BA2, then BI1, then BI2.
    expect([s.squads.BA2.post, s.squads.BI1.post, s.squads.BI2.post]).toEqual([{ x: 9.5, y: 12.8 }, { x: 9.5, y: 10.2 }, { x: 11.2, y: 11.5 }]);
  });

  it('takes another side of the king where its own is water, a rock, or across a hedge from him', () => {
    const s = battle();
    build(s, ['BI1:spearmen', 'BA2:bowmen', 'BI2:shieldbearers']);
    put(s, 9.5, 13.2);                                    // the water begins at y = 14
    order(s, { type: 'squadFollow', squads: ['BI1'] });
    expect(s.squads.BI1.post.x).toBe(9.5);
    expect(s.squads.BI1.post.y).toBeCloseTo(11.9);        // north of him instead of south
    put(s, 8.5, 2.8);                                     // in the north field; the hedge is the row y = 3
    run(s, 1 / 30);
    expect(s.squads.BI1.post.y).toBeCloseTo(1.5);         // not (8.5, 4.1), which is in the yard
    // With rocks and a barracks around him, every squad still finds a side it can walk to.
    put(s, 6.5, 10.5);
    order(s, { type: 'squadFollow', squads: ['BA2', 'BI2'] });
    for (const id of ['BA2', 'BI1', 'BI2']) expect(s.squads[id].post.x, id).toBeLessThan(7);
  });

  it('defends itself on the way: a soldier left far behind the king strikes the enemy right beside it', () => {
    const s = nightWith(['BI1:spearmen']);
    put(s, 4.5, 7.2);
    king(s).cooldown = 100000;
    order(s, { type: 'squadFollow', squads: ['BI1'] });
    put(s, 12.5, 11.5);                                   // the king is eight cells away at once
    const m = post(s, 'ram', 4.5, 9.9);                   // a cell from the squad, far from the king
    m.cooldown = 100000;
    run(s, 0.5);
    expect(squad(s, 'BI1').some((u) => u.soldier!.targetUnit === m.id)).toBe(true);
    const far = post(s, 'ram', 4.5, 5.0);                 // three cells from the squad: not its business
    far.cooldown = 100000;
    m.hp = 0;
    run(s, 0.5);
    expect(squad(s, 'BI1').every((u) => u.soldier!.targetUnit === null)).toBe(true);
  });

  it('measures the leash from the king: the squad goes for an enemy near him, far from its barracks', () => {
    const s = nightWith(['BI1:spearmen']);
    put(s, 9.5, 11.5);
    king(s).cooldown = 100000;
    order(s, { type: 'squadFollow', squads: ['BI1'] });
    run(s, 9);
    const m = post(s, 'ram', 9.5, 10.0);
    m.cooldown = 100000;
    run(s, 1);
    expect(squad(s, 'BI1').some((u) => u.soldier!.targetUnit === m.id)).toBe(true);
  });

  it('holds where it is while the king is down, and comes to him when he is back', () => {
    const s = nightWith(['BI1:spearmen']);
    put(s, 4.5, 11.5);
    order(s, { type: 'squadFollow', squads: ['BI1'] });
    run(s, 3);
    const held = { ...s.squads.BI1.post };
    damageUnit(s, WORLD, KING_ID, 1000, 'normal', { via: 'effect' });
    run(s, 5);
    expect(s.king.onField).toBe(false);
    expect(s.squads.BI1).toEqual({ post: held, mode: 'follow' });
    run(s, 6);                                            // he returns after ten seconds, at his starting point
    expect(s.king.onField).toBe(true);
    expect(s.squads.BI1.post).toEqual({ x: 13, y: 10.8 });
  });

  it('ends with an order to hold or to go home', () => {
    const s = battle();
    build(s, ['BI1:spearmen']);
    order(s, { type: 'squadFollow', squads: ['BI1'] });
    order(s, { type: 'squadHold', squads: ['BI1'], x: 9.5, y: 9.5 });
    put(s, 20.5, 9.5);
    run(s, 1);
    expect(s.squads.BI1).toEqual({ post: { x: 9.5, y: 9.5 }, mode: 'hold' });
    order(s, { type: 'squadFollow', squads: ['BI1'] });
    order(s, { type: 'squadHome', squads: ['BI1'] });
    run(s, 1);
    expect(s.squads.BI1).toEqual({ post: { x: 4.5, y: 8.5 }, mode: 'hold' });
  });

  it('lasts through the morning: the fallen come back beside the king', () => {
    const s = battle();
    build(s, ['BI1:spearmen']);
    order(s, { type: 'squadFollow', squads: ['BI1'] });
    emptyNight(s);
    put(s, 16.5, 9.5);
    run(s, 1 / 30);
    expect(s.squads.BI1.post).toEqual({ x: 16.5, y: 10.8 });
    // The king falls as well: the morning finds him at his starting point, and the squad with him.
    for (const u of squad(s, 'BI1')) u.hp = 0;
    damageUnit(s, WORLD, KING_ID, 1000, 'normal', { via: 'effect' });
    s.spawns = [];
    foe(s, 'marauder', 'east', 1).hp = 0;
    run(s, 1 / 30);
    expect(s).toMatchObject({ phase: 'day', day: 2 });
    expect(s.squads.BI1).toEqual({ post: { x: 13, y: 10.8 }, mode: 'follow' });
    expect(squad(s, 'BI1').map(at)[0]).toEqual([12.65, 10.45]);
  });

  it('is refused like the other orders: for squads that do not exist, and once the battle is over', () => {
    const s = battle();
    build(s, ['BI1:spearmen', 'T1:arrowtower']);
    const before = JSON.stringify(s);
    for (const squads of [['BI2'], ['T1'], [], ['BI1', 'BI1']]) refused(s, { type: 'squadFollow', squads }, 'unknown-squad');
    expect(JSON.stringify(s)).toBe(before);
    s.phase = 'won';
    refused(s, { type: 'squadFollow', squads: ['BI1'] }, 'wrong-phase');
  });

  it('is refused in a game without a king', () => {
    const world = createWorld({ ...CONTENT, king: null }, 'greenford');
    const s = createGame(world, { seed: 1 });
    s.gold = 999;
    build(s, ['BI1:spearmen'], 1, world);
    refused(s, { type: 'squadFollow', squads: ['BI1'] }, 'king-down', world);
    order(s, { type: 'squadHold', squads: ['BI1'], x: 9.5, y: 9.5 }, world);
  });
});

describe('orders in the journal', () => {
  it('are written down and play back to the same battle', () => {
    const s = battle();
    const log = startLog(s);
    const give = (cmd: Command) => expect(issue(s, WORLD, log, cmd)).toEqual({ ok: true });
    give({ type: 'build', spotId: 'BI1', variantId: 'spearmen' });
    give({ type: 'build', spotId: 'BA2', variantId: 'bowmen' });
    // The journal keeps its own copy: the list the order was given with may change afterwards.
    const chosen = ['BI1', 'BA2'];
    give({ type: 'squadHold', squads: chosen, x: 5.5, y: 7.5 });
    chosen.length = 0;
    for (let i = 0; i < 60; i += 1) step(s, WORLD);
    give({ type: 'squadFollow', squads: ['BA2'] });
    give({ type: 'startNight' });
    for (let i = 0; i < 200; i += 1) step(s, WORLD);
    give({ type: 'squadHome', squads: ['BI1'] });
    give({ type: 'move', x: -1, y: 0 });
    for (let i = 0; i < 200; i += 1) step(s, WORLD);
    sealLog(s, log);
    expect(log.entries.map((e) => e.cmd.type)).toEqual(['build', 'build', 'squadHold', 'squadFollow', 'startNight', 'squadHome', 'move']);
    expect(replay(CONTENT, JSON.parse(JSON.stringify(log))).state).toEqual(s);
  });
});
```

- [ ] **Step 2: Запустить и убедиться, что падает**

Run: `npx vitest run tests/orders/follow.test.ts`
Expected: FAIL: команды `squadFollow` нет.

- [ ] **Step 3: Реализовать**

`src/sim/orders.ts` целиком (добавлены `followKing` и `keepUp`):

```ts
/**
 * Orders to squads: hold a point, follow the king, go back to the barracks. An order changes where
 * the squad's post is; the soldiers get there by themselves.
 */
import type { Vec } from './defs';
import { buildingAt } from './buildings';
import type { Reject } from './commands';
import type { Frame } from './frame';
import { dist } from './geometry';
import { kingOf } from './king';
import { nearestFreeCell } from './movement';
import { squadOf } from './rules';
import { defaultPost, isOpen, soldiersOf } from './squads';
import { emit, type GameState, type SquadMode, type SquadState } from './state';
import type { World } from './world';

/** Where the posts of several squads sent to one point lie around it, squad by squad, in cells. */
const SPREAD: readonly Vec[] = [{ x: 0, y: 0 }, { x: 1.6, y: 0 }, { x: -1.6, y: 0 }, { x: 0, y: 1.6 }, { x: 0, y: -1.6 }];
/** Where the posts of the squads that follow the king lie around him, squad by squad. He is not inside any of them. */
const AROUND_KING: readonly Vec[] = [{ x: 0, y: 1.3 }, { x: 0, y: -1.3 }, { x: 1.7, y: 0 }, { x: -1.7, y: 0 }];

/** Whether one of the player's units may stand at the point. */
function open(world: World, frame: Frame, x: number, y: number): boolean {
  const cx = Math.floor(x), cy = Math.floor(y);
  return cx >= 0 && cy >= 0 && cx < world.grid.w && cy < world.grid.h && frame.solidAlly[cy * world.grid.w + cx] === 0;
}

/** Whether the straight way from one point to another lies over open ground, once it has left the cell it starts in. */
function clearWay(world: World, from: Vec, to: Vec): boolean {
  const n = Math.max(1, Math.ceil(dist(from, to) / 0.25));
  for (let i = 1; i <= n; i += 1) {
    const x = from.x + ((to.x - from.x) * i) / n, y = from.y + ((to.y - from.y) * i) / n;
    if (Math.floor(x) === Math.floor(from.x) && Math.floor(y) === Math.floor(from.y)) continue;
    if (!isOpen(world, x, y)) return false;
  }
  return true;
}

/**
 * A place beside a point: the point shifted by the first of the offsets, tried from `first` on, that
 * can be walked to straight over open ground; the point itself when there is none. A place across a
 * rock, a hedge or a wall from the point is not beside it.
 */
function beside(world: World, p: Vec, offsets: readonly Vec[], first: number): Vec {
  for (let k = 0; k < offsets.length; k += 1) {
    const o = offsets[(first + k) % offsets.length];
    const q = { x: p.x + o.x, y: p.y + o.y };
    if (clearWay(world, p, q)) return q;
  }
  return { x: p.x, y: p.y };
}

/**
 * The middle of the open cell nearest to a point; of several as near, the one nearest to the castle.
 * A squad sent to a pass stands behind the wall, not in it.
 */
function nearestOpen(world: World, p: Vec): Vec | null {
  const { w, h } = world.grid;
  const c = world.land.castle;
  const castle = { x: c.x + c.w / 2, y: c.y + c.h / 2 };
  let best: Vec | null = null, bestD = Infinity, bestC = Infinity;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const q = { x: x + 0.5, y: y + 0.5 };
      if (!isOpen(world, q.x, q.y)) continue;
      const d = dist(p, q), toCastle = dist(castle, q);
      if (d < bestD - 1e-9 || (Math.abs(d - bestD) <= 1e-9 && toCastle < bestC)) { best = q; bestD = d; bestC = toCastle; }
    }
  }
  return best;
}

/**
 * The squads an order names, or the reason it is refused: every one must be the squad of a barracks,
 * and none may be named twice. Soldiers that belong to no barracks take no orders.
 */
function named(state: GameState, world: World, spotIds: unknown): SquadState[] | Reject {
  if (state.phase !== 'day' && state.phase !== 'night') return 'wrong-phase';
  if (!Array.isArray(spotIds) || spotIds.length === 0 || new Set(spotIds).size !== spotIds.length) return 'unknown-squad';
  const out: SquadState[] = [];
  for (const id of spotIds) {
    if (typeof id !== 'string' || !world.spots.has(id) || !Object.hasOwn(state.squads, id)) return 'unknown-squad';
    out.push(state.squads[id]);
  }
  return out;
}

function announce(state: GameState, spotIds: readonly string[]): void {
  for (const spotId of spotIds) {
    const s = state.squads[spotId];
    emit(state, { type: 'squadOrdered', spotId, mode: s.mode, x: s.post.x, y: s.post.y });
  }
}

/**
 * Sends squads to hold a point. A point on a wall or on a spot for a building is taken for the open
 * cell nearest to it. Several squads sent together stand side by side around the point.
 */
export function holdAt(state: GameState, world: World, frame: Frame, spotIds: readonly string[], x: number, y: number): Reject | null {
  const squads = named(state, world, spotIds);
  if (typeof squads === 'string') return squads;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !open(world, frame, x, y)) return 'bad-point';
  const point = isOpen(world, x, y) ? { x, y } : nearestOpen(world, { x, y });
  if (!point) return 'bad-point';
  squads.forEach((s, i) => {
    s.mode = 'hold';
    s.post = beside(world, point, SPREAD, i % SPREAD.length);
  });
  announce(state, spotIds);
  return null;
}

/** Tells squads to follow the king. While he is down their posts stay where he fell. */
export function followKing(state: GameState, world: World, spotIds: readonly string[]): Reject | null {
  const squads = named(state, world, spotIds);
  if (typeof squads === 'string') return squads;
  if (!world.content.king) return 'king-down';
  for (const s of squads) s.mode = 'follow';
  keepUp(state, world);
  announce(state, spotIds);
  return null;
}

/** Sends squads back to their barracks. */
export function goHome(state: GameState, world: World, spotIds: readonly string[]): Reject | null {
  const squads = named(state, world, spotIds);
  if (typeof squads === 'string') return squads;
  squads.forEach((s, i) => {
    s.mode = 'hold';
    s.post = defaultPost(state, world, spotIds[i]);
  });
  announce(state, spotIds);
  return null;
}

/** Moves the posts of the squads that follow the king to where he is now. */
export function keepUp(state: GameState, world: World): void {
  const king = kingOf(state);
  if (!king) return;
  let i = 0;
  // In the order of the land's spots, so that a loaded battle places them as the saved one did.
  for (const spot of world.land.spots) {
    const s = Object.hasOwn(state.squads, spot.id) ? state.squads[spot.id] : undefined;
    if (s?.mode !== 'follow') continue;
    s.post = beside(world, king, AROUND_KING, i % AROUND_KING.length);
    i += 1;
  }
}

/** Moves a post that a building now stands on to the middle of the nearest open cell. */
export function settlePosts(state: GameState, world: World, frame: Frame): void {
  for (const s of Object.values(state.squads)) {
    if (!open(world, frame, s.post.x, s.post.y)) s.post = nearestFreeCell(world, frame, s.post) ?? s.post;
  }
}

/** What the squad panel shows about a squad. */
export interface SquadReport {
  /** The kind of its soldiers. */
  unit: string;
  /** How many soldiers it has when whole, and how many stand now. */
  size: number;
  alive: number;
  mode: SquadMode;
  /** Whether any of its soldiers has an enemy to deal with. */
  fighting: boolean;
}

/** The report on the squad of a barracks, or null when the barracks has no squad on the field. */
export function squadReport(state: GameState, world: World, spotId: string): SquadReport | null {
  const b = buildingAt(state, spotId);
  const squad = b && !b.ruined ? squadOf(state, world, b) : null;
  if (!squad || !Object.hasOwn(state.squads, spotId)) return null;
  const soldiers = soldiersOf(state, spotId);
  return {
    unit: squad.unit.id,
    size: squad.size,
    alive: soldiers.length,
    mode: state.squads[spotId].mode,
    fighting: soldiers.some((u) => u.soldier!.targetUnit !== null),
  };
}
```

`src/sim/commands.ts` целиком (команда `squadFollow`):

```ts
import { CASTLE_SPOT, type Level } from './defs';
import { buildingAt } from './buildings';
import { setKingMove, useAbility } from './king';
import { frameOf } from './frame';
import { startNight } from './night';
import { followKing, goHome, holdAt, settlePosts } from './orders';
import { allowedVariants, price, refillHp, repairCost } from './rules';
import { muster } from './squads';
import { emit, type GameState } from './state';
import type { World } from './world';

export type Command =
  | { type: 'build'; spotId: string; variantId: string }
  /** `variantId` is given only for the castle's upgrade to level 2, which is when it picks its variant. */
  | { type: 'upgrade'; spotId: string; variantId?: string }
  | { type: 'repair'; spotId: string }
  | { type: 'startNight' }
  /** The direction the player holds for the king, no longer than 1; (0, 0) stops him. By day and by night. */
  | { type: 'move'; x: number; y: number }
  /** The king's ability. Only by night. */
  | { type: 'ability' }
  /** Orders to squads, named by the spot ids of their barracks. By day and by night. */
  | { type: 'squadHold'; squads: string[]; x: number; y: number }
  | { type: 'squadFollow'; squads: string[] }
  | { type: 'squadHome'; squads: string[] };

export type Reject =
  | 'wrong-phase'
  | 'unknown-spot'
  | 'occupied'
  | 'unknown-variant'
  | 'not-built'
  | 'max-level'
  | 'castle-level'
  | 'needs-variant'
  | 'variant-fixed'
  | 'ruined'
  | 'not-ruined'
  | 'no-gold'
  | 'bad-direction'
  | 'king-down'
  | 'not-ready'
  | 'unknown-squad'
  | 'bad-point';

export type CommandResult = { ok: true } | { ok: false; reason: Reject };

const no = (reason: Reject): CommandResult => ({ ok: false, reason });
const yes: CommandResult = { ok: true };
const result = (reject: Reject | null): CommandResult => (reject === null ? yes : no(reject));

/**
 * The only way to change the game from outside. A rejected command leaves the state untouched.
 * Each command checks the phase it needs itself: commands of later plans are valid at night.
 */
export function applyCommand(state: GameState, world: World, cmd: Command): CommandResult {
  switch (cmd.type) {
    case 'build':
      return build(state, world, cmd.spotId, cmd.variantId);
    case 'upgrade':
      return upgrade(state, world, cmd.spotId, cmd.variantId);
    case 'repair':
      return repair(state, world, cmd.spotId);
    case 'startNight':
      if (state.phase !== 'day') return no('wrong-phase');
      startNight(state, world);
      return yes;
    case 'move':
      return result(setKingMove(state, cmd.x, cmd.y));
    case 'ability':
      return result(useAbility(state, world));
    case 'squadHold':
      return result(holdAt(state, world, frameOf(state, world), cmd.squads, cmd.x, cmd.y));
    case 'squadFollow':
      return result(followKing(state, world, cmd.squads));
    case 'squadHome':
      return result(goHome(state, world, cmd.squads));
  }
}

function build(state: GameState, world: World, spotId: string, variantId: string): CommandResult {
  if (state.phase !== 'day') return no('wrong-phase');
  const spot = world.spots.get(spotId);
  if (!spot) return no('unknown-spot');
  if (buildingAt(state, spotId)) return no('occupied');
  if (!allowedVariants(state, world, spot.kind).some((v) => v.id === variantId)) return no('unknown-variant');
  const cost = price(state, world, spot.kind, 1);
  if (state.gold < cost) return no('no-gold');
  state.gold -= cost;
  const b = { spotId, kind: spot.kind, variantId, level: 1 as Level, hp: 0, ruined: false, destroyedTonight: false, growth: 0 };
  state.buildings[spotId] = b;
  refillHp(state, world, [b]);
  // What is built may stand on a squad's post; and a barracks comes with its squad.
  settlePosts(state, world, frameOf(state, world));
  muster(state, world);
  emit(state, { type: 'built', spotId });
  return yes;
}

function upgrade(state: GameState, world: World, spotId: string, variantId: string | undefined): CommandResult {
  if (state.phase !== 'day') return no('wrong-phase');
  const b = buildingAt(state, spotId);
  if (!b) return no('not-built');
  if (b.ruined) return no('ruined');
  if (b.level >= 3) return no('max-level');
  const target = (b.level + 1) as Level;
  const picksVariant = b.kind === 'castle' && b.level === 1;
  if (picksVariant) {
    if (variantId === undefined) return no('needs-variant');
    if (!allowedVariants(state, world, 'castle').some((v) => v.id === variantId)) return no('unknown-variant');
  } else if (variantId !== undefined) {
    return no('variant-fixed');
  }
  if (b.kind !== 'castle' && state.buildings[CASTLE_SPOT].level < target) return no('castle-level');
  const cost = price(state, world, b.kind, target);
  if (state.gold < cost) return no('no-gold');
  state.gold -= cost;
  b.level = target;
  if (picksVariant) b.variantId = variantId!;
  refillHp(state, world, [b]);
  // A barracks of a higher level keeps more and stronger soldiers; other upgrades may change their numbers too.
  muster(state, world);
  emit(state, { type: 'upgraded', spotId, level: target });
  return yes;
}

function repair(state: GameState, world: World, spotId: string): CommandResult {
  if (state.phase !== 'day') return no('wrong-phase');
  const b = buildingAt(state, spotId);
  if (!b) return no('not-built');
  if (!b.ruined) return no('not-ruined');
  const cost = repairCost(state, world, b);
  if (state.gold < cost) return no('no-gold');
  state.gold -= cost;
  b.ruined = false;
  refillHp(state, world, [b]);
  // A squad may have been sent to stand on the ruin.
  settlePosts(state, world, frameOf(state, world));
  muster(state, world);
  emit(state, { type: 'repaired', spotId });
  return yes;
}
```

`src/sim/night.ts` целиком (утром точки следующих отрядов — у короля):

```ts
import { CASTLE_SPOT } from './defs';
import { buildingsInOrder, variantOf } from './buildings';
import { frameOf } from './frame';
import { restoreKing } from './king';
import { freeAllies } from './movement';
import { nightSeed } from './rng';
import { dayLimit, incomeOf, maxHp, nextGrowth, refillHp, staysRuined } from './rules';
import { keepUp, settlePosts } from './orders';
import { muster } from './squads';
import { emit, type GameState } from './state';
import { nightSchedule, spawnsOf } from './waves';
import type { World } from './world';

/** Turns the day into the night. The generator restarts, so the same night always plays the same way. */
export function startNight(state: GameState, world: World): void {
  if (state.phase !== 'day') throw new Error(`startNight called during ${state.phase}`);
  // Modifiers that change the schedule draw from the night's own generator. A faulty schedule is
  // refused here, and the battle is left as it was.
  const dayRng = state.rng;
  state.rng = nightSeed(state.seed, state.day);
  try {
    state.spawns = spawnsOf(world, nightSchedule(state, world));
  } catch (fault) {
    state.rng = dayRng;
    throw fault;
  }
  state.phase = 'night';
  state.dayTicksLeft = null;
  state.tick = 0;
  restoreKing(state, world);
  muster(state, world);
  // Whatever was built since the last step may stand where one of the player's units does.
  freeAllies(state, world, frameOf(state, world));
  emit(state, { type: 'nightStarted', day: state.day });
}

/**
 * Closes the current night: defeat if the castle fell, otherwise the night's score, then either
 * victory (after the last night) or the morning.
 */
export function endNight(state: GameState, world: World): void {
  if (state.phase !== 'night') throw new Error(`endNight called during ${state.phase}`);
  state.timers = [];
  // The enemies leave the field, and the shots in the air with them; the player's units stay on it by day.
  state.units = state.units.filter((u) => u.side !== 'enemy');
  state.spawns = [];
  state.nextUnitId = 1;
  state.projectiles = [];
  state.nextProjectileId = 1;
  state.reload = {};
  state.tick = 0;
  const castle = state.buildings[CASTLE_SPOT];
  if (castle.hp <= 0) {
    state.phase = 'lost';
    emit(state, { type: 'battleEnded', result: 'lost' });
    return;
  }
  const { nightScoreBase, nightScoreCastle, nights } = world.content.economy;
  const score = Math.round(nightScoreBase + (nightScoreCastle * castle.hp) / maxHp(state, world, castle));
  state.nightScores.push(score);
  emit(state, { type: 'nightEnded', day: state.day, score });
  if (state.day >= nights) {
    state.phase = 'won';
    emit(state, { type: 'battleEnded', result: 'won' });
    return;
  }
  runMorning(state, world);
}

/**
 * Ruins, income and growth, building by building, as the night left things; then every building that
 * is not a ruin is brought to full health; then the next day begins.
 */
function runMorning(state: GameState, world: World): void {
  const buildings = buildingsInOrder(state, world);
  for (const b of buildings) {
    const fell = b.destroyedTonight;
    if (fell && staysRuined(state, world, b)) b.ruined = true;

    const amount = fell || b.ruined ? 0 : incomeOf(state, world, b);

    if (variantOf(world, b)?.income?.type === 'growth') {
      // A morning spent rebuilding counts as the first morning of a new count.
      b.growth = b.ruined ? 0 : nextGrowth(state, world, fell ? { ...b, growth: 0 } : b);
    }
    b.destroyedTonight = false;

    if (amount > 0) {
      state.gold += amount;
      emit(state, { type: 'income', spotId: b.spotId, amount });
    }
  }
  refillHp(state, world, buildings.filter((b) => !b.ruined));
  restoreKing(state, world);
  // What rebuilt itself may stand on a squad's post. The fallen soldiers are back; those still on the
  // field walk to their posts by themselves.
  const frame = frameOf(state, world);
  settlePosts(state, world, frame);
  keepUp(state, world);
  muster(state, world);
  state.day += 1;
  state.phase = 'day';
  state.rng = nightSeed(state.seed, state.day);
  state.dayTicksLeft = dayLimit(state, world);
  emit(state, { type: 'dayStarted', day: state.day });
}

/**
 * One simulation step of a day. Does nothing unless a modifier limits the day; when the limit runs
 * out, the night starts by itself.
 */
export function tickDay(state: GameState, world: World): void {
  if (state.phase !== 'day' || state.dayTicksLeft === null) return;
  state.dayTicksLeft -= 1;
  if (state.dayTicksLeft <= 0) startNight(state, world);
}
```

`src/sim/step.ts` целиком (после движения точки следующих отрядов переносятся к королю):

```ts
import { CASTLE_SPOT } from './defs';
import { applyEffects } from './effects';
import { decide, noteProgress, strike } from './enemies';
import { frameOf } from './frame';
import { kingFate, kingStrikes, moveKing } from './king';
import { tickTimers } from './mods/timers';
import { freeAllies, separate, walk } from './movement';
import { endNight, tickDay } from './night';
import { keepUp } from './orders';
import { fly } from './projectiles';
import { soldierStrikes, soldierWish } from './soldiers';
import type { GameState, UnitState } from './state';
import { shoot } from './towers';
import { removeDead, spawnEnemy } from './units';
import type { World } from './world';

/**
 * Advances the game by one step of 1/30 s. By day the king and the soldiers walk and a limited day counts down. By
 * night the systems run in a fixed order: timers, arrivals, choice of targets, movement, strikes,
 * shots, the fallen, the king's fall and return, and the check for the end of the night.
 */
const NOBODY: readonly UnitState[] = [];

export function step(state: GameState, world: World): void {
  if (state.phase === 'day') {
    state.tick += 1;
    const frame = frameOf(state, world);
    freeAllies(state, world, frame);
    walk(world, frame, state.units, state.units.map((u) => soldierWish(state, world, frame, NOBODY, u)));
    moveKing(state, world, frame);
    separate(state, world, frame);
    keepUp(state, world);
    tickDay(state, world);
    return;
  }
  if (state.phase !== 'night') return;
  state.tick += 1;

  tickTimers(state, world);

  while (state.spawns.length > 0 && state.spawns[0].atTick <= state.tick) {
    const s = state.spawns.shift()!;
    spawnEnemy(state, world, s.enemy, s.gateId);
  }

  // Buildings only fall during the strikes, so the ground is the same for everyone until then.
  // `decide`, `noteProgress` and `strike` act on enemies only; other units pass through untouched.
  const frame = frameOf(state, world);
  const people = state.units.filter((u) => u.side === 'ally' && u.hp > 0);
  const enemies = state.units.filter((u) => u.side === 'enemy' && u.hp > 0);
  const wishes = state.units.map((u) => (u.soldier ? soldierWish(state, world, frame, enemies, u) : decide(state, world, frame, people, u)));
  walk(world, frame, state.units, wishes);
  moveKing(state, world, frame);
  applyEffects(state, world, frame);
  separate(state, world, frame);
  for (const u of state.units) noteProgress(world, u);
  // The posts of the squads that follow the king go where he has got to.
  keepUp(state, world);

  kingStrikes(state, world);
  for (const u of state.units) soldierStrikes(state, world, u);
  for (const u of state.units) strike(state, world, u);
  shoot(state, world);
  fly(state, world);

  removeDead(state);
  kingFate(state, world);

  if (state.buildings[CASTLE_SPOT].hp <= 0 || (state.spawns.length === 0 && state.units.every((u) => u.side !== 'enemy'))) {
    endNight(state, world);
  }
}
```

`src/sim/defs.ts` целиком (в `CombatDef` добавлено `followGuard`):

```ts
/** Definition types: the shape of game data. Data itself lives in src/content. */
import type { ModDef, NightSchedule } from './mods/types';

export type BuildingKind = 'castle' | 'mill' | 'mine' | 'archers' | 'infantry' | 'tower' | 'wall';
export type Level = 1 | 2 | 3;
export type PerLevel = readonly [number, number, number];

export interface Vec {
  x: number;
  y: number;
}

/** A block of cells: `x`, `y` is its top-left cell. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type IncomeDef =
  /** The same amount every morning. */
  | { type: 'flat'; perLevel: PerLevel }
  /** `start` on the first morning, one more each following morning, never above the cap. */
  | { type: 'growth'; start: number; capPerLevel: PerLevel };

/** A shot a building makes: a thing that flies after the enemy it was aimed at. */
export interface BuildingAttackDef {
  damage: number;
  damageType: DamageType;
  intervalSec: number;
  /** From the nearest point of the building to the target's edge, in cells. */
  range: number;
  /** Enemies whose centre is nearer to the building's centre than this are not shot at. */
  minRange?: number;
  /** How many enemies one volley is aimed at, one shot each; 1 when omitted. */
  targets?: number;
  /** Every enemy whose middle is within this many cells of where the shot lands is hit, not only the one aimed at. */
  splash?: number;
  /** How fast the shot flies, in cells per second. */
  speed: number;
}

export interface VariantDef {
  id: string;
  income?: IncomeDef;
  /** The soldiers a barracks of this variant keeps: which, and how many at level 1. One more with every level. */
  squad?: { unit: string; size: number };
  /** The variant's shot at level 1; the damage grows with the level by `CombatDef.shotDamageByLevel`. */
  attack?: BuildingAttackDef;
  /** What the variant changes besides its own income, in force while the building stands. */
  mod?: ModDef;
  /** A locked variant is on offer only while a modifier turns on the flag `unlock.<id>`. */
  locked?: boolean;
}

export interface BuildingDef {
  kind: BuildingKind;
  /** Price to build level 1, then to upgrade to level 2 and to level 3. */
  costs: PerLevel;
  hp: PerLevel;
  /** Hounds hunt economic buildings; a destroyed one pays nothing that morning. */
  economic: boolean;
  /** Stone buildings get the quarry discount. */
  stone: boolean;
  /** A destroyed building of this kind stays a ruin until repaired for gold instead of rebuilding in the morning. A modifier may make every kind do so. */
  ruinsWhenDestroyed: boolean;
  variants: readonly VariantDef[];
}

export type Side = 'ally' | 'enemy';
export type Armor = 'light' | 'heavy' | 'structure';
export type DamageType = 'normal' | 'piercing' | 'siege';

/**
 * How an enemy picks what to attack.
 * - raider: keeps to its lane and attacks buildings near it.
 * - hound: leaves the lane for a mill or a mine nearby; ignores every other building but walls.
 * - ram: like a raider, and never looks at people.
 */
export type Behaviour = 'raider' | 'hound' | 'ram';

/** What sets a unit apart for those who fight it. */
export type Trait = 'fast' | 'siege';

export interface UnitAttackDef {
  damage: number;
  damageType: DamageType;
  intervalSec: number;
  /** From the unit's centre to the nearest point of the target, in cells. */
  range: number;
  /** A blow on a person also hits everyone of that side within this many cells of the one struck. */
  area?: number;
  /** A swing this many degrees wide: everyone within range inside it is hit, not just the nearest. */
  arcDeg?: number;
  /** A shot instead of a blow: the unit looses a projectile that flies this many cells a second. */
  projectileSpeed?: number;
  /** The damage is multiplied against units with this trait. */
  bonus?: { trait: Trait; mul: number };
}

/** A rush in a straight line that hits and throws back everyone on the way. */
export interface DashDef {
  kind: 'dash';
  /** Cells covered, and the seconds it takes. */
  distance: number;
  durationSec: number;
  damage: number;
  damageType: DamageType;
  /** Enemies within this many cells of the king's path are hit. */
  width: number;
  /** How far the hit are thrown, and for how long they cannot act. */
  knockback: number;
  knockbackSec: number;
  cooldownSec: number;
}

/** What the king can do on command. Other kinds come with the perks that bring them. */
export type AbilityDef = DashDef;

export interface KingDef {
  /** The king's entry among the units; his weapon is that unit's attack. */
  unit: string;
  ability: AbilityDef;
  /** Seconds a fallen king is away. */
  respawnSec: number;
}

export interface UnitDef {
  id: string;
  side: Side;
  hp: number;
  armor: Exclude<Armor, 'structure'>;
  /** Cells per second. */
  speed: number;
  /** Units push each other apart as circles of this radius, in cells. */
  radius: number;
  attack: UnitAttackDef;
  /** How an enemy picks what to attack. Enemies have it; the player's units do not. */
  behaviour?: Behaviour;
  traits?: readonly Trait[];
  /** Raiders within this many cells of the unit go for it before anyone else. */
  taunt?: number;
}

export interface CombatDef {
  /** Share of the damage that gets through, by damage type and by what is hit. */
  damageTable: Readonly<Record<DamageType, Readonly<Record<Armor, number>>>>;
  /** Enemies walk within this many cells to either side of the middle of their lane. */
  laneScatter: number;
  /** Seconds between two enemies of one group coming through a gate. */
  spawnGapSec: number;
  /** A raider goes for the king or a soldier within this many cells of it... */
  peopleSense: number;
  /** ...and lets go of one that has got further away than this. */
  peopleLeash: number;
  /** A person is within an enemy's reach when the way to them is no longer than this. Less than the cost of a wall: someone behind a standing wall is not. */
  peoplePathMax: number;
  /** Raiders and rams attack buildings whose centre is within this many cells of their lane. */
  buildingReach: number;
  /** A raider or a ram turns on such a building when it is this close to it, measured along the lane. */
  levelWith: number;
  /** A hound turns to a mill or a mine once it is within this many cells of it. */
  houndSense: number;
  /** An enemy within this many cells of its lane's wall or of the lane's end goes for the wall or the castle. */
  engageAhead: number;
  /** What it costs an enemy to plan a way through a standing wall, in cells of open ground. */
  wallPathCost: number;
  /** An enemy that neither gets nearer to its goal nor attacks for this long is helped out. */
  stuckSec: number;
  /** Enemies this close to their target, beyond their reach, are a crowd waiting its turn, not stuck. */
  crowdDepth: number;
  /** Soldiers of a barracks have this many times their health and damage at levels 1, 2 and 3. */
  squadLevelMul: PerLevel;
  /** A soldier with a blade goes for an enemy within this many cells of it... */
  soldierSense: number;
  /** ...as long as that enemy is within this many cells of the squad's post. */
  soldierLeash: number;
  /** Cells between two soldiers standing at their post. */
  squadSpacing: number;
  /** A soldier of a squad that follows the king takes on an enemy this near to itself, however far the king has gone. */
  followGuard: number;
  /** A soldier with a blade goes for an enemy only when the way to it is no longer than this. */
  soldierPathMax: number;
  /** How firmly the player's units push each other apart, from 0 (not at all) to 1 (as enemies do): low enough for one to walk through the others. */
  allyPush: number;
  /** A building's own shot does this many times its damage at levels 1, 2 and 3. */
  shotDamageByLevel: PerLevel;
  /** No more than this many shots are in the air at once: a building that would add one waits. */
  maxProjectiles: number;
  /** A night's schedule may hold at most this many enemies, and its last group comes no later than this. */
  maxNightEnemies: number;
  maxNightSec: number;
}

export interface EconomyDef {
  startGold: number;
  castleIncome: PerLevel;
  nights: number;
  /** Score for surviving a night, plus up to `nightScoreCastle` for the castle's remaining health. */
  nightScoreBase: number;
  nightScoreCastle: number;
}

export interface SpotDef {
  id: string;
  kind: Exclude<BuildingKind, 'castle'>;
  /** Top-left cell of the footprint. */
  x: number;
  y: number;
  /** Footprint size in cells; 1 when omitted. */
  w?: number;
  h?: number;
}

export interface GateDef {
  id: string;
  x: number;
  y: number;
  /** The first night on which enemies come through this gate. The wave schedule of a later plan must agree with it. */
  firstNight: number;
}

export interface LaneDef {
  gateId: string;
  /** Polyline in cell units, from the gate to the castle. Cell (x, y) has its centre at (x + 0.5, y + 0.5). */
  points: readonly Vec[];
  wallSpotId: string;
}

export interface LandDef {
  id: string;
  width: number;
  height: number;
  /** One string per row. '.' grass, '=' road, '#' impassable, '~' water. */
  cells: readonly string[];
  castle: Rect;
  spots: readonly SpotDef[];
  gates: readonly GateDef[];
  lanes: readonly LaneDef[];
  /** Where the king stands when a battle begins and where he returns after a fall. */
  kingStart: Vec;
  /** What comes each night: entry 0 is night 1. */
  nights: readonly NightSchedule[];
}

export interface Content {
  economy: EconomyDef;
  buildings: Readonly<Record<BuildingKind, BuildingDef>>;
  lands: Readonly<Record<string, LandDef>>;
  /** Perks and mutations by id. */
  mods: Readonly<Record<string, ModDef>>;
  units: Readonly<Record<string, UnitDef>>;
  combat: CombatDef;
  /** Null in a game without a king: tests use it to watch the enemies alone. */
  king: KingDef | null;
}

/** The castle is not a build spot; its building is stored under this id. */
export const CASTLE_SPOT = 'castle';
```

`src/content/combat.ts` целиком (`followGuard: 1.5`):

```ts
import type { CombatDef } from '../sim/defs';

export const COMBAT: CombatDef = {
  damageTable: {
    normal: { light: 1.0, heavy: 0.6, structure: 0.5 },
    piercing: { light: 1.0, heavy: 1.3, structure: 0.3 },
    siege: { light: 0.6, heavy: 1.0, structure: 2.0 },
  },
  laneScatter: 0.9,
  spawnGapSec: 0.4,
  peopleSense: 3,
  peopleLeash: 4,
  peoplePathMax: 8,
  buildingReach: 2,
  levelWith: 1,
  houndSense: 5,
  engageAhead: 3,
  wallPathCost: 10,
  stuckSec: 5,
  crowdDepth: 4,
  squadLevelMul: [1, 1.25, 1.5],
  soldierSense: 3,
  soldierLeash: 4,
  followGuard: 1.5,
  soldierPathMax: 8,
  squadSpacing: 0.7,
  allyPush: 0.2,
  shotDamageByLevel: [1, 1.5, 2.2],
  maxProjectiles: 60,
  maxNightEnemies: 150,
  maxNightSec: 300,
};
```

`src/sim/soldiers.ts` целиком (боец следующего отряда бьёт и того, кто рядом с ним самим):

```ts
/**
 * What each soldier does on a step. A squad holds its post: soldiers with blades go for an enemy
 * that comes near, as long as it is not too far from the post, and come back when nobody is left;
 * soldiers who shoot keep to their places and shoot from them at whoever is within range.
 */
import type { Vec } from './defs';
import { downhill } from './fields';
import { fieldToCellAlly, type Frame } from './frame';
import { dist } from './geometry';
import { cellIndex } from './grid';
import { launch } from './projectiles';
import { blowDamage } from './rules';
import { slotPoint } from './squads';
import { emit, type GameState, type UnitState } from './state';
import { ticks } from './time';
import { damageUnit, gapTo, nearestEnemies, unitById } from './units';
import type { World } from './world';
import type { Wish } from './enemies';

/** A soldier this close to its place stands still. */
const AT_PLACE = 1e-6;

/** One step of the shortest way to a point for one of the player's units: through its own walls, round everything else. */
function toward(world: World, frame: Frame, u: UnitState, p: Vec): Vec {
  const { grid } = world;
  const cell = cellIndex(grid, Math.floor(u.x), Math.floor(u.y));
  const goal = cellIndex(grid, Math.floor(p.x), Math.floor(p.y));
  if (cell === goal) return p;
  const next = downhill(grid.w, grid.h, frame.costAlly, fieldToCellAlly(world, frame, goal), cell);
  if (next === -1 || next === goal) return p;
  return { x: (next % grid.w) + 0.5, y: Math.floor(next / grid.w) + 0.5 };
}

/**
 * The nearest of the enemies that a soldier with a blade may go for: near enough to it, within the
 * squad's leash, and with a way to it that is not much longer than the straight line.
 */
function nearestToCharge(world: World, frame: Frame, leashed: (e: UnitState) => boolean, u: UnitState, enemies: readonly UnitState[]): UnitState | undefined {
  const { soldierSense, soldierPathMax } = world.content.combat;
  const { grid } = world;
  const here = cellIndex(grid, Math.floor(u.x), Math.floor(u.y));
  let best: UnitState | undefined, bestD = soldierSense;
  for (const e of enemies) {
    const d = dist(u, e);
    if (d > bestD || (best !== undefined && d >= bestD) || !leashed(e)) continue;
    if (fieldToCellAlly(world, frame, cellIndex(grid, Math.floor(e.x), Math.floor(e.y)))[here] > soldierPathMax) continue;
    best = e;
    bestD = d;
  }
  return best;
}

/**
 * Decides what one soldier is after on this step and where it wants to move. A soldier that has its
 * target within reach is marked as attacking; `soldierStrikes` deals the blow later in the step.
 * `enemies` are the enemies alive on the field: none by day.
 */
export function soldierWish(state: GameState, world: World, frame: Frame, enemies: readonly UnitState[], u: UnitState): Wish {
  const m = u.soldier;
  if (!m || u.hp <= 0) return null;
  u.attacking = false;
  const { combat, units } = world.content;
  const attack = units[u.kind].attack;
  const { post, mode } = state.squads[m.squad];

  const shoots = attack.projectileSpeed !== undefined;
  let target = m.targetUnit === null ? undefined : enemies.find((e) => e.id === m.targetUnit);
  if (shoots) {
    // A shooter keeps to the enemy it shoots at while that one is within range, and never leaves its place for one.
    if (target && gapTo(world, u, target) > attack.range) target = undefined;
    target ??= nearestEnemies(state, world, u, { range: attack.range }).at(0);
  } else {
    // A blade goes for an enemy that comes near, and lets go of one that has got too far from the post.
    // A squad that follows the king has its post where he is, and he walks faster than it does: its
    // soldiers also take on whoever is right beside them, or they would be cut down on the way.
    const leashed = (e: UnitState): boolean =>
      dist(post, e) <= combat.soldierLeash || (mode === 'follow' && dist(u, e) <= combat.followGuard);
    if (target && !leashed(target)) target = undefined;
    target ??= nearestToCharge(world, frame, leashed, u, enemies);
  }
  m.targetUnit = target?.id ?? null;
  if (target) {
    u.attacking = gapTo(world, u, target) <= attack.range;
    // A blade stands at its enemy or walks up to it; a shooter shoots on its way to its place.
    if (!shoots) return u.attacking ? null : toward(world, frame, u, target);
  }
  const place = slotPoint(world, post, m.slot);
  return dist(u, place) > AT_PLACE ? toward(world, frame, u, place) : null;
}

/** The blow or the shot of a soldier that has its target within reach, once per attack interval. */
export function soldierStrikes(state: GameState, world: World, u: UnitState): void {
  const m = u.soldier;
  if (!m || u.hp <= 0) return;
  if (u.cooldown > 0) u.cooldown -= 1;
  if (!u.attacking || m.targetUnit === null) return;
  const target = unitById(state, m.targetUnit);
  // Somebody else brought the target down earlier in this step.
  if (!target || target.hp <= 0) { u.attacking = false; return; }
  if (u.cooldown > 0) return;
  const attack = world.content.units[u.kind].attack;
  const damage = blowDamage(state, world, u, attack, target);
  const source = { unitId: u.id, via: 'attack' as const };
  if (attack.projectileSpeed !== undefined) {
    const shot = launch(state, world, { source, from: u, speed: attack.projectileSpeed, damage, damageType: attack.damageType }, target);
    // The air is full: the soldier stays ready.
    if (!shot) return;
    emit(state, { type: 'unitShot', unitId: u.id, projectileId: shot.id, targetId: target.id });
  } else {
    emit(state, { type: 'unitStruck', unitId: u.id, targetIds: [target.id] });
    damageUnit(state, world, target.id, damage, attack.damageType, source);
  }
  u.cooldown = ticks(attack.intervalSec);
}
```

`src/sim/log.ts` целиком (журнал хранит копию команды):

```ts
/**
 * The journal of a stretch of a battle: the state it starts from and every accepted command with
 * the moment it was given. Playing the journal back gives the same stretch, which is how a reported
 * fault is examined.
 *
 * The state of a battle is plain data, so the journal keeps a copy of it whole: it can start at any
 * moment, by day or by night. The game starts a new one at the beginning of a battle, every morning
 * and after every load: a loaded battle counts its steps from zero, so a journal cannot run across
 * a load.
 */
import type { Content } from './defs';
import { applyCommand, type Command, type CommandResult } from './commands';
import type { GameState, Phase } from './state';
import { step } from './step';
import { createWorld, type World } from './world';

export interface LogEntry {
  day: number;
  phase: Phase;
  tick: number;
  cmd: Command;
}

/** The moment the journal was closed and a digest of the whole state then; playing it back must arrive at the same. */
export interface LogOutcome {
  day: number;
  phase: Phase;
  tick: number;
  digest: string;
}

export interface BattleLog {
  /** The battle as it stood when the journal started, without the events not yet drained. */
  base: GameState;
  entries: LogEntry[];
  outcome: LogOutcome | null;
}

/** Starts a journal from the present moment. */
export function startLog(state: GameState): BattleLog {
  return { base: structuredClone({ ...state, events: [] }), entries: [], outcome: null };
}

/** Applies a command and, if it was accepted, writes it down. */
export function issue(state: GameState, world: World, log: BattleLog, cmd: Command): CommandResult {
  const at = { day: state.day, phase: state.phase, tick: state.tick };
  const result = applyCommand(state, world, cmd);
  if (result.ok) log.entries.push({ ...at, cmd: JSON.parse(JSON.stringify(cmd)) as Command });
  return result;
}

/** A short digest of the whole state, events aside: two states with the same digest are, for this purpose, the same. */
export function digestOf(state: GameState): string {
  const text = JSON.stringify({ ...state, events: [] });
  // FNV-1a, 32 bits.
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** Closes the journal with where the battle stands now, so that a replay can be checked against it. */
export function sealLog(state: GameState, log: BattleLog): void {
  log.outcome = { day: state.day, phase: state.phase, tick: state.tick, digest: digestOf(state) };
}

/** More steps than any stretch of a battle takes; a journal that needs more does not belong to this game. */
const MAX_STEPS = 2_000_000;

/**
 * Plays a journal back: takes a copy of its starting state, steps to the moment of each command
 * and applies it. A sealed journal is then played on to the moment it was sealed and checked
 * against what was written down there. Throws when the journal does not fit: the game's data have
 * changed since, or the journal is from another game. The starting state is taken on trust: a
 * journal is a tool of the developer, not something the game reads from a stranger.
 */
export function replay(content: Content, log: BattleLog): { state: GameState; world: World } {
  const state = structuredClone(log.base);
  const world = createWorld(content, state.landId);
  let steps = 0;
  const stepTo = (at: { day: number; phase: Phase; tick: number }): void => {
    while (state.day !== at.day || state.phase !== at.phase || state.tick !== at.tick) {
      const over = state.phase === 'won' || state.phase === 'lost';
      if (over || steps >= MAX_STEPS) {
        throw new Error(`the journal does not fit the battle at day ${at.day}, ${at.phase}, step ${at.tick}`);
      }
      step(state, world);
      steps += 1;
    }
  };
  for (const e of log.entries) {
    stepTo(e);
    const result = applyCommand(state, world, e.cmd);
    if (!result.ok) throw new Error(`the journal's command was refused at day ${e.day}, step ${e.tick}: ${result.reason}`);
  }
  if (log.outcome) {
    const { day, phase, tick, digest } = log.outcome;
    stepTo(log.outcome);
    if (digestOf(state) !== digest) throw new Error(`the journal played out differently by day ${day}, ${phase}, step ${tick}`);
  }
  return { state, world };
}
```

- [ ] **Step 4: Запустить весь набор и проверку типов**

Run: `npm test && npm run typecheck`
Expected: PASS, 40 файлов, 478 тестов (11 новых).

- [ ] **Step 5: Commit**

```bash
git add src tests/orders/follow.test.ts
git commit -m "feat(sim): squads follow the king on order"
```

---

### Task 3: Отряды в сохранении

**Files:**
- Modify: `src/sim/save.ts`
- Modify (тест плана 1): `tests/sim/save.test.ts`
- Test: `tests/orders/save.test.ts`

**Interfaces:**
- Consumes: `SquadMode`, `settlePosts`, `keepUp` (задачи 1–2); `squadOf`, `muster` (план 6).
- Produces (в `save.ts`): `interface SavedSquad { spotId: string; mode: SquadMode; x: number; y: number }`; `interface SaveV2` — прежние поля, `version: 2` и `squads: SavedSquad[]`; `toSave` возвращает `SaveV2`; `fromSave` читает только версию 2. `SaveV1` удалён.

- [ ] **Step 1: Написать падающий тест**

`tests/orders/save.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { fromSave, toSave } from '../../src/sim';
import { WORLD, at, battle, build, order, put, run, squad } from '../squads/helpers';

function ordered() {
  const s = battle();
  build(s, ['BI2:shieldbearers', 'BI1:spearmen', 'BA2:bowmen', 'T1:arrowtower'], 2);
  order(s, { type: 'squadHold', squads: ['BI1'], x: 9.5, y: 9.5 });
  order(s, { type: 'squadFollow', squads: ['BA2'] });
  run(s, 8);
  return s;
}
const stored = (s = ordered()) => JSON.parse(JSON.stringify(toSave(s, WORLD))) as Record<string, any>;

describe('a save', () => {
  it('is of version 2 and keeps the post and the mode of every squad, in the order of the land', () => {
    const save = stored();
    expect(save.version).toBe(2);
    expect(save.squads).toEqual([
      { spotId: 'BA2', mode: 'follow', x: 13, y: 10.8 },
      { spotId: 'BI1', mode: 'hold', x: 9.5, y: 9.5 },
      { spotId: 'BI2', mode: 'hold', x: 19.5, y: 6.5 },
    ]);
  });

  it('brings every squad back to the post it had, in full number', () => {
    const live = ordered();
    const loaded = fromSave(stored(live), CONTENT)!;
    expect(loaded.squads).toEqual(live.squads);
    expect(squad(loaded, 'BI1').map(at)).toEqual(squad(live, 'BI1').map(at));
    expect(squad(loaded, 'BA2').map(at)).toEqual(squad(live, 'BA2').map(at));
    expect(squad(loaded, 'BI2')).toHaveLength(4);
  });

  it('plays on like the battle it was taken from', () => {
    const live = ordered();
    const loaded = fromSave(stored(live), CONTENT)!;
    for (const s of [live, loaded]) {
      // What a save does not keep: where the king stood, the step counter, the events.
      put(s, 13, 9.5);
      s.tick = 0;
      s.events = [];
      order(s, { type: 'squadHold', squads: ['BA2', 'BI2'], x: 16.5, y: 9.5 });
      order(s, { type: 'startNight' });
      run(s, 40);
      s.events = [];
    }
    expect(loaded).toEqual(live);
  });

  it('puts the post of a squad that follows the king where the king is, whatever the save says of it', () => {
    const save = stored();
    save.squads[0] = { spotId: 'BA2', mode: 'follow', x: 3.5, y: 3.5 };
    const loaded = fromSave(save, CONTENT)!;
    expect(loaded.squads.BA2).toEqual({ post: { x: 13, y: 10.8 }, mode: 'follow' });
    expect(at(squad(loaded, 'BA2')[0])).toEqual([12.65, 10.45]);
  });

  it('gives a barracks that was saved without a squad its post by the barracks', () => {
    const save = stored();
    save.squads = save.squads.filter((q: any) => q.spotId !== 'BI1');
    const loaded = fromSave(save, CONTENT)!;
    expect(loaded.squads.BI1).toEqual({ post: { x: 4.5, y: 8.5 }, mode: 'hold' });
  });

  it('moves a post where nobody can stand to the nearest open cell instead of refusing the save', () => {
    const save = stored();
    save.squads[1] = { spotId: 'BI1', mode: 'hold', x: 15.5, y: 5.5 };   // the tower T1 stands there
    const loaded = fromSave(save, CONTENT)!;
    expect(loaded.squads.BI1.post).toEqual({ x: 15.5, y: 4.5 });
  });

  const broken: [string, (s: Record<string, any>) => void][] = [
    ['no list of squads', (s) => { delete s.squads; }],
    ['squads that are not a list', (s) => { s.squads = {}; }],
    ['a squad that is not an object', (s) => { s.squads[0] = 'BA2'; }],
    ['a squad of a tower', (s) => { s.squads[0].spotId = 'T1'; }],
    ['a squad of a barracks that is not built', (s) => { s.squads[0].spotId = 'BA1'; }],
    ['a squad of an unknown spot', (s) => { s.squads[0].spotId = 'constructor'; }],
    ['the same squad twice', (s) => { s.squads.push({ ...s.squads[0] }); }],
    ['an unknown mode', (s) => { s.squads[0].mode = 'charge'; }],
    ['a post that is not a number', (s) => { s.squads[0].x = '13'; }],
    ['a post that is not finite', (s) => { s.squads[0].y = null; }],
    ['a post outside the land', (s) => { s.squads[0].x = 26; }],
    ['a post below zero', (s) => { s.squads[0].y = -0.1; }],
    ['the old version', (s) => { s.version = 1; }],
  ];
  for (const [name, spoil] of broken) {
    it(`is refused with ${name}`, () => {
      const save = stored();
      spoil(save);
      expect(fromSave(save, CONTENT)).toBeNull();
    });
  }
});
```

- [ ] **Step 2: Запустить и убедиться, что падает**

Run: `npx vitest run tests/orders/save.test.ts`
Expected: FAIL: версия сохранения 1, списка отрядов в нём нет, загруженные отряды стоят у казарм.

- [ ] **Step 3: Реализовать**

`src/sim/save.ts` целиком:

```ts
import { CASTLE_SPOT, type BuildingKind, type Content, type Level } from './defs';
import { buildingAt, buildingsInOrder } from './buildings';
import { frameOf } from './frame';
import { inContentOrder, isValidModState, loadoutProblem } from './mods/own';
import type { Json } from './mods/types';
import { newKingState, placeKing } from './king';
import { nightSeed } from './rng';
import { keepUp, settlePosts } from './orders';
import { allowedVariants, dayLimit, refillHp, squadOf, staysRuined } from './rules';
import { muster } from './squads';
import type { BuildingState, GameState, Loadout, SquadMode } from './state';
import { createWorld, type World } from './world';

export interface SavedBuilding {
  spotId: string;
  variantId: string | null;
  level: Level;
  ruined: boolean;
  growth: number;
}

export interface SavedSquad {
  /** Spot id of the barracks. */
  spotId: string;
  mode: SquadMode;
  /** The squad's post. */
  x: number;
  y: number;
}

export interface SaveV2 {
  version: 2;
  landId: string;
  seed: number;
  day: number;
  gold: number;
  buildings: SavedBuilding[];
  nightScores: number[];
  loadout: Loadout;
  modState: Record<string, Json>;
  dayTicksLeft: number | null;
  /** One entry per squad on the field. */
  squads: SavedSquad[];
}

/** Snapshot of a battle. Only days are saved: a night closed half-way is replayed from its day. */
export function toSave(state: GameState, world: World): SaveV2 {
  if (state.phase !== 'day') throw new Error(`cannot save during ${state.phase}`);
  return {
    version: 2,
    landId: state.landId,
    seed: state.seed,
    day: state.day,
    gold: state.gold,
    buildings: buildingsInOrder(state, world).map((b) => ({
      spotId: b.spotId,
      variantId: b.variantId,
      level: b.level,
      ruined: b.ruined,
      growth: b.growth,
    })),
    nightScores: [...state.nightScores],
    loadout: { perks: [...state.loadout.perks], mutations: [...state.loadout.mutations] },
    modState: structuredClone(state.modState),
    dayTicksLeft: state.dayTicksLeft,
    // In the order of the land's spots, like the buildings.
    squads: world.land.spots.filter((spot) => Object.hasOwn(state.squads, spot.id)).map((spot) => {
      const s = state.squads[spot.id];
      return { spotId: spot.id, mode: s.mode, x: s.post.x, y: s.post.y };
    }),
  };
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;
const isStrings = (v: unknown): v is string[] => Array.isArray(v) && v.every((s) => typeof s === 'string');

/**
 * Rebuilds a battle from stored data. Returns null for anything that is not a valid save; never throws.
 * The caller makes the battle's world with `createWorld(content, state.landId)`.
 */
export function fromSave(raw: unknown, content: Content): GameState | null {
  try {
    return parse(raw, content);
  } catch {
    return null;
  }
}

function parse(raw: unknown, content: Content): GameState | null {
  if (!isObject(raw) || raw.version !== 2) return null;
  if (typeof raw.landId !== 'string' || !Object.hasOwn(content.lands, raw.landId)) return null;
  const world = createWorld(content, raw.landId);
  if (typeof raw.seed !== 'number' || raw.seed !== (raw.seed | 0)) return null;
  if (!isCount(raw.day) || raw.day < 1 || raw.day > content.economy.nights) return null;
  if (!isCount(raw.gold)) return null;
  if (!Array.isArray(raw.nightScores) || !raw.nightScores.every(isCount)) return null;
  if (raw.nightScores.length !== raw.day - 1) return null;
  if (!isObject(raw.loadout) || !isStrings(raw.loadout.perks) || !isStrings(raw.loadout.mutations)) return null;
  const loadout: Loadout = { perks: [...raw.loadout.perks], mutations: [...raw.loadout.mutations] };
  if (loadoutProblem(content, loadout) !== null) return null;
  const ordered = inContentOrder(content, loadout);
  if (ordered.perks.join() !== loadout.perks.join() || ordered.mutations.join() !== loadout.mutations.join()) return null;
  if (!isObject(raw.modState) || !isValidModState(content, loadout, raw.modState)) return null;
  if (raw.dayTicksLeft !== null && !isCount(raw.dayTicksLeft)) return null;
  if (!Array.isArray(raw.buildings) || !Array.isArray(raw.squads)) return null;

  // The rules are asked with the loadout already in place: what a save may contain depends on it.
  const state: GameState = {
    landId: world.land.id,
    seed: raw.seed,
    rng: nightSeed(raw.seed, raw.day),
    day: raw.day,
    phase: 'day',
    gold: raw.gold,
    buildings: {},
    nightScores: [...(raw.nightScores as number[])],
    loadout,
    modState: structuredClone(raw.modState) as Record<string, Json>,
    timers: [],
    dayTicksLeft: raw.dayTicksLeft as number | null,
    tick: 0,
    units: [],
    nextUnitId: 1,
    spawns: [],
    squads: {},
    projectiles: [],
    nextProjectileId: 1,
    reload: {},
    king: newKingState(),
    events: [],
  };

  // First the shape of every building, then the rules: the rules are asked with all buildings in place.
  const parsed: BuildingState[] = [];
  const seen = new Set<string>();
  for (const item of raw.buildings as unknown[]) {
    if (!isObject(item) || typeof item.spotId !== 'string' || seen.has(item.spotId)) return null;
    seen.add(item.spotId);
    const kind: BuildingKind | undefined = item.spotId === CASTLE_SPOT ? 'castle' : world.spots.get(item.spotId)?.kind;
    if (!kind) return null;
    if (item.level !== 1 && item.level !== 2 && item.level !== 3) return null;
    if (typeof item.ruined !== 'boolean' || !isCount(item.growth)) return null;
    if (item.variantId !== null && typeof item.variantId !== 'string') return null;
    parsed.push({
      spotId: item.spotId,
      kind,
      variantId: item.variantId,
      level: item.level,
      hp: 0,
      ruined: item.ruined,
      destroyedTonight: false,
      growth: item.growth,
    });
  }
  const castle = parsed.find((b) => b.spotId === CASTLE_SPOT);
  if (!castle || castle.ruined) return null;
  if (parsed.some((b) => b.level > castle.level)) return null;
  for (const b of parsed) state.buildings[b.spotId] = b;

  for (const b of parsed) {
    if (b.ruined && !staysRuined(state, world, b)) return null;
    const castleWithoutVariant = b.kind === 'castle' && b.level === 1;
    const variantOk = castleWithoutVariant
      ? b.variantId === null
      : allowedVariants(state, world, b.kind).some((v) => v.id === b.variantId);
    if (!variantOk) return null;
  }

  // Health is filled in last, with every building in place and checked.
  refillHp(state, world, parsed.filter((b) => !b.ruined));

  // The day's countdown exists exactly when a modifier limits the day. A countdown longer than the
  // limit is cut to it rather than refused: the limit is a balance number and may change between versions.
  const limit = dayLimit(state, world);
  const left = state.dayTicksLeft;
  if (limit === null ? left !== null : left === null || left < 1) return null;
  if (limit !== null) state.dayTicksLeft = Math.min(left!, limit);
  placeKing(state, world);

  // A squad may be saved only for a barracks that has one, once, with a post inside the land. A post
  // where nobody can stand any more is moved, not refused: the land's data may change between versions.
  const frame = frameOf(state, world);
  for (const item of raw.squads as unknown[]) {
    if (!isObject(item) || typeof item.spotId !== 'string' || Object.hasOwn(state.squads, item.spotId)) return null;
    const b = buildingAt(state, item.spotId);
    if (!b || squadOf(state, world, b) === null) return null;
    if (item.mode !== 'hold' && item.mode !== 'follow') return null;
    const { x, y } = item;
    if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) return null;
    if (x < 0 || y < 0 || x >= world.grid.w || y >= world.grid.h) return null;
    state.squads[item.spotId] = { post: { x, y }, mode: item.mode };
  }
  settlePosts(state, world, frame);
  keepUp(state, world);
  muster(state, world);
  return state;
}
```

- [ ] **Step 4: Привести тест плана 1**

В `tests/sim/save.test.ts` три правки: тип `SaveV1` в импорте и в `roundTrip` становится `SaveV2`, а «другая версия» — теперь первая:

```ts
import { CASTLE_SPOT, buildingsInOrder, fromSave, toSave, type SaveV2 } from '../../src/sim';
```

```ts
const roundTrip = (save: SaveV2) => JSON.parse(JSON.stringify(save)) as unknown;
```

```ts
    ['another version', (s) => ({ ...s, version: 1 })],
```

- [ ] **Step 5: Запустить весь набор и проверку типов**

Run: `npm test && npm run typecheck`
Expected: PASS, 41 файл, 497 тестов (19 новых).

- [ ] **Step 6: Commit**

```bash
git add src/sim/save.ts tests/sim/save.test.ts tests/orders/save.test.ts
git commit -m "feat(sim): squads' posts and modes in the save; save format version 2"
```

---

## Что получает план 8

**Готово — вся симуляция этапа 1а:** сутки, экономика, модификаторы, враги и волны, король, башни и Цитадель, отряды и приказы, сохранение, журнал команд. Боту доступно всё, что доступно игроку: команды `build`, `upgrade`, `repair`, `startNight`, `move`, `ability`, `squadHold`, `squadFollow`, `squadHome`.

**Что должен измерить план 8 в первую очередь** (наблюдения планов 4–6, числа спеки не трогались):
- Башни сильны: три-четыре стрелковые башни и две стены без хозяйства и без короля держат ночи 1–6. Спека требует, чтобы оборону приходилось строить со второй ночи, а казармы — ко второй-третьей (раздел 6.4, «Темп»). Нужен бот «только башни» с целью «не дальше ночи 3–4».
- Король бьёт дальше большинства врагов и может бить, отходя, и из-за своей стены. Нужен бот «водит и бьёт»; цель — вторая ночь так не выигрывается.
- Отряды без приказов стоят у казарм: клинки — перед казармой у линии, стрелки — за ней. Спека говорит, что в прогоне «отряды остаются у своих казарм»; стоит добавить стратегию, которая отводит отряды за стену, — иначе прогон не увидит того, как отрядами играют на самом деле. Свои ходят сквозь свои стены: боец с клинком выходит на врага у стены и встаёт в проходе, где бьют его, а не стену.
- Четыре отряда первого уровня без башен, стен и короля выигрывают ночи 1–4 (прогон плана 6). Вместе с башнями это значит, что любая оборона «в одну сторону» пока проходит первые ночи; цели темпа требуют обратного.
- Исход ночи в прогоне плана 6 ни разу не зависел от зерна: случайность расписания мала. Отчёт плана 8 должен показать разброс по зёрнам, а не только долю побед.
- Защита от зависания (`unitUnstuck`) после правок плана 6 в 360 ночах не сработала ни разу; считать её срабатывания в отчёте прогона.

**Для плана сцены и интерфейса:**
- Панель отрядов читает `squadReport`; выбор отрядов и «Все» — состояние панели.
- Тап по земле → `squadHold` с точкой тапа; отказ `bad-point` показывается игроку (точка на скале или здании). Тап по королю → `squadFollow`; тап по своей казарме → `squadHome`.
- Событие `squadOrdered` — отметка на карте и звук.
