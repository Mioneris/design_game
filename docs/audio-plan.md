# План замены звука (Р2a)

Файл штаба `docs/audio-plan.md`. Создан 01.11.2026 в фазе Р2a. **Источник правды для Р2b**: Claude Code берёт файлы и адреса отсюда, лицензии вносит в `docs/CREDITS.md`. Правка штабом, Claude Code только читает (T19).

Замеры сделаны штабом 01.11.2026 по скачанным файлам (ffmpeg → 44,1 кГц, моно): центроид по среднему спектру (окно 4096, Hann), пик файла (декодер даёт до +3 дБ у Kenney: файлы нормализованы без запаса, громкость регулирует `volume` в `sounds.json`), эффективная длительность. Для `place.*` и музыки замер повторяет `tools/check-audio.mjs` (размеры окон, пороги те же).

## 1. Итог

- В банке 43 ключа, из них **35 файлов `generated`** (синтез кодом, нарушают 3.3.2, `docs/PLAYABLES.md` В.4): `audio/src/generated/` содержит 35 `.ogg` и `LICENSE.txt` (в `PLAYABLES.md` В.4 «36 файлов» включает лицензию). Все 35 получили замену из записей CC0.
- Дополнительно **4 файла Kenney Digital Audio** (`phaserUp7`, `twoTone1`, `powerUp8`, `powerUp12`) помечены ❓ и **тоже заменены** (п. 3.4): пак «digital» сделан синтезатором звуков, страница не подтверждает запись или аудиоредактор; замена стоит четыре файла и убирает вопрос у модерации.
- Остальные записи (Kenney Interface, Impact, RPG, UI, Jingles; OpenGameArt rubberduck и luckius) остаются как есть.
- Музыка: **Ильяс выбрал Aurora** (CC0, OpenGameArt, 80 с, петля). Решение внесено в `docs/TZ.md`.
- Все файлы скачивались, проверялись и измерялись. Новые Kenney-файлы берутся из **тех же паков**: пак Interface Sounds и RPG на OpenGameArt побайтно совпадают с файлами в репо (`drop_002.ogg`, `handleCoins2.ogg`: md5 равны). **`kenney.nl` из окружения штаба закрыт (403)**, поэтому адреса для скачивания даны с OpenGameArt; Р2b ходит туда же.
- Ограничение выбора: нужных записей хватило в CC0-паках. Freesound не использован (оригиналы без аккаунта не скачать), FreePD закрыт (17 лет, сайт выключен), Pixabay не нужен.

## 2. Инвентаризация банка (2a.1)

Столбцы: источник, событие, длительность, центроид, пик файла. **generated ⛔** — подлежит замене. Громкость — `volume` из `src/content/sounds.json`. Файлы с одним ключом и несколькими вариантами — по строке на вариант.

