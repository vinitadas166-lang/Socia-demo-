'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { reload } from 'firebase/auth';
import {
  getFirebaseAuth,
  getFirebaseConfigStatus,
  isFirebaseConfigured,
  runAuthenticatedHealthCheck,
  runUnauthorizedHealthReadCheck,
} from '@gitroom/frontend/lib/firebase';

interface DiagnosticStep {
  id: string;
  label: string;
  status: 'pass' | 'fail' | 'blocked' | 'skipped';
  httpStatus?: number | null;
  detail: string;
  error?: string;
}

interface DiagnosticReport {
  ranAt: string;
  projectId: string | null;
  uid: string | null;
  email: string | null;
  emailVerified: boolean;
  steps: DiagnosticStep[];
}

export function FirebaseDiagnosticButton() {
  const [open, setOpen] = useState(false);
  const [running, setRunning] = useState(false);
  const [report, setReport] = useState<DiagnosticReport | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const runDiagnostics = useCallback(async () => {
    setRunning(true);
    setOpen(true);

    const config = getFirebaseConfigStatus();
    const steps: DiagnosticStep[] = [];
    let uid: string | null = null;
    let email: string | null = null;
    let emailVerified = false;

    try {
      const auth = getFirebaseAuth();
      if (!isFirebaseConfigured || !auth) {
        steps.push({
          id: 'auth-init',
          label: 'Firebase Authentication Initialization',
          status: 'fail',
          detail: `Firebase not configured. Missing: ${config.missingVars.join(', ') || 'unknown'}`,
        });
        setReport({
          ranAt: new Date().toISOString(),
          projectId: config.projectId,
          uid,
          email,
          emailVerified,
          steps,
        });
        return;
      }

      const currentUser = auth.currentUser;
      if (!currentUser) {
        steps.push({
          id: 'auth-session',
          label: 'Signed-In Firebase User & ID Token',
          status: 'fail',
          detail:
            'No active Firebase Auth session in this browser. Sign in with your email and password on /auth/login.',
        });

        // Still call /api/firebase/health unauthenticated to show exact HTTP status
        const unauthResp = await fetch('/api/firebase/health', {
          method: 'GET',
          cache: 'no-store',
        });
        const unauthData = await unauthResp.json().catch(() => ({}));
        steps.push({
          id: 'api-health',
          label: 'GET /api/firebase/health',
          status: 'fail',
          httpStatus: unauthResp.status,
          detail: `HTTP ${unauthResp.status}`,
          error:
            unauthData?.firestoreTest?.error ||
            'Authentication required to test Firestore healthChecks/{uid}.',
        });

        setReport({
          ranAt: new Date().toISOString(),
          projectId: config.projectId,
          uid,
          email,
          emailVerified,
          steps,
        });
        return;
      }

      try {
        await reload(currentUser);
      } catch {
        // Proceed with cached user claims if reload fails transiently
      }

      uid = currentUser.uid;
      email = currentUser.email;
      emailVerified = currentUser.emailVerified;

      // Obtain fresh ID token via Firebase SDK (never logged or rendered)
      const idToken = await currentUser.getIdToken();

      steps.push({
        id: 'auth-session',
        label: 'Signed-In Firebase User & ID Token',
        status: 'pass',
        detail: `Authenticated user (${email ?? uid}). Fresh Firebase ID token acquired via SDK.`,
      });

      // 1. Call GET /api/firebase/health with Authorization: Bearer header
      const healthResp = await fetch('/api/firebase/health', {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
        cache: 'no-store',
      });
      const healthJson = await healthResp.json().catch(() => ({}));
      const restTest = healthJson?.firestoreTest;

      steps.push({
        id: 'api-health',
        label: 'GET /api/firebase/health (Authorization: Bearer)',
        status: healthResp.status === 200 && restTest?.connected ? 'pass' : 'fail',
        httpStatus: healthResp.status,
        detail:
          healthResp.status === 200 && restTest?.connected
            ? `HTTP ${healthResp.status} — REST write HTTP ${restTest?.writeStatus ?? 'n/a'}, REST read HTTP ${restTest?.readStatus ?? 'n/a'} on ${restTest?.path ?? `healthChecks/${uid}`}`
            : `HTTP ${healthResp.status}`,
        error: restTest?.error,
      });

      // 2. Test writing and reading healthChecks/{uid} directly via client Firestore SDK
      const sdkHealth = await runAuthenticatedHealthCheck();
      steps.push({
        id: 'sdk-write-read',
        label: `Client Firestore Write & Read (healthChecks/${uid})`,
        status: sdkHealth.connected && sdkHealth.writeOk && sdkHealth.readOk ? 'pass' : 'fail',
        detail:
          sdkHealth.connected && sdkHealth.writeOk && sdkHealth.readOk
            ? `Write OK & Read OK on ${sdkHealth.path}`
            : `Write: ${sdkHealth.writeOk ? 'OK' : 'FAILED'}, Read: ${sdkHealth.readOk ? 'OK' : 'FAILED'}`,
        error: sdkHealth.error,
      });

      // 3. Test cross-user isolation on healthChecks/unauthorized-test-uid (REST HTTP status + Client SDK)
      const sdkIsolation = await runUnauthorizedHealthReadCheck();
      const restIsolation = restTest?.isolationTest as
        | { path?: string; httpStatus?: number; blocked?: boolean; error?: string }
        | undefined;
      const isolationPassed =
        sdkIsolation.blocked && (restIsolation ? restIsolation.blocked === true : true);

      steps.push({
        id: 'isolation-check',
        label: 'Cross-User Denial (healthChecks/unauthorized-test-uid)',
        status: isolationPassed ? 'pass' : 'fail',
        httpStatus: restIsolation?.httpStatus ?? null,
        detail: isolationPassed
          ? `Access properly denied — REST HTTP ${restIsolation?.httpStatus ?? 'n/a'}, SDK code: ${sdkIsolation.code ?? 'permission-denied'}`
          : `Expected permission-denied / HTTP 403, got REST HTTP ${restIsolation?.httpStatus ?? 'n/a'}, SDK blocked: ${String(sdkIsolation.blocked)}`,
        error: isolationPassed
          ? undefined
          : sdkIsolation.error || restIsolation?.error,
      });
    } catch (err) {
      steps.push({
        id: 'unexpected',
        label: 'Diagnostic Execution Error',
        status: 'fail',
        detail: 'An error occurred while running Firebase diagnostics.',
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setReport({
        ranAt: new Date().toISOString(),
        projectId: config.projectId,
        uid,
        email,
        emailVerified,
        steps,
      });
      setRunning(false);
    }
  }, []);

  return (
    <>
      <button
        type="button"
        onClick={() => void runDiagnostics()}
        disabled={running}
        aria-label="Test Firebase Connection"
        className="flex items-center justify-center gap-[8px] h-[36px] mobile:min-w-[44px] mobile:h-[44px] px-[12px] mobile:px-[10px] rounded-[8px] border border-fifth bg-boxFocused text-newTextColor text-[13px] font-[500] hover:opacity-90 active:scale-[0.97] transition-all cursor-pointer touch-manipulation disabled:opacity-60 whitespace-nowrap"
      >
        <svg
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <path
            d="M12 2L4 6V12C4 16.97 7.42 21.52 12 22.92C16.58 21.52 20 16.97 20 12V6L12 2Z"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path
            d="M9 12L11 14L15.5 9.5"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <span className="mobile:hidden">
          {running ? 'Testing Firebase...' : 'Test Firebase Connection'}
        </span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[600] flex items-center justify-center bg-black/60 p-[16px]"
          role="dialog"
          aria-modal="true"
          aria-label="Firebase Connection Diagnostics"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-[640px] rounded-[12px] bg-newBgColorInner border border-fifth text-newTextColor shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-[20px] py-[16px] border-b border-fifth">
              <div>
                <h2 className="text-[18px] font-[600]">
                  Firebase Connection Diagnostics
                </h2>
                <p className="text-[12px] text-textItemBlur mt-[2px]">
                  Project: {report?.projectId || 'Not configured'}
                  {report?.uid ? ` · UID: ${report.uid}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="w-[36px] h-[36px] mobile:w-[44px] mobile:h-[44px] rounded-[8px] flex items-center justify-center text-textItemBlur hover:text-newTextColor hover:bg-boxFocused active:scale-[0.95] cursor-pointer touch-manipulation transition-all"
                aria-label="Close diagnostics"
              >
                ✕
              </button>
            </div>

            <div className="p-[20px] flex flex-col gap-[12px] max-h-[70vh] overflow-y-auto">
              {running && !report && (
                <div className="text-[14px] text-textItemBlur py-[16px]">
                  Running live Firebase Auth and Firestore checks...
                </div>
              )}

              {report?.steps.map((step) => {
                const isPass = step.status === 'pass';
                return (
                  <div
                    key={step.id}
                    className="rounded-[10px] border border-fifth bg-boxFocused/60 p-[14px] flex flex-col gap-[6px]"
                  >
                    <div className="flex items-center justify-between gap-[12px]">
                      <span className="text-[14px] font-[600] text-newTextColor">
                        {step.label}
                      </span>
                      <div className="flex items-center gap-[8px] shrink-0">
                        {typeof step.httpStatus === 'number' && (
                          <span className="text-[12px] font-mono px-[8px] py-[2px] rounded-[6px] border border-fifth text-textItemBlur">
                            HTTP {step.httpStatus}
                          </span>
                        )}
                        <span
                          className={
                            isPass
                              ? 'text-[12px] font-[600] px-[8px] py-[2px] rounded-[6px] bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                              : 'text-[12px] font-[600] px-[8px] py-[2px] rounded-[6px] bg-red-500/15 text-red-400 border border-red-500/30'
                          }
                        >
                          {isPass ? 'PASS' : 'FAIL'}
                        </span>
                      </div>
                    </div>
                    <p className="text-[13px] text-textItemBlur break-words">
                      {step.detail}
                    </p>
                    {step.error && (
                      <pre className="text-[12px] font-mono text-red-400 bg-red-500/10 border border-red-500/20 rounded-[6px] p-[8px] whitespace-pre-wrap break-all">
                        {step.error}
                      </pre>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between px-[20px] py-[14px] border-t border-fifth">
              <span className="text-[12px] text-textItemBlur">
                {report?.ranAt
                  ? `Last run: ${new Date(report.ranAt).toLocaleTimeString()}`
                  : ''}
              </span>
              <div className="flex items-center gap-[10px]">
                <button
                  type="button"
                  onClick={() => void runDiagnostics()}
                  disabled={running}
                  className="h-[36px] px-[14px] rounded-[8px] bg-btnPrimary text-white text-[13px] font-[600] hover:opacity-90 cursor-pointer disabled:opacity-60"
                >
                  {running ? 'Running...' : 'Re-run Test'}
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="h-[36px] px-[14px] rounded-[8px] border border-fifth text-newTextColor text-[13px] font-[500] hover:bg-boxFocused cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
