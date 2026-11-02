# Отчёт фазы Р2c: живая музыка и мягкая фоли

Дата: 02.11.2026 · База: `main` @ 25b6cd1 (`hq(r2): гейт Р2b, итог и ответы на вопросы отчёта`)

## Что сделано по подфазам

| Подфаза | Статус | Что сделано |
| --- | --- | --- |
| 2c.1 Музыка | ✅ | «Playful Piano» (Universfield, Pixabay) целиком, петля 60,5 с. Стык без скачка (запись заканчивается затуханием до тишины), пик −6,5 дБ в Ogg и M4A. Aurora удалена из репо и `CREDITS`. Порог «пик − RMS в 50 мс» для неё поднят до 18,5 дБ (решение Ильяса, ниже) |
| 2c.2 Эффекты «вещи» | ✅ | 17 файлов Pixabay: `place.*` (15 вариантов), `parcelFall`, `parcelThud`, `boxOpen`, `crateOpen`, `tapeRip`, `giftOpen`, `bubblePop` (3 хлопка), `stowed`. `buy` не тронут. Kenney Interface и rubberduck в группе «вещи» больше нет |
| 2c.3 Остальное | ✅ | UI и уборка не тронуты (`pick`, `tap`, `magnet`, `scrub`, `trashDone`, `coin`… как после Р2b) |
| 2c.4 Страница «Звуки» | ✅ | `/gallery/?tab=sounds`: 43 ключа, кнопка «▶» на каждый вариант, подпись «новый / старый» (14 новых), фильтр «Все / Новые / Старые», играет с громкостью игры |
| Лицензии | ✅ | `docs/CREDITS.md`: каждый файл Pixabay с адресом страницы, автором и «Pixabay Content License»; `LICENSE.txt` в `pixabay-sfx/` и `pixabay-music/` с исходными именами файлов; строки удалённых файлов убраны |
| Проверки | ✅ | `npm run check` зелёный (82 файла тестов, 1052 теста; `check-audio: ok`) |

## Отклонения от плана

- **Порог музыки 18,5 дБ вместо 14.** Playful Piano: худшее окно 17,9–18,0 дБ; выше 14 дБ окон 13 из 1188 (1,1 %), выше 16 дБ — 4. Это тихие места с одной нотой, не щелчки. Лимитер до 14 дБ не дотягивает (при `alimiter limit=0.18` ещё 5 окон), нужна сильная компрессия, которая убивает живую динамику. Выбор Ильяса (окно, 02.11): порог 18,5 дБ. Запись: `.claude/resolve/technical/2026-11-02-music-crest-threshold.md`. Подтвердить штабом.
- **`place.lamp`: три варианта из файла A, без B.** B («20170101 Light Switch ON», freesound_community) — один очень короткий щелчок: эффективная длина 0,075 с, при сдвиге вниз на 6 полутонов 0,105 с, минимум критерия 0,12 с. Выбор Ильяса (окно, 02.11): три варианта из A (исходный, −2, −4 полутона). Файл B удалён из репо.
- **Low-pass только там, где без него не проходит** (запись для штаба):
  - `light-switch-sound` (все три варианта `place.lamp`): 1600 Гц. Без фильтра центроид 2906 Гц и 28,6 % энергии выше 4 кГц — это сам щелчок. С фильтром 1039 Гц и 0,49 %. При 2000 Гц было 1,03 % выше 4 кГц (критерий < 1 %), при 1600 проходит.
  - `pickup-and-put-down-mug-on-a-dish` (`place.clay`): 1000 Гц. Без фильтра центроид 1524 Гц и резонанс 13,2 дБ (критерии 1200 Гц и 12 дБ). С фильтром 597 Гц, резонанс 11,2 дБ. Для атаки ≥ 8 мс пришлось поднять `fadeIn` до 20 мс.
  - `pillow-hit`, `book-dropped-onto-carpet` (оба удара), `placing-pot-on-table`, `curtain`, `heavy-cloth-rustle` (обе вырезки), `thick-book-placed-on-a-classroom-desk`, `wood-falling-on-carpet` — без фильтра.
