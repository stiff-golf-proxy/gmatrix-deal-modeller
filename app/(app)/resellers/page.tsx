import { Building2 } from 'lucide-react';
import { ComingNext } from '@/components/shell/ComingNext';

export const metadata = { title: 'Resellers' };

export default function Page() {
  return <ComingNext title="Resellers" icon={Building2} step="10a" message="Reseller profiles, price lists, documents and the hardware-vs-annuity league table." />;
}
