# План 3: ночь — шаг, движение, враги и волны — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ночь, которая идёт сама: шаг симуляции 30 раз в секунду, враги выходят из ворот по расписанию земли, идут по своим линиям, выбирают цели по правилам спеки, ломают здания и замок; ночь кончается утром или поражением. Защитников ещё нет — их добавит план 4.

**Architecture:** Шаг (`step`) выполняет системы в порядке спеки 9.3: таймеры → появление врагов → выбор целей → движение → удары → гибель → проверка конца ночи. Враг — запись в `state.units` с готовыми числами (здоровье, скорость, урон считаются через модификаторы один раз, при выходе на поле). Вне линии враги ходят не по личным путям, а по общим **полям расстояний**: для каждой цели один раз считается, сколько идти до неё из каждой клетки, и каждый враг просто шагает в соседнюю клетку с меньшим числом. Поля и карта занятых клеток лежат вне состояния и пересчитываются только тогда, когда меняется набор стоящих зданий. У юнита общая часть (место, здоровье, числа) и отдельная запись «что у врага на уме» — так план 4 добавит своих юнитов, не переписывая врагов.

**Tech Stack:** TypeScript 7.0.2, Vitest 5.0.3, Node 24. Новых зависимостей нет.

**Spec:** `docs/superpowers/specs/2026-10-02-game-concept-and-vertical-slice-design.md` — разделы 6 (весь), 5.4 (таблица урона), 9.3 (симуляция), 9.9 (производительность), приложение (характеристики врагов).

Это третий из восьми планов этапа 1а. Он выполняется после плана 2 (`2026-10-02-plan-2-modifiers.md`).

| План | Что делает |
|---|---|
| 1 | каркас, сутки, экономика, сохранение |
| 2 | механизм модификаторов |
| 3 (этот) | ночь: шаг, движение, враги, волны, журнал команд |
| 4 | король: движение, оружие, способность, падение; враги против людей |
| 5 | башни и Цитадель, снаряды |
| 6 | отряды казарм: бойцы на поле, ближний бой и стрельба, утро |
| 7 | приказы отрядам, отряды в сохранении |
| 8 | боты, прогон баланса, настройка чисел |

Бой разделён на планы намеренно: после этого плана ночь уже проходит от первого шага до конца и проверяется целиком (каждая из десяти ночей, на пустой и на застроенной земле), а планы 4 и 5 добавляют вторую сторону поверх работающего шага.

## Global Constraints

- Все ограничения планов 1 и 2 остаются в силе: `src/sim` импортирует только себя; состояние — простые данные, переживающие `structuredClone`; числа баланса — в `src/content`; здания перебираются через `buildingsInOrder`; события — через `emit`; всё, что может изменить модификатор, спрашивается у `rules.ts`.
- **Никакой случайности, кроме `nextRandom(state)`, и никаких часов.** Одинаковое зерно и одинаковые команды дают одинаковую ночь. Тест правила зависимостей из плана 1 это стережёт.
- Всё, что лежит вне `GameState` и переживает шаг (карта занятых клеток, поля расстояний), обязано быть чистой функцией земли и набора стоящих зданий: его можно выбросить и построить заново в любой момент, и ночь пойдёт так же (это проверяет тест в задаче 4). Хранится оно в `frame.ts`, в `WeakMap` по миру; сам `World` остаётся неизменяемым.
- Числа юнита, которые может изменить модификатор, считаются один раз, когда юнит выходит на поле. В циклах шага `stat` не вызывается.
- Шаг — 1/30 секунды. Секунды из данных переводятся в шаги только функцией `ticks` или константой `TICKS_PER_SECOND` из `src/sim/time.ts`; числа 30 в коде симуляции нет.
- Тесты планов 1 и 2 не меняются, кроме двух мест, где тест сам описывает землю и теперь обязан назвать новые обязательные поля (`tests/sim/grid.test.ts`, `tests/sim/world.test.ts`; правки перечислены в задаче 2).
- Названия юнитов — свои (мародёр, гончая, латник, таран, Вожак); ничего из чужих игр.
- Работа ведётся в ветке `feat/night`, созданной от `feat/modifiers`. Коммит после каждой задачи.

## Как ходит враг

У врага три состояния (`mode`):

| Состояние | Что делает | Когда кончается |
|---|---|---|
| `lane` | идёт к точке чуть впереди своего места на линии, держась на своём расстоянии вбок от её середины (`offset`). Место на линии (`progress`) не измеряется от положения врага, а отсчитывается: пока враг поспевает за точкой, оно сдвигается вперёд с его скоростью. На внутренней стороне поворота ближайшая точка линии лежит позади, и враг, который измерял бы, поворот не прошёл бы | появилась цель |
| `chase` | идёт к зданию-цели по полю расстояний; дойдя на дальность удара, стоит и бьёт | цель пала |
| `return` | цели нет: идёт к ближайшей точке своей линии | до линии осталось меньше 0,7 клетки — снова `lane` |

Цель выбирается, когда её нет.

Мародёр, латник, таран и Вожак (`raider`, `ram`) берут всё, что стоит у линии, по порядку вдоль неё:

1. **Здание у линии** (центр основания не дальше 2 клеток от линии, граница включена), когда враг поравнялся с ним: расстояние вдоль линии между врагом и зданием не больше 1 клетки (`levelWith`). Если таких несколько — ближайшее вдоль линии.
2. **Стена своей линии**, если она стоит, до неё по линии не больше 3 клеток (`engageAhead`) и перед ней не осталось стоящих зданий у линии. Казармы перед стеной враги ломают раньше стены.
3. **Замок**, когда до конца линии не больше 3 клеток и на линии не осталось стоящих зданий впереди. Внутренние башни T1 и T2 враги ломают раньше замка.

Гончая (`hound`): стена своей линии (то же условие близости); иначе **ближайшая стоящая мельница или рудник** не дальше 5 клеток по прямой (`houndSense`); иначе замок у конца линии. Башни и казармы гончая не замечает.

Если по дороге к цели путь врага проходит через стоящую стену, целью становится эта стена: это и есть правило «если путь врага пересекает стену, он бьёт стену». Чтобы враг не шёл ломать чужую стену, когда есть открытый проход, шаг через стену при расчёте поля стоит как 10 клеток открытой земли (`wallPathCost`).

**Удар.** Раз в интервал атаки враг, стоящий у цели, бьёт её через `hitBuilding`: та берёт долю из таблицы урона для строений и зовёт `damageBuilding` — то есть удар проходит через перехваты модификаторов из плана 2.

**Расталкивание.** После движения пересекающиеся юниты раздвигаются как круги, каждый на половину перекрытия. Ни движение, ни толчок не могут поставить юнита в занятую клетку или за край земли, и нельзя пройти наискось между двумя занятыми клетками, которые касаются углами: если прямо нельзя, пробуется сдвиг по одной оси.

**Защита от зависания** (задача 5). Враг, который 5 секунд не приближается к цели и не бьёт, бросает цель, возвращается на линию и только там выбирает заново; если за следующие 5 секунд не помогло — отказывается от этого здания насовсем, переносится на ближайшую свободную точку линии, и в события уходит `unitUnstuck` с местом и зданием. Толпа, ждущая очереди у здания, которое кто-то уже бьёт, зависшей не считается.

## Решения и отступления от спеки

- **Поля расстояний вместо личных путей.** Спека: «путь пересчитывается не чаще двух раз в секунду на юнита». Здесь у юнита пути нет вовсе; поле для цели считается один раз и живёт, пока не изменится набор стоящих зданий (за ночь — столько раз, сколько зданий пало). Цель спеки — ограничить цену поиска пути — выполняется с запасом.
- **«Любые здания в 2 клетках от линии».** Какие здания достижимы с линии, считается как в спеке и закреплено тестом плана 1. Момент, когда враг на них сворачивает, уточнён: когда поравнялся (±1 клетка вдоль линии, число `levelWith` в данных). Без этого враг либо сворачивал бы к зданию с другого конца линии, либо проскакивал бы здание, до которого ровно 2 клетки. Стена и замок ждут, пока здания перед ними не сломаны: иначе казармы перед стеной и башни T1, T2 оставались бы нетронутыми, а спека (7.1) называет их достижимыми. Это закреплено тестом по западной и восточной линиям.
- **«Заново строит путь».** Личного пути у врага нет, поэтому первое средство от зависания — вернуться на линию и выбрать цель оттуда; подход к зданию при этом получается с другой стороны.
- **Журнал начинается с копии состояния.** Счётчик шагов не сохраняется, поэтому журнал не может идти через перезагрузку вкладки. Журнал — это «состояние, с которого начали, и команды после него»: состояние боя — простые данные, и журнал хранит его копию целиком, так что начать можно в любой момент, хоть посреди ночи. Игра заводит новый журнал в начале боя, каждое утро и после каждой загрузки. Закрытый журнал помнит момент закрытия и короткую свёртку всего состояния в этот момент, и воспроизведение сверяет её: если числа игры с тех пор изменились, оно говорит об этом, а не молча играет другой бой.
- **Тест на время шага остаётся в общем наборе.** Предел спеки — 4 мс, шаг занимает около 0,1 мс; запас в сорок раз делает ложное срабатывание маловероятным, а сторож от случайного `stat` в цикле нужен при каждом прогоне.
- **«Нет выделения памяти в горячих циклах».** Шаг создаёт короткоживущие мелкие объекты (точки, список желаемых перемещений). Измерено: шаг при 150 врагах — около 0,1 мс при пределе 4 мс. Если профиль на телефоне на этапе 1б покажет паузы сборщика мусора, функции геометрии переводятся на запись в готовый объект; до тех пор код остаётся простым.
- **Чего нет до планов 4 и 5:** враги не видят людей (короля и бойцов), Вожак бьёт как обычный враг (удар по площади важен только против людей), провокация щитоносцев, «цель ушла дальше 4 клеток», эффекты на юните. Все эти места названы в разделе «Что получают планы 4 и 5».
- **Неверное расписание ночи** (неизвестные ворота или враг, дробное или отрицательное число, время не число или позже пятой минуты, больше 150 врагов) — ошибка данных или модификатора. `startNight` бросает исключение и оставляет бой таким, каким он был, вместо того чтобы сломать ночь посередине или сделать её бесконечной.

## Review Focus

1. **Расписание, испорченное модификатором.** Мутация вернула подволну с несуществующим врагом, воротами, `NaN` секунд, 2,5 врага или тысячу врагов. Ожидание: исключение с понятным текстом при начале ночи, состояние боя не изменилось. Тесты — в задаче 2.
2. **Ночь, в которую никто не пришёл** (пустое расписание, день дальше последней ночи). Ожидание: ночь кончается на первом же шаге и наступает утро, а не висит вечно. Тесты — в задачах 2 и 4.
3. **Теснота у края земли и на одной точке; поворот линии.** Два врага оказались в одной точке в клетке ворот у самого края; враг идёт по внутренней стороне поворота. Ожидание: их раздвигает, никто не оказывается за краем или в скале, поворот проходят все. Тесты — в задаче 4.
4. **Цель пала на этом же шаге от чужого удара.** Двое бьют одно здание; первый удар его разрушил. Ожидание: второй не бьёт руину, событие разрушения одно. Тест — в задаче 4.
5. **Журнал после перезагрузки вкладки, от другого боя или от другой версии данных.** Ожидание: журнал, начатый посреди дня после загрузки, воспроизводится; чужой журнал останавливается с сообщением, на каком дне и шаге он разошёлся с боем; журнал, который после изменения чисел игры сыграл иначе, тоже останавливается с сообщением. Тесты — в задаче 6.

## Структура файлов

```
src/sim/
  geometry.ts   расстояния до прямоугольника и ломаной; линия как «дорожка» с длиной
  fields.ts     поле расстояний по сетке и шаг «вниз» по нему
  time.ts       шагов в секунде
  waves.ts      расписание ночи после модификаторов; разведка; очередь появления
  units.ts      выход врага на поле, урон по юниту, уборка павших
  frame.ts      карта занятых клеток и поля для текущего набора зданий
  enemies.ts    выбор цели, желаемое перемещение, удар, защита от зависания
  movement.ts   шаг к желаемой точке и расталкивание
  step.ts       один шаг симуляции
  log.ts        журнал команд и его воспроизведение
  меняются: defs.ts, state.ts, world.ts, lanes.ts, rules.ts, night.ts, save.ts, damage.ts, index.ts,
            mods/types.ts, mods/active.ts, mods/stats.ts
src/content/
  units.ts      пять врагов
  combat.ts     таблица урона и числа поведения
  меняются: index.ts, lands/greenford.ts (расписание десяти ночей), strings.ru.ts
tests/combat/
  helpers.ts
  geometry.test.ts, waves.test.ts, units.test.ts, enemies.test.ts, step.test.ts, nights.test.ts, log.test.ts
```

---

### Task 1: Геометрия и поля расстояний

**Files:**
- Create: `src/sim/geometry.ts`, `src/sim/fields.ts`
- Modify: `src/sim/lanes.ts`, `src/sim/index.ts`
- Test: `tests/combat/geometry.test.ts`

**Interfaces:**
- Consumes (план 1): типы `Vec`, `Rect` из `defs.ts`.
- Produces (из `geometry.ts`):
  - `dist(a: Vec, b: Vec): number`
  - `distToRect(p: Vec, r: Rect): number` — до ближайшей точки прямоугольника клеток; внутри — ноль
  - `nearestInRect(p: Vec, r: Rect): Vec`
  - `distanceToPolyline(points: readonly Vec[], p: Vec): number` — переехала сюда из `lanes.ts` без изменений
  - `interface Track { points: readonly Vec[]; at: readonly number[]; length: number }`, `trackOf(points): Track`
  - `pointAt(t: Track, d: number): Vec` — точка на расстоянии `d` от начала; `d` зажимается в пределы дорожки
  - `leftAt(t: Track, d: number): Vec` — единичный вектор влево от направления движения
  - `project(t: Track, p: Vec): { d: number; distance: number }` — ближайшая точка дорожки: где она вдоль дорожки и как далеко от `p`
- Produces (из `fields.ts`):
  - `distanceField(w: number, h: number, cost: Float32Array, goals: readonly number[]): Float64Array`
  - `downhill(w: number, h: number, cost: Float32Array, field: Float64Array, cell: number): number` — сосед с меньшим числом или `-1`

Координаты — в клетках; клетка (x, y) занимает квадрат от (x, y) до (x + 1, y + 1); y растёт вниз. Индекс клетки — `y * w + x`, как в `grid.ts`.

Поле расстояний — алгоритм Дейкстры от целей наружу. Ходы — прямые (цена входа в клетку) и диагональные (цена × √2); диагональный ход запрещён, если он срезает угол непроходимой клетки. Цели могут быть непроходимыми клетками — это клетки здания, к которому надо подойти; расстояния расходятся от них на проходимых соседей. Поле хранится в `Float64Array`: округление до `Float32` сделало бы сохранённое расстояние не равным тому, с которым его сравнивают, и часть клеток была бы пропущена. При равных расстояниях порядок обхода определён (сначала меньший номер клетки), поэтому поле не зависит от порядка вставки.

- [ ] **Step 1: Создать ветку и написать падающий тест**

```bash
cd /home/ubuntu/git/thegame
git checkout feat/modifiers && git checkout -b feat/night
mkdir -p tests/combat
```

`tests/combat/geometry.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { distToRect, distanceField, downhill, leftAt, nearestInRect, pointAt, project, trackOf } from '../../src/sim';

describe('rectangles', () => {
  const r = { x: 2, y: 2, w: 2, h: 1 };

  it('measure the distance to the nearest edge or corner, and zero inside', () => {
    expect(distToRect({ x: 3, y: 2.5 }, r)).toBe(0);
    expect(distToRect({ x: 0, y: 2.5 }, r)).toBe(2);
    expect(distToRect({ x: 3, y: 5 }, r)).toBe(2);
    expect(distToRect({ x: 7, y: 7 }, r)).toBe(5);
  });

  it('give the nearest point', () => {
    expect(nearestInRect({ x: 0, y: 0 }, r)).toEqual({ x: 2, y: 2 });
    expect(nearestInRect({ x: 3, y: 9 }, r)).toEqual({ x: 3, y: 3 });
  });
});

describe('tracks', () => {
  const t = trackOf([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 3 }]);

  it('know their length and where each point lies', () => {
    expect(t.length).toBe(7);
    expect(t.at).toEqual([0, 4, 7]);
  });

  it('give the point at a distance, holding it within the track', () => {
    expect(pointAt(t, 2)).toEqual({ x: 2, y: 0 });
    expect(pointAt(t, 5)).toEqual({ x: 4, y: 1 });
    expect(pointAt(t, -3)).toEqual({ x: 0, y: 0 });
    expect(pointAt(t, 99)).toEqual({ x: 4, y: 3 });
  });

  it('point to the left of the direction of travel', () => {
    expect(leftAt(t, 1)).toEqual({ x: 0, y: -1 });       // going east on a screen where y grows downward
    expect(leftAt(t, 6)).toEqual({ x: 1, y: -0 });       // going south
  });

  it('project a point onto the nearest segment', () => {
    expect(project(t, { x: 1, y: 2 })).toEqual({ d: 1, distance: 2 });
    expect(project(t, { x: 6, y: 2 })).toEqual({ d: 6, distance: 2 });
    expect(project(t, { x: -3, y: 4 })).toEqual({ d: 0, distance: 5 });
  });
});

describe('distance fields', () => {
  // 5×3: a wall with a gap in the middle row.
  //   . . # . .
  //   . . . . .
  //   . . # . .
  const w = 5, h = 3;
  const cost = new Float32Array(w * h).fill(1);
  cost[2] = Infinity;
  cost[12] = Infinity;
  const goal = 4;                                         // top-right corner

  it('count steps around obstacles, a diagonal step as √2', () => {
    const f = distanceField(w, h, cost, [goal]);
    expect(f[4]).toBe(0);
    expect(f[3]).toBe(1);
    expect(f[8]).toBeCloseTo(Math.SQRT2);                 // (3,1) is diagonal to the goal
    expect(f[7]).toBeCloseTo(1 + Math.SQRT2);             // (2,1) → (3,1) → goal; (2,1) → (3,0) would cut the wall's corner
    expect(f[2]).toBe(Infinity);
  });

  it('never cut a blocked corner', () => {
    const f = distanceField(w, h, cost, [goal]);
    // From (1,0) the diagonal to (2,1) passes the corner of the wall at (2,0), so the way is (1,1) → (2,1).
    expect(f[1]).toBeCloseTo(f[7] + 2);
    expect(downhill(w, h, cost, f, 1)).toBe(6);
  });

  it('prefer a longer open way to a short costly one, and take the costly one when there is no other', () => {
    const pricey = cost.slice();
    pricey[7] = 20;                                       // the gap is now expensive, and it is the only way
    expect(distanceField(w, h, pricey, [goal])[6]).toBeGreaterThan(20);
    const open = pricey.slice();
    open[2] = 1;                                          // the top of the wall opens
    expect(distanceField(w, h, open, [goal])[6]).toBeLessThan(5);
  });

  it('lead downhill to the goal and stop there', () => {
    const f = distanceField(w, h, cost, [goal]);
    let c = 10, steps = 0;                                // bottom-left corner
    while (downhill(w, h, cost, f, c) !== -1 && steps < 20) { c = downhill(w, h, cost, f, c); steps += 1; }
    expect(c).toBe(goal);
    expect(downhill(w, h, cost, f, goal)).toBe(-1);
  });

  it('spread from a goal that is itself a blocked cell, and lead up to it', () => {
    const f = distanceField(w, h, cost, [2]);
    expect([f[2], f[1], f[3]]).toEqual([0, 1, 1]);
    expect(downhill(w, h, cost, f, 1)).toBe(2);
    expect(f[7]).toBe(1);
  });
});
```

- [ ] **Step 2: Запустить и убедиться, что падает**

Run: `npx vitest run tests/combat/geometry.test.ts`
Expected: FAIL, `distToRect` не экспортируется из `src/sim`.

- [ ] **Step 3: Реализовать геометрию**

`src/sim/geometry.ts`:

