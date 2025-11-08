(define-constant ERR-NOT-AUTHORIZED u300)
(define-constant ERR-INVALID-COOP-ID u301)
(define-constant ERR-INVALID-NAME u302)
(define-constant ERR-INVALID-LOCATION u303)
(define-constant ERR-INVALID-SIZE u304)
(define-constant ERR-COOP-ALREADY-EXISTS u305)
(define-constant ERR-COOP-NOT-FOUND u306)
(define-constant ERR-INVALID-TIMESTAMP u307)
(define-constant ERR-INVALID-UPDATE-PARAM u308)
(define-constant ERR-MAX-COOPS-EXCEEDED u309)
(define-constant ERR-INVALID-STATUS u310)
(define-constant ERR-INVALID-CONTACT u311)
(define-constant ERR-INVALID-BASELINE u312)
(define-constant MAX-COOP-SIZE u1000)
(define-constant MAX-COOP-NAME-LENGTH u100)
(define-constant MAX-LOCATION-LENGTH u100)
(define-constant MAX-CONTACT-LENGTH u50)
(define-data-var next-coop-id uint u0)
(define-data-var max-coops uint u1000)
(define-data-var registration-fee uint u500)
(define-map cooperatives
  uint
  {
    name: (string-utf8 100),
    location: (string-utf8 100),
    size: uint,
    baseline-carbon: uint,
    baseline-biodiversity: uint,
    contact: (string-utf8 50),
    timestamp: uint,
    creator: principal,
    status: bool
  }
)
(define-map coops-by-name
  (string-utf8 100)
  uint
)
(define-map coop-updates
  uint
  {
    update-name: (string-utf8 100),
    update-location: (string-utf8 100),
    update-size: uint,
    update-contact: (string-utf8 50),
    update-timestamp: uint,
    updater: principal
  }
)
(define-read-only (get-coop (coop-id uint))
  (map-get? cooperatives coop-id)
)
(define-read-only (get-coop-by-name (name (string-utf8 100)))
  (match (map-get? coops-by-name name)
    coop-id (map-get? cooperatives coop-id)
    none
  )
)
(define-read-only (get-coop-update (coop-id uint))
  (map-get? coop-updates coop-id)
)
(define-read-only (get-registration-fee)
  (ok (var-get registration-fee))
)
(define-read-only (get-coop-count)
  (ok (var-get next-coop-id))
)
(define-private (validate-name (name (string-utf8 100)))
  (if (and (> (len name) u0) (<= (len name) MAX-COOP-NAME-LENGTH))
    (ok true)
    (err ERR-INVALID-NAME)
  )
)
(define-private (validate-location (location (string-utf8 100)))
  (if (and (> (len location) u0) (<= (len location) MAX-LOCATION-LENGTH))
    (ok true)
    (err ERR-INVALID-LOCATION)
  )
)
(define-private (validate-size (size uint))
  (if (and (> size u0) (<= size MAX-COOP-SIZE))
    (ok true)
    (err ERR-INVALID-SIZE)
  )
)
(define-private (validate-contact (contact (string-utf8 50)))
  (if (and (> (len contact) u0) (<= (len contact) MAX-CONTACT-LENGTH))
    (ok true)
    (err ERR-INVALID-CONTACT)
  )
)
(define-private (validate-baseline (baseline uint))
  (if (> baseline u0)
    (ok true)
    (err ERR-INVALID-BASELINE)
  )
)
(define-private (validate-timestamp (ts uint))
  (if (>= ts block-height)
    (ok true)
    (err ERR-INVALID-TIMESTAMP)
  )
)
(define-public (set-registration-fee (new-fee uint))
  (begin
    (asserts! (is-eq tx-sender (as-contract tx-sender)) (err ERR-NOT-AUTHORIZED))
    (asserts! (>= new-fee u0) (err ERR-INVALID-UPDATE-PARAM))
    (var-set registration-fee new-fee)
    (print { event: "fee-updated", fee: new-fee })
    (ok true)
  )
)
(define-public (register-coop
  (name (string-utf8 100))
  (location (string-utf8 100))
  (size uint)
  (baseline-carbon uint)
  (baseline-biodiversity uint)
  (contact (string-utf8 50))
)
  (let (
    (coop-id (var-get next-coop-id))
    (current-max (var-get max-coops))
  )
    (asserts! (< coop-id current-max) (err ERR-MAX-COOPS-EXCEEDED))
    (try! (validate-name name))
    (try! (validate-location location))
    (try! (validate-size size))
    (try! (validate-baseline baseline-carbon))
    (try! (validate-baseline baseline-biodiversity))
    (try! (validate-contact contact))
    (asserts! (is-none (map-get? coops-by-name name)) (err ERR-COOP-ALREADY-EXISTS))
    (try! (stx-transfer? (var-get registration-fee) tx-sender (as-contract tx-sender)))
    (map-set cooperatives coop-id
      {
        name: name,
        location: location,
        size: size,
        baseline-carbon: baseline-carbon,
        baseline-biodiversity: baseline-biodiversity,
        contact: contact,
        timestamp: block-height,
        creator: tx-sender,
        status: true
      }
    )
    (map-set coops-by-name name coop-id)
    (var-set next-coop-id (+ coop-id u1))
    (print { event: "coop-registered", id: coop-id })
    (ok coop-id)
  )
)
(define-public (update-coop
  (coop-id uint)
  (new-name (string-utf8 100))
  (new-location (string-utf8 100))
  (new-size uint)
  (new-contact (string-utf8 50))
)
  (let ((coop (map-get? cooperatives coop-id)))
    (match coop
      c
      (begin
        (asserts! (is-eq (get creator c) tx-sender) (err ERR-NOT-AUTHORIZED))
        (try! (validate-name new-name))
        (try! (validate-location new-location))
        (try! (validate-size new-size))
        (try! (validate-contact new-contact))
        (asserts!
          (or (is-eq new-name (get name c)) (is-none (map-get? coops-by-name new-name)))
          (err ERR-COOP-ALREADY-EXISTS)
        )
        (map-delete coops-by-name (get name c))
        (map-set coops-by-name new-name coop-id)
        (map-set cooperatives coop-id
          (merge c
            {
              name: new-name,
              location: new-location,
              size: new-size,
              contact: new-contact,
              timestamp: block-height
            }
          )
        )
        (map-set coop-updates coop-id
          {
            update-name: new-name,
            update-location: new-location,
            update-size: new-size,
            update-contact: new-contact,
            update-timestamp: block-height,
            updater: tx-sender
          }
        )
        (print { event: "coop-updated", id: coop-id })
        (ok true)
      )
      (err ERR-COOP-NOT-FOUND)
    )
  )
)
(define-public (toggle-coop-status (coop-id uint))
  (let ((coop (map-get? cooperatives coop-id)))
    (match coop
      c
      (begin
        (asserts! (is-eq (get creator c) tx-sender) (err ERR-NOT-AUTHORIZED))
        (map-set cooperatives coop-id
          (merge c { status: (not (get status c)) })
        )
        (print { event: "status-toggled", id: coop-id, status: (not (get status c)) })
        (ok true)
      )
      (err ERR-COOP-NOT-FOUND)
    )
  )
)