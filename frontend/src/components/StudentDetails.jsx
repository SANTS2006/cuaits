/** Everything held about a student: shown to executives in a dialog and to students on their own page. */
import { Avatar } from "./ConsoleParts";
import { Badge, Modal } from "./UI";
import { DEPARTMENT, isDrawnSignature } from "../lib/constants";

const when = (value) => (value ? new Date(value).toLocaleString() : "");
const list = (value) => (Array.isArray(value) ? value.join(", ") : value);
const signature = (value) => (isDrawnSignature(value) ? <img className="student-signature" src={value} alt="Signature" /> : value);

const groups = (s, own) => [
  ["Account", [
    ["Full name", s.fullName], ["Student ID", s.studentId], ["Email", s.email], ["Phone", s.phone],
    ...(s.accountRole ? [["Role", s.accountRole]] : []),
    ["Sign-up method", s.authProvider], ["Joined", when(s.createdAt)], ["Email confirmed", when(s.emailVerifiedAt)], ["Accepted terms", when(s.termsAcceptedAt)],
  ]],
  ["Study", [
    ["Department", s.department || DEPARTMENT], ["Faculty", s.faculty], ["Program", s.programme], ["Level", s.level], ["Mode of study", s.modeOfStudy],
    ["Year of admission", s.yearOfAdmission], ["Academic year", s.academicYear], ["University email", s.universityEmail],
  ]],
  ["Personal", [
    ["First name", s.firstName], ["Middle name", s.middleName], ["Surname", s.surname], ["Sex", s.sex], ["Date of birth", s.dateOfBirth],
    ["Nationality", s.nationality], ["Religion", s.religion], ["Marital status", s.maritalStatus],
    ["Alternative phone", s.alternativePhone], ["Residential address", s.address],
  ]],
  ["Emergency contact", [["Name", s.nextOfKinName], ["Relationship", s.nextOfKinRelationship], ["Phone", s.nextOfKinPhone]]],
  ["Membership", [
    ["Status", s.membershipStatus], ["Member number", s.memberNumber || s.formNumber], ["Position", s.position], ["Applied", when(s.membershipAppliedAt)],
    ["Registration completed", when(s.registrationCompletedAt)], ["ID card issued", when(s.cardIssuedAt)], ["ID card issued by", s.cardIssuedBy],
    ["Approved by", s.officialUse?.approvedBy], ["Official position", s.officialUse?.position], ["Official date", s.officialUse?.date],
    ...(own ? [] : [["Notes", s.membershipNotes]]),
  ]],
  ["Interests and declaration", [
    ["Interests", list(s.interests)], ["Other interest", s.interestOther], ["Skills", s.skills], ["Motivation", s.motivation],
    ["Signature", signature(s.signature)], ["Declaration date", s.declarationDate],
  ]],
  ["Additional answers", Object.values(s.customFields || {}).map((f) => [f.label, signature(list(f.value))])],
];

export function StudentInfo({ student, own = false }) {
  return (
    <div className="student-details">
      {groups(student, own).filter(([, rows]) => rows.length).map(([heading, rows]) => (
        <section key={heading}>
          <h4>{heading}</h4>
          <dl>
            {rows.map(([label, value]) => (
              <div key={label}><dt>{label}</dt><dd className={value ? "" : "is-empty"}>{value || "Not provided"}</dd></div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}

export default function StudentDetails({ student, onClose, actions }) {
  return (
    <Modal open={Boolean(student)} onClose={onClose} title="Student information" size="xl">
      {student && (
        <div className="student-details">
          <header>
            <Avatar name={student.fullName} photo={student.profileImage || student.photo} size={84} />
            <div>
              <h3>{student.fullName}</h3>
              <p>{[student.studentId, student.programme].filter(Boolean).join(" · ")}</p>
              <Badge variant={student.membershipStatus}>{student.membershipStatus}</Badge>
            </div>
            {actions && <div className="student-details-actions">{actions}</div>}
          </header>
          <StudentInfo student={student} />
        </div>
      )}
    </Modal>
  );
}