| Событие (ключ) | Что | Источник | Файл | Длит., с | Центроид, Гц | Пик файла, дБ | Громкость в банке |
|---|---|---|---|---|---|---|---|
| `pick` | мусор взят пальцем | Kenney Interface | `kenney-interface-sounds/drop_002.ogg` | 0.19 | 403 | 2.0 | 0.35 |
| `pick` | мусор взят пальцем | Kenney Interface | `kenney-interface-sounds/drop_003.ogg` | 0.19 | 365 | 1.9 | 0.35 |
| `magnet` | палец вошёл в область сдачи | **generated ⛔** | `generated/magnet.ogg` | 0.22 | 272 | -3.1 | 0.12 |
| `put` | мусор положен; незажжённая звезда | Kenney Impact | `kenney-impact-sounds/impactSoft_medium_001.ogg` | 0.18 | 74 | 2.1 | 0.25 |
| `put` | мусор положен; незажжённая звезда | Kenney Impact | `kenney-impact-sounds/impactSoft_medium_003.ogg` | 0.14 | 52 | 2.1 | 0.25 |
| `tileBreak` | плитка лопается | OpenGameArt (rubberduck) | `oga-breaking-sfx/bfh1_glass_breaking_02.ogg` | 0.39 | 5846 | -0.3 | 0.6 |
| `tileBreak` | плитка лопается | OpenGameArt (rubberduck) | `oga-breaking-sfx/bfh1_glass_breaking_05.ogg` | 0.44 | 7499 | 1.1 | 0.6 |
| `tileBreak` | плитка лопается | OpenGameArt (rubberduck) | `oga-breaking-sfx/bfh1_rock_breaking_03.ogg` | 0.46 | 4912 | 0.6 | 0.6 |
| `paperTear` | обои отрываются | OpenGameArt (luckius) | `oga-paper-sounds/paper_ripped_1.ogg` | 0.50 | 2513 | -5.8 | 0.9 |
| `boardSnap` | секция пола отрывается | OpenGameArt (rubberduck) | `oga-breaking-sfx/bfh1_wood_breaking_01.ogg` | 0.30 | 5175 | 2.0 | 0.8 |
| `boardSnap` | секция пола отрывается | OpenGameArt (rubberduck) | `oga-breaking-sfx/bfh1_wood_breaking_02.ogg` | 0.25 | 5969 | -2.8 | 0.8 |
| `boardSnap` | секция пола отрывается | OpenGameArt (rubberduck) | `oga-breaking-sfx/bfh1_wood_breaking_04.ogg` | 0.32 | 3534 | 1.3 | 0.8 |
| `fling` | мусор улетел, взмах | Kenney Interface | `kenney-interface-sounds/minimize_008.ogg` | 0.23 | 305 | -0.9 | 0.2 |
| `trashDone` | мусор улетел, хруст бумаги | **generated ⛔** | `generated/crumple-1.ogg` | 0.42 | 2965 | -3.3 | 1 |
| `trashDone` | мусор улетел, хруст бумаги | **generated ⛔** | `generated/crumple-2.ogg` | 0.42 | 4229 | -3.6 | 1 |
| `scrub` | кисть на пятне (петля) | **generated ⛔** | `generated/scrub.ogg` | 1.00 | 595 | -3.3 | 0.18 |
| `stainDone` | пятно смыто, искра | Kenney Digital ❓ | `kenney-digital-audio/phaserUp7.ogg` | 0.36 | 883 | -2.0 | 0.24 |
| `roomClean` | комната убрана, фанфара | Kenney Jingles | `kenney-music-jingles/jingles_PIZZI02.ogg` | 0.96 | 407 | -0.9 | 0.31 |
| `zoom` | пролёт камеры хаба, панорама улицы | **generated ⛔** | `generated/zoom.ogg` | 0.57 | 1234 | -3.3 | 0.35 |
| `curtain` | шторка итога | **generated ⛔** | `generated/curtain.ogg` | 1.40 | 1865 | -3.4 | 0.5 |
| `star` | зажжённая звезда итога (ноты 0 / 300 / 600 центов) | **generated ⛔** | `generated/star-note.ogg` | 0.70 | 893 | -3.0 | 0.44 |
| `coin` | монета летит в счётчик | **generated ⛔** | `generated/tick.ogg` | 0.16 | 1981 | -2.9 | 0.3 |
| `coinEnd` | последняя монета легла | Kenney RPG | `kenney-rpg-audio/handleCoins2.ogg` | 0.34 | 5111 | -9.0 | 1 |
| `bonus` | ×2 за рекламу, премиум получен | Kenney Digital ❓ | `kenney-digital-audio/powerUp12.ogg` | 0.86 | 2121 | -0.5 | 0.28 |
| `houseDone` | дом открыт, большая фанфара | Kenney Jingles | `kenney-music-jingles/jingles_STEEL02.ogg` | 1.39 | 692 | 2.2 | 0.44 |
| `tap` | тап по вкладке зоны, кнопке | Kenney Interface | `kenney-interface-sounds/select_002.ogg` | 0.04 | 1158 | 2.0 | 0.22 |
| `nope` | тап по закрытой карточке | Kenney Interface | `kenney-interface-sounds/error_008.ogg` | 0.14 | 542 | -1.0 | 0.54 |
| `place.soft` | вещь появилась: мягкая мебель | **generated ⛔** | `generated/place-soft-1.ogg` | 0.22 | 141 | -2.9 | 0.229 |
| `place.soft` | вещь появилась: мягкая мебель | **generated ⛔** | `generated/place-soft-2.ogg` | 0.22 | 177 | -3.3 | 0.229 |
| `place.soft` | вещь появилась: мягкая мебель | **generated ⛔** | `generated/place-soft-3.ogg` | 0.22 | 129 | -3.1 | 0.229 |
| `place.lamp` | вещь появилась: лампа | **generated ⛔** | `generated/place-lamp-1.ogg` | 0.23 | 276 | -3.1 | 0.223 |
| `place.lamp` | вещь появилась: лампа | **generated ⛔** | `generated/place-lamp-2.ogg` | 0.23 | 301 | -3.0 | 0.223 |
| `place.lamp` | вещь появилась: лампа | **generated ⛔** | `generated/place-lamp-3.ogg` | 0.23 | 254 | -3.0 | 0.223 |
| `place.clay` | вещь появилась: растения, горшки | **generated ⛔** | `generated/place-clay-1.ogg` | 0.20 | 148 | -3.2 | 0.234 |
| `place.clay` | вещь появилась: растения, горшки | **generated ⛔** | `generated/place-clay-2.ogg` | 0.20 | 163 | -3.2 | 0.234 |
| `place.clay` | вещь появилась: растения, горшки | **generated ⛔** | `generated/place-clay-3.ogg` | 0.20 | 137 | -3.2 | 0.234 |
| `place.cloth` | вещь появилась: шторы | **generated ⛔** | `generated/place-cloth-1.ogg` | 0.23 | 558 | -3.2 | 0.223 |
| `place.cloth` | вещь появилась: шторы | **generated ⛔** | `generated/place-cloth-2.ogg` | 0.23 | 594 | -3.1 | 0.223 |
| `place.cloth` | вещь появилась: шторы | **generated ⛔** | `generated/place-cloth-3.ogg` | 0.23 | 543 | -3.2 | 0.223 |
| `place.pattern` | вещь появилась: пол, стены и остальное | **generated ⛔** | `generated/place-pattern-1.ogg` | 0.23 | 368 | -3.2 | 0.201 |
| `place.pattern` | вещь появилась: пол, стены и остальное | **generated ⛔** | `generated/place-pattern-2.ogg` | 0.23 | 394 | -3.1 | 0.201 |
| `place.pattern` | вещь появилась: пол, стены и остальное | **generated ⛔** | `generated/place-pattern-3.ogg` | 0.23 | 287 | -3.4 | 0.201 |
| `react.happy` | клиент рад | Kenney Digital ❓ | `kenney-digital-audio/twoTone1.ogg` | 0.72 | 372 | -1.1 | 0.24 |
| `react.delight` | клиент в восторге | Kenney Digital ❓ | `kenney-digital-audio/powerUp8.ogg` | 0.60 | 3169 | -0.9 | 0.28 |
| `react.doubt` | клиент сомневается | Kenney Interface | `kenney-interface-sounds/question_004.ogg` | 0.33 | 490 | -0.9 | 0.13 |
| `react.unhappy` | клиент недоволен | Kenney Interface | `kenney-interface-sounds/error_006.ogg` | 0.50 | 161 | -0.8 | 0.41 |
| `ready` | «Готово» стало активной | **generated ⛔** | `generated/ping.ogg` | 0.34 | 1019 | -3.2 | 0.25 |
| `confirm` | тап «Готово», заказ закончен | Kenney Interface | `kenney-interface-sounds/select_004.ogg` | 0.38 | 2721 | -0.7 | 0.46 |
| `zoomClick` | кнопки «+» и «−» камеры | Kenney UI | `kenney-ui-audio/click1.ogg` | 0.09 | 1132 | 0.0 | 0.5 |
| `tutorialStep` | шаг обучения выполнен | Kenney Interface | `kenney-interface-sounds/confirmation_001.ogg` | 0.29 | 742 | -0.9 | 0.21 |
| `music` | фоновый трек (петля, шина music) | **generated ⛔** | `generated/calm-music.ogg` | 76.80 | 360 | -6.6 | 0.215 |
| `buy` | покупка в каталоге (тот же файл, что coinEnd, −150 центов) | Kenney RPG | `kenney-rpg-audio/handleCoins2.ogg` | 0.34 | 5111 | -9.0 | 1 |
| `parcelFall` | посылка падает | **generated ⛔** | `generated/parcel-fall.ogg` | 0.70 | 470 | -3.3 | 0.21 |
| `parcelThud` | посылка ударилась об пол | **generated ⛔** | `generated/parcel-thud.ogg` | 0.35 | 43 | -3.1 | 0.27 |
| `tapeRip` | скотч сорван | **generated ⛔** | `generated/tape-rip.ogg` | 0.40 | 4233 | -2.8 | 0.34 |
| `giftOpen` | золотая посылка рекламного подарка открылась | **generated ⛔** | `generated/gift-open.ogg` | 1.10 | 2341 | -3.2 | 0.4 |
| `boxOpen` | коробка открылась | **generated ⛔** | `generated/box-open.ogg` | 0.32 | 217 | -2.9 | 0.32 |
| `crateOpen` | доски ящика упали | **generated ⛔** | `generated/crate-open.ogg` | 0.45 | 129 | -3.3 | 0.6 |
| `bubblePop` | пузырь лопнул | **generated ⛔** | `generated/bubble-pop-1.ogg` | 0.14 | 514 | -3.2 | 0.5 |
| `bubblePop` | пузырь лопнул | **generated ⛔** | `generated/bubble-pop-2.ogg` | 0.14 | 646 | -2.8 | 0.5 |
| `bubblePop` | пузырь лопнул | **generated ⛔** | `generated/bubble-pop-3.ogg` | 0.14 | 754 | -2.5 | 0.5 |
| `stowed` | распакованная вещь «въехала» в каталог | **generated ⛔** | `generated/stowed.ogg` | 0.70 | 1554 | -3.1 | 0.39 |

