/**
 * 表头：规范化、识别列判断、列字母、回显截断。
 */
import { describe, expect, it } from 'vitest';
import { COLUMN_NAMES } from './columns';
import { cleanHeaderText, columnLetter, echo, isIdentifyingHeader, normalizeHeader, stripInvisible, trimCell } from './header';

/** 测试里用到的看不见的字符（写成转义，源码里看得见）。 */
const ZWSP = String.fromCharCode(0x200b);
const ZWNJ = String.fromCharCode(0x200c);
const RLM = String.fromCharCode(0x200f);
const RLO = String.fromCharCode(0x202e);
const PDF = String.fromCharCode(0x202c);
const LRI = String.fromCharCode(0x2066);
const PDI = String.fromCharCode(0x2069);
const WJ = String.fromCharCode(0x2060);
const BOM = String.fromCharCode(0xfeff);

describe('normalizeHeader', () => {
  it('去 BOM 和首尾空白、拆驼峰、转小写、空格 / 连字符 / 句点换成下划线', () => {
    expect(normalizeHeader('  Hours Per Week ')).toBe('hours_per_week');
    expect(normalizeHeader('hoursPerWeek')).toBe('hours_per_week');
    expect(normalizeHeader('HOURS-PER-WEEK')).toBe('hours_per_week');
    expect(normalizeHeader('﻿grade')).toBe('grade');
    expect(normalizeHeader('budgetUSD')).toBe('budget_usd');
    expect(normalizeHeader('Self.Reported.Status')).toBe('self_reported_status');
    expect(normalizeHeader('Age  Band')).toBe('age_band');
    expect(normalizeHeader('Self-Reported Status')).toBe('self_reported_status');
    expect(normalizeHeader('IDNumber')).toBe('id_number');
    expect(normalizeHeader('studentID')).toBe('student_id');
  });

  it('模板列名规范化后不变', () => {
    for (const name of COLUMN_NAMES) expect(normalizeHeader(name)).toBe(name);
  });

  it('零宽字符、BOM、双向控制字符在任何位置都去掉，再规范化', () => {
    expect(normalizeHeader(`gra${ZWSP}de`)).toBe('grade');
    expect(normalizeHeader(`${BOM}${LRI}country${PDI}`)).toBe('country');
    expect(normalizeHeader(`hours${WJ}_per_week${RLM}`)).toBe('hours_per_week');
    expect(normalizeHeader(`${RLO}state${PDF}`)).toBe('state');
    expect(cleanHeaderText(` ${ZWSP} `)).toBe('');
    for (const name of COLUMN_NAMES) expect(normalizeHeader(`${ZWSP}${name}${BOM}`)).toBe(name);
  });
});

describe('stripInvisible / trimCell', () => {
  it('stripInvisible 去掉全部零宽 / 双向控制字符', () => {
    expect(stripInvisible(`a${ZWSP}b${ZWNJ}c${RLO}d${PDF}e${LRI}f${PDI}g${WJ}h${BOM}`)).toBe('abcdefgh');
  });

  it('也去掉软连字符 U+00AD、阿拉伯字母标记 U+061C、蒙古文元音分隔符 U+180E（表头、回显、单元格首尾都一样）', () => {
    const SHY = String.fromCharCode(0x00ad);
    const ALM = String.fromCharCode(0x061c);
    const MVS = String.fromCharCode(0x180e);
    expect(stripInvisible(`la${SHY}p${ALM}to${MVS}p`)).toBe('laptop');
    expect(normalizeHeader(`hours${SHY}_per_week${MVS}`)).toBe('hours_per_week');
    expect(echo(`${ALM}bus${SHY}`)).toBe('bus');
    expect(trimCell(`${MVS} US ${SHY}`)).toBe('US');
  });

  it('trimCell 只去首尾（连同空白），中间的保留', () => {
    expect(trimCell(`${ZWSP} US ${BOM}`)).toBe('US');
    expect(trimCell(`  ${RLM}${LRI}`)).toBe('');
    expect(trimCell(`a${ZWNJ}b`)).toBe(`a${ZWNJ}b`);
    expect(trimCell('  laptop \t')).toBe('laptop');
  });
});

