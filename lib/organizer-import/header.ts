/**
 * 表头处理（纯函数）：规范化表头、认出「可能识别学生」的列、列字母（A、B…Z、AA…）、回显截断、单元格去空白。
 *
 * 看不见的字符：零宽字符、双向控制字符、软连字符等（U+00AD、U+061C、U+180E、U+200B–U+200F、U+202A–U+202E、
 * U+2060–U+2069、U+FEFF）
 * - 表头：任何位置都去掉，再规范化（所以「grade」后面藏一个零宽空格也算 grade）；
 * - 回显（echo）：任何位置都去掉（不让它们在页面上改变文字方向或藏东西）；
 * - 单元格的值：trimCell 去掉首尾的（和首尾空白一起去）；校验时除了非美国的州 / 省名称，
 *   其余各列再用 stripInvisible 去掉中间的（./import 的 parseRow），免得 `lap<ZWSP>top` 报一个看起来一模一样的错。
 *
 * 规范化（匹配模板列名用）：去掉上面这些字符和首尾空白 → 拆开驼峰（studentName → student_Name）→ 转小写 →
 * 空格、连字符、句点换成下划线 → 合并连续下划线、去掉首尾下划线。所以 `Hours Per Week`、`hoursPerWeek`、
 * `HOURS-PER-WEEK` 都算 `hours_per_week`。
 *
 * 识别列（提案第 2 节 A，审阅后补了词）：规范化后正好是模板列名的永远不算（调用方先排除）。其余的：
 * - 拆成词（任何非字母数字都算分隔，字母与数字之间也拆开），任何一个词等于词表里的词 → 拒绝；
 * - 整个表头的字母数字连起来等于词表里的词也算（`D.O.B.` → dob，`S.S.N.` → ssn）；
 * - 只有一个词 student / students（`Student`、`Student #`），或 student 加编号词（`Student No.`、`Student Number`）；
 * - 4 个字母以上的英文 / 西班牙语词和全部中文词还按子串查（`StudentName`、`fullname`、`学生姓名` 都命中），
 *   但 first、last、cell、social、security 只按整词查；
 * - 短词（id、tel、zip、dob、ssn、sid、dni）只按整词查，避免 `valid`、`kid_count` 之类误伤。
 * - C2 补充的词：dni、cedula / cédula、alumno、alumna、estudiante、学生、學生。与英文的 student 不同，它们按普通词处理
 *   （4 个字母以上的西语词与中文词也按子串查：`Alumnos`、`学生编号` 都命中）——宁可多拦；模板的 9 个列名都不含这些词。
 * 西班牙语的重音先去掉再比（teléfono 与 telefono 都命中）。中文另收繁体写法。
 * 子串规则会把 `smartphone`、`high_school` 这类列也判成识别列——它们本来就不是模板列，整份照样拒绝，
 * 只是说明文字不同；宁可多拦。
 */

/** 回显单元格值 / 表头时最多保留的字符数（提案第 3 节）。 */
export const ECHO_MAX_CHARS = 30;

/** 零宽字符、双向控制字符（含阿拉伯字母标记 U+061C）、软连字符 U+00AD、蒙古文元音分隔符 U+180E、BOM。 */
const INVISIBLE = '\\u00AD\\u061C\\u180E\\u200B-\\u200F\\u202A-\\u202E\\u2060-\\u2069\\uFEFF';
const INVISIBLE_RE = new RegExp(`[${INVISIBLE}]`, 'g');
const EDGE_RE = new RegExp(`^[\\s${INVISIBLE}]+|[\\s${INVISIBLE}]+$`, 'g');

/** 去掉上面这些看不见的字符（任何位置）。 */
export function stripInvisible(text: string): string {
  return text.replace(INVISIBLE_RE, '');
}

/** 单元格的值：去掉首尾的空白和看不见的字符（中间的不动）。 */
export function trimCell(text: string): string {
  return text.replace(EDGE_RE, '');
}

/** 英文词表（提案第 2 节 A，审阅后补充）。 */
const IDENTIFYING_WORDS_EN = [
  'name',
  'firstname',
  'lastname',
  'surname',
  'nickname',
  'first',
  'last',
  'initials',
  'school',
  'campus',
  'email',
  'mail',
  'phone',
  'mobile',
  'cell',
  'cellphone',
  'tel',
  'address',
  'street',
  'zip',
  'zipcode',
  'postal',
  'postcode',
  'birth',
  'birthday',
  'birthdate',
  'dob',
  'id',
  'studentid',
  'studentnumber',
  'sid',
  'ssn',
  'social',
  'security',
  'passport',
  'parent',
  'guardian',
  'contact',
];