```ts
import type { Rect, Vec } from './defs';

export const dist = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.y - b.y);

/** Distance from a point to the nearest point of a block of cells; zero inside it. */
export function distToRect(p: Vec, r: Rect): number {
  const dx = Math.max(r.x - p.x, 0, p.x - (r.x + r.w));
  const dy = Math.max(r.y - p.y, 0, p.y - (r.y + r.h));
  return Math.hypot(dx, dy);
}

/** The point of a block of cells nearest to `p`. */
export function nearestInRect(p: Vec, r: Rect): Vec {
  return { x: Math.min(Math.max(p.x, r.x), r.x + r.w), y: Math.min(Math.max(p.y, r.y), r.y + r.h) };
}

/** Shortest distance from a point to a polyline, in cells. */
export function distanceToPolyline(points: readonly Vec[], p: Vec): number {
  let best = Infinity;
  for (let i = 0; i + 1 < points.length; i += 1) {
    const a = points[i], b = points[i + 1];
    const dx = b.x - a.x, dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
    best = Math.min(best, Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t)));
  }
  return best;
}

/** A polyline measured once: where each point lies along it and how long it is. */
export interface Track {
  points: readonly Vec[];
  /** Distance from the start to each point. */
  at: readonly number[];
  length: number;
}

export function trackOf(points: readonly Vec[]): Track {
  const at = [0];
  for (let i = 1; i < points.length; i += 1) at.push(at[i - 1] + dist(points[i - 1], points[i]));
  return { points, at, length: at[at.length - 1] };
}

/** Index of the segment that holds distance `d`. */
function segmentAt(t: Track, d: number): number {
  let i = 0;
  while (i + 2 < t.points.length && t.at[i + 1] <= d) i += 1;
  return i;
}

/** The point at distance `d` from the start; `d` is held within the track. */
export function pointAt(t: Track, d: number): Vec {
  const c = Math.min(Math.max(d, 0), t.length);
  const i = segmentAt(t, c);
  const a = t.points[i], b = t.points[i + 1];
  const len = t.at[i + 1] - t.at[i];
  const k = len === 0 ? 0 : (c - t.at[i]) / len;
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
}

/** Unit vector pointing to the left of the direction of travel at distance `d`. */
export function leftAt(t: Track, d: number): Vec {
  const i = segmentAt(t, Math.min(Math.max(d, 0), t.length));
  const a = t.points[i], b = t.points[i + 1];
  const len = dist(a, b) || 1;
  return { x: (b.y - a.y) / len, y: -(b.x - a.x) / len };
}

/** The nearest point of the track to `p`: how far along it lies and how far from `p` it is. */
export function project(t: Track, p: Vec): { d: number; distance: number } {
  let best = { d: 0, distance: Infinity };
  for (let i = 0; i + 1 < t.points.length; i += 1) {
    const a = t.points[i], b = t.points[i + 1];
    const dx = b.x - a.x, dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    const k = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
    const distance = Math.hypot(p.x - (a.x + dx * k), p.y - (a.y + dy * k));
    if (distance < best.distance) best = { d: t.at[i] + Math.sqrt(len2) * k, distance };
  }
  return best;
}
```

`src/sim/lanes.ts` целиком (функция `distanceToPolyline` уехала в `geometry.ts`, остальное не изменилось):

```ts
import type { LaneDef } from './defs';
import { distanceToPolyline } from './geometry';
import { centreOf, footprintOf, type World } from './world';

/**
 * Spots that enemies walking a lane can reach without leaving it: those whose footprint centre lies
 * within `radius` cells of the lane, the boundary included. The lane's own wall is not listed: it
 * stands on the lane. Returned in the land's spot order.
 */
export function spotsNearLane(world: World, lane: LaneDef, radius: number): string[] {
  return world.land.spots
    .filter((s) => s.id !== lane.wallSpotId)
    .filter((s) => distanceToPolyline(lane.points, centreOf(footprintOf(world, s.id)!)) <= radius + 1e-9)
    .map((s) => s.id);
}
```

- [ ] **Step 4: Реализовать поля расстояний**

`src/sim/fields.ts`:

```ts
/**
 * Distance fields: for a set of goal cells, how far every cell of the grid is from the nearest goal.
 * A unit walks to a goal by stepping to the neighbour with the smaller number. One field serves every
 * unit with the same goal, and no unit has to store a path.
 */

const SQRT2 = Math.SQRT2;
/** Neighbours: four straight, then four diagonal. */
const DX = [1, -1, 0, 0, 1, 1, -1, -1];
const DY = [0, 0, 1, -1, 1, -1, 1, -1];

/**
 * `cost[i]` is the price of entering cell `i`: 1 for open ground, more for cells better avoided,
 * Infinity for cells that cannot be entered. Goals may be blocked cells (the cells of a building to
 * walk up to): distances spread from them to the open cells around.
 * Steps are straight or diagonal; a diagonal step never cuts a blocked corner.
 */
export function distanceField(w: number, h: number, cost: Float32Array, goals: readonly number[]): Float64Array {
  // Full precision: a rounded distance would compare unequal to the one it was rounded from.
  const field = new Float64Array(w * h).fill(Infinity);
  // A binary heap of [distance, cell], kept as two parallel arrays.
  const heapD: number[] = [], heapC: number[] = [];
  const push = (d: number, c: number) => {
    let i = heapD.length;
    heapD.push(d); heapC.push(c);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heapD[p] < d || (heapD[p] === d && heapC[p] <= c)) break;
      heapD[i] = heapD[p]; heapC[i] = heapC[p];
      i = p;
    }
    heapD[i] = d; heapC[i] = c;
  };
  const pop = (): [number, number] => {
    const top: [number, number] = [heapD[0], heapC[0]];
    const d = heapD.pop()!, c = heapC.pop()!;
    const n = heapD.length;
    if (n > 0) {
      let i = 0;
      for (;;) {
        let k = 2 * i + 1;
        if (k >= n) break;
        if (k + 1 < n && (heapD[k + 1] < heapD[k] || (heapD[k + 1] === heapD[k] && heapC[k + 1] < heapC[k]))) k += 1;
        if (d < heapD[k] || (d === heapD[k] && c <= heapC[k])) break;
        heapD[i] = heapD[k]; heapC[i] = heapC[k];
        i = k;
      }
      heapD[i] = d; heapC[i] = c;
    }
    return top;
  };

  for (const g of goals) {
    if (field[g] !== 0) { field[g] = 0; push(0, g); }
  }
  while (heapD.length > 0) {
    const [d, c] = pop();
    if (d > field[c]) continue;
    const x = c % w, y = (c - x) / w;
    for (let k = 0; k < 8; k += 1) {
      const nx = x + DX[k], ny = y + DY[k];
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const n = ny * w + nx;
      if (cost[n] === Infinity) continue;
      if (k >= 4 && (cost[y * w + nx] === Infinity || cost[ny * w + x] === Infinity)) continue;
      const nd = d + cost[n] * (k >= 4 ? SQRT2 : 1);
      if (nd < field[n]) { field[n] = nd; push(nd, n); }
    }
  }
  return field;
}

/**
 * The neighbour of `cell` that is nearer to the goal, or -1 when there is none (the cell is a goal,
 * or cannot reach one). Among equals the first in the fixed neighbour order wins.
 */
export function downhill(w: number, h: number, cost: Float32Array, field: Float64Array, cell: number): number {
  const x = cell % w, y = (cell - x) / w;
  let best = -1, bestD = field[cell];
  for (let k = 0; k < 8; k += 1) {
    const nx = x + DX[k], ny = y + DY[k];
    if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
    const n = ny * w + nx;
    if (cost[n] === Infinity && field[n] !== 0) continue;
    if (k >= 4 && (cost[y * w + nx] === Infinity || cost[ny * w + x] === Infinity)) continue;
    if (field[n] < bestD) { bestD = field[n]; best = n; }
  }
  return best;
}
```

`src/sim/index.ts` целиком (добавились `./fields` и `./geometry`):

```ts
export * from './buildings';
export * from './commands';
export * from './damage';
export * from './defs';
export * from './fields';
export * from './geometry';
export * from './grid';
export * from './lanes';
export * from './mods';
export * from './night';
export * from './rng';
export * from './rules';
export * from './save';
export * from './state';
export * from './world';
```

- [ ] **Step 5: Запустить весь набор и проверку типов**

Run: `npm test && npm run typecheck`
Expected: PASS, 18 файлов, 196 тестов (11 новых). Тесты плана 1 про `distanceToPolyline` и `spotsNearLane` проходят без правок: функция по-прежнему экспортируется из `src/sim`.

- [ ] **Step 6: Commit**

```bash
git add src/sim/geometry.ts src/sim/fields.ts src/sim/lanes.ts src/sim/index.ts tests/combat/geometry.test.ts
git commit -m "feat(sim): geometry helpers and distance fields"
```

---

### Task 2: Данные врагов и волн, очередь ночи, разведка

**Files:**
- Create: `src/sim/time.ts`, `src/sim/waves.ts`, `src/content/units.ts`, `src/content/combat.ts`
- Modify: `src/sim/defs.ts`, `src/sim/state.ts`, `src/sim/night.ts`, `src/sim/save.ts`, `src/sim/index.ts`, `src/content/index.ts`, `src/content/lands/greenford.ts`, `src/content/strings.ru.ts`
- Modify (тесты плана 1, только описание земли): `tests/sim/grid.test.ts`, `tests/sim/world.test.ts`
- Test: `tests/combat/helpers.ts`, `tests/combat/waves.test.ts`

**Interfaces:**
- Consumes (план 2): `transformSchedule(state, world, schedule): NightSchedule`, типы `NightSchedule`, `SubwaveDef { atSec: number; gateId: string; units: { enemy: string; count: number }[] }`.
- Produces (в `defs.ts`): `Side = 'ally' | 'enemy'`, `Armor = 'light' | 'heavy' | 'structure'`, `DamageType = 'normal' | 'piercing' | 'siege'`, `Behaviour = 'raider' | 'hound' | 'ram'`, `UnitAttackDef`, `UnitDef`, `CombatDef`; у `LandDef` новое обязательное поле `nights: readonly NightSchedule[]` (элемент 0 — первая ночь); у `Content` — `units: Readonly<Record<string, UnitDef>>` и `combat: CombatDef`.
- Produces (из `time.ts`): `TICKS_PER_SECOND = 30`, `ticks(seconds: number): number`.
- Produces (из `waves.ts`):
  - `nightSchedule(state: GameState, world: World): NightSchedule` — расписание ночи текущего дня после всех модификаторов; для дня дальше последней ночи — пустое
  - `scout(state, world): { gateId: string; enemy: string; count: number }[]` — что покажет разведка
  - `spawnsOf(world: World, schedule: NightSchedule): Spawn[]` — очередь появления; бросает исключение на неверном расписании
- Produces (в `state.ts`): `interface Spawn { atTick: number; gateId: string; enemy: string }`; поля `GameState.tick: number` и `GameState.spawns: Spawn[]` — оба не сохраняются.
- Меняется `night.ts`: `startNight` заполняет очередь и обнуляет счётчик шагов, а при неверном расписании бросает исключение и возвращает генератор случайных чисел в прежнее состояние; `endNight` очищает очередь и счётчик.
- Produces (в `tests/combat/helpers.ts`): `WORLD`, `battle(day?, castleLevel?, world?, seed?)`, `order(state, cmd, world?)`, `build(state, ...'точка:вариант')`, `nightWith(state, groups, world?)`, `hp(state, spotId)`, `withMods(mods)`.

Расписание первой земли — таблица спеки 6.4, разбитая на подволны: каждая группа выходит в свою секунду, враги одной группы — друг за другом через 0,4 секунды (`spawnGapSec`). Суммы по воротам и врагам сверяются с таблицей тестом. Последняя группа выходит не позже 30-й секунды.

Все числа поведения врагов собраны в `CombatDef`; половина из них понадобится только в задачах 3–5, но тип и данные заводятся один раз здесь.

Порядок в `startNight` важен: генератор случайных чисел переводится на зерно ночи до расчёта расписания (мутации вроде «Тумана» тянут из него), но фаза меняется только после того, как расписание принято.

- [ ] **Step 1: Написать помощников тестов и падающий тест**

`tests/combat/helpers.ts` (в задаче 4 сюда добавится `run`):

```ts
import { expect } from 'vitest';
import { CONTENT } from '../../src/content';
import {
  CASTLE_SPOT, applyCommand, createGame, createWorld,
  type Command, type Content, type GameState, type World,
} from '../../src/sim';

export const WORLD = createWorld(CONTENT, 'greenford');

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

/** Starts the night with only the given groups coming, whatever the land's schedule says. */
export function nightWith(state: GameState, groups: [gateId: string, enemy: string, count: number][], world: World = WORLD): void {
  order(state, { type: 'startNight' }, world);
  state.spawns = groups.flatMap(([gateId, enemy, count]) =>
    Array.from({ length: count }, (_, i) => ({ atTick: 1 + i * 12, gateId, enemy })));
  state.spawns.sort((a, b) => a.atTick - b.atTick);
  state.events = [];
}

export const hp = (state: GameState, spotId: string): number => state.buildings[spotId].hp;

/** The real game with other modifiers. */
export const withMods = (mods: Content['mods']): Content => ({ ...CONTENT, mods });
```

`tests/combat/waves.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { applyCommand, createGame, createWorld, nightSchedule, scout, spawnsOf, type ModDef, type NightSchedule } from '../../src/sim';
import { TEST_CONTENT } from '../mods/fixtures';
import { WORLD, battle, order, withMods } from './helpers';

const land = CONTENT.lands.greenford;

/** The table of the design, section 6.4: night → gate → enemy → count. */
const TABLE: Record<string, Record<string, number>>[] = [
  { west: { marauder: 6 } },
  { west: { hound: 3 }, east: { marauder: 8 } },
  { west: { marauder: 6 }, east: { hound: 4 } },
  { west: { hound: 5 }, east: { marauder: 8, armored: 2 } },
  { west: { marauder: 8, hound: 6 }, north: { marauder: 4 } },
  { east: { armored: 6, marauder: 6 }, north: { hound: 6 } },
  { west: { ram: 1, marauder: 10 }, east: { hound: 6 } },
  { west: { marauder: 10 }, east: { hound: 8 }, north: { ram: 2, armored: 6 } },
  { west: { marauder: 12, armored: 4 }, east: { marauder: 12, ram: 1 }, north: { hound: 10, armored: 4 } },
  { west: { marauder: 14 }, east: { chief: 1, armored: 8, ram: 2 }, north: { hound: 10 } },
];

function totals(schedule: NightSchedule): Record<string, Record<string, number>> {
  const out: Record<string, Record<string, number>> = {};
  for (const w of schedule) {
    for (const u of w.units) {
      out[w.gateId] ??= {};
      out[w.gateId][u.enemy] = (out[w.gateId][u.enemy] ?? 0) + u.count;
    }
  }
  return out;
}

describe('the waves of the first land', () => {
  it('cover all ten nights and add up to the table of the design', () => {
    expect(land.nights).toHaveLength(CONTENT.economy.nights);
    land.nights.forEach((night, i) => expect(totals(night), `night ${i + 1}`).toEqual(TABLE[i]));
  });

  it('use a gate only from its first night on, and only enemies that exist', () => {
    land.nights.forEach((night, i) => {
      for (const w of night) {
        const gate = land.gates.find((g) => g.id === w.gateId)!;
        expect(gate.firstNight, `night ${i + 1}, ${w.gateId}`).toBeLessThanOrEqual(i + 1);
        for (const u of w.units) expect(CONTENT.units[u.enemy]?.side).toBe('enemy');
      }
    });
  });

  it('send the last group within half a minute, and at most 43 enemies in a night', () => {
    const sizes = land.nights.map((night) => night.reduce((sum, w) => sum + w.units.reduce((a, u) => a + u.count, 0), 0));
    expect(Math.max(...sizes)).toBe(43);
    for (const night of land.nights) expect(Math.max(...night.map((w) => w.atSec))).toBeLessThanOrEqual(30);
  });
});

describe('the queue of a night', () => {
  it('lists every enemy once, soonest first, the enemies of a group 0.4 s apart', () => {
    const spawns = spawnsOf(WORLD, [
      { atSec: 2, gateId: 'east', units: [{ enemy: 'hound', count: 2 }] },
      { atSec: 0, gateId: 'west', units: [{ enemy: 'marauder', count: 2 }, { enemy: 'armored', count: 1 }] },
    ]);
    expect(spawns).toEqual([
      { atTick: 0, gateId: 'west', enemy: 'marauder' },
      { atTick: 12, gateId: 'west', enemy: 'marauder' },
      { atTick: 24, gateId: 'west', enemy: 'armored' },
      { atTick: 60, gateId: 'east', enemy: 'hound' },
      { atTick: 72, gateId: 'east', enemy: 'hound' },
    ]);
  });

  it('is filled when the night starts and belongs to the night of that day', () => {
    const s = battle(4);
    expect(s.spawns).toEqual([]);
    order(s, { type: 'startNight' });
    expect(s.spawns).toHaveLength(15);
    expect(s.tick).toBe(0);
  });

  it('refuses a schedule that names what the game does not have, before the night begins', () => {
    const group = (over: object) => [{ atSec: 0, gateId: 'west', units: [{ enemy: 'marauder', count: 2 }], ...over }];
    expect(() => spawnsOf(WORLD, group({ gateId: 'south' }))).toThrow('night schedule: unknown gate south');
    expect(() => spawnsOf(WORLD, group({ atSec: NaN }))).toThrow('night schedule: bad time NaN');
    expect(() => spawnsOf(WORLD, group({ units: [{ enemy: 'dragon', count: 1 }] }))).toThrow('night schedule: unknown enemy dragon');
    expect(() => spawnsOf(WORLD, group({ units: [{ enemy: 'hound', count: 2.5 }] }))).toThrow('night schedule: bad count 2.5 of hound');
    expect(() => spawnsOf(WORLD, group({ units: [{ enemy: 'hound', count: -1 }] }))).toThrow('night schedule: bad count -1 of hound');
    expect(spawnsOf(WORLD, group({ units: [{ enemy: 'hound', count: 0 }] }))).toEqual([]);
  });

  it('refuses a night that would never end: a group due after five minutes, or more enemies than the game is built for', () => {
    const group = (over: object) => [{ atSec: 0, gateId: 'west', units: [{ enemy: 'marauder', count: 2 }], ...over }];
    expect(() => spawnsOf(WORLD, group({ atSec: 301 }))).toThrow('night schedule: bad time 301');
    expect(() => spawnsOf(WORLD, group({ atSec: Infinity }))).toThrow('night schedule: bad time Infinity');
    expect(spawnsOf(WORLD, group({ units: [{ enemy: 'marauder', count: 150 }] }))).toHaveLength(150);
    expect(() => spawnsOf(WORLD, group({ units: [{ enemy: 'marauder', count: 151 }] }))).toThrow('night schedule: 151 enemies, at most 150');
  });

  it('leaves the battle as it was when a modifier spoils the schedule', () => {
    const mods: Record<string, ModDef> = {
      astray: { id: 'astray', transformSchedule: (_ctx, schedule) => schedule.map((w) => ({ ...w, gateId: 'south' })) },
    };
    const world = createWorld(withMods(mods), 'greenford');
    const s = createGame(world, { seed: 1, loadout: { perks: [], mutations: ['astray'] } });
    const before = structuredClone(s);
    expect(() => applyCommand(s, world, { type: 'startNight' })).toThrow('night schedule: unknown gate south');
    expect(s).toEqual(before);
  });

  it('is empty for a day past the last night instead of failing', () => {
    const s = battle(1);
    s.day = 99;
    expect(nightSchedule(s, WORLD)).toEqual([]);
  });
});

describe('scouting', () => {
  it('reports the coming night by gate and enemy', () => {
    expect(scout(battle(4), WORLD)).toEqual([
      { gateId: 'east', enemy: 'marauder', count: 8 },
      { gateId: 'west', enemy: 'hound', count: 5 },
      { gateId: 'east', enemy: 'armored', count: 2 },
    ]);
  });

  it('shows what the modifiers make of the night, and so does the queue', () => {
    const world = createWorld(TEST_CONTENT, 'greenford');
    const s = createGame(world, { seed: 1, loadout: { perks: [], mutations: ['horde'] } });
    expect(scout(s, world)).toEqual([{ gateId: 'west', enemy: 'marauder', count: 10 }]);   // 3 × 1.4 = 4.2 → 5, twice
    order(s, { type: 'startNight' }, world);
    expect(s.spawns).toHaveLength(10);
  });
});
```

- [ ] **Step 2: Запустить и убедиться, что падает**

Run: `npx vitest run tests/combat/waves.test.ts`
Expected: FAIL, `nightSchedule` не экспортируется; у земли нет поля `nights`.