Файлы вне банка в `audio/src/` не лежат (проверено: каждый `.ogg` из `audio/src/` используется).

## 3. Источники (2a.3), все проверены по страницам и скачаны

| Сокр. | Пак | Автор | Страница | Лицензия | Что проверено |
|---|---|---|---|---|---|
| IF | Interface Sounds 1.0 | Kenney | https://opengameart.org/content/interface-sounds (также https://kenney.nl/assets/interface-sounds) | CC0 1.0, `License.txt` в zip | страница OGA, zip `kenney_interfaceSounds.zip` (100 `.ogg`); md5 файлов совпадает с репо |
| RPG | 50 RPG sound effects (= Kenney RPG Audio) | Kenney | https://opengameart.org/content/50-rpg-sound-effects (также https://kenney.nl/assets/rpg-audio) | CC0 1.0, `license.txt` в zip | zip `RPGsounds_Kenney.zip`; md5 файлов совпадает с репо |
| RB | 100 CC0 SFX | rubberduck | https://opengameart.org/content/100-cc0-sfx | CC0 (страница), записано на телефон Android (как сказано в описании) | zip `100-CC0-SFX_0.zip`; тот же автор, что у `oga-breaking-sfx` (уже в `CREDITS.md`) |
| MUSIC | Aurora | Cal McEachern (аккаунт Dani_Swordfish) | https://opengameart.org/content/aurora-0 | CC0 (страница); автор просит упомянуть, не обязательно | скачан `aurora.mp3` (2,0 МБ), замер ниже |

