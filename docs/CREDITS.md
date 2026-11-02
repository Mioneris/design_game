# Credits

Лицензии внешних файлов в репозитории. Свои ассеты (SVG кодом) здесь не перечисляются.

## Звуки (Ф8b, Р2b, Р2c)

Банк — `src/content/sounds.json`, исходники — `audio/src/<пак>/` (записи, не правятся); рядом с файлами лежит `License.txt` пака
(у Kenney) или `LICENSE.txt` (остальные). Лицензий две:
- **CC0 1.0** (Creative Commons Zero, общественное достояние, ссылка на автора не требуется): Kenney и OpenGameArt ниже;
- **Pixabay Content License** (https://pixabay.com/service/license-summary/: бесплатно, коммерческое использование, без указания автора; это не CC0): музыка, эффекты группы «вещи», монеты, звезда и шторка итога из Pixabay (раздел ниже). Записи `freesound_community` — перенесённые на Pixabay записи с Freesound, лицензия на Pixabay та же.

Скачано: Kenney Interface, Impact, UI, Music Jingles, RPG (`handleCoins2`) — 26.10.2026; OpenGameArt breaking и paper — 28.10.2026;
Р2b, 01.11.2026: новые файлы из паков Interface Sounds, RPG и 100 CC0 SFX с OpenGameArt (`https://opengameart.org/sites/default/files/…`);
у `drop_002`, `drop_003`, `error_006`, `error_008`, `select_002`, `select_004`, `question_004`, `confirmation_001`, `minimize_008` и `handleCoins2` md5 совпал с файлами из этого скачивания.
**Р2c, 02.11.2026**: музыка и 17 эффектов из Pixabay (файлы скачал Ильяс вручную: Pixabay не отдаёт файлы без браузера).
**Р2d, 02.11.2026**: ещё 3 эффекта из Pixabay — монеты, звезда и шторка итога (скачал Ильяс вручную).
Обработка при сборке (`audio/process.json`: вырезка удара, сдвиг высоты, обрезка, fade, пик −3 дБ, склейка петли `scrub`, low-pass у `place.lamp` и `place.clay`) делает из записи новый файл в `dist/audio/`, исходник не меняется.
Синтез кодом в игре не используется (требование Playgama 3.3.2): прежние файлы `audio/src/generated/` и `tools/gen-*.mjs` удалены в Р2b.

### Pixabay (Pixabay Content License)

Файл в `audio/src/pixabay-sfx/` и `audio/src/pixabay-music/` — латинское имя по названию; исходное имя при скачивании и адрес страницы — в `LICENSE.txt` рядом с файлами.

| Название | Автор | Страница | Файл в игре | Где звучит |
| --- | --- | --- | --- | --- |
| Playful Piano | Universfield | https://pixabay.com/music/solo-piano-playful-piano-145694/ | `pixabay-music/playful-piano.mp3` | фоновая музыка, петля 60,5 с (`music`) |
| Pillow Hit | SoundReality | https://pixabay.com/sound-effects/film-special-effects-pillow-hit-154187/ | `pillow-hit.mp3` | мягкая мебель появилась (`place.soft`) |
| book dropped onto carpet | freesound_community | https://pixabay.com/sound-effects/household-book-dropped-onto-carpet-101474/ | `book-dropped-onto-carpet.mp3` | мягкая мебель появилась, два удара (`place.soft`) |
| Light Switch Sound | Alex_Jauk | https://pixabay.com/sound-effects/film-special-effects-light-switch-sound-198508/ | `light-switch-sound.mp3` | лампа появилась, три варианта высоты (`place.lamp`) |
| Placing pot on table | OxidVideos | https://pixabay.com/sound-effects/household-placing-pot-on-table-551277/ | `placing-pot-on-table.mp3` | растения и горшки появились, два варианта высоты (`place.clay`) |
| Pickup and put down Mug on a dish | freesound_community | https://pixabay.com/sound-effects/household-pickup-and-put-down-mug-on-a-dish-98270/ | `pickup-and-put-down-mug-on-a-dish.mp3` | растения и горшки появились (`place.clay`) |
| Curtain | freesound_community | https://pixabay.com/sound-effects/household-curtain-82308/ | `curtain.mp3` | шторы появились (`place.cloth`) |
| heavy cloth rustle | freesound_community | https://pixabay.com/sound-effects/film-special-effects-heavy-cloth-rustle-106346/ | `heavy-cloth-rustle.mp3` | шторы появились, две вырезки (`place.cloth`) |
| Thick Book Placed on a Classroom Desk | arunangshubanerjee | https://pixabay.com/sound-effects/film-special-effects-thick-book-placed-on-a-classroom-desk-330037/ | `thick-book-placed-on-a-classroom-desk.mp3` | пол, стены и остальное появились, два варианта высоты (`place.pattern`) |
| wood falling on carpet | elviszorrilla | https://pixabay.com/sound-effects/film-special-effects-wood-falling-on-carpet-326940/ | `wood-falling-on-carpet.mp3` | пол, стены и остальное появились (`place.pattern`) |
| Soft luxury air whoosh #7 | Sdanezis | https://pixabay.com/sound-effects/film-special-effects-soft-luxury-air-whoosh-7-592507/ | `soft-luxury-air-whoosh-7.mp3` | посылка падает (`parcelFall`) |
| Dropping cardboard box | OxidVideos | https://pixabay.com/sound-effects/dropping-cardboard-box-453026/ | `dropping-cardboard-box.mp3` | посылка ударилась об пол (`parcelThud`) |
| Open package box parcel | freesound_community | https://pixabay.com/sound-effects/film-special-effects-open-package-box-parcel-100334/ | `open-package-box-parcel.mp3` | коробка открылась (`boxOpen`) |
| Boards Fall 3 | AleXZavesa | https://pixabay.com/sound-effects/boards-fall-3-468369/ | `boards-fall-3.mp3` | доски ящика упали (`crateOpen`) |
| tearing-packing-tape | freesound_community | https://pixabay.com/sound-effects/film-special-effects-tearing-packing-tape-103901/ | `tearing-packing-tape.mp3` | скотч сорван (`tapeRip`) |
| Bubble Wrap Pop | freesound_community | https://pixabay.com/sound-effects/film-special-effects-bubble-wrap-pop-87928/ | `bubble-wrap-pop.mp3` | пузырь лопнул, три хлопка из одного файла (`bubblePop`) |
| Unwrapping a Christmas Present | DRAGON-STUDIO | https://pixabay.com/sound-effects/film-special-effects-unwrapping-a-christmas-present-451854/ | `unwrapping-a-christmas-present.mp3` | золотая посылка открылась (`giftOpen`) |
| Soft luxury air whoosh #5 | Sdanezis | https://pixabay.com/sound-effects/film-special-effects-soft-luxury-air-whoosh-5-592509/ | `soft-luxury-air-whoosh-5.mp3` | вещь «въехала» в каталог (`stowed`) |
| Coin Collect (3) | Yodguard | https://pixabay.com/sound-effects/film-special-effects-coin-collect-3-540190/ | `coin-collect-3.mp3` | монета летит в счётчик, первый удар (`coin`); последняя монета легла, вся фраза (`coinEnd`) |
| Achievement Badge Pop Sound #1 | Vadim_Makes_Sound | https://pixabay.com/sound-effects/film-special-effects-achievement-badge-pop-sound-1-547860/ | `achievement-badge-pop-sound-1.mp3` | зажжённая звезда итога, ноты 0 / 300 / 600 центов (`star`) |
| Movement Swipe Whoosh 2 | floraphonic | https://pixabay.com/sound-effects/film-special-effects-movement-swipe-whoosh-2-186576/ | `movement-swipe-whoosh-2.mp3` | шторка «до/после» (`curtain`) |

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
| | | `switch_006` | палец вошёл в область сдачи (`magnet`) |
| | | `maximize_006` | пролёт камеры хаба (`zoom`) |
| | | `select_005` | «Готово» стало активной (`ready`) |
| | | `glass_003` | пятно смыто, искра (`stainDone`) |
| | | `confirmation_002` | клиент рад (`react.happy`) |
| | | `maximize_005` | клиент в восторге (`react.delight`) |
| | | `maximize_004` | ×2 за рекламу, премиум получен (`bonus`) |
| Impact Sounds 1.0 | https://kenney.nl/assets/impact-sounds | `impactSoft_medium_001`, `_003` | мусор положен (`put`) |
| RPG Audio (= 50 RPG sound effects) | https://kenney.nl/assets/rpg-audio (также https://opengameart.org/content/50-rpg-sound-effects) | `handleCoins2` | покупка в каталоге, ниже на 150 центов (`buy`) |
| | | `cloth1`, `cloth3` | петля кисти на пятне, склейка двух записей (`scrub`) |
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
