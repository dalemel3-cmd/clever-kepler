// The downloadable Excel program template (v5.32.0). Two tabs: "Start here" (plain-language
// steps and what each column means) and "Program" (colour-coded columns, dropdowns, hint row,
// and a filled-in example week). The Program tab keeps the one-row-per-set layout the
// uploader already reads: its band row and hint row begin with "#", so they are skipped.
import { writeXlsx } from '../../utils/xlsxWrite';
import { TEMPLATE_HEADERS, programsToRows } from './programCsv';
import { MAX_KEYS } from './programData';

// Which colour group each column belongs to: 0 which program/day, 1 the exercise, 2 the sets.
const GROUP = [0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2, 2];
const GROUP_STYLE = [['bandBlue', 'headBlue'], ['bandGreen', 'headGreen'], ['bandOrange', 'headOrange']];
const HINTS = [
  '# Program name. Type it once; blank cells below repeat it',
  'Week label, e.g. Week 3',
  'Optional, e.g. Strength',
  'Pick the team (must match the app)',
  'Date of the day. 2026-09-07 or 9/7/2026',
  'Optional day number if Date is blank',
  'Name of the day, e.g. Lower + Power',
  'Blank = a lift. Pick Warm-up or Finisher for list lines',
  'Order: 1a, 1b, 2a... (same number = superset)',
  'Exercise name',
  'Coaching cue (optional)',
  'Which max the % is based on',
  'Set number: 1, 2, 3...',
  'Reps in that set',
  '% of max, e.g. 70',
  'Fixed weight in lb. Wins over %',
  'e.g. 3XX or X1X',
  'Only if not logging sets: 3x 8 ea',
  'Optional target, e.g. .55-.65',
];

export function templateWorkbook(example, { teams = [] } = {}) {
  const maxLabels = MAX_KEYS.map(([, l]) => l);
  const band = [];
  const merges = [];
  let start = 0;
  const names = ['1  WHICH PROGRAM AND DAY', '2  THE EXERCISE', '3  THE SETS'];
  for (let i = 0; i <= GROUP.length; i++) {
    if (i === GROUP.length || GROUP[i] !== GROUP[start]) {
      const g = GROUP[start];
      for (let c = start; c < i; c++) band[c] = { v: c === start ? `${g === 0 ? '# ' : ''}${names[g]}` : '', s: GROUP_STYLE[g][0] };
      if (i - start > 1) merges.push(`${String.fromCharCode(65 + start)}1:${String.fromCharCode(65 + i - 1)}1`);
      start = i;
    }
  }
  const header = TEMPLATE_HEADERS.map((h, i) => ({ v: h, s: GROUP_STYLE[GROUP[i]][1] }));
  const hint = HINTS.map(h => ({ v: h, s: 'hint' }));
  const data = programsToRows([example]).slice(1);
  const L = (letter) => `${letter}4:${letter}300`;
  const program = {
    name: 'Program', freeze: 3, widths: [20, 10, 12, 14, 13, 8, 20, 14, 8, 26, 24, 11, 6, 8, 8, 12, 9, 18, 12],
    heights: { 1: 22, 2: 30, 3: 64 }, rows: [band, header, hint, ...data], merges,
    lists: [
      { ref: L('D'), items: teams.filter(t => t && !String(t).includes(',')) },
      { ref: L('H'), items: ['Warm-up', 'Core', 'Finisher'] },
      { ref: L('L'), items: maxLabels },
    ],
  };
  const T = (v, s) => ({ v, s });
  const col = (name, what, eg, g) => [T(name, GROUP_STYLE[g][1]), T(what, 'wrap'), T(eg, 'wrap')];
  const help = {
    name: 'Start here', grid: false, widths: [24, 70, 38],
    rows: [
      [T('HPD Program Template', 'title')],
      [T('Plan a training week in Excel or Google Sheets, then upload it. Nothing is saved until you check the preview.', 'note')],
      [],
      [T('3 steps', 'bold')],
      [T('1  Open the "Program" tab', 'bold'), T('Each row is one set of an exercise. The example week is already filled in so you can see how it looks.', 'wrap')],
      [T('2  Type over the example', 'bold'), T('Replace the example with your program. Delete any rows you do not need. Use the dropdowns for Team, Section and "% of". The grey hint line under the headings can stay or go.', 'wrap')],
      [T('3  Save and upload', 'bold'), T('Keep it as .xlsx (or save as CSV). In the app: Programs > Upload programs, or just drag the file onto the page. You get a preview with any problems listed before anything is saved.', 'wrap')],
      [],
      [T('What each column means', 'bold')],
      [T('Column', 'tableHead'), T('What to type', 'tableHead'), T('Example', 'tableHead')],
      col('Program', 'The program name. Rows with the same Program and Week become one program.', 'Fall Block', 0),
      col('Week', 'The week label.', 'Week 1', 0),
      col('Phase', 'Optional. The training phase.', 'Strength', 0),
      col('Team', 'Which team trains this. Pick from the list; it must match the team name in the app or it will not show on the Lift Tracker tablets.', 'Football', 0),
      col('Date', 'The day it is trained. Rows with the same date are one day.', '2026-09-07 or 9/7/2026', 0),
      col('Day', 'Optional. A day number (1-4) to use if you leave Date blank.', '1', 0),
      col('Focus', 'The title of the day.', 'Lower + Power', 0),
      col('Section', 'Leave blank for a normal lift. Pick Warm-up or Finisher/Core for simple list lines (the text goes in Exercise).', 'Warm-up', 1),
      col('Code', 'The order in the workout. Same number with different letters = a superset.', '1a, 1b, 2a', 1),
      col('Exercise', 'The exercise name, or the text of a warm-up / finisher line.', 'Back Squat', 1),
      col('Note', 'A coaching cue shown under the exercise.', 'Depth to MB', 1),
      col('% of', 'Which max the % is based on, so each athlete gets their own weight.', 'Squat', 1),
      col('Set', 'The set number. Use one row per set.', '1, 2, 3', 2),
      col('Reps', 'Reps in that set.', '5', 2),
      col('%', 'Percent of the max in "% of". Needs "% of" filled in.', '70', 2),
      col('Weight (lb)', 'A fixed weight for everyone. Used as typed and wins over a %.', '135', 2),
      col('Tempo', 'Optional tempo.', '3XX', 2),
      col('Prescription', 'For an exercise you do not log set by set: leave Set, Reps and % blank and write it here.', '3x 8 ea', 2),
      col('Velocity', 'Optional bar-speed target.', '.55-.65', 2),
      [],
      [T('Good to know', 'bold')],
      [T('Save typing', 'bold'), T('Blank Program, Week, Phase, Team, Date and Focus cells repeat the row above, like most spreadsheets.', 'wrap')],
      [T('Maxes', 'bold'), T('Weights are worked out per athlete from their own maxes. Fixed weights (Weight (lb)) are the same for everyone.', 'wrap')],
      [T('More than one team', 'bold'), T('Use a different Program or Week name for each team.', 'wrap')],
    ],
    heights: { 5: 34, 6: 48, 7: 48 },
    merges: ['A2:C2'],
  };
  // Row heights for the wrapped legend rows: tall enough for two lines of text.
  help.rows.forEach((r, i) => { const t = r[1]?.v; if (t && !help.heights[i + 1] && String(t).length > 62) help.heights[i + 1] = 34; });
  return writeXlsx([help, program]);
}
