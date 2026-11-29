/** Pieces of the Presidential Nomination form shared by aspirants and executives. */
import { mediaUrl } from "../lib/api";
import { isDrawnSignature } from "../lib/constants";
import { hasTemplate, sheetValues } from "../lib/sheet";
import { TemplateSheet } from "./TemplateSheet";
import { Badge } from "./UI";

export const STATUS = {
  submitted: ["Awaiting approval", "pending"], invited: ["Invited for interview", "in-review"],
  approved: ["Approved", "success"], rejected: ["Not approved", "open"],
};
export const StatusBadge = ({ status }) => <Badge variant={STATUS[status]?.[1]}>{STATUS[status]?.[0] || status}</Badge>;

export const longDay = (value) => (value ? new Date(`${value}T00:00:00`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : "");
const shown = (value) => (Array.isArray(value) ? value.join(", ") : String(value ?? ""));

/** The values printed on the uploaded picture of the form. */
export const nominationValues = (definition, answers, extra = {}) => sheetValues({ ...answers }, definition, extra);

/**
 * The completed form: on the uploaded picture when there is one, together with every answer written
 * out, so nothing is missed if a field has not been placed on the picture.
 */
export function NominationDocument({ definition, answers, labels, extra = {}, actions = false, filename = "cuaits-nomination", photoUrl = "" }) {
  const names = labels || Object.fromEntries(definition.fields.filter((f) => f.enabled !== false).map((f) => [f.id, f.label]));
  const rows = Object.entries(names).filter(([id]) => !["photo", "signature"].includes(id) && shown(answers[id]) && !isDrawnSignature(answers[id]));
  const added = Object.entries(names).filter(([id]) => id !== "signature" && isDrawnSignature(answers[id]));
  const photo = photoUrl || answers.photo;
  return (
    <div className="nomination-doc">
      {hasTemplate(definition) && (
        <TemplateSheet template={definition.template} values={nominationValues(definition, answers, { ...extra, ...(photo ? { photo } : {}) })} actions={actions} filename={filename} />
      )}
      <div className="nomination-answers">
        <h3>{definition.title}</h3>
        {photo && <img className="nomination-photo" src={photoUrl || mediaUrl(photo)} alt="Passport" />}
        <dl>
          {rows.map(([id, label]) => <div key={id}><dt>{label}</dt><dd>{shown(answers[id])}</dd></div>)}
        </dl>
        {added.map(([id, label]) => (
          <div key={id} className="nomination-signature"><span>{label}</span><img src={answers[id]} alt={label} /></div>
        ))}
        {answers.signature && (
          <div className="nomination-signature">
            <span>{names.signature || "Signature"}</span>
            {isDrawnSignature(answers.signature) ? <img src={answers.signature} alt="Signature" /> : <strong>{answers.signature}</strong>}
          </div>
        )}
      </div>
    </div>
  );
}

export function InterviewDetails({ interview }) {
  const rows = [
    ["Date", longDay(interview.date)], ["Time", interview.time], ["Type", interview.mode], ["Venue", interview.venue],
    ["Contact person", interview.contact], ["Message", interview.message],
  ].filter(([, value]) => value);
  return (
    <dl className="nomination-interview">
      {rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      {interview.link && <div><dt>Meeting link</dt><dd><a href={interview.link} target="_blank" rel="noopener noreferrer">{interview.link}</a></dd></div>}
    </dl>
  );
}
