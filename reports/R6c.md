# Отчёт фазы Р6c: аналитика Playgama

Дата: 05.11.2026 · База: `main` @ `3b3165a` · Ветка: `claude/playgama-analytics-r6c-oyy826`

## Что сделано по подфазам

| Подфаза | Статус | Что сделано |
| --- | --- | --- |
| 1. Порт и адаптеры | ✅ | Порт `Analytics.track(name, data)` (`src/ports/analytics.ts`), `data` — плоский `Record<string, string \| number \| boolean>`. `BridgeAnalytics` (`src/infrastructure/bridge/bridge-analytics.ts`) зовёт `bridge.analytics.send` и глотает любую ошибку (исключение, отклонённый промис, нет модуля). `DevAnalytics` (`src/infrastructure/dev/dev-analytics.ts`): `console.info('[analytics] <имя> {данные}')` и журнал dev-панели (блок `analytics:` внизу, 12 строк), в сеть не ходит. `BridgeLike` и offline-bridge дополнены `analytics.send` и `gameVersion`. `bridge.gameVersion = '0.1.3'` сразу после `initialize` (`setGameVersion`, `createBridgeAdapters(__GAME_VERSION__)`); версия — из `package.json` через `define` в `vite.config.ts`. `package.json` и `package-lock.json`: 0.1.3. |
| 2. ProgressTracker | ✅ | `src/application/progress-tracker.ts` (без Phaser): подписан на `session.subscribe`, время — инжектируемые часы `ActiveClock` (`src/application/active-clock.ts`). Сцены только вызывают методы: `roomShown`, `tutorialStep`, `hubOpened`, `nextOrderTapped`, `catalogOpened`; `loadStage` — из `markLoad` и `platform.ready`; `adFinished` — из обёртки `TrackedAds` над портом `Ads` (`src/application/tracked-ads.ts`). Закрытый список имён `ANALYTICS_EVENTS`, бюджет 15 событий на заказ. Таблица событий ниже. |
| 3. performance_sample | ✅ | `src/presentation/frame-window.ts` (окно кадров, без Phaser) + `src/presentation/performance-sampler.ts` (привязка к `game.events 'step'`). Кадры только при активной видимой игре после `game_ready`; пауза, реклама, скрытая страница — разрыв, не кадр. Одно событие на ≈30 с активной игры. Все 16 обязательных полей контракта 1.1.2 + `webgl_context_loss_count`, `js_error_count`, `unhandled_rejection_count` за окно. Буфер `Float64Array(8192)` выделяется один раз; на кадр — одна запись числа и счётчики, сортировка раз в 30 с. |
| 4. Тесты | ✅ | +4 файла, +29 тестов (1108 → 1137): `tests/progress-tracker.test.ts` (16), `tests/frame-window.test.ts` (5), `tests/performance-sampler.test.ts` (1), `tests/bridge/bridge-analytics.test.ts` (7), правки двойника `tests/helpers/fake-bridge.ts`. Release-audit: мок Bridge собирает `analytics.send` и `gameVersion`, новый сценарий `analytics` (11 строк). |
| 5. Проверки | ✅ | См. «Вес сборки» и «Что открыть». |

### Событие → где срабатывает → поля

Общие поля заказа: `order_key` (id ручного заказа `slice_1…` или `generated`), `order_index` (какой по счёту заказ у игрока, с 1), `session_order_index` (какой за эту загрузку страницы, с 1), `is_tutorial`. `duration_sec` — активное время (без паузы платформы, рекламы и скрытой страницы), округлено до секунды.

