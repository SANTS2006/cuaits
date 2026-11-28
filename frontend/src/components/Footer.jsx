import { Link } from "react-router-dom";
import { FaClock, FaEnvelope, FaMapMarkerAlt, FaPhoneAlt } from "../lib/icons";
import { useSite } from "../lib/site";
import { SocialLinks } from "./Navbar";
import logo from "../assets/cuaits logo.jpeg";

const LINKS = [
  ["/about", "About"], ["/leadership", "Leadership"], ["/announcements", "Announcements"], ["/events", "Events"],
  ["/blog", "Blog"], ["/shop", "Shop"], ["/donate", "Donate"], ["/contact", "Contact"], ["/complaint-box", "Complaint Box"],
];

export default function Footer() {
  const site = useSite();
  return (
    <footer className="site-footer">
      <div className="container">
        <div className="row gy-4">
          <div className="col-12 col-md-5">
            <div className="site-footer-brand">
              <img src={logo} alt="CUAITS logo" width={64} height={64} loading="lazy" />
              <strong>CUAITS</strong>
            </div>
            <p>{site.about}</p>
            <SocialLinks social={site.social} />
          </div>
          <div className="col-12 col-sm-5 col-md-3">
            <h2>Quick links</h2>
            <ul>{LINKS.map(([to, label]) => <li key={to}><Link to={to}>{label}</Link></li>)}</ul>
          </div>
          <div className="col-12 col-sm-7 col-md-4">
            <h2>Contact us</h2>
            <ul>
              {site.emails.map((email) => <li key={email}><FaEnvelope aria-hidden="true" /> <a href={`mailto:${email}`}>{email}</a></li>)}
              {site.phones.map((phone) => <li key={phone}><FaPhoneAlt aria-hidden="true" /> <a href={`tel:${phone.replace(/\s/g, "")}`}>{phone}</a></li>)}
              {site.address && <li><FaMapMarkerAlt aria-hidden="true" /> <span>{site.address}</span></li>}
              {site.officeHours && <li><FaClock aria-hidden="true" /> <span>{site.officeHours}</span></li>}
            </ul>
          </div>
        </div>
        <div className="site-footer-bottom">
          <small>© {new Date().getFullYear()} CUAITS. All rights reserved.</small>
          <span>
            <Link to="/terms">Terms of Use</Link>
            <Link to="/privacy">Privacy Policy</Link>
          </span>
        </div>
      </div>
    </footer>
  );
}
