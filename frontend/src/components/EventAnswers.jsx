/** The extra details given on an event registration, including a drawn signature. */
import { useRef } from "react";
import { Printer } from "lucide-react";
import { isDrawnSignature } from "../lib/constants";
import { printSheet } from "../lib/sheet";
import { Button } from "./UI";

const entries = (answers) => Object.values(answers || {});

export function AnswerSummary({ answers }) {
  if (!entries(answers).length) return "—";
  return (
    <span className="answer-summary">
      {entries(answers).map((a) => (isDrawnSignature(a.value)
        ? <img key={a.label} className="answer-signature is-small" src={a.value} alt={`${a.label} (signed)`} />
        : <span key={a.label}>{a.label}: {a.value}</span>))}
    </span>
  );
}

/** One registration written out in full, ready to check before sending or to print. */
export function RegistrationRecord({ title, rows, answers, printable = false }) {
  const sheet = useRef(null);
  const all = [...rows.map(([label, value]) => ({ label, value })), ...entries(answers)].filter((a) => a.value);
  return (
    <div className="registration-record">
      {printable && <Button variant="outline" size="sm" icon={<Printer size={15} />} onClick={() => printSheet(sheet.current)}>Print</Button>}
      <div ref={sheet} className="registration-record-sheet">
        <h3>{title}</h3>
        <dl>
          {all.map((a) => (
            <div key={a.label} className={isDrawnSignature(a.value) ? "is-signature" : ""}>
              <dt>{a.label}</dt>
              <dd>{isDrawnSignature(a.value) ? <img className="answer-signature" src={a.value} alt={a.label} /> : a.value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
