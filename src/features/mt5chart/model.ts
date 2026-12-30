/** Drawing tools of the MT5 chart: catalogue, default styles and safe loading of saved drawings. */
export type Lang = 'kk' | 'ru' | 'en';
export interface Pt { time: number; price: number }
export interface Level { v: number; color: string; on: boolean }
export type Dash = 'solid' | 'dashed' | 'dotted';
export interface Style {
  color: string; width: number; dash: Dash;
  fill: boolean; fillColor: string; fillOpacity: number;
  extendL: boolean; extendR: boolean; labels: boolean;
  text: string; fontSize: number; bold: boolean;
  levels: Level[]; reverse: boolean;
  /** Position tools. */
  account: number; risk: number;
  /** Volume profile rows and regression/VWAP deviation. */
  rows: number; deviation: number;
  image: string;
}
export interface Drawing { id: string; tool: ToolId; points: Pt[]; style: Style; locked?: boolean; hidden?: boolean; by?: 'claude' }
/** Fixed number of clicks, 'multi' = until double click, 'free' = drawn by hand. */
export type Clicks = number | 'multi' | 'free';
/** Settings blocks: L line, F fill, X extend, S labels, T text, V levels, P position, R rows, D deviation, I image, E emoji. */
type Row = [id: string, clicks: Clicks, fields: string, kk: string, ru: string, en: string, hot?: string];

