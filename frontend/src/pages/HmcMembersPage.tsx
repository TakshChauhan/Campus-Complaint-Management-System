import { HmcMembersPanel } from '../components/HmcMembersPanel';
import { PageHeader } from '../components/ui';
import { useDocumentTitle } from '../hooks/useMediaState';

/** Hostel staff: link HMC committee accounts to the wing pairs of their hostels. */
export default function HmcMembersPage() {
  useDocumentTitle('HMC Members');
  return (
    <div className="ws-page">
      <PageHeader title="HMC Members" description="Who handles each wing pair's complaints before they reach you." />
      <HmcMembersPanel />
    </div>
  );
}
