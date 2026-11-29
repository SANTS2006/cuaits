/** Terms of Use and Privacy Policy. These describe what the system does; the association should review them. */
import { Link } from "react-router-dom";
import { useSeo } from "../lib/seo";

const UPDATED = "28 November 2026";

const TERMS = [
  ["About these terms", "These terms apply to the CUAITS website and management system run by the Central University Association of IT Students. By using the site or creating an account you agree to them."],
  ["Who can use CUAITS", "Accounts, forms and purchases require a university email address ending in central.edu.sl. Only students on the department's verified list can create an account. If your email is not accepted, contact the CUAITS president."],
  ["Your account", "Give accurate information, keep your password private and tell the executive team if you believe someone else has used your account. You are responsible for activity under your account."],
  ["Acceptable use", "Do not impersonate others, submit false or abusive content, upload harmful files, try to access data that is not yours, or disrupt the service."],
  ["Membership and ID cards", "Membership registration may require a form fee, and an ID card may require its own fee. The executive team reviews registrations before issuing cards. A membership ID card may be checked publicly using its QR code."],
  ["Payments and orders", "Payments are processed by Monime. An order or fee is treated as paid only after payment is confirmed. Stock is reserved while checkout is in progress. For refunds or problems with an order, contact the executive team with your receipt number."],
  ["Quiz access", "Quiz is for active members who have paid the quiz fee set by the executives. The fee is paid once through Monime, and a later price change is not charged to people who have paid. Quiz may be unavailable at times, for example while no fee is set or the service is closed or not working. If a quiz payment is refunded, access ends. Each person has a daily limit on new quizzes. Your account and quiz access are for you only. For payment problems, including being charged twice, contact the executives."],
  ["Donations", "Donations are voluntary and are paid through Monime. Choosing a monthly or yearly donation does not charge you automatically: we email you a reminder with a payment link, and you decide each time whether to pay. You can stop the reminders using the link in the email. If you made a donation by mistake or want it returned, contact the executive team with your receipt number; any refund is decided by the executives and is returned by mobile money or another agreed way."],
  ["Donor pictures and recognition", "Uploading a picture with a donation is optional. If you upload one, you agree that your name and picture may be shown on the CUAITS website after your payment is confirmed. The amount you gave is not shown, although recognised donors are listed in order of the total they have given. Upload only a picture of yourself, or one you have permission to use. Executives may hide any picture, and you can ask for yours to be removed at any time. Without a picture, your gift is listed as an anonymous donation."],
  ["Community", "The community and past questions are for active members and executives. Be respectful and help each other. Do not harass, bully, discriminate, threaten, send spam, share sexual, violent or illegal material, share other people’s private information without permission, or share live exam content or help others cheat. You are responsible for what you send, including pictures, videos and voice messages, and you must have the right to share it. Executives may delete messages and pause or remove access. Report anything that worries you. The community is not an emergency service; if someone is in danger, contact the proper authorities."],
  ["Community passcode", "Your community passcode protects your encryption key. CUAITS does not receive it and cannot recover it. If you forget it you can set a new one, but access must then be shared with you again by another member, and some earlier messages may no longer open."],
  ["Past questions", "Past questions are provided to help members study. Do not sell them or share them outside the membership, and do not assume that they show what a future test or exam will contain."],
  ["Content", "Announcements, events and other material are provided for members and visitors. Do not copy the association's name or logo in a way that suggests you represent it without permission."],
  ["Changes and suspension", "We may update the service and these terms. We may restrict accounts that break these terms."],
  ["Contact", "Questions about these terms can be sent through the contact page."],
];

