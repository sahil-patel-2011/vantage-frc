import { withOrgHref } from "../../../lib/nav/product-nav";

const course = "https://www.frcdesign.org/learning-course/";
const app = "https://appstore.onshape.com/apps/Manufacturers%20Models/2ZT7X5D646R3LM3ZND7LGBTYRVM4SVH6CDDGM6I=/description";

/** Independent of Vantage OAuth: a rookie can start learning before a mentor connects CAD. */
export function FrcDesignGuide({ orgId }: { orgId?: string | null }) {
  return <section id="frcdesign" className="cad-first-build" aria-labelledby="frcdesign-title">
    <header><span>First build</span><h2 id="frcdesign-title">Set up Onshape for FRC</h2>
      <p>Start in your own Onshape account. FRCDesignApp inserts parts; FRCDesignLib is the library it reads.</p></header>
    <ol>
      <li><div><strong>Open a practice document</strong><p>Sign in with the account you’ll use for the team. <a href={`${course}course-setup/new-to-onshape/account-setup/`} target="_blank" rel="noreferrer">Account setup guide</a></p></div></li>
      <li><div><strong>Add the parts library</strong><p>Open <a href={app} target="_blank" rel="noreferrer">FRCDesignApp in the Onshape App Store</a>, choose Subscribe, then Get for Free. Reload your open document and authorize the app when prompted.</p></div></li>
      <li><div><strong>Insert one real component</strong><p>Open an assembly and use the library inserter to add a bearing or motor. If it’s missing, check the account and follow the <a href={`${course}course-setup/required-course-tools/part-library/`} target="_blank" rel="noreferrer">illustrated installation guide</a>.</p></div></li>
    </ol>
    <details><summary>Turn the practice part into a season prototype</summary>
      <p>For a placement trial, model two release heights, check the arm or elevator travel, and give the gripper a repeatable release test. Save a named Onshape version before the trial.</p>
      <nav aria-label="Design and test the prototype">
        <a href="https://www.frcdesign.org/mechanism-examples/" target="_blank" rel="noreferrer">Mechanism examples</a>
        <a href={withOrgHref("/cad-vault", orgId)}>Link the CAD version</a>
        <a href={withOrgHref("/prototype-tracker", orgId)}>Record a prototype trial</a>
      </nav>
    </details>
  </section>;
}
