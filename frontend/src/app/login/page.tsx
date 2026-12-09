import { PortalLoginForm } from "@/components/auth/PortalLoginForm";

export default function UnifiedLoginPage() {
  return (
    <PortalLoginForm
      portal="unified"
      title="Sign in to SeatBlock"
      subtitle="Use your administrative or staff credentials to access your dashboard."
      showConsultancyRegister
    />
  );
}

