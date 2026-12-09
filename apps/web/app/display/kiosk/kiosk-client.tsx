"use client";

import "../../product-styles";
import { useEffect, useState } from "react";
import {
  PRESET_WIDGETS,
  fieldAwareClock,
  hasEventCommandSignal,
  hasReadinessSignal,
  hasScoutingCoverageSignal,
  matchLabel,
  rankLabel,
  recordLabel,
  formatDisplayPrediction,
  kioskEventCommandEmptyCopy,
  type DisplaySnapshot,
  type DisplayWidget,
} from "../../../lib/display";
import { kioskBrandLine, kioskHeroSplit } from "../../../lib/display/kiosk-view";
import { useMatchBoardIntel } from "../use-match-board-intel";
import { MatchWall } from "./match-wall";
import { useBoardSnapshot } from "../use-board-snapshot";
import { predictionWinDisplay } from "../../../lib/strategy/prediction-display";
import { KioskPanel } from "./kiosk-panels";
import { boardWallTheme } from "../../../lib/display/widget-layout";
import { useVisibleClock } from "../use-visible-clock";

export default function KioskClient({
  params,
  mode = "kiosk",
}: {
  params: { orgId?: string; boardId?: string; token?: string };
  mode?: "kiosk" | "pit";
}) {
  const { data, error, refresh } = useBoardSnapshot<DisplaySnapshot>("/api/display/snapshot", params);
  const [online, setOnline] = useState(true);
  const isWall = Boolean(data?.board.widgets?.some(widget => widget.type === "pit_stream"));
  const now = useVisibleClock(Boolean(data?.nextMatch) && !isWall);
  const [chromeVisible, setChromeVisible] = useState(mode !== "pit");
  const nextMatch = data?.nextMatch ?? null;
  const ownKey = data?.organization?.teamNumber ? `frc${data.organization.teamNumber}` : null;
  const { intel, forecast } = useMatchBoardIntel(params, nextMatch, ownKey, data?.updatedAt);

  useEffect(() => {
    const status = () => setOnline(navigator.onLine);
    status();
    addEventListener("online", status);
    addEventListener("offline", status);
    return () => {
      removeEventListener("online", status);
      removeEventListener("offline", status);
    };
  }, []);

  useEffect(() => {
    if (mode !== "pit" || !chromeVisible) return;
    const hide = window.setTimeout(() => setChromeVisible(false), 8_000);
    return () => window.clearTimeout(hide);
  }, [mode, chromeVisible]);

  if (!data) {
    // A screen opened without its TV link cannot be fixed by retrying; say what to do instead.
    const incomplete = !params.token && !(params.orgId && params.boardId);
    return (
      <main className={`display-kiosk ${mode === "pit" ? "display-kiosk-pit " : ""}${error ? "error" : "loading"}`}>
        <h1>{incomplete ? "This screen needs its TV link" : error ? "This TV can't load its board" : "Loading display…"}</h1>
        {incomplete ? (
          <p>On a signed-in computer, open Pit TV, press Get a TV link, and open that link on this screen.</p>
        ) : error ? (
          <p>{error} If it keeps failing, the TV link may have been turned off: make a new one on the Pit TV page.</p>
        ) : null}
        {incomplete ? null : error ? (
          <button type="button" className="kiosk-retry" onClick={() => void refresh()}>
            Try again
          </button>
        ) : null}
      </main>
    );
  }

  const match = data.nextMatch;
  // Only odds for the match that is actually next; the snapshot can fall back to an old one.
  const prediction =
    data.prediction && data.nextMatch && data.prediction.matchKey === data.nextMatch.matchKey ? data.prediction : null;
  const clock = fieldAwareClock(match, data.field, now);
  const eventName = data.activeEvent?.name ?? null;
  const readiness = data.readiness;
  // A team-built board and the "Next match" preset share one layout: panel 1 large on the
  // left, the rest stacked beside it, so adding a panel never shrinks the countdown.
  const heroBoard = data.board.preset === "custom" || data.board.preset === "next_match";
  const boardWidgets: DisplayWidget[] = data.board.widgets?.length
    ? data.board.widgets
    : (PRESET_WIDGETS[data.board.preset] ?? []).map((type) => ({ type }));
  const split = kioskHeroSplit(boardWidgets);
  const hero = split.hero;
  // With no match ahead, the panels about that match could only repeat "No match ahead"
  // (three times on a typical board), and a strategy panel with no headline said so in
  // giant type. They step aside until there is something to show.
  const rest = split.rest.filter((widget) => {
    const type = String(widget.type);
    if (!data.nextMatch && (type === "next_match" || type === "prediction" || type === "team_intel")) return false;
    if (type === "strategy" && !data.strategyHeadline?.trim()) return false;
    // "Alerts: Nothing logged" took a third of the side column to say nothing; it comes back the
    // moment someone logs a robot problem. Kept when it is the only other panel on the board.
    if (type === "alerts" && !hasReadinessSignal(data.readiness) && split.rest.length > 1) return false;
    return true;
  });

  return (
    <main
      data-wall-theme={isWall ? boardWallTheme(data.board.widgets) : undefined}
      className={`display-kiosk preset-${data.board.preset}${heroBoard ? " has-hero" : ""}${mode === "pit" ? " display-kiosk-pit" : ""}${mode === "pit" && chromeVisible ? " is-chrome" : ""}`}
      onKeyDown={() => { if (mode === "pit") setChromeVisible(true); }}
      onPointerDown={() => {
        if (mode === "pit") setChromeVisible(true);
      }}
    >
      <header>
        <div className="kiosk-brand">
          <span>PIT TV</span>
          <strong>{kioskBrandLine(data.organization, eventName)}</strong>
        </div>
        <div className={`kiosk-status ${online ? "online" : "offline"}`}>
          {!online ? "Offline · last data" : error ? "Last saved data" : "Connected"}
        </div>
        <div className="kiosk-controls">
          <button type="button" onClick={() => void document.documentElement.requestFullscreen?.()}>
            Fullscreen
          </button>
          <button type="button" onClick={() => void refresh()}>
            Refresh
          </button>
        </div>
      </header>

      <section className="display-kiosk-title">
        <div>
          <span>{eventName ?? "No event set yet"}</span>
          <h1>{data.board.name}</h1>
        </div>
        <time dateTime={data.updatedAt}>{error || !online ? "Last copy · queue may have changed · " : "Updated "}{new Date(data.updatedAt).toLocaleTimeString()}</time>
      </section>

      {isWall ? (
        <MatchWall widgets={boardWidgets} data={data} intel={intel} forecast={forecast} />
      ) : heroBoard ? (
        <section className={`display-kiosk-hero${rest.length ? "" : " is-single"}`} aria-label="Board panels">
          {hero ? (
            <KioskPanel
              type={String(hero.type)}
              data={data}
              now={now}
              intel={intel}
              forecast={forecast}
              hero
              showTags={!rest.some((widget) => String(widget.type) === "team_intel")}
            />
          ) : null}
          {rest.length ? (
            <div className="display-kiosk-stack" data-count={rest.length}>
              {rest.map((widget, index) => (
                <KioskPanel key={`${widget.type}-${index}`} type={String(widget.type)} data={data} now={now} intel={intel} forecast={forecast} hero={false} />
              ))}
            </div>
          ) : null}
        </section>
      ) : null}

      {data.board.preset === "win_prediction" &&
        (forecast && forecast.matchKey === match?.matchKey ? <>
          <KioskPanel type="prediction" data={data} now={now} intel={intel} forecast={forecast} hero />
          {data.strategyHeadline && <section className="display-kiosk-strategy"><span>Strategy</span><strong>{data.strategyHeadline}</strong></section>}
        </> : prediction && formatDisplayPrediction(prediction) !== "No grounded prediction" ? (
          <>
            <section className="display-kiosk-panel">
              <article>
                <span>WIN PREDICTION</span>
                <strong>
                  {predictionWinDisplay({
                    pRed: prediction.pRed,
                    alliance: "red",
                    modelVersion: prediction.modelVersion,
                    caveats: prediction.caveats,
                  })?.label ?? "—"}{" "}
                  RED
                </strong>
                <small>
                  Typical range {Math.round(prediction.confidenceLow * 100)}–
                  {Math.round(prediction.confidenceHigh * 100)}%
                </small>
              </article>
              <article>
                <span>BLUE</span>
                <strong>
                  {predictionWinDisplay({
                    pBlue: prediction.pBlue,
                    alliance: "blue",
                    modelVersion: prediction.modelVersion,
                    caveats: prediction.caveats,
                  })?.label ?? "—"}
                </strong>
                <em>Not an official result</em>
              </article>
              <article>
                <span>TOP FACTORS</span>
                {(prediction.keyFactors ?? []).slice(0, 3).map((factor) => (
                  <small key={factor.name}>
                    {factor.impact} · {factor.name}
                  </small>
                ))}
                {!(prediction.keyFactors ?? []).length ? (
                  <small>No key factors stored on this prediction.</small>
                ) : null}
              </article>
            </section>
            {data.strategyHeadline ? (
              <section className="display-kiosk-strategy">
                <span>STRATEGY</span>
                <strong>{data.strategyHeadline}</strong>
              </section>
            ) : null}
          </>
        ) : (
          <section className="display-kiosk-empty">
            <span>WIN PREDICTION</span>
            <h2>Awaiting a stored prediction</h2>
            <p>
              Open Strategy with a synced match and score a model prediction for this event. Until then this
              board stays blank.
            </p>
          </section>
        ))}

      {data.board.preset === "robot_readiness" &&
        (hasReadinessSignal(readiness) ? (
          <section className="display-kiosk-panel">
            <article>
              <span>ACTIVE BATTERIES</span>
              <strong>{readiness!.batteriesActive}</strong>
              <small>packs marked active in Pit</small>
            </article>
            <article>
              <span>IN SERVICE</span>
              <strong>{readiness!.batteriesService}</strong>
              <small>packs out of rotation</small>
            </article>
            <article>
              <span>OPEN FAILURES</span>
              <strong>{readiness!.openFailures}</strong>
              <small>unresolved robot failures</small>
            </article>
            <article>
              <span>OPEN MAINTENANCE</span>
              <strong>{readiness!.openMaintenance}</strong>
              <small>incomplete maintenance tasks</small>
            </article>
          </section>
        ) : (
          <section className="display-kiosk-empty">
            <span>ROBOT READINESS</span>
            <h2>Readiness data not logged yet</h2>
            <p>
              Battery fleet, failures, and maintenance stay blank until your team records them in Pit ops.
              Vantage will not show an assumed green checklist.
            </p>
          </section>
        ))}

      {data.board.preset === "event_command" &&
        (hasEventCommandSignal(data) ? (
          <section className="display-kiosk-panel">
            <article>
              <span>NEXT TEAM MATCH</span>
              <strong>{match ? matchLabel(match.compLevel, match.matchNumber) : "-"}</strong>
              <small>{match ? clock.label : "No upcoming match posted"}</small>
            </article>
            <article>
              <span>RANK</span>
              <strong>{rankLabel(data.eventStatus)}</strong>
              <small>
                {data.eventStatus?.source
                  ? `from ${data.eventStatus.source}`
                  : "No ratings saved"}
              </small>
            </article>
            <article>
              <span>RECORD</span>
              <strong>{recordLabel(data.eventStatus)}</strong>
              <small>wins-losses{data.eventStatus?.ties ? "-ties" : ""}</small>
            </article>
            <article>
              <span>SCOUT ALERTS</span>
              <strong>{data.scouting.openDisagreements}</strong>
              <small>
                {error
                  ? error
                  : data.scouting.openDisagreements
                    ? "open disagreements"
                    : "No current display alerts"}
              </small>
            </article>
          </section>
        ) : (
          <section className="display-kiosk-empty">
            <span>EVENT COMMAND</span>
            <h2>Waiting on synced event data</h2>
            <p>{kioskEventCommandEmptyCopy()}</p>
          </section>
        ))}

      {data.board.preset === "scouting_coverage" &&
        (hasScoutingCoverageSignal(data.scouting) ? (
          <section className="display-kiosk-panel">
            <article>
              <span>ASSIGNMENTS</span>
              <strong>{data.scouting.assignments}</strong>
              <small>at active event</small>
            </article>
            <article>
              <span>REPORTS</span>
              <strong>{data.scouting.reports}</strong>
              <small>synced observations</small>
            </article>
            <article>
              <span>REVIEW WARNINGS</span>
              <strong>{data.scouting.openDisagreements}</strong>
              <small>open disagreements</small>
            </article>
          </section>
        ) : (
          <section className="display-kiosk-empty">
            <span>SCOUTING COVERAGE</span>
            <h2>No scouting rows for this event</h2>
            <p>
              Assignments, reports, and disagreements appear only after Scouting records them at the
              active event.
            </p>
          </section>
        ))}

      <footer>
        <span>
          {mode === "pit"
            ? "Pit TV · tap the screen to show the controls"
            : "Change what this board shows on the Pit TV page."}
        </span>
        {error ? <strong className="kiosk-error">{error}</strong> : <span>Live refresh every 30s</span>}
      </footer>
    </main>
  );
}
