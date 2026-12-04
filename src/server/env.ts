import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';

// Load .env.local first (takes precedence over .env, matching Next/Vite local convention),
// then fall back to .env for any remaining variables.
const envLocalPath = path.resolve(process.cwd(), '.env.local');
if (fs.existsSync(envLocalPath)) {
  dotenv.config({ path: envLocalPath });
}
dotenv.config();
