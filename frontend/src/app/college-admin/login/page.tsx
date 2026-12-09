import { PortalLoginForm } from "@/components/auth/PortalLoginForm";

export default function CollegeAdminLoginPage() {
  return (
    <PortalLoginForm
      portal="college-admin"
      title="College Admin Login"
      subtitle="Manage your assigned college, departments, courses, seat quotas, and admissions."
    />
  );
}

