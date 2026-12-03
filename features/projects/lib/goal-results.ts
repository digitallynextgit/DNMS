// A goal result is units (what the goal counts) plus, optionally, the orders they came in. A trio
// pack bought in one order is 3 units and 1 order, so orders never exceed units. Shared by the
// result route, the Goals tab's results dialog and the Targets popup's "Update day".

export const ORDERS_HINT = "A trio pack in one order counts as 3 units and 1 order."

/** Orders as typed: blank = not given (null). Anything else is a number, or NaN. */
export function ordersFromInput(raw: string): number | null {
  const s = raw.trim()
  return s === "" ? null : Number(s)
}

/** Why these orders can't go with these units; null when they can. Null orders = not given. */
export function ordersError(orders: number | null, units: number | null): string | null {
  if (orders === null) return null
  if (!Number.isInteger(orders) || orders < 0) return "Orders is a whole number, 0 or more."
  if (units !== null && orders > units) {
    return "Orders can't be more than units - every order has at least 1 unit."
  }
  return null
}

/** The orders across these results, or null when none of them gave any. */
export function sumOrders(results: readonly { orders: number | null }[]): number | null {
  let total: number | null = null
  for (const r of results) if (r.orders !== null) total = (total ?? 0) + r.orders
  return total
}

/** "1 order", "3 orders". */
export function ordersText(n: number): string {
  return `${n.toLocaleString("en-IN")} ${n === 1 ? "order" : "orders"}`
}
