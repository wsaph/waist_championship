import { redirect } from 'next/navigation';
import { TYCOON_FEATURE_ENABLED } from '@/lib/tycoon_config';
import { TycoonStandalonePage } from '@/components/tycoon_standalone_page';

export default function FitnessTycoonRoutePage() {
  if (!TYCOON_FEATURE_ENABLED) {
    redirect('/');
  }
  return <TycoonStandalonePage />;
}
