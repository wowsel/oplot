# План 5: башни, Цитадель и снаряды — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Здания стреляют: стрелковая башня, камнемёт и замок-Цитадель ночью сами выбирают врагов, выпускают снаряды, а снаряды долетают и наносят урон.

**Architecture:** Выстрел — запись в данных (`BuildingAttackDef`): у башни она лежит в варианте, у Цитадели — в модификаторе, как и было. Что стреляет здание и как сильно, отвечает одно правило `buildingAttack` в `rules.ts`. Снаряд — простая запись в `state.projectiles`: он летит за врагом, в которого целились, и приземляется там, где этот враг находится или был замечен в последний раз. Перезарядка зданий лежит в `state.reload` и, как снаряды, живёт только ночью и не сохраняется.

**Tech Stack:** TypeScript 7.0.2, Vitest 5.0.3, Node 24. Новых зависимостей нет.

**Spec:** `docs/superpowers/specs/2026-10-02-game-concept-and-vertical-slice-design.md` — раздел 5.1 (урон башен по уровням), 5.3 (Цитадель, Арсенал, башня), 5.4 (урон и броня), 9.3 (снаряды в состоянии, событие «выстрел», порядок систем), 9.9 (до 60 снарядов), приложение (числа башен и Цитадели).

Это пятый из восьми планов этапа 1а. Он выполняется после плана 4 (`2026-10-02-plan-4-king.md`).

| План | Что делает |
|---|---|
| 1 | каркас, сутки, экономика, сохранение |
| 2 | механизм модификаторов |
| 3 | ночь: шаг, движение, враги, волны, журнал команд |
| 4 | король: движение, оружие, «Натиск», падение и возвращение; враги против людей |
| 5 (этот) | башни и Цитадель, снаряды |
| 6 | отряды казарм: бойцы на поле, ближний бой и стрельба, утро |
| 7 | приказы отрядам, отряды в сохранении |
| 8 | боты, прогон баланса, настройка чисел |

Прежний план «отряды, башни и снаряды» разделён на два: стрельба зданий не зависит от отрядов, а отряды (много своих юнитов, приказы, сохранение) — самая большая часть защитников и получают свой план. Стрелки отрядов возьмут снаряды отсюда.

## Global Constraints

- Все ограничения планов 1–4 остаются в силе: `src/sim` импортирует только себя; состояние — простые данные; числа баланса — в `src/content`; никакой случайности, кроме `nextRandom`, и никаких часов; секунды переводятся в шаги через `ticks`.
- Пакеты ставятся только без установочных скриптов (`.npmrc` с `ignore-scripts=true`). Этот план ничего не ставит.
- Чем стреляет здание, спрашивается только через `buildingAttack` из `rules.ts`: сцена покажет дальность стреляющей башни по тому же ответу. (Смоляная башня этапа 3 не стреляет, а действует вокруг себя; ей понадобится своё правило.)
- Снаряды и перезарядка зданий не сохраняются: ночь не сохраняется. Формат сохранения не меняется.
- В воздухе не больше 60 снарядов (`maxProjectiles`); шаг симуляции — до 4 мс при 150 врагах.
- **Тесты планов 1–3 остаются проверкой врагов «без помех»**: их общий мир собирается без короля и с башнями, которые не стреляют. Ни одно ожидание в них не меняется, кроме одного: запись выстрела Цитадели в `tests/mods/flags.test.ts` получила скорость снаряда.
- Названия — свои; ничего из чужих игр.
- Работа ведётся в ветке `feat/towers`, созданной от `feat/king`. Коммит после каждой задачи.

## Как устроена стрельба

**Данные.** `BuildingAttackDef`: урон, тип урона, интервал, дальность, скорость снаряда и три необязательных поля — `minRange` (ближе не стреляет), `targets` (сколько целей за залп), `splash` (радиус урона вокруг места падения). У стрелковой башни и камнемёта выстрел записан в варианте (`VariantDef.attack`) для первого уровня; урон на втором и третьем уровне — ×1,5 и ×2,2 (`shotDamageByLevel`). У Цитадели выстрел кладёт модификатор варианта, по записи на уровень; такая запись берётся как написана, без множителя уровня: в спеке для Цитадели числа указаны явно.

**Правило.** `buildingAttack(state, world, b)` → свой выстрел варианта с уроном по уровню → запись `building.attack` от модификаторов (если есть, она заменяет свой выстрел) → поправки к числу `building.damage` (этим «Арсенал» этапа 3 усилит башни). `null` — здание не стреляет.

**Выбор цели.** Стоящее здание, у которого кончилась перезарядка, берёт ближайших врагов в дальности — столько, сколько целей в залпе, по одному снаряду на каждого. Дальность меряется от стен здания (ближайшей точки его основания) до края врага — так же, как враги меряют свою дальность до здания; `minRange` — от середины здания до середины врага. Поиск ближайших — общая функция `nearestEnemies` в `units.ts`; ей же теперь пользуется король, ею будут пользоваться стрелки отрядов. Из двух одинаково близких выбирается тот, кто раньше вышел на поле. Если врагов в дальности нет, здание остаётся заряженным и стреляет на том шаге, когда враг появится.

**Снаряд.** Вылетает из середины здания и каждый шаг летит к врагу, в которого целились, — туда, где тот сейчас. Снаряд не промахивается по живой цели. Если цель пала раньше, он долетает до места, где её видели в последний раз. Приземлившись, снаряд без `splash` ранит только свою цель (если она ещё там), снаряд со `splash` — всех врагов, чья середина не дальше радиуса от места падения (так же считается удар Вожака по площади). Своих снаряды не ранят никогда. Урон снаряда фиксируется в момент выстрела.

**Предел.** Когда в воздухе уже `maxProjectiles` снарядов, здание не стреляет и остаётся заряженным.

**Конец ночи.** Снаряды в воздухе пропадают вместе с врагами, без события приземления; перезарядка сбрасывается. Сцена убирает их картинки по `nightEnded` и `battleEnded`.

## Порядок систем на ночном шаге

1. таймеры модификаторов; появление врагов;
2. выбор целей врагами;
3. движение: враги, король, эффекты, расталкивание, учёт пути;
4. удары: король, затем враги;
5. **выстрелы зданий (`shoot`), затем полёт снарядов (`fly`)** — снаряд, выпущенный на этом шаге, на нём же пролетает первый отрезок;
6. уборка павших; судьба короля;
7. конец ночи.

Здание, разрушенное ударом врага на этом шаге, на нём уже не стреляет. Его снаряды, которые уже в воздухе, долетают.

## Решения и отступления от спеки

- **Снаряд летит за целью и не промахивается.** Спека про полёт ничего не говорит. Выстрел «в точку» по идущему врагу при скорости камня 6 клеток в секунду падал бы мимо почти всегда (за 0,8 с полёта мародёр уходит на 1,3 клетки при радиусе урона 1,2), и башни пришлось бы учить упреждению по кривым линиям. Наведение проще, честнее для игрока и воспроизводимо.
- **Ближайший враг, а не «первый к замку», и без памяти о прошлой цели.** Так игрок видит, почему башня стреляет именно сюда; так же выбирает цель король. Цена: по колонне, идущей мимо, урон размазывается. Если прогон баланса покажет, что это мешает, правило меняется в одном месте (`nearestEnemies`), а память о цели ляжет рядом с перезарядкой.
- **Перебор урона не предотвращается.** Башня может выпустить снаряд во врага, которого добьёт уже летящий. Это потеря одного выстрела, и она видна игроку; учёт «обещанного урона» отложен до тех пор, пока баланс его не потребует.
- **Дальность — от стен здания.** Спека говорит «в радиусе 6,5» и не говорит, откуда. От середины замка Цитадель не доставала бы до врагов, которые ломают её же стены в западном и восточном проходах (они стоят в 6,7 клетки от середины); от стен — достаёт. Для башни в одну клетку это прибавка в полклетки.
- **Радиус урона камня — до середины врага**, 1,2 клетки, как в спеке; до края вышло бы в полтора раза больше площади.
- **Наведение камня — рычаг баланса.** Камень, который не промахивается, снимает слабость камнемёта против быстрых гончих. Если камнемёт окажется слишком хорош, первым меняется это: камень летит в точку.
- **Числа, которых нет в спеке:** скорость стрелы и выстрела Цитадели — 12 клеток в секунду, камня — 6. Проверка данных требует, чтобы снаряд был быстрее самого быстрого врага.
- **Камнемёт «не бьёт ближе 2 клеток» — про выбор цели.** Камень, упавший на дальнюю цель, ранит и тех, кто оказался рядом с ней ближе 2 клеток к башне.
- **Урон по площади полный по всему радиусу**, без ослабления к краю.
- **`AttackDef` из плана 2 стал `BuildingAttackDef`** и переехал в `defs.ts`; у него появились скорость и поля камнемёта. План 2 называл этот тип предварительным.
- **Перезарядка — отдельная таблица `state.reload`, а не поле здания.** Так форма здания, которую проверяют сохранение и тесты планов 1–2, не меняется.
- **«Достаёт летающих» / «не бьёт по летающим»** — без действия до этапа 4: летающих врагов на этапе 1 нет, и поля под них не заводятся.

## Review Focus

1. **Цель пала, пока снаряд летел.** Ожидание: стрела падает туда, где цель была, и никого не ранит — даже врага, стоящего на том же месте; камень ранит тех, кто рядом. Тесты — в задачах 2 и 3.
2. **Свои в зоне поражения камня.** Ожидание: король посреди взрыва невредим. Тест — в задаче 3.
3. **Здание разрушено с летящими снарядами; ночь кончилась с летящими снарядами.** Ожидание: первые долетают, вторые пропадают, новая ночь начинается с пустым воздухом и номерами с 1. Тесты — в задаче 2.
4. **Снарядов больше предела.** Ожидание: лишние выстрелы ждут и происходят, как только место освободилось; предел не превышается ни на одном шаге. Тест — в задаче 3.
5. **Один враг на залп из двух снарядов; место в воздухе на один снаряд из двух.** Ожидание: один снаряд, а не два в одного; здание перезаряжается. Тесты — в задаче 3.
6. **Журнал начат посреди ночи, со снарядами в воздухе.** Ожидание: бой воспроизводится до того же состояния. Тест — в задаче 2.
7. **Король отбросил врага, в которого летит стрела.** Ожидание: стрела находит его там, куда он отлетел. Тест — в задаче 2.

## Структура файлов

```
src/sim/
  projectiles.ts  снаряды: пуск, полёт, приземление
  towers.ts       выстрелы зданий
  меняются: defs.ts, state.ts, rules.ts, game.ts, save.ts, night.ts, step.ts, index.ts, units.ts, king.ts, mods/types.ts
src/content/
  меняются: buildings.ts (выстрелы башен), combat.ts, variant-mods.ts (скорость выстрела Цитадели)
tests/towers/
  helpers.ts
  rules.test.ts, shots.test.ts, volleys.test.ts
tests/combat/helpers.ts, tests/mods/flags.test.ts   правки из задачи 1
```

---

### Task 1: Выстрел здания в данных и в правилах

**Files:**
- Modify: `src/sim/defs.ts`, `src/sim/mods/types.ts`, `src/sim/state.ts`, `src/sim/rules.ts`, `src/sim/game.ts`, `src/sim/save.ts`, `src/sim/night.ts`
- Modify: `src/content/buildings.ts`, `src/content/combat.ts`, `src/content/variant-mods.ts`
- Modify (тесты прежних планов): `tests/combat/helpers.ts`, `tests/mods/flags.test.ts`
- Test: `tests/towers/helpers.ts`, `tests/towers/rules.test.ts`

