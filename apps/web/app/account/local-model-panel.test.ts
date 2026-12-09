import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { LocalModelPanel } from "./local-model-panel";

it("names the local-model setting once on its disclosure and keeps the labelled switch inside", () => {
  const html = renderToStaticMarkup(createElement(LocalModelPanel));
  expect(html).toMatch(/<details\b[^>]*><summary\b[^>]*><h2>Run a model on this computer<\/h2><\/summary>/);
  expect(html.match(/Run a model on this computer/g)).toHaveLength(1);
  expect(html).toMatch(/<label\b[^>]*><input\b[^>]*type="checkbox"[^>]*\/?><span><strong>Use a local model/);
});
