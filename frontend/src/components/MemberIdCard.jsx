import { isDrawnSignature } from "../lib/constants";
import { DownloadPanel } from "./DownloadPanel";
import { QRCodeSVG } from "qrcode.react";
import { useEffect, useState } from "react";
import { api, mediaUrl } from "../lib/api";
import { hasTemplate, sheetValues } from "../lib/sheet";
import { TemplateSheet } from "./TemplateSheet";
import { useSite } from "../lib/site";
import logo from "../assets/cuaits logo.jpeg";

export function memberVerifyUrl(memberNumber) {
  if (!memberNumber) return "";
  return `${window.location.origin}/verify/${encodeURIComponent(memberNumber)}`;
}

const yearLabel = (level) => {
  const map = { 100: "year 1", 200: "year 2", 300: "year 3", 400: "year 4", 500: "year 5" };
  if (!level) return "—";
  if (map[level]) return map[level];
  if (/year/i.test(String(level))) return String(level);
  return `year ${level}`;
};

const expiryDate = (academicYear, chosen) => {
  if (chosen) return chosen.split("-").reverse().join("/");
  const end = String(academicYear || "").split("/")[1];
  return end ? `31/07/${end}` : "— / — / 20—";
};

/** The card layout settings chosen by the executives. */
function useCardDefinition() {
  const [definition, setDefinition] = useState(null);
  useEffect(() => { api("/forms/idCard").then((x) => setDefinition(x.data)).catch(() => setDefinition({})); }, []);
  return definition;
}

export function MemberIdCard({ student, definition: given, actions = false }) {
  const loaded = useCardDefinition();
  const current = given || loaded;
  const definition = current?.fields || null;
  const site = useSite();
  const card = student?.idCard || student || {};
  const verifyUrl = memberVerifyUrl(student?.memberNumber || card.memberNumber);
  const photo = mediaUrl(card.photo || student?.photo);
  const fullName = card.fullName || [student?.surname, student?.firstName, student?.otherNames].filter(Boolean).join(" ") || student?.fullName || "";
  const name = String(fullName).toUpperCase();
  const position = card.position || student?.position || "Member";
  const studentId = card.studentId || student?.studentId;
  const programme = card.programme || student?.programme;
  const level = card.level || student?.level;
  const sex = card.sex || student?.sex;
  const academicYear = card.academicYear || student?.academicYear;

  const defaults = [
    ["studentId", "ID Number", studentId || "—"], ["programme", "Program", programme || "—"], ["level", "Level", yearLabel(level)],
    ["position", "Position", position], ["sex", "Sex", sex || "—"],
  ];
  const custom = Object.values(student?.customFields || {});
  // Printed details follow the saved order, labels and visibility; added rows use matching form answers.
  const rows = definition
    ? definition.filter((f) => f.enabled !== false && !["photo", "fullName", "academicYear"].includes(f.id)).map((f) => {
      const known = defaults.find(([id]) => id === f.id);
      const added = custom.find((c) => c.label.toLowerCase() === f.label.toLowerCase())?.value;
      // A signature is never written out as text on a card.
      const value = known ? known[2] : (isDrawnSignature(added) ? "Signed" : added) || "—";
      return [f.id, f.label, value];
    })
    : defaults;
  const yearShown = !definition || definition.some((f) => f.id === "academicYear" && f.enabled !== false);

  if (!current) return <p className="text-muted">Loading ID card…</p>;
  // An uploaded card picture replaces the built-in design.
  if (hasTemplate(current)) {
    return <TemplateSheet template={current.template} values={sheetValues(student || {}, current)} kind="idCard" actions={actions} filename={`cuaits-id-${studentId || "card"}`} />;
  }

  const face = (
    <article className="id-card-print" aria-label="Official CUAITS ID card">
      <div className="id-face id-face-front">
        <div className="id-front-top">
          <img src={logo} alt="" className="id-front-seal" />
          <p className="id-front-org">CENTRAL UNIVERSITY</p>
          <p className="id-front-sub">ASSOCIATION OF I.T STUDENT</p>
          <p className="id-front-motto">INNOVATION &amp; CREATIVITY</p>
        </div>
        <div className="id-chevrons" aria-hidden="true">
          <span className="id-chevron id-chevron-a" />
          <span className="id-chevron id-chevron-b" />
          <span className="id-chevron id-chevron-c" />
        </div>
        <div className="id-photo-ring">
          {photo ? <img src={photo} alt="" /> : <span>PHOTO</span>}
        </div>
        <h2 className="id-front-name">{name || "CUAITS MEMBER"}</h2>
        <div className="id-front-details">
          <dl>
            {rows.map(([id, label, value]) => <div key={id}><dt>{label}</dt><dd>{value}</dd></div>)}
          </dl>
          <div className="id-front-qr">
            {verifyUrl ? <QRCodeSVG value={verifyUrl} size={72} level="M" includeMargin={false} /> : null}
          </div>
        </div>
        <footer className="id-face-foot">OFFICIAL CUAITS ID CARD</footer>
      </div>

      <div className="id-face id-face-back">
        <div className="id-back-top">
          <p>CENTRAL UNIVERSITY</p>
          <p className="id-back-society"><span /> I.T SOCIETY <span /></p>
        </div>
        <div className="id-back-body">
          <h3>CUAITS</h3>
          <ul className="id-back-contact">
            {site.emails[0] && <li>{site.emails[0]}</li>}
            {site.phones.length > 0 && <li>{site.phones.slice(0, 2).join(" / ")}</li>}
          </ul>
          <ul className="id-back-notes">
            <li>This card is the property of central university I.T society.</li>
            <li>Non-transferable.</li>
            <li>If found, kindly return to IT society office.</li>
          </ul>
          {(yearShown || card.expiryDate || current.expiryDate) && <p className="id-back-expiry">Expiry Date {expiryDate(academicYear, card.expiryDate || current.expiryDate)}</p>}
        </div>
        <footer className="id-face-foot id-face-foot-back">OFFICIAL CUAITS ID CARD</footer>
      </div>
    </article>
  );
  if (!actions) return face;
  return <DownloadPanel filename={`cuaits-id-${studentId || "card"}`} label="Download ID card (PDF)" widthMm={100} className="download-card">{face}</DownloadPanel>;
}
