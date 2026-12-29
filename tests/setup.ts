import "dotenv/config";

if (process.env.TEST_DATABASE_URL) {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
}

if (!process.env.BETTER_AUTH_SECRET) {
  process.env.BETTER_AUTH_SECRET = "test-secret-test-secret-test-secret-12";
}

if (!process.env.BETTER_AUTH_URL) {
  process.env.BETTER_AUTH_URL = "http://127.0.0.1:43147";
}
