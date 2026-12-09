"use client";

import {
  fieldAwareClock,
  matchLabel,
  queueCue,
  type DisplaySnapshot,
  type DisplayWidget,
} from "../../../lib/display";
import { kioskSides, kioskWinLine } from "../../../lib/display/kiosk-view";
import type { DisplayMatchIntel } from "../../../lib/display/match-intel";
import { streamOnBoard } from "../../../lib/display/widget-layout";
import { parseYouTubeEmbed } from "../../../lib/youtube";
import type { WallForecast } from "../use-match-board-intel";
import { KioskPanel } from "./kiosk-panels";
import { nexusQueueCountdown } from "../../../lib/command/nexus-queue";
import { ForecastTile } from "./forecast-tile";
import { useVisibleClock } from "../use-visible-clock";

function WallClock({ data }: { data: DisplaySnapshot }) {
  const match = data.nextMatch;
  const now = useVisibleClock(Boolean(match));
  const sides = match ? kioskSides(match, data.organization.teamNumber) : null;
  const clock = fieldAwareClock(match, data.field, now);
  const queue = nexusQueueCountdown(data.queue ?? null, now);
  return (
    <article className="wall-clock">
      <h2 data-side={sides?.ourColor}>
        {match ? matchLabel(match.compLevel, match.matchNumber) : "Next match"}
      </h2>
      <strong>
        {match && clock.remainingMs !== null ? clock.label : match ? "Time not posted" : "No match ahead"}
      </strong>
      {match && (
        <p className="wall-queue-line">
          <span>
            {queue.match && queue.cue
              ? `${queue.cue}${queue.countdownMs != null && !queue.overdue ? ` · ${queue.label} to queue` : ""} (Nexus)`
              : clock.remainingMs !== null || clock.queueNow
                ? queueCue(clock)
                : "Watch the field for queue"}
          </span>
          {sides?.ourColor && <b data-bumpers={sides.ourColor}>{sides.ourColor} bumpers</b>}
        </p>
      )}
      {clock.fieldLine && <small>{clock.fieldLine}</small>}
    </article>
  );
}

export function MatchWall({
  data,
  widgets,
  intel,
  forecast,
}: {
  data: DisplaySnapshot;
  widgets: DisplayWidget[];
  intel: DisplayMatchIntel | null;
  forecast: WallForecast | null;
}) {
  const embed = parseYouTubeEmbed(streamOnBoard(widgets)),
    match = data.nextMatch;
  const tiles = widgets.filter((widget) => widget.type !== "pit_stream");
  const sides = match ? kioskSides(match, data.organization.teamNumber) : null;
  return (
    <section className={`pit-wall${tiles.length ? "" : " stream-only"}`} aria-label="Match day board">
      {tiles.length > 0 && (
        <div className="wall-rail" data-dense={tiles.length >= 4 || undefined}>
          {tiles.map((widget) => {
            if (widget.type === "next_match") return <WallClock key={widget.type} data={data} />;
            if (widget.type === "prediction")
              return forecast && forecast.matchKey === match?.matchKey ? (
                <ForecastTile key={widget.type} forecast={forecast} side={sides?.ourColor ?? null} />
              ) : (
                <article key={widget.type}>
                  <h2>Match forecast</h2>
                  <strong>{kioskWinLine(data, data.organization.teamNumber).value}</strong>
                  <p>No score estimate yet.</p>
                </article>
              );
            return (
              <KioskPanel
                key={widget.type}
                type={widget.type}
                data={data}
                now={Date.parse(data.updatedAt)}
                intel={intel}
                hero={false}
              />
            );
          })}
        </div>
      )}
      <article className="wall-stream">
        <h2>Field stream</h2>
        {embed ? (
          <iframe
            key={embed.videoId}
            src={`${embed.embedUrl}&autoplay=1&mute=1`}
            title="Live field stream"
            referrerPolicy="origin"
            allow="autoplay; fullscreen; encrypted-media"
            allowFullScreen
          />
        ) : (
          <p>Add the event’s YouTube link in the board editor.</p>
        )}
      </article>
    </section>
  );
}
