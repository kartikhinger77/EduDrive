# EduDrive K-12 Security Specification

## 1. Data Invariants
1. **Zero Student Account Exposure**: Unauthenticated students may read (`get`, `list`) ONLY `/pdfs/{pdfId}` documents where `status == 'published'`. They can never read `/users` (which contains teacher emails) or `/admins`.
2. **Prevent Self-Assigned Admin Privileges**: Any authenticated user registering a public Teacher account at `/users/{uid}` MUST have `role == 'teacher'` and `status == 'active'` unless they are the verified bootstrapped admin (`coder.hacker.12.8@gmail.com` with `email_verified == true`) or an existing Admin creates/promotes them.
3. **Active Teacher Enforcement**: Only users whose `/users/{uid}` profile exists and has `status == 'active'` (or verified Admins) can create, update, or delete `/pdfs/{pdfId}` documents. Suspended teachers are blocked at the Firestore rules boundary.
4. **Immutable Ownership & Timestamps**: `teacherUid` and `createdAt` on `/pdfs` and `uid` and `createdAt` on `/users` cannot be altered after creation. All `createdAt` and `updatedAt` fields must equal `request.time`.
5. **Strict Schema & URL Boundaries**: Every Drive URL must start with `https://drive.google.com/`. Every string field has strict `.size()` bounds and arrays (`subjects <= 8`, `gradesTaught <= 12`) are size-guarded.

## 2. The "Dirty Dozen" Attack Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated User Read PII**: `GET /users/teacher1` with `auth: null` -> DENIED.
2. **Teacher Listing All User Emails**: `LIST /users` with `auth: teacher1` -> DENIED (only Admins can list `/users`).
3. **Self-Promotion on Signup**: `CREATE /users/attacker` with `{ role: 'admin', status: 'active' }` as non-admin -> DENIED.
4. **Role Escalation via Update**: `UPDATE /users/teacher1` changing `{ role: 'admin' }` as `teacher1` -> DENIED.
5. **Self-Unsuspension**: `UPDATE /users/suspendedTeacher` changing `{ status: 'active' }` as `suspendedTeacher` -> DENIED.
6. **Shadow Field Injection**: `CREATE /pdfs/p1` with extra field `{ verifiedByMinistry: true }` -> DENIED (`hasOnly` check).
7. **Suspended Teacher Publishing**: `CREATE /pdfs/p2` as user whose `/users/{uid}.status == 'suspended'` -> DENIED.
8. **Teacher Impersonation**: `CREATE /pdfs/p3` with `teacherUid: 'victimTeacher'` by `'attacker'` -> DENIED.
9. **XSS / Non-Drive URL Injection**: `CREATE /pdfs/p4` with `driveViewUrl: 'javascript:alert(1)'` -> DENIED.
10. **Invalid Grade Out of Bounds**: `CREATE /pdfs/p5` with `grade: 13` or `grade: 0` -> DENIED.
11. **Unverified Email Spoofing Admin**: `CREATE /admins/attacker` with `email: 'coder.hacker.12.8@gmail.com'`, `email_verified: false` -> DENIED.
12. **ID Poisoning / Denial of Wallet**: `CREATE /pdfs/aaa...1500chars` or `title` > 140 chars -> DENIED.