const section = (id: string, kk: string, ru: string, en: string, rows: Row[]) => ({ id, name: { kk, ru, en }, rows });
const groupsRaw = [
  { id: 'lines', sections: [
    section('lines', 'Сызықтар', 'Линии', 'Lines', [
      ['trend', 2, 'LXST', 'Тренд сызығы', 'Линия тренда', 'Trend line', 'Alt+T'],
      ['ray', 2, 'LST', 'Сәуле', 'Луч', 'Ray'],
      ['infoLine', 2, 'LX', 'Деректі сызық', 'Линия данных', 'Info line'],
      ['extended', 2, 'LST', 'Ұзартылған сызық', 'Удлинённая линия', 'Extended line'],
      ['trendAngle', 2, 'LX', 'Тренд бұрышы', 'Угол тренда', 'Trend angle'],
      ['horizontal', 1, 'LST', 'Көлденең сызық', 'Горизонтальная линия', 'Horizontal line', 'Alt+H'],
      ['hray', 1, 'LST', 'Көлденең сәуле', 'Горизонтальный луч', 'Horizontal ray', 'Alt+J'],
      ['vertical', 1, 'LST', 'Тік сызық', 'Вертикальная линия', 'Vertical line', 'Alt+V'],
      ['cross', 1, 'LS', 'Айқас сызықтар', 'Перекрещенные линии', 'Cross line', 'Alt+C'],
    ]),
    section('channels', 'Арналар', 'Каналы', 'Channels', [
      ['parallel', 3, 'LFX', 'Параллель арна', 'Параллельный канал', 'Parallel channel'],
      ['regression', 2, 'LFXDS', 'Регрессиялық тренд', 'Регрессионный тренд', 'Regression trend'],
      ['flat', 3, 'LFX', 'Жазық үсті/асты', 'Плоский верх/низ', 'Flat top/bottom'],
      ['disjoint', 3, 'LFX', 'Ажырайтын арна', 'Расходящийся канал', 'Disjoint channel'],
    ]),
    section('forks', 'Айырлар', 'Вилы', 'Pitchforks', [
      ['pitchfork', 3, 'LFV', 'Айыр', 'Вилы', 'Pitchfork'],
      ['schiff', 3, 'LFV', 'Шифф айыры', 'Вилы Шифа', 'Schiff pitchfork'],
      ['schiffMod', 3, 'LFV', 'Өзгертілген Шифф айыры', 'Видоизменённые вилы Шифа', 'Modified Schiff pitchfork'],
    ]),
  ] },
  { id: 'fib', sections: [
    section('fib', 'Фибоначчи', 'Фибоначчи', 'Fibonacci', [
      ['fib', 2, 'LFXSV', 'Фибоначчи түзетуі', 'Коррекция Фибоначчи', 'Fib retracement', 'Alt+F'],
      ['fibExt', 3, 'LFXSV', 'Тренд бойынша Фибоначчи кеңеюі', 'Расширение Фибоначчи по тренду', 'Trend-based fib extension'],
      ['fibChannel', 3, 'LFXSV', 'Фибоначчи арналары', 'Каналы Фибоначчи', 'Fib channel'],
      ['fibTime', 2, 'LSV', 'Фибоначчи уақыт кезеңдері', 'Периоды времени Фибоначчи', 'Fib time zone'],
      ['fibFan', 2, 'LFSV', 'Фибоначчи желпуіш сызықтары', 'Веерные линии сопротивления Фибоначчи', 'Fib speed resistance fan'],
      ['fibTrendTime', 3, 'LSV', 'Тренд бойынша Фибоначчи кезеңдері', 'Периоды Фибоначчи по тренду', 'Trend-based fib time'],
      ['fibCircles', 2, 'LFSV', 'Фибоначчи шеңберлері', 'Окружности Фибоначчи', 'Fib circles'],
      ['fibSpiral', 2, 'L', 'Фибоначчи спиралі', 'Спираль Фибоначчи', 'Fib spiral'],
      ['fibArcs', 2, 'LFSV', 'Фибоначчи доғалары', 'Дуги сопротивления Фибоначчи', 'Fib speed resistance arcs'],
      ['fibWedge', 3, 'LFSV', 'Фибоначчи сынасы', 'Клин Фибоначчи', 'Fib wedge'],
      ['pitchfan', 3, 'LFV', 'Көлбеу желпуіш', 'Наклонный веер', 'Pitchfan'],
    ]),
    section('gann', 'Ганн', 'Ганн', 'Gann', [
      ['gannBox', 2, 'LFSV', 'Ганн қорабы', 'Коробка Ганна', 'Gann box'],
      ['gannFixed', 2, 'LF', 'Бекітілген Ганн шаршысы', 'Фиксированный квадрат Ганна', 'Gann square fixed'],
      ['gannSquare', 2, 'LF', 'Ганн шаршысы', 'Квадрат Ганна', 'Gann square'],
      ['gannFan', 2, 'LFS', 'Ганн желпуіші', 'Веер Ганна', 'Gann fan'],
    ]),
  ] },
  { id: 'patterns', sections: [
    section('patterns', 'Графикалық паттерндер', 'Графические паттерны', 'Chart patterns', [
      ['xabcd', 5, 'LFS', 'XABCD паттерні', 'Паттерн XABCD', 'XABCD pattern'],
      ['cypher', 5, 'LFS', 'Cypher паттерні', 'Паттерн Cypher', 'Cypher pattern'],
      ['headShoulders', 7, 'LFS', 'Бас пен иық', 'Голова и плечи', 'Head and shoulders'],
      ['abcd', 4, 'LFS', 'ABCD паттерні', 'Паттерн ABCD', 'ABCD pattern'],
      ['triPattern', 4, 'LFS', 'Үшбұрыш паттерні', 'Паттерн треугольник', 'Triangle pattern'],
      ['threeDrives', 7, 'LFS', 'Үш қозғалыс паттерні', 'Паттерн трёх движений', 'Three drives pattern'],
    ]),
    section('elliott', 'Эллиотт толқындары', 'Волны Эллиотта', 'Elliott waves', [
      ['ew12345', 6, 'LS', 'Импульс толқыны (1·2·3·4·5)', 'Импульсная волна (1·2·3·4·5)', 'Impulse wave (1·2·3·4·5)'],
      ['ewAbc', 4, 'LS', 'Түзету толқыны (A·B·C)', 'Коррекционная волна (A·B·C)', 'Correction wave (A·B·C)'],
      ['ewAbcde', 6, 'LS', 'Үшбұрыш толқыны (A·B·C·D·E)', 'Треугольник (A·B·C·D·E)', 'Triangle wave (A·B·C·D·E)'],
      ['ewWxy', 4, 'LS', 'Қос комбинация (W·X·Y)', 'Двойная комбинация (W·X·Y)', 'Double combo (W·X·Y)'],
      ['ewWxyxz', 6, 'LS', 'Үштік комбинация (W·X·Y·X·Z)', 'Тройная комбинация (W·X·Y·X·Z)', 'Triple combo (W·X·Y·X·Z)'],
    ]),
    section('cycles', 'Циклдік талдау', 'Циклический анализ', 'Cycles', [
      ['cycleLines', 2, 'L', 'Циклдерді бөлу', 'Разделение циклов', 'Cyclic lines'],
      ['timeCycles', 2, 'LF', 'Уақыт циклдері', 'Циклы времени', 'Time cycles'],
      ['sineLine', 2, 'L', 'Синусоида', 'Синусоида', 'Sine line'],
    ]),
  ] },
  { id: 'forecast', sections: [
    section('forecast', 'Болжам', 'Прогноз', 'Projection', [
      ['long', 1, 'PS', 'Ұзын позиция (Long)', 'Длинная позиция', 'Long position'],
      ['short', 1, 'PS', 'Қысқа позиция (Short)', 'Короткая позиция', 'Short position'],
      ['forecast', 2, 'LS', 'Позиция болжамы', 'Прогноз позиции', 'Forecast'],
      ['barsPattern', 3, 'L', 'Бар үлгісі', 'Шаблон баров', 'Bars pattern'],
      ['ghost', 'multi', 'L', 'Баға проекциясы', 'Проекция цены', 'Ghost feed'],
      ['sector', 3, 'LFS', 'Сектор', 'Сектор', 'Sector'],
    ]),
    section('volume', 'Көлем негізінде', 'На основе объёма', 'Volume based', [
      ['avwap', 1, 'LFD', 'Бекітілген VWAP', 'VWAP с привязкой', 'Anchored VWAP'],
      ['vpRange', 2, 'LFRS', 'Аралықтағы көлем профилі', 'Профиль объёма в диапазоне', 'Fixed range volume profile'],
      ['vpAnchored', 1, 'LFRS', 'Бекітілген көлем профилі', 'Профиль объёма с привязкой', 'Anchored volume profile'],
    ]),
    section('ranges', 'Аралықтар', 'Диапазоны', 'Measurers', [
      ['priceRange', 2, 'LFX', 'Баға аралығы', 'Диапазон цены', 'Price range'],
      ['dateRange', 2, 'LFX', 'Уақыт аралығы', 'Диапазон времени', 'Date range'],
      ['datePriceRange', 2, 'LF', 'Баға және уақыт аралығы', 'Диапазон цены и времени', 'Date and price range'],
    ]),
  ] },
  { id: 'shapes', sections: [
    section('brushes', 'Қылқаламдар', 'Кисти', 'Brushes', [
      ['brush', 'free', 'L', 'Қылқалам', 'Кисть', 'Brush'],
      ['marker', 'free', 'L', 'Маркер', 'Маркер', 'Highlighter'],
    ]),
    section('arrows', 'Көрсеткілер', 'Стрелки', 'Arrows', [
      ['arrowMarker', 2, 'LFT', 'Нұсқағыш көрсеткі', 'Стрелка-указатель', 'Arrow marker'],
      ['arrow', 2, 'LXST', 'Көрсеткі', 'Стрелка', 'Arrow'],
      ['arrowUp', 1, 'LFT', 'Жоғары көрсеткі', 'Стрелка вверх', 'Arrow mark up'],
      ['arrowDown', 1, 'LFT', 'Төмен көрсеткі', 'Стрелка вниз', 'Arrow mark down'],
    ]),
    section('shapes', 'Фигуралар', 'Фигуры', 'Shapes', [
      ['rect', 2, 'LFXT', 'Тіктөртбұрыш', 'Прямоугольник', 'Rectangle', 'Alt+Shift+R'],
      ['rotRect', 3, 'LF', 'Айналатын тіктөртбұрыш', 'Вращающийся прямоугольник', 'Rotated rectangle'],
      ['path', 'multi', 'L', 'Траектория', 'Траектория', 'Path'],
      ['circle', 2, 'LFT', 'Шеңбер', 'Окружность', 'Circle'],
      ['ellipse', 2, 'LFT', 'Эллипс', 'Эллипс', 'Ellipse'],
      ['polyline', 'multi', 'LF', 'Сынық сызық', 'Ломаная линия', 'Polyline'],
      ['triangle', 3, 'LF', 'Үшбұрыш', 'Треугольник', 'Triangle'],
      ['arc', 3, 'LF', 'Доға', 'Дуга', 'Arc'],
      ['curve', 3, 'LFX', 'Қисық', 'Кривая', 'Curve'],
      ['doubleCurve', 4, 'LF', 'Қос қисық', 'Двойная кривая', 'Double curve'],
    ]),
  ] },
  { id: 'text', sections: [
    section('text', 'Мәтін мен жазбалар', 'Текст и заметки', 'Text and notes', [
      ['text', 1, 'T', 'Мәтін', 'Текст', 'Text'],
      ['note', 1, 'FT', 'Жазба', 'Заметка', 'Note'],
      ['priceNote', 2, 'LFT', 'Баға жазбасы', 'Заметка цены', 'Price note'],
      ['pin', 1, 'FT', 'Белгі', 'Метка', 'Pin'],
      ['table', 1, 'LFT', 'Кесте', 'Таблица', 'Table'],
      ['callout', 2, 'LFT', 'Сілтеме жазба', 'Сноска', 'Callout'],
      ['comment', 1, 'FT', 'Пікір', 'Комментарий', 'Comment'],
      ['priceLabel', 1, 'FT', 'Баға белгісі', 'Метка цены', 'Price label'],
      ['signpost', 1, 'LFT', 'Көрсеткіш тақта', 'Знак', 'Signpost'],
      ['flag', 1, 'F', 'Ту', 'Флаг', 'Flag mark'],
    ]),
    section('content', 'Контент', 'Контент', 'Content', [
      ['image', 1, 'I', 'Сурет', 'Изображение', 'Image'],
    ]),
  ] },
  { id: 'emoji', sections: [section('emoji', 'Эмодзи', 'Эмодзи', 'Emoji', [['emoji', 1, 'E', 'Эмодзи', 'Эмодзи', 'Emoji']])] },
] as const satisfies readonly { id: string; sections: readonly { id: string; name: Record<Lang, string>; rows: Row[] }[] }[];

