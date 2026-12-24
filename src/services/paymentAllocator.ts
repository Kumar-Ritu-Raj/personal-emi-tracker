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
  const result = allocatePaymentSimple(
    paymentPaise,
    outstandingPrincipalPaise,
    accruedInterestPaise,
    unpaidInterestPaise,
  )
  return {
    interestPaidPaise: result.interestPaidPaise,
    principalPaidPaise: result.principalPaidPaise,
    overpaymentPaise: result.overpaymentPaise,
    unpaidInterestPaise: result.unpaidInterestPaise,
    closingPrincipalPaise: result.closingPrincipalPaise,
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