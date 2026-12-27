# PM-Mentis Firestore Security Specification

## 1. Data Invariants
1. **PII Isolation**: Student email addresses live solely inside `/users/{userId}` and can only be read by the document owner or a verified Teacher Admin. Public leaderboard standings live in `/leaderboard/{userId}` with zero PII.
2. **Anti-Privilege Escalation**: A student cannot self-assign `role: "teacher"`, `plan: "pro"`, or add themselves to `/admins/{uid}`. Only verified admins (bootstrapped email `azamat19882503@gmail.com` with `email_verified == true` or existing `/admins/{uid}` entry) can write to `/questions` or `/admins` or change user plans/roles.
3. **Referential & Temporal Integrity**: All `createdAt` and `updatedAt` timestamps must equal `request.time`. All document IDs match `^[a-zA-Z0-9_\-]+$` and are bounded to 128 chars.
4. **Strict Keys & Action-Based Updates**: Every `create` checks `hasAll` and `hasOnly`. Every `update` validates the entity blueprint AND uses `diff().affectedKeys().hasOnly(...)`.
5. **Bounded Arrays & Strings**: Every string has a `.size()` limit, `options` has exactly 4 items, `wrongQuestionIds` <= 50, `completedQuestionIds` <= 200.

## 2. Dirty Dozen Adversarial Payloads
1. Student attempts to create `/questions/q_hack` -> DENIED (not admin).
2. Student attempts to update own `/users/{uid}` with `role: "teacher"` -> DENIED (`hasOnly` excludes `role`).
3. Student attempts to update own `/users/{uid}` with `plan: "pro"` -> DENIED (`hasOnly` excludes `plan`).
4. Shadow update on `/leaderboard/{uid}` with extra field `isVerified: true` -> DENIED (`hasOnly` rejects ghost key).
5. Unverified email spoofing `email: "azamat19882503@gmail.com"` with `email_verified: false` -> DENIED (`email_verified == true` required).
6. User B attempts `get` on `/users/{userA}` -> DENIED (owner/admin only).
7. User attempts `list` on `/users` -> DENIED (admin only).
8. Oversized ID `/questions/${'a'.repeat(500)}` -> DENIED (`isValidId` <= 128).
9. Client sets fake future timestamp `createdAt: 2099-01-01` -> DENIED (`== request.time`).
10. Student creates `/sessions/s1` with `userId: otherUserUid` -> DENIED (`userId == request.auth.uid`).
11. Student creates `/questions` draft or edits `correctIndex: 99` -> DENIED (integer 0..3 and admin check).
12. Student sets `xp: 9999999` on `/leaderboard/{uid}` -> DENIED (bounded `0 <= xp <= 100000`).