- [ ] **Step 3: Описать врагов и бой в типах и данных**

`src/sim/defs.ts` целиком (добавлены типы юнитов и боя, поле `nights` у земли, поля `units` и `combat` у `Content`):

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

export interface VariantDef {
  id: string;
  income?: IncomeDef;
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
  behaviour: Behaviour;
}

export interface CombatDef {
  /** Share of the damage that gets through, by damage type and by what is hit. */
  damageTable: Readonly<Record<DamageType, Readonly<Record<Armor, number>>>>;
  /** Enemies walk within this many cells to either side of the middle of their lane. */
  laneScatter: number;
  /** Seconds between two enemies of one group coming through a gate. */
  spawnGapSec: number;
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
}

/** The castle is not a build spot; its building is stored under this id. */
export const CASTLE_SPOT = 'castle';
```

`src/content/units.ts`:

```ts
import type { UnitDef } from '../sim/defs';

/** Starting values; tuned later by the balance runner. Speeds and ranges are in cells. */
export const UNITS: Record<string, UnitDef> = {
  marauder: {
    id: 'marauder', side: 'enemy', behaviour: 'raider',
    hp: 30, armor: 'light', speed: 1.6, radius: 0.3,
    attack: { damage: 5, damageType: 'normal', intervalSec: 1.0, range: 1.0 },
  },
  hound: {
    id: 'hound', side: 'enemy', behaviour: 'hound',
    hp: 18, armor: 'light', speed: 2.9, radius: 0.25,
    attack: { damage: 4, damageType: 'normal', intervalSec: 0.6, range: 0.8 },
  },
  armored: {
    id: 'armored', side: 'enemy', behaviour: 'raider',
    hp: 110, armor: 'heavy', speed: 1.1, radius: 0.35,
    attack: { damage: 12, damageType: 'normal', intervalSec: 1.4, range: 1.0 },
  },
  ram: {
    id: 'ram', side: 'enemy', behaviour: 'ram',
    hp: 220, armor: 'heavy', speed: 0.9, radius: 0.45,
    attack: { damage: 60, damageType: 'siege', intervalSec: 2.5, range: 1.2 },
  },
  chief: {
    id: 'chief', side: 'enemy', behaviour: 'raider',
    hp: 1500, armor: 'heavy', speed: 1.0, radius: 0.45,
    attack: { damage: 40, damageType: 'normal', intervalSec: 1.8, range: 1.6 },
  },
};
```

`src/content/combat.ts`:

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
  buildingReach: 2,
  levelWith: 1,
  houndSense: 5,
  engageAhead: 3,
  wallPathCost: 10,
  stuckSec: 5,
  crowdDepth: 4,
  maxNightEnemies: 150,
  maxNightSec: 300,
};
```

`src/content/index.ts` целиком:

```ts
import type { Content } from '../sim/defs';
import { BUILDINGS } from './buildings';
import { COMBAT } from './combat';
import { ECONOMY } from './economy';
import { GREENFORD } from './lands/greenford';
import { UNITS } from './units';

export const CONTENT: Content = {
  economy: ECONOMY,
  buildings: BUILDINGS,
  lands: { [GREENFORD.id]: GREENFORD },
  // Perks and mutations arrive with stage 3.
  mods: {},
  units: UNITS,
  combat: COMBAT,
};

export { STR } from './strings.ru';
```

`src/content/lands/greenford.ts` целиком (добавлены помощник `g` и расписание `nights`):

```ts
import type { LandDef } from '../../sim/defs';
import type { SubwaveDef } from '../../sim/mods/types';

/** One group of enemies: where from, who, how many, and how many seconds into the night. */
const g = (gateId: string, enemy: string, count: number, atSec: number): SubwaveDef => ({ atSec, gateId, units: [{ enemy, count }] });
const W = 'west', E = 'east', N = 'north';

/**
 * «Зелёный брод». 26×15 cells. Two rock ridges (columns 7 and 18) and one hedge (row 3) cut the map
 * into an inner yard around the castle and three outer fields. Each field joins the yard through one
 * pass three cells wide, and each pass is one wall spot.
 */
export const GREENFORD: LandDef = {
  id: 'greenford',
  width: 26,
  height: 15,
  cells: [
    '.......#....=.....#.......', // 0
    '.......#....=.....#.......', // 1
    '.......#....=.....#.......', // 2
    '.......####.=.#####.......', // 3
    '.......#....=.....#.......', // 4
    '.......#....=.....#.......', // 5
    '............=.............', // 6
    '============..============', // 7
    '..........................', // 8
    '.......#..........#.......', // 9
    '.......#..........#.......', // 10
    '.......#..........#.......', // 11
    '.......#..........#.......', // 12
    '.......#..........#.......', // 13
    '~~~~~~~~~~~~~~~~~~~~~~~~~~', // 14
  ],
  castle: { x: 12, y: 7, w: 2, h: 2 },
  spots: [
    // Inner yard, behind the walls. The mills are out of reach of the lanes; the towers are not.
    { id: 'M1', kind: 'mill', x: 9, y: 4 },
    { id: 'M2', kind: 'mill', x: 15, y: 10 },
    { id: 'T1', kind: 'tower', x: 15, y: 5 },
    { id: 'T2', kind: 'tower', x: 10, y: 9 },
    // The passes.
    { id: 'W1', kind: 'wall', x: 7, y: 6, h: 3 },
    { id: 'W2', kind: 'wall', x: 18, y: 6, h: 3 },
    { id: 'W3', kind: 'wall', x: 11, y: 3, w: 3 },
    // West field: everything here is within reach of the west lane.
    { id: 'R1', kind: 'mine', x: 2, y: 6 },
    { id: 'T3', kind: 'tower', x: 3, y: 9 },
    { id: 'BA2', kind: 'archers', x: 5, y: 5 },
    { id: 'BI1', kind: 'infantry', x: 5, y: 9 },
    // East field: everything here is within reach of the east lane.
    { id: 'R2', kind: 'mine', x: 23, y: 6 },
    { id: 'T4', kind: 'tower', x: 22, y: 9 },
    { id: 'BI2', kind: 'infantry', x: 20, y: 5 },
    { id: 'BA1', kind: 'archers', x: 20, y: 9 },
  ],
  gates: [
    { id: 'west', x: 0, y: 7, firstNight: 1 },
    { id: 'east', x: 25, y: 7, firstNight: 1 },
    { id: 'north', x: 12, y: 0, firstNight: 5 },
  ],
  lanes: [
    { gateId: 'west', wallSpotId: 'W1', points: [{ x: 0.5, y: 7.5 }, { x: 11.5, y: 7.5 }] },
    { gateId: 'east', wallSpotId: 'W2', points: [{ x: 25.5, y: 7.5 }, { x: 14.5, y: 7.5 }] },
    { gateId: 'north', wallSpotId: 'W3', points: [{ x: 12.5, y: 0.5 }, { x: 12.5, y: 6.5 }] },
  ],
  // From the second night the hounds come from the side opposite the main force.
  nights: [
    /*  1 */ [g(W, 'marauder', 3, 0), g(W, 'marauder', 3, 12)],
    /*  2 */ [g(E, 'marauder', 4, 0), g(W, 'hound', 3, 8), g(E, 'marauder', 4, 14)],
    /*  3 */ [g(W, 'marauder', 3, 0), g(E, 'hound', 4, 6), g(W, 'marauder', 3, 12)],
    /*  4 */ [g(E, 'marauder', 4, 0), g(W, 'hound', 2, 6), g(E, 'marauder', 4, 12), g(W, 'hound', 3, 18), g(E, 'armored', 2, 20)],
    /*  5 */ [g(W, 'marauder', 4, 0), g(W, 'hound', 3, 8), g(W, 'marauder', 4, 12), g(N, 'marauder', 4, 16), g(W, 'hound', 3, 20)],
    /*  6 */ [g(E, 'armored', 3, 0), g(E, 'marauder', 3, 6), g(N, 'hound', 3, 10), g(E, 'armored', 3, 16), g(E, 'marauder', 3, 22), g(N, 'hound', 3, 24)],
    /*  7 */ [g(W, 'ram', 1, 0), g(W, 'marauder', 5, 4), g(E, 'hound', 3, 8), g(W, 'marauder', 5, 18), g(E, 'hound', 3, 22)],
    /*  8 */ [
      g(W, 'marauder', 5, 0), g(E, 'hound', 4, 6), g(N, 'ram', 1, 10), g(N, 'armored', 3, 12),
      g(W, 'marauder', 5, 14), g(E, 'hound', 4, 20), g(N, 'ram', 1, 24), g(N, 'armored', 3, 26),
    ],
    /*  9 */ [
      g(W, 'marauder', 4, 0), g(E, 'marauder', 4, 2), g(W, 'armored', 2, 8), g(N, 'hound', 5, 10),
      g(W, 'marauder', 4, 12), g(E, 'marauder', 4, 14), g(N, 'armored', 2, 16), g(E, 'ram', 1, 18),
      g(W, 'armored', 2, 20), g(N, 'hound', 5, 22), g(W, 'marauder', 4, 24), g(E, 'marauder', 4, 26), g(N, 'armored', 2, 28),
    ],
    /* 10 */ [
      g(W, 'marauder', 5, 0), g(E, 'armored', 4, 4), g(N, 'hound', 5, 8), g(E, 'ram', 1, 10),
      g(W, 'marauder', 5, 12), g(E, 'armored', 4, 16), g(E, 'chief', 1, 20), g(N, 'hound', 5, 22),
      g(W, 'marauder', 4, 24), g(E, 'ram', 1, 26),
    ],
  ],
};
```

`src/content/strings.ru.ts` целиком (добавлены названия врагов):

```ts
/** Every text the player sees. Keys: building.<kind>, variant.<id>.name, variant.<id>.desc, land.<id>, unit.<id>. */
export const STR: Record<string, string> = {
  'land.greenford': 'Зелёный брод',

  'unit.marauder': 'Мародёр',
  'unit.hound': 'Гончая',
  'unit.armored': 'Латник',
  'unit.ram': 'Таран',
  'unit.chief': 'Вожак',

  'building.castle': 'Замок',
  'building.mill': 'Мельница',
  'building.mine': 'Рудник',
  'building.archers': 'Казарма лучников',
  'building.infantry': 'Казарма пехоты',
  'building.tower': 'Башня',
  'building.wall': 'Стена',

  'variant.citadel.name': 'Цитадель',
  'variant.citadel.desc': 'Больше здоровья. Замок сам стреляет по врагам.',
  'variant.court.name': 'Королевский двор',
  'variant.court.desc': 'Больше дохода. Король возрождается вдвое быстрее.',

  'variant.windmill.name': 'Ветряная мельница',
  'variant.windmill.desc': 'Ровный доход с первого утра.',
  'variant.granary.name': 'Амбар',
  'variant.granary.desc': 'Доход растёт каждое утро. Если амбар разрушат, счёт начнётся заново.',

  'variant.goldmine.name': 'Золотой прииск',
  'variant.goldmine.desc': 'Самый большой доход. Разрушенный рудник чинится только за золото.',
  'variant.quarry.name': 'Каменоломня',
  'variant.quarry.desc': 'Доход меньше, зато стены, башни и замок дешевле.',

  'variant.bowmen.name': 'Лучники',
  'variant.bowmen.desc': 'Четыре стрелка. Хороши против толпы лёгких врагов.',
  'variant.crossbowmen.name': 'Арбалетчики',
  'variant.crossbowmen.desc': 'Три стрелка. Стреляют редко, но пробивают броню.',

  'variant.spearmen.name': 'Копейщики',
  'variant.spearmen.desc': 'Четыре бойца. Держат линию и ловят быстрых врагов.',
  'variant.shieldbearers.name': 'Щитоносцы',
  'variant.shieldbearers.desc': 'Три бойца в броне. Принимают удар на себя.',

  'variant.arrowtower.name': 'Стрелковая башня',
  'variant.arrowtower.desc': 'Часто стреляет по одной цели.',
  'variant.catapult.name': 'Камнемёт',
  'variant.catapult.desc': 'Редко бьёт по площади. Вблизи бесполезен.',

  'variant.wall.name': 'Стена',
  'variant.wall.desc': 'Перекрывает дорогу. Враги не пройдут, пока не сломают.',
};
```

- [ ] **Step 4: Поправить два теста плана 1, которые сами описывают землю**

У `LandDef` появилось обязательное поле, и два теста с собственной землёй перестали проходить проверку типов. Правки не меняют того, что тесты проверяют.

В `tests/sim/grid.test.ts` в помощнике `land` дописать `nights: []`:

```ts
  id: 'test', width, height, cells, castle: { x: 0, y: 0, w: 1, h: 1 }, spots: [], gates: [], lanes: [], nights: [],
```

В `tests/sim/world.test.ts` в описании земли после строки `lanes: […]` добавить `nights: [],`, а содержимое теста собрать с числом досягаемости (оно понадобится `createWorld` в задаче 3):

```ts
  lanes: [{ gateId: 'west', wallSpotId: 'gate', points: [{ x: 0.5, y: 3.5 }, { x: 5.5, y: 3.5 }] }],
  nights: [],
};
const content = { lands: { test: land }, combat: { buildingReach: 2 } } as unknown as Content;
```

- [ ] **Step 5: Реализовать время, расписание и очередь**

`src/sim/time.ts`:

```ts
/** The simulation advances in fixed steps, by day and by night. */
export const TICKS_PER_SECOND = 30;

export const ticks = (seconds: number): number => Math.round(seconds * TICKS_PER_SECOND);
```

`src/sim/waves.ts`:

```ts
import { transformSchedule } from './mods/hooks';
import type { NightSchedule } from './mods/types';
import type { GameState, Spawn } from './state';
import { TICKS_PER_SECOND } from './time';
import type { World } from './world';

/** What comes on the night that follows the current day, after every modifier has changed it. */
export function nightSchedule(state: GameState, world: World): NightSchedule {
  return transformSchedule(state, world, world.land.nights[state.day - 1] ?? []);
}

/** What the scouts report for the coming night: how many of each enemy through each gate. */
export function scout(state: GameState, world: World): { gateId: string; enemy: string; count: number }[] {
  const out: { gateId: string; enemy: string; count: number }[] = [];
  for (const w of nightSchedule(state, world)) {
    for (const u of w.units) {
      const row = out.find((r) => r.gateId === w.gateId && r.enemy === u.enemy);
      if (row) row.count += u.count;
      else out.push({ gateId: w.gateId, enemy: u.enemy, count: u.count });
    }
  }
  return out;
}

/**
 * Every enemy of the night, one entry each, soonest first; enemies of one group follow each other at
 * a short gap. A schedule that names a gate or an enemy the game does not have, a time or a count
 * that is not a sensible number, or more enemies than the game is built for, is a fault of the land's data or of a modifier: it is refused here,
 * before the night begins, instead of breaking the night halfway.
 */
export function spawnsOf(world: World, schedule: NightSchedule): Spawn[] {
  const { spawnGapSec: gap, maxNightEnemies, maxNightSec } = world.content.combat;
  const out: Spawn[] = [];
  for (const w of schedule) {
    if (!world.land.lanes.some((l) => l.gateId === w.gateId)) throw new Error(`night schedule: unknown gate ${w.gateId}`);
    if (!(w.atSec >= 0 && w.atSec <= maxNightSec)) throw new Error(`night schedule: bad time ${w.atSec}`);
    for (const u of w.units) {
      if (world.content.units[u.enemy]?.side !== 'enemy') throw new Error(`night schedule: unknown enemy ${u.enemy}`);
      if (!Number.isInteger(u.count) || u.count < 0) throw new Error(`night schedule: bad count ${u.count} of ${u.enemy}`);
    }
    // The enemies of a group come one after another, kind by kind.
    let n = 0;
    for (const u of w.units) {
      for (let i = 0; i < u.count; i += 1, n += 1) {
        out.push({ atTick: Math.round((w.atSec + n * gap) * TICKS_PER_SECOND), gateId: w.gateId, enemy: u.enemy });
      }
    }
  }
  if (out.length > maxNightEnemies) throw new Error(`night schedule: ${out.length} enemies, at most ${maxNightEnemies}`);
  // A stable sort keeps the schedule's own order among enemies due on the same step.
  return out.sort((a, b) => a.atTick - b.atTick);
}
```

`src/sim/state.ts` целиком (добавлены `Spawn`, поля `tick` и `spawns`; юниты появятся в задаче 3):

```ts
import { CASTLE_SPOT, type BuildingKind, type Level } from './defs';
import { nightSeed } from './rng';
import { inContentOrder, initialModState, loadoutProblem } from './mods/own';
import type { Json, Timer } from './mods/types';
import { dayLimit, refillHp, startGold } from './rules';
import type { World } from './world';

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
  /** Enemies still to come tonight, soonest first. Not saved. */
  spawns: Spawn[];
  /** Things that happened since the last drain. Not saved. */
  events: GameEvent[];
}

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
    spawns: [],
    events: [],
  };
  // Everything a modifier may change is filled in once the loadout is in place.
  state.gold = startGold(state, world);
  refillHp(state, world, [castle]);
  state.dayTicksLeft = dayLimit(state, world);
  return state;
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

`src/sim/night.ts` целиком (`startNight` заполняет очередь до того, как сменить фазу, и откатывает генератор при ошибке; `endNight` очищает её):

```ts
import { CASTLE_SPOT } from './defs';
import { buildingsInOrder, variantOf } from './buildings';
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
  emit(state, { type: 'nightStarted', day: state.day });
}

/**
 * Closes the current night: defeat if the castle fell, otherwise the night's score, then either
 * victory (after the last night) or the morning.
 */
