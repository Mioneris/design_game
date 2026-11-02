# Scrub & Style — тексты заявки (Р4a, 02.11.2026)

Название: **Scrub & Style** (решено Ильясом 02.11.2026, см. `docs/tz.md`). Одно и то же в игре, в заявке и на обложках (п. 3.5.1). «Room Flip» — только кодовое имя репозитория.
Тексты — для вставки в форму `developer.playgama.com` (Р5.4). Все поля формы — на английском; русская версия ниже для порталов с русским и справки. Ильяс правит под себя: правка — в этом файле, не в консоли.

## 1. Поля формы (EN)

| Поле | Значение |
| --- | --- |
| Название (в форме 2–4 слова) | `Scrub & Style` |
| Движок | HTML5 / Phaser |
| Ориентация | portrait (`isVertical`), horizontal — нет |
| Устройства (`supportedDevices`) | mobile, tablet, desktop (точные значения списка — по форме консоли, Р5.4) |
| Языки (`supportedLanguages`) | English, Russian (EN по умолчанию) |
| Лидерборды | нет |
| Мультиплеер | нет |
| Соцфункции | нет |
| Возраст/тон | 13+, без насилия, политики, религии |

### description (268 символов, нужно ≥ 100)

```text
Scrub & Style is a cozy interior-design game. Take an order from a client, clean up a messy room, then furnish it in the style they love and watch the before-and-after reveal. Earn stars and coins, unlock new styles and renovate a whole street of houses, room by room.
```

### howToPlayText (≥ 100 символов)

```text
Goal: make every client happy. Each order starts with a messy room and a client with a favourite style. First, clean up: drag the trash out of the room, rub the stains away with your finger, drag out the old furniture, and pull the old wallpaper and flooring off by the edge. Then furnish the room: pick a variant for each zone (floor, walls, curtains, lights, plants and more). The client's face shows how they feel about your choices, and you can change anything until you tap Done. The closer you get to their taste, the more stars and coins you earn, and coins unlock new styles. There is no timer. Controls: touch or mouse. Tap to choose, drag and swipe to clean, use the + and - buttons to zoom in and out.
```

Проверить в игре перед Р5: названия зон и кнопок («Done»/«Готово», «+»/«−») совпадают с i18n; пункт про щипок убран, пока Ф5.10 не подтверждён в сборке.

### story — заметка разработчика (выбрана Ильясом 02.11.2026, вариант «Пупырка: 14 → 6 пузырей»)

```text
I'm Ilyas. The art in Scrub & Style is drawn by an AI coding agent under my style rules, and I approved every reference sprite before it went into the game. My favourite fix is the bubble wrap around lamps and plants: the first version had 14 tiny bubbles and my thumb kept missing, so now there are six big ones and one tap pops exactly one. I tested every build on my phone. Which room would you want to clean first?
```

Правда в заметке: 14 → 6 пузырей, тап лопает один пузырь, проверка на телефоне — `docs/history.md` (пп. 73–74), `docs/mvp-plan.md` (12.15a/b). Запасные варианты (отклонены): «что я вырезал» (жесты распаковки → один тап, без таймера); «звук» (синтезатор → соло-пианино и живые записи).

### Чем сделана игра (ИИ, п. 4.5; решение Ильяса 31.10.2026, вариант B)

Поля «агент» и «модель» при создании игры заполнять точно: агент — **Claude Code** (Anthropic), модель — **Claude** (версию выбрать в списке консоли по фактической; если точной нет — ближайшая и вопрос в штаб). Если форма даёт свободный текст:

```text
Built with an AI coding agent (Claude Code, Anthropic). The concept, game design, economy, art style and style rules, approval of every reference sprite (dozens of feedback rounds on screenshots) and acceptance of each build are by the author, Ilyas. The code and the SVG art were produced by the agent from those rules; music and sounds are licensed recordings (CC0 and Pixabay licence).
```

Не писать «нарисовано вручную». Источники звука — `docs/CREDITS.md`.

## 2. Тексты (RU)

**Название:** Scrub & Style (в русской версии не переводим).

**Описание.** Scrub & Style — уютная игра про дизайн интерьеров. Берите заказ у клиента, наводите порядок в запущенной комнате, обставляйте её в любимом стиле клиента и смотрите на «до и после». Зарабатывайте звёзды и монеты, открывайте новые стили и обновляйте целую улицу домов — комнату за комнатой.

**Как играть.** Цель — порадовать каждого клиента. Заказ начинается с запущенной комнаты и клиента с любимым стилем. Сначала уборка: вытаскивайте мусор, оттирайте пятна пальцем, выносите старую мебель, отдирайте старые обои и пол за край. Потом обстановка: выбирайте вариант для каждой зоны (пол, стены, шторы, свет, растения и другое). Лицо клиента показывает, как ему ваш выбор, а менять можно всё, пока не нажали «Готово». Чем ближе к вкусу клиента, тем больше звёзд и монет; на монеты открываются новые стили. Таймера нет. Управление: касание или мышь — тап для выбора, перетаскивание и свайп для уборки, кнопки «+» и «−» для приближения.

**Заметка разработчика.** Я Ильяс. Графику в Scrub & Style рисует ИИ-агент по моим правилам стиля, и я утверждал каждый эталонный спрайт, прежде чем он попал в игру. Моя любимая правка — пупырчатая плёнка вокруг ламп и растений: в первой версии было 14 мелких пузырей, и палец всё время промахивался, поэтому теперь их шесть больших, и один тап лопает ровно один. Каждую сборку я проверял на телефоне. С какой комнаты вам захотелось бы начать уборку?

**Чем сделана игра.** Игра собрана с помощью ИИ-агента (Claude Code, Anthropic). Идея, геймдизайн, экономика, арт-стиль и его правила, утверждение каждого эталонного спрайта (десятки кругов правок по скриншотам) и приёмка каждой сборки — за автором, Ильясом. Код и SVG-графику агент выполнил по этим правилам; музыка и звуки — лицензионные записи (CC0 и лицензия Pixabay).

## 3. Что проверить в Р5.4

- Длины: description 268, howToPlayText 712 символов (оба ≥ 100); ограничения максимальной длины полей формы неизвестны — если консоль режет, сокращать с конца.
- Значения `supportedDevices`, `supportedLanguages`, флагов и полей «агент/модель» берутся из формы; расхождение с этим файлом — вопрос в штаб, файл правит штаб.
- Название в форме = название в игре и на обложках (п. 3.5.1): проверяет `release-audit` после Р3 п. 3.3.
- Окончательная проверка занятости названия — Ильяс вручную в поиске Playgama и YouTube Playables (штаб поиском каталога не достаёт).
