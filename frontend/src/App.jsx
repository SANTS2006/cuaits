import { lazyPage } from "./lib/lazyPage";
import { usePushSync } from "./lib/push";
import { QuizGate } from "./components/QuizGate";
import { PageSections } from "./components/PageSections";
import React from "react";
import { Routes, Route, Outlet, Navigate, useLocation } from "react-router-dom";
import Navbar from "./components/Navbar";
import Footer from "./components/Footer";
import Home from "./routes/Home";
import { useReveal } from "./lib/reveal";
import { useVisitLog } from "./lib/visits";
import { useFormValidation } from "./lib/formValidation";

const AdminDonations = lazyPage(() => import("./routes/AdminDonations"));
const AdminBlog = lazyPage(() => import("./routes/AdminPublishing"), "AdminBlog");
const AdminBlogEditor = lazyPage(() => import("./routes/AdminPublishing"), "AdminBlogEditor");
const AdminPageBuilder = lazyPage(() => import("./routes/AdminPublishing"), "AdminPageBuilder");
const AdminPastQuestions = lazyPage(() => import("./routes/PastQuestions"), "AdminPastQuestions");
const StudentPastQuestions = lazyPage(() => import("./routes/PastQuestions"), "StudentPastQuestions");
const QuizDetail = lazyPage(() => import("./routes/Quiz"), "QuizDetail");
const QuizHome = lazyPage(() => import("./routes/Quiz"), "QuizHome");
const AdminNominations = lazyPage(() => import("./routes/AdminNominations"));
const AdminNominationPayments = lazyPage(() => import("./routes/AdminNominationPayments"));
const NominationPage = lazyPage(() => import("./routes/Nomination"));
const AdminQuizPayments = lazyPage(() => import("./routes/AdminQuizPayments"));
const Community = lazyPage(() => import("./routes/Community"));
const BlogArticle = lazyPage(() => import("./routes/Blog"), "BlogArticle");
const BlogList = lazyPage(() => import("./routes/Blog"), "BlogList");
const DonatePage = lazyPage(() => import("./routes/Donate"), "DonatePage");
const DonationThanks = lazyPage(() => import("./routes/Donate"), "DonationThanks");
const About = lazyPage(() => import("./routes/About"));
const Login = lazyPage(() => import("./routes/Auth"), "Login");
const Register = lazyPage(() => import("./routes/Auth"), "Register");
const ForgotPassword = lazyPage(() => import("./routes/Auth"), "ForgotPassword");
const ResetPassword = lazyPage(() => import("./routes/Auth"), "ResetPassword");
const CompleteProfile = lazyPage(() => import("./routes/Auth"), "CompleteProfile");
const Contact = lazyPage(() => import("./routes/Contact"));
const Leadership = lazyPage(() => import("./routes/Leadership"));
const Announcements = lazyPage(() => import("./routes/Updates"), "Announcements");
const AnnouncementDetail = lazyPage(() => import("./routes/Updates"), "AnnouncementDetail");
const Events = lazyPage(() => import("./routes/Updates"), "Events");
const EventDetail = lazyPage(() => import("./routes/Updates"), "EventDetail");
const PublicShop = lazyPage(() => import("./routes/PublicShop"));
const ShopCheckout = lazyPage(() => import("./routes/PublicShop"), "ShopCheckout");
const Terms = lazyPage(() => import("./routes/Legal"), "Terms");
const Privacy = lazyPage(() => import("./routes/Legal"), "Privacy");
const NotificationsPage = lazyPage(() => import("./routes/Notifications"), "NotificationsPage");
const NotificationDetail = lazyPage(() => import("./routes/Notifications"), "NotificationDetail");
const ComplaintBox = lazyPage(() => import("./routes/ComplaintBox"));
const NotFound = lazyPage(() => import("./routes/NotFound"));
const AdminLayout = lazyPage(() => import("./routes/Admin"), "AdminLayout");
const AdminDashboard = lazyPage(() => import("./routes/Admin"), "AdminDashboard");
const AdminResource = lazyPage(() => import("./routes/Admin"), "AdminResource");
const AdminComplaints = lazyPage(() => import("./routes/Admin"), "AdminComplaints");
const AdminMessages = lazyPage(() => import("./routes/Admin"), "AdminMessages");
const AdminOrders = lazyPage(() => import("./routes/Admin"), "AdminOrders");
const AdminFormFees = lazyPage(() => import("./routes/Admin"), "AdminFormFees");
const AdminIdCards = lazyPage(() => import("./routes/Admin"), "AdminIdCards");
const RequireAuth = lazyPage(() => import("./routes/Admin"), "RequireAuth");
const AdminSettings = lazyPage(() => import("./routes/AdminSettings"));
const AdminElections = lazyPage(() => import("./routes/AdminElections"), "AdminElections");
const AdminElectionDetail = lazyPage(() => import("./routes/AdminElections"), "AdminElectionDetail");
const StudentElections = lazyPage(() => import("./routes/Voting"), "StudentElections");
const VotePage = lazyPage(() => import("./routes/Voting"), "VotePage");
const AdminPrograms = lazyPage(() => import("./routes/AdminPrograms"));
const AdminPayments = lazyPage(() => import("./routes/AdminPayments"));
const PaymentSuccess = lazyPage(() => import("./routes/PaymentSuccess"));
const AdminAuditLogs = lazyPage(() => import("./routes/AdminAuditLogs"));
const StudentLayout = lazyPage(() => import("./routes/Student"), "StudentLayout");
const StudentOverview = lazyPage(() => import("./routes/Student"), "StudentOverview");
const StudentEvents = lazyPage(() => import("./routes/Student"), "StudentEvents");
const StudentMembership = lazyPage(() => import("./routes/Student"), "StudentMembership");
const StudentComplaints = lazyPage(() => import("./routes/Student"), "StudentComplaints");
const StudentSettings = lazyPage(() => import("./routes/Student"), "StudentSettings");
const RequireStudent = lazyPage(() => import("./routes/Student"), "RequireStudent");
const RequireVoter = lazyPage(() => import("./routes/Student"), "RequireVoter");
const AdminContributions = lazyPage(() => import("./routes/AdminModules"), "AdminContributions");
const AdminEventDetail = lazyPage(() => import("./routes/AdminModules"), "AdminEventDetail");
const AdminRecords = lazyPage(() => import("./routes/AdminModules"), "AdminRecords");
const AdminRegisteredStudents = lazyPage(() => import("./routes/AdminModules"), "AdminRegisteredStudents");
const AdminSiteContent = lazyPage(() => import("./routes/AdminModules"), "AdminSiteContent");
const AdminVerifiedStudents = lazyPage(() => import("./routes/AdminModules"), "AdminVerifiedStudents");
const FormBuilderPage = lazyPage(() => import("./routes/AdminModules"), "FormBuilderPage");
const Tabs = lazyPage(() => import("./routes/AdminModules"), "Tabs");
const VerifyMember = lazyPage(() => import("./routes/VerifyMember"));

