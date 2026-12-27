export const PLANS = Object.freeze({
  free: Object.freeze({ id: 'free', name: 'Gratuit', monthlyQuestionLimit: 20, amountMillimes: 0 }),
  pro: Object.freeze({ id: 'pro', name: 'Pro', monthlyQuestionLimit: 200, amountMillimes: 5000 }),
  pro_max: Object.freeze({ id: 'pro_max', name: 'Pro Max', monthlyQuestionLimit: 500, amountMillimes: 10000 }),
});

export function getFreePeriod(now = new Date()) {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const periodStart = new Date(Date.UTC(year, month, 1));
  const periodEnd = new Date(Date.UTC(year, month + 1, 1));
  return {
    key: `free-${year}-${String(month + 1).padStart(2, '0')}`,
    periodStart,
    periodEnd,
  };
}

export function addOneCalendarMonth(date) {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const day = date.getUTCDate();
  const targetMonth = month + 1;
  const targetMonthEnd = new Date(Date.UTC(year, targetMonth + 1, 0)).getUTCDate();
  return new Date(
    Date.UTC(
      year,
      targetMonth,
      Math.min(day, targetMonthEnd),
      date.getUTCHours(),
      date.getUTCMinutes(),
      date.getUTCSeconds(),
      date.getUTCMilliseconds()
    )
  );
}

export function isConfirmedKonnectPayment(payment, expected) {
  return Boolean(
    payment &&
      payment.id === expected.paymentRef &&
      payment.orderId === expected.orderId &&
      payment.status === 'completed' &&
      payment.token === 'TND' &&
      Number(payment.amount) === expected.amountMillimes &&
      Number(payment.reachedAmount) >= expected.amountMillimes
  );
}
