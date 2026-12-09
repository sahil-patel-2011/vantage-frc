import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HELP_ARTICLES, helpArticleHref } from "../../lib/help";
import HelpClient, { ManualArticleCard } from "./help-client";

describe("app manual article labels", () => {
  it("labels each category once above its group, not on every link in that group", () => {
    const html = renderToStaticMarkup(createElement(HelpClient, { sectionGuide: "Section guide" }));
    expect(html).toMatch(/<section class="help-group" aria-labelledby="help-cat-[^"]+"/);
    expect(html).toMatch(/<a class="help-article-card"[^>]*><strong>/);
    expect(html).not.toMatch(/<a class="help-article-card"[^>]*><span class="eyebrow">/);
  });

  it("keeps the category and destination for an ungrouped search result", () => {
    const article = HELP_ARTICLES[0]!;
    const html = renderToStaticMarkup(createElement(ManualArticleCard, { article, showCategory: true }));
    expect(html).toContain(`href="${helpArticleHref(article.slug)}"`);
    expect(html).toMatch(/<span class="eyebrow">[^<]+<\/span><strong>/);
  });
});
