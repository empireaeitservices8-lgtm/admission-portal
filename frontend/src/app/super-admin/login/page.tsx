import { PortalLoginForm } from "@/components/auth/PortalLoginForm";

export default function SuperAdminLoginPage() {
  return (
    <PortalLoginForm
      portal="super-admin"
      title="Super Admin Login"
      subtitle="Platform-wide governance for colleges, consultancies, and system audits."
    />
  );
}

