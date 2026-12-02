"use client";
import { StatusTag } from "../../../components/rpg";
import type { MatchExplanation, MatchReason } from "../../../lib/types";
import type { MessageKey } from "../../../messages/catalog";
import { EngineText, useQuestT } from "../quest-i18n";

const reasonKeys: Record<string, MessageKey> = {
  interest: "quests.reason.interest", eligibility: "quests.reason.eligibility", reachability: "quests.reason.reachability", format: "quests.reason.format",
  time: "quests.reason.time", cost: "quests.reason.cost", device: "quests.reason.device", transport: "quests.reason.transport",
};

function reasonTone(positive: MatchReason["positive"]) {
  if (positive === true) return { tone: "success" as const, key: "quests.reason.works" as const };
  if (positive === false) return { tone: "danger" as const, key: "quests.reason.problem" as const };
  return { tone: "warning" as const, key: "quests.reason.notEnough" as const };
}

/** Headings and tags are translated; the engine's summary and reasons go through EngineText (kept as written when unknown). */
export function MatchExplanationSection({ match }: { match: MatchExplanation }) {
  const { t } = useQuestT();
  return (
    <section className="rpg-card" aria-labelledby="match-heading">
      <h2 id="match-heading">{t("quests.match.title")}</h2>
      <p><EngineText text={match.summary} /></p>
      {match.reasons.length > 0 && (
        <ul className="quest-reason-grid">
          {match.reasons.map((reason, index) => {
            const { tone, key } = reasonTone(reason.positive);
            return (
              <li key={`${reason.kind}-${index}`} className="rpg-stack">
                <h3 className="rpg-row">
                  <span>{Object.hasOwn(reasonKeys, reason.kind) ? t(reasonKeys[reason.kind]) : String(reason.kind)}</span>
                  <StatusTag tone={tone}>{t(key)}</StatusTag>
                </h3>
                <p><EngineText text={reason.text} /></p>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