**Interfaces:**
- Consumes (планы 1–4): `variantOf`, `recordIn`, `statIn`, `activeMods`, `ActiveMod`, `BuildingState`, `createGame`, `fromSave`, `endNight`; помощники `tests/king/helpers.ts`.
- Produces (в `defs.ts`): `interface BuildingAttackDef { damage; damageType; intervalSec; range; minRange?; targets?; splash?; speed }`; у `VariantDef` — необязательное `attack: BuildingAttackDef`; у `CombatDef` — `shotDamageByLevel: PerLevel` и `maxProjectiles: number`.
- Produces (в `mods/types.ts`): ключ числа `'building.damage'`; место записи `'building.attack'` теперь типа `BuildingAttackDef | null`; `AttackDef` удалён.
- Produces (в `state.ts`): `interface ProjectileState { id; source: DamageSource; x; y; targetId; toX; toY; speed; damage; damageType; splash }` (скорость — в клетках за шаг; `source` — кто стрелял, ему засчитываются попадания); `GameState.projectiles: ProjectileState[]`, `GameState.nextProjectileId: number`, `GameState.reload: Record<string, number>`; события `{ type: 'buildingShot'; spotId; projectileId; targetId }` и `{ type: 'projectileLanded'; projectileId; x; y; hitIds: number[] }`.
- Produces (из `rules.ts`): `buildingAttack(state, world, b: BuildingState, mods?: readonly ActiveMod[]): BuildingAttackDef | null`.
- Меняется: `createGame` и `fromSave` заводят пустые `projectiles`, `reload` и `nextProjectileId = 1`; `endNight` сбрасывает их.
- Produces (в `tests/towers/helpers.ts`): всё из `tests/king/helpers.ts` и ещё `build(state, spots, level?, world?)`, `nightWith(spots, level?, world?)`, `post(state, kind, x, y, world?)` — враг, который стоит, где поставили; `shots(events, spotId?)`, `landings(events)`, `hitsOn(events, unitId)`.
- Меняется `tests/combat/helpers.ts`: `QUIET` — данные игры без короля и без выстрелов у башен.

Типы и состояние всего плана заводятся здесь; стрелять здания начнут в задаче 2. До тех пор башни с выстрелом в данных ведут себя как раньше.

- [ ] **Step 1: Создать ветку и написать помощников и падающий тест**

```bash
cd /home/ubuntu/git/thegame
git checkout feat/king && git checkout -b feat/towers
mkdir -p tests/towers
```

`tests/towers/helpers.ts`:

```ts
import { CASTLE_SPOT, spawnEnemy, type GameEvent, type GameState, type UnitState, type World } from '../../src/sim';
import { WORLD, battle, emptyNight, order, put } from '../king/helpers';

export * from '../king/helpers';

/** Builds on the listed spots, each as "spot:variant", raising the castle first when a level above 1 is asked for. */
export function build(state: GameState, spots: string[], level: 1 | 2 | 3 = 1, world: World = WORLD): void {
  if (level >= 2 && state.buildings[CASTLE_SPOT].level < 2) order(state, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'court' }, world);
  if (level >= 3 && state.buildings[CASTLE_SPOT].level < 3) order(state, { type: 'upgrade', spotId: CASTLE_SPOT }, world);
  for (const entry of spots) {
    const [spotId, variantId] = entry.split(':');
    order(state, { type: 'build', spotId, variantId }, world);
    for (let l = 2; l <= level; l += 1) order(state, { type: 'upgrade', spotId }, world);
  }
}

/** A night to which nobody comes, with these buildings standing and the king out of everybody's way. */
export function nightWith(spots: string[], level: 1 | 2 | 3 = 1, world: World = WORLD): GameState {
  const s = battle(world);
  build(s, spots, level, world);
  emptyNight(s, world);
  put(s, 13.5, 13.5);
  return s;
}

/** An enemy that stands where it is put. */
export function post(state: GameState, kind: string, x: number, y: number, world: World = WORLD): UnitState {
  const u = spawnEnemy(state, world, kind, 'west');
  u.x = x;
  u.y = y;
  u.speed = 0;
  return u;
}

export const shots = (events: GameEvent[], spotId?: string) =>
  events.filter((e) => e.type === 'buildingShot' && (spotId === undefined || e.spotId === spotId)) as Extract<GameEvent, { type: 'buildingShot' }>[];
export const landings = (events: GameEvent[]) =>
  events.filter((e) => e.type === 'projectileLanded') as Extract<GameEvent, { type: 'projectileLanded' }>[];
export const hitsOn = (events: GameEvent[], unitId: number) =>
  events.filter((e) => e.type === 'unitHit' && e.unitId === unitId) as Extract<GameEvent, { type: 'unitHit' }>[];
```

`tests/towers/rules.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { CASTLE_SPOT, buildingAttack, createGame, createWorld, fromSave, toSave, type ModDef } from '../../src/sim';
import { WORLD, battle, build, order, withMods } from './helpers';

describe('the shot of a building', () => {
  it('is its variant\'s own, and does ×1.5 and ×2.2 the damage at levels 2 and 3', () => {
    const s = battle();
    build(s, ['T1:arrowtower', 'T2:catapult']);
    expect(buildingAttack(s, WORLD, s.buildings.T1)).toEqual({ damage: 12, damageType: 'normal', intervalSec: 0.7, range: 5.5, speed: 12 });
    expect(buildingAttack(s, WORLD, s.buildings.T2)).toEqual({
      damage: 30, damageType: 'normal', intervalSec: 3, range: 6.5, minRange: 2, splash: 1.2, speed: 6,
    });
    build(s, [], 3);
    order(s, { type: 'upgrade', spotId: 'T1' });
    order(s, { type: 'upgrade', spotId: 'T2' });
    expect(buildingAttack(s, WORLD, s.buildings.T1)!.damage).toBeCloseTo(18);
    expect(buildingAttack(s, WORLD, s.buildings.T2)!.damage).toBeCloseTo(45);
    order(s, { type: 'upgrade', spotId: 'T1' });
    expect(buildingAttack(s, WORLD, s.buildings.T1)).toMatchObject({ intervalSec: 0.7, range: 5.5 });
    expect(buildingAttack(s, WORLD, s.buildings.T1)!.damage).toBeCloseTo(26.4);
  });

  it('is nothing for a building that does not shoot', () => {
    const s = battle();
    build(s, ['M1:windmill', 'W1:wall', 'R1:goldmine', 'BA1:bowmen', 'BI1:spearmen']);
    for (const b of Object.values(s.buildings)) expect(buildingAttack(s, WORLD, b), b.spotId).toBeNull();
    build(s, [], 3);                                      // a castle of the Royal Court
    expect(buildingAttack(s, WORLD, s.buildings[CASTLE_SPOT])).toBeNull();
  });

  it('is the Citadel\'s as written, whatever the level: 12 at level 2, 18 at two targets at level 3', () => {
    const s = battle();
    order(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'citadel' });
    expect(buildingAttack(s, WORLD, s.buildings[CASTLE_SPOT])).toEqual({ damage: 12, damageType: 'normal', intervalSec: 0.6, range: 6.5, speed: 12 });
    order(s, { type: 'upgrade', spotId: CASTLE_SPOT });
    expect(buildingAttack(s, WORLD, s.buildings[CASTLE_SPOT])).toEqual({
      damage: 18, damageType: 'normal', intervalSec: 0.6, range: 6.5, speed: 12, targets: 2,
    });
  });

  it('is stronger with what strengthens the buildings it is meant for', () => {
    const mods: Record<string, ModDef> = {
      arsenal: { id: 'arsenal', stats: [{ stat: 'building.damage', op: 'mul', value: 1.2, only: { kinds: ['tower'] } }] },
    };
    const world = createWorld(withMods(mods), 'greenford');
    const s = createGame(world, { seed: 1, loadout: { perks: ['arsenal'], mutations: [] } });
    s.gold = 999;
    order(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'citadel' }, world);
    build(s, ['T1:arrowtower'], 2, world);
    expect(buildingAttack(s, world, s.buildings.T1)!.damage).toBeCloseTo(12 * 1.5 * 1.2);
    expect(buildingAttack(s, world, s.buildings[CASTLE_SPOT])!.damage).toBe(12);
  });

  it('is the one a modifier puts in its place, taken as written', () => {
    const ballista = { damage: 40, damageType: 'piercing' as const, intervalSec: 2, range: 8, speed: 20 };
    const mods: Record<string, ModDef> = {
      ballistae: { id: 'ballistae', records: [{ slot: 'building.attack', value: ballista, only: { kinds: ['tower'] } }] },
    };
    const world = createWorld(withMods(mods), 'greenford');
    const s = createGame(world, { seed: 1, loadout: { perks: ['ballistae'], mutations: [] } });
    s.gold = 999;
    build(s, ['T1:catapult', 'M1:windmill'], 2, world);
    expect(buildingAttack(s, world, s.buildings.T1)).toEqual(ballista);
    expect(buildingAttack(s, world, s.buildings.M1)).toBeNull();
  });
});

describe('the data of the shots', () => {
  it('gives every tower a shot that can be made', () => {
    for (const v of CONTENT.buildings.tower.variants.filter((x) => !x.locked)) {
      const a = v.attack!;
      expect(a, v.id).toBeDefined();
      expect(a.damage > 0 && a.intervalSec > 0 && a.speed > 0 && a.range > (a.minRange ?? 0), v.id).toBe(true);
      // A shot must not fall behind the fastest enemy.
      expect(a.speed, v.id).toBeGreaterThan(Math.max(...Object.values(CONTENT.units).map((u) => u.speed)));
    }
    expect(CONTENT.combat.shotDamageByLevel).toEqual([1, 1.5, 2.2]);
    expect(CONTENT.combat.maxProjectiles).toBe(60);
  });

  it('keeps the shots out of every other building', () => {
    for (const def of Object.values(CONTENT.buildings)) {
      if (def.kind !== 'tower') for (const v of def.variants) expect(v.attack, v.id).toBeUndefined();
    }
  });
});

describe('a battle', () => {
  it('begins, and is loaded, with nothing in the air', () => {
    const s = battle();
    expect(s).toMatchObject({ projectiles: [], nextProjectileId: 1, reload: {} });
    const loaded = fromSave(JSON.parse(JSON.stringify(toSave(s, WORLD))), CONTENT)!;
    expect(loaded).toMatchObject({ projectiles: [], nextProjectileId: 1, reload: {} });
  });
});
```

- [ ] **Step 2: Запустить и убедиться, что падает**

Run: `npx vitest run tests/towers/rules.test.ts`
Expected: FAIL, `buildingAttack` не экспортируется из `src/sim`.

- [ ] **Step 3: Типы и данные**

`src/sim/defs.ts` целиком (добавлены `BuildingAttackDef`, `VariantDef.attack`, `shotDamageByLevel` и `maxProjectiles` в `CombatDef`):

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

`src/sim/mods/types.ts` целиком (число `building.damage`; запись `building.attack` — `BuildingAttackDef`; `AttackDef` удалён):

