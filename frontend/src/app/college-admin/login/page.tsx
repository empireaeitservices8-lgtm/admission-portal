import { PortalLoginForm } from "@/components/auth/PortalLoginForm";

export default function CollegeAdminLoginPage() {
  return (
    <PortalLoginForm
      portal="college-admin"
      title="College Portal Login"
      subtitle="Manage your college admission dates, courses, tuition fees, available seats, and blocked seats."
      showCollegeRegister
    />
  );
}

