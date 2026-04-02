import { expect, afterEach, vi } from 'vitest'
import { cleanup } from '@testing-library/react'
import * as matchers from '@testing-library/jest-dom/matchers'

// Extend expect with jest-dom matchers
expect.extend(matchers)

// Cleanup after each test
afterEach(() => {
  cleanup()
})

// Mock environment variables for tests
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:54321'
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'test-anon-key'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key'
process.env.STRIPE_SECRET_KEY = 'sk_test_fake_key'
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test'
process.env.TWILIO_ACCOUNT_SID = 'AC_test'
process.env.TWILIO_AUTH_TOKEN = 'test_token'
process.env.TWILIO_PHONE_NUMBER = '+15005550006'
process.env.CHECKR_WEBHOOK_SECRET = 'test_checkr_secret'
process.env.CRON_SECRET = 'test-cron-secret-min-32-chars-long'
process.env.NEXT_PUBLIC_APP_URL = 'http://localhost:3000'
