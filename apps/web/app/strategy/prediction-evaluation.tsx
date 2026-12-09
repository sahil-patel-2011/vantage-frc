"use client";
import { useState } from "react";
import { TextBlockSkeleton } from "../../components/ui";
import type { ScoreReport } from "../../lib/strategy/score-grades";
type Evaluation = { modelVersion: string; matches: number; picks?:number; accuracy: number|null; logLoss: number; brier: number };
export function PredictionEvaluation({ orgId }: { orgId: string | null }) {
  return <Performance key={orgId} orgId={orgId} />;
}
function Performance({ orgId }: { orgId: string | null }) {
  const [scores, setScores] = useState<ScoreReport | null>(null);
  const [models, setModels] = useState<Evaluation[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <details
      className="strategy-evaluation app-card"
      onToggle={async (event) => {
        if (event.target !== event.currentTarget || !event.currentTarget.open || !orgId || busy) return;
        setBusy(true);
        try {
          const response = await fetch(`/api/strategy/evaluation?orgId=${encodeURIComponent(orgId)}`, {
            cache: "no-store",
          });
          const data = await response.json();
          if (!response.ok) throw new Error(data.error ?? "Could not evaluate predictions.");
          setModels(data.models);
          setScores(data.scores ?? null);
          setError("");
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : "Could not evaluate predictions.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <summary>Model performance</summary>
      <p>
        Only forecasts saved before the actual start count. Official score corrections update the comparison.
        Tied games count toward score error but not win probability.
      </p>
      {!busy && !error && scores?.models.length ? (
        <section>
          <h3>Score forecasts</h3>
          <p>
            Latest 500 graded calls per source. Public benchmarks use official field data only; your team’s
            adjustments stay private.
          </p>
          <dl>
            {scores.models.map((m) => (
              <div key={`${m.source}:${m.model}`}>
                <dt>
                  {m.source === "team" ? "Your team" : "Public benchmark"} · {m.model}
                </dt>
                <dd>
                  {m.matches} matches · {m.mae.toFixed(1)} points off per alliance · {m.exact} exact
                  scorelines{m.brier !== null ? ` · Brier ${m.brier.toFixed(3)}` : ""}
                  {m.coverage != null && m.intervals>0 ? ` · ${Math.round(m.coverage*100)}% of ${m.intervals} alliance scores inside their predicted range` : ""}
                </dd>
              </div>
            ))}
          </dl>
          <details>
            <summary>Recent calls and evidence</summary>
            <ul>
              {scores.recent.map((r) => (
                <li key={`${r.source}:${r.model}:${r.matchKey}`}>
                  <strong>
                    {r.matchKey} · {r.source === "team" ? "Your team" : "Public benchmark"}
                  </strong>
                  <p>
                    Called {r.red}–{r.blue} · final {r.actualRed}–{r.actualBlue} · red win chance{" "}
                    {Math.round(100 * r.pRed)}%
                    {r.correct === null ? "" : r.correct ? " · winner correct" : " · winner missed"}
                  </p>
                  <p>
                    {r.evidence.explanation}{" "}
                    {r.evidence.ai.used
                      ? `AI adjusted red by ${r.evidence.ai.redDelta} and blue by ${r.evidence.ai.blueDelta} (${r.evidence.ai.model ?? "configured model"}).`
                      : "No AI adjustment."}
                  </p>
                  {r.source === "team" && r.evidence.ai.used && r.evidence.ai.note && (
                    <p>AI note: {r.evidence.ai.note}</p>
                  )}
                </li>
              ))}
            </ul>
          </details>
        </section>
      ) : null}
      {busy ? (
        <div aria-busy="true">
          <span className="sr-only" role="status">
            Loading results…
          </span>
          <TextBlockSkeleton lines={3} />
        </div>
      ) : error ? (
        <p role="alert">{error}</p>
      ) : models?.length ? (
        <dl>
          {models.map((model) => (
            <div key={model.modelVersion}>
              <dt>
                {model.modelVersion} · {model.matches} matches
              </dt>
              <dd>
                {model.accuracy===null ? "No winner picks (all 50/50)" : `${(model.accuracy*100).toFixed(1)}% correct across ${model.picks ?? model.matches} winner picks`} · Log loss {model.logLoss.toFixed(3)} · Brier{" "}
                {model.brier.toFixed(3)}
              </dd>
            </div>
          ))}
        </dl>
      ) : models && !scores?.models.length ? (
        <p>No completed matches with a saved pre-match prediction yet.</p>
      ) : null}
      <small>
        Lower score error is better. Lower Brier and log loss mean the odds were closer to the outcomes.
      </small>
    </details>
  );
}