- **Скачивание не мой.** Pixabay отдаёт 403 из окружения сессии (проверено `curl` страницы и `cdn.pixabay.com`; обход защиты я не делал). 18 эффектов и музыку скачал Ильяс вручную 02.11.2026 в `~/Downloads`, я скопировал и переименовал их в `[a-z0-9-]`. B скачивались не все: нужны были только для `place.*`.
- **`bubblePop` из одного файла A.** В «Bubble Wrap Pop» 9,7 с и больше десятка хлопков; три разных хлопка (0,13 с, 3,08 с, 1,59 с) вырезаны оттуда, B («Popping Bubble Wrap») не понадобился и не скачивался.
- **Проверка Content ID на странице трека не выполнена мной** (страница недоступна из окружения). Опираюсь на проверку штаба от 01.11.2026 (`docs/RELEASE-PLAN.md`, Р2c); Ильяс при скачивании мог увидеть страницу.
- **Центроид `place.*` < 1,2 кГц** вместо 1,5: изменён порог в `check-audio` (критерий Р2c).
- **Музыка в Ogg q5 и AAC 96 кбит/с** (значения по умолчанию) вместо q3 и 64 кбит/с в Р2b: вес позволяет (ниже, итог меньше базового), а на фортепиано низкий битрейт слышнее.

## Технические решения

- **Поля `start` (с) и `pitch` (полутоны) в `audio/process.json`** — вырезка одного удара из длинной записи и третий вариант сдвигом высоты. `start` — `atrim`, `pitch` — `asetrate` с возвратом к 44,1 кГц (скорость меняется вместе с высотой, как у плёнки). `PIPELINE_VERSION` 8. Решено Claude.
- **Временные файлы кеша с pid процесса в имени** (`<хеш>.<pid>.tmp.ogg`, `<хеш>.<pid>.a.wav`) — причина: при параллельном запуске (dev-сервер и `check`) два процесса писали в один путь, и первый `npm run dev` 02.11 упал с `End of file`. Решено Claude.
- **Громкости по RMS как в Р2b**: новая `volume` = уровень «как играет» (RMS × volume) по старым файлам, измеренный до замены (`.cache/r2c-baseline.json`), минус RMS новых файлов; у ключей с несколькими вариантами берётся самый громкий вариант. Изменены: `parcelFall` 0,293→0,285; `parcelThud` 0,492→0,568; `boxOpen` 0,64→0,617; `crateOpen` 0,695→1; `tapeRip` 0,593→0,675; `giftOpen` 1→0,46; `stowed` 0,217→0,381; `bubblePop` 0,472→0,825; `place.soft` 0,264→0,235; `place.lamp` 0,537→0,365; `place.clay` 0,251→0,228; `place.cloth` 0,388→0,19; `place.pattern` 0,163→0,243; `music` 0,289→0,247. Решено Claude.
- **`crateOpen`: `peakDb` −0,9 вместо −3.** Старый уровень (−20,6 дБ) при `volume` 1 новый файл даёт на 2 дБ тише; поднял пик нормализации (без клиппинга) — теперь разница 0,1 дБ. Решено Claude.
- **Лидирующая тишина у `place.*` обрезается** (`trimSilence` по умолчанию, в Р2b было `false`): иначе перед ударом лежит до 0,1 с тишины — задержка отклика в игре. Центроид замеров от этого не страдает: окно 0,23 с начинается с удара. Решено Claude.
- **Вкладка «Звуки»**: `src/gallery/sounds-tab.ts`; «новый» — любой вариант лежит в `audio/pixabay-*` (без ручного списка); формат по `canPlayType` (Ogg, иначе M4A для iPhone); один звук за раз, повторное нажатие останавливает; нажатие разблокирует аудио на телефоне. Фильтр в адресе: `snd=all|new|old`. Тест: `tests/gallery-sounds-tab.test.ts`. Решено Claude.
- **Тесты**: `tests/sound-bank.test.ts` (`loopSeconds` 60,5), `tests/clean-fx-art.test.ts` (лицензии: CC0 у трёх паков, «Pixabay Content License» у двух новых).
- **`tools/check-audio.mjs`**: музыка ≤ 18,5 дБ; `place.*` центроид < 1200 Гц; остальное (в том числе «нет лишних файлов в `audio/src`») без изменений.
- **Удалено из репо**: `audio/src/oga-music-aurora/`; Kenney Interface — `switch_007`, `maximize_009`, `minimize_009`, `drop_004`, `minimize_006`, `scratch_004`, `confirmation_004`; Kenney RPG — `bookPlace2`, `cloth2`, `dropLeather`; rubberduck `oga-sfx-100` — 11 файлов (остались `paper_01` и `paper_04` для `trashDone`). Записи этих файлов убраны из `audio/process.json`. Решено Claude.

## Вопросы в штаб

