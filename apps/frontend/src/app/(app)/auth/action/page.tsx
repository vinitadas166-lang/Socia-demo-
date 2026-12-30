export const dynamic = 'force-dynamic';
import { Metadata } from 'next';
import { AfterActivate } from '@gitroom/frontend/components/auth/after.activate';

export const metadata: Metadata = {
  title: 'SOCIA — Account Verification',
  description: 'Complete email verification or password reset for your SOCIA account.',
};

export default async function FirebaseActionPage() {
  return <AfterActivate />;
}
