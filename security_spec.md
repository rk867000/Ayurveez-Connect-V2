# Ayurveez Connect — Security Specification

## Data Invariants
1. **No Self-Assigned Admin**: Users may only create `/users/{uid}` with `role` in `['patient', 'doctor']` and cannot mutate `role` on update. Only an existing verified admin (`ayurveez@gmail.com` with `email_verified == true` or doc in `/admins/{uid}`) holds admin privileges.
2. **Doctor Approval Gate**: Doctors register with `approvalStatus: 'pending'`. Only admin may transition `approvalStatus` to `'approved'` or `'rejected'`. Unapproved doctors never appear in public `/doctors` queries and cannot access patient appointments or create prescriptions.
3. **Certificate & PII Privacy**: `/doctor_private/{doctorId}` (mobile, email, home address, registration certificate) is strictly readable only by that doctor (`request.auth.uid == doctorId`) or admin.
4. **Prevent Double Booking**: Every appointment requires an atomically created `/slot_locks/{lockId}` document using `existsAfter(...)`. Duplicate creation fails atomically.
5. **Doctor-Patient Isolation**: Patients read only their own `/appointments` and `/prescriptions` where `status == 'approved'`. Doctors read only `/appointments` and `/prescriptions` assigned to their `doctorId`.
6. **AI Draft Protection**: Draft prescriptions (`status == 'draft'`) are invisible to patients until the doctor transitions `status` to `'approved'`. Once `'approved'`, prescriptions are locked against non-admin tampering.

## Dirty Dozen Payloads (All Must Fail with PERMISSION_DENIED)
1. **Self-Admin Create**: `users/{uid}` create with `{ role: "admin" }`.
2. **Self-Admin Escalation**: `users/{uid}` update changing `{ role: "admin" }`.
3. **Self-Approve Doctor**: `doctors/{uid}` create with `{ approvalStatus: "approved" }`.
4. **Doctor Approves Self via Update**: `doctors/{uid}` update touching `approvalStatus`.
5. **Unverified Admin Email Spoof**: Request with `token.email == "ayurveez@gmail.com"` and `email_verified == false`.
6. **Certificate Read by Patient**: Patient reads `/doctor_private/{doctorId}`.
7. **Other Patient Appointment Read**: Patient A reads `/appointments/{bId}` belonging to Patient B.
8. **Shadow Ghost Field**: `doctors/{uid}` create including extra key `{ isVerified: true }`.
9. **Double Booking**: Creating `/appointments/{id2}` referencing an already-existing `/slot_locks/{lockId}`.
10. **Patient Reads Draft Prescription**: Patient reads `/prescriptions/{rxId}` with `status: "draft"`.
11. **Patient Edits Approved Prescription**: Patient updates `/prescriptions/{rxId}` diagnosis or medicines.
12. **ID Poisoning**: Creating document with 200-char ID or invalid characters (`../bad`).