- **Порог музыки 18,5 дБ — подтвердить** (отступление от критерия 12.12; Р2b: 12→14). Сделано по умолчанию: 18,5 дБ только для музыки. Где: `tools/check-audio.mjs` (проверка `crest <= 18.5`).
- **Ильяс утвердил по слуху `place.lamp` B, но он не проходит критерий длины** (0,075–0,105 с против ≥ 0,12 с). Сделано по умолчанию: три варианта из A. Где: `src/content/sounds.json` (`place.lamp`).
- **`pillow-hit` (`place.soft`): центроид 55 Гц** — почти чистый низкий «бум»; на динамике телефона он может звучать слабо, а громкость по RMS это не исправляет. Критерии проходит. Проверка слухом на вкладке «Звуки» на телефоне.
- **`giftOpen` («Unwrapping a Christmas Present»)**: центроид 6,5 кГц, 70 % энергии выше 4 кГц — шуршание фольги, ярче «мягкой фоли». Критерий для этого ключа нет, файл утверждён Ильясом; тембр решит слух.
- **`trashDone` и остальные Kenney/OGA звуки уборки не менял** (2c.3): Ильяс оценит на странице «Звуки», нужна ли замена.

## Вес сборки

| Что | Размер | Лимит |
| --- | --- | --- |
| Звуки, до (122 файла в `dist/audio`, Ogg + M4A) | 2 623 749 Б (2,50 МБ) | — |
| Звуки, после (122 файла) | 2 335 833 Б (2,23 МБ): Ogg 1 282 201, M4A 1 053 632; музыка 1 462 645 Б | −287 916 Б к базе |
| Стартовая загрузка | 6,42 МБ (было 6,69 МБ) | 15 МБ (наш), 30 МБ (Playables) |
| Итоговый ZIP | не собирался | 200 МБ |

Замер «до» сделан скриптом на коде Р2b (в `reports/R2.md` записано 2 620 876 Б: разница 2 873 Б — другой способ счёта).

## Вывод `check-audio`

`check-audio: ok`. Музыка: 60,500 с, центроид 464 Гц, пик −6,5 дБ, пик − RMS в 50 мс 17,9 дБ (порог 18,5), стык Ogg 0,0000 (шаг 0,0316). M4A: пик −6,5 дБ, стык 0,0000 (шаг 0,0314), файл длиннее петли на 0,011 с. `place.*` как играет, дБ: soft −29,6; lamp −28,3; clay −28,7; cloth −27,8; pattern −28,5; `parcelThud` −26,9; музыка −34,0. В `audio/src` лишних файлов нет.

### Таблица: ключ, файл, источник, лицензия, центроид, пик

Файлы, изменённые в Р2c. Центроид и пик — обработанного Ogg, как публикуется; остальные 29 звуков (UI, уборка, `buy`, `put`, `tileBreak` и т. д.) — как в таблице `reports/R2.md`. Автор: SoundReality (Pillow Hit), Alex_Jauk (Light Switch), OxidVideos (Pot, Cardboard box), Sdanezis (whoosh), AleXZavesa (Boards Fall 3), DRAGON-STUDIO (Unwrapping), arunangshubanerjee (Thick Book), elviszorrilla (wood), freesound_community (остальные). Лицензия у всех: Pixabay Content License. Адреса страниц — в `docs/CREDITS.md`.

