/** Scale of every item of the standard list: 0, 0.5 or 1; the administrator may change it per item. */
export const PRESET_MAX_SCORE = 1;

/**
 * The paper form "Тазалык — ыймандын жарымы": rooms and the items checked in each,
 * in the order of the form. Rooms carry no "Жалпы" item of their own: the only total
 * is the overall score of the whole check.
 */
export const CLEANLINESS_PRESET: ReadonlyArray<{ section: string; items: readonly string[] }> = [
  {
    section: 'Коридор',
    items: ['Бут кийим (6шт)', 'Щетка,крем,ложка', 'Конок тапочкасы', 'Полдун тазалыгы'],
  },
  { section: 'Зал', items: ['Эшик', 'Пол', 'Диван', 'Стол', 'Китеп шкаф', 'Терезе'] },
  { section: '1-бөлмө', items: ['Эшик', 'Пол', 'Кровать', 'Стол', 'Кийим шкаф', 'Терезе'] },
  { section: '2-бөлмө', items: ['Эшик', 'Пол', 'Кровать', 'Стол', 'Кийим шкаф', 'Терезе'] },
  { section: 'БЛКН', items: ['Терезе', 'Пол'] },
  {
    section: 'Ашкана',
    items: [
      'Эшик',
      'Пол',
      'Стол',
      'Роковина',
      'Мыломоющие',
      'Таштандысы',
      'Идиштери',
      'Газ плита',
      'Холодильник',
      'Терезе',
    ],
  },
  {
    section: 'Ванна',
    items: [
      'Эшик',
      'Пол+шлепка',
      'Роковина',
      'Самын',
      'Күзгү',
      'Ванна+штора',
      'Конок жүз арчы',
      'Таштандысы',
    ],
  },
  {
    section: 'Ажаткана',
    items: ['Эшик', 'Пол+шлепка', 'Роковина', 'Самын', 'Унитаз', 'Кагазы', 'Освежитель', 'Таштанды'],
  },
];
