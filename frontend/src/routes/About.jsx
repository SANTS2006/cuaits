import { Link } from "react-router-dom";
import { FaArrowRight, FaBookOpen, FaBullseye, FaEye, FaHeart, FaLightbulb, FaShieldAlt, FaUserFriends, FaUsers } from "react-icons/fa";
import { useSeo } from "../lib/seo";
import { PageHero } from "./Public";
import teamPhoto from "../assets/power_handover.jpeg";

const VALUES = [
  ["Student Representation", "Ensuring every student's voice is heard and represented.", FaUsers],
  ["Academic Excellence", "Promoting high standards and achievement in academics.", FaBookOpen],
  ["Welfare and Wellbeing", "Supporting student health, safety and overall wellbeing.", FaHeart],
  ["Integrity and Transparency", "Maintaining honesty and open communication.", FaShieldAlt],
  ["Inclusion and Unity", "Fostering a diverse and united student body.", FaUserFriends],
  ["Leadership and Innovation", "Encouraging creative solutions and strong leadership.", FaLightbulb],
];

export default function About() {
  useSeo({ title: "About Us", description: "The vision, mission and values of the Central University Association of IT Students." });
  return (
    <main className="site-page">
      <PageHero title="About Us" eyebrow="OUR STORY">
        <p>Discover the vision, mission and core values shaping the Central University Association of IT Students.</p>
      </PageHero>

      <section className="container page-section">
        <div className="about-story">
          <div data-reveal>
            <span className="page-hero-eyebrow about-kicker">WHO WE ARE</span>
            <h2 className="about-heading">A community where IT students learn, innovate and grow</h2>
            <p>The Central University Association of Information Technology Students (CUAITS) is dedicated to fostering a dynamic and inclusive community where students are empowered to learn, innovate, and grow within the field of technology.</p>
            <p>We bridge the gap between academic knowledge and real-world application by providing mentorship, practical learning opportunities, and collaborative platforms that connect junior students with experienced peers and industry-relevant skills.</p>
            <Link to="/leadership" className="ui-btn ui-btn-primary ui-btn-md"><span>Meet our leadership</span> <FaArrowRight aria-hidden="true" /></Link>
          </div>
          <figure className="about-photo" data-reveal>
            <img src={teamPhoto} alt="CUAITS executive team" loading="lazy" />
            <figcaption><strong>Our Executive Team</strong><span>Dedicated leaders serving the student body</span></figcaption>
          </figure>
        </div>
      </section>

      <section className="about-band">
        <div className="container about-pillars">
          <article data-reveal>
            <span><FaEye aria-hidden="true" /></span>
            <h2>Our Vision</h2>
            <p>To build a united, inclusive, and progressive student community where every student is empowered, heard, and supported to thrive academically, socially, and professionally.</p>
          </article>
          <article data-reveal>
            <span><FaBullseye aria-hidden="true" /></span>
            <h2>Our Mission</h2>
            <p>To represent and protect the interests of all students by promoting academic excellence, student welfare, leadership development, transparency, and meaningful engagement with the university administration and stakeholders.</p>
          </article>
        </div>
      </section>

      <section className="container page-section">
        <header className="about-values-head">
          <h2 className="about-heading">Our Goals and Values</h2>
          <p>The core principles that guide our actions and decisions.</p>
        </header>
        <ol className="value-grid">
          {VALUES.map(([title, text, Icon], index) => (
            <li key={title} data-reveal>
              <b aria-hidden="true">{String(index + 1).padStart(2, "0")}</b>
              <span><Icon aria-hidden="true" /></span>
              <h3>{title}</h3>
              <p>{text}</p>
            </li>
          ))}
        </ol>
        <div className="about-cta" data-reveal>
          <div><h2>Your voice matters.</h2><p>Reach out to CUAITS or send a concern securely.</p></div>
          <div>
            <Link to="/contact" className="ui-btn ui-btn-md about-cta-light"><span>Contact us</span></Link>
            <Link to="/complaint-box" className="ui-btn ui-btn-md about-cta-gold"><span>Complaint box</span></Link>
          </div>
        </div>
      </section>
    </main>
  );
}
