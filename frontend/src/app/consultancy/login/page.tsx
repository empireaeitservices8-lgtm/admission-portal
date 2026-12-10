import { PortalLoginForm } from "@/components/auth/PortalLoginForm";
import { FeatureDisabledNotice } from "@/components/ui";
import { CONSULTANCY_ENABLED } from "@/lib/features";

export default function ConsultancyLoginPage() {
  if (!CONSULTANCY_ENABLED) {
    return (
      <FeatureDisabledNotice
        title="Consultancy Login Disabled"
        description="Consultancy features are currently disabled on this platform."
      />
    );
  }

  return (
    <PortalLoginForm
      portal="consultancy"
      title="Consultancy Admin Login"
      subtitle="Manage your consultancy profile, staff accounts, and student applications."
      showConsultancyRegister
    />
  );
}