export type ToolId = string;
export type Mode = ToolId | 'cursor' | 'measure' | 'zoom';
export interface ToolDef { id: ToolId; clicks: Clicks; fields: string; name: Record<Lang, string>; hot?: string; group: string }
export interface ToolSection { id: string; name: Record<Lang, string>; tools: ToolDef[] }
export interface ToolGroup { id: string; sections: ToolSection[] }
export const toolGroups: ToolGroup[] = groupsRaw.map(g => ({
  id: g.id,
  sections: g.sections.map(s => ({ id: s.id, name: s.name, tools: (s.rows as Row[]).map(([id, clicks, fields, kk, ru, en, hot]) => ({ id, clicks, fields, name: { kk, ru, en }, group: g.id, ...(hot ? { hot } : {}) })) })),
}));
export const toolDefs = new Map<string, ToolDef>(toolGroups.flatMap(g => g.sections.flatMap(s => s.tools.map(t => [t.id, t] as const))));
export const toolDef = (id: string) => toolDefs.get(id);
export const emojis = ['🔥', '🚀', '📈', '📉', '💰', '🎯', '⚠️', '✅', '❌', '⭐', '💎', '🐂', '🐻', '👀', '💡', '⏰', '🛑', '🏁', '👍', '👎', '😎', '😱', '🤔', '🙏'];

