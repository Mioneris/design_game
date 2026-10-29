# Credits

Лицензии внешних файлов в репозитории. Свои ассеты (SVG кодом) здесь не перечисляются.

## Звуки (Ф8b)

Банк — `src/content/sounds.json`, исходники — `audio/src/<пак>/`; рядом с файлами лежит `License.txt` пака (у Kenney)
или `LICENSE.txt` (остальные). Все файлы — CC0 1.0 (Creative Commons Zero, общественное достояние, ссылка на автора
не требуется). Скачано 26.10.2026. Файлы Kenney не менялись.

### Kenney ([kenney.nl](https://kenney.nl), CC0)

| Пак | Страница | Файлы в игре | Где звучит |
| --- | --- | --- | --- |
| Interface Sounds 1.0 | https://kenney.nl/assets/interface-sounds | `drop_002`, `drop_003` | мусор взят пальцем (`pick`) |
| | | `minimize_008` | мусор улетел, взмах (`fling`) |
| | | `select_002` | тап по вкладке зоны, кнопке (`tap`) |
| | | `select_004` | заказ закончен, «Готово» (`confirm`) |
| | | `error_008` | тап по закрытой карточке (`nope`) |
| | | `error_006` | клиент недоволен (`react.unhappy`) |
| | | `question_004` | клиент сомневается (`react.doubt`) |
| | | `confirmation_001` | шаг обучения выполнен (`tutorialStep`) |
| Impact Sounds 1.0 | https://kenney.nl/assets/impact-sounds | `impactSoft_medium_001`, `_003`, `_004` | мусор положен, диван и ковёр поставлены (`put`, `place.soft`) |
| | | `impactWood_medium_000`, `_002`, `_004` | растения поставлены (`place.clay`) |
| RPG Audio | https://kenney.nl/assets/rpg-audio | `cloth2`, `cloth3` | шторы поставлены (`place.cloth`) |
| | | `handleCoins2` | последняя монета легла в счётчик (`coinEnd`); покупка в каталоге, звук кассы, ниже на 150 центов (`buy`, Ф11b) |
| UI Audio | https://kenney.nl/assets/ui-audio | `click1` | кнопки «+» и «−» камеры (`zoomClick`) |
| | | `click2`, `rollover2` | свет поставлен, щелчок лампы (`place.lamp`) |
| Digital Audio | https://kenney.nl/assets/digital-audio | `phaserUp7` | пятно смыто, искра (`stainDone`) |
| | | `twoTone1` | клиент рад (`react.happy`) |
| | | `powerUp8` | клиент в восторге (`react.delight`) |
| | | `powerUp12` | ×2 за рекламу, премиум получен (`bonus`) |
| Music Jingles | https://kenney.nl/assets/music-jingles | `jingles_PIZZI02` | комната убрана, фанфара (`roomClean`) |
| | | `jingles_STEEL02` | дом открыт, большая фанфара (`houseDone`) |

### OpenGameArt (CC0), Ф10.7b

Скачано 28.10.2026. Файлы не менялись, кроме перекодирования MP3 → Ogg (ffmpeg, q5) у бумаги.

| Пак | Автор | Страница | Файлы в игре | Где звучит |
| --- | --- | --- | --- | --- |
| 75 CC0 breaking / falling / hit sfx | rubberduck | https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx | `bfh1_glass_breaking_02`, `_05`, `bfh1_rock_breaking_03` | плитка лопается (`tileBreak`) |
| | | | `bfh1_wood_breaking_01`, `_02`, `_04` | секция пола отрывается (`boardSnap`) |
| Various Paper Sound Effects | luckius | https://opengameart.org/content/various-paper-sound-effects | `paper_ripped_-_1` (в игре `paper_ripped_1.ogg`) | обои отрываются (`paperTear`) |

### Музыка (OpenGameArt, CC0)

| Трек | Автор | Страница | Файл в игре |
| --- | --- | --- | --- |
| Calm Loop (19 с, петля) | wipics | https://opengameart.org/content/calm-loop | `audio/src/oga-calm-loop/calm-loop.ogg` |

Оригинал — MP3 (19,38 с: 32 удара по 0,6 с, в конце обрезан первый удар следующего круга и ~0,16 с тишины). В репозитории звук, перекодированный в Ogg Vorbis (q3) и свёрнутый в бесшовную петлю 19,19 с скриптом `tools/make-music-loop.mjs`: оборванный конец, который уже начинает следующий круг, подмешан в начало на 57 мс (equal power), тишина убрана, пик 0,89. Больше ничего не менялось. Лицензия на
странице трека — CC0; пометка с источником лежит рядом (`LICENSE.txt`).

### Синтезированные (свои, CC0)

`audio/src/generated/*.ogg` делает `tools/gen-sfx.mjs` из шума и синусов, чужих сэмплов нет: `magnet`, `zoom`, `curtain`,
`scrub` (петля кисти), `crumple-1`, `crumple-2` (хруст бумаги), `pattern-1`, `pattern-2` (смена узора), `tick` (монеты),
`star-note` (звезда), `ping` («Готово» стало активной); Ф11b: `tape-rip` (скотч), `box-open` (коробка), `roll-out` (рулон),
`wrap-rub` (плёнка), `bubble-pop-1…3` (пузыри), `parcel-fall` (свист падения), `parcel-thud` (удар), `stowed` (предмет
«въехал» в каталог). Отдаются в общественное достояние под CC0 1.0, как весь банк.
Freesound не использован: оригиналы без аккаунта не скачать, замену подобрали синтезом.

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
