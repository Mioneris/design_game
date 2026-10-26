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