| Событие | Где срабатывает | Поля |
| --- | --- | --- |
| `load_stage` | `markLoad`: `session` — сейв прочитан (`main.ts`); `atlases` — стартовые атласы загружены (`PreloadScene.create`); `hub_or_flyin_started` — первая сцена: хаб или пролёт (`hub`) либо сразу комната при незаконченном заказе (`room-create`); `ready` — ушёл `game_ready` (`platform.ready`). По разу за загрузку | `stage`, `ms` (от начала навигации, `performance.now()`) |
| `tutorial_step` | `RoomScene.refresh` в заказе-обучении: шаг, который показывает подсказка. По разу на шаг за загрузку страницы | `step`: `drag` \| `erase` \| `pick` \| `done` |
| `order_started` | событие `OrderStarted` (новый заказ) или, для заказа из сейва, первое появление его комнаты (`roomShown`) | общие, `rooms` (число комнат), `resumed` |
| `room_cleaned` | событие `RoomCleaned` | общие, `room` (тип: `living`, `kitchen`…), `tasks` (число задач уборки), `auto` (убрано за ролик), `duration_sec` (от появления комнаты на экране до чистой) |
| `room_closed` | событие `RoomClosed` («Готово» в комнате, в том числе в последней) | общие, `room`, `zones`, `duration_sec` (от чистой комнаты до «Готово») |
| `order_finished` | событие `OrderFinished` | общие, `stars`, `duration_sec` (от старта заказа) |
| `hub_opened` | `HubScene.create`: `result` — после итога, `back` — кнопка «назад» из комнаты, `start` — первая сцена после загрузки (в том числе пролёт). Перезапуски хаба (язык, сдвиг улицы, тема) не считаются | `source` |
| `next_order_tapped` | `HubScene.start` (тап по карточке или метке окна), только если начинается новый заказ, а не продолжается текущий | `order_index` (номер начинаемого заказа) |
| `catalog_opened` | кнопка каталога в хабе, замок в лотке, предложение стиля на итоге | `source`: `hub` \| `tray_lock` \| `result_offer` |
| `item_bought` | события `StylePurchased`, `VariantPurchased`, `ThemePurchased` | `kind`: `style` \| `variant` \| `theme`, `price` |
| `ad_finished` | `TrackedAds` — внешний слой над портом `Ads`; сцены называют только место | `placement`: `interstitial` \| `double_payout` \| `premium` \| `auto_clean`, `result`: `watched` \| `closed` \| `error` \| `unavailable` |
| `performance_sample` | `samplePerformance` после ≈30 с активной игры | контракт 1.1.2 (см. подфазу 3) |

`CleaningProgressed` и `VariantSelected` не отправляются. Бюджет заказа (от его `order_started` до следующего, без `ad_finished` и `performance_sample`): прогресс заказа — до 10 событий (заказ на 2 комнаты или обучение с 4 шагами и `ready`), события вокруг заказа (`hub_opened`, `catalog_opened`, `item_bought`) — не больше 5, всего не больше 15; лишнее отбрасывается, прогресс заказа не отбрасывается никогда.

Пример одного заказа из release-audit (сборка production, мок Bridge): `load_stage:session 288 → atlases 1426 → hub_or_flyin_started 1429 → hub_opened:start → order_started → tutorial_step:drag → tutorial_step:erase → tutorial_step:pick → room_cleaned → tutorial_step:done → room_closed → order_finished → load_stage:ready 4811 → … → ad_finished:interstitial/watched → hub_opened:result → next_order_tapped → order_started (slice_2, order_index 2)`. По отрезкам заказов: 4, 11, 1 событие.

## Отклонения от плана

- План по подфазам показал в чате и не ждал «ок»: промт «сначала короткий план, затем делай, не останавливаясь».
- Коммит и пуш делаю сам в ветку `claude/playgama-analytics-r6c-oyy826` (так настроена облачная сессия; по T12 коммитит Ильяс). В `main` ничего не пушил.
- `CLAUDE.md`: правил только свой раздел «Команды npm» — сценарий `analytics` у `release-audit`. `README.md`: абзац про аналитику и где её видно.
- **Имя ZIP теперь с версией**: `scrub-and-style-0.1.3.zip` вместо `scrub-and-style.zip` (промт: «версия 0.1.3 в имени ZIP»). Имя строится из `name` и `version` в `package.json` (`tools/pack-zip.mjs`). Штабу — брать архив по новому имени.
- Порт `Ads` не менялся. Место показа сцены передают в `GameAds.showRewarded(placement)` — интерфейс `application/tracked-ads.ts`, его реализует внешний декоратор `TrackedAds`; `GameContext.ads` теперь `GameAds`.

## Технические решения

