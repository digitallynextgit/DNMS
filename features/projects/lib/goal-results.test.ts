import { describe, expect, it } from "vitest"

import { ordersError, ordersFromInput, ordersText, sumOrders } from "./goal-results"

describe("goal result orders", () => {
  it("reads blank as not given and anything else as a number", () => {
    expect(ordersFromInput("")).toBeNull()
    expect(ordersFromInput("  ")).toBeNull()
    expect(ordersFromInput("4")).toBe(4)
    expect(ordersFromInput("x")).toBeNaN()
  })

  it("takes whole orders up to the units (a trio pack: 3 units, 1 order)", () => {
    expect(ordersError(null, 3)).toBeNull()
    expect(ordersError(1, 3)).toBeNull()
    expect(ordersError(3, 3)).toBeNull()
    expect(ordersError(0, 0)).toBeNull()
    expect(ordersError(4, 3)).toMatch(/more than units/)
    expect(ordersError(1.5, 3)).toMatch(/whole number/)
    expect(ordersError(-1, 3)).toMatch(/whole number/)
    expect(ordersError(Number.NaN, 3)).toMatch(/whole number/)
    // Units not readable yet: only the orders' own shape is checked.
    expect(ordersError(9, null)).toBeNull()
  })

  it("adds up the orders that were given, null when none were", () => {
    expect(sumOrders([])).toBeNull()
    expect(sumOrders([{ orders: null }, { orders: null }])).toBeNull()
    expect(sumOrders([{ orders: 2 }, { orders: null }, { orders: 1 }])).toBe(3)
    expect(sumOrders([{ orders: 0 }])).toBe(0)
  })

  it("says order or orders", () => {
    expect(ordersText(1)).toBe("1 order")
    expect(ordersText(0)).toBe("0 orders")
    expect(ordersText(1200)).toBe("1,200 orders")
  })
})
