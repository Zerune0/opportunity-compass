/**
 * 手写 CSV 解析器（RFC 4180）的边界情况，以及分隔符检测。
 */
import { describe, expect, it } from 'vitest';
import { detectDelimiter, parseCsv, stripBom } from './csv';

const records = (text: string) => {
  const r = parseCsv(text);
  if (!r.ok) throw new Error(`parse failed: ${JSON.stringify(r)}`);
  return r.records;
};

describe('parseCsv', () => {
  it('普通的逗号分隔：LF 与 CRLF 结果相同，末尾一个换行不产生空记录', () => {
    expect(records('a,b,c\n1,2,3\n')).toEqual([
      ['a', 'b', 'c'],
      ['1', '2', '3'],
    ]);
    expect(records('a,b,c\r\n1,2,3\r\n')).toEqual(records('a,b,c\n1,2,3\n'));
    expect(records('a,b,c\n1,2,3')).toEqual(records('a,b,c\n1,2,3\n'));
  });

  it('单独的 CR 也算换行（旧版 Mac 的 Excel）', () => {
    expect(records('a,b\r1,2\r')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });

  it('空文本 → 没有记录；只有一个换行 → 一条空记录', () => {
    expect(records('')).toEqual([]);
    expect(records('\n')).toEqual([['']]);
  });

  it('多余的空行照样是（空）记录，由调用方决定跳过', () => {
    expect(records('a\n\n,,\nb\n\n')).toEqual([['a'], [''], ['', '', ''], ['b'], ['']]);
  });

  it('开头的 BOM 被去掉；只去开头的一个', () => {
    expect(records('﻿grade,country\n9,US\n')).toEqual([
      ['grade', 'country'],
      ['9', 'US'],
    ]);
    expect(stripBom('﻿x')).toBe('x');
    expect(stripBom('x﻿')).toBe('x﻿');
  });

  it('双引号字段：里面的逗号、"" 转义、换行（LF 与 CRLF）都原样保留', () => {
    expect(records('"a,b","say ""hi""","line1\nline2","x\r\ny"\n')).toEqual([['a,b', 'say "hi"', 'line1\nline2', 'x\r\ny']]);
    expect(records('"",""\n')).toEqual([['', '']]);
    expect(records('"""quoted"""\n')).toEqual([['"quoted"']]);
  });

  it('末尾的分隔符产生一个空字段；连续分隔符产生空字段', () => {
    expect(records('a,,b,\n')).toEqual([['a', '', 'b', '']]);
    expect(records(',')).toEqual([['', '']]);
  });

  it('不 trim：首尾空格原样保留', () => {
    expect(records(' a , b \n')).toEqual([[' a ', ' b ']]);
  });

  it('宽松：没加引号的字段中间的引号当普通字符；闭合引号后多出的字符原样接上', () => {
    expect(records('ab"c,d\n')).toEqual([['ab"c', 'd']]);
    expect(records('"abc"def,g\n')).toEqual([['abcdef', 'g']]);
  });

  it('引号一直没闭合 → 失败，并给出引号开始的记录号（= 表格行号）', () => {
    expect(parseCsv('grade,state\n9,US\n10,"Ontario\n11,ON\n')).toEqual({ ok: false, error: 'unclosed_quote', record: 3 });
    expect(parseCsv('"')).toEqual({ ok: false, error: 'unclosed_quote', record: 1 });
  });

  it('可以按分号或制表符解析', () => {
    expect(parseCsv('a;b\n1;"2;3"\n', ';')).toEqual({ ok: true, records: [['a', 'b'], ['1', '2;3']] });
    expect(parseCsv('a\tb\n1\t2\n', '\t')).toEqual({ ok: true, records: [['a', 'b'], ['1', '2']] });
  });
});

describe('detectDelimiter', () => {
  it('逗号文件、单列文件 → 逗号', () => {
    expect(detectDelimiter('grade,country\n9,US\n')).toBe(',');
    expect(detectDelimiter('grade\n9\n')).toBe(',');
    expect(detectDelimiter('')).toBe(',');
  });

  it('分号文件（欧洲版 Excel）与制表符文件被认出来', () => {
    expect(detectDelimiter('grade;country;state\n9;US;CA\n')).toBe(';');
    expect(detectDelimiter('grade\tcountry\tstate\n9\tUS\tCA\n')).toBe('\t');
  });

  it('只看第一行非空行；数据里 devices 的分号不影响；引号里的分隔符不算', () => {
    expect(detectDelimiter('grade,devices\n9,laptop;tablet;webcam\n')).toBe(',');
    expect(detectDelimiter('\n;;;\n﻿grade,country\n')).toBe(',');
    expect(detectDelimiter('"a;b;c",d\n')).toBe(',');
    expect(detectDelimiter('\r\n\r\ngrade;country\r\n')).toBe(';');
  });
});