- **Активное время — отдельные часы `ActiveClock` в `application`**: стоят, пока есть хоть одна причина простоя (`pause` — пауза платформы из `RuntimeState`, `ad` — от `TrackedAds`, `hidden` — `visibilitychange`). На них считаются `duration_sec` и окно `performance_sample`. Причины не складываются: пауза платформы внутри рекламы не вычитается дважды. Решено Claude.
- **Таймер уборки комнаты стартует, когда комната на экране** (`roomShown` после первого кадра комнаты), а не на `OrderStarted`: от тапа по заказу до комнаты идёт пролёт, это не уборка. `order_finished.duration_sec` считается от старта заказа. Решено Claude.
- **Заказ из сейва** отмечается `order_started { resumed: true }` при первом появлении его комнаты: события `OrderStarted` у восстановленного заказа нет. Если комната уже чистая, `room_cleaned` не уходит, а `room_closed` считается от её появления. Решено Claude.
- **`load_stage` из существующих меток `markLoad`** (Р6a): `load-marks.ts` переводит `session`, `preload-done`, `hub`, `room-create` в стадии аналитики; `ready` — из `ReadySignalPlatform.ready`. Этапы до Bridge (`main`, `bridge`) не шлются — аналитики ещё нет. `ms` — от начала навигации, как в `load-audit`. Решено Claude.
- **`fps_p10` = 1000 / 90-й перцентиль времени кадра** (10-й перцентиль FPS отдельных кадров). Перцентили — ближайший ранг по отсортированным временам окна. Решено Claude.
- **Ошибки в `performance_sample`**: `js_error_count` = необработанные ошибки окна (`error`) + кадры, которые поймал `freeze-guard` (они до окна не доходят; слушатель `onFrameError` в `freeze-rules.ts`); `unhandled_rejection_count` — `unhandledrejection`; `webgl_context_loss_count` — `webglcontextlost` на канвасе. Только числа за окно, без текстов. `long_task_*`, память, `device_tier` не шлю: точного измерения во всех браузерах нет. Решено Claude.
- **Без отправки частичного окна при сворачивании**: Bridge отправляет очередь своим `sendBeacon` по `visibilitychange` раньше, чем услышим его мы; частичное окно ушло бы только при возврате. Окно продолжается после возврата. Сессии короче 30 с активной игры `performance_sample` не дают. Решено Claude.
- **`next_order_tapped` только для нового заказа**: продолжение текущего заказа из хаба — не «следующий заказ». Решено Claude.
- **Аналитика никогда не ломает игру**: `BridgeAnalytics` глотает ошибки `send`; каждый обработчик трекера обёрнут в `try/catch`, иначе исключение в подписчике сессии сорвало бы публикацию событий для сцен. Тест «сбой send не роняет игру». Решено Claude.
- **Версия сборки — `define __GAME_VERSION__`** из `package.json` в `vite.config.ts`, а не `import package.json`: в бандл не попадает весь `package.json`. Решено Claude.
- **Новых runtime-зависимостей нет.** `playgama-bridge-config.json` не менялся (`sendAnalyticsEvents: false` намеренно, В.2). Поведение игры, экономика и сейв не менялись.

## Вопросы в штаб

- **Ошибочный тап по кнопке `DEV` в dev-сборке проходит в игру** (заметил при проверке журнала: тап по `DEV` в комнате нажал и «назад» под ней, ушёл `hub_opened:back`). Только dev и превью, на релиз не влияет; не правил.
- **Подтвердить приход событий в песочнице** — по плану штаба: `get_game_telemetry_analytics`, фильтр `game_version` 0.1.3. На `localhost` и в QA Tool Bridge аналитику не шлёт (В.2), локально я это проверить не могу.

## Вес сборки

| Что | Размер | Лимит |
| --- | --- | --- |
| Стартовая загрузка (`check-size`) | 6,46 МБ в 148 файлах (было 6,45 МБ, те же файлы; `main.js` 1 787 034 → 1 795 759 Б, +8 725 Б кода фазы) | 15 МБ (наш), 30 МБ (Playables) |
| Итоговый ZIP (`npm run pack`) | `scrub-and-style-0.1.3.zip`: **24 235 739 Б** (23,11 МБ), 546 файлов (как в Р6a), 27 535 426 Б распаковано, правила ZIP ок | 200 МБ |

### Загрузка (`npm run load-audit`, медиана 3 запусков, мс от начала навигации)

«До» — код `3b3165a` (Р6a), собран и замерен на той же машине сразу после «после». Цифры Р6a из его отчёта (5544 / 7540 / 16 847) снимались на другой машине.

| Этап | без тр. до | без тр. после | 4G до | 4G после | Fast 3G до | Fast 3G после |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| код игры запущен | 118 | 125 | 1069 | 1079 | 4938 | 4952 |
| Bridge инициализирован | 151 | 155 | 1100 | 1112 | 4967 | 4983 |
| загрузка и декодирование завершены | 992 | 1050 | 3491 | 3540 | 15 104 | 15 116 |
| **game_ready** | **4175** | **4275** | **5908** | **6181** | **16 544** | **16 545** |
| скачано до game_ready | 2141 КБ | 2144 КБ | 2141 КБ | 2144 КБ | 2141 КБ | 2144 КБ |

