// All copy that is likely to change lives here.
export const BOOK_URL = 'https://ig.me/m/dan_barbershop_23';
export const PROFILE_URL = 'https://www.instagram.com/dan_barbershop_23/';
export const PRICE = '20₪'; // from the Instagram bio — change here if it moves

const img = (name) => `img/cuts/${name}.webp`;

export const STYLES = [
  { he: 'ברסט פייד', en: 'BURST FADE', desc: 'חצי עיגול נקי סביב האוזן. הלהיט של העונה.', img: img('burst-mullet') },
  { he: 'מאלט מודרני', en: 'MODERN MULLET', desc: 'קצר בצדדים, ארוך מאחור — בגרסה הנקייה.', img: img('drop-fade') },
  { he: 'מוד קאט', en: 'MOD CUT', desc: 'נפח למעלה, פוני רך ותנועה טבעית.', img: img('mod-cut') },
  { he: 'לואו טייפר', en: 'LOW TAPER', desc: 'מעבר נמוך ועדין שמשאיר הכול חד.', img: img('low-taper-curly') },
  { he: 'מיד ודרופ פייד', en: 'MID & DROP FADE', desc: 'פייד שזורם מאחורי האוזן בקו אחד רציף.', img: img('mid-fade-back') },
  { he: 'תלתלים', en: 'CURLY CUTS', desc: 'תלתלים מקבלים צורה — לא נמחקים.', img: img('curly-burst') },
  { he: 'קווים ועיצובים', en: 'DESIGNS', desc: 'קו בתער שנותן לתספורת חתימה.', img: img('burst-design') },
  { he: 'באז קאט', en: 'BUZZ CUT', desc: 'קצר, נקי ובלי חוכמות.', img: 'img/cuts/clipper.webp' },
];

export const WORK = [
  { he: 'ברסט פייד + קו', en: 'BURST + DESIGN', img: img('burst-design') },
  { he: 'ברסט מאלט', en: 'BURST MULLET', img: img('burst-mullet') },
  { he: 'מאלט מתולתל', en: 'CURLY MULLET', img: img('curly-mullet') },
  { he: 'מוד קאט', en: 'MOD CUT', img: img('mod-cut') },
  { he: 'דרופ פייד', en: 'DROP FADE', img: img('drop-fade') },
  { he: 'ברסט על תלתלים', en: 'CURLY BURST', img: img('curly-burst') },
  { he: 'לואו טייפר', en: 'LOW TAPER', img: img('low-taper-wavy') },
  { he: 'מאלט מאחור', en: 'BACK VIEW', img: img('curly-burst-back') },
  { he: 'ברסט פייד', en: 'BURST FADE', img: img('burst-wavy') },
  { he: 'מיד פייד', en: 'MID FADE', img: img('mid-fade-back') },
  { he: 'טייפר מתולתל', en: 'CURLY TAPER', img: img('low-taper-curly') },
  { he: 'טייפר + פוני', en: 'TAPER FRINGE', img: img('taper-fringe') },
  { he: 'טייפר קלאסי', en: 'CLASSIC TAPER', img: img('taper-straight') },
];
