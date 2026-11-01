# Credits

Лицензии внешних файлов в репозитории. Свои ассеты (SVG кодом) здесь не перечисляются.

## Звуки (Ф8b, Р2b)

Банк — `src/content/sounds.json`, исходники — `audio/src/<пак>/` (записи, не правятся); рядом с файлами лежит `License.txt` пака
(у Kenney) или `LICENSE.txt` (остальные). Все файлы — CC0 1.0 (Creative Commons Zero, общественное достояние, ссылка на автора
не требуется). Скачано: Kenney Interface, Impact, UI, Music Jingles, RPG (`handleCoins2`) — 26.10.2026; OpenGameArt breaking и paper — 28.10.2026;
**Р2b, 01.11.2026**: новые файлы из паков Interface Sounds, RPG, 100 CC0 SFX и музыка Aurora — с OpenGameArt (`https://opengameart.org/sites/default/files/…`);
у `drop_002`, `drop_003`, `error_006`, `error_008`, `select_002`, `select_004`, `question_004`, `confirmation_001`, `minimize_008` и `handleCoins2` md5 совпал с файлами из этого скачивания.
Обработка при сборке (`audio/process.json`: обрезка, fade, пик −3 дБ, склейка петли `scrub`, low-pass у шести `place.*`) делает из записи новый файл в `dist/audio/`, исходник не меняется.
Синтез кодом в игре не используется (требование Playgama 3.3.2): прежние файлы `audio/src/generated/` и `tools/gen-*.mjs` удалены в Р2b.

### Kenney ([kenney.nl](https://kenney.nl), CC0)

| Пак | Страница | Файлы в игре | Где звучит |
| --- | --- | --- | --- |
| Interface Sounds 1.0 | https://kenney.nl/assets/interface-sounds (также https://opengameart.org/content/interface-sounds) | `drop_002`, `drop_003` | мусор взят пальцем (`pick`) |
| | | `minimize_008` | мусор улетел, взмах (`fling`) |
| | | `select_002` | тап по вкладке зоны, кнопке (`tap`) |
| | | `select_004` | заказ закончен, «Готово» (`confirm`) |
| | | `error_008` | тап по закрытой карточке (`nope`) |
| | | `error_006` | клиент недоволен (`react.unhappy`) |
| | | `question_004` | клиент сомневается (`react.doubt`) |
| | | `confirmation_001` | шаг обучения выполнен (`tutorialStep`) |
| | | `switch_006` | палец вошёл в область сдачи (`magnet`); вещь-лампа появилась (`place.lamp`) |
| | | `maximize_006` | пролёт камеры хаба (`zoom`) |
| | | `scroll_003` | шторка итога (`curtain`) |
| | | `glass_001` | зажжённая звезда итога (`star`) |
| | | `pluck_002` | монета летит в счётчик (`coin`) |
| | | `select_005` | «Готово» стало активной (`ready`) |
| | | `scratch_004` | скотч сорван (`tapeRip`) |
| | | `drop_004` | пузырь лопнул (`bubblePop`) |
| | | `minimize_006` | посылка падает (`parcelFall`) |
| | | `confirmation_004` | вещь «въехала» в каталог (`stowed`) |
| | | `glass_003` | пятно смыто, искра (`stainDone`) |
| | | `confirmation_002` | клиент рад (`react.happy`) |
| | | `maximize_005` | клиент в восторге (`react.delight`) |
| | | `maximize_004` | ×2 за рекламу, премиум получен (`bonus`) |
| | | `switch_007` | вещь-лампа появилась (`place.lamp`) |
| | | `maximize_009`, `minimize_009` | пол, стены и остальное появились (`place.pattern`) |
| Impact Sounds 1.0 | https://kenney.nl/assets/impact-sounds | `impactSoft_medium_001`, `_003` | мусор положен (`put`) |
| RPG Audio (= 50 RPG sound effects) | https://kenney.nl/assets/rpg-audio (также https://opengameart.org/content/50-rpg-sound-effects) | `handleCoins2` | последняя монета легла в счётчик (`coinEnd`); покупка в каталоге, ниже на 150 центов (`buy`) |
| | | `cloth1`, `cloth3` | петля кисти на пятне, склейка двух записей (`scrub`); шторы появились (`place.cloth`) |
| | | `cloth2` | шторы появились (`place.cloth`) |
| | | `dropLeather`, `bookPlace2` | мягкая мебель появилась (`place.soft`) |
| UI Audio | https://kenney.nl/assets/ui-audio | `click1` | кнопки «+» и «−» камеры (`zoomClick`) |
| Music Jingles | https://kenney.nl/assets/music-jingles | `jingles_PIZZI02` | комната убрана, фанфара (`roomClean`) |
| | | `jingles_STEEL02` | дом открыт, большая фанфара (`houseDone`) |

