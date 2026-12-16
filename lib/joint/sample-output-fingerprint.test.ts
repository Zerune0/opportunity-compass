/**
 * 示例场景的输出逐字节不变（C2 验收：导入名单的保护只作用于 origin = 'imported'）。
 *
 * 下面的指纹是 C2 改动之前（main 652d2f4）对三个示例场景算出的 SHA-256（JSON.stringify 的结果）：障碍汇总、
 * What-if（默认 / 匿名化后 / 选底线 / 权衡模式 / 做不到的要求）、solveJoint、compareBaselines、anonymizeScenarioForClient。
 * C2 的改动（origin、受保护的视图、措辞按来源）不得改变其中任何一个。
 * 以后**有意**改动示例数据或示例场景的文字时，这个测试会失败：确认改动是有意的之后，按失败信息里的新指纹更新下表。
 * 2026-12：device-loan / venue-tradeoff 的示例机会标题与 summary 去掉了开发用的「Placeholder」字样（Organizer 页面显示问题），
 * 相关指纹按此更新（含 anonymize：它也带机会标题）。
 * 2026-12-16：示例机会的截止 / 开始 / 结束日期（及时段标签）整体后移 104 周（星期几不变），因为原日期已经过去；
 * evaluation_date 不变。三个场景的 anon（它带机会日期）指纹变了；device-loan 的 solve / baselines / What-if 输出里带时段标签
 * （2027-01-09-day → 2029-01-06-day），所以它们的指纹也变了——已核对：把时段标签换回去后，新旧输出逐字节相同。
 */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { summarizeBarriers } from './barrier-report';
import { compareBaselines } from './baselines';
import { anonymizeScenarioForClient } from './scenario-utils';
import { SCENARIOS } from './scenarios';
import { solveJoint } from './solve';
import { defaultWhatIfInput, runWhatIf, runWhatIfWithPlan } from './whatif';

const FINGERPRINTS: Record<string, string> = {
  'device-loan:barriers': '04b2710a6cbb3eff11f13136ce3d5aa3ea195e4b3ce9992a5171eaf33923a3b0',
  'device-loan:whatif-default': '2cd3b4cb45e375a19e8cad1062567bf4d2d62c9d4f025b8f63959856dd31ca44',
  'device-loan:whatif-anon-default': '64c4412613847ca6b1833822f697a0bb3799cd84709cf7c2234cd06a05cf4760',
  'device-loan:whatif-floor': '07b54fa687c5b97608dead936affcd97b95587eaf4ef71278f16ec615dd1b9a0',
  'device-loan:whatif-tradeoff': '7147dc2be5b219eb4161f06ba62fa9a773efa1dd207454e38a5ed21f2b899b66',
  'device-loan:whatif-infeasible': '4a2a9618f99ca8df790329ba9d7b2550c06162bfc5d359409662ee5e561f4a82',
  'device-loan:solve': 'e3e0fd3d8cb3ed0b450941be33115e064e3033bf185c34a7cf51b3f9ff7509b6',
  'device-loan:baselines': 'e303af16bbc8f050be060c1b4408f41f2a9b94f7e6226a14f4ccec47ce8d9cac',
  'device-loan:anon': '0ea6f3608d2fb3562b9ec94be78c4be49f6498b6766c043b2a26e207d7782c75',
  'venue-tradeoff:barriers': 'a1eb0a88f91a8efcadb0454817af302e8029f599589690586d725090495baa46',
  'venue-tradeoff:whatif-default': '929dc231465ffce9e4be4ff3042fc1636862720b24a13a0788c77a536be3e85a',
  'venue-tradeoff:whatif-anon-default': 'bca3d808abe2670f493a2a750249fd73ff62c51a86c8f32336b8e3189c78ce39',
  'venue-tradeoff:whatif-floor': '35d5aa045b6891023425dc645e3a18a8fdfae8d5ef62c28066b84cefb6d7c59c',
  'venue-tradeoff:whatif-tradeoff': 'fe444d239e24b4dcbac5a3668251ac9162d53ce9614ff0a512113cc2619f6823',
  'venue-tradeoff:whatif-infeasible': '7a3b707dd114d9deeccc07a16ccc5208fe2bcde15f44f7ba1ccbbb6bd1c65389',
  'venue-tradeoff:solve': '58291b1e3b49c8690fe644816c92795bae004175e7e6904a8458c7735844f5c5',
  'venue-tradeoff:baselines': '9bcd78d8865bfea6c3cefa78c06628aed3bf612de35a0c9df4c27d27c46c5eab',
  'venue-tradeoff:anon': '6bd73e1df30dccaf54c73ca3d93ea4b333f5733b24f50b17b209841e982fb686',
  'shared-support:barriers': '2a0e13509270564a3713876ccb54b709f55052500b33bb7ff65099d3c3a9dcfc',
  'shared-support:whatif-default': '65a74f19cb25d561a3f5ce301687b276d6c457dc548adafdda052f17c9ffdef2',
  'shared-support:whatif-anon-default': '38c9e7b6515105a4fab8f134d13346d712ebc13fd5f26bbbabb832c490b49552',
  'shared-support:whatif-floor': 'b2483e6932fe2c2fe8fbb2c78b05e330b3502b2bc72fbf022b5f65d007f06863',
  'shared-support:whatif-tradeoff': 'ec9ffa36e2073326cebea98bf7143d8ba956f61cdb996a17e0cbb451785b0dc5',
  'shared-support:whatif-infeasible': '50492263dec9725d0d4de792a7ecc429e2541fe81383f7e6d538907f1ea936ea',
  'shared-support:solve': '33a01a9ef13e5394b32464dab2ea127288df2acfb9e9615b964efb838e0fc8cc',
  'shared-support:baselines': 'ff8dffefbdb1c4a466f7fdc4c93c90a889d3f5f2947606b25c7cc38a8b49d9ef',
  'shared-support:anon': '9c93817634d901abca7277170bc10777ef2183dc8278858d033164c5dd3b08d4',
};

const sha = (x: unknown) => createHash('sha256').update(JSON.stringify(x)).digest('hex');

describe('示例场景的输出与 C2 之前逐字节相同', () => {
  for (const e of SCENARIOS) {
    it(e.id, () => {
      const s = e.scenario;
      const a = anonymizeScenarioForClient(s);
      const floors = e.suggestedFairnessFloors;
      const actual: Record<string, string> = {
        barriers: sha(summarizeBarriers(s)),
        'whatif-default': sha(runWhatIf(s, defaultWhatIfInput(s), floors)),
        'whatif-anon-default': sha(runWhatIfWithPlan(a, defaultWhatIfInput(a), floors)),
        'whatif-floor': sha(runWhatIf(a, { ...defaultWhatIfInput(a), fairnessFloorIds: floors.map((f) => f.id) }, floors)),
        'whatif-tradeoff': sha(runWhatIf(a, { ...defaultWhatIfInput(a), mode: 'tradeoff', lossCap: 3, minGain: 1 }, floors)),
        'whatif-infeasible': sha(
          runWhatIf(a, { ...defaultWhatIfInput(a), minGain: 99, fairnessFloorIds: floors.map((f) => f.id), minRatioOverrides: { [floors[0].id]: 1 } }, floors),
        ),
        solve: sha(solveJoint(s)),
        baselines: sha(compareBaselines(s)),
        anon: sha(a),
      };
      const expected = Object.fromEntries(Object.keys(actual).map((k) => [k, FINGERPRINTS[`${e.id}:${k}`]]));
      expect(actual).toEqual(expected);
    });
  }
});
