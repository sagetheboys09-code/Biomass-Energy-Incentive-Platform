(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-INVALID-COOP-ID u101)
(define-constant ERR-INVALID-DATA-HASH u102)
(define-constant ERR-INVALID-SCORE u103)
(define-constant ERR-INVALID-TIMESTAMP u104)
(define-constant ERR-DATA-ALREADY-SUBMITTED u105)
(define-constant ERR-COOP-NOT-FOUND u106)
(define-constant ERR-ORACLE-NOT-SET u107)
(define-constant ERR-INVALID-CARBON-FOOTPRINT u108)
(define-constant ERR-INVALID-BIODIVERSITY u109)
(define-constant ERR-INVALID-HARVEST-LIMIT u110)
(define-constant ERR-INVALID-REFORESTATION u111)
(define-constant ERR-SCORE-NOT-CALCULATED u112)
(define-constant ERR-INVALID-UPDATE-TIMESTAMP u113)
(define-constant ERR-INVALID-VERIFIER u114)
(define-constant MAX-CARBON-FOOTPRINT u1000)
(define-constant MAX-BIODIVERSITY-SCORE u100)
(define-constant MAX-HARVEST-LIMIT u5000)
(define-constant MIN-REFORESTATION u10)
(define-data-var oracle-contract (optional principal) none)
(define-data-var last-submission-id uint u0)
(define-map submissions
  uint
  {
    coop-id: uint,
    data-hash: (buff 32),
    carbon-footprint: uint,
    biodiversity-score: uint,
    harvest-limit: uint,
    reforestation-effort: uint,
    performance-score: uint,
    timestamp: uint,
    submitter: principal,
    verified: bool
  }
)
(define-map submission-by-coop
  { coop-id: uint, data-hash: (buff 32) }
  uint
)
(define-map verification-logs
  uint
  {
    submission-id: uint,
    verifier: principal,
    score: uint,
    timestamp: uint,
    status: (string-utf8 20)
  }
)
(define-read-only (get-submission (submission-id uint))
  (map-get? submissions submission-id)
)
(define-read-only (get-verification-log (submission-id uint))
  (map-get? verification-logs submission-id)
)
(define-read-only (get-submission-by-coop (coop-id uint) (data-hash (buff 32)))
  (map-get? submission-by-coop { coop-id: coop-id, data-hash: data-hash })
)
(define-read-only (get-score (submission-id uint))
  (let ((submission (map-get? submissions submission-id)))
    (match submission
      sub (ok (get performance-score sub))
      (err ERR-SCORE-NOT-CALCULATED)
    )
  )
)
(define-private (validate-coop-id (coop-id uint))
  (if (> coop-id u0)
    (ok true)
    (err ERR-INVALID-COOP-ID)
  )
)
(define-private (validate-data-hash (data-hash (buff 32)))
  (if (> (len data-hash) u0)
    (ok true)
    (err ERR-INVALID-DATA-HASH)
  )
)
(define-private (validate-carbon-footprint (carbon uint))
  (if (<= carbon MAX-CARBON-FOOTPRINT)
    (ok true)
    (err ERR-INVALID-CARBON-FOOTPRINT)
  )
)
(define-private (validate-biodiversity (biodiversity uint))
  (if (<= biodiversity MAX-BIODIVERSITY-SCORE)
    (ok true)
    (err ERR-INVALID-BIODIVERSITY)
  )
)
(define-private (validate-harvest-limit (limit uint))
  (if (<= limit MAX-HARVEST-LIMIT)
    (ok true)
    (err ERR-INVALID-HARVEST-LIMIT)
  )
)
(define-private (validate-reforestation (effort uint))
  (if (>= effort MIN-REFORESTATION)
    (ok true)
    (err ERR-INVALID-REFORESTATION)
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
(define-private (calculate-performance-score (carbon uint) (biodiversity uint) (harvest uint) (reforestation uint))
  (let (
    (carbon-score (/ (* (- MAX-CARBON-FOOTPRINT carbon) u25) MAX-CARBON-FOOTPRINT))
    (biodiversity-score (/ (* biodiversity u25) MAX-BIODIVERSITY-SCORE))
    (harvest-score (/ (* (- MAX-HARVEST-LIMIT harvest) u25) MAX-HARVEST-LIMIT))
    (reforestation-score (/ (* reforestation u25) MIN-REFORESTATION))
  )
    (+ carbon-score biodiversity-score harvest-score reforestation-score)
  )
)
(define-public (set-oracle-contract (contract-principal principal))
  (begin
    (asserts! (is-none (var-get oracle-contract)) (err ERR-ORACLE-NOT-SET))
    (var-set oracle-contract (some contract-principal))
    (ok true)
  )
)
(define-public (submit-data
  (coop-id uint)
  (data-hash (buff 32))
  (carbon-footprint uint)
  (biodiversity-score uint)
  (harvest-limit uint)
  (reforestation-effort uint)
)
  (let ((submission-id (var-get last-submission-id)))
    (try! (validate-coop-id coop-id))
    (try! (validate-data-hash data-hash))
    (try! (validate-carbon-footprint carbon-footprint))
    (try! (validate-biodiversity biodiversity-score))
    (try! (validate-harvest-limit harvest-limit))
    (try! (validate-reforestation reforestation-effort))
    (asserts! (is-none (map-get? submission-by-coop { coop-id: coop-id, data-hash: data-hash })) (err ERR-DATA-ALREADY-SUBMITTED))
    (map-set submissions submission-id
      {
        coop-id: coop-id,
        data-hash: data-hash,
        carbon-footprint: carbon-footprint,
        biodiversity-score: biodiversity-score,
        harvest-limit: harvest-limit,
        reforestation-effort: reforestation-effort,
        performance-score: u0,
        timestamp: block-height,
        submitter: tx-sender,
        verified: false
      }
    )
    (map-set submission-by-coop { coop-id: coop-id, data-hash: data-hash } submission-id)
    (var-set last-submission-id (+ submission-id u1))
    (print { event: "data-submitted", id: submission-id })
    (ok submission-id)
  )
)
(define-public (evaluate-performance (submission-id uint))
  (let ((submission (map-get? submissions submission-id)))
    (match submission
      sub
      (begin
        (try! (validate-verifier tx-sender))
        (asserts! (not (get verified sub)) (err ERR-INVALID-UPDATE-TIMESTAMP))
        (let (
          (score (calculate-performance-score
            (get carbon-footprint sub)
            (get biodiversity-score sub)
            (get harvest-limit sub)
            (get reforestation-effort sub)
          ))
        )
          (asserts! (<= score u100) (err ERR-INVALID-SCORE))
          (map-set submissions submission-id
            (merge sub { performance-score: score, verified: true })
          )
          (map-set verification-logs submission-id
            {
              submission-id: submission-id,
              verifier: tx-sender,
              score: score,
              timestamp: block-height,
              status: u"verified"
            }
          )
          (print { event: "performance-evaluated", id: submission-id, score: score })
          (ok score)
        )
      )
      (err ERR-COOP-NOT-FOUND)
    )
  )
)
(define-public (flag-non-compliance (submission-id uint))
  (let ((submission (map-get? submissions submission-id)))
    (match submission
      sub
      (begin
        (try! (validate-verifier tx-sender))
        (asserts! (not (get verified sub)) (err ERR-INVALID-UPDATE-TIMESTAMP))
        (map-set submissions submission-id
          (merge sub { verified: false })
        )
        (map-set verification-logs submission-id
          {
            submission-id: submission-id,
            verifier: tx-sender,
            score: u0,
            timestamp: block-height,
            status: u"flagged"
          }
        )
        (print { event: "non-compliance-flagged", id: submission-id })
        (ok true)
      )
      (err ERR-COOP-NOT-FOUND)
    )
  )
)