export function endNight(state: GameState, world: World): void {
  if (state.phase !== 'night') throw new Error(`endNight called during ${state.phase}`);
  state.timers = [];
  state.spawns = [];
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

`src/sim/save.ts` целиком (загруженный бой получает пустую очередь и нулевой счётчик шагов; в сохранение они не пишутся):

```ts
import { CASTLE_SPOT, type BuildingKind, type Content, type Level } from './defs';
import { buildingsInOrder } from './buildings';
import { inContentOrder, isValidModState, loadoutProblem } from './mods/own';
import type { Json } from './mods/types';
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
    spawns: [],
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
  return state;
}
```

`src/sim/index.ts` целиком (добавились `./time` и `./waves`):

```ts
export * from './buildings';
export * from './commands';
export * from './damage';
export * from './defs';
export * from './fields';
export * from './geometry';
export * from './grid';
export * from './lanes';
export * from './mods';
export * from './night';
export * from './rng';
export * from './rules';
export * from './save';
export * from './state';
export * from './time';
export * from './waves';
export * from './world';
```

- [ ] **Step 6: Запустить весь набор и проверку типов**

Run: `npm test && npm run typecheck`
Expected: PASS, 19 файлов, 207 тестов (11 новых).

- [ ] **Step 7: Commit**

```bash
git add src tests
git commit -m "feat(sim): enemy and combat data, night schedules of the first land, spawn queue and scouting"
```

---

### Task 3: Юниты на поле

**Files:**
- Create: `src/sim/units.ts`
- Modify: `src/sim/mods/types.ts`, `src/sim/mods/active.ts`, `src/sim/mods/stats.ts`, `src/sim/rules.ts`, `src/sim/world.ts`, `src/sim/lanes.ts`, `src/sim/state.ts`, `src/sim/night.ts`, `src/sim/save.ts`, `src/sim/index.ts`
- Test: `tests/combat/units.test.ts`

**Interfaces:**
- Consumes: `trackOf`, `pointAt`, `leftAt`, `project`, `distanceToPolyline` из задачи 1; `UnitDef`, `CombatDef` из задачи 2; `stat`, `applies`, `byLevel` из плана 2; `nextRandom` из плана 1.
- Produces (в `mods/types.ts`): ключи `'unit.maxHp' | 'unit.speed' | 'unit.damage'` в `StatKey`; у `Only` — `side?: Side` и `units?: readonly string[]`; `type Subject = BuildingState | UnitSubject | null`, `interface UnitSubject { unit: string; side: Side }`. `stat`, `statIn`, `applies`, `byLevel` принимают `Subject` вместо `BuildingState | null`.
- Produces (из `rules.ts`): `unitStats(state, world, def: UnitDef): { maxHp: number; speed: number; damage: number }`.
- Produces (в `world.ts`): `World.lanes: ReadonlyMap<string, LaneInfo>` (по id ворот), `interface LaneInfo { def: LaneDef; track: Track; wall: Rect; wallAt: number; near: readonly { spotId: string; at: number }[] }`; `spotsWithin(land: LandDef, lane: LaneDef, radius: number): SpotDef[]`. `spotsNearLane` из плана 1 теперь зовёт `spotsWithin`, так что «у линии» считается в одном месте.
- Produces (в `state.ts`): `type EnemyMode = 'lane' | 'chase' | 'return'`; `interface EnemyMind { lane; progress; offset; mode; targetSpot; givenUp; stuckBest; stuckTicks; stuckRetried }`; `interface UnitEffect { kind: string; ticksLeft: number }`; `interface UnitState { id; kind; side; x; y; hp; maxHp; speed; damage; cooldown; attacking; effects: UnitEffect[]; enemy: EnemyMind | null }`; константа `NOT_MEASURED`; `GameState.units: UnitState[]`, `GameState.nextUnitId: number`; события `unitSpawned`, `unitAttacked`, `unitHit`, `unitDied`, `unitUnstuck`.
- Produces (из `units.ts`):
  - `spawnEnemy(state, world, kind: string, gateId: string): UnitState`
  - `unitById(state, id: number): UnitState | undefined`
  - `damageUnit(state, world, unitId: number, amount: number, damageType: DamageType, source: DamageSource): void`
  - `removeDead(state): void`

Фильтры поправок теперь бывают двух сортов: для зданий (`owner`, `kinds`) и для юнитов (`side`, `units`). Фильтр одного сорта никогда не подходит к предмету другого: поправка «здоровье ×1,4 врагам» не трогает здания, даже если по ошибке записана на число здания. Значение «по уровню» берётся из уровня здания-хозяина или здания-предмета; у юнита уровня нет, и такая поправка без хозяина — ошибка модификатора (исключение).

**Форма юнита.** Общая часть — то, что есть у любого юнита: номер, вид, сторона, место, здоровье, числа, перезарядка, список эффектов. Всё, что знает только враг (линия, место на ней, цель-здание, счётчики зависания), лежит в `enemy`; у своих юнитов плана 4 там будет `null`. Список эффектов пока всегда пуст: спека (9.3) требует, чтобы место под него было в состоянии сразу. Юнит — простые данные и переживает `JSON.stringify` без потерь, поэтому «расстояние ещё не измерено» — число `NOT_MEASURED`, а не `Infinity`.

Юнит получает номер, который растёт в пределах ночи. Павший юнит остаётся в списке с нулевым здоровьем до конца шага: так события и удары этого шага ещё могут на него сослаться. Каждый удар, который что-то снял, даёт событие `unitHit` с тем, сколько прошло через броню, и с источником; `unitDied` уходит один раз, с местом и источником.

`LaneInfo.near` — те же точки, что `spotsNearLane` из плана 1 (центр не дальше 2 клеток от линии, стена линии не в счёт), но с положением вдоль линии: оно нужно, чтобы понять, что враг поравнялся со зданием.

- [ ] **Step 1: Написать падающий тест**

`tests/combat/units.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { createGame, createWorld, damageUnit, drainEvents, removeDead, spawnEnemy, spotsNearLane, unitById, type ModDef } from '../../src/sim';
import { WORLD, battle, nightWith, order, withMods } from './helpers';

const HIT = { via: 'effect' as const };

describe('an enemy coming through a gate', () => {
  it('appears in the gate cell, to one side of the middle of its lane, with the numbers of its kind', () => {
    const s = battle();
    order(s, { type: 'startNight' });
    const u = spawnEnemy(s, WORLD, 'marauder', 'west');
    expect(u).toMatchObject({ id: 1, kind: 'marauder', side: 'enemy', hp: 30, maxHp: 30, speed: 1.6, damage: 5, effects: [] });
    expect(u.enemy).toMatchObject({ lane: 'west', mode: 'lane', progress: 0, targetSpot: null, givenUp: [] });
    expect(u.x).toBe(0.5);
    expect(Math.abs(u.y - 7.5)).toBeLessThanOrEqual(0.9);
    expect(u.y).toBe(7.5 - u.enemy!.offset);                     // going east, left is up the screen
    expect(drainEvents(s).at(-1)).toEqual({ type: 'unitSpawned', unitId: 1, kind: 'marauder', gateId: 'west' });
  });

  it('gets the next id, and a place of its own across the lane', () => {
    const s = battle();
    order(s, { type: 'startNight' });
    const units = [1, 2, 3, 4].map(() => spawnEnemy(s, WORLD, 'hound', 'east'));
    expect(units.map((u) => u.id)).toEqual([1, 2, 3, 4]);
    expect(new Set(units.map((u) => u.enemy!.offset)).size).toBe(4);
  });

  it('is plain data: it survives JSON as it is', () => {
    const s = battle();
    order(s, { type: 'startNight' });
    const u = spawnEnemy(s, WORLD, 'armored', 'north');
    expect(JSON.parse(JSON.stringify(u))).toEqual(u);
  });

  it('refuses an unknown kind or gate', () => {
    const s = battle();
    order(s, { type: 'startNight' });
    expect(() => spawnEnemy(s, WORLD, 'dragon', 'west')).toThrow(/cannot spawn dragon at west/);
    expect(() => spawnEnemy(s, WORLD, 'hound', 'south')).toThrow(/cannot spawn hound at south/);
  });

  it('carries what modifiers make of its kind: tougher and faster enemies', () => {
    const mods: Record<string, ModDef> = {
      hardened: { id: 'hardened', stats: [{ stat: 'unit.maxHp', op: 'mul', value: 1.4, only: { side: 'enemy' } }] },
      swift: { id: 'swift', stats: [{ stat: 'unit.speed', op: 'mul', value: 1.25, only: { units: ['hound'] } }] },
    };
    const world = createWorld(withMods(mods), 'greenford');
    const s = createGame(world, { seed: 1, loadout: { perks: [], mutations: ['hardened', 'swift'] } });
    order(s, { type: 'startNight' }, world);
    expect(spawnEnemy(s, world, 'marauder', 'west')).toMatchObject({ hp: 42, maxHp: 42, speed: 1.6 });
    expect(spawnEnemy(s, world, 'hound', 'west')).toMatchObject({ hp: 25, speed: 2.9 * 1.25 });
  });

  it('is left alone by rules meant for buildings, and buildings by rules meant for units', () => {
    const mods: Record<string, ModDef> = {
      crossed: {
        id: 'crossed',
        stats: [
          { stat: 'unit.maxHp', op: 'mul', value: 3, only: { kinds: ['tower'] } },
          { stat: 'building.maxHp', op: 'mul', value: 3, only: { side: 'enemy' } },
          { stat: 'building.maxHp', op: 'mul', value: 3, only: { units: ['marauder'] } },
        ],
      },
      byLevel: { id: 'byLevel', stats: [{ stat: 'unit.damage', op: 'add', value: [1, 2, 3] }] },
    };
    const world = createWorld(withMods(mods), 'greenford');
    const s = createGame(world, { seed: 1, loadout: { perks: ['crossed'], mutations: [] } });
    expect(s.buildings.castle.hp).toBe(800);
    order(s, { type: 'startNight' }, world);
    expect(spawnEnemy(s, world, 'marauder', 'west').maxHp).toBe(30);
    // A unit has no level: a value by level without an owning building is a fault of the modifier.
    const t = createGame(world, { seed: 1, loadout: { perks: ['byLevel'], mutations: [] } });
    order(t, { type: 'startNight' }, world);
    expect(() => spawnEnemy(t, world, 'marauder', 'west')).toThrow(/byLevel: a value by level needs an owner/);
  });
});

describe('the lanes of the world', () => {
  it('know the spots within reach, the same ones the land test pins, and where along the lane each lies', () => {
    for (const lane of CONTENT.lands.greenford.lanes) {
      const info = WORLD.lanes.get(lane.gateId)!;
      expect(info.near.map((n) => n.spotId)).toEqual(spotsNearLane(WORLD, lane, CONTENT.combat.buildingReach));
    }
    const west = WORLD.lanes.get('west')!;
    expect(west.track.length).toBe(11);
    expect(west.wallAt).toBe(7);
    expect(Object.fromEntries(west.near.map((n) => [n.spotId, n.at]))).toEqual({ T2: 10, R1: 2, T3: 3, BA2: 5, BI1: 5 });
  });
});

describe('damage to a unit', () => {
  function one(kind: string) {
    const s = battle();
    nightWith(s, []);
    return { s, u: spawnEnemy(s, WORLD, kind, 'west') };
  }

  it('passes through armour by the table of the design, and reports what got through', () => {
    const light = one('marauder');
    damageUnit(light.s, WORLD, 1, 10, 'normal', HIT);
    expect(light.u.hp).toBe(20);
    damageUnit(light.s, WORLD, 1, 10, 'siege', HIT);
    expect(light.u.hp).toBe(14);

    const heavy = one('armored');
    damageUnit(heavy.s, WORLD, 1, 10, 'normal', HIT);
    expect(heavy.u.hp).toBe(104);
    damageUnit(heavy.s, WORLD, 1, 10, 'piercing', HIT);
    expect(heavy.u.hp).toBe(91);
    expect(drainEvents(heavy.s).filter((e) => e.type === 'unitHit')).toEqual([
      { type: 'unitHit', unitId: 1, amount: 6, source: HIT },
      { type: 'unitHit', unitId: 1, amount: 13, source: HIT },
    ]);
  });

  it('reports the fall once, with the place and the cause; the fallen stay until they are removed', () => {
    const { s, u } = one('hound');
    drainEvents(s);
    damageUnit(s, WORLD, 1, 9999, 'normal', { spotId: 'T1', via: 'attack' });
    damageUnit(s, WORLD, 1, 5, 'normal', HIT);
    expect(drainEvents(s)).toEqual([
      { type: 'unitHit', unitId: 1, amount: 18, source: { spotId: 'T1', via: 'attack' } },
      { type: 'unitDied', unitId: 1, kind: 'hound', x: u.x, y: u.y, source: { spotId: 'T1', via: 'attack' } },
    ]);
    expect(unitById(s, 1)?.hp).toBe(0);
    spawnEnemy(s, WORLD, 'hound', 'west');
    removeDead(s);
    expect(s.units.map((x) => x.id)).toEqual([2]);
  });

  it('ignores an unknown unit and amounts that are zero, negative or not a number', () => {
    const { s, u } = one('marauder');
    for (const amount of [0, -3, NaN]) damageUnit(s, WORLD, 1, amount, 'normal', HIT);
    damageUnit(s, WORLD, 77, 10, 'normal', HIT);
    expect(u.hp).toBe(30);
  });
});
```

- [ ] **Step 2: Запустить и убедиться, что падает**

Run: `npx vitest run tests/combat/units.test.ts`
Expected: FAIL, `spawnEnemy` не экспортируется.

- [ ] **Step 3: Научить модификаторы числам юнитов**

`src/sim/mods/types.ts` целиком (новые ключи чисел, фильтры `side` и `units`, типы `Subject` и `UnitSubject`; `AttackDef.damageType` теперь ссылается на общий `DamageType`):

```ts
/**
 * Shapes of modifiers: perks, mutations and the effects of building variants. A modifier is a module
 * in src/content; the simulation only knows these types.
 */
import type { BuildingKind, DamageType, PerLevel, Side } from '../defs';
import type { BuildingState, DamageSource, GameState } from '../state';
import type { World } from '../world';

/** Values that survive JSON: what a modifier may keep in the game state. */
export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

/** Numbers a modifier may change. */
export type StatKey =
  | 'unit.maxHp'
  | 'unit.speed'
  | 'unit.damage'
  | 'building.maxHp'
  | 'building.income'
  | 'building.repairCost'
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
export type FlagKey = 'allBuildingsRuin' | `unlock.${string}`;

/** An attack a building makes. Provisional: the plan that brings defenders settles the final shape. */
export interface AttackDef {
  damage: number;
  damageType: DamageType;
  intervalSec: number;
  range: number;
  /** How many enemies one volley hits; 1 when omitted. */
  targets?: number;
}

/** Records a modifier may put in place of the usual one. A later plan adds the king's weapon and ability. */
export interface RecordSlots {
  'building.attack': AttackDef | null;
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

`src/sim/mods/active.ts` целиком (`applies` и `byLevel` принимают `Subject`):

```ts
import { buildingsInOrder, isStanding, variantOf } from '../buildings';
import type { BuildingState, GameState } from '../state';
import type { World } from '../world';
import type { ModCtx, ModDef, Only, Subject } from './types';

export interface ActiveMod {
  def: ModDef;
  owner: BuildingState | null;
}

/**
 * Modifiers in force right now, in a fixed order: perks, then mutations, then the variants of
 * standing buildings in building order. Building a list is cheap but not free: code that asks many
 * questions on one step builds it once and uses the `…In` forms of the queries.
 */
export function activeMods(state: GameState, world: World): ActiveMod[] {
  const out: ActiveMod[] = [];
  for (const id of [...state.loadout.perks, ...state.loadout.mutations]) {
    out.push({ def: world.content.mods[id], owner: null });
  }
  for (const b of buildingsInOrder(state, world)) {
    const def = isStanding(b) ? variantOf(world, b)?.mod : undefined;
    if (def) out.push({ def, owner: b });
  }
  return out;
}

export const ctxOf = (state: GameState, world: World, m: ActiveMod): ModCtx => ({ state, world, owner: m.owner });

const isUnit = (s: Subject): s is { unit: string; side: 'ally' | 'enemy' } => s !== null && 'unit' in s;
const isBuilding = (s: Subject): s is BuildingState => s !== null && 'spotId' in s;

/** Whether a rule of this modifier applies to the subject. A filter never matches a subject of another sort. */
export function applies(only: Only | undefined, m: ActiveMod, subject: Subject): boolean {
  if (!only) return true;
  if (only.owner && !(m.owner !== null && isBuilding(subject) && subject.spotId === m.owner.spotId)) return false;
  if (only.kinds && !(isBuilding(subject) && only.kinds.includes(subject.kind))) return false;
  if (only.side && !(isUnit(subject) && subject.side === only.side)) return false;
  if (only.units && !(isUnit(subject) && only.units.includes(subject.unit))) return false;
  return true;
}

/** Picks the entry for the owner's level, or for the subject's level when the modifier has no owner. */
export function byLevel<T>(value: T | readonly [T, T, T], m: ActiveMod, subject: Subject): T {
  if (!Array.isArray(value)) return value as T;
  const level = m.owner?.level ?? (isBuilding(subject) ? subject.level : undefined);
  if (level === undefined) throw new Error(`${m.def.id}: a value by level needs an owner or a building to take the level from`);
  return (value as readonly [T, T, T])[level - 1];
}
```

`src/sim/mods/stats.ts` целиком (тип предмета — `Subject`):

```ts
import type { GameState } from '../state';
import type { World } from '../world';
import { activeMods, applies, byLevel, type ActiveMod } from './active';
import type { StatKey, Subject } from './types';

/**
 * The value of a number after every modifier in the list had its say: additions, then
 * multiplications, then floors, then ceilings. `subject` is what the number belongs to, or null for
 * numbers of the battle as a whole.
 */
export function statIn(mods: readonly ActiveMod[], key: StatKey, base: number, subject: Subject = null): number {
  let add = 0, mul = 1, floor = -Infinity, ceiling = Infinity;
  for (const m of mods) {
    for (const rule of m.def.stats ?? []) {
      if (rule.stat !== key || !applies(rule.only, m, subject)) continue;
      const v = byLevel<number>(rule.value, m, subject);
      if (rule.op === 'add') add += v;
      else if (rule.op === 'mul') mul *= v;
      else if (rule.op === 'atLeast') floor = Math.max(floor, v);
      else ceiling = Math.min(ceiling, v);
    }
  }
  return Math.min(Math.max((base + add) * mul, floor), ceiling);
}

/** `statIn` over the modifiers in force right now. */
export function stat(state: GameState, world: World, key: StatKey, base: number, subject: Subject = null): number {
  return statIn(activeMods(state, world), key, base, subject);
}
```

`src/sim/rules.ts` целиком (добавилась `unitStats`):

```ts
/**
 * Every question whose answer a perk, a mutation or a building variant may change is asked here and
 * nowhere else. Each answer starts from the game data and then goes through the modifiers.
 */
import type { BuildingKind, Level, UnitDef, VariantDef } from './defs';
import { variantOf } from './buildings';
import { flag } from './mods/flags';
import { stat } from './mods/stats';
import type { BuildingState, GameState } from './state';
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

/** Health, speed and damage of a unit of this kind as it enters the field. */
export function unitStats(state: GameState, world: World, def: UnitDef): { maxHp: number; speed: number; damage: number } {
  const subject = { unit: def.id, side: def.side };
  return {
    maxHp: Math.max(1, Math.round(stat(state, world, 'unit.maxHp', def.hp, subject))),
    speed: Math.max(0, stat(state, world, 'unit.speed', def.speed, subject)),
    damage: Math.max(0, stat(state, world, 'unit.damage', def.attack.damage, subject)),
  };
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

- [ ] **Step 4: Дать миру линии, а состоянию — юнитов**

`src/sim/world.ts` целиком (добавлены `lanes`, `LaneInfo`, `spotsWithin`):

```ts
import { CASTLE_SPOT, type Content, type LaneDef, type LandDef, type Rect, type SpotDef, type Vec } from './defs';
import { distanceToPolyline, project, trackOf, type Track } from './geometry';
import { buildGrid, type Grid } from './grid';

/**
 * Everything about one battle that never changes while it is played: the game data, the land and
 * what is derived from them. Built once per battle; never saved.
 */
export interface World {
  content: Content;
  land: LandDef;
  grid: Grid;
  spots: ReadonlyMap<string, SpotDef>;
  /** By gate id. */
  lanes: ReadonlyMap<string, LaneInfo>;
}

export interface LaneInfo {
  def: LaneDef;
  track: Track;
  wall: Rect;
  /** How far along the lane its wall stands. */
  wallAt: number;
  /**
   * Spots within reach of the lane and how far along the lane each lies, in the land's spot order.
   * The lane's own wall is not among them.
   */
  near: readonly { spotId: string; at: number }[];
}

export function createWorld(content: Content, landId: string): World {
  if (!Object.hasOwn(content.lands, landId)) throw new Error(`unknown land: ${landId}`);
  const land = content.lands[landId];
  const spots = new Map(land.spots.map((s) => [s.id, s]));
  const lanes = new Map<string, LaneInfo>();
  for (const def of land.lanes) {
    const track = trackOf(def.points);
    const wall = rectOf(spots.get(def.wallSpotId)!);
    const near = spotsWithin(land, def, content.combat.buildingReach)
      .map((s) => ({ spotId: s.id, at: project(track, centreOf(rectOf(s))).d }));
    lanes.set(def.gateId, { def, track, wall, wallAt: project(track, centreOf(wall)).d, near });
  }
  return { content, land, grid: buildGrid(land), spots, lanes };
}

const rectOf = (s: SpotDef): Rect => ({ x: s.x, y: s.y, w: s.w ?? 1, h: s.h ?? 1 });

/**
 * Spots whose footprint centre lies within `radius` cells of the lane, the boundary included, in the
 * land's spot order. The lane's own wall is not among them: it stands on the lane.
 */
export function spotsWithin(land: LandDef, lane: LaneDef, radius: number): SpotDef[] {
  return land.spots
    .filter((s) => s.id !== lane.wallSpotId)
    .filter((s) => distanceToPolyline(lane.points, centreOf(rectOf(s))) <= radius + 1e-9);
}

/** Cells taken by the building on a spot, or by the castle. Null for an id the land does not have. */
export function footprintOf(world: World, spotId: string): Rect | null {
  if (spotId === CASTLE_SPOT) return world.land.castle;
  const spot = world.spots.get(spotId);
  return spot ? { x: spot.x, y: spot.y, w: spot.w ?? 1, h: spot.h ?? 1 } : null;
}

/** Centre of a block of cells, in cell units. Cell (x, y) has its centre at (x + 0.5, y + 0.5). */
export const centreOf = (r: Rect): Vec => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

export function cellsOf(r: Rect): Vec[] {
  const out: Vec[] = [];
  for (let y = r.y; y < r.y + r.h; y += 1) {
    for (let x = r.x; x < r.x + r.w; x += 1) out.push({ x, y });
  }
  return out;
}
```

`src/sim/lanes.ts` целиком (`spotsNearLane` теперь зовёт `spotsWithin`):

```ts
import type { LaneDef } from './defs';
import { spotsWithin, type World } from './world';

/**
 * Spots that enemies walking a lane can reach without leaving it: those whose footprint centre lies
 * within `radius` cells of the lane, the boundary included. The lane's own wall is not listed: it
 * stands on the lane. Returned in the land's spot order.
 */
export function spotsNearLane(world: World, lane: LaneDef, radius: number): string[] {
  return spotsWithin(world.land, lane, radius).map((s) => s.id);
}
```

`src/sim/state.ts` целиком (добавлены `EnemyMode`, `EnemyMind`, `UnitEffect`, `UnitState`, `NOT_MEASURED`, пять событий, поля `units` и `nextUnitId`):

```ts
import { CASTLE_SPOT, type BuildingKind, type Level, type Side } from './defs';
import { nightSeed } from './rng';
import { inContentOrder, initialModState, loadoutProblem } from './mods/own';
import type { Json, Timer } from './mods/types';
import { dayLimit, refillHp, startGold } from './rules';
import type { World } from './world';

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
  /** Buildings the enemy got stuck on the way to and will not go for again. */
  givenUp: string[];
  /** The nearest the enemy has been to its goal, and for how many steps it has not got nearer. */
  stuckBest: number;
  stuckTicks: number;
  /** Whether the first remedy, a fresh start from the lane, has been tried. */
  stuckRetried: boolean;
}

/** Something that acts on a unit for a while: a slow-down, a burn, a knock-back. */
export interface UnitEffect {
  kind: string;
  ticksLeft: number;
}

export interface UnitState {
  /** Unique within a night; lower ids were born earlier. */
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
  /** Nothing puts an effect on a unit yet; the place is here so that the shape of a unit does not change later. */
  effects: UnitEffect[];
  /** Null for a unit that is not an enemy. */
  enemy: EnemyMind | null;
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
  /** Things that happened since the last drain. Not saved. */
  events: GameEvent[];
}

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
    events: [],
  };
  // Everything a modifier may change is filled in once the loadout is in place.
  state.gold = startGold(state, world);
  refillHp(state, world, [castle]);
  state.dayTicksLeft = dayLimit(state, world);
  return state;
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

`src/sim/night.ts` целиком (`endNight` убирает юнитов и возвращает счётчик номеров к 1):

```ts
import { CASTLE_SPOT } from './defs';
import { buildingsInOrder, variantOf } from './buildings';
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
  emit(state, { type: 'nightStarted', day: state.day });
}

/**
 * Closes the current night: defeat if the castle fell, otherwise the night's score, then either
 * victory (after the last night) or the morning.
 */
export function endNight(state: GameState, world: World): void {
  if (state.phase !== 'night') throw new Error(`endNight called during ${state.phase}`);
  state.timers = [];
  state.units = [];
  state.spawns = [];
  state.nextUnitId = 1;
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

`src/sim/save.ts` целиком (загруженный бой получает пустой список юнитов):

```ts
import { CASTLE_SPOT, type BuildingKind, type Content, type Level } from './defs';
import { buildingsInOrder } from './buildings';
import { inContentOrder, isValidModState, loadoutProblem } from './mods/own';
import type { Json } from './mods/types';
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
  return state;
}
```

- [ ] **Step 5: Реализовать выход на поле и урон**

`src/sim/units.ts`:

```ts
import { leftAt, pointAt } from './geometry';
import { isBlocked } from './grid';
import { nextRandom } from './rng';
import { unitStats } from './rules';
import { NOT_MEASURED, emit, type DamageSource, type GameState, type UnitState } from './state';
import type { DamageType } from './defs';
import type { World } from './world';

/** Brings an enemy through a gate, a little to one side of the middle of its lane. */
export function spawnEnemy(state: GameState, world: World, kind: string, gateId: string): UnitState {
  const def = world.content.units[kind];
  const lane = world.lanes.get(gateId);
  if (!def || !lane) throw new Error(`cannot spawn ${kind} at ${gateId}`);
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

/**
 * Takes health off a unit, after its armour. A unit at zero stays on the field until the end of the
 * step, when the fallen are removed.
 */
export function damageUnit(
  state: GameState, world: World, unitId: number, amount: number, damageType: DamageType, source: DamageSource,
): void {
  const u = unitById(state, unitId);
  if (!u || u.hp <= 0 || !(amount > 0)) return;
  const through = amount * world.content.combat.damageTable[damageType][world.content.units[u.kind].armor];
  // What is reported is the health lost: no more than the unit had.
  const taken = Math.min(through, u.hp);
  u.hp = taken === u.hp ? 0 : u.hp - taken;
  emit(state, { type: 'unitHit', unitId: u.id, amount: taken, source });
  if (u.hp === 0) emit(state, { type: 'unitDied', unitId: u.id, kind: u.kind, x: u.x, y: u.y, source });
}

/** Removes the fallen. */
export function removeDead(state: GameState): void {
  if (state.units.some((u) => u.hp <= 0)) state.units = state.units.filter((u) => u.hp > 0);
}
```

`src/sim/index.ts` целиком (добавился `./units`):

```ts
export * from './buildings';
export * from './commands';
export * from './damage';
export * from './defs';
export * from './fields';
export * from './geometry';
export * from './grid';
export * from './lanes';
export * from './mods';
export * from './night';
export * from './rng';
export * from './rules';
export * from './save';
export * from './state';
export * from './time';
export * from './units';
export * from './waves';
export * from './world';
```

- [ ] **Step 6: Запустить весь набор и проверку типов**

Run: `npm test && npm run typecheck`
Expected: PASS, 20 файлов, 217 тестов (10 новых). Тесты плана 2 на поправки проходят без правок: для зданий `applies` и `byLevel` ведут себя как раньше. Тест плана 1 на `spotsNearLane` тоже проходит без правок.

- [ ] **Step 7: Commit**

```bash
git add src tests/combat/units.test.ts
git commit -m "feat(sim): units on the field, unit stats through modifiers, lanes in the world"
```

---

### Task 4: Шаг, движение и поведение врагов

**Files:**
- Create: `src/sim/frame.ts`, `src/sim/movement.ts`, `src/sim/enemies.ts`, `src/sim/step.ts`
- Modify: `src/sim/damage.ts`, `src/sim/index.ts`, `tests/combat/helpers.ts`
- Test: `tests/combat/enemies.test.ts`, `tests/combat/step.test.ts`

**Interfaces:**
- Consumes: `distanceField`, `downhill` (задача 1); `Spawn`, `ticks`, `TICKS_PER_SECOND` (задача 2); `spawnEnemy`, `removeDead`, `UnitState`, `EnemyMind`, `World.lanes` (задача 3); `damageBuilding`, `buildingAt`, `isStanding`, `buildingsInOrder`, `footprintOf`, `centreOf`, `cellsOf`, `cellIndex` (план 1); `tickTimers`, `tickDay`, `endNight` (план 2).
- Produces (из `frame.ts`):
  - `interface Frame { solid: Uint8Array; cost: Float32Array; wallAt: Map<number, string>; fields: Map<string, Float64Array> }`
  - `frameOf(state, world): Frame` — карта для текущего набора стоящих зданий; строится заново, только когда набор изменился
  - `forgetFrame(world): void` — выбросить сохранённую карту; нужна тесту, который доказывает, что от неё ничего не зависит
  - `fieldToSpot(world, frame, spotId): Float64Array`, `fieldToCell(world, frame, cell): Float64Array` — поля, посчитанные по первому требованию
- Produces (из `damage.ts`): `hitBuilding(state, world, spotId, amount, damageType: DamageType, source): void` — удар с типом урона: доля для строений из таблицы, затем `damageBuilding`. Так у ударов по зданию и по юниту (`damageUnit`) одинаковый вид: «сколько, каким уроном, от кого»
- Produces (из `enemies.ts`):
  - `type Wish = Vec | null`
  - `decide(state, world, frame, u: UnitState): Wish` — выбор цели и желаемое перемещение; у врага, стоящего у цели, выставляет `u.attacking`
  - `strike(state, world, u: UnitState): void` — удар раз в интервал
  - `noteProgress(world, u: UnitState): void` — сдвигает место врага на линии вперёд, пока он поспевает
  - все три ничего не делают с юнитом, у которого `enemy === null` или здоровье кончилось
- Produces (из `movement.ts`): `nudge(world, frame, u, dx, dy)`, `walk(world, frame, units, wishes)`, `separate(state, world, frame)`.
- Produces (из `step.ts`): `step(state: GameState, world: World): void`.
- Produces (в `tests/combat/helpers.ts`): `run(state, seconds, world?): GameEvent[]` — шагает указанное число секунд или до конца ночи и возвращает события.

Порядок систем на ночном шаге:

1. счётчик шагов, таймеры модификаторов (`tickTimers`);
2. появление врагов, чей срок настал;
3. выбор целей и желаемых перемещений (`decide`) — для всех по порядку номеров;
4. движение (`walk`), расталкивание (`separate`), учёт пройденного пути (`noteProgress`);
5. удары (`strike`) — только здесь могут пасть здания, поэтому карта клеток одна на весь шаг;
6. уборка павших (`removeDead`);
7. конец ночи: замок пал — поражение; очередь пуста и врагов на поле нет — утро (`endNight` из плана 1 решает, что дальше).

Днём шаг только считает шаги и ведёт отсчёт ограниченного дня (`tickDay`). После конца боя шаг ничего не делает. Команды игрока применяются между шагами тем, кто вызывает `step`.

Карта (`Frame`) хранится в `frame.ts`: для каждого мира — последняя построенная и набор стоящих зданий, для которого она строилась. Это чистая функция земли и этого набора: два боя с одинаковым набором зданий на одном `World` получают одну и ту же карту, а бой с другим набором просто строит её заново. В `GameState` её держать нельзя (типизированные массивы и `Map` не переживают сохранение и раздувают клонирование).

Враг не помнит дорогу: на каждом шаге он смотрит, в какой он клетке, и идёт к центру соседней клетки с меньшим числом в поле своей цели. Если такой сосед — стоящая стена, целью становится стена.

- [ ] **Step 1: Дополнить помощников и написать падающие тесты**

`tests/combat/helpers.ts` целиком (добавились `run` и импорт `step`, `drainEvents`, `GameEvent`):

```ts
import { expect } from 'vitest';
import { CONTENT } from '../../src/content';
import {
  CASTLE_SPOT, applyCommand, createGame, createWorld, drainEvents, step,
  type Command, type Content, type GameEvent, type GameState, type World,
} from '../../src/sim';

export const WORLD = createWorld(CONTENT, 'greenford');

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

/** The real game with other modifiers. */
export const withMods = (mods: Content['mods']): Content => ({ ...CONTENT, mods });
```

`tests/combat/enemies.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { CASTLE_SPOT, createGame, createWorld, damageUnit, frameOf, spawnEnemy, type Content, type GameEvent, type LandDef } from '../../src/sim';
import { WORLD, battle, build, hp, nightWith, order, run } from './helpers';

const attacksOn = (events: GameEvent[], spotId: string) => events.filter((e) => e.type === 'unitAttacked' && e.spotId === spotId).length;
const firstAttack = (events: GameEvent[], spotId: string) => events.findIndex((e) => e.type === 'unitAttacked' && e.spotId === spotId);

describe('raiders', () => {
  it('walk their lane to the castle and strike it: a marauder takes 2.5 per blow', () => {
    const s = battle();
    nightWith(s, [['west', 'marauder', 1]]);
    run(s, 6);
    expect(hp(s, CASTLE_SPOT)).toBe(800);                 // 11 cells at 1.6 cells a second: not there yet
    const events = run(s, 6);
    expect(attacksOn(events, CASTLE_SPOT)).toBeGreaterThan(0);
    expect(800 - hp(s, CASTLE_SPOT)).toBe(2.5 * attacksOn(events, CASTLE_SPOT));
  });

  it('strike once per interval', () => {
    const s = battle();
    nightWith(s, [['west', 'marauder', 1]]);
    run(s, 12);
    const before = hp(s, CASTLE_SPOT);
    expect(attacksOn(run(s, 10), CASTLE_SPOT)).toBe(10);
    expect(before - hp(s, CASTLE_SPOT)).toBe(25);
  });

  it('stop at the wall of their lane, break it, and only then go on', () => {
    const s = battle();
    build(s, 'W1:wall');
    nightWith(s, [['west', 'marauder', 3]]);
    const events = run(s, 60);
    expect(attacksOn(events, 'W1')).toBe(120);            // 300 health at 2.5 a blow
    expect(hp(s, 'W1')).toBe(0);
    expect(firstAttack(events, CASTLE_SPOT)).toBeGreaterThan(firstAttack(events, 'W1'));
    expect(events.filter((e) => e.type === 'buildingDestroyed')).toEqual([
      { type: 'buildingDestroyed', spotId: 'W1', source: expect.objectContaining({ via: 'attack' }) },
    ]);
  });

  it('never stand beyond a standing wall', () => {
    const s = battle();
    build(s, 'W1:wall');
    nightWith(s, [['west', 'marauder', 6]]);
    for (let i = 0; i < 20 && hp(s, 'W1') > 0; i += 1) {
      run(s, 1);
      if (hp(s, 'W1') > 0) for (const u of s.units) expect(u.x).toBeLessThan(7);
    }
  });

  it('turn on buildings within reach of the lane, the nearer to the gate first', () => {
    const s = battle();
    build(s, 'R1:goldmine', 'T3:arrowtower', 'M1:windmill');
    nightWith(s, [['west', 'marauder', 4]]);
    const events = run(s, 90);
    expect(hp(s, 'R1')).toBe(0);
    expect(hp(s, 'T3')).toBe(0);
    expect(firstAttack(events, 'R1')).toBeLessThan(firstAttack(events, 'T3'));
    expect(firstAttack(events, 'T3')).toBeLessThan(firstAttack(events, CASTLE_SPOT));
  });

  it.each([
    ['west', ['R1', 'T3', 'BA2', 'BI1', 'W1', 'T2']],
    ['east', ['R2', 'T4', 'BI2', 'BA1', 'W2', 'T1']],
  ])('take everything within reach of the %s lane in the order it comes: field, barracks, wall, inner tower, castle', (gate, spots) => {
    const s = battle();
    build(
      s, 'W1:wall', 'W2:wall', 'W3:wall', 'R1:goldmine', 'R2:quarry', 'M1:windmill', 'M2:granary', 'T1:arrowtower', 'T2:catapult',
      'T3:arrowtower', 'T4:catapult', 'BA1:bowmen', 'BA2:crossbowmen', 'BI1:spearmen', 'BI2:shieldbearers',
    );
    nightWith(s, [[gate, 'marauder', 10]]);
    const events = run(s, 300);
    expect(s.phase).toBe('lost');
    const [mine, tower, barracksA, barracksB, wall, inner, castle] = [...spots, CASTLE_SPOT].map((id) => firstAttack(events, id));
    expect(mine).toBeGreaterThanOrEqual(0);
    expect(mine).toBeLessThan(tower);
    expect(tower).toBeLessThan(Math.min(barracksA, barracksB));
    // The barracks stand before the wall: they are attacked while it still stands, and it waits for them.
    expect(Math.max(barracksA, barracksB)).toBeLessThan(wall);
    expect(wall).toBeLessThan(inner);
    expect(inner).toBeLessThan(castle);
    for (const id of spots) expect(hp(s, id), id).toBe(0);
    expect([hp(s, 'M1'), hp(s, 'M2')]).toEqual([150, 150]);
  });

  it('leave alone what is out of reach of the lane: a mill in the yard stands while the castle is under attack', () => {
    const s = battle();
    build(s, 'M1:windmill', 'M2:granary');
    nightWith(s, [['west', 'marauder', 4], ['east', 'armored', 2]]);
    const events = run(s, 40);
    expect(attacksOn(events, CASTLE_SPOT)).toBeGreaterThan(0);
    expect([hp(s, 'M1'), hp(s, 'M2')]).toEqual([150, 150]);
  });

  it('go back to the lane and on to the castle once the building is down', () => {
    const s = battle();
    build(s, 'R2:quarry');
    nightWith(s, [['east', 'armored', 2]]);
    const events = run(s, 60);
    expect(hp(s, 'R2')).toBe(0);
    expect(attacksOn(events, CASTLE_SPOT)).toBeGreaterThan(0);
    expect(events.some((e) => e.type === 'unitUnstuck')).toBe(false);
  });
});

describe('rams', () => {
  it('break buildings with siege damage: 120 a blow', () => {
    const s = battle();
    build(s, 'T3:arrowtower');
    nightWith(s, [['west', 'ram', 1]]);
    const events = run(s, 30);
    expect(attacksOn(events, 'T3')).toBe(3);              // 250 health
    expect(hp(s, 'T3')).toBe(0);
  });
});

describe('hounds', () => {
  it('leave the lane for a mine nearby and ignore a tower beside it', () => {
    const s = battle();
    build(s, 'R1:goldmine', 'T3:arrowtower', 'BI1:spearmen');
    nightWith(s, [['west', 'hound', 3]]);
    const events = run(s, 25);
    expect(hp(s, 'R1')).toBe(0);
    expect(attacksOn(events, 'T3') + attacksOn(events, 'BI1')).toBe(0);
    expect([hp(s, 'T3'), hp(s, 'BI1')]).toEqual([250, 250]);
  });

  it('run for the castle when there is no mill or mine to hunt', () => {
    const s = battle();
    build(s, 'T3:arrowtower');
    nightWith(s, [['west', 'hound', 2]]);
    const events = run(s, 8);
    expect(attacksOn(events, CASTLE_SPOT)).toBeGreaterThan(0);
    expect(hp(s, 'T3')).toBe(250);
  });

  it('go through an open pass to a mill in the yard', () => {
    const s = battle(5);
    build(s, 'M1:windmill');
    nightWith(s, [['north', 'hound', 3]]);
    const events = run(s, 15);
    expect(firstAttack(events, 'M1')).toBeGreaterThanOrEqual(0);
    expect(firstAttack(events, 'M1')).toBeLessThan(firstAttack(events, CASTLE_SPOT) < 0 ? Infinity : firstAttack(events, CASTLE_SPOT));
  });

  it('attack the wall that stands between them and the mill', () => {
    const s = battle(5);
    build(s, 'M1:windmill', 'W3:wall');
    nightWith(s, [['north', 'hound', 3]]);
    const events = run(s, 10);
    expect(attacksOn(events, 'W3')).toBeGreaterThan(0);
    expect(attacksOn(events, 'M1')).toBe(0);
    for (const u of s.units) expect(u.y).toBeLessThan(3);
  });
});

describe('the ground', () => {
  it('is never entered where it is rock, water, a wall or a building', () => {
    const s = battle(9, 3);
    build(s, 'W1:wall', 'W2:wall', 'W3:wall', 'R1:goldmine', 'R2:quarry', 'T1:catapult', 'T2:arrowtower', 'T3:arrowtower', 'M1:windmill', 'M2:granary', 'BA1:bowmen');
    order(s, { type: 'startNight' });
    for (let i = 0; i < 60 * 30 && s.phase === 'night'; i += 5) {
      run(s, 5 / 30);
      const frame = frameOf(s, WORLD);
      for (const u of s.units) {
        expect(u.x >= 0 && u.x < WORLD.grid.w && u.y >= 0 && u.y < WORLD.grid.h, `unit ${u.id} at ${u.x},${u.y}`).toBe(true);
        expect(frame.solid[Math.floor(u.y) * WORLD.grid.w + Math.floor(u.x)], `unit ${u.id} at ${u.x},${u.y}`).toBe(0);
      }
    }
  });

  it('keeps enemies apart: no two share a spot once they have had room to spread', () => {
    const s = battle();
    nightWith(s, [['west', 'marauder', 6]]);
    run(s, 5);
    const units = s.units;
    for (let i = 0; i < units.length; i += 1) {
      for (let j = i + 1; j < units.length; j += 1) {
        expect(Math.hypot(units[i].x - units[j].x, units[i].y - units[j].y)).toBeGreaterThan(0.45);   // radii add up to 0.6
      }
    }
  });

  it('parts two enemies that stand on the very same spot, even in the gate at the edge of the land', () => {
    const s = battle();
    nightWith(s, []);
    const a = spawnEnemy(s, WORLD, 'marauder', 'west'), b = spawnEnemy(s, WORLD, 'marauder', 'west');
    b.x = a.x; b.y = a.y; b.enemy!.offset = a.enemy!.offset;
    run(s, 1 / 30);
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(0.25);
    const frame = frameOf(s, WORLD);
    for (const u of [a, b]) {
      expect(u.x >= 0 && u.x < WORLD.grid.w && u.y >= 0 && u.y < WORLD.grid.h, `unit ${u.id} at ${u.x},${u.y}`).toBe(true);
      expect(frame.solid[Math.floor(u.y) * WORLD.grid.w + Math.floor(u.x)]).toBe(0);
    }
  });

  it('does not let a second enemy strike a building the first one has just brought down', () => {
    const s = battle();
    build(s, 'T3:arrowtower');
    nightWith(s, [['west', 'ram', 2]]);
    const events = run(s, 40);
    expect(attacksOn(events, 'T3')).toBe(3);              // 250 health at 120 a blow, whoever deals it
    expect(events.filter((e) => e.type === 'buildingDestroyed' && e.spotId === 'T3')).toHaveLength(1);
  });

  it('does not let the fallen strike', () => {
    const s = battle();
    nightWith(s, [['west', 'marauder', 1]]);
    s.spawns.push({ atTick: 100000, gateId: 'west', enemy: 'marauder' });   // keeps the night going
    run(s, 1 / 30);
    const u = () => s.units[0];
    for (let i = 0; i < 20 * 30 && !(u().attacking && u().cooldown === 1); i += 1) run(s, 1 / 30);
    expect(u().attacking && u().cooldown === 1).toBe(true);                // the next step would bring a blow
    damageUnit(s, WORLD, u().id, 9999, 'normal', { via: 'effect' });
    expect(attacksOn(run(s, 1 / 30), CASTLE_SPOT)).toBe(0);
    expect(s.units).toEqual([]);
  });
});

describe('the end of a night', () => {
  it('comes on the first step when nobody is due', () => {
    const s = battle();
    nightWith(s, []);
    run(s, 1 / 30);
    expect(s).toMatchObject({ phase: 'day', day: 2 });
  });

  it('comes with the morning once every enemy has come and fallen', () => {
    const s = battle();
    nightWith(s, [['west', 'marauder', 2]]);
    run(s, 1);
    expect(s.phase).toBe('night');
    for (const u of [...s.units]) damageUnit(s, WORLD, u.id, 9999, 'normal', { via: 'effect' });
    expect(s.spawns).toHaveLength(0);
    run(s, 1 / 30);
    expect(s).toMatchObject({ phase: 'day', day: 2, units: [], tick: 0 });
  });

  it('does not come while enemies are still due', () => {
    const s = battle();
    nightWith(s, [['west', 'marauder', 1]]);
    s.spawns.push({ atTick: 300, gateId: 'east', enemy: 'hound' });
    run(s, 1);
    damageUnit(s, WORLD, 1, 9999, 'normal', { via: 'effect' });
    run(s, 2);
    expect(s.phase).toBe('night');
  });

  it('is a defeat when the castle falls, and the field is cleared', () => {
    const s = battle();
    nightWith(s, [['west', 'marauder', 6]]);
    const events = run(s, 120);
    expect(s).toMatchObject({ phase: 'lost', units: [], spawns: [] });
    expect(events.at(-1)).toEqual({ type: 'battleEnded', result: 'lost' });
  });
});

describe('a lane with a bend', () => {
  // The lane runs east along the top, turns south and ends at the castle; the wall spot bars the way down.
  const land: LandDef = {
    id: 'bend',
    width: 8,
    height: 7,
    cells: [
      '.......#',
      '.......#',
      '.......#',
      '####...#',
      '####...#',
      '####...#',
      '#####.##',
    ],
    castle: { x: 5, y: 6, w: 1, h: 1 },
    spots: [{ id: 'W', kind: 'wall', x: 4, y: 4, w: 3 }],
    gates: [{ id: 'west', x: 0, y: 1, firstNight: 1 }],
    lanes: [{ gateId: 'west', wallSpotId: 'W', points: [{ x: 0.5, y: 1.5 }, { x: 5.5, y: 1.5 }, { x: 5.5, y: 5.5 }] }],
    nights: [[]],
  };
  const content: Content = { ...CONTENT, lands: { bend: land } };
  const world = createWorld(content, 'bend');

  function night(wall: boolean) {
    const s = createGame(world, { seed: 3 });
    s.gold = 99;
    if (wall) order(s, { type: 'build', spotId: 'W', variantId: 'wall' }, world);
    nightWith(s, [['west', 'marauder', 6]], world);
    return s;
  }

  it('is walked round the bend to the castle, each enemy on its own side of the middle, nobody stuck or in the rock', () => {
    const s = night(false);
    const events: GameEvent[] = [];
    for (let i = 0; i < 400 && s.phase === 'night'; i += 1) {
      events.push(...run(s, 0.5, world));
      const frame = frameOf(s, world);
      for (const u of s.units) expect(frame.solid[Math.floor(u.y) * world.grid.w + Math.floor(u.x)], `unit ${u.id} at ${u.x},${u.y}`).toBe(0);
    }
    expect(s.phase).toBe('lost');
    expect(attacksOn(events, CASTLE_SPOT)).toBeGreaterThan(0);
    expect(events.filter((e) => e.type === 'unitUnstuck')).toEqual([]);
  });

  it('is barred by its wall beyond the bend', () => {
    const s = night(true);
    const events = run(s, 20, world);
    expect(attacksOn(events, 'W')).toBeGreaterThan(0);
    expect(attacksOn(events, CASTLE_SPOT)).toBe(0);
    for (const u of s.units) expect(u.y).toBeLessThan(4);
  });
});
```

`tests/combat/step.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { createGame, createWorld, forgetFrame, step } from '../../src/sim';
import { TEST_CONTENT } from '../mods/fixtures';
import { WORLD, battle, build, order, run } from './helpers';

describe('step', () => {
  it('counts the steps of the day and starts again when the night begins and when it ends', () => {
    const s = battle();
    step(s, WORLD);
    step(s, WORLD);
    expect(s).toMatchObject({ phase: 'day', tick: 2 });
    order(s, { type: 'startNight' });
    expect(s.tick).toBe(0);
    step(s, WORLD);
    expect(s.tick).toBe(1);
  });

  it('does nothing once the battle is over', () => {
    const s = battle();
    s.phase = 'lost';
    const before = structuredClone(s);
    step(s, WORLD);
    expect(s).toEqual(before);
  });

  it('brings each enemy in on its own step', () => {
    const s = battle(1);
    order(s, { type: 'startNight' });
    step(s, WORLD);
    expect(s.units).toHaveLength(1);                      // the first marauder is due at once
    for (let i = 0; i < 11; i += 1) step(s, WORLD);
    expect(s.units).toHaveLength(2);                      // the second 0.4 s later
    expect(s.spawns).toHaveLength(4);
  });

  it('lets a limited day run out into the night, with the enemies queued', () => {
    const world = createWorld(TEST_CONTENT, 'greenford');
    const s = createGame(world, { seed: 1, loadout: { perks: [], mutations: ['hourglass'] } });
    for (let i = 0; i < 1800; i += 1) step(s, world);
    expect(s).toMatchObject({ phase: 'night', tick: 0 });
    expect(s.spawns).toHaveLength(6);
  });

  it('gives the same night for the same seed and the same commands, and another for another seed', () => {
    const play = (seed: number) => {
      const s = battle(9, 3, WORLD, seed);
      build(s, 'W1:wall', 'R1:goldmine', 'T4:catapult');
      order(s, { type: 'startNight' });
      run(s, 20);
      s.events = [];
      return s;
    };
    expect(play(7)).toEqual(play(7));
    expect(play(7).units.map((u) => u.y)).not.toEqual(play(8).units.map((u) => u.y));
  });

  it('plays the same night when what is kept between steps is thrown away on every step', () => {
    const play = (forget: boolean) => {
      const world = createWorld(CONTENT, 'greenford');
      const s = battle(7, 1, world);
      build(s, 'W1:wall', 'R1:goldmine', 'T3:arrowtower', 'R2:quarry');
      order(s, { type: 'startNight' }, world);
      for (let i = 0; i < 40 * 30 && s.phase === 'night'; i += 1) {
        if (forget) forgetFrame(world);
        step(s, world);
      }
      return s;
    };
    const kept = play(false);
    expect(kept.buildings.R1.hp).toBe(0);                 // buildings fell on the way, so the ground changed
    expect(play(true)).toEqual(kept);
  });

  it('keeps one step well under four milliseconds with 150 enemies on the field', () => {
    const s = battle(9, 3);
    build(s, 'W1:wall', 'W2:wall', 'W3:wall');
    order(s, { type: 'startNight' });
    const gates = ['west', 'east', 'north'];
    s.spawns = Array.from({ length: 150 }, (_, i) => ({ atTick: 1 + i, gateId: gates[i % 3], enemy: i % 5 === 0 ? 'armored' : 'marauder' }));
    run(s, 6);
    expect(s.units.length).toBe(150);
    const started = performance.now();
    run(s, 10);
    const perStep = (performance.now() - started) / 300;
    expect(perStep).toBeLessThan(4);
  });
});
```

- [ ] **Step 2: Запустить и убедиться, что падает**

Run: `npx vitest run tests/combat/enemies.test.ts tests/combat/step.test.ts`
Expected: FAIL, `step` и `frameOf` не экспортируются.

- [ ] **Step 3: Реализовать карту клеток и удар с типом урона**

`src/sim/frame.ts`:

```ts
/**
 * What the enemies need to know about the ground, worked out from the set of standing buildings and
 * kept until that set changes. It is a pure function of the land and of that set, so keeping it
 * changes nothing about how a night plays out, and battles that share a world may share it.
 */
import { buildingsInOrder, isStanding } from './buildings';
import { distanceField } from './fields';
import { cellIndex } from './grid';
import type { GameState } from './state';
import { cellsOf, footprintOf, type World } from './world';

export interface Frame {
  /** 1 where an enemy cannot stand: terrain and standing buildings, walls included. */
  solid: Uint8Array;
  /** What it costs an enemy to plan a step into each cell: Infinity where it cannot go, extra through a standing wall. */
  cost: Float32Array;
  /** Standing walls by cell. */
  wallAt: Map<number, string>;
  fields: Map<string, Float64Array>;
}

/** The last frame built for each world, with the set of standing buildings it was built for. */
const kept = new WeakMap<World, { key: string; frame: Frame }>();

export function frameOf(state: GameState, world: World): Frame {
  const standing = buildingsInOrder(state, world).filter(isStanding);
  const key = standing.map((b) => b.spotId).join(',');
  const last = kept.get(world);
  if (last && last.key === key) return last.frame;

  const { grid } = world;
  const solid = Uint8Array.from(grid.blocked);
  const cost = new Float32Array(grid.w * grid.h);
  for (let i = 0; i < cost.length; i += 1) cost[i] = grid.blocked[i] ? Infinity : 1;
  const wallAt = new Map<number, string>();
  for (const b of standing) {
    for (const c of cellsOf(footprintOf(world, b.spotId)!)) {
      const i = cellIndex(grid, c.x, c.y);
      solid[i] = 1;
      if (b.kind === 'wall') {
        cost[i] = 1 + world.content.combat.wallPathCost;
        wallAt.set(i, b.spotId);
      } else {
        cost[i] = Infinity;
      }
    }
  }
  const frame: Frame = { solid, cost, wallAt, fields: new Map() };
  kept.set(world, { key, frame });
  return frame;
}

/** Throws the kept frame away; the next `frameOf` builds it again. Nothing in a battle may depend on this. */
export function forgetFrame(world: World): void {
  kept.delete(world);
}

/** Distances for walking up to a building (or the castle). */
export function fieldToSpot(world: World, frame: Frame, spotId: string): Float64Array {
  const key = `spot:${spotId}`;
  let field = frame.fields.get(key);
  if (!field) {
    const goals = cellsOf(footprintOf(world, spotId)!).map((c) => cellIndex(world.grid, c.x, c.y));
    field = distanceField(world.grid.w, world.grid.h, frame.cost, goals);
    frame.fields.set(key, field);
  }
  return field;
}

/** Distances for walking to a cell. */
export function fieldToCell(world: World, frame: Frame, cell: number): Float64Array {
  const key = `cell:${cell}`;
  let field = frame.fields.get(key);
  if (!field) {
    field = distanceField(world.grid.w, world.grid.h, frame.cost, [cell]);
    frame.fields.set(key, field);
  }
  return field;
}
```

`src/sim/damage.ts` целиком (добавилась `hitBuilding`):

```ts
import { buildingAt } from './buildings';
import { interceptBuildingDamage } from './mods/hooks';
import type { DamageType } from './defs';
import { emit, type DamageSource, type GameState } from './state';
import type { World } from './world';

/** Takes health off a building. At zero it is knocked down for the rest of the night. */
export function damageBuilding(state: GameState, world: World, spotId: string, amount: number, source: DamageSource): void {
  const b = buildingAt(state, spotId);
  // `!(amount > 0)` also stops NaN, which would otherwise make the building unkillable.
  if (!b || b.hp <= 0 || !(amount > 0)) return;
  // Modifiers may weaken or cancel the hit before any health is taken.
  const taken = interceptBuildingDamage(state, world, { building: b, amount, source });
  if (!(taken > 0)) return;
  b.hp = Math.max(0, b.hp - taken);
  if (b.hp === 0) {
    b.destroyedTonight = true;
    emit(state, { type: 'buildingDestroyed', spotId, source });
  }
}

/** A blow of the given type on a building: what the damage table lets through to a structure is taken off. */
export function hitBuilding(
  state: GameState, world: World, spotId: string, amount: number, damageType: DamageType, source: DamageSource,
): void {
  damageBuilding(state, world, spotId, amount * world.content.combat.damageTable[damageType].structure, source);
}
```

- [ ] **Step 4: Реализовать поведение врагов**

`src/sim/enemies.ts` (защита от зависания появится в задаче 5):

```ts
/**
 * What each enemy does on a step: whom it goes for, where it wants to move, and whether it strikes.
 * The rules are those of the "whom enemies attack" table of the design, section 6.2.
 */
import { CASTLE_SPOT, type Vec } from './defs';
import { buildingAt, isStanding } from './buildings';
import { hitBuilding } from './damage';
import { downhill } from './fields';
import { fieldToCell, fieldToSpot, type Frame } from './frame';
import { dist, distToRect, leftAt, nearestInRect, pointAt, project } from './geometry';
import { cellIndex } from './grid';
import { emit, type EnemyMind, type GameState, type UnitState } from './state';
import { TICKS_PER_SECOND, ticks } from './time';
import { centreOf, footprintOf, type LaneInfo, type World } from './world';

/** How far ahead along the lane a walking enemy aims. */
const LOOK_AHEAD = 0.75;
/** A walking enemy keeps up with the point it heads for while it is within this distance of it. */
const KEEPS_UP = 1;
/** An enemy walking back to its lane has arrived when it is this close to it. */
const BACK_ON_LANE = 0.7;
/** Where an enemy wants to be after this step, or null when it stays where it is. */
export type Wish = Vec | null;

function setTarget(m: EnemyMind, spotId: string | null, mode: EnemyMind['mode']): void {
  m.targetSpot = spotId;
  m.mode = mode;
}

/** A standing building is a valid target; anything else is not. */
function standing(state: GameState, spotId: string): boolean {
  const b = buildingAt(state, spotId);
  return b !== undefined && isStanding(b);
}

/** The building an enemy without a target should go for now, if any. */
function pickTarget(state: GameState, world: World, u: UnitState, m: EnemyMind, lane: LaneInfo): string | null {
  const { combat, units } = world.content;
  const open = (spotId: string): boolean => standing(state, spotId) && !m.givenUp.includes(spotId);
  const wallAhead = lane.wallAt - m.progress;
  const wallNear = open(lane.def.wallSpotId) && wallAhead >= 0 && wallAhead <= combat.engageAhead;
  const endNear = lane.track.length - m.progress <= combat.engageAhead;

  if (units[u.kind].behaviour === 'hound') {
    if (wallNear) return lane.def.wallSpotId;
    // The nearest standing mill or mine within the hound's sense; the land's order breaks ties.
    let best: string | null = null, bestD = combat.houndSense + 1e-9;
    for (const spot of world.land.spots) {
      if (!world.content.buildings[spot.kind].economic || !open(spot.id)) continue;
      const d = dist(u, centreOf(footprintOf(world, spot.id)!));
      if (d < bestD) { best = spot.id; bestD = d; }
    }
    if (best) return best;
    return endNear ? CASTLE_SPOT : null;
  }

  // Raiders and rams take the buildings within reach of the lane one by one, in the order they
  // come along it: each when the enemy is level with it.
  let level: string | null = null, levelD = combat.levelWith + 1e-9;
  /** How far along the lane the next such building still to come stands. */
  let next = Infinity;
  for (const near of lane.near) {
    if (!open(near.spotId)) continue;
    const d = Math.abs(near.at - m.progress);
    if (d < levelD) { level = near.spotId; levelD = d; }
    else if (near.at > m.progress && near.at < next) next = near.at;
  }
  if (level) return level;
  // The wall and the castle wait until nothing within reach is left before them.
  if (wallNear && next > lane.wallAt) return lane.def.wallSpotId;
  if (endNear && next === Infinity) return CASTLE_SPOT;
  return null;
}

/** One step toward a building by the distance field; a standing wall in the way becomes the target instead. */
function towardSpot(world: World, frame: Frame, u: UnitState, m: EnemyMind, spotId: string): Wish {
  const { grid } = world;
  const cell = cellIndex(grid, Math.floor(u.x), Math.floor(u.y));
  const next = downhill(grid.w, grid.h, frame.cost, fieldToSpot(world, frame, spotId), cell);
  const rect = footprintOf(world, spotId)!;
  // Next to the building, or nowhere better to go: walk straight at it.
  if (next === -1 || frame.solid[next]) {
    const wall = next === -1 ? undefined : frame.wallAt.get(next);
    if (wall && wall !== spotId) {
      setTarget(m, wall, 'chase');
      return nearestInRect(u, footprintOf(world, wall)!);
    }
    return nearestInRect(u, rect);
  }
  return { x: (next % grid.w) + 0.5, y: Math.floor(next / grid.w) + 0.5 };
}

function towardPoint(world: World, frame: Frame, u: UnitState, m: EnemyMind, p: Vec): Wish {
  const { grid } = world;
  const cell = cellIndex(grid, Math.floor(u.x), Math.floor(u.y));
  const goal = cellIndex(grid, Math.floor(p.x), Math.floor(p.y));
  if (cell === goal) return p;
  const next = downhill(grid.w, grid.h, frame.cost, fieldToCell(world, frame, goal), cell);
  if (next === -1 || next === goal) return p;
  const wall = frame.wallAt.get(next);
  if (wall) {
    setTarget(m, wall, 'chase');
    return nearestInRect(u, footprintOf(world, wall)!);
  }
  return { x: (next % grid.w) + 0.5, y: Math.floor(next / grid.w) + 0.5 };
}

/**
 * The point a walking enemy heads for: a little ahead of where it has got to along its lane, on its
 * own side of the middle.
 */
function aimAlong(lane: LaneInfo, m: EnemyMind): Vec {
  const ahead = Math.min(m.progress + LOOK_AHEAD, lane.track.length);
  const mid = pointAt(lane.track, ahead), left = leftAt(lane.track, ahead);
  return { x: mid.x + left.x * m.offset, y: mid.y + left.y * m.offset };
}

/**
 * Decides what one enemy is after on this step and where it wants to move. An enemy that has its
 * target within reach stays where it is and is marked as attacking; `strike` deals the blow later
 * in the step. Units that are not enemies, and the fallen, are left alone.
 */
export function decide(state: GameState, world: World, frame: Frame, u: UnitState): Wish {
  const m = u.enemy;
  if (!m || u.hp <= 0) return null;
  const lane = world.lanes.get(m.lane)!;
  const def = world.content.units[u.kind];
  u.attacking = false;

  if (m.targetSpot !== null && !standing(state, m.targetSpot)) setTarget(m, null, 'return');
  if (m.targetSpot === null) {
    const target = pickTarget(state, world, u, m, lane);
    if (target !== null) setTarget(m, target, 'chase');
  }

  let wish: Wish;
  if (m.targetSpot !== null) {
    const rect = footprintOf(world, m.targetSpot)!;
    if (distToRect(u, rect) <= def.attack.range) {
      u.attacking = true;
      wish = null;
    } else {
      wish = towardSpot(world, frame, u, m, m.targetSpot);
    }
  } else if (m.mode === 'return') {
    // Back to the nearest point of the lane, and on from there.
    const nearest = project(lane.track, u);
    if (nearest.distance <= BACK_ON_LANE) {
      m.progress = nearest.d;
      setTarget(m, null, 'lane');
      wish = null;
    } else {
      wish = towardPoint(world, frame, u, m, pointAt(lane.track, nearest.d));
    }
  } else {
    wish = aimAlong(lane, m);
  }
  return wish;
}

/** The blow of an enemy that stands at its target, once per attack interval. */
export function strike(state: GameState, world: World, u: UnitState): void {
  const m = u.enemy;
  if (!m || u.hp <= 0) return;
  if (u.cooldown > 0) u.cooldown -= 1;
  if (!u.attacking || m.targetSpot === null) return;
  // Somebody else brought the target down earlier in this step.
  if (!standing(state, m.targetSpot)) { u.attacking = false; return; }
  if (u.cooldown > 0) return;
  const attack = world.content.units[u.kind].attack;
  emit(state, { type: 'unitAttacked', unitId: u.id, spotId: m.targetSpot });
  hitBuilding(state, world, m.targetSpot, u.damage, attack.damageType, { unitId: u.id, via: 'attack' });
  u.cooldown = ticks(attack.intervalSec);
}

/**
 * Moves a walking enemy's place along its lane forward, at the enemy's own speed, for as long as the
 * enemy keeps up with the point it heads for. The place is counted along the lane rather than
 * measured from where the enemy stands: on the inside of a bend the nearest point of the lane lies
 * behind, and an enemy that measured would never get round.
 */
export function noteProgress(world: World, u: UnitState): void {
  const m = u.enemy;
  if (!m || m.mode !== 'lane' || u.hp <= 0) return;
  const lane = world.lanes.get(m.lane)!;
  if (dist(u, aimAlong(lane, m)) <= KEEPS_UP) m.progress = Math.min(m.progress + u.speed / TICKS_PER_SECOND, lane.track.length);
}
```

- [ ] **Step 5: Реализовать движение и шаг**

`src/sim/movement.ts`:

```ts
import type { Frame } from './frame';
import type { GameState, UnitState } from './state';
import { TICKS_PER_SECOND } from './time';
import type { World } from './world';
import type { Wish } from './enemies';

function free(world: World, frame: Frame, x: number, y: number): boolean {
  const cx = Math.floor(x), cy = Math.floor(y);
  if (cx < 0 || cy < 0 || cx >= world.grid.w || cy >= world.grid.h) return false;
  return frame.solid[cy * world.grid.w + cx] === 0;
}

/** Whether a straight move to another cell is open; a move across a corner needs both cells beside it open. */
function open(world: World, frame: Frame, x0: number, y0: number, x1: number, y1: number): boolean {
  if (!free(world, frame, x1, y1)) return false;
  if (Math.floor(x0) === Math.floor(x1) || Math.floor(y0) === Math.floor(y1)) return true;
  return free(world, frame, x1, y0) && free(world, frame, x0, y1);
}

/** Moves a unit by (dx, dy) as far as the ground allows: the whole way, or along one axis, or not at all. */
export function nudge(world: World, frame: Frame, u: UnitState, dx: number, dy: number): void {
  if (open(world, frame, u.x, u.y, u.x + dx, u.y + dy)) { u.x += dx; u.y += dy; }
  else if (dx !== 0 && free(world, frame, u.x + dx, u.y)) u.x += dx;
  else if (dy !== 0 && free(world, frame, u.x, u.y + dy)) u.y += dy;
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

/** Pushes overlapping units apart as circles, each by half of the overlap. Nobody is pushed into a wall or a rock. */
export function separate(state: GameState, world: World, frame: Frame): void {
  const units = state.units;
  const radius = units.map((u) => world.content.units[u.kind].radius);
  for (let i = 0; i < units.length; i += 1) {
    for (let j = i + 1; j < units.length; j += 1) {
      const a = units[i], b = units[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const reach = radius[i] + radius[j];
      if (Math.abs(dx) >= reach || Math.abs(dy) >= reach) continue;
      const d = Math.hypot(dx, dy);
      if (d >= reach) continue;
      // Two units on the very same spot are pushed apart sideways, the older one to the left.
      const nx = d === 0 ? 1 : dx / d, ny = d === 0 ? 0 : dy / d;
      const push = (reach - d) / 2;
      nudge(world, frame, a, -nx * push, -ny * push);
      nudge(world, frame, b, nx * push, ny * push);
    }
  }
}
```

`src/sim/step.ts`:

```ts
import { CASTLE_SPOT } from './defs';
import { decide, noteProgress, strike } from './enemies';
import { frameOf } from './frame';
import { tickTimers } from './mods/timers';
import { separate, walk } from './movement';
import { endNight, tickDay } from './night';
import type { GameState } from './state';
import { removeDead, spawnEnemy } from './units';
import type { World } from './world';

/**
 * Advances the game by one step of 1/30 s. By day only a limited day counts down. By night the
 * systems run in a fixed order: timers, arrivals, choice of targets, movement, strikes, the fallen,
 * and the check for the end of the night.
 */
export function step(state: GameState, world: World): void {
  if (state.phase === 'day') {
    state.tick += 1;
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
  const wishes = state.units.map((u) => decide(state, world, frame, u));
  walk(world, frame, state.units, wishes);
  separate(state, world, frame);
  for (const u of state.units) noteProgress(world, u);

  for (const u of state.units) strike(state, world, u);

  removeDead(state);

  if (state.buildings[CASTLE_SPOT].hp <= 0 || (state.spawns.length === 0 && state.units.every((u) => u.side !== 'enemy'))) {
    endNight(state, world);
  }
}
```

`src/sim/index.ts` целиком (добавились `./enemies`, `./frame`, `./movement`, `./step`):

```ts
export * from './buildings';
export * from './commands';
export * from './damage';
export * from './defs';
export * from './enemies';
export * from './fields';
export * from './frame';
export * from './geometry';
export * from './grid';
export * from './lanes';
export * from './mods';
export * from './movement';
export * from './night';
export * from './rng';
export * from './rules';
export * from './save';
export * from './state';
export * from './step';
export * from './time';
export * from './units';
export * from './waves';
export * from './world';
```

- [ ] **Step 6: Запустить весь набор и проверку типов**

Run: `npm test && npm run typecheck`
Expected: PASS, 22 файла, 249 тестов (32 новых: 25 в `enemies.test.ts`, 7 в `step.test.ts`).

Если падает тест на время шага (`keeps one step well under four milliseconds`) — это не повод поднимать предел: на обычной машине шаг занимает около 0,1 мс. Ищите вызов `stat`, `activeMods` или `frameOf` внутри цикла по юнитам.

- [ ] **Step 7: Commit**

```bash
git add src tests/combat
git commit -m "feat(sim): the step, movement and enemy behaviour; a night plays out on its own"
```

---

### Task 5: Защита от зависания и все десять ночей

**Files:**
- Modify: `src/sim/enemies.ts`
- Test: `tests/combat/nights.test.ts`

**Interfaces:**
- Consumes: `decide` из задачи 4; поля `EnemyMind.stuckBest`, `stuckTicks`, `stuckRetried`, `givenUp` и константа `NOT_MEASURED` из задачи 3; `CombatDef.stuckSec`, `CombatDef.crowdDepth`; событие `unitUnstuck`.
- Produces: поведение, без новых экспортов. `decide` на каждом шаге сверяет, приблизился ли враг к своей цели.

Что считается расстоянием до цели: для врага с целью — расстояние до её основания; для возвращающегося — до линии; для идущего по линии — остаток линии. Враг «продвигается», если это расстояние стало меньше лучшего достигнутого хотя бы на 0,05 клетки. Счётчик сбрасывается, когда враг продвинулся, бьёт или сменил цель. На шаге, когда цель сменилась, сверка пропускается: расстояние было измерено до старой цели.

Толпа у здания не зависла: враг ближе `дальность удара + crowdDepth` клеток к цели, которую на этом шаге кто-то бьёт, ждёт очереди. Условие «кто-то бьёт» обязательно — без него враг, упёршийся в скалу рядом с целью, считался бы очередью вечно.

Два средства, по спеке 6.3:
1. через 5 секунд — бросить цель и вернуться на линию (`return`). Пока враг, отправленный так, не дошёл до линии, новую цель он не выбирает: иначе он тут же выбрал бы ту же самую, и средство ничего бы не меняло;
2. ещё через 5 секунд — отказаться от этого здания насовсем (`givenUp`; от замка отказаться нельзя), перенести врага на ближайшую свободную точку линии и сообщить событием `unitUnstuck` с местом, где он стоял, и зданием, от которого отказался. Без отказа враг выбирал бы недостижимое здание снова и снова, и ночь не кончалась бы.

Признак «первое средство уже пробовали» снимается, когда враг бьёт или снова продвигается по линии: старая заминка не должна сокращать срок следующей.

Событие `unitUnstuck` — признак ошибки в данных земли или в поведении. Тест этой задачи играет каждую из десяти ночей на пустой земле и на земле, застроенной целиком, и требует, чтобы события не было ни разу, а ночь кончалась сама за пять минут игрового времени. Прогон баланса (план 6) будет считать такие события по всем партиям.

- [ ] **Step 1: Написать падающий тест**

`tests/combat/nights.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { TICKS_PER_SECOND, createGame, createWorld, spawnEnemy, step, type Content, type GameEvent, type LandDef } from '../../src/sim';
import { battle, build, order, run } from './helpers';

/** Every building of the land at level 1: the most there can be in the enemies' way. */
const EVERYTHING = [
  'W1:wall', 'W2:wall', 'W3:wall', 'R1:goldmine', 'R2:quarry', 'M1:windmill', 'M2:granary',
  'T1:arrowtower', 'T2:catapult', 'T3:arrowtower', 'T4:catapult', 'BA1:bowmen', 'BA2:crossbowmen', 'BI1:spearmen', 'BI2:shieldbearers',
];

describe.each([['an empty land', [] as string[]], ['a land built over', EVERYTHING]])('every night on %s', (_name, spots) => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])('night %i ends by itself within five minutes, and nobody gets stuck', (night) => {
    const s = battle(night);
    build(s, ...spots);
    order(s, { type: 'startNight' });
    const coming = s.spawns.length;
    const events: GameEvent[] = run(s, 300);
    expect(s.phase).toBe('lost');                         // nobody defends in this plan
    expect(events.filter((e) => e.type === 'unitSpawned').length).toBeLessThanOrEqual(coming);
    expect(events.filter((e) => e.type === 'unitUnstuck')).toEqual([]);
  });
});

describe('an enemy that cannot get on', () => {
  // A lane that runs into a pocket of rock: the enemy can neither follow it nor reach the castle.
  const land: LandDef = {
    id: 'trap',
    width: 8,
    height: 3,
    cells: ['########', '...#....', '########'],
    castle: { x: 6, y: 1, w: 1, h: 1 },
    spots: [{ id: 'W', kind: 'wall', x: 5, y: 1 }],
    gates: [{ id: 'west', x: 0, y: 1, firstNight: 1 }],
    lanes: [{ gateId: 'west', wallSpotId: 'W', points: [{ x: 0.5, y: 1.5 }, { x: 5.5, y: 1.5 }] }],
    nights: [[]],
  };
  const content: Content = { ...CONTENT, lands: { trap: land } };

  it('first starts again from its lane, then is put back on the lane, and the case is reported', () => {
    const world = createWorld(content, 'trap');
    const s = createGame(world, { seed: 1 });
    order(s, { type: 'startNight' }, world);
    const u = spawnEnemy(s, world, 'marauder', 'west');
    u.enemy!.offset = 0;
    u.y = 1.5;
    s.spawns.push({ atTick: 100000, gateId: 'west', enemy: 'marauder' });   // keeps the night going
    s.events = [];

    for (let i = 0; i < 4 * TICKS_PER_SECOND; i += 1) step(s, world);
    expect(u.x).toBeGreaterThan(2.9);                     // up against the rock
    expect(u.x).toBeLessThan(3);

    for (let i = 0; i < 5 * TICKS_PER_SECOND; i += 1) step(s, world);
    expect(u.enemy!.stuckRetried).toBe(true);
    expect(s.events.some((e) => e.type === 'unitUnstuck')).toBe(false);

    for (let i = 0; i < 6 * TICKS_PER_SECOND; i += 1) step(s, world);
    expect(s.events.filter((e) => e.type === 'unitUnstuck')).toEqual([
      { type: 'unitUnstuck', unitId: u.id, x: expect.closeTo(2.95, 1), y: 1.5, spotId: 'castle' },
    ]);
    expect(u.y).toBe(1.5);
  });
});

describe('an enemy that cannot get to a building it wants', () => {
  // A tower within reach of the lane, shut in by rock on every side.
  const land: LandDef = {
    id: 'shut',
    width: 10,
    height: 5,
    cells: ['####.#####', '##########', '##########', '..........', '##########'],
    castle: { x: 9, y: 3, w: 1, h: 1 },
    spots: [{ id: 'T', kind: 'tower', x: 4, y: 0 }, { id: 'W', kind: 'wall', x: 7, y: 3 }],
    gates: [{ id: 'west', x: 0, y: 3, firstNight: 1 }],
    lanes: [{ gateId: 'west', wallSpotId: 'W', points: [{ x: 0.5, y: 3.5 }, { x: 8.5, y: 3.5 }] }],
    nights: [[]],
  };
  const content: Content = { ...CONTENT, lands: { shut: land }, combat: { ...CONTENT.combat, buildingReach: 3 } };

  it('tries again from its lane, then gives the building up for good and goes on to the castle', () => {
    const world = createWorld(content, 'shut');
    const s = createGame(world, { seed: 1 });
    order(s, { type: 'build', spotId: 'T', variantId: 'arrowtower' }, world);
    order(s, { type: 'startNight' }, world);
    const u = spawnEnemy(s, world, 'marauder', 'west');
    s.events = [];

    const first = run(s, 8, world);                       // level with the tower after some 2 s, stuck 5 s later
    expect(u.enemy).toMatchObject({ targetSpot: 'T', stuckRetried: true, givenUp: [] });
    expect(first.some((e) => e.type === 'unitUnstuck')).toBe(false);

    const then = run(s, 30, world);
    expect(then.filter((e) => e.type === 'unitUnstuck')).toEqual([
      { type: 'unitUnstuck', unitId: u.id, x: expect.any(Number), y: expect.any(Number), spotId: 'T' },
    ]);
    expect(u.enemy!.givenUp).toEqual(['T']);
    expect(then.some((e) => e.type === 'unitAttacked' && e.spotId === 'castle')).toBe(true);
    expect(s.buildings.T.hp).toBe(250);
  });

  it('forgets an old hold-up once it is getting on again', () => {
    const world = createWorld(content, 'shut');
    const s = createGame(world, { seed: 1 });
    order(s, { type: 'startNight' }, world);
    const u = spawnEnemy(s, world, 'marauder', 'west');
    u.enemy!.stuckRetried = true;                         // as after an earlier hold-up
    run(s, 1, world);
    expect(u.enemy!.stuckRetried).toBe(false);
  });
});
```

- [ ] **Step 2: Запустить и убедиться, что падает**

Run: `npx vitest run tests/combat/nights.test.ts`
Expected: FAIL в трёх тестах про зависание (`first starts again from its lane…`, `tries again from its lane, then gives the building up…`, `forgets an old hold-up…`). Двадцать тестов «каждая ночь» уже проходят: на первой земле враги не застревают и без защиты; тесты остаются сторожами на будущее.

- [ ] **Step 3: Реализовать защиту**

`src/sim/enemies.ts` целиком (добавлены `watchStuck`, сброс счётчиков в `setTarget`, условие «отправленный назад не выбирает цель» и сверка в конце `decide`):

```ts
/**
 * What each enemy does on a step: whom it goes for, where it wants to move, and whether it strikes.
 * The rules are those of the "whom enemies attack" table of the design, section 6.2.
 */
import { CASTLE_SPOT, type Vec } from './defs';
import { buildingAt, isStanding } from './buildings';
import { hitBuilding } from './damage';
import { downhill } from './fields';
import { fieldToCell, fieldToSpot, type Frame } from './frame';
import { dist, distToRect, leftAt, nearestInRect, pointAt, project } from './geometry';
import { cellIndex } from './grid';
import { NOT_MEASURED, emit, type EnemyMind, type GameState, type UnitState } from './state';
import { TICKS_PER_SECOND, ticks } from './time';
import { centreOf, footprintOf, type LaneInfo, type World } from './world';

/** How far ahead along the lane a walking enemy aims. */
const LOOK_AHEAD = 0.75;
/** A walking enemy keeps up with the point it heads for while it is within this distance of it. */
const KEEPS_UP = 1;
/** An enemy walking back to its lane has arrived when it is this close to it. */
const BACK_ON_LANE = 0.7;
/** Getting nearer to the goal by less than this does not count as getting on. */
const NEARER = 0.05;
/** Where an enemy wants to be after this step, or null when it stays where it is. */
export type Wish = Vec | null;

function setTarget(m: EnemyMind, spotId: string | null, mode: EnemyMind['mode']): void {
  m.targetSpot = spotId;
  m.mode = mode;
  m.stuckBest = NOT_MEASURED;
  m.stuckTicks = 0;
}

/** A standing building is a valid target; anything else is not. */
function standing(state: GameState, spotId: string): boolean {
  const b = buildingAt(state, spotId);
  return b !== undefined && isStanding(b);
}

/** The building an enemy without a target should go for now, if any. */
function pickTarget(state: GameState, world: World, u: UnitState, m: EnemyMind, lane: LaneInfo): string | null {
  const { combat, units } = world.content;
  const open = (spotId: string): boolean => standing(state, spotId) && !m.givenUp.includes(spotId);
  const wallAhead = lane.wallAt - m.progress;
  const wallNear = open(lane.def.wallSpotId) && wallAhead >= 0 && wallAhead <= combat.engageAhead;
  const endNear = lane.track.length - m.progress <= combat.engageAhead;

  if (units[u.kind].behaviour === 'hound') {
    if (wallNear) return lane.def.wallSpotId;
    // The nearest standing mill or mine within the hound's sense; the land's order breaks ties.
    let best: string | null = null, bestD = combat.houndSense + 1e-9;
    for (const spot of world.land.spots) {
      if (!world.content.buildings[spot.kind].economic || !open(spot.id)) continue;
      const d = dist(u, centreOf(footprintOf(world, spot.id)!));
      if (d < bestD) { best = spot.id; bestD = d; }
    }
    if (best) return best;
    return endNear ? CASTLE_SPOT : null;
  }

  // Raiders and rams take the buildings within reach of the lane one by one, in the order they
  // come along it: each when the enemy is level with it.
  let level: string | null = null, levelD = combat.levelWith + 1e-9;
  /** How far along the lane the next such building still to come stands. */
  let next = Infinity;
  for (const near of lane.near) {
    if (!open(near.spotId)) continue;
    const d = Math.abs(near.at - m.progress);
    if (d < levelD) { level = near.spotId; levelD = d; }
    else if (near.at > m.progress && near.at < next) next = near.at;
  }
  if (level) return level;
  // The wall and the castle wait until nothing within reach is left before them.
  if (wallNear && next > lane.wallAt) return lane.def.wallSpotId;
  if (endNear && next === Infinity) return CASTLE_SPOT;
  return null;
}

/** One step toward a building by the distance field; a standing wall in the way becomes the target instead. */
function towardSpot(world: World, frame: Frame, u: UnitState, m: EnemyMind, spotId: string): Wish {
  const { grid } = world;
  const cell = cellIndex(grid, Math.floor(u.x), Math.floor(u.y));
  const next = downhill(grid.w, grid.h, frame.cost, fieldToSpot(world, frame, spotId), cell);
  const rect = footprintOf(world, spotId)!;
  // Next to the building, or nowhere better to go: walk straight at it.
  if (next === -1 || frame.solid[next]) {
    const wall = next === -1 ? undefined : frame.wallAt.get(next);
    if (wall && wall !== spotId) {
      setTarget(m, wall, 'chase');
      return nearestInRect(u, footprintOf(world, wall)!);
    }
    return nearestInRect(u, rect);
  }
  return { x: (next % grid.w) + 0.5, y: Math.floor(next / grid.w) + 0.5 };
}

function towardPoint(world: World, frame: Frame, u: UnitState, m: EnemyMind, p: Vec): Wish {
  const { grid } = world;
  const cell = cellIndex(grid, Math.floor(u.x), Math.floor(u.y));
  const goal = cellIndex(grid, Math.floor(p.x), Math.floor(p.y));
  if (cell === goal) return p;
  const next = downhill(grid.w, grid.h, frame.cost, fieldToCell(world, frame, goal), cell);
  if (next === -1 || next === goal) return p;
  const wall = frame.wallAt.get(next);
  if (wall) {
    setTarget(m, wall, 'chase');
    return nearestInRect(u, footprintOf(world, wall)!);
  }
  return { x: (next % grid.w) + 0.5, y: Math.floor(next / grid.w) + 0.5 };
}

/**
 * The point a walking enemy heads for: a little ahead of where it has got to along its lane, on its
 * own side of the middle.
 */
function aimAlong(lane: LaneInfo, m: EnemyMind): Vec {
  const ahead = Math.min(m.progress + LOOK_AHEAD, lane.track.length);
  const mid = pointAt(lane.track, ahead), left = leftAt(lane.track, ahead);
  return { x: mid.x + left.x * m.offset, y: mid.y + left.y * m.offset };
}

/**
 * Decides what one enemy is after on this step and where it wants to move. An enemy that has its
 * target within reach stays where it is and is marked as attacking; `strike` deals the blow later
 * in the step. Units that are not enemies, and the fallen, are left alone.
 */
export function decide(state: GameState, world: World, frame: Frame, u: UnitState): Wish {
  const m = u.enemy;
  if (!m || u.hp <= 0) return null;
  const lane = world.lanes.get(m.lane)!;
  const def = world.content.units[u.kind];
  u.attacking = false;

  if (m.targetSpot !== null && !standing(state, m.targetSpot)) setTarget(m, null, 'return');
  // An enemy sent back to its lane for getting stuck chooses again only once it is there.
  const sentBack = m.mode === 'return' && m.stuckRetried;
  if (m.targetSpot === null && !sentBack) {
    const target = pickTarget(state, world, u, m, lane);
    if (target !== null) setTarget(m, target, 'chase');
  }

  // What the enemy is after now; if that changes below, the distance measured is to the old goal.
  const mode = m.mode, target = m.targetSpot;
  let wish: Wish;
  let goalDistance: number;
  if (m.targetSpot !== null) {
    const rect = footprintOf(world, m.targetSpot)!;
    goalDistance = distToRect(u, rect);
    if (goalDistance <= def.attack.range) {
      u.attacking = true;
      wish = null;
    } else {
      wish = towardSpot(world, frame, u, m, m.targetSpot);
    }
  } else if (m.mode === 'return') {
    // Back to the nearest point of the lane, and on from there.
    const nearest = project(lane.track, u);
    goalDistance = nearest.distance;
    if (goalDistance <= BACK_ON_LANE) {
      m.progress = nearest.d;
      setTarget(m, null, 'lane');
      wish = null;
    } else {
      wish = towardPoint(world, frame, u, m, pointAt(lane.track, nearest.d));
    }
  } else {
    wish = aimAlong(lane, m);
    goalDistance = lane.track.length - m.progress;
  }

  if (m.mode === mode && m.targetSpot === target) watchStuck(state, world, frame, u, m, lane, goalDistance);
  return wish;
}

/** The blow of an enemy that stands at its target, once per attack interval. */
export function strike(state: GameState, world: World, u: UnitState): void {
  const m = u.enemy;
  if (!m || u.hp <= 0) return;
  if (u.cooldown > 0) u.cooldown -= 1;
  if (!u.attacking || m.targetSpot === null) return;
  // Somebody else brought the target down earlier in this step.
  if (!standing(state, m.targetSpot)) { u.attacking = false; return; }
  if (u.cooldown > 0) return;
  const attack = world.content.units[u.kind].attack;
  emit(state, { type: 'unitAttacked', unitId: u.id, spotId: m.targetSpot });
  hitBuilding(state, world, m.targetSpot, u.damage, attack.damageType, { unitId: u.id, via: 'attack' });
  u.cooldown = ticks(attack.intervalSec);
}

/** Helps out an enemy that neither gets nearer to its goal nor attacks. */
function watchStuck(
  state: GameState, world: World, frame: Frame, u: UnitState, m: EnemyMind, lane: LaneInfo, goalDistance: number,
): void {
  const { combat, units } = world.content;
  // Close to a target that somebody is striking: a crowd waiting its turn.
  const waitingInCrowd =
    m.targetSpot !== null &&
    goalDistance <= units[u.kind].attack.range + combat.crowdDepth &&
    state.units.some((other) => other.attacking && other.enemy?.targetSpot === m.targetSpot);
  if (u.attacking || waitingInCrowd || goalDistance < m.stuckBest - NEARER) {
    // Striking, or getting on along the lane: whatever held the enemy up is behind it. The first
    // measurement after a change of goal says nothing yet.
    if (u.attacking || (m.mode === 'lane' && m.stuckBest !== NOT_MEASURED)) m.stuckRetried = false;
    if (goalDistance < m.stuckBest) m.stuckBest = goalDistance;
    m.stuckTicks = 0;
    return;
  }
  m.stuckTicks += 1;
  if (m.stuckTicks < ticks(combat.stuckSec)) return;
  if (!m.stuckRetried) {
    // First remedy: forget the target, walk back to the lane and choose again from there.
    m.stuckRetried = true;
    setTarget(m, null, 'return');
    return;
  }
  // Second remedy: give the target up for good and put the enemy on the nearest free point of its lane.
  const given = m.targetSpot;
  if (given !== null && given !== CASTLE_SPOT) m.givenUp.push(given);
  emit(state, { type: 'unitUnstuck', unitId: u.id, x: u.x, y: u.y, spotId: given });
  let d = project(lane.track, u).d;
  let back = pointAt(lane.track, d);
  while (d > 0 && frame.solid[cellIndex(world.grid, Math.floor(back.x), Math.floor(back.y))]) {
    d = Math.max(0, d - 0.5);
    back = pointAt(lane.track, d);
  }
  u.x = back.x;
  u.y = back.y;
  m.progress = d;
  m.stuckRetried = false;
  setTarget(m, null, 'lane');
}

/**
 * Moves a walking enemy's place along its lane forward, at the enemy's own speed, for as long as the
 * enemy keeps up with the point it heads for. The place is counted along the lane rather than
 * measured from where the enemy stands: on the inside of a bend the nearest point of the lane lies
 * behind, and an enemy that measured would never get round.
 */
export function noteProgress(world: World, u: UnitState): void {
  const m = u.enemy;
  if (!m || m.mode !== 'lane' || u.hp <= 0) return;
  const lane = world.lanes.get(m.lane)!;
  if (dist(u, aimAlong(lane, m)) <= KEEPS_UP) m.progress = Math.min(m.progress + u.speed / TICKS_PER_SECOND, lane.track.length);
}
```

- [ ] **Step 4: Запустить весь набор и проверку типов**

Run: `npm test && npm run typecheck`
Expected: PASS, 23 файла, 272 теста (23 новых).

- [ ] **Step 5: Commit**

```bash
git add src/sim/enemies.ts tests/combat/nights.test.ts
git commit -m "feat(sim): help for enemies that get stuck; every night of the first land ends on its own"
```

---

### Task 6: Журнал команд

**Files:**
- Create: `src/sim/log.ts`
- Modify: `src/sim/index.ts`
- Test: `tests/combat/log.test.ts`

**Interfaces:**
- Consumes: `applyCommand`, `Command`, `CommandResult`, `createWorld`, `GameState`, `Phase` (планы 1 и 2); `step` (задача 4); `GameState.tick` (задача 2).
- Produces (из `log.ts`):
  - `interface LogEntry { day: number; phase: Phase; tick: number; cmd: Command }`
  - `interface LogOutcome { day: number; phase: Phase; tick: number; digest: string }`
  - `digestOf(state: GameState): string` — свёртка состояния (без событий): восемь шестнадцатеричных знаков
  - `interface BattleLog { base: GameState; entries: LogEntry[]; outcome: LogOutcome | null }`
  - `startLog(state: GameState): BattleLog` — в любой момент, днём или ночью
  - `issue(state, world, log: BattleLog, cmd: Command): CommandResult` — применить команду и, если она принята, записать
  - `sealLog(state: GameState, log: BattleLog): void` — закрыть журнал, записав, где стоит бой
  - `replay(content: Content, log: BattleLog): { state: GameState; world: World }`

Журнал — это отрезок боя: копия состояния, с которого он начат (без ещё не выданных событий), и принятые команды после него. Момент команды — тройка «день, фаза, шаг»: счётчик шагов начинается заново с каждым днём и каждой ночью, поэтому одного номера шага мало. Отклонённые команды не пишутся: они ничего не меняют. Журнал — простые данные и переживает `JSON.stringify`.

Счётчик шагов в сохранение не входит, и загруженный бой считает шаги с нуля. Поэтому журнал не может идти через загрузку: игра (этап 1б) заводит новый журнал в начале боя, каждое утро и после каждой загрузки, а выгружает по кнопке панели разработчика текущий. Копия состояния несёт с собой и счётчик шагов, и врагов на поле, поэтому журнал, начатый посреди дня или ночи, воспроизводится так же, как начатый с первого шага.

Воспроизведение берёт копию начального состояния, шагает до момента каждой команды и применяет её. Если журнал закрыт (`sealLog`), оно доигрывает до момента закрытия и сверяет итог. Останавливается с сообщением, когда земли журнала в игре нет; когда до момента команды дойти нельзя (бой кончился раньше); когда команда отклонена; когда итог не совпал — числа игры с тех пор изменились. Начальное состояние принимается на веру: журнал — инструмент разработчика, а не данные от постороннего; проверяемым входом остаётся сохранение (`fromSave`). Совпадения между разными устройствами спека не требует; журнал воспроизводится той же сборкой на той же машине.

- [ ] **Step 1: Написать падающий тест**

`tests/combat/log.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { applyCommand, createGame, createWorld, digestOf, fromSave, issue, replay, sealLog, startLog, step, toSave, type Content } from '../../src/sim';

const WORLD = createWorld(CONTENT, 'greenford');

describe('the journal', () => {
  it('plays a stretch of a battle back to the same state', () => {
    const world = createWorld(CONTENT, 'greenford');
    const s = createGame(world, { seed: 5 });
    const log = startLog(s);
    for (let i = 0; i < 40; i += 1) step(s, world);
    expect(issue(s, world, log, { type: 'build', spotId: 'W1', variantId: 'wall' })).toEqual({ ok: true });
    expect(issue(s, world, log, { type: 'build', spotId: 'W1', variantId: 'wall' })).toEqual({ ok: false, reason: 'occupied' });
    for (let i = 0; i < 20; i += 1) step(s, world);
    issue(s, world, log, { type: 'build', spotId: 'M1', variantId: 'windmill' });
    issue(s, world, log, { type: 'startNight' });
    for (let i = 0; i < 400; i += 1) step(s, world);
    sealLog(s, log);

    expect(log.entries.map((e) => [e.day, e.phase, e.tick, e.cmd.type])).toEqual([
      [1, 'day', 40, 'build'], [1, 'day', 60, 'build'], [1, 'day', 60, 'startNight'],
    ]);
    expect(log.outcome).toEqual({ day: 1, phase: 'night', tick: 400, digest: digestOf(s) });
    expect(log.outcome!.digest).toMatch(/^[0-9a-f]{8}$/);
    const again = replay(CONTENT, JSON.parse(JSON.stringify(log))).state;
    expect(again).toEqual(s);
    expect(again.buildings.W1.hp).toBeLessThan(300);
  });

  it('starts in the middle of a day, after a load, and still plays back', () => {
    const world = createWorld(CONTENT, 'greenford');
    const first = createGame(world, { seed: 9 });
    expect(applyCommand(first, world, { type: 'build', spotId: 'W2', variantId: 'wall' })).toEqual({ ok: true });
    for (let i = 0; i < 500; i += 1) step(first, world);
    const s = fromSave(JSON.parse(JSON.stringify(toSave(first, world))), CONTENT)!;
    expect(s.tick).toBe(0);                               // the step counter is not saved
    for (let i = 0; i < 20; i += 1) step(s, world);

    const log = startLog(s);
    expect(log.base.tick).toBe(20);
    issue(s, world, log, { type: 'build', spotId: 'M1', variantId: 'windmill' });
    for (let i = 0; i < 10; i += 1) step(s, world);
    issue(s, world, log, { type: 'startNight' });
    for (let i = 0; i < 300; i += 1) step(s, world);
    sealLog(s, log);
    expect(log.entries.map((e) => e.tick)).toEqual([20, 30]);
    expect(replay(CONTENT, log).state).toEqual(s);
  });

  it('can start in the middle of a night, and is not changed by what happens to the battle afterwards', () => {
    const s = createGame(WORLD, { seed: 5 });
    applyCommand(s, WORLD, { type: 'startNight' });
    for (let i = 0; i < 200; i += 1) step(s, WORLD);
    const log = startLog(s);
    expect(log.base).toMatchObject({ phase: 'night', tick: 200, events: [] });
    expect(log.base.units.length).toBeGreaterThan(0);
    const there = log.base.units[0].x;
    for (let i = 0; i < 300; i += 1) step(s, WORLD);
    sealLog(s, log);
    expect(log.base.units[0].x).toBe(there);
    const again = replay(CONTENT, JSON.parse(JSON.stringify(log))).state;
    expect(again.units).toEqual(s.units);
    expect(again.buildings).toEqual(s.buildings);
  });

  it('says so when a journal does not belong to the battle', () => {
    const s = createGame(WORLD, { seed: 5 });
    const log = startLog(s);
    log.entries.push({ day: 1, phase: 'day', tick: 0, cmd: { type: 'upgrade', spotId: 'M1' } });
    expect(() => replay(CONTENT, log)).toThrow(/refused at day 1, step 0: not-built/);
    log.entries[0] = { day: 3, phase: 'night', tick: 5, cmd: { type: 'startNight' } };
    expect(() => replay(CONTENT, log)).toThrow(/does not fit the battle at day 3/);
    expect(() => replay(CONTENT, { ...log, base: { ...log.base, landId: 'nowhere' } })).toThrow('unknown land: nowhere');
  });

  it('notices when the same commands now play out differently, as after a change of the numbers', () => {
    const s = createGame(WORLD, { seed: 5 });
    const log = startLog(s);
    issue(s, WORLD, log, { type: 'startNight' });
    for (let i = 0; i < 600; i += 1) step(s, WORLD);
    sealLog(s, log);
    expect(replay(CONTENT, log).state).toEqual(s);

    const marauder = CONTENT.units.marauder;
    const stronger: Content = { ...CONTENT, units: { ...CONTENT.units, marauder: { ...marauder, attack: { ...marauder.attack, damage: 10 } } } };
    expect(() => replay(stronger, log)).toThrow('the journal played out differently by day 1, night, step 600');
  });
});
```

- [ ] **Step 2: Запустить и убедиться, что падает**

Run: `npx vitest run tests/combat/log.test.ts`
Expected: FAIL, `startLog` не экспортируется.

- [ ] **Step 3: Реализовать журнал**

`src/sim/log.ts`:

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
  if (result.ok) log.entries.push({ ...at, cmd });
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

`src/sim/index.ts` целиком (добавился `./log`):

```ts
export * from './buildings';
export * from './commands';
export * from './damage';
export * from './defs';
export * from './enemies';
export * from './fields';
export * from './frame';
export * from './geometry';
export * from './grid';
export * from './lanes';
export * from './log';
export * from './mods';
export * from './movement';
export * from './night';
export * from './rng';
export * from './rules';
export * from './save';
export * from './state';
export * from './step';
export * from './time';
export * from './units';
export * from './waves';
export * from './world';
```

- [ ] **Step 4: Запустить весь набор и проверку типов**

Run: `npm test && npm run typecheck`
Expected: PASS, 24 файла, 277 тестов (5 новых).

- [ ] **Step 5: Commit**

```bash
git add src/sim/log.ts src/sim/index.ts tests/combat/log.test.ts
git commit -m "feat(sim): the battle journal and its replay"
```

---

## Что получают планы 4 и 5

План 4 — король, план 5 — башни и снаряды, план 6 — отряды. В таблице ниже «план 4» значит «защитники»: что из этого приходится на какой план, сказано в самих планах.

**Готово:**
- `step(state, world)` — один шаг дня или ночи; `startLog`, `issue`, `sealLog`, `replay` — журнал.
- `spawnEnemy`, `damageUnit`, `hitBuilding`, `removeDead`, `unitById`; `unitStats` — числа юнита через модификаторы.
- `frameOf`, `fieldToSpot`, `fieldToCell`, `downhill` — ходьба по сетке для любого юнита; `nudge`, `walk`, `separate` — движение и расталкивание.
- `nightSchedule`, `scout`, расписание десяти ночей.
- События `unitSpawned`, `unitAttacked`, `unitHit`, `unitDied`, `unitUnstuck`.

**Что план 4 меняет и добавляет:**

| Что | Сейчас | В плане 4 |
|---|---|---|
| `UnitDef` | у каждого юнита есть `behaviour` врага | свои юниты получают собственное описание поведения (король, боец отряда); `behaviour` остаётся у врагов |
| `UnitState` | общая часть и `enemy: EnemyMind \| null`; `effects` всегда пуст | у своих `enemy === null` и своя запись рядом (король, боец отряда); в `EnemyMind` рядом с `targetSpot` появляется цель-юнит; эффекты получают смысл (отбрасывание от «Натиска») и шаг, который их отсчитывает |
| `decide` в `enemies.ts` | цели — только здания | перед зданиями: король и бойцы в 3 клетках (мародёр, латник, Вожак); гончая отвечает тому, кто её ударил; таран людей не видит; провокация щитоносцев; «цель ушла дальше 4 клеток — бросить и вернуться на линию» |
| Удар Вожака | как у всех | по площади — по людям в радиусе удара |
| `Frame.solid` | одна карта: стена непроходима | свои проходят сквозь стены: вторая карта или признак стороны в `free` из `movement.ts` |
| `damageUnit` | списывает здоровье по таблице урона | перед списанием — пара перехватов `beforeUnitDamage` / `beforeUnitDeath` по образцу зданий из плана 2 |
| Порядок систем в `step` | таймеры → появление → цели → движение → удары → павшие → конец ночи | между движением и павшими добавляются выстрелы башен и Цитадели (`record('building.attack', …)`), снаряды, эффекты; днём — движение короля и отрядов |
| Команды | построить, улучшить, починить, начать ночь | движение короля, способность, приказы отрядам; все идут через `issue` и попадают в журнал |
| Конец ночи | поражение, когда пал замок | то же; гибель короля — не поражение, он возвращается через время (число `stat`, при Королевском дворе быстрее) |
| Сохранение | юниты не сохраняются | места и состояния отрядов (спека 9.6) |
| `endNight` | убирает всех юнитов | убирает врагов; свои остаются и днём |
| `StatKey` | `unit.maxHp`, `unit.speed`, `unit.damage` | перезарядка атаки, дальность, время возрождения короля — по мере надобности |

**Что уйдёт дальше плана 4:**
- Номер шага последнего удара у здания (перк «не получало урона 5 с») — этап 3, вместе с перком.
- Число баланса «ночь длится 60–90 секунд» — план 8. Сейчас, без защитников, ночи на пустой земле длятся 22–66 секунд и кончаются падением замка.
- Признак «элитный» у врага в расписании, мутации «Орда» и «Со всех сторон» — этап 3; расписание уже проходит через `transformSchedule`, а `spawnsOf` проверяет результат.

**О чём помнить.**
- Числа юнита считаются при выходе на поле. Вариант здания, павшего посреди ночи, и условные поправки этапа 3 («рядом с королём», «замок ниже половины») так не выразить: их придётся считать в момент удара, как и сказано в плане 2.
- Утром разрушенные здания встают на свои места. Свой юнит, который в этот момент стоит на таком месте, окажется в занятой клетке — утро в плане 4 должно его оттуда вывести.
- Враг, идущий к цели по полю, целится в центр клетки и теряет свой сдвиг вбок, поэтому к стене враги подходят цепочкой. На игру это не влияет; если на сцене будет некрасиво — добавить сдвиг в `towardSpot`.

**Про скорость.** Шаг при 150 врагах занимает около 0,1 мс. Самое дорогое — расталкивание (все пары юнитов) и сверка «бьёт ли кто-то мою цель» в защите от зависания. При 190 юнитах плана 4 (150 врагов и 40 своих) пар около 18 тысяч на шаг — это всё ещё далеко от предела в 4 мс; сетку для поиска соседей заводить не нужно, пока измерение не покажет обратное.
