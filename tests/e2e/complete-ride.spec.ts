import { test, expect } from '@playwright/test'

test.describe('Complete on-demand ride flow', () => {
  test('rider requests ride and driver accepts', async ({ page, context }) => {
    // Rider session
    await page.goto('/rider/dashboard')
    // Note: In test environment, phone OTP is auto-confirmed (GOTRUE_SMS_AUTOCONFIRM=true)

    // This is an integration test outline — full E2E requires running services
    // Mark as pending until Docker test environment is available
    test.skip()
  })

  test('ride request fails when location outside zone', async ({ page }) => {
    // TODO: implement with running test server
    test.skip()
  })

  test('payment capture triggers on ride completion', async ({ page }) => {
    // TODO: implement with running test server
    test.skip()
  })
})