const C = { accent: '#ff8a4c', red: '#ff5c61', green: '#3ee38b', blue: '#5b9dff', violet: '#a78bfa', yellow: '#ffc857', grey: '#9a938c', teal: '#2dd4bf' };
export const palette = ['#ffffff', C.grey, '#141312', C.accent, C.red, '#ff4fa3', C.violet, C.blue, '#38bdf8', C.teal, C.green, '#a3e635', C.yellow, '#b45309'];
const lv = (list: [number, string, boolean?][]): Level[] => list.map(([v, color, on = true]) => ({ v, color, on }));
const retrace = lv([[0, C.grey], [0.236, C.red], [0.382, C.yellow], [0.5, C.green], [0.618, C.teal], [0.705, C.violet, false], [0.786, C.blue], [1, C.grey], [1.272, C.accent, false], [1.618, C.blue, false], [2.618, C.red, false], [3.618, C.violet, false], [4.236, '#ff4fa3', false]]);
const extension = lv([[0, C.grey], [0.236, C.red, false], [0.382, C.yellow, false], [0.5, C.green, false], [0.618, C.teal], [0.786, C.blue, false], [1, C.grey], [1.272, C.accent], [1.618, C.blue], [2, C.violet], [2.618, C.red], [3.618, C.violet, false], [4.236, '#ff4fa3', false]]);
const circles = lv([[0.236, C.red], [0.382, C.yellow], [0.5, C.green], [0.618, C.teal], [0.786, C.blue], [1, C.grey], [1.618, C.accent], [2.618, C.violet, false], [4.236, '#ff4fa3', false]]);
const forkLevels = lv([[0.25, C.yellow, false], [0.382, C.teal, false], [0.5, C.green], [0.618, C.blue, false], [0.75, C.violet, false], [1, C.accent], [1.5, C.red, false], [2, '#ff4fa3', false]]);
const zones = lv([[0, C.grey], [1, C.blue], [2, C.blue], [3, C.blue], [5, C.blue], [8, C.blue], [13, C.blue], [21, C.blue], [34, C.blue], [55, C.blue], [89, C.blue]]);
const box = lv([[0, C.grey], [0.25, C.yellow], [0.382, C.teal], [0.5, C.green], [0.618, C.blue], [0.75, C.violet], [1, C.grey]]);
const levelSets: Record<string, Level[]> = {
  fib: retrace, fibChannel: extension, fibExt: extension, fibTime: zones, fibTrendTime: lv([[0, C.grey], [0.382, C.yellow], [0.5, C.green, false], [0.618, C.teal], [1, C.blue], [1.382, C.accent], [1.618, C.red], [2, C.violet], [2.618, '#ff4fa3']]),
  fibFan: lv([[0.25, C.yellow], [0.382, C.teal], [0.5, C.green], [0.618, C.blue], [0.75, C.violet]]), fibCircles: circles, fibArcs: circles, fibWedge: lv([[0.236, C.red], [0.382, C.yellow], [0.5, C.green], [0.618, C.teal], [0.786, C.blue], [1, C.grey]]),
  pitchfork: forkLevels, schiff: forkLevels, schiffMod: forkLevels, pitchfan: forkLevels, gannBox: box,
};
/** Every tool starts with a thin 1px line; the user can save a thicker default per tool. */
const base: Style = { color: C.accent, width: 1, dash: 'solid', fill: false, fillColor: C.accent, fillOpacity: 0.15, extendL: false, extendR: false, labels: false, text: '', fontSize: 14, bold: false, levels: [], reverse: false, account: 10000, risk: 1, rows: 24, deviation: 2, image: '' };
const special: Record<string, Partial<Style>> = {
  infoLine: { labels: true, color: C.blue }, trendAngle: { color: C.teal }, horizontal: { labels: true }, hray: { labels: true }, vertical: { labels: true, color: C.blue }, cross: { labels: true, color: C.grey, width: 1 },
  parallel: { fill: true, color: C.blue, fillColor: C.blue }, regression: { fill: true, color: C.red, fillColor: C.blue, labels: true }, flat: { fill: true, color: C.accent }, disjoint: { fill: true, color: C.green, fillColor: C.green },
  fib: { fill: true, labels: true, fillOpacity: 0.08, width: 1 }, fibExt: { fill: true, labels: true, fillOpacity: 0.08, width: 1 }, fibChannel: { fill: true, labels: true, fillOpacity: 0.08, width: 1 }, fibTime: { labels: true, width: 1 }, fibFan: { labels: true, fill: true, fillOpacity: 0.06, width: 1 }, fibTrendTime: { labels: true, width: 1 },
  fibCircles: { labels: true, fill: true, fillOpacity: 0.05, width: 1 }, fibArcs: { labels: true, fill: true, fillOpacity: 0.05, width: 1 }, fibWedge: { labels: true, fill: true, fillOpacity: 0.06, width: 1 }, fibSpiral: { color: C.violet },
  pitchfork: { fill: true, fillOpacity: 0.08, width: 1, color: C.red }, schiff: { fill: true, fillOpacity: 0.08, width: 1, color: C.red }, schiffMod: { fill: true, fillOpacity: 0.08, width: 1, color: C.red }, pitchfan: { fill: true, fillOpacity: 0.06, width: 1, color: C.red },
  gannBox: { labels: true, fill: true, fillOpacity: 0.05, width: 1 }, gannSquare: { width: 1, color: C.blue, fillColor: C.blue, fill: true, fillOpacity: 0.05 }, gannFixed: { width: 1, color: C.blue, fillColor: C.blue, fill: true, fillOpacity: 0.05 }, gannFan: { width: 1, labels: true, color: C.teal },
  xabcd: { fill: true, labels: true, color: C.blue, fillColor: C.blue }, cypher: { fill: true, labels: true, color: C.teal, fillColor: C.teal }, headShoulders: { fill: true, labels: true, color: C.green, fillColor: C.green }, abcd: { labels: true, color: C.green }, triPattern: { fill: true, labels: true, color: C.violet, fillColor: C.violet }, threeDrives: { labels: true, color: C.yellow },
  ew12345: { labels: true, color: C.blue }, ewAbc: { labels: true, color: C.green }, ewAbcde: { labels: true, color: C.yellow }, ewWxy: { labels: true, color: C.teal }, ewWxyxz: { labels: true, color: C.violet },
  cycleLines: { color: C.teal, width: 1 }, timeCycles: { color: C.violet, fillColor: C.violet, fill: true, fillOpacity: 0.06, width: 1 }, sineLine: { color: C.blue },
  long: { labels: true, fillOpacity: 0.18 }, short: { labels: true, fillOpacity: 0.18 }, forecast: { labels: true, color: C.blue }, barsPattern: { color: C.violet, width: 1 }, ghost: { color: C.blue, width: 1 }, sector: { fill: true, labels: true, color: C.accent },
  avwap: { color: C.blue, fillColor: C.blue, fillOpacity: 0.07, deviation: 1, width: 1 }, vpRange: { fill: true, labels: true, color: C.yellow, fillColor: C.blue, fillOpacity: 0.4, width: 1 }, vpAnchored: { fill: true, labels: true, color: C.yellow, fillColor: C.blue, fillOpacity: 0.4, width: 1 },
  priceRange: { fill: true, color: C.blue, fillColor: C.blue, width: 1 }, dateRange: { fill: true, color: C.blue, fillColor: C.blue, width: 1 }, datePriceRange: { fill: true, color: C.blue, fillColor: C.blue, width: 1 },
  marker: { color: C.yellow, width: 1 }, arrowMarker: { fill: true, color: C.blue, fillColor: C.blue, fillOpacity: 0.9 }, arrowUp: { fill: true, color: C.green, fillColor: C.green, fillOpacity: 1 }, arrowDown: { fill: true, color: C.red, fillColor: C.red, fillOpacity: 1 },
  rect: { fill: true, color: C.violet, fillColor: C.violet }, rotRect: { fill: true, color: C.green, fillColor: C.green }, circle: { fill: true, color: C.accent }, ellipse: { fill: true, color: C.teal, fillColor: C.teal }, polyline: { fill: true, color: C.blue, fillColor: C.blue }, triangle: { fill: true, color: C.red, fillColor: C.red }, arc: { fill: true, color: C.blue, fillColor: C.blue }, path: { color: C.blue },
  text: { color: C.accent, fontSize: 16 }, note: { color: '#ffffff', fillColor: C.accent, fill: true, fillOpacity: 1 }, priceNote: { color: '#ffffff', fillColor: C.blue, fill: true, fillOpacity: 1 }, pin: { color: '#ffffff', fillColor: C.blue, fill: true, fillOpacity: 1 }, table: { color: C.grey, fillColor: '#1f1c1a', fill: true, fillOpacity: 0.95, fontSize: 12, width: 1 },
  callout: { color: '#ffffff', fillColor: C.teal, fill: true, fillOpacity: 0.95 }, comment: { color: '#ffffff', fillColor: C.blue, fill: true, fillOpacity: 1 }, priceLabel: { color: '#ffffff', fillColor: C.blue, fill: true, fillOpacity: 1 }, signpost: { color: '#ffffff', fillColor: C.violet, fill: true, fillOpacity: 1 }, flag: { color: C.blue, fillColor: C.blue, fill: true, fillOpacity: 1 },
  emoji: { text: '🔥', fontSize: 34 },
};
export function defaultStyle(tool: string): Style {
  return { ...base, ...special[tool], levels: (levelSets[tool] ?? []).map(l => ({ ...l })) };
}
/** Tools that are useless without text ask for it right after they are placed. */
export const needsText = new Set(['text', 'note', 'pin', 'table', 'callout', 'comment', 'signpost', 'priceNote']);
export const drawingId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