/** The shop and legal pages have no shared banner, so their "top" sections go above the page. */
function PlainPageTop() {
  const { pathname } = useLocation();
  return ["/shop", "/terms", "/privacy"].includes(pathname) ? <div className="cms-plain-top"><PageSections position="top" /></div> : null;
}

function PublicLayout() {
  useReveal();
  return (
    <>
      <Navbar />
      <PlainPageTop />
      <Outlet />
      <PageSections position="bottom" />
      <Footer />
    </>
  );
}

function App() {
  useVisitLog();
  usePushSync();
  useFormValidation();
  return <Routes>
    <Route path="login" element={<Login />} />
    <Route path="student-login" element={<Navigate to="/login" replace />} />
    <Route path="register" element={<Register />} />
    <Route path="forgot-password" element={<ForgotPassword />} />
    <Route path="reset-password" element={<ResetPassword />} />
    <Route path="admin/login" element={<Navigate to="/login" replace />} />
    <Route element={<RequireAuth />}>
      <Route path="admin" element={<AdminLayout />}>
        <Route index element={<AdminDashboard />} />
        <Route path="announcements" element={<AdminResource resource="announcements" />} />
        <Route path="events" element={<AdminResource resource="events" />} />
        <Route path="leadership" element={<AdminResource resource="leadership" />} />
        <Route path="products" element={<AdminResource resource="products" />} />
        <Route path="orders" element={<AdminOrders />} />
        <Route path="events/:id" element={<AdminEventDetail />} />
        <Route path="forms" element={<><Tabs items={[["/admin/forms", "Payments and students"], ["/admin/forms/design", "Registration form"]]} /><AdminFormFees /></>} />
        <Route path="forms/design" element={<><Tabs items={[["/admin/forms", "Payments and students"], ["/admin/forms/design", "Registration form"]]} /><FormBuilderPage formKey="membership" heading="Membership registration form" note="Set the price, rename, add, hide or remove fields. Changes apply to new registrations." /></>} />
        <Route path="form-fees" element={<Navigate to="/admin/forms" replace />} />
        <Route path="id-cards" element={<><Tabs items={[["/admin/id-cards", "Members and cards"], ["/admin/id-cards/design", "Card settings"]]} /><AdminIdCards /></>} />
        <Route path="id-cards/design" element={<><Tabs items={[["/admin/id-cards", "Members and cards"], ["/admin/id-cards/design", "Card settings"]]} /><FormBuilderPage formKey="idCard" heading="ID card settings" note="Set the card fee and the printed details. An added row shows the answer to a registration question with the same label." /></>} />
        <Route path="verified-students" element={<AdminVerifiedStudents />} />
        <Route path="verified-students/registered" element={<AdminRegisteredStudents />} />
        <Route path="contributions" element={<AdminContributions />} />
        <Route path="records" element={<AdminRecords />} />
        <Route path="website" element={<AdminSiteContent />} />
        <Route path="complaints" element={<AdminComplaints />} />
        <Route path="messages" element={<AdminMessages />} />
        <Route path="settings" element={<AdminSettings />} />
        <Route path="audit-logs" element={<AdminAuditLogs />} />
        <Route path="programs" element={<AdminPrograms />} />
        <Route path="payments" element={<AdminPayments />} />
        <Route path="donations" element={<AdminDonations />} />
        <Route path="quiz-payments" element={<AdminQuizPayments />} />
        <Route path="nominations" element={<><Tabs items={[["/admin/nominations", "Payments and aspirants"], ["/admin/nominations/form", "Presidential form"]]} /><AdminNominations /></>} />
        <Route path="nominations/form" element={<><Tabs items={[["/admin/nominations", "Payments and aspirants"], ["/admin/nominations/form", "Presidential form"]]} /><FormBuilderPage formKey="nomination" heading="Presidential nomination form" note="Upload a picture of your form above and place each field on it. Rename, add, hide or remove the fields below. The price and opening are set under Payments and aspirants." /></>} />
        <Route path="nomination-payments" element={<AdminNominationPayments />} />
        <Route path="my-nomination" element={<NominationPage />} />
        <Route path="blog" element={<AdminBlog />} />
        <Route path="blog/:id" element={<AdminBlogEditor />} />
        <Route path="page-builder" element={<AdminPageBuilder />} />
        <Route path="past-questions" element={<AdminPastQuestions />} />
        <Route path="community" element={<Community />} />
        <Route path="membership" element={<StudentMembership />} />
        <Route path="quiz" element={<QuizGate><QuizHome /></QuizGate>} />
        <Route path="quiz/:id" element={<QuizGate><QuizDetail /></QuizGate>} />
        <Route path="my-events" element={<StudentEvents />} />
        <Route path="my-complaints" element={<StudentComplaints />} />
        <Route path="elections" element={<AdminElections />} />
        <Route path="elections/:id" element={<AdminElectionDetail />} />
        <Route path="notifications" element={<NotificationsPage />} />
        <Route path="notifications/:id" element={<NotificationDetail />} />
      </Route>
    </Route>
    <Route element={<RequireVoter />}>
      <Route path="vote/:id" element={<VotePage />} />
      <Route path="payment/success" element={<PaymentSuccess />} />
    </Route>
    <Route element={<RequireStudent />}>
      <Route path="complete-profile" element={<CompleteProfile />} />
      <Route path="dashboard" element={<StudentLayout />}>
        <Route index element={<StudentOverview />} />
        <Route path="events" element={<StudentEvents />} />
        <Route path="past-questions" element={<StudentPastQuestions />} />
        <Route path="community" element={<Community />} />
        <Route path="quiz" element={<QuizGate><QuizHome /></QuizGate>} />
        <Route path="quiz/:id" element={<QuizGate><QuizDetail /></QuizGate>} />
        <Route path="nomination" element={<NominationPage />} />
        <Route path="elections" element={<StudentElections />} />
        <Route path="membership" element={<StudentMembership />} />
        <Route path="complaints" element={<StudentComplaints />} />
        <Route path="settings" element={<StudentSettings />} />
        <Route path="profile" element={<Navigate to="/dashboard/settings" replace />} />
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
        <Route path="notifications" element={<NotificationsPage />} />
        <Route path="notifications/:id" element={<NotificationDetail />} />
      </Route>
    </Route>
    <Route element={<PublicLayout />}>
      <Route index element={<Home />} />
      <Route path="about" element={<About />} />
      <Route path="leadership" element={<Leadership />} />
      <Route path="announcements" element={<Announcements />} />
      <Route path="events" element={<Events />} />
      <Route path="events/:id" element={<EventDetail />} />
      <Route path="announcements/:id" element={<AnnouncementDetail />} />
      <Route path="shop" element={<PublicShop />} />
      <Route path="blog" element={<BlogList />} />
      <Route path="blog/:id" element={<BlogArticle />} />
      <Route path="donate" element={<DonatePage />} />
      <Route path="donate/thank-you" element={<DonationThanks />} />
      <Route path="shop/checkout" element={<ShopCheckout />} />
      <Route path="terms" element={<Terms />} />
      <Route path="privacy" element={<Privacy />} />
      <Route path="contact" element={<Contact />} />
      <Route path="complaint-box" element={<ComplaintBox />} />
      <Route path="verify/:memberNumber" element={<VerifyMember />} />
      <Route path="*" element={<NotFound />} />
    </Route>
  </Routes>;
}

export default App;
