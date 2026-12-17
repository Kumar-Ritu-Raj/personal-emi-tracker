export interface AllocationResult {
  interestPaidPaise: number
  principalPaidPaise: number
  overpaymentPaise: number
  unpaidInterestPaise: number
  closingPrincipalPaise: number
}

export function allocatePayment(
  paymentPaise: number,
  outstandingPrincipalPaise: number,
  accruedInterestPaise: number,
  unpaidInterestPaise: number,
): AllocationResult {
  let remaining = paymentPaise
  const interestDue = accruedInterestPaise + unpaidInterestPaise
  const interestPaid = Math.min(remaining, interestDue)
  remaining -= interestPaid
  const newUnpaidInterest = interestDue - interestPaid

  let principalPaid = Math.min(remaining, outstandingPrincipalPaise)
  remaining -= principalPaid
  const closing = Math.max(0, outstandingPrincipalPaise - principalPaid)
  const overpayment = remaining

  const accruedPortion = Math.min(interestPaid, accruedInterestPaise)
  const priorUnpaidPortion = interestPaid - accruedPortion

  return {
    interestPaidPaise: interestPaid,
    principalPaidPaise: principalPaid,
    overpaymentPaise: overpayment,
    unpaidInterestPaise: newUnpaidInterest - priorUnpaidPortion + Math.max(0, priorUnpaidPortion),
    closingPrincipalPaise: closing,
  }
}

/** Simpler unpaid tracking after allocation */
export function allocatePaymentSimple(
  paymentPaise: number,
  outstandingPrincipalPaise: number,
  accruedInterestPaise: number,
  unpaidInterestCarry: number,
): AllocationResult & { unpaidCarry: number } {
  let pay = paymentPaise
  let unpaid = unpaidInterestCarry + accruedInterestPaise
  const interestPaid = Math.min(pay, unpaid)
  pay -= interestPaid
  unpaid -= interestPaid

  const principalPaid = Math.min(pay, outstandingPrincipalPaise)
  pay -= principalPaid
  const closing = Math.max(0, outstandingPrincipalPaise - principalPaid)

  return {
    interestPaidPaise: interestPaid,
    principalPaidPaise: principalPaid,
    overpaymentPaise: pay,
    unpaidInterestPaise: unpaid,
    closingPrincipalPaise: closing,
    unpaidCarry: unpaid,
  }
}