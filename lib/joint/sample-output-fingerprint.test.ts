/**
 * 示例场景的输出逐字节不变（C2 验收：导入名单的保护只作用于 origin = 'imported'）。
 *
 * 下面的指纹是 C2 改动之前（main 652d2f4）对三个示例场景算出的 SHA-256（JSON.stringify 的结果）：障碍汇总、
 * What-if（默认 / 匿名化后 / 选底线 / 权衡模式 / 做不到的要求）、solveJoint、compareBaselines、anonymizeScenarioForClient。
 * C2 的改动（origin、受保护的视图、措辞按来源）不得改变其中任何一个。
 * 以后**有意**改动示例数据或示例场景的文字时，这个测试会失败：确认改动是有意的之后，按失败信息里的新指纹更新下表。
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
  'device-loan:anon': 'a2fa5552216c6b0fa1a7eb655774627c8a5859a427f55b6a4c7d44836874d438',
  'venue-tradeoff:barriers': 'a1eb0a88f91a8efcadb0454817af302e8029f599589690586d725090495baa46',
  'venue-tradeoff:whatif-default': 'db2cb55614adaf9cec23aca9b4d31b9b8dfb864a9dd5b2dc8ef6d156c56b43e4',
  'venue-tradeoff:whatif-anon-default': '2da306b9c14888d1606c3bb07e04a8728b0c0e7614465596907cd2a14aa322b7',
  'venue-tradeoff:whatif-floor': 'd8bb5b6167baa1e197983b1664e986d5aa7e8a66653cbd282360e871c7d37d76',
  'venue-tradeoff:whatif-tradeoff': '75d9855c8bf93102a81a92d6d6e22d6e58f95cec2e415b13c8b1e008ca6cde31',
  'venue-tradeoff:whatif-infeasible': '8c46dfd1356f032b0b2a54a0366d8e1a935768857914dd686acb82760652c213',
  'venue-tradeoff:solve': '58291b1e3b49c8690fe644816c92795bae004175e7e6904a8458c7735844f5c5',
  'venue-tradeoff:baselines': '9bcd78d8865bfea6c3cefa78c06628aed3bf612de35a0c9df4c27d27c46c5eab',
  'venue-tradeoff:anon': 'a5c540413e83d3907915603692b0e7b176f53f00d6f1168722b9c5d208010acd',
  'shared-support:barriers': '2a0e13509270564a3713876ccb54b709f55052500b33bb7ff65099d3c3a9dcfc',
  'shared-support:whatif-default': '65a74f19cb25d561a3f5ce301687b276d6c457dc548adafdda052f17c9ffdef2',
  'shared-support:whatif-anon-default': '38c9e7b6515105a4fab8f134d13346d712ebc13fd5f26bbbabb832c490b49552',
  'shared-support:whatif-floor': 'b2483e6932fe2c2fe8fbb2c78b05e330b3502b2bc72fbf022b5f65d007f06863',
  'shared-support:whatif-tradeoff': 'ec9ffa36e2073326cebea98bf7143d8ba956f61cdb996a17e0cbb451785b0dc5',
  'shared-support:whatif-infeasible': '50492263dec9725d0d4de792a7ecc429e2541fe81383f7e6d538907f1ea936ea',
  'shared-support:solve': '33a01a9ef13e5394b32464dab2ea127288df2acfb9e9615b964efb838e0fc8cc',
  'shared-support:baselines': 'ff8dffefbdb1c4a466f7fdc4c93c90a889d3f5f2947606b25c7cc38a8b49d9ef',
  'shared-support:anon': 'b01800269fead50cd76f589d0d6f65478f429da8f8710e41d6b700eb5d8f5572',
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
