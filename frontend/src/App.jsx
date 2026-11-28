import { usePushSync } from "./lib/push";
import AdminDonations from "./routes/AdminDonations";
import { AdminBlog, AdminBlogEditor, AdminPageBuilder } from "./routes/AdminPublishing";
import { AdminPastQuestions, StudentPastQuestions } from "./routes/PastQuestions";
import { QuizDetail, QuizHome } from "./routes/Quiz";
import { QuizGate } from "./components/QuizGate";
import AdminQuizPayments from "./routes/AdminQuizPayments";
import Community from "./routes/Community";
import { BlogArticle, BlogList } from "./routes/Blog";
import { DonatePage, DonationThanks } from "./routes/Donate";
import { PageSections } from "./components/PageSections";
import React from "react";
import { Routes, Route, Outlet, Navigate, useLocation } from "react-router-dom";
import About from "./routes/About";
import { Login, Register, ForgotPassword, ResetPassword, CompleteProfile } from "./routes/Auth";
import Contact from "./routes/Contact";
import Navbar from "./components/Navbar";
import Footer from "./components/Footer";
import Home from "./routes/Home";
import Leadership from "./routes/Leadership";
import { Announcements, AnnouncementDetail, Events, EventDetail } from "./routes/Updates";
import PublicShop, { ShopCheckout } from "./routes/PublicShop";
import { Terms, Privacy } from "./routes/Legal";
import { NotificationsPage, NotificationDetail } from "./routes/Notifications";
import { useReveal } from "./lib/reveal";
import ComplaintBox from "./routes/ComplaintBox";
import NotFound from "./routes/NotFound";
import { AdminLayout, AdminDashboard, AdminResource, AdminComplaints, AdminMessages, AdminOrders, AdminFormFees, AdminIdCards, RequireAuth } from "./routes/Admin";
import AdminSettings from "./routes/AdminSettings";
import { AdminElections, AdminElectionDetail } from "./routes/AdminElections";
import { StudentElections, VotePage } from "./routes/Voting";
import AdminPrograms from "./routes/AdminPrograms";
import AdminPayments from "./routes/AdminPayments";
import PaymentSuccess from "./routes/PaymentSuccess";
import AdminAuditLogs from "./routes/AdminAuditLogs";
import { useVisitLog } from "./lib/visits";
import { useFormValidation } from "./lib/formValidation";
import { StudentLayout, StudentOverview, StudentEvents, StudentMembership, StudentComplaints, StudentSettings, RequireStudent, RequireVoter } from "./routes/Student";
import { AdminContributions, AdminEventDetail, AdminRecords, AdminRegisteredStudents, AdminSiteContent, AdminVerifiedStudents, FormBuilderPage, Tabs } from "./routes/AdminModules";
import VerifyMember from "./routes/VerifyMember";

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