Файлы для скачивания лежат по адресам вида `https://opengameart.org/sites/default/files/<имя из zip>`. Для паков IF, RPG, RB качай zip: `kenney_interfaceSounds.zip`, `RPGsounds_Kenney.zip`, `100-CC0-SFX_0.zip` (адрес корня `https://opengameart.org/sites/default/files/`). Музыка: `https://opengameart.org/sites/default/files/aurora.mp3`.

## 4. Музыка (2a.3, 2a.4)

Кандидаты (все CC0, OpenGameArt, скачаны и измерены по критериям `check-audio` для музыки: 60–90 с, центроид < 2 кГц, пик ≤ −6 дБ, пик минус RMS в окне 50 мс ≤ 12 дБ, стык):

| Трек | Автор | Страница | Длит., с | Центроид, Гц | Пик, дБ | Пик−RMS 50 мс, дБ | Стык |
|---|---|---|---|---|---|---|---|
| **Aurora ✅ выбрана Ильясом** | Cal McEachern (Dani_Swordfish) | https://opengameart.org/content/aurora-0 | 80,0 | 465 | −4,5 | 13,6 | петля; скачок на стыке 0,016 при обычном шаге 0,091 ✅ |
| Contemplation | Pro Sensory | https://opengameart.org/content/contemplation-0 | 120,1 | 411 | −11,2 | 11,9 | плавный вход и затухание, нужен кроссфейд |
| Serenade Guitar | Pro Sensory | https://opengameart.org/content/serenade-guitar | 129,4 | 412 | +2,4 | 13,7 | затухает в конце |

Проверено дополнительно и отброшено: Heavenly Loop (34 с), Ambient Relaxing Loop (24,5 с), JRPG Piano (25 с), Sherwood (35 с, пик +9 дБ), Calm1 (46 с), Cakeflaps Good Morning (три лицензии на странице, `CC-BY` рядом с `CC0`), In the Lobby (105 с, пик +2 дБ, жанр lo-fi с ритмом, на слух не проверен), «A cup of tea» (169 с, нет петли).

**Решение Ильяса (01.11.2026): Aurora.** Что делает Р2b:
- Перекодировать `aurora.mp3` → Ogg (q5) и M4A, как сейчас. Это запись, правку лицензии не требует.
- Громкость: пик файла −4,5 дБ → снизить до **−6 дБ или ниже** (−1,5 дБ и больше, `volume` в `sounds.json` остаётся ниже эффектов, как сейчас 0,215; пересчитать по замеру).
- Пик−RMS в окне 50 мс: **13,6 дБ при пороге 12**; превышают 26 окон из 1599 (1,6 %), худшее 13,6 дБ. Это щипки нот, а не щелчки. Штаб **разрешает порог 14 дБ для записанной музыки** (причина: порог 12 писался под синтез; записанный трек мягче по центроиду 465 Гц и по плотности). Р2b меняет порог в `tools/check-audio.mjs`, причину пишет в отчёт. Альтернатива, если Ильясу покажется резким: мягкий `alimiter` при кодировании.
- Длительность 80 с входит в 60–90 с, `loopSeconds` = 80,0 (проверить точную длину после кодирования, декодер добавляет тишину).
- Стык проверить скриптом `check-audio` и отдельно для M4A (в 12.12 был непроверен, `docs/PLAN.md`).
- `docs/CREDITS.md`: строка Aurora с адресом страницы, автором Cal McEachern и CC0; благодарность автору приветствуется, но не обязательна.

## 5. Замена эффектов (2a.1, 2a.4)

### 5.1 События вне `place.*`

Столбцы замеров — по исходному файлу пака (до обрезки). Запасной — если на слух или по `check-audio` новый не подойдёт.

