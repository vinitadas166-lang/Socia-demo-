import { XManualComponent } from '@gitroom/frontend/components/x-manual/x.manual.component';
import { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'X Manual Publishing System — SOCIA',
  description: 'Create AI X posts and publish manually via X intent composer.',
};

export default function XManualPage() {
  return <XManualComponent />;
}
