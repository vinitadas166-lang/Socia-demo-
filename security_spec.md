# SOCIA Firestore Security Specification

## 1. Data Invariants
1. Zero public/unauthenticated access across all collections (`match /{document=**} { allow read, write: if false; }`).
2. All reads and writes require `request.auth != null && request.auth.token.email_verified == true`.
3. Every user-scoped document is strictly owned by `request.auth.uid`:
   - Path-keyed collections (`/healthChecks/{userId}`, `/users/{userId}`, `/users/{userId}/private/{docId}`, `/settings/{userId}`) require `request.auth.uid == userId`.
   - Document-owned collections (`/profiles/{profileId}`, `/socialAccounts/{accountId}`, `/posts/{postId}`, `/media/{mediaId}`, `/analytics/{metricId}`, `/notifications/{notificationId}`) enforce `incoming().userId == request.auth.uid` on create/update and `existing().userId == request.auth.uid` on read/delete/list.
4. `healthChecks/{userId}` is completely isolated from user data and only accepts `{ uid: userId, status: 'ok', checkedAt: request.time }`.
5. No client self-assigned roles (`role` locked to `'USER'` on `/users/{userId}` create, immutable thereafter).
6. Immutable fields (`userId`, `createdAt`) cannot change after document creation, and terminal post state (`PUBLISHED`) cannot regress or mutate.
7. Every string, path ID, and numeric field is strictly type-checked and size-bounded.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Unauthenticated Health Read**: `GET /healthChecks/user_1` with `auth = null`.
2. **Unverified Email Health Write**: `SET /healthChecks/user_1` with `auth = { uid: 'user_1', email_verified: false }`.
3. **Cross-User Health Write**: `SET /healthChecks/user_2` authenticated as verified `user_1`.
4. **Shadow Field Injection**: `SET /healthChecks/user_1` including extra field `isAdmin: true`.
5. **Client-Forged Timestamp**: `SET /healthChecks/user_1` with `checkedAt` != `request.time`.
6. **ID Poisoning**: `SET /posts/<150-char-or-symbol-id>` attempting oversized or invalid path ID.
7. **Self-Assigned Privilege Escalation**: `CREATE /users/user_1` with `role: 'SUPERADMIN'`.
8. **PII Cross-User Read**: `GET /users/user_2/private/info` authenticated as verified `user_1`.
9. **Blanket List Scraping**: `LIST /posts` without `where('userId', '==', auth.uid)` filter.
10. **Orphaned Post Creation**: `CREATE /posts/post_1` with `userId: 'user_2'` by verified `user_1`.
11. **Terminal State Tampering**: `UPDATE /posts/post_pub` (where `existing.state == 'PUBLISHED'`) changing `content`.
12. **Immutable Owner Tampering**: `UPDATE /profiles/prof_1` attempting to modify `userId` or `createdAt`.