| Ключ | Новый файл | Пак | Длит., с | Центроид, Гц | Пик, дБ | Запасной | Примечание |
|---|---|---|---|---|---|---|---|
| `magnet` | `switch_006.ogg` | Kenney Interface Sounds | 0.61 | 324 | -1.9 | IF `switch_003` | тихий «магнит»; было generated `magnet` |
| `trashDone` | `paper_01.ogg` | rubberduck, 100 CC0 SFX | 0.42 | 4047 | -5.8 | RB `paper_02` | хруст бумаги, 2 варианта; было `crumple-1/2` |
| `trashDone` | `paper_04.ogg` | rubberduck, 100 CC0 SFX | 0.61 | 5923 | -7.7 | RB `paper_02` | хруст бумаги, 2 варианта; было `crumple-1/2` |
| `scrub` | `cloth1.ogg` | Kenney RPG Audio (50 RPG sound effects) | 0.66 | 443 | -1.0 | IF `scroll_002` | петля 1,0 с: склейка двух записей с кроссфейдом 80 мс; было `scrub` |
| `scrub` | `cloth3.ogg` | Kenney RPG Audio (50 RPG sound effects) | 0.48 | 332 | -8.7 | IF `scroll_002` | петля 1,0 с: склейка двух записей с кроссфейдом 80 мс; было `scrub` |
| `zoom` | `maximize_006.ogg` | Kenney Interface Sounds | 0.38 | 348 | -0.9 | IF `maximize_008` | мягкий свуш; было `zoom` |
| `curtain` | `scroll_003.ogg` | Kenney Interface Sounds | 1.0 | 1449 | -0.9 | IF `scroll_002` | широкий свуш, fade-in 120 мс; было `curtain` |
| `star` | `glass_001.ogg` | Kenney Interface Sounds | 0.28 | 1928 | -1.0 | IF `glass_002` | одна нота, играется на 0 / 300 / 600 центов; было `star-note` |
| `coin` | `pluck_002.ogg` | Kenney Interface Sounds | 0.16 | 1694 | 2.5 | IF `pluck_001` | тик монеты; было `tick` |
| `ready` | `select_005.ogg` | Kenney Interface Sounds | 0.38 | 1715 | -1.3 | IF `confirmation_001` | «Готово» стало активной; было `ping` |
| `tapeRip` | `scratch_004.ogg` | Kenney Interface Sounds | 0.33 | 4306 | -1.0 | IF `scratch_005` | скотч; было `tape-rip` |
| `boxOpen` | `wooded_box_open.ogg` | rubberduck, 100 CC0 SFX | 0.37 | 572 | 2.6 | RPG `bookClose` | коробка; было `box-open` |
| `crateOpen` | `slam_03.ogg` | rubberduck, 100 CC0 SFX | 0.56 | 577 | 0.6 | RPG `doorClose_4` | доски ящика, обрезать до 0,45 с; было `crate-open` |
| `bubblePop` | `plop_01.ogg` | rubberduck, 100 CC0 SFX | 0.3 | 1480 | 3.1 | IF `glass_002` | пузырь, 3 варианта; было `bubble-pop-1…3` |
| `bubblePop` | `plop_02.ogg` | rubberduck, 100 CC0 SFX | 0.36 | 1066 | 3.2 | IF `glass_002` | пузырь, 3 варианта; было `bubble-pop-1…3` |
| `bubblePop` | `drop_004.ogg` | Kenney Interface Sounds | 0.28 | 1203 | 2.1 | IF `glass_002` | пузырь, 3 варианта; было `bubble-pop-1…3` |
| `parcelFall` | `minimize_006.ogg` | Kenney Interface Sounds | 0.38 | 356 | -1.0 | RB `weird_05` | падение посылки; было `parcel-fall` |
| `parcelThud` | `weird_04.ogg` | rubberduck, 100 CC0 SFX | 1.07 | 157 | 3.1 | файл `kenney-impact-sounds/impactSoft_medium_003` (уже в репо) | низкий удар, обрезать до 0,35 с; было `parcel-thud` |
| `giftOpen` | `bell_01.ogg` | rubberduck, 100 CC0 SFX | 1.3 | 5919 | 3.0 | IF `glass_004` | блеск при открытии, обрезать до 1,1 с; было `gift-open` |
| `stowed` | `confirmation_004.ogg` | Kenney Interface Sounds | 0.49 | 1210 | -0.9 | IF `confirmation_003` | «въехал» в каталог; было `stowed` |
| `stainDone` | `glass_003.ogg` | Kenney Interface Sounds | 0.12 | 1833 | -0.9 | IF `glass_006` | искра; замена Digital (phaserUp7) |
| `react.happy` | `confirmation_002.ogg` | Kenney Interface Sounds | 0.54 | 2558 | -1.0 | IF `confirmation_004` | рад; замена Digital (twoTone1) |
| `react.delight` | `maximize_005.ogg` | Kenney Interface Sounds | 0.53 | 4902 | -0.9 | IF `confirmation_003` | восторг; замена Digital (powerUp8) |
| `bonus` | `maximize_004.ogg` | Kenney Interface Sounds | 0.42 | 4505 | -0.9 | IF `confirmation_003` | ×2 за рекламу, премиум; замена Digital (powerUp12) |

Обработка при кодировании (как редактором, `ffmpeg` в сборке): обрезка хвоста тишины; fade-in/out 5–10 мс там, где в таблице стоит «fade»; нормализация пика до −3 дБ; остальное — `volume` в `sounds.json`. Скорость и высоту файлов не менять, кроме `detune`/`pitchSpread` игры (уже есть). Звук `scrub` — склейка двух записей `cloth1` + `cloth3`: после склейки проверить стык скриптом (скачок не больше обычного шага), иначе взять запасной `scroll_002`.

### 5.2 Постановка вещи (`place.*`), критерии 12.12

Критерии: 120–250 мс, атака ≥ 8–10 мс, центроид < 1,5 кГц, почти нет энергии выше 4 кГц, нет резонансного пика выше 1 кГц (≤ 12 дБ), пик ≤ −3 дБ. Рецепт: обрезать до ≤ 250 мс, fade-in 10 мс, fade-out 70 мс, нормализовать до −3 дБ. **Все 15 вариантов (по 3 на класс) проходят по замеру после такой обработки** (скрипт штаба повторяет `check-audio.mjs`):

