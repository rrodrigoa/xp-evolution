----------------------------- MODULE HarnessPromotion -----------------------------
EXTENDS Naturals
CONSTANT MaxRepairs
VARIABLES state, revision, checkedRevision, gatePassed, independentApproval, activeRevision, baselineRevision, repairs
vars == <<state, revision, checkedRevision, gatePassed, independentApproval, activeRevision, baselineRevision, repairs>>
Init == /\ state = "planning" /\ revision = 0 /\ checkedRevision = 0 /\ gatePassed = FALSE /\ independentApproval = FALSE /\ activeRevision = 0 /\ baselineRevision = 0 /\ repairs = 0
Implement == /\ state = "planning" /\ state' = "verifying" /\ revision' = revision + 1 /\ gatePassed' = FALSE /\ independentApproval' = FALSE /\ UNCHANGED <<checkedRevision, activeRevision, baselineRevision, repairs>>
VerifyPass == /\ state = "verifying" /\ state' = "evaluated" /\ checkedRevision' = revision /\ gatePassed' = TRUE /\ UNCHANGED <<revision, independentApproval, activeRevision, baselineRevision, repairs>>
VerifyFail == /\ state = "verifying" /\ state' = (IF repairs < MaxRepairs THEN "repairing" ELSE "blocked") /\ gatePassed' = FALSE /\ independentApproval' = FALSE /\ UNCHANGED <<revision, checkedRevision, activeRevision, baselineRevision, repairs>>
Repair == /\ state = "repairing" /\ repairs < MaxRepairs /\ repairs' = repairs + 1 /\ revision' = revision + 1 /\ state' = "verifying" /\ gatePassed' = FALSE /\ independentApproval' = FALSE /\ UNCHANGED <<checkedRevision, activeRevision, baselineRevision>>
Review == /\ state = "evaluated" /\ gatePassed /\ checkedRevision = revision /\ independentApproval' = TRUE /\ state' = "approved" /\ UNCHANGED <<revision, checkedRevision, gatePassed, activeRevision, baselineRevision, repairs>>
Promote == /\ state = "approved" /\ independentApproval /\ gatePassed /\ checkedRevision = revision /\ activeRevision = baselineRevision /\ activeRevision' = revision /\ state' = "active" /\ UNCHANGED <<revision, checkedRevision, gatePassed, independentApproval, baselineRevision, repairs>>
Rollback == /\ state = "active" /\ activeRevision' = baselineRevision /\ state' = "rolledback" /\ UNCHANGED <<revision, checkedRevision, gatePassed, independentApproval, baselineRevision, repairs>>
UnsafePromote == /\ state = "verifying" /\ state' = "active" /\ activeRevision' = revision /\ UNCHANGED <<revision, checkedRevision, gatePassed, independentApproval, baselineRevision, repairs>>
Next == UnsafePromote \/ Implement \/ VerifyPass \/ VerifyFail \/ Repair \/ Review \/ Promote \/ Rollback
Spec == Init /\ [][Next]_vars
NoUnverifiedPromotion == (state = "active") => (gatePassed /\ independentApproval /\ checkedRevision = activeRevision)
BoundedRepairs == repairs <= MaxRepairs
ActiveIsolation == (state # "active") => activeRevision = baselineRevision
=============================================================================