```ts
/**
 * Shapes of modifiers: perks, mutations and the effects of building variants. A modifier is a module
 * in src/content; the simulation only knows these types.
 */
import type { AbilityDef, BuildingAttackDef, BuildingKind, DamageType, PerLevel, Side, UnitAttackDef } from '../defs';
import type { BuildingState, DamageSource, GameState, UnitState } from '../state';
import type { World } from '../world';

/** Values that survive JSON: what a modifier may keep in the game state. */
export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

/** Numbers a modifier may change. */
export type StatKey =
  | 'unit.maxHp'
  | 'unit.speed'
  | 'unit.damage'
  | 'king.respawnSec'
  | 'king.abilityCooldownSec'
  | 'building.maxHp'
  | 'building.income'
  | 'building.repairCost'
  | 'building.damage'
  | 'stoneDiscountPct'
  | 'startGold'
  | 'dayLimitTicks';

/**
 * How a rule changes a number. They are applied in this order whatever the order of the modifiers:
 * every `add`, then every `mul`, then `atLeast` (the largest wins), then `atMost` (the smallest wins).
 */
export type StatOp = 'add' | 'mul' | 'atLeast' | 'atMost';

/** Which subjects a rule applies to. An empty filter means all of them. */
export interface Only {
  /** Only the building that carries the modifier (for effects of building variants). */
  owner?: true;
  /** Only buildings of these kinds. */
  kinds?: readonly BuildingKind[];
  /** Only units of this side. */
  side?: Side;
  /** Only units of these kinds. */
  units?: readonly string[];
}

/** What a number belongs to: a building, a kind of unit, or the battle as a whole. */
export type Subject = BuildingState | UnitSubject | null;

export interface UnitSubject {
  unit: string;
  side: Side;
}

export interface StatRule {
  stat: StatKey;
  op: StatOp;
  /** One number, or one per level: of the owner if the modifier has one, otherwise of the subject. */
  value: number | PerLevel;
  only?: Only;
}

/** Switches that the rules read. On when any active modifier lists it. */
export type FlagKey = 'allBuildingsRuin' | 'kingStaysFallen' | `unlock.${string}`;

/** Records a modifier may put in place of the usual one. */
export interface RecordSlots {
  /** The shot of a building: its variant's own, unless a modifier puts another in its place. Taken as written, whatever the level. */
  'building.attack': BuildingAttackDef | null;
  'king.weapon': UnitAttackDef;
  'king.ability': AbilityDef;
}

export type RecordRule = {
  [K in keyof RecordSlots]: {
    slot: K;
    /** One record, or one per level of the owner (or of the subject, when there is no owner). */
    value: RecordSlots[K] | readonly [RecordSlots[K], RecordSlots[K], RecordSlots[K]];
    only?: Only;
  };
}[keyof RecordSlots];

/** One group of enemies entering together through one gate. */
export interface SubwaveDef {
  /** Seconds from the start of the night. */
  atSec: number;
  gateId: string;
  units: readonly { enemy: string; count: number }[];
}

export type NightSchedule = readonly SubwaveDef[];

export interface BuildingHit {
  building: BuildingState;
  amount: number;
  source: DamageSource;
}

export interface UnitHit {
  unit: UnitState;
  /** Health the hit takes, after armour. */
  amount: number;
  damageType: DamageType;
  source: DamageSource;
}

/** A countdown a modifier started during a night. */
export interface Timer {
  modId: string;
  ticksLeft: number;
  data: Json;
}

export interface ModCtx {
  state: GameState;
  world: World;
  /** The building whose variant carries this modifier; null for perks and mutations. */
  owner: BuildingState | null;
}

export interface ModDef {
  id: string;
  flags?: readonly FlagKey[];
  stats?: readonly StatRule[];
  records?: readonly RecordRule[];
  /** Called before a building loses health. Returns the amount to take; zero or less cancels the hit. */
  beforeBuildingDamage?(ctx: ModCtx, hit: BuildingHit): number;
  /**
   * Called when a hit, after every `beforeBuildingDamage`, would bring a building down. Returning
   * true keeps the building at one point of health.
   */
  beforeBuildingDestroyed?(ctx: ModCtx, hit: BuildingHit): boolean;
  /** Called before a unit loses health. Returns the amount to take; zero or less cancels the hit. */
  beforeUnitDamage?(ctx: ModCtx, hit: UnitHit): number;
  /**
   * Called when a hit, after every `beforeUnitDamage`, would kill a unit. Returning a number keeps the
   * unit alive with that much health (at least 1, at most its full health); false lets it fall.
   */
  beforeUnitDeath?(ctx: ModCtx, hit: UnitHit): number | false;
  /**
   * Returns the night's schedule, changed. Must not change the one it was given, nor the game state:
   * it is also called by day, for the scouts' report.
   */
  transformSchedule?(ctx: ModCtx, schedule: NightSchedule): NightSchedule;
  /** Called when a timer this modifier started runs out. */
  onTimer?(ctx: ModCtx, timer: Timer): void;
  /**
   * The modifier's own cell in `GameState.modState`, under its id. Only for perks and mutations.
   * `isValid` guards the value read back from a save.
   */
  ownState?: { initial(): Json; isValid(raw: unknown): boolean };
}
```

`src/content/buildings.ts` целиком (выстрелы стрелковой башни и камнемёта):

```ts
import type { BuildingDef, BuildingKind } from '../sim/defs';
import { CITADEL, COURT, QUARRY } from './variant-mods';

/** Starting values; tuned later by the balance runner. */
export const BUILDINGS: Record<BuildingKind, BuildingDef> = {
  castle: {
    kind: 'castle',
    costs: [0, 10, 16],
    hp: [800, 1300, 1900],
    economic: false,
    stone: true,
    ruinsWhenDestroyed: false,
    variants: [{ id: 'citadel', mod: CITADEL }, { id: 'court', mod: COURT }],
  },
  mill: {
    kind: 'mill',
    costs: [6, 7, 9],
    hp: [150, 225, 330],
    economic: true,
    stone: false,
    ruinsWhenDestroyed: false,
    variants: [
      { id: 'windmill', income: { type: 'flat', perLevel: [2, 4, 6] } },
      { id: 'granary', income: { type: 'growth', start: 0, capPerLevel: [3, 5, 7] } },
    ],
  },
  mine: {
    kind: 'mine',
    costs: [9, 10, 12],
    hp: [200, 300, 440],
    economic: true,
    stone: false,
    ruinsWhenDestroyed: true,
    variants: [
      { id: 'goldmine', income: { type: 'flat', perLevel: [4, 7, 10] } },
      { id: 'quarry', income: { type: 'flat', perLevel: [3, 5, 7] }, mod: QUARRY },
    ],
  },
  archers: {
    kind: 'archers',
    costs: [5, 6, 9],
    hp: [250, 375, 550],
    economic: false,
    stone: false,
    ruinsWhenDestroyed: false,
    variants: [{ id: 'bowmen' }, { id: 'crossbowmen' }],
  },
  infantry: {
    kind: 'infantry',
    costs: [5, 6, 9],
    hp: [250, 375, 550],
    economic: false,
    stone: false,
    ruinsWhenDestroyed: false,
    variants: [{ id: 'spearmen' }, { id: 'shieldbearers' }],
  },
  tower: {
    kind: 'tower',
    costs: [4, 5, 8],
    hp: [250, 375, 550],
    economic: false,
    stone: true,
    ruinsWhenDestroyed: false,
    variants: [
      { id: 'arrowtower', attack: { damage: 12, damageType: 'normal', intervalSec: 0.7, range: 5.5, speed: 12 } },
      { id: 'catapult', attack: { damage: 30, damageType: 'normal', intervalSec: 3, range: 6.5, minRange: 2, splash: 1.2, speed: 6 } },
    ],
  },
  wall: {
    kind: 'wall',
    costs: [2, 3, 5],
    hp: [300, 600, 1000],
    economic: false,
    stone: true,
    ruinsWhenDestroyed: false,
    variants: [{ id: 'wall' }],
  },
};
```

`src/content/combat.ts` целиком (добавлены `shotDamageByLevel` и `maxProjectiles`):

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
  shotDamageByLevel: [1, 1.5, 2.2],
  maxProjectiles: 60,
  maxNightEnemies: 150,
  maxNightSec: 300,
};
```

`src/content/variant-mods.ts` целиком (у выстрела Цитадели появилась скорость):

```ts
import type { ModDef } from '../sim/mods/types';

/** What building variants change besides their own income. Each is in force while its building stands. */

export const CITADEL: ModDef = {
  id: 'variant.citadel',
  stats: [{ stat: 'building.maxHp', op: 'mul', value: 1.3, only: { owner: true } }],
  // The castle picks its variant at level 2, so the first entry is never used.
  records: [
    {
      slot: 'building.attack',
      only: { owner: true },
      value: [
        null,
        { damage: 12, damageType: 'normal', intervalSec: 0.6, range: 6.5, speed: 12 },
        { damage: 18, damageType: 'normal', intervalSec: 0.6, range: 6.5, speed: 12, targets: 2 },
      ],
    },
  ],
};

export const COURT: ModDef = {
  id: 'variant.court',
  stats: [
    { stat: 'building.income', op: 'add', value: [0, 2, 3], only: { owner: true } },
    // The king is back sooner.
    { stat: 'king.respawnSec', op: 'atMost', value: 5 },
  ],
};

export const QUARRY: ModDef = {
  id: 'variant.quarry',
  // A floor rather than an addition: two quarries give the larger discount, not the sum.
  stats: [{ stat: 'stoneDiscountPct', op: 'atLeast', value: [25, 35, 50] }],
};
```

- [ ] **Step 4: Состояние и правило**

`src/sim/state.ts` целиком (добавлены `ProjectileState`, два события, поля `projectiles`, `nextProjectileId`, `reload`):

```ts
import type { BuildingKind, DamageType, Level, Side } from './defs';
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

/** The king's unit always has this id; everyone else is numbered from 1. */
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
  /** Unique among the units on the field. Enemies are numbered from 1 every night; the king is KING_ID. */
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

`src/sim/game.ts` целиком (новый бой — с пустым воздухом):

```ts
import { CASTLE_SPOT } from './defs';
import { newKingState, placeKing } from './king';
import { inContentOrder, initialModState, loadoutProblem } from './mods/own';
import { nightSeed } from './rng';
import { dayLimit, refillHp, startGold } from './rules';
import type { BuildingState, GameState, Loadout } from './state';
import type { World } from './world';

export interface NewGameOptions {
  seed: number;
  loadout?: Loadout;
}

export function createGame(world: World, opts: NewGameOptions): GameState {
  const seed = opts.seed | 0;
  const asked: Loadout = { perks: [...(opts.loadout?.perks ?? [])], mutations: [...(opts.loadout?.mutations ?? [])] };
  const problem = loadoutProblem(world.content, asked);
  if (problem) throw new Error(problem);
  // The same perks and mutations give the same battle, whichever slots the player put them in.
  const loadout = inContentOrder(world.content, asked);
  const castle: BuildingState = {
    spotId: CASTLE_SPOT, kind: 'castle', variantId: null, level: 1, hp: 0, ruined: false, destroyedTonight: false, growth: 0,
  };
  const state: GameState = {
    landId: world.land.id,
    seed,
    rng: nightSeed(seed, 1),
    day: 1,
    phase: 'day',
    gold: 0,
    buildings: { [CASTLE_SPOT]: castle },
    nightScores: [],
    loadout,
    modState: initialModState(world.content, loadout),
    timers: [],
    dayTicksLeft: null,
    tick: 0,
    units: [],
    nextUnitId: 1,
    spawns: [],
    projectiles: [],
    nextProjectileId: 1,
    reload: {},
    king: newKingState(),
    events: [],
  };
  // Everything a modifier may change is filled in once the loadout is in place.
  state.gold = startGold(state, world);
  refillHp(state, world, [castle]);
  state.dayTicksLeft = dayLimit(state, world);
  placeKing(state, world);
  return state;
}
```

`src/sim/save.ts` целиком (загруженный бой — тоже):

```ts
import { CASTLE_SPOT, type BuildingKind, type Content, type Level } from './defs';
import { buildingsInOrder } from './buildings';
import { inContentOrder, isValidModState, loadoutProblem } from './mods/own';
import type { Json } from './mods/types';
import { newKingState, placeKing } from './king';
import { nightSeed } from './rng';
import { allowedVariants, dayLimit, refillHp, staysRuined } from './rules';
import type { BuildingState, GameState, Loadout } from './state';
import { createWorld, type World } from './world';

export interface SavedBuilding {
  spotId: string;
  variantId: string | null;
  level: Level;
  ruined: boolean;
  growth: number;
}

export interface SaveV1 {
  version: 1;
  landId: string;
  seed: number;
  day: number;
  gold: number;
  buildings: SavedBuilding[];
  nightScores: number[];
  loadout: Loadout;
  modState: Record<string, Json>;
  dayTicksLeft: number | null;
}

/** Snapshot of a battle. Only days are saved: a night closed half-way is replayed from its day. */
export function toSave(state: GameState, world: World): SaveV1 {
  if (state.phase !== 'day') throw new Error(`cannot save during ${state.phase}`);
  return {
    version: 1,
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
  if (!isObject(raw) || raw.version !== 1) return null;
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
  if (!Array.isArray(raw.buildings)) return null;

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
  return state;
}
```

`src/sim/night.ts` целиком (`endNight` убирает снаряды и перезарядку):

```ts
import { CASTLE_SPOT } from './defs';
import { buildingsInOrder, variantOf } from './buildings';
import { frameOf } from './frame';
import { restoreKing } from './king';
import { freeAllies } from './movement';
import { nightSeed } from './rng';
import { dayLimit, incomeOf, maxHp, nextGrowth, refillHp, staysRuined } from './rules';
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

`src/sim/rules.ts` целиком (добавлено `buildingAttack`):

```ts
/**
 * Every question whose answer a perk, a mutation or a building variant may change is asked here and
 * nowhere else. Each answer starts from the game data and then goes through the modifiers.
 */
import type { BuildingAttackDef, BuildingKind, Level, UnitAttackDef, UnitDef, VariantDef } from './defs';
import { variantOf } from './buildings';
import { activeMods, type ActiveMod } from './mods/active';
import { flag, recordIn } from './mods/flags';
import { stat, statIn } from './mods/stats';
import type { BuildingState, GameState } from './state';
import { TICKS_PER_SECOND } from './time';
import type { World } from './world';

/** Variants the player may pick for a building of this kind. */
export function allowedVariants(state: GameState, world: World, kind: BuildingKind): readonly VariantDef[] {
  return world.content.buildings[kind].variants.filter((v) => !v.locked || flag(state, world, `unlock.${v.id}`));
}

export function maxHp(state: GameState, world: World, b: BuildingState): number {
  return Math.round(stat(state, world, 'building.maxHp', world.content.buildings[b.kind].hp[b.level - 1], b));
}