| Ключ | Новый файл | Пак | После обработки: длит., мс | Центроид, Гц | >4 кГц, % | Резонанс, дБ | Атака, мс |
|---|---|---|---|---|---|---|---|
| `place.soft` | `dropLeather.ogg` | Kenney RPG Audio (50 RPG sound effects) | 250 | 448 | 2.5 | 5.6 | 124.2 |
| `place.soft` | `bookPlace2.ogg` | Kenney RPG Audio (50 RPG sound effects) | 250 | 979 | 2.9 | 6.1 | 49.4 |
| `place.soft` | `hit_04.ogg` | rubberduck, 100 CC0 SFX | 250 | 748 | 0.1 | 7.9 | 29.9 |
| `place.lamp` | `switch_006.ogg` | Kenney Interface Sounds | 250 | 325 | 1.1 | 11.0 | 109.3 |
| `place.lamp` | `switch_007.ogg` | Kenney Interface Sounds | 250 | 825 | 0.3 | 11.0 | 107.8 |
| `place.lamp` | `metal_07.ogg` | rubberduck, 100 CC0 SFX | 250 | 521 | 0.5 | 6.1 | 10.5 |
| `place.clay` | `wooden_01.ogg` | rubberduck, 100 CC0 SFX | 250 | 373 | 0.0 | 5.4 | 10.5 |
| `place.clay` | `hit_03.ogg` | rubberduck, 100 CC0 SFX | 250 | 920 | 0.4 | 9.8 | 9.0 |
| `place.clay` | `pot_01.ogg` | rubberduck, 100 CC0 SFX | 250 | 523 | 0.1 | 9.6 | 104.8 |
| `place.cloth` | `cloth1.ogg` | Kenney RPG Audio (50 RPG sound effects) | 250 | 366 | 1.2 | 4.9 | 55.4 |
| `place.cloth` | `cloth2.ogg` | Kenney RPG Audio (50 RPG sound effects) | 250 | 628 | 1.5 | 6.6 | 59.9 |
| `place.cloth` | `cloth3.ogg` | Kenney RPG Audio (50 RPG sound effects) | 250 | 384 | 0.9 | 4.6 | 154.1 |
| `place.pattern` | `plop_02.ogg` | rubberduck, 100 CC0 SFX | 250 | 1054 | 1.2 | 9.7 | 47.9 |
| `place.pattern` | `maximize_009.ogg` | Kenney Interface Sounds | 222 | 1281 | 0.0 | 6.3 | 23.9 |
| `place.pattern` | `minimize_009.ogg` | Kenney Interface Sounds | 195 | 1356 | 0.0 | 7.7 | 71.8 |

Ограничения по классам: `place.soft` (диван, ковёр, кровать) — кожа и книга, не удар по дереву; `place.lamp` — щелчок выключателя, не звон; `place.clay` — глухой деревянный и керамический стук; `place.cloth` — шторы, шорох ткани; `place.pattern` (пол, стены, шкафы, стол, шкаф, ванна, раковина) — мягкий «плоп» и свуш. Запасные при провале проверки: `RPG bookPlace1` (soft; >4 кГц 5,3 %, поэтому только запас), `IF select_006` (lamp), `RPG cloth4` (cloth).

Громкость `place.*` остаётся ниже `parcelThud`, как проверяет `check-audio`. Внутри `place.*` файлы у разных классов не повторяются. Один исходный файл стоит под двумя ключами в трёх случаях: `switch_006` (`magnet` и `place.lamp`), `cloth1` и `cloth3` (`scrub` и `place.cloth`), `plop_02` (`bubblePop` и `place.pattern`). Это допустимо: у ключей разная обработка (обрезка, fade, громкость, `scrub` — склейка) и разные события, а `coinEnd` и `buy` уже делят `handleCoins2`. Если на слух два события окажутся слишком похожи, меняется запасной файл в таблице 5.1 (правка штаба).

## 6. Итоговая таблица «событие → файл → лицензия» (для Р2b и `CREDITS.md`)

Оставшиеся записи без изменений (лицензия и страница уже в `docs/CREDITS.md`):

| Ключ | Файл | Пак | Лицензия |
|---|---|---|---|
| `pick` | `drop_002`, `drop_003` | Kenney Interface Sounds | CC0 |
| `fling` | `minimize_008` | Kenney Interface Sounds | CC0 |
| `tap` | `select_002` | Kenney Interface Sounds | CC0 |
| `confirm` | `select_004` | Kenney Interface Sounds | CC0 |
| `nope` | `error_008` | Kenney Interface Sounds | CC0 |
| `react.unhappy` | `error_006` | Kenney Interface Sounds | CC0 |
| `react.doubt` | `question_004` | Kenney Interface Sounds | CC0 |
| `tutorialStep` | `confirmation_001` | Kenney Interface Sounds | CC0 |
| `put` | `impactSoft_medium_001`, `_003` | Kenney Impact Sounds | CC0 |
| `coinEnd`, `buy` | `handleCoins2` | Kenney RPG Audio | CC0 |
| `zoomClick` | `click1` | Kenney UI Audio | CC0 |
| `roomClean` | `jingles_PIZZI02` | Kenney Music Jingles | CC0 |
| `houseDone` | `jingles_STEEL02` | Kenney Music Jingles | CC0 |
| `tileBreak` | `bfh1_glass_breaking_02`, `_05`, `bfh1_rock_breaking_03` | OpenGameArt, rubberduck | CC0 |
| `boardSnap` | `bfh1_wood_breaking_01`, `_02`, `_04` | OpenGameArt, rubberduck | CC0 |
| `paperTear` | `paper_ripped_1` | OpenGameArt, luckius | CC0 |