| ключ | файл | источник | центроид, Гц | пик, дБ | длительность, с | громкость |
| --- | --- | --- | --- | --- | --- | --- |
| `music` | `playful-piano` | Pixabay, Universfield | 464 | −6,5 | 60,500 | 0,247 |
| `place.soft` | `pillow-hit` | Pixabay, SoundReality | 55 | −3,1 | 0,205 | 0,235 |
| `place.soft` | `book-dropped-onto-carpet` (удар 4,93 с) | Pixabay, freesound_community | 782 | −2,8 | 0,220 | 0,235 |
| `place.soft` | `book-dropped-onto-carpet-2` (удар 6,75 с) | Pixabay, freesound_community | 590 | −3,0 | 0,231 | 0,235 |
| `place.lamp` | `light-switch-sound` (low-pass 1600) | Pixabay, Alex_Jauk | 1039 | −3,2 | 0,130 | 0,365 |
| `place.lamp` | `light-switch-sound-2` (−2 полутона) | Pixabay, Alex_Jauk | 1004 | −3,4 | 0,145 | 0,365 |
| `place.lamp` | `light-switch-sound-3` (−4 полутона) | Pixabay, Alex_Jauk | 968 | −3,4 | 0,165 | 0,365 |
| `place.clay` | `placing-pot-on-table` | Pixabay, OxidVideos | 212 | −3,0 | 0,215 | 0,228 |
| `place.clay` | `pickup-and-put-down-mug-on-a-dish` (low-pass 1000) | Pixabay, freesound_community | 597 | −3,0 | 0,185 | 0,228 |
| `place.clay` | `placing-pot-on-table-2` (−2 полутона) | Pixabay, OxidVideos | 183 | −3,0 | 0,220 | 0,228 |
| `place.cloth` | `curtain` | Pixabay, freesound_community | 231 | −3,2 | 0,236 | 0,19 |
| `place.cloth` | `heavy-cloth-rustle` (с 0,8 с) | Pixabay, freesound_community | 197 | −3,1 | 0,226 | 0,19 |
| `place.cloth` | `heavy-cloth-rustle-2` (с 0 с) | Pixabay, freesound_community | 334 | −3,0 | 0,220 | 0,19 |
| `place.pattern` | `thick-book-placed-on-a-classroom-desk` | Pixabay, arunangshubanerjee | 230 | −3,1 | 0,200 | 0,243 |
| `place.pattern` | `wood-falling-on-carpet` | Pixabay, elviszorrilla | 1055 | −3,0 | 0,215 | 0,243 |
| `place.pattern` | `thick-book-placed-on-a-classroom-desk-2` (−2 полутона) | Pixabay, arunangshubanerjee | 203 | −3,1 | 0,220 | 0,243 |
| `parcelFall` | `soft-luxury-air-whoosh-7` | Pixabay, Sdanezis | 57 | −3,3 | 0,722 | 0,285 |
| `parcelThud` | `dropping-cardboard-box` | Pixabay, OxidVideos | 412 | −3,2 | 0,311 | 0,568 |
| `boxOpen` | `open-package-box-parcel` | Pixabay, freesound_community | 254 | −3,0 | 0,346 | 0,617 |
| `crateOpen` | `boards-fall-3` | Pixabay, AleXZavesa | 950 | −0,9 | 0,581 | 1 |
| `tapeRip` | `tearing-packing-tape` | Pixabay, freesound_community | 1905 | −3,3 | 0,396 | 0,675 |
| `giftOpen` | `unwrapping-a-christmas-present` | Pixabay, DRAGON-STUDIO | 6524 | −3,0 | 1,298 | 0,46 |
| `bubblePop` | `bubble-wrap-pop-1` (0,13 с) | Pixabay, freesound_community | 1047 | −3,2 | 0,140 | 0,825 |
| `bubblePop` | `bubble-wrap-pop-2` (3,08 с) | Pixabay, freesound_community | 1701 | −3,4 | 0,120 | 0,825 |
| `bubblePop` | `bubble-wrap-pop-3` (1,59 с) | Pixabay, freesound_community | 1840 | −3,4 | 0,125 | 0,825 |
| `stowed` | `soft-luxury-air-whoosh-5` | Pixabay, Sdanezis | 68 | −3,3 | 0,596 | 0,381 |

Центроид `parcelFall`, `stowed` и других длинных звуков считается по первым 8192 отсчётам (как во всех строках `check-audio`): у плавных свушей это тихое начало, настоящий центроид выше.

## Что открыть

IP возьми из строки `Network` вывода `npm run dev` (у меня 192.168.0.230; порт 5173, если свободен, иначе Vite печатает 5174).

1. `git status` — файлы Р2c не закоммичены; `npm run check` — ожидаемо зелёный, в конце `check-audio: ok`.
2. `npm run dev` в отдельном окне.
3. Телефон, та же Wi-Fi: `http://<IP>:5173/gallery/?tab=sounds` — страница «Звуки». Нажми «Новые»: 14 ключей. Нажми «▶» на каждом варианте и ответь «да / нет» по ключам. На iPhone играется M4A. Если звука нет, нажми кнопку ещё раз и напиши, на каком ключе.
4. Музыка: в «Звуки» → `music` → «▶» (петля 60,5 с, при повторном нажатии остановится).
5. Игра: `http://<IP>:5173/` — пройди заказ: постановка вещей (диван, лампа, растения, шторы, пол), пузыри упаковки, посылка (падение, удар, скотч, коробка, ящик), золотая посылка, каталог («въехала»). Старые звуки уборки и UI остались прежними.
6. `ls audio/src` — нет `oga-music-aurora`; `grep -c Aurora docs/CREDITS.md` — 0.

## Что принести на гейт

- [x] В `docs/CREDITS.md` каждый новый файл с адресом страницы Pixabay, автором и лицензией.
- [x] В группе «вещи» нет Kenney Interface (`place.*`, `parcel*`, `boxOpen`, `crateOpen`, `tapeRip`, `giftOpen`, `bubblePop`, `stowed`).
- [x] `npm run check` зелёный (`check-audio: ok`).
- [x] Вес до и после: 2 623 749 → 2 335 833 Б.
- [ ] Ответ Ильяса «да / нет» по ключам на вкладке «Звуки» (слух).
- [ ] Подтверждение штабом порога музыки 18,5 дБ и состава `place.lamp`.

## Сообщение коммита

```
feat(r2): живая музыка и мягкие звуки вещей

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01JfpiqhDzaUY7sFHai8MJ9u
```