/**
 * Brings buildings to full health. They count as standing while their health is worked out, so that
 * a building's own variant, and the variants of the others in the list, have a say in it.
 */
export function refillHp(state: GameState, world: World, buildings: readonly BuildingState[]): void {
  for (const b of buildings) if (b.hp <= 0) b.hp = 1;
  for (const b of buildings) b.hp = maxHp(state, world, b);
}

/** Whether a building destroyed at night stays a ruin instead of rebuilding in the morning. The castle never does. */
export function staysRuined(state: GameState, world: World, b: Pick<BuildingState, 'kind'>): boolean {
  if (b.kind === 'castle') return false;
  return world.content.buildings[b.kind].ruinsWhenDestroyed || flag(state, world, 'allBuildingsRuin');
}

/** Largest stone discount among standing buildings, in percent, never above 100. */
export function stoneDiscountPct(state: GameState, world: World): number {
  return Math.min(100, Math.max(0, stat(state, world, 'stoneDiscountPct', 0)));
}

/** Gold needed to bring a building of this kind to `targetLevel` (1 = build it). */
export function price(state: GameState, world: World, kind: BuildingKind, targetLevel: Level): number {
  const def = world.content.buildings[kind];
  const base = def.costs[targetLevel - 1];
  if (!def.stone || base === 0) return base;
  const pct = stoneDiscountPct(state, world);
  return Math.max(1, Math.ceil((base * (100 - pct)) / 100));
}

/** Undiscounted gold put into the building so far. */
export function invested(world: World, b: Pick<BuildingState, 'kind' | 'level'>): number {
  const costs = world.content.buildings[b.kind].costs;
  let sum = 0;
  for (let level = 1; level <= b.level; level += 1) sum += costs[level - 1];
  return sum;
}

export function repairCost(state: GameState, world: World, b: BuildingState): number {
  return Math.max(0, Math.ceil(stat(state, world, 'building.repairCost', invested(world, b) / 2, b)));
}

/** What a standing building pays this morning, before its growth moves. Never negative, always whole. */
export function incomeOf(state: GameState, world: World, b: BuildingState): number {
  return Math.max(0, Math.round(stat(state, world, 'building.income', ownIncome(world, b), b)));
}

function ownIncome(world: World, b: BuildingState): number {
  if (b.kind === 'castle') return world.content.economy.castleIncome[b.level - 1];
  const income = variantOf(world, b)?.income;
  if (!income) return 0;
  if (income.type === 'flat') return income.perLevel[b.level - 1];
  return Math.min(income.start + b.growth, income.capPerLevel[b.level - 1]);
}

/**
 * Growth of a growth-type income after one more morning. It stops one step past the cap of the current
 * level: a granary that sat at its cap goes on from there after an upgrade instead of jumping ahead.
 */
export function nextGrowth(_state: GameState, world: World, b: BuildingState): number {
  const income = variantOf(world, b)?.income;
  if (income?.type !== 'growth') return b.growth;
  return Math.min(b.growth + 1, income.capPerLevel[b.level - 1] - income.start + 1);
}

/**
 * The shot a building makes, or null for one that does not shoot. The variant's own shot grows with
 * the building's level; one that a modifier puts in its place is taken as written. Whoever asks about
 * many buildings on one step passes the list of modifiers in force.
 */
export function buildingAttack(
  state: GameState, world: World, b: BuildingState, mods: readonly ActiveMod[] = activeMods(state, world),
): BuildingAttackDef | null {
  const own = variantOf(world, b)?.attack;
  const grown = own ? { ...own, damage: own.damage * world.content.combat.shotDamageByLevel[b.level - 1] } : null;
  const attack = recordIn(mods, 'building.attack', grown, b);
  if (!attack) return null;
  return { ...attack, damage: Math.max(0, statIn(mods, 'building.damage', attack.damage, b)) };
}

/**
 * Health, speed and damage of a unit of this kind as it enters the field. `attack` is given when a
 * modifier may have put another weapon in place of the unit's own.
 */
export function unitStats(
  state: GameState, world: World, def: UnitDef, attack: UnitAttackDef = def.attack,
): { maxHp: number; speed: number; damage: number } {
  const subject = { unit: def.id, side: def.side };
  return {
    maxHp: Math.max(1, Math.round(stat(state, world, 'unit.maxHp', def.hp, subject))),
    speed: Math.max(0, stat(state, world, 'unit.speed', def.speed, subject)),
    damage: Math.max(0, stat(state, world, 'unit.damage', attack.damage, subject)),
  };
}

/** Steps a fallen king is away, or null when he does not return before the morning. */
export function kingRespawnTicks(state: GameState, world: World): number | null {
  const king = world.content.king;
  if (!king || flag(state, world, 'kingStaysFallen')) return null;
  return Math.max(1, Math.round(stat(state, world, 'king.respawnSec', king.respawnSec) * TICKS_PER_SECOND));
}

/** Gold a battle starts with. */
export function startGold(state: GameState, world: World): number {
  return Math.max(0, Math.floor(stat(state, world, 'startGold', world.content.economy.startGold)));
}

/** Simulation steps a day lasts, or null when the day lasts until the player starts the night. */
export function dayLimit(state: GameState, world: World): number | null {
  const ticks = Math.round(stat(state, world, 'dayLimitTicks', 0));
  return ticks > 0 ? ticks : null;
}
```

- [ ] **Step 5: Привести тесты прежних планов**

`tests/combat/helpers.ts` целиком (в мире этих тестов башни не стреляют):

```ts
import { expect } from 'vitest';
import { CONTENT } from '../../src/content';
import {
  CASTLE_SPOT, applyCommand, createGame, createWorld, drainEvents, step,
  type Command, type Content, type GameEvent, type GameState, type World,
} from '../../src/sim';

const { tower } = CONTENT.buildings;
const unarmed = { ...CONTENT.buildings, tower: { ...tower, variants: tower.variants.map(({ attack: _, ...variant }) => variant) } };

/** The real game without the king and with towers that do not shoot: these tests watch the enemies alone. */
export const QUIET: Content = { ...CONTENT, king: null, buildings: unarmed };

export const WORLD = createWorld(QUIET, 'greenford');

/** A battle on the first land, on the given day, with plenty of gold and a castle of the given level. */
export function battle(day = 1, castleLevel: 1 | 2 | 3 = 1, world: World = WORLD, seed = 42): GameState {
  const s = createGame(world, { seed });
  s.gold = 999;
  if (castleLevel >= 2) order(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'court' }, world);
  if (castleLevel >= 3) order(s, { type: 'upgrade', spotId: CASTLE_SPOT }, world);
  s.day = day;
  s.events = [];
  return s;
}

export function order(state: GameState, cmd: Command, world: World = WORLD): void {
  expect(applyCommand(state, world, cmd)).toEqual({ ok: true });
}

/** Builds on the listed spots, each as "spot:variant". */
export function build(state: GameState, ...spots: string[]): void {
  for (const entry of spots) {
    const [spotId, variantId] = entry.split(':');
    order(state, { type: 'build', spotId, variantId });
  }
}

/** Steps for the given number of seconds, or until the night is over. Returns the events of that time. */
export function run(state: GameState, seconds: number, world: World = WORLD): GameEvent[] {
  const events: GameEvent[] = [];
  for (let i = 0; i < Math.round(seconds * 30) && state.phase === 'night'; i += 1) {
    step(state, world);
    events.push(...drainEvents(state));
  }
  return events;
}

/** Starts the night with only the given groups coming, whatever the land's schedule says. */
export function nightWith(state: GameState, groups: [gateId: string, enemy: string, count: number][], world: World = WORLD): void {
  order(state, { type: 'startNight' }, world);
  state.spawns = groups.flatMap(([gateId, enemy, count]) =>
    Array.from({ length: count }, (_, i) => ({ atTick: 1 + i * 12, gateId, enemy })));
  state.spawns.sort((a, b) => a.atTick - b.atTick);
  state.events = [];
}

export const hp = (state: GameState, spotId: string): number => state.buildings[spotId].hp;

/** The game of these tests with other modifiers. */
export const withMods = (mods: Content['mods']): Content => ({ ...QUIET, mods });
```

В `tests/mods/flags.test.ts` в тесте `give the citadel an attack that grows with its level, and nothing to the court` ожидание записи второго уровня получает скорость:

```ts
    expect(record(s, world, 'building.attack', null, castle)).toEqual({ damage: 12, damageType: 'normal', intervalSec: 0.6, range: 6.5, speed: 12 });
```

- [ ] **Step 6: Запустить весь набор и проверку типов**

Run: `npm test && npm run typecheck`
Expected: PASS, 31 файл, 360 тестов (8 новых).

- [ ] **Step 7: Commit**

```bash
git add src tests
git commit -m "feat(sim): the shot of a building in data and rules; projectiles in the state"
```

---

### Task 2: Башня стреляет, снаряд летит

**Files:**
- Create: `src/sim/projectiles.ts`, `src/sim/towers.ts`
- Modify: `src/sim/units.ts`, `src/sim/king.ts`, `src/sim/step.ts`, `src/sim/index.ts`
- Test: `tests/towers/shots.test.ts`

**Interfaces:**
- Consumes: `buildingAttack`, `ProjectileState`, `GameState.projectiles`, `GameState.reload`, события `buildingShot` и `projectileLanded` (задача 1); `buildingsInOrder`, `isStanding`, `centreOf`, `footprintOf`, `damageUnit`, `unitById`, `activeMods`, `ticks`, `TICKS_PER_SECOND` (планы 1–4).
- Produces (из `projectiles.ts`): `interface Shot { source: DamageSource; from: Vec; speed; damage; damageType; splash? }` (скорость — в клетках в секунду); `launch(state, world, shot: Shot, target: UnitState): ProjectileState | null` — выпустить снаряд, `null`, если в воздухе нет места; `fly(state, world): void` — шаг всех снарядов, приземление и урон.
- Produces (из `units.ts`): `gapTo(world, from: Vec | Rect, u: UnitState): number` — от точки или от ближайшей точки прямоугольника до края юнита; `nearestEnemies(state, world, from: Vec | Rect, opts: { range; minRange?; count? }): UnitState[]` — живые враги в дальности, ближайшие первыми, не больше `count` (по умолчанию один); из равных — тот, кто раньше вышел на поле.
- Меняется `king.ts`: собственный поиск ближайшего врага и собственная `gap` заменены на `nearestEnemies` и `gapTo`; поведение короля не меняется, его тесты проходят без правок.
- Produces (из `towers.ts`): `shoot(state, world): void` — выстрелы всех зданий на этом шаге.
- Меняется `step`: после ударов врагов — `shoot`, затем `fly`.

В этой задаче здание выпускает один снаряд в ближайшего врага, и снаряд ранит только его. Залп по нескольким целям, урон по площади и запрет стрелять вблизи — в задаче 3.

Перезарядка считается как у юнитов: на каждом шаге стоящего стреляющего здания счётчик убывает; на нуле здание может стрелять и после выстрела получает `ticks(intervalSec)`. Башня с интервалом 0,7 с стреляет на шагах 1, 22, 43, 64.

Источник урона снаряда — `{ spotId, via: 'attack' }`: гончая не считает башню обидчиком (у неё обидчик — только юнит), а гибель врага засчитывается зданию.

- [ ] **Step 1: Написать падающий тест**

`tests/towers/shots.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { issue, replay, sealLog, startLog, step, type GameEvent } from '../../src/sim';
import { WORLD, battle, build, foe, hitsOn, king, landings, nightWith, order, post, put, run, shots } from './helpers';

// The tower on T3 takes the cell (3, 9): its middle is at (3.5, 9.5), two cells south of the west lane.

