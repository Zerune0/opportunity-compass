/**
 * 「登录的人还是不是这个账号」的检查搬到了 ../same-account.ts（几个页面共用，审核 R2-1）；这里只转出它，
 * 以前从这里 import 的地方照样能用。
 */
export { accountChanged } from '../same-account';
