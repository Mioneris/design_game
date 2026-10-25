# Room Flip

HTML5-тайкун о дизайнере интерьеров для YouTube Playables (Phaser + TypeScript + Vite); контекст и правила — в [CLAUDE.md](CLAUDE.md), ТЗ — в [docs/TZ.md](docs/TZ.md), план — в [docs/PLAN.md](docs/PLAN.md).

## Быстрый старт

Нужен Node 22.12+ (см. `.node-version`).

```bash
npm install
npm run dev      # dev-сервер, доступен по сети
npm run check    # lint + test + build + size + urls
npm run pack     # production-сборка и room-flip.zip
```

## Как открыть на телефоне и отлаживать

1. Телефон и компьютер — в одной Wi-Fi сети.
2. `npm run dev` печатает адреса. Нужна строка `Network`, например `http://192.168.1.23:5173/`. Скрипт запускает `vite --host`, поэтому порт слушается на всех интерфейсах.
3. Открой этот адрес в браузере телефона. Не открывается — проверь файрвол на компьютере (порт 5173), а в Wi-Fi роутера выключи «изоляцию клиентов» (AP isolation).
4. Слева сверху кнопка `DEV` открывает dev-панель: пауза и возобновление SDK, звук, язык SDK, сброс сейва, симуляция рекламы («watched / closed / error»), счётчик FPS. Панель есть только в dev-сервере и в сборке `build:preview`, в `npm run build` и ZIP её нет.

**Android (Chrome).**

1. На телефоне: Настройки → О телефоне → 7 раз тапнуть «Номер сборки», затем Настройки → Для разработчиков → «Отладка по USB».
2. Подключи телефон кабелем, на компьютере открой `chrome://inspect/#devices`, подтверди запрос на телефоне.
3. Открой игру в Chrome на телефоне. Страница появится в списке «Remote Target», кнопка `inspect` открывает DevTools: консоль, сеть, производительность.

**iPhone (Safari).** Нужен Mac: Web Inspector iOS работает только с Safari на macOS.

1. На iPhone: Настройки → Safari → Дополнительно → включить «Веб-инспектор».
2. На Mac: Safari → Настройки → Дополнительно → включить «Показывать меню "Разработка"».
3. Подключи iPhone кабелем, открой игру в Safari на телефоне. На Mac в меню «Разработка» выбери имя iPhone и страницу игры.

Без Mac отладка iPhone ограничена dev-панелью и логом `console.info` в ней.

## Как подключить превью на Cloudflare Pages

Превью — это сборка с dev-панелью, по которой можно проверить игру на телефоне без компьютера в одной сети.

1. Cloudflare → Workers & Pages → Create → Pages → Connect to Git, выбери репозиторий.
2. Production branch: `main`.
3. Build command: `npm run build:preview`.
4. Build output directory: `dist`.
5. Переменная окружения `NODE_VERSION` = `22` (то же читается из `.node-version`). Корень проекта — корень репозитория.
6. Каждый push в `main` пересобирает превью. Адрес вида `<project>.pages.dev`.

Превью не для публикации: ZIP для Playables собирает только `npm run pack` (production-сборка без dev-панели).

## Служебные страницы

Адреса фиксированы (T21). `<IP>` — адрес из строки `Network` вывода `npm run dev`.

| Адрес                                     | Что это                                                                                                                                      | Где доступна                  |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| `http://<IP>:5173/`                       | игра                                                                                                                                         | dev, превью, ZIP              |
| `http://<IP>:5173/gallery/`               | галерея: вкладки «Ассеты» (все предметы × палитры × «до/после»), «Рецепты» (гостиная из рецептов, 7 зон), «Клиенты» (6 именных + 20 по seed) | dev и `build:preview`, не ZIP |
| `http://<IP>:5173/spike/`                 | спайк Phaser 4: стирание на RenderTexture, шторка через фильтр Mask, канвас 360×640 / 720×1280                                               | только dev                    |
| `http://<IP>:5173/prototypes/living.html` | утверждённый эталон гостиной от штаба (другие комнаты — `<room>.html`)                                                                       | только dev                    |

Галерея запоминает настройки в адресе: `/gallery/?tab=assets&palette=loft&state=before&bg=dark&scale=2&grid=0`; вкладки — `tab=recipes` (с `palette=`) и `tab=clients` (с `style=`, `emotion=`, `seed=`).

## Арт-пайплайн

`art/src/<room>/*.svg` + `*.meta.json` и `art/palettes/*.json` собираются в атласы автоматически: в `npm run dev` (и пересборка при правке SVG или палитры), в `npm run build`. Отдельно — `npm run build-art`.

- Хеш-кэш в `.cache/art/`: если исходники не менялись, ничего не растеризуется и не пакуется.
- Атласы: `living` (при старте), `living-premium` (лениво, `dist/lazy/`), общий `ui` появится вместе с `art/src/ui/`. Для галереи собирается ещё один атлас «все ассеты × все палитры», он есть только в dev и превью.
- Кадр называется `<room>/<asset>@<palette>`, например `living/sofa@loft`. Предметы вне зон и слой «до» есть только в палитре по умолчанию (`scandi`).
- Манифест для Preload — `art/manifest.json` в сборке: атласы, палитры и поля `*.meta.json`, нужные сцене.
- Ошибки исходников (не сошёлся `viewBox` и `meta`, цвет не из токенов, нет палитры для токена) валят сборку; отступления от `art/STYLE.md` печатаются предупреждениями.

## Команды

| Команда                    | Что делает                                                                                |
| -------------------------- | ----------------------------------------------------------------------------------------- |
| `npm run dev`              | Vite dev-сервер на всех интерфейсах (`vite --host`), с dev-панелью                        |
| `npm run build`            | `tsc --noEmit` и production-сборка в `dist/`, без dev-панели                              |
| `npm run build:preview`    | то же, но с dev-панелью (для Cloudflare Pages)                                            |
| `npm run test`             | Vitest                                                                                    |
| `npm run lint`             | ESLint (включая границы слоёв) и Prettier `--check`                                       |
| `npm run format`           | Prettier `--write`                                                                        |
| `npm run check-size`       | падает, если стартовая загрузка в `dist/` больше 15 МБ                                    |
| `npm run check-urls`       | падает на внешних URL в `dist/`                                                           |
| `npm run validate-content` | проверяет `src/content/*.json`: формы, ссылки, полноту вариантов (идёт в `build`)         |
| `npm run build-art`        | собирает атласы из `art/src` вне Vite и печатает вес (`-- --gallery`, `-- --out <папка>`) |
| `npm run sim`              | 20 заказов тремя ботами: звёзды, оплата, пробники, дома (флаги `--orders N`, `--seed N`)  |
| `npm run pack`             | `build`, затем `room-flip.zip`; отказывается упаковывать dev-панель и gallery             |
| `npm run check`            | `lint` + `test` + `build` + `check-size` + `check-urls`                                   |