describe('an arrow tower', () => {
  it('shoots at an enemy within 5.5 cells: the arrow flies 12 cells a second and takes 12 off a marauder', () => {
    const s = nightWith(['T3:arrowtower']);
    const m = post(s, 'marauder', 3.5, 7.3);              // 2.2 cells away
    const first = run(s, 1 / 30);
    expect(shots(first)).toEqual([{ type: 'buildingShot', spotId: 'T3', projectileId: 1, targetId: m.id }]);
    expect(s.projectiles).toMatchObject([{
      id: 1, source: { spotId: 'T3', via: 'attack' }, x: 3.5, targetId: m.id, toX: 3.5, toY: 7.3, damage: 12, damageType: 'normal', splash: 0,
    }]);
    expect(s.projectiles[0].speed).toBeCloseTo(0.4);      // cells a step
    expect(s.projectiles[0].y).toBeCloseTo(9.1);          // the first stretch is flown on the step of the shot
    const flight = run(s, 4 / 30);
    expect(flight).toEqual([]);                           // five steps in the air
    expect(s.projectiles[0].y).toBeCloseTo(7.5);
    const landing = run(s, 1 / 30);
    expect(landing).toEqual([
      { type: 'projectileLanded', projectileId: 1, x: 3.5, y: 7.3, hitIds: [m.id] },
      { type: 'unitHit', unitId: m.id, amount: 12, source: { spotId: 'T3', via: 'attack' } },
    ]);
    expect(m.hp).toBe(18);
    expect(s.projectiles).toEqual([]);
  });

  it('measures its range from its own walls to the enemy\'s edge', () => {
    const s = nightWith(['T3:arrowtower']);
    post(s, 'marauder', 4 + 5.85, 9.5);                   // edge 5.55 cells from the east wall
    expect(shots(run(s, 1))).toEqual([]);
    const near = post(s, 'marauder', 3.5, 9 - 5.75);      // edge 5.45 cells from the north wall
    expect(shots(run(s, 1 / 30))).toMatchObject([{ targetId: near.id }]);
  });

  it('shoots every 0.7 seconds', () => {
    const s = nightWith(['T3:arrowtower']);
    post(s, 'ram', 3.5, 7.5);
    const at: number[] = [];
    for (let i = 1; i <= 64; i += 1) if (shots(run(s, 1 / 30)).length > 0) at.push(i);
    expect(at).toEqual([1, 22, 43, 64]);
  });

  it('picks the nearest enemy, and of two equally near the one that came first', () => {
    const s = nightWith(['T3:arrowtower']);
    const far = post(s, 'marauder', 3.5, 6.5);
    const left = post(s, 'marauder', 2.5, 8.5);
    const right = post(s, 'marauder', 4.5, 8.5);
    expect(shots(run(s, 1 / 30))).toMatchObject([{ targetId: left.id }]);
    left.hp = 0;
    expect(shots(run(s, 0.7))).toMatchObject([{ targetId: right.id }]);
    right.hp = 0;
    expect(shots(run(s, 0.7))).toMatchObject([{ targetId: far.id }]);
  });

  it('never misses an enemy that moves: the arrow follows it', () => {
    const s = nightWith(['T3:arrowtower']);
    const h = post(s, 'hound', 1.5, 7.5);
    run(s, 1 / 30);
    const events: GameEvent[] = [];
    for (let i = 0; i < 30 && s.projectiles.some((p) => p.id === 1); i += 1) {
      h.x += 2.9 / 30;                                    // it runs across the tower's field at its own pace
      events.push(...run(s, 1 / 30));
    }
    const [landed] = landings(events);
    expect(landed).toMatchObject({ projectileId: 1, hitIds: [h.id] });
    expect(landed.x).toBeCloseTo(h.x);
    expect(h.hp).toBe(18 - 12);
  });

  it('wastes the arrow when its target falls first: it comes down where the target was and hurts nobody', () => {
    const s = nightWith(['T3:arrowtower']);
    const m = post(s, 'marauder', 3.5, 6.5);
    run(s, 1 / 30);
    m.hp = 0;                                             // somebody else got it
    const other = post(s, 'marauder', 3.5, 6.5);          // and another stands on the very same spot
    const events = run(s, 0.4);
    expect(landings(events)[0]).toEqual({ type: 'projectileLanded', projectileId: 1, x: 3.5, y: 6.5, hitIds: [] });
    expect(hitsOn(events, other.id)).toEqual([]);
  });

  it('is credited with those it kills', () => {
    const s = nightWith(['T3:arrowtower']);
    const h = post(s, 'hound', 3.5, 7.5);
    const events = run(s, 1.2);                           // 18 health: two arrows
    expect(events.find((e) => e.type === 'unitDied')).toMatchObject({ unitId: h.id, source: { spotId: 'T3', via: 'attack' } });
  });

  it('does not provoke a hound: hounds mind only those who hurt them in person', () => {
    const s = nightWith(['T3:arrowtower']);
    const h = post(s, 'hound', 3.5, 7.5);
    run(s, 0.5);
    expect(h.hp).toBe(6);
    expect(h.enemy).toMatchObject({ provokedBy: null, targetUnit: null });
  });

  it('is silent once it is knocked down, and its arrows in the air still land', () => {
    const s = nightWith(['T3:arrowtower']);
    const m = post(s, 'ram', 3.5, 5.5);
    run(s, 1 / 30);
    s.buildings.T3.hp = 0;
    const events = run(s, 3);
    expect(shots(events)).toEqual([]);
    expect(landings(events)).toHaveLength(1);
    expect(hitsOn(events, m.id)).toHaveLength(1);
  });

  it('does not shoot by day', () => {
    const s = battle();
    build(s, ['T3:arrowtower']);
    post(s, 'ram', 3.5, 7.5);                             // an enemy that could only be there by mistake
    s.events = [];
    expect(run(s, 2)).toEqual([]);
    expect(s).toMatchObject({ projectiles: [], reload: {} });
  });

  it('leaves nothing in the air when the night ends: the arrow on its way is gone with the last enemy', () => {
    const s = nightWith(['T3:arrowtower']);
    s.spawns = [];
    const m = post(s, 'marauder', 3.5, 5.5);
    run(s, 2 / 30);
    expect(s.projectiles).toHaveLength(1);
    expect(s.reload.T3).toBeGreaterThan(0);
    m.hp = 0;                                             // the last enemy falls to somebody else
    const events = run(s, 1 / 30);
    expect(events.some((e) => e.type === 'nightEnded')).toBe(true);
    expect(events.some((e) => e.type === 'projectileLanded')).toBe(false);
    expect(s).toMatchObject({ phase: 'day', day: 2, projectiles: [], nextProjectileId: 1, reload: {} });
  });

  it('follows an enemy the king has thrown back', () => {
    const s = nightWith(['T3:arrowtower']);
    const r = post(s, 'ram', 3.5, 4.5);
    put(s, 1.5, 4.5);
    king(s).cooldown = 100000;
    run(s, 1 / 30);                                       // the arrow is on its way
    order(s, { type: 'move', x: 1, y: 0 });
    order(s, { type: 'ability' });
    const events = run(s, 1);
    expect(r.x).toBeGreaterThan(4.5);                     // thrown east
    const first = landings(events).find((e) => e.projectileId === 1)!;
    expect(first.hitIds).toEqual([r.id]);
    expect(Math.abs(first.x - 3.5)).toBeGreaterThan(0.5); // it came down where the ram had got to
  });

  it('plays back from a journal begun in the middle of a night, with arrows in the air', () => {
    const s = nightWith(['T3:arrowtower', 'T4:catapult']);
    s.spawns = [{ atTick: s.tick + 400, gateId: 'west', enemy: 'marauder' }];
    foe(s, 'armored', 'west', 2);
    foe(s, 'armored', 'east', 2);
    for (let i = 0; i < 24; i += 1) step(s, WORLD);
    expect(s.projectiles.length).toBeGreaterThan(0);
    s.events = [];
    const log = startLog(s);
    issue(s, WORLD, log, { type: 'move', x: 0, y: -1 });
    for (let i = 0; i < 200; i += 1) step(s, WORLD);
    sealLog(s, log);
    expect(s.phase).toBe('night');
    expect(replay(CONTENT, JSON.parse(JSON.stringify(log))).state).toEqual(s);
  });

  it('plays back from the journal shot for shot', () => {
    const s = battle();
    const log = startLog(s);
    issue(s, WORLD, log, { type: 'build', spotId: 'T3', variantId: 'arrowtower' });
    issue(s, WORLD, log, { type: 'build', spotId: 'T4', variantId: 'catapult' });
    issue(s, WORLD, log, { type: 'startNight' });
    for (let i = 0; i < 240; i += 1) step(s, WORLD);
    sealLog(s, log);
    expect(s.phase).toBe('night');
    expect(s.nextProjectileId).toBeGreaterThan(5);
    expect(replay(CONTENT, JSON.parse(JSON.stringify(log))).state).toEqual(s);
  });
});
```

- [ ] **Step 2: Запустить и убедиться, что падает**

Run: `npx vitest run tests/towers/shots.test.ts`
Expected: FAIL: башни не стреляют (нет событий `buildingShot`). Тест про день проходит и раньше.

- [ ] **Step 3: Реализовать**

`src/sim/units.ts` целиком (добавлены `gapTo` и `nearestEnemies`):

```ts
import { dist, distToRect, leftAt, pointAt } from './geometry';
import { isBlocked } from './grid';
import { nextRandom } from './rng';
import { unitStats } from './rules';
import { interceptUnitDamage } from './mods/hooks';
import { KING_ID, NOT_MEASURED, emit, type DamageSource, type GameState, type UnitState } from './state';
import type { DamageType, Rect, Vec } from './defs';
import type { World } from './world';

/** Brings an enemy through a gate, a little to one side of the middle of its lane. */
export function spawnEnemy(state: GameState, world: World, kind: string, gateId: string): UnitState {
  const def = world.content.units[kind];
  const lane = world.lanes.get(gateId);
  if (!def || !def.behaviour || !lane) throw new Error(`cannot spawn ${kind} at ${gateId}`);
  const at = pointAt(lane.track, 0), left = leftAt(lane.track, 0);
  let offset = (nextRandom(state) * 2 - 1) * world.content.combat.laneScatter;
  // A gate narrower than the scatter: the enemy comes through its middle.
  if (isBlocked(world.grid, Math.floor(at.x + left.x * offset), Math.floor(at.y + left.y * offset))) offset = 0;
  const stats = unitStats(state, world, def);
  const unit: UnitState = {
    id: state.nextUnitId,
    kind,
    side: def.side,
    x: at.x + left.x * offset,
    y: at.y + left.y * offset,
    hp: stats.maxHp,
    maxHp: stats.maxHp,
    speed: stats.speed,
    damage: stats.damage,
    cooldown: 0,
    attacking: false,
    effects: [],
    enemy: {
      lane: gateId,
      progress: 0,
      offset,
      mode: 'lane',
      targetSpot: null,
      targetUnit: null,
      provokedBy: null,
      givenUp: [],
      stuckBest: NOT_MEASURED,
      stuckTicks: 0,
      stuckRetried: false,
    },
  };
  state.nextUnitId += 1;
  state.units.push(unit);
  emit(state, { type: 'unitSpawned', unitId: unit.id, kind, gateId });
  return unit;
}

export function unitById(state: GameState, id: number): UnitState | undefined {
  return state.units.find((u) => u.id === id);
}

/** How far a unit's edge is from a point, or from the nearest point of a block of cells. */
export function gapTo(world: World, from: Vec | Rect, u: UnitState): number {
  return ('w' in from ? distToRect(u, from) : dist(from, u)) - world.content.units[u.kind].radius;
}

/**
 * The living enemies nearest to a point or to a block of cells, the nearest first: those whose edge
 * is within `range`, as many as `count` (one when omitted). Of two equally near, the one that came
 * to the field earlier. `minRange` leaves out those whose centre is nearer than that to the point, or
 * to the middle of the block.
 */
export function nearestEnemies(
  state: GameState, world: World, from: Vec | Rect, opts: { range: number; minRange?: number; count?: number },
): UnitState[] {
  const count = opts.count ?? 1, minRange = opts.minRange ?? 0;
  const middle: Vec = 'w' in from ? { x: from.x + from.w / 2, y: from.y + from.h / 2 } : from;
  const found: UnitState[] = [], gaps: number[] = [];
  for (const u of state.units) {
    if (u.side !== 'enemy' || u.hp <= 0) continue;
    const g = gapTo(world, from, u);
    if (g > opts.range || (minRange > 0 && dist(middle, u) < minRange)) continue;
    let i = found.length;
    while (i > 0 && gaps[i - 1] > g) i -= 1;
    if (i >= count) continue;
    found.splice(i, 0, u);
    gaps.splice(i, 0, g);
    if (found.length > count) { found.pop(); gaps.pop(); }
  }
  return found;
}

/** A unit thrown back cannot choose, walk or strike until it has landed. */
export const isStunned = (u: UnitState): boolean => u.effects.some((e) => e.kind === 'knockback');

/** A unit in a rush cannot be hurt and passes through other units. */
export const isRushing = (u: UnitState): boolean => u.effects.some((e) => e.kind === 'rush');

