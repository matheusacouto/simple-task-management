import pg from "pg";
import "dotenv/config";

const { Pool } = pg;

const hasConnectionString = Boolean(process.env.DATABASE_URL);
const isProd = process.env.NODE_ENV === "production" || Boolean(process.env.VERCEL);

const poolConfig = hasConnectionString
  ? {
      connectionString: process.env.DATABASE_URL,
    }
  : {
      user: process.env.PGUSER,
      password: process.env.PGPASSWORD,
      host: process.env.PGHOST,
      port: Number(process.env.PGPORT || 5432),
      database: process.env.PGDATABASE,
    };

if (isProd) {
  poolConfig.ssl = { rejectUnauthorized: false };
}

export const pool = new Pool(poolConfig);
