/** Terms of Use and Privacy Policy. These describe what the system does; the association should review them. */
import { Link } from "react-router-dom";
import { useSeo } from "../lib/seo";

const UPDATED = "27 November 2026";

const TERMS = [
  ["About these terms", "These terms apply to the CUAITS website and management system run by the Central University Association of IT Students. By using the site or creating an account you agree to them."],
  ["Who can use CUAITS", "Accounts, forms and purchases require a university email address ending in central.edu.sl. Only students on the department's verified list can create an account. If your email is not accepted, contact the CUAITS president."],
  ["Your account", "Give accurate information, keep your password private and tell the executive team if you believe someone else has used your account. You are responsible for activity under your account."],
  ["Acceptable use", "Do not impersonate others, submit false or abusive content, upload harmful files, try to access data that is not yours, or disrupt the service."],
  ["Membership and ID cards", "Membership registration may require a form fee, and an ID card may require its own fee. The executive team reviews registrations before issuing cards. A membership ID card may be checked publicly using its QR code."],
  ["Payments and orders", "Payments are processed by Monime. An order or fee is treated as paid only after payment is confirmed. Stock is reserved while checkout is in progress. For refunds or problems with an order, contact the executive team with your receipt number."],
  ["Content", "Announcements, events and other material are provided for members and visitors. Do not copy the association's name or logo in a way that suggests you represent it without permission."],
  ["Changes and suspension", "We may update the service and these terms. We may restrict accounts that break these terms."],
  ["Contact", "Questions about these terms can be sent through the contact page."],
];

const PRIVACY = [
  ["What we collect", "Account details (name, student ID, university email and phone), membership registration answers including your photograph and next of kin, event registrations, complaints and contact messages, orders and payment records, and files uploaded by executives. If you sign in with Google we receive your name, email address and profile picture."],
  ["Why we use it", "To verify that you are a student, run your membership, issue ID cards, manage events and orders, answer complaints and messages, and send you account, payment and association notices."],
  ["Who can see it", "Executives can see the records needed to run the association. Notes marked private are not shown to students. Anyone who scans or enters a valid membership number can see the details printed on that ID card."],
  ["Service providers", "We use Neon to store data and files, Brevo to send email, Monime to process payments and Google for optional sign-in. Your payment details are entered on Monime's pages; we do not collect or store card or mobile money PINs."],
  ["Cookies and browser storage", "We keep your sign-in session, theme choice and similar preferences in your browser. Choosing “Remember me” keeps you signed in after closing the browser. Google sign-in may set its own cookies."],
  ["Security", "Passwords are stored only in hashed form, connections to our services are encrypted, and access to private records requires sign-in. No system is completely secure."],
  ["Keeping data", "We keep records for as long as they are needed for membership, accounting and association history, including past executive terms."],
  ["Your choices", "You can update parts of your profile in Settings. You can ask the executive team to correct or delete your personal data, subject to records the association must keep."],
  ["Contact", "Send privacy questions through the contact page."],
];

function LegalPage({ title, intro, sections, other }) {
  useSeo({ title, description: intro });
  return (
    <main className="site-page">
      <header className="page-hero">
        <div className="container">
          <span className="page-hero-eyebrow">LEGAL</span>
          <h1>{title}</h1>
          <p>{intro}</p>
        </div>
      </header>
      <article className="container page-section legal-body">
        <p className="legal-updated">Last updated: {UPDATED}</p>
        {sections.map(([heading, body], index) => (
          <section key={heading}>
            <h2>{index + 1}. {heading}</h2>
            <p>{body}</p>
          </section>
        ))}
        <p>See also our <Link to={other.to}>{other.label}</Link>. <Link to="/contact">Contact us</Link>.</p>
      </article>
    </main>
  );
}

export const Terms = () => <LegalPage title="Terms of Use" intro="The rules for using the CUAITS website and system." sections={TERMS} other={{ to: "/privacy", label: "Privacy Policy" }} />;
export const Privacy = () => <LegalPage title="Privacy Policy" intro="How CUAITS collects, uses and protects your information." sections={PRIVACY} other={{ to: "/terms", label: "Terms of Use" }} />;