/**
 * Takes health off a unit, after its armour and after the modifiers had their say. A unit at zero
 * stays on the field until the end of the step, when the fallen are removed. A unit in a rush
 * cannot be hurt.
 */
export function damageUnit(
  state: GameState, world: World, unitId: number, amount: number, damageType: DamageType, source: DamageSource,
): void {
  const u = unitById(state, unitId);
  if (!u || u.hp <= 0 || !(amount > 0)) return;
  if (isRushing(u)) return;
  const through = amount * world.content.combat.damageTable[damageType][world.content.units[u.kind].armor];
  const taken = interceptUnitDamage(state, world, { unit: u, amount: through, damageType, source });
  if (taken === 0) return;
  u.hp = taken === u.hp ? 0 : u.hp - taken;
  // An enemy remembers who of the player's units hurt it last.
  if (u.enemy && source.unitId !== undefined && unitById(state, source.unitId)?.side === 'ally') u.enemy.provokedBy = source.unitId;
  if (taken > 0) emit(state, { type: 'unitHit', unitId: u.id, amount: taken, source });
  if (u.hp > 0) return;
  if (u.id === KING_ID) state.king.felledBy = source;
  emit(state, { type: 'unitDied', unitId: u.id, kind: u.kind, x: u.x, y: u.y, source });
}

/** Removes the fallen. */
export function removeDead(state: GameState): void {
  if (state.units.some((u) => u.hp <= 0)) state.units = state.units.filter((u) => u.hp > 0);
}
```

`src/sim/king.ts` целиком (король ищет ближайшего общей функцией):

```ts
/**
 * The king: one unit of the player's side that the player moves himself. He strikes by himself at
 * whoever is nearest, rushes on command, and returns some time after a fall.
 */
import type { AbilityDef, KingDef, UnitAttackDef } from './defs';
import type { Reject } from './commands';
import type { Frame } from './frame';
import { dist } from './geometry';
import { record } from './mods/flags';
import { stat } from './mods/stats';
import { nudge } from './movement';
import { kingRespawnTicks, unitStats } from './rules';
import { KING_ID, emit, type GameState, type KingState, type UnitState } from './state';
import { TICKS_PER_SECOND, ticks } from './time';
import { damageUnit, gapTo, nearestEnemies, unitById } from './units';
import type { World } from './world';

export const newKingState = (): KingState => ({
  onField: false, moveX: 0, moveY: 0, faceX: 0, faceY: 1, abilityCooldown: 0, dash: null, respawnTicks: null, felledBy: null,
});

/** The king's weapon: his unit's attack, unless a modifier puts another in its place. */
export function kingWeapon(state: GameState, world: World, king: KingDef): UnitAttackDef {
  return record(state, world, 'king.weapon', world.content.units[king.unit].attack);
}

export function kingAbility(state: GameState, world: World, king: KingDef): AbilityDef {
  return record(state, world, 'king.ability', king.ability);
}

/** The king's unit, while he is on the field. */
export function kingOf(state: GameState): UnitState | undefined {
  return state.king.onField ? unitById(state, KING_ID) : undefined;
}

/** Puts the king on the field at the land's starting point, in full health. Does nothing in a game without a king. */
export function placeKing(state: GameState, world: World): UnitState | undefined {
  const king = world.content.king;
  if (!king) return undefined;
  const def = world.content.units[king.unit];
  const stats = unitStats(state, world, def, kingWeapon(state, world, king));
  const { kingStart } = world.land;
  const unit: UnitState = {
    id: KING_ID,
    kind: def.id,
    side: def.side,
    x: kingStart.x,
    y: kingStart.y,
    hp: stats.maxHp,
    maxHp: stats.maxHp,
    speed: stats.speed,
    damage: stats.damage,
    cooldown: 0,
    attacking: false,
    effects: [],
    enemy: null,
  };
  state.units.push(unit);
  state.king.onField = true;
  state.king.respawnTicks = null;
  state.king.dash = null;
  return unit;
}

/**
 * The king as a night or a day begins: back on the field if he was down, in full health, his
 * numbers brought up to date with the modifiers in force, his ability ready.
 */
export function restoreKing(state: GameState, world: World): void {
  const king = world.content.king;
  const u = kingOf(state) ?? placeKing(state, world);
  if (!king || !u) return;
  const def = world.content.units[king.unit];
  const stats = unitStats(state, world, def, kingWeapon(state, world, king));
  u.maxHp = stats.maxHp;
  u.hp = stats.maxHp;
  u.speed = stats.speed;
  u.damage = stats.damage;
  u.cooldown = 0;
  u.attacking = false;
  u.effects = [];
  state.king.abilityCooldown = 0;
  state.king.dash = null;
}

/** Takes the direction the player holds. A longer vector is cut to length 1; (0, 0) stops the king. */
export function setKingMove(state: GameState, x: number, y: number): Reject | null {
  if (state.phase !== 'day' && state.phase !== 'night') return 'wrong-phase';
  if (!Number.isFinite(x) || !Number.isFinite(y)) return 'bad-direction';
  const len = Math.hypot(x, y);
  state.king.moveX = len > 1 ? x / len : x;
  state.king.moveY = len > 1 ? y / len : y;
  return null;
}

/** Starts the king's ability: a rush in the direction he moves in, or faces when he stands. */
export function useAbility(state: GameState, world: World): Reject | null {
  if (state.phase !== 'night') return 'wrong-phase';
  const k = state.king;
  const king = world.content.king;
  const u = kingOf(state);
  if (!king || !u) return 'king-down';
  if (k.dash || k.abilityCooldown > 0) return 'not-ready';
  const ability = kingAbility(state, world, king);
  const len = Math.hypot(k.moveX, k.moveY);
  if (len > 0) { k.faceX = k.moveX / len; k.faceY = k.moveY / len; }
  const steps = Math.max(1, ticks(ability.durationSec));
  // What strengthens the king's blows strengthens his rush, and what shortens the wait shortens it.
  const subject = { unit: u.kind, side: u.side };
  const damage = Math.max(0, stat(state, world, 'unit.damage', ability.damage, subject));
  k.dash = { ticksLeft: steps, dx: (k.faceX * ability.distance) / steps, dy: (k.faceY * ability.distance) / steps, damage, hit: [] };
  k.abilityCooldown = Math.max(steps, ticks(stat(state, world, 'king.abilityCooldownSec', ability.cooldownSec)));
  // One step longer than the rush: the blows of its last step still find him untouchable.
  u.effects.push({ kind: 'rush', ticksLeft: steps + 1 });
  emit(state, { type: 'abilityUsed', unitId: u.id, ability: ability.kind, dirX: k.faceX, dirY: k.faceY });
  return null;
}

/** Moves the king for one step: along his rush while it lasts, otherwise where the player holds. */
export function moveKing(state: GameState, world: World, frame: Frame): void {
  const k = state.king;
  const u = kingOf(state);
  if (!u) return;
  if (k.dash) {
    nudge(world, frame, u, k.dash.dx, k.dash.dy);
    return;
  }
  const len = Math.hypot(k.moveX, k.moveY);
  if (len === 0) return;
  nudge(world, frame, u, (k.moveX * u.speed) / TICKS_PER_SECOND, (k.moveY * u.speed) / TICKS_PER_SECOND);
  k.faceX = k.moveX / len;
  k.faceY = k.moveY / len;
}

/** The king's blows of this step: the hits of his rush, or a swing of his weapon at the nearest enemy. */
export function kingStrikes(state: GameState, world: World): void {
  const k = state.king;
  const king = world.content.king;
  const u = kingOf(state);
  if (!king || !u || u.hp <= 0) return;
  if (u.cooldown > 0) u.cooldown -= 1;
  if (k.abilityCooldown > 0) k.abilityCooldown -= 1;
  const enemies = state.units.filter((e) => e.side === 'enemy' && e.hp > 0);

  if (k.dash) {
    u.attacking = false;
    const ability = kingAbility(state, world, king);
    const dash = k.dash;
    for (const e of enemies) {
      if (dash.hit.includes(e.id) || gapTo(world, u, e) > ability.width) continue;
      dash.hit.push(e.id);
      // Thrown straight away from the king; one standing on the very same spot, along the rush.
      const d = dist(u, e);
      const ax = d > 0 ? (e.x - u.x) / d : k.faceX, ay = d > 0 ? (e.y - u.y) / d : k.faceY;
      const steps = Math.max(1, ticks(ability.knockbackSec));
      e.effects = e.effects.filter((f) => f.kind !== 'knockback');
      e.effects.push({ kind: 'knockback', ticksLeft: steps, dx: (ax * ability.knockback) / steps, dy: (ay * ability.knockback) / steps });
      damageUnit(state, world, e.id, dash.damage, ability.damageType, { unitId: u.id, via: 'ability' });
    }
    dash.ticksLeft -= 1;
    if (dash.ticksLeft <= 0) k.dash = null;
    return;
  }

  const weapon = kingWeapon(state, world, king);
  const nearest = nearestEnemies(state, world, u, { range: weapon.range }).at(0);
  u.attacking = nearest !== undefined;
  if (!nearest || u.cooldown > 0) return;
  const d = dist(u, nearest);
  if (d > 0) { k.faceX = (nearest.x - u.x) / d; k.faceY = (nearest.y - u.y) / d; }
  // Everyone within reach inside the swing; a weapon without a swing hits the nearest alone.
  const half = weapon.arcDeg === undefined ? -1 : Math.cos((weapon.arcDeg / 2) * (Math.PI / 180));
  const targets = enemies.filter((e) => {
    if (e === nearest) return true;
    if (weapon.arcDeg === undefined || gapTo(world, u, e) > weapon.range) return false;
    const de = dist(u, e);
    return de === 0 || ((e.x - u.x) * k.faceX + (e.y - u.y) * k.faceY) / de >= half;
  });
  emit(state, { type: 'unitStruck', unitId: u.id, targetIds: targets.map((e) => e.id) });
  for (const e of targets) damageUnit(state, world, e.id, u.damage, weapon.damageType, { unitId: u.id, via: 'attack' });
  u.cooldown = ticks(weapon.intervalSec);
}

/** Notices that the king has fallen, and brings him back when his time away is over. */
export function kingFate(state: GameState, world: World): void {
  const k = state.king;
  if (k.onField) {
    if (unitById(state, KING_ID)) return;
    k.onField = false;
    k.dash = null;
    k.respawnTicks = kingRespawnTicks(state, world);
    emit(state, { type: 'kingFell', source: k.felledBy ?? { via: 'effect' } });
    k.felledBy = null;
    return;
  }
  if (k.respawnTicks === null) return;
  k.respawnTicks -= 1;
  if (k.respawnTicks > 0) return;
  restoreKing(state, world);
  emit(state, { type: 'kingReturned' });
}
```

`src/sim/projectiles.ts`:

```ts
/**
 * Shots in the air. A shot is a thing of its own on the field: it flies after the enemy it was aimed
 * at and lands where that enemy is, or was last seen.
 */
import type { DamageType, Vec } from './defs';
import { emit, type DamageSource, type GameState, type ProjectileState, type UnitState } from './state';
import { TICKS_PER_SECOND } from './time';
import { damageUnit, unitById } from './units';
import type { World } from './world';

/** What is needed to loose a shot: who shoots and from where, and what the shot does. `speed` is in cells per second. */
export interface Shot {
  source: DamageSource;
  from: Vec;
  speed: number;
  damage: number;
  damageType: DamageType;
  /** Every enemy whose middle is within this many cells of where the shot lands is hit; without it, the target alone. */
  splash?: number;
}

/** Looses a shot at an enemy. Returns null, and looses nothing, when the air is full. */
export function launch(state: GameState, world: World, shot: Shot, target: UnitState): ProjectileState | null {
  if (state.projectiles.length >= world.content.combat.maxProjectiles) return null;
  const p: ProjectileState = {
    id: state.nextProjectileId, source: shot.source, x: shot.from.x, y: shot.from.y, targetId: target.id, toX: target.x, toY: target.y,
    speed: shot.speed / TICKS_PER_SECOND, damage: shot.damage, damageType: shot.damageType, splash: shot.splash ?? 0,
  };
  state.nextProjectileId += 1;
  state.projectiles.push(p);
  return p;
}

