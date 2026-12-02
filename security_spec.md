# ACCREDORA Security Specification (Phase 0: Payload-First Security TDD)

## 1. Data Invariants
1. **Default-Deny Baseline**: Any unrecognized collection or path is denied for both read and write.
2. **PII Isolation**: User email addresses reside exclusively under `/users/{userId}/private/{docId}` and are readable/writable only by the owning user or a verified Admin. Public `/users/{userId}` documents contain zero email/phone/address fields.
3. **Anti-Privilege Escalation**: Users registering `/users/{userId}` cannot self-assign `role: "admin"` or `role: "reviewer"` unless they are a verified admin. Non-admins cannot mutate `role` on updates.
4. **Immutable Audit Trail**: `/auditLogs/{logId}` supports authenticated creation with strict `actorId == request.auth.uid` and `createdAt == request.time`. Updates and deletes are unconditionally denied (`false`), even for admins.
5. **Terminal State Locking**: Once an `/evidence/{evidenceId}` reaches `status: "archived"` or a `/submissions/{submissionId}` reaches `status: "submitted"`, non-admin updates are unconditionally rejected.
6. **Temporal & Identity Integrity**: All `createdAt` fields must equal `request.time` on creation and remain immutable on update. All `updatedAt` fields must equal `request.time` on update. Creator/uploader UIDs must match `request.auth.uid` on creation and remain immutable.
7. **Volumetric & ID Guards**: Every document ID path variable on single-document operations must match `^[a-zA-Z0-9_\-]+$` with length <= 128. Every string and array field is bounded by strict `.size()` caps.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Self-Assigned Admin Role**: Unprivileged user attempts to create `/users/{uid}` with `role: "admin"`. Expected: `PERMISSION_DENIED`.
2. **Role Escalation via Update**: Staff user updates `/users/{uid}` changing `role` from `"staff"` to `"admin"`. Expected: `PERMISSION_DENIED`.
3. **Cross-User PII Read**: Staff user B attempts `get` on `/users/{userA}/private/info`. Expected: `PERMISSION_DENIED`.
4. **Shadow Ghost Field Injection**: User submits `/evidence/{id}` create with an undeclared field `isPreApproved: true`. Expected: `PERMISSION_DENIED`.
5. **Identity Spoofing on Evidence**: User A attempts to create `/evidence/{id}` with `uploadedBy: "userB"`. Expected: `PERMISSION_DENIED`.
6. **Direct Approval Bypass by Staff**: Staff user attempts to create `/evidence/{id}` with `status: "verified"` or update `status` to `"verified"`. Expected: `PERMISSION_DENIED`.
7. **Audit Log Tampering**: Any user (including Admin) attempts `update` or `delete` on `/auditLogs/{logId}`. Expected: `PERMISSION_DENIED`.
8. **Spoofed Audit Actor**: User A attempts to create `/auditLogs/{logId}` with `actorId: "adminUid"`. Expected: `PERMISSION_DENIED`.
9. **ID Poisoning**: User attempts to write `/criteria/../../../etc/passwd` or a 200-char ID. Expected: `PERMISSION_DENIED`.
10. **Value Poisoning / Oversized String**: User updates `/evidence/{id}` with a 10,000-character `title`. Expected: `PERMISSION_DENIED`.
11. **Backdated Timestamp Forgery**: User creates `/evidence/{id}` with a client-supplied past timestamp instead of `serverTimestamp()`. Expected: `PERMISSION_DENIED`.
12. **Terminal State Mutation**: Staff user attempts to modify a `/submissions/{id}` whose existing status is `"submitted"`. Expected: `PERMISSION_DENIED`.