describe('isIdentifyingHeader', () => {
  it('提案里的例子与常见变体都判为识别列', () => {
    for (const h of [
      'Student Name',
      'school_name',
      'E-mail',
      'student_id',
      'date_of_birth',
      'studentName',
      'StudentName',
      'fullname',
      'studentname',
      'Name:',
      'name1',
      'First Name',
      'Phone #',
      'Mobile',
      'Home Address',
      'Street',
      'Zip',
      'ZIP code',
      'Postal Code',
      'DOB',
      'Birthday',
      'SSN',
      'ID',
      'IDNumber',
      'id2',
      'Tel.',
      'Parent/Guardian',
      'Emergency contact',
      'Campus',
      'Nickname',
      '姓名',
      '学生姓名',
      '名字',
      '學校',
      '电话',
      '身份证号',
      'nombre',
      'Apellido',
      'Escuela',
      'correo electrónico',
      'Teléfono',
      'telefono',
      'Dirección',
    ]) {
      expect(isIdentifyingHeader(h), h).toBe(true);
    }
  });

  it('短词（id、tel、zip、dob、ssn）只按整词查：valid、kid_count、hotel 不算', () => {
    for (const h of ['notes', 'city', 'valid', 'kid_count', 'hotel', 'zipper_size', 'hobbies', 'comments']) {
      expect(isIdentifyingHeader(h), h).toBe(false);
    }
  });

  it('审阅后补的词：D.O.B.、Student #、Student No.、Fecha de nacimiento 等', () => {
    for (const h of [
      'D.O.B.',
      'd.o.b',
      'S.S.N.',
      'I.D.',
      'Student #',
      'Student No.',
      'Student Number',
      'StudentNumber',
      'student_num',
      'Student',
      'students',
      'StudentID',
      'studentid',
      'SID',
      'First',
      'Last',
      'Initials',
      'Zipcode',
      'Postcode',
      'Cell',
      'Cell phone',
      'Cellphone',
      'Social Security',
      'Passport',
      'Fecha de nacimiento',
      'Celular',
      'Colegio',
      'Domicilio',
      'Matrícula',
      'matricula',
      'Padre',
      'Madre',
      'Tutor',
      '联系方式',
      '聯繫方式',
      '聯絡方式',
      '家长',
      '家長',
      '监护人',
      '監護人',
      '邮件',
      '郵件',
      '住址',
      '证件',
      '證件',
      '微信',
      `${ZWSP}Student Name`,
    ]) {
      expect(isIdentifyingHeader(h), h).toBe(true);
    }
  });

  it('C2 补充的词：DNI、cédula、alumno / alumna、estudiante、学生、學生（含常见变体）', () => {
    for (const h of [
      'DNI',
      'dni',
      'Nro DNI',
      'DNI_alumno',
      'Cédula',
      'cedula',
      'Número de cédula',
      'Alumno',
      'alumna',
      'Alumnos',
      'Nombre del alumno',
      'Estudiante',
      'estudiantes',
      'ID estudiante',
      '学生',
      '學生',
      '学生编号',
      '學生編號',
      `${ZWSP}学生`,
    ]) {
      expect(isIdentifyingHeader(h), h).toBe(true);
    }
  });

  it('dni 是短词，只按整词查：含这三个字母的普通词不算', () => {
    for (const h of ['hidden_fee', 'midnight_hours', 'kidnie']) expect(isIdentifyingHeader(h), h).toBe(false);
  });

  it('student 只在单独成列或带编号时算；first / last / cell 只按整词查', () => {
    for (const h of ['student_status', 'number', 'number_of_siblings', 'elastic', 'excellent', 'cellar', 'blasted']) {
      expect(isIdentifyingHeader(h), h).toBe(false);
    }
  });

  it('模板列名都不是识别列', () => {
    for (const name of COLUMN_NAMES) expect(isIdentifyingHeader(name), name).toBe(false);
  });
});

describe('columnLetter', () => {
  it('与 Excel 顶部的列字母一致', () => {
    expect([0, 1, 9, 25, 26, 27, 51, 52, 701, 702].map(columnLetter)).toEqual(['A', 'B', 'J', 'Z', 'AA', 'AB', 'AZ', 'BA', 'ZZ', 'AAA']);
  });
});

describe('echo', () => {
  it('超过 30 个字符截断并加省略号；换行压成空格；不切开代理对', () => {
    expect(echo('short')).toBe('short');
    expect(echo('x'.repeat(30))).toBe('x'.repeat(30));
    expect(echo('x'.repeat(31))).toBe(`${'x'.repeat(30)}…`);
    expect(echo('a\nb\r\nc')).toBe('a b c');
    expect(echo('😀'.repeat(31))).toBe(`${'😀'.repeat(30)}…`);
  });

  it('去掉零宽 / 双向控制字符（不让它们改变文字方向或藏东西），再截断', () => {
    expect(echo(`${RLO}evil${PDF}`)).toBe('evil');
    expect(echo(`a${ZWSP}b${LRI}c${PDI}`)).toBe('abc');
    expect(echo(`${ZWSP.repeat(40)}${'x'.repeat(31)}`)).toBe(`${'x'.repeat(30)}…`);
  });
});
