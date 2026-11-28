import { Package } from 'lucide-react';
import { ComingNext } from '@/components/shell/ComingNext';

export const metadata = { title: 'Products' };

export default function Page() {
  return <ComingNext title="Products" icon={Package} step="3" message="The product catalogue with cost, sale, rental and platform prices." />;
}
