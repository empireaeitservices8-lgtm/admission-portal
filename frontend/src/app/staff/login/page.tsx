import { PortalLoginForm } from "@/components/auth/PortalLoginForm";
import { FeatureDisabledNotice } from "@/components/ui";
import { CONSULTANCY_ENABLED } from "@/lib/features";

export default function StaffLoginPage() {
  if (!CONSULTANCY_ENABLED) {
    return (
      <FeatureDisabledNotice
        title="Consultancy Staff Login Disabled"
        description="Consultancy and staff features are currently disabled on this platform."
      />
    );
  }

  return (
    <PortalLoginForm
      portal="staff"
      title="Consultancy Staff Login"
      subtitle="Access your assigned students, application tracking, and follow-up notes."
    />
  );
}

