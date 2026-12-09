# Vesper Security Specification (Firestore Rules)

## 1. Data Invariants
1. **Owner-Only Isolation**: Every user document (`/users/{userId}`) and all subcollections (`threads`, `messages`, `wraps`, `invoices`) are strictly readable and writable only by `request.auth.uid == userId` with `request.auth.token.email_verified == true`.
2. **Master Gate on Subcollections**: Messages in `/users/{userId}/threads/{threadId}/messages/{messageId}` must verify that the parent thread `/users/{userId}/threads/{threadId}` exists and has `ownerId == request.auth.uid`.
3. **Immutable Identity & Timestamps**: `uid` / `ownerId` and `createdAt` (`== request.time` on create) cannot be altered on update; `updatedAt` must equal `request.time`.
4. **Quota Bounds Integrity**: `messageQuota` must match an allowlisted tier cap (`50`, `1500`, `10000`) and `messagesUsed >= 0 && messagesUsed <= messageQuota + 1`.
5. **Immutable Ledger Invoices**: Invoices can only be created with `status == 'paid'` and `amountCents >= 0`, and cannot be modified or deleted by clients.

## 2. Adversarial Payloads ("Dirty Dozen")
1. Unauthenticated read of `/users/u1` -> `PERMISSION_DENIED`
2. Unverified email (`email_verified: false`) create of `/users/u1` -> `PERMISSION_DENIED`
3. Cross-tenant read of `/users/u2/threads/t1` by `u1` -> `PERMISSION_DENIED`
4. Shadow field injection (`isAdmin: true`) on `/users/u1` create -> `PERMISSION_DENIED`
5. Self-assigned arbitrary quota (`messageQuota: 9999999`) -> `PERMISSION_DENIED`
6. Spoofed `ownerId` (`ownerId: 'u2'`) in `/users/u1/threads/t1` -> `PERMISSION_DENIED`
7. Oversized document ID (`150` chars) or invalid characters (`../bad`) -> `PERMISSION_DENIED`
8. Spoofed past `createdAt` timestamp (`createdAt != request.time`) -> `PERMISSION_DENIED`
9. Orphaned message creation under non-existent parent thread -> `PERMISSION_DENIED`
10. Mutating `createdAt` or `uid` on `/users/u1` update -> `PERMISSION_DENIED`
11. Updating or deleting an existing `/users/u1/invoices/inv1` record -> `PERMISSION_DENIED`
12. Unbounded string payload (`text.size() > 40000`) in message -> `PERMISSION_DENIED`
