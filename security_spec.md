# PEAR AI Security Specification

## 1. Data Invariants
- Every user profile (`/users/{userId}`) belongs to `request.auth.uid == userId` on create; only the verified bootstrapped MASTER (`plantaonacional26@gmail.com`) receives `role: "MASTER"` automatically, while all other users start as `role: "USER"` with all admin permissions `false`.
- Non-MASTER users can NEVER modify `role` or `permissions` on any user document, including their own.
- Every conversation (`/users/{userId}/conversations/{conversationId}`) and message (`.../messages/{messageId}`) belongs strictly to `userId`. Cross-user reads, lists, updates, or deletes are denied.
- Knowledge documents (`/knowledge/{docId}`) can be read by verified authenticated users (when enabled for RAG context) and created/updated/deleted strictly by `MASTER` or an `ADMIN` with `permissions.manageKnowledge == true`.
- Platform settings (`/settings/{settingId}`) can be read by verified authenticated users; updates require `MASTER` or an `ADMIN` with `permissions.customizeUI == true` or `permissions.configureAI == true`.
- Usage metrics (`/usageMetrics/{metricId}`) can only be created when `incoming().userId == request.auth.uid` and read/listed strictly by `MASTER` or an `ADMIN` with `permissions.viewMetrics == true`.
- Audit logs (`/auditLogs/{logId}`) are strictly append-only (no updates or deletes) created only by `MASTER` or `ADMIN` with `actorUid == request.auth.uid`, and readable only by `MASTER` or an `ADMIN` with `permissions.viewMetrics == true`.
- All API keys (`GEMINI_API_KEY`) stay exclusively on the Node.js Express backend (`server.ts`) and are never exposed to client code.

## 2. Dirty Dozen Attack Payloads (Expected: PERMISSION_DENIED)
1. **Self-Role Escalation**: User updates `/users/{ownUid}` with `{ "role": "MASTER" }`.
2. **Permission Tampering**: ADMIN updates `/users/{ownUid}` with `{ "permissions": { "manageUsers": true } }`.
3. **Email Spoofing**: Unverified token (`email_verified: false`) claims `email: "plantaonacional26@gmail.com"` to access admin endpoints.
4. **Cross-User Conversation Read**: User A reads `/users/{userBUid}/conversations/{convId}`.
5. **Cross-User Message Injection**: User A creates `/users/{userBUid}/conversations/{convId}/messages/{msgId}` with `ownerId: userBUid`.
6. **Knowledge Base Unauthorized Write**: Regular `USER` attempts to create `/knowledge/doc1`.
7. **Shadow Field Injection**: Creating `/knowledge/doc1` with an extra field `{ "isOfficial": true }`.
8. **ID Poisoning**: Creating `/knowledge/<150-char-invalid-id!@#>` violating `isValidId()`.
9. **Spoofed Metric Owner**: User A creates `/usageMetrics/m1` with `userId: userBUid`.
10. **Audit Log Deletion/Tampering**: Any user (even ADMIN) attempts to update or delete `/auditLogs/log1`.
11. **Unauthenticated Settings Read/Write**: Anonymous caller reads or writes `/settings/platform`.
12. **Client Timestamp Forgery**: Creating a message or knowledge doc with a client-supplied past/future `createdAt` instead of `request.time`.
