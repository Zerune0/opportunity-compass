/**
 * Connect 云端页面显示的每一个网址（任务的官方链接、发布者的机构网址……）都先经过这里：只有看起来安全的网址才变成
 * 链接、才把地址显示出来；否则页面不画链接，只说一句「The link is not shown because its address looks unsafe.」
 * （每个页面用自己目录里的那句）。纯函数，不读浏览器、不读时钟。
 *
 * 规则（审核 A 的 L6；client 现在接受数据库能存的任何文字，是不是链接由页面在这里决定）：
 * - 以小写的 https:// 开头，后面有东西；
 * - 每个字符都是可打印的 ASCII（0x21–0x7E）：没有空格、制表符、换行，没有控制字符，没有 U+202E 这类方向控制或
 *   零宽字符，也没有任何非 ASCII 字符（看起来像拉丁字母的西里尔字母等），所以显示出来的地址就是链接真正去的地方；
 * - 没有反斜杠（审核 R2-3：浏览器把 https 网址里的 \ 当作 /，https://evil.example\@good.example/ 读起来像去
 *   good.example，其实去 evil.example）；
 * - 浏览器能把它解析成 https 网址，有主机名，而且没有「用户名:密码@」（https://good.example@evil.example/ 这种
 *   会让人看错要去哪里）；
 * - 解析器什么都没改（审核 R2-3）：new URL(text).href 就是原文，或者原文后面加一个 /（https://example.org →
 *   https://example.org/）。大写的主机名、默认端口 :443、https:///x、/./ 和 /../、要编码的字符（" < > ` { } 等）
 *   都会被解析器改写，这样的地址不显示：显示的和真正去的必须是同一串字。
 * 通过时原样返回（显示的地址和 href 是同一串字），否则 null。
 * 发布者的表单在保存之前用同一个函数检查（审核 T-1，../publisher/present 的 profileProblemsOf、draftProblems、
 * submitProblems 里的 link_not_exact）：学生看不到的地址先在那里拒绝。
 */

const PRINTABLE_ASCII = /^[\x21-\x7e]+$/;

export function safeHttpsUrl(text: string | null | undefined): string | null {
  if (typeof text !== 'string' || !text.startsWith('https://') || text.length <= 'https://'.length) return null;
  if (!PRINTABLE_ASCII.test(text) || text.includes('\\')) return null;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.hostname === '' || url.username !== '' || url.password !== '') return null;
  // 解析器改写了什么（除了在只有主机名的地址后面加 /）：显示的地址不是真正去的地方。
  if (url.href !== text && url.href !== `${text}/`) return null;
  return text;
}