Заменяемое (п. 4 и 5): 35 `generated` + 4 Digital → файлы из Interface, RPG, RB и Aurora. После Р2b в `audio/src/` лежат паки: `kenney-interface-sounds`, `kenney-rpg-audio`, `kenney-impact-sounds`, `kenney-ui-audio`, `kenney-music-jingles`, `oga-breaking-sfx`, `oga-paper-sounds`, новые `oga-sfx-100` (RB) и `oga-music-aurora`; папки `generated` и `kenney-digital-audio` удаляются.

## 7. Риски и открытое

1. **Качество на слух** эффектов Ильяс не проверяет (решение штаба); штаб проверил критерии по замеру. Если «магнит», «скотч», «пузырь» или «ящик» окажутся не к месту, запасной файл в таблице 5.1. Кроме метрик, ничего не гарантировано: тембр записей не прослушан.
2. **`scrub` из склейки** двух записей ткани может звучать как повтор. Запасной `scroll_002`. Если и он плох, `sound-map.ts` не менять, вопрос в штаб.
3. **Kenney Interface Sounds и Jingles** формально «созданы Kenney», способ создания страницей не подтверждён (как у Digital). Платформа требует «записан или сделан в аудиоредакторе» и допускает инструменты генерации как источник; Playgama это принимает (`PLAYABLES.md` В.4). Риск оставлен: 9 файлов Interface и 2 Jingles уже в игре. Если модерация потребует, замена — отдельная фаза.
4. **Aurora**: автор просит ссылку на то, что сделано с его работой, это не обязательно. Предложение: упомянуть в `CREDITS.md` и в описании игры (Р4a решает).
5. **Скачивание**: `kenney.nl` недоступен из окружения штаба (403). Если OpenGameArt недоступен Claude Code, остановиться и сообщить штабу: источники подменять нельзя.
6. **Порог пик−RMS 14 дБ** для записанной музыки — отступление от 12.12, зафиксировано в п. 4.

## 8. Что проверяет штаб после Р2b

`npm run check` зелёный; в `audio/` нет сгенерированных файлов; `tools/gen-*.mjs` удалены; у каждого файла в `CREDITS.md` есть адрес страницы, автор и CC0; таблица «звук, файл, лицензия, центроид, пик» совпадает с этим файлом; вес звуков вырос не больше чем на 1 МБ (Aurora 2,0 МБ mp3 → Ogg q5 оценка штаба около 1 МБ против 0,25 МБ у `calm-music.ogg`: сама музыка почти исчерпывает лимит +1 МБ, Р2b считает вес до и после и при превышении снижает качество до q3).

## 9. Р2c: утверждённые звуки (01.11.2026)

**Решение Ильяса 01.11.2026** (прослушал по ссылкам: «мне всё нравится»): музыка и звуки группы «вещи» заменяются файлами ниже; источник — Pixabay (Pixabay Content License: бесплатно, коммерческое использование, без указания автора; не CC0). Звуки автора `freesound_community` — перенесённые на Pixabay записи с Freesound. Это **отменяет для этих ключей** таблицы 5.1 и 5.2 (Kenney Interface, RPG, rubberduck) и музыку Aurora (п. 4).

Музыка: **«Playful Piano» — Universfield**, https://pixabay.com/music/solo-piano-playful-piano-145694/ (соло-фортепиано, 1:01, без Content ID).

Эффекты. Правило использования A и B (решено штабом): у ключей с несколькими вариантами (`place.*` — 3, `bubblePop` — 3) A и B — два варианта, третий — вырезка другого удара из A или B (если в файле один удар — A со сдвигом высоты ±1–2 полутона в обработке); у ключей с одним файлом — A основной, B запасной, если A не проходит `check-audio` или в файле нет пригодного удара.