### OpenGameArt (CC0)

| Пак | Автор | Страница | Файлы в игре | Где звучит |
| --- | --- | --- | --- | --- |
| 75 CC0 breaking / falling / hit sfx | rubberduck | https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx | `bfh1_glass_breaking_02`, `_05`, `bfh1_rock_breaking_03` | плитка лопается (`tileBreak`) |
| | | | `bfh1_wood_breaking_01`, `_02`, `_04` | секция пола отрывается (`boardSnap`) |
| Various Paper Sound Effects | luckius | https://opengameart.org/content/various-paper-sound-effects | `paper_ripped_-_1` (в игре `paper_ripped_1.ogg`) | обои отрываются (`paperTear`) |
| 100 CC0 SFX | rubberduck | https://opengameart.org/content/100-cc0-sfx | `paper_01`, `paper_04` | мусор улетел, хруст бумаги (`trashDone`) |
| | | | `wooded_box_open` | коробка открылась (`boxOpen`) |
| | | | `slam_03` | доски ящика упали (`crateOpen`) |
| | | | `plop_01`, `plop_02` | пузырь лопнул (`bubblePop`); `plop_02` ещё пол и стены появились (`place.pattern`) |
| | | | `weird_04` | посылка ударилась об пол (`parcelThud`) |
| | | | `bell_01` | золотая посылка открылась (`giftOpen`) |
| | | | `hit_04` | мягкая мебель появилась (`place.soft`) |
| | | | `metal_07` | лампа появилась (`place.lamp`) |
| | | | `wooden_01`, `hit_03`, `pot_01` | растения и горшки появились (`place.clay`) |
| Aurora | Cal McEachern (аккаунт Dani_Swordfish) | https://opengameart.org/content/aurora-0 | `aurora.mp3` | фоновая музыка, петля 80 с (`music`) |

Автор Aurora просит упомянуть, что сделано с его работой; это не обязательно (Р4a решает, где упомянуть: описание игры).

### Конвертация

`ffmpeg` (npm `@ffmpeg-installer/ffmpeg`, dev-зависимость, GPL-сборка ffmpeg) на сборке делает из каждого Ogg копию в M4A
(AAC 96 кбит/с) для iOS Safari. Бинарник в игру не попадает; в `dist/audio/` лежат только Ogg и M4A.

Раскладка «событие → звук» — `src/application/sound-map.ts` и сцены, громкость и разброс — `src/content/sounds.json`.

## Шрифт (Ф8a)

Rubik, © The Rubik Project Authors (https://github.com/googlefonts/rubik), лицензия SIL Open Font License 1.1.
Текст лицензии лежит рядом с файлами: `src/assets/fonts/OFL.txt`. Шрифт свободен для коммерческого использования
и встраивания в игру; название «Rubik» оставлено как есть, файлы не менялись.

| Что | Источник | Файлы в игре |
| --- | --- | --- |
| Rubik, переменный (вес 300–900), подмножества `latin` и `cyrillic` | npm-пакет [@fontsource-variable/rubik](https://fontsource.org/fonts/rubik) 5.3.0 (скачан 26.10.2026 командой `npm pack`; в зависимости проекта не входит) | `src/assets/fonts/rubik-latin-wght-normal.woff2` (35 КБ), `rubik-cyrillic-wght-normal.woff2` (15 КБ) |

Подключение: `src/assets/fonts/fonts.css` (`@font-face` с `unicode-range`), загрузка до старта Phaser —
`src/presentation/font.ts`. Шрифт попадает в `dist/assets/` при сборке; обращений к CDN и Google Fonts нет
(`npm run check-urls`). В игре используются начертания 400 и 700 (один файл покрывает оба).

## Playgama Bridge (Р1)

SDK платформы, встроенный в production-сборку (требование 1.1 Playgama). Не наш код, правок нет.

| Что | Источник | Файлы в игре |
| --- | --- | --- |
| Playgama Bridge 2.4.0, лицензия LGPL-3.0-or-later (`node_modules/@playgama/bridge/LICENSE`) | npm-пакет [@playgama/bridge](https://www.npmjs.com/package/@playgama/bridge) 2.4.0, исходники — https://github.com/Playgama/bridge | `dist/playgama-bridge.js` (копия файла пакета, Vite-плагин в режиме `local`), `dist/assets/playgama-bridge.esm-*.js` (обёртка пакета, 7 КБ) |

`playgama-bridge.js` подключается отдельным файлом, а не вшивается в наш бандл: его можно заменить версией пакета без пересборки игры (условие LGPL).
`npm run check-urls` пропускает этот файл по имени (внутри адреса загрузчиков чужих платформ, `docs/PLAYABLES.md` В.1) и падает, если он отличается от файла пакета.