/** Moves every shot by one step. A shot that reaches the place it flies to lands there. */
export function fly(state: GameState, world: World): void {
  if (state.projectiles.length === 0) return;
  // The list is built anew: whatever a landing looses in its turn is kept, and flies from the next step.
  const flying = state.projectiles;
  state.projectiles = [];
  for (const p of flying) {
    const target = unitById(state, p.targetId);
    if (target && target.hp > 0) { p.toX = target.x; p.toY = target.y; }
    const dx = p.toX - p.x, dy = p.toY - p.y;
    const d = Math.hypot(dx, dy);
    if (d > p.speed) {
      p.x += (dx / d) * p.speed;
      p.y += (dy / d) * p.speed;
      state.projectiles.push(p);
      continue;
    }
    p.x = p.toX;
    p.y = p.toY;
    land(state, world, p);
  }
}

/** A shot comes down: it hits the enemy it was aimed at, if that one is still there. */
function land(state: GameState, world: World, p: ProjectileState): void {
  const hit = state.units.filter((u) => u.id === p.targetId && u.side === 'enemy' && u.hp > 0);
  emit(state, { type: 'projectileLanded', projectileId: p.id, x: p.x, y: p.y, hitIds: hit.map((u) => u.id) });
  for (const u of hit) damageUnit(state, world, u.id, p.damage, p.damageType, p.source);
}
```

`src/sim/towers.ts`:

```ts
/** Buildings that shoot: towers, and the castle of a Citadel. */
import { buildingsInOrder, isStanding } from './buildings';
import { activeMods } from './mods/active';
import { launch } from './projectiles';
import { buildingAttack } from './rules';
import { emit, type GameState } from './state';
import { ticks } from './time';
import { nearestEnemies } from './units';
import { centreOf, footprintOf, type World } from './world';

/**
 * Every standing building that can shoot and has reloaded shoots at the enemies nearest to it. The
 * range is measured from the building's walls, the way the enemies measure theirs to it; the shots
 * fly from its middle.
 */
export function shoot(state: GameState, world: World): void {
  const mods = activeMods(state, world);
  for (const b of buildingsInOrder(state, world)) {
    if (!isStanding(b)) continue;
    const attack = buildingAttack(state, world, b, mods);
    if (!attack) continue;
    const wait = Math.max(0, (state.reload[b.spotId] ?? 0) - 1);
    state.reload[b.spotId] = wait;
    if (wait > 0) continue;
    const walls = footprintOf(world, b.spotId)!;
    const from = centreOf(walls);
    for (const target of nearestEnemies(state, world, walls, { range: attack.range })) {
      const shot = launch(state, world, { ...attack, source: { spotId: b.spotId, via: 'attack' }, from }, target);
      // The air is full: the building stays ready.
      if (!shot) break;
      emit(state, { type: 'buildingShot', spotId: b.spotId, projectileId: shot.id, targetId: target.id });
      state.reload[b.spotId] = ticks(attack.intervalSec);
    }
  }
}
```

`src/sim/step.ts` целиком (после ударов — выстрелы и полёт):

```ts
import { CASTLE_SPOT } from './defs';
import { applyEffects } from './effects';
import { decide, noteProgress, strike } from './enemies';
import { frameOf } from './frame';
import { kingFate, kingStrikes, moveKing } from './king';
import { tickTimers } from './mods/timers';
import { freeAllies, separate, walk } from './movement';
import { endNight, tickDay } from './night';
import { fly } from './projectiles';
import type { GameState } from './state';
import { shoot } from './towers';
import { removeDead, spawnEnemy } from './units';
import type { World } from './world';

/**
 * Advances the game by one step of 1/30 s. By day the king walks and a limited day counts down. By
 * night the systems run in a fixed order: timers, arrivals, choice of targets, movement, strikes,
 * shots, the fallen, the king's fall and return, and the check for the end of the night.
 */
export function step(state: GameState, world: World): void {
  if (state.phase === 'day') {
    state.tick += 1;
    const frame = frameOf(state, world);
    freeAllies(state, world, frame);
    moveKing(state, world, frame);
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
  const wishes = state.units.map((u) => decide(state, world, frame, people, u));
  walk(world, frame, state.units, wishes);
  moveKing(state, world, frame);
  applyEffects(state, world, frame);
  separate(state, world, frame);
  for (const u of state.units) noteProgress(world, u);

  kingStrikes(state, world);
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

`src/sim/index.ts` целиком (добавились `./projectiles` и `./towers`):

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
export * from './projectiles';
export * from './rng';
export * from './rules';
export * from './save';
export * from './state';
export * from './step';
export * from './time';
export * from './towers';
export * from './units';
export * from './waves';
export * from './world';
```

- [ ] **Step 4: Запустить весь набор и проверку типов**

Run: `npm test && npm run typecheck`
Expected: PASS, 32 файла, 374 теста (14 новых).

- [ ] **Step 5: Commit**

```bash
git add src tests/towers/shots.test.ts
git commit -m "feat(sim): towers shoot the nearest enemy; shots fly after their targets"
```

---

### Task 3: Камнемёт, залп Цитадели и предел снарядов

**Files:**
- Modify: `src/sim/towers.ts`, `src/sim/projectiles.ts`
- Test: `tests/towers/volleys.test.ts`

**Interfaces:**
- Consumes: `shoot`, `fly` (задача 2); поля `minRange`, `targets`, `splash` и `maxProjectiles` (задача 1).
- Меняется `towers.ts`: `shoot` просит у `nearestEnemies` до `targets` ближайших врагов не ближе `minRange` и выпускает по снаряду на каждого, пока есть место в воздухе.
- Меняется `projectiles.ts`: `land` при `splash > 0` ранит всех врагов вокруг места падения.

Радиус урона меряется от места падения до середины врага. При пределе снарядов залп из двух может выйти одним снарядом: здание перезаряжается, если выпустило хотя бы один.

- [ ] **Step 1: Написать падающий тест**

`tests/towers/volleys.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { CASTLE_SPOT, KING_ID, createWorld, type Content } from '../../src/sim';
import { WORLD, battle, build, foe, hitsOn, king, landings, nightWith, order, post, put, run, shots } from './helpers';

// The catapult on T3 takes the cell (3, 9): its middle is at (3.5, 9.5). The castle takes the cells (12..13, 7..8).

describe('a catapult', () => {
  it('does not shoot at an enemy nearer than 2 cells, however near the others are to that one', () => {
    const s = nightWith(['T3:catapult']);
    post(s, 'marauder', 3.5, 7.7);                        // 1.8 cells away
    expect(shots(run(s, 4))).toEqual([]);
    const far = post(s, 'marauder', 3.5, 7.4);            // 2.1 cells away
    expect(shots(run(s, 1 / 30))).toMatchObject([{ spotId: 'T3', targetId: far.id }]);
  });

  it('reaches 6.5 cells and shoots once in 3 seconds', () => {
    const s = nightWith(['T3:catapult']);
    post(s, 'ram', 4 + 6.9, 9.5);                         // edge 6.45 cells from the east wall
    const at: number[] = [];
    for (let i = 1; i <= 100; i += 1) if (shots(run(s, 1 / 30)).length > 0) at.push(i);
    expect(at).toEqual([1, 91]);
  });

  it('hits everyone whose middle is within 1.2 cells of where the stone lands, for 30 each, and nobody further', () => {
    const s = nightWith(['T3:catapult']);
    const aimed = post(s, 'armored', 3.5, 5.5);
    const beside = post(s, 'armored', 4.5, 5.2);          // 1.04 from the first
    const edge = post(s, 'ram', 3.5, 4.35);               // 1.15 away
    const out = post(s, 'ram', 2.6, 4.6);                 // 1.27 away: its edge is within 1.2, its middle is not
    const events = run(s, 1);
    const [landed] = landings(events);
    expect(landed).toMatchObject({ x: 3.5, y: 5.5, hitIds: [aimed.id, beside.id, edge.id] });
    for (const u of [aimed, beside, edge]) expect(hitsOn(events, u.id)).toMatchObject([{ amount: 30 * 0.6, source: { spotId: 'T3', via: 'attack' } }]);
    expect(hitsOn(events, out.id)).toEqual([]);
  });

  it('never hurts the player\'s own: the king stands in the middle of it unharmed', () => {
    const s = nightWith(['T3:catapult']);
    const m = post(s, 'ram', 3.5, 5.5);
    put(s, 3.5, 5.0);
    king(s).cooldown = 100000;
    const events = run(s, 1);
    expect(landings(events)).toMatchObject([{ hitIds: [m.id] }]);
    expect(hitsOn(events, KING_ID).filter((e) => e.source.spotId !== undefined)).toEqual([]);
  });

  it('still hits those around when the one it aimed at has fallen: the stone lands where that one was', () => {
    const s = nightWith(['T3:catapult']);
    const aimed = post(s, 'marauder', 3.5, 5.5);
    const beside = post(s, 'armored', 4.4, 5.3);
    run(s, 1 / 30);
    aimed.hp = 0;
    const events = run(s, 1);
    expect(landings(events)).toMatchObject([{ x: 3.5, y: 5.5, hitIds: [beside.id] }]);
    expect(beside.hp).toBe(110 - 18);
  });

  it('kills a pack of marauders with one stone', () => {
    const s = nightWith(['T3:catapult']);
    for (const dx of [-0.6, 0, 0.6]) post(s, 'marauder', 3.5 + dx, 6.5);
    const events = run(s, 1);
    expect(events.filter((e) => e.type === 'unitDied')).toHaveLength(3);
  });
});

describe('a tower of a higher level', () => {
  it('hits harder: 18 an arrow at level 2', () => {
    const s = nightWith(['T3:arrowtower'], 2);
    const r = post(s, 'ram', 3.5, 7.5);
    const events = run(s, 0.5);
    expect(hitsOn(events, r.id)).toMatchObject([{ amount: 18 * 0.6 }]);
  });
});

describe('the Citadel', () => {
  function citadel(level: 2 | 3) {
    const s = battle();
    order(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'citadel' });
    if (level === 3) order(s, { type: 'upgrade', spotId: CASTLE_SPOT });
    return s;
  }

  it('does not shoot while the castle is of the first level, nor as the Royal Court', () => {
    const s = nightWith([]);
    post(s, 'ram', 9.5, 7.5);
    expect(shots(run(s, 2))).toEqual([]);
    const court = nightWith([], 3);
    post(court, 'ram', 9.5, 7.5);
    expect(shots(run(court, 2))).toEqual([]);
  });

  it('shoots from the castle at one enemy within 6.5 cells at level 2: 12 a shot, every 0.6 seconds', () => {
    const s = citadel(2);
    order(s, { type: 'startNight' });
    s.spawns = [{ atTick: 1_000_000, gateId: 'west', enemy: 'marauder' }];
    s.events = [];
    put(s, 13.5, 13.5);
    const near = post(s, 'ram', 9.5, 7.5);
    post(s, 'ram', 8.5, 7.5);
    post(s, 'ram', 12 - 7.05, 7.5);                       // edge 6.6 cells from the castle's west wall
    const events = run(s, 1.3);
    expect(shots(events).map((e) => [e.spotId, e.targetId])).toEqual([[CASTLE_SPOT, near.id], [CASTLE_SPOT, near.id], [CASTLE_SPOT, near.id]]);
    expect(s.projectiles.length + landings(events).length).toBe(3);
    expect(hitsOn(events, near.id)[0]).toMatchObject({ amount: 12 * 0.6, source: { spotId: CASTLE_SPOT, via: 'attack' } });
  });

  it('reaches those who stand at its own walls in the passes: the range is taken from the castle\'s walls', () => {
    const s = citadel(2);
    order(s, { type: 'build', spotId: 'W1', variantId: 'wall' });
    order(s, { type: 'startNight' });
    s.spawns = [{ atTick: 1_000_000, gateId: 'west', enemy: 'marauder' }];
    s.events = [];
    put(s, 13.5, 13.5);
    const m = foe(s, 'armored', 'west', 4);
    const events = run(s, 6);
    expect(m.enemy).toMatchObject({ targetSpot: 'W1' });
    expect(m.x).toBeLessThan(6.5);                        // it stands a cell before the wall, which begins at x = 7
    expect(shots(events, CASTLE_SPOT).length).toBeGreaterThan(0);
  });

  it('shoots at two enemies at once at level 3, 18 a shot; at one when there is only one', () => {
    const s = citadel(3);
    order(s, { type: 'startNight' });
    s.spawns = [{ atTick: 1_000_000, gateId: 'west', enemy: 'marauder' }];
    s.events = [];
    put(s, 13.5, 13.5);
    const a = post(s, 'ram', 9.5, 7.5);
    const b = post(s, 'ram', 17.5, 7.5);
    post(s, 'ram', 7.5, 7.5);                             // the third nearest is left alone
    const first = run(s, 1 / 30);
    expect(shots(first).map((e) => e.targetId)).toEqual([a.id, b.id]);
    expect(s.projectiles.map((p) => p.damage)).toEqual([18, 18]);
    a.hp = 0;
    b.hp = 0;
    const later = run(s, 0.6);
    expect(shots(later)).toHaveLength(1);
  });
});

describe('the shots in the air', () => {
  it('are never more than the limit: a building that would add one waits and shoots as soon as there is room', () => {
    const content: Content = { ...CONTENT, combat: { ...CONTENT.combat, maxProjectiles: 1 } };
    const world = createWorld(content, 'greenford');
    const s = nightWith(['T3:arrowtower', 'T4:arrowtower'], 1, world);
    post(s, 'ram', 3.5, 5.0, world);                      // 4.5 cells from T3: twelve steps of flight
    post(s, 'ram', 22.5, 5.0, world);
    const spots: string[] = [];
    for (let i = 0; i < 30; i += 1) {
      spots.push(...shots(run(s, 1 / 30, world)).map((e) => e.spotId));
      expect(s.projectiles.length).toBeLessThanOrEqual(1);
    }
    expect(spots).toEqual(['T3', 'T4', 'T3']);
  });

  it('are never more than the limit within one volley either: a Citadel with room for one shot makes one and reloads', () => {
    const content: Content = { ...CONTENT, combat: { ...CONTENT.combat, maxProjectiles: 1 } };
    const world = createWorld(content, 'greenford');
    const s = battle(world);
    order(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'citadel' }, world);
    order(s, { type: 'upgrade', spotId: CASTLE_SPOT }, world);
    order(s, { type: 'startNight' }, world);
    s.spawns = [{ atTick: 1_000_000, gateId: 'west', enemy: 'marauder' }];
    s.events = [];
    put(s, 13.5, 13.5);
    const a = post(s, 'ram', 9.5, 7.5, world);
    post(s, 'ram', 17.5, 7.5, world);
    expect(shots(run(s, 1 / 30, world)).map((e) => e.targetId)).toEqual([a.id]);
    expect(s.reload[CASTLE_SPOT]).toBe(18);
  });

  it('keep a step well under four milliseconds with 150 enemies, four towers and a Citadel shooting', () => {
    // Nobody falls while the time is taken: the field stays full.
    const tough = Object.fromEntries(Object.entries(CONTENT.units).map(([id, def]) => [id, { ...def, hp: 1e9 }]));
    const world = createWorld({ ...CONTENT, units: tough }, 'greenford');
    const s = battle(world);
    order(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'citadel' }, world);
    order(s, { type: 'upgrade', spotId: CASTLE_SPOT }, world);
    build(s, ['T1:arrowtower', 'T2:catapult', 'T3:arrowtower', 'T4:catapult', 'W1:wall', 'W2:wall', 'W3:wall'], 3, world);
    s.day = 9;
    order(s, { type: 'startNight' }, world);
    put(s, 13.5, 13.5);
    const gates = ['west', 'east', 'north'];
    s.spawns = Array.from({ length: 150 }, (_, i) => ({ atTick: 1 + i, gateId: gates[i % 3], enemy: i % 5 === 0 ? 'armored' : 'marauder' }));
    for (const b of Object.values(s.buildings)) b.hp = 1e9;
    run(s, 5, world);
    const started = performance.now();
    let most = 0;
    for (let i = 0; i < 300; i += 1) {
      run(s, 1 / 30, world);
      most = Math.max(most, s.projectiles.length);
    }
    expect((performance.now() - started) / 300).toBeLessThan(4);
    expect(s.units).toHaveLength(151);
    expect(most).toBeGreaterThan(0);
    expect(most).toBeLessThanOrEqual(60);
  });
});

