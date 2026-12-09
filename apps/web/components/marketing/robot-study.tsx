/* A vector assembly study, not a screenshot of a team's robot or a forecast of the next game. */
import { useId } from "react";

export function RobotStudy() {
  const id = useId();
  const wheel = `${id}-wheel`, tower = `${id}-tower`;
  return <figure className="field-study">
    <figcaption><span>Build notebook</span><strong>Drivetrain & lift</strong></figcaption>
    <svg viewBox="0 0 540 356" aria-hidden="true" focusable="false">
      <defs>
        <g id={wheel}>
          <path d="M-14 -10 Q-20 -21 -8 -29 L3 -35 Q18 -39 27 -21 Q35 -5 25 8 L13 16 Q-4 23 -14 -10Z" fill="#192d49" />
          <ellipse cx="9" cy="-7" rx="19" ry="26" transform="rotate(-27 9 -7)" fill="#223e60" />
          <ellipse cx="9" cy="-7" rx="10" ry="16" transform="rotate(-27 9 -7)" fill="#101e34" />
          <path d="M-12 -20L-2 -26M-15 -11L-6 -17M-12 0L-3 -6M-7 9L2 3"/>
        </g>
        <g id={tower}>
          <path d="M0 0V-149L10 -155L19 -150V0L9 6Z" fill="#284c78"/>
          <path d="M0 -149L9 -144L19 -150M9 -144V6M4 -140V-9" />
          {[-127,-107,-87,-67,-47,-27].map(y=><circle key={y} cx="14" cy={y} r="1.8" fill="#dbeaff" stroke="none"/>)}
        </g>
      </defs>
      <g fill="none" stroke="#688db8" strokeWidth="1" opacity=".55" strokeDasharray="4 6">
        <path d="M31 229L273 345L509 224M42 194L255 89L506 210M269 344V306M495 222V176"/>
        <path d="M327 36L416 78M151 115L86 85M107 255L66 273"/>
      </g>
      <g stroke="#c0dcff" fill="none" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round">
        <use href={`#${wheel}`} x="143" y="221"/><use href={`#${wheel}`} x="307" y="142"/>
        <path d="M81 210L277 110L457 194L260 301Z M108 210L278 125L428 195L259 280Z" fill="#325479" fillRule="evenodd"/>
        <path d="M81 210V229L260 320V301ZM260 301L457 194V213L260 320Z" fill="#1e3755"/>
        <path d="M113 211L258 283M132 190L313 277M197 157L374 243M199 255L368 170" stroke="#799ec6"/>
        <use href={`#${tower}`} x="205" y="226"/><use href={`#${tower}`} x="309" y="174"/>
        <path d="M205 77L309 25L328 31L224 83Z" fill="#4975a4"/><path d="M224 83L328 31V39L224 91Z" fill="#213e60"/>
        <path d="M216 218L316 57M216 102L316 165" stroke="#8bb4de"/>
        <path d="M209 145L315 92L328 99L221 153Z" fill="#5a84ac"/>
        <g stroke="#f8cb78" fill="#725b39">
          <path d="M221 151L324 99L359 115L255 169Z M234 150L323 106L346 116L256 160Z" fillRule="evenodd"/>
          <path d="M255 169L359 115V122L255 175Z"/>
          <path d="M258 171L286 184L300 177M348 124L370 134L382 128" strokeWidth="4"/>
        </g>
        <use href={`#${wheel}`} x="273" y="307"/><use href={`#${wheel}`} x="430" y="223"/>
        <g fill="#c0dcff" stroke="none">{[0,1,2,3,4,5,6].map(i=><circle key={i} cx={100+i*21} cy={229+i*10.6} r="2"/>)}</g>
      </g>
      <g fill="none" stroke="#9cbbdf" strokeWidth="1"><path d="M351 119H400L419 98H487M179 251H122L103 272H55"/><circle cx="351" cy="119" r="3"/><circle cx="179" cy="251" r="3"/></g>
    </svg>
    <div className="field-study-key"><span>Chassis</span><span>Carriage</span><small>Concept drawing</small></div>
  </figure>;
}