/** 中文（简体，另加繁体写法）与西班牙语的常见写法。 */
const IDENTIFYING_WORDS_OTHER = [
  '姓名',
  '名字',
  '学校',
  '學校',
  '邮箱',
  '郵箱',
  '邮件',
  '郵件',
  '电话',
  '電話',
  '手机',
  '手機',
  '地址',
  '住址',
  '生日',
  '出生',
  '学号',
  '學號',
  '身份证',
  '身份證',
  '证件',
  '證件',
  '联系方式',
  '聯繫方式',
  '聯絡方式',
  '家长',
  '家長',
  '监护人',
  '監護人',
  '微信',
  // C2 补充：「学生」本身（中文表头常写「学生」「学生姓名」「学生编号」，整列多半是姓名或编号）。
  '学生',
  '學生',
  'nombre',
  'apellido',
  'escuela',
  'colegio',
  'correo',
  'teléfono',
  'celular',
  'dirección',
  'domicilio',
  'nacimiento',
  'matrícula',
  'padre',
  'madre',
  'tutor',
  // C2 补充：西语的证件号（DNI、cédula）与「学生」（alumno / alumna / estudiante，整列多半是姓名或编号）。
  'dni',
  'cedula',
  'cédula',
  'alumno',
  'alumna',
  'estudiante',
];

/** 4 个字母以上但只按整词查的词（按子串会误伤 elastic、excellent 之类）。 */
const TOKEN_ONLY_WORDS: ReadonlySet<string> = new Set(['first', 'last', 'cell', 'social', 'security']);
/** 单独成列就算识别列的词。 */
const STUDENT_WORDS: ReadonlySet<string> = new Set(['student', 'students']);
/** 和 student 一起出现就算识别列的编号词（Student No.、Student Number）。 */
const STUDENT_NUMBER_WORDS: ReadonlySet<string> = new Set(['number', 'no', 'num', 'nr', 'nbr']);

/** 去掉重音等组合符号（é → e）。 */
function stripAccents(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '');
}

const ALL_WORDS = [...IDENTIFYING_WORDS_EN, ...IDENTIFYING_WORDS_OTHER].map((w) => stripAccents(w.toLowerCase()));
const WORD_SET: ReadonlySet<string> = new Set(ALL_WORDS);
/** 按子串查的词：4 个字母以上的拉丁字母词（整词词表里的除外），以及全部非拉丁字母的词（中文）。 */
const SUBSTRING_WORDS: readonly string[] = ALL_WORDS.filter((w) => (w.length >= 4 && !TOKEN_ONLY_WORDS.has(w)) || /[^a-z]/.test(w));

/** 非字母、非数字的字符（Unicode）。用构造函数写，避免编译目标 ES2017 不认 \p{…} 字面量。 */
const NON_ALNUM = new RegExp('[^\\p{L}\\p{N}]+', 'gu');

/** 去掉零宽 / 双向控制字符（含 BOM）与首尾空白：回显用的表头原文。 */
export function cleanHeaderText(raw: string): string {
  return stripInvisible(raw).trim();
}

/** 规范化表头（见文件头）。 */
export function normalizeHeader(raw: string): string {
  return cleanHeaderText(raw)
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2')
    .toLowerCase()
    .replace(/[-\s.]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
}

/**
 * 这个表头是不是可能识别学生的列（姓名、学校、邮箱、电话、地址、出生日期、证件号……）。
 * 调用方先排除正好是模板列名的表头（模板列名永远不算）。
 */
export function isIdentifyingHeader(raw: string): boolean {
  const norm = stripAccents(normalizeHeader(raw));
  const spaced = norm.replace(/([a-z])([0-9])/g, '$1_$2').replace(/([0-9])([a-z])/g, '$1_$2');
  const tokens = spaced.split(NON_ALNUM).filter((t) => t !== '');
  if (tokens.some((t) => WORD_SET.has(t))) return true;
  const joined = tokens.join('');
  if (WORD_SET.has(joined)) return true;
  if (tokens.length === 1 && STUDENT_WORDS.has(tokens[0])) return true;
  if (tokens.some((t) => STUDENT_WORDS.has(t)) && tokens.some((t) => STUDENT_NUMBER_WORDS.has(t))) return true;
  return SUBSTRING_WORDS.some((w) => norm.includes(w) || joined.includes(w));
}

/** 列字母：0 → A，25 → Z，26 → AA（与 Excel 顶部的列字母一致）。 */
export function columnLetter(index: number): string {
  let n = index + 1;
  let s = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/**
 * 回显用：去掉零宽 / 双向控制字符，换行等空白压成一个空格，超过 ECHO_MAX_CHARS 个字符时截断并加「…」。
 * 按字符（码点）截，不会切开表情符号之类的代理对。
 */
export function echo(text: string, max: number = ECHO_MAX_CHARS): string {
  const flat = stripInvisible(text).replace(/\s+/g, ' ').trim();
  const chars = Array.from(flat);
  return chars.length <= max ? flat : `${chars.slice(0, max).join('')}…`;
}
