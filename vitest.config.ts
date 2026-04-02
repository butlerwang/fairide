import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import path from 'path'

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'happy-dom',
    globals: true,
    setupFiles: ['./tests/setup.ts'],
    include: ['tests/unit/**/*.{test,spec}.{ts,tsx}'],
    exclude: ['tests/e2e/**'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov', 'html'],
      reportsDirectory: './coverage',
      thresholds: {
        lines: 65,
        functions: 65,
        branches: 60,
        statements: 65,
      },
      include: ['src/lib/dispatch/**', 'src/lib/payments/**', 'src/lib/zones/**'],
      exclude: [
        'src/**/*.d.ts',
        'src/**/types.ts',
        // Infrastructure / thin wrappers — tested via integration
        'src/lib/stripe/**',
        'src/lib/supabase/**',
        'src/lib/twilio/**',
      ],
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
})
