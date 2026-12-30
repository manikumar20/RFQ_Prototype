import fs from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import pg from "pg";
import type { TestProject } from "vitest/node";

/**
 * Starts a throw-away PostgreSQL once per test run and prepares a template
 * database from config/schema. Set TEST_DATABASE_URL (a server where databases
 * may be created) to use another server instead.
 */

export const TEMPLATE_DATABASE = "rfq_template_test";

declare module "vitest" {
  export interface ProvidedContext {
    postgresUrl: string;
  }
}

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as net.AddressInfo;
      server.close(() => resolve(port));
    });
  });

const startServer = async () => {
  const databaseDir = await fs.mkdtemp(path.join(os.tmpdir(), "rfq-pg-"));
  const port = await freePort();
  const server = new EmbeddedPostgres({
    databaseDir,
    port,
    user: "postgres",
    password: "postgres",
    persistent: false,
    initdbFlags: ["--encoding=UTF8", "--locale=C", "--no-sync"],
    postgresFlags: ["-c", "fsync=off"],
    onLog: () => undefined,
  });
  await server.initialise();
  await server.start();
  return {
    url: `postgres://postgres:postgres@127.0.0.1:${port}/postgres`,
    stop: () => server.stop(),
  };
};

export default async (project: TestProject) => {
  const external = process.env.TEST_DATABASE_URL;
  const { url, stop } = external
    ? { url: external, stop: async () => undefined }
    : await startServer();

  const admin = new pg.Client({ connectionString: url });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${TEMPLATE_DATABASE}`);
  await admin.query(`CREATE DATABASE ${TEMPLATE_DATABASE}`);
  await admin.end();

  const templateUrl = new URL(url);
  templateUrl.pathname = `/${TEMPLATE_DATABASE}`;
  const template = new pg.Client({ connectionString: templateUrl.toString() });
  await template.connect();
  const schemaDir = path.resolve("config/schema");
  for (const file of (await fs.readdir(schemaDir)).sort()) {
    await template.query(await fs.readFile(path.join(schemaDir, file), "utf8"));
  }
  await template.end();

  project.provide("postgresUrl", url);
  return stop;
};