const PRIVACY = [
  ["What we collect", "Account details (name, student ID, university email and phone), membership registration answers including your photograph and next of kin, event registrations, complaints and contact messages, orders and payment records, and files uploaded by executives. If you sign in with Google we receive your name, email address and profile picture."],
  ["Donations", "When you donate we collect your name, email address, phone number, the amount, how often you chose to give and the payment reference from Monime. We use these to process and record your donation, send your receipt and any reminders you chose, keep the association’s accounts and handle refunds. Executives can see this information. For a refund or withdrawal we also record the mobile money number the money was sent to."],
  ["Donor pictures", "A donor picture is optional and is collected with your consent so that we can recognise you. After payment, your name and picture are public on our website; amounts, emails and phone numbers are not. Public pictures can be viewed, copied or saved by anyone, so only upload one if you are comfortable with that. A picture uploaded with an unfinished donation is not listed on the website. To withdraw consent, contact us and we will hide or delete your picture; we cannot remove copies other people have already made."],
  ["Community messages", "Text, pictures, videos and voice messages sent in the community are encrypted on your device before they reach our servers, and we store them in encrypted form. We can still see who sent a message and when, the approximate size of attachments, your name and profile picture, who has access, reports and pauses. Your private key is stored only after being locked with your community passcode, which is not sent to us. Other members and executives who have access can read, copy or record what you send. Encryption in a website cannot protect you if your device is compromised or if someone takes control of the service and changes it, so do not share passwords, financial details or highly sensitive information."],
  ["Anonymous complaints", "You must be signed in to send a complaint. If you choose to send it anonymously, your name, account, student ID, IP address and device details are not saved with the complaint or its audit entry. Anonymity cannot be guaranteed: sign-in times, hosting records, your writing or details in the message could still point to you."],
  ["Notifications", "If you turn on notifications for a device, we store the address and keys that your browser gives us for it. Notifications are delivered through your browser maker’s service, such as Google, Apple, Mozilla or Microsoft. Messages about personal matters show only a short title on the lock screen. You can turn notifications off in CUAITS or in your device settings, and signing out turns them off for that device."],
  ["Activity records", "We keep an audit log of sign-ins, page visits and changes made in the system, including the account, time, IP address and device, to keep the service secure and accountable. Executives can see it."],
  ["Why we use it", "To verify that you are a student, run your membership, issue ID cards, manage events and orders, answer complaints and messages, and send you account, payment and association notices."],
  ["Presidential nominations", "If you apply to be president we collect the answers, passport photograph and signature on your nomination form, your payment record, your interview details and the decision. CUAITS executives can see them to assess your application. Interview invitations and decisions are sent to you in the app and by email."],
  ["Practice quizzes", "When you create a quiz, the text of the notes you upload is sent to our AI provider to write the questions. We currently use the free service of Google (Gemini), and Google may use what is sent to its free service to improve its products. We may change to another provider, such as Anthropic (Claude). For essay quizzes, the questions and your typed answers are also sent to it for marking. CUAITS does not keep your uploaded files. Your questions, answers and results are saved to your account, other students and executives cannot open them through CUAITS, and you can delete them. Do not upload private or personal documents, or material you are not allowed to share. AI can make mistakes, and quiz marks are for practice only, not official grades."],
  ["Blog likes, comments and shares", "When you are signed in and like, comment on or share an article, we record your name, email address, student ID and the time. CUAITS executives can see this. Anyone can read your comments and the name shown with them, but not your email address or student ID. Other readers see only the number of likes and shares. If you share without signing in, we count the share and the method used without your name. A comment that is removed is hidden from readers but kept in the executives’ records."],
  ["Who can see it", "Executives can see the records needed to run the association. Notes marked private are not shown to students. Anyone who scans or enters a valid membership number can see the details printed on that ID card. Recognised donors’ names and pictures are public. Community members and executives can see community messages and your name and profile picture."],
  ["Service providers", "We use Neon to store data and files, Render to host the service, Brevo to send email, Monime to process payments and withdrawals, Google for optional sign-in, and your browser maker’s notification service if you turn on notifications. Videos embedded from YouTube are loaded from YouTube’s privacy-enhanced address. Your payment details are entered on Monime's pages; we do not collect or store card or mobile money PINs."],
  ["Cookies and browser storage", "We keep your sign-in session, theme choice and similar preferences in your browser. Choosing “Remember me” keeps you signed in after closing the browser. Google sign-in may set its own cookies."],
  ["Security", "Passwords are stored only in hashed form, connections to our services are encrypted, and access to private records requires sign-in. No system is completely secure."],
  ["Keeping data", "We keep records for as long as they are needed for membership, accounting and association history, including past executive terms. Donation and payment records are kept for the association’s accounts. Community messages are kept until you or an executive deletes them or the community is cleared. Deleting a message does not remove copies others have saved."],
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
