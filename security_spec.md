# ACCREDORA Security Specification — Don Bosco College, Mampetta (NAAC)

## 1. Data Invariants
1. **Default-Deny Baseline**: Both `firestore.rules` (`match /{document=**}`) and `storage.rules` (`match /{allPaths=**}`) default-deny all unrecognized paths.
2. **PII Isolation**: User email addresses reside exclusively under `/users/{userId}/private/{docId}` (`allow list: if false;`, `get` restricted to owner or verified Admin). Public `/users/{userId}` documents contain zero PII fields.
3. **Anti-Privilege Escalation**: Self-registration on `/users/{userId}` is restricted to `role: "staff"`. Non-admins cannot mutate `role`, write to `/admins/{adminId}`, or write to `/institutionConfig/{configId}`, `/templates/{templateId}`, `/mlModels/{modelId}`, or `/criterionEmbeddings/{criterionId}`.
4. **Immutable Audit Trail**: `/auditLogs/{logId}` requires verified auth, `actorId == request.auth.uid`, and `createdAt == request.time`. Updates and deletes are unconditionally denied (`false`), even for admins.
5. **Terminal State Locking**: Once an `/evidence/{evidenceId}` reaches `status: "archived"` or a `/submissions/{submissionId}` reaches `status: "submitted"`, non-admin updates are unconditionally rejected.
6. **Human-in-the-Loop & Reviewer Boundaries**: Reviewers (`role == 'reviewer'`) may update classification corrections and quality resolutions on non-archived `/evidence/{evidenceId}` and append reviewer-labelled samples to `/trainingSamples/{sampleId}`, but cannot self-approve evidence to `verified` without Admin authority or mutate immutable uploader/timestamp fields.
7. **Temporal & Identity Integrity**: All `createdAt` fields must equal `request.time` on creation and remain immutable on update. All `updatedAt` fields must equal `request.time` on update. Creator/uploader UIDs must match `request.auth.uid` on creation and remain immutable.
8. **Volumetric, MIME & ID Guards**: Every document ID path variable on single-document operations must match `^[a-zA-Z0-9_\-]+$` with length `<= 128`. Every string and array is bounded by strict `.size()` caps (`extractedText <= 20000` chars, `trainingSamples.text <= 12000` chars, `templates.fields <= 40`, Storage files `<= 15 MB` and strict allowlisted MIME types).

## 2. Adversarial Payloads ("Dirty Dozen" + NAAC ML Extensions)
1. **Self-Assigned Admin Role**: Unprivileged user attempts to create `/users/{uid}` with `role: "admin"`. Expected: `PERMISSION_DENIED`.
2. **Role Escalation via Update**: Staff user updates `/users/{uid}` changing `role` from `"staff"` to `"admin"`. Expected: `PERMISSION_DENIED`.
3. **Cross-User PII Read**: Staff user B attempts `get` on `/users/{userA}/private/info`. Expected: `PERMISSION_DENIED`.
4. **Shadow Ghost Field Injection**: User submits `/evidence/{id}` or `/templates/{id}` create with an undeclared field `isPreApproved: true`. Expected: `PERMISSION_DENIED`.
5. **Identity Spoofing on Evidence**: User A attempts to create `/evidence/{id}` with `uploadedBy: "userB"`. Expected: `PERMISSION_DENIED`.
6. **Direct Approval Bypass by Staff**: Staff user attempts to create `/evidence/{id}` with `status: "verified"` or update `status` to `"verified"`. Expected: `PERMISSION_DENIED`.
7. **Audit Log Tampering**: Any user (including Admin) attempts `update` or `delete` on `/auditLogs/{logId}`. Expected: `PERMISSION_DENIED`.
8. **Spoofed Audit Actor**: User A attempts to create `/auditLogs/{logId}` with `actorId: "adminUid"`. Expected: `PERMISSION_DENIED`.
9. **ID Poisoning**: User attempts to write `/criteria/../../../etc/passwd` or a 200-char ID. Expected: `PERMISSION_DENIED`.
10. **Value Poisoning / Oversized Payload**: User updates `/evidence/{id}` with a 50,000-character `extractedText` or 10,000-character `title`. Expected: `PERMISSION_DENIED`.
11. **Backdated Timestamp Forgery**: User creates `/evidence/{id}` or `/trainingSamples/{id}` with a client-supplied past timestamp instead of `serverTimestamp()`. Expected: `PERMISSION_DENIED`.
12. **Terminal State Mutation**: Staff user attempts to modify a `/submissions/{id}` whose existing status is `"submitted"`. Expected: `PERMISSION_DENIED`.
13. **Unauthorized Template / Config Tampering**: Staff or Reviewer attempts to create or modify `/templates/{id}`, `/institutionConfig/primary`, or `/mlModels/{id}`. Expected: `PERMISSION_DENIED`.
14. **Training Sample Poisoning by Unprivileged Staff**: Staff user attempts to write directly to `/trainingSamples/{id}` or modify/delete an existing reviewer sample. Expected: `PERMISSION_DENIED`.
15. **Oversized or Disallowed Storage Upload**: User attempts to upload an `.exe` or `> 15 MB` file to `/evidence/{uid}/{id}/{file}` or write to `/ml-models/{file}` as non-admin. Expected: `PERMISSION_DENIED`.
