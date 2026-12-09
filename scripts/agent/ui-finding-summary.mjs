// Group per-route Playwright/axe findings by the rendered elements that need a fix.
import { readFileSync } from "node:fs";
import { stripVTControlCharacters } from "node:util";
for (const path of process.argv.slice(2)) {
  const { width, theme, visited, findings, errors, actionSurfaces = [] } = JSON.parse(readFileSync(path, "utf8"));
  const groups = new Map();
  for (const { route, error } of findings) {
    const text = stripVTControlCharacters(error).replace(/^\+ /gm, "");
    const issues = [...text.matchAll(/"issue": ("(?:\\.|[^"\\])*"),\s*"target": Array \[\s*("(?:\\.|[^"\\])*")/g)]
      .map(match => `${JSON.parse(match[2])} — ${match[1].slice(1,-1).split("\n").slice(1).join(" ").trim()}`);
    for (const issue of new Set(issues.length ? issues : [text.split("\n").filter(line => /Error:|Locator:|Received:|Expected:/.test(line)).slice(0, 3).join(" ")])) {
      const routes = groups.get(issue) ?? []; routes.push(route); groups.set(issue,routes);
    }
  }
  const repeats = actionSurfaces.flatMap(row => row.repeatedLinks.map(link => ({route: row.route, ...link})));
  console.log({ width, theme, visited:visited.length, failedRoutes:findings.length, pageErrors:[...new Set(errors)].slice(0,8),
    repeatedGroupLinks:repeats.length, examples:repeats.slice(0,5) });
  for (const [issue, routes] of [...groups].sort((a,b) => b[1].length-a[1].length)) {
    console.log(`${routes.length} × ${issue} (${routes.slice(0,2).join("; ")})`);
  }
}
