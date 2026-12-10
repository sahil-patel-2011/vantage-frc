import { expect, test } from "@playwright/test";
import { accessible } from "./fixture";

const publicPages = ["/", "/features", "/features/strategy", "/features/cad", "/features/code", "/workflow", "/for-teams", "/pricing", "/desktop", "/privacy", "/terms"];

for (const width of [390,1280]) test(`all public marketing destinations are readable and keep signup reachable at ${width}px`, async ({page},info) => {
  test.setTimeout(180_000);
  await page.setViewportSize({width,height:850}); await page.emulateMedia({reducedMotion:"reduce"});
  await page.route("**/api/**",route=>{
    const path=new URL(route.request().url()).pathname;
    return route.fulfill({contentType:"application/json",body:JSON.stringify(path==="/api/auth/get-session"?null:path==="/api/auth/status"?{publicSignup:true}:path==="/api/waitlist"?{status:"ready"}:{})});
  });
  const findings:string[]=[];
  for(const href of publicPages) {
    try {
      expect((await page.goto(href))?.status()).toBe(200);
      await expect(page.getByRole("heading",{level:1})).toBeVisible();
      await expect(page).toHaveTitle(/\S/);
      if(["/features/strategy","/features/cad","/features/code","/workflow","/for-teams"].includes(href)){
        await expect(page.getByRole("main").getByRole("link",{name:"Get started",exact:true}).first()).toHaveAttribute("href","/signup");
      }
      if(["/features/strategy","/features/cad","/workflow","/for-teams"].includes(href)){
        const image=page.locator(".public-product-figure img");
        await image.scrollIntoViewIfNeeded();
        await expect.poll(()=>image.evaluate(el=>(el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
      }
      await accessible(page);
    }catch(error){findings.push(`${href}: ${String(error)}`);}
  }
  await info.attach("marketing-census",{body:JSON.stringify({width,publicPages,findings},null,2),contentType:"application/json"});
  expect(findings).toEqual([]);
});
