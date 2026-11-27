/** Everything held about a registered student, grouped in a dialog. */
import { Avatar } from "./ConsoleParts";
import { Badge, Modal } from "./UI";

const when = (value) => (value ? new Date(value).toLocaleString() : "");
const list = (value) => (Array.isArray(value) ? value.join(", ") : value);

const groups = (s) => [
  ["Account", [
    ["Full name", s.fullName], ["Student ID", s.studentId], ["Email", s.email], ["Phone", s.phone],
    ["Sign-up method", s.authProvider], ["Joined", when(s.createdAt)], ["Email confirmed", when(s.emailVerifiedAt)], ["Accepted terms", when(s.termsAcceptedAt)],
  ]],
  ["Study", [
    ["Program", s.programme], ["Level", s.level], ["Mode of study", s.modeOfStudy], ["Department and level", s.departmentLevel],
    ["Faculty", s.faculty], ["Year of admission", s.yearOfAdmission], ["Academic year", s.academicYear],
    ["University email", s.universityEmail], ["Other university email", s.otherEmail],
  ]],
  ["Personal", [
    ["Surname", s.surname], ["First name", s.firstName], ["Other names", s.otherNames], ["Sex", s.sex], ["Date of birth", s.dateOfBirth],
    ["Place of birth", s.placeOfBirth], ["Nationality", s.nationality], ["Religion", s.religion], ["Marital status", s.maritalStatus],
    ["Alternative phone", s.alternativePhone], ["Residential address", s.address],
  ]],
  ["Next of kin", [["Name", s.nextOfKinName], ["Relationship", s.nextOfKinRelationship], ["Phone", s.nextOfKinPhone]]],
  ["Membership", [
    ["Status", s.membershipStatus], ["Member number", s.memberNumber], ["Position", s.position], ["Applied", when(s.membershipAppliedAt)],
    ["Registration completed", when(s.registrationCompletedAt)], ["ID card issued", when(s.cardIssuedAt)], ["ID card issued by", s.cardIssuedBy],
    ["Approved by", s.officialUse?.approvedBy], ["Official position", s.officialUse?.position], ["Official date", s.officialUse?.date], ["Notes", s.membershipNotes],
  ]],
  ["Interests and declaration", [
    ["Interests", list(s.interests)], ["Other interest", s.interestOther], ["Skills", s.skills], ["Motivation", s.motivation],
    ["Signature", s.signature], ["Declaration date", s.declarationDate],
  ]],
  ["Additional answers", Object.values(s.customFields || {}).map((f) => [f.label, list(f.value)])],
];

export default function StudentDetails({ student, onClose }) {
  return (
    <Modal open={Boolean(student)} onClose={onClose} title="Student information" size="xl">
      {student && (
        <div className="student-details">
          <header>
            <Avatar name={student.fullName} photo={student.photo || student.avatar} size={84} />
            <div>
              <h3>{student.fullName}</h3>
              <p>{[student.studentId, student.programme].filter(Boolean).join(" · ")}</p>
              <Badge variant={student.membershipStatus}>{student.membershipStatus}</Badge>
            </div>
          </header>
          {groups(student).filter(([, rows]) => rows.length).map(([heading, rows]) => (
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
      )}
    </Modal>
  );
}
