(define-constant ERR-NOT-AUTHORIZED u200)
(define-constant ERR-INVALID-COOP-ID u201)
(define-constant ERR-INVALID-SUBMISSION-ID u202)
(define-constant ERR-INVALID-AMOUNT u203)
(define-constant ERR-INSUFFICIENT-BALANCE u204)
(define-constant ERR-SUBMISSION-NOT-VERIFIED u205)
(define-constant ERR-ALREADY-DISTRIBUTED u206)
(define-constant ERR-INVALID-TIMESTAMP u207)
(define-constant ERR-ORACLE-NOT-SET u208)
(define-constant ERR-INVALID-REWARD-RATE u209)
(define-constant ERR-COOP-NOT-FOUND u210)
(define-constant ERR-INVALID-VERIFIER u211)
(define-constant MAX-REWARD-RATE u100)
(define-constant TOKEN-SCALE u1000000)
(define-data-var oracle-contract (optional principal) none)
(define-data-var reward-rate uint u50)
(define-data-var total-distributed uint u0)
(define-map rewards
  uint
  {
    coop-id: uint,
    submission-id: uint,
    amount: uint,
    timestamp: uint,
    recipient: principal,
    distributed: bool
  }
)
(define-map coop-balances
  uint
  uint
)
(define-map distribution-logs
  uint
  {
    reward-id: uint,
    coop-id: uint,
    amount: uint,
    timestamp: uint,
    verifier: principal
  }
)
(define-read-only (get-reward (reward-id uint))
  (map-get? rewards reward-id)
)
(define-read-only (get-coop-balance (coop-id uint))
  (ok (default-to u0 (map-get? coop-balances coop-id)))
)
(define-read-only (get-distribution-log (reward-id uint))
  (map-get? distribution-logs reward-id)
)
(define-read-only (get-reward-rate)
  (ok (var-get reward-rate))
)
(define-read-only (get-total-distributed)
  (ok (var-get total-distributed))
)
(define-private (validate-coop-id (coop-id uint))
  (if (> coop-id u0)
    (ok true)
    (err ERR-INVALID-COOP-ID)
  )
)
(define-private (validate-submission-id (submission-id uint))
  (if (> submission-id u0)
    (ok true)
    (err ERR-INVALID-SUBMISSION-ID)
  )
)
(define-private (validate-amount (amount uint))
  (if (> amount u0)
    (ok true)
    (err ERR-INVALID-AMOUNT)
  )
)
(define-private (validate-timestamp (ts uint))
  (if (>= ts block-height)
    (ok true)
    (err ERR-INVALID-TIMESTAMP)
  )
)
(define-private (validate-verifier (verifier principal))
  (if (is-eq verifier (unwrap! (var-get oracle-contract) (err ERR-ORACLE-NOT-SET)))
    (ok true)
    (err ERR-INVALID-VERIFIER)
  )
)
(define-private (validate-reward-rate (rate uint))
  (if (<= rate MAX-REWARD-RATE)
    (ok true)
    (err ERR-INVALID-REWARD-RATE)
  )
)
(define-public (set-oracle-contract (contract-principal principal))
  (begin
    (asserts! (is-none (var-get oracle-contract)) (err ERR-ORACLE-NOT-SET))
    (var-set oracle-contract (some contract-principal))
    (ok true)
  )
)
(define-public (set-reward-rate (new-rate uint))
  (begin
    (try! (validate-reward-rate new-rate))
    (try! (validate-verifier tx-sender))
    (var-set reward-rate new-rate)
    (print { event: "reward-rate-updated", rate: new-rate })
    (ok true)
  )
)
(define-public (distribute-reward
  (coop-id uint)
  (submission-id uint)
  (amount uint)
  (recipient principal)
)
  (let (
    (reward-id (var-get total-distributed))
    (current-balance (default-to u0 (map-get? coop-balances coop-id)))
  )
    (try! (validate-coop-id coop-id))
    (try! (validate-submission-id submission-id))
    (try! (validate-amount amount))
    (try! (validate-verifier tx-sender))
    (asserts! (> amount current-balance) (err ERR-INSUFFICIENT-BALANCE))
    (asserts! (is-none (map-get? rewards reward-id)) (err ERR-ALREADY-DISTRIBUTED))
    (map-set rewards reward-id
      {
        coop-id: coop-id,
        submission-id: submission-id,
        amount: amount,
        timestamp: block-height,
        recipient: recipient,
        distributed: true
      }
    )
    (map-set distribution-logs reward-id
      {
        reward-id: reward-id,
        coop-id: coop-id,
        amount: amount,
        timestamp: block-height,
        verifier: tx-sender
      }
    )
    (map-set coop-balances coop-id (- current-balance amount))
    (var-set total-distributed (+ reward-id u1))
    (try! (as-contract (stx-transfer? amount tx-sender recipient)))
    (print { event: "reward-distributed", id: reward-id, amount: amount })
    (ok reward-id)
  )
)
(define-public (fund-coop (coop-id uint) (amount uint))
  (begin
    (try! (validate-coop-id coop-id))
    (try! (validate-amount amount))
    (let ((current-balance (default-to u0 (map-get? coop-balances coop-id))))
      (map-set coop-balances coop-id (+ current-balance amount))
      (try! (stx-transfer? amount tx-sender (as-contract tx-sender)))
      (print { event: "coop-funded", coop-id: coop-id, amount: amount })
      (ok true)
    )
  )
)
(define-public (calculate-reward-amount (submission-id uint) (score uint))
  (begin
    (try! (validate-submission-id submission-id))
    (asserts! (<= score u100) (err ERR-INVALID-AMOUNT))
    (let (
      (base-amount (* score (var-get reward-rate)))
      (scaled-amount (* base-amount TOKEN-SCALE))
    )
      (ok scaled-amount)
    )
  )
)