Разница без троттлинга и на 4G набегает в пролёте хаба (кадры headless без GPU, `panicMax`, см. Р6a), а не в загрузке. Повторные серии по 3 запуска, вперемешку: без троттлинга после 4188 / 4166 — до 4231 / 4251; 4G после 5811 / 6012 — до 5991 / 6197. Медиана трёх серий: без троттлинга 4188 после против 4231 до, 4G 6012 против 5991. game_ready не хуже Р6a: разница в пределах шума, ±200 мс. Трекер до `game_ready` шлёт 3–4 события, а замер кадров до него выключен. Вес: +3 КБ (gzip) кода, ассеты те же.

### Хранилище и сеть (release-audit)

| Что | До (`3b3165a`) | После |
| --- | ---: | ---: |
| `storage.set` за длинную сессию, 20 заказов (`--only long`) | 54 | 54 |
| `storage.set` от 40 событий аналитики подряд (сценарий `analytics`) | — | 0 |
| Запросы за пределы origin, все сценарии | 0 | 0 |

## Что открыть

1. `git fetch && git checkout claude/playgama-analytics-r6c-oyy826 && npm ci`.
2. `npm run check` — зелёный (91 файл, 1137 тестов; lint, build, check-size 6,46 МБ из 15, check-urls, check-audio). В свежем контейнере сначала `npm run build-art`: три теста арта собирают атласы в `beforeAll` и на пустом кэше не укладываются в 120 с.
3. **События в dev-панели:** `npm run dev`. На телефоне `http://<IP>:5173/`, где IP — из строки `Network` в выводе `npm run dev` на твоём компьютере (у меня облачная сессия, её IP тебе не подходит). Открой `DEV` (слева сверху) → `reset to first launch` → после перезагрузки снова `DEV` и прокрути панель вниз: блок `analytics:` (голубой), строки `an <событие> {данные}`. Должно появиться: `load_stage` (session, atlases, hub_or_flyin_started, ready), `hub_opened {"source":"start"}`, `order_started {"order_key":"slice_1",…,"is_tutorial":true,"resumed":false}`, по мере обучения `tutorial_step` drag → erase → pick → done, `room_cleaned`, `room_closed`, `order_finished`. На компьютере то же — в консоли браузера, фильтр `[analytics]`. Быстро пройти уборку — `clean now` в панели. После ~30 с игры придёт `performance_sample` с полями FPS. Закрывай панель перед тапами по игре: кнопка `DEV` лежит над «назад» комнаты.
4. `npm run release-audit` — **76/76 ок** (было 65 + 11 строк нового сценария `analytics`). Строки сценария — «Р6c …» в `.cache/release-audit/report.md`; только он: `node tools/release-audit.mjs --only analytics` после `npm run build`.
5. `npm run feel-audit` — одно нарушение `adNoticeMs` (задано 2400, измерено 4204 мс). Оно же было до фазы (Р6a: 4864, до Р6a 5773): медленные кадры headless-машины.
6. `npm run load-audit` — ≈ 5 мин, таблица в `.cache/load-audit/report.md`, сравнить с таблицей выше.
7. `npm run pack` → `scrub-and-style-0.1.3.zip` (версия из `package.json` теперь в имени), 24 235 739 Б, 546 файлов, правила ZIP ок.
8. **В песочнице (настоящий Bridge):** штаб заливает ZIP и публикует после «ок» Ильяса; через 2–3 часа трафика `get_game_telemetry_analytics` → события из таблицы с `game_version` 0.1.3.

## Что принести на гейт

- [x] Порт `Analytics`, `BridgeAnalytics` (глотает ошибки), `DevAnalytics` (консоль и dev-панель), `gameVersion` после `initialize` — `tests/bridge/bridge-analytics.test.ts`, release-audit «Р6c версия».
- [x] `ProgressTracker`: перевод событий, возобновлённый заказ, активное время с паузой, шаг обучения один раз, бюджет 15, закрытый список и плоские данные, сбой `send` — `tests/progress-tracker.test.ts`.
- [x] `performance_sample`: окно с паузой и скрытой страницей, поля контракта, раз в 30 с — `tests/frame-window.test.ts`, `tests/performance-sampler.test.ts`, release-audit «Р6c performance_sample».
- [x] Один заказ даёт ожидаемую последовательность, ни одного запроса за пределы origin, аналитика не пишет в хранилище — release-audit «Р6c заказ», «YouTube: внешние вызовы», «Р6c хранилище».
- [x] Сборка 0.1.3 — `package.json`, ZIP.
- [ ] События в песочнице с `game_version` 0.1.3 — после публикации, проверяет штаб.

## Сообщение коммита

```text
feat(r6c): аналитика Playgama
```