| Ключ | Событие | A (основной) | B |
|---|---|---|---|
| `place.soft` | мягкая мебель (диван, кровать, ковёр) | [Pillow Hit — SoundReality](https://pixabay.com/sound-effects/film-special-effects-pillow-hit-154187/) | [book dropped onto carpet — freesound_community](https://pixabay.com/sound-effects/household-book-dropped-onto-carpet-101474/) |
| `place.lamp` | лампа | [Light Switch Sound — Alex_Jauk](https://pixabay.com/sound-effects/film-special-effects-light-switch-sound-198508/) | [20170101 Light Switch ON — freesound_community](https://pixabay.com/sound-effects/film-special-effects-20170101-light-switch-on-80675/) |
| `place.clay` | растения, горшки | [Placing pot on table — OxidVideos](https://pixabay.com/sound-effects/household-placing-pot-on-table-551277/) | [Pickup and put down Mug on a dish — freesound_community](https://pixabay.com/sound-effects/household-pickup-and-put-down-mug-on-a-dish-98270/) |
| `place.cloth` | шторы | [Curtain — freesound_community](https://pixabay.com/sound-effects/household-curtain-82308/) | [heavy cloth rustle — freesound_community](https://pixabay.com/sound-effects/film-special-effects-heavy-cloth-rustle-106346/) |
| `place.pattern` | пол, стены, шкафы, стол, ванна, раковина | [Thick Book Placed on a Classroom Desk — arunangshubanerjee](https://pixabay.com/sound-effects/film-special-effects-thick-book-placed-on-a-classroom-desk-330037/) | [wood falling on carpet — elviszorrilla](https://pixabay.com/sound-effects/film-special-effects-wood-falling-on-carpet-326940/) |
| `parcelFall` | посылка падает (свист) | [Soft luxury air whoosh #7 — Sdanezis](https://pixabay.com/sound-effects/film-special-effects-soft-luxury-air-whoosh-7-592507/) | [Minimalist Light Whoosh FX — Chrysalyn](https://pixabay.com/sound-effects/film-special-effects-minimalist-light-whoosh-fx-547374/) |
| `parcelThud` | посылка ударилась об пол | [Dropping cardboard box — OxidVideos](https://pixabay.com/sound-effects/dropping-cardboard-box-453026/) | [Box Falling Down — freesound_community](https://pixabay.com/sound-effects/household-box-falling-down-97295/) |
| `boxOpen` | коробка открылась | [Open package box parcel — freesound_community](https://pixabay.com/sound-effects/film-special-effects-open-package-box-parcel-100334/) | [Cardboard Box Open — OxidVideos](https://pixabay.com/sound-effects/film-special-effects-cardboard-box-open-182560/) |
| `crateOpen` | ящик на паллете, доски падают | [Boards Fall 3 — AleXZavesa](https://pixabay.com/sound-effects/boards-fall-3-468369/) | [Large Wood Plank Falls Down — Alex_Jauk](https://pixabay.com/sound-effects/film-special-effects-large-wood-plank-falls-down-230892/) |
| `tapeRip` | скотч сорван | [tearing-packing-tape — freesound_community](https://pixabay.com/sound-effects/film-special-effects-tearing-packing-tape-103901/) | [Free Tape Ripping Sound — freesound_community](https://pixabay.com/sound-effects/household-free-tape-ripping-sound-44540/) |
| `bubblePop` | пузырь лопнул (3 варианта) | [Bubble Wrap Pop — freesound_community](https://pixabay.com/sound-effects/film-special-effects-bubble-wrap-pop-87928/) | [Popping Bubble Wrap — freesound_community](https://pixabay.com/sound-effects/film-special-effects-popping-bubble-wrap-73088/) |
| `giftOpen` | золотой подарок за ролик открылся | [Unwrapping a Christmas Present — DRAGON-STUDIO](https://pixabay.com/sound-effects/film-special-effects-unwrapping-a-christmas-present-451854/) | [Box sfx — Kave_msri](https://pixabay.com/sound-effects/film-special-effects-box-sfx-323776/) |
| `stowed` | вещь «въехала» в каталог | [Soft luxury air whoosh #5 — Sdanezis](https://pixabay.com/sound-effects/film-special-effects-soft-luxury-air-whoosh-5-592509/) | [Thin Swoosh — Universfield](https://pixabay.com/sound-effects/film-special-effects-thin-swoosh-352756/) |

`buy` (покупка в каталоге) не меняется: Kenney RPG `handleCoins2` — запись настоящих монет (решение Ильяса 01.11.2026). UI, уборка и остальные ключи — как после Р2b.

Обработка как в Р2b (`audio/process.json`): вырезать один удар или фразу, обрезка тишины, fade 5–10 мс, нормализация пика до −3 дБ, моно; для `place.*` ≤ 250 мс и центроид < 1,2 кГц (low-pass только если без него не проходит). Громкость по RMS так, чтобы уровень события остался как в Р2b.

## 10. Р2d: монеты, звёзды, шторка (02.11.2026)

**Решение Ильяса 02.11.2026** (после игры с Р2c): звуки монет итога, звёзд итога и шторки «до/после» не нравятся. Живые записи (жалюзи, настоящие монеты) Ильяс тоже отклонил: нужны «мультяшные», игровые звуки как в казуальных мобильных играх, но не 8-бит. Выбрано прослушиванием по ссылкам (Pixabay, Pixabay Content License):

| Ключ | Событие | Файл | Страница |
|---|---|---|---|
| `coin`, `coinEnd` | монеты летят в счётчик, последняя легла | Coin Collect (3) — Yodguard | https://pixabay.com/sound-effects/film-special-effects-coin-collect-3-540190/ |
| `star` | звезда итога загорается (ноты 0 / 300 / 600 центов, как сейчас) | Achievement Badge Pop Sound #1 — Vadim_Makes_Sound | https://pixabay.com/sound-effects/film-special-effects-achievement-badge-pop-sound-1-547860/ |
| `curtain` | шторка «до/после» | Movement Swipe Whoosh 2 — floraphonic | https://pixabay.com/sound-effects/film-special-effects-movement-swipe-whoosh-2-186576/ |

`buy` (покупка в каталоге) не меняется. Обработка как в Р2b/Р2c: обрезка, fade 5–10 мс, пик −3 дБ, моно; громкость по RMS так, чтобы уровень события остался прежним; `coin` играется часто — проверить, что `minGapMs` и `pitchSpread` остаются и звук не режет при серии.

