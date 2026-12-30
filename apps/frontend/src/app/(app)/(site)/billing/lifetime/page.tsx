import { LifetimeDeal } from '@gitroom/frontend/components/billing/lifetime.deal';
export const dynamic = 'force-dynamic';
import { Metadata } from 'next';
import { isGeneralServerSide } from '@gitroom/helpers/utils/is.general.server.side';
export const metadata: Metadata = {
  title: "SOCIA — Lifetime Plan",
  description: "Manage your SOCIA lifetime plan.",
};
export default async function Page() {
  return <LifetimeDeal />;
}