describe('whole nights with towers', () => {
  for (let day = 1; day <= 10; day += 1) {
    it(`night ${day} ends by itself with every tower shooting, and nobody gets stuck`, () => {
      const s = battle();
      order(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'citadel' });
      order(s, { type: 'upgrade', spotId: CASTLE_SPOT });
      build(s, ['T1:arrowtower', 'T2:catapult', 'T3:arrowtower', 'T4:catapult', 'W1:wall', 'W2:wall', 'W3:wall', 'R1:goldmine', 'M1:windmill'], 3);
      s.day = day;
      order(s, { type: 'startNight' });
      const events = run(s, 300);
      expect(s.phase).not.toBe('night');
      expect(events.filter((e) => e.type === 'unitUnstuck')).toEqual([]);
      expect(shots(events).length).toBeGreaterThan(0);
      expect(s.projectiles).toEqual([]);
    });
  }

  it('one arrow tower by the west lane takes its share of the first night', () => {
    const s = battle();
    build(s, ['T3:arrowtower']);
    put(s, 9.5, 7.5);
    order(s, { type: 'startNight' });
    const events = run(s, 120);
    expect(s).toMatchObject({ phase: 'day', day: 2 });
    const byTower = events.filter((e) => e.type === 'unitDied' && e.source.spotId === 'T3').length;
    expect(byTower).toBeGreaterThanOrEqual(1);
    expect(s.buildings[CASTLE_SPOT].hp).toBe(800);
  });
});
```

- [ ] **Step 2: Запустить и убедиться, что падает**

Run: `npx vitest run tests/towers/volleys.test.ts`
Expected: FAIL в тестах камнемёта (стреляет вблизи, ранит только цель) и в тесте Цитадели третьего уровня (один снаряд вместо двух). Остальные проходят и раньше.

- [ ] **Step 3: Реализовать**

`src/sim/towers.ts` целиком:

```ts
/** Buildings that shoot: towers, and the castle of a Citadel. */
import { buildingsInOrder, isStanding } from './buildings';
import { activeMods } from './mods/active';
import { launch } from './projectiles';
import { buildingAttack } from './rules';
import { emit, type GameState } from './state';
import { ticks } from './time';
import { nearestEnemies } from './units';
import { centreOf, footprintOf, type World } from './world';

/**
 * Every standing building that can shoot and has reloaded shoots at the enemies nearest to it. The
 * range is measured from the building's walls, the way the enemies measure theirs to it; the shots
 * fly from its middle.
 */
export function shoot(state: GameState, world: World): void {
  const mods = activeMods(state, world);
  for (const b of buildingsInOrder(state, world)) {
    if (!isStanding(b)) continue;
    const attack = buildingAttack(state, world, b, mods);
    if (!attack) continue;
    const wait = Math.max(0, (state.reload[b.spotId] ?? 0) - 1);
    state.reload[b.spotId] = wait;
    if (wait > 0) continue;
    const walls = footprintOf(world, b.spotId)!;
    const from = centreOf(walls);
    for (const target of nearestEnemies(state, world, walls, { range: attack.range, minRange: attack.minRange, count: attack.targets })) {
      const shot = launch(state, world, { ...attack, source: { spotId: b.spotId, via: 'attack' }, from }, target);
      // The air is full: the building keeps what it has not shot.
      if (!shot) break;
      emit(state, { type: 'buildingShot', spotId: b.spotId, projectileId: shot.id, targetId: target.id });
      state.reload[b.spotId] = ticks(attack.intervalSec);
    }
  }
}
```

`src/sim/projectiles.ts` целиком (урон по площади в `land`):

```ts
/**
 * Shots in the air. A shot is a thing of its own on the field: it flies after the enemy it was aimed
 * at and lands where that enemy is, or was last seen.
 */
import type { DamageType, Vec } from './defs';
import { dist } from './geometry';
import { emit, type DamageSource, type GameState, type ProjectileState, type UnitState } from './state';
import { TICKS_PER_SECOND } from './time';
import { damageUnit, unitById } from './units';
import type { World } from './world';

/** What is needed to loose a shot: who shoots and from where, and what the shot does. `speed` is in cells per second. */
export interface Shot {
  source: DamageSource;
  from: Vec;
  speed: number;
  damage: number;
  damageType: DamageType;
  /** Every enemy whose middle is within this many cells of where the shot lands is hit; without it, the target alone. */
  splash?: number;
}

/** Looses a shot at an enemy. Returns null, and looses nothing, when the air is full. */
export function launch(state: GameState, world: World, shot: Shot, target: UnitState): ProjectileState | null {
  if (state.projectiles.length >= world.content.combat.maxProjectiles) return null;
  const p: ProjectileState = {
    id: state.nextProjectileId, source: shot.source, x: shot.from.x, y: shot.from.y, targetId: target.id, toX: target.x, toY: target.y,
    speed: shot.speed / TICKS_PER_SECOND, damage: shot.damage, damageType: shot.damageType, splash: shot.splash ?? 0,
  };
  state.nextProjectileId += 1;
  state.projectiles.push(p);
  return p;
}

/** Moves every shot by one step. A shot that reaches the place it flies to lands there. */
export function fly(state: GameState, world: World): void {
  if (state.projectiles.length === 0) return;
  // The list is built anew: whatever a landing looses in its turn is kept, and flies from the next step.
  const flying = state.projectiles;
  state.projectiles = [];
  for (const p of flying) {
    const target = unitById(state, p.targetId);
    if (target && target.hp > 0) { p.toX = target.x; p.toY = target.y; }
    const dx = p.toX - p.x, dy = p.toY - p.y;
    const d = Math.hypot(dx, dy);
    if (d > p.speed) {
      p.x += (dx / d) * p.speed;
      p.y += (dy / d) * p.speed;
      state.projectiles.push(p);
      continue;
    }
    p.x = p.toX;
    p.y = p.toY;
    land(state, world, p);
  }
}

/**
 * A shot comes down: it hits the enemy it was aimed at, if that one is still there, or, with a
 * splash, every enemy whose middle is within the splash of the place. The player's own units are
 * never hurt.
 */
function land(state: GameState, world: World, p: ProjectileState): void {
  const hit = p.splash > 0
    ? state.units.filter((u) => u.side === 'enemy' && u.hp > 0 && dist(p, u) <= p.splash)
    : state.units.filter((u) => u.id === p.targetId && u.side === 'enemy' && u.hp > 0);
  emit(state, { type: 'projectileLanded', projectileId: p.id, x: p.x, y: p.y, hitIds: hit.map((u) => u.id) });
  for (const u of hit) damageUnit(state, world, u.id, p.damage, p.damageType, p.source);
}
```

- [ ] **Step 4: Запустить весь набор и проверку типов**

Run: `npm test && npm run typecheck`
Expected: PASS, 33 файла, 399 тестов (25 новых).

- [ ] **Step 5: Commit**

```bash
git add src/sim/towers.ts src/sim/projectiles.ts tests/towers/volleys.test.ts
git commit -m "feat(sim): the catapult's splash and dead zone, the Citadel's volley, a cap on shots in the air"
```

---

## Что получает план 6

**Готово:**
- Снаряды: `ProjectileState`, `launch`, `fly`, приземление с уроном по цели или по площади, предел в воздухе. Снаряд помнит стрелявшего как источник урона (`source`), так что стрелки отрядов выпускают такие же снаряды с источником-юнитом; выстрел юнита получит своё событие рядом с `buildingShot`.
- `buildingAttack` — образец правила «что стреляет»: запись из данных → подмена модификатором → поправки к числам.
- Событие `buildingShot` для отрисовки выстрела и `projectileLanded` для попадания.

**О чём помнить:**
- Башни выбирают ближайшего врага и не делят цели между собой. С отрядами стрелков это станет заметнее; правило выбора — одно место (`nearestEnemies`), и стрелки пользуются им же.
- Не покрыто тестом: башня, которую враг разрушил на том самом шаге, когда у неё кончилась перезарядка. По порядку систем (удары раньше выстрелов) она не стреляет; тест потребовал бы подгонки шагов и отложен.
- Предел в 60 снарядов рассчитан на 5 стреляющих зданий. Четыре отряда стрелков его не исчерпают (16 лучников с интервалом 0,9 с и полётом до 0,5 с — около 9 стрел в воздухе), но проверка предела в плане 6 повторяется с отрядами.
- Баланс этим планом не настраивается, но башни со стартовыми числами спеки сильны: пробный прогон (два зерна) показал, что три-четыре стрелковые башни первого уровня и две стены, без хозяйства и без участия короля, держат ночи 1–6 с целым замком и падают на седьмой-восьмой. Спека же требует, чтобы игра со второй-третьей ночи вынуждала строить казармы (раздел 6.4, «Темп»). Это первая вещь, которую должен измерить план баланса: бот «только башни», и цель для него — не дальше ночи 3–4. Рычаги — урон и интервал стрелковой башни, цена башни, состав волн.
