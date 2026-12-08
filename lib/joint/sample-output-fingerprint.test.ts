/**
 * 示例场景的输出逐字节不变（C2 验收：导入名单的保护只作用于 origin = 'imported'）。
 *
 * 下面的指纹是 C2 改动之前（main 652d2f4）对三个示例场景算出的 SHA-256（JSON.stringify 的结果）：障碍汇总、
 * What-if（默认 / 匿名化后 / 选底线 / 权衡模式 / 做不到的要求）、solveJoint、compareBaselines、anonymizeScenarioForClient。
 * C2 的改动（origin、受保护的视图、措辞按来源）不得改变其中任何一个。
 * 以后**有意**改动示例数据或示例场景的文字时，这个测试会失败：确认改动是有意的之后，按失败信息里的新指纹更新下表。
 * 2026-12：device-loan / venue-tradeoff 的示例机会标题与 summary 去掉了开发用的「Placeholder」字样（Organizer 页面显示问题），
 * 相关指纹按此更新（含 anonymize：它也带机会标题）。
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
  'device-loan:whatif-default': '2851618f0cbbf4bb364da0a1ad6a42b609f079e2498a15ca0dfe64f0033a3fed',
  'device-loan:whatif-anon-default': 'db7185e9b0366bb772795f90ccdf3b36112d4bd8c3ae410ff768a72012c7fa5e',
  'device-loan:whatif-floor': '9ce318e67bf576f30a354da4528a76d1851a1d1bfb542780a3764b248fae51ec',
  'device-loan:whatif-tradeoff': '9b7ec67a16767d3acbed616bed86804476451e85f7a75ef1300bebc20837b00b',
  'device-loan:whatif-infeasible': 'd394ca750c9bc17fb156d162e7840161a556b6917e20c4c18f4391d5aa5cb6af',
  'device-loan:solve': 'ca697972f92181321ec0a48c8b48f8be9358f428aa1accebf346e78e51e57c8a',
  'device-loan:baselines': '12146f872cb5ecf361025813053fd41650995616b44fb942df397d66dae637b1',
  'device-loan:anon': 'f13a47f9831b65b8839b3076517beeddd73e85a45bbffb6c9cfd3c3c4f9b1021',
  'venue-tradeoff:barriers': 'a1eb0a88f91a8efcadb0454817af302e8029f599589690586d725090495baa46',
  'venue-tradeoff:whatif-default': '929dc231465ffce9e4be4ff3042fc1636862720b24a13a0788c77a536be3e85a',
  'venue-tradeoff:whatif-anon-default': 'bca3d808abe2670f493a2a750249fd73ff62c51a86c8f32336b8e3189c78ce39',
  'venue-tradeoff:whatif-floor': '35d5aa045b6891023425dc645e3a18a8fdfae8d5ef62c28066b84cefb6d7c59c',
  'venue-tradeoff:whatif-tradeoff': 'fe444d239e24b4dcbac5a3668251ac9162d53ce9614ff0a512113cc2619f6823',
  'venue-tradeoff:whatif-infeasible': '7a3b707dd114d9deeccc07a16ccc5208fe2bcde15f44f7ba1ccbbb6bd1c65389',
  'venue-tradeoff:solve': '58291b1e3b49c8690fe644816c92795bae004175e7e6904a8458c7735844f5c5',
  'venue-tradeoff:baselines': '9bcd78d8865bfea6c3cefa78c06628aed3bf612de35a0c9df4c27d27c46c5eab',
  'venue-tradeoff:anon': '9ee4835e3d116678061ceed3f04b1ee87c49a270450805a428f6e60f37d0ebd0',
  'shared-support:barriers': '2a0e13509270564a3713876ccb54b709f55052500b33bb7ff65099d3c3a9dcfc',
  'shared-support:whatif-default': '65a74f19cb25d561a3f5ce301687b276d6c457dc548adafdda052f17c9ffdef2',
  'shared-support:whatif-anon-default': '38c9e7b6515105a4fab8f134d13346d712ebc13fd5f26bbbabb832c490b49552',
  'shared-support:whatif-floor': 'b2483e6932fe2c2fe8fbb2c78b05e330b3502b2bc72fbf022b5f65d007f06863',
  'shared-support:whatif-tradeoff': 'ec9ffa36e2073326cebea98bf7143d8ba956f61cdb996a17e0cbb451785b0dc5',
  'shared-support:whatif-infeasible': '50492263dec9725d0d4de792a7ecc429e2541fe81383f7e6d538907f1ea936ea',
  'shared-support:solve': '33a01a9ef13e5394b32464dab2ea127288df2acfb9e9615b964efb838e0fc8cc',
  'shared-support:baselines': 'ff8dffefbdb1c4a466f7fdc4c93c90a889d3f5f2947606b25c7cc38a8b49d9ef',
  'shared-support:anon': 'd9fcfbbfba9aa998fc719ef732b4df5d10332248f2330a135af7a2e41e51bba9',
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
