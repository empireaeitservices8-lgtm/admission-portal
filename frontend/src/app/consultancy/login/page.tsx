import { PortalLoginForm } from "@/components/auth/PortalLoginForm";

export default function ConsultancyLoginPage() {
  return (
    <PortalLoginForm
      portal="consultancy"
      title="Consultancy Admin Login"
      subtitle="Manage your consultancy profile, staff accounts, and student applications."
      showConsultancyRegister
    />
  );
}

