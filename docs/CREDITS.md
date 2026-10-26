# Credits

Лицензии внешних файлов в репозитории. Свои ассеты (SVG кодом) здесь не перечисляются.

## Звуки (Ф6, заглушки)

Источник — [kenney.nl](https://kenney.nl), лицензия CC0 1.0 (Creative Commons Zero, общественное достояние,
ссылка на автора не требуется). Скачано 26.10.2026 со страниц паков; копия `License.txt` каждого пака лежит
рядом с файлами в `src/assets/sfx/<пак>/`.

| Пак | Страница | Файлы в игре | Где звучит |
| --- | --- | --- | --- |
| Interface Sounds 1.0 | https://kenney.nl/assets/interface-sounds | `minimize_008`, `confirmation_001`, `confirmation_002` | вылет мусора (взмах), пятно убрано, комната чистая |
| RPG Audio | https://kenney.nl/assets/rpg-audio | `cloth1`, `cloth2`, `cloth3` | мазок кисти по пятну (шорох ткани) |
| Impact Sounds 1.0 | https://kenney.nl/assets/impact-sounds | `footstep_grass_001`, `footstep_grass_002`, `impactSoft_medium_001`, `impactSoft_medium_003`, `impactWood_light_001`, `impactWood_light_003` | подбор мусора, мусор положен на место, мусор убран |

Файлы не менялись. Раскладка «событие → файл» и громкость — `src/presentation/sfx.ts`; на каждый звук
по 1–3 дубля, при проигрыше выбирается случайный и чуть сдвигается тон и громкость.

26.10.2026: резкие интерфейсные звуки (`pluck_001`, `maximize_003`, `drop_002`, `scratch_001`, Digital Audio
`powerUp7`) заменены на шорохи и мягкие касания по замерам (центроид спектра, время атаки). Мазок —
`cloth1–3` из RPG Audio (ткань, центроид 1,8–2,3 кГц, нарастание 115–170 мс). Freesound не понадобился.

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
