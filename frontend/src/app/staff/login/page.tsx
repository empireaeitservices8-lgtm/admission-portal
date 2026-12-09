import { PortalLoginForm } from "@/components/auth/PortalLoginForm";

export default function StaffLoginPage() {
  return (
    <PortalLoginForm
      portal="staff"
      title="Consultancy Staff Login"
      subtitle="Access your assigned students, application tracking, and follow-up notes."
    />
  );
}

