import { Fragment, createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { markToolbarAction } from "../../lib/ui/page-toolbar-model";
import { Button } from "./button";
import { PageHeader } from "./page-header";

describe("PageHeader", () => {
  it("uses the heading for the current page without repeating it in a text trail", () => {
    const render = (breadcrumbs: string, title: string) => renderToStaticMarkup(createElement(PageHeader, { breadcrumbs, title }));
    expect(render("Competition / Scouting / Pit scout", "Pit scout")).toContain('class="breadcrumbs">Competition / Scouting</span>');
    expect(render("Settings › Access and roles", "Access and roles")).toContain('class="breadcrumbs">Settings</span>');
    expect(render("Teams", "Teams")).not.toContain('class="breadcrumbs"');
    expect(render("Build / I/O", "Pin map")).toContain("Build / I/O");
    const linked = createElement("a", { href: "/team" }, "Team");
    expect(renderToStaticMarkup(createElement(PageHeader, { breadcrumbs: linked, title: "Team" }))).toContain('href="/team"');
  });
  it("puts page actions in the shared discoverable action region", () => {
    const markup = renderToStaticMarkup(
      createElement(
        PageHeader,
        { title: "Scouting", description: "Cover every match." },
        createElement("button", { type: "button" }, "Assign scouts"),
      ),
    );

    expect(markup).toContain("<h1>Scouting</h1>");
    expect(markup).toContain("app-page-actions");
    expect(markup).toContain("Assign scouts");
    expect(markup).not.toContain("page-options");
    expect(markup).not.toContain("data-primary-action");
  });

  it("keeps the first quiet action visible and files the rest under More", () => {
    const markup = renderToStaticMarkup(createElement(PageHeader, { title: "Calendar" },
      createElement("button", { key: "create", type: "button" }, "Create event"),
      createElement("button", { key: "import", type: "button" }, "Import"),
      createElement("button", { key: "share", type: "button" }, "Share"),
      createElement("button", { key: "export", type: "button" }, "Export")));
    expect(markup.indexOf("Create event")).toBeLessThan(markup.indexOf("<details"));
    expect(markup.indexOf("Import")).toBeGreaterThan(markup.indexOf("<details"));
    expect(markup.indexOf("Share")).toBeGreaterThan(markup.indexOf("<details"));
    expect(markup.indexOf("Export")).toBeGreaterThan(markup.indexOf("<details"));
    expect(markup).toContain(">More<");
  });

  it("renders one filled action when the header asks for two", () => {
    const markup = renderToStaticMarkup(createElement(PageHeader, { title: "Strategy" },
      createElement("div", { className: "strategy-header-actions" },
        createElement(Button, { variant: "primary" }, "Recompute"),
        createElement(Button, { variant: "secondary" }, "Print"),
        createElement(Button, { variant: "secondary" }, "Draft"),
        createElement(Button, { variant: "secondary" }, "Export"),
        createElement(Button, { variant: "secondary" }, "Team data"),
        createElement(Button, { variant: "danger" }, "Delete"),
      )));
    expect(markup.match(/data-primary-action="true"/g)).toHaveLength(1);
    expect(markup.match(/\bis-primary\b/g)).toHaveLength(1);
    expect(markup).toContain("strategy-header-actions");
    expect(markup.indexOf("Print")).toBeGreaterThan(markup.indexOf("<details"));
    expect(markup.indexOf("Export")).toBeGreaterThan(markup.indexOf("<details"));
    expect(markup.indexOf("Team data")).toBeGreaterThan(markup.indexOf("<details"));
    expect(markup.indexOf("Delete")).toBeGreaterThan(markup.indexOf("<details"));
    expect(markup.indexOf("data-primary-action")).toBeGreaterThan(markup.indexOf("<details"));
    const outside = markup.slice(0, markup.indexOf("<details"));
    expect(outside).not.toContain("Delete");
  });

  it("keeps a fragment of actions in the same More menu", () => {
    const markup = renderToStaticMarkup(createElement(PageHeader, { title: "Strategy" },
      createElement("div", { className: "strategy-header-actions" },
        createElement(Button, { variant: "secondary" }, "Share"),
        createElement(Button, { variant: "secondary" }, "Print"),
        createElement(Button, { variant: "primary" }, "Recompute"),
        createElement(Fragment, null,
          createElement(Button, { variant: "secondary" }, "Draft"),
          createElement(Button, { variant: "secondary" }, "Export"),
          createElement(Button, { variant: "secondary" }, "Team data"),
        ),
      )));
    expect(markup.match(/<details/g)).toHaveLength(1);
    expect(markup.indexOf("Draft")).toBeGreaterThan(markup.indexOf("<details"));
    expect(markup.indexOf("Export")).toBeGreaterThan(markup.indexOf("<details"));
    expect(markup.indexOf("Team data")).toBeGreaterThan(markup.indexOf("<details"));
    expect(markup.match(/data-primary-action="true"/g)).toHaveLength(1);
  });

  it("keeps one emphasized action even when callers use legacy button classes", () => {
    const markup = renderToStaticMarkup(createElement(PageHeader, { title: "Tools" },
      createElement("a", { href: "/start", className: "primary-action launch-link" }, "Start"),
      createElement("a", { href: "/edit", className: "app-button compact primary" }, "Edit"),
      createElement(Button, { variant: "primary", className: "is-primary another-entry" }, "New"),
      createElement("button", { className: "app-button danger", type: "button" }, "Remove")));
    expect(markup.match(/\bis-primary\b/g)).toHaveLength(1);
    expect(markup.match(/data-primary-action="true"/g)).toHaveLength(1);
    expect(markup).toContain('class="launch-link app-button primary is-primary"');
    expect(markup).toContain('class="compact app-button ghost"');
    expect(markup).toContain('class="app-button ghost another-entry"');
    expect(markup).toContain('class="app-button ghost tone-danger"');
  });

  it("keeps a renamed share control inside the action cluster", () => {
    function Share(props: { variant?: string }) {
      return createElement("button", { type: "button", className: props.variant }, "Copy share link");
    }
    Object.defineProperty(Share, "name", { value: "t" });
    markToolbarAction(Share);
    const markup = renderToStaticMarkup(createElement(PageHeader, { title: "Strategy" },
      createElement("div", { className: "strategy-header-actions" },
        createElement(Share, null),
        createElement(Button, { variant: "secondary" }, "Print"),
      )));
    const cluster = markup.slice(markup.indexOf('data-page-toolbar="actions"'), markup.lastIndexOf("</div>"));
    expect(cluster).toContain("Copy share link");
    expect(cluster).toContain("Print");
    expect(cluster).toContain('class="ghost"');
  });

  it("counts More itself and keeps one action budget across status badges", () => {
    const markup = renderToStaticMarkup(createElement(PageHeader, { title: "Match plan" },
      createElement(Button, { variant: "secondary" }, "Print"),
      createElement("span", { role: "status" }, "Last saved data"),
      createElement(Button, { variant: "primary" }, "Recompute"),
      createElement(Button, { variant: "secondary" }, "Draft"),
      createElement(Button, { variant: "secondary" }, "Export"),
      createElement(Button, { variant: "secondary" }, "Share")));
    const closed = markup.replace(/(<summary\b[^>]*>[\s\S]*?<\/summary>)[\s\S]*?<\/details>/g, "$1</details>");
    expect(closed.match(/<(?:button|summary)\b/g)).toHaveLength(2);
    expect(closed).toContain("Recompute");
    expect(closed).toContain("More");
    expect(closed).toContain("Last saved data");
    for (const command of ["Print", "Draft", "Export", "Share"]) {
      expect(closed).not.toContain(`>${command}<`);
      expect(markup).toContain(`>${command}<`);
    }
  });

  it("does not render an empty action region", () => {
    const markup = renderToStaticMarkup(createElement(PageHeader, { title: "Scouting" }));
    expect(markup).not.toContain("app-page-actions");
  });
});