const hex = (v: unknown, fallback: string) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : fallback);
const num = (v: unknown, min: number, max: number, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback);
const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);
export const MAX_POINTS = 1500, MAX_DRAWINGS = 1000;
export function sanitizeStyle(tool: string, raw: unknown): Style {
  const d = defaultStyle(tool);
  if (!raw || typeof raw !== 'object') return d;
  const s = raw as Partial<Record<keyof Style, unknown>>;
  const levels = Array.isArray(s.levels) && s.levels.length ? (s.levels as unknown[]).slice(0, 24).flatMap(l => {
    const v = l as Partial<Level> | null;
    return v && typeof v.v === 'number' && Number.isFinite(v.v) ? [{ v: Math.max(-100, Math.min(1000, v.v)), color: hex(v.color, C.grey), on: bool(v.on, true) }] : [];
  }) : d.levels;
  return {
    color: hex(s.color, d.color), width: num(s.width, 1, 6, d.width), dash: ['solid', 'dashed', 'dotted'].includes(String(s.dash)) ? s.dash as Dash : d.dash,
    fill: bool(s.fill, d.fill), fillColor: hex(s.fillColor, d.fillColor), fillOpacity: num(s.fillOpacity, 0, 1, d.fillOpacity),
    extendL: bool(s.extendL, d.extendL), extendR: bool(s.extendR, d.extendR), labels: bool(s.labels, d.labels),
    text: typeof s.text === 'string' ? s.text.slice(0, 2000) : d.text, fontSize: num(s.fontSize, 8, 96, d.fontSize), bold: bool(s.bold, d.bold), levels, reverse: bool(s.reverse, d.reverse),
    account: num(s.account, 1, 1e9, d.account), risk: num(s.risk, 0.01, 100, d.risk), rows: Math.round(num(s.rows, 4, 200, d.rows)), deviation: num(s.deviation, 0, 10, d.deviation),
    image: typeof s.image === 'string' && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(s.image) && s.image.length < 3_000_000 ? s.image : '',
  };
}
export function sanitizeDrawings(raw: unknown): Drawing[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, MAX_DRAWINGS).flatMap(item => {
    const d = item as Partial<Drawing> | null;
    if (!d || typeof d.id !== 'string' || !/^[a-z0-9-]{1,48}$/i.test(d.id) || typeof d.tool !== 'string' || !toolDefs.has(d.tool) || !Array.isArray(d.points) || !d.points.length) return [];
    const points = d.points.slice(0, MAX_POINTS).filter(p => p && Number.isFinite(p.time) && Number.isFinite(p.price)).map(p => ({ time: p.time, price: p.price }));
    if (points.length < storedPoints(d.tool)) return [];
    return [{ id: d.id, tool: d.tool, points, style: sanitizeStyle(d.tool, d.style), ...(d.locked === true ? { locked: true } : {}), ...(d.hidden === true ? { hidden: true } : {}), ...(d.by === 'claude' ? { by: 'claude' as const } : {}) }];
  });
}
/** How many anchor points a finished drawing has (positions and images get extra corners). */
export function storedPoints(tool: string): number {
  if (tool === 'long' || tool === 'short') return 3;
  if (tool === 'image') return 2;
  const clicks = toolDefs.get(tool)?.clicks;
  return typeof clicks === 'number' ? clicks : 2;
}
